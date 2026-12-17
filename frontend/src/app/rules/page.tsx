"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, FlaskConical, Plus, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, RiskBadge, StatusBadge } from "@/components/RiskBadge";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

interface RuleItem {
  id: number;
  code: string;
  name: string;
  description: string;
  rule_type: string;
  threshold_config: Record<string, unknown>;
  severity: string;
  status: string;
  current_version: number;
  updated_at: string;
}

interface PendingApproval {
  id: number;
  rule_id: number;
  rule_name: string;
  rule_code: string;
  status: string;
  proposed_config: Record<string, unknown>;
  comments: string;
  created_at: string;
}

export default function RulesPage() {
  const { user } = useAuth();
  const canEdit = user?.role_name === "Admin" || user?.role_name === "Supervisor";

  const [rules, setRules] = useState<RuleItem[]>([]);
  const [approvals, setApprovals] = useState<PendingApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create rule modal
  const [showCreate, setShowCreate] = useState(false);
  const [code, setCode] = useState("AML-009");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [ruleType, setRuleType] = useState("HIGH_VALUE");
  const [thresholdAmount, setThresholdAmount] = useState("25000");
  const [severity, setSeverity] = useState("High");

  // Test sandbox state
  const [testRuleType, setTestRuleType] = useState("STRUCTURING_PATTERN");
  const [testThreshold, setTestThreshold] = useState('{"min_band": 8500, "max_band": 9999, "min_count_24h": 2}');
  const [testResult, setTestResult] = useState<{
    total_tested: number;
    matched_count: number;
    match_rate_pct: number;
    sample_matches: Array<{ transaction_ref: string; amount: number; reason: string }>;
  } | null>(null);

  const loadRules = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get<{ items: RuleItem[]; pending_approvals: PendingApproval[] }>("/rules");
      setRules(res.items);
      setApprovals(res.pending_approvals);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load rules");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const handleToggleStatus = async (rule: RuleItem) => {
    const nextStatus = rule.status === "Active" ? "Disabled" : "Active";
    try {
      await api.patch(`/rules/${rule.id}`, {
        status: nextStatus,
        change_summary: `Toggled rule status to ${nextStatus}`,
      });
      toast.success(`${rule.code} set to ${nextStatus}`);
      loadRules();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/rules", {
        code,
        name,
        description,
        rule_type: ruleType,
        threshold_config: { threshold_amount: Number(thresholdAmount) || 15000 },
        severity,
      });
      toast.success(`Rule ${code} created`);
      setShowCreate(false);
      setName("");
      setDescription("");
      loadRules();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rule creation failed");
    }
  };

  const handleApprovalDecision = async (approvalId: number, decision: "Approved" | "Rejected") => {
    try {
      await api.post(`/rules/approvals/${approvalId}/decide`, {
        decision,
        comments: `${decision} in Rules Console`,
      });
      toast.success(`Rule change ${decision.toLowerCase()}`);
      loadRules();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Approval decision failed");
    }
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const cfg = JSON.parse(testThreshold);
      const res = await api.post<{
        total_tested: number;
        matched_count: number;
        match_rate_pct: number;
        sample_matches: Array<{ transaction_ref: string; amount: number; reason: string }>;
      }>("/rules/test", {
        rule_type: testRuleType,
        threshold_config: cfg,
        limit: 200,
      });
      setTestResult(res);
      toast.success(`Tested against ${res.total_tested} synthetic transactions`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rule test failed (check JSON syntax)");
    }
  };

  return (
    <AppShell
      title="AML Rule Engine"
      subtitle="Configurable detection rules, version control, maker-checker approvals, and synthetic backtesting"
      actions={
        canEdit && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" /> New Rule
          </button>
        )
      }
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} onRetry={loadRules} />}

        {/* Maker-Checker Approval Queue */}
        {approvals.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-amber-500">
              Pending Maker-Checker Rule Approvals ({approvals.length})
            </h2>
            <div className="space-y-2">
              {approvals.map((ap) => (
                <div
                  key={ap.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {ap.rule_code} — {ap.rule_name}
                    </p>
                    <p className="text-muted-foreground">{ap.comments}</p>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApprovalDecision(ap.id, "Approved")}
                        className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-500 hover:bg-emerald-500/25"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApprovalDecision(ap.id, "Rejected")}
                        className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2.5 py-1 font-medium text-rose-500 hover:bg-rose-500/25"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Rules Table */}
        {loading ? (
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
        ) : (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Rule</th>
                    <th className="px-4 py-3">Type & Threshold</th>
                    <th className="px-4 py-3">Severity</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Last Updated</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {rules.map((r) => (
                    <tr key={r.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 max-w-sm">
                        <Link
                          href={`/rules/${r.id}`}
                          className="font-mono font-semibold text-primary hover:underline"
                        >
                          {r.code}
                        </Link>
                        <p className="font-medium text-foreground mt-0.5">{r.name}</p>
                        <p className="text-[11px] text-muted-foreground line-clamp-1">{r.description}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-[11px] font-semibold">{r.rule_type}</span>
                        <p className="font-mono text-[11px] text-muted-foreground truncate max-w-[200px]">
                          {JSON.stringify(r.threshold_config)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <RiskBadge category={r.severity} />
                      </td>
                      <td className="px-4 py-3 font-mono">v{r.current_version}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {formatDateTime(r.updated_at)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        <Link
                          href={`/rules/${r.id}`}
                          className="inline-block rounded border border-border px-2.5 py-1 hover:bg-accent"
                        >
                          Details
                        </Link>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(r)}
                            className="rounded border border-border px-2.5 py-1 hover:bg-accent"
                          >
                            {r.status === "Active" ? "Disable" : "Enable"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Rule Backtesting Sandbox */}
        <div className="rounded-xl border border-border bg-card p-6 space-y-4">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Rule Testing Sandbox (Against Synthetic Transactions)</h2>
          </div>
          <form onSubmit={handleRunTest} className="grid gap-3 md:grid-cols-12 items-end">
            <div className="md:col-span-4">
              <label className="block text-xs text-muted-foreground mb-1">Rule Type</label>
              <select
                value={testRuleType}
                onChange={(e) => setTestRuleType(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
              >
                <option value="HIGH_VALUE">HIGH_VALUE</option>
                <option value="SHORT_WINDOW_BURST">SHORT_WINDOW_BURST</option>
                <option value="UNUSUAL_VELOCITY">UNUSUAL_VELOCITY</option>
                <option value="NEW_BENEFICIARY_LARGE">NEW_BENEFICIARY_LARGE</option>
                <option value="GEOGRAPHIC_ANOMALY">GEOGRAPHIC_ANOMALY</option>
                <option value="STRUCTURING_PATTERN">STRUCTURING_PATTERN</option>
                <option value="REPEATED_FAILED_TXNS">REPEATED_FAILED_TXNS</option>
                <option value="UNUSUAL_ACCOUNT_ACTIVITY">UNUSUAL_ACCOUNT_ACTIVITY</option>
              </select>
            </div>
            <div className="md:col-span-6">
              <label className="block text-xs text-muted-foreground mb-1">Threshold Config JSON</label>
              <input
                value={testThreshold}
                onChange={(e) => setTestThreshold(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Run Backtest
              </button>
            </div>
          </form>

          {testResult && (
            <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2 text-xs">
              <p>
                Tested <strong>{testResult.total_tested}</strong> transactions → Matched{" "}
                <strong className="text-primary">{testResult.matched_count}</strong> (
                {testResult.match_rate_pct}%)
              </p>
              {testResult.sample_matches.length > 0 && (
                <ul className="space-y-1 pt-2 border-t border-border">
                  {testResult.sample_matches.slice(0, 6).map((m) => (
                    <li key={m.transaction_ref} className="font-mono text-[11px] text-muted-foreground">
                      <span className="text-foreground font-semibold">{m.transaction_ref}</span> ($
                      {m.amount.toLocaleString()}) — {m.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" /> Create AML Rule
              </h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-muted-foreground mb-1">Rule Code</label>
                  <input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-muted-foreground mb-1">Severity</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-muted-foreground mb-1">Rule Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Elevated Cross-Border Wire"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-muted-foreground mb-1">Rule Type</label>
                  <select
                    value={ruleType}
                    onChange={(e) => setRuleType(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2"
                  >
                    <option value="HIGH_VALUE">HIGH_VALUE</option>
                    <option value="NEW_BENEFICIARY_LARGE">NEW_BENEFICIARY_LARGE</option>
                    <option value="GEOGRAPHIC_ANOMALY">GEOGRAPHIC_ANOMALY</option>
                  </select>
                </div>
                <div>
                  <label className="block text-muted-foreground mb-1">Threshold ($)</label>
                  <input
                    type="number"
                    value={thresholdAmount}
                    onChange={(e) => setThresholdAmount(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="block text-muted-foreground mb-1">Description</label>
                <textarea
                  required
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-border px-4 py-2 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground"
                >
                  Create Rule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
