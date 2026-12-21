"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, BadgeCheck, KeyRound, Link2, ShieldCheck, Sparkles } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { ArionLogo, ArionMark } from "@/components/brand/Logo";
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
  const features = [
    { icon: KeyRound, title: tx("Sign in once", "یک‌بار ورود"), text: tx("Use the same ARION account across every connected Amiraligrr app.", "با یک حساب ARION در همه اپلیکیشن‌های متصل امیرعلی‌گر وارد شوید.") },
    { icon: BadgeCheck, title: tx("Earn achievements", "دستاورد بگیرید"), text: tx("Points and achievements are awarded by server-side rules for real activity.", "امتیازها و دستاوردها بر اساس قوانین سرور برای فعالیت واقعی اعطا می‌شوند.") },
    { icon: Link2, title: tx("You stay in control", "کنترل دست شماست"), text: tx("Review connected apps, permissions and sessions anytime.", "هر زمان اپلیکیشن‌های متصل، دسترسی‌ها و نشست‌ها را بررسی کنید.") },
  ];
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="app-bg" />
      <div className="ds-public-grid pointer-events-none fixed inset-0 z-[-1]" />
      <div className="orb start-[-10%] top-[2%] h-96 w-96 bg-violet-600/60" />
      <div className="orb end-[-5%] bottom-[0%] h-80 w-80 bg-fuchsia-600/40" />

      <div className="relative z-10 mx-auto grid min-h-screen w-full max-w-7xl items-center gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[1.02fr_0.98fr] lg:px-8">
        <div className="hidden flex-col justify-center lg:flex">
          <Link href="/" className="w-fit">
            <ArionLogo size={46} subtitle={tx("Amiraligrr Ecosystem", "اکوسیستم امیرعلی‌گر")} />
          </Link>
          <div className="mt-10 max-w-xl">
            <span className="ds-chip">
              <Sparkles size={13} className="text-accent" />
              {tx("Login with ARION · Secure identity", "ورود با ARION · هویت امن")}
            </span>
            <h1 className="ds-hero-title mt-5 text-4xl text-fg xl:text-[2.85rem]">
              {tx("One ARION account.", "یک حساب ARION.")}
              <span className="glass-highlight-text mt-1 block">{tx("Every Amiraligrr app.", "همه اپلیکیشن‌های امیرعلی‌گر.")}</span>
            </h1>
            <p className="mt-5 max-w-lg text-sm leading-8 text-muted">
              {tx(
                "Sign in with your verified phone number, connect the apps you use, follow your achievements and reach support from one private place.",
                "با شماره تلفن تأییدشده وارد شوید، اپلیکیشن‌های مورد استفاده را متصل کنید، دستاوردهایتان را دنبال کنید و از یک جای خصوصی با پشتیبانی در ارتباط باشید.",
              )}
            </p>
          </div>

          <div className="mt-8 grid max-w-xl gap-3">
            {features.map((f) => (
              <div key={f.title} className="ds-glass-soft flex items-start gap-3 px-4 py-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-accent/12 text-accent">
                  <f.icon size={16} />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-fg">{f.title}</span>
                  <span className="mt-0.5 block text-xs leading-5 text-muted">{f.text}</span>
                </span>
              </div>
            ))}
          </div>

          <div className="ds-glass mt-8 max-w-xl overflow-hidden p-5">
            <div className="flex items-center gap-3">
              <div className="ds-gradient-border h-12 w-12 shrink-0 overflow-hidden rounded-2xl">
                <div className="flex h-full w-full items-center justify-center">
                  <ArionMark size={32} />
                </div>
              </div>
              <div dir="ltr" className="text-start">
                <p className="text-xs font-semibold text-fg">Powered by ARION</p>
                <p className="text-[0.68rem] text-muted">(Amiraligrr Resource &amp; Infrastructure Operations Network)</p>
                <p className="mt-0.5 text-[0.66rem] italic text-faint">founded by Amiraligrr , for everyone , everywhere</p>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-ok/25 bg-ok/8 px-3 py-2 text-[0.7rem] text-ok">
              <ShieldCheck size={14} />
              {tx("Phone verified · OTP protected · PKCE OAuth 2.0", "تأیید شماره · محافظت با کد یک‌بارمصرف · OAuth 2.0 با PKCE")}
            </div>
          </div>
        </div>

        <div className="mx-auto w-full max-w-md">
          <div className="mb-5 flex items-center justify-between gap-3">
            <Link href={backHref} className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-fg">
              <ArrowLeft size={14} className="rtl:rotate-180" />
              {backLabel ?? tx("Back to ARION", "بازگشت به ARION")}
            </Link>
            <PrefsToggles compact />
          </div>
          <Link href="/" className="mb-6 flex justify-center lg:hidden">
            <ArionLogo size={40} subtitle={tx("Amiraligrr Ecosystem", "اکوسیستم امیرعلی‌گر")} />
          </Link>
          <div className={`ds-glass-strong relative overflow-hidden p-6 sm:p-8 ${wide ? "max-w-none" : ""}`}>
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/70 to-transparent" />
            <h2 className="text-xl font-bold tracking-tight text-fg">{title}</h2>
            {subtitle ? <p className="mt-1.5 text-xs leading-6 text-muted">{subtitle}</p> : null}
            <div className="mt-6">{children}</div>
          </div>
          <p dir="ltr" className="mt-5 text-center text-[0.64rem] leading-5 text-faint">
            Powered by ARION (Amiraligrr Resource &amp; Infrastructure Operations Network)
            <br />
            founded by Amiraligrr , for everyone , everywhere
          </p>
        </div>
      </div>
    </div>
  );
}
