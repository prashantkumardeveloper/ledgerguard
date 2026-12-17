from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models.entities import ModelVersion, User
from app.services.audit_service import record_audit_log
from app.services.risk_scoring import ensure_model_version_recorded, get_model_service

router = APIRouter(prefix="/models", tags=["AI/ML Models"])


@router.get("/evaluation")
def get_model_evaluation(
    review_budget: float = Query(0.15, ge=0.02, le=0.80),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    service = get_model_service()
    ensure_model_version_recorded(db)
    evaluation = service.evaluate_with_budget(review_budget=review_budget)
    versions = (
        db.query(ModelVersion)
        .order_by(ModelVersion.created_at.desc())
        .limit(10)
        .all()
    )
    return {
        "evaluation": evaluation,
        "versions": [
            {
                "id": v.id,
                "version": v.version,
                "algorithm": v.algorithm,
                "review_budget": v.review_budget,
                "is_active": v.is_active,
                "trained_on_count": v.trained_on_count,
                "created_at": v.created_at.isoformat(),
            }
            for v in versions
        ],
    }


@router.post("/train")
def retrain_model(
    review_budget: float = Query(0.15, ge=0.02, le=0.80),
    current_user: User = Depends(require_roles(["Admin"])),
    db: Session = Depends(get_db),
):
    service = get_model_service()
    metrics = service.train_and_evaluate(review_budget=review_budget)
    ensure_model_version_recorded(db, created_by=current_user.id)

    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="MODEL_RETRAINED",
        entity_type="ModelVersion",
        entity_id=service.model_version,
        metadata={
            "algorithm": service.algorithm,
            "roc_auc": metrics.get("roc_auc"),
            "f1_score": metrics.get("f1_score"),
            "review_budget": review_budget,
        },
    )
    db.commit()
    return {"message": "Model retrained on synthetic labelled benchmark", "evaluation": metrics}
