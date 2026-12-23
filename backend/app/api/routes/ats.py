import csv
import io
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.company import companies_match, get_job_company, get_user_company
from app.db.session import get_db
from app.models.ats import ATSConnection, ATSSyncLog
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.interview_session import InterviewSession
from app.models.job import Job
from app.models.user import User
from app.schemas.recruitment import (
    ATSConnectionCreate,
    ATSConnectionOut,
    ATSImportCandidateIn,
    ATSProviderInfo,
    ATSSyncLogOut,
    ATSWebhookStatusIn,
)
from app.services.ats_connector import (
    ATS_PROVIDERS,
    import_candidate_from_ats,
    mask_secret,
    sync_match_to_ats,
)

router = APIRouter(prefix="/ats", tags=["ATS Integrations (Greenhouse, Lever, Workday, Zoho Recruit)"])

DEMO_OPERATOR_EMAILS = {"hr@infosys.com", "recruiter@infosys.com"}


def _require_ats_operator(current_user: User) -> None:
    if (current_user.role or "").lower() not in ("recruiter", "hr", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Recruiter or Admin accounts can manage ATS integrations.",
        )


def _is_demo_operator(current_user: User) -> bool:
    return current_user.email.lower() in DEMO_OPERATOR_EMAILS


def _operator_org(current_user: User) -> str:
    if _is_demo_operator(current_user):
        return "Infosys"
    return get_user_company(current_user) or "Organization"


def _can_access_job(current_user: User, job: Job) -> bool:
    if _is_demo_operator(current_user):
        return bool(job.is_demo or companies_match(get_job_company(job), "Infosys"))
    org = get_user_company(current_user)
    return bool(not job.is_demo and companies_match(get_job_company(job), org))


@router.get("/providers", response_model=List[ATSProviderInfo])
def list_supported_ats_providers():
    """Return metadata for supported ATS providers (Greenhouse, Lever, Workday, Zoho Recruit, Webhook, Internal)."""
    return [ATSProviderInfo(**meta) for meta in ATS_PROVIDERS.values()]


@router.get("/connections", response_model=List[ATSConnectionOut])
def list_ats_connections(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_ats_operator(current_user)
    org = _operator_org(current_user)
    rows = db.query(ATSConnection).order_by(ATSConnection.created_at.desc()).all()
    return [
        ATSConnectionOut(
            connection_id=c.connection_id,
            organization=c.organization,
            provider=c.provider,
            display_name=c.display_name,
            webhook_url=c.webhook_url,
            api_key_masked=c.api_key_masked,
            auto_sync_after_interview=bool(c.auto_sync_after_interview),
            is_active=bool(c.is_active),
            last_synced_at=c.last_synced_at,
            created_at=c.created_at,
        )
        for c in rows
        if companies_match(c.organization, org)
    ]


@router.post("/connections", response_model=ATSConnectionOut, status_code=status.HTTP_201_CREATED)
def create_ats_connection(
    payload: ATSConnectionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Connect Greenhouse, Lever, Workday, Zoho Recruit, or Custom Webhook ATS for the organization."""
    _require_ats_operator(current_user)
    provider = payload.provider.strip().lower()
    if provider not in ATS_PROVIDERS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported ATS provider '{payload.provider}'. Choose from: {', '.join(ATS_PROVIDERS.keys())}.",
        )

    org = _operator_org(current_user)
    clean_url = (payload.webhook_url or "").strip() or None
    clean_token = (payload.api_key or "").strip() or None

    existing = None
    if provider != "custom_webhook":
        rows = db.query(ATSConnection).filter(ATSConnection.provider == provider).all()
        existing = next((r for r in rows if companies_match(r.organization, org)), None)

    if existing:
        existing.display_name = payload.display_name.strip() or existing.display_name
        existing.webhook_url = clean_url
        if payload.api_key is not None:
            existing.api_token = clean_token
            existing.api_key_masked = mask_secret(clean_token)
        existing.auto_sync_after_interview = payload.auto_sync_after_interview
        existing.is_active = True
        conn = existing
    else:
        conn = ATSConnection(
            organization=org,
            provider=provider,
            display_name=payload.display_name.strip() or ATS_PROVIDERS[provider]["name"],
            webhook_url=clean_url,
            api_token=clean_token,
            api_key_masked=mask_secret(clean_token),
            auto_sync_after_interview=payload.auto_sync_after_interview,
            is_active=True,
            created_by_user_id=current_user.id,
        )
        db.add(conn)
    db.commit()
    db.refresh(conn)

    return ATSConnectionOut(
        connection_id=conn.connection_id,
        organization=conn.organization,
        provider=conn.provider,
        display_name=conn.display_name,
        webhook_url=conn.webhook_url,
        api_key_masked=conn.api_key_masked,
        auto_sync_after_interview=bool(conn.auto_sync_after_interview),
        is_active=bool(conn.is_active),
        last_synced_at=conn.last_synced_at,
        created_at=conn.created_at,
    )


@router.patch("/connections/{connection_id}/toggle", response_model=ATSConnectionOut)
def toggle_ats_connection(
    connection_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_ats_operator(current_user)
    conn = db.query(ATSConnection).filter(ATSConnection.connection_id == connection_id).first()
    if not conn:
        raise HTTPException(status_code=404, detail="ATS connection not found")
    if not companies_match(conn.organization, _operator_org(current_user)):
        raise HTTPException(status_code=403, detail="Access denied to this ATS connection")

    conn.is_active = not bool(conn.is_active)
    db.commit()
    db.refresh(conn)

    return ATSConnectionOut(
        connection_id=conn.connection_id,
        organization=conn.organization,
        provider=conn.provider,
        display_name=conn.display_name,
        webhook_url=conn.webhook_url,
        api_key_masked=conn.api_key_masked,
        auto_sync_after_interview=bool(conn.auto_sync_after_interview),
        is_active=bool(conn.is_active),
        last_synced_at=conn.last_synced_at,
        created_at=conn.created_at,
    )


def _get_or_default_connections(db: Session, org: str, connection_id: Optional[int]) -> List[ATSConnection]:
    if connection_id is not None:
        conn = db.query(ATSConnection).filter(ATSConnection.connection_id == connection_id).first()
        if not conn:
            raise HTTPException(status_code=404, detail="ATS connection not found")
        if not companies_match(conn.organization, org):
            raise HTTPException(status_code=403, detail="Access denied to this ATS connection")
        return [conn]

    all_conns = db.query(ATSConnection).filter(ATSConnection.is_active == True).all()
    active = [c for c in all_conns if companies_match(c.organization, org)]
    if active:
        return active

    # Provision default Internal ATS connector automatically for seamless local sync
    fallback = ATSConnection(
        organization=org,
        provider="internal_ats",
        display_name="Internal Enterprise ATS",
        auto_sync_after_interview=True,
        is_active=True,
    )
    db.add(fallback)
    db.commit()
    db.refresh(fallback)
    return [fallback]


@router.post("/matches/{match_id}/sync", response_model=List[ATSSyncLogOut])
def sync_candidate_match_to_ats(
    match_id: int,
    connection_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Push candidate profile, match evaluation, and latest Interview Report to connected ATS systems."""
    _require_ats_operator(current_user)
    match = db.query(CandidateMatch).filter(CandidateMatch.match_id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Candidate application not found")

    job = db.query(Job).filter(Job.job_id == match.job_id).first()
    cand = db.query(Candidate).filter(Candidate.candidate_id == match.candidate_id).first()
    if not job or not cand or not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied to sync this candidate")

    latest_session = (
        db.query(InterviewSession)
        .filter(
            InterviewSession.candidate_id == cand.candidate_id,
            InterviewSession.job_id == job.job_id,
            InterviewSession.status == "completed",
        )
        .order_by(InterviewSession.completed_at.desc())
        .first()
    )

    org = _operator_org(current_user)
    conns = _get_or_default_connections(db, org, connection_id)
    logs = [
        sync_match_to_ats(
            db=db,
            conn=conn,
            match=match,
            candidate=cand,
            job=job,
            interview_session=latest_session,
            event_type="candidate_push",
        )
        for conn in conns
    ]
    return logs


@router.post("/jobs/{job_id}/sync-all")
def batch_sync_job_candidates_to_ats(
    job_id: int,
    connection_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Batch-synchronize all applicants for a job requisition to connected ATS providers."""
    _require_ats_operator(current_user)
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")
    if not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied to this requisition")

    matches = (
        db.query(CandidateMatch, Candidate)
        .join(Candidate, CandidateMatch.candidate_id == Candidate.candidate_id)
        .filter(CandidateMatch.job_id == job_id)
        .all()
    )
    if not _is_demo_operator(current_user):
        matches = [(m, c) for m, c in matches if not c.is_demo]

    org = _operator_org(current_user)
    conns = _get_or_default_connections(db, org, connection_id)
    synced_logs = []
    for match, cand in matches:
        latest_sess = (
            db.query(InterviewSession)
            .filter(
                InterviewSession.candidate_id == cand.candidate_id,
                InterviewSession.job_id == job.job_id,
                InterviewSession.status == "completed",
            )
            .order_by(InterviewSession.completed_at.desc())
            .first()
        )
        for conn in conns:
            log = sync_match_to_ats(
                db=db,
                conn=conn,
                match=match,
                candidate=cand,
                job=job,
                interview_session=latest_sess,
                event_type="batch_sync",
            )
            synced_logs.append(log.log_id)

    return {
        "status": "success",
        "job_id": job_id,
        "job_title": job.job_title,
        "candidates_synced": len(matches),
        "sync_events_logged": len(synced_logs),
    }


@router.post("/import-candidate")
def import_candidate_via_ats(
    payload: ATSImportCandidateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Import a candidate record from Greenhouse, Lever, Workday, Zoho Recruit, or Internal ATS."""
    _require_ats_operator(current_user)
    org = _operator_org(current_user)
    job = None
    if payload.job_id is not None:
        job = db.query(Job).filter(Job.job_id == payload.job_id).first()
        if not job:
            raise HTTPException(status_code=404, detail="Target job requisition not found")
        if not _can_access_job(current_user, job):
            raise HTTPException(status_code=403, detail="Access denied to target job requisition")

    cand, match_obj, log = import_candidate_from_ats(
        db=db,
        organization=org,
        provider=payload.provider.strip().lower(),
        name=payload.name,
        email=payload.email,
        phone=payload.phone,
        skills=payload.skills,
        experience=payload.experience,
        education=payload.education,
        resume_text=payload.resume_text,
        external_record_id=payload.external_record_id,
        job=job,
        connection_id=payload.connection_id,
    )
    return {
        "status": "success",
        "candidate_id": cand.candidate_id,
        "match_id": match_obj.match_id if match_obj else None,
        "match_score": match_obj.match_score if match_obj else None,
        "log_id": log.log_id,
        "message": log.response_message,
    }


@router.post("/webhooks/status-update")
def handle_ats_webhook_status_update(
    payload: ATSWebhookStatusIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Process inbound ATS stage progression webhook events and synchronize CandidateMatch status."""
    _require_ats_operator(current_user)
    org = _operator_org(current_user)

    match = None
    if payload.match_id is not None:
        match = db.query(CandidateMatch).filter(CandidateMatch.match_id == payload.match_id).first()
    elif payload.candidate_email and payload.job_id is not None:
        cand = db.query(Candidate).filter(Candidate.email == payload.candidate_email.strip().lower()).first()
        if cand:
            match = (
                db.query(CandidateMatch)
                .filter(CandidateMatch.candidate_id == cand.candidate_id, CandidateMatch.job_id == payload.job_id)
                .first()
            )

    if not match:
        raise HTTPException(status_code=404, detail="Matching candidate application not found")

    job = db.query(Job).filter(Job.job_id == match.job_id).first()
    if not job or not _can_access_job(current_user, job):
        raise HTTPException(status_code=403, detail="Access denied to update this application")

    old_status = match.status
    match.status = payload.new_status.strip()
    log = ATSSyncLog(
        connection_id=None,
        organization=org,
        direction="inbound",
        provider=payload.provider.strip().lower(),
        event_type="webhook_event",
        job_id=job.job_id,
        candidate_id=match.candidate_id,
        match_id=match.match_id,
        external_record_id=payload.external_record_id or f"{payload.provider.upper()}-WH-{match.match_id}",
        status="success",
        payload_summary=json.dumps({
            "old_status": old_status,
            "new_status": match.status,
            "notes": payload.notes,
        }),
        response_message=f"Inbound {payload.provider} stage updated '{old_status}' -> '{match.status}'.",
    )
    db.add(log)
    db.commit()
    db.refresh(match)
    db.refresh(log)

    return {
        "status": "success",
        "match_id": match.match_id,
        "old_status": old_status,
        "new_status": match.status,
        "log_id": log.log_id,
    }


@router.get("/logs", response_model=List[ATSSyncLogOut])
def list_ats_sync_logs(
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve organization-scoped ATS synchronization audit logs."""
    _require_ats_operator(current_user)
    org = _operator_org(current_user)
    rows = db.query(ATSSyncLog).order_by(ATSSyncLog.created_at.desc()).limit(limit * 2).all()
    scoped = [r for r in rows if companies_match(r.organization, org)]
    return scoped[:limit]


@router.get("/pipeline-matches")
def list_ats_pipeline_matches(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Friendly candidate-application list for 1-click ATS stage updates without numeric IDs."""
    _require_ats_operator(current_user)
    rows = (
        db.query(CandidateMatch, Candidate, Job)
        .join(Candidate, CandidateMatch.candidate_id == Candidate.candidate_id)
        .join(Job, CandidateMatch.job_id == Job.job_id)
        .order_by(CandidateMatch.created_at.desc())
        .all()
    )
    items = []
    for m, c, j in rows:
        if not _can_access_job(current_user, j):
            continue
        if not _is_demo_operator(current_user) and c.is_demo:
            continue
        items.append({
            "match_id": m.match_id,
            "candidate_id": c.candidate_id,
            "candidate_name": c.name,
            "candidate_email": c.email,
            "job_id": j.job_id,
            "job_title": j.job_title,
            "status": m.status,
            "match_score": m.match_score,
            "hiring_score": m.hiring_score,
        })
    return items


@router.get("/export-csv")
def export_ats_pipeline_csv(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Free zero-cost CSV export compatible with Greenhouse, Lever, Workday, and Zoho Recruit imports."""
    _require_ats_operator(current_user)
    org = _operator_org(current_user)
    rows = (
        db.query(CandidateMatch, Candidate, Job)
        .join(Candidate, CandidateMatch.candidate_id == Candidate.candidate_id)
        .join(Job, CandidateMatch.job_id == Job.job_id)
        .order_by(Job.job_title, CandidateMatch.hiring_score.desc())
        .all()
    )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Candidate Name",
        "Email",
        "Phone",
        "Experience",
        "Education",
        "Job Title",
        "Department",
        "Current Stage",
        "Match Score (%)",
        "Hiring Score (/100)",
        "Latest Interview Score",
        "Interview Readiness",
        "Scoring Engine",
    ])

    for m, c, j in rows:
        if not _can_access_job(current_user, j):
            continue
        if not _is_demo_operator(current_user) and c.is_demo:
            continue
        iv = (
            db.query(InterviewSession)
            .filter(
                InterviewSession.candidate_id == c.candidate_id,
                InterviewSession.job_id == j.job_id,
                InterviewSession.status == "completed",
            )
            .order_by(InterviewSession.completed_at.desc())
            .first()
        )
        writer.writerow([
            c.name,
            c.email,
            c.phone or "",
            c.experience or "",
            c.education or "",
            j.job_title,
            j.department or "",
            m.status,
            m.match_score,
            m.hiring_score,
            iv.overall_score if iv else "",
            iv.readiness_level if iv else "",
            m.scoring_engine or "",
        ])

    buf.seek(0)
    filename = f"{org.lower().replace(' ', '_')}_ats_candidates.csv"
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
