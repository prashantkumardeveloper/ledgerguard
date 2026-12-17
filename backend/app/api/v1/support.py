from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.database import get_db
from app.models.entities import SupportInquiry, User
from app.schemas.domain import SupportInquiryCreate

router = APIRouter(prefix="/support", tags=["Support"])


@router.post("/inquiries", status_code=status.HTTP_201_CREATED)
def submit_support_inquiry(
    payload: SupportInquiryCreate,
    db: Session = Depends(get_db),
):
    inquiry = SupportInquiry(
        name=payload.name.strip(),
        email=payload.email.lower(),
        organization=payload.organization.strip() if payload.organization else None,
        subject=payload.subject.strip(),
        message=payload.message.strip(),
        status="Received",
    )
    db.add(inquiry)
    db.commit()
    db.refresh(inquiry)
    return {
        "id": inquiry.id,
        "status": inquiry.status,
        "message": "Your support inquiry has been received. Prashant Kumar will respond within 24 business hours.",
        "created_at": inquiry.created_at.isoformat(),
    }


@router.get("/inquiries")
def list_support_inquiries(
    _current_user: User = Depends(require_roles(["Admin"])),
    db: Session = Depends(get_db),
):
    rows = db.query(SupportInquiry).order_by(SupportInquiry.created_at.desc()).limit(50).all()
    return {
        "items": [
            {
                "id": r.id,
                "name": r.name,
                "email": r.email,
                "organization": r.organization,
                "subject": r.subject,
                "message": r.message,
                "status": r.status,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    }
