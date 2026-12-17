"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Lock, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorBanner } from "@/components/RiskBadge";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

interface AuditItem {
  id: number;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export default function AuditPage() {
  const [items, setItems] = useState<AuditItem[]>([]);
  const [actorFilter, setActorFilter] = useState("");
  const [entityType, setEntityType] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAudit = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const params = new URLSearchParams({ page_size: "60" });
      if (actorFilter.trim()) params.set("actor_email", actorFilter.trim());
      if (entityType !== "All") params.set("entity_type", entityType);
      const res = await api.get<{ items: AuditItem[] }>(`/audit?${params.toString()}`);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load audit logs (Admin/Supervisor required)");
    } finally {
      setLoading(false);
    }
  }, [actorFilter, entityType]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  return (
    <AppShell
      title="Immutable Audit Trail"
      subtitle="Append-only compliance ledger recording logins, rule changes, cases, and evidence exports"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 text-primary shrink-0" />
          <span>
            Audit events are strictly append-only. Modification or deletion endpoints are disabled for
            compliance integrity.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              placeholder="Filter by actor email..."
              className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-1.5 text-sm outline-none"
            />
          </div>
          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            aria-label="Filter entity type"
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="All">All Entity Types</option>
            <option value="User">User</option>
            <option value="Transaction">Transaction</option>
            <option value="Alert">Alert</option>
            <option value="Case">Case</option>
            <option value="Rule">Rule</option>
            <option value="RuleApproval">RuleApproval</option>
            <option value="ModelVersion">ModelVersion</option>
            <option value="Simulator">Simulator</option>
          </select>
        </div>

        {error && <ErrorBanner message={error} onRetry={loadAudit} />}

        {loading ? (
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
        ) : items.length === 0 ? (
          <EmptyState
            title="No audit events found"
            description="Adjust filters to view recorded compliance actions."
          />
        ) : (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">Metadata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((a) => (
                    <tr key={a.id} className="hover:bg-muted/30">
                      <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                        {formatDateTime(a.created_at)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="font-medium">{a.actor_email}</span>
                        <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px]">
                          {a.actor_role}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-primary">{a.action}</td>
                      <td className="px-4 py-2.5 font-mono">
                        {a.entity_type}: {a.entity_id}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground max-w-xs truncate">
                        {JSON.stringify(a.metadata)}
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
