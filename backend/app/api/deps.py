from typing import Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.security import bearer_scheme, decode_token
from app.models.user import User


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload = decode_token(credentials.credentials)
    if payload.get("type") != "access":
        raise HTTPException(status_code=401, detail="Invalid token type")
    user_id = payload.get("sub")
    user = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.profile), joinedload(User.reward_account))
        .filter(User.id == user_id)
        .first()
    )
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Account unavailable or deactivated")
    return user


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if not credentials or credentials.scheme.lower() != "bearer":
        return None
    try:
        payload = decode_token(credentials.credentials)
        if payload.get("type") != "access":
            return None
        return (
            db.query(User)
            .options(joinedload(User.role), joinedload(User.profile), joinedload(User.reward_account))
            .filter(User.id == payload.get("sub"), User.is_active.is_(True))
            .first()
        )
    except HTTPException:
        return None


def require_admin(user: User = Depends(get_current_user)) -> User:
    if not user.role or user.role.name not in ("admin", "superadmin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required",
        )
    return user


def require_moderator(user: User = Depends(get_current_user)) -> User:
    if not user.role or user.role.name not in ("admin", "superadmin", "moderator"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Moderator or administrator access required",
        )
    return user


def serialize_user_summary(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "phone": user.phone,
        "role": user.role.name if user.role else "customer",
        "is_verified": user.is_verified,
        "is_active": user.is_active,
        "referral_code": user.referral_code,
        "tier": user.reward_account.tier if user.reward_account else "Bronze",
        "points_balance": user.reward_account.points_balance if user.reward_account else 0,
        "created_at": user.created_at,
    }
