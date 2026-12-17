"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorBanner, RiskBadge, StatusBadge } from "@/components/RiskBadge";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatCurrency, formatDateTime } from "@/lib/utils";

interface TxnRow {
  id: number;
  transaction_ref: string;
  customer_id: number;
  customer_name: string | null;
  customer_external_id: string | null;
  amount: number;
  currency: string;
  txn_type: string;
  channel: string;
  location_city: string;
  location_country: string;
  counterparty_name: string | null;
  status: string;
  risk_score: number;
  risk_category: string;
  pattern_label: string | null;
  occurred_at: string;
}

const columnHelper = createColumnHelper<TxnRow>();

export default function TransactionsPage() {
  const { lastEventTick } = useAuth();
  const [items, setItems] = useState<TxnRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy, setSortBy] = useState("occurred_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [showCreate, setShowCreate] = useState(false);
  const [showCsv, setShowCsv] = useState(false);
  const [creating, setCreating] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvResult, setCsvResult] = useState<{
    imported: number;
    duplicates_skipped: number;
    alerts_triggered: number;
    errors: Array<{ row: number; error: string }>;
  } | null>(null);

  // Create form state
  const [form, setForm] = useState({
    idempotency_key: `manual-${Date.now()}`,
    amount: "18500",
    currency: "USD",
    txn_type: "WIRE_TRANSFER",
    channel: "API",
    location_city: "Cayman Islands",
    location_country: "Cayman Islands",
    counterparty_name: "Vertex Offshore Holdings",
    counterparty_account: "CP-99887766",
    counterparty_country: "Cayman Islands",
    device_fingerprint: "DEV-FP-MANUAL01",
    status: "Completed",
  });

  const loadTransactions = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        page_size: "15",
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      if (search.trim()) params.set("search", search.trim());
      if (riskFilter !== "All") params.set("risk_category", riskFilter);
      if (statusFilter !== "All") params.set("status", statusFilter);

      const res = await api.get<{
        items: TxnRow[];
        total: number;
        total_pages: number;
      }>(`/transactions?${params.toString()}`);
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load transactions");
    } finally {
      setLoading(false);
    }
  }, [page, search, riskFilter, statusFilter, sortBy, sortDir]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions, lastEventTick]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
  };

  const columns = useMemo(
    () => [
      columnHelper.accessor("transaction_ref", {
        header: "Reference",
        cell: (info) => (
          <Link
            href={`/transactions/${info.row.original.id}`}
            className="font-mono text-xs font-semibold text-primary hover:underline"
          >
            {info.getValue()}
          </Link>
        ),
      }),
      columnHelper.accessor("customer_name", {
        header: "Customer",
        cell: (info) => (
          <div>
            <p className="text-xs font-medium text-foreground">{info.getValue() || "—"}</p>
            <p className="text-[11px] font-mono text-muted-foreground">
              {info.row.original.customer_external_id}
            </p>
          </div>
        ),
      }),
      columnHelper.accessor("amount", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("amount")}
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            Amount <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: (info) => (
          <span className="font-mono text-xs font-semibold tabular-nums">
            {formatCurrency(info.getValue(), info.row.original.currency)}
          </span>
        ),
      }),
      columnHelper.accessor("counterparty_name", {
        header: "Counterparty",
        cell: (info) => (
          <span className="text-xs text-muted-foreground">{info.getValue() || "Internal"}</span>
        ),
      }),
      columnHelper.accessor("location_country", {
        header: "Location",
        cell: (info) => (
          <span className="text-xs text-muted-foreground">
            {info.row.original.location_city}, {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor("status", {
        header: "Status",
        cell: (info) => <StatusBadge status={info.getValue()} />,
      }),
      columnHelper.accessor("risk_score", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("risk_score")}
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            Risk Score <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: (info) => (
          <RiskBadge category={info.row.original.risk_category} score={info.getValue()} />
        ),
      }),
      columnHelper.accessor("occurred_at", {
        header: () => (
          <button
            type="button"
            onClick={() => toggleSort("occurred_at")}
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            Timestamp <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: (info) => (
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {formatDateTime(info.getValue())}
          </span>
        ),
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sortBy, sortDir]
  );

  const table = useReactTable({
    data: items,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.post<{
        transaction: TxnRow;
        pipeline?: { alert_ref?: string; risk_score?: number };
      }>("/transactions", {
        ...form,
        amount: parseFloat(form.amount),
      });
      toast.success(`Transaction ${res.transaction.transaction_ref} ingested`, {
        description: res.pipeline?.alert_ref
          ? `Triggered Alert ${res.pipeline.alert_ref} (Score: ${res.pipeline.risk_score})`
          : `Risk Score: ${res.transaction.risk_score}`,
      });
      setShowCreate(false);
      setForm((f) => ({ ...f, idempotency_key: `manual-${Date.now()}` }));
      loadTransactions();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create transaction");
    } finally {
      setCreating(false);
    }
  };

  const handleCsvUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) {
      toast.error("Please select a CSV file");
      return;
    }
    setCreating(true);
    try {
      const fd = new FormData();
      fd.append("file", csvFile);
      const res = await api.post<{
        imported: number;
        duplicates_skipped: number;
        alerts_triggered: number;
        errors: Array<{ row: number; error: string }>;
      }>("/transactions/upload-csv", fd);
      setCsvResult(res);
      toast.success(`Imported ${res.imported} transactions (${res.alerts_triggered} alerts)`);
      loadTransactions();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV upload failed");
    } finally {
      setCreating(false);
    }
  };

  return (
    <AppShell
      title="Transaction Monitoring"
      subtitle="Search, inspect, manually ingest, or bulk import transactions with idempotency"
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCsvResult(null);
              setShowCsv(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-accent"
          >
            <Upload className="h-3.5 w-3.5" />
            CSV Import
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" />
            New Transaction
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search reference, customer, city, country..."
              className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <select
            value={riskFilter}
            onChange={(e) => {
              setPage(1);
              setRiskFilter(e.target.value);
            }}
            aria-label="Filter by risk category"
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm outline-none"
          >
            <option value="All">All Risk Tiers</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            aria-label="Filter by transaction status"
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Completed">Completed</option>
            <option value="Pending">Pending</option>
            <option value="Failed">Failed</option>
          </select>
        </div>

        {error && <ErrorBanner message={error} onRetry={loadTransactions} />}

        {/* Data Table */}
        {loading ? (
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
        ) : items.length === 0 ? (
          <EmptyState
            title="No matching transactions"
            description="Adjust your filters or generate synthetic transactions from the Simulator."
          />
        ) : (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {table.getHeaderGroups().map((hg) => (
                    <tr key={hg.id}>
                      {hg.headers.map((header) => (
                        <th key={header.id} className="px-4 py-3 whitespace-nowrap">
                          {header.isPlaceholder
                            ? null
                            : flexRender(header.column.columnDef.header, header.getContext())}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-border text-sm">
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-4 py-3">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <span>
                Showing page {page} of {totalPages} ({total} transactions)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1 hover:bg-accent disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1 hover:bg-accent disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Create Transaction Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-semibold">Ingest Manual Transaction</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Idempotency Key</label>
                  <input
                    required
                    value={form.idempotency_key}
                    onChange={(e) => setForm({ ...form, idempotency_key: e.target.value })}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Amount (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Location City</label>
                  <input
                    required
                    value={form.location_city}
                    onChange={(e) => setForm({ ...form, location_city: e.target.value })}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Location Country</label>
                  <input
                    required
                    value={form.location_country}
                    onChange={(e) => setForm({ ...form, location_country: e.target.value })}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Counterparty Name</label>
                  <input
                    value={form.counterparty_name}
                    onChange={(e) => setForm({ ...form, counterparty_name: e.target.value })}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Counterparty Account</label>
                  <input
                    value={form.counterparty_account}
                    onChange={(e) => setForm({ ...form, counterparty_account: e.target.value })}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Counterparty Country</label>
                  <input
                    value={form.counterparty_country}
                    onChange={(e) => setForm({ ...form, counterparty_country: e.target.value })}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Device Fingerprint</label>
                  <input
                    value={form.device_fingerprint}
                    onChange={(e) => setForm({ ...form, device_fingerprint: e.target.value })}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                >
                  {creating ? "Evaluating..." : "Ingest & Score"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Upload Modal */}
      {showCsv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-semibold">Bulk CSV Transaction Import</h2>
              <button type="button" onClick={() => setShowCsv(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Required columns: <code className="font-mono text-foreground">amount, currency</code>.
              Optional: <code className="font-mono">idempotency_key, customer_external_id, counterparty_account, counterparty_country, location_city, location_country, status</code>.
            </p>
            <form onSubmit={handleCsvUpload} className="space-y-4">
              <input
                type="file"
                accept=".csv"
                onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground"
              />
              {csvResult && (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1">
                  <p>Imported: <strong>{csvResult.imported}</strong></p>
                  <p>Duplicates Skipped: <strong>{csvResult.duplicates_skipped}</strong></p>
                  <p>Alerts Triggered: <strong>{csvResult.alerts_triggered}</strong></p>
                  {csvResult.errors.length > 0 && (
                    <p className="text-rose-500">Validation Errors: {csvResult.errors.length}</p>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCsv(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-accent"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={creating || !csvFile}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                >
                  {creating ? "Uploading..." : "Upload & Monitor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
