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
    "ARION — one ARION account for every Amiraligrr app. Login with ARION (OAuth 2.0 / OIDC), connected apps, achievements, points, support and the private ecosystem control center.",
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
  const prePaint = `(function(){try{var t=localStorage.getItem('arion_theme')||'dark';var dark=t==='dark'||(t==='system'&&(!window.matchMedia||window.matchMedia('(prefers-color-scheme: dark)').matches));document.documentElement.dataset.theme=dark?'dark':'light';var l=localStorage.getItem('arion_lang');if(l==='en'||l==='fa'){document.documentElement.lang=l;document.documentElement.dir=l==='fa'?'rtl':'ltr';}}catch(e){}})();`;
  return (
    <html lang="fa" dir="rtl" data-theme="dark" data-arion-ds="1.0" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: prePaint }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
