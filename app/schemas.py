from datetime import datetime
from decimal import Decimal
import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator


def clean_num(value: Decimal | float | int) -> int | float:
    """Format Decimal quantities as int when whole, otherwise float."""
    dec = Decimal(str(value)).quantize(Decimal("0.01"))
    if dec == dec.to_integral_value():
        return int(dec)
    return float(dec)


class AuthStatusResponse(BaseModel):
    needs_setup: bool
    authenticated: bool
    username: str | None = None
    office: Literal["awka", "onitsha"] | None = None


class OfficeSelectionRequest(BaseModel):
    office: Literal["awka", "onitsha"]


class AuditHistoryRequest(BaseModel):
    password: str = Field(min_length=1, max_length=128)
    offset: int = Field(default=0, ge=0)


class StockAuditEntryOut(BaseModel):
    id: int
    item_id: int
    item_name: str
    category_name: str
    unit: str
    mode: str
    delta: int | float
    previous_qty: int | float
    new_qty: int | float
    note: str | None
    actor: str
    created_at: datetime


class StockAuditPage(BaseModel):
    items: list[StockAuditEntryOut]
    total: int
    offset: int
    limit: int


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class SetupRequest(BaseModel):
    username: str = Field(default="admin", min_length=2, max_length=64)
    password: str = Field(min_length=4, max_length=128)


class ChangeCredentialsRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_username: str | None = Field(default=None, min_length=2, max_length=64)
    new_password: str | None = Field(default=None, min_length=4, max_length=128)


class ItemOut(BaseModel):
    id: int
    category_id: int
    name: str
    quantity: int | float
    low_stock_threshold: int | float
    is_low_stock: bool
    sort_order: int
    updated_at: datetime


class CategoryOut(BaseModel):
    id: int
    name: str
    unit: str
    sort_order: int
    items: list[ItemOut]


class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    unit: str = Field(default="sheets", min_length=1, max_length=32)


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    unit: str | None = Field(default=None, min_length=1, max_length=32)


class ItemCreate(BaseModel):
    category_id: int
    name: str = Field(min_length=1, max_length=80)
    quantity: Decimal = Field(default=Decimal("0"), ge=0)
    low_stock_threshold: Decimal = Field(default=Decimal("10"), ge=0)


class ItemUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    low_stock_threshold: Decimal | None = Field(default=None, ge=0)


class StockUpdateRequest(BaseModel):
    mode: Literal["adjust", "set"]
    amount: Decimal
    note: str | None = Field(default=None, max_length=200)
    confirmation_password: str | None = Field(default=None, max_length=128)

    @field_validator("note", mode="before")
    @classmethod
    def strip_note(cls, v: str | None) -> str | None:
        if v is None:
            return None
        stripped = v.strip()
        return stripped or None


class StockMovementOut(BaseModel):
    id: int
    item_id: int
    item_name: str
    category_name: str
    unit: str
    mode: str
    delta: int | float
    previous_qty: int | float
    new_qty: int | float
    note: str | None
    created_at: datetime


class StockUpdateResponse(BaseModel):
    item: ItemOut
    movement: StockMovementOut


class PushSubscriptionKeys(BaseModel):
    p256dh: str
    auth: str


class PushSubscribeRequest(BaseModel):
    endpoint: str
    keys: PushSubscriptionKeys


class PushUnsubscribeRequest(BaseModel):
    endpoint: str


class NotificationSettingsOut(BaseModel):
    low_stock_enabled: bool
    stock_change_enabled: bool
    daily_summary_enabled: bool
    daily_summary_time: str
    timezone: str
    subscription_count: int


class NotificationSettingsUpdate(BaseModel):
    low_stock_enabled: bool | None = None
    stock_change_enabled: bool | None = None
    daily_summary_enabled: bool | None = None
    daily_summary_time: str | None = None

    @field_validator("daily_summary_time")
    @classmethod
    def validate_time(cls, v: str | None) -> str | None:
        if v is None:
            return None
        if not re.match(r"^(?:[01]\d|2[0-3]):[0-5]\d$", v):
            raise ValueError("Time must be in HH:MM 24-hour format")
        return v
