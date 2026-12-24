import json
import os
import sys
from fastapi import HTTPException

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.api.routes.analytics import (
    FeedbackCreateIn,
    export_analytics_summary_csv,
    generate_candidate_consolidated_report,
    get_feedback_summary,
    get_recruitment_analytics_overview,
    submit_user_feedback,
)
from app.core.security import get_password_hash
from app.db.init_db import init_db
from app.db.session import SessionLocal
from app.main import get_system_status, health
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.feedback import UserFeedback
from app.models.job import Job
from app.models.skill_gap import SkillGapReport
from app.models.user import User
from app.services.matching_engine import delete_job_cascade


def run_milestone4_analytics_tests():
    db = SessionLocal()
    init_db(db)

    admin_email = "m4_an_admin@anorg.com"
    cand_email = "m4_an_cand@anorg.com"
    created_job_id = None

    try:
        print("\n=======================================================")
        print("TESTING MILESTONE 4: UNIFIED ANALYTICS, REPORTS & HEALTH")
        print("=======================================================")

        for em in (admin_email, cand_email):
            u = db.query(User).filter(User.email == em).first()
            if u:
                db.query(UserFeedback).filter(UserFeedback.user_id == u.id).delete()
                db.delete(u)
        db.query(UserFeedback).filter(UserFeedback.organization == "AnOrg").delete()
        old_c = db.query(Candidate).filter(Candidate.email == cand_email).first()
        if old_c:
            db.query(SkillGapReport).filter(SkillGapReport.candidate_id == old_c.candidate_id).delete()
            db.query(CandidateMatch).filter(CandidateMatch.candidate_id == old_c.candidate_id).delete()
            db.delete(old_c)
        db.commit()

        admin_user = User(
            email=admin_email,
            hashed_password=get_password_hash("Password123!"),
            full_name="Analytics Admin",
            role="admin",
            company_or_institution="AnOrg",
            is_active=True,
        )
        cand_user = User(
            email=cand_email,
            hashed_password=get_password_hash("Password123!"),
            full_name="An Candidate",
            role="candidate",
            company_or_institution="AnOrg",
            is_active=True,
        )
        db.add_all([admin_user, cand_user])
        db.commit()
        db.refresh(admin_user)
        db.refresh(cand_user)

        job = Job(
            job_title="Full Stack AI Engineer",
            department="Engineering",
            company="AnOrg",
            required_skills="Python, React, FastAPI, Docker",
            experience_required="1+ years",
            job_description="Build AI dashboards.",
            created_by_user_id=admin_user.id,
            is_demo=False,
        )
        cand = Candidate(
            name="An Candidate",
            email=cand_email,
            skills="Python, React, FastAPI",
            experience="2 years",
            is_demo=False,
        )
        db.add_all([job, cand])
        db.commit()
        db.refresh(job)
        db.refresh(cand)
        created_job_id = job.job_id

        db.add(
            CandidateMatch(
                job_id=job.job_id,
                candidate_id=cand.candidate_id,
                match_score=88.5,
                hiring_score=89.0,
                status="Shortlisted",
            )
        )
        db.add(
            SkillGapReport(
                job_id=job.job_id,
                candidate_id=cand.candidate_id,
                matched_skills=json.dumps(["Python", "React", "FastAPI"]),
                missing_skills=json.dumps(["Docker"]),
                recommended_courses=json.dumps(["Docker Mastery"]),
            )
        )
        db.commit()

        # 1. Real User Feedback (CSAT)
        submit_user_feedback(FeedbackCreateIn(rating=5, category="dashboard", comment="Fast and clean"), db=db, current_user=admin_user)
        submit_user_feedback(FeedbackCreateIn(rating=4, category="voice_screening", comment="Helpful tips"), db=db, current_user=cand_user)
        fb_sum = get_feedback_summary(db=db, current_user=admin_user)
        assert fb_sum["count"] == 2
        assert fb_sum["avg_rating"] == 4.5
        assert fb_sum["satisfaction_pct"] == 90.0
        print(f"[OK] Real CSAT feedback tracked accurately ({fb_sum['satisfaction_pct']}% from {fb_sum['count']} ratings)")

        # 2. Unified Analytics Overview
        ov = get_recruitment_analytics_overview(db=db, current_user=admin_user)
        assert ov["kpis"]["total_jobs"] == 1
        assert ov["kpis"]["total_applications"] == 1
        assert ov["kpis"]["shortlisted_or_hired"] == 1
        assert ov["kpis"]["avg_satisfaction_pct"] == 90.0
        assert any(s["skill"] == "Docker" for s in ov["top_missing_skills"])
        assert len(ov["workflow_counts"]) == 11
        assert any(m["key"] == "voice_screening" for m in ov["assessment_modalities"])
        print("[OK] Unified /analytics/overview returned KPIs, 11-step counts, funnel, skill gaps & modalities")

        # 3. CSV Report Export
        csv_resp = export_analytics_summary_csv(db=db, current_user=admin_user)
        csv_body = csv_resp.body.decode("utf-8")
        assert "Full Stack AI Engineer" in csv_body
        assert "User Satisfaction (%)" in csv_body
        print("[OK] Executive analytics CSV export verified")

        # 4. Consolidated Candidate Report (JSON)
        rep = generate_candidate_consolidated_report(job_id=job.job_id, candidate_id=cand.candidate_id, db=db, current_user=admin_user)
        assert rep["candidate"]["email"] == cand_email
        assert rep["matching"]["match_score"] == 88.5
        print("[OK] Consolidated Candidate Evaluation Report JSON generated cleanly")

        # 5. /health & /system/status (no secrets leaked)
        h = health()
        assert h["status"] == "healthy" and h["database"] == "connected"
        sys_st = get_system_status(current_user=admin_user)
        assert sys_st["database_connected"] is True
        assert "api_key" not in json.dumps(sys_st).lower()
        print(f"[OK] /health & /system/status verified (db={sys_st['database_dialect']}, llm={sys_st['llm_provider']})")

        # 6. Candidate 403 RBAC check
        try:
            get_recruitment_analytics_overview(db=db, current_user=cand_user)
            assert False, "Candidate must be blocked from analytics"
        except HTTPException as exc:
            assert exc.status_code == 403
        try:
            get_system_status(current_user=cand_user)
            assert False, "Candidate must be blocked from system status"
        except HTTPException as exc:
            assert exc.status_code == 403
        print("[OK] RBAC 403 isolation verified for analytics & system status")

        print("\n*** ALL MILESTONE 4 ANALYTICS TESTS PASSED 100%! ***\n")
    finally:
        if created_job_id is not None:
            j = db.query(Job).filter(Job.job_id == created_job_id).first()
            if j:
                delete_job_cascade(db, j)
        db.query(UserFeedback).filter(UserFeedback.organization == "AnOrg").delete()
        c_row = db.query(Candidate).filter(Candidate.email == cand_email).first()
        if c_row:
            db.delete(c_row)
        for em in (admin_email, cand_email):
            u = db.query(User).filter(User.email == em).first()
            if u:
                db.delete(u)
        db.commit()
        db.close()


if __name__ == "__main__":
    run_milestone4_analytics_tests()
