from typing import Any, Dict, Optional
from sqlalchemy.orm import Session
from app.models.entities import AuditLog


def record_audit_log(
    db: Session,
    *,
    actor_email: str,
    actor_role: str,
    action: str,
    entity_type: str,
    entity_id: str,
    actor_id: Optional[int] = None,
    metadata: Optional[Dict[str, Any]] = None,
    ip_address: Optional[str] = None,
) -> AuditLog:
    """
    Append-only audit log writer. Records are immutable; application users
    cannot modify or delete audit log entries.
    """
    entry = AuditLog(
        actor_id=actor_id,
        actor_email=actor_email,
        actor_role=actor_role,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        metadata_json=metadata or {},
        ip_address=ip_address,
    )
    db.add(entry)
    db.flush()
    return entry
