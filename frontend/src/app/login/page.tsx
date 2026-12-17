"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, Shield } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { siteConfig } from "@/config/site";
import { useAuth } from "@/contexts/AuthContext";

const DEMO_ROLES = [
  {
    role: "Admin",
    email: "admin@ledgerguard.demo",
    password: "Admin@LG2026!",
    desc: "Full access: users, rules, ML models, audit logs, settings",
  },
  {
    role: "Supervisor",
    email: "supervisor@ledgerguard.demo",
    password: "Supervisor@LG2026!",
    desc: "Assign cases, approve rules, monitor SLA breaches & workload",
  },
  {
    role: "Analyst",
    email: "analyst@ledgerguard.demo",
    password: "Analyst@LG2026!",
    desc: "Investigate alerts & cases, add notes/evidence, escalate",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(email, password);
      toast.success("Signed in to LedgerGuard");
      router.push("/dashboard");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoFill = async (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setSubmitting(true);
    try {
      await login(demoEmail, demoPassword);
      toast.success(`Signed in as ${demoEmail}`);
      router.push("/dashboard");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Demo login failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="flex h-16 items-center justify-between border-b border-border px-4 sm:px-8">
        <Link href="/">
          <Logo />
        </Link>
        <div className="flex items-center gap-3">
          <Link href="/about" className="text-sm text-muted-foreground hover:text-foreground">
            About
          </Link>
          <Link href="/contact" className="text-sm text-muted-foreground hover:text-foreground">
            Support
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-4xl grid gap-6 lg:grid-cols-12 items-start">
          {/* Login Form */}
          <div className="lg:col-span-6 rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-sm">
            <div className="mb-6">
              <h1 className="text-2xl font-bold tracking-tight">Sign in to {siteConfig.appName}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Access AML surveillance, entity graphs, and compliance cases.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-muted-foreground mb-1.5">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@ledgerguard.demo"
                  className="w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Password
                  </label>
                  <Link href="/forgot-password" className="text-xs text-primary hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 transition-colors"
              >
                <KeyRound className="h-4 w-4" />
                {submitting ? "Signing in..." : "Sign In"}
              </button>
            </form>

            <p className="mt-6 text-center text-xs text-muted-foreground">
              Need an analyst account?{" "}
              <Link href="/register" className="font-medium text-primary hover:underline">
                Register here
              </Link>
            </p>
          </div>

          {/* Demo Access Card */}
          <div className="lg:col-span-6 rounded-2xl border border-border bg-card/70 p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Shield className="h-4 w-4 text-primary" />
              <span>Synthetic Demo Role Access</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Select a compliance role below to test role-based permissions against live synthetic
              transactions, alerts, and cases.
            </p>
            <div className="space-y-3">
              {DEMO_ROLES.map((item) => (
                <button
                  key={item.role}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoFill(item.email, item.password)}
                  className="w-full text-left rounded-xl border border-border bg-background p-4 hover:border-primary/50 hover:bg-accent/50 transition-colors group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-foreground">{item.role}</span>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-primary group-hover:translate-x-0.5 transition-transform">
                      One-Click Sign In
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-mono text-muted-foreground">{item.email}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{item.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
