"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, LogIn, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/I18nProvider";
import { ArionLogo, ArionMark } from "@/components/brand/Logo";
import { PrefsToggles } from "./Prefs";

export function PublicHeader() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/70 backdrop-blur-2xl">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="shrink-0">
          <ArionLogo size={34} subtitle={tx("Amiraligrr Ecosystem", "اکوسیستم امیرعلی‌گر")} />
        </Link>
        <nav className="ms-6 hidden items-center gap-6 md:flex">
          <a href="#ecosystem" className="ds-nav-link">{tx("Ecosystem", "اکوسیستم")}</a>
          <a href="#features" className="ds-nav-link">{tx("Features", "امکانات")}</a>
          <a href="#identity" className="ds-nav-link">{tx("Login with ARION", "ورود با ARION")}</a>
          <a href="#developers" className="ds-nav-link">{tx("Developers", "توسعه‌دهندگان")}</a>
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
    <footer className="relative border-t border-line/70 bg-bg-2/50">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-8">
        <div>
          <ArionLogo size={38} subtitle={tx("Amiraligrr Ecosystem", "اکوسیستم امیرعلی‌گر")} />
          <p className="mt-4 max-w-sm text-xs leading-6 text-muted">
            {tx(
              "One secure ARION account for every Amiraligrr application. Built on transparent infrastructure, privacy-first analytics and the official Android SDK.",
              "یک حساب امن ARION برای همه اپلیکیشن‌های امیرعلی‌گر. ساخته‌شده بر زیرساخت شفاف، تحلیل حریم‌خصوصی‌محور و کیت توسعه اندروید رسمی.",
            )}
          </p>
          <div dir="ltr" className="mt-5 space-y-1 text-start">
            <p className="text-xs font-semibold text-fg">Powered by ARION</p>
            <p className="text-[0.68rem] leading-5 text-muted">(Amiraligrr Resource &amp; Infrastructure Operations Network)</p>
            <p className="text-[0.66rem] italic leading-5 text-faint">founded by Amiraligrr , for everyone , everywhere</p>
          </div>
        </div>
        <FooterCol
          title={tx("Ecosystem", "اکوسیستم")}
          links={[
            { label: tx("Applications", "اپلیکیشن‌ها"), href: "/#ecosystem" },
            { label: tx("Features", "امکانات"), href: "/#features" },
            { label: tx("Create account", "ساخت حساب"), href: "/account/register/" },
            { label: tx("Sign in", "ورود"), href: "/account/login/" },
          ]}
        />
        <FooterCol
          title={tx("Account", "حساب کاربری")}
          links={[
            { label: tx("User portal", "پرونده کاربری"), href: "/portal/" },
            { label: tx("Connected apps", "اپلیکیشن‌های متصل"), href: "/portal/apps/" },
            { label: tx("Support center", "مرکز پشتیبانی"), href: "/portal/support/" },
            { label: tx("Forgot password", "بازیابی رمز عبور"), href: "/account/forgot-password/" },
          ]}
        />
        <FooterCol
          title={tx("Platform", "پلتفرم")}
          links={[
            { label: tx("Developers", "توسعه‌دهندگان"), href: "/#developers" },
            { label: tx("OpenID discovery", "کشف OpenID"), href: "/api/v1/.well-known/openid-configuration", external: true },
            { label: tx("GitHub repository", "مخزن گیت‌هاب"), href: "https://github.com/amiraligrr/ARION", external: true },
            { label: tx("Owner console", "کنسول مالک"), href: "/login/", icon: ShieldCheck },
          ]}
        />
      </div>
      <div className="border-t border-line/60">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-3 px-4 py-5 text-[0.68rem] text-faint sm:flex-row sm:px-6 lg:px-8">
          <span>© {new Date().getFullYear()} ARION · Amiraligrr</span>
          <span className="flex items-center gap-2" dir="ltr">
            <ArionMark size={16} />
            <span>Powered by ARION (Amiraligrr Resource &amp; Infrastructure Operations Network)</span>
          </span>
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
  links: Array<{ label: string; href: string; external?: boolean; icon?: LucideIcon }>;
}) {
  return (
    <div>
      <div className="ds-eyebrow mb-3 text-muted!">{title}</div>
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

export function Orbs() {
  return (
    <>
      <div className="orb start-[-8%] top-[6%] h-96 w-96 bg-violet-600/70" />
      <div className="orb end-[-4%] top-[18%] h-80 w-80 bg-cyan-500/40" />
      <div className="orb bottom-[-10%] start-[35%] h-96 w-96 bg-fuchsia-600/40" />
    </>
  );
}

export function PublicShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative min-h-screen overflow-x-hidden", className)}>
      <div className="app-bg" />
      <div className="ds-public-grid pointer-events-none fixed inset-0 z-[-1]" />
      {children}
    </div>
  );
}
