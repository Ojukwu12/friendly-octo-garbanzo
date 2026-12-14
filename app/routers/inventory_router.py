from decimal import Decimal
import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.auth import (
    get_current_admin,
    get_office_db,
    verify_current_admin_password,
)
from app.database import get_auth_db
from app.models import (
    AdminLoginSession,
    Category,
    Item,
    SessionReducedItem,
    StockAuditLog,
    StockMovement,
    utc_now,
)
from app.push import notify_stock_event
from app.schemas import (
    CategoryCreate,
    CategoryOut,
    CategoryUpdate,
    ItemCreate,
    ItemOut,
    ItemUpdate,
    StockMovementOut,
    StockUpdateRequest,
    StockUpdateResponse,
    clean_num,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["inventory"], dependencies=[Depends(get_current_admin)])


def _serialize_item(item: Item) -> ItemOut:
    return ItemOut(
        id=item.id,
        category_id=item.category_id,
        name=item.name,
        quantity=clean_num(item.quantity),
        low_stock_threshold=clean_num(item.low_stock_threshold),
        is_low_stock=item.quantity <= item.low_stock_threshold,
        sort_order=item.sort_order,
        updated_at=item.updated_at,
    )


def _serialize_category(cat: Category) -> CategoryOut:
    sorted_items = sorted(cat.items, key=lambda x: (x.sort_order, x.id))
    return CategoryOut(
        id=cat.id,
        name=cat.name,
        unit=cat.unit,
        sort_order=cat.sort_order,
        items=[_serialize_item(i) for i in sorted_items],
    )


def _serialize_movement(mov: StockMovement) -> StockMovementOut:
    return StockMovementOut(
        id=mov.id,
        item_id=mov.item_id,
        item_name=mov.item.name,
        category_name=mov.item.category.name,
        unit=mov.item.category.unit,
        mode=mov.mode,
        delta=clean_num(mov.delta),
        previous_qty=clean_num(mov.previous_qty),
        new_qty=clean_num(mov.new_qty),
        note=mov.note,
        created_at=mov.created_at,
    )


@router.get("/categories", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_office_db)) -> list[CategoryOut]:
    """List all categories and their item variations."""
    categories = (
        db.query(Category)
        .options(joinedload(Category.items))
        .order_by(Category.sort_order, Category.id)
        .all()
    )
    return [_serialize_category(cat) for cat in categories]


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(body: CategoryCreate, db: Session = Depends(get_office_db)) -> CategoryOut:
    """Create a new product category (e.g., Nails, Wood Paint, Gum)."""
    name = body.name.strip()
    unit = body.unit.strip()
    if not name or not unit:
        raise HTTPException(status_code=400, detail="Category name and unit are required.")

    existing = db.query(Category).filter(func.lower(Category.name) == name.lower()).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Category '{name}' already exists.")

    max_order = db.query(func.coalesce(func.max(Category.sort_order), -1)).scalar()
    cat = Category(name=name, unit=unit, sort_order=int(max_order) + 1)
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return _serialize_category(cat)


@router.patch("/categories/{category_id}", response_model=CategoryOut)
def update_category(category_id: int, body: CategoryUpdate, db: Session = Depends(get_office_db)) -> CategoryOut:
    """Update category name or unit."""
    cat = db.query(Category).options(joinedload(Category.items)).filter(Category.id == category_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")

    if body.name is not None:
        new_name = body.name.strip()
        if not new_name:
            raise HTTPException(status_code=400, detail="Category name cannot be empty.")
        dup = (
            db.query(Category)
            .filter(func.lower(Category.name) == new_name.lower(), Category.id != category_id)
            .first()
        )
        if dup:
            raise HTTPException(status_code=409, detail=f"Category '{new_name}' already exists.")
        cat.name = new_name

    if body.unit is not None:
        new_unit = body.unit.strip()
        if not new_unit:
            raise HTTPException(status_code=400, detail="Unit cannot be empty.")
        cat.unit = new_unit

    db.commit()
    db.refresh(cat)
    return _serialize_category(cat)


@router.delete("/categories/{category_id}")
def delete_category(category_id: int, db: Session = Depends(get_office_db)) -> dict:
    """Delete a category and all of its items."""
    cat = db.get(Category, category_id)
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    db.delete(cat)
    db.commit()
    return {"ok": True}


@router.post("/items", response_model=ItemOut, status_code=201)
def create_item(
    body: ItemCreate,
    db: Session = Depends(get_office_db),
    username: str = Depends(get_current_admin),
) -> ItemOut:
    """Add a new item variation inside a category."""
    cat = db.get(Category, body.category_id)
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")

    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Item name is required.")

    dup = (
        db.query(Item)
        .filter(Item.category_id == body.category_id, func.lower(Item.name) == name.lower())
        .first()
    )
    if dup:
        raise HTTPException(status_code=409, detail=f"'{name}' already exists under {cat.name}.")

    max_order = (
        db.query(func.coalesce(func.max(Item.sort_order), -1))
        .filter(Item.category_id == body.category_id)
        .scalar()
    )
    item = Item(
        category_id=body.category_id,
        name=name,
        quantity=body.quantity,
        low_stock_threshold=body.low_stock_threshold,
        sort_order=int(max_order) + 1,
        updated_at=utc_now(),
    )
    db.add(item)
    db.flush()

    if body.quantity > 0:
        movement = StockMovement(
            item_id=item.id,
            mode="initial",
            delta=body.quantity,
            previous_qty=Decimal("0"),
            new_qty=body.quantity,
            note="Initial stock",
            created_at=item.updated_at,
        )
        db.add(movement)
        db.flush()
        db.add(
            StockAuditLog(
                source_movement_id=movement.id,
                item_id=item.id,
                item_name=item.name,
                category_name=cat.name,
                unit=cat.unit,
                mode="initial",
                delta=body.quantity,
                previous_qty=Decimal("0"),
                new_qty=body.quantity,
                note="Initial stock",
                actor=username,
                created_at=movement.created_at,
            )
        )

    db.commit()
    db.refresh(item)
    return _serialize_item(item)


@router.patch("/items/{item_id}", response_model=ItemOut)
def update_item(item_id: int, body: ItemUpdate, db: Session = Depends(get_office_db)) -> ItemOut:
    """Rename an item or update its low-stock alert threshold."""
    item = db.get(Item, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found.")

    if body.name is not None:
        new_name = body.name.strip()
        if not new_name:
            raise HTTPException(status_code=400, detail="Item name cannot be empty.")
        dup = (
            db.query(Item)
            .filter(
                Item.category_id == item.category_id,
                func.lower(Item.name) == new_name.lower(),
                Item.id != item_id,
            )
            .first()
        )
        if dup:
            raise HTTPException(status_code=409, detail=f"'{new_name}' already exists in this category.")
        item.name = new_name

    if body.low_stock_threshold is not None:
        item.low_stock_threshold = body.low_stock_threshold

    db.commit()
    db.refresh(item)
    return _serialize_item(item)


@router.delete("/items/{item_id}")
def delete_item(item_id: int, db: Session = Depends(get_office_db)) -> dict:
    """Delete an item variation and its movement history."""
    item = db.get(Item, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found.")
    db.delete(item)
    db.commit()
    return {"ok": True}


@router.post("/items/{item_id}/stock", response_model=StockUpdateResponse)
def update_stock(
    item_id: int,
    body: StockUpdateRequest,
    request: Request,
    db: Session = Depends(get_office_db),
    auth_db: Session = Depends(get_auth_db),
    username: str = Depends(get_current_admin),
) -> StockUpdateResponse:
    """Adjust stock by delta (+/-) or set exact count, recording an audit movement."""
    item = db.query(Item).options(joinedload(Item.category)).filter(Item.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found.")

    previous_qty = Decimal(item.quantity)
    amount = Decimal(body.amount)

    if body.mode == "adjust":
        if amount == 0:
            raise HTTPException(status_code=400, detail="Adjustment amount cannot be 0.")
        new_qty = previous_qty + amount
    else:
        new_qty = amount

    if new_qty < 0:
        raise HTTPException(
            status_code=400,
            detail=f"Stock cannot go below 0 (current: {clean_num(previous_qty)}).",
        )

    delta = new_qty - previous_qty
    session_id = request.state.session_id
    active_session = (
        auth_db.query(AdminLoginSession)
        .filter(AdminLoginSession.id == session_id)
        .with_for_update()
        .first()
    )
    if active_session is None or active_session.revoked_at is not None:
        raise HTTPException(status_code=401, detail="Session has been revoked.")
    reduction_rows = (
        auth_db.query(SessionReducedItem)
        .filter(SessionReducedItem.session_id == session_id)
        .all()
    )
    reduced_items = {(row.office, row.item_id) for row in reduction_rows}
    office_item = (request.state.office, item.id)
    is_new_reduced_item = office_item not in reduced_items
    large_reduction = previous_qty > 0 and -delta >= previous_qty * Decimal("0.40")
    fourth_distinct_item = is_new_reduced_item and len(reduced_items) >= 3
    password_confirmed = False

    if delta < 0 and (large_reduction or fourth_distinct_item):
        if not body.confirmation_password:
            reason = (
                "This reduction is at least 40% of current stock."
                if large_reduction
                else "This is the fourth distinct stock item reduced during this login."
            )
            raise HTTPException(
                status_code=428,
                detail={"code": "password_confirmation_required", "message": reason},
            )
        verify_current_admin_password(body.confirmation_password, auth_db, request)
        auth_db.query(SessionReducedItem).filter(
            SessionReducedItem.session_id == session_id,
        ).delete(synchronize_session=False)
        if auth_db is not db:
            auth_db.commit()
        password_confirmed = True

    now = utc_now()
    item.quantity = new_qty
    item.updated_at = now

    movement = StockMovement(
        item_id=item.id,
        mode=body.mode,
        delta=delta,
        previous_qty=previous_qty,
        new_qty=new_qty,
        note=body.note,
        created_at=now,
    )
    db.add(movement)
    db.flush()
    db.add(
        StockAuditLog(
            source_movement_id=movement.id,
            item_id=item.id,
            item_name=item.name,
            category_name=item.category.name,
            unit=item.category.unit,
            mode=body.mode,
            delta=delta,
            previous_qty=previous_qty,
            new_qty=new_qty,
            note=body.note,
            actor=username,
            created_at=now,
        )
    )
    if delta < 0 and is_new_reduced_item and not password_confirmed:
        auth_db.add(
            SessionReducedItem(
                session_id=session_id,
                office=request.state.office,
                item_id=item.id,
            )
        )
    if auth_db is not db:
        auth_db.commit()

    db.commit()
    db.refresh(item)
    db.refresh(movement)

    try:
        notify_stock_event(
            db,
            category_name=item.category.name,
            item_name=item.name,
            unit=item.category.unit,
            previous_qty=previous_qty,
            new_qty=new_qty,
            delta=delta,
            threshold=item.low_stock_threshold,
            note=body.note,
        )
    except Exception as exc:
        logger.warning("Push notification dispatch failed after stock update: %s", exc)

    return StockUpdateResponse(item=_serialize_item(item), movement=_serialize_movement(movement))


@router.get("/items/{item_id}/movements", response_model=list[StockMovementOut])
def item_movements(
    item_id: int,
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_office_db),
) -> list[StockMovementOut]:
    """Return recent stock update history for a single item."""
    item = db.get(Item, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found.")

    movements = (
        db.query(StockMovement)
        .options(joinedload(StockMovement.item).joinedload(Item.category))
        .filter(StockMovement.item_id == item_id)
        .order_by(StockMovement.created_at.desc(), StockMovement.id.desc())
        .limit(limit)
        .all()
    )
    return [_serialize_movement(m) for m in movements]


@router.get("/movements", response_model=list[StockMovementOut])
def recent_movements(
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_office_db),
) -> list[StockMovementOut]:
    """Return global recent stock update history across all items."""
    movements = (
        db.query(StockMovement)
        .options(joinedload(StockMovement.item).joinedload(Item.category))
        .order_by(StockMovement.created_at.desc(), StockMovement.id.desc())
        .limit(limit)
        .all()
    )
    return [_serialize_movement(m) for m in movements]
