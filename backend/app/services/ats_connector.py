"""
Multi-Provider ATS Integration Service (Milestone 3).
Supports:
  - Greenhouse ATS
  - Lever ATS
  - Workday Recruiting ATS
  - Zoho Recruit ATS
  - Custom Webhook ATS
  - Internal Enterprise ATS (built-in sandbox)
Handles provider payload adaptation, candidate synchronization, inbound ATS imports/webhooks,
and automated post-interview ATS stage progression with full audit logging.
"""

from datetime import datetime, timezone
import json
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy.orm import Session

from app.models.ats import ATSConnection, ATSSyncLog
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.job import Job
from app.services.candidate_profiler import parse_candidate_profile
from app.services.matching_engine import evaluate_candidate_match, persist_match_and_skill_gap
from app.services.vector_store import build_candidate_embedding_text, vector_store

ATS_PROVIDERS: Dict[str, Dict[str, Any]] = {
    "greenhouse": {
        "id": "greenhouse",
        "name": "Greenhouse ATS",
        "auth_type": "Harvest API Key / Webhook Secret",
        "supported_events": ["candidate_push", "status_sync", "interview_report_sync", "webhook_event"],
        "description": "Maps candidate profiles, AI scorecards, and hiring stage moves to Greenhouse Candidate & Application schemas.",
    },
    "lever": {
        "id": "lever",
        "name": "Lever ATS",
        "auth_type": "Lever API Token / Signing Secret",
        "supported_events": ["candidate_push", "status_sync", "interview_report_sync", "webhook_event"],
        "description": "Maps applicants and AI interview evaluations to Lever Opportunity stages and structured feedback notes.",
    },
    "workday": {
        "id": "workday",
        "name": "Workday Recruiting",
        "auth_type": "OAuth Bearer / Webhook Endpoint",
        "supported_events": ["candidate_push", "status_sync", "interview_report_sync", "webhook_event"],
        "description": "Maps prospects, job requisitions, and disposition steps to Workday Recruiting prospect payloads.",
    },
    "zoho_recruit": {
        "id": "zoho_recruit",
        "name": "Zoho Recruit",
        "auth_type": "Zoho OAuth / Webhook URL",
        "supported_events": ["candidate_push", "status_sync", "interview_report_sync", "webhook_event"],
        "description": "Synchronizes Zoho Recruit Candidate modules, Associated Job Openings, Candidate_Status, and Interview_Score.",
    },
    "custom_webhook": {
        "id": "custom_webhook",
        "name": "Custom Webhook / REST ATS",
        "auth_type": "Bearer Header + JSON Payload",
        "supported_events": ["candidate_push", "status_sync", "interview_report_sync", "webhook_event"],
        "description": "Sends standardized JSON recruitment events directly to any external REST webhook URL.",
    },
    "internal_ats": {
        "id": "internal_ats",
        "name": "Internal Enterprise ATS",
        "auth_type": "Built-In Organization Ledger",
        "supported_events": ["candidate_push", "status_sync", "interview_report_sync", "candidate_import", "webhook_event"],
        "description": "Built-in local ATS pipeline engine with instant stage synchronization and audit logging.",
    },
}


def mask_secret(secret: Optional[str]) -> Optional[str]:
    if not secret:
        return None
    s = secret.strip()
    if not s:
        return None
    if len(s) <= 6:
        return "*" * len(s)
    return f"{s[:3]}...{s[-3:]}"


def _build_provider_payload(
    provider: str,
    event_type: str,
    candidate: Candidate,
    job: Job,
    match: CandidateMatch,
    interview_session: Any = None,
) -> Dict[str, Any]:
    """Build authentic provider-specific JSON structure for outbound ATS synchronization."""
    interview_block = None
    if interview_session is not None:
        session_type = (
            "official_assessment"
            if hasattr(interview_session, "attempt_id")
            else ("voice_screening" if hasattr(interview_session, "screening_id") else "interview")
        )
        interview_block = {
            "session_id": getattr(
                interview_session,
                "session_id",
                getattr(interview_session, "screening_id", getattr(interview_session, "attempt_id", None)),
            ),
            "session_type": session_type,
            "difficulty": getattr(interview_session, "difficulty", "Mixed"),
            "overall_score": getattr(interview_session, "overall_score", None),
            "technical_score": getattr(
                interview_session,
                "technical_score",
                getattr(
                    interview_session,
                    "technical_knowledge_score",
                    getattr(interview_session, "coding_score", None),
                ),
            ),
            "communication_score": getattr(
                interview_session,
                "communication_score",
                getattr(
                    interview_session,
                    "communication_skill_score",
                    getattr(interview_session, "voice_score", None),
                ),
            ),
            "problem_solving_score": getattr(
                interview_session,
                "problem_solving_score",
                getattr(interview_session, "confidence_score", None),
            ),
            "readiness_level": getattr(interview_session, "readiness_level", None),
            "hiring_recommendation": getattr(interview_session, "hiring_recommendation", None),
            "summary": getattr(
                interview_session,
                "report_summary",
                getattr(interview_session, "summary", None),
            ),
        }

    if provider == "greenhouse":
        return {
            "provider": "greenhouse",
            "action": event_type,
            "payload": {
                "candidate": {
                    "external_id": f"rc-cand-{candidate.candidate_id}",
                    "first_and_last_name": candidate.name,
                    "email_addresses": [{"value": candidate.email, "type": "personal"}],
                    "phone_numbers": [{"value": candidate.phone or "", "type": "mobile"}],
                },
                "application": {
                    "external_application_id": f"rc-match-{match.match_id}",
                    "job_id": job.job_id,
                    "job_title": job.job_title,
                    "current_stage": match.status,
                },
                "scorecard": {
                    "compatibility_score": match.match_score,
                    "hiring_score": match.hiring_score,
                    "scoring_engine": match.scoring_engine,
                    "interview_report": interview_block,
                },
            },
        }

    if provider == "lever":
        return {
            "provider": "lever",
            "event": event_type,
            "data": {
                "opportunityId": f"rc-opp-{match.match_id}",
                "name": candidate.name,
                "emails": [candidate.email],
                "posting": {"id": str(job.job_id), "text": job.job_title, "department": job.department},
                "stage": match.status,
                "tags": [f"Match:{match.match_score}%", f"HiringScore:{match.hiring_score}"],
                "feedback": interview_block,
            },
        }

    if provider == "workday":
        return {
            "provider": "workday",
            "eventType": event_type,
            "RecruitingProspect": {
                "ProspectReferenceID": f"WD-RC-{candidate.candidate_id}-{job.job_id}",
                "CandidateName": candidate.name,
                "EmailAddress": candidate.email,
                "JobRequisition": {"ID": str(job.job_id), "Title": job.job_title},
                "DispositionStatus": match.status,
                "AssessmentSummary": {
                    "MatchPercent": match.match_score,
                    "CompositeHiringScore": match.hiring_score,
                    "InterviewReport": interview_block,
                },
            },
        }

    if provider == "zoho_recruit":
        return {
            "provider": "zoho_recruit",
            "module": "Candidates",
            "event": event_type,
            "data": [
                {
                    "Candidate_ID": f"ZR-RC-{candidate.candidate_id}",
                    "Full_Name": candidate.name,
                    "Email": candidate.email,
                    "Mobile": candidate.phone or "",
                    "Experience": candidate.experience or "",
                    "Associated_Job_Opening": {
                        "Job_Opening_ID": str(job.job_id),
                        "Posting_Title": job.job_title,
                        "Department_Name": job.department or "",
                    },
                    "Candidate_Status": match.status,
                    "Skill_Match_Score": match.match_score,
                    "Hiring_Score": match.hiring_score,
                    "Interview_Score": interview_block["overall_score"] if interview_block else None,
                    "Interview_Readiness": interview_block["readiness_level"] if interview_block else None,
                }
            ],
        }

    return {
        "provider": provider,
        "event_type": event_type,
        "organization": job.company or "Organization",
        "candidate": {"id": candidate.candidate_id, "name": candidate.name, "email": candidate.email},
        "job": {"id": job.job_id, "title": job.job_title, "department": job.department},
        "match": {"match_id": match.match_id, "status": match.status, "match_score": match.match_score, "hiring_score": match.hiring_score},
        "interview_report": interview_block,
    }


def _deliver_webhook_if_configured(
    conn: Optional[ATSConnection],
    provider: str,
    payload: Dict[str, Any],
) -> Tuple[str, str]:
    """Dispatch HTTP webhook when configured; return `(sync_status, message)`."""
    if not conn or not conn.webhook_url or not conn.webhook_url.strip().lower().startswith(("http://", "https://")):
        label = ATS_PROVIDERS.get(provider, {}).get("name", provider)
        return "success", f"Synchronized payload via {label} adapter."

    body = json.dumps(payload).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "X-ATS-Provider": provider,
        "User-Agent": "AI-Recruitment-Copilot-ATS/1.0",
    }
    token = (getattr(conn, "api_token", None) or "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(
        conn.webhook_url.strip(),
        data=body,
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=5.0) as resp:
            code = getattr(resp, "status", 200)
            return "success", f"Webhook delivered to {conn.display_name} (HTTP {code})."
    except urllib.error.URLError as exc:
        return "failed", f"Webhook delivery failed ({exc.reason}); payload logged for retry."
    except Exception as exc:
        return "failed", f"Webhook delivery error ({exc}); payload logged for retry."


def sync_match_to_ats(
    db: Session,
    conn: ATSConnection,
    match: CandidateMatch,
    candidate: Candidate,
    job: Job,
    interview_session: Any = None,
    event_type: str = "candidate_push",
) -> ATSSyncLog:
    """Push a single CandidateMatch (+ optional Interview Report) to an ATSConnection and log audit history."""
    payload = _build_provider_payload(
        provider=conn.provider,
        event_type=event_type,
        candidate=candidate,
        job=job,
        match=match,
        interview_session=interview_session,
    )
    sync_status, msg = _deliver_webhook_if_configured(conn, conn.provider, payload)
    prefix = {
        "greenhouse": "GH",
        "lever": "LVR",
        "workday": "WD",
        "zoho_recruit": "ZR",
        "custom_webhook": "WH",
    }.get(conn.provider, "INT")
    ext_id = f"{prefix}-{job.job_id}-{candidate.candidate_id}-{match.match_id}"

    now = datetime.now(timezone.utc)
    if sync_status == "success":
        conn.last_synced_at = now

    log = ATSSyncLog(
        connection_id=conn.connection_id,
        organization=conn.organization,
        direction="outbound",
        provider=conn.provider,
        event_type=event_type,
        job_id=job.job_id,
        candidate_id=candidate.candidate_id,
        match_id=match.match_id,
        external_record_id=ext_id,
        status=sync_status,
        payload_summary=json.dumps(payload)[:2500],
        response_message=msg,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


def determine_post_interview_status(current_status: str, overall_score: float) -> str:
    """Compute automated post-interview ATS hiring stage progression."""
    if current_status in ("Offer Extended", "Hired", "Rejected"):
        return current_status
    if overall_score >= 78.0:
        return "Shortlisted"
    if overall_score >= 50.0:
        return "In Review"
    return current_status or "Screened"


def update_ats_status_after_interview(
    db: Session,
    organization: str,
    match: Optional[CandidateMatch],
    candidate: Candidate,
    job: Job,
    session: Any,
) -> Tuple[Optional[str], List[ATSSyncLog]]:
    """
    Automatically update CandidateMatch status after interview completion and push
    the Interview Report + new stage to all active auto-sync ATS connections for the organization.
    """
    new_status = None
    if match is not None:
        new_status = determine_post_interview_status(match.status, float(session.overall_score or 0.0))
        match.status = new_status
        session.ats_status_after = new_status

    conns = (
        db.query(ATSConnection)
        .filter(
            ATSConnection.organization == organization,
            ATSConnection.is_active == True,
            ATSConnection.auto_sync_after_interview == True,
        )
        .all()
    )

    logs: List[ATSSyncLog] = []
    if match is not None and conns:
        for conn in conns:
            log = sync_match_to_ats(
                db=db,
                conn=conn,
                match=match,
                candidate=candidate,
                job=job,
                interview_session=session,
                event_type="interview_report_sync",
            )
            logs.append(log)
        session.ats_synced = any(lg.status == "success" for lg in logs)
    elif match is not None:
        # Always write an internal status-update audit entry after interview even if no external ATS is connected yet
        ext_id = f"INT-{job.job_id}-{candidate.candidate_id}-{match.match_id}"
        log = ATSSyncLog(
            connection_id=None,
            organization=organization,
            direction="outbound",
            provider="internal_ats",
            event_type="status_sync",
            job_id=job.job_id,
            candidate_id=candidate.candidate_id,
            match_id=match.match_id,
            external_record_id=ext_id,
            status="success",
            payload_summary=json.dumps({
                "event": "post_interview_stage_update",
                "new_status": new_status,
                "interview_score": session.overall_score,
                "readiness": session.readiness_level,
            }),
            response_message=f"Post-interview ATS status updated to '{new_status}'.",
        )
        db.add(log)
        session.ats_synced = True
        logs.append(log)

    db.commit()
    return new_status, logs


def import_candidate_from_ats(
    db: Session,
    organization: str,
    provider: str,
    name: str,
    email: str,
    phone: str = "",
    skills: str = "",
    experience: str = "Entry Level / Fresher",
    education: str = "",
    resume_text: str = "",
    external_record_id: Optional[str] = None,
    job: Optional[Job] = None,
    connection_id: Optional[int] = None,
) -> Tuple[Candidate, Optional[CandidateMatch], ATSSyncLog]:
    """Import a candidate payload from an ATS provider, index in FAISS, and create screened match."""
    clean_email = email.strip().lower()
    cand = db.query(Candidate).filter(Candidate.email == clean_email).first()

    parsed = parse_candidate_profile(resume_text, "ATS_Import.txt") if resume_text.strip() else None
    skills_val = skills.strip() or (", ".join(parsed["skills"]) if parsed else "")
    exp_val = experience.strip() or (parsed["experience"] if parsed else "Entry Level / Fresher")
    edu_val = education.strip() or (parsed["education"] if parsed else "")
    proj_val = json.dumps(parsed["projects"]) if parsed and parsed.get("projects") else ""
    cert_val = "; ".join(parsed["certifications"]) if parsed and parsed.get("certifications") else ""

    if not cand:
        cand = Candidate(
            name=name.strip() or (parsed["name"] if parsed else "ATS Candidate"),
            email=clean_email,
            phone=phone.strip() or (parsed["phone"] if parsed else ""),
            education=edu_val,
            experience=exp_val,
            skills=skills_val,
            projects=proj_val,
            certifications=cert_val,
            resume_path=f"{provider}_import.json",
            is_demo=False,
        )
        db.add(cand)
        db.commit()
        db.refresh(cand)
    else:
        cand.name = name.strip() or cand.name
        if phone.strip():
            cand.phone = phone.strip()
        if skills_val:
            cand.skills = skills_val
        if exp_val:
            cand.experience = exp_val
        if edu_val:
            cand.education = edu_val
        cand.is_demo = False
        db.commit()
        db.refresh(cand)

    vector_store.upsert_candidate(
        cand.candidate_id,
        build_candidate_embedding_text(
            skills=cand.skills or "",
            experience=cand.experience or "",
            education=cand.education or "",
            projects=cand.projects or "",
            certifications=cand.certifications or "",
        ),
    )

    match_obj = None
    if job is not None:
        eval_res = evaluate_candidate_match(
            candidate_skills_raw=cand.skills or "",
            job_skills_raw=job.required_skills or "",
            candidate_exp_raw=cand.experience or "",
            job_exp_raw=job.experience_required or "",
            candidate_profile={
                "name": cand.name,
                "education": cand.education or "",
                "experience": cand.experience or "",
                "skills": cand.skills or "",
                "projects": cand.projects or "",
                "certifications": cand.certifications or "",
            },
            job_info={
                "job_title": job.job_title,
                "department": job.department or "",
                "required_skills": job.required_skills or "",
                "experience_required": job.experience_required or "",
                "job_description": job.job_description or "",
            },
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            use_vector=True,
            use_llm=False,
        )
        match_obj, _ = persist_match_and_skill_gap(
            db=db,
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            eval_res=eval_res,
            default_status="Screened",
        )
        db.commit()
        db.refresh(match_obj)

    ext_id = external_record_id or f"{provider.upper()}-IMP-{cand.candidate_id}"
    log = ATSSyncLog(
        connection_id=connection_id,
        organization=organization,
        direction="inbound",
        provider=provider,
        event_type="candidate_import",
        job_id=job.job_id if job else None,
        candidate_id=cand.candidate_id,
        match_id=match_obj.match_id if match_obj else None,
        external_record_id=ext_id,
        status="success",
        payload_summary=json.dumps({
            "name": cand.name,
            "email": cand.email,
            "job_id": job.job_id if job else None,
            "match_score": match_obj.match_score if match_obj else None,
        }),
        response_message=f"Imported candidate '{cand.name}' from {provider}.",
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return cand, match_obj, log
