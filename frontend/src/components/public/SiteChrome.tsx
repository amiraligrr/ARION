"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LogIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/I18nProvider";
import { ArionLogo } from "@/components/brand/Logo";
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
          <a href="#ecosystem" className="ds-nav-link px-3 py-1.5">{tx("Applications", "اپلیکیشن‌ها")}</a>
          <a href="#features" className="ds-nav-link px-3 py-1.5">{tx("Features", "امکانات")}</a>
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
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const links = [
    { label: tx("Applications", "اپلیکیشن‌ها"), href: "/#ecosystem" },
    { label: tx("Features", "امکانات"), href: "/#features" },
    { label: tx("Sign in", "ورود"), href: "/account/login/" },
    { label: tx("Create account", "ساخت حساب"), href: "/account/register/" },
    { label: tx("User portal", "پرونده کاربری"), href: "/portal/" },
    { label: tx("Support", "پشتیبانی"), href: "/portal/support/" },
  ];
  return (
    <footer className="border-t border-line/70">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-9 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-col items-center gap-2 text-center sm:items-start sm:text-start">
          <ArionLogo size={28} subtitle={tx("One account for covered apps", "یک حساب برای اپ‌های تحت پوشش")} />
          <p className="max-w-xs text-[0.68rem] leading-5 text-faint">
            {tx(
              "One account, achievements and support across the applications covered by ARION.",
              "یک حساب، دستاورد و پشتیبانی برای اپلیکیشن‌های تحت پوشش ARION.",
            )}
          </p>
        </div>
        <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[0.72rem] text-muted sm:justify-end" aria-label={tx("Footer", "پانویس")}>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="whitespace-nowrap transition hover:text-fg">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="border-t border-line/60">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-2 px-4 py-4 text-center text-[0.64rem] text-faint sm:flex-row sm:px-6 sm:text-start">
          <span>© {new Date().getFullYear()} ARION</span>
          <div className="flex flex-col items-center gap-1 sm:items-end" dir="ltr">
            <span>Powered by ARION</span>
            <span className="max-w-[290px] leading-4 sm:max-w-none">
              ARION (Amiraligrr Resource &amp; Intelligence Operations Network)
            </span>
          </div>
        </div>
        <div className="border-t border-line/50">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-2 px-4 py-3.5 text-center sm:flex-row sm:px-6 sm:text-start" dir="ltr">
            <p className="text-[0.82rem] font-medium leading-6 text-muted">
              founded by <strong className="font-extrabold text-fg">Amiraligrr</strong> for everyone , everywhere
            </p>
            <a
              href="https://github.com/amiraligrr"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-[0.76rem] font-medium text-muted transition hover:text-fg"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 .3C5.4.3.1 5.7.1 12.3c0 5.3 3.4 9.8 8.2 11.4.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0c2.3-1.6 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6 4.8-1.6 8.2-6.1 8.2-11.4C23.9 5.7 18.6.3 12 .3Z" />
              </svg>
              <span>https://github.com/amiraligrr</span>
            </a>
          </div>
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
