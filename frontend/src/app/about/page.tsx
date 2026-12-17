import React from "react";
import Link from "next/link";
import { ArrowLeft, Cpu, Network, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { siteConfig } from "@/config/site";

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="flex h-16 items-center justify-between border-b border-border px-4 sm:px-8">
        <Link href="/">
          <Logo />
        </Link>
        <div className="flex items-center gap-3">
          <Link href="/contact" className="text-sm text-muted-foreground hover:text-foreground">
            Contact & Support
          </Link>
          <Link
            href="/login"
            className="rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Sign In
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-10">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground mb-4"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
          <h1 className="text-3xl font-bold tracking-tight">About {siteConfig.appName}</h1>
          <p className="mt-3 text-base text-muted-foreground leading-relaxed">
            {siteConfig.description}
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-card p-5 space-y-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-semibold">Compliance Governance</h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Maker-checker rule approvals, immutable append-only audit trails, and SLA breach
              tracking tailored for AML compliance operations.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 space-y-2">
            <Cpu className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-semibold">Explainable ML Pipeline</h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              LightGBM gradient boosting paired with SHAP feature attribution and a transparent
              rule-weighted fallback trained strictly on synthetic AML benchmarks.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 space-y-2">
            <Network className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-semibold">Graph Intelligence</h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              NetworkX connected-component discovery surfaces mule rings, shared devices, and
              overlapping beneficiaries across synthetic accounts.
            </p>
          </div>
        </div>

        <section className="rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold">Developer & Project Ownership</h2>
          <p className="text-sm text-muted-foreground">{siteConfig.designedByText}</p>
          <div className="grid gap-3 sm:grid-cols-3 pt-2 text-sm">
            <div>
              <span className="block text-xs text-muted-foreground">Developer</span>
              <span className="font-medium">{siteConfig.developerName}</span>
            </div>
            <div>
              <span className="block text-xs text-muted-foreground">Support Email</span>
              <a
                href={`mailto:${siteConfig.developerEmail}`}
                className="font-medium text-primary hover:underline"
              >
                {siteConfig.developerEmail}
              </a>
            </div>
            <div>
              <span className="block text-xs text-muted-foreground">Mobile</span>
              <a
                href={`tel:${siteConfig.developerPhone.replace(/\s+/g, "")}`}
                className="font-medium text-primary hover:underline"
              >
                {siteConfig.developerPhone}
              </a>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
