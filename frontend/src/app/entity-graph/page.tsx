"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Network, RefreshCw, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EntityGraphCanvas, type GraphPayload } from "@/components/EntityGraphCanvas";
import { ErrorBanner } from "@/components/RiskBadge";
import { api } from "@/lib/api";

interface CustomerOpt {
  id: number;
  full_name: string;
  external_id: string;
}

export default function EntityGraphPage() {
  const [graph, setGraph] = useState<GraphPayload | null>(null);
  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [customerId, setCustomerId] = useState<string>("");
  const [suspiciousOnly, setSuspiciousOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadGraph = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit_links: "80" });
      if (customerId) params.set("customer_id", customerId);
      if (suspiciousOnly) params.set("suspicious_only", "true");

      const [gRes, cRes] = await Promise.all([
        api.get<GraphPayload>(`/entities/graph?${params.toString()}`),
        api.get<{ items: CustomerOpt[] }>("/customers?limit=50"),
      ]);
      setGraph(gRes);
      setCustomers(cRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load entity graph");
    } finally {
      setLoading(false);
    }
  }, [customerId, suspiciousOnly]);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  return (
    <AppShell
      title="Entity Relationship Intelligence"
      subtitle="NetworkX connected-component analysis & React Flow mule network visualization"
      actions={
        <button
          type="button"
          onClick={loadGraph}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-accent"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Graph
        </button>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              aria-label="Scope graph by customer"
              className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
            >
              <option value="">All Connected Entities</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.external_id})
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={suspiciousOnly}
                onChange={(e) => setSuspiciousOnly(e.target.checked)}
                className="rounded border-input"
              />
              Suspicious Links Only
            </label>
          </div>

          {graph && (
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span>Nodes: <strong className="text-foreground">{graph.stats.total_nodes}</strong></span>
              <span>Edges: <strong className="text-foreground">{graph.stats.total_edges}</strong></span>
              <span>Components: <strong className="text-foreground">{graph.stats.connected_components}</strong></span>
              <span className="text-rose-500 font-semibold">
                Mule Networks: {graph.stats.mule_networks_detected}
              </span>
            </div>
          )}
        </div>

        {error && <ErrorBanner message={error} onRetry={loadGraph} />}

        {loading ? (
          <div className="h-[540px] animate-pulse rounded-xl border border-border bg-card" />
        ) : (
          <EntityGraphCanvas graph={graph} heightClass="h-[560px]" />
        )}

        {graph && graph.mule_networks.length > 0 && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-rose-500">
              <ShieldAlert className="h-4 w-4" />
              Potential Mule Account Networks Detected ({graph.mule_networks.length})
            </div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {graph.mule_networks.map((mn) => (
                <div key={mn.component_id} className="rounded-lg border border-border bg-card p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold flex items-center gap-1">
                      <Network className="h-3.5 w-3.5 text-primary" /> Component #{mn.component_id}
                    </span>
                    <span className="text-rose-500 font-semibold">{mn.risk_assessment}</span>
                  </div>
                  <p className="text-muted-foreground">
                    Customers: {mn.customer_count} • Shared Devices: {mn.shared_device_count} • Shared Beneficiaries: {mn.shared_beneficiary_count}
                  </p>
                  <p className="text-muted-foreground">Suspicious Edges: {mn.suspicious_edge_count}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
