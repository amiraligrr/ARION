"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Coins,
  ExternalLink,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trophy,
  UserRound,
} from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { PublicApp } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { PublicFooter, PublicHeader, PublicShell } from "@/components/public/SiteChrome";

const RELEASE_LABEL: Record<string, { en: string; fa: string }> = {
  released: { en: "Available", fa: "منتشرشده" },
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
  health: { en: "Health", fa: "سلامت" },
  social: { en: "Social", fa: "اجتماعی" },
  other: { en: "App", fa: "اپلیکیشن" },
};

export function LandingPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const apps = useApi<{ items: PublicApp[] }>("/public/apps");
  const items = apps.data?.items ?? [];
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let alive = true;
    api<{ user: unknown }>("/account/me", { skipAuthEvent: true })
      .then(() => { if (alive) setSignedIn(true); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const pillars = [
    {
      icon: UserRound,
      title: tx("Register once, sign in everywhere", "یک‌بار ثبت‌نام، همه‌جا ورود"),
      text: tx(
        "Create your ARION account with your mobile number and verification code, then use “Sign in with ARION” in every covered app. No need to create a separate account in each app.",
        "حساب ARION را با شماره موبایل و کد تأیید بسازید و در هر اپلیکیشن تحت پوشش با گزینهٔ «ورود با ARION» وارد شوید. دیگر لازم نیست در هر اپ حساب جدیدی بسازید.",
      ),
    },
    {
      icon: Trophy,
      title: tx("See your progress in one place", "پیشرفتت را یک‌جا ببین"),
      text: tx(
        "Achievements, points and play time from each app are gathered in your portal so you can see how far you have come in every app.",
        "دستاوردها، امتیازها و زمان استفاده از هر اپ در پروندهٔ کاربری شما جمع می‌شود تا ببینید در هر اپ چقدر پیش رفته‌اید.",
      ),
    },
    {
      icon: LifeBuoy,
      title: tx("Support and access control", "پشتیبانی و کنترل دسترسی"),
      text: tx(
        "Send a support request from your portal and follow the reply. Review which apps can access your account and revoke any of them whenever you want.",
        "از داخل پروندهٔ کاربری درخواست پشتیبانی بفرستید و پاسخ را دنبال کنید؛ ببینید کدام اپ‌ها به حسابتان دسترسی دارند و هر زمان خواستید آن را لغو کنید.",
      ),
    },
  ];

  const steps = [
    {
      number: tx("1", "۱"),
      title: tx("Create your account", "حساب بساز"),
      text: tx(
        "Enter your mobile number, verify the code, and choose your name and username. Registration takes only a couple of minutes.",
        "شماره موبایل را وارد کنید، کد تأیید را بزنید و نام و نام کاربری خود را انتخاب کنید. ثبت‌نام فقط چند دقیقه طول می‌کشد.",
      ),
    },
    {
      number: tx("2", "۲"),
      title: tx("Sign in to apps with ARION", "با ARION وارد اپ شو"),
      text: tx(
        "Tap “Sign in with ARION” in any covered app and approve the requested access. Apps also work offline and without an account.",
        "در اپلیکیشن‌های تحت پوشش روی «ورود با ARION» بزنید و دسترسی‌های لازم را تأیید کنید. اپ‌ها بدون حساب و حتی آفلاین هم کار می‌کنند.",
      ),
    },
    {
      number: tx("3", "۳"),
      title: tx("Manage everything from your portal", "همه‌چیز را مدیریت کن"),
      text: tx(
        "From your ARION portal, review connected apps, achievements, play time, points, security and support in one calm place.",
        "از پروندهٔ کاربری، اپ‌های متصل، دستاوردها، زمان استفاده، امتیازها، امنیت و پشتیبانی را یک‌جا و منظم ببینید.",
      ),
    },
  ];

  const features = [
    {
      icon: UserRound,
      title: tx("One account", "یک حساب"),
      text: tx("Use the same ARION account across every covered app.", "با یک حساب ARION در همه اپ‌های تحت پوشش وارد شوید."),
    },
    {
      icon: Trophy,
      title: tx("Achievements & play time", "دستاوردها و زمان استفاده"),
      text: tx("See your achievements and how long you used each app.", "دستاوردها و زمان استفاده خود در هر اپ را ببینید."),
    },
    {
      icon: LifeBuoy,
      title: tx("Central support", "پشتیبانی متمرکز"),
      text: tx("Send a request and follow the reply in one place.", "درخواست بفرستید و پاسخ را در یک جا دنبال کنید."),
    },
    {
      icon: Coins,
      title: tx("Points & leaderboard", "امتیاز و رتبه‌بندی"),
      text: tx(
        "Earn points for activity in covered apps, review your point history and follow your place on the leaderboard.",
        "با فعالیت در اپ‌های تحت پوشش امتیاز جمع کنید، تاریخچهٔ امتیازها را ببینید و جایگاه خود را در جدول رتبه‌بندی دنبال کنید.",
      ),
    },
    {
      icon: ShieldCheck,
      title: tx("Privacy & permissions", "حریم خصوصی و دسترسی‌ها"),
      text: tx(
        "Each app connects only after you approve it. Review your connected apps and revoke access whenever you want.",
        "هر اپ فقط بعد از تأیید شما به حسابتان متصل می‌شود. فهرست اپ‌های متصل را ببینید و هر زمان خواستید دسترسی را لغو کنید.",
      ),
    },
    {
      icon: KeyRound,
      title: tx("Secure sign-in", "ورود امن"),
      text: tx(
        "Sign in with a one-time mobile code and approve app access in the browser. Your ARION password is never entered inside apps.",
        "ورود با کد یک‌بارمصرف موبایل و تأیید دسترسی اپ‌ها در مرورگر انجام می‌شود؛ رمز حساب ARION هرگز داخل اپلیکیشن‌ها وارد نمی‌شود.",
      ),
    },
  ];

  const faqs = [
    {
      question: tx("What exactly is ARION?", "ARION دقیقاً چیست؟"),
      answer: tx(
        "ARION is one shared account and a central place for progress and support across a set of covered applications. Its full name is Amiraligrr Resource & Intelligence Operations Network.",
        "ARION یک حساب مشترک و مرکز مدیریت پیشرفت و پشتیبانی برای مجموعه‌ای از اپلیکیشن‌های تحت پوشش است. نام کامل آن Amiraligrr Resource & Intelligence Operations Network است.",
      ),
    },
    {
      question: tx("Why use one shared account instead of separate accounts?", "چرا به‌جای چند حساب، یک حساب مشترک؟"),
      answer: tx(
        "You register once and can sign in to every covered app. Your achievements and play time appear together in your portal, and there is one support path for all apps instead of scattered accounts.",
        "با یک‌بار ثبت‌نام در همهٔ اپ‌های تحت پوشش وارد می‌شوید، دستاوردها و زمان استفاده‌تان یک‌جا نمایش داده می‌شود و به‌جای حساب‌های پراکنده، یک مسیر پشتیبانی واحد دارید.",
      ),
    },
    {
      question: tx("Does creating an ARION account cost anything?", "ساخت حساب ARION هزینه دارد؟"),
      answer: tx(
        "Creating an ARION account is free. If an app offers a special feature or subscription, that app shows its own terms clearly inside the app.",
        "ساخت حساب ARION رایگان است. اگر اپلیکیشنی قابلیت یا اشتراک ویژه‌ای داشته باشد، شرایط آن را همان اپ به‌صورت شفاف نشان می‌دهد.",
      ),
    },
    {
      question: tx("Can I use the apps without an ARION account?", "آیا بدون حساب ARION هم می‌توانم از اپ‌ها استفاده کنم؟"),
      answer: tx(
        "Yes. Covered apps work without an account and offline. Signing in with ARION is optional and adds things like shared progress, achievements, points and central support.",
        "بله. اپلیکیشن‌های تحت پوشش بدون نیاز به حساب و حتی آفلاین کار می‌کنند. ورود با ARION اختیاری است و امکاناتی مثل پیشرفت مشترک، دستاوردها، امتیازها و پشتیبانی متمرکز را فعال می‌کند.",
      ),
    },
    {
      question: tx("How are my privacy and app permissions handled?", "حریم خصوصی و دسترسی‌های من چگونه مدیریت می‌شود؟"),
      answer: tx(
        "Each app connects to your account only after you approve it. You can see all connected apps in your portal and revoke any permission at any time. Your ARION password is never shared with apps.",
        "هر اپ فقط پس از تأیید شما به حسابتان متصل می‌شود. می‌توانید فهرست اپ‌های متصل را در پروندهٔ کاربری ببینید و هر زمان دسترسی هر کدام را لغو کنید. رمز ARION شما در اختیار اپ‌ها قرار نمی‌گیرد.",
      ),
    },
    {
      question: tx("What should I do if I have a problem in an app?", "اگر در یکی از اپ‌ها مشکلی پیش بیاید چه کنم؟"),
      answer: tx(
        "Send a request from the support section of your portal and follow the reply from the support team in one place. If an account is restricted, the reason and duration are shown and you can submit a support request.",
        "از بخش پشتیبانی پروندهٔ کاربری درخواست بفرستید و پاسخ تیم پشتیبانی را همان‌جا دنبال کنید. اگر حسابی محدود شده باشد، دلیل و مدت آن نمایش داده می‌شود و می‌توانید درخواست پشتیبانی ثبت کنید.",
      ),
    },
  ];

  return (
    <PublicShell>
      <PublicHeader />

      <main>
        {/* Simple hero */}
        <section id="overview" className="landing-hero relative scroll-mt-20 overflow-hidden">
          <div className="hero-orb start-[6%] top-[-18%] h-64 w-64 bg-violet-400/25 sm:h-80 sm:w-80" />
          <div className="hero-orb end-[4%] top-[10%] h-56 w-56 bg-sky-300/20 sm:h-72 sm:w-72" />
          <div className="relative mx-auto w-full max-w-3xl px-4 pb-14 pt-14 text-center sm:px-6 sm:pb-20 sm:pt-20">
            <div className="ds-chip mx-auto mb-5 w-fit gap-1.5 px-3! py-1! text-[0.68rem]!">
              <Sparkles size={12} className="text-accent" />
              {tx("One account for every covered app", "یک حساب برای همه اپ‌های تحت پوشش")}
            </div>
            <h1 className="ds-hero-title text-[2.15rem] text-fg sm:text-[3.1rem]">
              {tx("One simple account for", "یک حساب ساده برای")}
              <span className="glass-highlight-text mt-1.5 block">{tx("all your ARION apps.", "همه اپ‌های ARION.")}</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-sm leading-8 text-muted sm:text-[0.95rem]">
              {tx(
                "ARION is the shared account for covered apps: register once, sign in everywhere, and keep your achievements, play time, points and support together in one portal.",
                "ARION حساب مشترک اپ‌های تحت پوشش است؛ یک‌بار ثبت‌نام می‌کنید، در همه اپ‌ها وارد می‌شوید و دستاوردها، زمان استفاده، امتیازها و پشتیبانی‌تان را یک‌جا در پروندهٔ کاربری می‌بینید.",
              )}
            </p>
            <div className="mt-7 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
              {signedIn ? (
                <>
                  <Link href="/portal/" className="btn btn-primary btn-lg justify-center gap-2">
                    <LayoutDashboard size={17} />
                    {tx("Open your portal", "ورود به پرونده کاربری")}
                    <ArrowRight size={16} className="rtl:rotate-180" />
                  </Link>
                  <a href="#ecosystem" className="btn btn-secondary btn-lg justify-center">
                    {tx("Explore applications", "مشاهده اپلیکیشن‌ها")}
                  </a>
                </>
              ) : (
                <>
                  <Link href="/account/register/" className="btn btn-primary btn-lg justify-center gap-2">
                    {tx("Create your account", "ساخت حساب کاربری")}
                    <ArrowRight size={16} className="rtl:rotate-180" />
                  </Link>
                  <Link href="/account/login/" className="btn btn-secondary btn-lg justify-center">
                    {tx("Sign in", "ورود به حساب")}
                  </Link>
                </>
              )}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[0.68rem] text-muted">
              {[
                tx("Phone verified", "تأیید با شماره تلفن"),
                tx("Private by default", "حریم خصوصی پیش‌فرض"),
                tx("Free to create", "ساخت حساب رایگان"),
              ].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <CheckCircle2 size={13} className="text-ok" />
                  {item}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* What is ARION */}
        <section id="about" className="scroll-mt-20 border-t border-line/60">
          <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
            <div className="mx-auto max-w-2xl text-center">
              <span className="ds-chip mx-auto mb-4 w-fit gap-1.5">
                <HelpCircle size={12} className="text-accent" />
                {tx("What is ARION?", "ARION چیست؟")}
              </span>
              <h2 className="ds-hero-title text-[1.7rem] text-fg sm:text-[2rem]">
                {tx("One account that connects your apps — and keeps everything together.", "یک حساب که اپ‌هایت را به هم وصل می‌کند و همه‌چیز را یک‌جا نگه می‌دارد.")}
              </h2>
              <p className="mt-3 text-[0.7rem] font-medium tracking-wide text-faint" dir="ltr">
                ARION (Amiraligrr Resource &amp; Intelligence Operations Network)
              </p>
              <p className="mt-4 text-xs leading-7 text-muted sm:text-sm">
                {tx(
                  "ARION is the shared account, progress and support layer for applications covered by ARION. Instead of creating a separate account in every app, you register once with your mobile number and use the same account across all covered apps. Your achievements, play time and points are gathered in your portal, and support has one clear path.",
                  "ARION لایهٔ مشترک حساب، پیشرفت و پشتیبانی برای اپلیکیشن‌های تحت پوشش است. به‌جای ساختن حساب جداگانه در هر اپ، یک‌بار با شماره موبایل ثبت‌نام می‌کنید و در همهٔ اپ‌های تحت پوشش با همان حساب وارد می‌شوید. دستاوردها، زمان استفاده و امتیازهای شما در پروندهٔ کاربری ARION جمع می‌شود و پشتیبانی هم یک مسیر روشن و واحد دارد.",
                )}
              </p>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {pillars.map((item) => (
                <article key={item.title} className="ds-glass ds-glass-hover flex flex-col items-center p-6 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-line/70 bg-input text-accent">
                    <item.icon size={19} />
                  </span>
                  <h3 className="mt-4 text-sm font-semibold text-fg">{item.title}</h3>
                  <p className="mt-2 text-xs leading-6 text-muted">{item.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Covered applications */}
        <section id="ecosystem" className="scroll-mt-20 border-t border-line/60">
          <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
            <div className="mx-auto max-w-xl text-center">
              <h2 className="ds-hero-title text-[1.7rem] text-fg sm:text-[2rem]">
                {tx("Covered applications", "اپلیکیشن‌های تحت پوشش")}
              </h2>
              <p className="mt-2.5 text-xs leading-6 text-muted sm:text-sm">
                {tx(
                  "Applications that use your ARION account.",
                  "اپلیکیشن‌هایی که از حساب ARION شما استفاده می‌کنند.",
                )}
              </p>
              {items.length > 0 ? (
                <span className="ds-chip mx-auto mt-3 w-fit gap-1.5">
                  <span className="status-dot status-dot-ok" />
                  {tx(`${items.length} covered app${items.length === 1 ? "" : "s"}`, `${items.length.toLocaleString("fa-IR")} اپلیکیشن تحت پوشش`)}
                </span>
              ) : null}
            </div>

            {apps.loading && !apps.data ? (
              <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="panel h-52 animate-pulse" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="ds-glass mt-8 flex flex-col items-center gap-2.5 p-8 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-input text-accent">
                  <Smartphone size={20} />
                </span>
                <div className="text-sm font-semibold text-fg">{tx("Applications are coming soon", "اپلیکیشن‌ها به‌زودی اضافه می‌شوند")}</div>
                <p className="max-w-sm text-xs leading-6 text-muted">
                  {tx("Create your ARION account now and sign in when apps join.", "همین حالا حساب ARION خود را بسازید و با اضافه‌شدن اپ‌ها وارد شوید.")}
                </p>
              </div>
            ) : (
              <div className={`mt-8 grid gap-4 ${items.length === 1 ? "mx-auto max-w-sm" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
                {items.map((app) => {
                  const release = RELEASE_LABEL[app.release_status] ?? { en: app.release_status, fa: app.release_status };
                  const category = app.category ? CATEGORY_LABEL[app.category] ?? { en: app.category, fa: app.category } : null;
                  const primaryUrl = app.bazaar_url || app.myket_url || app.website_url;
                  return (
                    <article key={app.app_id} className="ds-glass ds-glass-hover flex flex-col p-5">
                      <div className="flex items-center gap-3.5">
                        <span className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-line/70 bg-input">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={app.icon_url} alt={app.name} loading="lazy" className="h-full w-full object-cover" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-[0.95rem] font-semibold text-fg">{app.name}</h3>
                          <div className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-[0.66rem] text-muted">
                            {category ? <span>{tx(category.en, category.fa)}</span> : null}
                            {category ? <span className="text-faint">·</span> : null}
                            <span>{tx(release.en, release.fa)}</span>
                          </div>
                        </div>
                      </div>
                      <p className="mt-4 line-clamp-2 flex-1 text-xs leading-6 text-muted">
                        {app.description || tx("An application covered by ARION.", "یک اپلیکیشن تحت پوشش ARION.")}
                      </p>
                      <div className="mt-4 border-t border-line/60 pt-3.5">
                        {primaryUrl ? (
                          <a href={primaryUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm w-full justify-center gap-1.5">
                            {tx("Get app", "دریافت اپ")}
                            <ExternalLink size={13} />
                          </a>
                        ) : (
                          <span className="flex h-8 items-center justify-center rounded-full border border-line/70 text-[0.68rem] text-faint">
                            {tx("Coming soon", "به‌زودی")}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-20 border-t border-line/60">
          <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
            <div className="mx-auto max-w-xl text-center">
              <span className="ds-chip mx-auto mb-4 w-fit gap-1.5">
                <Sparkles size={12} className="text-accent" />
                {tx("How it works", "چطور کار می‌کند؟")}
              </span>
              <h2 className="ds-hero-title text-[1.7rem] text-fg sm:text-[2rem]">
                {tx("Start in three simple steps", "شروع در سه قدم ساده")}
              </h2>
              <p className="mt-2.5 text-xs leading-6 text-muted sm:text-sm">
                {tx(
                  "No complicated setup; from creating your account to using it in apps takes only a few minutes.",
                  "بدون تنظیمات پیچیده؛ از ساخت حساب تا استفاده در اپ‌ها فقط چند دقیقه طول می‌کشد.",
                )}
              </p>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {steps.map((step) => (
                <article key={step.number} className="ds-glass ds-glass-hover relative flex flex-col p-6">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-line/70 bg-input text-sm font-extrabold text-accent">
                    {step.number}
                  </span>
                  <h3 className="mt-4 text-sm font-semibold text-fg">{step.title}</h3>
                  <p className="mt-2 text-xs leading-6 text-muted">{step.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 border-t border-line/60">
          <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
            <div className="mx-auto max-w-xl text-center">
              <h2 className="ds-hero-title text-[1.7rem] text-fg sm:text-[2rem]">
                {tx("Everything in one place", "همه‌چیز در یک جا")}
              </h2>
              <p className="mt-2.5 text-xs leading-6 text-muted sm:text-sm">
                {tx("Simple, private and shared across your apps.", "ساده، خصوصی و مشترک میان همه اپ‌های شما.")}
              </p>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map((f) => (
                <article key={f.title} className="ds-glass ds-glass-hover flex flex-col items-center p-6 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-line/70 bg-input text-accent">
                    <f.icon size={19} />
                  </span>
                  <h3 className="mt-4 text-sm font-semibold text-fg">{f.title}</h3>
                  <p className="mt-1.5 text-xs leading-6 text-muted">{f.text}</p>
                </article>
              ))}
            </div>
            <div className="mt-8 flex flex-col items-center justify-center gap-2.5 rounded-3xl border border-line/70 bg-white/[0.03] px-5 py-5 text-center sm:flex-row sm:gap-4">
              <span className="inline-flex items-center gap-2 text-xs text-muted">
                <Clock3 size={14} className="text-accent" />
                {tx("See your play time and achievements after every update.", "زمان استفاده و دستاوردهای خود را بعد از هر استفاده ببینید.")}
              </span>
              <Link href="/portal/" className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-accent hover:underline">
                {tx("Open the portal", "ورود به پرونده کاربری")}
                <ArrowRight size={13} className="rtl:rotate-180" />
              </Link>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 border-t border-line/60">
          <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
            <div className="mx-auto max-w-xl text-center">
              <span className="ds-chip mx-auto mb-4 w-fit gap-1.5">
                <HelpCircle size={12} className="text-accent" />
                {tx("Frequently asked questions", "پرسش‌های رایج")}
              </span>
              <h2 className="ds-hero-title text-[1.7rem] text-fg sm:text-[2rem]">
                {tx("You may be wondering…", "شاید این‌ها را بپرسید")}
              </h2>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {faqs.map((item) => (
                <article key={item.question} className="ds-glass p-5 text-start">
                  <h3 className="text-[0.86rem] font-semibold leading-6 text-fg">{item.question}</h3>
                  <p className="mt-2 text-xs leading-6 text-muted">{item.answer}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="border-t border-line/60">
          <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
            <div className="ds-glass-strong relative overflow-hidden rounded-[30px] px-5 py-8 text-center sm:px-10 sm:py-10">
              <div className="hero-orb start-[8%] top-[-30%] h-48 w-48 bg-violet-500/25" />
              <div className="hero-orb end-[8%] bottom-[-40%] h-48 w-48 bg-cyan-400/20" />
              <div className="relative">
                <h2 className="ds-hero-title text-[1.55rem] text-fg sm:text-[1.9rem]">
                  {tx("Ready to manage all your apps with one account?", "آماده‌ای همهٔ اپ‌هایت را با یک حساب مدیریت کنی؟")}
                </h2>
                <p className="mx-auto mt-3 max-w-lg text-xs leading-6 text-muted sm:text-sm">
                  {tx(
                    "Create your ARION account now, or sign in if you already have one.",
                    "همین حالا حساب ARION خود را بسازید یا اگر از قبل دارید وارد شوید.",
                  )}
                </p>
                <div className="mt-6 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
                  {signedIn ? (
                    <Link href="/portal/" className="btn btn-primary btn-lg justify-center gap-2">
                      <LayoutDashboard size={17} />
                      {tx("Open your portal", "ورود به پرونده کاربری")}
                      <ArrowRight size={16} className="rtl:rotate-180" />
                    </Link>
                  ) : (
                    <>
                      <Link href="/account/register/" className="btn btn-primary btn-lg justify-center gap-2">
                        {tx("Create your account", "ساخت حساب کاربری")}
                        <ArrowRight size={16} className="rtl:rotate-180" />
                      </Link>
                      <Link href="/account/login/" className="btn btn-secondary btn-lg justify-center">
                        {tx("Sign in", "ورود به حساب")}
                      </Link>
                    </>
                  )}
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
