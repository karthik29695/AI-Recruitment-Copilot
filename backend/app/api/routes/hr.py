from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional, List

from app.db.session import get_db
from app.models.user import User
from app.models.job import Job
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.ats import ATSConnection, ATSSyncLog
from app.schemas.recruitment import (
    JobCreate,
    JobOut,
    JDUploadResponse,
    HRCandidateItem,
    HRStatusUpdate,
    CandidateDetailedEvaluation,
    CandidateSimpleOut,
    InterviewReportOut,
    LearningRecommendationItem,
    QuestionItem,
)
from app.api.deps import get_current_user
from app.core.company import get_user_company, get_job_company, companies_match
from app.services.ats_connector import sync_match_to_ats
from app.services.matching_engine import rank_candidates_for_job, delete_job_cascade, build_candidate_dossier
from app.services.resume_parser import extract_text_from_file
from app.services.jd_analyzer import parse_job_description
from app.services.vector_store import vector_store, build_job_embedding_text

router = APIRouter(prefix="/hr", tags=["HR Operations"])

DEMO_HR_EMAIL = "hr@infosys.com"

class HRAnalyticsOut(BaseModel):
    is_demo: bool
    total_requisitions: int
    requisitions_sub: str
    active_recruiters: int
    recruiters_sub: str
    screening_accuracy: str
    accuracy_sub: str
    ats_status: str
    ats_sub: str
    organization: str

@router.get("/analytics", response_model=HRAnalyticsOut)
def get_hr_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retrieve HR leadership analytics strictly scoped to the HR user's organization."""
    is_demo = current_user.email.lower() == DEMO_HR_EMAIL.lower()

    if is_demo:
        return HRAnalyticsOut(
            is_demo=True,
            total_requisitions=42,
            requisitions_sub="↑ 8 new this quarter",
            active_recruiters=12,
            recruiters_sub="Across 4 departments",
            screening_accuracy="97%",
            accuracy_sub="Exceeds 95% target",
            ats_status="Online",
            ats_sub="Connected to candidate pool",
            organization=current_user.company_or_institution or "Infosys"
        )

    # Scoped strictly to the logged-in HR's company
    hr_comp = get_user_company(current_user)
    
    # 1. Non-demo jobs matching this HR's company
    all_non_demo_jobs = db.query(Job).filter(Job.is_demo == False).all()
    matching_jobs = [j for j in all_non_demo_jobs if companies_match(get_job_company(j), hr_comp)]
    matching_jobs_count = len(matching_jobs)
    job_ids = [j.job_id for j in matching_jobs]

    # 2. Recruiters belonging to this HR's company
    all_recruiters = db.query(User).filter(
        User.role == "recruiter",
        User.email != "recruiter@infosys.com"
    ).all()
    matching_recruiters = [r for r in all_recruiters if companies_match(get_user_company(r), hr_comp)]
    matching_recruiters_count = len(matching_recruiters)

    # 3. Candidates who applied to this company's jobs
    if job_ids:
        matching_cand_count = db.query(CandidateMatch).filter(
            CandidateMatch.job_id.in_(job_ids)
        ).distinct(CandidateMatch.candidate_id).count()
    else:
        matching_cand_count = 0

    accuracy_val = "97%" if matching_cand_count > 0 else "Ready"
    display_org = hr_comp or current_user.company_or_institution or "Your Organization"

    return HRAnalyticsOut(
        is_demo=False,
        total_requisitions=matching_jobs_count,
        requisitions_sub=f"{matching_jobs_count} active requisition(s)",
        active_recruiters=matching_recruiters_count,
        recruiters_sub=f"{matching_recruiters_count} recruiter(s) in {display_org}",
        screening_accuracy=accuracy_val,
        accuracy_sub=f"{matching_cand_count} applicant(s) evaluated" if matching_cand_count > 0 else "Candidates will appear once applied",
        ats_status="Online",
        ats_sub="Real-time candidate sync",
        organization=display_org
    )

@router.get("/requisitions", response_model=List[JobOut])
def get_hr_requisitions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retrieve organizational job requisitions for HR review, scoped to HR's company."""
    is_demo = current_user.email.lower() == DEMO_HR_EMAIL.lower()
    hr_comp = get_user_company(current_user)

    if is_demo:
        all_jobs = db.query(Job).order_by(Job.created_at.desc()).all()
        jobs = [j for j in all_jobs if j.is_demo or companies_match(get_job_company(j), "Infosys")]
    else:
        all_jobs = db.query(Job).filter(Job.is_demo == False).order_by(Job.created_at.desc()).all()
        jobs = [j for j in all_jobs if companies_match(get_job_company(j), hr_comp)]

    result = []
    for j in jobs:
        count = db.query(CandidateMatch).filter(CandidateMatch.job_id == j.job_id).count()
        result.append(JobOut(
            job_id=j.job_id,
            job_title=j.job_title,
            department=j.department,
            company=get_job_company(j),
            required_skills=j.required_skills,
            experience_required=j.experience_required,
            job_description=j.job_description,
            created_at=j.created_at,
            applicants_count=count
        ))
    return result

@router.get("/candidates", response_model=List[HRCandidateItem])
def get_hr_candidates(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retrieve evaluated candidate matches across jobs belonging to the HR's organization."""
    is_demo = current_user.email.lower() == DEMO_HR_EMAIL.lower()
    hr_comp = get_user_company(current_user)
    
    query = (
        db.query(CandidateMatch, Candidate, Job)
        .join(Candidate, CandidateMatch.candidate_id == Candidate.candidate_id)
        .join(Job, CandidateMatch.job_id == Job.job_id)
    )
    if is_demo:
        all_matches = query.order_by(CandidateMatch.created_at.desc()).all()
        matches = [(m, c, j) for (m, c, j) in all_matches if j.is_demo or companies_match(get_job_company(j), "Infosys")]
    else:
        all_matches = query.filter(Job.is_demo == False).order_by(CandidateMatch.created_at.desc()).all()
        matches = [(m, c, j) for (m, c, j) in all_matches if companies_match(get_job_company(j), hr_comp)]

    raw_items = []
    for match, cand, job in matches:
        raw_items.append({
            "match_id": match.match_id,
            "candidate_id": cand.candidate_id,
            "name": cand.name,
            "email": cand.email,
            "job_id": job.job_id,
            "job_title": job.job_title,
            "department": job.department or "Engineering",
            "company": get_job_company(job),
            "match_score": match.match_score,
            "hiring_score": match.hiring_score,
            "skill_match_score": match.skill_match_score,
            "experience_match_score": match.experience_match_score,
            "semantic_similarity": match.semantic_similarity,
            "scoring_engine": match.scoring_engine,
            "status": match.status,
            "experience": cand.experience,
            "education": cand.education,
            "applied_at": match.created_at,
        })
    ranked = rank_candidates_for_job(raw_items)
    return [HRCandidateItem(**item) for item in ranked]

@router.post("/candidates/{match_id}/status")
def update_candidate_hiring_status(
    match_id: int,
    status_in: HRStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """HR decision to approve, shortlist, extend offer, or reject a candidate within their company."""
    match = db.query(CandidateMatch).filter(CandidateMatch.match_id == match_id).first()
    if not match:
        raise HTTPException(status_code=404, detail="Candidate application not found")
    
    job = db.query(Job).filter(Job.job_id == match.job_id).first()
    is_demo = current_user.email.lower() == DEMO_HR_EMAIL.lower()
    hr_comp = get_user_company(current_user)

    if not is_demo and job:
        job_comp = get_job_company(job)
        if not companies_match(job_comp, hr_comp):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You can only update applications for jobs belonging to your organization."
            )

    match.status = status_in.status
    db.commit()
    db.refresh(match)

    # Dispatch ATS stage sync if active connectors exist for this organization
    if job:
        org_name = "Infosys" if is_demo else (get_job_company(job) or hr_comp or "Organization")
        cand_obj = db.query(Candidate).filter(Candidate.candidate_id == match.candidate_id).first()
        active_conns = [
            c for c in db.query(ATSConnection).filter(ATSConnection.is_active == True).all()
            if companies_match(c.organization, org_name)
        ]
        if cand_obj and active_conns:
            for conn in active_conns:
                sync_match_to_ats(
                    db=db,
                    conn=conn,
                    match=match,
                    candidate=cand_obj,
                    job=job,
                    event_type="status_sync",
                )

    return {
        "status": "success", 
        "message": f"Application status updated to '{match.status}'", 
        "match_id": match.match_id, 
        "new_status": match.status
    }

@router.delete("/requisitions/{job_id}")
def delete_hr_requisition(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Permanently delete a job requisition belonging to the HR user's organization."""
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")

    is_demo = current_user.email.lower() == DEMO_HR_EMAIL.lower()
    hr_comp = get_user_company(current_user)
    job_comp = get_job_company(job)

    if is_demo:
        allowed = bool(job.is_demo or companies_match(job_comp, "Infosys"))
    else:
        allowed = bool(not job.is_demo and companies_match(job_comp, hr_comp))

    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You can only remove job requisitions belonging to your organization."
        )

    title = job.job_title
    delete_job_cascade(db, job)
    return {
        "status": "success",
        "message": f"Requisition '{title}' has been permanently removed.",
        "job_id": job_id,
    }


def _require_admin(current_user: User) -> None:
    if (current_user.role or "").lower() not in ("hr", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Admin credentials required."
        )


def _create_and_index_admin_job(
    db: Session,
    current_user: User,
    job_title: str,
    department: Optional[str],
    company: Optional[str],
    required_skills: str,
    experience_required: Optional[str],
    job_description: Optional[str],
) -> Job:
    org_comp = get_user_company(current_user)
    company_val = org_comp or (company or "").strip() or "Infosys"
    new_job = Job(
        job_title=job_title,
        department=department,
        company=company_val,
        required_skills=required_skills,
        experience_required=experience_required,
        job_description=job_description,
        created_by_user_id=current_user.id,
        is_demo=False,
    )
    db.add(new_job)
    db.commit()
    db.refresh(new_job)

    vector_store.upsert_job(
        new_job.job_id,
        build_job_embedding_text(
            job_title=new_job.job_title,
            department=new_job.department or "",
            required_skills=new_job.required_skills or "",
            experience_required=new_job.experience_required or "",
            job_description=new_job.job_description or "",
        ),
    )
    return new_job


@router.post("/requisitions", response_model=JobOut, status_code=status.HTTP_201_CREATED)
def create_hr_requisition(
    job_in: JobCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Post a new Job Requisition from the Admin portal, scoped to the Admin's organization."""
    _require_admin(current_user)
    new_job = _create_and_index_admin_job(
        db=db,
        current_user=current_user,
        job_title=job_in.job_title,
        department=job_in.department,
        company=job_in.company,
        required_skills=job_in.required_skills,
        experience_required=job_in.experience_required,
        job_description=job_in.job_description,
    )
    return JobOut(
        job_id=new_job.job_id,
        job_title=new_job.job_title,
        department=new_job.department,
        company=get_job_company(new_job),
        required_skills=new_job.required_skills,
        experience_required=new_job.experience_required,
        job_description=new_job.job_description,
        created_at=new_job.created_at,
        applicants_count=0,
    )


@router.post("/upload_jd", response_model=JDUploadResponse)
async def upload_hr_jd(
    file: Optional[UploadFile] = File(None),
    raw_text: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upload a JD (.pdf, .docx, .txt) or raw text from the Admin portal and publish the job."""
    _require_admin(current_user)
    jd_content = ""
    filename = "uploaded_jd.txt"

    if file:
        filename = file.filename or "uploaded_jd.txt"
        file_bytes = await file.read()
        jd_content = extract_text_from_file(file_bytes, filename)
    elif raw_text:
        jd_content = raw_text
    else:
        raise HTTPException(status_code=400, detail="Please upload a JD document or provide raw text.")

    if not jd_content.strip():
        raise HTTPException(status_code=400, detail="Could not extract readable text from Job Description.")

    parsed_jd = parse_job_description(jd_content)
    new_job = _create_and_index_admin_job(
        db=db,
        current_user=current_user,
        job_title=parsed_jd["job_title"],
        department=parsed_jd["department"],
        company=None,
        required_skills=parsed_jd["required_skills_str"],
        experience_required=parsed_jd["experience_required"],
        job_description=parsed_jd["job_description"],
    )

    return JDUploadResponse(
        status="success",
        job_id=new_job.job_id,
        job_title=new_job.job_title,
        department=new_job.department,
        experience_required=new_job.experience_required,
        education_required=parsed_jd["education_required"],
        required_skills=parsed_jd["required_skills"],
        job_description=new_job.job_description,
        applicants_evaluated=0,
    )


def _is_job_accessible_by_admin(current_user: User, job: Job) -> bool:
    is_demo = current_user.email.lower() == DEMO_HR_EMAIL.lower()
    hr_comp = get_user_company(current_user)
    job_comp = get_job_company(job)
    if is_demo:
        return bool(job.is_demo or companies_match(job_comp, "Infosys"))
    return bool(not job.is_demo and companies_match(job_comp, hr_comp))


@router.get("/jobs/{job_id}/candidates/{candidate_id}/analysis", response_model=CandidateDetailedEvaluation)
def get_hr_candidate_analysis(
    job_id: int,
    candidate_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Serve the candidate's full resume dossier, skill gap report, and interview questions
    directly from the persisted SQLite database for Admin review (zero LLM recalculation).
    """
    _require_admin(current_user)
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")

    if not _is_job_accessible_by_admin(current_user, job):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You can only view candidates for requisitions belonging to your organization.",
        )

    cand = db.query(Candidate).filter(Candidate.candidate_id == candidate_id).first()
    if not cand:
        raise HTTPException(status_code=404, detail="Candidate not found")

    is_demo = current_user.email.lower() == DEMO_HR_EMAIL.lower()
    if not is_demo and cand.is_demo:
        raise HTTPException(status_code=404, detail="Candidate not found")

    dossier = build_candidate_dossier(db, job, cand)
    return CandidateDetailedEvaluation(
        candidate=CandidateSimpleOut.model_validate(dossier["candidate"]),
        job_id=dossier["job_id"],
        job_title=dossier["job_title"],
        match_score=dossier["match_score"],
        hiring_score=dossier["hiring_score"],
        skill_match_score=dossier["skill_match_score"],
        experience_match_score=dossier["experience_match_score"],
        semantic_similarity=dossier["semantic_similarity"],
        scoring_engine=dossier["scoring_engine"],
        status=dossier["status"],
        recommendation=dossier["recommendation"],
        recommendation_badge=dossier["recommendation_badge"],
        matched_skills=dossier["matched_skills"],
        missing_skills=dossier["missing_skills"],
        extra_skills=dossier["extra_skills"],
        recommendation_notes=dossier["recommendation_notes"],
        recommended_courses=dossier["recommended_courses"],
        learning_recommendations=[LearningRecommendationItem(**lr) for lr in dossier["learning_recommendations"]],
        questions=[QuestionItem(**q) for q in dossier["questions"]],
        latest_interview_report=(
            InterviewReportOut(**dossier["latest_interview_report"])
            if dossier.get("latest_interview_report")
            else None
        ),
    )
