import json
import os
import sys
from unittest.mock import patch

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.api.routes.interview import (
    complete_interview_session,
    get_interview_analytics,
    get_interview_session,
    list_interview_sessions,
    run_coding_sample_tests,
    start_interview_session,
    submit_interview_answer,
)
from app.core.security import get_password_hash
from app.db.init_db import init_db
from app.db.session import SessionLocal
from app.models.ats import ATSConnection, ATSSyncLog
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.interview_session import (
    InterviewAnalyticsRecord,
    InterviewSession,
    InterviewTurn,
)
from app.models.job import Job
from app.models.user import User
from app.schemas.recruitment import InterviewAnswerIn, InterviewSessionCreate, RunCodeIn
from app.services import llm_matcher
from app.services.matching_engine import build_candidate_dossier, delete_job_cascade
from app.services.question_engine import generate_interview_questions_for_role


def run_milestone3_interview_tests():
    db = SessionLocal()
    init_db(db)

    cand_email = "m3_interview_cand@testorg.com"
    rec_email = "m3_interview_rec@testorg.com"
    created_job_id = None
    created_conn_id = None

    try:
        print("\n=======================================================")
        print("TESTING MILESTONE 3: INTERVIEW ENGINE, SIMULATOR & ANALYTICS")
        print("=======================================================")

        # Cleanup leftovers
        for email in (cand_email, rec_email):
            u = db.query(User).filter(User.email == email).first()
            if u:
                db.delete(u)
        old_c = db.query(Candidate).filter(Candidate.email == cand_email).first()
        if old_c:
            db.query(InterviewAnalyticsRecord).filter(InterviewAnalyticsRecord.candidate_id == old_c.candidate_id).delete()
            old_sess = [s.session_id for s in db.query(InterviewSession).filter(InterviewSession.candidate_id == old_c.candidate_id).all()]
            if old_sess:
                db.query(InterviewTurn).filter(InterviewTurn.session_id.in_(old_sess)).delete(synchronize_session=False)
                db.query(InterviewSession).filter(InterviewSession.session_id.in_(old_sess)).delete(synchronize_session=False)
            db.query(CandidateMatch).filter(CandidateMatch.candidate_id == old_c.candidate_id).delete()
            db.delete(old_c)
        db.commit()

        # 1. Role-Specific & Difficulty-Based Question Generation across multiple roles
        roles_to_check = [
            ("Senior Machine Learning Engineer", ["PyTorch", "FAISS", "Python"]),
            ("Backend API Engineer", ["FastAPI", "PostgreSQL", "Docker"]),
            ("Frontend React Developer", ["React", "TypeScript", "CSS"]),
            ("Cloud DevOps Engineer", ["Kubernetes", "AWS", "Terraform"]),
            ("Manager, Employment Equity", ["Employment Law", "EEO", "HR Analytics"]),
        ]
        for role_name, skills in roles_to_check:
            qs_basic = generate_interview_questions_for_role(role_name, skills, ["Redis"], difficulty="Basic", num_questions=4)
            qs_adv = generate_interview_questions_for_role(role_name, skills, ["Redis"], difficulty="Advanced", num_questions=4)
            qs_mix = generate_interview_questions_for_role(role_name, skills, ["Redis"], difficulty="Mixed", num_questions=5)
            assert len(qs_basic) == 4 and all(q["difficulty_level"] == "Basic" for q in qs_basic)
            assert len(qs_adv) == 4 and all(q["difficulty_level"] == "Advanced" for q in qs_adv)
            assert len(qs_mix) == 5 and len({q["difficulty_level"] for q in qs_mix}) >= 2
            assert len({q["question_text"] for q in qs_mix}) == 5
        print("[OK] Generated role-specific & difficulty-calibrated questions across 5 distinct job tracks")

        # 2. Create synthetic Recruiter, Candidate, Job, Match & ATS Connection
        rec_user = User(
            email=rec_email,
            hashed_password=get_password_hash("Password123!"),
            full_name="M3 Recruiter",
            role="recruiter",
            company_or_institution="TestInterviewOrg",
            is_active=True,
        )
        cand_user = User(
            email=cand_email,
            hashed_password=get_password_hash("Password123!"),
            full_name="M3 Candidate",
            role="candidate",
            company_or_institution="B.Tech CSE",
            is_active=True,
        )
        db.add_all([rec_user, cand_user])
        db.commit()
        db.refresh(rec_user)
        db.refresh(cand_user)

        cand = Candidate(
            user_id=cand_user.id,
            name="M3 Candidate",
            email=cand_email,
            skills="Python, FastAPI, FAISS, Docker",
            experience="2 years",
            projects='[{"title": "NeuralSearch Engine", "highlights": ["Reduced p95 latency by 40% using FAISS IVF"]}]',
            is_demo=False,
        )
        job = Job(
            job_title="Backend AI Platform Engineer",
            department="Platform",
            company="TestInterviewOrg",
            required_skills="Python, FastAPI, PostgreSQL, Docker, Kubernetes",
            experience_required="2+ years",
            job_description="Build resilient FastAPI microservices and AI inference pipelines.",
            created_by_user_id=rec_user.id,
            is_demo=False,
        )
        db.add_all([cand, job])
        db.commit()
        db.refresh(cand)
        db.refresh(job)
        created_job_id = job.job_id

        match = CandidateMatch(
            candidate_id=cand.candidate_id,
            job_id=job.job_id,
            match_score=84.0,
            hiring_score=85.5,
            status="Applied",
        )
        conn = ATSConnection(
            organization="TestInterviewOrg",
            provider="zoho_recruit",
            display_name="Zoho Recruit M3 Sandbox",
            auto_sync_after_interview=True,
            is_active=True,
            created_by_user_id=rec_user.id,
        )
        db.add_all([match, conn])
        db.commit()
        db.refresh(match)
        db.refresh(conn)
        created_conn_id = conn.connection_id

        # 3. Start AI Interview Simulator session (Advanced, 4 questions)
        session_detail = start_interview_session(
            payload=InterviewSessionCreate(job_id=job.job_id, difficulty="Advanced", num_questions=4, use_llm=False),
            db=db,
            current_user=cand_user,
        )
        session_id = session_detail.report.session_id
        # Mark official directly in DB to verify legacy official recruiter/ATS reporting flow
        db.query(InterviewSession).filter(InterviewSession.session_id == session_id).update({"is_official": True})
        db.commit()
        assert session_detail.report.status == "in_progress"
        assert len(session_detail.turns) == 4
        assert all(t.difficulty_level == "Advanced" for t in session_detail.turns)
        print(f"[OK] Started InterviewSession #{session_id} with {len(session_detail.turns)} Advanced turns")

        # 4. Submit answers: first weak/short answer, then strong technical/STAR answers via guarded LLM mock
        res_short = submit_interview_answer(
            session_id=session_id,
            payload=InterviewAnswerIn(turn_id=session_detail.turns[0].turn_id, answer_text="Just use FastAPI.", use_llm=False),
            db=db,
            current_user=cand_user,
        )
        assert res_short.turn.score is not None and res_short.turn.score < 40.0
        assert res_short.session_completed is False
        print(f"[OK] Brief answer scored realistically low ({res_short.turn.score}/100)")

        mock_llm_payload = (
            {
                "technical_accuracy": 92.0,
                "clarity_score": 88.0,
                "depth_score": 90.0,
                "feedback": "Strong production architecture with p95 telemetry, backoff retries, and Kubernetes rollout gates.",
                "missed_concepts": [],
                "follow_up_question": "How do you validate schema compatibility during canary rollbacks?",
            },
            "google_gemini",
        )
        strong_answer = (
            "In my NeuralSearch Engine service with FastAPI and Docker, we implemented sliding-window rate limiting, "
            "asynchronous worker queues with idempotency keys, circuit breakers, connection pooling, and Prometheus p95 "
            "latency alerts because downstream vector queries experienced bursty traffic, reducing failures by 40%."
        )
        for turn in session_detail.turns[1:]:
            with patch("app.services.interview_evaluator.invoke_llm_json", return_value=mock_llm_payload):
                ans_res = submit_interview_answer(
                    session_id=session_id,
                    payload=InterviewAnswerIn(turn_id=turn.turn_id, answer_text=strong_answer, use_llm=True),
                    db=db,
                    current_user=cand_user,
                )
            assert ans_res.turn.score >= 80.0

        # 5. Verify auto-finalized Interview Report + Post-Interview ATS Status Sync + Analytics Data Storage
        final_detail = get_interview_session(session_id=session_id, db=db, current_user=cand_user)
        assert final_detail.report.status == "completed"
        assert final_detail.report.overall_score is not None and final_detail.report.overall_score >= 65.0
        assert final_detail.report.ats_synced is True
        db.refresh(match)
        assert match.status in ("In Review", "Shortlisted"), f"Expected ATS status update, got {match.status}"
        print(
            f"[OK] Interview Report compiled ({final_detail.report.overall_score}/100, {final_detail.report.readiness_level}) "
            f"& ATS status progressed to '{match.status}'"
        )

        # Verify Zoho Recruit audit log emitted automatically after interview completion
        zoho_logs = (
            db.query(ATSSyncLog)
            .filter(ATSSyncLog.connection_id == created_conn_id, ATSSyncLog.event_type == "interview_report_sync")
            .all()
        )
        assert len(zoho_logs) >= 1
        print("[OK] Post-interview Zoho Recruit sync event logged cleanly")

        # 6. Verify Recruiter/Admin Analytics Data Storage & Dossier zero-LLM integration
        rec_analytics = get_interview_analytics(db=db, current_user=rec_user)
        assert rec_analytics.completed_sessions >= 1
        assert rec_analytics.avg_overall_score > 0
        print(f"[OK] Interview Analytics Data Storage returned {rec_analytics.completed_sessions} session(s), avg={rec_analytics.avg_overall_score}")

        with patch.object(llm_matcher, "invoke_llm_json", side_effect=AssertionError("Must not call LLM on dossier read")):
            dossier = build_candidate_dossier(db, job, cand)
        assert dossier["latest_interview_report"] is not None
        assert dossier["latest_interview_report"]["session_id"] == session_id
        print("[OK] build_candidate_dossier surfaced latest_interview_report with zero LLM calls")

        # 7. Verify Technical MCQ Simulation Mode (Wrong + Right choices -> Auto-grading & Report)
        mcq_session = start_interview_session(
            payload=InterviewSessionCreate(
                job_id=job.job_id,
                difficulty="Mixed",
                interview_mode="mcq",
                num_questions=3,
                use_llm=False,
            ),
            db=db,
            current_user=cand_user,
        )
        mcq_sid = mcq_session.report.session_id
        assert mcq_session.report.interview_mode == "mcq"
        assert len(mcq_session.turns) >= 3
        assert all(t.question_type == "mcq" and len(t.options) == 4 for t in mcq_session.turns)

        for idx, t in enumerate(mcq_session.turns):
            db_turn = db.query(InterviewTurn).filter(InterviewTurn.turn_id == t.turn_id).first()
            corr_opt = json.loads(db_turn.correct_answer)["correct_option"]
            if idx == 0:
                wrong_opt = "A" if corr_opt != "A" else "B"
                res_mcq_wrong = submit_interview_answer(
                    session_id=mcq_sid,
                    payload=InterviewAnswerIn(turn_id=t.turn_id, answer_text=wrong_opt, use_llm=False),
                    db=db,
                    current_user=cand_user,
                )
                assert res_mcq_wrong.turn.score < 35.0
                assert corr_opt in res_mcq_wrong.turn.feedback
            else:
                res_mcq_right = submit_interview_answer(
                    session_id=mcq_sid,
                    payload=InterviewAnswerIn(turn_id=t.turn_id, answer_text=corr_opt, use_llm=False),
                    db=db,
                    current_user=cand_user,
                )
                assert res_mcq_right.turn.score >= 95.0

        mcq_final = get_interview_session(session_id=mcq_sid, db=db, current_user=cand_user)
        assert mcq_final.report.status == "completed"
        assert mcq_final.report.interview_mode == "mcq"
        assert mcq_final.report.overall_score is not None and mcq_final.report.overall_score >= 60.0
        print(f"[OK] Technical MCQ mode completed ({mcq_final.report.overall_score}/100 across {len(mcq_session.turns)} MCQs)")

        # 8. Verify Live Python Coding Challenge Mode (AST Security Guard + Run Sample Tests + Final Grading)
        coding_session = start_interview_session(
            payload=InterviewSessionCreate(
                job_id=job.job_id,
                difficulty="Basic",
                interview_mode="coding",
                num_questions=2,
                use_llm=False,
            ),
            db=db,
            current_user=cand_user,
        )
        coding_sid = coding_session.report.session_id
        assert coding_session.report.interview_mode == "coding"
        assert len(coding_session.turns) >= 1
        assert all(t.question_type == "coding" and t.starter_code for t in coding_session.turns)

        first_coding_turn = coding_session.turns[0]
        # Verify AST security guard blocks unsafe imports before subprocess execution
        sec_res = run_coding_sample_tests(
            session_id=coding_sid,
            payload=RunCodeIn(turn_id=first_coding_turn.turn_id, code="import os\nos.system('whoami')\n"),
            db=db,
            current_user=cand_user,
        )
        assert sec_res.security_error is not None
        assert sec_res.passed_count == 0
        print(f"[OK] Coding sandbox AST security guard blocked unsafe code ({sec_res.security_error})")

        solutions = {
            "compute_f1_score": (
                "def compute_f1_score(tp: int, fp: int, fn: int) -> float:\n"
                "    if (tp + fp) == 0 or (tp + fn) == 0:\n"
                "        return 0.0\n"
                "    p = tp / (tp + fp)\n"
                "    r = tp / (tp + fn)\n"
                "    if (p + r) == 0:\n"
                "        return 0.0\n"
                "    return round(2 * p * r / (p + r), 4)\n"
            ),
            "cosine_similarity": (
                "import math\n"
                "def cosine_similarity(vec_a: list, vec_b: list) -> float:\n"
                "    if not vec_a or not vec_b:\n"
                "        return 0.0\n"
                "    dot = sum(a * b for a, b in zip(vec_a, vec_b))\n"
                "    na = math.sqrt(sum(a * a for a in vec_a))\n"
                "    nb = math.sqrt(sum(b * b for b in vec_b))\n"
                "    if na == 0 or nb == 0:\n"
                "        return 0.0\n"
                "    return round(dot / (na * nb), 4)\n"
            ),
            "top_k_similar_candidates": (
                "def top_k_similar_candidates(query_skills: list, candidates: list, k: int) -> list:\n"
                "    q = {s.lower() for s in query_skills}\n"
                "    scored = []\n"
                "    for c in candidates:\n"
                "        cs = {s.lower() for s in c.get('skills', [])}\n"
                "        union = q | cs\n"
                "        sim = len(q & cs) / len(union) if union else 0.0\n"
                "        scored.append((-sim, c['name']))\n"
                "    scored.sort()\n"
                "    return [name for _, name in scored[:k]]\n"
            ),
            "two_sum_indices": (
                "def two_sum_indices(nums: list, target: int) -> list:\n"
                "    seen = {}\n"
                "    for i, n in enumerate(nums):\n"
                "        if (target - n) in seen:\n"
                "            return [seen[target - n], i]\n"
                "        seen[n] = i\n"
                "    return []\n"
            ),
            "is_valid_brackets": (
                "def is_valid_brackets(s: str) -> bool:\n"
                "    pairs = {')': '(', '}': '{', ']': '['}\n"
                "    st = []\n"
                "    for ch in s:\n"
                "        if ch in '({[':\n"
                "            st.append(ch)\n"
                "        elif ch in pairs:\n"
                "            if not st or st.pop() != pairs[ch]:\n"
                "                return False\n"
                "    return len(st) == 0\n"
            ),
            "allow_requests": (
                "from collections import deque\n"
                "def allow_requests(timestamps: list, max_calls: int, window: int) -> list:\n"
                "    q = deque()\n"
                "    out = []\n"
                "    for t in timestamps:\n"
                "        while q and q[0] <= t - window:\n"
                "            q.popleft()\n"
                "        if len(q) < max_calls:\n"
                "            q.append(t)\n"
                "            out.append(True)\n"
                "        else:\n"
                "            out.append(False)\n"
                "    return out\n"
            ),
        }

        from tests.coding_ref_solutions import REFERENCE_SOLUTIONS
        for t in coding_session.turns:
            sol_code = next(
                (code for fn_name, code in REFERENCE_SOLUTIONS.items() if fn_name in (t.starter_code or "")),
                "",
            )
            assert sol_code, f"No matching test solution found for starter: {t.starter_code}"
            sample_run = run_coding_sample_tests(
                session_id=coding_sid,
                payload=RunCodeIn(turn_id=t.turn_id, code=sol_code),
                db=db,
                current_user=cand_user,
            )
            assert sample_run.total_count >= 1
            assert sample_run.passed_count == sample_run.total_count
            sub_res = submit_interview_answer(
                session_id=coding_sid,
                payload=InterviewAnswerIn(turn_id=t.turn_id, answer_text=sol_code, use_llm=False),
                db=db,
                current_user=cand_user,
            )
            assert sub_res.turn.score >= 90.0
            assert sub_res.turn.execution_result is not None
            assert sub_res.turn.execution_result["passed_count"] == sub_res.turn.execution_result["total_count"]

        coding_final = get_interview_session(session_id=coding_sid, db=db, current_user=cand_user)
        assert coding_final.report.status == "completed"
        assert coding_final.report.interview_mode == "coding"
        assert coding_final.report.overall_score is not None and coding_final.report.overall_score >= 90.0
        print(f"[OK] Live Python Coding sandbox passed all test cases & scored {coding_final.report.overall_score}/100")

        print("\n*** ALL MILESTONE 3 INTERVIEW TESTS PASSED 100%! ***\n")
    finally:
        if created_job_id is not None:
            j = db.query(Job).filter(Job.job_id == created_job_id).first()
            if j:
                delete_job_cascade(db, j)
        db.query(ATSSyncLog).filter(ATSSyncLog.organization == "TestInterviewOrg").delete(synchronize_session=False)
        if created_conn_id is not None:
            c_conn = db.query(ATSConnection).filter(ATSConnection.connection_id == created_conn_id).first()
            if c_conn:
                db.delete(c_conn)
        c_row = db.query(Candidate).filter(Candidate.email == cand_email).first()
        if c_row:
            db.query(InterviewAnalyticsRecord).filter(InterviewAnalyticsRecord.candidate_id == c_row.candidate_id).delete()
            sess_ids = [
                s.session_id
                for s in db.query(InterviewSession).filter(InterviewSession.candidate_id == c_row.candidate_id).all()
            ]
            if sess_ids:
                db.query(InterviewTurn).filter(InterviewTurn.session_id.in_(sess_ids)).delete(synchronize_session=False)
                db.query(InterviewSession).filter(InterviewSession.session_id.in_(sess_ids)).delete(synchronize_session=False)
            db.delete(c_row)
        for email in (cand_email, rec_email):
            u = db.query(User).filter(User.email == email).first()
            if u:
                db.delete(u)
        db.commit()
        db.close()


if __name__ == "__main__":
    run_milestone3_interview_tests()
