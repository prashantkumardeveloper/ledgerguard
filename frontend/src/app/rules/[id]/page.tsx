"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, History, Save } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, RiskBadge, StatusBadge } from "@/components/RiskBadge";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

interface RuleDetail {
  id: number;
  code: string;
  name: string;
  description: string;
  rule_type: string;
  threshold_config: Record<string, unknown>;
  severity: string;
  status: string;
  current_version: number;
  versions: Array<{
    id: number;
    version: number;
    threshold_config: Record<string, unknown>;
    severity: string;
    description: string;
    change_summary: string;
    created_at: string;
  }>;
  approvals: Array<{
    id: number;
    status: string;
    comments: string;
    created_at: string;
  }>;
}

export default function RuleDetailPage() {
  const params = useParams();
  const id = params?.id as string;
  const { user } = useAuth();
  const canEdit = user?.role_name === "Admin" || user?.role_name === "Supervisor";

  const [rule, setRule] = useState<RuleDetail | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("High");
  const [statusVal, setStatusVal] = useState("Active");
  const [thresholdJson, setThresholdJson] = useState("{}");
  const [changeSummary, setChangeSummary] = useState("Threshold calibration");
  const [requireApproval, setRequireApproval] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<RuleDetail>(`/rules/${id}`);
      setRule(res);
      setName(res.name);
      setDescription(res.description);
      setSeverity(res.severity);
      setStatusVal(res.status);
      setThresholdJson(JSON.stringify(res.threshold_config, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load rule");
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parsed = JSON.parse(thresholdJson);
      const res = await api.patch<{ pending_approval?: boolean }>(`/rules/${id}`, {
        name,
        description,
        severity,
        status: statusVal,
        threshold_config: parsed,
        change_summary: changeSummary,
        require_approval: requireApproval,
      });
      if (res.pending_approval) {
        toast.success("Rule update submitted to Maker-Checker approval queue");
      } else {
        toast.success("Rule updated and new version recorded");
      }
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update rule");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title={rule ? `${rule.code} — ${rule.name}` : "Rule Details"}
      subtitle="Configure thresholds, submit maker-checker approvals, and review version history"
    >
      <div className="space-y-6">
        <Link
          href="/rules"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Rules Engine
        </Link>

        {error && <ErrorBanner message={error} />}

        {!rule ? (
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-xl border border-border bg-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-primary">{rule.code}</span>
                  <StatusBadge status={rule.status} />
                  <RiskBadge category={rule.severity} />
                </div>
                <span className="text-xs font-mono text-muted-foreground">v{rule.current_version}</span>
              </div>

              <form onSubmit={handleSave} className="space-y-3 text-xs">
                <div>
                  <label className="block text-muted-foreground mb-1">Rule Name</label>
                  <input
                    disabled={!canEdit}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-muted-foreground mb-1">Description</label>
                  <textarea
                    rows={2}
                    disabled={!canEdit}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-muted-foreground mb-1">Severity</label>
                    <select
                      disabled={!canEdit}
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
                    <label className="block text-muted-foreground mb-1">Status</label>
                    <select
                      disabled={!canEdit}
                      value={statusVal}
                      onChange={(e) => setStatusVal(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="Active">Active</option>
                      <option value="Disabled">Disabled</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-muted-foreground mb-1">Threshold JSON</label>
                  <textarea
                    rows={4}
                    disabled={!canEdit}
                    value={thresholdJson}
                    onChange={(e) => setThresholdJson(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
                  />
                </div>
                {canEdit && (
                  <>
                    <div>
                      <label className="block text-muted-foreground mb-1">Change Summary</label>
                      <input
                        value={changeSummary}
                        onChange={(e) => setChangeSummary(e.target.value)}
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requireApproval}
                        onChange={(e) => setRequireApproval(e.target.checked)}
                      />
                      <span>Route through Maker-Checker Approval Workflow</span>
                    </label>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {requireApproval ? "Submit for Approval" : "Save Direct Revision"}
                    </button>
                  </>
                )}
              </form>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-border bg-card p-6 space-y-4">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <History className="h-4 w-4 text-primary" /> Version History
              </h3>
              <div className="space-y-3">
                {rule.versions.map((v) => (
                  <div key={v.id} className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-primary">v{v.version}</span>
                      <span className="text-[11px] text-muted-foreground">{formatDateTime(v.created_at)}</span>
                    </div>
                    <p className="font-medium">{v.change_summary}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {JSON.stringify(v.threshold_config)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
