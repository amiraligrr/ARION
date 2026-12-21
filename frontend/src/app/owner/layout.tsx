import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "ARION Owner Console", template: "%s · ARION Owner" },
  robots: { index: false, follow: false, nocache: true },
};

export default function OwnerLayout({ children }: { children: ReactNode }) {
  return children;
}
