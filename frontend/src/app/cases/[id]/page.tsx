"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  Download,
  FileText,
  Paperclip,
  Send,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { EntityGraphCanvas, type GraphPayload } from "@/components/EntityGraphCanvas";
import { ErrorBanner, RiskBadge, StatusBadge } from "@/components/RiskBadge";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatCurrency, formatDateTime, formatSlaCountdown } from "@/lib/utils";

interface CaseWorkbench {
  id: number;
  case_ref: string;
  title: string;
  description: string;
  risk_score: number;
  severity: string;
  status: string;
  disposition: string;
  assigned_to: number | null;
  assigned_to_name: string;
  sla_remaining_seconds: number;
  is_overdue: boolean;
  created_at: string;
  related_customers: Array<{
    id: number;
    external_id: string;
    full_name: string;
    country: string;
    city: string;
    kyc_status: string;
    risk_tier: string;
    account_age_days: number;
  }>;
  linked_alerts: Array<{
    id: number;
    alert_ref: string;
    title: string;
    risk_score: number;
    risk_category: string;
    status: string;
    reason_codes: Array<{ code: string; summary: string }>;
  }>;
  transactions: Array<{
    id: number;
    transaction_ref: string;
    amount: number;
    currency: string;
    channel: string;
    location_city: string;
    location_country: string;
    counterparty_name: string | null;
    status: string;
    risk_score: number;
    risk_category: string;
    occurred_at: string;
  }>;
  events: Array<{
    id: number;
    event_type: string;
    title: string;
    details: string;
    actor_name: string;
    created_at: string;
  }>;
  evidences: Array<{
    id: number;
    title: string;
    evidence_type: string;
    description: string;
    file_name: string | null;
    uploaded_by_name: string;
    created_at: string;
  }>;
  entity_graph: GraphPayload;
}

interface Investigator {
  id: number;
  full_name: string;
  role_name: string;
}

export default function CaseWorkbenchPage() {
  const params = useParams();
  const id = params?.id as string;
  const { user } = useAuth();

  const [data, setData] = useState<CaseWorkbench | null>(null);
  const [investigators, setInvestigators] = useState<Investigator[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [disposition, setDisposition] = useState("Under Review");
  const [rationale, setRationale] = useState("");
  const [note, setNote] = useState("");
  const [evTitle, setEvTitle] = useState("");
  const [evType, setEvType] = useState("Document");
  const [evDesc, setEvDesc] = useState("");
  const [evFileName, setEvFileName] = useState("");
  const [narrative, setNarrative] = useState<{ status: string; narrative: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadWorkbench = useCallback(async () => {
    try {
      const [wb, inv] = await Promise.all([
        api.get<CaseWorkbench>(`/cases/${id}`),
        api.get<Investigator[]>("/users/investigators"),
      ]);
      setData(wb);
      setDisposition(wb.disposition);
      setInvestigators(inv);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load case workbench");
    }
  }, [id]);

  useEffect(() => {
    loadWorkbench();
  }, [loadWorkbench]);

  const handleUpdateDisposition = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.patch(`/cases/${id}`, { disposition, rationale });
      toast.success(`Case disposition updated to ${disposition}`);
      setRationale("");
      loadWorkbench();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Disposition update failed");
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async (assignedTo: number) => {
    try {
      await api.patch(`/cases/${id}`, { assigned_to: assignedTo });
      toast.success("Case reassigned");
      loadWorkbench();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reassignment failed");
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    try {
      await api.post(`/cases/${id}/notes`, { note });
      toast.success("Investigation note added");
      setNote("");
      loadWorkbench();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add note");
    } finally {
      setBusy(false);
    }
  };

  const handleAddEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    setBusy(true);
    try {
      await api.post(`/cases/${id}/evidence`, {
        title: evTitle,
        evidence_type: evType,
        description: evDesc,
        file_name: evFileName || undefined,
      });
      toast.success("Evidence item recorded");
      setEvTitle("");
      setEvDesc("");
      setEvFileName("");
      loadWorkbench();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to attach evidence");
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateNarrative = async () => {
    setBusy(true);
    try {
      const res = await api.post<{ status: string; narrative: string }>(`/cases/${id}/narrative`);
      setNarrative(res);
      toast.success("Draft narrative generated from persisted case facts");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate narrative");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!data) return;
    try {
      await api.downloadPdf(
        `/cases/${id}/evidence-pack`,
        `LedgerGuard_${data.case_ref}_EvidencePack.pdf`
      );
      toast.success("Evidence Pack PDF downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "PDF download failed");
    }
  };

  return (
    <AppShell
      title={data ? `Case Workbench — ${data.case_ref}` : "Case Workbench"}
      subtitle={data?.title || "Structured AML investigation, entity graph, and evidence pack"}
      actions={
        data && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleGenerateNarrative}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-accent"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Draft AI Narrative
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Download className="h-3.5 w-3.5" />
              Evidence Pack PDF
            </button>
          </div>
        )
      }
    >
      <div className="space-y-6">
        <Link
          href="/cases"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Cases
        </Link>

        {error && <ErrorBanner message={error} />}

        {!data ? (
          <div className="h-80 animate-pulse rounded-xl border border-border bg-card" />
        ) : (
          <>
            {/* Top summary bar */}
            <div className="rounded-xl border border-border bg-card p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-primary">{data.case_ref}</span>
                    <StatusBadge status={data.status} />
                    <StatusBadge status={data.disposition} />
                    <RiskBadge category={data.severity} score={data.risk_score} />
                  </div>
                  <h2 className="mt-2 text-lg font-bold">{data.title}</h2>
                  <p className="mt-1 text-xs text-muted-foreground max-w-3xl">{data.description}</p>
                </div>

                <div className="flex flex-col items-end gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1 font-mono ${
                      data.is_overdue ? "text-rose-500 font-semibold" : "text-muted-foreground"
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    SLA: {formatSlaCountdown(data.sla_remaining_seconds)}
                  </span>
                  {user?.role_name !== "Analyst" ? (
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">Assignee:</span>
                      <select
                        value={data.assigned_to || ""}
                        onChange={(e) => handleAssign(Number(e.target.value))}
                        aria-label="Assign case investigator"
                        className="rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                      >
                        <option value="" disabled>
                          Unassigned
                        </option>
                        {investigators.map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {inv.full_name} ({inv.role_name})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <span className="text-muted-foreground">Assignee: {data.assigned_to_name}</span>
                  )}
                </div>
              </div>
            </div>

            {/* AI Draft Narrative Box (when generated) */}
            {narrative && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-amber-500">
                    {narrative.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => setNarrative(null)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Dismiss
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-foreground">
                  {narrative.narrative}
                </pre>
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left 8 cols: Entity Graph, Transactions, Alerts */}
              <div className="lg:col-span-8 space-y-6">
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Case Entity Relationship Graph</h3>
                    <span className="text-xs text-muted-foreground">
                      {data.entity_graph.stats.total_nodes} nodes •{" "}
                      {data.entity_graph.stats.suspicious_edges} suspicious edges
                    </span>
                  </div>
                  <EntityGraphCanvas graph={data.entity_graph} heightClass="h-[380px]" />
                </section>

                <section className="rounded-xl border border-border bg-card p-5 space-y-3">
                  <h3 className="text-sm font-semibold">Linked Alerts ({data.linked_alerts.length})</h3>
                  <div className="space-y-2">
                    {data.linked_alerts.map((al) => (
                      <div key={al.id} className="rounded-lg border border-border bg-muted/30 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <Link href={`/alerts/${al.id}`} className="font-mono font-semibold text-primary hover:underline">
                            {al.alert_ref}
                          </Link>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={al.status} />
                            <RiskBadge category={al.risk_category} score={al.risk_score} />
                          </div>
                        </div>
                        <p className="mt-1 font-medium">{al.title}</p>
                        {al.reason_codes[0] && (
                          <p className="mt-0.5 text-muted-foreground">{al.reason_codes[0].summary}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-xl border border-border bg-card p-5 space-y-3">
                  <h3 className="text-sm font-semibold">Transaction Timeline ({data.transactions.length})</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-3">Ref</th>
                          <th className="py-2 pr-3">Amount</th>
                          <th className="py-2 pr-3">Counterparty / Location</th>
                          <th className="py-2 pr-3">Risk</th>
                          <th className="py-2">Occurred</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {data.transactions.map((t) => (
                          <tr key={t.id}>
                            <td className="py-2 pr-3">
                              <Link href={`/transactions/${t.id}`} className="font-mono text-primary hover:underline">
                                {t.transaction_ref}
                              </Link>
                            </td>
                            <td className="py-2 pr-3 font-mono font-semibold">
                              {formatCurrency(t.amount, t.currency)}
                            </td>
                            <td className="py-2 pr-3 text-muted-foreground">
                              {t.counterparty_name || "Internal"} • {t.location_city}, {t.location_country}
                            </td>
                            <td className="py-2 pr-3">
                              <RiskBadge category={t.risk_category} score={t.risk_score} />
                            </td>
                            <td className="py-2 text-muted-foreground">{formatDateTime(t.occurred_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {/* Right 4 cols: Customer, Disposition, Notes, Evidence, History */}
              <div className="lg:col-span-4 space-y-5">
                <section className="rounded-xl border border-border bg-card p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold">Related Customers</h3>
                  {data.related_customers.map((c) => (
                    <div key={c.id} className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
                      <p className="font-semibold text-foreground">{c.full_name}</p>
                      <p className="font-mono text-muted-foreground">{c.external_id}</p>
                      <p className="text-muted-foreground">
                        {c.city}, {c.country} • KYC: {c.kyc_status}
                      </p>
                      <p className="text-muted-foreground">
                        Risk Tier: {c.risk_tier} • Tenure: {c.account_age_days}d
                      </p>
                    </div>
                  ))}
                </section>

                <section className="rounded-xl border border-border bg-card p-5 space-y-3">
                  <h3 className="text-sm font-semibold">Disposition & Escalation</h3>
                  <form onSubmit={handleUpdateDisposition} className="space-y-3 text-xs">
                    <select
                      value={disposition}
                      onChange={(e) => setDisposition(e.target.value)}
                      aria-label="Case disposition"
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="Under Review">Under Review</option>
                      <option value="Suspicious Activity">Suspicious Activity</option>
                      <option value="Escalated">Escalated</option>
                      <option value="False Positive">False Positive</option>
                      <option value="Closed">Closed</option>
                    </select>
                    <textarea
                      rows={2}
                      value={rationale}
                      onChange={(e) => setRationale(e.target.value)}
                      placeholder="Disposition rationale or escalation reason..."
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                    >
                      Save Disposition
                    </button>
                  </form>
                </section>

                <section className="rounded-xl border border-border bg-card p-5 space-y-3">
                  <h3 className="text-sm font-semibold">Add Investigation Note</h3>
                  <form onSubmit={handleAddNote} className="space-y-2.5">
                    <textarea
                      rows={3}
                      required
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Record KYC verification, counterparty findings..."
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-muted px-3 py-2 text-xs font-semibold hover:bg-accent"
                    >
                      <Send className="h-3.5 w-3.5" /> Add Note
                    </button>
                  </form>
                </section>

                <section className="rounded-xl border border-border bg-card p-5 space-y-3">
                  <h3 className="text-sm font-semibold flex items-center gap-1.5">
                    <Paperclip className="h-4 w-4 text-primary" /> Evidence Attachments ({data.evidences.length})
                  </h3>
                  <form onSubmit={handleAddEvidence} className="space-y-2 text-xs">
                    <input
                      required
                      value={evTitle}
                      onChange={(e) => setEvTitle(e.target.value)}
                      placeholder="Evidence title (e.g., Wire Receipt)"
                      className="w-full rounded-lg border border-input bg-background px-3 py-1.5"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={evType}
                        onChange={(e) => setEvType(e.target.value)}
                        className="rounded-lg border border-input bg-background px-2 py-1.5"
                      >
                        <option value="Document">Document</option>
                        <option value="KYC Record">KYC Record</option>
                        <option value="Device Log">Device Log</option>
                        <option value="Statement">Statement</option>
                      </select>
                      <input
                        value={evFileName}
                        onChange={(e) => setEvFileName(e.target.value)}
                        placeholder="ref_file.pdf"
                        className="rounded-lg border border-input bg-background px-2 py-1.5 font-mono"
                      />
                    </div>
                    <input
                      value={evDesc}
                      onChange={(e) => setEvDesc(e.target.value)}
                      placeholder="Description / source reference"
                      className="w-full rounded-lg border border-input bg-background px-3 py-1.5"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-lg border border-border bg-muted px-3 py-1.5 font-semibold hover:bg-accent"
                    >
                      Attach Evidence
                    </button>
                  </form>
                  <div className="space-y-2 pt-2 border-t border-border">
                    {data.evidences.map((ev) => (
                      <div key={ev.id} className="rounded-lg border border-border bg-muted/30 p-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold flex items-center gap-1">
                            <FileText className="h-3 w-3 text-primary" /> {ev.title}
                          </span>
                          <span className="text-[10px] text-muted-foreground">{ev.evidence_type}</span>
                        </div>
                        {ev.description && <p className="mt-1 text-muted-foreground">{ev.description}</p>}
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-xl border border-border bg-card p-5 space-y-3">
                  <h3 className="text-sm font-semibold">Case Activity History</h3>
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {data.events.map((ev) => (
                      <div key={ev.id} className="border-l-2 border-primary/40 pl-3 py-0.5 text-xs">
                        <p className="font-semibold text-foreground">{ev.title}</p>
                        {ev.details && <p className="text-muted-foreground mt-0.5">{ev.details}</p>}
                        <p className="text-[10px] text-muted-foreground mt-1">
                          {ev.actor_name} • {formatDateTime(ev.created_at)}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
