from decimal import Decimal

from sqlalchemy.orm import Session

from app.models.engagement import RewardAccount, RewardTransaction

TIER_THRESHOLDS = [
    ("Platinum", 5000),
    ("Gold", 2000),
    ("Silver", 500),
    ("Bronze", 0),
]
TIER_RANK = {"Bronze": 0, "Silver": 1, "Gold": 2, "Platinum": 3}

TIER_BENEFITS = {
    "Bronze": {"points_per_100": 2, "early_access": False, "birthday_points": 100, "free_express": False},
    "Silver": {"points_per_100": 3, "early_access": False, "birthday_points": 250, "free_express": False},
    "Gold": {"points_per_100": 4, "early_access": True, "birthday_points": 500, "free_express": True},
    "Platinum": {"points_per_100": 5, "early_access": True, "birthday_points": 1000, "free_express": True},
}

# Only genuine earnings move a member up the tiers.
LIFETIME_TYPES = {"earn_purchase", "referral", "birthday", "welcome"}


def compute_tier(lifetime_points: int) -> str:
    for name, min_pts in TIER_THRESHOLDS:
        if lifetime_points >= min_pts:
            return name
    return "Bronze"


def get_or_create_reward_account(db: Session, user_id: str) -> RewardAccount:
    acc = db.query(RewardAccount).filter(RewardAccount.user_id == user_id).first()
    if not acc:
        acc = RewardAccount(user_id=user_id, points_balance=0, lifetime_points=0, tier="Bronze")
        db.add(acc)
        db.flush()
    return acc


def apply_reward_transaction(
    db: Session,
    user_id: str,
    points_delta: int,
    tx_type: str,
    description: str,
    reference_id: str | None = None,
) -> RewardTransaction:
    """The only code path that changes a balance. Every change leaves a ledger row."""
    get_or_create_reward_account(db, user_id)
    db.flush()
    # Row lock (a no-op on SQLite) so two simultaneous checkouts cannot spend the same points.
    acc = (
        db.query(RewardAccount)
        .filter(RewardAccount.user_id == user_id)
        .with_for_update()
        .populate_existing()
        .one()
    )
    new_balance = int(acc.points_balance) + int(points_delta)
    if new_balance < 0:
        raise ValueError("Insufficient reward points balance.")

    acc.points_balance = new_balance
    if points_delta > 0 and tx_type in LIFETIME_TYPES:
        acc.lifetime_points = int(acc.lifetime_points) + int(points_delta)
    elif tx_type == "earn_reversal":
        acc.lifetime_points = max(0, int(acc.lifetime_points) + int(points_delta))
    acc.tier = compute_tier(int(acc.lifetime_points))

    tx = RewardTransaction(
        account_id=acc.id,
        tx_type=tx_type,
        points=int(points_delta),
        balance_after=new_balance,
        description=description[:255],
        reference_id=reference_id,
    )
    db.add(tx)
    db.flush()
    return tx


def has_transaction(db: Session, user_id: str, tx_type: str, reference_id: str) -> bool:
    return (
        db.query(RewardTransaction.id)
        .join(RewardAccount, RewardAccount.id == RewardTransaction.account_id)
        .filter(
            RewardAccount.user_id == user_id,
            RewardTransaction.tx_type == tx_type,
            RewardTransaction.reference_id == reference_id,
        )
        .first()
        is not None
    )


def calculate_earned_points(net_goods: Decimal, tier: str) -> int:
    rate = TIER_BENEFITS.get(tier, TIER_BENEFITS["Bronze"])["points_per_100"]
    return int(Decimal(net_goods) / 100 * rate)
