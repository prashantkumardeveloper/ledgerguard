from datetime import datetime, timedelta, timezone
import uuid
from typing import Any, Dict, Optional
from sqlalchemy.orm import Session
from app.core.events import event_manager
from app.models.entities import (
    Account,
    Alert,
    Case,
    CaseAlert,
    CaseEvent,
    Counterparty,
    Customer,
    Device,
    FeatureSnapshot,
    SLAPolicy,
    Transaction,
    User,
)
from app.services.audit_service import record_audit_log
from app.services.entity_graph import link_transaction_entities
from app.services.feature_service import extract_transaction_features
from app.services.risk_scoring import ensure_model_version_recorded, score_transaction
from app.services.rule_engine import evaluate_active_rules


DEFAULT_SLA_HOURS = {
    "Critical": 4,
    "High": 12,
    "Medium": 24,
    "Low": 72,
}


def _get_sla_hours(db: Session, risk_category: str) -> int:
    policy = (
        db.query(SLAPolicy)
        .filter(SLAPolicy.risk_category == risk_category, SLAPolicy.is_active.is_(True))
        .first()
    )
    if policy:
        return int(policy.target_hours)
    return DEFAULT_SLA_HOURS.get(risk_category, 24)


def _pick_default_analyst(db: Session) -> Optional[User]:
    return (
        db.query(User)
        .filter(User.role_name == "Analyst", User.is_active.is_(True))
        .order_by(User.id.asc())
        .first()
    )


def process_transaction_pipeline(
    db: Session,
    txn: Transaction,
    *,
    actor_email: str = "system@ledgerguard.local",
    actor_role: str = "System",
    actor_id: Optional[int] = None,
    emit_realtime: bool = True,
) -> Dict[str, Any]:
    """
    Execute the complete real-time AML monitoring workflow:
      Transaction Received -> Feature Extraction -> Rule Evaluation ->
      AI Risk Scoring -> Alert Creation -> Entity Linking ->
      Case Creation/Update -> Audit Log -> SSE Event Broadcast.
    """
    customer = db.query(Customer).filter(Customer.id == txn.customer_id).first()
    account = db.query(Account).filter(Account.id == txn.account_id).first()
    counterparty = (
        db.query(Counterparty).filter(Counterparty.id == txn.counterparty_id).first()
        if txn.counterparty_id
        else None
    )
    device = (
        db.query(Device).filter(Device.id == txn.device_id).first()
        if txn.device_id
        else None
    )

    # 1. Feature Update
    features = extract_transaction_features(db, txn, customer, counterparty, device)

    # 2. Rule Evaluation
    rule_hits = evaluate_active_rules(db, txn, features)

    # 3. AI Risk Scoring + SHAP Explainability
    ensure_model_version_recorded(db, created_by=actor_id)
    score_out = score_transaction(features, rule_hits)

    txn.risk_score = score_out["risk_score"]
    txn.risk_category = score_out["risk_category"]
    txn.risk_indicators = [r["code"] for r in score_out["reason_codes"]]

    # Persist FeatureSnapshot (upsert if re-evaluated)
    snap = (
        db.query(FeatureSnapshot)
        .filter(FeatureSnapshot.transaction_id == txn.id)
        .first()
    )
    if snap:
        snap.features_json = features
        snap.shap_values_json = score_out["shap_factors"]
        snap.reason_codes_json = score_out["reason_codes"]
        snap.model_version = score_out["model_version"]
    else:
        snap = FeatureSnapshot(
            transaction_id=txn.id,
            customer_id=customer.id,
            features_json=features,
            shap_values_json=score_out["shap_factors"],
            reason_codes_json=score_out["reason_codes"],
            model_version=score_out["model_version"],
        )
        db.add(snap)

    # 4. Entity Linking
    is_suspicious = txn.risk_score >= 60.0 or len(rule_hits) > 0
    link_transaction_entities(db, txn, customer, account, counterparty, device, is_suspicious)

    # 5. Alert Creation (if risk >= 30 or any rule triggered)
    created_alert: Optional[Alert] = None
    linked_case: Optional[Case] = None

    if txn.risk_score >= 30.0 or len(rule_hits) > 0:
        existing_alert = db.query(Alert).filter(Alert.transaction_id == txn.id).first()
        if not existing_alert:
            now = datetime.now(timezone.utc)
            sla_hours = _get_sla_hours(db, txn.risk_category)
            analyst = _pick_default_analyst(db)
            primary_rule = rule_hits[0] if rule_hits else None
            title = (
                f"{primary_rule.rule_name} — {customer.full_name}"
                if primary_rule
                else f"ML Risk Anomaly ({txn.risk_category}) — {customer.full_name}"
            )
            priority_score = round(min(100.0, txn.risk_score * 0.85 + len(rule_hits) * 5.0), 1)
            created_alert = Alert(
                alert_ref=f"ALT-{uuid.uuid4().hex[:8].upper()}",
                transaction_id=txn.id,
                customer_id=customer.id,
                rule_id=primary_rule.rule_id if primary_rule else None,
                priority_score=priority_score,
                risk_score=txn.risk_score,
                risk_category=txn.risk_category,
                title=title,
                reason_codes=score_out["reason_codes"],
                status="Open",
                assigned_to=analyst.id if analyst else None,
                sla_deadline=now + timedelta(hours=sla_hours),
            )
            db.add(created_alert)
            db.flush()

            record_audit_log(
                db,
                actor_id=actor_id,
                actor_email=actor_email,
                actor_role=actor_role,
                action="ALERT_CREATED",
                entity_type="Alert",
                entity_id=created_alert.alert_ref,
                metadata={
                    "transaction_ref": txn.transaction_ref,
                    "risk_score": txn.risk_score,
                    "risk_category": txn.risk_category,
                    "rules_triggered": [h.rule_code for h in rule_hits],
                },
            )

            # 6. Case Creation / Grouping for High & Critical alerts
            if txn.risk_score >= 60.0 or len(rule_hits) >= 2:
                open_case = (
                    db.query(Case)
                    .filter(
                        Case.primary_customer_id == customer.id,
                        Case.status.in_(["Open", "Under Review", "Escalated"]),
                    )
                    .order_by(Case.created_at.desc())
                    .first()
                )
                if open_case:
                    open_case.risk_score = max(float(open_case.risk_score), float(txn.risk_score))
                    if txn.risk_category == "Critical":
                        open_case.severity = "Critical"
                    linked_case = open_case
                    db.add(CaseAlert(case_id=open_case.id, alert_id=created_alert.id))
                    db.add(
                        CaseEvent(
                            case_id=open_case.id,
                            actor_id=actor_id,
                            event_type="ALERT_LINKED",
                            title=f"Linked new alert {created_alert.alert_ref}",
                            details=f"Transaction {txn.transaction_ref} (${txn.amount:,.2f}) grouped into existing open case.",
                        )
                    )
                else:
                    linked_case = Case(
                        case_ref=f"CASE-{uuid.uuid4().hex[:7].upper()}",
                        title=f"AML Investigation — {customer.full_name} ({txn.risk_category})",
                        description=(
                            f"Automated investigation opened by LedgerGuard monitoring pipeline following "
                            f"{created_alert.alert_ref} (Risk Score: {txn.risk_score}/100)."
                        ),
                        primary_customer_id=customer.id,
                        risk_score=txn.risk_score,
                        severity=txn.risk_category if txn.risk_category in {"High", "Critical"} else "High",
                        status="Under Review",
                        disposition="Under Review",
                        assigned_to=analyst.id if analyst else None,
                        created_by=actor_id,
                        sla_deadline=now + timedelta(hours=sla_hours),
                    )
                    db.add(linked_case)
                    db.flush()
                    db.add(CaseAlert(case_id=linked_case.id, alert_id=created_alert.id))
                    db.add(
                        CaseEvent(
                            case_id=linked_case.id,
                            actor_id=actor_id,
                            event_type="CASE_CREATED",
                            title=f"Investigation case {linked_case.case_ref} opened",
                            details=f"Triggered by {created_alert.alert_ref} on transaction {txn.transaction_ref}.",
                        )
                    )
                    record_audit_log(
                        db,
                        actor_id=actor_id,
                        actor_email=actor_email,
                        actor_role=actor_role,
                        action="CASE_CREATED",
                        entity_type="Case",
                        entity_id=linked_case.case_ref,
                        metadata={
                            "alert_ref": created_alert.alert_ref,
                            "customer_id": customer.id,
                            "risk_score": txn.risk_score,
                        },
                    )

    db.flush()

    if emit_realtime:
        event_manager.publish_sync(
            "transaction_processed",
            {
                "transaction_ref": txn.transaction_ref,
                "amount": float(txn.amount),
                "risk_score": txn.risk_score,
                "risk_category": txn.risk_category,
                "alert_ref": created_alert.alert_ref if created_alert else None,
                "case_ref": linked_case.case_ref if linked_case else None,
            },
        )

    return {
        "transaction_id": txn.id,
        "transaction_ref": txn.transaction_ref,
        "risk_score": txn.risk_score,
        "risk_category": txn.risk_category,
        "rules_triggered": [h.rule_code for h in rule_hits],
        "alert_ref": created_alert.alert_ref if created_alert else None,
        "case_ref": linked_case.case_ref if linked_case else None,
    }
