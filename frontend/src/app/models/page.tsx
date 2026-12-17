"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Cpu, RefreshCw, SlidersHorizontal } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, LoadingCards } from "@/components/RiskBadge";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";

interface ModelEvalPayload {
  evaluation: {
    version: string;
    algorithm: string;
    training_data_source: string;
    trained_on_count: number;
    test_sample_count: number;
    precision: number;
    recall: number;
    f1_score: number;
    roc_auc: number;
    pr_auc: number;
    confusion_matrix: { tn: number; fp: number; fn: number; tp: number };
    roc_curve: Array<{ fpr: number; tpr: number }>;
    pr_curve: Array<{ recall: number; precision: number }>;
    active_budget_evaluation: {
      review_capacity_pct: number;
      alerts_reviewed: number;
      total_transactions: number;
      threshold_score: number;
      recall_at_budget: number;
      precision_at_budget: number;
      true_positives_captured: number;
      false_positives: number;
    };
    review_budget_curve: Array<{
      review_capacity_pct: number;
      recall_at_budget: number;
      precision_at_budget: number;
    }>;
    feature_importance: Array<{ feature: string; label: string; importance: number }>;
  };
}

export default function ModelsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role_name === "Admin";

  const [budget, setBudget] = useState(0.15);
  const [data, setData] = useState<ModelEvalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEval = useCallback(async (selectedBudget: number) => {
    setError(null);
    try {
      const res = await api.get<ModelEvalPayload>(
        `/models/evaluation?review_budget=${selectedBudget.toFixed(2)}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load model metrics");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEval(budget);
  }, [loadEval, budget]);

  const handleRetrain = async () => {
    setRetraining(true);
    try {
      await api.post(`/models/train?review_budget=${budget.toFixed(2)}`);
      toast.success("Model retrained on synthetic labelled AML benchmark");
      loadEval(budget);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Retraining failed");
    } finally {
      setRetraining(false);
    }
  };

  const ev = data?.evaluation;

  return (
    <AppShell
      title="AI/ML Model Performance & Capacity Tuning"
      subtitle="Gradient boosting evaluation, ROC/PR analysis, and configurable review-budget recall"
      actions={
        isAdmin && (
          <button
            type="button"
            disabled={retraining}
            onClick={handleRetrain}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${retraining ? "animate-spin" : ""}`} />
            {retraining ? "Training..." : "Retrain Model"}
          </button>
        )
      }
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} />}

        {loading || !ev ? (
          <LoadingCards count={4} />
        ) : (
          <>
            <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-primary" />
                <span>
                  Active Model: <strong>{ev.algorithm}</strong> ({ev.version}) • Trained on{" "}
                  <strong>{ev.trained_on_count.toLocaleString()}</strong> synthetic samples
                </span>
              </div>
              <span className="font-mono text-muted-foreground">{ev.training_data_source}</span>
            </div>

            {/* Core Classification Metrics */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground">Precision</p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums">{(ev.precision * 100).toFixed(1)}%</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground">Recall</p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums">{(ev.recall * 100).toFixed(1)}%</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground">F1 Score</p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums">{(ev.f1_score * 100).toFixed(1)}%</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground">ROC-AUC</p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-primary">{ev.roc_auc.toFixed(3)}</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground">PR-AUC</p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-500">{ev.pr_auc.toFixed(3)}</p>
              </div>
            </div>

            {/* Review Budget Capacity Simulator */}
            <div className="rounded-xl border border-border bg-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold flex items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-primary" />
                    Configurable Analyst Review-Budget Threshold
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Simulate alert recall when investigators can review the top{" "}
                    <strong>{(budget * 100).toFixed(0)}%</strong> highest-risk transactions.
                  </p>
                </div>
                <div className="flex items-center gap-3 w-full sm:w-72">
                  <input
                    type="range"
                    min={0.05}
                    max={0.5}
                    step={0.05}
                    value={budget}
                    onChange={(e) => setBudget(parseFloat(e.target.value))}
                    aria-label="Review budget percentage"
                    className="w-full accent-primary"
                  />
                  <span className="font-mono text-sm font-bold w-12 text-right">
                    {(budget * 100).toFixed(0)}%
                  </span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-4 text-xs">
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <p className="text-muted-foreground">Recall @ Capacity</p>
                  <p className="mt-1 text-xl font-bold text-emerald-500 tabular-nums">
                    {(ev.active_budget_evaluation.recall_at_budget * 100).toFixed(1)}%
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <p className="text-muted-foreground">Precision @ Capacity</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    {(ev.active_budget_evaluation.precision_at_budget * 100).toFixed(1)}%
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <p className="text-muted-foreground">Cutoff Risk Score</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-primary">
                    {ev.active_budget_evaluation.threshold_score}/100
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <p className="text-muted-foreground">Alerts Reviewed / Holdout</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    {ev.active_budget_evaluation.alerts_reviewed} /{" "}
                    {ev.active_budget_evaluation.total_transactions}
                  </p>
                </div>
              </div>
            </div>

            {/* Confusion Matrix + Feature Importance */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5 rounded-xl border border-border bg-card p-5 space-y-4">
                <h2 className="text-sm font-semibold">Holdout Confusion Matrix (n={ev.test_sample_count})</h2>
                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4">
                    <p className="text-xs text-muted-foreground">True Negative (TN)</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums">{ev.confusion_matrix.tn}</p>
                  </div>
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
                    <p className="text-xs text-muted-foreground">False Positive (FP)</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums">{ev.confusion_matrix.fp}</p>
                  </div>
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4">
                    <p className="text-xs text-muted-foreground">False Negative (FN)</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums">{ev.confusion_matrix.fn}</p>
                  </div>
                  <div className="rounded-lg border border-primary/30 bg-primary/10 p-4">
                    <p className="text-xs text-muted-foreground">True Positive (TP)</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums">{ev.confusion_matrix.tp}</p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-xl border border-border bg-card p-5">
                <h2 className="text-sm font-semibold mb-4">Top Model Feature Importances</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ev.feature_importance} layout="vertical" margin={{ left: 40 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis dataKey="label" type="category" width={165} tick={{ fontSize: 10 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="importance" name="Importance" fill="#3b82f6" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* ROC & Precision-Recall Curves */}
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-border bg-card p-5">
                <h2 className="text-sm font-semibold mb-4">ROC Curve (AUC {ev.roc_auc.toFixed(3)})</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={ev.roc_curve}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="fpr" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area type="monotone" dataKey="tpr" name="TPR" stroke="#38bdf8" fill="rgba(56,189,248,0.2)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card p-5">
                <h2 className="text-sm font-semibold mb-4">Precision-Recall Curve (PR-AUC {ev.pr_auc.toFixed(3)})</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={ev.pr_curve}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="recall" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="precision" name="Precision" stroke="#10b981" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
