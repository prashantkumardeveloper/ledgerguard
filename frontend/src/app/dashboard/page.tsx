"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertOctagon,
  Clock,
  FolderKanban,
  PlaySquare,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, LoadingCards } from "@/components/RiskBadge";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";

interface DashboardResponse {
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
    alerts_by_risk: Array<{ category: string; count: number }>;
    fraud_patterns: Array<{ pattern: string; count: number }>;
    case_resolution_trends: Array<{ disposition: string; count: number }>;
    analyst_workload: Array<{
      analyst: string;
      role: string;
      open_alerts: number;
      open_cases: number;
      resolved_cases: number;
    }>;
    rule_performance: Array<{
      rule_code: string;
      rule_name: string;
      severity: string;
      triggered: number;
      confirmed_suspicious: number;
      false_positive: number;
    }>;
  };
}

const RISK_COLORS: Record<string, string> = {
  Critical: "#f43f5e",
  High: "#f59e0b",
  Medium: "#38bdf8",
  Low: "#10b981",
};

const PIE_COLORS = ["#3b82f6", "#f43f5e", "#f59e0b", "#10b981", "#8b5cf6", "#06b6d4"];

export default function DashboardPage() {
  const { lastEventTick } = useAuth();
  const [days, setDays] = useState(30);
  const [riskFilter, setRiskFilter] = useState("All");
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get<DashboardResponse>(
        `/analytics/dashboard?days=${days}&risk_category=${encodeURIComponent(riskFilter)}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load executive metrics");
    } finally {
      setLoading(false);
    }
  }, [days, riskFilter]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard, lastEventTick]);

  const kpis = data?.kpis;

  return (
    <AppShell
      title="Executive AML Dashboard"
      subtitle="Real-time transaction monitoring, alert prioritization, and compliance KPIs"
      actions={
        <Link
          href="/simulator"
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
        >
          <PlaySquare className="h-3.5 w-3.5" />
          Simulate Txns
        </Link>
      }
    >
      <div className="space-y-6">
        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground mr-1">Time Window:</span>
            {[7, 30, 90, 365].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  days === d
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground mr-1">Risk Category:</span>
            {["All", "Critical", "High", "Medium", "Low"].map((rc) => (
              <button
                key={rc}
                type="button"
                onClick={() => setRiskFilter(rc)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  riskFilter === rc
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {rc}
              </button>
            ))}
          </div>
        </div>

        {error && <ErrorBanner message={error} onRetry={fetchDashboard} />}

        {loading || !kpis ? (
          <LoadingCards count={8} />
        ) : (
          <>
            {/* 8 KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Transactions Processed</span>
                  <Activity className="h-4 w-4 text-primary" />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {kpis.total_transactions.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  Volume: {formatCurrency(kpis.total_volume_usd)}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Total Alerts Generated</span>
                  <AlertOctagon className="h-4 w-4 text-amber-500" />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {kpis.total_alerts.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-rose-500 font-medium tabular-nums">
                  {kpis.high_risk_alerts} High / Critical alerts
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Investigation Cases</span>
                  <FolderKanban className="h-4 w-4 text-sky-500" />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {kpis.open_cases} Open
                </p>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {kpis.escalated_cases} Escalated • {kpis.resolved_cases} Resolved
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Avg Investigation & SLA</span>
                  <Clock className="h-4 w-4 text-emerald-500" />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {kpis.avg_investigation_hours}h
                </p>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  SLA Breach Rate:{" "}
                  <span className={kpis.sla_breach_pct > 15 ? "text-rose-500 font-semibold" : "text-emerald-500 font-semibold"}>
                    {kpis.sla_breach_pct}%
                  </span>
                </p>
              </div>
            </div>

            {/* Row 1 Charts: Volume Over Time + Alerts by Risk */}
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="lg:col-span-8 rounded-xl border border-border bg-card p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-semibold">Transaction Volume & Alert Telemetry</h2>
                    <p className="text-xs text-muted-foreground">Daily transaction count vs generated alerts</p>
                  </div>
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.charts.volume_over_time}>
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
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Area
                        type="monotone"
                        dataKey="transactions"
                        name="Transactions"
                        stroke="#3b82f6"
                        fill="rgba(59,130,246,0.18)"
                      />
                      <Area
                        type="monotone"
                        dataKey="alerts"
                        name="Alerts"
                        stroke="#f43f5e"
                        fill="rgba(244,63,94,0.18)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-4 rounded-xl border border-border bg-card p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-semibold">Alerts by Risk Category</h2>
                    <p className="text-xs text-muted-foreground">Severity breakdown</p>
                  </div>
                  <ShieldAlert className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.charts.alerts_by_risk}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="count" name="Alerts" radius={[6, 6, 0, 0]}>
                        {data.charts.alerts_by_risk.map((entry) => (
                          <Cell key={entry.category} fill={RISK_COLORS[entry.category] || "#38bdf8"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Row 2 Charts: Fraud Patterns + Case Resolution Trends */}
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="lg:col-span-6 rounded-xl border border-border bg-card p-5">
                <h2 className="text-sm font-semibold">Planted Fraud & AML Patterns</h2>
                <p className="text-xs text-muted-foreground mb-4">
                  Distribution across synthetic typologies
                </p>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.charts.fraud_patterns} layout="vertical" margin={{ left: 30 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis dataKey="pattern" type="category" width={135} tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="count" name="Transactions" fill="#38bdf8" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-6 rounded-xl border border-border bg-card p-5">
                <h2 className="text-sm font-semibold">Case Resolution & Disposition Trends</h2>
                <p className="text-xs text-muted-foreground mb-4">
                  Active vs closed dispositions
                </p>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.charts.case_resolution_trends}
                        dataKey="count"
                        nameKey="disposition"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={88}
                        paddingAngle={3}
                      >
                        {data.charts.case_resolution_trends.map((entry, idx) => (
                          <Cell key={entry.disposition} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Row 3 Charts: Analyst Workload + Rule Performance */}
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="lg:col-span-5 rounded-xl border border-border bg-card p-5">
                <h2 className="text-sm font-semibold">Analyst & Supervisor Workload</h2>
                <p className="text-xs text-muted-foreground mb-4">
                  Open alerts, open cases, and resolved cases
                </p>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.charts.analyst_workload}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="analyst" tick={{ fontSize: 11 }} />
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
                      <Bar dataKey="open_alerts" name="Open Alerts" fill="#f59e0b" />
                      <Bar dataKey="open_cases" name="Open Cases" fill="#3b82f6" />
                      <Bar dataKey="resolved_cases" name="Resolved" fill="#10b981" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-xl border border-border bg-card p-5">
                <h2 className="text-sm font-semibold">AML Rule Performance</h2>
                <p className="text-xs text-muted-foreground mb-4">
                  Triggers vs confirmed suspicious & false positive dispositions
                </p>
                <div className="h-64">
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
                      <Bar dataKey="triggered" name="Triggered" fill="#38bdf8" />
                      <Bar dataKey="confirmed_suspicious" name="Confirmed Suspicious" fill="#f43f5e" />
                      <Bar dataKey="false_positive" name="False Positive" fill="#64748b" />
                    </BarChart>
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
