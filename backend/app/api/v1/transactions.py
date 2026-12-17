import csv
import io
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import desc, asc, or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import (
    Account,
    Alert,
    Counterparty,
    Customer,
    Device,
    FeatureSnapshot,
    Transaction,
    User,
)
from app.schemas.domain import TransactionCreate
from app.services.audit_service import record_audit_log
from app.services.pipeline import process_transaction_pipeline

router = APIRouter(prefix="/transactions", tags=["Transactions"])


def _serialize_transaction(t: Transaction) -> Dict[str, Any]:
    return {
        "id": t.id,
        "idempotency_key": t.idempotency_key,
        "transaction_ref": t.transaction_ref,
        "customer_id": t.customer_id,
        "customer_name": t.customer.full_name if t.customer else None,
        "customer_external_id": t.customer.external_id if t.customer else None,
        "account_id": t.account_id,
        "account_number": t.account.account_number if t.account else None,
        "counterparty_id": t.counterparty_id,
        "counterparty_name": t.counterparty.name if t.counterparty else None,
        "counterparty_country": t.counterparty.country if t.counterparty else None,
        "device_id": t.device_id,
        "device_fingerprint": t.device.device_fingerprint if t.device else None,
        "amount": float(t.amount),
        "currency": t.currency,
        "txn_type": t.txn_type,
        "channel": t.channel,
        "location_city": t.location_city,
        "location_country": t.location_country,
        "status": t.status,
        "risk_score": float(t.risk_score),
        "risk_category": t.risk_category,
        "pattern_label": t.pattern_label,
        "risk_indicators": t.risk_indicators or [],
        "is_simulated": t.is_simulated,
        "occurred_at": t.occurred_at.isoformat(),
        "created_at": t.created_at.isoformat(),
    }


@router.get("")
def list_transactions(
    search: Optional[str] = Query(None),
    risk_category: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    pattern_label: Optional[str] = Query(None),
    sort_by: str = Query("occurred_at"),
    sort_dir: str = Query("desc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Transaction).join(Customer, Transaction.customer_id == Customer.id)

    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            or_(
                Transaction.transaction_ref.ilike(like),
                Transaction.location_city.ilike(like),
                Transaction.location_country.ilike(like),
                Customer.full_name.ilike(like),
                Customer.external_id.ilike(like),
            )
        )
    if risk_category and risk_category != "All":
        q = q.filter(Transaction.risk_category == risk_category)
    if status_filter and status_filter != "All":
        q = q.filter(Transaction.status == status_filter)
    if pattern_label and pattern_label != "All":
        q = q.filter(Transaction.pattern_label == pattern_label)

    total = q.count()
    sort_col = {
        "amount": Transaction.amount,
        "risk_score": Transaction.risk_score,
        "occurred_at": Transaction.occurred_at,
        "created_at": Transaction.created_at,
    }.get(sort_by, Transaction.occurred_at)
    order_fn = asc if sort_dir.lower() == "asc" else desc

    items = (
        q.order_by(order_fn(sort_col), Transaction.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [_serialize_transaction(t) for t in items],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    }


@router.get("/{txn_id}")
def get_transaction_detail(
    txn_id: int,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    txn = db.query(Transaction).filter(Transaction.id == txn_id).first()
    if not txn:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found")

    snap = db.query(FeatureSnapshot).filter(FeatureSnapshot.transaction_id == txn.id).first()
    alerts = db.query(Alert).filter(Alert.transaction_id == txn.id).all()

    data = _serialize_transaction(txn)
    data["customer"] = {
        "id": txn.customer.id,
        "external_id": txn.customer.external_id,
        "full_name": txn.customer.full_name,
        "email": txn.customer.email,
        "country": txn.customer.country,
        "risk_tier": txn.customer.risk_tier,
        "kyc_status": txn.customer.kyc_status,
        "account_age_days": txn.customer.account_age_days,
    } if txn.customer else None
    data["account"] = {
        "id": txn.account.id,
        "account_number": txn.account.account_number,
        "account_type": txn.account.account_type,
        "balance": txn.account.balance,
        "currency": txn.account.currency,
    } if txn.account else None
    data["counterparty"] = {
        "id": txn.counterparty.id,
        "name": txn.counterparty.name,
        "account_number": txn.counterparty.account_number,
        "bank_name": txn.counterparty.bank_name,
        "country": txn.counterparty.country,
        "risk_rating": txn.counterparty.risk_rating,
        "is_new": txn.counterparty.is_new,
    } if txn.counterparty else None
    data["device"] = {
        "id": txn.device.id,
        "device_fingerprint": txn.device.device_fingerprint,
        "device_type": txn.device.device_type,
        "os": txn.device.os,
        "ip_address": txn.device.ip_address,
        "location": f"{txn.device.location_city}, {txn.device.location_country}",
    } if txn.device else None
    data["explainability"] = {
        "features": snap.features_json if snap else {},
        "shap_factors": snap.shap_values_json if snap else [],
        "reason_codes": snap.reason_codes_json if snap else [],
        "model_version": snap.model_version if snap else "baseline",
    }
    data["alerts"] = [
        {
            "id": a.id,
            "alert_ref": a.alert_ref,
            "title": a.title,
            "risk_score": a.risk_score,
            "risk_category": a.risk_category,
            "status": a.status,
        }
        for a in alerts
    ]
    return data


def _ingest_one_transaction(
    db: Session,
    payload: TransactionCreate,
    current_user: User,
    emit_realtime: bool = True,
) -> Dict[str, Any]:
    existing = db.query(Transaction).filter(Transaction.idempotency_key == payload.idempotency_key).first()
    if existing:
        return {
            "duplicate": True,
            "transaction": _serialize_transaction(existing),
            "pipeline": None,
        }

    customer = None
    if payload.customer_id:
        customer = db.query(Customer).filter(Customer.id == payload.customer_id).first()
    elif payload.customer_external_id:
        customer = db.query(Customer).filter(Customer.external_id == payload.customer_external_id).first()
    else:
        customer = db.query(Customer).order_by(Customer.id.asc()).first()

    if not customer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")

    account = db.query(Account).filter(Account.customer_id == customer.id).first()
    if not account:
        account = Account(
            customer_id=customer.id,
            account_number=f"LG-{uuid.uuid4().hex[:8].upper()}",
            account_type="Checking",
            currency=payload.currency,
            balance=50000.0,
        )
        db.add(account)
        db.flush()

    counterparty = None
    if payload.counterparty_account:
        counterparty = db.query(Counterparty).filter(Counterparty.account_number == payload.counterparty_account).first()
        if not counterparty:
            counterparty = Counterparty(
                name=payload.counterparty_name or f"Beneficiary {payload.counterparty_account[-4:]}",
                account_number=payload.counterparty_account,
                bank_name="External Settlement Bank",
                country=payload.counterparty_country or "United States",
                risk_rating="High" if (payload.counterparty_country in {"Cayman Islands", "Panama", "British Virgin Islands", "Cyprus"}) else "Medium",
                is_new=True,
            )
            db.add(counterparty)
            db.flush()

    device = None
    if payload.device_fingerprint:
        device = db.query(Device).filter(Device.device_fingerprint == payload.device_fingerprint).first()
        if not device:
            device = Device(
                device_fingerprint=payload.device_fingerprint,
                device_type="Web/API",
                os="Browser",
                ip_address="10.24.88.14",
                location_city=payload.location_city,
                location_country=payload.location_country,
            )
            db.add(device)
            db.flush()

    txn = Transaction(
        idempotency_key=payload.idempotency_key,
        transaction_ref=f"TXN-{uuid.uuid4().hex[:10].upper()}",
        customer_id=customer.id,
        account_id=account.id,
        counterparty_id=counterparty.id if counterparty else None,
        device_id=device.id if device else None,
        amount=payload.amount,
        currency=payload.currency.upper(),
        txn_type=payload.txn_type,
        channel=payload.channel,
        location_city=payload.location_city,
        location_country=payload.location_country,
        status=payload.status,
        is_simulated=False,
        occurred_at=datetime.now(timezone.utc),
    )
    db.add(txn)
    db.flush()

    pipeline_res = process_transaction_pipeline(
        db,
        txn,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        emit_realtime=emit_realtime,
    )
    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="TRANSACTION_INGESTED",
        entity_type="Transaction",
        entity_id=txn.transaction_ref,
        metadata={"amount": float(txn.amount), "risk_score": txn.risk_score},
    )
    db.commit()
    db.refresh(txn)
    return {
        "duplicate": False,
        "transaction": _serialize_transaction(txn),
        "pipeline": pipeline_res,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    res = _ingest_one_transaction(db, payload, current_user, emit_realtime=True)
    if res["duplicate"]:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate idempotency_key '{payload.idempotency_key}' already processed as {res['transaction']['transaction_ref']}",
        )
    return res


@router.post("/upload-csv")
async def upload_transactions_csv(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please upload a valid .csv file")

    raw = await file.read()
    try:
        content = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="CSV file must be UTF-8 encoded")

    reader = csv.DictReader(io.StringIO(content))
    required_cols = {"amount", "currency"}
    if not reader.fieldnames or not required_cols.issubset({c.strip().lower() for c in reader.fieldnames}):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CSV must include at least 'amount' and 'currency' columns (optional: idempotency_key, customer_external_id, counterparty_account, counterparty_country, location_city, location_country, channel, status)",
        )

    imported = 0
    duplicates = 0
    errors: List[Dict[str, Any]] = []
    alerts_triggered = 0

    for idx, row in enumerate(reader, start=2):
        norm = {k.strip().lower(): (v.strip() if v is not None else "") for k, v in row.items() if k}
        try:
            amt = float(norm.get("amount", ""))
            if amt <= 0:
                raise ValueError("Amount must be greater than zero")
            idem = norm.get("idempotency_key") or f"csv-{file.filename}-{idx}-{amt}-{norm.get('customer_external_id', '')}"
            payload = TransactionCreate(
                idempotency_key=idem,
                customer_external_id=norm.get("customer_external_id") or None,
                amount=amt,
                currency=(norm.get("currency") or "USD")[:10],
                txn_type=norm.get("txn_type") or "WIRE_TRANSFER",
                channel=norm.get("channel") or "CSV_IMPORT",
                location_city=norm.get("location_city") or "Mumbai",
                location_country=norm.get("location_country") or "India",
                counterparty_name=norm.get("counterparty_name") or None,
                counterparty_account=norm.get("counterparty_account") or None,
                counterparty_country=norm.get("counterparty_country") or "United States",
                device_fingerprint=norm.get("device_fingerprint") or None,
                status=norm.get("status") if norm.get("status") in {"Completed", "Pending", "Failed"} else "Completed",
            )
            res = _ingest_one_transaction(db, payload, current_user, emit_realtime=False)
            if res["duplicate"]:
                duplicates += 1
            else:
                imported += 1
                if res["pipeline"] and res["pipeline"].get("alert_ref"):
                    alerts_triggered += 1
        except Exception as exc:
            errors.append({"row": idx, "error": str(exc)})

    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="CSV_BULK_IMPORT",
        entity_type="Transaction",
        entity_id=file.filename,
        metadata={"imported": imported, "duplicates": duplicates, "errors": len(errors)},
    )
    db.commit()

    return {
        "filename": file.filename,
        "imported": imported,
        "duplicates_skipped": duplicates,
        "alerts_triggered": alerts_triggered,
        "errors": errors[:25],
    }
