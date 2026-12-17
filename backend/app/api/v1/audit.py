from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.database import get_db
from app.models.entities import AuditLog, User

router = APIRouter(prefix="/audit", tags=["Audit Trail"])


@router.get("")
def list_audit_logs(
    action: Optional[str] = Query(None),
    entity_type: Optional[str] = Query(None),
    actor_email: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(30, ge=1, le=100),
    _current_user: User = Depends(require_roles(["Admin", "Supervisor"])),
    db: Session = Depends(get_db),
):
    q = db.query(AuditLog)
    if action and action != "All":
        q = q.filter(AuditLog.action == action)
    if entity_type and entity_type != "All":
        q = q.filter(AuditLog.entity_type == entity_type)
    if actor_email:
        q = q.filter(AuditLog.actor_email.ilike(f"%{actor_email.strip()}%"))

    total = q.count()
    items = (
        q.order_by(desc(AuditLog.created_at), desc(AuditLog.id))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [
            {
                "id": item.id,
                "actor_email": item.actor_email,
                "actor_role": item.actor_role,
                "action": item.action,
                "entity_type": item.entity_type,
                "entity_id": item.entity_id,
                "metadata": item.metadata_json or {},
                "ip_address": item.ip_address,
                "created_at": item.created_at.isoformat(),
            }
            for item in items
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    }
