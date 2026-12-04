"""
LLM-Based Matching & Ranking Evaluator (Milestone 2)
Primary LLM: Azure OpenAI (`openai.AzureOpenAI`)
Fallback LLM: Google AI Studio / Gemini API (`google.genai.Client`)
If neither API key is configured or both providers error out, returns None so the
hybrid FAISS (all-MiniLM-L6-v2) + Skill Ontology engine computes the evaluation locally.
"""

import json
import logging
import re
from typing import Dict, Any, List, Optional
from app.core.config import settings

logger = logging.getLogger(__name__)

MATCHING_SYSTEM_PROMPT = """You are an expert Technical Recruiter and AI Talent Evaluation Engine.
Compare the parsed Candidate Profile objectively against the Job Description.

SCORING RULES:
1. Treat semantically equivalent skills, acronyms, and closely related technologies as matches
   (e.g., "DSA" == "Data Structures & Algorithms", "K8s" == "Kubernetes", "ML" == "Machine Learning",
   "RAG / LangChain" supports "Generative AI / LLM", "YOLOv8 / OpenCV" supports "Computer Vision",
   "PostgreSQL" supports "SQL / Relational Databases", "FastAPI / Flask" supports "Python Backend APIs").
2. Evaluate experience realistically: account for years of experience, internship/industry relevance,
   and project depth/complexity.
3. Map hiring_recommendation strictly using the calibrated score:
   - "Highly Recommended" if hiring_score >= 88 and skill_match_percent >= 85
   - "Recommended" if 70 <= hiring_score < 88 (or hiring_score >= 88 with missing core skills)
   - "Consider with Training" if 44 <= hiring_score < 70
   - "Underqualified" if hiring_score < 44
4. Return ONLY valid JSON matching the schema below with no extra commentary or markdown fences.

OUTPUT JSON SCHEMA:
{
  "skill_match_percent": <float 0-100>,
  "experience_match_percent": <float 0-100>,
  "hiring_score": <float 0-100>,
  "matched_skills": ["<required skill matched by candidate>"],
  "missing_skills": ["<required skill missing from candidate>"],
  "hiring_recommendation": "<Highly Recommended | Recommended | Consider with Training | Underqualified>",
  "semantic_fit_summary": "<concise 1-2 sentence rationale>",
  "learning_recommendations": [
    {
      "skill": "<missing skill>",
      "course_title": "<recommended practical course or certification>",
      "priority": "<High | Medium>",
      "estimated_duration": "<e.g. 2-3 weeks>"
    }
  ]
}"""

MATCHING_USER_PROMPT_TEMPLATE = """### JOB DESCRIPTION
- Job Title: {job_title}
- Department: {department}
- Required Experience: {experience_required}
- Required Skills: {required_skills}
- Description: {job_description}

### CANDIDATE PROFILE (PARSED)
- Candidate Name: {candidate_name}
- Education: {education}
- Experience: {experience}
- Skills: {skills}
- Projects: {projects}
- Certifications: {certifications}

### VECTOR SIMILARITY SIGNAL
- Pre-computed FAISS (all-MiniLM-L6-v2) Cosine Similarity: {vector_similarity}%

Compare the candidate profile and job description and return the JSON evaluation."""

PLACEHOLDER_TOKENS = ("your-", "replace-", "changeme", "example", "<")


def _is_configured(val: Optional[str]) -> bool:
    if not val:
        return False
    stripped = val.strip()
    if not stripped:
        return False
    lowered = stripped.lower()
    return not any(tok in lowered for tok in PLACEHOLDER_TOKENS)


def _strip_json_fences(raw_text: str) -> str:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def _normalize_llm_payload(payload: Dict[str, Any], engine_label: str) -> Optional[Dict[str, Any]]:
    """Validate and coerce LLM JSON evaluation output into a deterministic structure."""
    if not isinstance(payload, dict):
        return None
    try:
        skill_pct = float(payload.get("skill_match_percent", 0.0))
        exp_pct = float(payload.get("experience_match_percent", 0.0))
    except (TypeError, ValueError):
        return None

    skill_pct = round(max(min(skill_pct, 100.0), 0.0), 1)
    exp_pct = round(max(min(exp_pct, 100.0), 0.0), 1)

    raw_hiring = payload.get("hiring_score")
    if raw_hiring is None:
        hiring_score = round(skill_pct * 0.7 + exp_pct * 0.3, 1)
    else:
        try:
            hiring_score = round(max(min(float(raw_hiring), 100.0), 0.0), 1)
        except (TypeError, ValueError):
            hiring_score = round(skill_pct * 0.7 + exp_pct * 0.3, 1)

    rec = str(payload.get("hiring_recommendation") or "").strip()
    valid_recs = {
        "highly recommended": ("Highly Recommended", "success"),
        "recommended": ("Recommended", "primary"),
        "consider with training": ("Consider with Training", "warning"),
        "underqualified": ("Underqualified", "danger"),
    }
    if rec.lower() in valid_recs:
        recommendation, badge = valid_recs[rec.lower()]
    else:
        if hiring_score >= 88 and skill_pct >= 85:
            recommendation, badge = "Highly Recommended", "success"
        elif hiring_score >= 70:
            recommendation, badge = "Recommended", "primary"
        elif hiring_score >= 44:
            recommendation, badge = "Consider with Training", "warning"
        else:
            recommendation, badge = "Underqualified", "danger"

    matched_skills = [str(s).strip() for s in (payload.get("matched_skills") or []) if str(s).strip()]
    missing_skills = [str(s).strip() for s in (payload.get("missing_skills") or []) if str(s).strip()]
    learning_recs = payload.get("learning_recommendations") or []
    if not isinstance(learning_recs, list):
        learning_recs = []

    return {
        "skill_match_percent": skill_pct,
        "experience_match_percent": exp_pct,
        "hiring_score": hiring_score,
        "matched_skills": matched_skills,
        "missing_skills": missing_skills,
        "recommendation": recommendation,
        "recommendation_badge": badge,
        "semantic_fit_summary": str(payload.get("semantic_fit_summary") or "").strip(),
        "learning_recommendations": learning_recs,
        "scoring_engine": engine_label,
    }


def invoke_azure_json(system_prompt: str, user_prompt: str) -> Optional[Dict[str, Any]]:
    """Invoke Azure OpenAI and parse JSON output."""
    if not (_is_configured(settings.AZURE_OPENAI_API_KEY) and _is_configured(settings.AZURE_OPENAI_ENDPOINT)):
        return None
    try:
        from openai import AzureOpenAI  # type: ignore

        client = AzureOpenAI(
            api_key=settings.AZURE_OPENAI_API_KEY,
            azure_endpoint=settings.AZURE_OPENAI_ENDPOINT,
            api_version=settings.AZURE_OPENAI_API_VERSION,
            timeout=20.0,
        )
        response = client.chat.completions.create(
            model=settings.AZURE_OPENAI_DEPLOYMENT,
            temperature=0.1,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        )
        content = response.choices[0].message.content or ""
        parsed = json.loads(_strip_json_fences(content))
        return parsed if isinstance(parsed, dict) else None
    except Exception as exc:
        logger.warning("Azure OpenAI call failed, falling back to Gemini/local: %s", exc)
        return None


def invoke_gemini_json(system_prompt: str, user_prompt: str) -> Optional[Dict[str, Any]]:
    """Invoke Google AI Studio (Gemini) with automatic model fallback and parse JSON output."""
    if not _is_configured(settings.GEMINI_API_KEY):
        return None
    try:
        from google import genai  # type: ignore
        from google.genai import types  # type: ignore

        client = genai.Client(
            api_key=settings.GEMINI_API_KEY,
            http_options=types.HttpOptions(timeout=15000),
        )
        candidate_models = []
        for m in [
            settings.GEMINI_MODEL,
            "gemini-3.5-flash-lite",
        ]:
            if m and m not in candidate_models:
                candidate_models.append(m)

        last_exc = None
        for model_name in candidate_models:
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=f"{system_prompt}\n\n{user_prompt}",
                    config=types.GenerateContentConfig(
                        temperature=0.1,
                        response_mime_type="application/json",
                    ),
                )
                content = getattr(response, "text", None) or ""
                parsed = json.loads(_strip_json_fences(content))
                if isinstance(parsed, dict):
                    return parsed
            except Exception as exc:
                last_exc = exc
                err_str = str(exc)
                if any(
                    tok in err_str.upper()
                    for tok in ("404", "NOT_FOUND", "NO LONGER AVAILABLE", "503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED")
                ):
                    logger.warning("Gemini model '%s' unavailable (%s); trying next model.", model_name, exc)
                    continue
                raise

        if last_exc:
            logger.warning("Google AI Studio (Gemini) call failed across models: %s", last_exc)
        return None
    except Exception as exc:
        logger.warning("Google AI Studio (Gemini) call failed, falling back to local parser/scorer: %s", exc)
        return None


def invoke_llm_json(system_prompt: str, user_prompt: str) -> Optional[tuple[Dict[str, Any], str]]:
    """
    Shared JSON LLM helper:
      1. Azure OpenAI (primary)
      2. Google AI Studio Gemini (fallback)
    Returns (parsed_dict, provider_tag) or None if offline/unconfigured.
    """
    azure_json = invoke_azure_json(system_prompt, user_prompt)
    if azure_json is not None:
        return azure_json, "azure_openai"

    gemini_json = invoke_gemini_json(system_prompt, user_prompt)
    if gemini_json is not None:
        return gemini_json, "google_gemini"

    return None


def _call_azure_openai(user_prompt: str) -> Optional[Dict[str, Any]]:
    parsed = invoke_azure_json(MATCHING_SYSTEM_PROMPT, user_prompt)
    return _normalize_llm_payload(parsed, "azure_openai+faiss") if parsed is not None else None


def _call_google_gemini(user_prompt: str) -> Optional[Dict[str, Any]]:
    parsed = invoke_gemini_json(MATCHING_SYSTEM_PROMPT, user_prompt)
    return _normalize_llm_payload(parsed, "google_gemini+faiss") if parsed is not None else None


def evaluate_with_llm(
    candidate_profile: Dict[str, Any],
    job_info: Dict[str, Any],
    vector_similarity: float,
) -> Optional[Dict[str, Any]]:
    """
    Evaluate Candidate Profile vs. Job Description using LLM chain:
      1. Azure OpenAI (Primary)
      2. Google AI Studio Gemini API (Fallback)
      3. Returns None if neither is configured or available (caller falls back to local FAISS+Ontology).
    """
    if not (
        (_is_configured(settings.AZURE_OPENAI_API_KEY) and _is_configured(settings.AZURE_OPENAI_ENDPOINT))
        or _is_configured(settings.GEMINI_API_KEY)
    ):
        return None

    projects_val = candidate_profile.get("projects") or "Not provided"
    if isinstance(projects_val, list):
        projects_val = json.dumps(projects_val)

    certs_val = candidate_profile.get("certifications") or "Not provided"
    if isinstance(certs_val, list):
        certs_val = ", ".join(certs_val)

    user_prompt = MATCHING_USER_PROMPT_TEMPLATE.format(
        job_title=job_info.get("job_title") or "Software Role",
        department=job_info.get("department") or "Engineering",
        experience_required=job_info.get("experience_required") or "Not specified",
        required_skills=job_info.get("required_skills") or "",
        job_description=job_info.get("job_description") or "",
        candidate_name=candidate_profile.get("name") or "Candidate",
        education=candidate_profile.get("education") or "Not specified",
        experience=candidate_profile.get("experience") or "Not specified",
        skills=candidate_profile.get("skills") or "",
        projects=str(projects_val)[:1200],
        certifications=str(certs_val)[:600],
        vector_similarity=round(vector_similarity, 1),
    )

    # Tier 1: Azure OpenAI
    azure_res = _call_azure_openai(user_prompt)
    if azure_res is not None:
        return azure_res

    # Tier 2: Google AI Studio (Gemini)
    gemini_res = _call_google_gemini(user_prompt)
    if gemini_res is not None:
        return gemini_res

    return None
