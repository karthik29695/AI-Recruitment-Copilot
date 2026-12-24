"""
Voice-Based Screening API Routes (Milestone 4).
Pipeline: Candidate -> Speech Input -> Speech-to-Text -> LLM Evaluation -> Score -> Feedback.
Supports optional .webm/.wav/.mp3 audio clip upload and authenticated playback for recruiters/admins.
"""

from datetime import datetime, timezone
import json
import os
import re
from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.company import companies_match, get_job_company, get_user_company
from app.core.config import settings
from app.db.session import get_db
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.job import Job
from app.models.skill_gap import SkillGapReport
from app.models.user import User
from app.models.voice_screening import VoiceScreeningSession, VoiceScreeningTurn
from app.schemas.recruitment import (
    VoiceAnswerIn,
    VoiceAnswerOut,
    VoiceScreeningCreate,
    VoiceScreeningDetailOut,
    VoiceScreeningReportOut,
    VoiceTurnOut,
)
from app.services.ats_connector import update_ats_status_after_interview
from app.services.llm_matcher import transcribe_audio_bytes
from app.services.matching_engine import parse_skills
from app.services.question_engine import normalize_difficulty
from app.services.voice_analyzer import (
    compile_voice_screening_report,
    evaluate_voice_answer,
    generate_voice_screening_questions,
)

router = APIRouter(prefix="/voice", tags=["Voice Screening (Milestone 4)"])

DEMO_OPERATOR_EMAILS = {"hr@infosys.com", "recruiter@infosys.com"}
ALLOWED_AUDIO_EXTS = {".webm", ".wav", ".mp3", ".ogg", ".m4a"}
MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB


def _loads_json(raw: Optional[str], default):
    if not raw:
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def _is_demo_operator(user: User) -> bool:
    return user.email.lower() in DEMO_OPERATOR_EMAILS


def _resolve_candidate_for_user(db: Session, current_user: User) -> Candidate:
    cand = db.query(Candidate).filter(Candidate.email == current_user.email).first()
    if not cand:
        cand = Candidate(
            name=current_user.full_name or "Candidate",
            email=current_user.email,
            phone=current_user.phone or "",
            education="",
            experience="Entry Level / Fresher",
            skills="",
            is_demo=current_user.email.lower() == "candidate@gmail.com",
        )
        db.add(cand)
        db.commit()
        db.refresh(cand)
    return cand


def _user_can_access_screening(user: User, session: VoiceScreeningSession, cand: Candidate, job: Job) -> bool:
    role = (user.role or "").lower()
    if role == "candidate":
        return cand.email.lower() == user.email.lower()
    # Practice voice screens (is_official=False) are strictly private to the candidate
    if not bool(getattr(session, "is_official", False)):
        return False
    if _is_demo_operator(user):
        return bool(job.is_demo or companies_match(get_job_company(job), "Infosys"))
    org = get_user_company(user)
    return bool(not job.is_demo and companies_match(get_job_company(job), org))


def _serialize_voice_turn(turn: VoiceScreeningTurn) -> VoiceTurnOut:
    return VoiceTurnOut(
        turn_id=turn.turn_id,
        question_index=turn.question_index,
        category=turn.category or "Technical Project",
        difficulty_level=turn.difficulty_level or "Intermediate",
        question_text=turn.question_text,
        expected_topics=_loads_json(turn.expected_topics, []),
        transcript_text=turn.transcript_text,
        has_audio=bool(turn.audio_filename),
        audio_url=(
            f"{settings.API_V1_STR}/voice/sessions/{turn.screening_id}/turns/{turn.turn_id}/audio"
            if turn.audio_filename
            else None
        ),
        duration_seconds=turn.duration_seconds or 0.0,
        word_count=turn.word_count or 0,
        wpm=turn.wpm,
        filler_word_count=turn.filler_word_count or 0,
        filler_words=_loads_json(turn.filler_words_json, {}),
        technical_knowledge_score=turn.technical_knowledge_score,
        communication_skill_score=turn.communication_skill_score,
        confidence_score=turn.confidence_score,
        turn_score=turn.turn_score,
        feedback=turn.feedback,
        follow_up_question=turn.follow_up_question,
        scoring_engine=turn.scoring_engine,
        answered_at=turn.answered_at,
    )


def serialize_voice_report(
    session: VoiceScreeningSession,
    cand: Candidate,
    job: Job,
) -> VoiceScreeningReportOut:
    return VoiceScreeningReportOut(
        screening_id=session.screening_id,
        candidate_id=session.candidate_id,
        candidate_name=cand.name,
        job_id=session.job_id,
        job_title=job.job_title,
        difficulty=session.difficulty or "Mixed",
        is_official=bool(getattr(session, "is_official", False)),
        status=session.status,
        total_questions=session.total_questions or 0,
        answered_questions=session.answered_questions or 0,
        overall_score=session.overall_score,
        technical_knowledge_score=session.technical_knowledge_score,
        communication_skill_score=session.communication_skill_score,
        confidence_score=session.confidence_score,
        avg_wpm=session.avg_wpm,
        total_filler_words=session.total_filler_words or 0,
        total_duration_seconds=session.total_duration_seconds or 0.0,
        readiness_level=session.readiness_level,
        hiring_recommendation=session.hiring_recommendation,
        summary=session.summary,
        strengths=_loads_json(session.strengths, []),
        improvement_areas=_loads_json(session.improvement_areas, []),
        scoring_engine=session.scoring_engine,
        ats_synced=bool(session.ats_synced),
        ats_status_after=session.ats_status_after,
        started_at=session.started_at,
        completed_at=session.completed_at,
    )


def _finalize_voice_session(
    db: Session,
    session: VoiceScreeningSession,
    cand: Candidate,
    job: Job,
) -> VoiceScreeningSession:
    turns = (
        db.query(VoiceScreeningTurn)
        .filter(VoiceScreeningTurn.screening_id == session.screening_id)
        .order_by(VoiceScreeningTurn.question_index)
        .all()
    )
    report = compile_voice_screening_report(turns, job.job_title)
    now = datetime.now(timezone.utc)

    session.status = "completed"
    session.answered_questions = sum(1 for t in turns if (t.transcript_text or "").strip())
    session.overall_score = report["overall_score"]
    session.technical_knowledge_score = report["technical_knowledge_score"]
    session.communication_skill_score = report["communication_skill_score"]
    session.confidence_score = report["confidence_score"]
    session.avg_wpm = report["avg_wpm"]
    session.total_filler_words = report["total_filler_words"]
    session.total_duration_seconds = report["total_duration_seconds"]
    session.readiness_level = report["readiness_level"]
    session.hiring_recommendation = report["hiring_recommendation"]
    session.summary = report["summary"]
    session.strengths = json.dumps(report["strengths"])
    session.improvement_areas = json.dumps(report["improvement_areas"])
    session.scoring_engine = report["scoring_engine"]
    session.completed_at = now
    db.commit()

    # Practice voice screens stay private: never update CandidateMatch status or emit ATS logs
    if not bool(getattr(session, "is_official", False)):
        db.refresh(session)
        return session

    # Reuse ATS post-interview stage sync cleanly for official voice screening outcomes
    match = (
        db.query(CandidateMatch)
        .filter(CandidateMatch.candidate_id == cand.candidate_id, CandidateMatch.job_id == job.job_id)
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
            session=session,
        )
    db.commit()
    db.refresh(session)
    return session


@router.post("/transcribe")
async def transcribe_voice_audio(
    file: UploadFile = File(...),
    context_hint: str = Form(""),
    current_user: User = Depends(get_current_user),
):
    """High-accuracy verbatim Speech-to-Text endpoint using Gemini multimodal audio."""
    orig_name = file.filename or "recording.webm"
    ext = os.path.splitext(orig_name)[1].lower()
    if ext and ext not in ALLOWED_AUDIO_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported audio format '{ext}'. Allowed: {sorted(ALLOWED_AUDIO_EXTS)}",
        )

    audio_bytes = await file.read()
    if not audio_bytes:
        return {"transcript": "", "engine": "empty_audio", "fallback_needed": True}
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=400, detail="Audio clip exceeds 10 MB limit")

    mime_type = file.content_type or {
        ".webm": "audio/webm",
        ".wav": "audio/wav",
        ".mp3": "audio/mpeg",
        ".ogg": "audio/ogg",
        ".m4a": "audio/mp4",
    }.get(ext, "audio/webm")

    text, engine = transcribe_audio_bytes(
        audio_bytes=audio_bytes,
        mime_type=mime_type,
        context_hint=context_hint,
    )
    if text is None:
        return {"transcript": "", "engine": engine, "fallback_needed": True}

    return {"transcript": text, "engine": engine, "fallback_needed": False}


@router.post("/sessions", response_model=VoiceScreeningDetailOut, status_code=status.HTTP_201_CREATED)
def start_voice_screening_session(
    payload: VoiceScreeningCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a new Voice-Based Screening session with role- and resume-grounded spoken prompts."""
    job = db.query(Job).filter(Job.job_id == payload.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")

    cand = _resolve_candidate_for_user(db, current_user)
    gap = (
        db.query(SkillGapReport)
        .filter(SkillGapReport.job_id == job.job_id, SkillGapReport.candidate_id == cand.candidate_id)
        .first()
    )
    missing = _loads_json(gap.missing_skills, []) if gap else []
    req_skills = parse_skills(job.required_skills)
    norm_diff = normalize_difficulty(payload.difficulty)

    prompts = generate_voice_screening_questions(
        job_title=job.job_title,
        required_skills=req_skills,
        missing_skills=missing,
        candidate_projects=cand.projects,
        difficulty=norm_diff,
        num_questions=payload.num_questions,
    )

    session = VoiceScreeningSession(
        candidate_id=cand.candidate_id,
        job_id=job.job_id,
        difficulty=norm_diff,
        is_official=bool(payload.is_official) and (current_user.role or "").lower() != "candidate",
        status="in_progress",
        total_questions=len(prompts),
        answered_questions=0,
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    turns: List[VoiceScreeningTurn] = []
    for idx, p in enumerate(prompts):
        t = VoiceScreeningTurn(
            screening_id=session.screening_id,
            question_index=idx,
            category=p["category"],
            difficulty_level=p["difficulty_level"],
            question_text=p["question_text"],
            expected_topics=json.dumps(p.get("expected_topics", [])),
        )
        db.add(t)
        turns.append(t)
    db.commit()
    for t in turns:
        db.refresh(t)

    return VoiceScreeningDetailOut(
        report=serialize_voice_report(session, cand, job),
        turns=[_serialize_voice_turn(t) for t in turns],
    )


@router.get("/sessions", response_model=List[VoiceScreeningReportOut])
def list_voice_screening_sessions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List Voice Screening sessions scoped cleanly by user role and organization."""
    rows = (
        db.query(VoiceScreeningSession, Candidate, Job)
        .join(Candidate, VoiceScreeningSession.candidate_id == Candidate.candidate_id)
        .join(Job, VoiceScreeningSession.job_id == Job.job_id)
        .order_by(VoiceScreeningSession.started_at.desc())
        .all()
    )
    return [
        serialize_voice_report(s, c, j)
        for s, c, j in rows
        if _user_can_access_screening(current_user, s, c, j)
    ]


@router.get("/sessions/{screening_id}", response_model=VoiceScreeningDetailOut)
def get_voice_screening_session(
    screening_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id == screening_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Voice screening session not found")
    cand = db.query(Candidate).filter(Candidate.candidate_id == session.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == session.job_id).first()
    if not cand or not job or not _user_can_access_screening(current_user, session, cand, job):
        raise HTTPException(status_code=403, detail="Access denied to this voice screening session")

    turns = (
        db.query(VoiceScreeningTurn)
        .filter(VoiceScreeningTurn.screening_id == screening_id)
        .order_by(VoiceScreeningTurn.question_index)
        .all()
    )
    return VoiceScreeningDetailOut(
        report=serialize_voice_report(session, cand, job),
        turns=[_serialize_voice_turn(t) for t in turns],
    )


@router.post("/sessions/{screening_id}/turns/{turn_id}", response_model=VoiceAnswerOut)
def submit_voice_turn_transcript(
    screening_id: int,
    turn_id: int,
    payload: VoiceAnswerIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Submit a Speech-to-Text transcript and speaking duration for 3-criteria AI evaluation."""
    session = db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id == screening_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Voice screening session not found")
    cand = db.query(Candidate).filter(Candidate.candidate_id == session.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == session.job_id).first()
    if not cand or not job or not _user_can_access_screening(current_user, session, cand, job):
        raise HTTPException(status_code=403, detail="Access denied to this voice screening session")

    if not payload.transcript_text.strip():
        raise HTTPException(status_code=400, detail="Spoken transcript cannot be empty")

    turn = (
        db.query(VoiceScreeningTurn)
        .filter(VoiceScreeningTurn.screening_id == screening_id, VoiceScreeningTurn.turn_id == turn_id)
        .first()
    )
    if not turn:
        raise HTTPException(status_code=404, detail="Voice screening turn not found")

    expected = _loads_json(turn.expected_topics, [])
    eval_res = evaluate_voice_answer(
        question_text=turn.question_text,
        transcript_text=payload.transcript_text,
        duration_seconds=payload.duration_seconds,
        expected_topics=expected,
        job_title=job.job_title,
        difficulty_level=turn.difficulty_level or "Intermediate",
        use_llm=payload.use_llm,
    )
    delivery = eval_res["delivery"]

    turn.transcript_text = payload.transcript_text.strip()
    turn.duration_seconds = delivery["duration_seconds"]
    turn.word_count = delivery["word_count"]
    turn.wpm = delivery["wpm"]
    turn.filler_word_count = delivery["filler_word_count"]
    turn.filler_words_json = json.dumps(delivery["filler_words"])
    turn.technical_knowledge_score = eval_res["technical_knowledge_score"]
    turn.communication_skill_score = eval_res["communication_skill_score"]
    turn.confidence_score = eval_res["confidence_score"]
    turn.turn_score = eval_res["turn_score"]
    turn.feedback = eval_res["feedback"]
    turn.follow_up_question = eval_res["follow_up_question"]
    turn.scoring_engine = eval_res["scoring_engine"]
    turn.answered_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(turn)

    all_turns = (
        db.query(VoiceScreeningTurn)
        .filter(VoiceScreeningTurn.screening_id == screening_id)
        .order_by(VoiceScreeningTurn.question_index)
        .all()
    )
    answered_count = sum(1 for t in all_turns if (t.transcript_text or "").strip())
    session.answered_questions = answered_count
    db.commit()

    completed = answered_count >= len(all_turns) and len(all_turns) > 0
    report_out = None
    if completed:
        session = _finalize_voice_session(db, session, cand, job)
        report_out = serialize_voice_report(session, cand, job)

    return VoiceAnswerOut(
        turn=_serialize_voice_turn(turn),
        session_completed=completed,
        report=report_out,
    )


@router.post("/sessions/{screening_id}/turns/{turn_id}/audio")
async def upload_voice_turn_audio(
    screening_id: int,
    turn_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Store an optional candidate voice recording (.webm/.wav/.mp3/.ogg/.m4a <= 10 MB) for playback."""
    session = db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id == screening_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Voice screening session not found")
    cand = db.query(Candidate).filter(Candidate.candidate_id == session.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == session.job_id).first()
    if not cand or not job or not _user_can_access_screening(current_user, session, cand, job):
        raise HTTPException(status_code=403, detail="Access denied")

    turn = (
        db.query(VoiceScreeningTurn)
        .filter(VoiceScreeningTurn.screening_id == screening_id, VoiceScreeningTurn.turn_id == turn_id)
        .first()
    )
    if not turn:
        raise HTTPException(status_code=404, detail="Voice screening turn not found")

    orig_name = file.filename or "recording.webm"
    ext = os.path.splitext(orig_name)[1].lower()
    if ext not in ALLOWED_AUDIO_EXTS:
        raise HTTPException(status_code=400, detail=f"Unsupported audio format '{ext}'. Allowed: {sorted(ALLOWED_AUDIO_EXTS)}")

    data = await file.read()
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=400, detail="Audio clip exceeds 10 MB limit")

    os.makedirs(settings.VOICE_UPLOAD_DIR, exist_ok=True)
    safe_name = f"vs_{screening_id}_{turn_id}_{uuid.uuid4().hex[:8]}{ext}"
    dest = os.path.join(settings.VOICE_UPLOAD_DIR, safe_name)
    with open(dest, "wb") as f:
        f.write(data)

    turn.audio_filename = safe_name
    db.commit()
    return {
        "status": "success",
        "audio_url": f"{settings.API_V1_STR}/voice/sessions/{screening_id}/turns/{turn_id}/audio",
    }


@router.get("/sessions/{screening_id}/turns/{turn_id}/audio")
def get_voice_turn_audio(
    screening_id: int,
    turn_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Stream a stored candidate voice clip to authenticated owner/recruiter/admin."""
    session = db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id == screening_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Voice screening session not found")
    cand = db.query(Candidate).filter(Candidate.candidate_id == session.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == session.job_id).first()
    if not cand or not job or not _user_can_access_screening(current_user, session, cand, job):
        raise HTTPException(status_code=403, detail="Access denied")

    turn = (
        db.query(VoiceScreeningTurn)
        .filter(VoiceScreeningTurn.screening_id == screening_id, VoiceScreeningTurn.turn_id == turn_id)
        .first()
    )
    if not turn or not turn.audio_filename:
        raise HTTPException(status_code=404, detail="No audio recording found for this turn")

    # Prevent path traversal strictly
    fname = os.path.basename(turn.audio_filename)
    if not re.match(r"^[a-zA-Z0-9_.-]+$", fname):
        raise HTTPException(status_code=400, detail="Invalid audio filename")

    path = os.path.join(settings.VOICE_UPLOAD_DIR, fname)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Audio file not found on server")

    return FileResponse(path)


@router.post("/sessions/{screening_id}/complete", response_model=VoiceScreeningDetailOut)
def complete_voice_screening_session(
    screening_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Explicitly finalize a Voice Screening session, compile report, and sync ATS stage."""
    session = db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id == screening_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Voice screening session not found")
    cand = db.query(Candidate).filter(Candidate.candidate_id == session.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == session.job_id).first()
    if not cand or not job or not _user_can_access_screening(current_user, session, cand, job):
        raise HTTPException(status_code=403, detail="Access denied")

    session = _finalize_voice_session(db, session, cand, job)
    turns = (
        db.query(VoiceScreeningTurn)
        .filter(VoiceScreeningTurn.screening_id == screening_id)
        .order_by(VoiceScreeningTurn.question_index)
        .all()
    )
    return VoiceScreeningDetailOut(
        report=serialize_voice_report(session, cand, job),
        turns=[_serialize_voice_turn(t) for t in turns],
    )
