"use client";

import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Coins,
  ExternalLink,
  LifeBuoy,
  Medal,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trophy,
  UserRound,
} from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { PublicApp } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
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
  entertainment: { en: "Entertainment", fa: "سرگرمی" },
  other: { en: "App", fa: "اپلیکیشن" },
};

export function LandingPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const apps = useApi<{ items: PublicApp[] }>("/public/apps");
  const items = apps.data?.items ?? [];
  const firstApp = items[0];

  const benefits: Array<{ icon: typeof UserRound; title: string; text: string }> = [
    {
      icon: UserRound,
      title: tx("One account for every covered app", "یک حساب برای همه اپلیکیشن‌های تحت پوشش"),
      text: tx("Create your ARION account once and use it across every application covered by ARION.", "یک‌بار حساب ARION خود را بسازید و در همه اپلیکیشن‌های تحت پوشش ARION از آن استفاده کنید."),
    },
    {
      icon: Smartphone,
      title: tx("See your connected apps", "اپلیکیشن‌های متصل خود را ببینید"),
      text: tx("Your portal shows which apps are linked to your account and when each was last active.", "پرونده کاربری شما نشان می‌دهد کدام اپ‌ها به حسابتان متصل هستند و آخرین فعالیت هرکدام چه زمانی بوده."),
    },
    {
      icon: Trophy,
      title: tx("Achievements & points", "دستاوردها و امتیازها"),
      text: tx("Follow your progress across covered apps and collect points and achievements as you use them.", "پیشرفت خود را در اپلیکیشن‌های تحت پوشش دنبال کنید و با استفاده از آن‌ها امتیاز و دستاورد جمع کنید."),
    },
    {
      icon: Medal,
      title: tx("Leaderboard — only if you opt in", "جدول امتیازات — فقط با رضایت شما"),
      text: tx("You are hidden by default. If you choose to join, only your display name, username and points are shown.", "شما به‌صورت پیش‌فرض نمایش داده نمی‌شوید. اگر خودتان بخواهید، فقط نام نمایشی، نام کاربری و امتیازتان نمایش داده می‌شود."),
    },
    {
      icon: LifeBuoy,
      title: tx("Support in one place", "پشتیبانی در یک جا"),
      text: tx("Send a request from the portal or a covered app and follow all replies in a single conversation.", "از پرونده کاربری یا اپلیکیشن‌های تحت پوشش درخواست بفرستید و همه پاسخ‌ها را در یک گفتگو دنبال کنید."),
    },
    {
      icon: ShieldCheck,
      title: tx("You stay in control", "کنترل دست شماست"),
      text: tx("Review your sessions, disconnect an app at any time or request deletion of your account and data.", "نشست‌های خود را ببینید، هر زمان اپلیکیشنی را قطع کنید یا حذف حساب و داده‌های خود را درخواست دهید."),
    },
  ];

  const steps: Array<{ icon: typeof BadgeCheck; title: string; text: string }> = [
    {
      icon: BadgeCheck,
      title: tx("Create your account", "حساب خود را بسازید"),
      text: tx("Sign up with your phone number and a verification code.", "با شماره تلفن و کد تأیید ثبت‌نام کنید."),
    },
    {
      icon: ArrowDownRight,
      title: tx("Use apps covered by ARION", "از اپلیکیشن‌های تحت پوشش ARION استفاده کنید"),
      text: tx("Sign in to any covered app with the same ARION account.", "در هر اپلیکیشن تحت پوشش با همان حساب ARION وارد شوید."),
    },
    {
      icon: Sparkles,
      title: tx("Follow everything in one place", "همه‌چیز را در یک جا دنبال کنید"),
      text: tx("Check your apps, achievements, points and support from the portal.", "اپ‌ها، دستاوردها، امتیازها و پشتیبانی را از پرونده کاربری ببینید."),
    },
  ];

  const previewRows = [
    { n: "01", icon: Smartphone, label: tx("Connected apps", "اپلیکیشن‌های متصل"), value: firstApp ? firstApp.name : tx("Ready", "آماده") },
    { n: "02", icon: Trophy, label: tx("Achievements", "دستاوردها"), value: tx("Your progress", "پیشرفت شما") },
    { n: "03", icon: Coins, label: tx("Points", "امتیازها"), value: tx("Shared balance", "موجودی مشترک") },
    { n: "04", icon: LifeBuoy, label: tx("Support", "پشتیبانی"), value: tx("One inbox", "یک صندوق") },
  ];

  return (
    <PublicShell>
      <PublicHeader />

      <main>
        {/* Hero */}
        <section id="overview" className="scroll-mt-20 border-b border-line">
          <div className="mx-auto w-full max-w-[1040px] px-4 py-16 text-center sm:px-6 lg:px-8 lg:py-24">
            <div className="ds-chip mx-auto mb-5 w-fit gap-2 border-white/20! bg-white/10! px-3.5! py-1.5! text-[0.7rem]!">
              <Sparkles size={13} className="text-accent" />
              {tx("One ARION account · Apps covered by ARION", "یک حساب ARION · اپلیکیشن‌های تحت پوشش ARION")}
            </div>
            <h1 className="ds-hero-title mx-auto max-w-4xl text-[2.6rem] text-fg sm:text-5xl lg:text-[3.9rem]">
              {tx("One account for", "یک حساب برای")}
              <span className="glass-highlight-text mt-1 block">{tx("every app covered by ARION.", "همه اپلیکیشن‌های تحت پوشش ARION.")}</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-[0.92rem] leading-8 text-muted">
              {tx(
                "ARION brings sign-in, connected apps, achievements and support into one place for the applications under its coverage. Only the apps owned and built by Amiraligrr are covered by ARION.",
                "ARION ورود، اپلیکیشن‌های متصل، دستاوردها و پشتیبانی را برای اپلیکیشن‌های تحت پوشش خود در یک جا جمع می‌کند. فقط اپلیکیشن‌هایی که توسط Amiraligrr ساخته و مدیریت می‌شوند تحت پوشش ARION قرار دارند.",
              )}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link href="/account/register/" className="btn btn-primary btn-lg gap-2">
                {tx("Create your account", "ساخت حساب کاربری")}
                <ArrowRight size={16} className="rtl:rotate-180" />
              </Link>
              <Link href="/account/login/" className="btn btn-secondary btn-lg">
                {tx("Sign in", "ورود به حساب")}
              </Link>
            </div>
          </div>
        </section>

        {/* Covered applications */}
        <section id="ecosystem" className="scroll-mt-20 border-b border-line">
          <div className="mx-auto w-full max-w-[1100px] px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="ds-kicker-row">{tx("01 / Applications", "۰۱ / اپلیکیشن‌ها")}</div>
                <h2 className="ds-hero-title mt-3 text-3xl text-fg sm:text-[2.3rem]">
                  {tx("Applications covered by ARION", "اپلیکیشن‌های تحت پوشش ARION")}
                </h2>
                <p className="mt-3 text-sm leading-7 text-muted">
                  {tx(
                    "These are the applications covered by ARION. More will be added as they are released.",
                    "این‌ها اپلیکیشن‌های تحت پوشش ARION هستند. با انتشار اپ‌های بیشتر، آن‌ها نیز به این فهرست اضافه می‌شوند.",
                  )}
                </p>
              </div>
              <Link href="/account/register/" className="btn btn-secondary btn-sm shrink-0 gap-1.5 self-start md:self-auto">
                {tx("Join with ARION", "عضویت با ARION")}
                <ArrowRight size={14} className="rtl:rotate-180" />
              </Link>
            </div>

            {apps.loading && !apps.data ? (
              <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="panel h-48 animate-pulse" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="mt-10 flex flex-col items-start gap-3 border-t border-line pt-6 sm:flex-row sm:items-center">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-input text-accent">
                  <Smartphone size={19} />
                </span>
                <div>
                  <div className="text-sm font-semibold text-fg">{tx("Covered applications are being added", "اپلیکیشن‌های تحت پوشش در حال اضافه‌شدن هستند")}</div>
                  <p className="mt-1 max-w-xl text-xs leading-6 text-muted">
                    {tx(
                      "Create your ARION account now and connect your apps as they join the list.",
                      "همین حالا حساب ARION خود را بسازید و با اضافه‌شدن اپ‌ها آن‌ها را متصل کنید.",
                    )}
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((app, index) => {
                  const release = RELEASE_LABEL[app.release_status] ?? { en: app.release_status, fa: app.release_status };
                  const category = app.category ? CATEGORY_LABEL[app.category] ?? { en: app.category, fa: app.category } : null;
                  const primaryUrl = app.bazaar_url || app.myket_url || app.website_url;
                  return (
                    <article key={app.app_id} className="panel ds-glass-hover flex flex-col p-5">
                      <div className="flex items-center justify-between border-b border-line pb-3">
                        <span className="ds-number">{String(index + 1).padStart(2, "0")}</span>
                        <span className="badge badge-muted">{tx(release.en, release.fa)}</span>
                      </div>
                      <div className="mt-4 flex items-start gap-3.5">
                        <span className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-line bg-input">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={app.icon_url} alt={app.name} className="h-full w-full object-cover" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-[0.92rem] font-semibold text-fg">{app.name}</h3>
                          <div className="mt-1 truncate font-mono text-[0.64rem] text-faint">{app.package_name}</div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.66rem] text-muted">
                            {category ? <span>{tx(category.en, category.fa)}</span> : null}
                            {app.current_version ? <span>· v{app.current_version}</span> : null}
                          </div>
                        </div>
                      </div>
                      <p className="mt-4 line-clamp-3 flex-1 text-xs leading-6 text-muted">
                        {app.description || tx("An application covered by ARION.", "یک اپلیکیشن تحت پوشش ARION.")}
                      </p>
                      <div className="mt-5 flex items-center justify-between gap-2 border-t border-line pt-4">
                        {primaryUrl ? (
                          <a href={primaryUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm gap-1.5">
                            {tx("Get app", "دریافت اپ")}
                            <ExternalLink size={13} />
                          </a>
                        ) : (
                          <span className="text-[0.68rem] text-faint">{tx("Coming soon", "به‌زودی")}</span>
                        )}
                        <span className="inline-flex items-center gap-1.5 text-[0.64rem] text-faint">
                          <BadgeCheck size={13} className="text-accent" />
                          {tx("Uses ARION", "با حساب ARION")}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            <p className="mt-6 flex items-start gap-2 text-[0.68rem] leading-5 text-faint">
              <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-ok" />
              {tx("Only applications covered by ARION are included. Every covered app is listed on this page.", "فقط اپلیکیشن‌های تحت پوشش ARION در این فهرست قرار دارند. همه اپلیکیشن‌های تحت پوشش در همین صفحه معرفی می‌شوند.")}
            </p>
          </div>
        </section>

        {/* Tools: account benefits + how it works */}
        <section id="tools" className="scroll-mt-20 border-b border-line">
          <div className="mx-auto w-full max-w-[1100px] px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="max-w-2xl">
              <div className="ds-kicker-row">{tx("02 / Tools", "۰۲ / ابزارها")}</div>
              <h2 className="ds-hero-title mt-3 text-3xl text-fg sm:text-[2.3rem]">
                {tx("ARION tools", "ابزارهای ARION")}
              </h2>
              <p className="mt-3 text-sm leading-7 text-muted">
                {tx(
                  "Everything your covered apps share, in one place — from your account and connected apps to progress and support.",
                  "همه‌چیز مشترک میان اپلیکیشن‌های تحت پوشش، در یک جا — از حساب و اپ‌های متصل تا پیشرفت و پشتیبانی.",
                )}
              </p>
            </div>

            <div className="mt-10 grid gap-x-10 sm:grid-cols-2">
              {benefits.map((b, i) => {
                const Icon = b.icon;
                return (
                  <div key={b.title} className="flex items-start gap-4 border-t border-line py-5">
                    <span className="ds-number pt-1">{String(i + 1).padStart(2, "0")}</span>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-input text-accent">
                      <Icon size={16} />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold leading-6 text-fg">{b.title}</h3>
                      <p className="mt-1 text-xs leading-6 text-muted">{b.text}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div id="how-it-works" className="mt-10 scroll-mt-20 border-t border-line pt-8">
              <div className="ds-kicker-row">{tx("How it works", "چطور کار می‌کند")}</div>
              <div className="mt-6 grid gap-6 sm:grid-cols-3">
                {steps.map((step, i) => {
                  const Icon = step.icon;
                  return (
                    <div key={step.title} className="flex items-start gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-input text-accent">
                        <Icon size={14} />
                      </span>
                      <div className="min-w-0">
                        <h3 className="flex items-baseline gap-2 text-xs font-semibold text-fg">
                          <span className="ds-number">{String(i + 1).padStart(2, "0")}</span>
                          {step.title}
                        </h3>
                        <p className="mt-1 text-xs leading-6 text-muted">{step.text}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-8 flex items-start gap-2 border-t border-line pt-5 text-[0.68rem] leading-5 text-faint">
                <ShieldCheck size={13} className="mt-0.5 shrink-0 text-accent" />
                {tx(
                  "Your ARION account is used only inside the covered apps and the ARION portal. Your phone number is never shown publicly.",
                  "حساب ARION شما فقط داخل اپلیکیشن‌های تحت پوشش و پرونده ARION استفاده می‌شود. شماره تلفن شما هرگز به‌صورت عمومی نمایش داده نمی‌شود.",
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Account preview + CTA — borderless, lower on the page */}
        <section id="account" className="scroll-mt-20 border-b border-line">
          <div className="mx-auto grid w-full max-w-[1100px] gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:items-center lg:gap-16 lg:px-8 lg:py-20">
            <div>
              <div className="ds-kicker-row">{tx("Your account", "حساب کاربری")}</div>
              <h2 className="ds-hero-title mt-3 text-3xl text-fg sm:text-[2.3rem]">
                {tx("Your ARION account at a glance.", "نگاه سریع به حساب ARION شما.")}
              </h2>
              <p className="mt-4 max-w-md text-sm leading-7 text-muted">
                {tx(
                  "One account keeps your apps, progress and support together so you can move between covered apps without starting over.",
                  "یک حساب، اپ‌ها، پیشرفت و پشتیبانی شما را کنار هم نگه می‌دارد تا بدون شروع دوباره بین اپ‌های تحت پوشش جابه‌جا شوید.",
                )}
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link href="/account/register/" className="btn btn-primary btn-lg gap-2">
                  {tx("Create account", "ساخت حساب")}
                  <ArrowRight size={16} className="rtl:rotate-180" />
                </Link>
                <Link href="/account/login/" className="btn btn-secondary btn-lg">
                  {tx("Sign in", "ورود")}
                </Link>
              </div>
              <p className="mt-5 flex items-center gap-2 text-[0.66rem] text-faint">
                <CheckCircle2 size={13} className="shrink-0 text-ok" />
                {tx("Your account, apps and progress in one secure place.", "حساب، اپ‌ها و پیشرفت شما در یک جای امن.")}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-x-8">
              {previewRows.map((row) => (
                <div key={row.n} className="border-t border-line py-5">
                  <div className="flex items-center gap-2 text-[0.68rem] text-muted">
                    <span className="ds-number">{row.n}</span>
                    <row.icon size={14} className="text-accent" />
                    <span>{row.label}</span>
                  </div>
                  <div className="mt-2 text-sm font-semibold text-fg">{row.value}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </PublicShell>
  );
}
