"""
Regression tests for resume parsing & re-upload behavior:
1. Uploading Resume A (with certifications & projects) followed by Resume B (with 0 or different certifications/projects)
   completely overwrites stale certifications and projects (never retains old resume's certifications).
2. Multi-domain resumes (e.g. HR / Management with 41+ char headings like 'CERTIFICATIONS & PROFESSIONAL DEVELOPMENT'
   and no Projects section) extract accurate certifications, skills, education, experience, and zero bogus projects.
"""

import os
import sys

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.db.session import SessionLocal
from app.db.init_db import init_db
from app.models import User, Candidate
from app.api.routes.candidate import upload_candidate_resume
from app.services.candidate_profiler import parse_candidate_profile
from app.services.resume_parser import extract_text_from_file


class DummyUploadFile:
    def __init__(self, filename: str, content: bytes):
        self.filename = filename
        self._content = content

    async def read(self) -> bytes:
        return self._content


def run_coro_sync(coro):
    """Execute an async FastAPI route without spawning a socket-backed asyncio event loop."""
    try:
        coro.send(None)
    except StopIteration as exc:
        return exc.value
    raise RuntimeError("Coroutine yielded unexpectedly")


def test_certifications_overwrite_and_hr_resume():
    db = SessionLocal()
    init_db(db)
    test_email = "test.overwrite.resume@example.com"
    created_user_id = None
    created_cand_id = None
    try:
        u = db.query(User).filter(User.email == test_email).first()
        if not u:
            u = User(
                email=test_email,
                hashed_password="dummy",
                full_name="Overwrite Test User",
                role="candidate",
                company_or_institution="Test University",
                is_active=True,
            )
            db.add(u)
            db.commit()
            db.refresh(u)
        created_user_id = u.id

        # 1. Upload Resume A with AWS cert & project
        resume_a = (
            "Overwrite Test User\n"
            "test.overwrite.resume@example.com\n"
            "SKILLS\nPython, FastAPI, Docker\n"
            "PROJECTS\n• Cloud API: Built async microservices\n"
            "CERTIFICATIONS\nAWS Certified Solutions Architect Associate\n"
        ).encode("utf-8")
        res_a = run_coro_sync(
            upload_candidate_resume(
                file=DummyUploadFile("resume_a.txt", resume_a),
                db=db,
                current_user=u,
            )
        )
        assert len(res_a.certifications) >= 1
        assert any("aws" in c.lower() for c in res_a.certifications)

        cand = db.query(Candidate).filter(Candidate.user_id == u.id).first()
        created_cand_id = cand.candidate_id

        # 2. Upload Resume B with DIFFERENT cert (and NO projects) -> old AWS cert & Cloud API project MUST be gone
        resume_b = (
            "Overwrite Test User\n"
            "test.overwrite.resume@example.com\n"
            "SKILLS\nRecruitment, HRIS, EEO\n"
            "CERTIFICATIONS & PROFESSIONAL DEVELOPMENT\n"
            "Strategic Human Resource Management – NIPM, 2024\n"
        ).encode("utf-8")
        res_b = run_coro_sync(
            upload_candidate_resume(
                file=DummyUploadFile("resume_b.txt", resume_b),
                db=db,
                current_user=u,
            )
        )
        assert res_b.certifications == ["Strategic Human Resource Management – NIPM, 2024"], f"Got: {res_b.certifications}"
        assert res_b.projects == [], f"Expected 0 projects, got: {res_b.projects}"

        # 3. Upload Resume C with ZERO certifications -> certifications MUST clear to []
        resume_c = (
            "Overwrite Test User\n"
            "test.overwrite.resume@example.com\n"
            "SKILLS\nSQL, Tableau\n"
        ).encode("utf-8")
        res_c = run_coro_sync(
            upload_candidate_resume(
                file=DummyUploadFile("resume_c.txt", resume_c),
                db=db,
                current_user=u,
            )
        )
        assert res_c.certifications == [], f"Expected empty certifications after upload C, got: {res_c.certifications}"
        print("[PASS] Re-uploading different resumes cleanly overwrites certifications and projects (zero stale persistence).")

        # 4. Verify Indian_Dummy_Employment_Equity_Manager_Resume.docx if present
        docx_path = os.path.join(backend_dir, "app", "uploads", "resumes", "Indian_Dummy_Employment_Equity_Manager_Resume.docx")
        if os.path.exists(docx_path):
            with open(docx_path, "rb") as f:
                docx_text = extract_text_from_file(f.read(), os.path.basename(docx_path))
            prof = parse_candidate_profile(docx_text, os.path.basename(docx_path))
            assert len(prof["certifications"]) == 3, f"Expected 3 certs, got {prof['certifications']}"
            assert prof["projects"] == [], f"Expected 0 bogus projects, got {prof['projects']}"
            assert prof["experience_years"] >= 8.0, f"Expected 8+ years exp, got {prof['experience']}"
            assert len(prof["skills"]) >= 8, f"Expected rich HR skills, got {prof['skills']}"
            print(f"[PASS] HR DOCX resume extracted 3 certifications, {len(prof['skills'])} skills, exp='{prof['experience']}', 0 bogus projects.")

    finally:
        for fname in ["resume_a.txt", "resume_b.txt", "resume_c.txt"]:
            p = os.path.join(backend_dir, "app", "uploads", "resumes", fname)
            if os.path.exists(p):
                os.remove(p)
        if created_cand_id:
            db.query(Candidate).filter(Candidate.candidate_id == created_cand_id).delete()
        if created_user_id:
            db.query(User).filter(User.id == created_user_id).delete()
        db.commit()
        db.close()


if __name__ == "__main__":
    test_certifications_overwrite_and_hr_resume()
