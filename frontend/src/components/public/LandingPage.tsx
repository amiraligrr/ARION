"use client";

import Link from "next/link";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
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

export function LandingPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const apps = useApi<{ items: PublicApp[] }>("/public/apps");
  const items = apps.data?.items ?? [];
  const firstApp = items[0];

  const benefits: Array<{ icon: typeof UserRound; title: string; text: string; tag: string }> = [
    {
      icon: UserRound,
      title: tx("One account for every covered app", "یک حساب برای همه اپلیکیشن‌های تحت پوشش"),
      text: tx("Create your ARION account once and use it across every application covered by ARION.", "یک‌بار حساب ARION خود را بسازید و در همه اپلیکیشن‌های تحت پوشش ARION از آن استفاده کنید."),
      tag: tx("Account", "حساب"),
    },
    {
      icon: Smartphone,
      title: tx("See your connected apps", "اپلیکیشن‌های متصل خود را ببینید"),
      text: tx("Your portal shows which apps are linked to your account, the permissions you gave them and when each was last active.", "پرونده کاربری شما نشان می‌دهد کدام اپ‌ها به حسابتان متصل هستند، چه دسترسی داده‌اید و آخرین فعالیت هرکدام چه زمانی بوده."),
      tag: tx("Apps", "اپ‌ها"),
    },
    {
      icon: Trophy,
      title: tx("Achievements & points", "دستاوردها و امتیازها"),
      text: tx("Follow your progress across covered apps and collect points and achievements as you use them.", "پیشرفت خود را در اپلیکیشن‌های تحت پوشش دنبال کنید و با استفاده از آن‌ها امتیاز و دستاورد جمع کنید."),
      tag: tx("Progress", "پیشرفت"),
    },
    {
      icon: Medal,
      title: tx("Leaderboard — only if you opt in", "جدول امتیازات — فقط با رضایت شما"),
      text: tx("You are hidden by default. If you choose to join, only your display name, username and points are shown.", "شما به‌صورت پیش‌فرض نمایش داده نمی‌شوید. اگر خودتان بخواهید، فقط نام نمایشی، نام کاربری و امتیازتان نمایش داده می‌شود."),
      tag: tx("Optional", "اختیاری"),
    },
    {
      icon: LifeBuoy,
      title: tx("Support in one place", "پشتیبانی در یک جا"),
      text: tx("Send a request from the portal or a covered app and follow all replies in a single conversation.", "از پرونده کاربری یا اپلیکیشن‌های تحت پوشش درخواست بفرستید و همه پاسخ‌ها را در یک گفتگو دنبال کنید."),
      tag: tx("Support", "پشتیبانی"),
    },
    {
      icon: ShieldCheck,
      title: tx("You stay in control", "کنترل دست شماست"),
      text: tx("Review your sessions, disconnect an app at any time or request deletion of your account and data.", "نشست‌های خود را ببینید، هر زمان اپلیکیشنی را قطع کنید یا حذف حساب و داده‌های خود را درخواست دهید."),
      tag: tx("Privacy", "حریم خصوصی"),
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

  return (
    <PublicShell>
      <PublicHeader />

      <main>
        {/* Hero */}
        <section id="overview" className="scroll-mt-20 border-b border-line">
          <div className="mx-auto grid w-full max-w-[1240px] items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.06fr_0.94fr] lg:gap-16 lg:px-8 lg:py-24">
            <div>
              <div className="ds-chip mb-5 gap-2 border-white/20! bg-white/10! px-3.5! py-1.5! text-[0.7rem]!">
                <Sparkles size={13} className="text-accent" />
                {tx("One ARION account · Apps covered by ARION", "یک حساب ARION · اپلیکیشن‌های تحت پوشش ARION")}
              </div>
              <h1 className="ds-hero-title text-[2.6rem] text-fg sm:text-5xl lg:text-[3.9rem]">
                {tx("One account for", "یک حساب برای")}
                <span className="glass-highlight-text mt-1 block">{tx("every app covered by ARION.", "همه اپلیکیشن‌های تحت پوشش ARION.")}</span>
              </h1>
              <p className="mt-6 max-w-xl text-[0.92rem] leading-8 text-muted">
                {tx(
                  "ARION brings sign-in, connected apps, achievements and support into one place for the applications under its coverage. Only the apps owned and built by Amiraligrr are covered by ARION.",
                  "ARION ورود، اپلیکیشن‌های متصل، دستاوردها و پشتیبانی را برای اپلیکیشن‌های تحت پوشش خود در یک جا جمع می‌کند. فقط اپلیکیشن‌هایی که توسط Amiraligrr ساخته و مدیریت می‌شوند تحت پوشش ARION قرار دارند.",
                )}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link href="/account/register/" className="btn btn-primary btn-lg gap-2">
                  {tx("Create your account", "ساخت حساب کاربری")}
                  <ArrowRight size={16} className="rtl:rotate-180" />
                </Link>
                <Link href="/account/login/" className="btn btn-secondary btn-lg">
                  {tx("Sign in", "ورود به حساب")}
                </Link>
              </div>
              <div className="mt-8 grid max-w-xl grid-cols-3 gap-4 border-t border-line pt-5">
                {[
                  { value: tx("One", "یک"), label: tx("shared account", "حساب مشترک") },
                  { value: tx("Your apps", "اپ‌های شما"), label: tx("connected in one portal", "متصل در یک پرونده") },
                  { value: tx("Opt-in", "اختیاری"), label: tx("leaderboard & privacy", "جدول امتیازات و حریم خصوصی") },
                ].map((item) => (
                  <div key={item.label}>
                    <div className="text-sm font-semibold text-fg">{item.value}</div>
                    <div className="mt-1 text-[0.68rem] leading-5 text-muted">{item.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Account preview */}
            <div className="relative mx-auto w-full max-w-[460px]">
              <div className="panel overflow-hidden">
                <div className="flex items-center justify-between border-b border-line px-4 py-3 sm:px-5">
                  <div className="flex items-center gap-2">
                    <ArionMark size={20} />
                    <span className="ds-mono text-[0.66rem] uppercase tracking-wider text-muted">ARION / {tx("Account", "حساب")}</span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[0.65rem] text-ok">
                    <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                    {tx("Active", "فعال")}
                  </span>
                </div>
                <div className="p-4 sm:p-5">
                  <div className="flex items-center gap-3 border-b border-line pb-4">
                    <span className="ds-gradient-border flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl p-0.5">
                      <span className="flex h-full w-full items-center justify-center rounded-[14px] bg-white/10 text-white">
                        <UserRound size={20} />
                      </span>
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-fg">{tx("Your ARION account", "حساب ARION شما")}</div>
                      <div className="mt-0.5 text-[0.7rem] text-muted">{tx("Phone verified · one account for every covered app", "شماره تأییدشده · یک حساب برای همه اپ‌های تحت پوشش")}</div>
                    </div>
                  </div>

                  <div className="mt-1">
                    {[
                      { n: "01", icon: Smartphone, label: tx("Connected apps", "اپلیکیشن‌های متصل"), value: firstApp ? firstApp.name : tx("Ready", "آماده") },
                      { n: "02", icon: Trophy, label: tx("Achievements", "دستاوردها"), value: tx("Your progress", "پیشرفت شما") },
                      { n: "03", icon: Coins, label: tx("Points", "امتیازها"), value: tx("Shared balance", "موجودی مشترک") },
                      { n: "04", icon: LifeBuoy, label: tx("Support", "پشتیبانی"), value: tx("One inbox", "یک صندوق") },
                    ].map((row, idx) => (
                      <div key={row.n} className={`flex items-center gap-3 py-3.5 ${idx < 3 ? "border-b border-line" : ""}`}>
                        <span className="ds-number w-6">{row.n}</span>
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-input text-muted">
                          <row.icon size={14} />
                        </span>
                        <span className="min-w-0 flex-1 text-xs font-medium text-fg">{row.label}</span>
                        <span className="truncate text-[0.68rem] text-muted">{row.value}</span>
                      </div>
                    ))}
                  </div>

                  <Link href="/account/register/" className="btn btn-secondary btn-sm mt-4 w-full justify-between">
                    {tx("Open your ARION account", "باز کردن حساب ARION")}
                    <ArrowRight size={14} className="rtl:rotate-180" />
                  </Link>
                </div>
              </div>
              <p className="mt-3 flex items-center gap-2 text-[0.66rem] text-faint">
                <CheckCircle2 size={13} className="shrink-0 text-ok" />
                {tx("Your account, apps and progress in one secure place.", "حساب، اپ‌ها و پیشرفت شما در یک جای امن.")}
              </p>
            </div>
          </div>
        </section>

        {/* Covered applications */}
        <section id="ecosystem" className="scroll-mt-20 border-b border-line">
          <div className="mx-auto w-full max-w-[1240px] px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="ds-kicker-row">{tx("01 / Applications", "۰۱ / اپلیکیشن‌ها")}</div>
                <h2 className="ds-hero-title mt-3 text-3xl text-fg sm:text-[2.4rem]">
                  {tx("Applications covered by ARION", "اپلیکیشن‌های تحت پوشش ARION")}
                </h2>
                <p className="mt-4 text-sm leading-7 text-muted">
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
                  <div key={i} className="panel h-52 animate-pulse" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="panel mt-10 flex flex-col items-start gap-3 p-8 sm:flex-row sm:items-center">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-input text-accent">
                  <Smartphone size={20} />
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
          </div>
        </section>

        {/* Account benefits */}
        <section id="account" className="scroll-mt-20 border-b border-line">
          <div className="mx-auto grid w-full max-w-[1240px] gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[0.82fr_1.18fr] lg:gap-16 lg:px-8 lg:py-20">
            <div className="lg:sticky lg:top-24 lg:h-fit">
              <div className="ds-kicker-row">{tx("02 / Your account", "۰۲ / حساب کاربری")}</div>
              <h2 className="ds-hero-title mt-3 text-3xl text-fg sm:text-[2.4rem]">
                {tx("Everything your covered apps share, in one place.", "همه‌چیز مشترک میان اپلیکیشن‌های تحت پوشش، در یک جا.")}
              </h2>
              <p className="mt-4 max-w-md text-sm leading-7 text-muted">
                {tx(
                  "No need to remember separate logins for each app. Your ARION account keeps your apps, progress and support together.",
                  "نیازی نیست برای هر اپلیکیشن ورود جداگانه به یاد بسپارید. حساب ARION اپ‌ها، پیشرفت و پشتیبانی شما را کنار هم نگه می‌دارد.",
                )}
              </p>
              <Link href="/account/register/" className="btn btn-primary mt-6 gap-2">
                {tx("Create account", "ساخت حساب")}
                <ArrowRight size={15} className="rtl:rotate-180" />
              </Link>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {benefits.map((b, i) => {
                const Icon = b.icon;
                return (
                  <div key={b.title} className="ds-glass-soft ds-glass-hover flex flex-col p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="ds-number">{String(i + 1).padStart(2, "0")}</span>
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/35 via-fuchsia-500/20 to-cyan-400/25 text-white">
                        <Icon size={16} />
                      </span>
                    </div>
                    <h3 className="mt-4 text-[0.92rem] font-semibold leading-6 text-fg">{b.title}</h3>
                    <p className="mt-1.5 flex-1 text-xs leading-6 text-muted">{b.text}</p>
                    <span className="badge badge-purple mt-4 w-fit">{b.tag}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How it works / what ARION is */}
        <section id="how-it-works" className="scroll-mt-20 border-b border-line bg-panel-2/40">
          <div className="mx-auto w-full max-w-[1240px] px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="max-w-3xl">
              <div className="ds-kicker-row">{tx("03 / How it works", "۰۳ / چطور کار می‌کند")}</div>
              <h2 className="ds-hero-title mt-3 text-3xl text-fg sm:text-[2.4rem]">
                {tx("What ARION is, in simple words", "ARION به زبان ساده چیست؟")}
              </h2>
              <p className="mt-4 text-sm leading-7 text-muted">
                {tx(
                  "ARION is the shared account layer for the applications covered by it. It is a private layer for those apps — not a public store or marketplace.",
                  "ARION لایه حساب مشترک برای اپلیکیشن‌های تحت پوشش خود است. این پلتفرم یک لایه خصوصی برای همین اپلیکیشن‌هاست؛ فروشگاه عمومی یا بازارگاه نیست.",
                )}
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {steps.map((step, i) => {
                const Icon = step.icon;
                return (
                  <div key={step.title} className="ds-glass-soft ds-glass-hover p-5">
                    <div className="flex items-center justify-between">
                      <span className="ds-number">{String(i + 1).padStart(2, "0")}</span>
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/30 via-violet-500/25 to-fuchsia-500/25 text-white">
                        <Icon size={17} />
                      </span>
                    </div>
                    <h3 className="mt-4 text-sm font-semibold text-fg">{step.title}</h3>
                    <p className="mt-2 text-xs leading-6 text-muted">{step.text}</p>
                  </div>
                );
              })}
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              <div className="panel flex items-start gap-3 p-4">
                <Smartphone size={16} className="mt-0.5 shrink-0 text-accent" />
                <p className="text-xs leading-6 text-muted">
                  {tx(
                    "Only applications covered by ARION are included. Every covered app is listed on this page.",
                    "فقط اپلیکیشن‌های تحت پوشش ARION در این فهرست قرار دارند. همه اپلیکیشن‌های تحت پوشش در همین صفحه معرفی می‌شوند.",
                  )}
                </p>
              </div>
              <div className="panel flex items-start gap-3 p-4">
                <UserRound size={16} className="mt-0.5 shrink-0 text-accent" />
                <p className="text-xs leading-6 text-muted">
                  {tx(
                    "Your ARION account is used only inside the covered apps and the ARION portal. Your phone number is never shown publicly.",
                    "حساب ARION شما فقط داخل اپلیکیشن‌های تحت پوشش و پرونده ARION استفاده می‌شود. شماره تلفن شما هرگز به‌صورت عمومی نمایش داده نمی‌شود.",
                  )}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="mx-auto w-full max-w-[1240px]">
            <div className="ds-gradient-border">
              <div className="flex flex-col items-start justify-between gap-6 p-7 sm:p-10 md:flex-row md:items-center">
                <div>
                  <div className="ds-kicker-row">{tx("Start here", "از اینجا شروع کنید")}</div>
                  <h2 className="mt-3 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
                    {tx("Your ARION account is ready when you are.", "حساب ARION شما هر زمان آماده است.")}
                  </h2>
                  <p className="mt-2 max-w-xl text-xs leading-6 text-muted">
                    {tx("Create your account and keep every app covered by ARION in one place.", "حساب خود را بسازید و همه اپلیکیشن‌های تحت پوشش ARION را در یک جا نگه دارید.")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link href="/account/register/" className="btn btn-primary btn-lg gap-2">
                    {tx("Create free account", "ساخت حساب رایگان")}
                    <ArrowRight size={16} className="rtl:rotate-180" />
                  </Link>
                  <Link href="/account/login/" className="btn btn-secondary btn-lg">
                    {tx("Sign in", "ورود")}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </PublicShell>
  );
}
