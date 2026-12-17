import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Logo } from "@/components/Logo";
import { EmptyState, ErrorBanner, RiskBadge, StatusBadge } from "@/components/RiskBadge";
import { siteConfig } from "@/config/site";

describe("LedgerGuard Branding & UI Components", () => {
  it("exposes centralized developer branding configuration", () => {
    expect(siteConfig.appName).toBe("LedgerGuard");
    expect(siteConfig.developerName).toBe("Prashant Kumar");
    expect(siteConfig.developerEmail).toBe("developer.prashant.kumar@gmail.com");
    expect(siteConfig.developerPhone).toBe("+91 8102985206");
  });

  it("renders the LedgerGuard Logo", () => {
    render(<Logo />);
    expect(screen.getByText("LedgerGuard")).toBeInTheDocument();
  });

  it("renders RiskBadge and StatusBadge accurately", () => {
    render(
      <div>
        <RiskBadge category="Critical" score={92.4} />
        <StatusBadge status="Escalated" />
      </div>
    );
    expect(screen.getByText(/Critical • 92/)).toBeInTheDocument();
    expect(screen.getByText("Escalated")).toBeInTheDocument();
  });

  it("renders EmptyState and ErrorBanner", () => {
    render(
      <div>
        <EmptyState title="No alerts" description="All clear" />
        <ErrorBanner message="Network timeout" />
      </div>
    );
    expect(screen.getByText("No alerts")).toBeInTheDocument();
    expect(screen.getByText("Network timeout")).toBeInTheDocument();
  });
});
