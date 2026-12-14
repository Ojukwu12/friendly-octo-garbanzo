from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.auth import get_current_admin, get_office_db
from app.models import PushSubscription
from app.push import (
    build_and_send_daily_summary,
    get_or_create_notification_settings,
    get_vapid_keys,
    send_push_to_all,
)
from app.schemas import (
    NotificationSettingsOut,
    NotificationSettingsUpdate,
    PushSubscribeRequest,
    PushUnsubscribeRequest,
)

router = APIRouter(prefix="/api/push", tags=["push"], dependencies=[Depends(get_current_admin)])


def _serialize_settings(db: Session) -> NotificationSettingsOut:
    prefs = get_or_create_notification_settings(db)
    sub_count = db.query(PushSubscription).count()
    return NotificationSettingsOut(
        low_stock_enabled=prefs.low_stock_enabled,
        stock_change_enabled=prefs.stock_change_enabled,
        daily_summary_enabled=prefs.daily_summary_enabled,
        daily_summary_time=prefs.daily_summary_time,
        timezone=prefs.timezone,
        subscription_count=sub_count,
    )


@router.get("/vapid-public-key")
def get_public_key(db: Session = Depends(get_office_db)) -> dict:
    """Return the VAPID public key needed by browser PushManager."""
    public_key, _, _ = get_vapid_keys(db)
    return {"publicKey": public_key}


@router.get("/settings", response_model=NotificationSettingsOut)
def get_settings_endpoint(db: Session = Depends(get_office_db)) -> NotificationSettingsOut:
    """Fetch current notification toggles and subscription count."""
    return _serialize_settings(db)


@router.patch("/settings", response_model=NotificationSettingsOut)
def update_settings_endpoint(
    body: NotificationSettingsUpdate,
    db: Session = Depends(get_office_db),
) -> NotificationSettingsOut:
    """Enable/disable individual notification types or change daily summary time."""
    prefs = get_or_create_notification_settings(db)
    if body.low_stock_enabled is not None:
        prefs.low_stock_enabled = body.low_stock_enabled
    if body.stock_change_enabled is not None:
        prefs.stock_change_enabled = body.stock_change_enabled
    if body.daily_summary_enabled is not None:
        prefs.daily_summary_enabled = body.daily_summary_enabled
    if body.daily_summary_time is not None:
        prefs.daily_summary_time = body.daily_summary_time
    db.commit()
    return _serialize_settings(db)


@router.post("/subscribe")
def subscribe(
    body: PushSubscribeRequest,
    request: Request,
    db: Session = Depends(get_office_db),
) -> dict:
    """Save or update a browser Web Push subscription."""
    existing = db.query(PushSubscription).filter(PushSubscription.endpoint == body.endpoint).first()
    ua = request.headers.get("user-agent", "")[:255] or None
    if existing:
        existing.p256dh = body.keys.p256dh
        existing.auth = body.keys.auth
        existing.user_agent = ua
    else:
        db.add(
            PushSubscription(
                endpoint=body.endpoint,
                p256dh=body.keys.p256dh,
                auth=body.keys.auth,
                user_agent=ua,
            )
        )
    db.commit()
    return {"ok": True, "subscription_count": db.query(PushSubscription).count()}


@router.post("/unsubscribe")
def unsubscribe(body: PushUnsubscribeRequest, db: Session = Depends(get_office_db)) -> dict:
    """Remove a Web Push subscription."""
    db.query(PushSubscription).filter(PushSubscription.endpoint == body.endpoint).delete()
    db.commit()
    return {"ok": True, "subscription_count": db.query(PushSubscription).count()}


@router.post("/test")
def send_test_notification(db: Session = Depends(get_office_db)) -> dict:
    """Send a test Web Push notification to all subscribed devices."""
    subscription_count = db.query(PushSubscription).count()
    sent = send_push_to_all(
        db,
        title="WoodStock Test Alert",
        body="Web Push notifications are working on this device.",
        tag="woodstock-test",
    )
    return {"sent": sent, "subscription_count": subscription_count}


@router.post("/daily-summary-now")
def send_daily_summary_now(db: Session = Depends(get_office_db)) -> dict:
    """Manually trigger the daily summary push notification."""
    return build_and_send_daily_summary(db, force=True)
