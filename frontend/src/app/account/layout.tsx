import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "ARION Account", template: "%s · ARION" },
  description:
    "Sign in or create your ARION account to use every application covered by ARION with one login, connected apps, achievements and support.",
};

export default function AccountLayout({ children }: { children: ReactNode }) {
  return children;
}
