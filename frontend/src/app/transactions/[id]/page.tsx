"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Cpu, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, RiskBadge, StatusBadge } from "@/components/RiskBadge";
import { api } from "@/lib/api";
import { formatCurrency, formatDateTime } from "@/lib/utils";

interface TxnDetail {
  id: number;
  transaction_ref: string;
  idempotency_key: string;
  amount: number;
  currency: string;
  txn_type: string;
  channel: string;
  location_city: string;
  location_country: string;
  status: string;
  risk_score: number;
  risk_category: string;
  pattern_label: string | null;
  occurred_at: string;
  customer?: {
    id: number;
    external_id: string;
    full_name: string;
    email: string;
    country: string;
    risk_tier: string;
    kyc_status: string;
    account_age_days: number;
  };
  account?: {
    account_number: string;
    account_type: string;
    balance: number;
    currency: string;
  };
  counterparty?: {
    name: string;
    account_number: string;
    bank_name: string;
    country: string;
    risk_rating: string;
    is_new: boolean;
  };
  device?: {
    device_fingerprint: string;
    device_type: string;
    os: string;
    ip_address: string;
    location: string;
  };
  explainability: {
    model_version: string;
    shap_factors: Array<{
      feature: string;
      label: string;
      value: number;
      shap_value: number;
      direction: string;
    }>;
    reason_codes: Array<{ code: string; feature: string; summary: string }>;
  };
  alerts: Array<{
    id: number;
    alert_ref: string;
    title: string;
    risk_score: number;
    risk_category: string;
    status: string;
  }>;
}

export default function TransactionDetailPage() {
  const params = useParams();
  const id = params?.id as string;
  const [txn, setTxn] = useState<TxnDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<TxnDetail>(`/transactions/${id}`)
      .then(setTxn)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load transaction"));
  }, [id]);

  return (
    <AppShell
      title={txn ? `Transaction ${txn.transaction_ref}` : "Transaction Detail"}
      subtitle="Full telemetry, entity metadata, and SHAP risk explainability"
    >
      <div className="space-y-6">
        <Link
          href="/transactions"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Transactions
        </Link>

        {error && <ErrorBanner message={error} />}

        {!txn ? (
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
        ) : (
          <>
            <div className="rounded-xl border border-border bg-card p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-muted-foreground">{txn.idempotency_key}</p>
                <h2 className="mt-1 text-2xl font-bold tabular-nums">
                  {formatCurrency(txn.amount, txn.currency)}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {txn.txn_type} via {txn.channel} • {txn.location_city}, {txn.location_country} •{" "}
                  {formatDateTime(txn.occurred_at)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={txn.status} />
                <RiskBadge category={txn.risk_category} score={txn.risk_score} />
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              <div className="rounded-xl border border-border bg-card p-5 space-y-2 text-xs">
                <h3 className="text-sm font-semibold">Customer & Account</h3>
                <p className="font-medium text-foreground">{txn.customer?.full_name}</p>
                <p className="font-mono text-muted-foreground">{txn.customer?.external_id}</p>
                <p className="text-muted-foreground">
                  Domicile: {txn.customer?.country} • KYC: {txn.customer?.kyc_status}
                </p>
                <p className="text-muted-foreground">
                  Tenure: {txn.customer?.account_age_days} days • Tier: {txn.customer?.risk_tier}
                </p>
                {txn.account && (
                  <p className="pt-2 border-t border-border font-mono">
                    {txn.account.account_number} ({txn.account.account_type})
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-border bg-card p-5 space-y-2 text-xs">
                <h3 className="text-sm font-semibold">Counterparty / Beneficiary</h3>
                {txn.counterparty ? (
                  <>
                    <p className="font-medium text-foreground">{txn.counterparty.name}</p>
                    <p className="font-mono text-muted-foreground">{txn.counterparty.account_number}</p>
                    <p className="text-muted-foreground">
                      {txn.counterparty.bank_name} • {txn.counterparty.country}
                    </p>
                    <p className="text-muted-foreground">
                      Risk Rating: <strong>{txn.counterparty.risk_rating}</strong> •{" "}
                      {txn.counterparty.is_new ? "Newly Added" : "Established"}
                    </p>
                  </>
                ) : (
                  <p className="text-muted-foreground">No external counterparty</p>
                )}
              </div>

              <div className="rounded-xl border border-border bg-card p-5 space-y-2 text-xs">
                <h3 className="text-sm font-semibold">Device & Network Telemetry</h3>
                {txn.device ? (
                  <>
                    <p className="font-mono font-medium text-foreground">
                      {txn.device.device_fingerprint}
                    </p>
                    <p className="text-muted-foreground">
                      {txn.device.device_type} • {txn.device.os}
                    </p>
                    <p className="font-mono text-muted-foreground">IP: {txn.device.ip_address}</p>
                    <p className="text-muted-foreground">Origin: {txn.device.location}</p>
                  </>
                ) : (
                  <p className="text-muted-foreground">No device fingerprint recorded</p>
                )}
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7 rounded-xl border border-border bg-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Cpu className="h-4 w-4 text-primary" />
                    SHAP Feature Contributions ({txn.explainability.model_version})
                  </h3>
                </div>
                <div className="space-y-3">
                  {txn.explainability.shap_factors.map((f) => {
                    const pct = Math.min(100, Math.abs(f.shap_value) * 140);
                    const inc = f.direction === "increases_risk";
                    return (
                      <div key={f.feature} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">{f.label}</span>
                          <span className="font-mono text-muted-foreground">
                            val={f.value} | SHAP {f.shap_value >= 0 ? "+" : ""}
                            {f.shap_value.toFixed(3)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full rounded-full ${inc ? "bg-rose-500" : "bg-emerald-500"}`}
                            style={{ width: `${Math.max(6, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-border bg-card p-5 space-y-4">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-500" />
                  Explainable Reason Codes & Alerts
                </h3>
                <ul className="space-y-2 text-xs">
                  {txn.explainability.reason_codes.map((rc) => (
                    <li key={rc.code} className="rounded-lg border border-border bg-muted/40 p-2.5">
                      <span className="font-mono font-semibold text-primary">{rc.code}</span>
                      <p className="mt-0.5 text-muted-foreground">{rc.summary}</p>
                    </li>
                  ))}
                </ul>

                {txn.alerts.length > 0 && (
                  <div className="pt-2 border-t border-border space-y-2">
                    <p className="text-xs font-semibold">Linked Alerts</p>
                    {txn.alerts.map((al) => (
                      <Link
                        key={al.id}
                        href={`/alerts/${al.id}`}
                        className="flex items-center justify-between rounded-lg border border-border p-2.5 text-xs hover:bg-accent"
                      >
                        <span className="font-mono font-semibold text-primary">{al.alert_ref}</span>
                        <StatusBadge status={al.status} />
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
