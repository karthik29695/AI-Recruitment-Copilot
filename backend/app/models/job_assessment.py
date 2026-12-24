from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from app.db.session import Base


class JobAssessment(Base):
    """Fixed, official mixed-format assessment authored & published per job requisition."""

    __tablename__ = "job_assessments"

    assessment_id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.job_id"), nullable=False, unique=True, index=True)
    organization = Column(String, nullable=False, index=True)
    title = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    difficulty = Column(String, default="Mixed")  # Basic | Intermediate | Advanced | Mixed
    time_limit_minutes = Column(Integer, nullable=True)  # Optional countdown timer (None = untimed)
    passing_score = Column(Float, default=60.0)
    status = Column(String, default="draft", index=True)  # draft | published | closed
    require_applied = Column(Boolean, default=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    published_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    job = relationship("Job", backref="official_assessment")
    questions = relationship(
        "JobAssessmentQuestion",
        back_populates="assessment",
        cascade="all, delete-orphan",
        order_by="JobAssessmentQuestion.order_index",
    )
    attempts = relationship(
        "AssessmentAttempt",
        back_populates="assessment",
        cascade="all, delete-orphan",
    )


class JobAssessmentQuestion(Base):
    """A single question inside an official JobAssessment (mcq | voice | coding | conversational)."""

    __tablename__ = "job_assessment_questions"

    question_id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("job_assessments.assessment_id"), nullable=False, index=True)
    order_index = Column(Integer, default=0, nullable=False)
    question_type = Column(String, nullable=False, default="conversational")  # mcq | voice | coding | conversational
    category = Column(String, default="Technical")
    difficulty_level = Column(String, default="Intermediate")
    points = Column(Float, default=10.0, nullable=False)
    question_text = Column(Text, nullable=False)
    expected_topics = Column(Text, nullable=True)  # JSON list[str]
    options = Column(Text, nullable=True)  # JSON list[{id, text}] for MCQ
    correct_option = Column(Text, nullable=True)  # JSON {correct_option, explanation} for MCQ (stripped for candidates)
    starter_code = Column(Text, nullable=True)  # Starter Python code for coding questions
    test_spec = Column(Text, nullable=True)  # JSON {function_name, sample_cases, test_cases}
    source = Column(String, default="custom")  # ai_generated | custom | bank

    assessment = relationship("JobAssessment", back_populates="questions")


class AssessmentAttempt(Base):
    """A candidate's single official attempt at a JobAssessment (powers the ranked Leaderboard)."""

    __tablename__ = "assessment_attempts"
    __table_args__ = (
        UniqueConstraint("assessment_id", "candidate_id", name="uq_assessment_candidate_attempt"),
    )

    attempt_id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("job_assessments.assessment_id"), nullable=False, index=True)
    job_id = Column(Integer, ForeignKey("jobs.job_id"), nullable=False, index=True)
    candidate_id = Column(Integer, ForeignKey("candidates.candidate_id"), nullable=False, index=True)
    status = Column(String, default="in_progress", index=True)  # in_progress | completed

    total_points_possible = Column(Float, default=0.0)
    total_points_earned = Column(Float, default=0.0)
    overall_score = Column(Float, nullable=True)  # 0..100 weighted percentage

    mcq_score = Column(Float, nullable=True)
    voice_score = Column(Float, nullable=True)
    coding_score = Column(Float, nullable=True)
    written_score = Column(Float, nullable=True)

    avg_wpm = Column(Float, nullable=True)
    total_filler_words = Column(Integer, default=0)

    readiness_level = Column(String, nullable=True)  # Interview Ready | Promising | Needs Preparation
    hiring_recommendation = Column(String, nullable=True)
    summary = Column(Text, nullable=True)
    strengths = Column(Text, nullable=True)  # JSON list
    improvement_areas = Column(Text, nullable=True)  # JSON list
    ats_synced = Column(Boolean, default=False)
    ats_status_after = Column(String, nullable=True)

    started_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    completed_at = Column(DateTime, nullable=True)
    duration_seconds = Column(Float, default=0.0)

    assessment = relationship("JobAssessment", back_populates="attempts")
    candidate = relationship("Candidate", backref="assessment_attempts")
    job = relationship("Job", backref="assessment_attempts")
    responses = relationship(
        "AssessmentResponse",
        back_populates="attempt",
        cascade="all, delete-orphan",
        order_by="AssessmentResponse.question_index",
    )


class AssessmentResponse(Base):
    """Stores a candidate's graded response for one question in an official AssessmentAttempt."""

    __tablename__ = "assessment_responses"

    response_id = Column(Integer, primary_key=True, index=True)
    attempt_id = Column(Integer, ForeignKey("assessment_attempts.attempt_id"), nullable=False, index=True)
    question_id = Column(Integer, ForeignKey("job_assessment_questions.question_id"), nullable=False, index=True)
    question_index = Column(Integer, nullable=False, default=0)
    question_type = Column(String, nullable=False, default="conversational")

    answer_text = Column(Text, nullable=True)  # MCQ id, Python code, or written answer
    transcript_text = Column(Text, nullable=True)  # Voice STT transcript
    audio_filename = Column(String, nullable=True)  # Optional .webm clip filename
    duration_seconds = Column(Float, default=0.0)
    word_count = Column(Integer, default=0)
    wpm = Column(Float, nullable=True)
    filler_word_count = Column(Integer, default=0)
    filler_words_json = Column(Text, nullable=True)
    execution_result = Column(Text, nullable=True)  # JSON coding test output

    points_possible = Column(Float, default=10.0)
    points_earned = Column(Float, default=0.0)
    score_pct = Column(Float, nullable=True)  # 0..100
    technical_score = Column(Float, nullable=True)
    communication_score = Column(Float, nullable=True)
    confidence_score = Column(Float, nullable=True)
    feedback = Column(Text, nullable=True)
    follow_up_question = Column(Text, nullable=True)
    scoring_engine = Column(String, nullable=True)
    answered_at = Column(DateTime, nullable=True)

    attempt = relationship("AssessmentAttempt", back_populates="responses")
    question = relationship("JobAssessmentQuestion")
