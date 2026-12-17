"use client";

import React, { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, LoadingCards } from "@/components/RiskBadge";
import { api } from "@/lib/api";

interface AnalyticsData {
  kpis: {
    total_transactions: number;
    total_alerts: number;
    high_risk_alerts: number;
    open_cases: number;
    escalated_cases: number;
    resolved_cases: number;
    avg_investigation_hours: number;
    sla_breach_pct: number;
    total_volume_usd: number;
  };
  charts: {
    volume_over_time: Array<{ date: string; transactions: number; amount: number; alerts: number }>;
    fraud_patterns: Array<{ pattern: string; count: number }>;
    rule_performance: Array<{
      rule_code: string;
      rule_name: string;
      triggered: number;
      confirmed_suspicious: number;
      false_positive: number;
    }>;
  };
}

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<AnalyticsData>(`/analytics/dashboard?days=${days}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load analytics"));
  }, [days]);

  const alertRate =
    data && data.kpis.total_transactions > 0
      ? ((data.kpis.total_alerts / data.kpis.total_transactions) * 100).toFixed(1)
      : "0.0";

  return (
    <AppShell
      title="AML Analytics & Surveillance Insights"
      subtitle="Typology trends, rule efficacy, and alert-to-case conversion"
      actions={
        <div className="flex items-center gap-1.5">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                days === d ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      }
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} />}
        {!data ? (
          <LoadingCards count={4} />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-border bg-card p-5">
                <p className="text-xs text-muted-foreground">Alert Trigger Rate</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">{alertRate}%</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {data.kpis.total_alerts} alerts / {data.kpis.total_transactions} txns
                </p>
              </div>
              <div className="rounded-xl border border-border bg-card p-5">
                <p className="text-xs text-muted-foreground">High/Critical Share</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-rose-500">
                  {data.kpis.total_alerts
                    ? ((data.kpis.high_risk_alerts / data.kpis.total_alerts) * 100).toFixed(1)
                    : "0.0"}
                  %
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {data.kpis.high_risk_alerts} severe alerts
                </p>
              </div>
              <div className="rounded-xl border border-border bg-card p-5">
                <p className="text-xs text-muted-foreground">Escalation Volume</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">{data.kpis.escalated_cases}</p>
                <p className="mt-1 text-xs text-muted-foreground">Cases escalated for review</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-5">
                <p className="text-xs text-muted-foreground">Mean Time to Resolve</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {data.kpis.avg_investigation_hours}h
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Across closed cases</p>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 rounded-xl border border-border bg-card p-5">
                <h2 className="text-sm font-semibold mb-4">Daily Monetary Flow ($ USD)</h2>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.charts.volume_over_time}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Line type="monotone" dataKey="amount" name="Volume ($)" stroke="#38bdf8" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-border bg-card p-5">
                <h2 className="text-sm font-semibold mb-4">Typology Breakdown</h2>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.charts.fraud_patterns}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="pattern" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="count" name="Count" radius={[6, 6, 0, 0]}>
                        {data.charts.fraud_patterns.map((p, idx) => (
                          <Cell
                            key={p.pattern}
                            fill={idx === 0 ? "#38bdf8" : idx % 2 === 0 ? "#f59e0b" : "#f43f5e"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-5">
              <h2 className="text-sm font-semibold mb-4">Rule Signal vs False Positive Ratio</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.rule_performance}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey="rule_code" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="triggered" name="Total Triggered" fill="#38bdf8" />
                    <Bar dataKey="confirmed_suspicious" name="Suspicious" fill="#f43f5e" />
                    <Bar dataKey="false_positive" name="False Positive" fill="#64748b" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
