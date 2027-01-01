from pydantic import BaseModel
from typing import Optional, List, Any
from datetime import datetime

class JobCreate(BaseModel):
    job_title: str
    department: Optional[str] = "Engineering"
    company: Optional[str] = None
    required_skills: str  # Comma-separated or bullet list
    experience_required: Optional[str] = "3+ years"
    job_description: Optional[str] = ""

class JobOut(BaseModel):
    job_id: int
    job_title: str
    department: Optional[str] = None
    company: Optional[str] = None
    required_skills: Optional[str] = None
    experience_required: Optional[str] = None
    job_description: Optional[str] = None
    created_at: Optional[datetime] = None
    applicants_count: int = 0

    class Config:
        from_attributes = True

class CandidateSimpleOut(BaseModel):
    candidate_id: int
    name: str
    email: str
    phone: Optional[str] = None
    education: Optional[str] = None
    experience: Optional[str] = None
    skills: Optional[str] = None
    projects: Optional[str] = None
    certifications: Optional[str] = None
    resume_path: Optional[str] = None

    class Config:
        from_attributes = True

class CandidateSkillsUpdate(BaseModel):
    skills: List[str]

class LearningRecommendationItem(BaseModel):
    skill: str
    course_title: str
    provider: Optional[str] = None
    priority: str = "High"
    estimated_duration: Optional[str] = None
    resource_type: Optional[str] = None

class CandidateMatchItem(BaseModel):
    rank: Optional[int] = None
    match_id: Optional[int] = None
    candidate_id: int
    name: str
    email: str
    experience: Optional[str] = None
    education: Optional[str] = None
    resume_path: Optional[str] = None
    key_skills: List[str] = []
    match_score: float
    hiring_score: float
    interview_score: Optional[float] = None
    skill_match_score: Optional[float] = None
    experience_match_score: Optional[float] = None
    semantic_similarity: Optional[float] = None
    scoring_engine: Optional[str] = None
    status: str
    recommendation: str
    recommendation_badge: str

class QuestionItem(BaseModel):
    question_text: str
    difficulty_level: str
    category: str
    response_time: str
    question_type: str = "conversational"
    expected_topics: List[str] = []
    options: List[dict] = []
    starter_code: Optional[str] = None
    starter_codes: dict = {}
    sample_cases: List[dict] = []
    source: Optional[str] = None


class InterviewReportOut(BaseModel):
    session_id: int
    candidate_id: int
    candidate_name: str
    job_id: int
    job_title: str
    difficulty: str
    interview_mode: str = "conversational"
    is_official: bool = False
    status: str
    total_questions: int
    answered_questions: int
    overall_score: Optional[float] = None
    technical_score: Optional[float] = None
    communication_score: Optional[float] = None
    problem_solving_score: Optional[float] = None
    readiness_level: Optional[str] = None
    hiring_recommendation: Optional[str] = None
    report_summary: Optional[str] = None
    strengths: List[str] = []
    improvement_areas: List[str] = []
    scoring_engine: Optional[str] = None
    ats_synced: bool = False
    ats_status_after: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


class VoiceScreeningReportOut(BaseModel):
    screening_id: int
    candidate_id: int
    candidate_name: str
    job_id: int
    job_title: str
    difficulty: str = "Mixed"
    is_official: bool = False
    status: str
    total_questions: int = 0
    answered_questions: int = 0
    overall_score: Optional[float] = None
    technical_knowledge_score: Optional[float] = None
    communication_skill_score: Optional[float] = None
    confidence_score: Optional[float] = None
    avg_wpm: Optional[float] = None
    total_filler_words: int = 0
    total_duration_seconds: float = 0.0
    readiness_level: Optional[str] = None
    hiring_recommendation: Optional[str] = None
    summary: Optional[str] = None
    strengths: List[str] = []
    improvement_areas: List[str] = []
    scoring_engine: Optional[str] = None
    ats_synced: bool = False
    ats_status_after: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


class CandidateDetailedEvaluation(BaseModel):
    candidate: CandidateSimpleOut
    job_id: int
    job_title: str
    match_score: float
    hiring_score: float
    skill_match_score: Optional[float] = None
    experience_match_score: Optional[float] = None
    semantic_similarity: Optional[float] = None
    scoring_engine: Optional[str] = None
    status: str
    recommendation: str
    recommendation_badge: str
    matched_skills: List[str]
    missing_skills: List[str]
    extra_skills: List[str]
    recommendation_notes: str
    recommended_courses: List[str]
    learning_recommendations: List[LearningRecommendationItem] = []
    questions: List[QuestionItem]
    latest_interview_report: Optional[InterviewReportOut] = None
    latest_voice_screening: Optional[VoiceScreeningReportOut] = None
    latest_official_assessment: Optional[dict] = None

class SkillGapReportOut(BaseModel):
    candidate_id: int
    candidate_name: str
    job_id: int
    job_title: str
    match_score: float
    hiring_score: float
    skill_match_score: Optional[float] = None
    experience_match_score: Optional[float] = None
    semantic_similarity: Optional[float] = None
    scoring_engine: Optional[str] = None
    matched_skills: List[str] = []
    missing_skills: List[str] = []
    recommended_courses: List[str] = []
    learning_recommendations: List[LearningRecommendationItem] = []
    recommendation_notes: str = ""
    generated_at: Optional[datetime] = None

class BatchEvaluationResponse(BaseModel):
    status: str
    job_id: int
    job_title: str
    candidates_evaluated: int
    skill_gap_reports_generated: int
    scoring_engine: str
    ranked_candidates: List[CandidateMatchItem] = []


class ResumeUploadResponse(BaseModel):
    status: str
    filename: str
    candidate_id: int
    name: str
    email: str
    phone: str
    education: str
    experience: str
    skills: List[str]
    projects: List[Any] = []
    certifications: List[str] = []
    extraction_accuracy: float
    message: str

class JDUploadResponse(BaseModel):
    status: str
    job_id: int
    job_title: str
    department: str
    experience_required: str
    education_required: str
    required_skills: List[str]
    job_description: str
    applicants_evaluated: int

class CandidateJobItem(BaseModel):
    job_id: int
    job_title: str
    department: Optional[str] = None
    company: Optional[str] = None
    required_skills: Optional[str] = None
    experience_required: Optional[str] = None
    job_description: Optional[str] = None
    created_at: Optional[datetime] = None
    has_applied: bool = False
    application_status: Optional[str] = None
    match_score: Optional[float] = None

class CandidateApplicationOut(BaseModel):
    match_id: int
    job_id: int
    job_title: str
    department: Optional[str] = None
    company: Optional[str] = None
    experience_required: Optional[str] = None
    required_skills: Optional[str] = None
    job_description: Optional[str] = None
    applied_at: Optional[datetime] = None
    status: str
    match_score: float
    hiring_score: float
    skill_match_score: Optional[float] = None
    experience_match_score: Optional[float] = None
    semantic_similarity: Optional[float] = None
    scoring_engine: Optional[str] = None
    matched_skills: List[str] = []
    missing_skills: List[str] = []
    recommendation_notes: Optional[str] = None
    recommended_courses: List[str] = []
    learning_recommendations: List[LearningRecommendationItem] = []
    questions: List[QuestionItem] = []

class ApplicationResponse(BaseModel):
    status: str
    message: str
    job_id: int
    job_title: str
    match_score: float
    hiring_score: float
    skill_match_score: Optional[float] = None
    experience_match_score: Optional[float] = None
    semantic_similarity: Optional[float] = None
    scoring_engine: Optional[str] = None
    application_status: str

class HRCandidateItem(BaseModel):
    rank: Optional[int] = None
    match_id: int
    candidate_id: int
    name: str
    email: str
    job_id: int
    job_title: str
    department: str
    company: Optional[str] = None
    match_score: float
    hiring_score: float
    skill_match_score: Optional[float] = None
    experience_match_score: Optional[float] = None
    semantic_similarity: Optional[float] = None
    scoring_engine: Optional[str] = None
    status: str
    experience: Optional[str] = None
    education: Optional[str] = None
    applied_at: Optional[datetime] = None

class HRStatusUpdate(BaseModel):
    status: str


# =========================================================================
# Milestone 3: AI Interview Assistance, Simulation, Scoring & Analytics
# =========================================================================

class QuestionGenerateRequest(BaseModel):
    job_id: Optional[int] = None
    job_title: Optional[str] = None
    required_skills: Optional[List[str]] = None
    missing_skills: Optional[List[str]] = None
    difficulty: str = "Mixed"  # Basic | Intermediate | Advanced | Mixed
    interview_mode: str = "conversational"  # conversational | mcq | coding
    coding_categories: List[str] = []
    num_questions: int = 5
    use_llm: bool = False


class InterviewSessionCreate(BaseModel):
    job_id: int
    difficulty: str = "Mixed"  # Basic | Intermediate | Advanced | Mixed
    interview_mode: str = "conversational"  # conversational | mcq | coding
    coding_categories: List[str] = []
    is_official: bool = False  # Candidates always take private practice mocks here
    num_questions: int = 5
    use_llm: bool = False


class InterviewTurnOut(BaseModel):
    turn_id: int
    question_index: int
    question_type: str = "conversational"
    category: str
    difficulty_level: str
    response_time: str
    question_text: str
    expected_topics: List[str] = []
    options: List[dict] = []
    starter_code: Optional[str] = None
    starter_codes: dict = {}
    sample_cases: List[dict] = []
    candidate_answer: Optional[str] = None
    score: Optional[float] = None
    technical_accuracy: Optional[float] = None
    clarity_score: Optional[float] = None
    depth_score: Optional[float] = None
    feedback: Optional[str] = None
    missed_concepts: List[str] = []
    follow_up_question: Optional[str] = None
    correct_option: Optional[str] = None
    execution_result: Optional[dict] = None
    scoring_engine: Optional[str] = None
    answered_at: Optional[datetime] = None


class RunCodeIn(BaseModel):
    turn_id: Optional[int] = None
    code: str
    language: str = "python"


class RunCodeOut(BaseModel):
    passed_count: int
    total_count: int
    results: List[dict] = []
    syntax_error: Optional[str] = None
    security_error: Optional[str] = None
    language: Optional[str] = None


class InterviewSessionDetailOut(BaseModel):
    report: InterviewReportOut
    turns: List[InterviewTurnOut] = []


class InterviewAnswerIn(BaseModel):
    turn_id: Optional[int] = None
    question_index: Optional[int] = None
    answer_text: str
    language: str = "python"
    use_llm: bool = True


class InterviewAnswerOut(BaseModel):
    turn: InterviewTurnOut
    session_completed: bool
    report: Optional[InterviewReportOut] = None


class InterviewAnalyticsSummaryOut(BaseModel):
    total_sessions: int
    completed_sessions: int
    in_progress_sessions: int
    avg_overall_score: float
    avg_technical_score: float
    avg_communication_score: float
    avg_problem_solving_score: float
    readiness_breakdown: dict = {}
    difficulty_breakdown: dict = {}
    role_breakdown: List[dict] = []
    recent_records: List[dict] = []


# =========================================================================
# Milestone 3: Multi-Provider ATS Integrations & Sync Audit Trail
# =========================================================================

class ATSProviderInfo(BaseModel):
    id: str
    name: str
    auth_type: str
    supported_events: List[str] = []
    description: str


class ATSConnectionCreate(BaseModel):
    provider: str  # greenhouse | lever | workday | zoho_recruit | custom_webhook | internal_ats
    display_name: str
    webhook_url: Optional[str] = None
    api_key: Optional[str] = None
    auto_sync_after_interview: bool = True


class ATSConnectionOut(BaseModel):
    connection_id: int
    organization: str
    provider: str
    display_name: str
    webhook_url: Optional[str] = None
    api_key_masked: Optional[str] = None
    auto_sync_after_interview: bool = True
    is_active: bool = True
    last_synced_at: Optional[datetime] = None
    created_at: Optional[datetime] = None


class ATSImportCandidateIn(BaseModel):
    provider: str = "internal_ats"
    name: str
    email: str
    phone: str = ""
    skills: str = ""
    experience: str = "Entry Level / Fresher"
    education: str = ""
    resume_text: str = ""
    job_id: Optional[int] = None
    external_record_id: Optional[str] = None
    connection_id: Optional[int] = None


class ATSWebhookStatusIn(BaseModel):
    provider: str = "greenhouse"
    match_id: Optional[int] = None
    candidate_email: Optional[str] = None
    job_id: Optional[int] = None
    new_status: str
    external_record_id: Optional[str] = None
    notes: str = ""


class ATSSyncLogOut(BaseModel):
    log_id: int
    connection_id: Optional[int] = None
    organization: str
    direction: str
    provider: str
    event_type: str
    job_id: Optional[int] = None
    candidate_id: Optional[int] = None
    match_id: Optional[int] = None
    external_record_id: Optional[str] = None
    status: str
    payload_summary: Optional[str] = None
    response_message: Optional[str] = None
    created_at: Optional[datetime] = None


# =========================================================================
# Milestone 4: Voice-Based Screening Schemas
# =========================================================================

class VoiceScreeningCreate(BaseModel):
    job_id: int
    difficulty: str = "Mixed"
    is_official: bool = False  # Candidates always take private practice voice screens here
    num_questions: int = 3


class VoiceAnswerIn(BaseModel):
    transcript_text: str
    duration_seconds: float = 0.0
    use_llm: bool = True


class VoiceTurnOut(BaseModel):
    turn_id: int
    question_index: int
    category: str
    difficulty_level: str
    question_text: str
    expected_topics: List[str] = []
    transcript_text: Optional[str] = None
    has_audio: bool = False
    audio_url: Optional[str] = None
    duration_seconds: float = 0.0
    word_count: int = 0
    wpm: Optional[float] = None
    filler_word_count: int = 0
    filler_words: dict = {}
    technical_knowledge_score: Optional[float] = None
    communication_skill_score: Optional[float] = None
    confidence_score: Optional[float] = None
    turn_score: Optional[float] = None
    feedback: Optional[str] = None
    follow_up_question: Optional[str] = None
    scoring_engine: Optional[str] = None
    answered_at: Optional[datetime] = None


class VoiceAnswerOut(BaseModel):
    turn: VoiceTurnOut
    session_completed: bool = False
    report: Optional[VoiceScreeningReportOut] = None


class VoiceScreeningDetailOut(BaseModel):
    report: VoiceScreeningReportOut
    turns: List[VoiceTurnOut]
