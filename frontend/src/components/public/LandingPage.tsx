"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  ExternalLink,
  LayoutDashboard,
  LifeBuoy,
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
      title: tx("Support", "پشتیبانی"),
      text: tx("Send a request and follow the reply in one place.", "درخواست بفرستید و پاسخ را در یک جا دنبال کنید."),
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
            <p className="mx-auto mt-5 max-w-xl text-sm leading-8 text-muted sm:text-[0.95rem]">
              {tx(
                "Sign in once, keep your achievements and play time together, and get support in one place.",
                "یک‌بار وارد شوید، دستاوردها و زمان استفاده خود را یک‌جا داشته باشید و در یک جا پشتیبانی بگیرید.",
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
            <div className="mt-8 grid gap-4 sm:grid-cols-3">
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
      </main>

      <PublicFooter />
    </PublicShell>
  );
}
