import type { Metadata } from "next";
import { LandingPage } from "@/components/public/LandingPage";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://arion.amiraligrr.ir").replace(/\/$/, "");

export const metadata: Metadata = {
  title: "ARION — One account for every app covered by ARION",
  description:
    "ARION is the shared account, progress and support layer for applications covered by ARION. Sign in once, see your connected apps, follow achievements and get support in one place.",
  keywords: [
    "ARION",
    "ARION account",
    "ARION ecosystem",
    "applications covered by ARION",
    "ورود با ARION",
    "حساب کاربری ARION",
    "اپلیکیشن‌های تحت پوشش ARION",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "fa_IR",
    alternateLocale: ["en_US"],
    url: `${siteUrl}/`,
    siteName: "ARION",
    title: "ARION — One account for every app covered by ARION",
    description:
      "One ARION account for the applications covered by ARION: connected apps, achievements, points and central support.",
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
      "Shared account, connected apps, achievements and support for applications covered by ARION.",
    images: ["/brand/arion-og.jpg"],
  },
};

export default function Page() {
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: "ARION",
        url: `${siteUrl}/`,
        logo: `${siteUrl}/brand/arion-logo-512.png`,
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: `${siteUrl}/`,
        name: "ARION",
        inLanguage: ["fa-IR", "en-US"],
        description:
          "ARION is the shared account, progress and support layer for applications covered by ARION.",
        publisher: { "@id": `${siteUrl}/#organization` },
      },
      {
        "@type": "SoftwareApplication",
        name: "ARION",
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Android, Web",
        url: `${siteUrl}/`,
        description:
          "One ARION account for applications covered by ARION: connected apps, achievements, points, support and privacy controls.",
      },
    ],
  };
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <LandingPage />
    </>
  );
}
