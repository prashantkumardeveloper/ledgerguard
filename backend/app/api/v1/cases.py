from datetime import datetime, timedelta, timezone
import uuid
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.events import event_manager
from app.models.entities import (
    Alert,
    Case,
    CaseAlert,
    CaseEvent,
    Customer,
    Disposition,
    Evidence,
    Transaction,
    User,
)
from app.schemas.domain import CaseCreate, CaseNoteCreate, CaseUpdate, EvidenceCreate
from app.services.audit_service import record_audit_log
from app.services.entity_graph import build_entity_graph
from app.services.narrative_service import generate_case_narrative
from app.services.pdf_service import generate_case_evidence_pdf

router = APIRouter(prefix="/cases", tags=["Cases"])


def _serialize_case_summary(cs: Case, db: Session) -> Dict[str, Any]:
    dl = cs.sla_deadline if cs.sla_deadline.tzinfo else cs.sla_deadline.replace(tzinfo=timezone.utc)
    rem_sec = int((dl - datetime.now(timezone.utc)).total_seconds())
    alert_count = db.query(CaseAlert).filter(CaseAlert.case_id == cs.id).count()
    return {
        "id": cs.id,
        "case_ref": cs.case_ref,
        "title": cs.title,
        "description": cs.description,
        "primary_customer_id": cs.primary_customer_id,
        "customer_name": cs.primary_customer.full_name if cs.primary_customer else None,
        "customer_external_id": cs.primary_customer.external_id if cs.primary_customer else None,
        "risk_score": float(cs.risk_score),
        "severity": cs.severity,
        "status": cs.status,
        "disposition": cs.disposition,
        "assigned_to": cs.assigned_to,
        "assigned_to_name": cs.assignee.full_name if cs.assignee else "Unassigned",
        "alert_count": alert_count,
        "sla_deadline": cs.sla_deadline.isoformat(),
        "sla_remaining_seconds": rem_sec,
        "is_overdue": rem_sec < 0 and cs.status != "Closed",
        "escalated_at": cs.escalated_at.isoformat() if cs.escalated_at else None,
        "resolved_at": cs.resolved_at.isoformat() if cs.resolved_at else None,
        "created_at": cs.created_at.isoformat(),
        "updated_at": cs.updated_at.isoformat(),
    }


@router.get("")
def list_cases(
    status_filter: Optional[str] = Query(None, alias="status"),
    severity: Optional[str] = Query(None),
    disposition: Optional[str] = Query(None),
    assigned_only: bool = Query(False),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Case).join(Customer, Case.primary_customer_id == Customer.id)
    if status_filter and status_filter != "All":
        q = q.filter(Case.status == status_filter)
    if severity and severity != "All":
        q = q.filter(Case.severity == severity)
    if disposition and disposition != "All":
        q = q.filter(Case.disposition == disposition)
    if assigned_only:
        q = q.filter(Case.assigned_to == current_user.id)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (Case.case_ref.ilike(like))
            | (Case.title.ilike(like))
            | (Customer.full_name.ilike(like))
        )

    total = q.count()
    items = (
        q.order_by(desc(Case.risk_score), desc(Case.created_at))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [_serialize_case_summary(cs, db) for cs in items],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_case(
    payload: CaseCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    customer = db.query(Customer).filter(Customer.id == payload.primary_customer_id).first()
    if not customer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Primary customer not found")

    now = datetime.now(timezone.utc)
    sla_hours = {"Critical": 4, "High": 12, "Medium": 24, "Low": 72}.get(payload.severity, 12)
    assignee_id = payload.assigned_to or current_user.id

    alerts = (
        db.query(Alert).filter(Alert.id.in_(payload.alert_ids)).all()
        if payload.alert_ids
        else []
    )
    max_score = max([float(a.risk_score) for a in alerts], default=70.0)

    case = Case(
        case_ref=f"CASE-{uuid.uuid4().hex[:7].upper()}",
        title=payload.title.strip(),
        description=payload.description.strip(),
        primary_customer_id=customer.id,
        risk_score=max_score,
        severity=payload.severity,
        status="Under Review",
        disposition="Under Review",
        assigned_to=assignee_id,
        created_by=current_user.id,
        sla_deadline=now + timedelta(hours=sla_hours),
    )
    db.add(case)
    db.flush()

    for al in alerts:
        db.add(CaseAlert(case_id=case.id, alert_id=al.id))

    db.add(
        CaseEvent(
            case_id=case.id,
            actor_id=current_user.id,
            event_type="CASE_CREATED",
            title=f"Case {case.case_ref} created by {current_user.full_name}",
            details=payload.description or "Manual case creation",
        )
    )
    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="CASE_CREATED",
        entity_type="Case",
        entity_id=case.case_ref,
        metadata={"customer_id": customer.id, "alert_count": len(alerts)},
    )
    db.commit()
    db.refresh(case)
    event_manager.publish_sync("case_created", {"case_ref": case.case_ref, "severity": case.severity})
    return _serialize_case_summary(case, db)


@router.get("/{case_id}")
def get_case_workbench(
    case_id: int,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cs = db.query(Case).filter(Case.id == case_id).first()
    if not cs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Case not found")

    linked_alerts = (
        db.query(Alert)
        .join(CaseAlert, CaseAlert.alert_id == Alert.id)
        .filter(CaseAlert.case_id == cs.id)
        .order_by(desc(Alert.priority_score))
        .all()
    )
    txn_ids = [a.transaction_id for a in linked_alerts]
    txns = (
        db.query(Transaction)
        .filter(Transaction.id.in_(txn_ids))
        .order_by(desc(Transaction.occurred_at))
        .all()
        if txn_ids
        else (
            db.query(Transaction)
            .filter(Transaction.customer_id == cs.primary_customer_id)
            .order_by(desc(Transaction.occurred_at))
            .limit(10)
            .all()
        )
    )
    cust_ids = list({cs.primary_customer_id, *[a.customer_id for a in linked_alerts]})
    related_customers = db.query(Customer).filter(Customer.id.in_(cust_ids)).all()
    events = (
        db.query(CaseEvent)
        .filter(CaseEvent.case_id == cs.id)
        .order_by(desc(CaseEvent.created_at))
        .all()
    )
    evidences = (
        db.query(Evidence)
        .filter(Evidence.case_id == cs.id)
        .order_by(desc(Evidence.created_at))
        .all()
    )
    graph = build_entity_graph(db, case_id=cs.id)

    summary = _serialize_case_summary(cs, db)
    summary["related_customers"] = [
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
        }
        for c in related_customers
    ]
    summary["linked_alerts"] = [
        {
            "id": a.id,
            "alert_ref": a.alert_ref,
            "title": a.title,
            "priority_score": float(a.priority_score),
            "risk_score": float(a.risk_score),
            "risk_category": a.risk_category,
            "reason_codes": a.reason_codes or [],
            "status": a.status,
            "created_at": a.created_at.isoformat(),
        }
        for a in linked_alerts
    ]
    summary["transactions"] = [
        {
            "id": t.id,
            "transaction_ref": t.transaction_ref,
            "amount": float(t.amount),
            "currency": t.currency,
            "txn_type": t.txn_type,
            "channel": t.channel,
            "location_city": t.location_city,
            "location_country": t.location_country,
            "counterparty_name": t.counterparty.name if t.counterparty else None,
            "status": t.status,
            "risk_score": float(t.risk_score),
            "risk_category": t.risk_category,
            "pattern_label": t.pattern_label,
            "occurred_at": t.occurred_at.isoformat(),
        }
        for t in txns
    ]
    summary["events"] = [
        {
            "id": ev.id,
            "event_type": ev.event_type,
            "title": ev.title,
            "details": ev.details,
            "actor_name": ev.actor.full_name if ev.actor else "System",
            "created_at": ev.created_at.isoformat(),
        }
        for ev in events
    ]
    summary["evidences"] = [
        {
            "id": item.id,
            "title": item.title,
            "evidence_type": item.evidence_type,
            "description": item.description,
            "file_name": item.file_name,
            "uploaded_by_name": item.uploader.full_name if item.uploader else "Analyst",
            "created_at": item.created_at.isoformat(),
        }
        for item in evidences
    ]
    summary["entity_graph"] = graph
    return summary


@router.patch("/{case_id}")
def update_case(
    case_id: int,
    payload: CaseUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cs = db.query(Case).filter(Case.id == case_id).first()
    if not cs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Case not found")

    if payload.assigned_to is not None:
        if current_user.role_name == "Analyst" and payload.assigned_to != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Analysts cannot reassign cases to other investigators",
            )
        assignee = db.query(User).filter(User.id == payload.assigned_to).first()
        if not assignee:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignee not found")
        cs.assigned_to = assignee.id
        db.add(
            CaseEvent(
                case_id=cs.id,
                actor_id=current_user.id,
                event_type="CASE_ASSIGNED",
                title=f"Case assigned to {assignee.full_name}",
                details=payload.rationale or f"Assigned by {current_user.full_name}",
            )
        )
        record_audit_log(
            db,
            actor_id=current_user.id,
            actor_email=current_user.email,
            actor_role=current_user.role_name,
            action="CASE_ASSIGNED",
            entity_type="Case",
            entity_id=cs.case_ref,
            metadata={"assigned_to": assignee.email},
        )

    if payload.disposition is not None:
        cs.disposition = payload.disposition
        if payload.disposition == "Escalated":
            cs.status = "Escalated"
            cs.escalated_at = datetime.now(timezone.utc)
        elif payload.disposition in {"False Positive", "Closed"}:
            cs.status = "Closed"
            cs.resolved_at = datetime.now(timezone.utc)
        elif payload.disposition == "Suspicious Activity" and payload.status is None:
            cs.status = "Under Review"

        db.add(
            Disposition(
                case_id=cs.id,
                disposition=payload.disposition,
                rationale=payload.rationale or "",
                decided_by=current_user.id,
            )
        )
        db.add(
            CaseEvent(
                case_id=cs.id,
                actor_id=current_user.id,
                event_type="ESCALATED" if payload.disposition == "Escalated" else "DISPOSITION_UPDATED",
                title=f"Disposition updated to {payload.disposition}",
                details=payload.rationale or "Updated via Case Workbench",
            )
        )
        record_audit_log(
            db,
            actor_id=current_user.id,
            actor_email=current_user.email,
            actor_role=current_user.role_name,
            action="DISPOSITION_CHANGED",
            entity_type="Case",
            entity_id=cs.case_ref,
            metadata={"disposition": payload.disposition, "rationale": payload.rationale},
        )

    if payload.status is not None:
        cs.status = payload.status
        if payload.status == "Escalated" and not cs.escalated_at:
            cs.escalated_at = datetime.now(timezone.utc)
        if payload.status == "Closed" and not cs.resolved_at:
            cs.resolved_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(cs)
    event_manager.publish_sync(
        "case_updated",
        {"case_ref": cs.case_ref, "status": cs.status, "disposition": cs.disposition},
    )
    return _serialize_case_summary(cs, db)


@router.post("/{case_id}/notes")
def add_case_note(
    case_id: int,
    payload: CaseNoteCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cs = db.query(Case).filter(Case.id == case_id).first()
    if not cs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Case not found")

    ev = CaseEvent(
        case_id=cs.id,
        actor_id=current_user.id,
        event_type="NOTE_ADDED",
        title=f"Analyst note by {current_user.full_name}",
        details=payload.note.strip(),
    )
    db.add(ev)
    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="CASE_NOTE_ADDED",
        entity_type="Case",
        entity_id=cs.case_ref,
        metadata={"note_preview": payload.note[:120]},
    )
    db.commit()
    db.refresh(ev)
    return {
        "id": ev.id,
        "event_type": ev.event_type,
        "title": ev.title,
        "details": ev.details,
        "actor_name": current_user.full_name,
        "created_at": ev.created_at.isoformat(),
    }


@router.post("/{case_id}/evidence", status_code=status.HTTP_201_CREATED)
def add_case_evidence(
    case_id: int,
    payload: EvidenceCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cs = db.query(Case).filter(Case.id == case_id).first()
    if not cs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Case not found")

    item = Evidence(
        case_id=cs.id,
        title=payload.title.strip(),
        evidence_type=payload.evidence_type,
        description=payload.description.strip(),
        file_name=payload.file_name,
        uploaded_by=current_user.id,
    )
    db.add(item)
    db.add(
        CaseEvent(
            case_id=cs.id,
            actor_id=current_user.id,
            event_type="EVIDENCE_ATTACHED",
            title=f"Evidence attached: {item.title}",
            details=f"Type: {item.evidence_type}. {item.description}",
        )
    )
    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="EVIDENCE_ADDED",
        entity_type="Case",
        entity_id=cs.case_ref,
        metadata={"evidence_title": item.title, "evidence_type": item.evidence_type},
    )
    db.commit()
    db.refresh(item)
    return {
        "id": item.id,
        "title": item.title,
        "evidence_type": item.evidence_type,
        "description": item.description,
        "file_name": item.file_name,
        "uploaded_by_name": current_user.full_name,
        "created_at": item.created_at.isoformat(),
    }


@router.post("/{case_id}/narrative")
def build_case_narrative(
    case_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cs = db.query(Case).filter(Case.id == case_id).first()
    if not cs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Case not found")

    narrative = generate_case_narrative(db, cs)
    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="NARRATIVE_DRAFT_GENERATED",
        entity_type="Case",
        entity_id=cs.case_ref,
        metadata={"facts_used": narrative["facts_used"]},
    )
    db.commit()
    return narrative


@router.get("/{case_id}/evidence-pack")
def download_evidence_pack(
    case_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cs = db.query(Case).filter(Case.id == case_id).first()
    if not cs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Case not found")

    pdf_bytes = generate_case_evidence_pdf(db, cs)
    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="EVIDENCE_PACK_GENERATED",
        entity_type="Case",
        entity_id=cs.case_ref,
        metadata={"bytes": len(pdf_bytes)},
    )
    db.commit()

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="LedgerGuard_{cs.case_ref}_EvidencePack.pdf"'
        },
    )
