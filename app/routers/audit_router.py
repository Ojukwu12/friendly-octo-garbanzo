from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.auth import get_current_admin, get_office_db, verify_current_admin_password
from app.database import get_auth_db
from app.models import StockAuditLog
from app.schemas import AuditHistoryRequest, StockAuditEntryOut, StockAuditPage, clean_num

router = APIRouter(
    prefix="/api/audit",
    tags=["audit"],
    dependencies=[Depends(get_current_admin)],
)

AUDIT_PAGE_SIZE = 100


@router.post("/stock-movements", response_model=StockAuditPage)
def stock_audit_history(
    body: AuditHistoryRequest,
    request: Request,
    office_db: Session = Depends(get_office_db),
    auth_db: Session = Depends(get_auth_db),
) -> StockAuditPage:
    """Return one password-confirmed page of stock audit records for the selected office."""
    verify_current_admin_password(body.password, auth_db, request)

    query = office_db.query(StockAuditLog)
    total = query.count()
    rows = (
        query.order_by(StockAuditLog.created_at.desc(), StockAuditLog.id.desc())
        .offset(body.offset)
        .limit(AUDIT_PAGE_SIZE)
        .all()
    )
    return StockAuditPage(
        items=[
            StockAuditEntryOut(
                id=row.id,
                item_id=row.item_id,
                item_name=row.item_name,
                category_name=row.category_name,
                unit=row.unit,
                mode=row.mode,
                delta=clean_num(row.delta),
                previous_qty=clean_num(row.previous_qty),
                new_qty=clean_num(row.new_qty),
                note=row.note,
                actor=row.actor,
                created_at=row.created_at,
            )
            for row in rows
        ],
        total=total,
        offset=body.offset,
        limit=AUDIT_PAGE_SIZE,
    )
