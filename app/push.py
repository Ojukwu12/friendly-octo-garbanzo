import base64
import json
import logging
from datetime import datetime
from zoneinfo import ZoneInfo

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from py_vapid import Vapid
from pywebpush import WebPushException, webpush
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AppConfig, Item, NotificationSettings, PushSubscription, StockMovement
from app.schemas import clean_num

logger = logging.getLogger(__name__)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def generate_vapid_keypair() -> tuple[str, str]:
    """Generate a VAPID ECDSA P-256 keypair (public_b64url, private_pem)."""
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_bytes = private_key.public_key().public_bytes(
        encoding=serialization.Encoding.X962,
        format=serialization.PublicFormat.UncompressedPoint,
    )
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("utf-8")
    return _b64url_encode(public_bytes), private_pem


def _prepare_vapid_private_key(private_key: str) -> Vapid | str:
    normalized_key = private_key.replace("\\n", "\n").strip()
    if normalized_key.startswith("-----BEGIN "):
        return Vapid.from_pem(normalized_key.encode("utf-8"))
    return normalized_key


def get_vapid_keys(db: Session) -> tuple[str, str, str]:
    """Return (public_key, private_key, subject), auto-generating persistent keys if unset."""
    settings = get_settings()
    if settings.vapid_public_key and settings.vapid_private_key:
        return settings.vapid_public_key, settings.vapid_private_key, settings.vapid_subject

    pub_row = db.get(AppConfig, "vapid_public_key")
    priv_row = db.get(AppConfig, "vapid_private_key")
    if pub_row is None or priv_row is None:
        pub, priv = generate_vapid_keypair()
        if pub_row is None:
            pub_row = AppConfig(key="vapid_public_key", value=pub)
            db.add(pub_row)
        else:
            pub_row.value = pub
        if priv_row is None:
            priv_row = AppConfig(key="vapid_private_key", value=priv)
            db.add(priv_row)
        else:
            priv_row.value = priv
        db.commit()

    return pub_row.value, priv_row.value, settings.vapid_subject


def get_or_create_notification_settings(db: Session) -> NotificationSettings:
    """Return the singleton NotificationSettings row, creating defaults if missing."""
    row = db.get(NotificationSettings, 1)
    if row is None:
        settings = get_settings()
        row = NotificationSettings(
            id=1,
            low_stock_enabled=True,
            stock_change_enabled=True,
            daily_summary_enabled=True,
            daily_summary_time="18:00",
            timezone=settings.app_timezone,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def send_push_to_all(db: Session, title: str, body: str, tag: str = "woodstock", url: str = "/") -> int:
    """Deliver a Web Push notification to all subscribed devices and prune expired ones."""
    subscriptions = db.query(PushSubscription).all()
    if not subscriptions:
        return 0

    _, private_key, subject = get_vapid_keys(db)
    vapid_key = _prepare_vapid_private_key(private_key)
    payload = json.dumps({"title": title, "body": body, "tag": tag, "url": url})
    sent_count = 0
    expired_ids: list[int] = []

    for sub in subscriptions:
        try:
            webpush(
                subscription_info={
                    "endpoint": sub.endpoint,
                    "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                },
                data=payload,
                vapid_private_key=vapid_key,
                vapid_claims={"sub": subject},
                ttl=3600,
            )
            sent_count += 1
        except WebPushException as exc:
            status_code = exc.response.status_code if exc.response is not None else None
            if status_code in (404, 410):
                expired_ids.append(sub.id)
            else:
                logger.warning("WebPush delivery failed for subscription %s: %s", sub.id, exc)
        except Exception as exc:
            logger.warning("Unexpected error delivering WebPush for subscription %s: %s", sub.id, exc)

    if expired_ids:
        db.query(PushSubscription).filter(PushSubscription.id.in_(expired_ids)).delete(synchronize_session=False)
        db.commit()

    return sent_count


def notify_stock_event(
    db: Session,
    *,
    category_name: str,
    item_name: str,
    unit: str,
    previous_qty,
    new_qty,
    delta,
    threshold,
    note: str | None,
) -> None:
    """Send configured Web Push alerts after a stock update."""
    prefs = get_or_create_notification_settings(db)

    if prefs.stock_change_enabled and delta != 0:
        sign = "+" if delta > 0 else ""
        change_text = f"{sign}{clean_num(delta)} {unit} ({clean_num(previous_qty)} -> {clean_num(new_qty)})"
        if note:
            change_text = f"{change_text} • {note}"
        send_push_to_all(
            db,
            title=f"Stock Updated: {category_name} {item_name}",
            body=change_text,
            tag=f"stock-update-{category_name}-{item_name}",
        )

    if prefs.low_stock_enabled and new_qty <= threshold:
        send_push_to_all(
            db,
            title=f"Low Stock Alert: {category_name} {item_name}",
            body=f"Only {clean_num(new_qty)} {unit} left (alert at {clean_num(threshold)}).",
            tag=f"low-stock-{category_name}-{item_name}",
        )


def build_and_send_daily_summary(db: Session, force: bool = False) -> dict:
    """Send the end-of-day stock summary if enabled (or forced for testing)."""
    prefs = get_or_create_notification_settings(db)
    tz = ZoneInfo(prefs.timezone or "Africa/Lagos")
    now_local = datetime.now(tz)
    today_str = now_local.strftime("%Y-%m-%d")

    if not force:
        if not prefs.daily_summary_enabled:
            return {"sent": False, "reason": "disabled"}
        if prefs.last_daily_summary_date == today_str:
            return {"sent": False, "reason": "already_sent_today"}

    start_local = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    start_utc = start_local.astimezone(ZoneInfo("UTC"))

    updates_today = db.query(StockMovement).filter(StockMovement.created_at >= start_utc).count()
    low_items = (
        db.query(Item)
        .filter(Item.quantity <= Item.low_stock_threshold)
        .order_by(Item.quantity.asc())
        .all()
    )

    if low_items:
        preview = ", ".join(f"{it.category.name} {it.name} ({clean_num(it.quantity)})" for it in low_items[:4])
        extra = f" +{len(low_items) - 4} more" if len(low_items) > 4 else ""
        low_text = f"{len(low_items)} low stock: {preview}{extra}"
    else:
        low_text = "All items above low-stock threshold"

    body = f"{updates_today} stock update(s) today • {low_text}."
    delivered = send_push_to_all(
        db,
        title="Daily WoodStock Summary",
        body=body,
        tag=f"daily-summary-{today_str}",
    )

    if not force:
        prefs.last_daily_summary_date = today_str
        db.commit()

    return {"sent": True, "delivered": delivered, "updates_today": updates_today, "low_stock_count": len(low_items)}
