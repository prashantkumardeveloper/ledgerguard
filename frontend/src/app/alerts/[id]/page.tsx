"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, FolderPlus, Save } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, RiskBadge, StatusBadge } from "@/components/RiskBadge";
import { api } from "@/lib/api";
import { formatCurrency, formatDateTime, formatSlaCountdown } from "@/lib/utils";

interface AlertDetail {
  id: number;
  alert_ref: string;
  transaction_id: number;
  transaction_ref: string;
  customer_id: number;
  customer_name: string;
  rule_name: string;
  priority_score: number;
  risk_score: number;
  risk_category: string;
  title: string;
  reason_codes: Array<{ code: string; summary: string }>;
  notes: string | null;
  status: string;
  assigned_to_name: string;
  case_id: number | null;
  sla_remaining_seconds: number;
  created_at: string;
  transaction?: {
    amount: number;
    currency: string;
    txn_type: string;
    channel: string;
    location_city: string;
    location_country: string;
    status: string;
    occurred_at: string;
  };
  shap_factors: Array<{ feature: string; label: string; value: number; shap_value: number; direction: string }>;
}

export default function AlertDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;
  const [alert, setAlert] = useState<AlertDetail | null>(null);
  const [statusVal, setStatusVal] = useState("Open");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<AlertDetail>(`/alerts/${id}`);
      setAlert(res);
      setStatusVal(res.status);
      setNotes(res.notes || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load alert");
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch(`/alerts/${id}`, { status: statusVal, notes });
      toast.success("Alert disposition and notes saved");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenCase = async () => {
    if (!alert) return;
    try {
      const created = await api.post<{ id: number; case_ref: string }>("/cases", {
        title: `Investigation — ${alert.customer_name} (${alert.alert_ref})`,
        description: `Opened from alert ${alert.alert_ref}: ${alert.title}`,
        primary_customer_id: alert.customer_id,
        severity: alert.risk_category,
        alert_ids: [alert.id],
      });
      toast.success(`Opened case ${created.case_ref}`);
      router.push(`/cases/${created.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create case");
    }
  };

  return (
    <AppShell
      title={alert ? `Alert ${alert.alert_ref}` : "Alert Details"}
      subtitle="Investigate triggered indicators, SHAP drivers, and alert disposition"
    >
      <div className="space-y-6">
        <Link
          href="/alerts"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Alert Queue
        </Link>

        {error && <ErrorBanner message={error} />}

        {!alert ? (
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-5">
              <div className="rounded-xl border border-border bg-card p-6 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{alert.title}</h2>
                    <p className="text-xs text-muted-foreground">
                      Customer: <strong>{alert.customer_name}</strong> • Rule: {alert.rule_name} •{" "}
                      {formatDateTime(alert.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={alert.status} />
                    <RiskBadge category={alert.risk_category} score={alert.risk_score} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-border text-xs text-muted-foreground">
                  <span>Priority: {alert.priority_score}</span>
                  <span>Assignee: {alert.assigned_to_name}</span>
                  <span>SLA: {formatSlaCountdown(alert.sla_remaining_seconds)}</span>
                </div>
              </div>

              {alert.transaction && (
                <div className="rounded-xl border border-border bg-card p-5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Underlying Transaction</h3>
                    <Link
                      href={`/transactions/${alert.transaction_id}`}
                      className="font-mono text-primary hover:underline"
                    >
                      {alert.transaction_ref}
                    </Link>
                  </div>
                  <p className="text-base font-bold tabular-nums">
                    {formatCurrency(alert.transaction.amount, alert.transaction.currency)}
                  </p>
                  <p className="text-muted-foreground">
                    {alert.transaction.txn_type} via {alert.transaction.channel} •{" "}
                    {alert.transaction.location_city}, {alert.transaction.location_country}
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                <h3 className="text-sm font-semibold">Reason Codes & SHAP Attribution</h3>
                <div className="space-y-2">
                  {alert.reason_codes.map((rc) => (
                    <div key={rc.code} className="rounded-lg border border-border bg-muted/40 p-2.5 text-xs">
                      <span className="font-mono font-semibold text-primary">{rc.code}</span>
                      <p className="text-muted-foreground mt-0.5">{rc.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-5">
              <div className="rounded-xl border border-border bg-card p-6 space-y-4">
                <h3 className="text-sm font-semibold">Investigation Action & Disposition</h3>
                <form onSubmit={handleSave} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Alert Status / Disposition
                    </label>
                    <select
                      value={statusVal}
                      onChange={(e) => setStatusVal(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="Open">Open</option>
                      <option value="In Review">In Review</option>
                      <option value="Escalated">Escalated</option>
                      <option value="Suspicious">Suspicious</option>
                      <option value="False Positive">False Positive</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Investigation Notes
                    </label>
                    <textarea
                      rows={5}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Document findings, counterparty checks, or rationale..."
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? "Saving..." : "Update Alert"}
                  </button>
                </form>

                <div className="pt-3 border-t border-border">
                  {alert.case_id ? (
                    <Link
                      href={`/cases/${alert.case_id}`}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-semibold text-primary hover:bg-primary/20"
                    >
                      Open Linked Case Workbench
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={handleOpenCase}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-muted px-4 py-2 text-xs font-semibold hover:bg-accent"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      Create Investigation Case
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
