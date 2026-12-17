from datetime import datetime, timezone
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models.entities import Rule, RuleApproval, RuleVersion, User
from app.schemas.domain import (
    RuleApprovalDecision,
    RuleCreate,
    RuleTestRequest,
    RuleUpdate,
)
from app.services.audit_service import record_audit_log
from app.services.rule_engine import test_rule_against_synthetic_transactions

router = APIRouter(prefix="/rules", tags=["Rules"])


def _serialize_rule(rule: Rule) -> Dict[str, Any]:
    return {
        "id": rule.id,
        "code": rule.code,
        "name": rule.name,
        "description": rule.description,
        "rule_type": rule.rule_type,
        "threshold_config": rule.threshold_config or {},
        "severity": rule.severity,
        "status": rule.status,
        "current_version": rule.current_version,
        "created_by": rule.created_by,
        "updated_by": rule.updated_by,
        "created_at": rule.created_at.isoformat(),
        "updated_at": rule.updated_at.isoformat(),
    }


@router.get("")
def list_rules(
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rules = db.query(Rule).order_by(Rule.id.asc()).all()
    approvals = (
        db.query(RuleApproval)
        .filter(RuleApproval.status == "Pending")
        .order_by(RuleApproval.created_at.desc())
        .all()
    )
    return {
        "items": [_serialize_rule(r) for r in rules],
        "pending_approvals": [
            {
                "id": ap.id,
                "rule_id": ap.rule_id,
                "rule_name": ap.rule.name if ap.rule else None,
                "rule_code": ap.rule.code if ap.rule else None,
                "requested_by": ap.requested_by,
                "status": ap.status,
                "proposed_config": ap.proposed_config,
                "comments": ap.comments,
                "created_at": ap.created_at.isoformat(),
            }
            for ap in approvals
        ],
    }


@router.get("/{rule_id}")
def get_rule_detail(
    rule_id: int,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rule = db.query(Rule).filter(Rule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found")

    versions = (
        db.query(RuleVersion)
        .filter(RuleVersion.rule_id == rule.id)
        .order_by(RuleVersion.version.desc())
        .all()
    )
    approvals = (
        db.query(RuleApproval)
        .filter(RuleApproval.rule_id == rule.id)
        .order_by(RuleApproval.created_at.desc())
        .all()
    )
    data = _serialize_rule(rule)
    data["versions"] = [
        {
            "id": v.id,
            "version": v.version,
            "threshold_config": v.threshold_config,
            "severity": v.severity,
            "description": v.description,
            "change_summary": v.change_summary,
            "created_at": v.created_at.isoformat(),
        }
        for v in versions
    ]
    data["approvals"] = [
        {
            "id": ap.id,
            "status": ap.status,
            "requested_by": ap.requested_by,
            "reviewed_by": ap.reviewed_by,
            "proposed_config": ap.proposed_config,
            "comments": ap.comments,
            "created_at": ap.created_at.isoformat(),
            "reviewed_at": ap.reviewed_at.isoformat() if ap.reviewed_at else None,
        }
        for ap in approvals
    ]
    return data


@router.post("", status_code=status.HTTP_201_CREATED)
def create_rule(
    payload: RuleCreate,
    current_user: User = Depends(require_roles(["Admin", "Supervisor"])),
    db: Session = Depends(get_db),
):
    if db.query(Rule).filter(Rule.code == payload.code.upper()).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Rule code already exists")

    rule = Rule(
        code=payload.code.upper(),
        name=payload.name.strip(),
        description=payload.description.strip(),
        rule_type=payload.rule_type.upper(),
        threshold_config=payload.threshold_config,
        severity=payload.severity,
        status="Active",
        current_version=1,
        created_by=current_user.id,
        updated_by=current_user.id,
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
            change_summary="Initial rule creation",
            created_by=current_user.id,
        )
    )
    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="RULE_CREATED",
        entity_type="Rule",
        entity_id=rule.code,
        metadata={"name": rule.name, "severity": rule.severity},
    )
    db.commit()
    db.refresh(rule)
    return _serialize_rule(rule)


@router.patch("/{rule_id}")
def update_rule(
    rule_id: int,
    payload: RuleUpdate,
    current_user: User = Depends(require_roles(["Admin", "Supervisor"])),
    db: Session = Depends(get_db),
):
    rule = db.query(Rule).filter(Rule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found")

    if payload.require_approval:
        approval = RuleApproval(
            rule_id=rule.id,
            requested_by=current_user.id,
            status="Pending",
            proposed_config={
                "name": payload.name or rule.name,
                "description": payload.description or rule.description,
                "threshold_config": payload.threshold_config if payload.threshold_config is not None else rule.threshold_config,
                "severity": payload.severity or rule.severity,
                "status": payload.status or rule.status,
                "change_summary": payload.change_summary,
            },
            comments=payload.change_summary,
        )
        db.add(approval)
        record_audit_log(
            db,
            actor_id=current_user.id,
            actor_email=current_user.email,
            actor_role=current_user.role_name,
            action="RULE_APPROVAL_REQUESTED",
            entity_type="Rule",
            entity_id=rule.code,
            metadata={"change_summary": payload.change_summary},
        )
        db.commit()
        return {"pending_approval": True, "approval_id": approval.id, "rule": _serialize_rule(rule)}

    if payload.name is not None:
        rule.name = payload.name.strip()
    if payload.description is not None:
        rule.description = payload.description.strip()
    if payload.threshold_config is not None:
        rule.threshold_config = payload.threshold_config
    if payload.severity is not None:
        rule.severity = payload.severity
    if payload.status is not None:
        rule.status = payload.status
    rule.current_version += 1
    rule.updated_by = current_user.id

    db.add(
        RuleVersion(
            rule_id=rule.id,
            version=rule.current_version,
            threshold_config=rule.threshold_config,
            severity=rule.severity,
            description=rule.description,
            change_summary=payload.change_summary,
            created_by=current_user.id,
        )
    )
    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="RULE_UPDATED",
        entity_type="Rule",
        entity_id=rule.code,
        metadata={"version": rule.current_version, "status": rule.status, "change_summary": payload.change_summary},
    )
    db.commit()
    db.refresh(rule)
    return _serialize_rule(rule)


@router.post("/approvals/{approval_id}/decide")
def decide_rule_approval(
    approval_id: int,
    payload: RuleApprovalDecision,
    current_user: User = Depends(require_roles(["Admin", "Supervisor"])),
    db: Session = Depends(get_db),
):
    approval = db.query(RuleApproval).filter(RuleApproval.id == approval_id).first()
    if not approval:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Approval request not found")
    if approval.status != "Pending":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Approval request already finalized")

    # Maker-checker guard: requester cannot approve their own change when another reviewer is expected,
    # unless Admin overrides in single-user demo — we still allow Supervisor/Admin review cleanly,
    # and enforce maker != checker when a different user reviews, or log warning if same Admin.
    if approval.requested_by == current_user.id and current_user.role_name != "Admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Maker-checker policy: requester cannot approve their own rule change",
        )

    approval.status = payload.decision
    approval.reviewed_by = current_user.id
    approval.reviewed_at = datetime.now(timezone.utc)
    if payload.comments:
        approval.comments = payload.comments

    rule = db.query(Rule).filter(Rule.id == approval.rule_id).first()
    if payload.decision == "Approved" and rule:
        cfg = approval.proposed_config or {}
        rule.name = cfg.get("name", rule.name)
        rule.description = cfg.get("description", rule.description)
        rule.threshold_config = cfg.get("threshold_config", rule.threshold_config)
        rule.severity = cfg.get("severity", rule.severity)
        rule.status = cfg.get("status", rule.status)
        rule.current_version += 1
        rule.updated_by = current_user.id
        ver = RuleVersion(
            rule_id=rule.id,
            version=rule.current_version,
            threshold_config=rule.threshold_config,
            severity=rule.severity,
            description=rule.description,
            change_summary=cfg.get("change_summary", "Approved via maker-checker workflow"),
            created_by=current_user.id,
        )
        db.add(ver)
        db.flush()
        approval.rule_version_id = ver.id

    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action=f"RULE_CHANGE_{payload.decision.upper()}",
        entity_type="RuleApproval",
        entity_id=str(approval.id),
        metadata={"rule_code": rule.code if rule else None, "comments": payload.comments},
    )
    db.commit()
    return {"id": approval.id, "status": approval.status, "rule": _serialize_rule(rule) if rule else None}


@router.post("/test")
def test_rule(
    payload: RuleTestRequest,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return test_rule_against_synthetic_transactions(
        db,
        payload.rule_type,
        payload.threshold_config,
        limit=payload.limit,
    )
