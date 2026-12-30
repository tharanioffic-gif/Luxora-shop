"""Periodic housekeeping. Runs inside the API process, or from cron with `python -m app.services.jobs`."""
import asyncio
import logging

from app.core.database import SessionLocal
from app.core.security import utcnow
from app.models.catalog import Collection
from app.models.commerce import Refund
from app.models.engagement import BackInStockAlert
from app.services.notification_service import notify_collection_launch
from app.services.order_service import expire_unpaid_orders, process_refund

logger = logging.getLogger("luxora.jobs")
INTERVAL_SECONDS = 60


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
    while True:
        try:
            result = await asyncio.to_thread(run_maintenance)
            if any(result.values()):
                logger.info("Maintenance: %s", result)
        except Exception as exc:
            logger.error("Maintenance run failed: %s", type(exc).__name__)
        await asyncio.sleep(INTERVAL_SECONDS)


if __name__ == "__main__":
    print(run_maintenance())
