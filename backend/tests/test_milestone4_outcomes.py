"""
Milestone 4 Final Outcomes Benchmark & End-to-End 11-Step Workflow Test:
  1. Resume Parsing Accuracy Benchmark (asserts >= 90%)
  2. Complete 11-Step End-to-End Recruitment Workflow:
     JD -> Resume -> Parsing -> Skills -> Matching -> Shortlisting ->
     Interview Questions -> Voice Screening -> AI Evaluation -> Dashboard & Report -> Final Selection ('Hired')
  3. Dashboard Response Latency Benchmark (asserts < 3.0s per endpoint)
"""

import json
import os
import sys
import time
from unittest.mock import patch

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.api.routes.analytics import (
    generate_candidate_consolidated_report,
    get_recruitment_analytics_overview,
)
from app.api.routes.hr import update_candidate_hiring_status
from app.api.routes.interview import generate_custom_questions
from app.api.routes.recruiter import get_job_candidates, get_jobs
from app.api.routes.voice import (
    list_voice_screening_sessions,
    start_voice_screening_session,
    submit_voice_turn_transcript,
)
from app.core.security import get_password_hash
from app.db.init_db import init_db
from app.db.session import SessionLocal
from app.main import get_system_status
from app.models.ats import ATSSyncLog
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.job import Job
from app.models.user import User
from app.models.voice_screening import VoiceScreeningSession, VoiceScreeningTurn
from app.schemas.recruitment import (
    HRStatusUpdate,
    QuestionGenerateRequest,
    VoiceAnswerIn,
    VoiceScreeningCreate,
)
from app.services.candidate_profiler import parse_candidate_profile
from app.services.matching_engine import delete_job_cascade, evaluate_candidate_match, persist_match_and_skill_gap


GOLDEN_RESUMES = [
    {
        "text": (
            "Arjun Mehta\narjun.mehta@example.com | +91 9876543210\n"
            "Education\nB.Tech in Computer Science, IIT Delhi, 2022\n"
            "Experience\n3 years as Backend Engineer at CloudStack\n"
            "Skills\nPython, FastAPI, PostgreSQL, Docker, Kubernetes, Git\n"
        ),
        "expected": {
            "name_token": "arjun",
            "email": "arjun.mehta@example.com",
            "skills": ["python", "fastapi", "postgresql", "docker", "kubernetes"],
        },
    },
    {
        "text": (
            "Neha Sharma\nneha.sharma@example.com | +91 9123456789\n"
            "Education\nM.Tech in Artificial Intelligence, IISc Bangalore, 2023\n"
            "Experience\n2 years experience as Machine Learning Engineer\n"
            "Skills\nPython, PyTorch, TensorFlow, SQL, Machine Learning\n"
        ),
        "expected": {
            "name_token": "neha",
            "email": "neha.sharma@example.com",
            "skills": ["python", "pytorch", "tensorflow", "sql", "machine learning"],
        },
    },
    {
        "text": (
            "Vikram Reddy\nvikram.reddy@example.com | +91 9000111222\n"
            "Education\nB.E. in Information Technology, NIT Trichy, 2021\n"
            "Experience\n4 years Full Stack Developer\n"
            "Skills\nReact, TypeScript, Node.js, SQL, Docker, AWS\n"
        ),
        "expected": {
            "name_token": "vikram",
            "email": "vikram.reddy@example.com",
            "skills": ["react", "typescript", "node.js", "sql", "docker", "aws"],
        },
    },
]


def run_milestone4_outcomes_tests():
    print("\n=======================================================")
    print("TESTING MILESTONE 4: OUTCOMES, E2E 11-STEP & LATENCY")
    print("=======================================================")

    # 1. Resume Parsing Accuracy Benchmark (>= 90%)
    total_checks = 0
    passed_checks = 0
    for fx in GOLDEN_RESUMES:
        parsed = parse_candidate_profile(fx["text"], "resume.txt")
        exp = fx["expected"]

        total_checks += 1
        if exp["name_token"] in (parsed.get("name") or "").lower():
            passed_checks += 1

        total_checks += 1
        if (parsed.get("email") or "").lower() == exp["email"]:
            passed_checks += 1

        extracted_skills = " ".join(s.lower() for s in parsed.get("skills", []))
        for sk in exp["skills"]:
            total_checks += 1
            if sk in extracted_skills or (sk == "node.js" and "node" in extracted_skills):
                passed_checks += 1

    parse_acc = (passed_checks / total_checks) * 100.0
    assert parse_acc >= 90.0, f"Parsing accuracy {parse_acc:.1f}% < 90%"
    print(f"[OK] Resume Parsing Accuracy Benchmark: {parse_acc:.1f}% ({passed_checks}/{total_checks} checks, target >= 90%)")

    # 2. Complete 11-Step End-to-End Recruitment Workflow
    db = SessionLocal()
    init_db(db)
    rec_email = "m4_e2e_rec@e2eorg.com"
    cand_email = "m4_e2e_cand@e2eorg.com"
    created_job_id = None
    try:
        for em in (rec_email, cand_email):
            u = db.query(User).filter(User.email == em).first()
            if u:
                db.delete(u)
        old_c = db.query(Candidate).filter(Candidate.email == cand_email).first()
        if old_c:
            vs_ids = [s.screening_id for s in db.query(VoiceScreeningSession).filter(VoiceScreeningSession.candidate_id == old_c.candidate_id).all()]
            if vs_ids:
                db.query(VoiceScreeningTurn).filter(VoiceScreeningTurn.screening_id.in_(vs_ids)).delete(synchronize_session=False)
                db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id.in_(vs_ids)).delete(synchronize_session=False)
            db.query(CandidateMatch).filter(CandidateMatch.candidate_id == old_c.candidate_id).delete()
            db.delete(old_c)
        db.commit()

        rec = User(email=rec_email, hashed_password=get_password_hash("Password123!"), full_name="E2E Admin", role="admin", company_or_institution="E2EOrg", is_active=True)
        cand_u = User(email=cand_email, hashed_password=get_password_hash("Password123!"), full_name="Riya Patel", role="candidate", is_active=True)
        db.add_all([rec, cand_u])
        db.commit()
        db.refresh(rec)
        db.refresh(cand_u)

        # Steps 1-4: JD -> Resume -> Parsing -> Skill Extraction
        job = Job(
            job_title="AI ML Engineer",
            department="AI",
            company="E2EOrg",
            required_skills="Python, PyTorch, SQL, Docker",
            experience_required="1+ years",
            job_description="Build ML recommendation engines.",
            created_by_user_id=rec.id,
            is_demo=False,
        )
        db.add(job)
        db.commit()
        db.refresh(job)
        created_job_id = job.job_id

        parsed = parse_candidate_profile(
            "Riya Patel\nm4_e2e_cand@e2eorg.com\n2 years ML Engineer\nSkills: Python, PyTorch, SQL, Docker, FastAPI\n",
            "riya.txt",
        )
        cand = Candidate(
            name="Riya Patel",
            email=cand_email,
            skills=", ".join(parsed["skills"]),
            experience=parsed["experience"] or "2 years",
            is_demo=False,
        )
        db.add(cand)
        db.commit()
        db.refresh(cand)

        # Steps 5-6: Matching -> Shortlisting
        eval_res = evaluate_candidate_match(
            candidate_skills_raw=cand.skills,
            job_skills_raw=job.required_skills,
            candidate_exp_raw=cand.experience,
            job_exp_raw=job.experience_required,
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            use_vector=True,
            use_llm=False,
        )
        match, _ = persist_match_and_skill_gap(db, cand.candidate_id, job.job_id, eval_res, default_status="Shortlisted")
        assert match.match_score >= 70.0

        # Step 7: Interview Question Generation
        qs = generate_custom_questions(
            payload=QuestionGenerateRequest(job_id=job.job_id, difficulty="Mixed", interview_mode="conversational", num_questions=3, use_llm=False),
            db=db,
            current_user=rec,
        )
        assert len(qs) >= 3

        # Steps 8-9: Voice Screening -> AI Evaluation
        vs = start_voice_screening_session(
            payload=VoiceScreeningCreate(job_id=job.job_id, difficulty="Mixed", num_questions=2),
            db=db,
            current_user=cand_u,
        )
        # Mark official directly in DB to verify full recruiter dossier / analytics pipeline
        db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id == vs.report.screening_id).update({"is_official": True})
        db.commit()
        spoken = "I developed a recommendation system using collaborative filtering in Python and PyTorch, deployed with Docker and monitored in production achieving 16 percent CTR gain."
        for t in vs.turns:
            submit_voice_turn_transcript(
                screening_id=vs.report.screening_id,
                turn_id=t.turn_id,
                payload=VoiceAnswerIn(transcript_text=spoken, duration_seconds=16.0, use_llm=False),
                db=db,
                current_user=cand_u,
            )

        # Step 10: Dashboard Overview & Consolidated Report
        t0 = time.perf_counter()
        ov = get_recruitment_analytics_overview(db=db, current_user=rec)
        t_ov = time.perf_counter() - t0
        rep = generate_candidate_consolidated_report(job_id=job.job_id, candidate_id=cand.candidate_id, db=db, current_user=rec)
        assert rep["latest_voice_screening"] is not None

        # Step 11: Final Selection ('Hired')
        update_candidate_hiring_status(
            match_id=match.match_id,
            status_in=HRStatusUpdate(status="Hired"),
            db=db,
            current_user=rec,
        )
        db.refresh(match)
        assert match.status == "Hired"
        print("[OK] Complete 11-step End-to-End Recruitment Workflow passed (JD -> ... -> Voice Screen -> Report -> 'Hired')")

        # 3. Dashboard Response Latency Benchmark (< 3.0s each)
        timings = {"analytics/overview": t_ov}
        for name, fn in [
            ("recruiter/jobs", lambda: get_jobs(db=db, current_user=rec)),
            ("recruiter/candidates", lambda: get_job_candidates(job_id=job.job_id, db=db, current_user=rec)),
            ("voice/sessions", lambda: list_voice_screening_sessions(db=db, current_user=rec)),
            ("system/status", lambda: get_system_status(current_user=rec)),
        ]:
            start = time.perf_counter()
            fn()
            elapsed = time.perf_counter() - start
            timings[name] = elapsed
            assert elapsed < 3.0, f"{name} exceeded 3s SLA ({elapsed:.3f}s)"

        formatted = ", ".join(f"{k}={v*1000:.1f}ms" for k, v in timings.items())
        print(f"[OK] Dashboard Latency Benchmark (< 3000ms SLA): {formatted}")
        print("\n*** ALL MILESTONE 4 OUTCOMES BENCHMARKS PASSED 100%! ***\n")
    finally:
        if created_job_id is not None:
            j = db.query(Job).filter(Job.job_id == created_job_id).first()
            if j:
                delete_job_cascade(db, j)
        db.query(ATSSyncLog).filter(ATSSyncLog.organization == "E2EOrg").delete(synchronize_session=False)
        c_row = db.query(Candidate).filter(Candidate.email == cand_email).first()
        if c_row:
            db.delete(c_row)
        for em in (rec_email, cand_email):
            u = db.query(User).filter(User.email == em).first()
            if u:
                db.delete(u)
        db.commit()
        db.close()


if __name__ == "__main__":
    run_milestone4_outcomes_tests()
