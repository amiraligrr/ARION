import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PortalShell } from "@/components/portal/PortalShell";

export const metadata: Metadata = {
  title: "ARION User Portal",
  description: "Your ARION account portal: connected apps, activity, achievements, points, leaderboard, support and privacy controls.",
  robots: { index: false, follow: false },
};

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <PortalShell>{children}</PortalShell>;
}
