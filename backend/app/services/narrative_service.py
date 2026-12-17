from typing import Any, Dict, List
from sqlalchemy.orm import Session
from app.models.entities import (
    Alert,
    Case,
    CaseAlert,
    CaseEvent,
    Counterparty,
    Customer,
    Evidence,
    Transaction,
)
from app.services.entity_graph import build_entity_graph


def generate_case_narrative(db: Session, case: Case) -> Dict[str, Any]:
    """
    Generate an AI-assisted suspicious activity narrative strictly grounded
    in persisted database facts for this case. Never invents transactions,
    customer details, evidence, or conclusions. Clearly marked as a draft
    requiring analyst review and approval.
    """
    customer = db.query(Customer).filter(Customer.id == case.primary_customer_id).first()
    linked_alerts = (
        db.query(Alert)
        .join(CaseAlert, CaseAlert.alert_id == Alert.id)
        .filter(CaseAlert.case_id == case.id)
        .order_by(Alert.created_at.asc())
        .all()
    )
    txn_ids = [a.transaction_id for a in linked_alerts]
    txns = (
        db.query(Transaction)
        .filter(Transaction.id.in_(txn_ids))
        .order_by(Transaction.occurred_at.asc())
        .all()
        if txn_ids
        else []
    )
    cp_ids = [t.counterparty_id for t in txns if t.counterparty_id]
    counterparties = (
        {
            c.id: c
            for c in db.query(Counterparty).filter(Counterparty.id.in_(cp_ids)).all()
        }
        if cp_ids
        else {}
    )
    events = (
        db.query(CaseEvent)
        .filter(CaseEvent.case_id == case.id)
        .order_by(CaseEvent.created_at.asc())
        .all()
    )
    evidences = db.query(Evidence).filter(Evidence.case_id == case.id).all()
    graph = build_entity_graph(db, case_id=case.id)

    total_amount = sum(float(t.amount) for t in txns)
    currencies = sorted({t.currency for t in txns}) or ["USD"]
    reason_summaries: List[str] = []
    for al in linked_alerts:
        for rc in (al.reason_codes or []):
            summary = rc.get("summary")
            if summary and summary not in reason_summaries:
                reason_summaries.append(summary)

    analyst_notes = [
        ev.details
        for ev in events
        if ev.event_type in {"NOTE_ADDED", "DISPOSITION_UPDATED", "ESCALATED"} and ev.details
    ]

    cp_names = [
        f"{counterparties[t.counterparty_id].name} ({counterparties[t.counterparty_id].country})"
        for t in txns
        if t.counterparty_id in counterparties
    ]
    unique_cps = list(dict.fromkeys(cp_names))

    sections = [
        "DRAFT — AI-ASSISTED SUSPICIOUS ACTIVITY NARRATIVE (REQUIRES ANALYST REVIEW & APPROVAL)",
        "",
        f"1. Case Identification & Subject Summary",
        (
            f"Case {case.case_ref} ('{case.title}') is currently in status '{case.status}' "
            f"with disposition '{case.disposition}', severity '{case.severity}', and an "
            f"evaluated risk score of {case.risk_score:.1f}/100."
        ),
        (
            f"Primary subject: {customer.full_name} (ID: {customer.external_id}), "
            f"domiciled in {customer.city}, {customer.country}, KYC status '{customer.kyc_status}', "
            f"segment '{customer.segment}', account tenure {customer.account_age_days} days, "
            f"baseline risk tier '{customer.risk_tier}'."
            if customer
            else "Primary customer record not attached."
        ),
        "",
        "2. Transaction Activity Observed",
        (
            f"A total of {len(txns)} linked transaction(s) aggregating "
            f"{total_amount:,.2f} {'/'.join(currencies)} were associated with {len(linked_alerts)} alert(s)."
            if txns
            else "No linked transactions are currently attached to this case."
        ),
    ]

    if txns:
        for t in txns[:8]:
            cp = counterparties.get(t.counterparty_id)
            cp_desc = f" to {cp.name} ({cp.country})" if cp else ""
            sections.append(
                f"  - {t.transaction_ref}: {t.currency} {t.amount:,.2f} via {t.channel} ({t.txn_type}) "
                f"from {t.location_city}, {t.location_country}{cp_desc} on {t.occurred_at.strftime('%Y-%m-%d %H:%M UTC')} "
                f"[Status: {t.status}, Risk: {t.risk_score:.1f} {t.risk_category}]"
            )

    sections.extend([
        "",
        "3. Risk Indicators & Rule / Model Findings",
    ])
    if reason_summaries:
        for rs in reason_summaries[:6]:
            sections.append(f"  - {rs}")
    else:
        sections.append("  - No automated reason codes recorded on linked alerts.")

    sections.extend([
        "",
        "4. Entity Relationship & Network Context",
        (
            f"Graph analysis identified {graph['stats']['total_nodes']} connected entities and "
            f"{graph['stats']['total_edges']} relationship links "
            f"({graph['stats']['suspicious_edges']} flagged as suspicious). "
            + (
                f"Counterparties observed: {', '.join(unique_cps)}."
                if unique_cps
                else "No external counterparties recorded."
            )
        ),
        "",
        "5. Investigation Notes & Evidence Attached",
        (
            f"Evidence items logged: {len(evidences)} "
            + (
                f"({', '.join(e.title for e in evidences[:5])})."
                if evidences
                else "(none attached yet)."
            )
        ),
    ])
    if analyst_notes:
        for note in analyst_notes[:5]:
            sections.append(f"  - Recorded Note: {note}")
    else:
        sections.append("  - No analyst notes have been recorded yet.")

    sections.extend([
        "",
        "6. Compliance Disclaimer",
        "This narrative was compiled deterministically solely from records stored in LedgerGuard. "
        "It is a preliminary draft and must be independently verified, edited if necessary, and approved "
        "by an authorized compliance analyst or supervisor prior to any regulatory submission.",
    ])

    return {
        "case_ref": case.case_ref,
        "status": "DRAFT_REQUIRING_ANALYST_APPROVAL",
        "facts_used": {
            "alerts_count": len(linked_alerts),
            "transactions_count": len(txns),
            "total_amount": round(total_amount, 2),
            "evidence_count": len(evidences),
            "graph_nodes": graph["stats"]["total_nodes"],
            "graph_edges": graph["stats"]["total_edges"],
        },
        "narrative": "\n".join(sections),
    }
