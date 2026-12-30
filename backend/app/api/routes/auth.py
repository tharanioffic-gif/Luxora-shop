from datetime import timedelta
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, serialize_user_summary
from app.core.config import settings
from app.core.database import get_db
from app.core.security import (
    as_utc,
    check_auth_rate_limit,
    client_ip,
    create_access_token,
    create_refresh_token,
    decode_token,
    generate_secure_token,
    hash_password,
    hash_token,
    sanitize_text,
    utcnow,
    verify_password,
)
from app.models.commerce import Cart, Wishlist
from app.models.community import NotificationPreference
from app.models.user import (
    CustomerProfile,
    EmailVerificationToken,
    PasswordResetToken,
    RefreshToken,
    Role,
    User,
)
from app.schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    VerifyEmailRequest,
)
from app.services.email_service import send_password_reset_email, send_verification_email
from app.services.loyalty_service import apply_reward_transaction, get_or_create_reward_account
from app.services.notification_service import create_notification, log_audit

router = APIRouter(prefix="/auth", tags=["Authentication"])
# Checked when the email is unknown, so response time does not reveal which emails have accounts.
_DUMMY_HASH = hash_password(generate_secure_token())


def _generate_referral_code(name: str) -> str:
    prefix = "".join(ch for ch in name.upper() if ch.isalpha())[:4] or "LUXO"
    return f"{prefix}{secrets.token_hex(3).upper()}"


def _issue_tokens(db: Session, user: User) -> tuple[str, str]:
    role_name = user.role.name if user.role else "customer"
    access = create_access_token(user.id, role_name, user.email)
    refresh = create_refresh_token(user.id)
    db.add(RefreshToken(
        user_id=user.id,
        token_hash=hash_token(refresh),
        expires_at=utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    ))
    return access, refresh


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    check_auth_rate_limit(request)
    email = payload.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    customer_role = db.query(Role).filter(Role.name == "customer").first()
    if not customer_role:
        customer_role = Role(name="customer", description="Standard LUXORA customer")
        db.add(customer_role)
        db.flush()

    referrer = None
    if payload.referral_code:
        referrer = db.query(User).filter(User.referral_code == payload.referral_code.strip().upper()).first()

    ref_code = _generate_referral_code(payload.full_name)
    while db.query(User).filter(User.referral_code == ref_code).first():
        ref_code = _generate_referral_code(payload.full_name)

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=sanitize_text(payload.full_name) or payload.full_name,
        phone=sanitize_text(payload.phone),
        role_id=customer_role.id,
        referral_code=ref_code,
        referred_by_id=referrer.id if referrer else None,
        is_verified=False,
    )
    db.add(user)
    db.flush()

    db.add(CustomerProfile(user_id=user.id))
    db.add(Cart(user_id=user.id))
    db.add(Wishlist(user_id=user.id))
    db.add(NotificationPreference(user_id=user.id))
    get_or_create_reward_account(db, user.id)

    # The referrer is rewarded when this customer's first order is delivered, not for a bare sign-up.
    apply_reward_transaction(db, user.id, 100, "welcome", "Welcome to LUXORA")
    if referrer:
        apply_reward_transaction(db, user.id, 150, "welcome", "Joined with a referral code", referrer.id)

    raw_verify_token = generate_secure_token(24)
    db.add(EmailVerificationToken(
        user_id=user.id,
        token_hash=hash_token(raw_verify_token),
        expires_at=utcnow() + timedelta(hours=24),
    ))
    create_notification(db, user.id, "system", "Welcome to LUXORA", "Your 100 welcome points are in your account.", "/loyalty", email=False)

    user = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.reward_account))
        .filter(User.id == user.id)
        .first()
    )
    access, refresh = _issue_tokens(db, user)
    db.commit()

    send_verification_email(user.email, user.full_name, raw_verify_token)
    return {
        "access_token": access,
        "refresh_token": refresh,
        "token_type": "bearer",
        "user": serialize_user_summary(user),
        "dev_verification_token": raw_verify_token if settings.ENVIRONMENT == "development" and not settings.email_configured else None,
    }


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    check_auth_rate_limit(request)
    email = payload.email.lower().strip()
    user = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.reward_account))
        .filter(User.email == email)
        .first()
    )
    if not verify_password(payload.password, user.password_hash if user else _DUMMY_HASH) or not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="This account has been suspended.")

    access, refresh = _issue_tokens(db, user)
    db.commit()
    return {
        "access_token": access,
        "refresh_token": refresh,
        "token_type": "bearer",
        "user": serialize_user_summary(user),
    }


@router.post("/admin/login", response_model=TokenResponse)
def admin_login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    check_auth_rate_limit(request)
    email = payload.email.lower().strip()
    user = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.reward_account))
        .filter(User.email == email)
        .first()
    )
    if not verify_password(payload.password, user.password_hash if user else _DUMMY_HASH) or not user:
        raise HTTPException(status_code=401, detail="Invalid administrator credentials.")
    if not user.role or user.role.name not in ("admin", "superadmin", "moderator"):
        raise HTTPException(status_code=403, detail="Administrator privileges required.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Administrator account disabled.")

    access, refresh = _issue_tokens(db, user)
    log_audit(db, "admin_login", "user", user.id, user.id, user.email, ip_address=client_ip(request))
    db.commit()
    return {
        "access_token": access,
        "refresh_token": refresh,
        "token_type": "bearer",
        "user": serialize_user_summary(user),
    }


@router.post("/refresh")
def refresh_token(payload: RefreshRequest, db: Session = Depends(get_db)):
    claims = decode_token(payload.refresh_token)
    if claims.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid refresh token.")
    hashed = hash_token(payload.refresh_token)
    stored = db.query(RefreshToken).filter(RefreshToken.token_hash == hashed, RefreshToken.revoked.is_(False)).first()
    if not stored:
        raise HTTPException(status_code=401, detail="Refresh token revoked or invalid.")
    # Claim it atomically: of two simultaneous refreshes with one token, only the first succeeds.
    if not db.query(RefreshToken).filter(RefreshToken.id == stored.id, RefreshToken.revoked.is_(False)).update({"revoked": True}):
        raise HTTPException(status_code=401, detail="Refresh token revoked or invalid.")
    user = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.reward_account))
        .filter(User.id == stored.user_id, User.is_active.is_(True))
        .first()
    )
    if not user:
        raise HTTPException(status_code=401, detail="User not found.")

    access, new_refresh = _issue_tokens(db, user)
    db.commit()
    return {"access_token": access, "refresh_token": new_refresh, "token_type": "bearer", "user": serialize_user_summary(user)}


@router.post("/logout")
def logout(payload: RefreshRequest, db: Session = Depends(get_db)):
    hashed = hash_token(payload.refresh_token)
    stored = db.query(RefreshToken).filter(RefreshToken.token_hash == hashed).first()
    if stored:
        stored.revoked = True
        db.commit()
    return {"message": "Signed out successfully."}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return serialize_user_summary(user)


@router.post("/verify-email")
def verify_email(payload: VerifyEmailRequest, db: Session = Depends(get_db)):
    hashed = hash_token(payload.token)
    record = db.query(EmailVerificationToken).filter(
        EmailVerificationToken.token_hash == hashed,
        EmailVerificationToken.used.is_(False),
    ).first()
    if not record or as_utc(record.expires_at) < utcnow():
        raise HTTPException(status_code=400, detail="Verification token is invalid or expired.")
    user = db.query(User).filter(User.id == record.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")
    user.is_verified = True
    record.used = True
    db.commit()
    return {"message": "Email verified successfully."}


@router.post("/resend-verification")
def resend_verification(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    check_auth_rate_limit(request)
    if user.is_verified:
        return {"message": "Your email is already verified."}
    raw_token = generate_secure_token(24)
    db.add(EmailVerificationToken(user_id=user.id, token_hash=hash_token(raw_token), expires_at=utcnow() + timedelta(hours=24)))
    db.commit()
    send_verification_email(user.email, user.full_name, raw_token)
    dev = settings.ENVIRONMENT == "development" and not settings.email_configured
    return {"message": "We have sent a new verification link.", "dev_verification_token": raw_token if dev else None}


@router.post("/change-password")
def change_password(payload: ChangePasswordRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    check_auth_rate_limit(request)
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Your current password is not correct.")
    user.password_hash = hash_password(payload.new_password)
    db.query(RefreshToken).filter(RefreshToken.user_id == user.id).update({"revoked": True})
    access, refresh = _issue_tokens(db, user)
    db.commit()
    return {"message": "Password changed. Other devices have been signed out.", "access_token": access, "refresh_token": refresh}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    check_auth_rate_limit(request)
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    dev_token = None
    if user:
        db.query(PasswordResetToken).filter(PasswordResetToken.user_id == user.id, PasswordResetToken.used.is_(False)).update({"used": True})
        raw_token = generate_secure_token(24)
        db.add(PasswordResetToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=utcnow() + timedelta(minutes=30),
        ))
        db.commit()
        send_password_reset_email(user.email, user.full_name, raw_token)
        if settings.ENVIRONMENT == "development" and not settings.email_configured:
            dev_token = raw_token
    return {
        "message": "If an account exists for that email, password reset instructions have been sent.",
        "dev_reset_token": dev_token,
    }


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    check_auth_rate_limit(request)
    hashed = hash_token(payload.token)
    record = db.query(PasswordResetToken).filter(
        PasswordResetToken.token_hash == hashed,
        PasswordResetToken.used.is_(False),
    ).first()
    if not record or as_utc(record.expires_at) < utcnow():
        raise HTTPException(status_code=400, detail="Reset token is invalid or expired.")
    user = db.query(User).filter(User.id == record.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    user.password_hash = hash_password(payload.new_password)
    record.used = True
    db.query(RefreshToken).filter(RefreshToken.user_id == user.id).update({"revoked": True})
    db.commit()
    return {"message": "Password reset successfully. Please sign in with your new password."}
