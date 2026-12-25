from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from app.db.session import get_db
from app.models.user import User
from app.models.candidate import Candidate
from app.schemas.auth import (
    UserRegister,
    UserLogin,
    UserOut,
    UserProfileUpdate,
    PasswordChangeRequest,
    TokenResponse,
    DemoAccount
)
from app.core.security import (
    verify_password,
    get_password_hash,
    create_access_token
)
from app.api.deps import get_current_user

router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(user_in: UserRegister, db: Session = Depends(get_db)):
    """Register a new user with role: 'hr', 'recruiter', or 'candidate'."""
    existing_user = db.query(User).filter(User.email == user_in.email.lower()).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"An account with email '{user_in.email}' already exists."
        )

    new_user = User(
        email=user_in.email.lower(),
        hashed_password=get_password_hash(user_in.password),
        full_name=user_in.full_name,
        role=user_in.role,
        company_or_institution=user_in.company_or_institution,
        phone=user_in.phone,
        is_active=True
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # If registered role is candidate, create an initial candidate profile row
    if new_user.role == "candidate":
        cand = Candidate(
            user_id=new_user.id,
            name=new_user.full_name,
            email=new_user.email,
            phone=new_user.phone or "",
            education=new_user.company_or_institution or "",
            experience="",
            skills="",
            resume_path=""
        )
        db.add(cand)
        db.commit()

    access_token = create_access_token(subject=new_user.id, role=new_user.role)
    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=_serialize_user(new_user)
    )


def _serialize_user(user: User) -> UserOut:
    """Expose legacy 'hr' accounts as 'admin' in API payloads without mutating DB rows."""
    user_out = UserOut.model_validate(user)
    if (user_out.role or "").lower() == "hr":
        user_out.role = "admin"
    return user_out

@router.post("/login", response_model=TokenResponse)
def login(credentials: UserLogin, db: Session = Depends(get_db)):
    """Log in with email, password, and optionally enforce portal role validation."""
    user = db.query(User).filter(User.email == credentials.email.lower()).first()
    if not user or not verify_password(credentials.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password."
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Your account is currently deactivated."
        )

    # If the login request specifies a portal role (treat 'hr' and 'admin' as equivalent Admin portal)
    admin_roles = {"hr", "admin"}
    roles_compatible = (
        credentials.role == user.role
        or (credentials.role in admin_roles and user.role in admin_roles)
    )
    if credentials.role and not roles_compatible:
        role_labels = {
            "hr": "Admin",
            "admin": "Admin",
            "recruiter": "Recruiter",
            "candidate": "Candidate"
        }
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This account is registered as '{role_labels.get(user.role, user.role)}'. Please use the {role_labels.get(user.role, user.role)} login portal."
        )

    access_token = create_access_token(subject=user.id, role=user.role)
    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=_serialize_user(user)
    )

@router.get("/me", response_model=UserOut)
def read_current_user(current_user: User = Depends(get_current_user)):
    """Get the authenticated user's profile details."""
    return _serialize_user(current_user)

@router.put("/me", response_model=UserOut)
def update_current_user_profile(
    payload: UserProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update authenticated user's profile details (name, mobile number, organization/institution)."""
    old_org = (current_user.company_or_institution or "").strip()

    if payload.full_name is not None:
        cleaned_name = payload.full_name.strip()
        if not cleaned_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Full name cannot be empty.",
            )
        current_user.full_name = cleaned_name

    if payload.phone is not None:
        current_user.phone = payload.phone.strip() or None

    if payload.company_or_institution is not None:
        current_user.company_or_institution = payload.company_or_institution.strip() or None

    # Keep linked Candidate record in sync for candidate accounts
    cand = db.query(Candidate).filter(Candidate.user_id == current_user.id).first()
    if cand:
        if payload.full_name is not None:
            cand.name = current_user.full_name
        if payload.phone is not None:
            cand.phone = current_user.phone or ""
        if payload.company_or_institution is not None:
            cand_edu = (cand.education or "").strip()
            # Only mirror org/institution into education if education wasn't parsed from a resume separately
            if not cand_edu or cand_edu == old_org:
                cand.education = current_user.company_or_institution or ""

    db.commit()
    db.refresh(current_user)
    return _serialize_user(current_user)

@router.post("/change-password")
def change_password(
    payload: PasswordChangeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Change authenticated user's password after verifying their current password."""
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password.",
        )

    current_user.hashed_password = get_password_hash(payload.new_password)
    db.commit()
    return {"status": "success", "message": "Password updated successfully."}

@router.get("/demo-accounts", response_model=List[DemoAccount])
def get_demo_accounts():
    """Retrieve pre-configured sample credentials for testing each role."""
    return [
        DemoAccount(
            role="admin",
            label="Admin",
            email="hr@infosys.com",
            password="Password123!",
            description="Access admin job controls, candidate rankings, approval workflows & analytics."
        ),
        DemoAccount(
            role="recruiter",
            label="Talent Recruiter",
            email="recruiter@infosys.com",
            password="Password123!",
            description="Screen incoming resumes, compute match scores, and generate interview questions."
        ),
        DemoAccount(
            role="candidate",
            label="Job Candidate",
            email="candidate@gmail.com",
            password="Password123!",
            description="Upload resumes, view skill gap recommendations, and participate in interview simulations."
        )
    ]
