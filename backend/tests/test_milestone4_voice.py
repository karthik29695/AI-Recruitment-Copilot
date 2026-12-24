import json
import os
import sys
from unittest.mock import MagicMock, patch
from fastapi import HTTPException

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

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
from app.models.job import Job
from app.models.user import User
from app.models.voice_screening import VoiceScreeningSession, VoiceScreeningTurn
from app.schemas.recruitment import VoiceAnswerIn, VoiceScreeningCreate
from app.services import llm_matcher
from app.services.llm_matcher import transcribe_audio_bytes
from app.services.matching_engine import build_candidate_dossier, delete_job_cascade
from app.services.voice_analyzer import analyze_speech_delivery, generate_voice_screening_questions


def run_milestone4_voice_tests():
    db = SessionLocal()
    init_db(db)

    cand_email = "m4_voice_cand@voiceorg.com"
    rec_email = "m4_voice_rec@voiceorg.com"
    other_org_email = "m4_voice_other@otherorg.com"
    created_job_id = None

    try:
        print("\n=======================================================")
        print("TESTING MILESTONE 4: AI VOICE SCREENING ENGINE")
        print("=======================================================")

        # Pre-cleanup
        for em in (cand_email, rec_email, other_org_email):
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

        # 1. Speech delivery telemetry check
        filler_sample = "Um, I like, you know, basically built a model that, uh, predicts churn actually."
        del_bad = analyze_speech_delivery(filler_sample, duration_seconds=12.0)
        assert del_bad["filler_word_count"] >= 5
        assert del_bad["wpm"] > 0

        good_sample = (
            "I developed a recommendation system using collaborative filtering and matrix factorization "
            "with Python and PyTorch. To prevent cold-start issues, I blended content embeddings from FAISS. "
            "We evaluated precision at ten and offline NDCG, improving click-through rate by 18 percent in production."
        )
        del_good = analyze_speech_delivery(good_sample, duration_seconds=18.0)
        assert del_good["filler_word_count"] == 0
        assert del_good["delivery_confidence_score"] > del_bad["delivery_confidence_score"]
        print(
            f"[OK] Speech delivery telemetry verified (good conf={del_good['delivery_confidence_score']}, "
            f"filler-heavy fillers={del_bad['filler_word_count']})"
        )

        # 2. Resume-grounded spoken prompts
        prompts = generate_voice_screening_questions(
            job_title="Senior Machine Learning Engineer",
            required_skills=["Python", "PyTorch", "FAISS"],
            missing_skills=["Kubernetes"],
            candidate_projects=json.dumps([{"title": "RecSys Hybrid Engine"}]),
            difficulty="Mixed",
            num_questions=3,
        )
        assert len(prompts) == 3
        assert any("RecSys Hybrid Engine" in p["question_text"] for p in prompts)
        print("[OK] Resume-grounded voice prompts generated cleanly")

        # 3. Create Users, Job, Candidate & Match
        cand_user = User(
            email=cand_email,
            hashed_password=get_password_hash("Password123!"),
            full_name="Meera Krishnan",
            role="candidate",
            is_active=True,
        )
        rec_user = User(
            email=rec_email,
            hashed_password=get_password_hash("Password123!"),
            full_name="Voice Org Recruiter",
            role="recruiter",
            company_or_institution="VoiceOrg",
            is_active=True,
        )
        other_user = User(
            email=other_org_email,
            hashed_password=get_password_hash("Password123!"),
            full_name="Other Org Admin",
            role="admin",
            company_or_institution="OtherOrg",
            is_active=True,
        )
        db.add_all([cand_user, rec_user, other_user])
        db.commit()
        db.refresh(cand_user)
        db.refresh(rec_user)
        db.refresh(other_user)

        job = Job(
            job_title="Senior Machine Learning Engineer",
            department="AI",
            company="VoiceOrg",
            required_skills="Python, PyTorch, FAISS, MLOps",
            experience_required="2+ years",
            job_description="Build recommendation and ranking models.",
            created_by_user_id=rec_user.id,
            is_demo=False,
        )
        cand = Candidate(
            name="Meera Krishnan",
            email=cand_email,
            skills="Python, PyTorch, FAISS, SQL",
            experience="3 years",
            projects=json.dumps([{"title": "RecSys Hybrid Engine"}]),
            is_demo=False,
        )
        db.add_all([job, cand])
        db.commit()
        db.refresh(job)
        db.refresh(cand)
        created_job_id = job.job_id

        match = CandidateMatch(
            job_id=job.job_id,
            candidate_id=cand.candidate_id,
            match_score=84.0,
            hiring_score=85.5,
            status="Applied",
        )
        db.add(match)
        db.commit()
        db.refresh(match)

        # 4. Start Voice Screening Session (3 turns)
        detail = start_voice_screening_session(
            payload=VoiceScreeningCreate(job_id=job.job_id, difficulty="Mixed", num_questions=3),
            db=db,
            current_user=cand_user,
        )
        sid = detail.report.screening_id
        # Mark official directly in DB to test recruiter dossier / ATS sync behavior
        db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id == sid).update({"is_official": True})
        db.commit()
        assert len(detail.turns) == 3

        # 5. Submit Turn 1 locally (brief answer), Turn 2 & 3 with mocked 3-criteria LLM prompt
        t1 = submit_voice_turn_transcript(
            screening_id=sid,
            turn_id=detail.turns[0].turn_id,
            payload=VoiceAnswerIn(transcript_text="Uh I made a model.", duration_seconds=4.0, use_llm=False),
            db=db,
            current_user=cand_user,
        )
        assert t1.turn.turn_score < 40.0
        assert t1.session_completed is False

        mock_llm = (
            {
                "technical_knowledge_score": 91.0,
                "communication_skill_score": 89.0,
                "confidence_score": 90.0,
                "feedback": "Clear collaborative filtering architecture with measurable NDCG and CTR improvements.",
                "follow_up_question": "How did you monitor model drift in production?",
            },
            "google_gemini",
        )
        for turn in detail.turns[1:]:
            with patch("app.services.voice_analyzer.invoke_llm_json", return_value=mock_llm):
                res = submit_voice_turn_transcript(
                    screening_id=sid,
                    turn_id=turn.turn_id,
                    payload=VoiceAnswerIn(transcript_text=good_sample, duration_seconds=18.0, use_llm=True),
                    db=db,
                    current_user=cand_user,
                )
            assert res.turn.technical_knowledge_score >= 85.0
            assert res.turn.communication_skill_score >= 85.0
            assert res.turn.confidence_score >= 70.0

        # 6. Verify finalized report, ATS auto-progression, and zero-LLM dossier surfacing
        final_detail = get_voice_screening_session(screening_id=sid, db=db, current_user=rec_user)
        assert final_detail.report.status == "completed"
        assert final_detail.report.overall_score >= 60.0
        db.refresh(match)
        assert match.status in ("In Review", "Shortlisted")
        print(
            f"[OK] Voice Screening finalized ({final_detail.report.overall_score}/100, "
            f"{final_detail.report.readiness_level}) & ATS status -> '{match.status}'"
        )

        with patch.object(llm_matcher, "invoke_llm_json", side_effect=AssertionError("Must not call LLM")):
            dossier = build_candidate_dossier(db, job, cand)
        assert dossier["latest_voice_screening"] is not None
        assert dossier["latest_voice_screening"]["screening_id"] == sid
        print("[OK] Candidate dossier surfaced latest_voice_screening with zero LLM calls")

        # 7. Cross-org 403 isolation
        try:
            get_voice_screening_session(screening_id=sid, db=db, current_user=other_user)
            assert False, "Cross-org access must raise 403"
        except HTTPException as exc:
            assert exc.status_code == 403
        assert len(list_voice_screening_sessions(db=db, current_user=other_user)) == 0
        print("[OK] Cross-org 403 isolation verified")

        # 8. Cascade delete removes voice rows cleanly
        delete_job_cascade(db, job)
        created_job_id = None
        assert db.query(VoiceScreeningSession).filter(VoiceScreeningSession.screening_id == sid).first() is None
        print("[OK] delete_job_cascade cleaned up voice screening session and turns")

        # 9. Verify Gemini verbatim audio STT transcription (MIME cleanup + filler preservation + fallback)
        empty_t, empty_eng = transcribe_audio_bytes(b"", "audio/webm")
        assert empty_t is None and empty_eng == "empty_audio"

        fake_resp = MagicMock()
        fake_resp.text = "Um, I built a FastAPI and PyTorch recommendation service with FAISS."
        fake_client = MagicMock()
        fake_client.models.generate_content.return_value = fake_resp
        fake_genai_mod = MagicMock()
        fake_genai_mod.Client.return_value = fake_client
        fake_types_mod = MagicMock()
        fake_types_mod.HttpOptions.return_value = {}
        fake_types_mod.GenerateContentConfig.return_value = {}
        fake_types_mod.Part.from_bytes.return_value = {"inline": "audio"}
        fake_genai_mod.types = fake_types_mod

        with patch.object(llm_matcher, "_is_configured", return_value=True), \
             patch.dict(sys.modules, {"google": MagicMock(genai=fake_genai_mod), "google.genai": fake_genai_mod, "google.genai.types": fake_types_mod}):
            llm_matcher._llm_quota_limiter.reset()
            tr_text, tr_eng = transcribe_audio_bytes(b"RIFFfakewebm", "audio/webm;codecs=opus", "FastAPI, PyTorch, FAISS")
        assert tr_text == "Um, I built a FastAPI and PyTorch recommendation service with FAISS."
        assert "google_gemini" in tr_eng
        assert fake_types_mod.Part.from_bytes.call_args.kwargs.get("mime_type") == "audio/webm"
        print(f"[OK] Gemini verbatim STT transcription & MIME normalization verified ({tr_eng})")

        print("\n*** ALL MILESTONE 4 VOICE SCREENING TESTS PASSED 100%! ***\n")
    finally:
        if created_job_id is not None:
            j = db.query(Job).filter(Job.job_id == created_job_id).first()
            if j:
                delete_job_cascade(db, j)
        db.query(ATSSyncLog).filter(ATSSyncLog.organization == "VoiceOrg").delete(synchronize_session=False)
        c_row = db.query(Candidate).filter(Candidate.email == cand_email).first()
        if c_row:
            db.delete(c_row)
        for em in (cand_email, rec_email, other_org_email):
            u = db.query(User).filter(User.email == em).first()
            if u:
                db.delete(u)
        db.commit()
        db.close()


if __name__ == "__main__":
    run_milestone4_voice_tests()
