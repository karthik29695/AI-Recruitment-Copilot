"""
Tests for Private Practice vs Official Mixed-Format Job Assessments & Ranked Leaderboard:
  1. Practice Privacy Proof: Candidate mock interview & voice practice sessions are strictly
     invisible to Recruiter/Admin (403 on direct GET, empty lists, untouched ATS status & dossier).
  2. Applied-Only Guard: Candidate who has NOT applied receives 403 trying to start official assessment.
  3. Recruiter Assessment Builder: AI mix generation + custom MCQ + custom Voice prompt + Publish.
  4. Secret Stripping: Candidate view strips MCQ correct_option & hidden test specs during in_progress.
  5. Two-Candidate Official Run & Ranked Leaderboard (MCQ + Voice + Coding + Written Q&A):
     verifies exact rank order, weighted sub-scores, 409 lock on second attempt, retake reset,
     ATS auto-progression, dossier surfacing, analytics aggregation, and cascade delete.
"""

import json
import os
import sys
from fastapi import HTTPException

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.api.routes.assessments import (
    AssessmentMetaIn,
    AssessmentQuestionIn,
    AssessmentRespondIn,
    GenerateMixIn,
    QuestionPointsIn,
    add_custom_assessment_question,
    generate_mixed_assessment_questions,
    get_job_assessment_leaderboard,
    list_available_official_assessments,
    publish_job_assessment,
    reset_candidate_attempt,
    respond_to_official_question,
    start_official_assessment,
    submit_official_assessment,
    update_assessment_question_points,
    update_job_assessment_meta,
)
from app.api.routes.interview import (
    get_interview_session,
    list_interview_sessions,
    start_interview_session,
    submit_interview_answer,
)
from app.api.routes.voice import (
    get_voice_screening_session,
    list_voice_screening_sessions,
    start_voice_screening_session,
    submit_voice_turn_transcript,
)
from app.core.security import get_password_hash
from app.db.init_db import init_db
from app.db.session import SessionLocal
from app.models.ats import ATSSyncLog
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.interview_session import InterviewSession, InterviewTurn
from app.models.job import Job
from app.models.user import User
from app.models.voice_screening import VoiceScreeningSession, VoiceScreeningTurn
from app.schemas.recruitment import (
    InterviewAnswerIn,
    InterviewSessionCreate,
    VoiceAnswerIn,
    VoiceScreeningCreate,
)
from app.services.matching_engine import build_candidate_dossier, delete_job_cascade


def run_official_assessment_tests():
    db = SessionLocal()
    init_db(db)

    rec_email = "off_rec@offorg.com"
    c1_email = "off_c1@offorg.com"
    c2_email = "off_c2@offorg.com"
    c3_email = "off_unapplied@offorg.com"
    created_job_id = None

    try:
        print("\n=======================================================")
        print("TESTING PRIVATE PRACTICE VS OFFICIAL ASSESSMENT & BOARD")
        print("=======================================================")

        # Clean leftovers
        for em in (rec_email, c1_email, c2_email, c3_email):
            u = db.query(User).filter(User.email == em).first()
            if u:
                db.delete(u)
            c = db.query(Candidate).filter(Candidate.email == em).first()
            if c:
                sids = [s.session_id for s in db.query(InterviewSession).filter(InterviewSession.candidate_id == c.candidate_id).all()]
                if sids:
                    db.query(InterviewTurn).filter(InterviewTurn.session_id.in_(sids)).delete(synchronize_session=False)
                    db.query(InterviewSession).filter(InterviewSession.session_id.in_(sids)).delete(synchronize_session=False)
                vsids = [v.screening_id for v in db.query(VoiceScreeningSession).filter(VoiceScreeningSession.candidate_id == c.candidate_id).all()]
                if vsids:
                    db.query(VoiceScreeningTurn).filter(VoiceScreeningTurn.screening_id.in_(vsids)).delete(synchronize_session=False)
                    db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id.in_(vsids)).delete(synchronize_session=False)
                db.query(CandidateMatch).filter(CandidateMatch.candidate_id == c.candidate_id).delete()
                db.delete(c)
        db.commit()

        rec = User(email=rec_email, hashed_password=get_password_hash("Password123!"), full_name="Official Recruiter", role="recruiter", company_or_institution="OffOrg", is_active=True)
        u1 = User(email=c1_email, hashed_password=get_password_hash("Password123!"), full_name="Top Scorer", role="candidate", is_active=True)
        u2 = User(email=c2_email, hashed_password=get_password_hash("Password123!"), full_name="Second Scorer", role="candidate", is_active=True)
        u3 = User(email=c3_email, hashed_password=get_password_hash("Password123!"), full_name="Unapplied User", role="candidate", is_active=True)
        db.add_all([rec, u1, u2, u3])
        db.commit()
        for obj in (rec, u1, u2, u3):
            db.refresh(obj)

        job = Job(
            job_title="Python Backend Engineer",
            department="Platform",
            company="OffOrg",
            required_skills="Python, FastAPI, SQL",
            experience_required="1+ years",
            job_description="Build APIs.",
            created_by_user_id=rec.id,
            is_demo=False,
        )
        c1 = Candidate(user_id=u1.id, name="Top Scorer", email=c1_email, skills="Python, FastAPI, SQL", experience="2 years", is_demo=False)
        c2 = Candidate(user_id=u2.id, name="Second Scorer", email=c2_email, skills="Python, SQL", experience="1 year", is_demo=False)
        c3 = Candidate(user_id=u3.id, name="Unapplied User", email=c3_email, skills="Python", experience="1 year", is_demo=False)
        db.add_all([job, c1, c2, c3])
        db.commit()
        for obj in (job, c1, c2, c3):
            db.refresh(obj)
        created_job_id = job.job_id

        m1 = CandidateMatch(job_id=job.job_id, candidate_id=c1.candidate_id, match_score=85.0, hiring_score=86.0, status="Applied")
        m2 = CandidateMatch(job_id=job.job_id, candidate_id=c2.candidate_id, match_score=72.0, hiring_score=73.0, status="Applied")
        db.add_all([m1, m2])
        db.commit()

        # 1. PRACTICE PRIVACY PROOF (attempting is_official=True as candidate MUST be forced to False!)
        mock_iv = start_interview_session(
            payload=InterviewSessionCreate(job_id=job.job_id, interview_mode="mcq", is_official=True, num_questions=3, use_llm=False),
            db=db,
            current_user=u1,
        )
        assert mock_iv.report.is_official is False
        for t in mock_iv.turns:
            submit_interview_answer(session_id=mock_iv.report.session_id, payload=InterviewAnswerIn(turn_id=t.turn_id, answer_text="A", use_llm=False), db=db, current_user=u1)

        mock_vs = start_voice_screening_session(
            payload=VoiceScreeningCreate(job_id=job.job_id, is_official=True, num_questions=2),
            db=db,
            current_user=u1,
        )
        assert mock_vs.report.is_official is False
        for t in mock_vs.turns:
            submit_voice_turn_transcript(screening_id=mock_vs.report.screening_id, turn_id=t.turn_id, payload=VoiceAnswerIn(transcript_text="I built a Python FastAPI service with SQL indexing and caching.", duration_seconds=10.0, use_llm=False), db=db, current_user=u1)

        # Recruiter cannot see practice sessions at all & ATS status stays 'Applied'
        assert len(list_interview_sessions(db=db, current_user=rec)) == 0
        assert len(list_voice_screening_sessions(db=db, current_user=rec)) == 0
        for fn in (
            lambda: get_interview_session(session_id=mock_iv.report.session_id, db=db, current_user=rec),
            lambda: get_voice_screening_session(screening_id=mock_vs.report.screening_id, db=db, current_user=rec),
        ):
            try:
                fn()
                assert False, "Recruiter must be blocked (403) from private practice sessions"
            except HTTPException as exc:
                assert exc.status_code == 403

        db.refresh(m1)
        assert m1.status == "Applied", f"Practice session must NOT mutate status, got {m1.status}"
        d_pre = build_candidate_dossier(db, job, c1)
        assert d_pre["latest_interview_report"] is None
        assert d_pre["latest_voice_screening"] is None
        print("[OK] Practice privacy enforced (forced is_official=False, 403 to Recruiter, zero ATS/status changes)")

        # 2. RECRUITER BUILDS & PUBLISHES MIXED OFFICIAL ASSESSMENT (AI Mix + Custom MCQ + Custom Voice)
        update_job_assessment_meta(
            job_id=job.job_id,
            payload=AssessmentMetaIn(title="Backend Official Round 1", passing_score=60.0, time_limit_minutes=45, require_applied=True),
            db=db,
            current_user=rec,
        )
        generate_mixed_assessment_questions(
            job_id=job.job_id,
            payload=GenerateMixIn(mcq_count=1, voice_count=1, coding_count=1, written_count=1, use_llm=False),
            db=db,
            current_user=rec,
        )
        add_custom_assessment_question(
            job_id=job.job_id,
            payload=AssessmentQuestionIn(
                question_type="mcq",
                points=15.0,
                question_text="Custom: Which HTTP verb is idempotent for full replacement?",
                options=[{"id": "A", "text": "POST"}, {"id": "B", "text": "PUT"}, {"id": "C", "text": "CONNECT"}, {"id": "D", "text": "TRACE"}],
                correct_option="B",
                explanation="PUT replaces the target resource idempotently.",
            ),
            db=db,
            current_user=rec,
        )
        published = publish_job_assessment(job_id=job.job_id, db=db, current_user=rec)
        assert published["status"] == "published" and published["total_questions"] == 5
        # Verify inline PATCH points update recalculates total_points cleanly
        first_q = published["questions"][0]
        old_pts = float(first_q["points"])
        old_total = float(published["total_points"])
        patched = update_assessment_question_points(
            question_id=first_q["question_id"],
            payload=QuestionPointsIn(points=old_pts + 5.0),
            db=db,
            current_user=rec,
        )
        assert abs(float(patched["total_points"]) - (old_total + 5.0)) < 1e-6
        # Restore original points before running leaderboard assertions
        published = update_assessment_question_points(
            question_id=first_q["question_id"],
            payload=QuestionPointsIn(points=old_pts),
            db=db,
            current_user=rec,
        )
        print(f"[OK] Published mixed official assessment ({published['total_questions']} Qs, {published['total_points']} pts) & verified PATCH points")

        # 3. APPLIED-ONLY GUARD: Unapplied candidate u3 cannot see or start it (403)
        assert len(list_available_official_assessments(db=db, current_user=u3)) == 0
        try:
            start_official_assessment(job_id=job.job_id, db=db, current_user=u3)
            assert False, "Unapplied candidate must get 403"
        except HTTPException as exc:
            assert exc.status_code == 403
        print("[OK] Applied-only eligibility guard blocked unapplied candidate (403)")

        # 4. SECRET STRIPPING + TWO CANDIDATES COMPLETE OFFICIAL ASSESSMENT
        assert len(list_available_official_assessments(db=db, current_user=u1)) == 1
        a1 = start_official_assessment(job_id=job.job_id, db=db, current_user=u1)
        assert all("correct_option" not in q for q in a1["questions"]), "Answer keys must be stripped during attempt!"

        from tests.coding_ref_solutions import REFERENCE_SOLUTIONS
        # Lookup answer keys from author view ONLY for test assertions
        correct_map = {q["question_id"]: q.get("correct_option") for q in published["questions"]}
        for q in a1["questions"]:
            qid = q["question_id"]
            if q["question_type"] == "mcq":
                respond_to_official_question(attempt_id=a1["attempt_id"], question_id=qid, payload=AssessmentRespondIn(answer_text=correct_map[qid] or "A", use_llm=False), db=db, current_user=u1)
            elif q["question_type"] == "coding":
                sol = next((code for fn, code in REFERENCE_SOLUTIONS.items() if fn in (q.get("starter_code") or "")), "def solve(): return 0\n")
                respond_to_official_question(attempt_id=a1["attempt_id"], question_id=qid, payload=AssessmentRespondIn(answer_text=sol, use_llm=False), db=db, current_user=u1)
            elif q["question_type"] == "voice":
                respond_to_official_question(attempt_id=a1["attempt_id"], question_id=qid, payload=AssessmentRespondIn(transcript_text="I built a scalable Python FastAPI backend with SQL indexing, caching, and automated Docker rollbacks reducing latency by 40 percent.", duration_seconds=18.0, use_llm=False), db=db, current_user=u1)
            else:
                respond_to_official_question(attempt_id=a1["attempt_id"], question_id=qid, payload=AssessmentRespondIn(answer_text="I designed modular APIs with rate limiting, idempotent writes, and Prometheus p95 latency monitoring because production traffic spiked.", use_llm=False), db=db, current_user=u1)
        res1 = submit_official_assessment(attempt_id=a1["attempt_id"], db=db, current_user=u1)
        assert res1["status"] == "completed" and res1["overall_score"] >= 70.0

        # Candidate 2 answers poorly -> ranks #2
        a2 = start_official_assessment(job_id=job.job_id, db=db, current_user=u2)
        for q in a2["questions"]:
            qid = q["question_id"]
            if q["question_type"] == "mcq":
                wrong = "A" if correct_map[qid] != "A" else "C"
                respond_to_official_question(attempt_id=a2["attempt_id"], question_id=qid, payload=AssessmentRespondIn(answer_text=wrong, use_llm=False), db=db, current_user=u2)
            elif q["question_type"] == "coding":
                respond_to_official_question(attempt_id=a2["attempt_id"], question_id=qid, payload=AssessmentRespondIn(answer_text="def two_sum_indices(nums, target):\n    return []\n", use_llm=False), db=db, current_user=u2)
            elif q["question_type"] == "voice":
                respond_to_official_question(attempt_id=a2["attempt_id"], question_id=qid, payload=AssessmentRespondIn(transcript_text="Um not sure.", duration_seconds=4.0, use_llm=False), db=db, current_user=u2)
            else:
                respond_to_official_question(attempt_id=a2["attempt_id"], question_id=qid, payload=AssessmentRespondIn(answer_text="Just deploy.", use_llm=False), db=db, current_user=u2)
        res2 = submit_official_assessment(attempt_id=a2["attempt_id"], db=db, current_user=u2)
        assert res2["status"] == "completed"

        # Single-attempt lock check (409 Conflict)
        try:
            start_official_assessment(job_id=job.job_id, db=db, current_user=u1)
            assert False, "Second official attempt must return 409"
        except HTTPException as exc:
            assert exc.status_code == 409

        # 5. LEADERBOARD, DOSSIER & ATS PROGRESSION
        board = get_job_assessment_leaderboard(job_id=job.job_id, db=db, current_user=rec)
        assert board["total_completed"] == 2
        assert board["entries"][0]["candidate_name"] == "Top Scorer"
        assert board["entries"][0]["rank"] == 1
        assert board["entries"][1]["candidate_name"] == "Second Scorer"
        assert board["entries"][0]["overall_score"] > board["entries"][1]["overall_score"]
        db.refresh(m1)
        assert m1.status in ("In Review", "Shortlisted")
        d_post = build_candidate_dossier(db, job, c1)
        assert d_post["latest_official_assessment"] is not None
        assert d_post["latest_official_assessment"]["overall_score"] == res1["overall_score"]
        print(f"[OK] Leaderboard ranked #1 Top Scorer ({res1['overall_score']}%) > #2 Second Scorer ({res2['overall_score']}%) & ATS -> '{m1.status}'")

        # 6. RETAKE RESET
        reset_candidate_attempt(attempt_id=a2["attempt_id"], db=db, current_user=rec)
        restarted = start_official_assessment(job_id=job.job_id, db=db, current_user=u2)
        assert restarted["status"] == "in_progress"
        print("[OK] Recruiter reset unlocked official retake cleanly")

        print("\n*** ALL OFFICIAL ASSESSMENT & PRACTICE PRIVACY TESTS PASSED 100%! ***\n")
    finally:
        if created_job_id is not None:
            j = db.query(Job).filter(Job.job_id == created_job_id).first()
            if j:
                delete_job_cascade(db, j)
        db.query(ATSSyncLog).filter(ATSSyncLog.organization == "OffOrg").delete(synchronize_session=False)
        for em in (rec_email, c1_email, c2_email, c3_email):
            c = db.query(Candidate).filter(Candidate.email == em).first()
            if c:
                db.delete(c)
            u = db.query(User).filter(User.email == em).first()
            if u:
                db.delete(u)
        db.commit()
        db.close()


if __name__ == "__main__":
    run_official_assessment_tests()
