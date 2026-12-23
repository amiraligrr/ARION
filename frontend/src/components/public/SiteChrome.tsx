"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LogIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/I18nProvider";
import { ArionLogo, ArionMark } from "@/components/brand/Logo";
import { PrefsToggles } from "./Prefs";

export function PublicHeader() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  return (
    <header className="public-topbar sticky top-0 z-40">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <Link href="/" className="shrink-0" aria-label="ARION home">
          <ArionLogo
            size={30}
            className="gap-2 sm:gap-2.5"
            subtitle={tx("One account", "یک حساب")}
            subtitleClassName="hidden sm:block"
          />
        </Link>

        <nav className="ms-4 hidden items-center gap-1 lg:flex" aria-label={tx("Main navigation", "ناوبری اصلی")}>
          <a href="#about" className="ds-nav-link px-3 py-1.5">{tx("What is ARION?", "ARION چیست؟")}</a>
          <a href="#ecosystem" className="ds-nav-link px-3 py-1.5">{tx("Applications", "اپلیکیشن‌ها")}</a>
          <a href="#how-it-works" className="ds-nav-link px-3 py-1.5">{tx("How it works", "چطور کار می‌کند؟")}</a>
          <a href="#features" className="ds-nav-link px-3 py-1.5">{tx("Features", "امکانات")}</a>
          <a href="#faq" className="ds-nav-link px-3 py-1.5">{tx("FAQ", "پرسش‌ها")}</a>
        </nav>

        <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
          <PrefsToggles compact />
          <Link
            href="/account/login/"
            className="btn btn-ghost btn-sm gap-1.5 whitespace-nowrap px-2.5! text-[0.74rem]"
          >
            <LogIn size={14} />
            {tx("Sign in", "ورود")}
          </Link>
          <Link
            href="/account/register/"
            className="btn btn-primary btn-sm whitespace-nowrap px-3! text-[0.74rem]"
          >
            {tx("Create account", "ثبت‌نام")}
          </Link>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-line/70">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/50 to-transparent" aria-hidden="true" />
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-5 px-4 py-10 text-center sm:px-6">
        <div className="ds-glass-strong relative inline-flex flex-col items-center overflow-hidden rounded-[28px] px-6 py-5 sm:px-9">
          <span className="pointer-events-none absolute inset-x-10 -top-16 h-28 rounded-full bg-accent/25 blur-3xl" aria-hidden="true" />
          <div className="relative flex items-center gap-3" dir="ltr">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] shadow-[0_0_24px_-8px_rgba(139,92,246,0.8)]">
              <ArionMark size={30} />
            </span>
            <div className="text-start">
              <div className="text-[0.94rem] font-extrabold tracking-wide text-fg">Powered by ARION</div>
              <div className="mt-0.5 max-w-[310px] text-[0.68rem] font-medium leading-5 text-muted sm:max-w-none sm:whitespace-nowrap">
                ARION (Amiraligrr Resource &amp; Intelligence Operations Network)
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-center gap-2.5 sm:flex-row sm:gap-5">
          <p className="text-[0.85rem] leading-6 text-muted" dir="ltr">
            founded by <strong className="font-extrabold text-fg">Amiraligrr</strong> for everyone , everywhere
          </p>
          <span className="hidden h-4 w-px bg-line sm:inline-block" aria-hidden="true" />
          <a
            href="https://github.com/amiraligrr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-white/[0.03] px-3 py-1.5 text-[0.74rem] font-medium text-muted transition hover:border-accent/40 hover:text-fg"
            dir="ltr"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .3C5.4.3.1 5.7.1 12.3c0 5.3 3.4 9.8 8.2 11.4.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0c2.3-1.6 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6 4.8-1.6 8.2-6.1 8.2-11.4C23.9 5.7 18.6.3 12 .3Z" />
            </svg>
            <span>github.com/amiraligrr</span>
          </a>
        </div>
      </div>
    </footer>
  );
}

export function PublicShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("user-skin public-shell relative min-h-screen overflow-x-hidden", className)}>
      <div className="app-bg" />
      {children}
    </div>
  );
}
