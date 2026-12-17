export interface SiteConfig {
  appName: string;
  tagline: string;
  description: string;
  version: string;
  developerName: string;
  developerEmail: string;
  developerPhone: string;
  designedByText: string;
  supportInfo: {
    responseTime: string;
    availability: string;
    location: string;
  };
  socialLinks: {
    github: string;
    linkedin?: string;
  };
}

export const siteConfig: SiteConfig = {
  appName: process.env.NEXT_PUBLIC_APP_NAME || "LedgerGuard",
  tagline:
    process.env.NEXT_PUBLIC_APP_TAGLINE ||
    "Smarter Transaction Monitoring. Faster Financial Investigations.",
  description:
    "Enterprise AML & fraud transaction monitoring platform featuring explainable AI risk scoring, NetworkX entity relationship intelligence, maker-checker compliance rules, and evidence-backed case investigations.",
  version: "1.0.0",
  developerName: "Prashant Kumar",
  developerEmail: "developer.prashant.kumar@gmail.com",
  developerPhone: "+91 8102985206",
  designedByText: "Designed & Developed by Prashant Kumar",
  supportInfo: {
    responseTime: "Within 24 business hours",
    availability: "Monday – Saturday, 09:30 – 19:00 IST",
    location: "India",
  },
  socialLinks: {
    github: "https://github.com/prashantkumardeveloper/ledgerguard",
  },
};
