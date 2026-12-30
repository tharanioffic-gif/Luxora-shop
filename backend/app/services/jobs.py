"""Periodic housekeeping. Runs inside the API process, or from cron with `python -m app.services.jobs`."""
import asyncio
import logging
import time

import httpx

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import utcnow
from app.models.catalog import Collection
from app.models.commerce import Refund
from app.models.engagement import BackInStockAlert
from app.services.notification_service import notify_collection_launch
from app.services.order_service import expire_unpaid_orders, process_refund

logger = logging.getLogger("luxora.jobs")
INTERVAL_SECONDS = 60
# Free Neon databases sleep when idle and have a monthly allowance of running hours. So the housekeeping follows
# the shop: every minute while people use it and until their unpaid orders have expired, then only a few times a day.
ACTIVE_SECONDS = (settings.UNPAID_ORDER_TTL_MINUTES + 10) * 60
QUIET_INTERVAL_SECONDS = 6 * 60 * 60
KEEP_AWAKE_SECONDS = 10 * 60

_last_request = time.monotonic()


def note_request() -> None:
    global _last_request
    _last_request = time.monotonic()


def maintenance_due(now: float, last_run: float | None) -> bool:
    return last_run is None or now - _last_request < ACTIVE_SECONDS or now - last_run >= QUIET_INTERVAL_SECONDS


def run_maintenance() -> dict[str, int]:
    db = SessionLocal()
    try:
        expired = expire_unpaid_orders(db)

        launched = (
            db.query(Collection)
            .join(BackInStockAlert, BackInStockAlert.collection_id == Collection.id)
            .filter(
                BackInStockAlert.alert_type == "collection_launch",
                BackInStockAlert.is_sent.is_(False),
                Collection.is_active.is_(True),
                Collection.launch_at <= utcnow(),
            )
            .distinct()
            .all()
        )
        alerts = sum(notify_collection_launch(db, collection) for collection in launched)
        db.commit()

        refund_ids = [row.id for row in db.query(Refund.id).filter(Refund.status == "initiated").limit(50)]
        for refund_id in refund_ids:
            process_refund(db, refund_id)
        return {"expired_orders": expired, "launch_alerts": alerts, "refunds": len(refund_ids)}
    finally:
        db.close()


async def maintenance_loop() -> None:
    last_run = None
    while True:
        if not maintenance_due(time.monotonic(), last_run):
            await asyncio.sleep(INTERVAL_SECONDS)
            continue
        last_run = time.monotonic()
        try:
            result = await asyncio.to_thread(run_maintenance)
            if any(result.values()):
                logger.info("Maintenance: %s", result)
        except Exception as exc:
            logger.error("Maintenance run failed: %s", type(exc).__name__)
        await asyncio.sleep(INTERVAL_SECONDS)


async def keep_awake_loop(url: str) -> None:
    """Ask for /ping, which does not touch the database, through the public address so the host counts it as traffic."""
    async with httpx.AsyncClient(timeout=30) as client:
        while True:
            await asyncio.sleep(KEEP_AWAKE_SECONDS)
            try:
                (await client.get(f"{url.rstrip('/')}/ping")).raise_for_status()
            except httpx.HTTPError as exc:
                logger.warning("Keep-awake call failed: %s", type(exc).__name__)


if __name__ == "__main__":
    print(run_maintenance())
