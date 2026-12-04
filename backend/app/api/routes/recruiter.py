from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form
from sqlalchemy.orm import Session
from typing import List, Optional
import os
import json

from app.db.session import get_db
from app.models.job import Job
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.skill_gap import SkillGapReport
from app.models.interview_question import InterviewQuestion
from app.models.user import User
from app.schemas.recruitment import (
    JobCreate,
    JobOut,
    CandidateMatchItem,
    CandidateDetailedEvaluation,
    CandidateSimpleOut,
    QuestionItem,
    ResumeUploadResponse,
    JDUploadResponse,
    LearningRecommendationItem,
    SkillGapReportOut,
    BatchEvaluationResponse,
)
from app.services.matching_engine import (
    evaluate_candidate_match,
    parse_skills,
    rank_candidates_for_job,
    persist_match_and_skill_gap,
    delete_job_cascade,
    _score_to_recommendation,
)
from app.services.vector_store import (
    vector_store,
    build_job_embedding_text,
    build_candidate_embedding_text,
)
from app.services.question_engine import generate_interview_questions_for_role
from app.services.resume_parser import extract_text_from_file
from app.services.candidate_profiler import parse_candidate_profile
from app.services.jd_analyzer import parse_job_description
from app.api.deps import get_current_user, get_current_user_optional
from app.core.company import get_job_company, get_user_company

router = APIRouter(prefix="/recruiter", tags=["Recruiter Operations"])

DEMO_RECRUITER_EMAIL = "recruiter@infosys.com"

def is_demo_recruiter(user: Optional[User]) -> bool:
    """Check if current requester is the seeded demo recruiter or unauthenticated test client."""
    if not isinstance(user, User):
        return True
    return user.email.lower() == DEMO_RECRUITER_EMAIL.lower()

@router.get("/jobs", response_model=List[JobOut])
def get_jobs(
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    """List posted jobs with applicant metrics scoped by account."""
    user = current_user if isinstance(current_user, User) else None
    if is_demo_recruiter(user):
        # Demo recruiter sees pre-seeded demo jobs and any jobs created by them
        if user:
            jobs = db.query(Job).filter(
                (Job.is_demo == True) | (Job.created_by_user_id == user.id)
            ).order_by(Job.created_at.desc()).all()
        else:
            jobs = db.query(Job).filter(Job.is_demo == True).order_by(Job.created_at.desc()).all()
    else:
        # Non-demo recruiters strictly see only jobs they created (zero mock data)
        jobs = db.query(Job).filter(
            Job.created_by_user_id == user.id,
            Job.is_demo == False
        ).order_by(Job.created_at.desc()).all()

    result = []
    for job in jobs:
        if is_demo_recruiter(user):
            count = db.query(CandidateMatch).filter(CandidateMatch.job_id == job.job_id).count()
        else:
            # Count only non-demo candidates for non-demo recruiter
            count = (
                db.query(CandidateMatch)
                .join(Candidate, CandidateMatch.candidate_id == Candidate.candidate_id)
                .filter(
                    CandidateMatch.job_id == job.job_id,
                    Candidate.is_demo == False
                )
                .count()
            )
        job_dict = {
            "job_id": job.job_id,
            "job_title": job.job_title,
            "department": job.department,
            "company": get_job_company(job),
            "required_skills": job.required_skills,
            "experience_required": job.experience_required,
            "job_description": job.job_description,
            "created_at": job.created_at,
            "applicants_count": count
        }
        result.append(JobOut(**job_dict))
    return result

def _candidate_to_profile_dict(cand: Candidate) -> dict:
    return {
        "name": cand.name,
        "education": cand.education or "",
        "experience": cand.experience or "",
        "skills": cand.skills or "",
        "projects": cand.projects or "",
        "certifications": cand.certifications or "",
    }

def _job_to_info_dict(job: Job) -> dict:
    return {
        "job_title": job.job_title,
        "department": job.department or "",
        "required_skills": job.required_skills or "",
        "experience_required": job.experience_required or "",
        "job_description": job.job_description or "",
    }

def _safe_json_loads(data, default=None):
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

@router.post("/jobs", response_model=JobOut, status_code=status.HTTP_201_CREATED)
def post_job(
    job_in: JobCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    """Upload or post a new Job Description. Indexes JD in FAISS and publishes to candidate portal."""
    user = current_user if isinstance(current_user, User) else None
    company_val = (job_in.company or "").strip() or get_user_company(user) or "Infosys"
    new_job = Job(
        job_title=job_in.job_title,
        department=job_in.department,
        company=company_val,
        required_skills=job_in.required_skills,
        experience_required=job_in.experience_required,
        job_description=job_in.job_description,
        created_by_user_id=user.id if user else None,
        is_demo=False
    )
    db.add(new_job)
    db.commit()
    db.refresh(new_job)

    # Index Job Description embedding in FAISS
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

    return JobOut(
        job_id=new_job.job_id,
        job_title=new_job.job_title,
        department=new_job.department,
        company=get_job_company(new_job),
        required_skills=new_job.required_skills,
        experience_required=new_job.experience_required,
        job_description=new_job.job_description,
        created_at=new_job.created_at,
        applicants_count=0
    )

@router.delete("/jobs/{job_id}")
def delete_job(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    """Permanently delete a posted job requisition and all dependent candidate matches, skill gaps, questions, and FAISS embedding."""
    user = current_user if isinstance(current_user, User) else None
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job requisition not found")

    if not is_demo_recruiter(user):
        if job.is_demo or job.created_by_user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You can only remove job requisitions that you posted."
            )
    elif user and not (job.is_demo or job.created_by_user_id == user.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You cannot delete another organization's requisition."
        )

    title = job.job_title
    delete_job_cascade(db, job)
    return {
        "status": "success",
        "message": f"Job requisition '{title}' has been permanently removed.",
        "job_id": job_id,
    }

@router.get("/jobs/{job_id}/candidates", response_model=List[CandidateMatchItem])
def get_job_candidates(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    """Get candidate rankings for a specific job, sorted by hiring/compatibility score descending."""
    user = current_user if isinstance(current_user, User) else None
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if not is_demo_recruiter(user):
        if job.created_by_user_id != user.id or job.is_demo:
            raise HTTPException(status_code=404, detail="Job not found or access restricted")

    query = (
        db.query(CandidateMatch, Candidate)
        .join(Candidate, CandidateMatch.candidate_id == Candidate.candidate_id)
        .filter(CandidateMatch.job_id == job_id)
    )

    if not is_demo_recruiter(user):
        # Exclude mock demo candidates for non-demo recruiters
        query = query.filter(
            Candidate.is_demo == False,
            (Candidate.uploaded_by_user_id == user.id) | (Candidate.user_id.isnot(None))
        )

    matches = query.all()

    raw_items = []
    job_dict = _job_to_info_dict(job)
    llm_engines = {"azure_openai+faiss", "google_gemini+faiss"}
    dirty = False
    for match, cand in matches:
        eval_res = evaluate_candidate_match(
            candidate_skills_raw=cand.skills,
            job_skills_raw=job.required_skills,
            candidate_exp_raw=cand.experience,
            job_exp_raw=job.experience_required,
            candidate_profile=_candidate_to_profile_dict(cand),
            job_info=job_dict,
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            use_vector=True,
            use_llm=False,
        )
        cand_skills = parse_skills(cand.skills)
        has_llm_cache = (match.scoring_engine or "") in llm_engines
        if has_llm_cache:
            eff_hiring = match.hiring_score if match.hiring_score is not None else eval_res["hiring_score"]
            eff_match = match.match_score if match.match_score is not None else eval_res["match_score"]
            eff_skill = match.skill_match_score if match.skill_match_score is not None else eval_res["skill_match_score"]
            eff_exp = match.experience_match_score if match.experience_match_score is not None else eval_res["experience_match_score"]
            eff_sem = match.semantic_similarity if match.semantic_similarity is not None else eval_res["semantic_similarity"]
            eff_engine = match.scoring_engine
        else:
            # Keep stored scores strictly synchronized with current local FAISS+Ontology evaluation
            eff_hiring = eval_res["hiring_score"]
            eff_match = eval_res["match_score"]
            eff_skill = eval_res["skill_match_score"]
            eff_exp = eval_res["experience_match_score"]
            eff_sem = eval_res["semantic_similarity"]
            eff_engine = eval_res["scoring_engine"]
            if (
                match.match_score != eff_match
                or match.hiring_score != eff_hiring
                or match.skill_match_score != eff_skill
                or match.experience_match_score != eff_exp
                or match.semantic_similarity != eff_sem
                or match.scoring_engine != eff_engine
            ):
                match.match_score = eff_match
                match.hiring_score = eff_hiring
                match.skill_match_score = eff_skill
                match.experience_match_score = eff_exp
                match.semantic_similarity = eff_sem
                match.scoring_engine = eff_engine
                dirty = True

        raw_items.append({
            "candidate_id": cand.candidate_id,
            "name": cand.name,
            "email": cand.email,
            "experience": cand.experience,
            "education": cand.education,
            "resume_path": cand.resume_path,
            "key_skills": cand_skills[:5],
            "match_score": eff_match,
            "hiring_score": eff_hiring,
            "skill_match_score": eff_skill,
            "experience_match_score": eff_exp,
            "semantic_similarity": eff_sem,
            "scoring_engine": eff_engine,
            "status": match.status,
            "recommendation": eval_res["recommendation"],
            "recommendation_badge": eval_res["recommendation_badge"],
        })

    if dirty:
        db.commit()

    ranked = rank_candidates_for_job(raw_items)
    return [CandidateMatchItem(**item) for item in ranked]

@router.get("/jobs/{job_id}/candidates/{candidate_id}/analysis", response_model=CandidateDetailedEvaluation)
def get_candidate_analysis(
    job_id: int,
    candidate_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    """
    Get in-depth analysis of a candidate against a job:
    - Full resume/profile details
    - Match score, Skill Match %, Experience Match %, FAISS Semantic Similarity & Hiring score
    - Matched skills & Missing skills (Skill Gap Analysis, guaranteed persisted)
    - Structured learning recommendations
    - Role-specific interview questions
    """
    user = current_user if isinstance(current_user, User) else None
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if not is_demo_recruiter(user):
        if job.created_by_user_id != user.id or job.is_demo:
            raise HTTPException(status_code=404, detail="Job not found or access restricted")

    cand = db.query(Candidate).filter(Candidate.candidate_id == candidate_id).first()
    if not cand:
        raise HTTPException(status_code=404, detail="Candidate not found")

    if not is_demo_recruiter(user) and cand.is_demo:
        raise HTTPException(status_code=404, detail="Candidate not found or access restricted")

    match = db.query(CandidateMatch).filter(
        CandidateMatch.job_id == job_id,
        CandidateMatch.candidate_id == candidate_id
    ).first()
    gap = db.query(SkillGapReport).filter(
        SkillGapReport.job_id == job_id,
        SkillGapReport.candidate_id == candidate_id
    ).first()

    # Serve saved DB dossier & skill gap directly without burning LLM tokens on page reload.
    # Gemini/Azure LLM runs only on candidate apply, explicit AI Re-Rank, or JD upload.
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
        eval_res = evaluate_candidate_match(
            candidate_skills_raw=cand.skills,
            job_skills_raw=job.required_skills,
            candidate_exp_raw=cand.experience,
            job_exp_raw=job.experience_required,
            candidate_profile=_candidate_to_profile_dict(cand),
            job_info=_job_to_info_dict(job),
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            use_vector=True,
            use_llm=False,
        )

        # Only persist/update CandidateMatch & SkillGapReport when candidate already applied/matched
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

    # Fetch existing interview questions; only generate & persist if candidate has applied/matched
    saved_questions = db.query(InterviewQuestion).filter(
        InterviewQuestion.job_id == job_id,
        InterviewQuestion.candidate_id == candidate_id
    ).all()

    if not saved_questions and match:
        job_skills = parse_skills(job.required_skills)
        generated = generate_interview_questions_for_role(
            job_title=job.job_title,
            required_skills=job_skills,
            missing_skills=eval_res["missing_skills"]
        )
        for q in generated:
            iq = InterviewQuestion(
                job_id=job.job_id,
                candidate_id=cand.candidate_id,
                question_text=q["question_text"],
                difficulty_level=q["difficulty_level"],
                category=q["category"],
                response_time=q["response_time"]
            )
            db.add(iq)
        db.commit()
        saved_questions = db.query(InterviewQuestion).filter(
            InterviewQuestion.job_id == job_id,
            InterviewQuestion.candidate_id == candidate_id
        ).all()

    question_items = [
        QuestionItem(
            question_text=q.question_text,
            difficulty_level=q.difficulty_level,
            category=q.category,
            response_time=q.response_time
        )
        for q in saved_questions
    ]

    learning_recs = [
        LearningRecommendationItem(**lr)
        for lr in (eval_res.get("learning_recommendations") or [])
        if isinstance(lr, dict)
    ]

    return CandidateDetailedEvaluation(
        candidate=CandidateSimpleOut.model_validate(cand),
        job_id=job.job_id,
        job_title=job.job_title,
        match_score=match.match_score if match else eval_res["match_score"],
        hiring_score=match.hiring_score if match else eval_res["hiring_score"],
        skill_match_score=match.skill_match_score if (match and match.skill_match_score is not None) else eval_res.get("skill_match_score"),
        experience_match_score=match.experience_match_score if (match and match.experience_match_score is not None) else eval_res.get("experience_match_score"),
        semantic_similarity=match.semantic_similarity if (match and match.semantic_similarity is not None) else eval_res.get("semantic_similarity"),
        scoring_engine=(match.scoring_engine if match else None) or eval_res.get("scoring_engine"),
        status=match.status if match else "Not Applied",
        recommendation=eval_res["recommendation"],
        recommendation_badge=eval_res["recommendation_badge"],
        matched_skills=eval_res["matched_skills"],
        missing_skills=eval_res["missing_skills"],
        extra_skills=eval_res["extra_skills"],
        recommendation_notes=eval_res["recommendation_notes"],
        recommended_courses=eval_res["recommended_courses"],
        learning_recommendations=learning_recs,
        questions=question_items
    )

@router.post("/jobs/{job_id}/evaluate", response_model=BatchEvaluationResponse)
def evaluate_and_rank_job_candidates(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    """
    Milestone 2 Endpoint: Run hybrid FAISS (all-MiniLM-L6-v2) + LLM matching,
    ranking, and 100% Skill Gap Report generation for all candidates associated with a job.
    """
    user = current_user if isinstance(current_user, User) else None
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if not is_demo_recruiter(user):
        if job.created_by_user_id != user.id or job.is_demo:
            raise HTTPException(status_code=404, detail="Job not found or access restricted")

    matches = (
        db.query(CandidateMatch, Candidate)
        .join(Candidate, CandidateMatch.candidate_id == Candidate.candidate_id)
        .filter(CandidateMatch.job_id == job_id)
        .all()
    )
    if not is_demo_recruiter(user):
        matches = [(m, c) for m, c in matches if not c.is_demo]

    job_dict = _job_to_info_dict(job)
    raw_items = []
    engine_used = "faiss_semantic+ontology"
    gap_count = 0

    for match, cand in matches:
        eval_res = evaluate_candidate_match(
            candidate_skills_raw=cand.skills,
            job_skills_raw=job.required_skills,
            candidate_exp_raw=cand.experience,
            job_exp_raw=job.experience_required,
            candidate_profile=_candidate_to_profile_dict(cand),
            job_info=job_dict,
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            use_vector=True,
            use_llm=True,
            bypass_llm_cache=True,
        )
        engine_used = eval_res.get("scoring_engine", engine_used)
        updated_match, gap = persist_match_and_skill_gap(
            db=db,
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            eval_res=eval_res,
            default_status=match.status,
        )
        if gap:
            gap_count += 1
        cand_skills = parse_skills(cand.skills)
        raw_items.append({
            "candidate_id": cand.candidate_id,
            "name": cand.name,
            "email": cand.email,
            "experience": cand.experience,
            "education": cand.education,
            "resume_path": cand.resume_path,
            "key_skills": cand_skills[:5],
            "match_score": updated_match.match_score,
            "hiring_score": updated_match.hiring_score,
            "skill_match_score": updated_match.skill_match_score,
            "experience_match_score": updated_match.experience_match_score,
            "semantic_similarity": updated_match.semantic_similarity,
            "scoring_engine": updated_match.scoring_engine,
            "status": updated_match.status,
            "recommendation": eval_res["recommendation"],
            "recommendation_badge": eval_res["recommendation_badge"],
        })

    db.commit()
    ranked = rank_candidates_for_job(raw_items)
    return BatchEvaluationResponse(
        status="success",
        job_id=job.job_id,
        job_title=job.job_title,
        candidates_evaluated=len(ranked),
        skill_gap_reports_generated=gap_count,
        scoring_engine=engine_used,
        ranked_candidates=[CandidateMatchItem(**item) for item in ranked],
    )

@router.get("/jobs/{job_id}/candidates/{candidate_id}/skill-gap", response_model=SkillGapReportOut)
def get_candidate_skill_gap_report(
    job_id: int,
    candidate_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    """Retrieve (or compute & persist) the Milestone 2 Skill Gap & Learning Recommendations report."""
    user = current_user if isinstance(current_user, User) else None
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if not is_demo_recruiter(user) and (job.created_by_user_id != user.id or job.is_demo):
        raise HTTPException(status_code=404, detail="Job not found or access restricted")

    cand = db.query(Candidate).filter(Candidate.candidate_id == candidate_id).first()
    if not cand or (not is_demo_recruiter(user) and cand.is_demo):
        raise HTTPException(status_code=404, detail="Candidate not found")

    match = db.query(CandidateMatch).filter(
        CandidateMatch.job_id == job_id,
        CandidateMatch.candidate_id == candidate_id
    ).first()
    gap = db.query(SkillGapReport).filter(
        SkillGapReport.job_id == job_id,
        SkillGapReport.candidate_id == candidate_id
    ).first()

    if not match:
        eval_res = evaluate_candidate_match(
            candidate_skills_raw=cand.skills,
            job_skills_raw=job.required_skills,
            candidate_exp_raw=cand.experience,
            job_exp_raw=job.experience_required,
            candidate_profile=_candidate_to_profile_dict(cand),
            job_info=_job_to_info_dict(job),
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            use_vector=True,
            use_llm=False,
        )
        learning_items = [
            LearningRecommendationItem(**lr)
            for lr in (eval_res.get("learning_recommendations") or [])
            if isinstance(lr, dict)
        ]
        return SkillGapReportOut(
            candidate_id=cand.candidate_id,
            candidate_name=cand.name,
            job_id=job.job_id,
            job_title=job.job_title,
            match_score=eval_res["match_score"],
            hiring_score=eval_res["hiring_score"],
            skill_match_score=eval_res.get("skill_match_score"),
            experience_match_score=eval_res.get("experience_match_score"),
            semantic_similarity=eval_res.get("semantic_similarity"),
            scoring_engine=eval_res.get("scoring_engine"),
            matched_skills=eval_res["matched_skills"],
            missing_skills=eval_res["missing_skills"],
            recommended_courses=eval_res["recommended_courses"],
            learning_recommendations=learning_items,
            recommendation_notes=eval_res.get("recommendation_notes", ""),
            generated_at=None,
        )

    if not gap or not gap.learning_plan:
        eval_res = evaluate_candidate_match(
            candidate_skills_raw=cand.skills,
            job_skills_raw=job.required_skills,
            candidate_exp_raw=cand.experience,
            job_exp_raw=job.experience_required,
            candidate_profile=_candidate_to_profile_dict(cand),
            job_info=_job_to_info_dict(job),
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            use_vector=True,
            use_llm=False,
        )
        match, gap = persist_match_and_skill_gap(
            db=db,
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            eval_res=eval_res,
            default_status=match.status,
        )
        db.commit()
        db.refresh(match)
        db.refresh(gap)

    learning_plan_raw = _safe_json_loads(gap.learning_plan, [])
    learning_items = [
        LearningRecommendationItem(**lr)
        for lr in learning_plan_raw
        if isinstance(lr, dict)
    ]

    return SkillGapReportOut(
        candidate_id=cand.candidate_id,
        candidate_name=cand.name,
        job_id=job.job_id,
        job_title=job.job_title,
        match_score=match.match_score,
        hiring_score=match.hiring_score,
        skill_match_score=match.skill_match_score,
        experience_match_score=match.experience_match_score,
        semantic_similarity=match.semantic_similarity,
        scoring_engine=match.scoring_engine,
        matched_skills=_safe_json_loads(gap.matched_skills, []),
        missing_skills=_safe_json_loads(gap.missing_skills, []),
        recommended_courses=_safe_json_loads(gap.recommended_courses, []),
        learning_recommendations=learning_items,
        recommendation_notes=gap.recommendation_notes or match.evaluation_summary or "",
        generated_at=gap.generated_at,
    )

@router.post("/jobs/{job_id}/candidates/{candidate_id}/generate-questions", response_model=List[QuestionItem])
def regenerate_candidate_questions(
    job_id: int,
    candidate_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    """Regenerate customized interview questions tailored to the candidate and job."""
    user = current_user if isinstance(current_user, User) else None
    job = db.query(Job).filter(Job.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if not is_demo_recruiter(user):
        if job.created_by_user_id != user.id or job.is_demo:
            raise HTTPException(status_code=404, detail="Job not found or access restricted")

    cand = db.query(Candidate).filter(Candidate.candidate_id == candidate_id).first()
    if not cand:
        raise HTTPException(status_code=404, detail="Candidate not found")

    if not is_demo_recruiter(user) and cand.is_demo:
        raise HTTPException(status_code=404, detail="Candidate not found or access restricted")

    eval_res = evaluate_candidate_match(
        candidate_skills_raw=cand.skills,
        job_skills_raw=job.required_skills,
        candidate_exp_raw=cand.experience,
        job_exp_raw=job.experience_required,
        use_llm=False,
    )

    # Delete previous questions for this candidate
    db.query(InterviewQuestion).filter(
        InterviewQuestion.job_id == job_id,
        InterviewQuestion.candidate_id == candidate_id
    ).delete()

    job_skills = parse_skills(job.required_skills)
    generated = generate_interview_questions_for_role(
        job_title=job.job_title,
        required_skills=job_skills,
        missing_skills=eval_res["missing_skills"]
    )

    new_questions = []
    for q in generated:
        iq = InterviewQuestion(
            job_id=job.job_id,
            candidate_id=cand.candidate_id,
            question_text=q["question_text"],
            difficulty_level=q["difficulty_level"],
            category=q["category"],
            response_time=q["response_time"]
        )
        db.add(iq)
        new_questions.append(QuestionItem(
            question_text=q["question_text"],
            difficulty_level=q["difficulty_level"],
            category=q["category"],
            response_time=q["response_time"]
        ))
    db.commit()

    return new_questions


@router.post("/upload_resume", response_model=ResumeUploadResponse)
async def upload_resume(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    """
    Ingest a candidate resume (PDF or DOCX), extract text, parse structured candidate profile,
    and persist into the candidate database.
    """
    user = current_user if isinstance(current_user, User) else None
    filename = file.filename or "resume.pdf"
    ext = os.path.splitext(filename)[1].lower()
    if ext not in [".pdf", ".docx", ".doc", ".txt"]:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Please upload a PDF or DOCX resume."
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="The uploaded resume file is empty.")

    # Save to uploads storage
    upload_dir = os.path.abspath(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "uploads", "resumes"))
    os.makedirs(upload_dir, exist_ok=True)
    saved_path = os.path.join(upload_dir, filename)
    with open(saved_path, "wb") as f:
        f.write(content)

    # 1. Text extraction using pdfplumber / python-docx
    raw_text = extract_text_from_file(content, filename)
    if not raw_text.strip():
        raise HTTPException(status_code=400, detail="Could not extract readable text from the uploaded document.")

    # 2. Extract structured candidate profile
    profile = parse_candidate_profile(raw_text, filename)

    proj_str = json.dumps(profile["projects"]) if profile.get("projects") else ""
    cert_str = "; ".join(profile["certifications"]) if profile.get("certifications") else ""

    # 3. Save or update Candidate record
    cand = db.query(Candidate).filter(Candidate.email == profile["email"]).first()
    if not cand:
        cand = Candidate(
            name=profile["name"],
            email=profile["email"],
            phone=profile["phone"],
            education=profile["education"],
            experience=profile["experience"],
            skills=", ".join(profile["skills"]),
            projects=proj_str,
            certifications=cert_str,
            resume_path=filename,
            uploaded_by_user_id=user.id if user else None,
            is_demo=False
        )
        db.add(cand)
    else:
        cand.name = profile["name"]
        cand.phone = profile["phone"]
        cand.education = profile["education"]
        cand.experience = profile["experience"]
        cand.skills = ", ".join(profile["skills"])
        cand.projects = proj_str
        cand.certifications = cert_str
        cand.resume_path = filename
        if user:
            cand.uploaded_by_user_id = user.id
        cand.is_demo = False
    db.commit()
    db.refresh(cand)

    # Index candidate profile embedding in FAISS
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

    # 4. Automatically match against relevant active jobs
    if is_demo_recruiter(user):
        jobs = db.query(Job).filter(
            (Job.is_demo == True) |
            (Job.created_by_user_id == (user.id if user else None))
        ).all()
    else:
        # Non-demo recruiter: strictly matches only against this recruiter's non-demo jobs
        jobs = db.query(Job).filter(
            Job.created_by_user_id == user.id,
            Job.is_demo == False
        ).all()

    cand_profile_dict = _candidate_to_profile_dict(cand)
    for job in jobs:
        eval_res = evaluate_candidate_match(
            candidate_skills_raw=cand.skills,
            job_skills_raw=job.required_skills,
            candidate_exp_raw=cand.experience,
            job_exp_raw=job.experience_required,
            candidate_profile=cand_profile_dict,
            job_info=_job_to_info_dict(job),
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            use_vector=True,
            use_llm=False,
        )
        persist_match_and_skill_gap(
            db=db,
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            eval_res=eval_res,
            default_status="Screened",
        )

    db.commit()

    return ResumeUploadResponse(
        status="success",
        filename=filename,
        candidate_id=cand.candidate_id,
        name=profile["name"],
        email=profile["email"],
        phone=profile["phone"],
        education=profile["education"],
        experience=profile["experience"],
        skills=profile["skills"],
        projects=profile.get("projects", []),
        certifications=profile.get("certifications", []),
        extraction_accuracy=profile["extraction_accuracy"],
        message=f"Resume parsed successfully with {profile['extraction_accuracy']}% confidence score."
    )

@router.post("/upload_jd", response_model=JDUploadResponse)
async def upload_jd(
    file: Optional[UploadFile] = File(None),
    raw_text: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    """
    Ingest a Job Description from either a file upload (.pdf, .docx, .txt) or pasted raw text,
    extract structured requirements (skills, experience, education), and publish the Job.
    """
    user = current_user if isinstance(current_user, User) else None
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

    # 1. Parse structured job requirements
    parsed_jd = parse_job_description(jd_content)

    # 2. Create Job in database
    company_val = get_user_company(user) or "Infosys"
    new_job = Job(
        job_title=parsed_jd["job_title"],
        department=parsed_jd["department"],
        company=company_val,
        required_skills=parsed_jd["required_skills_str"],
        experience_required=parsed_jd["experience_required"],
        job_description=parsed_jd["job_description"],
        created_by_user_id=user.id if user else None,
        is_demo=False
    )
    db.add(new_job)
    db.commit()
    db.refresh(new_job)

    # Index Job Description embedding in FAISS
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

    return JDUploadResponse(
        status="success",
        job_id=new_job.job_id,
        job_title=new_job.job_title,
        department=new_job.department,
        experience_required=new_job.experience_required,
        education_required=parsed_jd["education_required"],
        required_skills=parsed_jd["required_skills"],
        job_description=new_job.job_description,
        applicants_evaluated=0
    )
