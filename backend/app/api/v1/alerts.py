from datetime import datetime, timezone
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import asc, desc
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.events import event_manager
from app.models.entities import (
    Alert,
    CaseAlert,
    Customer,
    Disposition,
    FeatureSnapshot,
    Transaction,
    User,
)
from app.schemas.domain import AlertActionRequest
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/alerts", tags=["Alerts"])


def _sla_remaining_seconds(sla_deadline: datetime) -> int:
    dl = sla_deadline if sla_deadline.tzinfo else sla_deadline.replace(tzinfo=timezone.utc)
    return int((dl - datetime.now(timezone.utc)).total_seconds())


def _serialize_alert(a: Alert, db: Session) -> Dict[str, Any]:
    case_link = db.query(CaseAlert).filter(CaseAlert.alert_id == a.id).first()
    rem = _sla_remaining_seconds(a.sla_deadline)
    return {
        "id": a.id,
        "alert_ref": a.alert_ref,
        "transaction_id": a.transaction_id,
        "transaction_ref": a.transaction.transaction_ref if a.transaction else None,
        "amount": float(a.transaction.amount) if a.transaction else 0.0,
        "currency": a.transaction.currency if a.transaction else "USD",
        "customer_id": a.customer_id,
        "customer_name": a.customer.full_name if a.customer else None,
        "customer_external_id": a.customer.external_id if a.customer else None,
        "rule_id": a.rule_id,
        "rule_name": a.rule.name if a.rule else "ML Anomaly",
        "priority_score": float(a.priority_score),
        "risk_score": float(a.risk_score),
        "risk_category": a.risk_category,
        "title": a.title,
        "reason_codes": a.reason_codes or [],
        "notes": a.notes,
        "status": a.status,
        "assigned_to": a.assigned_to,
        "assigned_to_name": a.assignee.full_name if a.assignee else "Unassigned",
        "case_id": case_link.case_id if case_link else None,
        "sla_deadline": a.sla_deadline.isoformat(),
        "sla_remaining_seconds": rem,
        "is_sla_breached": rem < 0 and a.status in {"Open", "In Review", "Escalated"},
        "created_at": a.created_at.isoformat(),
        "updated_at": a.updated_at.isoformat(),
    }


@router.get("")
def list_alerts(
    risk_category: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    assigned_only: bool = Query(False),
    search: Optional[str] = Query(None),
    sort_by: str = Query("priority_score"),
    sort_dir: str = Query("desc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Alert).join(Customer, Alert.customer_id == Customer.id)
    if risk_category and risk_category != "All":
        q = q.filter(Alert.risk_category == risk_category)
    if status_filter and status_filter != "All":
        q = q.filter(Alert.status == status_filter)
    if assigned_only or (current_user.role_name == "Analyst" and assigned_only):
        q = q.filter(Alert.assigned_to == current_user.id)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (Alert.alert_ref.ilike(like))
            | (Alert.title.ilike(like))
            | (Customer.full_name.ilike(like))
        )

    total = q.count()
    sort_col = {
        "priority_score": Alert.priority_score,
        "risk_score": Alert.risk_score,
        "created_at": Alert.created_at,
        "sla_deadline": Alert.sla_deadline,
    }.get(sort_by, Alert.priority_score)
    order_fn = asc if sort_dir.lower() == "asc" else desc

    alerts = (
        q.order_by(order_fn(sort_col), Alert.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [_serialize_alert(a, db) for a in alerts],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    }


@router.get("/{alert_id}")
def get_alert_detail(
    alert_id: int,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")

    data = _serialize_alert(alert, db)
    snap = db.query(FeatureSnapshot).filter(FeatureSnapshot.transaction_id == alert.transaction_id).first()
    txn = db.query(Transaction).filter(Transaction.id == alert.transaction_id).first()
    data["transaction"] = {
        "id": txn.id,
        "transaction_ref": txn.transaction_ref,
        "amount": float(txn.amount),
        "currency": txn.currency,
        "txn_type": txn.txn_type,
        "channel": txn.channel,
        "location_city": txn.location_city,
        "location_country": txn.location_country,
        "status": txn.status,
        "pattern_label": txn.pattern_label,
        "occurred_at": txn.occurred_at.isoformat(),
    } if txn else None
    data["shap_factors"] = snap.shap_values_json if snap else []
    data["features"] = snap.features_json if snap else {}
    return data


@router.patch("/{alert_id}")
def update_alert(
    alert_id: int,
    payload: AlertActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")

    if payload.assigned_to is not None:
        if current_user.role_name == "Analyst" and payload.assigned_to != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only Supervisors or Admins can reassign alerts to other analysts",
            )
        assignee = db.query(User).filter(User.id == payload.assigned_to).first()
        if not assignee:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignee user not found")
        alert.assigned_to = assignee.id

    if payload.status is not None:
        alert.status = payload.status
        if payload.status in {"False Positive", "Suspicious", "Closed"}:
            alert.resolved_at = datetime.now(timezone.utc)
            db.add(
                Disposition(
                    alert_id=alert.id,
                    disposition=payload.status,
                    rationale=payload.notes or "",
                    decided_by=current_user.id,
                )
            )

    if payload.notes is not None:
        alert.notes = payload.notes

    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="ALERT_UPDATED",
        entity_type="Alert",
        entity_id=alert.alert_ref,
        metadata=payload.model_dump(exclude_none=True),
    )
    db.commit()
    db.refresh(alert)

    event_manager.publish_sync(
        "alert_updated",
        {"alert_ref": alert.alert_ref, "status": alert.status, "assigned_to": alert.assigned_to},
    )
    return _serialize_alert(alert, db)
