from datetime import date
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.engagement import RewardAccount, RewardTransaction
from app.models.user import User
from app.services.loyalty_service import (
    TIER_BENEFITS,
    TIER_THRESHOLDS,
    apply_reward_transaction,
    get_or_create_reward_account,
)

router = APIRouter(prefix="/loyalty", tags=["Loyalty & Rewards"])


@router.get("")
def get_loyalty_dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    acc = get_or_create_reward_account(db, user.id)
    db.commit()
    txs = (
        db.query(RewardTransaction)
        .filter(RewardTransaction.account_id == acc.id)
        .order_by(RewardTransaction.created_at.desc())
        .limit(40)
        .all()
    )
    next_tier = None
    points_to_next = 0
    for name, min_pts in reversed(TIER_THRESHOLDS):
        if acc.lifetime_points < min_pts:
            next_tier = name
            points_to_next = min_pts - acc.lifetime_points
            break

    referrals_count = db.query(User).filter(User.referred_by_id == user.id).count()
    return {
        "points_balance": acc.points_balance,
        "lifetime_points": acc.lifetime_points,
        "tier": acc.tier,
        "benefits": TIER_BENEFITS.get(acc.tier, TIER_BENEFITS["Bronze"]),
        "all_tiers": [
            {"name": name, "min_points": min_pts, **TIER_BENEFITS[name]}
            for name, min_pts in reversed(TIER_THRESHOLDS)
        ],
        "next_tier": next_tier,
        "points_to_next_tier": points_to_next,
        "referral_code": user.referral_code,
        "referrals_count": referrals_count,
        "birthday_month": user.profile.date_of_birth.strftime("%B") if user.profile and user.profile.date_of_birth else None,
        "is_birthday_month": bool(user.profile and user.profile.date_of_birth and user.profile.date_of_birth.month == date.today().month),
        "birthday_claimed_this_year": acc.birthday_bonus_year == date.today().year,
        "transactions": [
            {
                "id": t.id,
                "tx_type": t.tx_type,
                "points": t.points,
                "balance_after": t.balance_after,
                "description": t.description,
                "created_at": t.created_at,
            }
            for t in txs
        ],
    }


@router.post("/claim-birthday")
def claim_birthday_reward(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    acc = get_or_create_reward_account(db, user.id)
    birthday = user.profile.date_of_birth if user.profile else None
    if not birthday:
        raise HTTPException(status_code=400, detail="Add your date of birth in your profile to receive a birthday reward.")
    if birthday.month != date.today().month:
        raise HTTPException(status_code=400, detail=f"Your birthday reward unlocks in {birthday:%B}.")
    this_year = date.today().year
    claimed = (
        db.query(RewardAccount)
        .filter(RewardAccount.id == acc.id, (RewardAccount.birthday_bonus_year.is_(None)) | (RewardAccount.birthday_bonus_year != this_year))
        .update({"birthday_bonus_year": this_year}, synchronize_session=False)
    )
    if not claimed:
        raise HTTPException(status_code=400, detail="Birthday reward has already been claimed this year.")
    bonus = TIER_BENEFITS.get(acc.tier, TIER_BENEFITS["Bronze"])["birthday_points"]
    apply_reward_transaction(db, user.id, bonus, "birthday", f"{acc.tier} tier birthday reward ({this_year})")
    db.commit()
    return {"message": f"Happy Birthday! {bonus} LUXORA points added.", "points_added": bonus}
