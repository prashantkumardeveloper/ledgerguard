from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import User
from app.services.entity_graph import build_entity_graph

router = APIRouter(prefix="/entities", tags=["Entities & Graph"])


@router.get("/graph")
def get_entity_relationship_graph(
    customer_id: Optional[int] = Query(None),
    case_id: Optional[int] = Query(None),
    suspicious_only: bool = Query(False),
    limit_links: int = Query(220, ge=20, le=600),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return build_entity_graph(
        db,
        customer_id=customer_id,
        case_id=case_id,
        suspicious_only=suspicious_only,
        limit_links=limit_links,
    )
