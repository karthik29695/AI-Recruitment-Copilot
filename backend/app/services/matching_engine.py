"""
Milestone 2: Hybrid AI Candidate-Job Matching, Scoring & Ranking Engine
Combines:
1. Canonical Skill Ontology + `all-MiniLM-L6-v2` FAISS Vector Similarity
2. Azure OpenAI (Primary) -> Google AI Studio Gemini (Fallback) -> Local Hybrid Scorer
3. Multi-Factor Hiring Score Calculation & Candidate Ranking
4. 100% Skill Gap Report & Structured Learning Recommendation Persistence
"""

import json
import re
from typing import Dict, List, Any, Optional
from sqlalchemy.orm import Session

from app.services.skill_ontology import normalize_skill, are_skills_matching
from app.services.vector_store import (
    vector_store,
    build_job_embedding_text,
    build_candidate_embedding_text,
)
from app.services.learning_recommender import generate_learning_recommendations
from app.services.llm_matcher import evaluate_with_llm


def parse_skills(skills_data: Any) -> List[str]:
    """Normalize and extract a clean list of skills from comma-separated or JSON text."""
    if not skills_data:
        return []
    if isinstance(skills_data, list):
        return [str(s).strip() for s in skills_data if str(s).strip()]
    if isinstance(skills_data, str):
        try:
            parsed = json.loads(skills_data)
            if isinstance(parsed, list):
                return [str(s).strip() for s in parsed if str(s).strip()]
        except Exception:
            pass
        tokens = re.split(r"[,;\n/]+", skills_data)
        return [t.strip() for t in tokens if t.strip()]
    return []


def extract_years_experience(exp_text: str) -> float:
    """Extract numeric years of experience from experience string (e.g. '5 years', '6 months')."""
    if not exp_text:
        return 0.0
    lower = exp_text.lower()
    yr_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:\+)?\s*(?:years?|yrs?)", lower)
    if yr_match:
        try:
            return float(yr_match.group(1))
        except ValueError:
            pass
    mo_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:months?|mos?)", lower)
    if mo_match:
        try:
            return round(float(mo_match.group(1)) / 12.0, 2)
        except ValueError:
            pass
    generic_match = re.search(r"(\d+(?:\.\d+)?)\s*\+?", lower)
    if generic_match:
        try:
            return float(generic_match.group(1))
        except ValueError:
            return 0.0
    return 0.0


def _score_to_recommendation(
    score: float,
    skill_match_score: Optional[float] = None,
    semantic_similarity: Optional[float] = None,
) -> tuple[str, str]:
    # Require strong core skill coverage for top "Highly Recommended" tier
    if score >= 88.0 and (skill_match_score is None or skill_match_score >= 85.0):
        return "Highly Recommended", "success"
    elif score >= 70.0:
        return "Recommended", "primary"
    elif score >= 44.0 or (
        score >= 38.0
        and (skill_match_score or 0.0) >= 16.0
        and (semantic_similarity or 0.0) >= 55.0
    ):
        return "Consider with Training", "warning"
    else:
        return "Underqualified", "danger"


def evaluate_candidate_match(
    candidate_skills_raw: str,
    job_skills_raw: str,
    candidate_exp_raw: str = "",
    job_exp_raw: str = "",
    candidate_profile: Optional[Dict[str, Any]] = None,
    job_info: Optional[Dict[str, Any]] = None,
    candidate_id: Optional[int] = None,
    job_id: Optional[int] = None,
    use_vector: bool = True,
    use_llm: bool = True,
    bypass_llm_cache: bool = False,
) -> Dict[str, Any]:
    """
    Computes candidate-job compatibility using:
      1. Ontology + `all-MiniLM-L6-v2` skill-level semantic matching
      2. FAISS vector cosine similarity over Candidate Profile <-> Job Description
      3. Optional LLM evaluation (Azure OpenAI -> Google AI Studio Gemini fallback)
      4. Multi-factor Hiring Score & Skill Gap + Learning Recommendations
    """
    raw_cand_skills = parse_skills(candidate_skills_raw)
    raw_job_skills = parse_skills(job_skills_raw)

    # Normalize to canonical taxonomy
    cand_canonical_map: Dict[str, str] = {}
    for s in raw_cand_skills:
        canonical = normalize_skill(s)
        if canonical:
            cand_canonical_map[canonical.lower()] = canonical

    job_canonical_map: Dict[str, str] = {}
    for s in raw_job_skills:
        canonical = normalize_skill(s)
        if canonical:
            job_canonical_map[canonical.lower()] = canonical

    matched_canonical = set()
    semantic_partial_credits: Dict[str, float] = {}

    for j_key, j_val in job_canonical_map.items():
        if j_key in cand_canonical_map:
            matched_canonical.add(j_key)
            continue
        # Check ontology alias equivalence
        ontology_hit = False
        for _, c_val in cand_canonical_map.items():
            if are_skills_matching(j_val, c_val):
                matched_canonical.add(j_key)
                ontology_hit = True
                break
        if ontology_hit:
            continue

        # Check dense `all-MiniLM-L6-v2` skill-to-skill semantic similarity
        if use_vector and cand_canonical_map:
            best_sim = 0.0
            for c_val in cand_canonical_map.values():
                sim = vector_store.compute_cosine(j_val, c_val)
                if sim > best_sim:
                    best_sim = sim
            # High semantic overlap (e.g. "PyTorch" <-> "Deep Learning", "FastAPI" <-> "RESTful APIs")
            if best_sim >= 0.72:
                matched_canonical.add(j_key)
            elif best_sim >= 0.48:
                semantic_partial_credits[j_key] = round((best_sim - 0.48) / 0.24 * 0.55, 2)

    missing_canonical = set(job_canonical_map.keys()) - matched_canonical
    extra_canonical = set(cand_canonical_map.keys()) - matched_canonical

    matched_skills = sorted([job_canonical_map[k] for k in matched_canonical])
    missing_skills = sorted([job_canonical_map[k] for k in missing_canonical])
    extra_skills = sorted([cand_canonical_map[k] for k in extra_canonical])

    # 1. Skill Match %
    if job_canonical_map:
        effective_hits = len(matched_skills) + sum(semantic_partial_credits.values())
        skill_ratio = min(effective_hits / len(job_canonical_map), 1.0)
    else:
        skill_ratio = 1.0
    skill_match_score = round(skill_ratio * 100.0, 1)

    # 2. Experience Match %
    cand_years = extract_years_experience(candidate_exp_raw)
    req_years = extract_years_experience(job_exp_raw)
    is_entry_role = req_years <= 0.5 or "intern" in ((job_info or {}).get("job_title", "") or "").lower()

    if is_entry_role:
        exp_ratio = 1.0 if cand_years >= 0 else 0.8
    elif req_years > 0:
        if cand_years >= req_years:
            exp_ratio = 1.0
        elif cand_years > 0:
            exp_ratio = max(cand_years / req_years, 0.25)
        else:
            # Has projects/education but 0 formal years listed
            exp_ratio = 0.30 if (candidate_profile and candidate_profile.get("projects")) else 0.15
    else:
        exp_ratio = 1.0
    experience_match_score = round(min(exp_ratio, 1.0) * 100.0, 1)

    # 3. FAISS Vector Semantic Similarity (all-MiniLM-L6-v2)
    cand_profile_data = candidate_profile or {}
    job_data = job_info or {}
    if use_vector:
        cand_embed_text = build_candidate_embedding_text(
            skills=", ".join(cand_canonical_map.values()) or candidate_skills_raw,
            experience=candidate_exp_raw or cand_profile_data.get("experience", ""),
            education=cand_profile_data.get("education", ""),
            projects=cand_profile_data.get("projects", ""),
            certifications=cand_profile_data.get("certifications", ""),
        )
        job_embed_text = build_job_embedding_text(
            job_title=job_data.get("job_title", ""),
            department=job_data.get("department", ""),
            required_skills=", ".join(job_canonical_map.values()) or job_skills_raw,
            experience_required=job_exp_raw or job_data.get("experience_required", ""),
            job_description=job_data.get("job_description", ""),
        )
        semantic_similarity = vector_store.compute_similarity_pair(
            candidate_text=cand_embed_text,
            job_text=job_embed_text,
            candidate_id=candidate_id,
            job_id=job_id,
        )
    else:
        semantic_similarity = skill_match_score

    # 4. Hybrid Scoring (Local Baseline)
    project_bonus = 1.5 if cand_profile_data.get("projects") else 0.0
    cert_bonus = 1.0 if cand_profile_data.get("certifications") else 0.0
    extra_skill_bonus = min(len(extra_skills) * 0.5, 1.5)
    skill_gate = min(skill_match_score / 100.0, 1.0)
    gated_bonus = (project_bonus + cert_bonus + extra_skill_bonus) * (skill_gate ** 1.5)

    # Weighted composite: 52% skill coverage + 26% FAISS semantic similarity + 22% experience alignment
    local_composite = (
        (skill_match_score * 0.52)
        + (semantic_similarity * 0.26)
        + (experience_match_score * 0.22)
    )
    match_score = round(max(min(local_composite + gated_bonus * 0.5, 99.0), 15.0), 1)
    hiring_score = round(max(min(local_composite + gated_bonus, 98.5), 15.0), 1)
    scoring_engine = "faiss_semantic+ontology"
    semantic_fit_summary = ""
    llm_learning_recs = None

    # 5. Optional LLM Evaluation (Azure OpenAI -> Google AI Studio Gemini fallback)
    if use_llm and (job_info or candidate_profile):
        llm_profile = {
            "name": cand_profile_data.get("name", "Candidate"),
            "education": cand_profile_data.get("education", ""),
            "experience": candidate_exp_raw or cand_profile_data.get("experience", ""),
            "skills": ", ".join(cand_canonical_map.values()) or candidate_skills_raw,
            "projects": cand_profile_data.get("projects", ""),
            "certifications": cand_profile_data.get("certifications", ""),
        }
        llm_job = {
            "job_title": job_data.get("job_title", ""),
            "department": job_data.get("department", ""),
            "experience_required": job_exp_raw or job_data.get("experience_required", ""),
            "required_skills": ", ".join(job_canonical_map.values()) or job_skills_raw,
            "job_description": job_data.get("job_description", ""),
        }
        llm_res = evaluate_with_llm(llm_profile, llm_job, semantic_similarity, bypass_cache=bypass_llm_cache)
        if llm_res is not None:
            scoring_engine = llm_res["scoring_engine"]
            # Blend LLM judgment with deterministic ontology/FAISS signals for stability
            skill_match_score = round((llm_res["skill_match_percent"] * 0.70) + (skill_match_score * 0.30), 1)
            experience_match_score = round((llm_res["experience_match_percent"] * 0.70) + (experience_match_score * 0.30), 1)
            hiring_score = round((llm_res["hiring_score"] * 0.75) + (hiring_score * 0.25), 1)
            match_score = round(max(min((skill_match_score * 0.70 + semantic_similarity * 0.15 + experience_match_score * 0.15), 99.0), 15.0), 1)
            if llm_res["matched_skills"]:
                merged_matched = set(matched_skills) | {normalize_skill(s) or s for s in llm_res["matched_skills"]}
                matched_skills = sorted(list(merged_matched))
                # Ensure anything matched is removed from missing
                matched_lower = {m.lower() for m in matched_skills}
                missing_skills = [m for m in missing_skills if m.lower() not in matched_lower]
            semantic_fit_summary = llm_res["semantic_fit_summary"]
            llm_learning_recs = llm_res.get("learning_recommendations")

    recommendation, recommendation_badge = _score_to_recommendation(
        hiring_score,
        skill_match_score=skill_match_score,
        semantic_similarity=semantic_similarity,
    )

    # 6. Skill Gap & Learning Recommendations
    learning_bundle = generate_learning_recommendations(
        missing_skills=missing_skills,
        llm_recommendations=llm_learning_recs,
        matched_skills=matched_skills,
    )
    recommendation_notes = semantic_fit_summary or learning_bundle["recommendation_notes"]

    return {
        "match_score": match_score,
        "hiring_score": hiring_score,
        "skill_match_score": skill_match_score,
        "experience_match_score": experience_match_score,
        "semantic_similarity": semantic_similarity,
        "scoring_engine": scoring_engine,
        "matched_skills": matched_skills,
        "missing_skills": missing_skills,
        "extra_skills": extra_skills,
        "recommendation": recommendation,
        "recommendation_badge": recommendation_badge,
        "recommended_courses": learning_bundle["recommended_courses"],
        "learning_recommendations": learning_bundle["learning_plan"],
        "recommendation_notes": recommendation_notes,
    }


def rank_candidates_for_job(candidates_list: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Candidate Ranking Engine (Milestone 2):
    Ranks evaluated candidates descending by (hiring_score, match_score, semantic_similarity)
    and assigns deterministic 1-based rank positions.
    """
    sorted_list = sorted(
        candidates_list,
        key=lambda c: (
            float(c.get("hiring_score", 0.0)),
            float(c.get("match_score", 0.0)),
            float(c.get("semantic_similarity") or 0.0),
        ),
        reverse=True,
    )
    for idx, item in enumerate(sorted_list, start=1):
        item["rank"] = idx
    return sorted_list


def persist_match_and_skill_gap(
    db: Session,
    candidate_id: int,
    job_id: int,
    eval_res: Dict[str, Any],
    default_status: str = "Screened",
    overwrite_status: bool = False,
):
    """
    Guarantees that both CandidateMatch and SkillGapReport (100% coverage)
    are persisted in SQLite for every evaluated candidate-job pair.
    """
    from app.models.candidate_match import CandidateMatch
    from app.models.skill_gap import SkillGapReport

    match = (
        db.query(CandidateMatch)
        .filter(CandidateMatch.candidate_id == candidate_id, CandidateMatch.job_id == job_id)
        .first()
    )
    if not match:
        match = CandidateMatch(
            candidate_id=candidate_id,
            job_id=job_id,
            match_score=eval_res["match_score"],
            hiring_score=eval_res["hiring_score"],
            skill_match_score=eval_res.get("skill_match_score"),
            experience_match_score=eval_res.get("experience_match_score"),
            semantic_similarity=eval_res.get("semantic_similarity"),
            scoring_engine=eval_res.get("scoring_engine"),
            evaluation_summary=eval_res.get("recommendation_notes"),
            status=default_status,
        )
        db.add(match)
    else:
        match.match_score = eval_res["match_score"]
        match.hiring_score = eval_res["hiring_score"]
        match.skill_match_score = eval_res.get("skill_match_score")
        match.experience_match_score = eval_res.get("experience_match_score")
        match.semantic_similarity = eval_res.get("semantic_similarity")
        match.scoring_engine = eval_res.get("scoring_engine")
        match.evaluation_summary = eval_res.get("recommendation_notes")
        if overwrite_status:
            match.status = default_status

    gap = (
        db.query(SkillGapReport)
        .filter(SkillGapReport.candidate_id == candidate_id, SkillGapReport.job_id == job_id)
        .first()
    )
    if not gap:
        gap = SkillGapReport(
            candidate_id=candidate_id,
            job_id=job_id,
            matched_skills=json.dumps(eval_res["matched_skills"]),
            missing_skills=json.dumps(eval_res["missing_skills"]),
            recommended_courses=json.dumps(eval_res["recommended_courses"]),
            learning_plan=json.dumps(eval_res.get("learning_recommendations", [])),
            recommendation_notes=eval_res.get("recommendation_notes", ""),
        )
        db.add(gap)
    else:
        gap.matched_skills = json.dumps(eval_res["matched_skills"])
        gap.missing_skills = json.dumps(eval_res["missing_skills"])
        gap.recommended_courses = json.dumps(eval_res["recommended_courses"])
        gap.learning_plan = json.dumps(eval_res.get("learning_recommendations", []))
        gap.recommendation_notes = eval_res.get("recommendation_notes", "")

    return match, gap


def delete_job_cascade(db: Session, job) -> None:
    """
    Permanently delete a Job and all dependent database records
    (CandidateMatch, SkillGapReport, InterviewQuestion, InterviewSession, InterviewAnalyticsRecord)
    plus its FAISS embedding.
    """
    from app.models.candidate_match import CandidateMatch
    from app.models.skill_gap import SkillGapReport
    from app.models.interview_question import InterviewQuestion
    from app.models.interview_session import InterviewSession, InterviewTurn, InterviewAnalyticsRecord
    from app.models.voice_screening import VoiceScreeningSession, VoiceScreeningTurn
    from app.models.job_assessment import JobAssessment, JobAssessmentQuestion, AssessmentAttempt, AssessmentResponse

    job_id = job.job_id
    assess_ids = [
        aid for (aid,) in db.query(JobAssessment.assessment_id).filter(JobAssessment.job_id == job_id).all()
    ]
    if assess_ids:
        att_ids = [
            atid for (atid,) in db.query(AssessmentAttempt.attempt_id).filter(AssessmentAttempt.assessment_id.in_(assess_ids)).all()
        ]
        if att_ids:
            db.query(AssessmentResponse).filter(AssessmentResponse.attempt_id.in_(att_ids)).delete(synchronize_session=False)
            db.query(AssessmentAttempt).filter(AssessmentAttempt.attempt_id.in_(att_ids)).delete(synchronize_session=False)
        db.query(JobAssessmentQuestion).filter(JobAssessmentQuestion.assessment_id.in_(assess_ids)).delete(synchronize_session=False)
        db.query(JobAssessment).filter(JobAssessment.assessment_id.in_(assess_ids)).delete(synchronize_session=False)
    vs_ids = [
        vid for (vid,) in db.query(VoiceScreeningSession.screening_id).filter(VoiceScreeningSession.job_id == job_id).all()
    ]
    if vs_ids:
        db.query(VoiceScreeningTurn).filter(VoiceScreeningTurn.screening_id.in_(vs_ids)).delete(synchronize_session=False)
        db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id.in_(vs_ids)).delete(synchronize_session=False)
    session_ids = [
        sid for (sid,) in db.query(InterviewSession.session_id).filter(InterviewSession.job_id == job_id).all()
    ]
    if session_ids:
        db.query(InterviewAnalyticsRecord).filter(InterviewAnalyticsRecord.session_id.in_(session_ids)).delete(synchronize_session=False)
        db.query(InterviewTurn).filter(InterviewTurn.session_id.in_(session_ids)).delete(synchronize_session=False)
        db.query(InterviewSession).filter(InterviewSession.session_id.in_(session_ids)).delete(synchronize_session=False)
    db.query(InterviewQuestion).filter(InterviewQuestion.job_id == job_id).delete(synchronize_session=False)
    db.query(SkillGapReport).filter(SkillGapReport.job_id == job_id).delete(synchronize_session=False)
    db.query(CandidateMatch).filter(CandidateMatch.job_id == job_id).delete(synchronize_session=False)
    db.delete(job)
    db.commit()
    vector_store.delete_job(job_id)


def _safe_json_loads(data: Any, default: Any = None) -> Any:
    if default is None:
        default = []
    if not data:
        return default
    if isinstance(data, (list, dict)):
        return data
    try:
        return json.loads(data)
    except Exception:
        return default


def build_candidate_dossier(db: Session, job, cand) -> Dict[str, Any]:
    """
    Build the complete candidate evaluation dossier from stored SQLite records
    (Candidate, CandidateMatch, SkillGapReport, InterviewQuestion) with zero LLM API calls.
    Falls back to local FAISS+Ontology scoring only if no persisted report exists yet.
    """
    from app.models.candidate_match import CandidateMatch
    from app.models.skill_gap import SkillGapReport
    from app.models.interview_question import InterviewQuestion
    from app.services.question_engine import generate_interview_questions_for_role

    match = (
        db.query(CandidateMatch)
        .filter(CandidateMatch.job_id == job.job_id, CandidateMatch.candidate_id == cand.candidate_id)
        .first()
    )
    gap = (
        db.query(SkillGapReport)
        .filter(SkillGapReport.job_id == job.job_id, SkillGapReport.candidate_id == cand.candidate_id)
        .first()
    )

    if match and gap:
        matched_skills = _safe_json_loads(gap.matched_skills, [])
        missing_skills = _safe_json_loads(gap.missing_skills, [])
        recommended_courses = _safe_json_loads(gap.recommended_courses, [])
        learning_plan_raw = _safe_json_loads(gap.learning_plan, [])
        recommendation, recommendation_badge = _score_to_recommendation(
            match.hiring_score or 0.0,
            skill_match_score=match.skill_match_score,
            semantic_similarity=match.semantic_similarity,
        )
        matched_lower = {str(s).lower() for s in matched_skills}
        extra_skills = [s for s in parse_skills(cand.skills) if s.lower() not in matched_lower]
        eval_res = {
            "match_score": match.match_score,
            "hiring_score": match.hiring_score,
            "skill_match_score": match.skill_match_score,
            "experience_match_score": match.experience_match_score,
            "semantic_similarity": match.semantic_similarity,
            "scoring_engine": match.scoring_engine,
            "recommendation": recommendation,
            "recommendation_badge": recommendation_badge,
            "matched_skills": matched_skills,
            "missing_skills": missing_skills,
            "extra_skills": extra_skills,
            "recommendation_notes": gap.recommendation_notes or match.evaluation_summary or "",
            "recommended_courses": recommended_courses,
            "learning_recommendations": learning_plan_raw,
        }
    else:
        cand_profile = {
            "name": cand.name,
            "education": cand.education or "",
            "experience": cand.experience or "",
            "skills": cand.skills or "",
            "projects": cand.projects or "",
            "certifications": cand.certifications or "",
        }
        job_info = {
            "job_title": job.job_title,
            "department": job.department or "",
            "required_skills": job.required_skills or "",
            "experience_required": job.experience_required or "",
            "job_description": job.job_description or "",
        }
        eval_res = evaluate_candidate_match(
            candidate_skills_raw=cand.skills,
            job_skills_raw=job.required_skills,
            candidate_exp_raw=cand.experience,
            job_exp_raw=job.experience_required,
            candidate_profile=cand_profile,
            job_info=job_info,
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            use_vector=True,
            use_llm=False,
        )
        if match:
            match, gap = persist_match_and_skill_gap(
                db=db,
                candidate_id=cand.candidate_id,
                job_id=job.job_id,
                eval_res=eval_res,
                default_status=match.status,
            )
            db.commit()
            db.refresh(match)

    saved_questions = (
        db.query(InterviewQuestion)
        .filter(InterviewQuestion.job_id == job.job_id, InterviewQuestion.candidate_id == cand.candidate_id)
        .all()
    )
    if not saved_questions and match:
        job_skills = parse_skills(job.required_skills)
        generated = generate_interview_questions_for_role(
            job_title=job.job_title,
            required_skills=job_skills,
            missing_skills=eval_res["missing_skills"],
        )
        for q in generated:
            db.add(
                InterviewQuestion(
                    job_id=job.job_id,
                    candidate_id=cand.candidate_id,
                    question_text=q["question_text"],
                    difficulty_level=q["difficulty_level"],
                    category=q["category"],
                    response_time=q["response_time"],
                )
            )
        db.commit()
        saved_questions = (
            db.query(InterviewQuestion)
            .filter(InterviewQuestion.job_id == job.job_id, InterviewQuestion.candidate_id == cand.candidate_id)
            .all()
        )

    return {
        "candidate": cand,
        "job_id": job.job_id,
        "job_title": job.job_title,
        "match_score": match.match_score if match else eval_res["match_score"],
        "hiring_score": match.hiring_score if match else eval_res["hiring_score"],
        "skill_match_score": (
            match.skill_match_score if (match and match.skill_match_score is not None) else eval_res.get("skill_match_score")
        ),
        "experience_match_score": (
            match.experience_match_score
            if (match and match.experience_match_score is not None)
            else eval_res.get("experience_match_score")
        ),
        "semantic_similarity": (
            match.semantic_similarity if (match and match.semantic_similarity is not None) else eval_res.get("semantic_similarity")
        ),
        "scoring_engine": (match.scoring_engine if match else None) or eval_res.get("scoring_engine"),
        "status": match.status if match else "Not Applied",
        "recommendation": eval_res["recommendation"],
        "recommendation_badge": eval_res["recommendation_badge"],
        "matched_skills": eval_res["matched_skills"],
        "missing_skills": eval_res["missing_skills"],
        "extra_skills": eval_res["extra_skills"],
        "recommendation_notes": eval_res["recommendation_notes"],
        "recommended_courses": eval_res["recommended_courses"],
        "learning_recommendations": [
            lr for lr in (eval_res.get("learning_recommendations") or []) if isinstance(lr, dict)
        ],
        "questions": [
            {
                "question_text": q.question_text,
                "difficulty_level": q.difficulty_level,
                "category": q.category,
                "response_time": q.response_time,
            }
            for q in saved_questions
        ],
        "latest_interview_report": _get_latest_interview_report_dict(db, job.job_id, cand.candidate_id),
        "latest_voice_screening": _get_latest_voice_screening_dict(db, job.job_id, cand.candidate_id),
        "latest_official_assessment": _get_latest_official_assessment_dict(db, job.job_id, cand.candidate_id),
    }


def _get_latest_interview_report_dict(db: Session, job_id: int, candidate_id: int) -> Optional[Dict[str, Any]]:
    from app.models.interview_session import InterviewSession
    from app.models.candidate import Candidate
    from app.models.job import Job

    sess = (
        db.query(InterviewSession)
        .filter(
            InterviewSession.job_id == job_id,
            InterviewSession.candidate_id == candidate_id,
            InterviewSession.status == "completed",
            InterviewSession.is_official == True,
        )
        .order_by(InterviewSession.completed_at.desc())
        .first()
    )
    if not sess:
        return None
    cand = db.query(Candidate).filter(Candidate.candidate_id == candidate_id).first()
    job = db.query(Job).filter(Job.job_id == job_id).first()
    return {
        "session_id": sess.session_id,
        "candidate_id": sess.candidate_id,
        "candidate_name": cand.name if cand else "Candidate",
        "job_id": sess.job_id,
        "job_title": job.job_title if job else "Role",
        "difficulty": sess.difficulty or "Mixed",
        "interview_mode": getattr(sess, "interview_mode", "conversational") or "conversational",
        "status": sess.status,
        "total_questions": sess.total_questions or 0,
        "answered_questions": sess.answered_questions or 0,
        "overall_score": sess.overall_score,
        "technical_score": sess.technical_score,
        "communication_score": sess.communication_score,
        "problem_solving_score": sess.problem_solving_score,
        "readiness_level": sess.readiness_level,
        "hiring_recommendation": sess.hiring_recommendation,
        "report_summary": sess.report_summary,
        "strengths": _safe_json_loads(sess.strengths, []),
        "improvement_areas": _safe_json_loads(sess.improvement_areas, []),
        "scoring_engine": sess.scoring_engine,
        "ats_synced": bool(sess.ats_synced),
        "ats_status_after": sess.ats_status_after,
        "started_at": sess.started_at,
        "completed_at": sess.completed_at,
    }


def _get_latest_official_assessment_dict(db: Session, job_id: int, candidate_id: int) -> Optional[Dict[str, Any]]:
    from app.models.job_assessment import AssessmentAttempt, JobAssessment

    att = (
        db.query(AssessmentAttempt)
        .filter(
            AssessmentAttempt.job_id == job_id,
            AssessmentAttempt.candidate_id == candidate_id,
            AssessmentAttempt.status == "completed",
        )
        .order_by(AssessmentAttempt.completed_at.desc())
        .first()
    )
    if not att:
        return None
    assess = db.query(JobAssessment).filter(JobAssessment.assessment_id == att.assessment_id).first()
    return {
        "attempt_id": att.attempt_id,
        "assessment_id": att.assessment_id,
        "title": assess.title if assess else "Official Assessment",
        "overall_score": att.overall_score,
        "total_points_earned": att.total_points_earned,
        "total_points_possible": att.total_points_possible,
        "mcq_score": att.mcq_score,
        "voice_score": att.voice_score,
        "coding_score": att.coding_score,
        "written_score": att.written_score,
        "avg_wpm": att.avg_wpm,
        "total_filler_words": att.total_filler_words or 0,
        "readiness_level": att.readiness_level,
        "hiring_recommendation": att.hiring_recommendation,
        "summary": att.summary,
        "strengths": _safe_json_loads(att.strengths, []),
        "improvement_areas": _safe_json_loads(att.improvement_areas, []),
        "ats_status_after": att.ats_status_after,
        "duration_seconds": att.duration_seconds or 0.0,
        "completed_at": att.completed_at.isoformat() if att.completed_at else None,
    }


def _get_latest_voice_screening_dict(db: Session, job_id: int, candidate_id: int) -> Optional[Dict[str, Any]]:
    from app.models.voice_screening import VoiceScreeningSession
    from app.models.candidate import Candidate
    from app.models.job import Job

    sess = (
        db.query(VoiceScreeningSession)
        .filter(
            VoiceScreeningSession.job_id == job_id,
            VoiceScreeningSession.candidate_id == candidate_id,
            VoiceScreeningSession.status == "completed",
            VoiceScreeningSession.is_official == True,
        )
        .order_by(VoiceScreeningSession.completed_at.desc())
        .first()
    )
    if not sess:
        return None
    cand = db.query(Candidate).filter(Candidate.candidate_id == candidate_id).first()
    job = db.query(Job).filter(Job.job_id == job_id).first()
    return {
        "screening_id": sess.screening_id,
        "candidate_id": sess.candidate_id,
        "candidate_name": cand.name if cand else "Candidate",
        "job_id": sess.job_id,
        "job_title": job.job_title if job else "Role",
        "difficulty": sess.difficulty or "Mixed",
        "status": sess.status,
        "total_questions": sess.total_questions or 0,
        "answered_questions": sess.answered_questions or 0,
        "overall_score": sess.overall_score,
        "technical_knowledge_score": sess.technical_knowledge_score,
        "communication_skill_score": sess.communication_skill_score,
        "confidence_score": sess.confidence_score,
        "avg_wpm": sess.avg_wpm,
        "total_filler_words": sess.total_filler_words or 0,
        "total_duration_seconds": sess.total_duration_seconds or 0.0,
        "readiness_level": sess.readiness_level,
        "hiring_recommendation": sess.hiring_recommendation,
        "summary": sess.summary,
        "strengths": _safe_json_loads(sess.strengths, []),
        "improvement_areas": _safe_json_loads(sess.improvement_areas, []),
        "scoring_engine": sess.scoring_engine,
        "ats_synced": bool(sess.ats_synced),
        "ats_status_after": sess.ats_status_after,
        "started_at": sess.started_at,
        "completed_at": sess.completed_at,
    }


def _get_latest_official_assessment_dict(db: Session, job_id: int, candidate_id: int) -> Optional[Dict[str, Any]]:
    from app.models.job_assessment import AssessmentAttempt, JobAssessment

    att = (
        db.query(AssessmentAttempt)
        .filter(
            AssessmentAttempt.job_id == job_id,
            AssessmentAttempt.candidate_id == candidate_id,
            AssessmentAttempt.status == "completed",
        )
        .order_by(AssessmentAttempt.completed_at.desc())
        .first()
    )
    if not att:
        return None
    assess = db.query(JobAssessment).filter(JobAssessment.assessment_id == att.assessment_id).first()
    return {
        "attempt_id": att.attempt_id,
        "assessment_id": att.assessment_id,
        "title": assess.title if assess else "Official Assessment",
        "overall_score": att.overall_score,
        "total_points_earned": att.total_points_earned,
        "total_points_possible": att.total_points_possible,
        "mcq_score": att.mcq_score,
        "voice_score": att.voice_score,
        "coding_score": att.coding_score,
        "written_score": att.written_score,
        "avg_wpm": att.avg_wpm,
        "total_filler_words": att.total_filler_words or 0,
        "readiness_level": att.readiness_level,
        "hiring_recommendation": att.hiring_recommendation,
        "summary": att.summary,
        "strengths": _safe_json_loads(att.strengths, []),
        "improvement_areas": _safe_json_loads(att.improvement_areas, []),
        "ats_status_after": att.ats_status_after,
        "duration_seconds": att.duration_seconds or 0.0,
        "completed_at": att.completed_at.isoformat() if att.completed_at else None,
    }
