import asyncio
from datetime import datetime
import logging
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.auth import hash_password
from app.config import get_settings
from app.database import SessionLocal
from app.models import AdminUser, Category, Item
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


def seed_initial_data(db: Session) -> None:
    """Seed initial wood categories, notification settings, VAPID keys, and optional env admin."""
    settings = get_settings()

    # Seed notification settings & VAPID keys
    get_or_create_notification_settings(db)
    get_vapid_keys(db)

    # Seed admin user if env password is provided and no admin exists yet
    if db.query(AdminUser).count() == 0 and settings.admin_password:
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


async def daily_summary_loop(stop_event: asyncio.Event) -> None:
    """Background loop checking every 45 seconds whether the daily summary is due."""
    while not stop_event.is_set():
        try:
            with SessionLocal() as db:
                prefs = get_or_create_notification_settings(db)
                if prefs.daily_summary_enabled:
                    tz = ZoneInfo(prefs.timezone or "Africa/Lagos")
                    now_local = datetime.now(tz)
                    current_hhmm = now_local.strftime("%H:%M")
                    today_str = now_local.strftime("%Y-%m-%d")
                    if current_hhmm >= prefs.daily_summary_time and prefs.last_daily_summary_date != today_str:
                        build_and_send_daily_summary(db, force=False)
        except Exception as exc:
            logger.exception("Error in daily_summary_loop: %s", exc)

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=45)
        except asyncio.TimeoutError:
            continue
