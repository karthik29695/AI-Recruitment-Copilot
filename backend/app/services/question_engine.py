"""
AI-Powered Multi-Role & Difficulty-Based Interview Question Generator (Milestone 3).
Supports:
  1. Role-specific question tracks across 9 job families + general engineering
  2. Explicit difficulty targeting: Basic, Intermediate, Advanced, or Mixed (progressive)
  3. Project-grounded & skill-gap verification personalization
  4. Optional Azure OpenAI / Google Gemini generation via guarded `invoke_llm_json`
"""

import json
import re
from typing import Any, Dict, List, Optional, Tuple

from app.services.llm_matcher import invoke_llm_json

VALID_DIFFICULTIES = ("Basic", "Intermediate", "Advanced", "Mixed")

DIFFICULTY_ALIASES = {
    "basic": "Basic",
    "easy": "Basic",
    "beginner": "Basic",
    "fresher": "Basic",
    "intermediate": "Intermediate",
    "medium": "Intermediate",
    "mid": "Intermediate",
    "advanced": "Advanced",
    "hard": "Advanced",
    "senior": "Advanced",
    "mixed": "Mixed",
    "adaptive": "Mixed",
}

ROLE_TRACK_KEYWORDS: List[Tuple[str, Tuple[str, ...]]] = [
    ("ai_ml", ("machine learning", "deep learning", "artificial intelligence", "ai ", "ml ", "nlp", "computer vision", "data scientist", "genai", "llm")),
    ("data_engineering", ("data engineer", "analytics", "etl", "spark", "kafka", "snowflake", "warehouse", "bi ", "tableau", "power bi")),
    ("cloud_devops", ("cloud", "devops", "sre", "site reliability", "kubernetes", "infrastructure", "platform engineer", "aws", "azure", "gcp")),
    ("frontend", ("frontend", "front-end", "react", "angular", "vue", "ui engineer", "web developer")),
    ("backend", ("backend", "back-end", "api engineer", "fastapi", "django", "spring", "microservices", "systems engineer")),
    ("full_stack", ("full stack", "full-stack", "fullstack", "software engineer", "software developer", "sde", "swe")),
    ("qa_security", ("qa", "quality assurance", "test", "sdet", "security", "cyber", "appsec", "devsecops")),
    ("hr_people", ("human resources", "hr", "employment equity", "talent acquisition", "people operations", "recruiter", "hrbp")),
    ("product_management", ("product manager", "engineering manager", "program manager", "tech lead", "scrum", "architect")),
]

# Each track provides tiered questions keyed by difficulty -> list of question templates.
ROLE_QUESTION_BANK: Dict[str, Dict[str, List[Dict[str, Any]]]] = {
    "ai_ml": {
        "Basic": [
            {
                "question_text": "What core concepts and workflows make {top_skill} effective for supervised learning problems, and how do you avoid overfitting on small datasets?",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["train-validation split", "regularization", "overfitting", "cross-validation", "baseline metrics"],
            },
            {
                "question_text": "When preparing raw data for a {second_skill} model, what preprocessing checks do you run before training?",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["missing values", "feature scaling", "data leakage", "class imbalance", "encoding"],
            },
        ],
        "Intermediate": [
            {
                "question_text": "Describe how you used {top_skill} in a real model pipeline to improve precision/recall or throughput. Which evaluation metrics guided your iteration?",
                "category": "Technical",
                "response_time": "3-5 min response",
                "expected_topics": ["evaluation metrics", "feature engineering", "hyperparameter tuning", "error analysis", "latency"],
            },
            {
                "question_text": "How would you design a retraining and drift-monitoring loop for a {second_skill} service whose predictions gradually degrade in production?",
                "category": "Scenario-based",
                "response_time": "4-5 min response",
                "expected_topics": ["data drift", "concept drift", "monitoring telemetry", "shadow deployment", "rollback"],
            },
        ],
        "Advanced": [
            {
                "question_text": "Architect a low-latency (<150ms p95) hybrid {top_skill} and {second_skill} inference platform handling bursty traffic. How do you balance batching, quantization/caching, and model versioning?",
                "category": "Scenario-based",
                "response_time": "4-6 min response",
                "expected_topics": ["p95 latency", "vector caching", "quantization or distillation", "canary rollout", "GPU utilization"],
            },
        ],
    },
    "data_engineering": {
        "Basic": [
            {
                "question_text": "Explain the difference between batch ETL and streaming ingestion when working with {top_skill}, and when you would choose each.",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["latency requirements", "batch vs stream", "idempotency", "schema validation"],
            },
        ],
        "Intermediate": [
            {
                "question_text": "Using {top_skill} and {second_skill}, how would you handle late-arriving events, deduplication, and schema evolution without breaking downstream dashboards?",
                "category": "Technical",
                "response_time": "3-5 min response",
                "expected_topics": ["watermarking", "idempotent upsert", "schema registry", "partitioning", "dead-letter queue"],
            },
        ],
        "Advanced": [
            {
                "question_text": "A daily {top_skill} pipeline suddenly takes 4x longer and saturates warehouse I/O. Walk through how you diagnose skew, optimize partitioning/clustering, and guarantee SLA compliance.",
                "category": "Scenario-based",
                "response_time": "4-6 min response",
                "expected_topics": ["data skew", "partition pruning", "compaction", "backpressure", "SLA observability"],
            },
        ],
    },
    "cloud_devops": {
        "Basic": [
            {
                "question_text": "Walk through the key stages of a CI/CD pipeline built around {top_skill}, and explain what automated checks block an unsafe deployment.",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["linting and unit tests", "security scan", "artifact versioning", "staging gate"],
            },
        ],
        "Intermediate": [
            {
                "question_text": "How do you implement zero-downtime blue/green or canary rollouts using {top_skill} and {second_skill} with automated health probes?",
                "category": "Technical",
                "response_time": "3-5 min response",
                "expected_topics": ["readiness vs liveness probes", "canary traffic split", "automated rollback", "observability"],
            },
        ],
        "Advanced": [
            {
                "question_text": "During peak traffic, cascading timeouts hit your multi-zone {top_skill} cluster. How do you triage root cause, protect stateful dependencies, and prevent recurrence?",
                "category": "Scenario-based",
                "response_time": "4-6 min response",
                "expected_topics": ["circuit breakers", "autoscaling", "distributed tracing", "blast radius", "postmortem"],
            },
        ],
    },
    "frontend": {
        "Basic": [
            {
                "question_text": "In {top_skill}, how do component state, props, and lifecycle effects interact, and how do you structure reusable UI components cleanly?",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["state vs props", "unidirectional data flow", "component composition", "accessibility"],
            },
        ],
        "Intermediate": [
            {
                "question_text": "Explain your approach to state management, async request race-condition cancellation, and render performance optimization in {top_skill} apps.",
                "category": "Technical",
                "response_time": "3-5 min response",
                "expected_topics": ["memoization", "request cancellation", "stale closure", "bundle splitting", "error boundaries"],
            },
        ],
        "Advanced": [
            {
                "question_text": "Design a resilient {top_skill} + {second_skill} web architecture supporting optimistic updates, offline recovery, strict WCAG accessibility, and sub-second LCP.",
                "category": "Scenario-based",
                "response_time": "4-6 min response",
                "expected_topics": ["optimistic UI", "cache invalidation", "core web vitals", "accessibility", "CSP security"],
            },
        ],
    },
    "backend": {
        "Basic": [
            {
                "question_text": "How do you structure RESTful API endpoints, validation, and proper HTTP status codes when building services with {top_skill}?",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["schema validation", "status codes", "idempotency", "pagination", "error handling"],
            },
        ],
        "Intermediate": [
            {
                "question_text": "Using {top_skill} and {second_skill}, how do you prevent N+1 queries, enforce rate limiting, and keep authentication/authorization secure across routes?",
                "category": "Technical",
                "response_time": "3-5 min response",
                "expected_topics": ["query indexing", "eager loading", "sliding-window rate limit", "RBAC", "connection pooling"],
            },
        ],
        "Advanced": [
            {
                "question_text": "Design a fault-tolerant, horizontally scalable {top_skill} backend handling asynchronous jobs, distributed locking, and graceful degradation when downstream APIs throttle.",
                "category": "Scenario-based",
                "response_time": "4-6 min response",
                "expected_topics": ["async queues", "idempotency keys", "backoff and jitter", "circuit breaker", "CAP trade-offs"],
            },
        ],
    },
    "full_stack": {
        "Basic": [
            {
                "question_text": "Trace what happens end-to-end when a user submits a form in a {top_skill} frontend talking to a {second_skill} backend and database.",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["CORS", "auth token", "validation", "SQL transaction", "response handling"],
            },
        ],
        "Intermediate": [
            {
                "question_text": "How do you maintain API contract safety, clean error propagation, and database schema migrations across {top_skill} and {second_skill}?",
                "category": "Technical",
                "response_time": "3-5 min response",
                "expected_topics": ["typed contracts", "schema migrations", "structured logging", "end-to-end testing"],
            },
        ],
        "Advanced": [
            {
                "question_text": "You are scaling a multi-tenant {top_skill} & {second_skill} SaaS product from 1k to 100k concurrent users. Which bottlenecks do you tackle first across client, API, and DB?",
                "category": "Scenario-based",
                "response_time": "4-6 min response",
                "expected_topics": ["tenant isolation", "caching layer", "read replicas", "CDN", "observability"],
            },
        ],
    },
    "qa_security": {
        "Basic": [
            {
                "question_text": "Differentiate unit, integration, and end-to-end tests when testing workflows built with {top_skill}, and explain how you prioritize test coverage.",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["test pyramid", "mocking boundaries", "regression suite", "edge cases"],
            },
        ],
        "Intermediate": [
            {
                "question_text": "How do you audit a web application using {top_skill} for OWASP Top 10 risks such as broken access control, injection, and insecure file uploads?",
                "category": "Technical",
                "response_time": "3-5 min response",
                "expected_topics": ["authorization checks", "parameterized queries", "file validation", "automated security tests"],
            },
        ],
        "Advanced": [
            {
                "question_text": "Design an automated quality & security gate using {top_skill} and {second_skill} that catches flaky tests, performance regressions, and secret leaks before production.",
                "category": "Scenario-based",
                "response_time": "4-6 min response",
                "expected_topics": ["CI gates", "SAST/DAST", "deterministic fixtures", "load testing", "MTTR"],
            },
        ],
    },
    "hr_people": {
        "Basic": [
            {
                "question_text": "What core compliance, equity, and structured documentation standards guide your approach to {top_skill} during recruitment?",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["structured rubrics", "equal opportunity", "audit trail", "bias mitigation"],
            },
        ],
        "Intermediate": [
            {
                "question_text": "How do you use {top_skill} and {second_skill} data to diagnose hiring funnel bottlenecks, improve diversity representation, and partner effectively with hiring managers?",
                "category": "Scenario-based",
                "response_time": "3-5 min response",
                "expected_topics": ["funnel metrics", "adverse impact analysis", "stakeholder alignment", "time-to-fill"],
            },
        ],
        "Advanced": [
            {
                "question_text": "You discover disparate pass-through rates across departments in an organization-wide audit. How do you investigate root causes, redesign interview calibration, and present a remediation roadmap?",
                "category": "Scenario-based",
                "response_time": "4-6 min response",
                "expected_topics": ["statistical parity", "calibrated scorecards", "executive reporting", "policy change"],
            },
        ],
    },
    "product_management": {
        "Basic": [
            {
                "question_text": "How do you translate user pain points around {top_skill} into measurable product requirements and clear acceptance criteria?",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["problem framing", "success metrics", "user stories", "prioritization"],
            },
        ],
        "Intermediate": [
            {
                "question_text": "Walk through a difficult trade-off you managed between engineering velocity, technical debt, and customer-facing scope using {top_skill} metrics.",
                "category": "Scenario-based",
                "response_time": "3-5 min response",
                "expected_topics": ["RICE or impact-effort", "North Star KPI", "stakeholder buy-in", "risk mitigation"],
            },
        ],
        "Advanced": [
            {
                "question_text": "Launch an AI-driven workflow feature where precision/latency trade-offs directly affect user trust. How do you structure staged rollouts, guardrails, and ROI measurement?",
                "category": "Scenario-based",
                "response_time": "4-6 min response",
                "expected_topics": ["human-in-the-loop", "A/B experimentation", "guardrail metrics", "unit economics"],
            },
        ],
    },
    "general": {
        "Basic": [
            {
                "question_text": "Explain core principles you apply when working with {top_skill} and how you verify correctness before merging code.",
                "category": "Technical",
                "response_time": "2-3 min response",
                "expected_topics": ["clean abstractions", "edge-case testing", "code review", "documentation"],
            },
        ],
        "Intermediate": [
            {
                "question_text": "Describe a non-trivial technical challenge you solved using {top_skill}. What alternatives did you evaluate and why did your solution work?",
                "category": "Technical",
                "response_time": "3-5 min response",
                "expected_topics": ["trade-off analysis", "debugging methodology", "measurability", "maintainability"],
            },
        ],
        "Advanced": [
            {
                "question_text": "In a distributed workflow spanning {top_skill} and {second_skill}, how do you ensure reliability, observability, and graceful degradation under partial failure?",
                "category": "Scenario-based",
                "response_time": "4-6 min response",
                "expected_topics": ["fault isolation", "retries with backoff", "metrics and tracing", "consistency guarantees"],
            },
        ],
    },
}


def normalize_difficulty(difficulty: Optional[str]) -> str:
    if not difficulty:
        return "Mixed"
    cleaned = difficulty.strip().lower()
    return DIFFICULTY_ALIASES.get(cleaned, "Mixed")


def detect_role_track(job_title: str) -> str:
    lower = f" {(job_title or '').lower()} "
    for track, keywords in ROLE_TRACK_KEYWORDS:
        if any(kw in lower for kw in keywords):
            return track
    return "general"


def _extract_project_titles(candidate_projects: Any) -> List[str]:
    if not candidate_projects:
        return []
    if isinstance(candidate_projects, str):
        try:
            parsed = json.loads(candidate_projects)
            if isinstance(parsed, list):
                candidate_projects = parsed
        except Exception:
            return [p.strip() for p in re.split(r"[;\n]+", candidate_projects) if p.strip()][:3]
    titles = []
    if isinstance(candidate_projects, list):
        for item in candidate_projects:
            if isinstance(item, dict) and item.get("title"):
                titles.append(str(item["title"]).strip())
            elif isinstance(item, str) and item.strip():
                titles.append(item.strip())
    return titles[:3]


def _difficulty_sequence(difficulty: str, count: int) -> List[str]:
    if difficulty in ("Basic", "Intermediate", "Advanced"):
        return [difficulty] * count
    # Mixed: progressive ramp Basic -> Intermediate -> Advanced
    pattern = ["Basic", "Intermediate", "Intermediate", "Advanced", "Advanced"]
    return [pattern[i % len(pattern)] for i in range(count)]


def _generate_with_llm(
    job_title: str,
    required_skills: List[str],
    missing_skills: List[str],
    difficulty: str,
    project_titles: List[str],
    num_questions: int,
) -> Optional[List[Dict[str, Any]]]:
    system_prompt = """You are a Senior Technical Interview Architect.
Generate role-specific, difficulty-calibrated interview questions as strict JSON.
Return ONLY JSON in this schema:
{
  "questions": [
    {
      "question_text": "<concise clear question>",
      "difficulty_level": "<Basic | Intermediate | Advanced>",
      "category": "<Technical | Scenario-based | Skill Gap Verification | Behavioral | Project Deep-Dive>",
      "response_time": "<2-3 min response | 3-5 min response | 4-6 min response>",
      "expected_topics": ["<key concept 1>", "<key concept 2>", "<key concept 3>"]
    }
  ]
}"""
    user_prompt = (
        f"Job Title: {job_title}\n"
        f"Requested Difficulty Mode: {difficulty} "
        f"({'progress from Basic to Advanced' if difficulty == 'Mixed' else f'all questions must be {difficulty} level'})\n"
        f"Required Skills: {', '.join(required_skills[:10]) or 'General Software Engineering'}\n"
        f"Missing / Gap Skills: {', '.join(missing_skills[:5]) or 'None'}\n"
        f"Candidate Projects: {', '.join(project_titles) or 'Not provided'}\n"
        f"Number of Questions: {num_questions}"
    )

    res = invoke_llm_json(system_prompt, user_prompt)
    if not res:
        return None
    payload, _ = res
    raw_qs = payload.get("questions") if isinstance(payload, dict) else None
    if not isinstance(raw_qs, list) or not raw_qs:
        return None

    validated: List[Dict[str, Any]] = []
    for idx, q in enumerate(raw_qs[:num_questions]):
        if not isinstance(q, dict) or not str(q.get("question_text") or "").strip():
            continue
        q_diff = normalize_difficulty(str(q.get("difficulty_level") or ""))
        if difficulty in ("Basic", "Intermediate", "Advanced"):
            q_diff = difficulty
        elif q_diff == "Mixed":
            q_diff = _difficulty_sequence("Mixed", num_questions)[idx]
        expected = [str(t).strip() for t in (q.get("expected_topics") or []) if str(t).strip()]
        if not expected:
            expected = required_skills[:3] or ["problem solving", "trade-offs"]
        validated.append(
            {
                "question_text": str(q["question_text"]).strip(),
                "difficulty_level": q_diff,
                "category": str(q.get("category") or "Technical").strip(),
                "response_time": str(q.get("response_time") or "3-5 min response").strip(),
                "expected_topics": expected[:5],
                "source": "ai_llm",
            }
        )
    return validated if len(validated) >= min(3, num_questions) else None


def generate_interview_questions_for_role(
    job_title: str,
    required_skills: List[str],
    missing_skills: Optional[List[str]] = None,
    difficulty: str = "Mixed",
    candidate_projects: Any = None,
    num_questions: int = 5,
    use_llm: bool = False,
) -> List[Dict[str, Any]]:
    """
    Generate customized role-specific & difficulty-calibrated interview questions.
    Maintains backward compatibility with legacy `(job_title, required_skills, missing_skills)` calls.
    """
    norm_diff = normalize_difficulty(difficulty)
    missing_list = list(missing_skills or [])
    req_list = [s.strip() for s in (required_skills or []) if str(s).strip()]
    project_titles = _extract_project_titles(candidate_projects)
    num_q = max(3, min(int(num_questions or 5), 8))

    if use_llm:
        llm_qs = _generate_with_llm(
            job_title=job_title or "Software Role",
            required_skills=req_list,
            missing_skills=missing_list,
            difficulty=norm_diff,
            project_titles=project_titles,
            num_questions=num_q,
        )
        if llm_qs:
            return llm_qs

    track = detect_role_track(job_title)
    bank = ROLE_QUESTION_BANK.get(track, ROLE_QUESTION_BANK["general"])
    top_skill = req_list[0] if req_list else "software engineering"
    second_skill = req_list[1] if len(req_list) > 1 else "system design"
    third_skill = req_list[2] if len(req_list) > 2 else second_skill

    diff_plan = _difficulty_sequence(norm_diff, num_q)
    questions: List[Dict[str, Any]] = []
    used_texts = set()
    used_templates = set()

    # 1. Pick distinct role + difficulty core technical/scenario questions
    for tier_idx, target_tier in enumerate(diff_plan[: max(2, num_q - 2)]):
        pool = list(bank.get(target_tier) or [])
        for g_tmpl in ROLE_QUESTION_BANK["general"].get(target_tier, []):
            if g_tmpl not in pool:
                pool.append(g_tmpl)

        chosen_tmpl = None
        for cand_tmpl in pool:
            sig = (target_tier, cand_tmpl["question_text"])
            if sig not in used_templates:
                chosen_tmpl = cand_tmpl
                used_templates.add(sig)
                break

        if chosen_tmpl is None:
            continue

        skill_a = top_skill if tier_idx % 2 == 0 else second_skill
        skill_b = second_skill if tier_idx % 2 == 0 else third_skill
        text = chosen_tmpl["question_text"].format(
            top_skill=skill_a,
            second_skill=skill_b,
            role=job_title or "this role",
        )
        if text not in used_texts:
            used_texts.add(text)
            questions.append(
                {
                    "question_text": text,
                    "difficulty_level": target_tier,
                    "category": chosen_tmpl["category"],
                    "response_time": chosen_tmpl["response_time"],
                    "expected_topics": list(chosen_tmpl["expected_topics"]) + [skill_a],
                    "source": "role_engine",
                }
            )

    # 2. Candidate project deep-dive if portfolio projects are available
    if project_titles and len(questions) < num_q:
        proj_tier = diff_plan[len(questions)]
        proj_name = project_titles[0]
        questions.append(
            {
                "question_text": (
                    f"In your project '{proj_name}', walk through a key architectural or debugging decision you made with {top_skill}. "
                    + ("What scalability trade-offs would you revisit at 10x scale?" if proj_tier == "Advanced" else "How did you verify the outcome?")
                ),
                "difficulty_level": proj_tier,
                "category": "Project Deep-Dive",
                "response_time": "3-5 min response",
                "expected_topics": [proj_name, top_skill, "architecture decision", "verification"],
                "source": "role_engine",
            }
        )

    # 3. Targeted skill-gap verification question when missing skills exist
    if missing_list and len(questions) < num_q:
        gap_tier = diff_plan[len(questions)]
        gap_skill = missing_list[0]
        if gap_tier == "Basic":
            gap_q = f"This role expects familiarity with {gap_skill}. What foundational principles of {gap_skill} do you know, and how does your experience with {top_skill} carry over?"
        elif gap_tier == "Advanced":
            gap_q = f"While {gap_skill} is listed as a gap on your profile, how would you apply first-principles thinking from {top_skill} to design or troubleshoot a production {gap_skill} component?"
        else:
            gap_q = f"The job specification emphasizes {gap_skill}. While your resume highlights {top_skill}, have you had exposure to {gap_skill} or related paradigms, and how would you ramp up quickly?"
        questions.append(
            {
                "question_text": gap_q,
                "difficulty_level": gap_tier,
                "category": "Skill Gap Verification",
                "response_time": "2-4 min response",
                "expected_topics": [gap_skill, top_skill, "learning agility", "transferable concepts"],
                "source": "role_engine",
            }
        )

    # 4. Behavioral / Communication question calibrated by difficulty
    while len(questions) < num_q:
        beh_tier = diff_plan[len(questions)]
        if len(questions) == num_q - 1:
            if beh_tier == "Advanced":
                beh_text = f"Tell me about a high-stakes disagreement on technical or operational strategy for a {job_title or 'team'} initiative. How did you align stakeholders and measure the final impact?"
            elif beh_tier == "Basic":
                beh_text = "Describe a time you received constructive technical feedback or encountered an unexpected blocker. How did you respond and what did you learn?"
            else:
                beh_text = "Tell me about a time when you had to explain complex technical concepts or trade-offs to non-technical stakeholders. How did you ensure alignment?"
            beh_q = {
                "question_text": beh_text,
                "difficulty_level": beh_tier,
                "category": "Behavioral",
                "response_time": "2-4 min response",
                "expected_topics": ["STAR method", "stakeholder alignment", "clear trade-offs", "measurable outcome"],
                "source": "role_engine",
            }
            if beh_text not in used_texts:
                used_texts.add(beh_text)
                questions.append(beh_q)
                continue

        # Additional role/skill depth question if num_questions > 4 and no gaps/projects
        extra_skill = req_list[len(questions) % len(req_list)] if req_list else top_skill
        extra_text = f"In the context of a {job_title or 'technical'} role, how would you benchmark, debug, and document solutions built with {extra_skill} at {beh_tier.lower()} complexity?"
        questions.append(
            {
                "question_text": extra_text,
                "difficulty_level": beh_tier,
                "category": "Technical",
                "response_time": "3-5 min response",
                "expected_topics": [extra_skill, "benchmarking", "debugging", "documentation"],
                "source": "role_engine",
            }
        )

    return questions[:num_q]


# =========================================================================
# MODE 2: MULTIPLE CHOICE QUESTIONS (MCQ) GENERATOR
# =========================================================================

MCQ_BANK: Dict[str, List[Dict[str, Any]]] = {
    "ai_ml": [
        {
            "difficulty_level": "Basic",
            "category": "Technical MCQ",
            "question_text": "Which technique directly prevents data leakage when standardizing numerical features in an ML pipeline?",
            "options": [
                {"id": "A", "text": "Fit StandardScaler on the full dataset before splitting train and test sets"},
                {"id": "B", "text": "Fit StandardScaler only on the training split and call transform() on validation/test splits"},
                {"id": "C", "text": "Normalize labels y before splitting features X"},
                {"id": "D", "text": "Replace missing values with the global test-set mean"},
            ],
            "correct_option": "B",
            "explanation": "Fitting preprocessing transformers exclusively on training data ensures test distribution statistics never leak into training.",
            "expected_topics": ["data leakage", "feature scaling", "train-test split"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Technical MCQ",
            "question_text": "Why does FAISS IndexFlatIP produce cosine similarity when embeddings from all-MiniLM-L6-v2 are L2-normalized?",
            "options": [
                {"id": "A", "text": "Inner product of unit-length vectors equals the cosine of the angle between them"},
                {"id": "B", "text": "IndexFlatIP computes Manhattan L1 distance divided by dimensionality"},
                {"id": "C", "text": "L2 normalization sorts vectors lexicographically inside FAISS"},
                {"id": "D", "text": "IndexFlatIP converts sparse TF-IDF matrices into integer hashes"},
            ],
            "correct_option": "A",
            "explanation": "For unit vectors ||a|| = ||b|| = 1, dot(a, b) = ||a||*||b||*cos(theta) = cos(theta).",
            "expected_topics": ["cosine similarity", "FAISS", "L2 normalization"],
        },
        {
            "difficulty_level": "Advanced",
            "category": "Technical MCQ",
            "question_text": "When scaling dense semantic search to 20M candidate vectors under a 30ms p95 latency SLA, which FAISS trade-off is most effective?",
            "options": [
                {"id": "A", "text": "Increase embedding size to 4096 dimensions with exact IndexFlatL2 scan"},
                {"id": "B", "text": "Use IndexIVFPQ / HNSW with tuned nprobe / efSearch to trade <2% recall for sub-10ms ANN lookup"},
                {"id": "C", "text": "Run pairwise Python loops across SQLite rows on each HTTP request"},
                {"id": "D", "text": "Disable batching and re-load PyTorch model weights per query"},
            ],
            "correct_option": "B",
            "explanation": "IVFPQ or HNSW approximate nearest neighbor indices cut search complexity dramatically while preserving high recall via nprobe/efSearch tuning.",
            "expected_topics": ["ANN search", "HNSW/IVFPQ", "p95 latency"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Technical MCQ",
            "question_text": "For an imbalanced fraud detection dataset where positive fraud is 0.5% of rows, which metric best evaluates model ranking quality?",
            "options": [
                {"id": "A", "text": "Overall Accuracy"},
                {"id": "B", "text": "Precision-Recall AUC (PR-AUC) and F1/Recall at calibrated thresholds"},
                {"id": "C", "text": "Mean Squared Error on class labels"},
                {"id": "D", "text": "Training Loss alone"},
            ],
            "correct_option": "B",
            "explanation": "Accuracy is misleading under extreme class imbalance; PR-AUC focuses directly on minority positive precision and recall.",
            "expected_topics": ["class imbalance", "PR-AUC", "evaluation metrics"],
        },
        {
            "difficulty_level": "Basic",
            "category": "Technical MCQ",
            "question_text": "What is the primary role of L2 weight decay (Ridge regularization) during neural network or linear model training?",
            "options": [
                {"id": "A", "text": "Penalizes large parameter magnitudes to reduce variance and overfitting"},
                {"id": "B", "text": "Increases learning rate exponentially every epoch"},
                {"id": "C", "text": "Drops 100% of validation samples"},
                {"id": "D", "text": "Converts regression targets into binary buckets"},
            ],
            "correct_option": "A",
            "explanation": "L2 penalty adds lambda * ||w||^2 to loss, discouraging overly complex weight memorization.",
            "expected_topics": ["regularization", "bias-variance", "overfitting"],
        },
    ],
    "backend": [
        {
            "difficulty_level": "Basic",
            "category": "Technical MCQ",
            "question_text": "Which HTTP status code is most appropriate when a client hits a sliding-window API rate limit?",
            "options": [
                {"id": "A", "text": "204 No Content"},
                {"id": "B", "text": "401 Unauthorized"},
                {"id": "C", "text": "429 Too Many Requests with a Retry-After header"},
                {"id": "D", "text": "502 Bad Gateway"},
            ],
            "correct_option": "C",
            "explanation": "RFC 6585 defines 429 Too Many Requests (paired with Retry-After) specifically for rate limiting.",
            "expected_topics": ["HTTP semantics", "rate limiting", "429"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Technical MCQ",
            "question_text": "In SQLAlchemy ORM, loading 50 jobs and accessing `job.matches` lazily inside a loop causes what classic issue, and how do you fix it?",
            "options": [
                {"id": "A", "text": "Deadlock; switch all tables to CSV files"},
                {"id": "B", "text": "N+1 query problem; resolve using joinedload/selectinload or aggregate SQL queries"},
                {"id": "C", "text": "CORS preflight failure; disable HTTPS"},
                {"id": "D", "text": "Hash collision; remove primary keys"},
            ],
            "correct_option": "B",
            "explanation": "Lazy loading inside loops issues 1 parent query + N child queries; eager loading (`selectinload`/`joinedload`) batches the fetch.",
            "expected_topics": ["N+1 queries", "ORM performance", "eager loading"],
        },
        {
            "difficulty_level": "Advanced",
            "category": "Technical MCQ",
            "question_text": "How do you safely guarantee an external webhook or payment retry never creates duplicate database side effects?",
            "options": [
                {"id": "A", "text": "Store an idempotency key with a UNIQUE constraint inside the atomic DB transaction"},
                {"id": "B", "text": "Sleep 2 seconds before every INSERT without constraints"},
                {"id": "C", "text": "Store state only in a local Python list inside one worker"},
                {"id": "D", "text": "Switch POST endpoints to GET requests"},
            ],
            "correct_option": "A",
            "explanation": "Unique idempotency keys enforced atomically by the database guarantee at-most-once state mutation across retries.",
            "expected_topics": ["idempotency", "transactions", "concurrency"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Technical MCQ",
            "question_text": "Why should CPU-bound or synchronous I/O work not block FastAPI's main `async def` event loop?",
            "options": [
                {"id": "A", "text": "Blocking the event loop stalls all concurrent coroutines; run blocking calls in `def` endpoints or threadpool"},
                {"id": "B", "text": "FastAPI only runs synchronous Python on Mondays"},
                {"id": "C", "text": "Async functions automatically spin up a separate Kubernetes pod per line"},
                {"id": "D", "text": "Synchronous code corrupts UTF-8 strings"},
            ],
            "correct_option": "A",
            "explanation": "A single-threaded asyncio event loop cannot multiplex other requests while blocked on synchronous calls; FastAPI runs regular `def` handlers in AnyIO's worker threadpool.",
            "expected_topics": ["asyncio", "FastAPI concurrency", "threadpool"],
        },
        {
            "difficulty_level": "Basic",
            "category": "Technical MCQ",
            "question_text": "Which SQL constraint ensures a child `candidate_matches.job_id` cannot reference a nonexistent `jobs.job_id`?",
            "options": [
                {"id": "A", "text": "INDEX"},
                {"id": "B", "text": "FOREIGN KEY"},
                {"id": "C", "text": "GROUP BY"},
                {"id": "D", "text": "DEFAULT 0"},
            ],
            "correct_option": "B",
            "explanation": "A FOREIGN KEY enforces referential integrity between child and parent tables.",
            "expected_topics": ["SQL", "referential integrity", "foreign key"],
        },
    ],
    "frontend": [
        {
            "difficulty_level": "Basic",
            "category": "Technical MCQ",
            "question_text": "Why should React list elements use a stable unique ID as `key` rather than the array `index` when items can reorder or delete?",
            "options": [
                {"id": "A", "text": "Stable keys let React reconciliation preserve component state accurately across insertions/deletions"},
                {"id": "B", "text": "React prohibits numbers in JSX attributes"},
                {"id": "C", "text": "Array indices cannot render inside <div> tags"},
                {"id": "D", "text": "Keys are sent automatically as HTTP cookies"},
            ],
            "correct_option": "A",
            "explanation": "Using array indices causes React to mismatch shifted elements during reconciliation, corrupting local state/inputs.",
            "expected_topics": ["React reconciliation", "keys", "rendering"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Technical MCQ",
            "question_text": "When switching rapidly between two jobs triggers parallel `fetch()` calls, how do you prevent a slower older response from overwriting newer state?",
            "options": [
                {"id": "A", "text": "Use an AbortController cleanup or monotonic request sequence ref to ignore stale responses"},
                {"id": "B", "text": "Wrap setState inside `setTimeout(..., 10)`"},
                {"id": "C", "text": "Store all responses in `window.localStorage` without keys"},
                {"id": "D", "text": "Remove dependencies from every useEffect"},
            ],
            "correct_option": "A",
            "explanation": "AbortController or request sequence validation prevents out-of-order async race conditions.",
            "expected_topics": ["async race conditions", "AbortController", "useEffect"],
        },
        {
            "difficulty_level": "Advanced",
            "category": "Technical MCQ",
            "question_text": "What triggers an infinite re-render loop in a React `useEffect` hook?",
            "options": [
                {"id": "A", "text": "Including an object/array state variable in dependencies while calling `setState` inside the effect to create a new reference on every run"},
                {"id": "B", "text": "Using `const` inside a component"},
                {"id": "C", "text": "Passing an empty `[]` dependency array"},
                {"id": "D", "text": "Returning JSX wrapped in a Fragment"},
            ],
            "correct_option": "A",
            "explanation": "React compares dependency arrays by Object.is reference; returning a new array/object every run re-triggers the effect endlessly.",
            "expected_topics": ["useEffect dependencies", "referential equality", "infinite loop"],
        },
    ],
    "general": [
        {
            "difficulty_level": "Basic",
            "category": "CS Fundamentals MCQ",
            "question_text": "What is the average-case time complexity of looking up a key in a well-distributed hash table / Python `dict`?",
            "options": [
                {"id": "A", "text": "O(n log n)"},
                {"id": "B", "text": "O(1)"},
                {"id": "C", "text": "O(n)"},
                {"id": "D", "text": "O(log n)"},
            ],
            "correct_option": "B",
            "explanation": "Hash tables compute bucket indices in constant O(1) expected time.",
            "expected_topics": ["data structures", "hash table", "time complexity"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Architecture MCQ",
            "question_text": "Which caching pattern checks the cache first, queries the DB on miss, and populates the cache before returning?",
            "options": [
                {"id": "A", "text": "Cache-Aside (Lazy Loading)"},
                {"id": "B", "text": "Round-Robin DNS"},
                {"id": "C", "text": "Two-Phase Commit"},
                {"id": "D", "text": "Bloom FilterEviction"},
            ],
            "correct_option": "A",
            "explanation": "Cache-Aside avoids caching unused keys while protecting the DB on repeat reads.",
            "expected_topics": ["caching", "cache-aside", "system design"],
        },
        {
            "difficulty_level": "Advanced",
            "category": "System Design MCQ",
            "question_text": "In distributed systems, adding a Circuit Breaker around an unstable downstream LLM API primarily achieves what goal?",
            "options": [
                {"id": "A", "text": "Fails fast during outages and triggers graceful fallback instead of exhausting worker threads"},
                {"id": "B", "text": "Automatically doubles the third-party API's rate limit"},
                {"id": "C", "text": "Compresses database backups on disk"},
                {"id": "D", "text": "Encrypts CSS stylesheets"},
            ],
            "correct_option": "A",
            "explanation": "A Circuit Breaker stops queuing doomed requests onto an unhealthy upstream dependency, preserving system stability and enabling fallback.",
            "expected_topics": ["circuit breaker", "graceful degradation", "resilience"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Algorithms MCQ",
            "question_text": "Which data structure best supports finding the top-k highest-scoring candidates in O(n log k) time?",
            "options": [
                {"id": "A", "text": "Min-Heap of size k"},
                {"id": "B", "text": "Singly Linked List"},
                {"id": "C", "text": "FIFO Queue"},
                {"id": "D", "text": "Adjacency Matrix"},
            ],
            "correct_option": "A",
            "explanation": "Maintaining a min-heap of size k pops the smallest score in O(log k) whenever a larger score arrives, yielding O(n log k) total.",
            "expected_topics": ["heap", "top-k", "complexity"],
        },
    ],
}


# =========================================================================
# MODE 3: MULTI-LANGUAGE CODING CHALLENGES BANK (PYTHON / C / C++ / JAVA)
# =========================================================================

CODING_CHALLENGE_BANK: Dict[str, List[Dict[str, Any]]] = {
    "ai_ml": [
        {
            "difficulty_level": "Basic",
            "category": "Coding Challenge (AI/ML)",
            "question_text": (
                "Implement `compute_f1_score(tp, fp, fn)` that returns the F1 score rounded to 4 decimal places.\n"
                "Rules: Precision = tp / (tp + fp), Recall = tp / (tp + fn), F1 = 2 * P * R / (P + R).\n"
                "Return `0.0` if `(tp + fp) == 0`, `(tp + fn) == 0`, or `(P + R) == 0`."
            ),
            "function_name": "compute_f1_score",
            "starter_code": "def compute_f1_score(tp: int, fp: int, fn: int) -> float:\n    # Write your solution here\n    pass\n",
            "starter_codes": {
                "python": "def compute_f1_score(tp: int, fp: int, fn: int) -> float:\n    # Write your solution here\n    pass\n",
                "c": "#include <math.h>\n\ndouble compute_f1_score(int tp, int fp, int fn) {\n    // Return F1 score rounded to 4 decimal places\n    return 0.0;\n}\n",
                "cpp": "#include <cmath>\n\ndouble compute_f1_score(int tp, int fp, int fn) {\n    // Return F1 score rounded to 4 decimal places\n    return 0.0;\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public double compute_f1_score(int tp, int fp, int fn) {\n        // Return F1 score rounded to 4 decimal places\n        return 0.0;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [8, 2, 2], "expected": 0.8},
                {"input_args": [0, 0, 5], "expected": 0.0},
            ],
            "test_cases": [
                {"input_args": [8, 2, 2], "expected": 0.8},
                {"input_args": [0, 0, 5], "expected": 0.0},
                {"input_args": [0, 4, 0], "expected": 0.0},
                {"input_args": [10, 5, 2], "expected": 0.7407},
                {"input_args": [0, 0, 0], "expected": 0.0},
            ],
            "expected_topics": ["precision", "recall", "zero division guard"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Coding Challenge (AI/ML)",
            "question_text": (
                "Implement `cosine_similarity(vec_a, vec_b)` for two equal-length float lists `vec_a` and `vec_b`.\n"
                "Return cosine similarity rounded to 4 decimal places, or `0.0` if either vector has zero norm or lists are empty."
            ),
            "function_name": "cosine_similarity",
            "starter_code": "import math\n\ndef cosine_similarity(vec_a: list, vec_b: list) -> float:\n    # Write your solution here\n    pass\n",
            "starter_codes": {
                "python": "import math\n\ndef cosine_similarity(vec_a: list, vec_b: list) -> float:\n    # Write your solution here\n    pass\n",
                "c": "#include <math.h>\n\ndouble cosine_similarity(const double* vec_a, int vec_a_size, const double* vec_b, int vec_b_size) {\n    // Write your solution here\n    return 0.0;\n}\n",
                "cpp": "#include <vector>\n#include <cmath>\n\ndouble cosine_similarity(const std::vector<double>& vec_a, const std::vector<double>& vec_b) {\n    // Write your solution here\n    return 0.0;\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public double cosine_similarity(double[] vec_a, double[] vec_b) {\n        // Write your solution here\n        return 0.0;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[1.0, 0.0], [1.0, 0.0]], "expected": 1.0},
                {"input_args": [[1.0, 0.0], [0.0, 1.0]], "expected": 0.0},
            ],
            "test_cases": [
                {"input_args": [[1.0, 0.0], [1.0, 0.0]], "expected": 1.0},
                {"input_args": [[1.0, 0.0], [0.0, 1.0]], "expected": 0.0},
                {"input_args": [[1.0, 2.0, 3.0], [2.0, 4.0, 6.0]], "expected": 1.0},
                {"input_args": [[0.0, 0.0], [1.0, 2.0]], "expected": 0.0},
                {"input_args": [[3.0, 4.0], [4.0, 3.0]], "expected": 0.96},
            ],
            "expected_topics": ["dot product", "L2 norm", "vector math"],
        },
        {
            "difficulty_level": "Advanced",
            "category": "Coding Challenge (AI/ML)",
            "question_text": (
                "Implement `top_k_similar_candidates(query_skills, candidates, k)`.\n"
                "`candidates` is a list of dicts: `{\"name\": str, \"skills\": list[str]}`.\n"
                "Using case-insensitive Jaccard similarity = `|A & B| / |A | B|` (0.0 if union empty), return the names of the top `k` candidates sorted by highest Jaccard score descending (tie-break alphabetically by `name` ascending)."
            ),
            "function_name": "top_k_similar_candidates",
            "starter_code": "def top_k_similar_candidates(query_skills: list, candidates: list, k: int) -> list:\n    # Write your solution here\n    pass\n",
            "starter_codes": {
                "python": "def top_k_similar_candidates(query_skills: list, candidates: list, k: int) -> list:\n    # Write your solution here\n    pass\n",
                "c": "#include <stdlib.h>\n#include <string.h>\n#include <ctype.h>\n\n// Candidate struct provided: { const char* name; const char** skills; int skill_count; }\nchar** top_k_similar_candidates(\n    const char** query_skills, int query_count,\n    const Candidate* candidates, int cand_count,\n    int k, int* return_size\n) {\n    // Write your solution here\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <algorithm>\n#include <cctype>\n#include <string>\n#include <unordered_set>\n#include <vector>\n\n// Candidate struct provided: { std::string name; std::vector<std::string> skills; }\nstd::vector<std::string> top_k_similar_candidates(\n    const std::vector<std::string>& query_skills,\n    const std::vector<Candidate>& candidates,\n    int k\n) {\n    // Write your solution here\n    return {};\n}\n",
                "java": "import java.util.*;\n\n// Candidate class provided with public fields: String name; List<String> skills;\nclass Solution {\n    public List<String> top_k_similar_candidates(\n        List<String> query_skills,\n        List<Candidate> candidates,\n        int k\n    ) {\n        // Write your solution here\n        return new ArrayList<>();\n    }\n}\n",
            },
            "sample_cases": [
                {
                    "input_args": [
                        ["Python", "SQL"],
                        [{"name": "B", "skills": ["python"]}, {"name": "A", "skills": ["Python", "sql"]}],
                        2,
                    ],
                    "expected": ["A", "B"],
                }
            ],
            "test_cases": [
                {
                    "input_args": [
                        ["Python", "SQL"],
                        [{"name": "B", "skills": ["python"]}, {"name": "A", "skills": ["Python", "sql"]}],
                        2,
                    ],
                    "expected": ["A", "B"],
                },
                {
                    "input_args": [
                        ["Go"],
                        [{"name": "Zoe", "skills": ["Rust"]}, {"name": "Amy", "skills": ["Java"]}],
                        2,
                    ],
                    "expected": ["Amy", "Zoe"],
                },
                {
                    "input_args": [
                        ["Python", "Docker", "ML"],
                        [
                            {"name": "C1", "skills": ["Python"]},
                            {"name": "C2", "skills": ["Python", "Docker"]},
                            {"name": "C3", "skills": ["Python", "Docker", "ML"]},
                        ],
                        2,
                    ],
                    "expected": ["C3", "C2"],
                },
            ],
            "expected_topics": ["Jaccard similarity", "multi-key sorting", "sets"],
        },
    ],
    "general": [
        {
            "difficulty_level": "Basic",
            "category": "Coding Challenge (Algorithms)",
            "question_text": (
                "Implement `two_sum_indices(nums, target)` that returns the 0-based indices `[i, j]` (`i < j`) of the two numbers adding up to `target`, or `[]` if no pair exists.\n"
                "Aim for O(n) time complexity using a hash map."
            ),
            "function_name": "two_sum_indices",
            "starter_code": "def two_sum_indices(nums: list, target: int) -> list:\n    # Write your O(n) solution here\n    pass\n",
            "starter_codes": {
                "python": "def two_sum_indices(nums: list, target: int) -> list:\n    # Write your O(n) solution here\n    pass\n",
                "c": "#include <stdlib.h>\n\nint* two_sum_indices(const int* nums, int nums_size, int target, int* return_size) {\n    // Allocate and return 2 indices [i, j], or set *return_size = 0 and return NULL\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <unordered_map>\n#include <vector>\n\nstd::vector<int> two_sum_indices(const std::vector<int>& nums, int target) {\n    // Write your O(n) solution here\n    return {};\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public int[] two_sum_indices(int[] nums, int target) {\n        // Write your O(n) solution here\n        return new int[]{};\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[2, 7, 11, 15], 9], "expected": [0, 1]},
                {"input_args": [[3, 2, 4], 6], "expected": [1, 2]},
            ],
            "test_cases": [
                {"input_args": [[2, 7, 11, 15], 9], "expected": [0, 1]},
                {"input_args": [[3, 2, 4], 6], "expected": [1, 2]},
                {"input_args": [[3, 3], 6], "expected": [0, 1]},
                {"input_args": [[1, 2, 3], 10], "expected": []},
            ],
            "expected_topics": ["hash map", "O(n) lookup", "edge cases"],
        },
        {
            "difficulty_level": "Intermediate",
            "category": "Coding Challenge (Backend / Data Structures)",
            "question_text": (
                "Implement `is_valid_brackets(s)` checking whether a string containing `'()'`, `'{}'`, `'[]'` brackets is balanced and properly nested.\n"
                "Return `True` if valid (including empty string `\"\"`), otherwise `False`."
            ),
            "function_name": "is_valid_brackets",
            "starter_code": "def is_valid_brackets(s: str) -> bool:\n    # Write your stack-based solution here\n    pass\n",
            "starter_codes": {
                "python": "def is_valid_brackets(s: str) -> bool:\n    # Write your stack-based solution here\n    pass\n",
                "c": "#include <stdbool.h>\n#include <stdlib.h>\n#include <string.h>\n\nbool is_valid_brackets(const char* s) {\n    // Write your stack-based solution here\n    return false;\n}\n",
                "cpp": "#include <stack>\n#include <string>\n\nbool is_valid_brackets(const std::string& s) {\n    // Write your stack-based solution here\n    return false;\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public boolean is_valid_brackets(String s) {\n        // Write your stack-based solution here\n        return false;\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": ["({[]})"], "expected": True},
                {"input_args": ["([)]"], "expected": False},
            ],
            "test_cases": [
                {"input_args": ["({[]})"], "expected": True},
                {"input_args": ["([)]"], "expected": False},
                {"input_args": [""], "expected": True},
                {"input_args": ["((("], "expected": False},
                {"input_args": ["()[]{}"], "expected": True},
            ],
            "expected_topics": ["stack", "pairing validation", "edge cases"],
        },
        {
            "difficulty_level": "Advanced",
            "category": "Coding Challenge (System Design / Rate Limiting)",
            "question_text": (
                "Implement `allow_requests(timestamps, max_calls, window)` simulating a sliding-window rate limiter.\n"
                "Given a non-decreasing list of integer timestamps (in seconds), return a list of booleans (`True` if allowed, `False` if throttled).\n"
                "A request at time `t` is allowed if strictly fewer than `max_calls` *previously allowed* requests occurred within `(t - window, t]`."
            ),
            "function_name": "allow_requests",
            "starter_code": "from collections import deque\n\ndef allow_requests(timestamps: list, max_calls: int, window: int) -> list:\n    # Track accepted timestamps in a sliding window\n    pass\n",
            "starter_codes": {
                "python": "from collections import deque\n\ndef allow_requests(timestamps: list, max_calls: int, window: int) -> list:\n    # Track accepted timestamps in a sliding window\n    pass\n",
                "c": "#include <stdbool.h>\n#include <stdlib.h>\n\nbool* allow_requests(const int* timestamps, int timestamps_size, int max_calls, int window, int* return_size) {\n    // Allocate bool array of length timestamps_size and set *return_size\n    *return_size = 0;\n    return NULL;\n}\n",
                "cpp": "#include <deque>\n#include <vector>\n\nstd::vector<bool> allow_requests(const std::vector<int>& timestamps, int max_calls, int window) {\n    // Track accepted timestamps in a sliding window\n    return {};\n}\n",
                "java": "import java.util.*;\n\nclass Solution {\n    public boolean[] allow_requests(int[] timestamps, int max_calls, int window) {\n        // Track accepted timestamps in a sliding window\n        return new boolean[timestamps.length];\n    }\n}\n",
            },
            "sample_cases": [
                {"input_args": [[1, 2, 3, 4, 12], 2, 10], "expected": [True, True, False, False, True]},
            ],
            "test_cases": [
                {"input_args": [[1, 2, 3, 4, 12], 2, 10], "expected": [True, True, False, False, True]},
                {"input_args": [[1, 1, 1], 2, 5], "expected": [True, True, False]},
                {"input_args": [[0, 5, 10], 1, 5], "expected": [True, True, True]},
                {"input_args": [[], 3, 10], "expected": []},
            ],
            "expected_topics": ["deque", "sliding window", "rate limiter"],
        },
    ],
}


def generate_mcq_questions_for_role(
    job_title: str,
    required_skills: List[str],
    missing_skills: Optional[List[str]] = None,
    difficulty: str = "Mixed",
    num_questions: int = 5,
    use_llm: bool = False,
) -> List[Dict[str, Any]]:
    """Generate role-specific and difficulty-calibrated Multiple Choice Questions."""
    norm_diff = normalize_difficulty(difficulty)
    num_q = max(3, min(int(num_questions or 5), 8))
    req_list = [s.strip() for s in (required_skills or []) if str(s).strip()]

    if use_llm:
        sys_prompt = """You are a Senior Technical Interviewer.
Return ONLY valid JSON generating Multiple Choice Questions (MCQs) in this schema:
{
  "questions": [
    {
      "question_text": "<clear technical question>",
      "difficulty_level": "<Basic | Intermediate | Advanced>",
      "category": "<Technical MCQ | System Design MCQ>",
      "options": [
        {"id": "A", "text": "<option A>"},
        {"id": "B", "text": "<option B>"},
        {"id": "C", "text": "<option C>"},
        {"id": "D", "text": "<option D>"}
      ],
      "correct_option": "<A | B | C | D>",
      "explanation": "<1-2 sentence explanation>",
      "expected_topics": ["<topic1>", "<topic2>"]
    }
  ]
}"""
        user_prompt = (
            f"Job Title: {job_title}\n"
            f"Difficulty Mode: {norm_diff}\n"
            f"Skills: {', '.join(req_list[:8]) or 'Software Engineering'}\n"
            f"Missing Skills: {', '.join(missing_skills or []) or 'None'}\n"
            f"Count: {num_q}"
        )
        res = invoke_llm_json(sys_prompt, user_prompt)
        if res and isinstance(res[0], dict) and isinstance(res[0].get("questions"), list):
            parsed_qs = []
            for item in res[0]["questions"][:num_q]:
                opts = item.get("options") or []
                corr = str(item.get("correct_option") or "A").strip().upper()[:1]
                if (
                    isinstance(opts, list)
                    and len(opts) >= 4
                    and corr in ("A", "B", "C", "D")
                    and item.get("question_text")
                ):
                    parsed_qs.append(
                        {
                            "question_text": str(item["question_text"]).strip(),
                            "difficulty_level": norm_diff if norm_diff != "Mixed" else normalize_difficulty(item.get("difficulty_level")),
                            "category": str(item.get("category") or "Technical MCQ"),
                            "response_time": "1-2 min response",
                            "question_type": "mcq",
                            "options": opts[:4],
                            "correct_option": corr,
                            "explanation": str(item.get("explanation") or "").strip(),
                            "expected_topics": item.get("expected_topics") or req_list[:2],
                            "source": "ai_llm",
                        }
                    )
            if len(parsed_qs) >= min(3, num_q):
                return parsed_qs

    track = detect_role_track(job_title)
    if track in ("cloud_devops", "data_engineering", "full_stack"):
        primary_pool = list(MCQ_BANK.get("backend", []))
    elif track in MCQ_BANK:
        primary_pool = list(MCQ_BANK[track])
    else:
        primary_pool = []

    combined_pool = primary_pool + list(MCQ_BANK["general"]) + list(MCQ_BANK["backend"]) + list(MCQ_BANK["ai_ml"])
    # Deduplicate by question_text while honoring difficulty preference first
    seen = set()
    unique_pool = []
    for q in combined_pool:
        if q["question_text"] not in seen:
            seen.add(q["question_text"])
            unique_pool.append(q)

    if norm_diff != "Mixed":
        preferred = [q for q in unique_pool if q["difficulty_level"] == norm_diff]
        others = [q for q in unique_pool if q["difficulty_level"] != norm_diff]
        ordered = preferred + others
    else:
        ordered = unique_pool

    selected = []
    for q in ordered[:num_q]:
        selected.append(
            {
                "question_text": q["question_text"],
                "difficulty_level": q["difficulty_level"] if norm_diff == "Mixed" else norm_diff,
                "category": q["category"],
                "response_time": "1-2 min response",
                "question_type": "mcq",
                "options": q["options"],
                "correct_option": q["correct_option"],
                "explanation": q["explanation"],
                "expected_topics": q.get("expected_topics", []),
                "source": "role_engine",
            }
        )
    return selected


def get_starter_codes_for_challenge(function_name: str, fallback_python: Optional[str] = None) -> Dict[str, str]:
    """Return multi-language starter templates (`python`, `c`, `cpp`, `java`) for a challenge."""
    for pool in CODING_CHALLENGE_BANK.values():
        for ch in pool:
            if ch.get("function_name") == function_name:
                return dict(ch.get("starter_codes") or {"python": ch["starter_code"]})
    py_code = fallback_python or f"def {function_name or 'solve'}(*args):\n    # Write your solution here\n    pass\n"
    return {
        "python": py_code,
        "c": f"// Implement `{function_name or 'solve'}` in C (C11)\n",
        "cpp": f"// Implement `{function_name or 'solve'}` in C++ (C++17)\n#include <vector>\n#include <string>\n",
        "java": "import java.util.*;\n\nclass Solution {\n    // Implement the required method here\n}\n",
    }


def generate_coding_challenges_for_role(
    job_title: str,
    required_skills: List[str],
    difficulty: str = "Mixed",
    num_questions: int = 2,
    use_llm: bool = False,
) -> List[Dict[str, Any]]:
    """Generate role-specific & difficulty-calibrated multi-language coding challenges with executable test cases."""
    norm_diff = normalize_difficulty(difficulty)
    num_c = max(1, min(int(num_questions or 2), 3))
    track = detect_role_track(job_title)

    primary = list(CODING_CHALLENGE_BANK["ai_ml"] if track == "ai_ml" else [])
    combined = primary + list(CODING_CHALLENGE_BANK["general"]) + list(CODING_CHALLENGE_BANK["ai_ml"])

    seen = set()
    unique_pool = []
    for c in combined:
        if c["function_name"] not in seen:
            seen.add(c["function_name"])
            unique_pool.append(c)

    if norm_diff != "Mixed":
        preferred = [c for c in unique_pool if c["difficulty_level"] == norm_diff]
        others = [c for c in unique_pool if c["difficulty_level"] != norm_diff]
        ordered = preferred + others
    else:
        ordered = unique_pool

    return [
        {
            "question_text": c["question_text"],
            "difficulty_level": c["difficulty_level"],
            "category": c["category"],
            "response_time": "10-15 min coding",
            "question_type": "coding",
            "starter_code": c["starter_code"],
            "starter_codes": dict(c.get("starter_codes") or {"python": c["starter_code"]}),
            "sample_cases": c["sample_cases"],
            "test_spec": {
                "function_name": c["function_name"],
                "test_cases": c["test_cases"],
                "starter_codes": dict(c.get("starter_codes") or {"python": c["starter_code"]}),
            },
            "expected_topics": c["expected_topics"],
            "source": "coding_engine",
        }
        for c in ordered[:num_c]
    ]

