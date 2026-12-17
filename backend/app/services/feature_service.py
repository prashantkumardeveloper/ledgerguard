from datetime import timedelta, timezone
import json
import math
from typing import Dict, Optional
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.events import event_manager
from app.models.entities import Alert, Counterparty, Customer, Device, Transaction


HIGH_RISK_COUNTRIES = {
    "Cayman Islands",
    "Panama",
    "British Virgin Islands",
    "Cyprus",
    "Nigeria",
    "United Arab Emirates",
}


def _ensure_aware(dt):
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def extract_transaction_features(
    db: Session,
    txn: Transaction,
    customer: Customer,
    counterparty: Optional[Counterparty],
    device: Optional[Device],
) -> Dict[str, float]:
    """
    Extract quantitative behavioral, velocity, geographic, and graph features
    from persisted database records (with Redis window cache acceleration when available).
    """
    occurred = _ensure_aware(txn.occurred_at)
    win_1h = occurred - timedelta(hours=1)
    win_24h = occurred - timedelta(hours=24)

    # Check Redis window cache hint (optional acceleration)
    cache_key = f"lg:cust:{customer.id}:stats"
    cached_avg = None
    raw_cache = event_manager.cache_get(cache_key)
    if raw_cache:
        try:
            cached_avg = json.loads(raw_cache).get("avg_amount")
        except Exception:
            cached_avg = None

    txn_count_1h = (
        db.query(func.count(Transaction.id))
        .filter(
            Transaction.customer_id == customer.id,
            Transaction.occurred_at >= win_1h,
            Transaction.occurred_at <= occurred,
            Transaction.id != txn.id,
        )
        .scalar()
        or 0
    ) + 1

    rows_24h = (
        db.query(Transaction.amount, Transaction.status)
        .filter(
            Transaction.customer_id == customer.id,
            Transaction.occurred_at >= win_24h,
            Transaction.occurred_at <= occurred,
            Transaction.id != txn.id,
        )
        .all()
    )
    txn_count_24h = len(rows_24h) + 1
    amount_sum_24h = sum(float(r[0]) for r in rows_24h) + float(txn.amount)
    failed_txn_count_24h = sum(1 for r in rows_24h if r[1] == "Failed") + (
        1 if txn.status == "Failed" else 0
    )

    if cached_avg is not None and cached_avg > 0:
        hist_avg = float(cached_avg)
    else:
        hist_avg = (
            db.query(func.avg(Transaction.amount))
            .filter(
                Transaction.customer_id == customer.id,
                Transaction.id != txn.id,
            )
            .scalar()
        )
        hist_avg = float(hist_avg) if hist_avg else float(txn.amount)
        event_manager.cache_set(cache_key, json.dumps({"avg_amount": hist_avg}), ttl_seconds=120)

    amount_vs_avg_ratio = float(txn.amount) / max(100.0, hist_avg)

    prior_suspicious_count = (
        db.query(func.count(Alert.id))
        .filter(
            Alert.customer_id == customer.id,
            Alert.risk_category.in_(["High", "Critical"]),
        )
        .scalar()
        or 0
    )

    shared_device_accounts = 1
    if device is not None:
        distinct_custs = (
            db.query(func.count(func.distinct(Transaction.customer_id)))
            .filter(Transaction.device_id == device.id)
            .scalar()
            or 0
        )
        shared_device_accounts = max(1, int(distinct_custs))

    shared_beneficiary_customers = 1
    if counterparty is not None:
        distinct_senders = (
            db.query(func.count(func.distinct(Transaction.customer_id)))
            .filter(Transaction.counterparty_id == counterparty.id)
            .scalar()
            or 0
        )
        shared_beneficiary_customers = max(1, int(distinct_senders))

    cp_risk_map = {"Low": 1.0, "Medium": 2.0, "High": 3.0}
    beneficiary_risk_rating = cp_risk_map.get(
        counterparty.risk_rating if counterparty else "Low", 1.0
    )
    is_new_beneficiary = 1.0 if (counterparty and counterparty.is_new) else 0.0

    geo_country_mismatch = (
        1.0 if txn.location_country and txn.location_country != customer.country else 0.0
    )
    cp_country = counterparty.country if counterparty else ""
    is_high_risk_country = (
        1.0
        if (txn.location_country in HIGH_RISK_COUNTRIES or cp_country in HIGH_RISK_COUNTRIES)
        else 0.0
    )
    is_near_structuring = 1.0 if 8500.0 <= float(txn.amount) <= 9999.99 else 0.0

    return {
        "amount": round(float(txn.amount), 2),
        "log_amount": round(math.log1p(float(txn.amount)), 4),
        "txn_count_1h": float(txn_count_1h),
        "txn_count_24h": float(txn_count_24h),
        "amount_sum_24h": round(float(amount_sum_24h), 2),
        "amount_vs_avg_ratio": round(float(amount_vs_avg_ratio), 3),
        "account_age_days": float(customer.account_age_days),
        "is_new_beneficiary": is_new_beneficiary,
        "beneficiary_risk_rating": beneficiary_risk_rating,
        "geo_country_mismatch": geo_country_mismatch,
        "is_high_risk_country": is_high_risk_country,
        "prior_suspicious_count": float(prior_suspicious_count),
        "shared_device_accounts": float(shared_device_accounts),
        "shared_beneficiary_customers": float(shared_beneficiary_customers),
        "is_near_structuring_threshold": is_near_structuring,
        "failed_txn_count_24h": float(failed_txn_count_24h),
    }
