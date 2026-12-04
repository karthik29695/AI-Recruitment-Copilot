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

class LearningRecommendationItem(BaseModel):
    skill: str
    course_title: str
    provider: Optional[str] = None
    priority: str = "High"
    estimated_duration: Optional[str] = None
    resource_type: Optional[str] = None

class CandidateMatchItem(BaseModel):
    rank: Optional[int] = None
    candidate_id: int
    name: str
    email: str
    experience: Optional[str] = None
    education: Optional[str] = None
    resume_path: Optional[str] = None
    key_skills: List[str] = []
    match_score: float
    hiring_score: float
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
