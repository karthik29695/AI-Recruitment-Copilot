"""
2-Layer Hybrid Job Description Parser (Milestone 2):
- Layer 1 (Primary): LLM structured JD extraction (Azure OpenAI -> Google AI Studio Gemini fallback)
  capable of parsing any industry domain (HR, Finance, Healthcare, Software, Management, Legal)
  and complex PDF layouts / classification tables.
- Layer 2 (Fallback): Hardened word-boundary, section-aware deterministic parser so offline /
  no-key runs also extract accurate titles, departments, summaries, qualifications, and skills.
"""

import re
from typing import Dict, Any, List, Optional
from app.services.skill_ontology import SKILL_ALIAS_MAP, NON_TECH_COMPETENCIES, normalize_skill
from app.services.candidate_profiler import DEGREE_PATTERNS
from app.services.llm_matcher import invoke_llm_json

JD_EXTRACTION_SYSTEM_PROMPT = """You are an expert Job Description Parser and Recruitment Analyst.
Extract clean, accurate structured fields from the raw job description text (which may come from
a PDF, DOCX, civil-service classification sheet, or web posting across any industry).

RULES:
1. "job_title": Extract the actual role title (e.g. "Manager, Employment Equity", "Senior Machine Learning Engineer").
   IGNORE table column headers like "TITLE CLASSIFICATION SALARY RANGE" and strip classification codes or salary ranges (e.g. "Management Team Range: 10.0").
2. "department": Identify the true functional department (e.g. "Human Resources", "AI & Advanced Analytics", "Software Engineering", "Cloud Infrastructure", "Finance & Accounting", "Operations").
3. "required_skills": Return 5 to 12 concise, specific required skills or core domain competencies drawn directly from the document's requirements, knowledge, abilities, and key duties.
   - For technical roles, use canonical names (e.g. "Data Structures & Algorithms", "Python", "Kubernetes").
   - For HR/non-technical roles, extract domain competencies (e.g. "Recruitment & Selection", "Equal Employment Opportunity (EEO)", "HRIS", "Diversity & Inclusion Training", "Policy Compliance", "Compensation Analysis").
   - NEVER invent unrelated coding skills like Python/SQL/Git for non-technical roles.
4. "experience_required": Extract exact years (e.g. "3+ years") or descriptive requirement from Experience section (e.g. "Progressively responsible HR experience"). If not stated, use "Not specified".
5. "education_required": Extract exact degree/education requirements (including Associate's, Bachelor's, Master's, or PhD if stated).
6. "job_description": Synthesize a clean, readable 2-4 sentence summary from the description/scope/duties sections (do NOT copy table headers or page numbers).
7. Return ONLY valid JSON matching the exact schema below.

OUTPUT JSON SCHEMA:
{
  "job_title": "<string>",
  "department": "<string>",
  "required_skills": ["<skill 1>", "<skill 2>"],
  "experience_required": "<string>",
  "education_required": "<string>",
  "job_description": "<string>"
}"""

JOB_TITLES_CATALOG = [
    "senior data scientist", "data scientist", "machine learning engineer",
    "senior machine learning engineer", "ai engineer", "full stack developer",
    "full stack software engineer", "frontend engineer", "backend engineer",
    "devops engineer", "cloud architect", "software engineer", "data engineer",
    "systems analyst", "qa engineer", "technical lead", "product manager",
    "human resources manager", "hr manager", "talent acquisition manager",
    "manager, employment equity", "employment equity manager", "recruiter",
]

NOISE_HEADER_PATTERNS = [
    r"(?i)^title\s+classification\s+salary",
    r"(?i)^position\s+classification",
    r"(?i)^job\s+description\s*:?$",
    r"(?i)^scope\s*:?$",
    r"(?i)^no\.\s*\d+\s+page\s+\d+",
    r"(?i)^page\s+\d+\s+of\s+\d+",
    r"(?i)^board\s+approved",
    r"(?i)^revised\s*&?\s*approved",
    r"(?i)^classified\s+supervisory$",
]

EXPANDED_DEGREE_PATTERNS = DEGREE_PATTERNS + [
    r"(?i)\bassociate(?:'s|’s|s)?\s+degree(?:\s+(?:in|with\s+an\s+emphasis\s+in)\s+[a-zA-Z\s,]+)?\b",
    r"(?i)\bearned\s+(?:bachelor|master|associate)(?:'s|’s|s)?\s+degree(?:\s+in\s+[a-zA-Z\s,/]+)?\b",
]


def _is_noise_line(line: str) -> bool:
    clean = " ".join(line.split()).strip()
    if not clean or len(clean) < 3:
        return True
    return any(re.search(pat, clean) for pat in NOISE_HEADER_PATTERNS)


def _clean_table_title_line(line: str) -> str:
    """Strip trailing classification / salary range table columns from a JD title row."""
    cleaned = " ".join(line.split()).strip()
    cleaned = re.sub(
        r"(?i)\s+(?:management\s+team|classified\s+supervisory|exempt|non-exempt|full[- ]time|part[- ]time)\b.*$",
        "",
        cleaned,
    )
    cleaned = re.sub(r"(?i)\s+(?:salary\s*)?range\s*:\s*.*$", "", cleaned)
    cleaned = re.sub(r"(?i)\s+(?:grade|band|level|classification)\s*:\s*.*$", "", cleaned)
    return cleaned.strip(" -|:\t")


def extract_job_title(text: str) -> str:
    lines = [l.strip() for l in text.split("\n") if l.strip()]

    # Strategy 1: Explicit prefix e.g. "Job Title: ..." or "Role: ..."
    match = re.search(r"(?i)(?:job\s+title|role|position\s+title|position)\s*:\s*([^\n\r]+)", text)
    if match:
        candidate_title = _clean_table_title_line(match.group(1))
        if candidate_title and not _is_noise_line(candidate_title):
            return candidate_title

    # Strategy 2: Table header row ("TITLE CLASSIFICATION SALARY RANGE") -> inspect next line
    for i, line in enumerate(lines[:8]):
        if re.search(r"(?i)\btitle\b.*\b(?:classification|salary|range|department)\b", line):
            for next_line in lines[i + 1 : i + 4]:
                cleaned = _clean_table_title_line(next_line)
                if cleaned and not _is_noise_line(cleaned):
                    return cleaned

    # Strategy 3: Check recognized title catalog in first several non-noise lines
    for line in lines[:8]:
        if _is_noise_line(line):
            continue
        line_clean = re.sub(r"[^a-zA-Z,\s]", "", line).strip().lower()
        for title in JOB_TITLES_CATALOG:
            if title in line_clean:
                return _clean_table_title_line(line)

    # Strategy 4: Repeated page-header title (e.g. "MANAGER, EMPLOYMENT EQUITY" after "Page 1 of 3")
    for i, line in enumerate(lines):
        if re.search(r"(?i)page\s+\d+\s+of\s+\d+", line) and i + 1 < len(lines):
            next_l = lines[i + 1].strip()
            if 4 <= len(next_l) <= 70 and not next_l.endswith(":"):
                return next_l.title() if next_l.isupper() else next_l

    # Strategy 5: First clean non-noise line
    for line in lines[:10]:
        if not _is_noise_line(line) and not line.endswith(":"):
            cleaned = _clean_table_title_line(line)
            if cleaned:
                return cleaned[:70].title() if cleaned.isupper() else cleaned[:70]

    return "Position Requisition"


def extract_department(text: str) -> str:
    dept_match = re.search(r"(?i)(?:department|team|business\s+unit)\s*:\s*([^\n\r]+)", text)
    if dept_match:
        val = dept_match.group(1).strip()
        if len(val) <= 60:
            return val

    lower = text.lower()
    # Use strict word boundaries (\b) so substrings like "maintain"/"training" never match "ai"!
    if re.search(r"\b(?:human\s+resources|employment\s+equity|talent\s+acquisition|eeo|employee\s+relations|hris|affirmative\s+action)\b", lower):
        return "Human Resources"
    if re.search(r"\b(?:machine\s+learning|deep\s+learning|data\s+science|data\s+analytics|artificial\s+intelligence|natural\s+language\s+processing|nlp|llm|rag|ai)\b", lower):
        return "AI & Advanced Analytics"
    if re.search(r"\b(?:cloud|devops|sre|kubernetes|infrastructure|terraform)\b", lower):
        return "Cloud Infrastructure"
    if re.search(r"\b(?:full\s+stack|frontend|backend|software\s+engineer|web\s+developer|microservices|react|fastapi)\b", lower):
        return "Software Engineering"
    if re.search(r"\b(?:finance|accounting|auditing|payroll|treasury)\b", lower):
        return "Finance & Accounting"
    if re.search(r"\b(?:marketing|sales|business\s+development|growth)\b", lower):
        return "Sales & Marketing"
    return "Operations & Management"


def extract_experience_required(text: str) -> str:
    exp_pattern = r"(?i)(\d+(?:\.\d+)?)\s*(?:\+)?\s*(?:years?|yrs?)(?:\s+(?:of\s+)?(?:relevant\s+)?experience)?"
    match = re.search(exp_pattern, text)
    if match:
        return f"{match.group(1)}+ years"

    # Extract qualitative experience section if present (e.g. "Experience:\nProgressively responsible...")
    sec_match = re.search(
        r"(?is)\bExperience\s*:\s*\n?\s*([^\n]+(?:\n(?![A-Z][a-zA-Z\s]{2,30}:)[^\n]+)?)",
        text,
    )
    if sec_match:
        desc = " ".join(sec_match.group(1).split()).strip()
        if len(desc) >= 10:
            if len(desc) > 220:
                desc = desc[:220].rsplit(" ", 1)[0]
            return desc.rstrip(".")

    return "Not specified"


def extract_education_required(text: str) -> str:
    edu_sec = re.search(
        r"(?is)\bEducation\s*:\s*\n?\s*([^\n]+(?:\n(?![A-Z][a-zA-Z\s]{2,30}:)[^\n]+)?)",
        text,
    )
    if edu_sec:
        desc = " ".join(edu_sec.group(1).split()).strip()
        if len(desc) >= 8:
            return desc[:140].rstrip(".")

    for pattern in EXPANDED_DEGREE_PATTERNS:
        match = re.search(pattern, text)
        if match:
            return " ".join(match.group(0).split())[:100]
    return "Bachelor's degree or equivalent relevant experience"


def extract_jd_skills(text: str) -> List[str]:
    """Extract required competencies from JD across both technical ontology and domain skills."""
    lower_text = " " + text.lower() + " "
    matched_canonical = set()

    # 1. Technical / IT canonical ontology
    sorted_aliases = sorted(SKILL_ALIAS_MAP.keys(), key=lambda x: len(x), reverse=True)
    for alias in sorted_aliases:
        if len(alias) <= 1:
            continue
        pattern = r"(?:\b|\W)" + re.escape(alias) + r"(?:\b|\W)"
        if re.search(pattern, lower_text):
            matched_canonical.add(SKILL_ALIAS_MAP[alias])

    # 2. Non-tech / HR / Operations competencies
    for phrase, canonical in NON_TECH_COMPETENCIES.items():
        if re.search(r"\b" + re.escape(phrase) + r"\b", lower_text):
            matched_canonical.add(canonical)

    return sorted(list(matched_canonical))


def extract_full_job_description(text: str, title: str = "") -> str:
    """
    Reconstruct the complete, clean, multi-section Job Description from PDF/DOCX text.
    Strips repetitive PDF page headers and classification table chrome while preserving
    section headings, paragraphs, and numbered/bulleted items.
    """
    lines = text.split("\n")
    blocks: List[str] = []
    current_para: List[str] = []
    norm_title = re.sub(r"[^a-z0-9]+", " ", (title or "").lower()).strip()

    def flush_para():
        if current_para:
            blocks.append(" ".join(current_para))
            current_para.clear()

    skip_prefixes = (
        r"(?i)^title\s+classification\s+salary",
        r"(?i)^position\s+classification",
        r"(?i)^no\.\s*\d+\s+page\s+\d+",
        r"(?i)^page\s+\d+\s+of\s+\d+",
        r"(?i)^classified\s+supervisory$",
        r"(?i)^key\s+duties\s+and\s+responsibilities\s*\(continued\)\s*:?$",
    )
    section_header_re = re.compile(
        r"^(?:[A-Z][A-Z\s,/&()-]{2,45}:|(?:Education|Experience|Preferred\s+Qualifications)\s*:)$"
    )
    bullet_start_re = re.compile(r"^(?:\d+[.)]\s+|[•●▪\-*]\s+)")

    for idx, raw_line in enumerate(lines):
        s = " ".join(raw_line.split()).strip()
        if not s:
            flush_para()
            continue
        if any(re.search(pat, s) for pat in skip_prefixes):
            flush_para()
            continue
        # Skip initial classification row right below table header (e.g. "Manager, Employment Equity Management Team Range: 10.0")
        if idx < 4 and re.search(r"(?i)\brange\s*:\s*\d+", s):
            continue
        # Skip repeated uppercase title headers on page 2, 3, etc.
        if norm_title and re.sub(r"[^a-z0-9]+", " ", s.lower()).strip() == norm_title and s.isupper():
            flush_para()
            continue

        if section_header_re.match(s):
            flush_para()
            # Keep heading cleanly separated
            blocks.append(f"\n{s}" if blocks else s)
        elif bullet_start_re.match(s):
            flush_para()
            current_para.append(s)
        else:
            current_para.append(s)

    flush_para()
    full_text = "\n".join(blocks).strip()
    if full_text:
        return full_text[:12000]
    return f"Position requisition for {title or 'this role'}."


def extract_job_summary(text: str, title: str = "") -> str:
    """Return the complete cleaned JD text (starting cleanly at Job Description / Scope when present)."""
    full = extract_full_job_description(text, title)
    # Remove redundant leading "JOB DESCRIPTION:" label so collapsed 3-line preview opens smoothly
    full = re.sub(r"(?i)^JOB\s+DESCRIPTION\s*:\s*\n?", "", full).strip()
    return full


def _parse_jd_with_llm(raw_text: str) -> Optional[Dict[str, Any]]:
    """Layer 1: Structured JD parsing using Azure OpenAI -> Google Gemini fallback."""
    if not raw_text or len(raw_text.strip()) < 30:
        return None
    truncated = raw_text.strip()[:7000]
    user_prompt = f"### RAW JOB DESCRIPTION TEXT\n{truncated}\n\nExtract the structured job requirements as JSON."
    res = invoke_llm_json(JD_EXTRACTION_SYSTEM_PROMPT, user_prompt)
    if not res:
        return None

    payload, provider = res
    title = str(payload.get("job_title") or "").strip()
    if not title or _is_noise_line(title):
        return None

    dept = str(payload.get("department") or "").strip() or extract_department(raw_text)
    raw_skills = payload.get("required_skills") or []
    if not isinstance(raw_skills, list):
        raw_skills = [str(raw_skills)]

    cleaned_skills = []
    seen = set()
    for s in raw_skills:
        tok = str(s).strip()
        if not tok:
            continue
        norm = normalize_skill(tok) if tok.lower() in SKILL_ALIAS_MAP else tok
        if norm.lower() not in seen:
            seen.add(norm.lower())
            cleaned_skills.append(norm)

    # Ensure technical aliases mentioned explicitly in text (e.g. DSA) are also captured cleanly
    for tech_skill in extract_jd_skills(raw_text):
        if tech_skill.lower() in SKILL_ALIAS_MAP.values() and tech_skill.lower() not in seen:
            seen.add(tech_skill.lower())
            cleaned_skills.append(tech_skill)

    if not cleaned_skills:
        cleaned_skills = ["Communication", "Problem Solving", "Domain Expertise"]

    exp = str(payload.get("experience_required") or "").strip() or extract_experience_required(raw_text)
    edu = str(payload.get("education_required") or "").strip() or extract_education_required(raw_text)
    full_desc = extract_job_summary(raw_text, title)
    llm_summary = str(payload.get("job_description") or "").strip()
    summary = full_desc if len(full_desc) > len(llm_summary) else (llm_summary or full_desc)

    return {
        "job_title": _clean_table_title_line(title) or title,
        "department": dept,
        "required_skills": cleaned_skills[:15],
        "required_skills_str": ", ".join(cleaned_skills[:15]),
        "experience_required": exp,
        "education_required": edu,
        "job_description": summary,
        "raw_text_length": len(raw_text),
        "parser_engine": provider,
    }


def parse_job_description(raw_text: str, use_llm: bool = True) -> Dict[str, Any]:
    """
    Main 2-layer JD parsing pipeline:
      1. Try LLM extraction (Azure OpenAI -> Google Gemini) when enabled and available.
      2. Fall back cleanly to hardened section-aware & word-boundary deterministic parser.
    """
    if use_llm:
        llm_parsed = _parse_jd_with_llm(raw_text)
        if llm_parsed is not None:
            return llm_parsed

    title = extract_job_title(raw_text)
    department = extract_department(raw_text)
    exp = extract_experience_required(raw_text)
    edu = extract_education_required(raw_text)
    skills = extract_jd_skills(raw_text)

    if not skills:
        skills = ["Communication", "Problem Solving", "Domain Expertise"]

    summary = extract_job_summary(raw_text, title)

    return {
        "job_title": title,
        "department": department,
        "required_skills": skills,
        "required_skills_str": ", ".join(skills),
        "experience_required": exp,
        "education_required": edu,
        "job_description": summary,
        "raw_text_length": len(raw_text),
        "parser_engine": "rule_based_fallback",
    }
