"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Code2,
  Coins,
  ExternalLink,
  Fingerprint,
  KeyRound,
  LifeBuoy,
  Link2,
  LockKeyhole,
  Medal,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Trophy,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { PublicApp } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { ArionMark } from "@/components/brand/Logo";
import { PublicFooter, PublicHeader, PublicShell } from "@/components/public/SiteChrome";

const RELEASE_LABEL: Record<string, { en: string; fa: string }> = {
  released: { en: "Released", fa: "منتشرشده" },
  beta: { en: "Beta", fa: "بتا" },
  coming_soon: { en: "Coming soon", fa: "به‌زودی" },
};

const CATEGORY_LABEL: Record<string, { en: string; fa: string }> = {
  game: { en: "Game", fa: "بازی" },
  utility: { en: "Utility", fa: "ابزار" },
  productivity: { en: "Productivity", fa: "بهره‌وری" },
  lifestyle: { en: "Lifestyle", fa: "سبک زندگی" },
  education: { en: "Education", fa: "آموزشی" },
  finance: { en: "Finance", fa: "مالی" },
  other: { en: "App", fa: "اپلیکیشن" },
};

export default function LandingPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const apps = useApi<{ items: PublicApp[] }>("/public/apps");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const items = apps.data?.items ?? [];

  const features: Array<{ icon: LucideIcon; title: string; text: string; tone: string }> = [
    {
      icon: KeyRound,
      tone: "from-violet-500/25 to-indigo-500/5 text-violet-300",
      title: tx("Login with ARION", "ورود با ARION"),
      text: tx("One phone-verified account with OAuth 2.0 Authorization Code + PKCE S256 — no passwords shared with apps.", "یک حساب تأییدشده با شماره تلفن و OAuth 2.0 با PKCE S256 — بدون اشتراک رمز عبور با اپلیکیشن‌ها."),
    },
    {
      icon: Smartphone,
      tone: "from-sky-500/25 to-cyan-500/5 text-cyan-300",
      title: tx("Every connected app", "همه اپلیکیشن‌های متصل"),
      text: tx("See which Amiraligrr apps are connected, the exact permissions you granted and when each was last active.", "ببینید کدام اپلیکیشن‌های امیرعلی‌گر متصل هستند، دقیقاً چه دسترسی داده‌اید و آخرین فعالیت هرکدام چه زمانی بوده."),
    },
    {
      icon: Trophy,
      tone: "from-amber-500/25 to-orange-500/5 text-amber-300",
      title: tx("Achievements & points", "دستاوردها و امتیازها"),
      text: tx("Earn points and unlock achievements from real in-app events evaluated by server-side rules — never from client values.", "امتیاز بگیرید و دستاوردها را با رویدادهای واقعی اپ که توسط قوانین سرور ارزیابی می‌شوند باز کنید — نه مقادیر ارسالی کلاینت."),
    },
    {
      icon: Medal,
      tone: "from-fuchsia-500/25 to-pink-500/5 text-fuchsia-300",
      title: tx("Opt-in leaderboard", "جدول امتیازات اختیاری"),
      text: tx("Compare progress globally, weekly or per app. You only appear if you opt in, and phone numbers are never shown.", "پیشرفت خود را کلی، هفتگی یا برای هر اپ مقایسه کنید. فقط با رضایت شما نمایش داده می‌شوید و شماره تلفن هرگز نمایش داده نمی‌شود."),
    },
    {
      icon: LifeBuoy,
      tone: "from-emerald-500/25 to-teal-500/5 text-emerald-300",
      title: tx("Central support", "پشتیبانی متمرکز"),
      text: tx("Open a ticket from any connected app or from the portal, attach files and keep the whole conversation in one thread.", "از هر اپ متصل یا از پرونده کاربری تیکت بزنید، فایل پیوست کنید و کل گفتگو را در یک رشته دنبال کنید."),
    },
    {
      icon: ShieldCheck,
      tone: "from-indigo-500/25 to-violet-500/5 text-indigo-300",
      title: tx("Privacy by design", "حریم خصوصی از پایه"),
      text: tx("Review sessions, revoke access instantly, and delete your account with a clear grace period. Your data stays yours.", "نشست‌ها را بررسی کنید، دسترسی‌ها را فوراً لغو کنید و حساب خود را با مهلت مشخص حذف کنید. داده‌ها متعلق به شماست."),
    },
  ];

  return (
    <PublicShell>
      <PublicHeader />

      {/* Hero */}
      <section className="relative overflow-hidden px-4 pb-14 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pb-20 lg:pt-20">
        <div className="orb start-[-12%] top-[-10%] h-[420px] w-[420px] bg-violet-600/60" />
        <div className="orb end-[-8%] top-[8%] h-[360px] w-[360px] bg-cyan-500/35" />
        <div className="relative mx-auto grid w-full max-w-7xl items-center gap-12 lg:grid-cols-[1.06fr_0.94fr]">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-panel/70 px-3 py-1.5 text-[0.7rem] text-muted backdrop-blur">
              <span className="status-dot status-dot-ok" />
              <span>Powered by ARION</span>
              <span className="text-faint">·</span>
              <span>{tx("Amiraligrr Ecosystem", "اکوسیستم امیرعلی‌گر")}</span>
            </div>
            <h1 className="ds-hero-title mt-6 text-4xl text-fg sm:text-5xl lg:text-[3.65rem]">
              {tx("One account for every", "یک حساب برای همه")}
              <span className="glass-highlight-text block">{tx("Amiraligrr app.", "اپلیکیشن‌های امیرعلی‌گر.")}</span>
            </h1>
            <p className="mt-6 max-w-xl text-sm leading-8 text-muted sm:text-[0.95rem]">
              {tx(
                "ARION is the shared identity, progress and support layer behind the Amiraligrr Android ecosystem. Sign in once, connect your apps, track achievements and get help wherever you are.",
                "ARION لایه هویت مشترک، پیشرفت و پشتیبانی در پس‌زمینه اکوسیستم اندروید امیرعلی‌گر است. یک‌بار وارد شوید، اپ‌هایتان را متصل کنید، دستاوردها را دنبال کنید و هر جا هستید کمک بگیرید.",
              )}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/account/register/" className="btn btn-primary btn-lg gap-2">
                {tx("Create your ARION account", "ساخت حساب ARION")}
                <ArrowRight size={17} className="rtl:rotate-180" />
              </Link>
              <Link href="/account/login/" className="btn btn-secondary btn-lg">
                {tx("Sign in", "ورود به حساب")}
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.7rem] text-muted">
              {[
                tx("Phone verified via OTP", "تأیید شماره با کد یک‌بارمصرف"),
                tx("OAuth 2.0 + PKCE", "OAuth 2.0 + PKCE"),
                tx("No ads tracking resold", "بدون فروش داده‌های ردیابی"),
              ].map((t) => (
                <span key={t} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-ok" />
                  {t}
                </span>
              ))}
            </div>
          </div>

          {/* Product preview */}
          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div className="ds-glass-strong relative overflow-hidden p-5 sm:p-6">
              <div className="pointer-events-none absolute -end-16 -top-16 h-48 w-48 rounded-full bg-accent/25 blur-3xl" />
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="ds-gradient-border h-11 w-11 overflow-hidden rounded-2xl">
                    <div className="flex h-full w-full items-center justify-center">
                      <ArionMark size={28} />
                    </div>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-fg">{tx("Login with ARION", "ورود با ARION")}</div>
                    <div className="text-[0.68rem] text-muted">{tx("Secure account authorization", "تأیید دسترسی امن حساب")}</div>
                  </div>
                </div>
                <span className="ds-chip">
                  <LockKeyhole size={12} className="text-ok" />
                  PKCE S256
                </span>
              </div>

              <div className="mt-5 rounded-2xl border border-line bg-input/80 p-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/30 to-cyan-500/20 text-violet-200">
                    <Smartphone size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-fg">{tx("An Amiraligrr app wants to connect", "یک اپلیکیشن امیرعلی‌گر درخواست اتصال دارد")}</div>
                    <div className="mt-0.5 truncate text-[0.68rem] text-muted">arion-com.amiraligrr.app://oauth/callback</div>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  {[
                    { icon: Fingerprint, label: tx("Basic profile (name, username)", "پروفایل پایه (نام، نام کاربری)") },
                    { icon: BadgeCheck, label: tx("Verified phone number (only if approved)", "شماره تلفن تأییدشده (فقط با تأیید شما)") },
                    { icon: Star, label: tx("Achievements & points for this account", "دستاوردها و امتیازهای این حساب") },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center gap-2.5 rounded-xl border border-line/80 bg-panel/50 px-3 py-2 text-[0.72rem] text-fg/90">
                      <row.icon size={14} className="shrink-0 text-accent" />
                      {row.label}
                    </div>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <span className="btn btn-primary btn-sm justify-center">{tx("Allow & continue", "اجازه و ادامه")}</span>
                  <span className="btn btn-secondary btn-sm justify-center">{tx("Deny", "رد کردن")}</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2.5">
                {[
                  { icon: Trophy, value: tx("Achievements", "دستاوردها"), sub: tx("Server-evaluated", "ارزیابی سرور") },
                  { icon: Coins, value: tx("Points", "امتیازها"), sub: tx("Ledger backed", "ثبت‌شده در دفتر") },
                  { icon: Link2, value: tx("Connected apps", "اپ‌های متصل"), sub: tx("One place", "یک‌جا") },
                ].map((s) => (
                  <div key={s.value} className="ds-glass-soft px-3 py-3">
                    <s.icon size={15} className="text-accent" />
                    <div className="mt-2 text-[0.72rem] font-semibold text-fg">{s.value}</div>
                    <div className="mt-0.5 text-[0.62rem] text-faint">{s.sub}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="ds-glass animate-[float-slow_7s_ease-in-out_infinite] absolute -bottom-5 -start-3 hidden items-center gap-2 rounded-2xl px-3.5 py-2.5 sm:flex">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ok/15 text-ok">
                <ShieldCheck size={16} />
              </span>
              <div>
                <div className="text-[0.7rem] font-semibold text-fg">{tx("Tokens revocable anytime", "لغو توکن‌ها در هر لحظه")}</div>
                <div className="text-[0.62rem] text-muted">{tx("Rotating refresh tokens", "توکن‌های تازه‌شونده چرخشی")}</div>
              </div>
            </div>
            <div className="ds-glass animate-[float-slow_8s_ease-in-out_infinite_1s] absolute -end-3 -top-4 hidden items-center gap-2 rounded-2xl px-3.5 py-2.5 sm:flex">
              <Sparkles size={15} className="text-fuchsia-300" />
              <div>
                <div className="text-[0.7rem] font-semibold text-fg">{tx("Verified identity", "هویت تأییدشده")}</div>
                <div className="text-[0.62rem] text-muted">{tx("OTP protected sign-up", "ثبت‌نام با کد یک‌بارمصرف")}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Branding strip */}
      <section className="px-4 sm:px-6 lg:px-8">
        <div className="ds-glass mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-4 px-5 py-5 sm:flex-row sm:px-7">
          <div className="flex items-center gap-3">
            <ArionMark size={36} />
            <div dir="ltr" className="text-start">
              <div className="text-xs font-semibold text-fg">Powered by ARION</div>
              <div className="text-[0.7rem] text-muted">(Amiraligrr Resource &amp; Infrastructure Operations Network)</div>
            </div>
          </div>
          <div className="hidden h-8 w-px bg-line sm:block" />
          <div dir="ltr" className="text-center text-xs italic text-faint sm:text-start">
            founded by Amiraligrr , for everyone , everywhere
          </div>
          <div className="hidden h-8 w-px bg-line sm:block" />
          <div className="flex items-center gap-2 text-[0.7rem] text-muted">
            <Users size={15} className="text-accent" />
            {tx("Shared identity across the Amiraligrr ecosystem", "هویت مشترک در سراسر اکوسیستم امیرعلی‌گر")}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-24 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="mx-auto w-full max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <div className="ds-eyebrow">{tx("Everything in one place", "همه‌چیز در یک جا")}</div>
            <h2 className="ds-hero-title mt-3 text-3xl text-fg sm:text-4xl">
              {tx("Built for the whole Amiraligrr ecosystem", "ساخته‌شده برای تمام اکوسیستم امیرعلی‌گر")}
            </h2>
            <p className="mt-4 text-sm leading-7 text-muted">
              {tx(
                "Every connected app can use the same identity, progress and support layer while keeping its own data strictly isolated.",
                "هر اپلیکیشن متصل می‌تواند از همان لایه هویت، پیشرفت و پشتیبانی استفاده کند و در همان حال داده‌های خود را کاملاً جدا نگه دارد.",
              )}
            </p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="ds-glass ds-glass-hover p-5 sm:p-6">
                <span className={`flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-gradient-to-br ${f.tone}`}>
                  <f.icon size={20} />
                </span>
                <h3 className="mt-4 text-base font-semibold text-fg">{f.title}</h3>
                <p className="mt-2 text-[0.8rem] leading-6 text-muted">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Public apps catalog */}
      <section id="ecosystem" className="scroll-mt-24 px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="mx-auto w-full max-w-7xl">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="ds-eyebrow">{tx("Ecosystem catalog", "کاتالوگ اکوسیستم")}</div>
              <h2 className="ds-hero-title mt-2 text-3xl text-fg">{tx("Amiraligrr applications", "اپلیکیشن‌های امیرعلی‌گر")}</h2>
              <p className="mt-3 max-w-xl text-sm leading-7 text-muted">
                {tx("Official apps connected to the ARION platform. More applications join the ecosystem over time.", "اپلیکیشن‌های رسمی متصل به پلتفرم ARION. به‌مرور اپلیکیشن‌های بیشتری به اکوسیستم می‌پیوندند.")}
              </p>
            </div>
            <Link href="/account/register/" className="btn btn-secondary btn-sm gap-1.5 self-start sm:self-auto">
              {tx("Join with ARION", "عضویت با ARION")}
              <ArrowRight size={14} className="rtl:rotate-180" />
            </Link>
          </div>

          {apps.loading && !apps.data ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="ds-glass h-48 animate-pulse p-5" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="ds-glass mt-8 flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-accent/12 text-accent">
                <Smartphone size={22} />
              </span>
              <div className="text-sm font-semibold text-fg">{tx("Applications are being onboarded", "اپلیکیشن‌ها در حال اضافه‌شدن هستند")}</div>
              <p className="max-w-md text-xs leading-6 text-muted">
                {tx("The official catalog is published from the ARION control center. Create your account now and connect apps as they launch.", "کاتالوگ رسمی از مرکز کنترل ARION منتشر می‌شود. همین حالا حساب بسازید و با راه‌اندازی اپ‌ها آن‌ها را متصل کنید.")}
              </p>
            </div>
          ) : (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((app) => {
                const release = RELEASE_LABEL[app.release_status] ?? { en: app.release_status, fa: app.release_status };
                const category = app.category ? CATEGORY_LABEL[app.category] ?? { en: app.category, fa: app.category } : null;
                const primaryUrl = app.bazaar_url || app.myket_url || app.website_url;
                return (
                  <article key={app.app_id} className="ds-glass ds-glass-hover flex flex-col p-5">
                    <div className="flex items-start gap-3.5">
                      <span className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-line bg-accent/10">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={app.icon_url} alt={app.name} className="h-full w-full object-cover" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-fg">{app.name}</h3>
                          <span className="badge badge-muted shrink-0">{tx(release.en, release.fa)}</span>
                        </div>
                        <div className="mt-1 truncate font-mono text-[0.65rem] text-faint">{app.package_name}</div>
                        <div className="mt-1.5 flex items-center gap-2 text-[0.68rem] text-muted">
                          {category ? <span>{tx(category.en, category.fa)}</span> : null}
                          {app.current_version ? (
                            <>
                              <span className="text-faint">·</span>
                              <span>v{app.current_version}</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <p className="mt-4 line-clamp-3 flex-1 text-xs leading-6 text-muted">
                      {app.description || tx("An official Amiraligrr application connected to ARION.", "یک اپلیکیشن رسمی امیرعلی‌گر متصل به ARION.")}
                    </p>
                    <div className="mt-4 flex items-center justify-between gap-2">
                      {primaryUrl ? (
                        <a href={primaryUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm gap-1.5">
                          {tx("Get app", "دریافت اپ")}
                          <ExternalLink size={13} />
                        </a>
                      ) : (
                        <span className="text-[0.68rem] text-faint">{tx("Coming soon", "به‌زودی")}</span>
                      )}
                      <Link href="/account/register/" className="text-[0.7rem] font-medium text-accent hover:underline">
                        {tx("Connect with ARION", "اتصال با ARION")}
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Identity / developers */}
      <section id="identity" className="scroll-mt-24 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-10 lg:grid-cols-2">
          <div>
            <div className="ds-eyebrow">{tx("For everyone · For developers", "برای همه · برای توسعه‌دهندگان")}</div>
            <h2 className="ds-hero-title mt-3 text-3xl text-fg sm:text-4xl">
              {tx("Login with ARION, built on open standards", "ورود با ARION، بر پایه استانداردهای باز")}
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-8 text-muted">
              {tx(
                "ARION acts as an OpenID Connect provider with Authorization Code + PKCE S256 only. Android apps are public clients — no client secret is ever embedded in an APK, and each app receives a different pairwise subject.",
                "ARION به‌عنوان ارائه‌دهنده OpenID Connect با روش Authorization Code + PKCE S256 کار می‌کند. اپ‌های اندروید کلاینت عمومی هستند — هیچ کلید محرمانه‌ای در APK قرار نمی‌گیرد و هر اپ شناسه موضوعی متفاوتی دریافت می‌کند.",
              )}
            </p>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                { icon: KeyRound, text: tx("PKCE S256 required for every authorization request", "الزام PKCE S256 برای همه درخواست‌های مجوز") },
                { icon: ShieldCheck, text: tx("Rotating refresh tokens with reuse detection", "توکن‌های تازه‌شونده چرخشی با شناسایی استفاده مجدد") },
                { icon: Fingerprint, text: tx("RS256 signed ID tokens + public JWKS", "توکن‌های شناسه امضاشده RS256 + JWKS عمومی") },
                { icon: LockKeyhole, text: tx("Revoking consent invalidates access immediately", "لغو رضایت، دسترسی را فوراً باطل می‌کند") },
              ].map((row) => (
                <li key={row.text} className="ds-glass-soft flex items-start gap-2.5 px-3.5 py-3 text-xs leading-5 text-fg/90">
                  <row.icon size={15} className="mt-0.5 shrink-0 text-accent" />
                  {row.text}
                </li>
              ))}
            </ul>
            <div className="mt-7 flex flex-wrap gape-2 gap-3">
              <Link href="/account/login/" className="btn btn-primary gap-2">
                {tx("Try Login with ARION", "امتحان ورود با ARION")}
                <ArrowRight size={15} className="rtl:rotate-180" />
              </Link>
              <a href="https://github.com/amiraligrr/ARION" target="_blank" rel="noreferrer" className="btn btn-secondary gap-2">
                <Code2 size={15} /> {tx("View on GitHub", "مشاهده در گیت‌هاب")}
              </a>
            </div>
          </div>

          <div id="developers" className="scroll-mt-24">
            <div className="ds-glass-strong overflow-hidden p-1.5">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                </div>
                <span className="font-mono text-[0.65rem] text-faint">ARION Identity · Android SDK</span>
              </div>
              <pre className="pre-block m-1.5 whitespace-pre-wrap text-[0.72rem] leading-6" dir="ltr">{`// 1. Initialize once with the public client key
ARION.initialize(context, apiKey)

// 2. Start Login with ARION (PKCE S256)
ARIONIdentity.login(activity, object : ArionCallback<ArionUser>() {
    override fun onSuccess(user: ArionUser) {
        // user.userId, user.displayName, ...
    }
    override fun onError(error: ArionException) { }
})

// 3. Forward the browser redirect intent
ARIONIdentity.handleRedirect(intent)

// 4. Endpoints published via OpenID discovery
// /.well-known/openid-configuration
// /api/v1/oauth/authorize · /token · /userinfo · /jwks`}</pre>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              {[
                { label: tx("Token endpoint", "مسیر توکن"), value: "/oauth/token" },
                { label: tx("Discovery", "کشف پیکربندی"), value: "/.well-known" },
                { label: tx("Signing", "امضا"), value: "RS256" },
              ].map((s) => (
                <div key={s.label} className="ds-glass-soft px-3 py-3 text-center">
                  <div className="text-[0.62rem] text-faint">{s.label}</div>
                  <div className="mt-1 truncate font-mono text-[0.68rem] text-fg">{s.value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="px-4 pb-16 sm:px-6 lg:px-8 lg:pb-24">
        <div className="ds-glass-strong relative mx-auto w-full max-w-7xl overflow-hidden px-6 py-10 text-center sm:px-12 sm:py-14">
          <div className="orb start-[10%] top-[-50%] h-64 w-64 bg-violet-600/50" />
          <div className="orb end-[8%] bottom-[-55%] h-64 w-64 bg-cyan-500/35" />
          <div className="relative">
            <ArionMark size={46} className="mx-auto" />
            <h2 className="ds-hero-title mt-4 text-3xl text-fg sm:text-4xl">
              {tx("Your ARION account is ready when you are", "حساب ARION شما هر زمان آماده است")}
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-muted">
              {tx("Create your account with a quick phone verification and connect your first Amiraligrr app.", "با یک تأیید سریع شماره تلفن حساب بسازید و اولین اپلیکیشن امیرعلی‌گر خود را متصل کنید.")}
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link href="/account/register/" className="btn btn-primary btn-lg gap-2">
                {tx("Create free account", "ساخت حساب رایگان")}
                <ArrowRight size={16} className="rtl:rotate-180" />
              </Link>
              <Link href="/account/login/" className="btn btn-secondary btn-lg">
                {tx("I already have an account", "از قبل حساب دارم")}
              </Link>
            </div>
            <p className="mt-5 text-[0.68rem] text-faint">
              {tx("Owner or administrator? Open the", "مالک یا مدیر هستید؟ باز کنید")}{" "}
              <Link href="/login/" className="text-accent hover:underline">
                {tx("ARION owner console", "کنسول مالک ARION")}
              </Link>
            </p>
          </div>
        </div>
      </section>

      <PublicFooter />
    </PublicShell>
  );
}
