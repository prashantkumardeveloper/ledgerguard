"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Clock, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, LoadingCards, RiskBadge, StatusBadge } from "@/components/RiskBadge";
import { api } from "@/lib/api";

interface SlaPayload {
  policies: Array<{
    id: number;
    name: string;
    risk_category: string;
    target_hours: number;
    escalation_hours: number;
    is_active: boolean;
  }>;
  overdue_cases: Array<{
    id: number;
    case_ref: string;
    title: string;
    severity: string;
    status: string;
    assigned_to_name: string;
    overdue_hours: number;
  }>;
  analyst_metrics: Array<{
    user_id: number;
    full_name: string;
    email: string;
    role_name: string;
    open_cases: number;
    resolved_cases: number;
    overdue_cases: number;
    open_alerts: number;
    avg_resolution_hours: number | null;
  }>;
  summary: {
    total_cases: number;
    open_cases: number;
    overdue_cases_count: number;
    overdue_alerts_count: number;
  };
}

export default function SlaPage() {
  const [data, setData] = useState<SlaPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<SlaPayload>("/analytics/sla")
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load SLA metrics"));
  }, []);

  return (
    <AppShell
      title="SLA Management & Supervisor Operations"
      subtitle="Monitor case SLA deadlines, overdue escalations, and investigator throughput"
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} />}

        {!data ? (
          <LoadingCards count={4} />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-border bg-card p-5">
                <p className="text-xs text-muted-foreground">Total Cases</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">{data.summary.total_cases}</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-5">
                <p className="text-xs text-muted-foreground">Open Cases</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">{data.summary.open_cases}</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-5">
                <p className="text-xs text-muted-foreground">Overdue Cases</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-rose-500">
                  {data.summary.overdue_cases_count}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-card p-5">
                <p className="text-xs text-muted-foreground">Overdue Alerts</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-amber-500">
                  {data.summary.overdue_alerts_count}
                </p>
              </div>
            </div>

            {/* Analyst Workload & Resolution Performance */}
            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" /> Investigator Workload & Performance
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border text-muted-foreground">
                    <tr>
                      <th className="py-2.5 pr-4">Investigator</th>
                      <th className="py-2.5 pr-4">Role</th>
                      <th className="py-2.5 pr-4">Open Alerts</th>
                      <th className="py-2.5 pr-4">Open Cases</th>
                      <th className="py-2.5 pr-4">Resolved Cases</th>
                      <th className="py-2.5 pr-4">Overdue Cases</th>
                      <th className="py-2.5">Avg Resolution Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.analyst_metrics.map((m) => (
                      <tr key={m.user_id}>
                        <td className="py-2.5 pr-4 font-medium">{m.full_name}</td>
                        <td className="py-2.5 pr-4 text-muted-foreground">{m.role_name}</td>
                        <td className="py-2.5 pr-4 font-mono">{m.open_alerts}</td>
                        <td className="py-2.5 pr-4 font-mono">{m.open_cases}</td>
                        <td className="py-2.5 pr-4 font-mono text-emerald-500">{m.resolved_cases}</td>
                        <td className="py-2.5 pr-4 font-mono text-rose-500">{m.overdue_cases}</td>
                        <td className="py-2.5 font-mono">
                          {m.avg_resolution_hours !== null ? `${m.avg_resolution_hours}h` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Active SLA Policies */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5 rounded-xl border border-border bg-card p-5 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" /> Active SLA Policies
                </h2>
                <div className="space-y-2.5 text-xs">
                  {data.policies.map((p) => (
                    <div key={p.id} className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-3">
                      <div>
                        <RiskBadge category={p.risk_category} />
                        <p className="mt-1 text-muted-foreground">{p.name}</p>
                      </div>
                      <div className="text-right font-mono">
                        <p className="font-semibold">Target: {p.target_hours}h</p>
                        <p className="text-muted-foreground">Escalate: {p.escalation_hours}h</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7 rounded-xl border border-border bg-card p-5 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-500" /> Overdue Cases Requiring Escalation
                </h2>
                {data.overdue_cases.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    No overdue cases right now. All investigations are within SLA.
                  </p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {data.overdue_cases.map((oc) => (
                      <Link
                        key={oc.id}
                        href={`/cases/${oc.id}`}
                        className="flex items-center justify-between rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 hover:bg-rose-500/10"
                      >
                        <div>
                          <span className="font-mono font-semibold text-primary">{oc.case_ref}</span>
                          <p className="font-medium mt-0.5">{oc.title}</p>
                          <p className="text-muted-foreground">Assignee: {oc.assigned_to_name}</p>
                        </div>
                        <div className="text-right space-y-1">
                          <StatusBadge status={oc.status} />
                          <p className="font-mono text-rose-500 font-semibold">
                            +{oc.overdue_hours}h overdue
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
