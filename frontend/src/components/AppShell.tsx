"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertOctagon,
  BarChart3,
  BookOpenCheck,
  Clock,
  Cpu,
  FileSearch,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  PlaySquare,
  Settings,
  ShieldCheck,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { siteConfig } from "@/config/site";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: Array<"Admin" | "Supervisor" | "Analyst">;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Operations",
    items: [
      { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
      { label: "Transactions", href: "/transactions", icon: Activity },
      { label: "Smart Alerts", href: "/alerts", icon: AlertOctagon },
      { label: "Cases", href: "/cases", icon: FolderKanban },
      { label: "Entity Graph", href: "/entity-graph", icon: Network },
    ],
  },
  {
    title: "Intelligence & Controls",
    items: [
      { label: "Rules Engine", href: "/rules", icon: ShieldCheck },
      { label: "Transaction Simulator", href: "/simulator", icon: PlaySquare },
      { label: "Analytics", href: "/analytics", icon: BarChart3 },
      { label: "Model Performance", href: "/models", icon: Cpu },
    ],
  },
  {
    title: "Governance",
    items: [
      { label: "SLA & Workload", href: "/sla", icon: Clock },
      { label: "Audit Trail", href: "/audit", icon: FileSearch, roles: ["Admin", "Supervisor"] },
      { label: "User Management", href: "/users", icon: Users, roles: ["Admin", "Supervisor"] },
      { label: "Settings", href: "/settings", icon: Settings, roles: ["Admin", "Supervisor"] },
      { label: "Profile", href: "/profile", icon: UserCircle },
    ],
  },
];

export function AppShell({
  children,
  title,
  subtitle,
  actions,
}: {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout, sseConnected } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <Logo />
          <p className="text-xs text-muted-foreground">Verifying compliance session...</p>
        </div>
      </div>
    );
  }

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border px-5">
        <Link href="/dashboard" onClick={() => setMobileOpen(false)}>
          <Logo />
        </Link>
        <button
          type="button"
          className="lg:hidden rounded-md p-1.5 text-muted-foreground hover:bg-accent"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.roles || item.roles.includes(user.role_name)
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.title}>
              <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                {group.title}
              </p>
              <nav className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-primary/12 text-primary border border-primary/20"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>
          );
        })}
      </div>

      <div className="border-t border-border p-4 space-y-3">
        <div className="rounded-lg border border-border bg-muted/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">{user.full_name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            </div>
            <span className="shrink-0 rounded bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
              {user.role_name}
            </span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
        <div className="text-[11px] text-muted-foreground flex items-center justify-between">
          <Link href="/about" className="hover:text-foreground">
            About
          </Link>
          <Link href="/contact" className="hover:text-foreground">
            Support
          </Link>
          <span>v{siteConfig.version}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-card/80 backdrop-blur-sm z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-card border-r border-border z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-border bg-background/90 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="lg:hidden rounded-md border border-border p-2 text-muted-foreground hover:bg-accent"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base sm:text-lg font-semibold tracking-tight text-foreground">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden sm:block truncate text-xs text-muted-foreground">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className={cn(
                "hidden md:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                sseConnected
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                  : "border-border bg-muted text-muted-foreground"
              )}
              title={sseConnected ? "Real-time SSE stream active" : "Polling/reconnecting"}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  sseConnected ? "bg-emerald-500 animate-pulse" : "bg-muted-foreground"
                )}
              />
              {sseConnected ? "Live Stream" : "Sync Ready"}
            </div>
            {actions}
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        <footer className="border-t border-border bg-card/40 px-4 py-4 sm:px-6 text-xs text-muted-foreground">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpenCheck className="h-3.5 w-3.5 text-primary" />
              <span>
                {siteConfig.appName} — Synthetic AML Demonstration Environment. {siteConfig.designedByText}.
              </span>
            </div>
            <div className="flex items-center gap-4">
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
    </div>
  );
}
