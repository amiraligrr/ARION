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
      <div className="mx-auto flex h-16 w-full max-w-[1240px] items-center gap-1 px-2.5 sm:gap-4 sm:px-6 lg:px-8">
        <Link href="/" className="shrink-0" aria-label="ARION home">
          <ArionLogo
            size={29}
            className="gap-2 sm:gap-2.5"
            subtitle={tx("Apps covered by ARION", "اپلیکیشن‌های تحت پوشش ARION")}
            subtitleClassName="hidden sm:block"
          />
        </Link>
        <nav className="ms-4 hidden items-center gap-6 md:flex" aria-label="Main navigation">
          <a href="#overview" className="ds-nav-link">{tx("Overview", "معرفی")}</a>
          <a href="#ecosystem" className="ds-nav-link">{tx("Applications", "اپلیکیشن‌ها")}</a>
          <a href="#tools" className="ds-nav-link">{tx("Tools", "ابزارها")}</a>
        </nav>
        <div className="ms-auto flex items-center gap-1 sm:gap-2">
          <PrefsToggles compact />
          <Link href="/account/login/" className="btn btn-ghost btn-icon h-8! w-8! px-0! sm:w-auto sm:gap-1.5 sm:px-3!" aria-label={tx("Sign in", "ورود")}>
            <LogIn size={14} /> <span className="hidden sm:inline">{tx("Sign in", "ورود")}</span>
          </Link>
          <Link href="/account/register/" className="btn btn-primary btn-sm px-2.5! text-[0.72rem] sm:px-3.5! sm:text-[0.76rem]!">
            <span className="sm:hidden">{tx("Sign up", "ثبت‌نام")}</span>
            <span className="hidden sm:inline">{tx("Create account", "ساخت حساب")}</span>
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
        </div>
        <FooterCol
          title={tx("ARION", "ARION")}
          links={[
            { label: tx("Overview", "معرفی"), href: "/#overview" },
            { label: tx("Applications", "اپلیکیشن‌ها"), href: "/#ecosystem" },
            { label: tx("Tools", "ابزارها"), href: "/#tools" },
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
          <span dir="ltr">Powered by ARION</span>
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
