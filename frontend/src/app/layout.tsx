import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/vazirmatn";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: {
    default: "ARION — Amiraligrr Resource & Infrastructure Operations Network",
    template: "%s · ARION",
  },
  description:
    "ARION — private infrastructure and control center for the Amiraligrr Android ecosystem. Analytics, dynamic data, remote config, internal ads and the official Android SDK.",
  applicationName: "ARION",
  icons: { icon: "/icon.png", apple: "/icon.png" },
  other: {
    "arion-branding": "Powered by ARION (Amiraligrr Resource & Infrastructure Operations Network) — founded by Amiraligrr , for everyone , everywhere",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#060917",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl" data-theme="dark" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
