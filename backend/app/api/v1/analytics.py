from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models.entities import (
    Alert,
    Case,
    Rule,
    SLAPolicy,
    Transaction,
    User,
)
from app.schemas.domain import SLAPolicyUpdate
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/analytics", tags=["Analytics & SLA"])


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


@router.get("/dashboard")
def get_dashboard_metrics(
    days: int = Query(30, ge=1, le=365),
    risk_category: Optional[str] = Query(None),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=days)

    txn_q = db.query(Transaction).filter(Transaction.occurred_at >= cutoff)
    alert_q = db.query(Alert).filter(Alert.created_at >= cutoff)
    case_q = db.query(Case).filter(Case.created_at >= cutoff)

    if risk_category and risk_category != "All":
        txn_q = txn_q.filter(Transaction.risk_category == risk_category)
        alert_q = alert_q.filter(Alert.risk_category == risk_category)
        case_q = case_q.filter(Case.severity == risk_category)

    txns = txn_q.all()
    alerts = alert_q.all()
    cases = case_q.all()
    all_cases = db.query(Case).all()

    total_transactions = len(txns)
    total_alerts = len(alerts)
    high_risk_alerts = sum(1 for a in alerts if a.risk_category in {"High", "Critical"})
    open_cases = sum(1 for c in cases if c.status in {"Open", "Under Review"})
    escalated_cases = sum(1 for c in cases if c.status == "Escalated" or c.disposition == "Escalated")
    resolved_cases = sum(1 for c in cases if c.status == "Closed")

    # Average investigation time (hours) for resolved cases
    res_durations = []
    for c in all_cases:
        if c.resolved_at and c.created_at:
            diff = (_ensure_utc(c.resolved_at) - _ensure_utc(c.created_at)).total_seconds() / 3600.0
            res_durations.append(max(0.2, diff))
    avg_investigation_hours = round(sum(res_durations) / len(res_durations), 1) if res_durations else 4.2

    # SLA breach percentage across alerts + cases
    total_sla_items = len(alerts) + len(cases)
    breached_count = 0
    for a in alerts:
        if a.status in {"Open", "In Review", "Escalated"} and _ensure_utc(a.sla_deadline) < now:
            breached_count += 1
    for c in cases:
        if c.status != "Closed" and _ensure_utc(c.sla_deadline) < now:
            breached_count += 1
    sla_breach_pct = round((breached_count / total_sla_items * 100.0) if total_sla_items else 0.0, 1)

    # 1. Transaction volume over time (daily buckets)
    vol_map: Dict[str, Dict[str, Any]] = defaultdict(lambda: {"date": "", "transactions": 0, "amount": 0.0, "alerts": 0})
    for t in txns:
        dkey = _ensure_utc(t.occurred_at).strftime("%Y-%m-%d")
        vol_map[dkey]["date"] = dkey
        vol_map[dkey]["transactions"] += 1
        vol_map[dkey]["amount"] = round(vol_map[dkey]["amount"] + float(t.amount), 2)
    for a in alerts:
        dkey = _ensure_utc(a.created_at).strftime("%Y-%m-%d")
        vol_map[dkey]["date"] = dkey
        vol_map[dkey]["alerts"] += 1
    volume_over_time = [vol_map[k] for k in sorted(vol_map.keys())][-14:]

    # 2. Alerts by risk category
    risk_counts = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
    for a in alerts:
        risk_counts[a.risk_category] = risk_counts.get(a.risk_category, 0) + 1
    alerts_by_risk = [{"category": k, "count": v} for k, v in risk_counts.items()]

    # 3. Fraud patterns distribution
    pattern_counts: Dict[str, int] = defaultdict(int)
    for t in txns:
        if t.pattern_label:
            label = t.pattern_label.replace("_", " ").title()
            pattern_counts[label] += 1
    if not pattern_counts:
        pattern_counts["Baseline Monitoring"] = total_transactions
    fraud_patterns = [
        {"pattern": k, "count": v}
        for k, v in sorted(pattern_counts.items(), key=lambda x: x[1], reverse=True)
    ]

    # 4. Case resolution trends (by status/disposition)
    disp_counts: Dict[str, int] = defaultdict(int)
    for c in cases:
        disp_counts[c.disposition] += 1
    case_resolution_trends = [
        {"disposition": k, "count": v}
        for k, v in disp_counts.items()
    ]

    # 5. Analyst workload
    users = db.query(User).filter(User.role_name.in_(["Analyst", "Supervisor"]), User.is_active.is_(True)).all()
    analyst_workload = []
    for u in users:
        u_open_alerts = sum(1 for a in alerts if a.assigned_to == u.id and a.status in {"Open", "In Review", "Escalated"})
        u_open_cases = sum(1 for c in cases if c.assigned_to == u.id and c.status != "Closed")
        u_resolved_cases = sum(1 for c in cases if c.assigned_to == u.id and c.status == "Closed")
        analyst_workload.append(
            {
                "analyst": u.full_name,
                "role": u.role_name,
                "open_alerts": u_open_alerts,
                "open_cases": u_open_cases,
                "resolved_cases": u_resolved_cases,
            }
        )

    # 6. Rule performance
    rules = db.query(Rule).all()
    rule_hits_map: Dict[int, Dict[str, int]] = defaultdict(lambda: {"triggered": 0, "true_positive": 0, "false_positive": 0})
    for a in alerts:
        if a.rule_id:
            rule_hits_map[a.rule_id]["triggered"] += 1
            if a.status in {"Suspicious", "Escalated"}:
                rule_hits_map[a.rule_id]["true_positive"] += 1
            elif a.status == "False Positive":
                rule_hits_map[a.rule_id]["false_positive"] += 1
    rule_performance = [
        {
            "rule_code": r.code,
            "rule_name": r.name[:26],
            "severity": r.severity,
            "triggered": rule_hits_map[r.id]["triggered"],
            "confirmed_suspicious": rule_hits_map[r.id]["true_positive"],
            "false_positive": rule_hits_map[r.id]["false_positive"],
        }
        for r in rules
    ]

    return {
        "kpis": {
            "total_transactions": total_transactions,
            "total_alerts": total_alerts,
            "high_risk_alerts": high_risk_alerts,
            "open_cases": open_cases,
            "escalated_cases": escalated_cases,
            "resolved_cases": resolved_cases,
            "avg_investigation_hours": avg_investigation_hours,
            "sla_breach_pct": sla_breach_pct,
            "total_volume_usd": round(sum(float(t.amount) for t in txns), 2),
        },
        "charts": {
            "volume_over_time": volume_over_time,
            "alerts_by_risk": alerts_by_risk,
            "fraud_patterns": fraud_patterns,
            "case_resolution_trends": case_resolution_trends,
            "analyst_workload": analyst_workload,
            "rule_performance": rule_performance,
        },
    }


@router.get("/sla")
def get_sla_dashboard(
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    policies = db.query(SLAPolicy).order_by(SLAPolicy.target_hours.asc()).all()
    cases = db.query(Case).all()
    alerts = db.query(Alert).all()
    analysts = db.query(User).filter(User.role_name.in_(["Analyst", "Supervisor"]), User.is_active.is_(True)).all()

    overdue_cases = []
    for c in cases:
        dl = _ensure_utc(c.sla_deadline)
        if c.status != "Closed" and dl < now:
            overdue_hours = round((now - dl).total_seconds() / 3600.0, 1)
            overdue_cases.append(
                {
                    "id": c.id,
                    "case_ref": c.case_ref,
                    "title": c.title,
                    "severity": c.severity,
                    "status": c.status,
                    "assigned_to_name": c.assignee.full_name if c.assignee else "Unassigned",
                    "overdue_hours": overdue_hours,
                    "sla_deadline": c.sla_deadline.isoformat(),
                }
            )

    analyst_metrics = []
    for u in analysts:
        u_cases = [c for c in cases if c.assigned_to == u.id]
        u_open = [c for c in u_cases if c.status != "Closed"]
        u_resolved = [c for c in u_cases if c.status == "Closed"]
        u_overdue = [c for c in u_open if _ensure_utc(c.sla_deadline) < now]
        durations = [
            max(0.2, (_ensure_utc(c.resolved_at) - _ensure_utc(c.created_at)).total_seconds() / 3600.0)
            for c in u_resolved
            if c.resolved_at
        ]
        avg_res = round(sum(durations) / len(durations), 1) if durations else None
        u_open_alerts = sum(1 for a in alerts if a.assigned_to == u.id and a.status in {"Open", "In Review", "Escalated"})
        analyst_metrics.append(
            {
                "user_id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "role_name": u.role_name,
                "open_cases": len(u_open),
                "resolved_cases": len(u_resolved),
                "overdue_cases": len(u_overdue),
                "open_alerts": u_open_alerts,
                "avg_resolution_hours": avg_res,
            }
        )

    return {
        "policies": [
            {
                "id": p.id,
                "name": p.name,
                "risk_category": p.risk_category,
                "target_hours": p.target_hours,
                "escalation_hours": p.escalation_hours,
                "is_active": p.is_active,
                "updated_at": p.updated_at.isoformat(),
            }
            for p in policies
        ],
        "overdue_cases": overdue_cases,
        "analyst_metrics": analyst_metrics,
        "summary": {
            "total_cases": len(cases),
            "open_cases": sum(1 for c in cases if c.status != "Closed"),
            "overdue_cases_count": len(overdue_cases),
            "overdue_alerts_count": sum(1 for a in alerts if a.status in {"Open", "In Review"} and _ensure_utc(a.sla_deadline) < now),
        },
    }


@router.patch("/sla-policies/{policy_id}")
def update_sla_policy(
    policy_id: int,
    payload: SLAPolicyUpdate,
    current_user: User = Depends(require_roles(["Admin", "Supervisor"])),
    db: Session = Depends(get_db),
):
    policy = db.query(SLAPolicy).filter(SLAPolicy.id == policy_id).first()
    if not policy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SLA policy not found")

    policy.target_hours = payload.target_hours
    policy.escalation_hours = payload.escalation_hours
    policy.is_active = payload.is_active
    policy.updated_by = current_user.id

    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="SLA_POLICY_UPDATED",
        entity_type="SLAPolicy",
        entity_id=policy.risk_category,
        metadata={"target_hours": payload.target_hours, "escalation_hours": payload.escalation_hours},
    )
    db.commit()
    db.refresh(policy)
    return {
        "id": policy.id,
        "name": policy.name,
        "risk_category": policy.risk_category,
        "target_hours": policy.target_hours,
        "escalation_hours": policy.escalation_hours,
        "is_active": policy.is_active,
    }
