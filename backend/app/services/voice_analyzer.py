"""
AI Voice Screening Service (Milestone 4).
Pipeline:
  Candidate -> Speech Input -> Speech-to-Text (Transcript)
    -> LLM Evaluation (1. Technical Knowledge, 2. Communication Skill, 3. Confidence)
    -> Score Generation (+ WPM, filler word & pacing diagnostics)
    -> Structured Feedback & Voice Screening Report
"""

import json
import random
import re
from typing import Any, Dict, List, Optional

from app.services.llm_matcher import invoke_llm_json
from app.services.question_engine import detect_role_track, normalize_difficulty
from app.services.vector_store import vector_store

FILLER_PATTERNS = [
    ("um", r"\bum+\b"),
    ("uh", r"\buh+\b"),
    ("like", r"\blike\b"),
    ("you know", r"\byou know\b"),
    ("basically", r"\bbasically\b"),
    ("actually", r"\bactually\b"),
    ("sort of", r"\bsort of\b"),
    ("kind of", r"\bkind of\b"),
    ("so yeah", r"\bso yeah\b"),
    ("literally", r"\bliterally\b"),
]

VOICE_EVAL_SYSTEM_PROMPT = """You are an expert AI Voice Screening Interviewer.
Evaluate the candidate's spoken (Speech-to-Text) response objectively on a 0-100 scale.
Criteria:
1. Technical Knowledge
2. Communication Skill
3. Confidence

Return ONLY valid JSON matching this schema:
{
  "technical_knowledge_score": <float 0-100>,
  "communication_skill_score": <float 0-100>,
  "confidence_score": <float 0-100>,
  "feedback": "<2-3 concise sentences of actionable coaching covering technical accuracy, clarity, and vocal confidence>",
  "follow_up_question": "<1 short spoken follow-up question>"
}"""


VOICE_PROMPT_BANK: Dict[str, List[Dict[str, Any]]] = {
    "ai_ml": [
        {
            "category": "Technical Project",
            "difficulty_level": "Intermediate",
            "question_text": "Explain a Machine Learning project you worked on — what problem did it solve, which model or approach did you choose, and how did you measure its performance?",
            "expected_topics": ["dataset", "model", "evaluation metric", "accuracy", "deployment", "trade-off"],
        },
        {
            "category": "AI Fundamentals",
            "difficulty_level": "Basic",
            "question_text": "In simple terms, how do you prevent overfitting when training a machine learning model on limited data?",
            "expected_topics": ["regularization", "cross-validation", "train-test split", "dropout", "data augmentation"],
        },
        {
            "category": "System Design",
            "difficulty_level": "Advanced",
            "question_text": "Imagine your deployed AI model slows down under heavy user traffic. How would you diagnose the bottleneck and optimize latency without hurting quality?",
            "expected_topics": ["latency", "caching", "batching", "quantization", "monitoring", "p95"],
        },
    ],
    "backend": [
        {
            "category": "Technical Project",
            "difficulty_level": "Intermediate",
            "question_text": "Walk me through a backend API or system you built. How did you structure the database, handle errors, and ensure fast response times?",
            "expected_topics": ["API", "database", "indexing", "error handling", "caching", "performance"],
        },
        {
            "category": "Backend Fundamentals",
            "difficulty_level": "Basic",
            "question_text": "How do you protect a public REST API from spam, abuse, or unexpected traffic spikes?",
            "expected_topics": ["rate limiting", "authentication", "JWT", "caching", "validation"],
        },
    ],
    "frontend": [
        {
            "category": "Technical Project",
            "difficulty_level": "Intermediate",
            "question_text": "Describe a web interface you built that needed to stay fast and responsive. How did you manage state and minimize unnecessary re-renders?",
            "expected_topics": ["state management", "React", "performance", "memoization", "accessibility"],
        },
    ],
    "cloud_devops": [
        {
            "category": "Technical Project",
            "difficulty_level": "Intermediate",
            "question_text": "Tell me about a deployment or CI/CD pipeline you set up. How did you automate testing and rollbacks when a release failed?",
            "expected_topics": ["CI/CD", "Docker", "Kubernetes", "monitoring", "rollback", "automation"],
        },
    ],
    "hr_people": [
        {
            "category": "Domain Screening",
            "difficulty_level": "Intermediate",
            "question_text": "Walk me through a hiring or employee relations challenge you handled. How did you communicate with stakeholders and measure success?",
            "expected_topics": ["stakeholders", "communication", "compliance", "metrics", "resolution"],
        },
    ],
    "general": [
        {
            "category": "Role Motivation",
            "difficulty_level": "Basic",
            "question_text": "Introduce yourself briefly and highlight the project or achievement that makes you the strongest fit for this role.",
            "expected_topics": ["experience", "project", "skills", "impact", "role fit"],
        },
        {
            "category": "Problem Solving",
            "difficulty_level": "Intermediate",
            "question_text": "Tell me about a difficult technical or team problem you faced recently. What steps did you take to solve it, and what was the outcome?",
            "expected_topics": ["root cause", "approach", "collaboration", "outcome", "metrics"],
        },
        {
            "category": "Communication",
            "difficulty_level": "Advanced",
            "question_text": "How would you explain a complex technical decision to a non-technical stakeholder who disagrees with your timeline?",
            "expected_topics": ["clarity", "trade-off", "stakeholder", "alignment", "risk"],
        },
    ],
}


def _clamp_score(val: float, low: float = 0.0, high: float = 100.0) -> float:
    return round(max(min(float(val), high), low), 1)


def _safe_parse_projects(projects_raw: Optional[str]) -> List[Dict[str, Any]]:
    if not projects_raw:
        return []
    if isinstance(projects_raw, list):
        return projects_raw
    try:
        parsed = json.loads(projects_raw)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def generate_voice_screening_questions(
    job_title: str,
    required_skills: List[str],
    missing_skills: Optional[List[str]] = None,
    candidate_projects: Optional[str] = None,
    difficulty: str = "Mixed",
    num_questions: int = 3,
) -> List[Dict[str, Any]]:
    """Generate concise, spoken-friendly voice screening questions calibrated to role and resume."""
    norm_diff = normalize_difficulty(difficulty)
    count = max(1, min(int(num_questions or 3), 10))
    track = detect_role_track(job_title)
    skills = [s.strip() for s in (required_skills or []) if str(s).strip()]
    missing = [s.strip() for s in (missing_skills or []) if str(s).strip()]
    projects = _safe_parse_projects(candidate_projects)

    pool: List[Dict[str, Any]] = []
    if track in VOICE_PROMPT_BANK:
        pool.extend(VOICE_PROMPT_BANK[track])
    # Include other role tracks as fallback so up to 10 unique voice prompts are available
    for other_track, items in VOICE_PROMPT_BANK.items():
        if other_track not in (track, "general"):
            pool.extend(items)
    pool.extend(VOICE_PROMPT_BANK["general"])

    # Ground one question in an actual candidate project when available
    if projects and isinstance(projects[0], dict) and projects[0].get("title"):
        proj_title = str(projects[0]["title"]).strip()
        pool.insert(
            0,
            {
                "category": "Resume Deep-Dive",
                "difficulty_level": norm_diff if norm_diff != "Mixed" else "Intermediate",
                "question_text": (
                    f"Tell me about your project '{proj_title}'. What was your exact role, "
                    f"which technical challenges did you solve, and what measurable outcome did you achieve?"
                ),
                "expected_topics": [proj_title, "architecture", "challenge", "outcome", *skills[:3]],
            },
        )

    # Probe a missing or core required skill concisely
    target_skill = missing[0] if missing else (skills[0] if skills else "")
    if target_skill:
        pool.append(
            {
                "category": "Skill Readiness",
                "difficulty_level": norm_diff if norm_diff != "Mixed" else "Intermediate",
                "question_text": (
                    f"This {job_title} role relies heavily on {target_skill}. "
                    f"In about one minute, how would you apply {target_skill} in production or ramp up on it quickly?"
                ),
                "expected_topics": [target_skill, "production", "best practices", "learning plan"],
            }
        )

    # Deduplicate and prioritize difficulty if specified
    seen = set()
    unique_pool = []
    for item in pool:
        key = item["question_text"].strip().lower()
        if key not in seen:
            seen.add(key)
            unique_pool.append(item)

    if norm_diff != "Mixed":
        preferred = [q for q in unique_pool if q["difficulty_level"] == norm_diff]
        others = [q for q in unique_pool if q["difficulty_level"] != norm_diff]
        ordered = preferred + others
    else:
        ordered = unique_pool

    # Lightly shuffle within the same priority bucket while keeping role track prompts prioritized
    split = min(2, len(ordered))
    if len(ordered) > split:
        tail = ordered[split:]
        random.shuffle(tail)
        ordered = ordered[:split] + tail

    return [
        {
            "question_text": q["question_text"],
            "category": q["category"],
            "difficulty_level": q["difficulty_level"] if norm_diff == "Mixed" else norm_diff,
            "expected_topics": q.get("expected_topics", []),
        }
        for q in ordered[:count]
    ]


def analyze_speech_delivery(transcript_text: str, duration_seconds: float = 0.0) -> Dict[str, Any]:
    """Compute objective speech delivery diagnostics from an STT transcript and speaking duration."""
    clean = (transcript_text or "").strip()
    words = re.findall(r"\b[\w']+\b", clean)
    word_count = len(words)
    dur = max(float(duration_seconds or 0.0), 0.0)

    # If duration wasn't captured (e.g., manual transcript entry), estimate natural pace ~135 WPM
    estimated_duration = False
    if dur <= 0.5 and word_count > 0:
        dur = round((word_count / 135.0) * 60.0, 1)
        estimated_duration = True

    wpm = round((word_count / (dur / 60.0)), 1) if dur > 0 and word_count > 0 else 0.0

    lower_text = clean.lower()
    filler_counts: Dict[str, int] = {}
    total_fillers = 0
    for label, pattern in FILLER_PATTERNS:
        hits = len(re.findall(pattern, lower_text))
        if hits > 0:
            filler_counts[label] = hits
            total_fillers += hits

    filler_rate_pct = round((total_fillers / max(word_count, 1)) * 100.0, 1) if word_count > 0 else 0.0

    # Pacing score: ideal spoken interview pace is 110-165 WPM
    if word_count < 8:
        pacing_label = "Too Brief"
        pacing_score = 32.0
    elif 110.0 <= wpm <= 165.0:
        pacing_label = "Optimal"
        pacing_score = 94.0
    elif 90.0 <= wpm < 110.0 or 165.0 < wpm <= 185.0:
        pacing_label = "Slightly Slow" if wpm < 110.0 else "Slightly Fast"
        pacing_score = 80.0
    elif 60.0 <= wpm < 90.0 or 185.0 < wpm <= 215.0:
        pacing_label = "Slow" if wpm < 90.0 else "Fast"
        pacing_score = 65.0
    else:
        pacing_label = "Needs Pacing"
        pacing_score = 50.0

    # Filler penalty (smoothly lowers confidence/fluency when fillers exceed ~3% of words)
    filler_penalty = min(filler_rate_pct * 4.2, 42.0)
    length_bonus = 8.0 if word_count >= 35 else (3.0 if word_count >= 18 else -10.0)
    delivery_confidence_score = _clamp_score(pacing_score - filler_penalty + length_bonus, 20.0, 98.0)

    return {
        "duration_seconds": round(dur, 1),
        "estimated_duration": estimated_duration,
        "word_count": word_count,
        "wpm": wpm,
        "pacing_label": pacing_label,
        "filler_word_count": total_fillers,
        "filler_words": filler_counts,
        "filler_rate_pct": filler_rate_pct,
        "delivery_confidence_score": delivery_confidence_score,
    }


def _evaluate_voice_locally(
    question_text: str,
    transcript_text: str,
    expected_topics: List[str],
    delivery: Dict[str, Any],
) -> Dict[str, Any]:
    """Deterministic fallback scoring Technical Knowledge, Communication Skill, and Confidence."""
    word_count = delivery["word_count"]
    if word_count < 8:
        return {
            "technical_knowledge_score": 24.0,
            "communication_skill_score": 30.0,
            "confidence_score": 28.0,
            "turn_score": 26.8,
            "feedback": (
                "Your spoken response was too brief to evaluate properly. Aim for 45–60 seconds covering "
                "the problem, your technical approach, and the final result."
            ),
            "follow_up_question": "Could you expand on the specific tools and outcomes in your example?",
            "scoring_engine": "voice_local+minilm",
        }

    ans_lower = transcript_text.lower()
    topics = [t.strip() for t in (expected_topics or []) if str(t).strip()]
    covered = []
    missed = []
    for topic in topics:
        tokens = [tok for tok in re.split(r"[\s/,_-]+", topic.lower()) if len(tok) > 2]
        hit = topic.lower() in ans_lower or (tokens and any(tok in ans_lower for tok in tokens))
        if hit:
            covered.append(topic)
        else:
            missed.append(topic)

    topic_ratio = (len(covered) / len(topics)) if topics else 0.6
    ref_text = f"{question_text} Key topics: {', '.join(topics)}"
    semantic_sim = vector_store.compute_cosine(ref_text, transcript_text) * 100.0
    semantic_norm = _clamp_score(min(semantic_sim * 1.4, 100.0), 25.0, 96.0)

    # 1. Technical Knowledge (semantic relevance + expected concepts + depth cues)
    tech_cues = (
        "built", "developed", "trained", "deployed", "model", "api", "database", "algorithm",
        "accuracy", "latency", "docker", "python", "sql", "pipeline", "filtering", "measured",
        "precision", "recall", "scale", "cache", "tested", "evaluated",
    )
    cue_hits = sum(1 for c in tech_cues if c in ans_lower)
    technical_knowledge = _clamp_score(
        0.45 * (topic_ratio * 100.0) + 0.35 * semantic_norm + min(cue_hits * 4.5, 22.0),
        28.0,
        96.0,
    )

    # 2. Communication Skill (sentence clarity, structured length, low filler disruption)
    sentences = [s.strip() for s in re.split(r"[.!?]+", transcript_text) if len(s.strip()) > 3]
    structure_bonus = 18.0 if len(sentences) >= 2 else 8.0
    length_score = min(word_count / 65.0, 1.0) * 60.0
    filler_drag = min(delivery["filler_rate_pct"] * 2.5, 25.0)
    communication_skill = _clamp_score(
        length_score + structure_bonus + 0.25 * semantic_norm - filler_drag,
        30.0,
        96.0,
    )

    # 3. Confidence (pacing WPM + low filler words + decisive action phrasing)
    decisive_cues = ("i designed", "i built", "i implemented", "i developed", "i led", "we achieved", "reduced", "improved")
    decisive_bonus = 6.0 if any(c in ans_lower for c in decisive_cues) else 0.0
    confidence = _clamp_score(delivery["delivery_confidence_score"] + decisive_bonus, 25.0, 97.0)

    turn_score = _clamp_score(
        0.45 * technical_knowledge + 0.30 * communication_skill + 0.25 * confidence
    )

    notes = []
    if covered:
        notes.append(f"Good coverage of {', '.join(covered[:3])}.")
    if missed:
        notes.append(f"Consider mentioning {missed[0]} for stronger technical depth.")
    if delivery["filler_word_count"] >= 3:
        notes.append(
            f"Detected {delivery['filler_word_count']} filler words — pausing briefly instead of saying fillers improves confidence."
        )
    elif delivery["pacing_label"] == "Optimal":
        notes.append(f"Clear speaking pace ({delivery['wpm']} WPM).")

    return {
        "technical_knowledge_score": technical_knowledge,
        "communication_skill_score": communication_skill,
        "confidence_score": confidence,
        "turn_score": turn_score,
        "feedback": " ".join(notes) or "Solid structured response with clear delivery.",
        "follow_up_question": (
            f"Can you briefly share a metric or outcome related to {missed[0]}?"
            if missed
            else "What would you improve if you rebuilt this solution from scratch today?"
        ),
        "scoring_engine": "voice_local+minilm",
    }


def evaluate_voice_answer(
    question_text: str,
    transcript_text: str,
    duration_seconds: float,
    expected_topics: List[str],
    job_title: str,
    difficulty_level: str = "Intermediate",
    use_llm: bool = True,
) -> Dict[str, Any]:
    """Evaluate a spoken candidate answer on Technical Knowledge, Communication Skill, and Confidence."""
    delivery = analyze_speech_delivery(transcript_text, duration_seconds)
    local_res = _evaluate_voice_locally(question_text, transcript_text, expected_topics, delivery)

    if use_llm and delivery["word_count"] >= 8:
        prompt = f"""
Evaluate the answer.
Role: {job_title} ({difficulty_level})
Question: {question_text}
Expected Concepts: {', '.join(expected_topics or []) or 'Core role competencies'}
Candidate Response: {transcript_text.strip()}
Speech Delivery Telemetry: {delivery['word_count']} words, {delivery['wpm']} WPM ({delivery['pacing_label']}), {delivery['filler_word_count']} filler words ({delivery['filler_rate_pct']}%).

Criteria:
1. Technical Knowledge
2. Communication Skill
3. Confidence
"""
        llm_out = invoke_llm_json(VOICE_EVAL_SYSTEM_PROMPT, prompt)
        if llm_out and isinstance(llm_out[0], dict):
            data, provider = llm_out
            try:
                tk = _clamp_score(data.get("technical_knowledge_score", local_res["technical_knowledge_score"]))
                cs = _clamp_score(data.get("communication_skill_score", local_res["communication_skill_score"]))
                llm_conf = _clamp_score(data.get("confidence_score", local_res["confidence_score"]))
                # Blend LLM confidence perception (70%) with objective WPM/filler delivery score (30%)
                conf = _clamp_score(0.70 * llm_conf + 0.30 * delivery["delivery_confidence_score"])
                turn_score = _clamp_score(0.45 * tk + 0.30 * cs + 0.25 * conf)
                return {
                    "technical_knowledge_score": tk,
                    "communication_skill_score": cs,
                    "confidence_score": conf,
                    "turn_score": turn_score,
                    "feedback": str(data.get("feedback") or local_res["feedback"]).strip(),
                    "follow_up_question": str(data.get("follow_up_question") or local_res["follow_up_question"]).strip(),
                    "scoring_engine": provider,
                    "delivery": delivery,
                }
            except Exception:
                pass

    return {**local_res, "delivery": delivery}


def compile_voice_screening_report(turns: List[Any], job_title: str) -> Dict[str, Any]:
    """Compile session-level Voice Screening Report from evaluated spoken turns."""
    answered = [t for t in turns if (t.transcript_text or "").strip() and t.turn_score is not None]
    if not answered:
        return {
            "overall_score": 0.0,
            "technical_knowledge_score": 0.0,
            "communication_skill_score": 0.0,
            "confidence_score": 0.0,
            "avg_wpm": 0.0,
            "total_filler_words": 0,
            "total_duration_seconds": 0.0,
            "readiness_level": "Needs Preparation",
            "hiring_recommendation": "Incomplete Voice Screen",
            "summary": f"No voice answers were submitted for the {job_title} screening.",
            "strengths": [],
            "improvement_areas": ["Complete at least one spoken answer to generate evaluation insights."],
            "scoring_engine": "voice_local+minilm",
        }

    avg_tk = round(sum(t.technical_knowledge_score or 0.0 for t in answered) / len(answered), 1)
    avg_cs = round(sum(t.communication_skill_score or 0.0 for t in answered) / len(answered), 1)
    avg_conf = round(sum(t.confidence_score or 0.0 for t in answered) / len(answered), 1)
    overall = round(sum(t.turn_score or 0.0 for t in answered) / len(answered), 1)
    avg_wpm = round(sum(t.wpm or 0.0 for t in answered) / len(answered), 1)
    total_fillers = sum(int(t.filler_word_count or 0) for t in answered)
    total_duration = round(sum(float(t.duration_seconds or 0.0) for t in answered), 1)

    if overall >= 78.0:
        readiness = "Interview Ready"
        recommendation = "Advance to Final Round"
    elif overall >= 55.0:
        readiness = "Promising"
        recommendation = "Move to Technical Review"
    else:
        readiness = "Needs Preparation"
        recommendation = "Coaching Recommended"

    strengths = []
    improvements = []
    if avg_tk >= 72.0:
        strengths.append(f"Strong technical knowledge ({avg_tk}/100) relevant to {job_title}.")
    else:
        improvements.append(f"Deepen technical depth and architecture specifics ({avg_tk}/100).")

    if avg_cs >= 72.0:
        strengths.append(f"Clear, structured spoken communication ({avg_cs}/100).")
    else:
        improvements.append(f"Structure spoken answers with Problem -> Approach -> Result ({avg_cs}/100).")

    if avg_conf >= 72.0 and total_fillers <= 4:
        strengths.append(f"Confident delivery at {avg_wpm} WPM with minimal filler words ({total_fillers}).")
    elif total_fillers > 4:
        improvements.append(f"Reduce filler words ({total_fillers} detected across {len(answered)} answer(s)).")
    else:
        improvements.append(f"Build vocal confidence and steady pacing ({avg_wpm} WPM; ideal 110–160 WPM).")

    engines = sorted({t.scoring_engine for t in answered if t.scoring_engine})
    engine_label = engines[0] if len(engines) == 1 else "hybrid_voice_eval"

    summary = (
        f"Voice screening for {job_title} completed across {len(answered)} spoken response(s) "
        f"({total_duration}s total, {avg_wpm} WPM average). Composite score: {overall}/100 "
        f"(Technical: {avg_tk}, Communication: {avg_cs}, Confidence: {avg_conf}) — {readiness}."
    )

    return {
        "overall_score": overall,
        "technical_knowledge_score": avg_tk,
        "communication_skill_score": avg_cs,
        "confidence_score": avg_conf,
        "avg_wpm": avg_wpm,
        "total_filler_words": total_fillers,
        "total_duration_seconds": total_duration,
        "readiness_level": readiness,
        "hiring_recommendation": recommendation,
        "summary": summary,
        "strengths": strengths,
        "improvement_areas": improvements,
        "scoring_engine": engine_label,
    }
