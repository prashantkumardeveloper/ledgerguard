from dataclasses import dataclass
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session
from app.models.entities import Rule, Transaction


SEVERITY_BOOST = {
    "Low": 8.0,
    "Medium": 15.0,
    "High": 24.0,
    "Critical": 32.0,
}


@dataclass
class RuleHit:
    rule_id: int
    rule_code: str
    rule_name: str
    rule_type: str
    severity: str
    reason: str
    score_boost: float


def evaluate_single_rule(
    rule_type: str,
    cfg: Dict[str, Any],
    features: Dict[str, float],
    txn_amount: float,
    txn_status: str,
) -> Optional[str]:
    """
    Deterministic evaluation engine for AML & fraud detection rules.
    Returns an explanation string if triggered, or None if not triggered.
    """
    rtype = rule_type.upper()

    if rtype == "HIGH_VALUE":
        threshold = float(cfg.get("threshold_amount", 15000))
        if txn_amount >= threshold:
            return f"Transaction amount ${txn_amount:,.2f} exceeds high-value threshold (${threshold:,.2f})"

    elif rtype == "SHORT_WINDOW_BURST":
        min_count = int(cfg.get("min_count_1h", 3))
        if features.get("txn_count_1h", 0) >= min_count:
            return f"{int(features['txn_count_1h'])} transactions within 1-hour window (threshold: {min_count})"

    elif rtype == "UNUSUAL_VELOCITY":
        min_24h = int(cfg.get("min_count_24h", 6))
        min_ratio = float(cfg.get("min_avg_ratio", 4.0))
        if features.get("txn_count_24h", 0) >= min_24h or features.get("amount_vs_avg_ratio", 0) >= min_ratio:
            return (
                f"Velocity spike: {int(features.get('txn_count_24h', 0))} txns/24h, "
                f"{features.get('amount_vs_avg_ratio', 1):.1f}x customer average"
            )

    elif rtype == "NEW_BENEFICIARY_LARGE":
        threshold = float(cfg.get("threshold_amount", 10000))
        if features.get("is_new_beneficiary", 0) >= 1 and txn_amount >= threshold:
            return f"Large transfer (${txn_amount:,.2f}) to newly added beneficiary (threshold: ${threshold:,.2f})"

    elif rtype == "GEOGRAPHIC_ANOMALY":
        threshold = float(cfg.get("threshold_amount", 5000))
        mismatch = features.get("geo_country_mismatch", 0) >= 1
        high_risk = features.get("is_high_risk_country", 0) >= 1
        if (mismatch and high_risk) or (mismatch and txn_amount >= threshold):
            return "Geographic country mismatch / elevated-risk cross-border corridor detected"

    elif rtype == "STRUCTURING_PATTERN":
        min_band = float(cfg.get("min_band", 8500))
        max_band = float(cfg.get("max_band", 9999))
        min_count = int(cfg.get("min_count_24h", 2))
        if min_band <= txn_amount <= max_band and features.get("txn_count_24h", 0) >= min_count:
            return (
                f"Structuring band (${txn_amount:,.2f} within ${min_band:,.0f}-${max_band:,.0f}) "
                f"with {int(features.get('txn_count_24h', 1))} txns in 24h"
            )

    elif rtype == "REPEATED_FAILED_TXNS":
        min_failed = int(cfg.get("min_failed_24h", 2))
        if features.get("failed_txn_count_24h", 0) >= min_failed or (
            txn_status == "Failed" and txn_amount >= float(cfg.get("failed_amount_threshold", 5000))
        ):
            return f"{int(features.get('failed_txn_count_24h', 0))} failed attempts in 24h (threshold: {min_failed})"

    elif rtype == "UNUSUAL_ACCOUNT_ACTIVITY":
        min_shared_dev = int(cfg.get("min_shared_device_accounts", 2))
        min_shared_ben = int(cfg.get("min_shared_beneficiary_customers", 3))
        if (
            features.get("shared_device_accounts", 1) >= min_shared_dev
            or features.get("shared_beneficiary_customers", 1) >= min_shared_ben
            or (features.get("account_age_days", 999) <= 90 and txn_amount >= 8000)
        ):
            return (
                f"Shared device ({int(features.get('shared_device_accounts', 1))} accounts) / "
                f"shared beneficiary ({int(features.get('shared_beneficiary_customers', 1))} customers) anomaly"
            )

    return None


def evaluate_active_rules(
    db: Session,
    txn: Transaction,
    features: Dict[str, float],
) -> List[RuleHit]:
    active_rules = (
        db.query(Rule)
        .filter(Rule.status == "Active")
        .order_by(Rule.id.asc())
        .all()
    )
    hits: List[RuleHit] = []
    for rule in active_rules:
        reason = evaluate_single_rule(
            rule.rule_type,
            rule.threshold_config or {},
            features,
            float(txn.amount),
            txn.status,
        )
        if reason:
            hits.append(
                RuleHit(
                    rule_id=rule.id,
                    rule_code=rule.code,
                    rule_name=rule.name,
                    rule_type=rule.rule_type,
                    severity=rule.severity,
                    reason=reason,
                    score_boost=SEVERITY_BOOST.get(rule.severity, 12.0),
                )
            )
    return hits


def test_rule_against_synthetic_transactions(
    db: Session,
    rule_type: str,
    threshold_config: Dict[str, Any],
    limit: int = 200,
) -> Dict[str, Any]:
    from app.models.entities import FeatureSnapshot

    rows = (
        db.query(Transaction, FeatureSnapshot)
        .outerjoin(FeatureSnapshot, FeatureSnapshot.transaction_id == Transaction.id)
        .order_by(Transaction.occurred_at.desc())
        .limit(limit)
        .all()
    )
    matches = []
    for txn, snap in rows:
        feats = snap.features_json if snap else {
            "amount": float(txn.amount),
            "txn_count_1h": 1.0,
            "txn_count_24h": 1.0,
            "amount_vs_avg_ratio": 1.0,
            "account_age_days": 365.0,
            "is_new_beneficiary": 0.0,
            "geo_country_mismatch": 0.0,
            "is_high_risk_country": 0.0,
            "shared_device_accounts": 1.0,
            "shared_beneficiary_customers": 1.0,
            "failed_txn_count_24h": 1.0 if txn.status == "Failed" else 0.0,
        }
        reason = evaluate_single_rule(
            rule_type, threshold_config, feats, float(txn.amount), txn.status
        )
        if reason:
            matches.append(
                {
                    "transaction_id": txn.id,
                    "transaction_ref": txn.transaction_ref,
                    "amount": float(txn.amount),
                    "currency": txn.currency,
                    "pattern_label": txn.pattern_label,
                    "reason": reason,
                    "occurred_at": txn.occurred_at.isoformat(),
                }
            )
    total_tested = len(rows)
    return {
        "total_tested": total_tested,
        "matched_count": len(matches),
        "match_rate_pct": round((len(matches) / total_tested * 100.0) if total_tested else 0.0, 2),
        "sample_matches": matches[:15],
    }
