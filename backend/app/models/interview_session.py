from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db.session import Base


class InterviewSession(Base):
    """Stores an AI Interview Simulator session and compiled final Interview Report."""

    __tablename__ = "interview_sessions"

    session_id = Column(Integer, primary_key=True, index=True)
    candidate_id = Column(Integer, ForeignKey("candidates.candidate_id"), nullable=False, index=True)
    job_id = Column(Integer, ForeignKey("jobs.job_id"), nullable=False, index=True)
    difficulty = Column(String, default="Mixed")  # Basic | Intermediate | Advanced | Mixed
    interview_mode = Column(String, default="conversational")  # conversational | mcq | coding
    is_official = Column(Boolean, default=False, index=True)  # False = private candidate practice
    status = Column(String, default="in_progress")  # in_progress | completed
    total_questions = Column(Integer, default=0)
    answered_questions = Column(Integer, default=0)

    overall_score = Column(Float, nullable=True)
    technical_score = Column(Float, nullable=True)
    communication_score = Column(Float, nullable=True)
    problem_solving_score = Column(Float, nullable=True)
    readiness_level = Column(String, nullable=True)  # Interview Ready | Promising | Needs Preparation
    hiring_recommendation = Column(String, nullable=True)
    report_summary = Column(Text, nullable=True)
    strengths = Column(Text, nullable=True)  # JSON list
    improvement_areas = Column(Text, nullable=True)  # JSON list
    scoring_engine = Column(String, nullable=True)
    ats_synced = Column(Boolean, default=False)
    ats_status_after = Column(String, nullable=True)

    started_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    completed_at = Column(DateTime, nullable=True)

    candidate = relationship("Candidate", backref="interview_sessions")
    job = relationship("Job", backref="interview_sessions")
    turns = relationship(
        "InterviewTurn",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="InterviewTurn.question_index",
    )


class InterviewTurn(Base):
    """Stores a single question, candidate answer, rubric scores, and feedback inside a session."""

    __tablename__ = "interview_turns"

    turn_id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("interview_sessions.session_id"), nullable=False, index=True)
    question_index = Column(Integer, nullable=False)
    question_type = Column(String, default="conversational")  # conversational | mcq | coding
    category = Column(String, default="Technical")
    difficulty_level = Column(String, default="Intermediate")
    response_time = Column(String, default="3-5 min response")
    question_text = Column(Text, nullable=False)
    expected_topics = Column(Text, nullable=True)  # JSON list of concepts
    options = Column(Text, nullable=True)  # JSON list of {id, text} for MCQ
    correct_answer = Column(Text, nullable=True)  # JSON/string answer key & explanation
    starter_code = Column(Text, nullable=True)  # Starter template for coding challenge
    test_cases = Column(Text, nullable=True)  # JSON {function_name, cases:[...]}
    execution_result = Column(Text, nullable=True)  # JSON test runner output

    candidate_answer = Column(Text, nullable=True)
    score = Column(Float, nullable=True)
    technical_accuracy = Column(Float, nullable=True)
    clarity_score = Column(Float, nullable=True)
    depth_score = Column(Float, nullable=True)
    feedback = Column(Text, nullable=True)
    missed_concepts = Column(Text, nullable=True)  # JSON list
    follow_up_question = Column(Text, nullable=True)
    scoring_engine = Column(String, nullable=True)
    answered_at = Column(DateTime, nullable=True)

    session = relationship("InterviewSession", back_populates="turns")


class InterviewAnalyticsRecord(Base):
    """Persisted interview analytics snapshot per completed simulation for fast org reporting."""

    __tablename__ = "interview_analytics"

    analytics_id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("interview_sessions.session_id"), nullable=False, unique=True, index=True)
    organization = Column(String, default="Infosys", index=True)
    job_id = Column(Integer, ForeignKey("jobs.job_id"), nullable=False, index=True)
    candidate_id = Column(Integer, ForeignKey("candidates.candidate_id"), nullable=False, index=True)
    job_title = Column(String, nullable=False)
    difficulty = Column(String, default="Mixed")
    overall_score = Column(Float, nullable=False)
    technical_score = Column(Float, nullable=False)
    communication_score = Column(Float, nullable=False)
    problem_solving_score = Column(Float, nullable=False)
    readiness_level = Column(String, nullable=False)
    hiring_recommendation = Column(String, nullable=False)
    ats_status_after = Column(String, nullable=True)
    duration_seconds = Column(Integer, default=0)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)
