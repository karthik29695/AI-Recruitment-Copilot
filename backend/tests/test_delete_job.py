"""
Integration test for Job Deletion across Recruiter & HR Portals:
1. Recruiter posts a job -> Candidate applies -> creates Match, SkillGapReport, InterviewQuestion & FAISS vector.
2. Cross-company HR and unrelated Recruiter receive 403 Forbidden when trying to delete the job.
3. Owning Recruiter deletes the job -> verifies Job, CandidateMatch, SkillGapReport, InterviewQuestion & FAISS index are all removed.
4. Second job posted by Recruiter -> Owning company HR deletes the job -> verifies full database cleanup.
"""

import os
import sys
from fastapi import HTTPException

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.db.session import SessionLocal
from app.db.init_db import init_db
from app.models import User, Job, Candidate, CandidateMatch, SkillGapReport, InterviewQuestion
from app.schemas.recruitment import JobCreate
from app.api.routes.recruiter import post_job, delete_job
from app.api.routes.hr import delete_hr_requisition
from app.api.routes.candidate import apply_to_job
from app.services.vector_store import vector_store


def test_job_deletion_flow():
    db = SessionLocal()
    init_db(db)
    created_users = []
    created_cands = []
    created_jobs = []
    try:
        # Setup two companies: AlphaOrg (recruiter + HR) and BetaOrg (HR)
        def ensure_user(email, role, company, full_name):
            u = db.query(User).filter(User.email == email).first()
            if not u:
                u = User(
                    email=email,
                    hashed_password="dummy",
                    full_name=full_name,
                    role=role,
                    company_or_institution=company,
                    is_active=True,
                )
                db.add(u)
                db.commit()
                db.refresh(u)
                created_users.append(u.id)
            return u

        rec_alpha = ensure_user("rec.alpha.del@example.com", "recruiter", "AlphaOrg", "Alpha Recruiter")
        rec_other = ensure_user("rec.beta.del@example.com", "recruiter", "BetaOrg", "Beta Recruiter")
        hr_alpha = ensure_user("hr.alpha.del@example.com", "hr", "AlphaOrg", "Alpha HR")
        hr_beta = ensure_user("hr.beta.del@example.com", "hr", "BetaOrg", "Beta HR")
        cand_user = ensure_user("cand.del@example.com", "candidate", "MIT", "Del Candidate")

        cand = db.query(Candidate).filter(Candidate.user_id == cand_user.id).first()
        if not cand:
            cand = Candidate(
                user_id=cand_user.id,
                name="Del Candidate",
                email=cand_user.email,
                skills="Python, FastAPI, Docker",
                experience="2 years",
                is_demo=False,
            )
            db.add(cand)
            db.commit()
            db.refresh(cand)
            created_cands.append(cand.candidate_id)

        # --- Test 1: Recruiter deletes own job with dependent records ---
        job1 = post_job(
            job_in=JobCreate(
                job_title="Alpha Delete Test Job 1",
                department="Engineering",
                company="AlphaOrg",
                required_skills="Python, FastAPI, Docker",
                experience_required="2+ years",
                job_description="Temporary deletion test job 1.",
            ),
            db=db,
            current_user=rec_alpha,
        )
        created_jobs.append(job1.job_id)

        # Candidate applies (creates CandidateMatch, SkillGapReport, InterviewQuestion)
        apply_to_job(job_id=job1.job_id, db=db, current_user=cand_user)
        assert db.query(CandidateMatch).filter(CandidateMatch.job_id == job1.job_id).count() == 1
        assert db.query(SkillGapReport).filter(SkillGapReport.job_id == job1.job_id).count() == 1
        assert db.query(InterviewQuestion).filter(InterviewQuestion.job_id == job1.job_id).count() >= 1

        # Cross-recruiter & cross-company HR must get 403
        for caller, fn in [(rec_other, delete_job), (hr_beta, delete_hr_requisition)]:
            try:
                fn(job_id=job1.job_id, db=db, current_user=caller)
                assert False, f"Expected 403 for unauthorized delete by {caller.email}"
            except HTTPException as exc:
                assert exc.status_code == 403

        # Owning recruiter deletes job1
        res1 = delete_job(job_id=job1.job_id, db=db, current_user=rec_alpha)
        assert res1["status"] == "success"
        assert db.query(Job).filter(Job.job_id == job1.job_id).first() is None
        assert db.query(CandidateMatch).filter(CandidateMatch.job_id == job1.job_id).count() == 0
        assert db.query(SkillGapReport).filter(SkillGapReport.job_id == job1.job_id).count() == 0
        assert db.query(InterviewQuestion).filter(InterviewQuestion.job_id == job1.job_id).count() == 0
        assert vector_store.get_job_vector(job1.job_id) is None
        print("[PASS] Recruiter job delete permanently removed Job, Match, SkillGap, Questions & FAISS index.")

        # --- Test 2: Company HR deletes job posted by company recruiter ---
        job2 = post_job(
            job_in=JobCreate(
                job_title="Alpha Delete Test Job 2",
                department="AI",
                company="AlphaOrg",
                required_skills="Python, PyTorch",
                experience_required="1+ years",
                job_description="Temporary deletion test job 2.",
            ),
            db=db,
            current_user=rec_alpha,
        )
        created_jobs.append(job2.job_id)
        apply_to_job(job_id=job2.job_id, db=db, current_user=cand_user)

        res2 = delete_hr_requisition(job_id=job2.job_id, db=db, current_user=hr_alpha)
        assert res2["status"] == "success"
        assert db.query(Job).filter(Job.job_id == job2.job_id).first() is None
        assert db.query(CandidateMatch).filter(CandidateMatch.job_id == job2.job_id).count() == 0
        assert db.query(SkillGapReport).filter(SkillGapReport.job_id == job2.job_id).count() == 0
        assert db.query(InterviewQuestion).filter(InterviewQuestion.job_id == job2.job_id).count() == 0
        print("[PASS] HR company-scoped job delete permanently removed Job and all dependent DB records.")
        print("\n*** ALL JOB DELETION TESTS PASSED 100%! ***")
    finally:
        for jid in created_jobs:
            j = db.query(Job).filter(Job.job_id == jid).first()
            if j:
                db.query(InterviewQuestion).filter(InterviewQuestion.job_id == jid).delete()
                db.query(SkillGapReport).filter(SkillGapReport.job_id == jid).delete()
                db.query(CandidateMatch).filter(CandidateMatch.job_id == jid).delete()
                db.delete(j)
        if created_cands:
            db.query(Candidate).filter(Candidate.candidate_id.in_(created_cands)).delete(synchronize_session=False)
        if created_users:
            db.query(User).filter(User.id.in_(created_users)).delete(synchronize_session=False)
        db.commit()
        db.close()


if __name__ == "__main__":
    test_job_deletion_flow()
