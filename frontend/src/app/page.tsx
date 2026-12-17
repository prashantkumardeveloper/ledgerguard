import React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileText,
  FolderKanban,
  Lock,
  Network,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { siteConfig } from "@/config/site";

const CAPABILITIES = [
  {
    icon: Zap,
    title: "Real-Time Transaction Pipeline",
    description:
      "Idempotent ingestion, rolling velocity windows, rule evaluation, and live SSE alert streaming with Redis Streams and local fallback.",
  },
  {
    icon: Cpu,
    title: "Explainable AI Risk Scoring",
    description:
      "LightGBM + SHAP feature attribution scoring transactions 0–100 with transparent reason codes and configurable review-budget recall analysis.",
  },
  {
    icon: Network,
    title: "Entity Relationship Intelligence",
    description:
      "NetworkX connected-component analysis and interactive React Flow graphs revealing shared devices, mule networks, and hidden beneficiary rings.",
  },
  {
    icon: ShieldCheck,
    title: "Maker-Checker Rule Engine",
    description:
      "8 live AML rules with version history, synthetic backtesting, and dual-control approval workflows before threshold changes take effect.",
  },
  {
    icon: FolderKanban,
    title: "Case Management Workbench",
    description:
      "Group linked alerts into structured investigations with SLA countdowns, analyst notes, evidence logs, dispositions, and escalation tracking.",
  },
  {
    icon: FileText,
    title: "Fact-Grounded Evidence Packs",
    description:
      "One-click downloadable PDF compliance packs and strictly grounded AI-assisted draft narratives requiring analyst review.",
  },
];

const PIPELINE_STEPS = [
  "Transaction Received",
  "Schema & Idempotency Check",
  "Window Feature Update",
  "Rule Evaluation",
  "AI + SHAP Scoring",
  "Alert Prioritization",
  "Entity Graph Linking",
  "Case Creation & SLA",
  "Live Dashboard Sync",
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <Logo />
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-muted-foreground">
            <a href="#capabilities" className="hover:text-foreground transition-colors">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-foreground transition-colors">
              How It Works
            </a>
            <a href="#intelligence" className="hover:text-foreground transition-colors">
              AI & Graph
            </a>
            <Link href="/about" className="hover:text-foreground transition-colors">
              About
            </Link>
            <Link href="/contact" className="hover:text-foreground transition-colors">
              Contact & Support
            </Link>
          </nav>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/login"
              className="rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-medium hover:bg-accent transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              Launch Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-border bg-gradient-to-b from-slate-950/5 via-background to-background dark:from-slate-900/60">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:py-24 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                <Activity className="h-3.5 w-3.5" />
                Enterprise AML & Fraud Surveillance Platform
              </div>
              <h1 className="text-4xl font-bold tracking-tight sm:text-5xl lg:text-[3.25rem] leading-[1.1]">
                {siteConfig.tagline}
              </h1>
              <p className="max-w-2xl text-base sm:text-lg text-muted-foreground leading-relaxed">
                {siteConfig.description} Built for fintech teams, payment providers, NBFCs, and
                cooperative banks seeking precision alert prioritization and audit-ready investigations.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors"
                >
                  Open Demo Console
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-5 py-2.5 text-sm font-semibold hover:bg-accent transition-colors"
                >
                  Contact Support
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-border/70 max-w-xl">
                <div>
                  <p className="text-xl font-bold tabular-nums">0–100</p>
                  <p className="text-xs text-muted-foreground">SHAP Risk Scoring</p>
                </div>
                <div>
                  <p className="text-xl font-bold tabular-nums">8 Rules</p>
                  <p className="text-xs text-muted-foreground">Maker-Checker Ready</p>
                </div>
                <div>
                  <p className="text-xl font-bold tabular-nums">PDF + AI</p>
                  <p className="text-xs text-muted-foreground">Evidence Packs</p>
                </div>
              </div>
            </div>

            {/* Custom SVG Enterprise Telemetry Diagram */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-border bg-card p-5 shadow-lg">
                <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Live AML Decision Engine
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-500">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Pipeline Active
                  </span>
                </div>
                <svg viewBox="0 0 420 280" className="w-full h-auto" role="img" aria-label="LedgerGuard risk scoring and graph intelligence preview">
                  <rect x="10" y="14" width="120" height="54" rx="8" className="fill-muted stroke-border" strokeWidth="1.2" />
                  <text x="24" y="37" className="fill-foreground text-[11px] font-semibold">Incoming Txn</text>
                  <text x="24" y="54" className="fill-muted-foreground text-[10px]">$9,850 • Wire</text>

                  <path d="M130 41 L165 41" stroke="#38BDF8" strokeWidth="2" strokeDasharray="4 2" />

                  <rect x="165" y="14" width="125" height="54" rx="8" className="fill-muted stroke-border" strokeWidth="1.2" />
                  <text x="178" y="37" className="fill-foreground text-[11px] font-semibold">Rule + LightGBM</text>
                  <text x="178" y="54" className="fill-amber-500 text-[10px] font-semibold">Score: 86.4 Critical</text>

                  <path d="M290 41 L322 41" stroke="#F43F5E" strokeWidth="2" />

                  <rect x="322" y="14" width="88" height="54" rx="8" fill="rgba(244,63,94,0.12)" stroke="#F43F5E" strokeWidth="1.2" />
                  <text x="334" y="37" fill="#F43F5E" className="text-[11px] font-semibold">Case Opened</text>
                  <text x="334" y="54" className="fill-muted-foreground text-[10px]">4h SLA</text>

                  {/* Graph nodes */}
                  <line x1="80" y1="145" x2="210" y2="145" stroke="#38BDF8" strokeWidth="1.8" />
                  <line x1="210" y1="145" x2="340" y2="115" stroke="#F43F5E" strokeWidth="2" />
                  <line x1="210" y1="145" x2="340" y2="180" stroke="#F59E0B" strokeWidth="1.8" />
                  <line x1="80" y1="215" x2="210" y2="145" stroke="#F43F5E" strokeWidth="2" />

                  <circle cx="80" cy="145" r="24" fill="#0F172A" stroke="#38BDF8" strokeWidth="2" />
                  <text x="80" y="149" textAnchor="middle" fill="#F8FAFC" className="text-[10px] font-semibold">Cust A</text>

                  <circle cx="80" cy="215" r="24" fill="#0F172A" stroke="#F43F5E" strokeWidth="2" />
                  <text x="80" y="219" textAnchor="middle" fill="#F8FAFC" className="text-[10px] font-semibold">Cust B</text>

                  <circle cx="210" cy="145" r="28" fill="#1E293B" stroke="#F59E0B" strokeWidth="2" />
                  <text x="210" y="143" textAnchor="middle" fill="#F8FAFC" className="text-[10px] font-semibold">Shared</text>
                  <text x="210" y="156" textAnchor="middle" fill="#F59E0B" className="text-[9px]">Device X</text>

                  <circle cx="340" cy="115" r="24" fill="#0F172A" stroke="#F43F5E" strokeWidth="2" />
                  <text x="340" y="119" textAnchor="middle" fill="#F8FAFC" className="text-[10px] font-semibold">Mule CP</text>

                  <circle cx="340" cy="180" r="22" fill="#0F172A" stroke="#10B981" strokeWidth="2" />
                  <text x="340" y="184" textAnchor="middle" fill="#F8FAFC" className="text-[10px] font-semibold">Acct 2</text>

                  <rect x="10" y="246" width="400" height="24" rx="6" className="fill-muted" />
                  <text x="22" y="262" className="fill-muted-foreground text-[10px]">
                    SHAP Top Reason: RC_SHARED_DEVICE_RING (+0.34) • RC_STRUCTURING_BAND (+0.29)
                  </text>
                </svg>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities */}
        <section id="capabilities" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Built for High-Throughput Financial Compliance
            </h2>
            <p className="mt-2 text-muted-foreground">
              Every module in LedgerGuard connects to a live backend database, rule engine, and ML
              scoring pipeline—no static mock dashboards.
            </p>
          </div>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  className="rounded-xl border border-border bg-card p-6 transition-colors hover:border-primary/40"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary mb-4">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-semibold">{cap.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                    {cap.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Workflow */}
        <section id="workflow" className="border-y border-border bg-muted/30">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
            <div className="max-w-2xl mb-10">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                End-to-End Event-Driven Monitoring Workflow
              </h2>
              <p className="mt-2 text-muted-foreground">
                Transactions flow sequentially through validation, feature extraction, rules, ML
                scoring, graph linking, and automated case management.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-9">
              {PIPELINE_STEPS.map((step, i) => (
                <div
                  key={step}
                  className="rounded-xl border border-border bg-card p-3.5 flex flex-col justify-between"
                >
                  <span className="text-[11px] font-mono font-semibold text-primary">
                    0{i + 1}
                  </span>
                  <p className="mt-2 text-xs font-medium leading-snug">{step}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* AI & Graph + Benefits */}
        <section id="intelligence" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-7 space-y-4">
              <h3 className="text-xl font-bold">Explainable Risk Scoring & Capacity Planning</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Compliance teams operate under strict analyst bandwidth. LedgerGuard evaluates
                precision, recall, ROC-AUC, and recall-at-review-budget on synthetic AML benchmarks
                so supervisors can tune review capacity transparently.
              </p>
              <ul className="space-y-2 text-sm">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>LightGBM gradient boosting with SHAP TreeExplainer</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Transparent rule-weighted fallback scoring engine</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Role-based access control for Admin, Supervisor, and Analyst</span>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-border bg-card p-7 space-y-4">
              <h3 className="text-xl font-bold">Enterprise Stack & Deployment Readiness</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Decoupled Next.js App Router frontend and FastAPI backend engineered for Vercel +
                managed PostgreSQL/Redis hosting without architectural rewrites.
              </p>
              <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                <div className="rounded-lg border border-border bg-muted/40 p-3">
                  Frontend: Next.js, TypeScript, Tailwind, Recharts, React Flow
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-3">
                  Backend: FastAPI, SQLAlchemy 2, Alembic, Pydantic, PyJWT
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-3">
                  Data & Cache: PostgreSQL 16, Redis 7 Streams, SSE
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-3">
                  AI & Graph: LightGBM, Scikit-learn, SHAP, NetworkX, ReportLab
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
                <Lock className="h-3.5 w-3.5 text-primary" />
                <span>All seeded entities and transactions are 100% synthetic demonstration data.</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-card/50">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <Logo />
            <p className="text-xs text-muted-foreground">
              {siteConfig.designedByText} • {siteConfig.tagline}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-muted-foreground">
            <Link href="/about" className="hover:text-foreground">
              About
            </Link>
            <Link href="/contact" className="hover:text-foreground">
              Contact & Support
            </Link>
            <a href={`mailto:${siteConfig.developerEmail}`} className="hover:text-foreground">
              {siteConfig.developerEmail}
            </a>
            <a href={`tel:${siteConfig.developerPhone.replace(/\s+/g, "")}`} className="hover:text-foreground">
              {siteConfig.developerPhone}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
