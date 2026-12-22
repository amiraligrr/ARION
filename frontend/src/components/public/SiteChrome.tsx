"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, LogIn, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/I18nProvider";
import { ArionLogo, ArionMark } from "@/components/brand/Logo";
import { PrefsToggles } from "./Prefs";

export function PublicHeader() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/88 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-[1240px] items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="shrink-0" aria-label="ARION home">
          <ArionLogo size={32} subtitle={tx("Apps covered by ARION", "اپلیکیشن‌های تحت پوشش ARION")} />
        </Link>
        <nav className="ms-4 hidden items-center gap-6 md:flex" aria-label="Main navigation">
          <a href="#overview" className="ds-nav-link">{tx("Overview", "معرفی")}</a>
          <a href="#ecosystem" className="ds-nav-link">{tx("Applications", "اپلیکیشن‌ها")}</a>
          <a href="#how-it-works" className="ds-nav-link">{tx("How it works", "چطور کار می‌کند")}</a>
          <a href="#account" className="ds-nav-link">{tx("Account", "حساب کاربری")}</a>
        </nav>
        <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
          <PrefsToggles className="hidden sm:flex" compact />
          <Link href="/account/login/" className="btn btn-ghost btn-sm gap-1.5">
            <LogIn size={14} /> {tx("Sign in", "ورود")}
          </Link>
          <Link href="/account/register/" className="btn btn-primary btn-sm">
            {tx("Create account", "ساخت حساب")}
          </Link>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  return (
    <footer className="border-t border-line bg-bg-2/60">
      <div className="mx-auto grid w-full max-w-[1240px] gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.5fr_1fr_1fr_1fr] lg:px-8">
        <div>
          <ArionLogo size={36} subtitle={tx("Apps covered by ARION", "اپلیکیشن‌های تحت پوشش ARION")} />
          <p className="mt-5 max-w-sm text-xs leading-6 text-muted">
            {tx(
              "ARION is the shared account, progress and support layer for the applications covered by it.",
              "ARION لایه مشترک حساب کاربری، پیشرفت و پشتیبانی برای اپلیکیشن‌های تحت پوشش خود است.",
            )}
          </p>
          <div dir="ltr" className="mt-6 space-y-1 text-start">
            <p className="text-[0.7rem] font-semibold text-fg">Powered by ARION</p>
            <p className="text-[0.66rem] leading-5 text-muted">(Amiraligrr Resource &amp; Infrastructure Operations Network)</p>
            <p className="text-[0.64rem] italic leading-5 text-faint">founded by Amiraligrr , for everyone , everywhere</p>
          </div>
        </div>
        <FooterCol
          title={tx("ARION", "ARION")}
          links={[
            { label: tx("Overview", "معرفی"), href: "/#overview" },
            { label: tx("Applications", "اپلیکیشن‌ها"), href: "/#ecosystem" },
            { label: tx("How it works", "چطور کار می‌کند"), href: "/#how-it-works" },
            { label: tx("Create account", "ساخت حساب"), href: "/account/register/" },
          ]}
        />
        <FooterCol
          title={tx("Account", "حساب کاربری")}
          links={[
            { label: tx("Sign in", "ورود"), href: "/account/login/" },
            { label: tx("User portal", "پرونده کاربری"), href: "/portal/" },
            { label: tx("Connected apps", "اپلیکیشن‌های متصل"), href: "/portal/apps/" },
            { label: tx("Support center", "مرکز پشتیبانی"), href: "/portal/support/" },
          ]}
        />
        <FooterCol
          title={tx("Help", "راهنما")}
          links={[
            { label: tx("Forgot password", "بازیابی رمز عبور"), href: "/account/forgot-password/" },
            { label: tx("Owner access", "ورود مالک"), href: "/login/", icon: ShieldCheck },
          ]}
        />
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[1240px] flex-col items-center justify-between gap-2 px-4 py-5 text-[0.66rem] text-faint sm:flex-row sm:px-6 lg:px-8">
          <span>© {new Date().getFullYear()} ARION</span>
          <span>{tx("Applications covered by ARION", "اپلیکیشن‌های تحت پوشش ARION")}</span>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({
  title,
  links,
}: {
  title: string;
  links: Array<{ label: string; href: string; external?: boolean; icon?: typeof ArrowUpRight }>;
}) {
  return (
    <div>
      <div className="ds-kicker-row mb-3.5">{title}</div>
      <ul className="space-y-2.5">
        {links.map((l) => {
          const Icon = l.icon;
          const cls = "inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-fg";
          return (
            <li key={l.href + l.label}>
              {l.external ? (
                <a href={l.href} target="_blank" rel="noreferrer" className={cls}>
                  {Icon ? <Icon size={13} /> : null}
                  {l.label}
                  <ArrowUpRight size={12} className="opacity-60" />
                </a>
              ) : (
                <Link href={l.href} className={cls}>
                  {Icon ? <Icon size={13} /> : null}
                  {l.label}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function PublicShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("user-skin relative min-h-screen overflow-x-hidden", className)}>
      <div className="app-bg" />
      <div className="ds-public-grid pointer-events-none fixed inset-0 z-[-1]" />
      {children}
    </div>
  );
}
