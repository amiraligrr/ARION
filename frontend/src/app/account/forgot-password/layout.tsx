import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Reset your ARION password",
  description: "Recover access to your ARION account with a one-time verification code sent to your phone number.",
  robots: { index: false, follow: true },
};

export default function AccountForgotLayout({ children }: { children: ReactNode }) {
  return children;
}
