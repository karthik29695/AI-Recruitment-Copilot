from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db.session import Base


class ATSConnection(Base):
    """Organization-scoped ATS provider integration settings (Greenhouse, Lever, Workday, Zoho Recruit, etc.)."""

    __tablename__ = "ats_connections"

    connection_id = Column(Integer, primary_key=True, index=True)
    organization = Column(String, nullable=False, index=True)
    provider = Column(String, nullable=False, index=True)  # greenhouse | lever | workday | zoho_recruit | custom_webhook | internal_ats
    display_name = Column(String, nullable=False)
    webhook_url = Column(String, nullable=True)
    api_key_masked = Column(String, nullable=True)
    api_token = Column(Text, nullable=True)
    auto_sync_after_interview = Column(Boolean, default=True)
    is_active = Column(Boolean, default=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    last_synced_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    creator = relationship("User", backref="ats_connections")


class ATSSyncLog(Base):
    """Audit trail for every outbound/inbound ATS candidate sync, status change, and post-interview update."""

    __tablename__ = "ats_sync_logs"

    log_id = Column(Integer, primary_key=True, index=True)
    connection_id = Column(Integer, ForeignKey("ats_connections.connection_id"), nullable=True, index=True)
    organization = Column(String, nullable=False, index=True)
    direction = Column(String, default="outbound")  # outbound | inbound
    provider = Column(String, nullable=False)
    event_type = Column(String, nullable=False)  # candidate_push | batch_sync | status_sync | interview_report_sync | candidate_import | webhook_event
    job_id = Column(Integer, nullable=True, index=True)
    candidate_id = Column(Integer, nullable=True, index=True)
    match_id = Column(Integer, nullable=True, index=True)
    external_record_id = Column(String, nullable=True)
    status = Column(String, default="success")  # success | failed
    payload_summary = Column(Text, nullable=True)  # JSON snapshot
    response_message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)
