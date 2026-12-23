import json
import os
import sys
from fastapi import HTTPException
from unittest.mock import MagicMock, patch

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.api.routes.ats import (
    batch_sync_job_candidates_to_ats,
    create_ats_connection,
    export_ats_pipeline_csv,
    handle_ats_webhook_status_update,
    import_candidate_via_ats,
    list_ats_connections,
    list_ats_pipeline_matches,
    list_ats_sync_logs,
    list_supported_ats_providers,
    sync_candidate_match_to_ats,
    toggle_ats_connection,
)
from app.core.security import get_password_hash
from app.db.init_db import init_db
from app.db.session import SessionLocal
from app.models.ats import ATSConnection, ATSSyncLog
from app.models.candidate import Candidate
from app.models.candidate_match import CandidateMatch
from app.models.job import Job
from app.models.user import User
from app.schemas.recruitment import (
    ATSConnectionCreate,
    ATSImportCandidateIn,
    ATSWebhookStatusIn,
)
from app.services.ats_connector import _build_provider_payload, _deliver_webhook_if_configured
from app.services.matching_engine import delete_job_cascade


def run_milestone3_ats_tests():
    db = SessionLocal()
    init_db(db)

    admin_email = "m3_ats_admin@acmeats.com"
    cand_email = "m3_ats_imported@acmeats.com"
    created_job_id = None
    conn_ids = []

    try:
        print("\n=======================================================")
        print("TESTING MILESTONE 3: MULTI-PROVIDER ATS INTEGRATION API")
        print("=======================================================")

        # Clean leftovers
        u_old = db.query(User).filter(User.email == admin_email).first()
        if u_old:
            db.delete(u_old)
        c_old = db.query(Candidate).filter(Candidate.email == cand_email).first()
        if c_old:
            db.query(CandidateMatch).filter(CandidateMatch.candidate_id == c_old.candidate_id).delete()
            db.delete(c_old)
        db.query(ATSSyncLog).filter(ATSSyncLog.organization == "AcmeATS").delete(synchronize_session=False)
        db.query(ATSConnection).filter(ATSConnection.organization == "AcmeATS").delete(synchronize_session=False)
        db.commit()

        # 1. Verify all named providers exist
        provs = {p.id for p in list_supported_ats_providers()}
        for required_provider in ("greenhouse", "lever", "workday", "zoho_recruit", "custom_webhook", "internal_ats"):
            assert required_provider in provs, f"Missing provider {required_provider}"
        print(f"[OK] Supported ATS providers verified: {sorted(provs)}")

        # 2. Setup organization Admin & Job
        admin_user = User(
            email=admin_email,
            hashed_password=get_password_hash("Password123!"),
            full_name="ATS Org Admin",
            role="admin",
            company_or_institution="AcmeATS",
            is_active=True,
        )
        db.add(admin_user)
        db.commit()
        db.refresh(admin_user)

        job = Job(
            job_title="Senior Cloud Infrastructure Engineer",
            department="Cloud",
            company="AcmeATS",
            required_skills="Python, Kubernetes, Docker, AWS, Terraform",
            experience_required="4+ years",
            job_description="Manage Kubernetes multi-region clusters.",
            created_by_user_id=admin_user.id,
            is_demo=False,
        )
        db.add(job)
        db.commit()
        db.refresh(job)
        created_job_id = job.job_id

        # 3. Register Greenhouse, Lever, Workday & Zoho Recruit connections
        for prov, label in [
            ("greenhouse", "Greenhouse Recruiting"),
            ("lever", "Lever Enterprise"),
            ("workday", "Workday HCM"),
            ("zoho_recruit", "Zoho Recruit APAC"),
        ]:
            conn_out = create_ats_connection(
                payload=ATSConnectionCreate(
                    provider=prov,
                    display_name=label,
                    api_key="secret-token-xyz123",
                    auto_sync_after_interview=True,
                ),
                db=db,
                current_user=admin_user,
            )
            conn_ids.append(conn_out.connection_id)
            assert conn_out.api_key_masked == "sec...123"

        listed_conns = list_ats_connections(db=db, current_user=admin_user)
        assert len(listed_conns) == 4
        print("[OK] Registered Greenhouse, Lever, Workday & Zoho Recruit ATS connections")

        # 4. Inbound Candidate Import from Zoho Recruit
        imp = import_candidate_via_ats(
            payload=ATSImportCandidateIn(
                provider="zoho_recruit",
                name="Priya Nair",
                email=cand_email,
                skills="Python, Kubernetes, Docker, AWS",
                experience="5 years",
                job_id=job.job_id,
                connection_id=conn_ids[-1],
            ),
            db=db,
            current_user=admin_user,
        )
        assert imp["status"] == "success" and imp["match_id"] is not None
        match_id = imp["match_id"]
        cand = db.query(Candidate).filter(Candidate.candidate_id == imp["candidate_id"]).first()
        match = db.query(CandidateMatch).filter(CandidateMatch.match_id == match_id).first()
        print(f"[OK] Imported candidate '{cand.name}' via Zoho Recruit (match_score={match.match_score}%)")

        # 5. Verify provider-specific JSON payload schemas for Greenhouse, Lever, Workday & Zoho Recruit
        gh_payload = _build_provider_payload("greenhouse", "candidate_push", cand, job, match)
        lv_payload = _build_provider_payload("lever", "candidate_push", cand, job, match)
        wd_payload = _build_provider_payload("workday", "candidate_push", cand, job, match)
        zr_payload = _build_provider_payload("zoho_recruit", "candidate_push", cand, job, match)
        assert "application" in gh_payload["payload"]
        assert "opportunityId" in lv_payload["data"]
        assert "RecruitingProspect" in wd_payload
        assert zr_payload["module"] == "Candidates"
        print("[OK] Provider-specific payload builders validated for all 4 external ATS formats")

        # 6. Outbound single-match sync & batch requisition sync
        sync_logs = sync_candidate_match_to_ats(match_id=match_id, connection_id=None, db=db, current_user=admin_user)
        assert len(sync_logs) == 4
        batch_res = batch_sync_job_candidates_to_ats(job_id=job.job_id, connection_id=None, db=db, current_user=admin_user)
        assert batch_res["candidates_synced"] == 1 and batch_res["sync_events_logged"] == 4
        print("[OK] Outbound candidate sync & batch requisition sync succeeded across all 4 ATS connectors")

        # 7. Inbound Webhook Stage Update
        wh_res = handle_ats_webhook_status_update(
            payload=ATSWebhookStatusIn(
                provider="greenhouse",
                match_id=match_id,
                new_status="Interview Scheduled",
                notes="Synced from Greenhouse pipeline",
            ),
            db=db,
            current_user=admin_user,
        )
        assert wh_res["new_status"] == "Interview Scheduled"
        db.refresh(match)
        assert match.status == "Interview Scheduled"
        print("[OK] Inbound Greenhouse webhook updated match status -> 'Interview Scheduled'")

        # 8. Cross-company isolation & Candidate 403 restriction
        cand_user = db.query(User).filter(User.role == "candidate").first()
        try:
            list_ats_connections(db=db, current_user=cand_user)
            assert False, "Candidate should be denied access to ATS endpoints"
        except HTTPException as exc:
            assert exc.status_code == 403

        infosys_admin = db.query(User).filter(User.email == "hr@infosys.com").first()
        try:
            toggle_ats_connection(connection_id=conn_ids[0], db=db, current_user=infosys_admin)
            assert False, "Cross-org toggle must raise 403"
        except HTTPException as exc:
            assert exc.status_code == 403

        audit_logs = list_ats_sync_logs(limit=50, db=db, current_user=admin_user)
        assert len(audit_logs) >= 10
        print(f"[OK] Verified {len(audit_logs)} ATS audit logs & strict 403 org isolation")

        # 9. Zero-config free ATS UX: friendly pipeline match dropdown + free CSV export
        free_conn = create_ats_connection(
            payload=ATSConnectionCreate(
                provider="internal_ats",
                display_name="Free Internal Pipeline",
                webhook_url=None,
                api_key=None,
                auto_sync_after_interview=True,
            ),
            db=db,
            current_user=admin_user,
        )
        conn_ids.append(free_conn.connection_id)
        assert free_conn.webhook_url is None
        assert free_conn.api_key_masked is None

        pipeline_items = list_ats_pipeline_matches(db=db, current_user=admin_user)
        assert any(item["match_id"] == match_id and item["candidate_name"] for item in pipeline_items)

        csv_resp = export_ats_pipeline_csv(db=db, current_user=admin_user)
        csv_body = csv_resp.body.decode("utf-8")
        assert "Candidate Name" in csv_body
        assert cand_email in csv_body
        print("[OK] Zero-webhook free ATS connector, friendly pipeline list, & CSV export verified")

        # 10. Organization credential upsert + Bearer auth header dispatch
        updated_gh = create_ats_connection(
            payload=ATSConnectionCreate(
                provider="greenhouse",
                display_name="Greenhouse Production",
                webhook_url="https://hooks.acmeats.example/greenhouse",
                api_key="gh_live_token_998877",
                auto_sync_after_interview=True,
            ),
            db=db,
            current_user=admin_user,
        )
        assert updated_gh.connection_id == conn_ids[0], "Should upsert existing Greenhouse connection without duplicating"
        assert updated_gh.webhook_url == "https://hooks.acmeats.example/greenhouse"
        assert updated_gh.api_key_masked == "gh_...877"

        gh_model = db.query(ATSConnection).filter(ATSConnection.connection_id == updated_gh.connection_id).first()
        mock_resp = MagicMock()
        mock_resp.status = 200
        mock_ctx = MagicMock()
        mock_ctx.__enter__.return_value = mock_resp
        with patch("app.services.ats_connector.urllib.request.urlopen", return_value=mock_ctx) as mock_open:
            st, msg = _deliver_webhook_if_configured(gh_model, "greenhouse", {"test": True})
            assert st == "success" and "HTTP 200" in msg
            sent_req = mock_open.call_args[0][0]
            assert sent_req.headers.get("Authorization") == "Bearer gh_live_token_998877"
            assert sent_req.headers.get("X-ats-provider") == "greenhouse" or sent_req.headers.get("X-ATS-Provider") == "greenhouse"
        print("[OK] Organization ATS credential upsert & Bearer auth header verified")

        print("\n*** ALL MILESTONE 3 ATS TESTS PASSED 100%! ***\n")
    finally:
        if created_job_id is not None:
            j = db.query(Job).filter(Job.job_id == created_job_id).first()
            if j:
                delete_job_cascade(db, j)
        db.query(ATSSyncLog).filter(ATSSyncLog.organization == "AcmeATS").delete(synchronize_session=False)
        for cid in conn_ids:
            c = db.query(ATSConnection).filter(ATSConnection.connection_id == cid).first()
            if c:
                db.delete(c)
        c_row = db.query(Candidate).filter(Candidate.email == cand_email).first()
        if c_row:
            db.delete(c_row)
        u_row = db.query(User).filter(User.email == admin_email).first()
        if u_row:
            db.delete(u_row)
        db.commit()
        db.close()


if __name__ == "__main__":
    run_milestone3_ats_tests()
