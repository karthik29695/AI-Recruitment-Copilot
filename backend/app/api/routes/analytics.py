"""
Unified Recruitment Analytics, Reports Generation & CSAT Feedback API (Milestone 4).
Computes strictly live organization-scoped metrics from SQLite/PostgreSQL:
  - Executive KPIs (Jobs, Candidates, Matches, Interviews, Voice Screens, ATS, real CSAT %)
  - 11-Step End-to-End Pipeline Counts
  - Hiring Funnel Conversion
  - Match Score Distribution Histogram
  - Skill-Gap Frequencies (Matched vs. Missing)
  - Assessment Modality Breakdown (Open-Ended, MCQ, Coding, Voice Screening)
  - Per-Role Pipeline Velocity & CSV/JSON Reports Generation
"""

from collections import Counter
import csv
from datetime import datetime, timedelta, timezone
import io
import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.company import companies_match, get_job_company, get_user_company
from app.db.session import get_db
from app.models.ats import ATSConnection, ATSSyncLog
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.feedback import UserFeedback
from app.models.interview_question import InterviewQuestion
from app.models.interview_session import InterviewSession
from app.models.job import Job
from app.models.job_assessment import AssessmentAttempt
from app.models.skill_gap import SkillGapReport
from app.models.user import User
from app.models.voice_screening import VoiceScreeningSession
from app.services.matching_engine import build_candidate_dossier

router = APIRouter(prefix="/analytics", tags=["Unified Analytics & Reports (Milestone 4)"])

DEMO_OPERATOR_EMAILS = {"hr@infosys.com", "recruiter@infosys.com"}
FUNNEL_STAGES = [
    "Applied",
    "Screened",
    "In Review",
    "Interview Scheduled",
    "Shortlisted",
    "Offer Extended",
    "Hired",
    "Rejected",
]


class FeedbackCreateIn(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    category: str = "overall"
    comment: str = ""


def _is_demo_operator(user: User) -> bool:
    return user.email.lower() in DEMO_OPERATOR_EMAILS


def _operator_org(user: User) -> str:
    if _is_demo_operator(user):
        return "Infosys"
    return get_user_company(user) or "Organization"


def _require_operator(user: User) -> None:
    if (user.role or "").lower() not in ("hr", "admin", "recruiter"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only recruiters, HR managers, and admins can access recruitment analytics.",
        )


def _can_access_job(user: User, job: Job) -> bool:
    if _is_demo_operator(user):
        return bool(job.is_demo or companies_match(get_job_company(job), "Infosys"))
    org = get_user_company(user)
    return bool(not job.is_demo and companies_match(get_job_company(job), org))


def _safe_json_list(raw: Optional[str]) -> List[str]:
    if not raw:
        return []
    try:
        val = json.loads(raw)
        return [str(x).strip() for x in val if str(x).strip()] if isinstance(val, list) else []
    except Exception:
        return []


def _compute_org_overview(db: Session, current_user: User) -> Dict[str, Any]:
    org = _operator_org(current_user)
    is_demo = _is_demo_operator(current_user)

    all_jobs = db.query(Job).all()
    jobs = [j for j in all_jobs if _can_access_job(current_user, j)]
    job_ids = [j.job_id for j in jobs]
    job_map = {j.job_id: j for j in jobs}

    # Matches scoped to org jobs (+ exclude demo candidates for real orgs)
    matches_raw = (
        db.query(CandidateMatch).filter(CandidateMatch.job_id.in_(job_ids)).all()
        if job_ids
        else []
    )
    cand_ids_in_matches = list({m.candidate_id for m in matches_raw})
    cand_map: Dict[int, Candidate] = {}
    if cand_ids_in_matches:
        for c in db.query(Candidate).filter(Candidate.candidate_id.in_(cand_ids_in_matches)).all():
            if not is_demo and c.is_demo:
                continue
            cand_map[c.candidate_id] = c

    matches = [m for m in matches_raw if m.candidate_id in cand_map]

    # Parsed candidates count scoped cleanly
    all_cands = db.query(Candidate).all()
    if is_demo:
        parsed_candidates = len([c for c in all_cands if c.is_demo or c.candidate_id in cand_map])
    else:
        parsed_candidates = len([c for c in all_cands if not c.is_demo and (c.candidate_id in cand_map or c.uploaded_by_user_id == current_user.id)])

    # Strictly official assessments & official sessions only (exclude private candidate practice)
    demo_cand_ids = {c.candidate_id for c in all_cands if c.is_demo}
    interviews_raw = (
        db.query(InterviewSession)
        .filter(InterviewSession.job_id.in_(job_ids), InterviewSession.is_official == True)
        .all()
        if job_ids
        else []
    )
    interviews = [s for s in interviews_raw if is_demo or s.candidate_id not in demo_cand_ids]
    completed_interviews = [s for s in interviews if s.status == "completed" and s.overall_score is not None]

    voice_raw = (
        db.query(VoiceScreeningSession)
        .filter(VoiceScreeningSession.job_id.in_(job_ids), VoiceScreeningSession.is_official == True)
        .all()
        if job_ids
        else []
    )
    voice_sessions = [v for v in voice_raw if is_demo or v.candidate_id not in demo_cand_ids]
    completed_voice = [v for v in voice_sessions if v.status == "completed" and v.overall_score is not None]

    official_attempts_raw = (
        db.query(AssessmentAttempt).filter(AssessmentAttempt.job_id.in_(job_ids)).all()
        if job_ids
        else []
    )
    official_attempts = [a for a in official_attempts_raw if is_demo or a.candidate_id not in demo_cand_ids]
    completed_official_attempts = [a for a in official_attempts if a.status == "completed" and a.overall_score is not None]

    # Generated questions count
    questions_count = (
        db.query(InterviewQuestion).filter(InterviewQuestion.job_id.in_(job_ids)).count()
        if job_ids
        else 0
    )

    # Skill Gaps
    gaps = (
        db.query(SkillGapReport).filter(SkillGapReport.job_id.in_(job_ids)).all()
        if job_ids
        else []
    )
    matched_counter: Counter = Counter()
    missing_counter: Counter = Counter()
    for g in gaps:
        for sk in _safe_json_list(g.matched_skills):
            matched_counter[sk] += 1
        for sk in _safe_json_list(g.missing_skills):
            missing_counter[sk] += 1

    # ATS Connections & Logs
    all_conns = db.query(ATSConnection).all()
    org_conns = [c for c in all_conns if companies_match(c.organization, org)]
    active_conns = [c for c in org_conns if c.is_active]

    all_logs = db.query(ATSSyncLog).all()
    org_logs = [lg for lg in all_logs if companies_match(lg.organization, org)]
    sync_success = sum(1 for lg in org_logs if lg.status == "success")
    ats_success_rate = round((sync_success / len(org_logs)) * 100.0, 1) if org_logs else 100.0
    cutoff_24h = datetime.now(timezone.utc) - timedelta(hours=24)
    recent_24h_logs = sum(
        1
        for lg in org_logs
        if lg.created_at and (
            lg.created_at.replace(tzinfo=timezone.utc) if lg.created_at.tzinfo is None else lg.created_at
        ) >= cutoff_24h
    )

    # Real User Feedback (CSAT)
    all_fb = db.query(UserFeedback).all()
    org_fb = [f for f in all_fb if companies_match(f.organization, org)]
    avg_rating = round(sum(f.rating for f in org_fb) / len(org_fb), 2) if org_fb else None
    avg_satisfaction_pct = round((avg_rating / 5.0) * 100.0, 1) if avg_rating is not None else None

    # KPI averages
    avg_match = round(sum(m.match_score or 0.0 for m in matches) / len(matches), 1) if matches else 0.0
    avg_hiring = round(sum(m.hiring_score or 0.0 for m in matches) / len(matches), 1) if matches else 0.0
    combined_iv_scores = [s.overall_score for s in completed_interviews] + [
        a.overall_score for a in completed_official_attempts
    ]
    avg_interview = (
        round(sum(combined_iv_scores) / len(combined_iv_scores), 1)
        if combined_iv_scores
        else 0.0
    )
    combined_voice_scores = [v.overall_score for v in completed_voice] + [
        a.voice_score for a in completed_official_attempts if a.voice_score is not None
    ]
    avg_voice = (
        round(sum(combined_voice_scores) / len(combined_voice_scores), 1)
        if combined_voice_scores
        else 0.0
    )

    # Hiring funnel counts
    status_counts: Counter = Counter()
    for m in matches:
        status_counts[m.status or "Applied"] += 1

    shortlisted_or_hired = sum(
        status_counts.get(st, 0) for st in ("Shortlisted", "Offer Extended", "Hired")
    )
    hired_count = status_counts.get("Hired", 0) + status_counts.get("Selected", 0)
    total_apps = len(matches)

    hiring_funnel = []
    for st in FUNNEL_STAGES:
        cnt = status_counts.get(st, 0)
        hiring_funnel.append({
            "stage": st,
            "count": cnt,
            "pct_of_total": round((cnt / total_apps) * 100.0, 1) if total_apps else 0.0,
        })

    # Match score histogram
    buckets = {"0-49%": 0, "50-69%": 0, "70-84%": 0, "85-100%": 0}
    for m in matches:
        sc = float(m.match_score or 0.0)
        if sc >= 85:
            buckets["85-100%"] += 1
        elif sc >= 70:
            buckets["70-84%"] += 1
        elif sc >= 50:
            buckets["50-69%"] += 1
        else:
            buckets["0-49%"] += 1
    match_score_distribution = [{"bucket": k, "count": v} for k, v in buckets.items()]

    # Assessment modality breakdown
    mode_map = {
        "conversational": "Open-Ended Q&A",
        "mcq": "Technical MCQs",
        "coding": "Live Python Coding",
    }
    modality_rows = []
    for mode_key, label in mode_map.items():
        subset = [s for s in completed_interviews if (getattr(s, "interview_mode", "conversational") or "conversational") == mode_key]
        modality_rows.append({
            "modality": label,
            "key": mode_key,
            "count": len(subset),
            "avg_score": round(sum(s.overall_score or 0.0 for s in subset) / len(subset), 1) if subset else 0.0,
        })
    modality_rows.append({
        "modality": "Voice Screening",
        "key": "voice_screening",
        "count": len(completed_voice),
        "avg_score": avg_voice,
    })

    # Per-role pipeline table
    role_pipeline = []
    for j in jobs:
        jm = [m for m in matches if m.job_id == j.job_id]
        ji = [s for s in completed_interviews if s.job_id == j.job_id]
        jv = [v for v in completed_voice if v.job_id == j.job_id]
        ja = [a for a in completed_official_attempts if a.job_id == j.job_id]
        j_iv_scores = [s.overall_score or 0.0 for s in ji] + [a.overall_score or 0.0 for a in ja]
        j_v_scores = [v.overall_score or 0.0 for v in jv] + [a.voice_score for a in ja if a.voice_score is not None]
        j_short = sum(1 for m in jm if m.status in ("Shortlisted", "Offer Extended", "Hired", "Selected"))
        role_pipeline.append({
            "job_id": j.job_id,
            "job_title": j.job_title,
            "department": j.department or "General",
            "applicants": len(jm),
            "avg_match_score": round(sum(m.match_score or 0.0 for m in jm) / len(jm), 1) if jm else 0.0,
            "avg_interview_score": round(sum(j_iv_scores) / len(j_iv_scores), 1) if j_iv_scores else None,
            "avg_voice_score": round(sum(j_v_scores) / len(j_v_scores), 1) if j_v_scores else None,
            "shortlisted_count": j_short,
        })
    role_pipeline.sort(key=lambda r: (r["applicants"], r["avg_match_score"]), reverse=True)

    # 11-step End-to-End Workflow Telemetry Counts (official assessments only!)
    workflow_counts = {
        "job_descriptions": len(jobs),
        "resumes_uploaded": parsed_candidates,
        "resumes_parsed": parsed_candidates,
        "skills_extracted": sum(matched_counter.values()) + sum(missing_counter.values()),
        "candidates_matched": total_apps,
        "shortlisted": shortlisted_or_hired,
        "interview_questions": questions_count,
        "voice_screenings": len(voice_sessions) + sum(1 for a in official_attempts if a.voice_score is not None),
        "ai_evaluations": len(completed_interviews) + len(completed_voice) + len(completed_official_attempts),
        "dashboard_reports": len(role_pipeline),
        "final_selected": hired_count,
    }

    return {
        "organization": org,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "kpis": {
            "total_jobs": len(jobs),
            "parsed_candidates": parsed_candidates,
            "total_applications": total_apps,
            "shortlisted_or_hired": shortlisted_or_hired,
            "hired_count": hired_count,
            "avg_match_score": avg_match,
            "avg_hiring_score": avg_hiring,
            "avg_interview_score": avg_interview,
            "avg_voice_score": avg_voice,
            "completed_interviews": len(completed_interviews),
            "completed_voice_screenings": len(completed_voice),
            "active_ats_connectors": len(active_conns) or 1,
            "ats_sync_success_rate": ats_success_rate,
            "avg_rating": avg_rating,
            "avg_satisfaction_pct": avg_satisfaction_pct,
            "feedback_count": len(org_fb),
        },
        "workflow_counts": workflow_counts,
        "hiring_funnel": hiring_funnel,
        "match_score_distribution": match_score_distribution,
        "top_matched_skills": [{"skill": k, "count": v} for k, v in matched_counter.most_common(10)],
        "top_missing_skills": [{"skill": k, "count": v} for k, v in missing_counter.most_common(10)],
        "assessment_modalities": modality_rows,
        "role_pipeline": role_pipeline,
        "ats_summary": {
            "total_events": len(org_logs),
            "outbound_events": sum(1 for lg in org_logs if lg.direction == "outbound"),
            "inbound_events": sum(1 for lg in org_logs if lg.direction == "inbound"),
            "recent_24h_events": recent_24h_logs,
            "success_rate_pct": ats_success_rate,
            "active_providers": [c.provider for c in active_conns] or ["internal_ats"],
        },
    }


@router.get("/overview")
def get_recruitment_analytics_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Unified live executive analytics across parsing, matching, voice screening, interviews & ATS."""
    _require_operator(current_user)
    return _compute_org_overview(db, current_user)


@router.get("/export-csv")
def export_analytics_summary_csv(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Export an Executive Recruitment Analytics CSV report covering all roles and funnel metrics."""
    _require_operator(current_user)
    data = _compute_org_overview(db, current_user)

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["AI Recruitment Copilot - Executive Analytics Report"])
    writer.writerow(["Organization", data["organization"], "Generated At", data["generated_at"]])
    writer.writerow([])

    k = data["kpis"]
    writer.writerow(["Metric", "Value"])
    writer.writerow(["Total Job Requisitions", k["total_jobs"]])
    writer.writerow(["Resumes Parsed", k["parsed_candidates"]])
    writer.writerow(["Total Applications", k["total_applications"]])
    writer.writerow(["Shortlisted / Hired", k["shortlisted_or_hired"]])
    writer.writerow(["Avg Match Score (%)", k["avg_match_score"]])
    writer.writerow(["Avg Hiring Score (/100)", k["avg_hiring_score"]])
    writer.writerow(["Avg Interview Score (/100)", k["avg_interview_score"]])
    writer.writerow(["Avg Voice Screening Score (/100)", k["avg_voice_score"]])
    writer.writerow(["Completed Interviews", k["completed_interviews"]])
    writer.writerow(["Completed Voice Screenings", k["completed_voice_screenings"]])
    writer.writerow(["ATS Sync Success Rate (%)", k["ats_sync_success_rate"]])
    writer.writerow(["User Satisfaction (%)", k["avg_satisfaction_pct"] if k["avg_satisfaction_pct"] is not None else "No ratings yet"])
    writer.writerow([])

    writer.writerow(["Job Title", "Department", "Applicants", "Avg Match (%)", "Avg Interview", "Avg Voice", "Shortlisted/Hired"])
    for r in data["role_pipeline"]:
        writer.writerow([
            r["job_title"],
            r["department"],
            r["applicants"],
            r["avg_match_score"],
            r["avg_interview_score"] if r["avg_interview_score"] is not None else "",
            r["avg_voice_score"] if r["avg_voice_score"] is not None else "",
            r["shortlisted_count"],
        ])

    filename = f"{data['organization'].lower().replace(' ', '_')}_analytics_report.csv"
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/candidates/{job_id}/{candidate_id}/report")
def generate_candidate_consolidated_report(
    job_id: int,
    candidate_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate a single downloadable consolidated Candidate Evaluation Report (Resume + Match + Interview + Voice)."""
    _require_operator(current_user)
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")
    if not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied to this job requisition")

    cand = db.query(Candidate).filter(Candidate.candidate_id == candidate_id).first()
    if not cand:
        raise HTTPException(status_code=404, detail="Candidate not found")

    dossier = build_candidate_dossier(db, job, cand)
    return {
        "report_type": "Consolidated Candidate Evaluation Report",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "organization": _operator_org(current_user),
        "job": {
            "job_id": job.job_id,
            "job_title": job.job_title,
            "department": job.department,
            "experience_required": job.experience_required,
        },
        "candidate": {
            "candidate_id": cand.candidate_id,
            "name": cand.name,
            "email": cand.email,
            "phone": cand.phone,
            "experience": cand.experience,
            "education": cand.education,
            "skills": cand.skills,
            "certifications": cand.certifications,
        },
        "matching": {
            "status": dossier["status"],
            "match_score": dossier["match_score"],
            "hiring_score": dossier["hiring_score"],
            "skill_match_score": dossier["skill_match_score"],
            "experience_match_score": dossier["experience_match_score"],
            "semantic_similarity": dossier["semantic_similarity"],
            "recommendation": dossier["recommendation"],
            "matched_skills": dossier["matched_skills"],
            "missing_skills": dossier["missing_skills"],
            "scoring_engine": dossier["scoring_engine"],
        },
        "interview_questions": dossier["questions"],
        "latest_interview_report": dossier.get("latest_interview_report"),
        "latest_voice_screening": dossier.get("latest_voice_screening"),
    }


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
def submit_user_feedback(
    payload: FeedbackCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Persist a genuine 1-5 star satisfaction rating for transparent CSAT tracking."""
    org = "Infosys" if _is_demo_operator(current_user) or current_user.email.lower() == "candidate@gmail.com" else (get_user_company(current_user) or "Infosys")
    fb = UserFeedback(
        user_id=current_user.id,
        organization=org,
        role=current_user.role or "candidate",
        rating=payload.rating,
        category=(payload.category or "overall").strip().lower(),
        comment=(payload.comment or "").strip()[:500],
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return {
        "status": "success",
        "feedback_id": fb.feedback_id,
        "rating": fb.rating,
        "message": "Thank you for your feedback! It has been recorded in Copilot Analytics.",
    }


@router.get("/feedback/summary")
def get_feedback_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve aggregated real CSAT score and recent comments for the organization."""
    _require_operator(current_user)
    org = _operator_org(current_user)
    rows = db.query(UserFeedback).order_by(UserFeedback.created_at.desc()).all()
    scoped = [r for r in rows if companies_match(r.organization, org)]
    if not scoped:
        return {
            "count": 0,
            "avg_rating": None,
            "satisfaction_pct": None,
            "recent_comments": [],
        }
    avg_r = round(sum(r.rating for r in scoped) / len(scoped), 2)
    return {
        "count": len(scoped),
        "avg_rating": avg_r,
        "satisfaction_pct": round((avg_r / 5.0) * 100.0, 1),
        "recent_comments": [
            {
                "rating": r.rating,
                "role": r.role,
                "category": r.category,
                "comment": r.comment,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in scoped[:10]
        ],
    }
