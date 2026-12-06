import sys
import os
from unittest.mock import patch
from fastapi import HTTPException

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.db.session import SessionLocal
from app.db.init_db import init_db
from app.models.user import User
from app.models.job import Job
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.skill_gap import SkillGapReport
from app.schemas.auth import UserLogin, UserRegister
from app.schemas.recruitment import JobCreate, HRStatusUpdate
from app.api.routes.auth import login, register, get_demo_accounts
from app.api.routes.hr import (
    create_hr_requisition,
    get_hr_requisitions,
    get_hr_candidates,
    get_hr_candidate_analysis,
    update_candidate_hiring_status,
    delete_hr_requisition,
)
from app.services import llm_matcher
from app.services.matching_engine import delete_job_cascade


def run_admin_tests():
    db = SessionLocal()
    init_db(db)

    test_admin_email = "admin_role_test@acmecorp.com"
    test_cand_email = "admin_test_candidate@acmecorp.com"
    created_job_ids = []

    try:
        print("\n=======================================================")
        print("TESTING ADMIN ROLE PARITY & END-TO-END CONTROLS")
        print("=======================================================")

        # Clean up leftovers if any
        for email in (test_admin_email, test_cand_email):
            u = db.query(User).filter(User.email == email).first()
            if u:
                db.delete(u)
        c_old = db.query(Candidate).filter(Candidate.email == test_cand_email).first()
        if c_old:
            db.query(CandidateMatch).filter(CandidateMatch.candidate_id == c_old.candidate_id).delete()
            db.delete(c_old)
        db.commit()

        # 1. Demo accounts expose 'admin' role cleanly
        demos = get_demo_accounts()
        assert demos[0].role == "admin" and demos[0].label == "Admin"
        print("[OK] Demo accounts list 'admin' ('Admin') role")

        # 2. Legacy DB role='hr' accounts log in via 'admin' portal and return role='admin'
        hr_login = login(
            credentials=UserLogin(email="hr@infosys.com", password="Password123!", role="admin"),
            db=db,
        )
        assert hr_login.user.role == "admin"
        print("[OK] Legacy hr@infosys.com logs in via role='admin' and returns user.role='admin'")

        # 3. Register brand-new user with role='admin'
        reg = register(
            user_in=UserRegister(
                email=test_admin_email,
                password="Password123!",
                full_name="Aarav Admin",
                role="admin",
                company_or_institution="AcmeCorp",
            ),
            db=db,
        )
        assert reg.user.role == "admin"
        admin_user = db.query(User).filter(User.id == reg.user.id).first()
        assert admin_user is not None and admin_user.role == "admin"
        print("[OK] Registered and authenticated new Admin user")

        # 4. Non-admin (candidate) cannot create admin requisitions
        cand_user = db.query(User).filter(User.role == "candidate").first()
        assert cand_user is not None
        try:
            create_hr_requisition(
                job_in=JobCreate(
                    job_title="Unauthorized Job",
                    department="Engineering",
                    required_skills="Python",
                ),
                db=db,
                current_user=cand_user,
            )
            assert False, "Candidate should receive 403 on Admin job post"
        except HTTPException as exc:
            assert exc.status_code == 403
        print("[OK] Non-admin correctly blocked (403) from Admin requisition creation")

        # 5. Admin posts a new requisition scoped to AcmeCorp
        posted = create_hr_requisition(
            job_in=JobCreate(
                job_title="Principal ML Systems Architect",
                department="AI Platform",
                required_skills="Python, FastAPI, FAISS, Docker",
                experience_required="5+ years",
                job_description="Architect scalable AI screening pipelines.",
            ),
            db=db,
            current_user=admin_user,
        )
        created_job_ids.append(posted.job_id)
        assert posted.company == "AcmeCorp"

        acme_reqs = get_hr_requisitions(db=db, current_user=admin_user)
        assert [r.job_id for r in acme_reqs] == [posted.job_id]
        print("[OK] Admin posted job scoped strictly to AcmeCorp")

        # 6. Create 2 candidate applications and verify Admin ranking + status update
        cand1 = Candidate(
            name="Top Ranked Candidate",
            email=test_cand_email,
            skills="Python, FastAPI, FAISS, Docker",
            experience="6 years",
            certifications="AWS Certified Solutions Architect",
            projects='[{"title": "Vector Pipeline", "link": "https://github.com/example/vp", "highlights": ["Built FAISS retriever"]}]',
            resume_path="top_candidate.pdf",
            is_demo=False,
        )
        cand2 = Candidate(
            name="Runner Up Candidate",
            email="runner_up_" + test_cand_email,
            skills="Python",
            experience="1 year",
            is_demo=False,
        )
        db.add_all([cand1, cand2])
        db.commit()
        db.refresh(cand1)
        db.refresh(cand2)

        m1 = CandidateMatch(
            candidate_id=cand1.candidate_id,
            job_id=posted.job_id,
            match_score=91.5,
            hiring_score=93.0,
            skill_match_score=95.0,
            experience_match_score=100.0,
            semantic_similarity=84.2,
            scoring_engine="google_gemini+faiss",
            evaluation_summary="Strong match from persisted Gemini report.",
            status="Applied",
        )
        m2 = CandidateMatch(
            candidate_id=cand2.candidate_id,
            job_id=posted.job_id,
            match_score=48.0,
            hiring_score=50.0,
            status="Applied",
        )
        db.add_all([m1, m2])
        db.commit()
        db.refresh(m1)
        db.refresh(m2)

        gap1 = SkillGapReport(
            candidate_id=cand1.candidate_id,
            job_id=posted.job_id,
            matched_skills='["Docker", "FAISS", "FastAPI", "Python"]',
            missing_skills="[]",
            recommended_courses="[]",
            learning_plan="[]",
            recommendation_notes="Persisted DB skill gap summary.",
        )
        db.add(gap1)
        db.commit()

        ranked = get_hr_candidates(db=db, current_user=admin_user)
        assert len(ranked) == 2
        assert ranked[0].candidate_id == cand1.candidate_id and ranked[0].rank == 1
        assert ranked[1].candidate_id == cand2.candidate_id and ranked[1].rank == 2
        print("[OK] Admin candidate list returns rank #1/#2 ordered by hiring_score")

        # Admin views stored dossier & resume details directly from SQLite (0 LLM calls)
        llm_calls = []
        with patch.object(llm_matcher, "invoke_llm_json", side_effect=lambda *a, **k: llm_calls.append("hit")):
            dossier = get_hr_candidate_analysis(
                job_id=posted.job_id,
                candidate_id=cand1.candidate_id,
                db=db,
                current_user=admin_user,
            )
        assert len(llm_calls) == 0, "Admin dossier view must never call LLM API"
        assert dossier.match_score == 91.5
        assert dossier.hiring_score == 93.0
        assert dossier.scoring_engine == "google_gemini+faiss"
        assert dossier.candidate.resume_path == "top_candidate.pdf"
        assert dossier.candidate.certifications == "AWS Certified Solutions Architect"
        assert dossier.matched_skills == ["Docker", "FAISS", "FastAPI", "Python"]
        assert len(dossier.questions) > 0
        print("[OK] Admin dossier served full resume details & skill gap straight from DB (0 LLM calls)")

        # Cross-company Admin (Infosys demo) cannot read AcmeCorp's candidate dossier
        infosys_admin = db.query(User).filter(User.email == "hr@infosys.com").first()
        try:
            get_hr_candidate_analysis(
                job_id=posted.job_id,
                candidate_id=cand1.candidate_id,
                db=db,
                current_user=infosys_admin,
            )
            assert False, "Cross-company Admin should receive 403 on dossier"
        except HTTPException as exc:
            assert exc.status_code == 403
        print("[OK] Cross-company Admin dossier access correctly blocked (403)")

        # Admin shortlists top candidate
        upd = update_candidate_hiring_status(
            match_id=m1.match_id,
            status_in=HRStatusUpdate(status="Shortlisted"),
            db=db,
            current_user=admin_user,
        )
        assert upd["new_status"] == "Shortlisted"
        print("[OK] Admin updated candidate status to Shortlisted")

        # 7. Admin removes requisition -> cascades candidate matches
        rem = delete_hr_requisition(job_id=posted.job_id, db=db, current_user=admin_user)
        assert rem["status"] == "success"
        created_job_ids.remove(posted.job_id)
        assert db.query(Job).filter(Job.job_id == posted.job_id).first() is None
        assert db.query(CandidateMatch).filter(CandidateMatch.job_id == posted.job_id).count() == 0
        print("[OK] Admin removed requisition with full match cascade")

        print("\n*** ALL ADMIN ROLE TESTS PASSED! ***\n")
    finally:
        for jid in created_job_ids:
            j = db.query(Job).filter(Job.job_id == jid).first()
            if j:
                delete_job_cascade(db, j)
        for email in (test_cand_email, "runner_up_" + test_cand_email):
            c = db.query(Candidate).filter(Candidate.email == email).first()
            if c:
                db.query(CandidateMatch).filter(CandidateMatch.candidate_id == c.candidate_id).delete()
                db.delete(c)
        u = db.query(User).filter(User.email == test_admin_email).first()
        if u:
            db.delete(u)
        db.commit()
        db.close()


if __name__ == "__main__":
    run_admin_tests()
