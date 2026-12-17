"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpDown, Clock, Search } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorBanner, RiskBadge, StatusBadge } from "@/components/RiskBadge";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatCurrency, formatSlaCountdown } from "@/lib/utils";

interface AlertItem {
  id: number;
  alert_ref: string;
  transaction_id: number;
  transaction_ref: string;
  amount: number;
  currency: string;
  customer_name: string;
  rule_name: string;
  priority_score: number;
  risk_score: number;
  risk_category: string;
  title: string;
  reason_codes: Array<{ code: string; summary: string }>;
  status: string;
  assigned_to: number | null;
  assigned_to_name: string;
  case_id: number | null;
  sla_remaining_seconds: number;
  is_sla_breached: boolean;
  created_at: string;
}

interface Investigator {
  id: number;
  full_name: string;
  role_name: string;
}

export default function AlertsPage() {
  const { user, lastEventTick } = useAuth();
  const [items, setItems] = useState<AlertItem[]>([]);
  const [investigators, setInvestigators] = useState<Investigator[]>([]);
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy, setSortBy] = useState("priority_score");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ sort_by: sortBy, sort_dir: "desc", page_size: "50" });
      if (search.trim()) params.set("search", search.trim());
      if (riskFilter !== "All") params.set("risk_category", riskFilter);
      if (statusFilter !== "All") params.set("status", statusFilter);

      const [res, inv] = await Promise.all([
        api.get<{ items: AlertItem[] }>(`/alerts?${params.toString()}`),
        api.get<Investigator[]>("/users/investigators"),
      ]);
      setItems(res.items);
      setInvestigators(inv);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load alert queue");
    } finally {
      setLoading(false);
    }
  }, [search, riskFilter, statusFilter, sortBy]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts, lastEventTick]);

  const handleQuickAction = async (
    alertId: number,
    payload: { status?: string; assigned_to?: number }
  ) => {
    try {
      await api.patch(`/alerts/${alertId}`, payload);
      toast.success("Alert updated");
      loadAlerts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    }
  };

  return (
    <AppShell
      title="Smart Alert Queue"
      subtitle="Priority-ranked AML alerts with SLA countdowns and one-click triage"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search alert ref, customer, rule..."
              className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            aria-label="Filter alert risk"
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="All">All Risk Tiers</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter alert status"
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="In Review">In Review</option>
            <option value="Escalated">Escalated</option>
            <option value="Suspicious">Suspicious</option>
            <option value="False Positive">False Positive</option>
            <option value="Closed">Closed</option>
          </select>
          <button
            type="button"
            onClick={() => setSortBy((s) => (s === "priority_score" ? "created_at" : "priority_score"))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted px-3 py-1.5 text-xs font-medium"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            Sort: {sortBy === "priority_score" ? "Priority" : "Newest"}
          </button>
        </div>

        {error && <ErrorBanner message={error} onRetry={loadAlerts} />}

        {loading ? (
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
        ) : items.length === 0 ? (
          <EmptyState
            title="No alerts match the active filters"
            description="Run the Transaction Simulator to generate new alerts or clear filters."
          />
        ) : (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Alert / Reason</th>
                    <th className="px-4 py-3">Customer & Txn</th>
                    <th className="px-4 py-3">Priority / Risk</th>
                    <th className="px-4 py-3">Assignee</th>
                    <th className="px-4 py-3">SLA</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {items.map((a) => (
                    <tr key={a.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 max-w-xs">
                        <Link
                          href={`/alerts/${a.id}`}
                          className="font-mono font-semibold text-primary hover:underline"
                        >
                          {a.alert_ref}
                        </Link>
                        <p className="mt-0.5 font-medium text-foreground truncate">{a.title}</p>
                        {a.reason_codes[0] && (
                          <p className="mt-0.5 text-[11px] text-muted-foreground truncate">
                            {a.reason_codes[0].summary}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{a.customer_name}</p>
                        <Link
                          href={`/transactions/${a.transaction_id}`}
                          className="font-mono text-[11px] text-muted-foreground hover:text-primary"
                        >
                          {a.transaction_ref} • {formatCurrency(a.amount, a.currency)}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <div className="space-y-1">
                          <RiskBadge category={a.risk_category} score={a.risk_score} />
                          <p className="text-[11px] font-mono text-muted-foreground">
                            Priority: {a.priority_score.toFixed(1)}
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {user?.role_name === "Analyst" ? (
                          <span>{a.assigned_to_name}</span>
                        ) : (
                          <select
                            value={a.assigned_to || ""}
                            onChange={(e) =>
                              handleQuickAction(a.id, { assigned_to: Number(e.target.value) })
                            }
                            aria-label={`Assign alert ${a.alert_ref}`}
                            className="rounded border border-input bg-background px-2 py-1 text-xs"
                          >
                            <option value="" disabled>
                              Unassigned
                            </option>
                            {investigators.map((inv) => (
                              <option key={inv.id} value={inv.id}>
                                {inv.full_name}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-mono ${
                            a.is_sla_breached ? "text-rose-500 font-semibold" : "text-muted-foreground"
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          {formatSlaCountdown(a.sla_remaining_seconds)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => handleQuickAction(a.id, { status: "False Positive" })}
                          className="rounded border border-border px-2 py-1 text-[11px] hover:bg-accent"
                        >
                          False Pos
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickAction(a.id, { status: "Suspicious" })}
                          className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-500 hover:bg-rose-500/20"
                        >
                          Suspicious
                        </button>
                        {a.case_id && (
                          <Link
                            href={`/cases/${a.case_id}`}
                            className="inline-block rounded bg-primary/15 px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/25"
                          >
                            Case
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
