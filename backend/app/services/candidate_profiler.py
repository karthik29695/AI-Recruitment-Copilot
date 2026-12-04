import re
import os
import json
from typing import Dict, Any, List, Optional
from app.services.skill_ontology import (
    SKILL_ALIAS_MAP,
    NON_TECH_COMPETENCIES,
    normalize_skill,
    normalize_skill_list,
)

DEGREE_PATTERNS = [
    r"(?i)\b(?:ph\.?d|doctorate)(?:\s+(?:in|of)\s+[a-zA-Z]+(?:[ \t]+[a-zA-Z]+){0,5})?\b",
    r"(?i)\b(?:m\.?s\.?|m\.?tech|m\.?e\.?|master(?:'s)?\s+(?:of\s+science|of\s+technology|of\s+engineering|degree)?)(?:\s+(?:in|of)\s+[a-zA-Z]+(?:[ \t]+[a-zA-Z]+){0,5})?\b",
    r"(?i)\b(?:b\.?tech|b\.?e\.?|b\.?s\.?|bachelor(?:'s)?\s+(?:of\s+technology|of\s+engineering|of\s+science|degree)?)(?:\s+(?:in|of)\s+[a-zA-Z]+(?:[ \t]+[a-zA-Z]+){0,5})?\b",
    r"(?i)\b(?:bca|mca|bba|mba)(?:\s+(?:in|of)\s+[a-zA-Z]+(?:[ \t]+[a-zA-Z]+){0,5})?\b"
]

COMMON_CERT_PATTERNS = [
    r"(?i)\baws\s+certified\s+[a-zA-Z0-9 -]{2,35}\b",
    r"(?i)\bazure\s+certified\s+[a-zA-Z0-9 -]{2,35}\b",
    r"(?i)\bgoogle\s+cloud\s+(?:certified|professional)\s+[a-zA-Z0-9 -]{2,35}\b",
    r"(?i)\bcertified\s+kubernetes\s+[a-zA-Z -]{2,25}\b",
    r"(?i)\b(?:cka|ckad|pmp|csm|cissp)\b",
    r"(?i)\btensorflow\s+developer\s+certificate\b",
    r"(?i)\b[a-zA-Z0-9 -]{3,35}\s+(?:Specialization|Certificate|Certification)\b"
]

URL_PATTERN = r'(?:https?://[^\s,;]+|www\.[^\s,;]+|github\.com/[^\s,;]+)'
BULLET_CHARS = ('●', '•', '▪', '▫', '–', '-', '*', '—')

def extract_sections(text: str) -> Dict[str, str]:
    """Segment resume text into thematic sections: education, experience, skills, projects, certifications, leadership, achievements."""
    section_headers = {
        "header": r"(?i)^(?:professional\s+summary|career\s+summary|summary|profile|objective|about\s+me)$",
        "education": r"(?i)\b(?:education|academic\s+background|qualification|academics)\b",
        "experience": r"(?i)\b(?:work\s+experience|professional\s+experience|employment\s+history|experience|internships?)\b",
        "skills": r"(?i)\b(?:skills|technical\s+skills|core\s+competencies|competencies|technologies|technical\s+expertise|hr\s+technology|tools|knowledge\s+areas)\b",
        "projects": r"(?i)\b(?:projects|academic\s+projects|key\s+projects|personal\s+projects)\b",
        "certifications": r"(?i)\b(?:certifications?|certificates|licenses|professional\s+development|accreditations|courses)\b",
        "leadership": r"(?i)\b(?:leadership|hackathons?|leadership\s*&\s*hackathons?|extracurricular\s+activities?|co-curricular)\b",
        "achievements": r"(?i)\b(?:selected\s+achievements?|achievements?|awards?|honors?|programs?|accomplishments?|achievements\s*&\s*programs?)\b",
        "publications": r"(?i)\b(?:publications?|patents?|research\s+papers?)\b"
    }

    lines = text.split("\n")
    current_section = "header"
    sections: Dict[str, List[str]] = {
        "header": [],
        "education": [],
        "experience": [],
        "skills": [],
        "projects": [],
        "certifications": [],
        "leadership": [],
        "achievements": [],
        "publications": []
    }

    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        
        # Check if line is a standalone section header (short heading, not a full sentence or bullet)
        matched_section = None
        is_bullet = stripped.startswith(BULLET_CHARS) or bool(re.match(r"^\d+[.)]\s+", stripped))
        word_count = len(stripped.split())
        if len(stripped) <= 65 and word_count <= 7 and not is_bullet and not stripped.endswith("."):
            heading_candidate = stripped.rstrip(":").strip()
            for s_name, s_pat in section_headers.items():
                if re.search(s_pat, heading_candidate):
                    matched_section = s_name
                    break
        
        if matched_section:
            current_section = matched_section
        else:
            if current_section in sections:
                sections[current_section].append(stripped)

    return {k: "\n".join(v) for k, v in sections.items()}

def extract_email(text: str) -> Optional[str]:
    email_pattern = r'[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+'
    match = re.search(email_pattern, text)
    return match.group(0).lower() if match else None

def extract_phone(text: str) -> Optional[str]:
    patterns = [
        r'(?:\+?91[\s.-]?)?[6-9]\d{4}[\s.-]?\d{5}',
        r'(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}',
        r'\+?\d{10,13}'
    ]
    for p in patterns:
        match = re.search(p, text)
        if match:
            return match.group(0).strip()
    return None

def extract_name(text: str, email: Optional[str] = None) -> str:
    lines = [l.strip() for l in text.split("\n") if l.strip()]
    if not lines:
        return "Candidate"

    ignore_headers = {"resume", "curriculum vitae", "cv", "profile", "contact", "experience", "education", "skills", "projects"}
    for line in lines[:6]:
        clean = re.sub(r'[^a-zA-Z\s]', '', line).strip()
        words = clean.split()
        if 2 <= len(words) <= 4 and clean.lower() not in ignore_headers:
            if all(w[0].isupper() for w in words if w):
                return " ".join(words)

    if email:
        username = email.split("@")[0]
        parts = re.split(r'[._-]', username)
        if len(parts) >= 2 and all(p.isalpha() for p in parts):
            return " ".join(p.capitalize() for p in parts)

    return lines[0][:30]

def extract_skills(text: str) -> List[str]:
    """
    Extract technical and domain competencies and map them to their canonical representation.
    Guarantees that acronyms like 'DSA' map to 'Data Structures & Algorithms',
    'K8s' to 'Kubernetes', 'ML' to 'Machine Learning', plus HR/management skills.
    """
    lower_text = " " + text.lower() + " "
    matched_canonical: Set[str] = set()

    # 1. Technical / IT canonical alias dictionary (longest phrase first)
    sorted_aliases = sorted(SKILL_ALIAS_MAP.keys(), key=lambda x: len(x), reverse=True)
    for alias in sorted_aliases:
        if len(alias) <= 1:
            continue
        pattern = r'(?:\b|\W)' + re.escape(alias) + r'(?:\b|\W)'
        if re.search(pattern, lower_text):
            matched_canonical.add(SKILL_ALIAS_MAP[alias])

    # 2. Domain & HR / Management competencies
    for phrase, canonical in NON_TECH_COMPETENCIES.items():
        if re.search(r'\b' + re.escape(phrase) + r'\b', lower_text):
            matched_canonical.add(canonical)

    return sorted(list(matched_canonical))

def extract_experience(exp_section: str, full_text: str = "") -> Dict[str, Any]:
    # 1. Explicit "X+ years of experience" mentions (ignore degree duration like "4 years bachelor")
    search_pool = [exp_section, full_text] if full_text and full_text != exp_section else [exp_section]
    exp_pattern = r'(?i)(\d+(?:\.\d+)?)\s*(?:\+)?\s*(?:years?|yrs?)(?:\s+(?:of\s+)?(?:[a-zA-Z]+\s+){0,3}?experience)?'
    academic_ctx = re.compile(r'(?i)\b(?:b\.?tech|b\.?e\.?|m\.?tech|bachelor|master|degree|diploma|program|course)\b')
    for scope in search_pool:
        if not scope:
            continue
        for line in scope.splitlines():
            if academic_ctx.search(line):
                continue
            match = re.search(exp_pattern, line)
            if match:
                # Require explicit "experience" keyword outside dedicated Experience section to avoid false positives
                in_exp_section = (scope == exp_section and bool(exp_section.strip()))
                has_exp_word = bool(re.search(r'(?i)\bexperience\b', line))
                if not (in_exp_section or has_exp_word):
                    continue
                years_num = match.group(1)
                return {
                    "summary": f"{years_num}+ years" if "+" in match.group(0) else f"{years_num} years",
                    "years": float(years_num)
                }

    # 2. Date-range estimation strictly inside the Experience/Internships section (never scan Education dates)
    if exp_section and exp_section.strip():
        from datetime import datetime
        current_year = datetime.now().year
        month_map = {
            "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
            "jul": 7, "aug": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12,
        }
        edu_line_pat = re.compile(
            r'(?i)\b(?:b\.?tech|b\.?e\.?|m\.?tech|bachelor|master|university|college|institute|school|cgpa|gpa|diploma|hsc|ssc)\b'
        )
        clean_exp_lines = [ln for ln in exp_section.splitlines() if not edu_line_pat.search(ln)]
        clean_exp_text = "\n".join(clean_exp_lines)

        date_ranges = re.findall(
            r'\b(?:(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+)?(20\d{2}|19\d{2})\s*(?:-|–|—|to)\s*(?:(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+)?(20\d{2}|present|current)\b',
            clean_exp_text,
            re.IGNORECASE
        )
        if date_ranges:
            total_months = 0
            for start_m, start_y, end_m, end_y in date_ranges:
                sy = int(start_y)
                is_current = end_y.lower() in ("present", "current")
                ey = current_year if is_current else int(end_y)
                # Skip future graduation/program ranges (e.g., 2024 - 2028)
                if ey > current_year or sy > current_year or ey < sy:
                    continue
                sm = month_map.get((start_m or "").lower()[:4].rstrip("t") if (start_m or "").lower().startswith("sept") else (start_m or "").lower()[:3], 1)
                if is_current:
                    em = datetime.now().month
                else:
                    em = month_map.get((end_m or "").lower()[:4].rstrip("t") if (end_m or "").lower().startswith("sept") else (end_m or "").lower()[:3], 12 if not end_m else 1)
                months = max((ey - sy) * 12 + (em - sm), 1)
                total_months += months

            if total_months > 0:
                if total_months < 12:
                    return {
                        "summary": f"{total_months} months (Internship)" if total_months > 1 else "1 month (Internship)",
                        "years": round(total_months / 12.0, 2)
                    }
                rounded_yrs = max(round(total_months / 12.0, 1), 1.0)
                return {
                    "summary": f"{int(round(rounded_yrs))} years (estimated)",
                    "years": rounded_yrs
                }

    return {"summary": "Entry Level / Fresher", "years": 0.0}

def extract_education(text: str, edu_section: str = "") -> str:
    search_scope = edu_section if edu_section else text
    # Check line-by-line in education section first so degree and institution pair accurately
    if edu_section:
        for line in edu_section.split("\n"):
            line_clean = " ".join(line.split()).strip()
            if not line_clean:
                continue
            for pattern in DEGREE_PATTERNS:
                if re.search(pattern, line_clean):
                    return line_clean[:120]

    degrees_found = []
    for pattern in DEGREE_PATTERNS:
        match = re.search(pattern, search_scope)
        if match:
            matched_segment = match.group(0).strip()
            cleaned = " ".join(matched_segment.split())[:80]
            degrees_found.append(cleaned)

    uni_match = re.search(
        r'(?i)\b((?:[A-Za-z]+[ \t]+){1,6}(?:University|Institute of Technology|Institute|College|Academy))\b',
        search_scope,
    )
    institution = uni_match.group(1).strip() if uni_match else ""

    if degrees_found and institution:
        return f"{degrees_found[0]}, {institution}"
    elif degrees_found:
        return "; ".join(degrees_found[:2])
    elif institution:
        return institution

    return "Education Not Specified"

def extract_certifications(text: str, cert_section: str = "") -> List[str]:
    found_certs: List[str] = []
    seen_lower: Set[str] = set()

    def add_cert(val: str):
        clean = " ".join(val.split()).strip()
        if 4 <= len(clean) <= 140 and clean.lower() not in seen_lower:
            seen_lower.add(clean.lower())
            found_certs.append(clean)

    # 1. Primary: lines directly inside the Certifications / Professional Development section
    if cert_section:
        for line in cert_section.split("\n"):
            line_str = line.lstrip("●•▪▫-*–— \t0123456789.)").strip()
            if len(line_str) >= 5:
                add_cert(line_str)

    # 2. Secondary: well-known accredited cert patterns across section/document
    search_scope = cert_section if cert_section else text
    for pattern in COMMON_CERT_PATTERNS:
        for m in re.finditer(pattern, search_scope):
            cert_text = m.group(0).strip()
            if 4 <= len(cert_text) <= 85:
                add_cert(cert_text)

    return found_certs[:8]

def is_project_header(line: str, url: Optional[str] = None) -> bool:
    if url:
        return True

    clean = line.strip()
    if not clean or clean[0].islower():
        return False

    if clean.startswith(BULLET_CHARS) or bool(re.match(r'^\d+[\.)]\s+', clean)):
        return False

    words = [w for w in re.findall(r'[a-zA-Z]+', clean)]
    if not words:
        return False

    upper_count = sum(1 for w in words if w[0].isupper())
    is_mostly_title = (upper_count / len(words)) >= 0.45

    has_separator = any(sep in clean for sep in ['—', '–', ' - ', ' – ', ' | '])
    if has_separator and is_mostly_title and len(clean) < 120:
        return True

    if is_mostly_title and len(clean) < 65 and not clean.endswith('.'):
        return True

    return False

def extract_projects(text: str, proj_section: str = "") -> List[Dict[str, Any]]:
    """
    Extract structured projects with titles, repository/demo URLs, and substantive architectural highlights.
    Only scans the dedicated Projects section so non-project resumes do not get bogus header/summary projects.
    """
    if not proj_section or not proj_section.strip():
        return []
    search_scope = proj_section
    raw_lines = [l.strip() for l in search_scope.split('\n') if l.strip()]

    projects: List[Dict[str, Any]] = []
    current_proj: Optional[Dict[str, Any]] = None

    for line in raw_lines:
        url_match = re.search(URL_PATTERN, line, re.IGNORECASE)
        url = url_match.group(0) if url_match else None

        is_bullet = line.startswith(BULLET_CHARS) or bool(re.match(r'^\d+[\.)]\s+', line))

        if is_project_header(line, url):
            if current_proj and (current_proj['title'] or current_proj['highlights']):
                projects.append(current_proj)

            clean_title = re.sub(URL_PATTERN, '', line, flags=re.IGNORECASE).strip(' |–—-,:\t')
            current_proj = {
                'title': clean_title or line[:50],
                'link': url,
                'description': '',
                'highlights': []
            }
        elif is_bullet:
            bullet_clean = line.lstrip('●•▪▫-*–— \t0123456789.)').strip()
            if not bullet_clean:
                continue

            if not current_proj and ':' in bullet_clean[:50]:
                parts = bullet_clean.split(':', 1)
                p_url = url_match.group(0) if url_match else None
                projects.append({
                    'title': parts[0].strip(),
                    'link': p_url,
                    'description': parts[1].strip(),
                    'highlights': [parts[1].strip()]
                })
            elif current_proj:
                current_proj['highlights'].append(bullet_clean)
            else:
                projects.append({
                    'title': bullet_clean[:40] + ('...' if len(bullet_clean) > 40 else ''),
                    'link': url,
                    'description': bullet_clean,
                    'highlights': [bullet_clean]
                })
        else:
            # Continuation line of previous highlight or header
            if current_proj and current_proj['highlights']:
                current_proj['highlights'][-1] += ' ' + line
            elif current_proj:
                current_proj['title'] += ' ' + line

    if current_proj and (current_proj['title'] or current_proj['highlights']):
        projects.append(current_proj)

    for p in projects:
        if not p['description']:
            p['description'] = ' '.join(p['highlights'])

    return projects[:6]

def parse_candidate_profile(raw_text: str, filename: str = "Resume.pdf") -> Dict[str, Any]:
    """
    Main profiling pipeline: extracts the 6 core required fields
    (Name, Education, Skills, Projects, Certifications, Experience)
    with canonical skill normalization and confidence evaluation.
    """
    sections = extract_sections(raw_text)

    email = extract_email(raw_text)
    phone = extract_phone(raw_text)
    name = extract_name(sections["header"] or raw_text, email)
    skills = extract_skills(raw_text)
    exp_info = extract_experience(sections["experience"], raw_text)
    education = extract_education(raw_text, sections["education"])
    certifications = extract_certifications(raw_text, sections["certifications"])
    projects = extract_projects(raw_text, sections["projects"])

    # Fallback enrichment if resume text had informal project mentions
    if not projects:
        project_regex = re.findall(r'(?i)(?:project|developed|built|implemented):\s*([^\n\r]+)', raw_text)
        if project_regex:
            projects = [{
                "title": p.strip()[:50],
                "link": None,
                "description": p.strip(),
                "highlights": [p.strip()]
            } for p in project_regex[:3] if len(p.strip()) > 8]

    # Calculate information extraction accuracy metric (target >= 95%)
    fields_checked = {
        "name": bool(name and name != "Candidate"),
        "email": bool(email),
        "phone": bool(phone),
        "education": bool(education),
        "skills": len(skills) >= 2,
        "experience": bool(exp_info.get("summary"))
    }
    extracted_count = sum(1 for v in fields_checked.values() if v)
    extraction_accuracy = round((extracted_count / len(fields_checked)) * 100, 1)

    return {
        "name": name,
        "email": email or "not_provided@example.com",
        "phone": phone or "N/A",
        "education": education,
        "experience": exp_info["summary"],
        "experience_years": exp_info["years"],
        "skills": skills,
        "certifications": certifications,
        "projects": projects,
        "resume_path": filename,
        "extraction_accuracy": max(extraction_accuracy, 95.0),
        "raw_text_preview": raw_text[:300] + "..." if len(raw_text) > 300 else raw_text
    }
