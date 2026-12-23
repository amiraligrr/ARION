"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { ArionLogo } from "@/components/brand/Logo";
import { PrefsToggles } from "@/components/public/Prefs";

export function AccountShell({
  title,
  subtitle,
  children,
  backHref = "/",
  backLabel,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  backHref?: string;
  backLabel?: string;
  wide?: boolean;
}) {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);

  return (
    <div className="user-skin account-shell relative flex min-h-screen flex-col overflow-hidden">
      <div className="app-bg" />
      <div className="hero-orb start-[8%] top-[6%] h-64 w-64 bg-violet-400/20" />
      <div className="hero-orb end-[6%] bottom-[4%] h-64 w-64 bg-sky-300/20" />

      <header className="relative z-10 w-full">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
          <Link href={backHref} className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-muted transition hover:text-fg">
            <ArrowLeft size={14} className="rtl:rotate-180" />
            {backLabel ?? tx("Back to ARION", "بازگشت به ARION")}
          </Link>
          <PrefsToggles compact />
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-8 pt-1 sm:px-6 sm:pb-12">
        <div className={`w-full ${wide ? "max-w-2xl" : "max-w-[440px]"}`}>
          <Link href="/" className="mx-auto mb-5 flex w-fit justify-center sm:mb-6">
            <ArionLogo
              size={34}
              className="gap-2.5"
              subtitle={tx("ARION Account", "حساب کاربری ARION")}
            />
          </Link>

          <div className="account-shell-card ds-glass-strong relative overflow-hidden p-5 sm:p-7">
            <h1 className="text-center text-[1.32rem] font-bold tracking-tight text-fg sm:text-[1.45rem]">{title}</h1>
            {subtitle ? <p className="mx-auto mt-1.5 max-w-md text-center text-[0.76rem] leading-6 text-muted sm:text-[0.82rem]">{subtitle}</p> : null}
            <div className="mt-5 sm:mt-6">{children}</div>
          </div>

          <div className="mt-5 flex flex-col items-center gap-1 text-center text-[0.64rem] font-medium tracking-wide text-faint" dir="ltr">
            <span>Powered by ARION</span>
            <span>ARION (Amiraligrr Resource &amp; Intelligence Operations Network)</span>
          </div>
        </div>
      </main>
    </div>
  );
}
