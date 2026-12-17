from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import Alert, Case, Customer, Transaction, User

router = APIRouter(prefix="/customers", tags=["Customers"])


@router.get("")
def list_customers(
    search: Optional[str] = Query(None),
    risk_tier: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Customer)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            or_(
                Customer.full_name.ilike(like),
                Customer.external_id.ilike(like),
                Customer.country.ilike(like),
            )
        )
    if risk_tier and risk_tier != "All":
        q = q.filter(Customer.risk_tier == risk_tier)

    customers = q.order_by(Customer.id.asc()).limit(limit).all()
    return {
        "items": [
            {
                "id": c.id,
                "external_id": c.external_id,
                "full_name": c.full_name,
                "email": c.email,
                "country": c.country,
                "city": c.city,
                "risk_tier": c.risk_tier,
                "kyc_status": c.kyc_status,
                "account_age_days": c.account_age_days,
                "segment": c.segment,
                "accounts_count": len(c.accounts),
            }
            for c in customers
        ]
    }


@router.get("/{customer_id}")
def get_customer_detail(
    customer_id: int,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")

    recent_txns = (
        db.query(Transaction)
        .filter(Transaction.customer_id == c.id)
        .order_by(Transaction.occurred_at.desc())
        .limit(20)
        .all()
    )
    alerts = (
        db.query(Alert)
        .filter(Alert.customer_id == c.id)
        .order_by(Alert.created_at.desc())
        .limit(20)
        .all()
    )
    cases = (
        db.query(Case)
        .filter(Case.primary_customer_id == c.id)
        .order_by(Case.created_at.desc())
        .limit(10)
        .all()
    )

    return {
        "id": c.id,
        "external_id": c.external_id,
        "full_name": c.full_name,
        "email": c.email,
        "phone": c.phone,
        "country": c.country,
        "city": c.city,
        "risk_tier": c.risk_tier,
        "kyc_status": c.kyc_status,
        "account_age_days": c.account_age_days,
        "segment": c.segment,
        "accounts": [
            {
                "id": a.id,
                "account_number": a.account_number,
                "account_type": a.account_type,
                "currency": a.currency,
                "balance": a.balance,
                "status": a.status,
            }
            for a in c.accounts
        ],
        "recent_transactions": [
            {
                "id": t.id,
                "transaction_ref": t.transaction_ref,
                "amount": t.amount,
                "currency": t.currency,
                "risk_score": t.risk_score,
                "risk_category": t.risk_category,
                "occurred_at": t.occurred_at.isoformat(),
            }
            for t in recent_txns
        ],
        "alerts": [
            {
                "id": a.id,
                "alert_ref": a.alert_ref,
                "title": a.title,
                "risk_score": a.risk_score,
                "status": a.status,
            }
            for a in alerts
        ],
        "cases": [
            {
                "id": cs.id,
                "case_ref": cs.case_ref,
                "title": cs.title,
                "status": cs.status,
                "disposition": cs.disposition,
            }
            for cs in cases
        ],
    }
