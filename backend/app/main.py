from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from sqlalchemy import text
from app.core.config import settings
from app.core.rate_limiter import RateLimitMiddleware
from app.db.session import SessionLocal, engine
from app.db.init_db import init_db
from app.api.deps import get_current_user
from app.api.routes.auth import router as auth_router
from app.api.routes.recruiter import router as recruiter_router
from app.api.routes.candidate import router as candidate_router
from app.api.routes.hr import router as hr_router
from app.api.routes.interview import router as interview_router
from app.api.routes.ats import router as ats_router
from app.api.routes.voice import router as voice_router
from app.api.routes.analytics import router as analytics_router
from app.api.routes.assessments import router as assessments_router
from app.models.ats import ATSConnection
from app.models.user import User
from app.services.vector_store import vector_store

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: ensure tables and seed accounts exist
    db = SessionLocal()
    try:
        init_db(db)
    finally:
        db.close()
    yield
    # Shutdown logic if needed

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Backend API services for AI-Powered Recruitment Copilot (Infosys Springboard Project)",
    version="1.0.0",
    lifespan=lifespan
)

# Rate limiting runs inside CORS so 429 responses still carry CORS headers
app.add_middleware(RateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register API routes
app.include_router(auth_router, prefix=settings.API_V1_STR)
app.include_router(recruiter_router, prefix=settings.API_V1_STR)
app.include_router(candidate_router, prefix=settings.API_V1_STR)
app.include_router(hr_router, prefix=settings.API_V1_STR)
app.include_router(interview_router, prefix=settings.API_V1_STR)
app.include_router(ats_router, prefix=settings.API_V1_STR)
app.include_router(voice_router, prefix=settings.API_V1_STR)
app.include_router(analytics_router, prefix=settings.API_V1_STR)
app.include_router(assessments_router, prefix=settings.API_V1_STR)

@app.get("/")
def root():
    return {
        "project": "AI Recruitment Copilot API",
        "version": "1.0.0",
        "status": "online",
        "docs_url": "/docs",
        "roles_supported": ["admin", "hr", "recruiter", "candidate"],
        "modules": [
            "resume_parsing",
            "candidate_job_matching",
            "interview_assistance",
            "voice_screening",
            "ats_integration",
            "unified_analytics_reports",
        ],
    }

@app.get("/health")
def health():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"status": "healthy", "database": "connected"}
    except Exception as exc:
        return {"status": "degraded", "database": str(exc)}

@app.get(f"{settings.API_V1_STR}/system/status")
def get_system_status(current_user: User = Depends(get_current_user)):
    """Authenticated runtime health snapshot (safe: never exposes secret keys)."""
    if (current_user.role or "").lower() not in ("hr", "admin", "recruiter"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only recruiters, HR managers, and admins can inspect system status.",
        )

    db_ok = True
    active_ats_count = 0
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        active_ats_count = db.query(ATSConnection).filter(ATSConnection.is_active == True).count()
    except Exception:
        db_ok = False
    finally:
        db.close()

    if settings.AZURE_OPENAI_API_KEY and settings.AZURE_OPENAI_ENDPOINT and "your-" not in settings.AZURE_OPENAI_API_KEY:
        llm_provider = f"azure_openai ({settings.AZURE_OPENAI_DEPLOYMENT})"
    elif settings.GEMINI_API_KEY and "your-" not in settings.GEMINI_API_KEY:
        llm_provider = f"google_gemini ({settings.GEMINI_MODEL})"
    else:
        llm_provider = "local_fallback (MiniLM+Ontology)"

    c_idx = vector_store._get_cands_index()
    j_idx = vector_store._get_jobs_index()
    db_dialect = engine.dialect.name
    return {
        "status": "online" if db_ok else "degraded",
        "version": "1.0.0",
        "database_dialect": db_dialect,
        "database_connected": db_ok,
        "embedding_model": settings.EMBEDDING_MODEL_NAME,
        "vector_store_candidates": int(getattr(c_idx, "ntotal", 0)) if c_idx is not None else 0,
        "vector_store_jobs": int(getattr(j_idx, "ntotal", 0)) if j_idx is not None else 0,
        "llm_provider": llm_provider,
        "rate_limiting_enabled": bool(settings.RATE_LIMIT_ENABLED),
        "active_ats_connectors": active_ats_count,
    }
