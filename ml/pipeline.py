from __future__ import annotations

import json
import math
import warnings
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

warnings.filterwarnings("ignore", message="LightGBM binary classifier with TreeExplainer.*")

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import train_test_split


FEATURE_NAMES: List[str] = [
    "amount",
    "log_amount",
    "txn_count_1h",
    "txn_count_24h",
    "amount_sum_24h",
    "amount_vs_avg_ratio",
    "account_age_days",
    "is_new_beneficiary",
    "beneficiary_risk_rating",
    "geo_country_mismatch",
    "is_high_risk_country",
    "prior_suspicious_count",
    "shared_device_accounts",
    "shared_beneficiary_customers",
    "is_near_structuring_threshold",
    "failed_txn_count_24h",
]

FEATURE_LABELS: Dict[str, str] = {
    "amount": "Transaction Amount (USD)",
    "log_amount": "Log-Scaled Amount",
    "txn_count_1h": "1-Hour Velocity Count",
    "txn_count_24h": "24-Hour Velocity Count",
    "amount_sum_24h": "24-Hour Cumulative Volume",
    "amount_vs_avg_ratio": "Amount vs Customer Average Ratio",
    "account_age_days": "Account Tenure (Days)",
    "is_new_beneficiary": "New Beneficiary Flag",
    "beneficiary_risk_rating": "Counterparty Risk Tier",
    "geo_country_mismatch": "Geographic Country Mismatch",
    "is_high_risk_country": "Elevated-Risk Jurisdiction",
    "prior_suspicious_count": "Prior Suspicious Alert Count",
    "shared_device_accounts": "Shared Device Customer Count",
    "shared_beneficiary_customers": "Shared Beneficiary Customer Count",
    "is_near_structuring_threshold": "Structuring Threshold Band ($8.5k-$9.99k)",
    "failed_txn_count_24h": "24-Hour Failed Attempt Count",
}

FEATURE_REASON_CODES: Dict[str, Tuple[str, str]] = {
    "amount": ("RC_HIGH_VALUE", "Unusually large transaction value"),
    "log_amount": ("RC_AMOUNT_ANOMALY", "Elevated transaction amount magnitude"),
    "txn_count_1h": ("RC_VELOCITY_1H", "High short-window transaction burst (1h)"),
    "txn_count_24h": ("RC_VELOCITY_24H", "Elevated 24-hour transaction frequency"),
    "amount_sum_24h": ("RC_CUMULATIVE_VOL", "High 24-hour cumulative outflow"),
    "amount_vs_avg_ratio": ("RC_BEHAVIOR_DEVIATION", "Significant spike above historical customer baseline"),
    "account_age_days": ("RC_YOUNG_ACCOUNT", "Low account tenure combined with high activity"),
    "is_new_beneficiary": ("RC_NEW_BENEFICIARY", "Transfer to a newly observed beneficiary"),
    "beneficiary_risk_rating": ("RC_HIGH_RISK_COUNTERPARTY", "Counterparty carries elevated AML risk rating"),
    "geo_country_mismatch": ("RC_GEO_MISMATCH", "Transaction origin differs from customer domicile"),
    "is_high_risk_country": ("RC_HIGH_RISK_CORRIDOR", "Cross-border corridor flagged for AML review"),
    "prior_suspicious_count": ("RC_REPEAT_ALERT_HISTORY", "Customer has prior suspicious alert history"),
    "shared_device_accounts": ("RC_SHARED_DEVICE_RING", "Device fingerprint shared across multiple customers"),
    "shared_beneficiary_customers": ("RC_MULE_BENEFICIARY", "Beneficiary receiving funds from multiple unrelated accounts"),
    "is_near_structuring_threshold": ("RC_STRUCTURING_BAND", "Amount falls just below standard $10,000 reporting threshold"),
    "failed_txn_count_24h": ("RC_FAILED_ATTEMPTS", "Repeated failed transaction attempts prior to transfer"),
}


def risk_category_from_score(score: float) -> str:
    if score >= 80:
        return "Critical"
    if score >= 60:
        return "High"
    if score >= 30:
        return "Medium"
    return "Low"


def generate_synthetic_training_dataset(n_samples: int = 1800, seed: int = 42) -> Tuple[pd.DataFrame, np.ndarray]:
    """
    Generate synthetic labelled AML transaction feature vectors strictly for
    baseline model training & evaluation. Never uses real banking data.
    """
    rng = np.random.default_rng(seed)
    n_pos = int(n_samples * 0.24)
    n_neg = n_samples - n_pos

    # Legitimate baseline transactions
    neg_amount = rng.lognormal(mean=5.8, sigma=1.0, size=n_neg).clip(15, 18000)
    neg = pd.DataFrame({
        "amount": neg_amount,
        "log_amount": np.log1p(neg_amount),
        "txn_count_1h": rng.poisson(0.6, n_neg).clip(0, 4),
        "txn_count_24h": rng.poisson(2.1, n_neg).clip(1, 9),
        "amount_sum_24h": neg_amount * rng.uniform(1.0, 2.2, n_neg),
        "amount_vs_avg_ratio": rng.uniform(0.4, 2.3, n_neg),
        "account_age_days": rng.integers(120, 2400, n_neg),
        "is_new_beneficiary": rng.binomial(1, 0.12, n_neg),
        "beneficiary_risk_rating": rng.choice([1, 2, 3], size=n_neg, p=[0.78, 0.19, 0.03]),
        "geo_country_mismatch": rng.binomial(1, 0.07, n_neg),
        "is_high_risk_country": rng.binomial(1, 0.03, n_neg),
        "prior_suspicious_count": rng.choice([0, 1], size=n_neg, p=[0.95, 0.05]),
        "shared_device_accounts": rng.choice([1, 2], size=n_neg, p=[0.94, 0.06]),
        "shared_beneficiary_customers": rng.choice([1, 2], size=n_neg, p=[0.92, 0.08]),
        "is_near_structuring_threshold": rng.binomial(1, 0.02, n_neg),
        "failed_txn_count_24h": rng.choice([0, 1, 2], size=n_neg, p=[0.88, 0.10, 0.02]),
    })

    # Suspicious / Fraudulent AML pattern samples (6 archetypes)
    pos_rows: List[Dict[str, float]] = []
    for i in range(n_pos):
        archetype = i % 6
        if archetype == 0:  # Structuring
            amt = float(rng.uniform(8600, 9950))
            row = {
                "amount": amt,
                "log_amount": math.log1p(amt),
                "txn_count_1h": float(rng.integers(2, 6)),
                "txn_count_24h": float(rng.integers(4, 12)),
                "amount_sum_24h": amt * float(rng.uniform(2.5, 5.5)),
                "amount_vs_avg_ratio": float(rng.uniform(2.2, 6.5)),
                "account_age_days": float(rng.integers(30, 900)),
                "is_new_beneficiary": float(rng.binomial(1, 0.5)),
                "beneficiary_risk_rating": float(rng.choice([2, 3], p=[0.6, 0.4])),
                "geo_country_mismatch": float(rng.binomial(1, 0.25)),
                "is_high_risk_country": float(rng.binomial(1, 0.2)),
                "prior_suspicious_count": float(rng.integers(0, 3)),
                "shared_device_accounts": float(rng.choice([1, 2])),
                "shared_beneficiary_customers": float(rng.choice([1, 2, 3])),
                "is_near_structuring_threshold": 1.0,
                "failed_txn_count_24h": float(rng.integers(0, 2)),
            }
        elif archetype == 1:  # Mule network
            amt = float(rng.uniform(4500, 28000))
            row = {
                "amount": amt,
                "log_amount": math.log1p(amt),
                "txn_count_1h": float(rng.integers(2, 5)),
                "txn_count_24h": float(rng.integers(4, 14)),
                "amount_sum_24h": amt * float(rng.uniform(2.0, 4.5)),
                "amount_vs_avg_ratio": float(rng.uniform(2.8, 9.0)),
                "account_age_days": float(rng.integers(10, 220)),
                "is_new_beneficiary": 1.0,
                "beneficiary_risk_rating": float(rng.choice([2, 3], p=[0.35, 0.65])),
                "geo_country_mismatch": float(rng.binomial(1, 0.4)),
                "is_high_risk_country": float(rng.binomial(1, 0.45)),
                "prior_suspicious_count": float(rng.integers(1, 4)),
                "shared_device_accounts": float(rng.integers(2, 6)),
                "shared_beneficiary_customers": float(rng.integers(3, 8)),
                "is_near_structuring_threshold": 0.0,
                "failed_txn_count_24h": float(rng.integers(0, 3)),
            }
        elif archetype == 2:  # Velocity burst
            amt = float(rng.uniform(1200, 9000))
            row = {
                "amount": amt,
                "log_amount": math.log1p(amt),
                "txn_count_1h": float(rng.integers(5, 14)),
                "txn_count_24h": float(rng.integers(9, 25)),
                "amount_sum_24h": amt * float(rng.uniform(4.5, 10.0)),
                "amount_vs_avg_ratio": float(rng.uniform(1.8, 5.5)),
                "account_age_days": float(rng.integers(15, 700)),
                "is_new_beneficiary": float(rng.binomial(1, 0.65)),
                "beneficiary_risk_rating": float(rng.choice([2, 3], p=[0.5, 0.5])),
                "geo_country_mismatch": float(rng.binomial(1, 0.45)),
                "is_high_risk_country": float(rng.binomial(1, 0.3)),
                "prior_suspicious_count": float(rng.integers(0, 3)),
                "shared_device_accounts": float(rng.integers(1, 4)),
                "shared_beneficiary_customers": float(rng.integers(1, 4)),
                "is_near_structuring_threshold": float(1 if 8500 <= amt <= 9999 else 0),
                "failed_txn_count_24h": float(rng.integers(1, 6)),
            }
        elif archetype == 3:  # New beneficiary large transfer
            amt = float(rng.uniform(14000, 85000))
            row = {
                "amount": amt,
                "log_amount": math.log1p(amt),
                "txn_count_1h": float(rng.integers(1, 3)),
                "txn_count_24h": float(rng.integers(1, 5)),
                "amount_sum_24h": amt * float(rng.uniform(1.0, 2.0)),
                "amount_vs_avg_ratio": float(rng.uniform(4.5, 15.0)),
                "account_age_days": float(rng.integers(5, 360)),
                "is_new_beneficiary": 1.0,
                "beneficiary_risk_rating": 3.0,
                "geo_country_mismatch": float(rng.binomial(1, 0.6)),
                "is_high_risk_country": float(rng.binomial(1, 0.55)),
                "prior_suspicious_count": float(rng.integers(0, 3)),
                "shared_device_accounts": float(rng.integers(1, 3)),
                "shared_beneficiary_customers": float(rng.integers(1, 4)),
                "is_near_structuring_threshold": 0.0,
                "failed_txn_count_24h": float(rng.integers(0, 3)),
            }
        elif archetype == 4:  # Shared device fraud ring
            amt = float(rng.uniform(2500, 22000))
            row = {
                "amount": amt,
                "log_amount": math.log1p(amt),
                "txn_count_1h": float(rng.integers(2, 6)),
                "txn_count_24h": float(rng.integers(3, 10)),
                "amount_sum_24h": amt * float(rng.uniform(1.8, 4.0)),
                "amount_vs_avg_ratio": float(rng.uniform(2.0, 7.0)),
                "account_age_days": float(rng.integers(7, 180)),
                "is_new_beneficiary": float(rng.binomial(1, 0.75)),
                "beneficiary_risk_rating": float(rng.choice([2, 3], p=[0.4, 0.6])),
                "geo_country_mismatch": float(rng.binomial(1, 0.5)),
                "is_high_risk_country": float(rng.binomial(1, 0.35)),
                "prior_suspicious_count": float(rng.integers(1, 4)),
                "shared_device_accounts": float(rng.integers(3, 9)),
                "shared_beneficiary_customers": float(rng.integers(2, 6)),
                "is_near_structuring_threshold": 0.0,
                "failed_txn_count_24h": float(rng.integers(1, 4)),
            }
        else:  # Geographic anomaly + repeated failed attempts
            amt = float(rng.uniform(6000, 48000))
            row = {
                "amount": amt,
                "log_amount": math.log1p(amt),
                "txn_count_1h": float(rng.integers(2, 6)),
                "txn_count_24h": float(rng.integers(3, 9)),
                "amount_sum_24h": amt * float(rng.uniform(1.5, 3.5)),
                "amount_vs_avg_ratio": float(rng.uniform(3.0, 10.0)),
                "account_age_days": float(rng.integers(20, 800)),
                "is_new_beneficiary": float(rng.binomial(1, 0.8)),
                "beneficiary_risk_rating": float(rng.choice([2, 3], p=[0.3, 0.7])),
                "geo_country_mismatch": 1.0,
                "is_high_risk_country": 1.0,
                "prior_suspicious_count": float(rng.integers(0, 4)),
                "shared_device_accounts": float(rng.integers(1, 4)),
                "shared_beneficiary_customers": float(rng.integers(1, 4)),
                "is_near_structuring_threshold": 0.0,
                "failed_txn_count_24h": float(rng.integers(2, 7)),
            }
        pos_rows.append(row)

    pos = pd.DataFrame(pos_rows)
    df = pd.concat([neg, pos], ignore_index=True)
    y = np.concatenate([np.zeros(n_neg, dtype=int), np.ones(n_pos, dtype=int)])

    shuffle_idx = rng.permutation(len(df))
    return df.iloc[shuffle_idx].reset_index(drop=True), y[shuffle_idx]


@dataclass
class ScoringResult:
    risk_score: float
    risk_category: str
    probability: float
    model_version: str
    algorithm: str
    shap_factors: List[Dict[str, Any]]
    reason_codes: List[Dict[str, str]]
    scoring_timestamp: str


class AMLRiskModelService:
    """
    Production-style AML Risk Scoring Engine using LightGBM + SHAP explainability,
    with Scikit-learn GradientBoosting fallback and deterministic rule-based scoring fallback.
    """

    def __init__(self, artifacts_dir: str | Path) -> None:
        self.artifacts_dir = Path(artifacts_dir)
        self.artifacts_dir.mkdir(parents=True, exist_ok=True)
        self.model_path = self.artifacts_dir / "aml_model.joblib"
        self.metadata_path = self.artifacts_dir / "aml_metadata.json"

        self.model: Any = None
        self.explainer: Any = None
        self.algorithm: str = "rule_based_fallback"
        self.model_version: str = "v1.0.0-baseline"
        self.metadata: Dict[str, Any] = {}
        self._load_or_initialize()

    def _load_or_initialize(self) -> None:
        if self.model_path.exists() and self.metadata_path.exists():
            try:
                self.model = joblib.load(self.model_path)
                self.metadata = json.loads(self.metadata_path.read_text(encoding="utf-8"))
                self.algorithm = self.metadata.get("algorithm", "LightGBM")
                self.model_version = self.metadata.get("version", "v1.0.0")
                self._init_shap_explainer()
                return
            except Exception:
                pass
        self.train_and_evaluate(review_budget=0.15)

    def _init_shap_explainer(self) -> None:
        self.explainer = None
        if self.model is None:
            return
        try:
            import shap

            self.explainer = shap.TreeExplainer(self.model)
        except Exception:
            self.explainer = None

    def train_and_evaluate(
        self,
        review_budget: float = 0.15,
        extra_df: Optional[pd.DataFrame] = None,
        extra_y: Optional[np.ndarray] = None,
        version: Optional[str] = None,
    ) -> Dict[str, Any]:
        review_budget = max(0.02, min(0.80, float(review_budget)))
        X, y = generate_synthetic_training_dataset(n_samples=1800, seed=42)

        if extra_df is not None and extra_y is not None and len(extra_df) >= 20:
            X = pd.concat([X, extra_df[FEATURE_NAMES]], ignore_index=True)
            y = np.concatenate([y, extra_y])

        X_train, X_test, y_train, y_test = train_test_split(
            X[FEATURE_NAMES],
            y,
            test_size=0.25,
            random_state=42,
            stratify=y,
        )

        model = None
        algorithm = "Scikit-learn GradientBoosting"
        try:
            import lightgbm as lgb

            model = lgb.LGBMClassifier(
                n_estimators=140,
                max_depth=5,
                learning_rate=0.06,
                num_leaves=24,
                subsample=0.85,
                colsample_bytree=0.85,
                random_state=42,
                verbose=-1,
            )
            model.fit(X_train, y_train)
            algorithm = "LightGBM + SHAP"
        except Exception:
            model = GradientBoostingClassifier(
                n_estimators=120,
                max_depth=4,
                learning_rate=0.06,
                random_state=42,
            )
            model.fit(X_train, y_train)
            algorithm = "Scikit-learn GradientBoosting + SHAP"

        self.model = model
        self.algorithm = algorithm
        self.model_version = version or f"v1.{datetime.now(timezone.utc).strftime('%Y%m%d.%H%M')}"
        self._init_shap_explainer()

        metrics = self.compute_evaluation_metrics(X_test, y_test, review_budget=review_budget)
        metrics["version"] = self.model_version
        metrics["algorithm"] = self.algorithm
        metrics["trained_on_count"] = int(len(X))
        metrics["test_sample_count"] = int(len(X_test))
        metrics["training_data_source"] = "Synthetic AML Benchmark Dataset (No Real Banking Data)"
        metrics["trained_at"] = datetime.now(timezone.utc).isoformat()

        self.metadata = metrics
        joblib.dump(self.model, self.model_path)
        self.metadata_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
        return metrics

    def compute_evaluation_metrics(
        self,
        X_test: Optional[pd.DataFrame] = None,
        y_test: Optional[np.ndarray] = None,
        review_budget: float = 0.15,
    ) -> Dict[str, Any]:
        review_budget = max(0.02, min(0.80, float(review_budget)))
        if X_test is None or y_test is None:
            X_all, y_all = generate_synthetic_training_dataset(n_samples=1800, seed=42)
            _, X_test, _, y_test = train_test_split(
                X_all[FEATURE_NAMES],
                y_all,
                test_size=0.25,
                random_state=42,
                stratify=y_all,
            )

        probs = self.model.predict_proba(X_test)[:, 1]
        preds_default = (probs >= 0.5).astype(int)

        tn, fp, fn, tp = confusion_matrix(y_test, preds_default).ravel()
        precision = float(precision_score(y_test, preds_default, zero_division=0))
        recall = float(recall_score(y_test, preds_default, zero_division=0))
        f1 = float(f1_score(y_test, preds_default, zero_division=0))
        roc_auc = float(roc_auc_score(y_test, probs))
        pr_auc = float(average_precision_score(y_test, probs))

        # ROC curve sampled to 25 points for clean charts
        fpr_arr, tpr_arr, _ = roc_curve(y_test, probs)
        roc_indices = np.linspace(0, len(fpr_arr) - 1, min(25, len(fpr_arr)), dtype=int)
        roc_points = [
            {"fpr": round(float(fpr_arr[i]), 4), "tpr": round(float(tpr_arr[i]), 4)}
            for i in roc_indices
        ]

        # Precision-Recall curve sampled to 25 points
        prec_arr, rec_arr, _ = precision_recall_curve(y_test, probs)
        pr_indices = np.linspace(0, len(prec_arr) - 1, min(25, len(prec_arr)), dtype=int)
        pr_points = [
            {"recall": round(float(rec_arr[i]), 4), "precision": round(float(prec_arr[i]), 4)}
            for i in pr_indices
        ]

        # Review-budget threshold analysis
        def eval_at_budget(budget: float) -> Dict[str, Any]:
            k = max(1, int(math.ceil(len(probs) * budget)))
            sorted_idx = np.argsort(-probs)
            selected_idx = sorted_idx[:k]
            threshold_prob = float(probs[selected_idx[-1]])
            budget_preds = np.zeros_like(y_test)
            budget_preds[selected_idx] = 1
            tp_b = int(((budget_preds == 1) & (y_test == 1)).sum())
            fp_b = int(((budget_preds == 1) & (y_test == 0)).sum())
            total_pos = int((y_test == 1).sum())
            rec_b = tp_b / total_pos if total_pos > 0 else 0.0
            prec_b = tp_b / k if k > 0 else 0.0
            return {
                "review_budget": round(budget, 2),
                "review_capacity_pct": round(budget * 100, 1),
                "alerts_reviewed": int(k),
                "total_transactions": int(len(probs)),
                "threshold_score": round(threshold_prob * 100, 1),
                "recall_at_budget": round(rec_b, 4),
                "precision_at_budget": round(prec_b, 4),
                "true_positives_captured": tp_b,
                "false_positives": fp_b,
            }

        budget_curve = [
            eval_at_budget(b) for b in [0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.40]
        ]
        active_budget_eval = eval_at_budget(review_budget)

        # Feature importances
        importances = getattr(self.model, "feature_importances_", None)
        feature_importance = []
        if importances is not None:
            total_imp = float(np.sum(importances)) or 1.0
            for name, val in sorted(
                zip(FEATURE_NAMES, importances), key=lambda x: x[1], reverse=True
            ):
                feature_importance.append(
                    {
                        "feature": name,
                        "label": FEATURE_LABELS.get(name, name),
                        "importance": round(float(val) / total_imp, 4),
                    }
                )

        return {
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1_score": round(f1, 4),
            "roc_auc": round(roc_auc, 4),
            "pr_auc": round(pr_auc, 4),
            "confusion_matrix": {
                "tn": int(tn),
                "fp": int(fp),
                "fn": int(fn),
                "tp": int(tp),
            },
            "roc_curve": roc_points,
            "pr_curve": pr_points,
            "review_budget": review_budget,
            "active_budget_evaluation": active_budget_eval,
            "review_budget_curve": budget_curve,
            "feature_importance": feature_importance[:10],
        }

    def evaluate_with_budget(self, review_budget: float) -> Dict[str, Any]:
        metrics = self.compute_evaluation_metrics(review_budget=review_budget)
        merged = {**self.metadata, **metrics}
        merged["version"] = self.model_version
        merged["algorithm"] = self.algorithm
        merged["training_data_source"] = "Synthetic AML Benchmark Dataset (No Real Banking Data)"
        return merged

    def score_features(self, features: Dict[str, float]) -> ScoringResult:
        now_iso = datetime.now(timezone.utc).isoformat()
        ordered = {name: float(features.get(name, 0.0)) for name in FEATURE_NAMES}
        df_row = pd.DataFrame([ordered])

        if self.model is not None:
            try:
                prob = float(self.model.predict_proba(df_row)[0, 1])
                shap_factors = self._compute_shap_factors(df_row, ordered)
                score = round(min(100.0, max(0.0, prob * 100.0)), 1)
                reason_codes = self._build_reason_codes(ordered, shap_factors)
                return ScoringResult(
                    risk_score=score,
                    risk_category=risk_category_from_score(score),
                    probability=round(prob, 4),
                    model_version=self.model_version,
                    algorithm=self.algorithm,
                    shap_factors=shap_factors,
                    reason_codes=reason_codes,
                    scoring_timestamp=now_iso,
                )
            except Exception:
                pass

        return self._rule_based_fallback(ordered, now_iso)

    def _compute_shap_factors(
        self, df_row: pd.DataFrame, ordered: Dict[str, float]
    ) -> List[Dict[str, Any]]:
        factors: List[Dict[str, Any]] = []
        shap_vals: Optional[np.ndarray] = None

        if self.explainer is not None:
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore", UserWarning)
                    raw = self.explainer.shap_values(df_row)
                if isinstance(raw, list):
                    shap_vals = np.array(raw[-1])[0]
                else:
                    arr = np.array(raw)
                    if arr.ndim == 3:
                        shap_vals = arr[0, :, 1]
                    elif arr.ndim == 2:
                        shap_vals = arr[0]
            except Exception:
                shap_vals = None

        if shap_vals is None:
            # Fallback to normalized feature importances weighted by deviation
            importances = getattr(self.model, "feature_importances_", np.ones(len(FEATURE_NAMES)))
            for idx, name in enumerate(FEATURE_NAMES):
                val = ordered[name]
                weight = float(importances[idx])
                signed = weight * (1.0 if val > 0 else -0.2)
                factors.append(
                    {
                        "feature": name,
                        "label": FEATURE_LABELS.get(name, name),
                        "value": round(val, 3),
                        "shap_value": round(signed, 4),
                        "direction": "increases_risk" if signed >= 0 else "decreases_risk",
                    }
                )
        else:
            for idx, name in enumerate(FEATURE_NAMES):
                sv = float(shap_vals[idx])
                factors.append(
                    {
                        "feature": name,
                        "label": FEATURE_LABELS.get(name, name),
                        "value": round(ordered[name], 3),
                        "shap_value": round(sv, 4),
                        "direction": "increases_risk" if sv >= 0 else "decreases_risk",
                    }
                )

        factors.sort(key=lambda item: abs(item["shap_value"]), reverse=True)
        return factors[:6]

    def _build_reason_codes(
        self, ordered: Dict[str, float], shap_factors: List[Dict[str, Any]]
    ) -> List[Dict[str, str]]:
        codes: List[Dict[str, str]] = []
        seen = set()
        for factor in shap_factors:
            if factor["direction"] != "increases_risk":
                continue
            fname = factor["feature"]
            if fname in FEATURE_REASON_CODES and fname not in seen:
                code, summary = FEATURE_REASON_CODES[fname]
                codes.append(
                    {
                        "code": code,
                        "feature": fname,
                        "summary": f"{summary} ({FEATURE_LABELS.get(fname, fname)}: {factor['value']})",
                    }
                )
                seen.add(fname)
        if not codes:
            codes.append(
                {
                    "code": "RC_BASELINE_PROFILE",
                    "feature": "amount",
                    "summary": "Transaction aligns with normal customer baseline profile",
                }
            )
        return codes[:5]

    def _rule_based_fallback(
        self, ordered: Dict[str, float], now_iso: str
    ) -> ScoringResult:
        score = 8.0
        contributions: List[Tuple[str, float]] = []

        if ordered["amount"] >= 25000:
            score += 22
            contributions.append(("amount", 0.22))
        elif ordered["amount"] >= 10000:
            score += 12
            contributions.append(("amount", 0.12))

        if ordered["is_near_structuring_threshold"] >= 1:
            score += 20
            contributions.append(("is_near_structuring_threshold", 0.20))

        if ordered["txn_count_1h"] >= 4:
            score += 18
            contributions.append(("txn_count_1h", 0.18))

        if ordered["is_new_beneficiary"] >= 1 and ordered["amount"] >= 5000:
            score += 16
            contributions.append(("is_new_beneficiary", 0.16))

        if ordered["shared_device_accounts"] >= 3:
            score += 22
            contributions.append(("shared_device_accounts", 0.22))

        if ordered["shared_beneficiary_customers"] >= 3:
            score += 18
            contributions.append(("shared_beneficiary_customers", 0.18))

        if ordered["geo_country_mismatch"] >= 1:
            score += 12
            contributions.append(("geo_country_mismatch", 0.12))

        if ordered["is_high_risk_country"] >= 1:
            score += 14
            contributions.append(("is_high_risk_country", 0.14))

        if ordered["failed_txn_count_24h"] >= 3:
            score += 12
            contributions.append(("failed_txn_count_24h", 0.12))

        score = round(min(100.0, score), 1)
        contributions.sort(key=lambda x: x[1], reverse=True)
        shap_factors = [
            {
                "feature": fname,
                "label": FEATURE_LABELS.get(fname, fname),
                "value": round(ordered[fname], 3),
                "shap_value": round(val, 4),
                "direction": "increases_risk",
            }
            for fname, val in contributions[:6]
        ]
        reason_codes = self._build_reason_codes(ordered, shap_factors)
        return ScoringResult(
            risk_score=score,
            risk_category=risk_category_from_score(score),
            probability=round(score / 100.0, 4),
            model_version="v1.0.0-rule-fallback",
            algorithm="Transparent Rule-Weighted Fallback",
            shap_factors=shap_factors,
            reason_codes=reason_codes,
            scoring_timestamp=now_iso,
        )
