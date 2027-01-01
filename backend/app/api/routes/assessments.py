"""
Official Mixed-Format Job Assessments & Ranked Leaderboard API (Milestone 4+).
Separates Recruiter/Admin-published fixed job assessments (MCQs + Voice + Coding + Written Q&A)
from private candidate mock practice.

Key Rules:
  - Practice mocks remain strictly private to candidates (`is_official=False`).
  - Official assessments are authored/edited per job (AI-generated + custom questions) and published.
  - ONLY candidates who have applied to the job can start the official assessment (enforced server-side).
  - Each candidate gets 1 official attempt per job assessment (Recruiter/Admin may reset/grant retake).
  - Answer keys (`correct_option`) and hidden coding test cases are strictly stripped for candidates.
  - Completing an official assessment updates the ranked Leaderboard, Dossier, Analytics, and ATS stage.
"""

from datetime import datetime, timezone
import json
import os
import re
from typing import Any, Dict, List, Optional
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, model_validator
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.company import companies_match, get_job_company, get_user_company
from app.core.config import settings
from app.db.session import get_db
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.job import Job
from app.models.job_assessment import (
    AssessmentAttempt,
    AssessmentResponse,
    JobAssessment,
    JobAssessmentQuestion,
)
from app.models.user import User
from app.services.ats_connector import update_ats_status_after_interview
from app.services.code_runner import execute_coding_submission
from app.services.interview_evaluator import (
    evaluate_candidate_answer,
    evaluate_coding_answer,
    evaluate_mcq_answer,
)
from app.services.matching_engine import parse_skills
from app.services.question_engine import (
    generate_coding_challenges_for_role,
    generate_interview_questions_for_role,
    generate_mcq_questions_for_role,
    get_starter_codes_for_challenge,
    normalize_difficulty,
)
from app.services.voice_analyzer import evaluate_voice_answer, generate_voice_screening_questions

router = APIRouter(prefix="/assessments", tags=["Official Assessments & Leaderboard"])

DEMO_OPERATOR_EMAILS = {"hr@infosys.com", "recruiter@infosys.com"}
ALLOWED_AUDIO_EXTS = {".webm", ".wav", ".mp3", ".ogg", ".m4a"}
MAX_AUDIO_BYTES = 10 * 1024 * 1024


# =========================================================================
# Request Schemas
# =========================================================================

class AssessmentMetaIn(BaseModel):
    title: str = ""
    description: str = ""
    difficulty: str = "Mixed"
    time_limit_minutes: Optional[int] = Field(None, ge=5, le=240)
    passing_score: float = Field(60.0, ge=0.0, le=100.0)
    require_applied: bool = True


class GenerateMixIn(BaseModel):
    difficulty: str = "Mixed"
    mcq_count: int = Field(2, ge=0, le=10)
    voice_count: int = Field(2, ge=0, le=10)
    coding_count: int = Field(1, ge=0, le=10)
    written_count: int = Field(1, ge=0, le=10)
    mcq_points: float = Field(10.0, ge=0.0, le=100.0)
    voice_points: float = Field(20.0, ge=0.0, le=100.0)
    coding_points: float = Field(30.0, ge=0.0, le=100.0)
    written_points: float = Field(15.0, ge=0.0, le=100.0)
    coding_categories: List[str] = []
    replace_existing: bool = False
    use_llm: bool = False

    @model_validator(mode="after")
    def validate_points_for_counts(self):
        pairs = [
            ("mcq", "mcq_count", "mcq_points"),
            ("voice", "voice_count", "voice_points"),
            ("coding", "coding_count", "coding_points"),
            ("written", "written_count", "written_points"),
        ]
        for label, ck, pk in pairs:
            cnt = getattr(self, ck)
            pts = getattr(self, pk)
            if cnt == 0:
                setattr(self, pk, 0.0)
            elif pts <= 0:
                raise ValueError(f"{label}_points must be between 1 and 100 when {ck} > 0.")
        return self


class QuestionPointsIn(BaseModel):
    points: float = Field(..., gt=0.0, le=100.0)


class AssessmentQuestionIn(BaseModel):
    question_type: str = "conversational"  # mcq | voice | coding | conversational
    category: str = "Technical"
    difficulty_level: str = "Intermediate"
    points: float = Field(10.0, gt=0.0, le=100.0)
    question_text: str
    expected_topics: List[str] = []
    options: List[Dict[str, str]] = []  # [{"id":"A","text":"..."}]
    correct_option: Optional[str] = None  # "A"|"B"|"C"|"D"
    explanation: str = ""
    starter_code: Optional[str] = None
    test_spec: Optional[Dict[str, Any]] = None  # {function_name, sample_cases, test_cases}
    order_index: Optional[int] = None


class AssessmentRespondIn(BaseModel):
    answer_text: str = ""
    transcript_text: str = ""
    duration_seconds: float = 0.0
    language: str = "python"
    use_llm: bool = True


class AssessmentRunCodeIn(BaseModel):
    code: str
    language: str = "python"


# =========================================================================
# Helpers & Security Guards
# =========================================================================

def _loads(raw: Optional[str], default: Any):
    if not raw:
        return default
    if isinstance(raw, (list, dict)):
        return raw
    try:
        return json.loads(raw)
    except Exception:
        return default


def _is_demo_operator(user: User) -> bool:
    return user.email.lower() in DEMO_OPERATOR_EMAILS


def _require_operator(user: User) -> None:
    if (user.role or "").lower() not in ("hr", "admin", "recruiter"):
        raise HTTPException(status_code=403, detail="Only recruiters, HR managers, and admins can manage assessments.")


def _operator_org(user: User) -> str:
    return "Infosys" if _is_demo_operator(user) else (get_user_company(user) or "Organization")


def _can_access_job(user: User, job: Job) -> bool:
    if _is_demo_operator(user):
        return bool(job.is_demo or companies_match(get_job_company(job), "Infosys"))
    return bool(not job.is_demo and companies_match(get_job_company(job), get_user_company(user)))


def _resolve_candidate(db: Session, user: User) -> Candidate:
    cand = db.query(Candidate).filter(
        (Candidate.user_id == user.id) | (Candidate.email == user.email)
    ).first()
    if cand:
        return cand
    cand = Candidate(
        user_id=user.id,
        name=user.full_name or "Candidate",
        email=user.email,
        phone=user.phone or "",
        education="",
        experience="Entry Level / Fresher",
        skills="",
        is_demo=user.email.lower() == "candidate@gmail.com",
    )
    db.add(cand)
    db.commit()
    db.refresh(cand)
    return cand


def _get_or_create_draft(db: Session, job: Job, user: User) -> JobAssessment:
    assess = db.query(JobAssessment).filter(JobAssessment.job_id == job.job_id).first()
    if assess:
        return assess
    org = "Infosys" if job.is_demo else (get_job_company(job) or _operator_org(user))
    assess = JobAssessment(
        job_id=job.job_id,
        organization=org,
        title=f"{job.job_title} — Official Technical Assessment",
        description="Complete all sections (MCQs, Voice Answers, Coding & Written Q&A). Results appear on the recruiter leaderboard.",
        difficulty="Mixed",
        time_limit_minutes=None,
        passing_score=60.0,
        status="draft",
        require_applied=True,
        created_by_user_id=user.id,
    )
    db.add(assess)
    db.commit()
    db.refresh(assess)
    return assess


def _serialize_question(q: JobAssessmentQuestion, include_secrets: bool = False) -> Dict[str, Any]:
    test_spec = _loads(q.test_spec, {}) if q.test_spec else {}
    corr_meta = _loads(q.correct_option, {}) if q.correct_option else {}
    sample_cases = test_spec.get("sample_cases", []) if isinstance(test_spec, dict) else []
    starter_codes: Dict[str, str] = {}
    if q.question_type == "coding":
        if isinstance(test_spec, dict) and isinstance(test_spec.get("starter_codes"), dict) and test_spec.get("starter_codes"):
            starter_codes = test_spec["starter_codes"]
        else:
            fn_name = test_spec.get("function_name", "") if isinstance(test_spec, dict) else ""
            starter_codes = get_starter_codes_for_challenge(fn_name, q.starter_code)
    out: Dict[str, Any] = {
        "question_id": q.question_id,
        "assessment_id": q.assessment_id,
        "order_index": q.order_index,
        "question_type": q.question_type,
        "category": q.category,
        "difficulty_level": q.difficulty_level,
        "points": float(q.points or 10.0),
        "question_text": q.question_text,
        "expected_topics": _loads(q.expected_topics, []),
        "options": _loads(q.options, []),
        "starter_code": q.starter_code,
        "starter_codes": starter_codes,
        "sample_cases": sample_cases,
        "source": q.source,
    }
    if include_secrets:
        out["correct_option"] = corr_meta.get("correct_option") if isinstance(corr_meta, dict) else None
        out["explanation"] = corr_meta.get("explanation", "") if isinstance(corr_meta, dict) else ""
        out["test_spec"] = test_spec if isinstance(test_spec, dict) else None
    return out


def _serialize_assessment(db: Session, assess: JobAssessment, include_secrets: bool = False) -> Dict[str, Any]:
    questions = (
        db.query(JobAssessmentQuestion)
        .filter(JobAssessmentQuestion.assessment_id == assess.assessment_id)
        .order_by(JobAssessmentQuestion.order_index, JobAssessmentQuestion.question_id)
        .all()
    )
    total_pts = round(sum(float(q.points or 0.0) for q in questions), 1)
    type_counts: Dict[str, int] = {"mcq": 0, "voice": 0, "coding": 0, "conversational": 0}
    for q in questions:
        type_counts[q.question_type] = type_counts.get(q.question_type, 0) + 1

    attempt_count = db.query(AssessmentAttempt).filter(
        AssessmentAttempt.assessment_id == assess.assessment_id,
        AssessmentAttempt.status == "completed",
    ).count()

    return {
        "assessment_id": assess.assessment_id,
        "job_id": assess.job_id,
        "organization": assess.organization,
        "title": assess.title,
        "description": assess.description or "",
        "difficulty": assess.difficulty or "Mixed",
        "time_limit_minutes": assess.time_limit_minutes,
        "passing_score": float(assess.passing_score or 60.0),
        "status": assess.status,
        "require_applied": bool(assess.require_applied),
        "total_questions": len(questions),
        "total_points": total_pts,
        "section_counts": type_counts,
        "completed_attempts": attempt_count,
        "published_at": assess.published_at.isoformat() if assess.published_at else None,
        "questions": [_serialize_question(q, include_secrets=include_secrets) for q in questions],
    }


def _serialize_response(r: AssessmentResponse, reveal_feedback: bool = True) -> Dict[str, Any]:
    out = {
        "response_id": r.response_id,
        "question_id": r.question_id,
        "question_index": r.question_index,
        "question_type": r.question_type,
        "answer_text": r.answer_text,
        "transcript_text": r.transcript_text,
        "has_audio": bool(r.audio_filename),
        "audio_url": (
            f"{settings.API_V1_STR}/assessments/attempts/{r.attempt_id}/questions/{r.question_id}/audio"
            if r.audio_filename
            else None
        ),
        "duration_seconds": r.duration_seconds or 0.0,
        "word_count": r.word_count or 0,
        "wpm": r.wpm,
        "filler_word_count": r.filler_word_count or 0,
        "filler_words": _loads(r.filler_words_json, {}),
        "execution_result": _loads(r.execution_result, None),
        "points_possible": float(r.points_possible or 10.0),
        "points_earned": float(r.points_earned or 0.0),
        "score_pct": r.score_pct,
        "answered_at": r.answered_at.isoformat() if r.answered_at else None,
    }
    if reveal_feedback:
        out.update({
            "technical_score": r.technical_score,
            "communication_score": r.communication_score,
            "confidence_score": r.confidence_score,
            "feedback": r.feedback,
            "follow_up_question": r.follow_up_question,
            "scoring_engine": r.scoring_engine,
        })
    return out


def _serialize_attempt(db: Session, att: AssessmentAttempt, include_secrets: bool = False) -> Dict[str, Any]:
    assess = db.query(JobAssessment).filter(JobAssessment.assessment_id == att.assessment_id).first()
    cand = db.query(Candidate).filter(Candidate.candidate_id == att.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == att.job_id).first()
    questions = (
        db.query(JobAssessmentQuestion)
        .filter(JobAssessmentQuestion.assessment_id == att.assessment_id)
        .order_by(JobAssessmentQuestion.order_index, JobAssessmentQuestion.question_id)
        .all()
    )
    responses = (
        db.query(AssessmentResponse)
        .filter(AssessmentResponse.attempt_id == att.attempt_id)
        .order_by(AssessmentResponse.question_index)
        .all()
    )
    reveal_answers = include_secrets or att.status == "completed"
    return {
        "attempt_id": att.attempt_id,
        "assessment_id": att.assessment_id,
        "job_id": att.job_id,
        "job_title": job.job_title if job else "Role",
        "title": assess.title if assess else "Official Assessment",
        "time_limit_minutes": assess.time_limit_minutes if assess else None,
        "passing_score": float(assess.passing_score or 60.0) if assess else 60.0,
        "candidate_id": att.candidate_id,
        "candidate_name": cand.name if cand else "Candidate",
        "status": att.status,
        "total_points_possible": float(att.total_points_possible or 0.0),
        "total_points_earned": float(att.total_points_earned or 0.0),
        "overall_score": att.overall_score,
        "mcq_score": att.mcq_score,
        "voice_score": att.voice_score,
        "coding_score": att.coding_score,
        "written_score": att.written_score,
        "avg_wpm": att.avg_wpm,
        "total_filler_words": att.total_filler_words or 0,
        "readiness_level": att.readiness_level,
        "hiring_recommendation": att.hiring_recommendation,
        "summary": att.summary,
        "strengths": _loads(att.strengths, []),
        "improvement_areas": _loads(att.improvement_areas, []),
        "ats_synced": bool(att.ats_synced),
        "ats_status_after": att.ats_status_after,
        "duration_seconds": att.duration_seconds or 0.0,
        "started_at": att.started_at.isoformat() if att.started_at else None,
        "completed_at": att.completed_at.isoformat() if att.completed_at else None,
        "questions": [_serialize_question(q, include_secrets=reveal_answers) for q in questions],
        "responses": [_serialize_response(r, reveal_feedback=reveal_answers) for r in responses],
    }


def _compile_attempt_scores(db: Session, att: AssessmentAttempt, assess: JobAssessment, job: Job) -> AssessmentAttempt:
    questions = (
        db.query(JobAssessmentQuestion)
        .filter(JobAssessmentQuestion.assessment_id == assess.assessment_id)
        .all()
    )
    responses = {
        r.question_id: r
        for r in db.query(AssessmentResponse).filter(AssessmentResponse.attempt_id == att.attempt_id).all()
    }

    total_possible = sum(float(q.points or 10.0) for q in questions)
    total_earned = 0.0
    buckets: Dict[str, Dict[str, float]] = {
        "mcq": {"earned": 0.0, "possible": 0.0},
        "voice": {"earned": 0.0, "possible": 0.0},
        "coding": {"earned": 0.0, "possible": 0.0},
        "conversational": {"earned": 0.0, "possible": 0.0},
    }
    wpm_vals = []
    total_fillers = 0

    for q in questions:
        pts = float(q.points or 10.0)
        qtype = q.question_type if q.question_type in buckets else "conversational"
        buckets[qtype]["possible"] += pts
        r = responses.get(q.question_id)
        if r:
            earned = float(r.points_earned or 0.0)
            total_earned += earned
            buckets[qtype]["earned"] += earned
            if qtype == "voice" and r.wpm:
                wpm_vals.append(float(r.wpm))
                total_fillers += int(r.filler_word_count or 0)

    def _pct(b: Dict[str, float]) -> Optional[float]:
        if b["possible"] <= 0:
            return None
        return round((b["earned"] / b["possible"]) * 100.0, 1)

    overall = round((total_earned / total_possible) * 100.0, 1) if total_possible > 0 else 0.0
    pass_mark = float(assess.passing_score or 60.0)

    if overall >= max(78.0, pass_mark + 10.0):
        readiness = "Interview Ready"
        rec = "Strong Shortlist"
    elif overall >= pass_mark:
        readiness = "Promising"
        rec = "Advance to Panel Review"
    else:
        readiness = "Needs Preparation"
        rec = "Below Passing Threshold"

    strengths = []
    improvements = []
    labels = {
        "mcq": "Technical MCQs",
        "voice": "Voice Screening",
        "coding": "Coding Challenge",
        "conversational": "Written Q&A",
    }
    for key, label in labels.items():
        sc = _pct(buckets[key])
        if sc is None:
            continue
        if sc >= 75.0:
            strengths.append(f"Strong performance in {label} ({sc}%).")
        elif sc < 55.0:
            improvements.append(f"Needs improvement in {label} ({sc}%).")

    now = datetime.now(timezone.utc)
    dur = 0.0
    if att.started_at:
        st = att.started_at if att.started_at.tzinfo else att.started_at.replace(tzinfo=timezone.utc)
        dur = round(max(0.0, (now - st).total_seconds()), 1)

    att.status = "completed"
    att.total_points_possible = round(total_possible, 1)
    att.total_points_earned = round(total_earned, 1)
    att.overall_score = overall
    att.mcq_score = _pct(buckets["mcq"])
    att.voice_score = _pct(buckets["voice"])
    att.coding_score = _pct(buckets["coding"])
    att.written_score = _pct(buckets["conversational"])
    att.avg_wpm = round(sum(wpm_vals) / len(wpm_vals), 1) if wpm_vals else None
    att.total_filler_words = total_fillers
    att.readiness_level = readiness
    att.hiring_recommendation = rec
    att.strengths = json.dumps(strengths)
    att.improvement_areas = json.dumps(improvements)
    att.summary = (
        f"Official assessment '{assess.title}' completed for {job.job_title}. "
        f"Score: {att.total_points_earned}/{att.total_points_possible} pts ({overall}%) — {readiness}."
    )
    att.completed_at = now
    att.duration_seconds = dur
    db.commit()
    db.refresh(att)
    return att


# =========================================================================
# Recruiter / Admin Assessment Builder Endpoints
# =========================================================================

@router.get("/jobs/{job_id}")
def get_job_assessment_for_author(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_operator(current_user)
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")
    if not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")
    assess = _get_or_create_draft(db, job, current_user)
    return _serialize_assessment(db, assess, include_secrets=True)


@router.put("/jobs/{job_id}")
def update_job_assessment_meta(
    job_id: int,
    payload: AssessmentMetaIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_operator(current_user)
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")
    if not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")

    assess = _get_or_create_draft(db, job, current_user)
    if payload.title.strip():
        assess.title = payload.title.strip()
    assess.description = payload.description.strip()
    assess.difficulty = normalize_difficulty(payload.difficulty)
    assess.time_limit_minutes = payload.time_limit_minutes
    assess.passing_score = payload.passing_score
    # Enforce applied-only requirement by default (configurable via API if ever needed)
    assess.require_applied = bool(payload.require_applied)
    assess.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(assess)
    return _serialize_assessment(db, assess, include_secrets=True)


@router.post("/jobs/{job_id}/generate-mix")
def generate_mixed_assessment_questions(
    job_id: int,
    payload: GenerateMixIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Auto-generate a mixed official assessment pack (MCQs + Voice + Coding + Written Q&A)."""
    _require_operator(current_user)
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")
    if not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")

    assess = _get_or_create_draft(db, job, current_user)
    if payload.replace_existing:
        db.query(JobAssessmentQuestion).filter(JobAssessmentQuestion.assessment_id == assess.assessment_id).delete()
        db.commit()

    current_max = (
        db.query(JobAssessmentQuestion)
        .filter(JobAssessmentQuestion.assessment_id == assess.assessment_id)
        .count()
    )
    order_idx = current_max
    req_skills = parse_skills(job.required_skills)
    diff = normalize_difficulty(payload.difficulty)
    new_rows: List[JobAssessmentQuestion] = []

    if payload.mcq_count > 0:
        mcqs = generate_mcq_questions_for_role(
            job_title=job.job_title,
            required_skills=req_skills,
            difficulty=diff,
            num_questions=max(3, payload.mcq_count),
            use_llm=payload.use_llm,
        )[: payload.mcq_count]
        for q in mcqs:
            new_rows.append(
                JobAssessmentQuestion(
                    assessment_id=assess.assessment_id,
                    order_index=order_idx,
                    question_type="mcq",
                    category=q.get("category", "Technical MCQ"),
                    difficulty_level=q.get("difficulty_level", diff),
                    points=float(payload.mcq_points),
                    question_text=q["question_text"],
                    expected_topics=json.dumps(q.get("expected_topics", [])),
                    options=json.dumps(q.get("options", [])),
                    correct_option=json.dumps({
                        "correct_option": q.get("correct_option", "A"),
                        "explanation": q.get("explanation", ""),
                    }),
                    source="ai_generated" if payload.use_llm else "bank",
                )
            )
            order_idx += 1

    if payload.voice_count > 0:
        voices = generate_voice_screening_questions(
            job_title=job.job_title,
            required_skills=req_skills,
            difficulty=diff,
            num_questions=payload.voice_count,
        )[: payload.voice_count]
        for q in voices:
            new_rows.append(
                JobAssessmentQuestion(
                    assessment_id=assess.assessment_id,
                    order_index=order_idx,
                    question_type="voice",
                    category=q.get("category", "Voice Screening"),
                    difficulty_level=q.get("difficulty_level", diff),
                    points=float(payload.voice_points),
                    question_text=q["question_text"],
                    expected_topics=json.dumps(q.get("expected_topics", [])),
                    source="bank",
                )
            )
            order_idx += 1

    if payload.coding_count > 0:
        existing_coding_fns: List[str] = []
        if not payload.replace_existing:
            existing_c_rows = (
                db.query(JobAssessmentQuestion)
                .filter(
                    JobAssessmentQuestion.assessment_id == assess.assessment_id,
                    JobAssessmentQuestion.question_type == "coding",
                )
                .all()
            )
            for cr in existing_c_rows:
                spec = _loads(cr.test_spec, {})
                if isinstance(spec, dict) and spec.get("function_name"):
                    existing_coding_fns.append(str(spec["function_name"]))

        codings = generate_coding_challenges_for_role(
            job_title=job.job_title,
            required_skills=req_skills,
            difficulty=diff,
            num_questions=payload.coding_count,
            use_llm=payload.use_llm,
            categories=payload.coding_categories,
            exclude_functions=existing_coding_fns,
            shuffle=True,
        )
        for q in codings:
            t_spec = dict(q.get("test_spec") or {})
            t_spec["sample_cases"] = q.get("sample_cases", [])
            new_rows.append(
                JobAssessmentQuestion(
                    assessment_id=assess.assessment_id,
                    order_index=order_idx,
                    question_type="coding",
                    category=q.get("category", "Coding Challenge"),
                    difficulty_level=q.get("difficulty_level", diff),
                    points=float(payload.coding_points),
                    question_text=q["question_text"],
                    expected_topics=json.dumps(q.get("expected_topics", [])),
                    starter_code=q.get("starter_code"),
                    test_spec=json.dumps(t_spec),
                    source="ai_generated" if q.get("source") == "ai_generated" else "bank",
                )
            )
            order_idx += 1

    if payload.written_count > 0:
        writtens = generate_interview_questions_for_role(
            job_title=job.job_title,
            required_skills=req_skills,
            difficulty=diff,
            num_questions=max(3, payload.written_count),
            use_llm=payload.use_llm,
        )[: payload.written_count]
        for q in writtens:
            new_rows.append(
                JobAssessmentQuestion(
                    assessment_id=assess.assessment_id,
                    order_index=order_idx,
                    question_type="conversational",
                    category=q.get("category", "Technical Q&A"),
                    difficulty_level=q.get("difficulty_level", diff),
                    points=float(payload.written_points),
                    question_text=q["question_text"],
                    expected_topics=json.dumps(q.get("expected_topics", [])),
                    source="ai_generated" if payload.use_llm else "bank",
                )
            )
            order_idx += 1

    for row in new_rows:
        db.add(row)
    db.commit()
    return _serialize_assessment(db, assess, include_secrets=True)


@router.post("/jobs/{job_id}/questions")
def add_custom_assessment_question(
    job_id: int,
    payload: AssessmentQuestionIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_operator(current_user)
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")
    if not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")

    q_type = payload.question_type.strip().lower()
    if q_type not in ("mcq", "voice", "coding", "conversational"):
        raise HTTPException(status_code=400, detail="question_type must be mcq, voice, coding, or conversational")
    if q_type == "mcq" and (len(payload.options) < 2 or not payload.correct_option):
        raise HTTPException(status_code=400, detail="MCQ questions require at least 2 options and a correct_option")
    if q_type == "coding" and (not payload.starter_code or not payload.test_spec):
        raise HTTPException(status_code=400, detail="Coding questions require starter_code and test_spec")

    assess = _get_or_create_draft(db, job, current_user)
    count = db.query(JobAssessmentQuestion).filter(JobAssessmentQuestion.assessment_id == assess.assessment_id).count()
    q = JobAssessmentQuestion(
        assessment_id=assess.assessment_id,
        order_index=payload.order_index if payload.order_index is not None else count,
        question_type=q_type,
        category=payload.category.strip() or "Custom",
        difficulty_level=normalize_difficulty(payload.difficulty_level) if payload.difficulty_level != "Mixed" else "Intermediate",
        points=payload.points,
        question_text=payload.question_text.strip(),
        expected_topics=json.dumps(payload.expected_topics),
        options=json.dumps(payload.options) if q_type == "mcq" else None,
        correct_option=(
            json.dumps({"correct_option": payload.correct_option.strip().upper(), "explanation": payload.explanation.strip()})
            if q_type == "mcq" and payload.correct_option
            else None
        ),
        starter_code=payload.starter_code if q_type == "coding" else None,
        test_spec=json.dumps(payload.test_spec) if q_type == "coding" and payload.test_spec else None,
        source="custom",
    )
    db.add(q)
    db.commit()
    return _serialize_assessment(db, assess, include_secrets=True)


@router.put("/questions/{question_id}")
def update_assessment_question(
    question_id: int,
    payload: AssessmentQuestionIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_operator(current_user)
    q = db.query(JobAssessmentQuestion).filter(JobAssessmentQuestion.question_id == question_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Question not found")
    assess = db.query(JobAssessment).filter(JobAssessment.assessment_id == q.assessment_id).first()
    job = db.query(Job).filter(Job.job_id == assess.job_id).first() if assess else None
    if not job or not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")

    q_type = payload.question_type.strip().lower()
    q.question_type = q_type
    q.category = payload.category.strip() or q.category
    q.difficulty_level = payload.difficulty_level
    q.points = payload.points
    q.question_text = payload.question_text.strip()
    q.expected_topics = json.dumps(payload.expected_topics)
    if payload.order_index is not None:
        q.order_index = payload.order_index
    if q_type == "mcq":
        q.options = json.dumps(payload.options)
        q.correct_option = json.dumps({
            "correct_option": (payload.correct_option or "A").strip().upper(),
            "explanation": payload.explanation.strip(),
        })
    elif q_type == "coding":
        q.starter_code = payload.starter_code
        q.test_spec = json.dumps(payload.test_spec) if payload.test_spec else None
    db.commit()
    return _serialize_assessment(db, assess, include_secrets=True)


@router.patch("/questions/{question_id}/points")
def update_assessment_question_points(
    question_id: int,
    payload: QuestionPointsIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Inline update of marks/points for a single assessment question."""
    _require_operator(current_user)
    q = db.query(JobAssessmentQuestion).filter(JobAssessmentQuestion.question_id == question_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Question not found")
    assess = db.query(JobAssessment).filter(JobAssessment.assessment_id == q.assessment_id).first()
    job = db.query(Job).filter(Job.job_id == assess.job_id).first() if assess else None
    if not job or not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")

    q.points = round(float(payload.points), 2)
    db.commit()
    return _serialize_assessment(db, assess, include_secrets=True)


@router.delete("/questions/{question_id}")
def delete_assessment_question(
    question_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_operator(current_user)
    q = db.query(JobAssessmentQuestion).filter(JobAssessmentQuestion.question_id == question_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Question not found")
    assess = db.query(JobAssessment).filter(JobAssessment.assessment_id == q.assessment_id).first()
    job = db.query(Job).filter(Job.job_id == assess.job_id).first() if assess else None
    if not job or not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")

    db.query(AssessmentResponse).filter(AssessmentResponse.question_id == question_id).delete(synchronize_session=False)
    db.delete(q)
    db.commit()
    return _serialize_assessment(db, assess, include_secrets=True)


@router.post("/jobs/{job_id}/publish")
def publish_job_assessment(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_operator(current_user)
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")
    if not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")

    assess = _get_or_create_draft(db, job, current_user)
    q_count = db.query(JobAssessmentQuestion).filter(JobAssessmentQuestion.assessment_id == assess.assessment_id).count()
    if q_count < 1:
        raise HTTPException(status_code=400, detail="Add at least 1 question before publishing the official assessment.")

    assess.status = "published"
    assess.published_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(assess)
    return _serialize_assessment(db, assess, include_secrets=True)


@router.post("/jobs/{job_id}/close")
def close_job_assessment(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_operator(current_user)
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")
    if not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")
    assess = db.query(JobAssessment).filter(JobAssessment.job_id == job_id).first()
    if not assess:
        raise HTTPException(status_code=404, detail="No assessment exists for this job")
    assess.status = "closed"
    db.commit()
    return _serialize_assessment(db, assess, include_secrets=True)


@router.get("/jobs/{job_id}/leaderboard")
def get_job_assessment_leaderboard(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ranked Official Leaderboard for a job assessment (only completed official attempts)."""
    _require_operator(current_user)
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")
    if not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")

    assess = db.query(JobAssessment).filter(JobAssessment.job_id == job_id).first()
    if not assess:
        return {
            "assessment": None,
            "job_id": job_id,
            "job_title": job.job_title,
            "total_completed": 0,
            "avg_score": 0.0,
            "pass_rate_pct": 0.0,
            "entries": [],
        }

    attempts = (
        db.query(AssessmentAttempt)
        .filter(
            AssessmentAttempt.assessment_id == assess.assessment_id,
            AssessmentAttempt.status == "completed",
        )
        .all()
    )
    attempts.sort(key=lambda a: (-(a.overall_score or 0.0), a.duration_seconds or 999999.0))

    entries = []
    pass_mark = float(assess.passing_score or 60.0)
    passed_count = 0
    for idx, att in enumerate(attempts, start=1):
        cand = db.query(Candidate).filter(Candidate.candidate_id == att.candidate_id).first()
        match = (
            db.query(CandidateMatch)
            .filter(CandidateMatch.job_id == job_id, CandidateMatch.candidate_id == att.candidate_id)
            .first()
        )
        score = float(att.overall_score or 0.0)
        if score >= pass_mark:
            passed_count += 1
        entries.append({
            "rank": idx,
            "attempt_id": att.attempt_id,
            "candidate_id": att.candidate_id,
            "candidate_name": cand.name if cand else "Candidate",
            "candidate_email": cand.email if cand else "",
            "match_id": match.match_id if match else None,
            "match_status": match.status if match else "Applied",
            "overall_score": score,
            "total_points_earned": att.total_points_earned,
            "total_points_possible": att.total_points_possible,
            "mcq_score": att.mcq_score,
            "voice_score": att.voice_score,
            "coding_score": att.coding_score,
            "written_score": att.written_score,
            "avg_wpm": att.avg_wpm,
            "total_filler_words": att.total_filler_words or 0,
            "readiness_level": att.readiness_level,
            "passed": score >= pass_mark,
            "duration_seconds": att.duration_seconds or 0.0,
            "completed_at": att.completed_at.isoformat() if att.completed_at else None,
        })

    avg_score = round(sum(e["overall_score"] for e in entries) / len(entries), 1) if entries else 0.0
    pass_rate = round((passed_count / len(entries)) * 100.0, 1) if entries else 0.0

    return {
        "assessment": _serialize_assessment(db, assess, include_secrets=False),
        "job_id": job_id,
        "job_title": job.job_title,
        "total_completed": len(entries),
        "avg_score": avg_score,
        "pass_rate_pct": pass_rate,
        "entries": entries,
    }


@router.post("/attempts/{attempt_id}/reset")
def reset_candidate_attempt(
    attempt_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Recruiter/Admin resets a candidate's official attempt so they can retake it."""
    _require_operator(current_user)
    att = db.query(AssessmentAttempt).filter(AssessmentAttempt.attempt_id == attempt_id).first()
    if not att:
        raise HTTPException(status_code=404, detail="Attempt not found")
    job = db.query(Job).filter(Job.job_id == att.job_id).first()
    if not job or not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied")

    db.query(AssessmentResponse).filter(AssessmentResponse.attempt_id == attempt_id).delete(synchronize_session=False)
    db.delete(att)
    db.commit()
    return {"status": "success", "message": "Candidate attempt reset. They may now retake the official assessment."}


# =========================================================================
# Candidate Official Assessment Runner Endpoints
# =========================================================================

@router.get("/available")
def list_available_official_assessments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List published official assessments ONLY for jobs the candidate has applied to."""
    cand = _resolve_candidate(db, current_user)
    applied_job_ids = {
        m.job_id
        for m in db.query(CandidateMatch).filter(CandidateMatch.candidate_id == cand.candidate_id).all()
    }
    assessments = (
        db.query(JobAssessment)
        .filter(JobAssessment.status == "published")
        .order_by(JobAssessment.published_at.desc())
        .all()
    )

    items = []
    for a in assessments:
        if a.require_applied and a.job_id not in applied_job_ids:
            continue
        job = db.query(Job).filter(Job.job_id == a.job_id).first()
        if not job:
            continue
        att = (
            db.query(AssessmentAttempt)
            .filter(AssessmentAttempt.assessment_id == a.assessment_id, AssessmentAttempt.candidate_id == cand.candidate_id)
            .first()
        )
        q_rows = db.query(JobAssessmentQuestion).filter(JobAssessmentQuestion.assessment_id == a.assessment_id).all()
        counts = {"mcq": 0, "voice": 0, "coding": 0, "conversational": 0}
        for q in q_rows:
            counts[q.question_type] = counts.get(q.question_type, 0) + 1
        items.append({
            "assessment_id": a.assessment_id,
            "job_id": a.job_id,
            "job_title": job.job_title,
            "company": job.company or a.organization,
            "title": a.title,
            "description": a.description or "",
            "difficulty": a.difficulty or "Mixed",
            "time_limit_minutes": a.time_limit_minutes,
            "passing_score": float(a.passing_score or 60.0),
            "total_questions": len(q_rows),
            "total_points": round(sum(float(q.points or 10.0) for q in q_rows), 1),
            "section_counts": counts,
            "attempt_status": att.status if att else "not_started",
            "attempt_id": att.attempt_id if att else None,
            "overall_score": att.overall_score if (att and att.status == "completed") else None,
            "readiness_level": att.readiness_level if (att and att.status == "completed") else None,
        })
    return items


@router.post("/jobs/{job_id}/start")
def start_official_assessment(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Start (or resume) the candidate's single official assessment attempt for an applied job."""
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    assess = db.query(JobAssessment).filter(JobAssessment.job_id == job_id, JobAssessment.status == "published").first()
    if not assess:
        raise HTTPException(status_code=404, detail="No published official assessment exists for this job.")

    cand = _resolve_candidate(db, current_user)
    if assess.require_applied:
        applied = (
            db.query(CandidateMatch)
            .filter(CandidateMatch.job_id == job_id, CandidateMatch.candidate_id == cand.candidate_id)
            .first()
        )
        if not applied:
            raise HTTPException(
                status_code=403,
                detail="Only candidates who have applied for this job can take the official assessment.",
            )

    existing = (
        db.query(AssessmentAttempt)
        .filter(AssessmentAttempt.assessment_id == assess.assessment_id, AssessmentAttempt.candidate_id == cand.candidate_id)
        .first()
    )
    if existing:
        if existing.status == "completed":
            raise HTTPException(
                status_code=409,
                detail="You have already completed this official assessment. Contact the recruiter to request a retake.",
            )
        return _serialize_attempt(db, existing, include_secrets=False)

    q_total = sum(
        float(q.points or 10.0)
        for q in db.query(JobAssessmentQuestion).filter(JobAssessmentQuestion.assessment_id == assess.assessment_id).all()
    )
    att = AssessmentAttempt(
        assessment_id=assess.assessment_id,
        job_id=job_id,
        candidate_id=cand.candidate_id,
        status="in_progress",
        total_points_possible=round(q_total, 1),
    )
    db.add(att)
    db.commit()
    db.refresh(att)
    return _serialize_attempt(db, att, include_secrets=False)


def _authorize_attempt(db: Session, attempt_id: int, current_user: User) -> AssessmentAttempt:
    att = db.query(AssessmentAttempt).filter(AssessmentAttempt.attempt_id == attempt_id).first()
    if not att:
        raise HTTPException(status_code=404, detail="Assessment attempt not found")
    cand = db.query(Candidate).filter(Candidate.candidate_id == att.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == att.job_id).first()
    role = (current_user.role or "").lower()
    if role == "candidate":
        if not cand or (cand.user_id != current_user.id and cand.email.lower() != current_user.email.lower()):
            raise HTTPException(status_code=403, detail="Access denied to this attempt")
    else:
        if not job or not _can_access_job(current_user, job):
            raise HTTPException(status_code=403, detail="Access denied to this attempt")
    return att


@router.get("/attempts/{attempt_id}")
def get_official_attempt_detail(
    attempt_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    att = _authorize_attempt(db, attempt_id, current_user)
    is_op = (current_user.role or "").lower() in ("hr", "admin", "recruiter")
    return _serialize_attempt(db, att, include_secrets=is_op)


@router.post("/attempts/{attempt_id}/questions/{question_id}/run-code")
def run_official_coding_samples(
    attempt_id: int,
    question_id: int,
    payload: AssessmentRunCodeIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    att = _authorize_attempt(db, attempt_id, current_user)
    if att.status == "completed":
        raise HTTPException(status_code=409, detail="This attempt is already submitted and locked.")
    q = db.query(JobAssessmentQuestion).filter(
        JobAssessmentQuestion.question_id == question_id,
        JobAssessmentQuestion.assessment_id == att.assessment_id,
    ).first()
    if not q or q.question_type != "coding":
        raise HTTPException(status_code=404, detail="Coding question not found in this assessment")
    t_spec = _loads(q.test_spec, {})
    return execute_coding_submission(
        payload.code,
        t_spec if isinstance(t_spec, dict) else {},
        language=payload.language,
        only_samples=True,
    )


@router.post("/attempts/{attempt_id}/questions/{question_id}/respond")
def respond_to_official_question(
    attempt_id: int,
    question_id: int,
    payload: AssessmentRespondIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    att = _authorize_attempt(db, attempt_id, current_user)
    if att.status == "completed":
        raise HTTPException(status_code=409, detail="This attempt is already submitted and locked.")
    q = db.query(JobAssessmentQuestion).filter(
        JobAssessmentQuestion.question_id == question_id,
        JobAssessmentQuestion.assessment_id == att.assessment_id,
    ).first()
    if not q:
        raise HTTPException(status_code=404, detail="Question not found in this assessment")
    job = db.query(Job).filter(Job.job_id == att.job_id).first()

    expected = _loads(q.expected_topics, [])
    pts = float(q.points or 10.0)
    resp = (
        db.query(AssessmentResponse)
        .filter(AssessmentResponse.attempt_id == attempt_id, AssessmentResponse.question_id == question_id)
        .first()
    )
    if not resp:
        resp = AssessmentResponse(
            attempt_id=attempt_id,
            question_id=question_id,
            question_index=q.order_index,
            question_type=q.question_type,
            points_possible=pts,
        )
        db.add(resp)

    if q.question_type == "mcq":
        opts = _loads(q.options, [])
        corr_meta = _loads(q.correct_option, {})
        ev = evaluate_mcq_answer(
            selected_option=payload.answer_text,
            options=opts,
            correct_option=corr_meta.get("correct_option", "A") if isinstance(corr_meta, dict) else "A",
            explanation=corr_meta.get("explanation", "") if isinstance(corr_meta, dict) else "",
            expected_topics=expected,
        )
        score_pct = float(ev["score"])
        resp.answer_text = payload.answer_text.strip().upper()
        resp.score_pct = score_pct
        resp.points_earned = round((score_pct / 100.0) * pts, 2)
        resp.technical_score = ev["technical_accuracy"]
        resp.communication_score = ev["clarity_score"]
        resp.feedback = ev["feedback"]
        resp.scoring_engine = ev["scoring_engine"]
    elif q.question_type == "coding":
        t_spec = _loads(q.test_spec, {})
        ev = evaluate_coding_answer(
            code=payload.answer_text,
            test_spec=t_spec if isinstance(t_spec, dict) else {},
            expected_topics=expected,
            language=payload.language,
        )
        score_pct = float(ev["score"])
        resp.answer_text = payload.answer_text
        resp.execution_result = json.dumps(ev.get("execution_result"))
        resp.score_pct = score_pct
        resp.points_earned = round((score_pct / 100.0) * pts, 2)
        resp.technical_score = ev["technical_accuracy"]
        resp.communication_score = ev["clarity_score"]
        resp.feedback = ev["feedback"]
        resp.scoring_engine = ev["scoring_engine"]
    elif q.question_type == "voice":
        spoken_text = (payload.transcript_text or payload.answer_text).strip()
        if not spoken_text:
            raise HTTPException(status_code=400, detail="Voice transcript cannot be empty.")
        ev = evaluate_voice_answer(
            question_text=q.question_text,
            transcript_text=spoken_text,
            duration_seconds=payload.duration_seconds,
            expected_topics=expected,
            job_title=job.job_title if job else "Role",
            difficulty_level=q.difficulty_level or "Intermediate",
            use_llm=payload.use_llm,
        )
        delivery = ev["delivery"]
        score_pct = float(ev["turn_score"])
        resp.transcript_text = spoken_text
        resp.answer_text = spoken_text
        resp.duration_seconds = delivery["duration_seconds"]
        resp.word_count = delivery["word_count"]
        resp.wpm = delivery["wpm"]
        resp.filler_word_count = delivery["filler_word_count"]
        resp.filler_words_json = json.dumps(delivery["filler_words"])
        resp.score_pct = score_pct
        resp.points_earned = round((score_pct / 100.0) * pts, 2)
        resp.technical_score = ev["technical_knowledge_score"]
        resp.communication_score = ev["communication_skill_score"]
        resp.confidence_score = ev["confidence_score"]
        resp.feedback = ev["feedback"]
        resp.follow_up_question = ev.get("follow_up_question")
        resp.scoring_engine = ev["scoring_engine"]
    else:
        written = payload.answer_text.strip()
        if not written:
            raise HTTPException(status_code=400, detail="Answer text cannot be empty.")
        ev = evaluate_candidate_answer(
            question_text=q.question_text,
            candidate_answer=written,
            category=q.category,
            difficulty_level=q.difficulty_level,
            expected_topics=expected,
            job_title=job.job_title if job else "Role",
            use_llm=payload.use_llm,
        )
        score_pct = float(ev["score"])
        resp.answer_text = written
        resp.score_pct = score_pct
        resp.points_earned = round((score_pct / 100.0) * pts, 2)
        resp.technical_score = ev["technical_accuracy"]
        resp.communication_score = ev["clarity_score"]
        resp.confidence_score = ev["depth_score"]
        resp.feedback = ev["feedback"]
        resp.follow_up_question = ev.get("follow_up_question")
        resp.scoring_engine = ev["scoring_engine"]

    resp.answered_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(resp)
    return {
        "status": "saved",
        "question_id": question_id,
        "points_possible": resp.points_possible,
        "question_type": resp.question_type,
        "saved_answer": True,
    }


@router.post("/attempts/{attempt_id}/questions/{question_id}/audio")
async def upload_official_voice_clip(
    attempt_id: int,
    question_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    att = _authorize_attempt(db, attempt_id, current_user)
    if att.status == "completed":
        raise HTTPException(status_code=409, detail="Attempt is already submitted.")
    ext = os.path.splitext(file.filename or "clip.webm")[1].lower()
    if ext not in ALLOWED_AUDIO_EXTS:
        raise HTTPException(status_code=400, detail="Unsupported audio format")
    data = await file.read()
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=400, detail="Audio exceeds 10 MB limit")

    os.makedirs(settings.VOICE_UPLOAD_DIR, exist_ok=True)
    safe_name = f"off_{attempt_id}_{question_id}_{uuid.uuid4().hex[:8]}{ext}"
    with open(os.path.join(settings.VOICE_UPLOAD_DIR, safe_name), "wb") as f:
        f.write(data)

    resp = (
        db.query(AssessmentResponse)
        .filter(AssessmentResponse.attempt_id == attempt_id, AssessmentResponse.question_id == question_id)
        .first()
    )
    if resp:
        resp.audio_filename = safe_name
        db.commit()
    return {"status": "success", "filename": safe_name}


@router.get("/attempts/{attempt_id}/questions/{question_id}/audio")
def get_official_voice_clip(
    attempt_id: int,
    question_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_attempt(db, attempt_id, current_user)
    resp = (
        db.query(AssessmentResponse)
        .filter(AssessmentResponse.attempt_id == attempt_id, AssessmentResponse.question_id == question_id)
        .first()
    )
    if not resp or not resp.audio_filename:
        raise HTTPException(status_code=404, detail="No voice recording attached")
    fname = os.path.basename(resp.audio_filename)
    if not re.match(r"^[a-zA-Z0-9_.-]+$", fname):
        raise HTTPException(status_code=400, detail="Invalid filename")
    path = os.path.join(settings.VOICE_UPLOAD_DIR, fname)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Audio file not found")
    return FileResponse(path)


@router.post("/attempts/{attempt_id}/submit")
def submit_official_assessment(
    attempt_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lock the candidate's official attempt, compute weighted scores, update Leaderboard & sync ATS."""
    att = _authorize_attempt(db, attempt_id, current_user)
    if att.status == "completed":
        return _serialize_attempt(db, att, include_secrets=True)

    assess = db.query(JobAssessment).filter(JobAssessment.assessment_id == att.assessment_id).first()
    job = db.query(Job).filter(Job.job_id == att.job_id).first()
    cand = db.query(Candidate).filter(Candidate.candidate_id == att.candidate_id).first()

    att = _compile_attempt_scores(db, att, assess, job)

    # Sync official result into CandidateMatch & ATS audit logs
    match = (
        db.query(CandidateMatch)
        .filter(CandidateMatch.job_id == job.job_id, CandidateMatch.candidate_id == cand.candidate_id)
        .first()
    )
    org = "Infosys" if job.is_demo else (get_job_company(job) or "Organization")
    if match:
        update_ats_status_after_interview(
            db=db,
            organization=org,
            match=match,
            candidate=cand,
            job=job,
            session=att,
        )
    db.commit()
    db.refresh(att)
    return _serialize_attempt(db, att, include_secrets=True)
