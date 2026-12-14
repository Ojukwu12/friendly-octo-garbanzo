import asyncio
from datetime import datetime
import logging
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session, joinedload

from app.auth import hash_password
from app.config import get_settings
from app.database import OFFICE_SESSIONMAKERS
from app.models import AdminUser, Category, Item, StockAuditLog, StockMovement
from app.push import build_and_send_daily_summary, get_or_create_notification_settings, get_vapid_keys

logger = logging.getLogger(__name__)

INITIAL_WOOD_DATA: list[tuple[str, str, list[str]]] = [
    ("MDF", "sheets", ["14mm", "8mm", "2mm"]),
    ("Blockboard", "sheets", ["14mm"]),
    ("HDF", "sheets", ["14mm", "7mm", "2mm"]),
    ("UV", "sheets", ["14mm"]),
    ("Marine", "sheets", ["14mm"]),
    ("Bintangore", "sheets", ["13mm", "7mm", "3mm", "1.8mm"]),
]


def seed_initial_data(db: Session, seed_admin: bool = True) -> None:
    """Seed initial wood categories, notification settings, VAPID keys, and optional env admin."""
    settings = get_settings()

    # Seed notification settings & VAPID keys
    get_or_create_notification_settings(db)
    get_vapid_keys(db)

    # Seed admin user if env password is provided and no admin exists yet
    if seed_admin and db.query(AdminUser).count() == 0 and settings.admin_password:
        admin = AdminUser(
            username=settings.admin_username.strip() or "admin",
            password_hash=hash_password(settings.admin_password),
        )
        db.add(admin)
        db.commit()

    # Seed initial wood inventory only if no categories exist yet
    if db.query(Category).count() == 0:
        for cat_idx, (cat_name, unit, variations) in enumerate(INITIAL_WOOD_DATA):
            cat = Category(name=cat_name, unit=unit, sort_order=cat_idx)
            db.add(cat)
            db.flush()
            for item_idx, var_name in enumerate(variations):
                db.add(
                    Item(
                        category_id=cat.id,
                        name=var_name,
                        quantity=0,
                        low_stock_threshold=10,
                        sort_order=item_idx,
                    )
                )
        db.commit()


def backfill_stock_audit_history(db: Session) -> None:
    """Copy currently retained movement history into the durable audit snapshot table."""
    existing_ids = {
        row[0]
        for row in db.query(StockAuditLog.source_movement_id)
        .filter(StockAuditLog.source_movement_id.is_not(None))
        .all()
    }
    movements = (
        db.query(StockMovement)
        .options(joinedload(StockMovement.item).joinedload(Item.category))
        .order_by(StockMovement.id)
        .all()
    )
    copied = 0
    for movement in movements:
        if movement.id in existing_ids:
            continue
        db.add(
            StockAuditLog(
                source_movement_id=movement.id,
                item_id=movement.item_id,
                item_name=movement.item.name,
                category_name=movement.item.category.name,
                unit=movement.item.category.unit,
                mode=movement.mode,
                delta=movement.delta,
                previous_qty=movement.previous_qty,
                new_qty=movement.new_qty,
                note=movement.note,
                actor="Legacy (not recorded)",
                created_at=movement.created_at,
            )
        )
        copied += 1
    if copied:
        db.commit()
        logger.info("Backfilled %s existing stock movements into audit history", copied)


async def daily_summary_loop(stop_event: asyncio.Event) -> None:
    """Background loop checking every 45 seconds whether the daily summary is due."""
    while not stop_event.is_set():
        for office, session_factory in OFFICE_SESSIONMAKERS.items():
            try:
                with session_factory() as db:
                    prefs = get_or_create_notification_settings(db)
                    if prefs.daily_summary_enabled:
                        tz = ZoneInfo(prefs.timezone or "Africa/Lagos")
                        now_local = datetime.now(tz)
                        current_hhmm = now_local.strftime("%H:%M")
                        today_str = now_local.strftime("%Y-%m-%d")
                        if current_hhmm >= prefs.daily_summary_time and prefs.last_daily_summary_date != today_str:
                            logger.info("Sending scheduled daily summary for %s", office)
                            build_and_send_daily_summary(db, force=False)
            except Exception:
                logger.exception("Error in daily_summary_loop for %s", office)

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=45)
        except asyncio.TimeoutError:
            continue
