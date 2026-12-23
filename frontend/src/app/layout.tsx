import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/vazirmatn";
import "./globals.css";
import { Providers } from "@/components/providers";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://arion.amiraligrr.ir").replace(/\/$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "ARION — One account for every app covered by ARION",
    template: "%s · ARION",
  },
  description:
    "ARION (Amiraligrr Resource & Intelligence Operations Network) is the shared account, progress and support layer for applications covered by ARION: one account, connected apps, achievements, points, privacy controls and central support.",
  keywords: [
    "ARION",
    "Amiraligrr Resource & Intelligence Operations Network",
    "ARION account",
    "ARION apps",
    "applications covered by ARION",
    "Login with ARION",
    "حساب ARION",
    "ورود با ARION",
    "اپلیکیشن‌های تحت پوشش ARION",
  ],
  applicationName: "ARION",
  category: "technology",
  icons: { icon: "/icon.png", apple: "/icon.png" },
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    locale: "fa_IR",
    alternateLocale: ["en_US"],
    url: siteUrl,
    siteName: "ARION",
    title: "ARION — One account for every app covered by ARION",
    description:
      "One ARION account for connected apps, achievements, points, support and privacy controls across the applications covered by ARION.",
    images: [
      {
        url: "/brand/arion-og.jpg",
        width: 1200,
        height: 675,
        alt: "ARION — applications covered by ARION",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ARION — One account for every app covered by ARION",
    description:
      "One account, connected apps, achievements, points and support for the applications covered by ARION.",
    images: ["/brand/arion-og.jpg"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  other: {
    "arion-branding": "Powered by ARION",
    "arion-full-name": "ARION (Amiraligrr Resource & Intelligence Operations Network)",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#090b14",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const prePaint = `(function(){try{var t=localStorage.getItem('arion_theme')||'dark';var dark=t==='dark'||(t==='system'&&(!window.matchMedia||window.matchMedia('(prefers-color-scheme: dark)').matches));document.documentElement.dataset.theme=dark?'dark':'light';var l=localStorage.getItem('arion_lang');if(l==='en'||l==='fa'){document.documentElement.lang=l;document.documentElement.dir=l==='fa'?'rtl':'ltr';}}catch(e){}})();`;
  return (
    <html lang="fa" dir="rtl" data-theme="dark" data-arion-ds="1.2" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: prePaint }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
