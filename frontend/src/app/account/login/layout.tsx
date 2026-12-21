import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Sign in to your ARION account",
  description: "Sign in with your phone number and password to access your ARION account, connected apps, achievements and support.",
  alternates: { canonical: "/account/login/" },
};

export default function AccountLoginLayout({ children }: { children: ReactNode }) {
  return children;
}
