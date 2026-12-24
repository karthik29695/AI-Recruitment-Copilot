from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text

from app.db.session import Base


class UserFeedback(Base):
    """Captures real user satisfaction ratings (1-5 stars) for transparent CSAT analytics."""

    __tablename__ = "user_feedback"

    feedback_id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    organization = Column(String, default="Infosys", index=True)
    role = Column(String, default="recruiter")
    rating = Column(Integer, nullable=False)  # 1..5
    category = Column(String, default="overall")  # overall | matching | voice_screening | interview | dashboard
    comment = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
