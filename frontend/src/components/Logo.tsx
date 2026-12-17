import React from "react";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

interface LogoProps {
  compact?: boolean;
  className?: string;
}

export function Logo({ compact = false, className }: LogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        fill="none"
        className="h-8 w-8 shrink-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="lg-shield-ui" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0F172A" />
            <stop offset="100%" stopColor="#1E3A8A" />
          </linearGradient>
        </defs>
        <path
          d="M32 4L10 13.5V30.5C10 44.5 19.4 56.2 32 60C44.6 56.2 54 44.5 54 30.5V13.5L32 4Z"
          fill="url(#lg-shield-ui)"
          stroke="#38BDF8"
          strokeWidth="2.2"
        />
        <rect x="21" y="21" width="22" height="4" rx="2" fill="#F8FAFC" />
        <rect x="21" y="29" width="14" height="4" rx="2" fill="#38BDF8" />
        <rect x="21" y="37" width="18" height="4" rx="2" fill="#94A3B8" />
        <circle cx="42" cy="31" r="4" fill="#10B981" stroke="#0F172A" strokeWidth="1.5" />
      </svg>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-base font-semibold tracking-tight text-foreground">
            {siteConfig.appName}
          </span>
          <span className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
            AML Intelligence
          </span>
        </div>
      )}
    </div>
  );
}
