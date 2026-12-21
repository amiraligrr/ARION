"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Globe, KeyRound, LockKeyhole, Monitor, Moon, ShieldCheck, Sparkles, Sun, UserRound } from "lucide-react";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useAuth, useTheme } from "@/components/providers";
import { ArionLogo, ArionMark } from "@/components/brand/Logo";

function LoginContent() {
  const { t, lang, setLang } = useI18n();
  const { theme, setTheme } = useTheme();
  const { user, loading, login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") || "/";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) {
      router.replace(next.startsWith("/") && !next.startsWith("/login") ? next : "/");
    }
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
      router.replace(next.startsWith("/") && !next.startsWith("/login") ? next : "/");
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

  const ThemeIcon = theme === "light" ? Sun : theme === "system" ? Monitor : Moon;
  const cycleTheme = () => setTheme(theme === "dark" ? "light" : theme === "light" ? "system" : "dark");

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="app-bg" />
      <div className="grid-overlay" />
      <div className="orb start-[-5%] top-[8%] h-80 w-80 bg-violet-600" />
      <div className="orb end-[5%] bottom-[5%] h-72 w-72 bg-fuchsia-600/70" />

      <div className="absolute end-4 top-4 z-20 flex items-center gap-1.5 sm:end-6 sm:top-6">
        <button
          type="button"
          onClick={() => setLang(lang === "fa" ? "en" : "fa")}
          className="btn btn-secondary btn-sm gap-1.5 backdrop-blur"
          aria-label={t("topbar.selectLanguage")}
        >
          <Globe size={14} />
          {lang === "fa" ? "English" : "فارسی"}
        </button>
        <button type="button" onClick={cycleTheme} className="btn btn-secondary btn-icon h-8! w-8! backdrop-blur" aria-label={t("topbar.switchTheme")}>
          <ThemeIcon size={15} />
        </button>
      </div>

      <div className="relative z-10 mx-auto grid min-h-screen w-full max-w-6xl items-center gap-10 px-5 py-24 lg:grid-cols-[1.08fr_0.92fr] lg:px-8">
        {/* Hero */}
        <div className="hidden lg:block">
          <ArionLogo size={46} subtitle={t("nav.ecosystem")} />
          <h1 className="mt-10 max-w-2xl text-4xl font-bold leading-[1.35] tracking-tight text-fg xl:text-[2.7rem]">
            {t("login.heroTitle")}
            <span className="text-gradient block">{t("login.heroTitleAccent")}</span>
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-8 text-muted">{t("login.heroSubtitle")}</p>

          <div className="mt-8 grid max-w-lg gap-3">
            {[
              { icon: Sparkles, text: t("login.feature1") },
              { icon: ShieldCheck, text: t("login.feature2") },
              { icon: KeyRound, text: t("login.feature3") },
            ].map((f, i) => (
              <div key={i} className="flex items-center gap-3 rounded-xl border border-line bg-panel/60 px-4 py-3 backdrop-blur">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 text-accent">
                  <f.icon size={15} />
                </span>
                <span className="text-sm text-fg/90">{f.text}</span>
              </div>
            ))}
          </div>

          <div className="mt-10">
            <div className="relative max-w-lg overflow-hidden rounded-2xl border border-linestrong shadow-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/arion-banner.webp" alt="ARION — Powered by ARION" className="h-auto w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-bg/60 via-transparent to-transparent" />
            </div>
          </div>
        </div>

        {/* Form */}
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex justify-center lg:hidden">
            <ArionLogo size={44} subtitle={t("nav.ecosystem")} />
          </div>
          <div className="panel relative overflow-hidden p-6 sm:p-8">
            <div className="pointer-events-none absolute -end-16 -top-16 h-48 w-48 rounded-full bg-violet-600/25 blur-3xl" />
            <div className="relative">
              <div className="mb-6 flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-400/30 bg-gradient-to-br from-violet-500/30 to-indigo-500/10 text-violet-200">
                  <LockKeyhole size={19} />
                </span>
                <div>
                  <h2 className="text-lg font-bold text-fg">{t("login.title")}</h2>
                  <p className="text-xs text-muted">{t("login.subtitle")}</p>
                </div>
              </div>

              <form onSubmit={submit} className="space-y-4">
                <div>
                  <label className="label" htmlFor="username">
                    {t("login.username")}
                  </label>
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
                  <label className="label" htmlFor="password">
                    {t("login.password")}
                  </label>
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
                      className="absolute end-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-faint transition hover:text-fg"
                      aria-label={showPassword ? t("common.hidePassword") : t("common.showPassword")}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {error ? (
                  <div className="rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-xs leading-6 text-bad" role="alert">
                    {error}
                  </div>
                ) : null}

                <button type="submit" disabled={submitting} className="btn btn-primary btn-lg w-full">
                  {submitting ? t("login.signingIn") : t("login.signIn")}
                  {!submitting && <ArrowRight size={16} className="rtl:rotate-180" />}
                </button>
              </form>

              <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-line bg-white/[0.025] px-3.5 py-3">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-ok" />
                <div>
                  <p className="text-xs font-medium text-fg">{t("login.ownerOnly")}</p>
                  <p className="mt-1 text-[0.7rem] leading-5 text-muted">{t("login.privateNote")}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-center gap-2">
            <div className="flex items-center gap-2 text-[0.66rem] text-faint">
              <ArionMark size={16} />
              <span dir="ltr">Powered by ARION (Amiraligrr Resource &amp; Infrastructure Operations Network)</span>
            </div>
            <p className="text-center text-[0.64rem] italic text-faint" dir="ltr">
              founded by Amiraligrr , for everyone , everywhere
            </p>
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
