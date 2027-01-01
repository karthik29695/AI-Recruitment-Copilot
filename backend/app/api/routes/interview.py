from datetime import datetime, timezone
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.company import companies_match, get_job_company, get_user_company
from app.db.session import get_db
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.interview_session import (
    InterviewAnalyticsRecord,
    InterviewSession,
    InterviewTurn,
)
from app.models.job import Job
from app.models.skill_gap import SkillGapReport
from app.models.user import User
from app.schemas.recruitment import (
    InterviewAnalyticsSummaryOut,
    InterviewAnswerIn,
    InterviewAnswerOut,
    InterviewReportOut,
    InterviewSessionCreate,
    InterviewSessionDetailOut,
    InterviewTurnOut,
    QuestionGenerateRequest,
    QuestionItem,
    RunCodeIn,
    RunCodeOut,
)
from app.services.ats_connector import update_ats_status_after_interview
from app.services.code_runner import execute_coding_submission
from app.services.interview_evaluator import (
    compile_interview_report,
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

router = APIRouter(prefix="/interview", tags=["AI Interview Simulator & Analytics"])

DEMO_HR_EMAIL = "hr@infosys.com"
DEMO_RECRUITER_EMAIL = "recruiter@infosys.com"


def _loads_list(raw) -> List[str]:
    if not raw:
        return []
    if isinstance(raw, list):
        return [str(x) for x in raw]
    try:
        parsed = json.loads(raw)
        return [str(x) for x in parsed] if isinstance(parsed, list) else []
    except Exception:
        return []


def _loads_json(raw, default):
    if not raw:
        return default
    if isinstance(raw, (list, dict)):
        return raw
    try:
        return json.loads(raw)
    except Exception:
        return default


def serialize_session_report(session: InterviewSession, cand: Candidate, job: Job) -> InterviewReportOut:
    return InterviewReportOut(
        session_id=session.session_id,
        candidate_id=session.candidate_id,
        candidate_name=cand.name,
        job_id=session.job_id,
        job_title=job.job_title,
        difficulty=session.difficulty or "Mixed",
        interview_mode=getattr(session, "interview_mode", None) or "conversational",
        is_official=bool(getattr(session, "is_official", False)),
        status=session.status,
        total_questions=session.total_questions or 0,
        answered_questions=session.answered_questions or 0,
        overall_score=session.overall_score,
        technical_score=session.technical_score,
        communication_score=session.communication_score,
        problem_solving_score=session.problem_solving_score,
        readiness_level=session.readiness_level,
        hiring_recommendation=session.hiring_recommendation,
        report_summary=session.report_summary,
        strengths=_loads_list(session.strengths),
        improvement_areas=_loads_list(session.improvement_areas),
        scoring_engine=session.scoring_engine,
        ats_synced=bool(session.ats_synced),
        ats_status_after=session.ats_status_after,
        started_at=session.started_at,
        completed_at=session.completed_at,
    )


def _serialize_turn(turn: InterviewTurn) -> InterviewTurnOut:
    test_spec = _loads_json(getattr(turn, "test_cases", None), {})
    corr_meta = _loads_json(getattr(turn, "correct_answer", None), {})
    is_answered = bool((turn.candidate_answer or "").strip())
    sample_cases = []
    if isinstance(test_spec, dict) and isinstance(test_spec.get("test_cases"), list):
        sample_cases = test_spec["test_cases"][:2]

    q_type = getattr(turn, "question_type", None) or "conversational"
    starter_codes = {}
    if q_type == "coding":
        if isinstance(test_spec, dict) and isinstance(test_spec.get("starter_codes"), dict) and test_spec.get("starter_codes"):
            starter_codes = test_spec["starter_codes"]
        else:
            fn_name = test_spec.get("function_name", "") if isinstance(test_spec, dict) else ""
            starter_codes = get_starter_codes_for_challenge(fn_name, getattr(turn, "starter_code", None))

    return InterviewTurnOut(
        turn_id=turn.turn_id,
        question_index=turn.question_index,
        question_type=q_type,
        category=turn.category,
        difficulty_level=turn.difficulty_level,
        response_time=turn.response_time or "3-5 min response",
        question_text=turn.question_text,
        expected_topics=_loads_list(turn.expected_topics),
        options=_loads_json(getattr(turn, "options", None), []),
        starter_code=getattr(turn, "starter_code", None),
        starter_codes=starter_codes,
        sample_cases=sample_cases,
        candidate_answer=turn.candidate_answer,
        score=turn.score,
        technical_accuracy=turn.technical_accuracy,
        clarity_score=turn.clarity_score,
        depth_score=turn.depth_score,
        feedback=turn.feedback,
        missed_concepts=_loads_list(turn.missed_concepts),
        follow_up_question=turn.follow_up_question,
        correct_option=corr_meta.get("correct_option") if (is_answered and isinstance(corr_meta, dict)) else None,
        execution_result=_loads_json(getattr(turn, "execution_result", None), None),
        scoring_engine=turn.scoring_engine,
        answered_at=turn.answered_at,
    )


def _resolve_candidate_for_user(db: Session, current_user: User) -> Candidate:
    cand = db.query(Candidate).filter(
        (Candidate.user_id == current_user.id) | (Candidate.email == current_user.email)
    ).first()
    if cand:
        return cand
    cand = Candidate(
        user_id=current_user.id,
        name=current_user.full_name,
        email=current_user.email,
        phone=current_user.phone or "",
        education=current_user.company_or_institution or "",
        experience="Entry Level / Fresher",
        skills="",
        resume_path="",
        is_demo=False,
    )
    db.add(cand)
    db.commit()
    db.refresh(cand)
    return cand


def _user_can_view_session(current_user: User, session: InterviewSession, cand: Candidate, job: Job) -> bool:
    role = (current_user.role or "").lower()
    if role == "candidate":
        return (cand.user_id == current_user.id) or (cand.email.lower() == current_user.email.lower())
    # Private practice mocks (is_official=False) are strictly hidden from Recruiters & Admins
    if not bool(getattr(session, "is_official", False)):
        return False
    if role == "recruiter":
        if current_user.email.lower() == DEMO_RECRUITER_EMAIL.lower():
            return bool(job.is_demo or job.created_by_user_id == current_user.id)
        return bool(not job.is_demo and job.created_by_user_id == current_user.id)
    if role in ("hr", "admin"):
        if current_user.email.lower() == DEMO_HR_EMAIL.lower():
            return bool(job.is_demo or companies_match(get_job_company(job), "Infosys"))
        return bool(not job.is_demo and companies_match(get_job_company(job), get_user_company(current_user)))
    return False


def _finalize_interview_session(db: Session, session: InterviewSession, cand: Candidate, job: Job) -> InterviewSession:
    turns = (
        db.query(InterviewTurn)
        .filter(InterviewTurn.session_id == session.session_id)
        .order_by(InterviewTurn.question_index)
        .all()
    )
    compiled = compile_interview_report(
        turns=turns,
        job_title=job.job_title,
        candidate_name=cand.name,
        difficulty=session.difficulty or "Mixed",
    )

    now = datetime.now(timezone.utc)
    session.status = "completed"
    session.answered_questions = sum(1 for t in turns if (t.candidate_answer or "").strip())
    session.overall_score = compiled["overall_score"]
    session.technical_score = compiled["technical_score"]
    session.communication_score = compiled["communication_score"]
    session.problem_solving_score = compiled["problem_solving_score"]
    session.readiness_level = compiled["readiness_level"]
    session.hiring_recommendation = compiled["hiring_recommendation"]
    session.report_summary = compiled["report_summary"]
    session.strengths = json.dumps(compiled["strengths"])
    session.improvement_areas = json.dumps(compiled["improvement_areas"])
    session.scoring_engine = compiled["scoring_engine"]
    session.completed_at = now
    db.commit()
    db.refresh(session)

    # Practice mock interviews stay strictly private: zero ATS sync, zero status mutations, zero recruiter analytics
    if not bool(getattr(session, "is_official", False)):
        return session

    # Update CandidateMatch status & trigger post-interview ATS stage sync (official only)
    match = (
        db.query(CandidateMatch)
        .filter(CandidateMatch.candidate_id == cand.candidate_id, CandidateMatch.job_id == job.job_id)
        .first()
    )
    org = get_job_company(job) or "Infosys"
    new_status, _ = update_ats_status_after_interview(
        db=db,
        organization=org,
        match=match,
        candidate=cand,
        job=job,
        session=session,
    )

    # Persist Interview Analytics Data Storage snapshot
    duration_sec = 0
    if session.started_at:
        started = session.started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        duration_sec = max(0, int((now - started).total_seconds()))

    analytics_row = (
        db.query(InterviewAnalyticsRecord)
        .filter(InterviewAnalyticsRecord.session_id == session.session_id)
        .first()
    )
    if not analytics_row:
        analytics_row = InterviewAnalyticsRecord(
            session_id=session.session_id,
            organization=org,
            job_id=job.job_id,
            candidate_id=cand.candidate_id,
            job_title=job.job_title,
            difficulty=session.difficulty or "Mixed",
            overall_score=session.overall_score or 0.0,
            technical_score=session.technical_score or 0.0,
            communication_score=session.communication_score or 0.0,
            problem_solving_score=session.problem_solving_score or 0.0,
            readiness_level=session.readiness_level or "Promising",
            hiring_recommendation=session.hiring_recommendation or "Pending Review",
            ats_status_after=new_status,
            duration_seconds=duration_sec,
        )
        db.add(analytics_row)
    else:
        analytics_row.overall_score = session.overall_score or 0.0
        analytics_row.technical_score = session.technical_score or 0.0
        analytics_row.communication_score = session.communication_score or 0.0
        analytics_row.problem_solving_score = session.problem_solving_score or 0.0
        analytics_row.readiness_level = session.readiness_level or "Promising"
        analytics_row.hiring_recommendation = session.hiring_recommendation or "Pending Review"
        analytics_row.ats_status_after = new_status
        analytics_row.duration_seconds = duration_sec

    db.commit()
    db.refresh(session)
    return session


@router.post("/questions/generate", response_model=List[QuestionItem])
def generate_custom_questions(
    payload: QuestionGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate role-specific and difficulty-calibrated interview questions on demand."""
    title = (payload.job_title or "").strip()
    skills = list(payload.required_skills or [])
    missing = list(payload.missing_skills or [])

    if payload.job_id is not None:
        job = db.query(Job).filter(Job.job_id == payload.job_id).first()
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        if not title:
            title = job.job_title
        if not skills:
            skills = parse_skills(job.required_skills)

    if not title:
        title = "Software Engineer"

    mode = (payload.interview_mode or "conversational").strip().lower()
    if mode == "mcq":
        raw_qs = generate_mcq_questions_for_role(
            job_title=title,
            required_skills=skills,
            missing_skills=missing,
            difficulty=payload.difficulty,
            num_questions=payload.num_questions,
            use_llm=payload.use_llm,
        )
    elif mode == "coding":
        raw_qs = generate_coding_challenges_for_role(
            job_title=title,
            required_skills=skills,
            difficulty=payload.difficulty,
            num_questions=payload.num_questions,
            use_llm=payload.use_llm,
            categories=payload.coding_categories,
            shuffle=True,
        )
    else:
        raw_qs = generate_interview_questions_for_role(
            job_title=title,
            required_skills=skills,
            missing_skills=missing,
            difficulty=payload.difficulty,
            num_questions=payload.num_questions,
            use_llm=payload.use_llm,
        )
    return [
        QuestionItem(
            question_text=q["question_text"],
            difficulty_level=q["difficulty_level"],
            category=q["category"],
            response_time=q["response_time"],
            question_type=q.get("question_type", mode),
            expected_topics=q.get("expected_topics", []),
            options=q.get("options", []),
            starter_code=q.get("starter_code"),
            starter_codes=q.get("starter_codes", {}),
            sample_cases=q.get("sample_cases", []),
            source=q.get("source"),
        )
        for q in raw_qs
    ]


@router.post("/sessions", response_model=InterviewSessionDetailOut, status_code=status.HTTP_201_CREATED)
def start_interview_session(
    payload: InterviewSessionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Start a new interactive AI Interview Simulation session for a target job requisition."""
    job = db.query(Job).filter(Job.job_id == payload.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")

    cand = _resolve_candidate_for_user(db, current_user)
    gap = (
        db.query(SkillGapReport)
        .filter(SkillGapReport.job_id == job.job_id, SkillGapReport.candidate_id == cand.candidate_id)
        .first()
    )
    missing_skills = _loads_list(gap.missing_skills) if gap else []
    req_skills = parse_skills(job.required_skills)
    norm_diff = normalize_difficulty(payload.difficulty)
    mode = (payload.interview_mode or "conversational").strip().lower()
    if mode not in ("conversational", "mcq", "coding"):
        mode = "conversational"

    if mode == "mcq":
        questions = generate_mcq_questions_for_role(
            job_title=job.job_title,
            required_skills=req_skills,
            missing_skills=missing_skills,
            difficulty=norm_diff,
            num_questions=payload.num_questions,
            use_llm=payload.use_llm,
        )
    elif mode == "coding":
        # Avoid repeating coding problems seen in the candidate's recent mock sessions
        recent_turns = (
            db.query(InterviewTurn)
            .join(InterviewSession, InterviewTurn.session_id == InterviewSession.session_id)
            .filter(
                InterviewSession.candidate_id == cand.candidate_id,
                InterviewTurn.question_type == "coding",
            )
            .order_by(InterviewTurn.turn_id.desc())
            .limit(10)
            .all()
        )
        recent_fns: List[str] = []
        for rt in recent_turns:
            spec = _loads_json(getattr(rt, "test_cases", None), {})
            if isinstance(spec, dict) and spec.get("function_name"):
                recent_fns.append(str(spec["function_name"]))

        questions = generate_coding_challenges_for_role(
            job_title=job.job_title,
            required_skills=req_skills,
            difficulty=norm_diff,
            num_questions=payload.num_questions,
            use_llm=payload.use_llm,
            categories=payload.coding_categories,
            exclude_functions=recent_fns,
            shuffle=True,
        )
    else:
        questions = generate_interview_questions_for_role(
            job_title=job.job_title,
            required_skills=req_skills,
            missing_skills=missing_skills,
            difficulty=norm_diff,
            candidate_projects=cand.projects,
            num_questions=payload.num_questions,
            use_llm=payload.use_llm,
        )

    session = InterviewSession(
        candidate_id=cand.candidate_id,
        job_id=job.job_id,
        difficulty=norm_diff,
        interview_mode=mode,
        is_official=bool(payload.is_official) and (current_user.role or "").lower() != "candidate",
        status="in_progress",
        total_questions=len(questions),
        answered_questions=0,
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    turns: List[InterviewTurn] = []
    for idx, q in enumerate(questions):
        corr_meta = None
        if mode == "mcq":
            corr_meta = json.dumps({
                "correct_option": q.get("correct_option", "A"),
                "explanation": q.get("explanation", ""),
            })
        t = InterviewTurn(
            session_id=session.session_id,
            question_index=idx,
            question_type=q.get("question_type", mode),
            category=q["category"],
            difficulty_level=q["difficulty_level"],
            response_time=q.get("response_time", "3-5 min response"),
            question_text=q["question_text"],
            expected_topics=json.dumps(q.get("expected_topics", [])),
            options=json.dumps(q["options"]) if q.get("options") else None,
            correct_answer=corr_meta,
            starter_code=q.get("starter_code"),
            test_cases=json.dumps(q["test_spec"]) if q.get("test_spec") else None,
        )
        db.add(t)
        turns.append(t)
    db.commit()
    for t in turns:
        db.refresh(t)

    return InterviewSessionDetailOut(
        report=serialize_session_report(session, cand, job),
        turns=[_serialize_turn(t) for t in turns],
    )


@router.get("/sessions", response_model=List[InterviewReportOut])
def list_interview_sessions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List AI interview simulation sessions & reports scoped cleanly by role and organization."""
    rows = (
        db.query(InterviewSession, Candidate, Job)
        .join(Candidate, InterviewSession.candidate_id == Candidate.candidate_id)
        .join(Job, InterviewSession.job_id == Job.job_id)
        .order_by(InterviewSession.started_at.desc())
        .all()
    )
    return [
        serialize_session_report(sess, cand, job)
        for sess, cand, job in rows
        if _user_can_view_session(current_user, sess, cand, job)
    ]


@router.get("/sessions/{session_id}", response_model=InterviewSessionDetailOut)
def get_interview_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve full multi-turn Q&A transcript, per-turn rubric feedback, and Interview Report."""
    session = db.query(InterviewSession).filter(InterviewSession.session_id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found")
    cand = db.query(Candidate).filter(Candidate.candidate_id == session.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == session.job_id).first()
    if not cand or not job or not _user_can_view_session(current_user, session, cand, job):
        raise HTTPException(status_code=403, detail="Access denied to this interview session")

    turns = (
        db.query(InterviewTurn)
        .filter(InterviewTurn.session_id == session_id)
        .order_by(InterviewTurn.question_index)
        .all()
    )
    return InterviewSessionDetailOut(
        report=serialize_session_report(session, cand, job),
        turns=[_serialize_turn(t) for t in turns],
    )


@router.post("/sessions/{session_id}/answer", response_model=InterviewAnswerOut)
def submit_interview_answer(
    session_id: int,
    payload: InterviewAnswerIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Submit an answer for a simulation question, run Answer Evaluation Engine, and persist scores."""
    session = db.query(InterviewSession).filter(InterviewSession.session_id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found")

    cand = db.query(Candidate).filter(Candidate.candidate_id == session.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == session.job_id).first()
    if not cand or not job or not _user_can_view_session(current_user, session, cand, job):
        raise HTTPException(status_code=403, detail="Access denied to this interview session")

    if not payload.answer_text.strip():
        raise HTTPException(status_code=400, detail="Answer text cannot be empty")

    turn_q = db.query(InterviewTurn).filter(InterviewTurn.session_id == session_id)
    if payload.turn_id is not None:
        turn = turn_q.filter(InterviewTurn.turn_id == payload.turn_id).first()
    elif payload.question_index is not None:
        turn = turn_q.filter(InterviewTurn.question_index == payload.question_index).first()
    else:
        turn = turn_q.filter(InterviewTurn.candidate_answer.is_(None)).order_by(InterviewTurn.question_index).first()

    if not turn:
        raise HTTPException(status_code=404, detail="Target interview question turn not found")

    expected = _loads_list(turn.expected_topics)
    q_type = (getattr(turn, "question_type", None) or "conversational").lower()
    if q_type == "mcq":
        opts = _loads_json(getattr(turn, "options", None), [])
        corr_meta = _loads_json(getattr(turn, "correct_answer", None), {})
        eval_res = evaluate_mcq_answer(
            selected_option=payload.answer_text,
            options=opts,
            correct_option=corr_meta.get("correct_option", "A") if isinstance(corr_meta, dict) else "A",
            explanation=corr_meta.get("explanation", "") if isinstance(corr_meta, dict) else "",
            expected_topics=expected,
        )
    elif q_type == "coding":
        test_spec = _loads_json(getattr(turn, "test_cases", None), {})
        eval_res = evaluate_coding_answer(
            code=payload.answer_text,
            test_spec=test_spec if isinstance(test_spec, dict) else {},
            expected_topics=expected,
            language=payload.language,
        )
        turn.execution_result = json.dumps(eval_res.get("execution_result"))
    else:
        eval_res = evaluate_candidate_answer(
            question_text=turn.question_text,
            candidate_answer=payload.answer_text,
            category=turn.category,
            difficulty_level=turn.difficulty_level,
            expected_topics=expected,
            job_title=job.job_title,
            use_llm=payload.use_llm,
        )

    turn.candidate_answer = payload.answer_text.strip()
    turn.score = eval_res["score"]
    turn.technical_accuracy = eval_res["technical_accuracy"]
    turn.clarity_score = eval_res["clarity_score"]
    turn.depth_score = eval_res["depth_score"]
    turn.feedback = eval_res["feedback"]
    turn.missed_concepts = json.dumps(eval_res["missed_concepts"])
    turn.follow_up_question = eval_res["follow_up_question"]
    turn.scoring_engine = eval_res["scoring_engine"]
    turn.answered_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(turn)

    all_turns = (
        db.query(InterviewTurn)
        .filter(InterviewTurn.session_id == session_id)
        .order_by(InterviewTurn.question_index)
        .all()
    )
    answered_count = sum(1 for t in all_turns if (t.candidate_answer or "").strip())
    session.answered_questions = answered_count
    db.commit()

    report_out = None
    completed = answered_count >= len(all_turns) and len(all_turns) > 0
    if completed:
        session = _finalize_interview_session(db, session, cand, job)
        report_out = serialize_session_report(session, cand, job)

    return InterviewAnswerOut(
        turn=_serialize_turn(turn),
        session_completed=completed,
        report=report_out,
    )


@router.post("/sessions/{session_id}/run-code", response_model=RunCodeOut)
def run_coding_sample_tests(
    session_id: int,
    payload: RunCodeIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run candidate code (Python, C, C++, or Java) against sample test cases without finalizing the answer."""
    session = db.query(InterviewSession).filter(InterviewSession.session_id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found")
    cand = db.query(Candidate).filter(Candidate.candidate_id == session.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == session.job_id).first()
    if not cand or not job or not _user_can_view_session(current_user, session, cand, job):
        raise HTTPException(status_code=403, detail="Access denied to this interview session")

    turn_q = db.query(InterviewTurn).filter(InterviewTurn.session_id == session_id)
    turn = (
        turn_q.filter(InterviewTurn.turn_id == payload.turn_id).first()
        if payload.turn_id is not None
        else turn_q.filter(InterviewTurn.question_type == "coding").order_by(InterviewTurn.question_index).first()
    )
    if not turn:
        raise HTTPException(status_code=404, detail="Coding question turn not found")

    test_spec = _loads_json(getattr(turn, "test_cases", None), {})
    exec_res = execute_coding_submission(
        payload.code,
        test_spec if isinstance(test_spec, dict) else {},
        language=payload.language,
        only_samples=True,
    )
    return RunCodeOut(**exec_res)


@router.post("/sessions/{session_id}/complete", response_model=InterviewSessionDetailOut)
def complete_interview_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Explicitly finalize an interview session, persist report/analytics, and update ATS status."""
    session = db.query(InterviewSession).filter(InterviewSession.session_id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found")
    cand = db.query(Candidate).filter(Candidate.candidate_id == session.candidate_id).first()
    job = db.query(Job).filter(Job.job_id == session.job_id).first()
    if not cand or not job or not _user_can_view_session(current_user, session, cand, job):
        raise HTTPException(status_code=403, detail="Access denied to this interview session")

    session = _finalize_interview_session(db, session, cand, job)
    turns = (
        db.query(InterviewTurn)
        .filter(InterviewTurn.session_id == session_id)
        .order_by(InterviewTurn.question_index)
        .all()
    )
    return InterviewSessionDetailOut(
        report=serialize_session_report(session, cand, job),
        turns=[_serialize_turn(t) for t in turns],
    )


@router.get("/analytics", response_model=InterviewAnalyticsSummaryOut)
def get_interview_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve persisted Interview Analytics Data Storage metrics scoped by role and organization."""
    rows = (
        db.query(InterviewSession, Candidate, Job)
        .join(Candidate, InterviewSession.candidate_id == Candidate.candidate_id)
        .join(Job, InterviewSession.job_id == Job.job_id)
        .order_by(InterviewSession.started_at.desc())
        .all()
    )
    scoped = [
        (sess, cand, job)
        for sess, cand, job in rows
        if _user_can_view_session(current_user, sess, cand, job)
    ]

    completed = [(s, c, j) for s, c, j in scoped if s.status == "completed"]
    in_progress = [s for s, _, _ in scoped if s.status != "completed"]

    if completed:
        avg_overall = round(sum(float(s.overall_score or 0.0) for s, _, _ in completed) / len(completed), 1)
        avg_tech = round(sum(float(s.technical_score or 0.0) for s, _, _ in completed) / len(completed), 1)
        avg_comm = round(sum(float(s.communication_score or 0.0) for s, _, _ in completed) / len(completed), 1)
        avg_ps = round(sum(float(s.problem_solving_score or 0.0) for s, _, _ in completed) / len(completed), 1)
    else:
        avg_overall = avg_tech = avg_comm = avg_ps = 0.0

    readiness_counts = {"Interview Ready": 0, "Promising": 0, "Needs Preparation": 0}
    diff_counts = {"Basic": 0, "Intermediate": 0, "Advanced": 0, "Mixed": 0}
    role_buckets = {}

    for sess, cand, job in completed:
        r_lvl = sess.readiness_level or "Promising"
        readiness_counts[r_lvl] = readiness_counts.get(r_lvl, 0) + 1
        d_lvl = sess.difficulty or "Mixed"
        diff_counts[d_lvl] = diff_counts.get(d_lvl, 0) + 1

        bucket = role_buckets.setdefault(
            job.job_title,
            {"job_title": job.job_title, "sessions": 0, "score_sum": 0.0},
        )
        bucket["sessions"] += 1
        bucket["score_sum"] += float(sess.overall_score or 0.0)

    role_breakdown = [
        {
            "job_title": title,
            "sessions": b["sessions"],
            "avg_score": round(b["score_sum"] / b["sessions"], 1),
        }
        for title, b in role_buckets.items()
    ]
    role_breakdown.sort(key=lambda x: x["avg_score"], reverse=True)

    recent_records = [
        {
            "session_id": s.session_id,
            "candidate_name": c.name,
            "job_title": j.job_title,
            "difficulty": s.difficulty,
            "overall_score": s.overall_score,
            "readiness_level": s.readiness_level,
            "ats_status_after": s.ats_status_after,
            "completed_at": s.completed_at.isoformat() if s.completed_at else None,
        }
        for s, c, j in completed[:10]
    ]

    return InterviewAnalyticsSummaryOut(
        total_sessions=len(scoped),
        completed_sessions=len(completed),
        in_progress_sessions=len(in_progress),
        avg_overall_score=avg_overall,
        avg_technical_score=avg_tech,
        avg_communication_score=avg_comm,
        avg_problem_solving_score=avg_ps,
        readiness_breakdown=readiness_counts,
        difficulty_breakdown=diff_counts,
        role_breakdown=role_breakdown,
        recent_records=recent_records,
    )
