"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Clock, FolderPlus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorBanner, RiskBadge, StatusBadge } from "@/components/RiskBadge";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatDateTime, formatSlaCountdown } from "@/lib/utils";

interface CaseItem {
  id: number;
  case_ref: string;
  title: string;
  customer_name: string;
  customer_external_id: string;
  risk_score: number;
  severity: string;
  status: string;
  disposition: string;
  assigned_to_name: string;
  alert_count: number;
  sla_remaining_seconds: number;
  is_overdue: boolean;
  created_at: string;
}

interface CustomerOption {
  id: number;
  full_name: string;
  external_id: string;
}

export default function CasesPage() {
  const { lastEventTick } = useAuth();
  const [items, setItems] = useState<CaseItem[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [severityFilter, setSeverityFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [severity, setSeverity] = useState("High");
  const [creating, setCreating] = useState(false);

  const loadCases = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ page_size: "50" });
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter !== "All") params.set("status", statusFilter);
      if (severityFilter !== "All") params.set("severity", severityFilter);

      const [res, custRes] = await Promise.all([
        api.get<{ items: CaseItem[] }>(`/cases?${params.toString()}`),
        api.get<{ items: CustomerOption[] }>("/customers?limit=50"),
      ]);
      setItems(res.items);
      setCustomers(custRes.items);
      if (custRes.items.length > 0 && !customerId) {
        setCustomerId(String(custRes.items[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load cases");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, severityFilter, customerId]);

  useEffect(() => {
    loadCases();
  }, [loadCases, lastEventTick]);

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId) return;
    setCreating(true);
    try {
      const created = await api.post<CaseItem>("/cases", {
        title,
        description,
        primary_customer_id: Number(customerId),
        severity,
      });
      toast.success(`Opened investigation case ${created.case_ref}`);
      setShowCreate(false);
      setTitle("");
      setDescription("");
      loadCases();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create case");
    } finally {
      setCreating(false);
    }
  };

  return (
    <AppShell
      title="Case Management"
      subtitle="Investigate grouped AML alerts, entity networks, and regulatory dispositions"
      actions={
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          New Case
        </button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search case ref, title, or customer..."
              className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter case status"
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Under Review">Under Review</option>
            <option value="Escalated">Escalated</option>
            <option value="Closed">Closed</option>
          </select>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            aria-label="Filter case severity"
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="All">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>

        {error && <ErrorBanner message={error} onRetry={loadCases} />}

        {loading ? (
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
        ) : items.length === 0 ? (
          <EmptyState
            title="No investigation cases found"
            description="Create a new case manually or simulate high-risk transactions."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((cs) => (
              <Link
                key={cs.id}
                href={`/cases/${cs.id}`}
                className="rounded-xl border border-border bg-card p-5 hover:border-primary/50 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-primary">
                      {cs.case_ref}
                    </span>
                    <RiskBadge category={cs.severity} score={cs.risk_score} />
                  </div>
                  <h3 className="text-sm font-semibold text-foreground line-clamp-2">{cs.title}</h3>
                  <p className="text-xs text-muted-foreground">
                    Subject: {cs.customer_name} ({cs.customer_external_id})
                  </p>
                </div>

                <div className="space-y-2.5 border-t border-border pt-3 text-xs">
                  <div className="flex items-center justify-between">
                    <StatusBadge status={cs.disposition} />
                    <span className="text-muted-foreground">{cs.alert_count} linked alerts</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Assignee: {cs.assigned_to_name}</span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono ${
                        cs.is_overdue ? "text-rose-500 font-semibold" : ""
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {formatSlaCountdown(cs.sla_remaining_seconds)}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Opened {formatDateTime(cs.created_at)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-semibold">Open Investigation Case</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-muted-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCase} className="mt-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs text-muted-foreground mb-1">Case Title</label>
                <input
                  required
                  minLength={4}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Suspected Structuring & Mule Ring"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1">Primary Customer</label>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name} ({c.external_id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1">Severity</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1">Description</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Summary of suspicious indicators..."
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                >
                  {creating ? "Creating..." : "Create Case"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
