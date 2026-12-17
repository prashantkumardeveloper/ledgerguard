import os
import random
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.core.config import ROOT_DIR, settings
from app.core.security import hash_password
from app.models.entities import (
    Account,
    Counterparty,
    Customer,
    Device,
    Role,
    Rule,
    RuleVersion,
    SLAPolicy,
    Transaction,
    User,
)
from app.services.audit_service import record_audit_log
from app.services.pipeline import process_transaction_pipeline
from app.services.risk_scoring import ensure_model_version_recorded

import sys

if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from simulator.generator import generate_synthetic_transactions  # noqa: E402


DEFAULT_ROLES = [
    {
        "name": "Admin",
        "description": "Full platform administration, user management, rule governance, model operations, and settings.",
        "permissions_json": {
            "manage_users": True,
            "manage_rules": True,
            "approve_rules": True,
            "manage_models": True,
            "manage_settings": True,
            "investigate_cases": True,
            "view_audit": True,
        },
    },
    {
        "name": "Supervisor",
        "description": "Compliance team lead: assign cases, approve rule changes, monitor SLA breaches, and review analyst performance.",
        "permissions_json": {
            "manage_users": False,
            "manage_rules": True,
            "approve_rules": True,
            "manage_models": False,
            "manage_settings": False,
            "investigate_cases": True,
            "assign_cases": True,
            "view_audit": True,
        },
    },
    {
        "name": "Analyst",
        "description": "AML investigator: review assigned alerts and cases, add notes/evidence, update dispositions, and escalate cases.",
        "permissions_json": {
            "manage_users": False,
            "manage_rules": False,
            "approve_rules": False,
            "manage_models": False,
            "manage_settings": False,
            "investigate_cases": True,
            "view_audit": False,
        },
    },
]

DEFAULT_RULES = [
    {
        "code": "AML-001",
        "name": "High-Value Transaction",
        "description": "Flags single transfers equal to or exceeding the configured high-value monetary threshold.",
        "rule_type": "HIGH_VALUE",
        "threshold_config": {"threshold_amount": 15000, "currency": "USD"},
        "severity": "High",
    },
    {
        "code": "AML-002",
        "name": "Multiple Transactions Within Short Period",
        "description": "Detects rapid burst activity when a customer executes multiple transfers within a 1-hour window.",
        "rule_type": "SHORT_WINDOW_BURST",
        "threshold_config": {"min_count_1h": 3},
        "severity": "High",
    },
    {
        "code": "AML-003",
        "name": "Unusual Transaction Velocity",
        "description": "Detects anomalous 24-hour transaction volume or sharp spikes above historical customer average.",
        "rule_type": "UNUSUAL_VELOCITY",
        "threshold_config": {"min_count_24h": 6, "min_avg_ratio": 4.0},
        "severity": "High",
    },
    {
        "code": "AML-004",
        "name": "New Beneficiary With Large Transfer",
        "description": "Flags large transfers sent to newly added counterparties with limited relationship history.",
        "rule_type": "NEW_BENEFICIARY_LARGE",
        "threshold_config": {"threshold_amount": 10000},
        "severity": "Critical",
    },
    {
        "code": "AML-005",
        "name": "Geographic Anomaly",
        "description": "Identifies origin country mismatches and transfers routed through elevated-risk AML corridors.",
        "rule_type": "GEOGRAPHIC_ANOMALY",
        "threshold_config": {"threshold_amount": 5000},
        "severity": "High",
    },
    {
        "code": "AML-006",
        "name": "Structuring Pattern",
        "description": "Detects potential smurfing/structuring where multiple transfers fall just beneath the $10,000 reporting threshold.",
        "rule_type": "STRUCTURING_PATTERN",
        "threshold_config": {"min_band": 8500, "max_band": 9999, "min_count_24h": 2},
        "severity": "Critical",
    },
    {
        "code": "AML-007",
        "name": "Repeated Failed Transactions",
        "description": "Flags repeated failed transaction attempts often preceding account takeover or credential stuffing.",
        "rule_type": "REPEATED_FAILED_TXNS",
        "threshold_config": {"min_failed_24h": 2, "failed_amount_threshold": 5000},
        "severity": "Medium",
    },
    {
        "code": "AML-008",
        "name": "Unusual Account Activity",
        "description": "Detects shared device fingerprints across accounts, shared mule beneficiaries, or young high-value accounts.",
        "rule_type": "UNUSUAL_ACCOUNT_ACTIVITY",
        "threshold_config": {"min_shared_device_accounts": 2, "min_shared_beneficiary_customers": 3},
        "severity": "Critical",
    },
]

DEFAULT_SLA_POLICIES = [
    {"name": "Critical Risk SLA", "risk_category": "Critical", "target_hours": 4, "escalation_hours": 2},
    {"name": "High Risk SLA", "risk_category": "High", "target_hours": 12, "escalation_hours": 6},
    {"name": "Medium Risk SLA", "risk_category": "Medium", "target_hours": 24, "escalation_hours": 12},
    {"name": "Low Risk SLA", "risk_category": "Low", "target_hours": 72, "escalation_hours": 48},
]


def seed_initial_data(db: Session) -> None:
    """
    Idempotently seed baseline roles, rules, SLA policies, ML model record,
    and (when SEED_DEMO_DATA=true) synthetic demo users & initial transactions.
    """
    # 1. Roles
    role_map = {}
    for r_def in DEFAULT_ROLES:
        role = db.query(Role).filter(Role.name == r_def["name"]).first()
        if not role:
            role = Role(**r_def)
            db.add(role)
            db.flush()
        role_map[role.name] = role

    # 2. SLA Policies
    for sla in DEFAULT_SLA_POLICIES:
        if not db.query(SLAPolicy).filter(SLAPolicy.risk_category == sla["risk_category"]).first():
            db.add(SLAPolicy(**sla))

    # 3. Demo Users (only if SEED_DEMO_DATA is true and no users exist)
    admin_user = db.query(User).filter(User.role_name == "Admin").first()
    if settings.SEED_DEMO_DATA and db.query(User).count() == 0:
        demo_accounts = [
            (
                "admin@ledgerguard.demo",
                "Prashant Kumar",
                os.getenv("DEMO_ADMIN_PASSWORD", "Admin@LG2026!"),
                "Admin",
                "Platform Governance",
            ),
            (
                "supervisor@ledgerguard.demo",
                "Ananya Sharma",
                os.getenv("DEMO_SUPERVISOR_PASSWORD", "Supervisor@LG2026!"),
                "Supervisor",
                "AML Compliance Operations",
            ),
            (
                "analyst@ledgerguard.demo",
                "Rohan Verma",
                os.getenv("DEMO_ANALYST_PASSWORD", "Analyst@LG2026!"),
                "Analyst",
                "Financial Crime Investigations",
            ),
            (
                "analyst2@ledgerguard.demo",
                "Meera Iyer",
                os.getenv("DEMO_ANALYST_PASSWORD", "Analyst@LG2026!"),
                "Analyst",
                "Transaction Surveillance",
            ),
        ]
        for email, full_name, pwd, role_name, dept in demo_accounts:
            user = User(
                email=email,
                full_name=full_name,
                hashed_password=hash_password(pwd),
                role_id=role_map[role_name].id,
                role_name=role_name,
                department=dept,
                is_active=True,
            )
            db.add(user)
            db.flush()
            if role_name == "Admin":
                admin_user = user

    # 4. Default Rules
    for r_def in DEFAULT_RULES:
        existing_rule = db.query(Rule).filter(Rule.code == r_def["code"]).first()
        if not existing_rule:
            rule = Rule(
                code=r_def["code"],
                name=r_def["name"],
                description=r_def["description"],
                rule_type=r_def["rule_type"],
                threshold_config=r_def["threshold_config"],
                severity=r_def["severity"],
                status="Active",
                current_version=1,
                created_by=admin_user.id if admin_user else None,
                updated_by=admin_user.id if admin_user else None,
            )
            db.add(rule)
            db.flush()
            db.add(
                RuleVersion(
                    rule_id=rule.id,
                    version=1,
                    threshold_config=rule.threshold_config,
                    severity=rule.severity,
                    description=rule.description,
                    change_summary="Initial baseline compliance rule",
                    created_by=admin_user.id if admin_user else None,
                )
            )

    ensure_model_version_recorded(db, created_by=admin_user.id if admin_user else None)
    db.commit()

    # 5. Seed initial synthetic dataset if database has no transactions yet
    if settings.SEED_DEMO_DATA and db.query(Transaction).count() == 0:
        seed_synthetic_batch(db, count=90, actor=admin_user)


def seed_synthetic_batch(
    db: Session,
    *,
    count: int = 100,
    seed: int = 101,
    actor: User | None = None,
) -> dict:
    existing_customers = db.query(Customer).all()
    existing_cps = db.query(Counterparty).all()
    existing_devs = db.query(Device).all()

    if existing_customers and existing_cps and existing_devs:
        cust_dicts = [
            {
                "external_id": c.external_id,
                "full_name": c.full_name,
                "city": c.city,
                "country": c.country,
            }
            for c in existing_customers
        ]
        cp_dicts = [
            {
                "account_number": cp.account_number,
                "risk_rating": cp.risk_rating,
                "is_new": cp.is_new,
            }
            for cp in existing_cps
        ]
        dev_dicts = [{"device_fingerprint": d.device_fingerprint} for d in existing_devs]
        sim_out = generate_synthetic_transactions(
            count=count,
            seed=seed,
            customers=cust_dicts,
            counterparties=cp_dicts,
            devices=dev_dicts,
        )
    else:
        sim_out = generate_synthetic_transactions(count=count, seed=seed)
        entities = sim_out["entities"]
        for c in entities["customers"]:
            if not db.query(Customer).filter(Customer.external_id == c["external_id"]).first():
                db.add(Customer(**c))
        db.flush()
        cust_by_ext = {c.external_id: c for c in db.query(Customer).all()}
        for a in entities["accounts"]:
            if not db.query(Account).filter(Account.account_number == a["account_number"]).first():
                cust = cust_by_ext[a["customer_external_id"]]
                db.add(
                    Account(
                        customer_id=cust.id,
                        account_number=a["account_number"],
                        account_type=a["account_type"],
                        currency=a["currency"],
                        balance=a["balance"],
                    )
                )
        for cp in entities["counterparties"]:
            if not db.query(Counterparty).filter(Counterparty.account_number == cp["account_number"]).first():
                db.add(Counterparty(**cp))
        for d in entities["devices"]:
            if not db.query(Device).filter(Device.device_fingerprint == d["device_fingerprint"]).first():
                db.add(Device(**d))
        db.flush()

    cust_map = {c.external_id: c for c in db.query(Customer).all()}
    acct_by_cust = {a.customer_id: a for a in db.query(Account).all()}
    cp_map = {cp.account_number: cp for cp in db.query(Counterparty).all()}
    dev_map = {d.device_fingerprint: d for d in db.query(Device).all()}

    ingested = 0
    alerts_created = 0
    cases_created = 0

    for idx, item in enumerate(sim_out["transactions"]):
        cust = cust_map[item["customer_external_id"]]
        acct = acct_by_cust[cust.id]
        cp = cp_map.get(item["counterparty_account"])
        dev = dev_map.get(item["device_fingerprint"])

        txn = Transaction(
            idempotency_key=item["idempotency_key"],
            transaction_ref=f"TXN-{datetime.now(timezone.utc).strftime('%y%m%d')}-{random.randint(100000, 999999)}-{idx}",
            customer_id=cust.id,
            account_id=acct.id,
            counterparty_id=cp.id if cp else None,
            device_id=dev.id if dev else None,
            amount=item["amount"],
            currency=item["currency"],
            txn_type=item["txn_type"],
            channel=item["channel"],
            location_city=item["location_city"],
            location_country=item["location_country"],
            status=item["status"],
            pattern_label=item["pattern_label"],
            is_simulated=True,
            occurred_at=item["occurred_at"],
        )
        db.add(txn)
        db.flush()

        res = process_transaction_pipeline(
            db,
            txn,
            actor_email=actor.email if actor else "simulator@ledgerguard.demo",
            actor_role=actor.role_name if actor else "System",
            actor_id=actor.id if actor else None,
            emit_realtime=False,
        )
        ingested += 1
        if res["alert_ref"]:
            alerts_created += 1
        if res["case_ref"]:
            cases_created += 1

    record_audit_log(
        db,
        actor_id=actor.id if actor else None,
        actor_email=actor.email if actor else "system@ledgerguard.demo",
        actor_role=actor.role_name if actor else "System",
        action="SIMULATOR_BATCH_GENERATED",
        entity_type="Simulator",
        entity_id=f"batch-{ingested}",
        metadata={
            "transactions_generated": ingested,
            "alerts_created": alerts_created,
            "cases_created": cases_created,
            "patterns": sim_out["pattern_summary"],
        },
    )
    db.commit()

    return {
        "transactions_generated": ingested,
        "alerts_created": alerts_created,
        "cases_created": cases_created,
        "pattern_summary": sim_out["pattern_summary"],
    }
