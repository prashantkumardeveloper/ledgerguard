import sys
from pathlib import Path
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session
from app.core.config import ROOT_DIR, settings
from app.models.entities import ModelVersion
from app.services.rule_engine import RuleHit

if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from ml.pipeline import AMLRiskModelService, risk_category_from_score  # noqa: E402


_model_service: Optional[AMLRiskModelService] = None


def get_model_service() -> AMLRiskModelService:
    global _model_service
    if _model_service is None:
        _model_service = AMLRiskModelService(settings.ML_ARTIFACTS_DIR)
    return _model_service


def ensure_model_version_recorded(db: Session, created_by: Optional[int] = None) -> ModelVersion:
    service = get_model_service()
    existing = (
        db.query(ModelVersion)
        .filter(ModelVersion.version == service.model_version)
        .first()
    )
    if existing:
        return existing

    db.query(ModelVersion).update({ModelVersion.is_active: False})
    mv = ModelVersion(
        version=service.model_version,
        algorithm=service.algorithm,
        metrics_json=service.metadata,
        review_budget=float(service.metadata.get("review_budget", settings.DEFAULT_MODEL_REVIEW_BUDGET)),
        is_active=True,
        trained_on_count=int(service.metadata.get("trained_on_count", 1800)),
        artifact_path=str(service.model_path),
        created_by=created_by,
    )
    db.add(mv)
    db.flush()
    return mv


def score_transaction(
    features: Dict[str, float],
    rule_hits: List[RuleHit],
) -> Dict[str, Any]:
    """
    Combine ML model probability & SHAP explainability with active rule hits.
    """
    service = get_model_service()
    ml_res = service.score_features(features)

    # Blend ML risk score with deterministic rule hit severity
    rule_boost = min(35.0, sum(hit.score_boost * 0.45 for hit in rule_hits))
    final_score = round(min(100.0, max(ml_res.risk_score, ml_res.risk_score * 0.78 + rule_boost)), 1)
    category = risk_category_from_score(final_score)

    combined_reasons = list(ml_res.reason_codes)
    existing_codes = {r["code"] for r in combined_reasons}
    for hit in rule_hits:
        code = f"RULE_{hit.rule_code}"
        if code not in existing_codes:
            combined_reasons.insert(
                0,
                {
                    "code": code,
                    "feature": hit.rule_type.lower(),
                    "summary": hit.reason,
                },
            )
            existing_codes.add(code)

    return {
        "risk_score": final_score,
        "risk_category": category,
        "ml_probability": ml_res.probability,
        "model_version": ml_res.model_version,
        "algorithm": ml_res.algorithm,
        "shap_factors": ml_res.shap_factors,
        "reason_codes": combined_reasons[:6],
        "scoring_timestamp": ml_res.scoring_timestamp,
    }
