from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db.session import Base


class VoiceScreeningSession(Base):
    """Stores a Voice-Based Screening session and compiled 3-criteria AI evaluation report."""

    __tablename__ = "voice_screening_sessions"

    screening_id = Column(Integer, primary_key=True, index=True)
    candidate_id = Column(Integer, ForeignKey("candidates.candidate_id"), nullable=False, index=True)
    job_id = Column(Integer, ForeignKey("jobs.job_id"), nullable=False, index=True)
    difficulty = Column(String, default="Mixed")  # Basic | Intermediate | Advanced | Mixed
    is_official = Column(Boolean, default=False, index=True)  # False = private candidate practice
    status = Column(String, default="in_progress")  # in_progress | completed
    total_questions = Column(Integer, default=0)
    answered_questions = Column(Integer, default=0)

    overall_score = Column(Float, nullable=True)
    technical_knowledge_score = Column(Float, nullable=True)
    communication_skill_score = Column(Float, nullable=True)
    confidence_score = Column(Float, nullable=True)

    avg_wpm = Column(Float, nullable=True)
    total_filler_words = Column(Integer, default=0)
    total_duration_seconds = Column(Float, default=0.0)

    readiness_level = Column(String, nullable=True)  # Interview Ready | Promising | Needs Preparation
    hiring_recommendation = Column(String, nullable=True)
    summary = Column(Text, nullable=True)
    strengths = Column(Text, nullable=True)  # JSON list
    improvement_areas = Column(Text, nullable=True)  # JSON list
    scoring_engine = Column(String, nullable=True)
    ats_synced = Column(Boolean, default=False)
    ats_status_after = Column(String, nullable=True)

    started_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    completed_at = Column(DateTime, nullable=True)

    candidate = relationship("Candidate", backref="voice_screening_sessions")
    job = relationship("Job", backref="voice_screening_sessions")
    turns = relationship(
        "VoiceScreeningTurn",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="VoiceScreeningTurn.question_index",
    )


class VoiceScreeningTurn(Base):
    """Stores a single spoken question, STT transcript, delivery diagnostics, and 3-criteria AI scores."""

    __tablename__ = "voice_screening_turns"

    turn_id = Column(Integer, primary_key=True, index=True)
    screening_id = Column(
        Integer,
        ForeignKey("voice_screening_sessions.screening_id"),
        nullable=False,
        index=True,
    )
    question_index = Column(Integer, nullable=False)
    category = Column(String, default="Technical Project")
    difficulty_level = Column(String, default="Intermediate")
    question_text = Column(Text, nullable=False)
    expected_topics = Column(Text, nullable=True)  # JSON list

    transcript_text = Column(Text, nullable=True)
    audio_filename = Column(String, nullable=True)
    duration_seconds = Column(Float, default=0.0)
    word_count = Column(Integer, default=0)
    wpm = Column(Float, nullable=True)
    filler_word_count = Column(Integer, default=0)
    filler_words_json = Column(Text, nullable=True)  # JSON dict {phrase: count}

    technical_knowledge_score = Column(Float, nullable=True)
    communication_skill_score = Column(Float, nullable=True)
    confidence_score = Column(Float, nullable=True)
    turn_score = Column(Float, nullable=True)
    feedback = Column(Text, nullable=True)
    follow_up_question = Column(Text, nullable=True)
    scoring_engine = Column(String, nullable=True)
    answered_at = Column(DateTime, nullable=True)

    session = relationship("VoiceScreeningSession", back_populates="turns")
