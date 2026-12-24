"""
LLM-Based Matching & Ranking Evaluator (Milestone 2)
Primary LLM: Azure OpenAI (`openai.AzureOpenAI`)
Fallback LLM: Google AI Studio / Gemini API (`google.genai.Client`)
If neither API key is configured or both providers error out, returns None so the
hybrid FAISS (all-MiniLM-L6-v2) + Skill Ontology engine computes the evaluation locally.
"""

import copy
import hashlib
import json
import logging
import re
import threading
import time
from typing import Dict, Any, List, Optional, Tuple
from app.core.config import settings
from app.core.rate_limiter import SlidingWindowRateLimiter

logger = logging.getLogger(__name__)

_llm_quota_limiter = SlidingWindowRateLimiter()
_llm_cache_lock = threading.Lock()
_llm_response_cache: Dict[str, Tuple[float, str, Dict[str, Any]]] = {}
_LLM_CACHE_MAX_ENTRIES = 128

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
        import time
        from google import genai  # type: ignore
        from google.genai import types  # type: ignore

        client = genai.Client(
            api_key=settings.GEMINI_API_KEY,
            http_options=types.HttpOptions(timeout=25000),
        )
        base_models = []
        for m in [settings.GEMINI_MODEL, "gemini-3.5-flash-lite"]:
            if m and m not in base_models:
                base_models.append(m)

        # Try primary -> lite, then one short backoff retry on lite for transient 503/504 spikes
        candidate_attempts = [(m, 0.0) for m in base_models] + [("gemini-3.5-flash-lite", 0.8)]
        retryable_tokens = (
            "404", "NOT_FOUND", "NO LONGER AVAILABLE",
            "503", "UNAVAILABLE",
            "504", "DEADLINE_EXCEEDED", "TIMEOUT", "TIMED OUT",
            "429", "RESOURCE_EXHAUSTED",
            "400", "INVALID_ARGUMENT",
        )

        last_exc = None
        for model_name, backoff_sec in candidate_attempts:
            if backoff_sec > 0:
                time.sleep(backoff_sec)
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
                    print(f"[LLM] Google AI Studio (Gemini) succeeded with model '{model_name}'", flush=True)
                    return parsed
            except Exception as exc:
                last_exc = exc
                err_str = str(exc)
                if any(tok in err_str.upper() for tok in retryable_tokens):
                    logger.warning("Gemini model '%s' failed (%s); trying next attempt.", model_name, exc)
                    continue
                raise

        if last_exc:
            logger.warning("Google AI Studio (Gemini) call failed across models: %s", last_exc)
        return None
    except Exception as exc:
        logger.warning("Google AI Studio (Gemini) call failed, falling back to local parser/scorer: %s", exc)
        return None


def transcribe_audio_bytes(
    audio_bytes: bytes,
    mime_type: str = "audio/webm",
    context_hint: str = "",
) -> Tuple[Optional[str], str]:
    """
    Transcribe spoken interview audio verbatim using Gemini multimodal audio input.
    Preserves technical jargon and natural filler words ('um', 'uh', 'like', 'you know')
    so downstream Voice Screening telemetry stays accurate.
    Returns (transcript_text_or_None, engine_label).
    """
    if not audio_bytes:
        return None, "empty_audio"
    if not _is_configured(settings.GEMINI_API_KEY):
        return None, "unavailable"

    # Check sliding-window LLM quota so audio retries cannot burn quota
    allowed_min, _, _ = _llm_quota_limiter.check("llm:global:min", settings.LLM_MAX_CALLS_PER_MIN, 60)
    if not allowed_min:
        return None, "rate_limited"
    allowed_hr, _, _ = _llm_quota_limiter.check("llm:global:hour", settings.LLM_MAX_CALLS_PER_HOUR, 3600)
    if not allowed_hr:
        return None, "rate_limited"

    clean_mime = (mime_type or "audio/webm").split(";")[0].strip().lower()
    if clean_mime not in ("audio/webm", "audio/wav", "audio/x-wav", "audio/mp3", "audio/mpeg", "audio/ogg", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/flac"):
        clean_mime = "audio/webm"
    if clean_mime == "audio/x-wav":
        clean_mime = "audio/wav"
    if clean_mime in ("audio/mp3",):
        clean_mime = "audio/mpeg"
    if clean_mime in ("audio/m4a", "audio/x-m4a"):
        clean_mime = "audio/mp4"

    hint_line = (
        f"Technical/domain vocabulary that may appear: {context_hint.strip()[:400]}.\n"
        if (context_hint or "").strip()
        else ""
    )
    prompt = (
        "Transcribe the spoken audio into accurate plain English text.\n"
        "Rules:\n"
        "- Return ONLY the verbatim transcript text (no labels, quotes, timestamps, or markdown).\n"
        "- Do NOT summarize, paraphrase, or remove filler words like 'um', 'uh', 'like', 'you know', 'basically'.\n"
        "- Spell technical terms accurately when spoken (e.g., Python, PyTorch, FastAPI, FAISS, SQL, Kubernetes, API, CI/CD, Git, React, Docker, ML, AI).\n"
        "- If there is no clear speech (only silence or noise), return an empty string.\n"
        f"{hint_line}"
    )

    try:
        from google import genai  # type: ignore
        from google.genai import types  # type: ignore

        client = genai.Client(
            api_key=settings.GEMINI_API_KEY,
            http_options=types.HttpOptions(timeout=30000),
        )
        base_models = []
        for m in [settings.GEMINI_MODEL, "gemini-3.5-flash-lite"]:
            if m and m not in base_models:
                base_models.append(m)

        audio_part = types.Part.from_bytes(data=audio_bytes, mime_type=clean_mime)
        for model_name in base_models:
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=[prompt, audio_part],
                    config=types.GenerateContentConfig(temperature=0.0),
                )
                text = (getattr(response, "text", None) or "").strip()
                # Strip accidental surrounding quotes
                if len(text) >= 2 and text[0] == text[-1] and text[0] in ('"', "'"):
                    text = text[1:-1].strip()
                return text, f"google_gemini ({model_name})"
            except Exception as exc:
                logger.warning("Gemini audio transcription failed on '%s': %s", model_name, exc)
                continue
        return None, "failed"
    except Exception as exc:
        logger.warning("Gemini audio transcription error: %s", exc)
        return None, "failed"


def _prompt_cache_key(system_prompt: str, user_prompt: str) -> str:
    payload = f"{system_prompt}\n---\n{user_prompt}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def _get_cached_llm(cache_key: str) -> Optional[Tuple[Dict[str, Any], str]]:
    ttl = getattr(settings, "LLM_CACHE_TTL_SECONDS", 300)
    if ttl <= 0:
        return None
    now = time.monotonic()
    with _llm_cache_lock:
        entry = _llm_response_cache.get(cache_key)
        if not entry:
            return None
        expires_at, provider_tag, parsed = entry
        if now >= expires_at:
            del _llm_response_cache[cache_key]
            return None
        return copy.deepcopy(parsed), provider_tag


def _set_cached_llm(cache_key: str, provider_tag: str, parsed: Dict[str, Any]) -> None:
    ttl = getattr(settings, "LLM_CACHE_TTL_SECONDS", 300)
    if ttl <= 0:
        return
    now = time.monotonic()
    with _llm_cache_lock:
        if len(_llm_response_cache) >= _LLM_CACHE_MAX_ENTRIES:
            expired = [k for k, (exp, _, _) in _llm_response_cache.items() if now >= exp]
            for k in expired:
                del _llm_response_cache[k]
            if len(_llm_response_cache) >= _LLM_CACHE_MAX_ENTRIES:
                oldest_key = next(iter(_llm_response_cache))
                del _llm_response_cache[oldest_key]
        _llm_response_cache[cache_key] = (now + ttl, provider_tag, copy.deepcopy(parsed))


def _consume_llm_quota() -> bool:
    if not getattr(settings, "RATE_LIMIT_ENABLED", True):
        return True
    per_min = getattr(settings, "LLM_MAX_CALLS_PER_MIN", 15)
    per_hr = getattr(settings, "LLM_MAX_CALLS_PER_HOUR", 200)

    ok_min, _, retry_min = _llm_quota_limiter.check("llm:global:min", per_min, 60)
    if not ok_min:
        print(
            f"[LLM Rate Limit] Per-minute cap ({per_min}/min) reached; falling back locally for {retry_min}s.",
            flush=True,
        )
        return False

    ok_hr, _, retry_hr = _llm_quota_limiter.check("llm:global:hr", per_hr, 3600)
    if not ok_hr:
        print(
            f"[LLM Rate Limit] Hourly cap ({per_hr}/hr) reached; falling back locally for {retry_hr}s.",
            flush=True,
        )
        return False

    return True


def reset_llm_guards() -> None:
    """Clear in-memory LLM response cache and quota counters (used by tests)."""
    _llm_quota_limiter.reset()
    with _llm_cache_lock:
        _llm_response_cache.clear()


def invoke_llm_json(
    system_prompt: str,
    user_prompt: str,
    bypass_cache: bool = False,
) -> Optional[tuple[Dict[str, Any], str]]:
    """
    Shared JSON LLM helper with prompt deduplication cache and sliding-window token protection:
      1. Return TTL-cached response if identical prompt was recently evaluated (0 tokens spent)
      2. Enforce LLM_MAX_CALLS_PER_MIN and LLM_MAX_CALLS_PER_HOUR before hitting paid APIs
      3. Azure OpenAI (primary) -> Google AI Studio Gemini (fallback)
    Returns (parsed_dict, provider_tag) or None if offline/unconfigured/rate-limited.
    """
    azure_ready = _is_configured(settings.AZURE_OPENAI_API_KEY) and _is_configured(settings.AZURE_OPENAI_ENDPOINT)
    gemini_ready = _is_configured(settings.GEMINI_API_KEY)
    if not (azure_ready or gemini_ready):
        return None

    cache_key = _prompt_cache_key(system_prompt, user_prompt)
    if not bypass_cache:
        cached = _get_cached_llm(cache_key)
        if cached is not None:
            return cached

    if not _consume_llm_quota():
        return None

    azure_json = invoke_azure_json(system_prompt, user_prompt)
    if azure_json is not None:
        _set_cached_llm(cache_key, "azure_openai", azure_json)
        return azure_json, "azure_openai"

    gemini_json = invoke_gemini_json(system_prompt, user_prompt)
    if gemini_json is not None:
        _set_cached_llm(cache_key, "google_gemini", gemini_json)
        return gemini_json, "google_gemini"

    return None


def evaluate_with_llm(
    candidate_profile: Dict[str, Any],
    job_info: Dict[str, Any],
    vector_similarity: float,
    bypass_cache: bool = False,
) -> Optional[Dict[str, Any]]:
    """
    Evaluate Candidate Profile vs. Job Description using guarded LLM chain:
      1. Azure OpenAI (Primary)
      2. Google AI Studio Gemini API (Fallback)
      3. Returns None if neither is configured, rate-limited, or unavailable (caller falls back to FAISS+Ontology).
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

    llm_out = invoke_llm_json(MATCHING_SYSTEM_PROMPT, user_prompt, bypass_cache=bypass_cache)
    if llm_out is None:
        return None

    parsed, provider = llm_out
    engine_label = f"{provider}+faiss"
    return _normalize_llm_payload(parsed, engine_label)
