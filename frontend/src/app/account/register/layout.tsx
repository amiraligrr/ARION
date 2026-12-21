import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Create your ARION account",
  description: "Create one ARION account with your phone number and use it across every application covered by ARION.",
  alternates: { canonical: "/account/register/" },
};

export default function AccountRegisterLayout({ children }: { children: ReactNode }) {
  return children;
}
