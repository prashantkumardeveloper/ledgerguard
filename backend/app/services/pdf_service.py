from io import BytesIO
from datetime import datetime, timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from app.models.entities import (
    Alert,
    AuditLog,
    Case,
    CaseAlert,
    CaseEvent,
    Customer,
    Evidence,
    Transaction,
)
from app.services.entity_graph import build_entity_graph
from app.services.narrative_service import generate_case_narrative


def generate_case_evidence_pdf(db: Session, case: Case) -> bytes:
    """
    Generate an enterprise compliance Evidence Pack PDF strictly from persisted case records.
    """
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=LETTER,
        rightMargin=0.6 * inch,
        leftMargin=0.6 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
        title=f"LedgerGuard Evidence Pack - {case.case_ref}",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "LGTitle",
        parent=styles["Heading1"],
        fontSize=17,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "LGSubtitle",
        parent=styles["Normal"],
        fontSize=9.5,
        textColor=colors.HexColor("#475569"),
        spaceAfter=12,
    )
    h2_style = ParagraphStyle(
        "LGH2",
        parent=styles["Heading2"],
        fontSize=12,
        textColor=colors.HexColor("#1E3A8A"),
        spaceBefore=10,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "LGBody",
        parent=styles["Normal"],
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor("#1E293B"),
    )
    mono_style = ParagraphStyle(
        "LGMono",
        parent=styles["Normal"],
        fontSize=8.5,
        leading=11.5,
        textColor=colors.HexColor("#334155"),
    )

    customer = db.query(Customer).filter(Customer.id == case.primary_customer_id).first()
    linked_alerts = (
        db.query(Alert)
        .join(CaseAlert, CaseAlert.alert_id == Alert.id)
        .filter(CaseAlert.case_id == case.id)
        .all()
    )
    txn_ids = [a.transaction_id for a in linked_alerts]
    txns = (
        db.query(Transaction).filter(Transaction.id.in_(txn_ids)).all()
        if txn_ids
        else []
    )
    events = (
        db.query(CaseEvent)
        .filter(CaseEvent.case_id == case.id)
        .order_by(CaseEvent.created_at.asc())
        .all()
    )
    evidences = db.query(Evidence).filter(Evidence.case_id == case.id).all()
    audits = (
        db.query(AuditLog)
        .filter(AuditLog.entity_id == case.case_ref)
        .order_by(AuditLog.created_at.desc())
        .limit(10)
        .all()
    )
    graph = build_entity_graph(db, case_id=case.id)
    narrative_data = generate_case_narrative(db, case)

    elements = [
        Paragraph(f"LedgerGuard AML Investigation Evidence Pack — {case.case_ref}", title_style),
        Paragraph(
            f"Generated {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} | "
            f"Smarter Transaction Monitoring. Faster Financial Investigations.",
            subtitle_style,
        ),
    ]

    # Case summary table
    summary_rows = [
        ["Case Reference", case.case_ref, "Severity / Risk", f"{case.severity} ({case.risk_score:.1f}/100)"],
        ["Status", case.status, "Disposition", case.disposition],
        ["SLA Deadline", case.sla_deadline.strftime("%Y-%m-%d %H:%M UTC"), "Created At", case.created_at.strftime("%Y-%m-%d %H:%M UTC")],
        [
            "Customer",
            f"{customer.full_name} ({customer.external_id})" if customer else "N/A",
            "Jurisdiction / KYC",
            f"{customer.country} / {customer.kyc_status}" if customer else "N/A",
        ],
    ]
    summary_table = Table(summary_rows, colWidths=[1.3 * inch, 2.2 * inch, 1.3 * inch, 2.4 * inch])
    summary_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F1F5F9")),
                ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#F1F5F9")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#0F172A")),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.extend([Paragraph("1. Case & Customer Summary", h2_style), summary_table, Spacer(1, 8)])

    # Linked Alerts
    elements.append(Paragraph("2. Linked Alerts & Reason Codes", h2_style))
    if linked_alerts:
        alert_rows = [["Alert Ref", "Title", "Score", "Status", "Primary Reason"]]
        for al in linked_alerts:
            reasons = al.reason_codes or []
            primary_reason = reasons[0].get("summary", "-") if reasons else "-"
            alert_rows.append([
                al.alert_ref,
                al.title[:38],
                f"{al.risk_score:.1f} ({al.risk_category})",
                al.status,
                primary_reason[:55],
            ])
        al_table = Table(alert_rows, colWidths=[1.0 * inch, 1.8 * inch, 1.1 * inch, 0.9 * inch, 2.4 * inch])
        al_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        elements.append(al_table)
    else:
        elements.append(Paragraph("No alerts linked.", body_style))

    # Related Transactions
    elements.append(Paragraph("3. Related Transactions", h2_style))
    if txns:
        txn_rows = [["Txn Ref", "Amount", "Channel", "Location", "Status", "Risk Score"]]
        for t in txns[:15]:
            txn_rows.append([
                t.transaction_ref,
                f"{t.currency} {t.amount:,.2f}",
                t.channel,
                f"{t.location_city}, {t.location_country}"[:24],
                t.status,
                f"{t.risk_score:.1f} ({t.risk_category})",
            ])
        tx_table = Table(txn_rows, colWidths=[1.2 * inch, 1.15 * inch, 0.95 * inch, 1.55 * inch, 0.9 * inch, 1.45 * inch])
        tx_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        elements.append(tx_table)
    else:
        elements.append(Paragraph("No related transactions found.", body_style))

    # Entity Graph summary
    elements.append(Paragraph("4. Entity Relationship Intelligence", h2_style))
    elements.append(
        Paragraph(
            f"Connected Nodes: {graph['stats']['total_nodes']} | "
            f"Relationship Edges: {graph['stats']['total_edges']} | "
            f"Suspicious Links: {graph['stats']['suspicious_edges']} | "
            f"Potential Mule Networks Flagged: {graph['stats']['mule_networks_detected']}",
            body_style,
        )
    )

    # Investigation notes & evidence
    elements.append(Paragraph("5. Investigation Timeline & Evidence References", h2_style))
    for ev in events[-10:]:
        elements.append(
            Paragraph(
                f"• [{ev.created_at.strftime('%Y-%m-%d %H:%M UTC')}] <b>{ev.title}</b>: {ev.details}",
                mono_style,
            )
        )
    if evidences:
        for item in evidences:
            elements.append(
                Paragraph(
                    f"• Evidence [{item.evidence_type}]: {item.title} ({item.file_name or 'inline reference'}) — {item.description}",
                    mono_style,
                )
            )

    # Audit timestamps
    elements.append(Paragraph("6. Immutable Audit Log References", h2_style))
    if audits:
        for au in audits:
            elements.append(
                Paragraph(
                    f"• {au.created_at.strftime('%Y-%m-%d %H:%M:%S UTC')} | {au.actor_email} ({au.actor_role}) | {au.action}",
                    mono_style,
                )
            )
    else:
        elements.append(Paragraph("• Audit trail tracked under system case workflow.", mono_style))

    # AI-assisted draft narrative
    elements.append(Paragraph("7. AI-Assisted Draft Suspicious Activity Narrative", h2_style))
    for line in narrative_data["narrative"].splitlines():
        if line.strip():
            elements.append(Paragraph(line.replace("&", "&amp;").replace("<", "&lt;"), mono_style))
        else:
            elements.append(Spacer(1, 4))

    doc.build(elements)
    return buffer.getvalue()
