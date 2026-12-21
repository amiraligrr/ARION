"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useAuth } from "@/components/providers";
import { ArionLogo } from "@/components/brand/Logo";
import { PrefsToggles } from "@/components/public/Prefs";

function LoginContent() {
  const { t, lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const { user, loading, login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedNext = searchParams.get("next") || "/owner/";
  const next = requestedNext.startsWith("/owner") ? requestedNext : "/owner/";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, router, next]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError(t("login.invalidCredentials"));
      return;
    }
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      router.replace(next);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) setError(t("error.rateLimited"));
        else if (err.status === 401) setError(t("login.invalidCredentials"));
        else if (err.status === 0) setError(t("error.network"));
        else setError(err.message);
      } else {
        setError(t("error.generic"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const features = [
    tx("Analytics, events and app health in one console", "تحلیل، رویدادها و وضعیت اپلیکیشن‌ها در یک کنسول"),
    tx("Identity, connected apps, achievements and gamification", "هویت، اپلیکیشن‌های متصل، دستاوردها و گیمیفیکیشن"),
    tx("Remote config, internal promotion, support and operations", "تنظیمات از راه دور، تبلیغات داخلی، پشتیبانی و عملیات"),
  ];

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="app-bg" />
      <div className="ds-public-grid pointer-events-none fixed inset-0 z-[-1]" />

      <div className="absolute end-4 top-4 z-20 flex items-center gap-2 sm:end-6 sm:top-6">
        <PrefsToggles compact />
      </div>

      <div className="relative z-10 mx-auto grid min-h-screen w-full max-w-[1240px] items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.04fr_0.96fr] lg:px-8">
        {/* Editorial left */}
        <div className="hidden lg:block">
          <Link href="/" className="inline-flex">
            <ArionLogo size={42} subtitle={tx("Apps covered by ARION", "اپلیکیشن‌های تحت پوشش ARION")} />
          </Link>
          <div className="ds-kicker-row mt-12">{tx("ARION · Owner control center", "ARION · مرکز کنترل مالک")}</div>
          <h1 className="ds-hero-title mt-4 max-w-2xl text-[2.7rem] text-fg xl:text-[3.1rem]">
            {t("login.heroTitle")}
            <span className="mt-1 block text-accent">{t("login.heroTitleAccent")}</span>
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-8 text-muted">
            {tx(
              "The private control center for the applications covered by ARION — one place to manage analytics, configuration, identity, support and the official Android SDK.",
              "مرکز کنترل خصوصی برای اپلیکیشن‌های تحت پوشش ARION — یک جا برای مدیریت تحلیل، تنظیمات، هویت، پشتیبانی و SDK رسمی اندروید.",
            )}
          </p>

          <ol className="mt-10 max-w-lg border-t border-line">
            {features.map((f, i) => (
              <li key={f} className="grid grid-cols-[2.2rem_1.5rem_1fr] items-start gap-3 border-b border-line py-4">
                <span className="ds-number pt-0.5">{String(i + 1).padStart(2, "0")}</span>
                <CheckCircle2 size={15} className="mt-0.5 text-accent" />
                <span className="text-sm text-fg/90">{f}</span>
              </li>
            ))}
          </ol>

        </div>

        {/* Form */}
        <div className="mx-auto w-full max-w-md">
          <Link href="/" className="mb-5 inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-fg">
            <ArrowLeft size={14} className="rtl:rotate-180" />
            {tx("Back to ARION", "بازگشت به ARION")}
          </Link>
          <div className="mb-6 flex justify-center lg:hidden">
            <ArionLogo size={40} subtitle={tx("Apps covered by ARION", "اپلیکیشن‌های تحت پوشش ARION")} />
          </div>

          <div className="panel relative p-6 sm:p-8">
            <div className="ds-rule mb-5 flex items-center justify-between pb-4 text-[0.64rem] text-faint">
              <span className="ds-mono uppercase tracking-wider">ARION / Owner</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck size={13} className="text-ok" />{tx("Private", "خصوصی")}</span>
            </div>
            <div className="mb-6 flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-input text-accent">
                <LockKeyhole size={19} />
              </span>
              <div>
                <h2 className="text-lg font-bold tracking-tight text-fg">{t("login.title")}</h2>
                <p className="mt-0.5 text-xs text-muted">{t("login.subtitle")}</p>
              </div>
            </div>

            <form onSubmit={submit} className="space-y-4">
              <div>
                <label className="label" htmlFor="username">{t("login.username")}</label>
                <div className="relative">
                  <UserRound size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-faint" />
                  <input
                    id="username"
                    name="username"
                    autoComplete="username"
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={t("login.usernamePlaceholder")}
                    className="input ps-9! text-start"
                    autoFocus
                  />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="password">{t("login.password")}</label>
                <div className="relative">
                  <KeyRound size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-faint" />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("login.passwordPlaceholder")}
                    className="input pe-10! ps-9! text-start"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute end-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-faint transition hover:text-fg"
                    aria-label={showPassword ? t("common.hidePassword") : t("common.showPassword")}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {error ? (
                <div className="rounded-lg border border-bad/25 bg-bad/10 px-3.5 py-2.5 text-xs leading-6 text-bad" role="alert">
                  {error}
                </div>
              ) : null}

              <button type="submit" disabled={submitting} className="btn btn-primary btn-lg w-full">
                {submitting ? t("login.signingIn") : t("login.signIn")}
                {!submitting && <ArrowRight size={16} className="rtl:rotate-180" />}
              </button>
            </form>

            <div className="mt-6 flex items-start gap-2.5 border-t border-line pt-5">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-ok" />
              <div>
                <p className="text-xs font-medium text-fg">{t("login.ownerOnly")}</p>
                <p className="mt-1 text-[0.7rem] leading-5 text-muted">{t("login.privateNote")}</p>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <LoginContent />
    </Suspense>
  );
}
