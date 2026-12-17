from typing import Dict
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.core.events import event_manager
from app.core.seed import seed_synthetic_batch
from app.models.entities import (
    Account,
    Alert,
    Case,
    CaseAlert,
    CaseEvent,
    Counterparty,
    Customer,
    Device,
    Disposition,
    EntityLink,
    Evidence,
    FeatureSnapshot,
    Transaction,
    User,
)
from app.schemas.domain import SimulatorRunRequest
from app.services.audit_service import record_audit_log
from app.services.pipeline import process_transaction_pipeline

router = APIRouter(prefix="/simulator", tags=["Transaction Simulator"])


@router.post("/generate")
def generate_synthetic_batch(
    payload: SimulatorRunRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = seed_synthetic_batch(
        db,
        count=payload.count,
        seed=payload.seed or 0 or None,
        actor=current_user,
    )
    event_manager.publish_sync(
        "simulator_completed",
        {
            "transactions_generated": result["transactions_generated"],
            "alerts_created": result["alerts_created"],
            "cases_created": result["cases_created"],
        },
    )
    return result


@router.post("/run-monitoring")
def run_monitoring_sweep(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Evaluate all transactions that do not yet have a FeatureSnapshot or re-run monitoring.
    """
    scored_ids = {row[0] for row in db.query(FeatureSnapshot.transaction_id).all()}
    pending_txns = (
        db.query(Transaction)
        .filter(~Transaction.id.in_(scored_ids) if scored_ids else True)
        .order_by(Transaction.occurred_at.asc())
        .limit(500)
        .all()
    )
    alerts_created = 0
    cases_created = 0
    for txn in pending_txns:
        res = process_transaction_pipeline(
            db,
            txn,
            actor_id=current_user.id,
            actor_email=current_user.email,
            actor_role=current_user.role_name,
            emit_realtime=False,
        )
        if res["alert_ref"]:
            alerts_created += 1
        if res["case_ref"]:
            cases_created += 1

    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="MONITORING_SWEEP_EXECUTED",
        entity_type="Pipeline",
        entity_id="sweep",
        metadata={"processed": len(pending_txns), "alerts_created": alerts_created},
    )
    db.commit()
    event_manager.publish_sync("monitoring_completed", {"processed": len(pending_txns), "alerts_created": alerts_created})
    return {
        "transactions_processed": len(pending_txns),
        "alerts_created": alerts_created,
        "cases_created": cases_created,
    }


@router.post("/reset")
def reset_demo_data(
    current_user: User = Depends(require_roles(["Admin", "Supervisor"])),
    db: Session = Depends(get_db),
):
    db.query(CaseAlert).delete()
    db.query(CaseEvent).delete()
    db.query(Evidence).delete()
    db.query(Disposition).delete()
    db.query(Case).delete()
    db.query(Alert).delete()
    db.query(FeatureSnapshot).delete()
    db.query(EntityLink).delete()
    db.query(Transaction).delete()
    db.query(Account).delete()
    db.query(Customer).delete()
    db.query(Counterparty).delete()
    db.query(Device).delete()
    db.commit()

    seeded = seed_synthetic_batch(db, count=90, seed=101, actor=current_user)
    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="DEMO_DATA_RESET",
        entity_type="Simulator",
        entity_id="reset",
        metadata=seeded,
    )
    db.commit()
    event_manager.publish_sync("demo_reset", seeded)
    return {"message": "Synthetic demo dataset reset and re-monitored successfully", **seeded}


@router.get("/patterns")
def get_generated_patterns(
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Transaction.pattern_label, func.count(Transaction.id), func.avg(Transaction.risk_score))
        .group_by(Transaction.pattern_label)
        .all()
    )
    patterns: Dict[str, dict] = {}
    for label, count, avg_score in rows:
        key = label or "baseline_legitimate"
        patterns[key] = {
            "pattern": key,
            "display_name": key.replace("_", " ").title(),
            "count": int(count),
            "avg_risk_score": round(float(avg_score or 0.0), 1),
        }

    recent_suspicious = (
        db.query(Transaction)
        .filter(Transaction.pattern_label.isnot(None))
        .order_by(Transaction.occurred_at.desc())
        .limit(20)
        .all()
    )
    return {
        "synthetic_disclaimer": "All entities and transactions in LedgerGuard are 100% synthetic data generated for AML demonstration.",
        "patterns": list(patterns.values()),
        "recent_suspicious_samples": [
            {
                "id": t.id,
                "transaction_ref": t.transaction_ref,
                "pattern_label": t.pattern_label,
                "amount": float(t.amount),
                "currency": t.currency,
                "risk_score": float(t.risk_score),
                "risk_category": t.risk_category,
                "location": f"{t.location_city}, {t.location_country}",
                "occurred_at": t.occurred_at.isoformat(),
            }
            for t in recent_suspicious
        ],
    }
