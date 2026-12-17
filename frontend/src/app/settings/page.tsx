"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Save, Server } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, RiskBadge } from "@/components/RiskBadge";
import { siteConfig } from "@/config/site";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";

interface SlaPolicy {
  id: number;
  name: string;
  risk_category: string;
  target_hours: number;
  escalation_hours: number;
  is_active: boolean;
}

export default function SettingsPage() {
  const { user, sseConnected } = useAuth();
  const canEdit = user?.role_name === "Admin" || user?.role_name === "Supervisor";

  const [policies, setPolicies] = useState<SlaPolicy[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadPolicies = useCallback(async () => {
    try {
      const res = await api.get<{ policies: SlaPolicy[] }>("/analytics/sla");
      setPolicies(res.policies);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings");
    }
  }, []);

  useEffect(() => {
    loadPolicies();
  }, [loadPolicies]);

  const handleSavePolicy = async (p: SlaPolicy) => {
    try {
      await api.patch(`/analytics/sla-policies/${p.id}`, {
        target_hours: p.target_hours,
        escalation_hours: p.escalation_hours,
        is_active: p.is_active,
      });
      toast.success(`Updated SLA policy for ${p.risk_category}`);
      loadPolicies();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save policy");
    }
  };

  return (
    <AppShell
      title="System Settings"
      subtitle="Configure compliance SLA policies, event streaming diagnostics, and platform governance"
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} />}

        <div className="rounded-xl border border-border bg-card p-6 space-y-4">
          <h2 className="text-sm font-semibold">SLA Target & Escalation Policies</h2>
          <div className="space-y-3">
            {policies.map((p, idx) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-muted/30 p-4 text-xs"
              >
                <div className="min-w-[160px]">
                  <RiskBadge category={p.risk_category} />
                  <p className="mt-1 font-medium text-foreground">{p.name}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block text-muted-foreground mb-1">Target (hrs)</label>
                    <input
                      type="number"
                      min={1}
                      disabled={!canEdit}
                      value={p.target_hours}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPolicies((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, target_hours: val } : item))
                        );
                      }}
                      className="w-24 rounded-md border border-input bg-background px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-muted-foreground mb-1">Escalation (hrs)</label>
                    <input
                      type="number"
                      min={1}
                      disabled={!canEdit}
                      value={p.escalation_hours}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPolicies((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, escalation_hours: val } : item
                          )
                        );
                      }}
                      className="w-24 rounded-md border border-input bg-background px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => handleSavePolicy(p)}
                      className="mt-4 inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      <Save className="h-3.5 w-3.5" /> Save
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 space-y-3 text-xs">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Server className="h-4 w-4 text-primary" /> Platform Runtime & Support Metadata
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-muted-foreground">Event Stream Status</p>
              <p className="mt-1 font-semibold">
                {sseConnected ? "Connected (SSE Active)" : "Standby / Auto-Reconnect"}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-muted-foreground">Application Version</p>
              <p className="mt-1 font-mono font-semibold">v{siteConfig.version}</p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-muted-foreground">Developer Contact</p>
              <p className="mt-1 font-semibold">{siteConfig.developerName}</p>
              <p className="text-muted-foreground">{siteConfig.developerEmail}</p>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
