import React from "react";
import { AlertTriangle, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

const RISK_STYLES: Record<string, string> = {
  Critical: "border-rose-500/30 bg-rose-500/10 text-rose-500 dark:text-rose-400",
  High: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  Medium: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400",
  Low: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
};

const STATUS_STYLES: Record<string, string> = {
  Open: "border-sky-500/30 bg-sky-500/10 text-sky-500",
  "Under Review": "border-amber-500/30 bg-amber-500/10 text-amber-500",
  "In Review": "border-amber-500/30 bg-amber-500/10 text-amber-500",
  Escalated: "border-rose-500/30 bg-rose-500/10 text-rose-500",
  "Suspicious Activity": "border-rose-500/30 bg-rose-500/10 text-rose-500",
  Suspicious: "border-rose-500/30 bg-rose-500/10 text-rose-500",
  "False Positive": "border-slate-500/30 bg-slate-500/10 text-slate-400",
  Closed: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
  Active: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
  Disabled: "border-slate-500/30 bg-slate-500/10 text-slate-400",
  Completed: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
  Failed: "border-rose-500/30 bg-rose-500/10 text-rose-500",
  Pending: "border-amber-500/30 bg-amber-500/10 text-amber-500",
};

export function RiskBadge({ category, score }: { category: string; score?: number }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums",
        RISK_STYLES[category] || "border-border bg-muted text-muted-foreground"
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {category}
      {score !== undefined ? ` • ${score.toFixed(0)}` : ""}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium",
        STATUS_STYLES[status] || "border-border bg-muted text-muted-foreground"
      )}
    >
      {status}
    </span>
  );
}

export function LoadingCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-28 animate-pulse rounded-xl border border-border bg-card p-5"
        >
          <div className="h-3 w-24 rounded bg-muted" />
          <div className="mt-4 h-7 w-20 rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Inbox className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-500 dark:text-rose-400">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md border border-rose-500/30 px-2.5 py-1 text-xs font-medium hover:bg-rose-500/20"
        >
          Retry
        </button>
      )}
    </div>
  );
}
