"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, LogIn, ShieldCheck } from "lucide-react";
import { api, ApiError, setUserCsrfToken } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { AccountShell } from "@/components/account/AccountShell";
import type { ArionUser } from "@/lib/ecosystem-types";

function safeReturn(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/portal/";
  if (raw.startsWith("/account/login")) return "/portal/";
  return raw;
}

function LoginContent() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const searchParams = useSearchParams();
  const returnTo = safeReturn(searchParams.get("return"));
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api<{ user: ArionUser; csrf_token: string }>("/account/me", { skipAuthEvent: true })
      .then((res) => {
        if (!active) return;
        setUserCsrfToken(res.data.csrf_token);
        window.location.assign(returnTo);
      })
      .catch(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [returnTo]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!phone.trim() || !password) {
      setError(tx("Enter your phone number and password.", "شماره تلفن و رمز عبور را وارد کنید."));
      return;
    }
    setSubmitting(true);
    try {
      const res = await api<{ user: ArionUser; csrf_token: string }>("/account/login", {
        method: "POST",
        body: { phone: phone.trim(), password },
        skipAuthEvent: true,
      });
      setUserCsrfToken(res.data.csrf_token);
      window.location.assign(returnTo);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) setError(tx("Invalid phone number or password.", "شماره تلفن یا رمز عبور اشتباه است."));
        else if (err.status === 403) setError(tx("This account is not active. Please contact support.", "این حساب فعال نیست. لطفاً با پشتیبانی تماس بگیرید."));
        else if (err.status === 429) setError(tx("Too many attempts. Please wait a few minutes and try again.", "تلاش‌های زیاد. کمی صبر کنید و دوباره امتحان کنید."));
        else if (err.status === 0) setError(tx("Unable to reach the ARION server.", "دسترسی به سرور ARION برقرار نشد."));
        else setError(err.message);
      } else {
        setError(tx("Something went wrong. Please try again.", "مشکلی پیش آمد. دوباره تلاش کنید."));
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <AccountShell title={tx("Welcome back", "خوش آمدید")} subtitle={tx("Checking your ARION session…", "در حال بررسی نشست ARION شما…")}>
        <div className="flex items-center justify-center py-10">
          <span className="h-6 w-6 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
        </div>
      </AccountShell>
    );
  }

  return (
    <AccountShell
      title={tx("Sign in to ARION", "ورود به ARION")}
      subtitle={tx("Use your phone number and password to access your account, connected apps and support.", "با شماره تلفن و رمز عبور وارد حساب، اپ‌های متصل و پشتیبانی شوید.")}
    >
      <form onSubmit={submit} className="space-y-4">
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs leading-5 text-bad">
            <ShieldCheck size={15} className="mt-0.5 shrink-0" />
            {error}
          </div>
        ) : null}
        <div>
          <label className="label" htmlFor="login-phone">{tx("Phone number", "شماره تلفن")}</label>
          <input
            id="login-phone"
            type="tel"
            inputMode="tel"
            dir="ltr"
            autoComplete="tel"
            className="input text-start"
            placeholder="0912 123 4567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
          <p className="hint">{tx("Iranian numbers like 09123456789 or +989123456789 are accepted.", "شماره‌های ایران مانند ۰۹۱۲۳۴۵۶۷۸۹ یا +989123456789 پذیرفته می‌شوند.")}</p>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label className="label mb-0" htmlFor="login-password">{tx("Password", "رمز عبور")}</label>
            <Link href={`/account/forgot-password/?return=${encodeURIComponent(returnTo)}`} className="text-[0.72rem] font-medium text-accent hover:underline">
              {tx("Forgot password?", "رمز عبور را فراموش کرده‌اید؟")}
            </Link>
          </div>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              className="input pe-11"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute end-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-faint transition hover:text-fg"
              aria-label={showPassword ? tx("Hide password", "پنهان کردن رمز") : tx("Show password", "نمایش رمز")}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        <button type="submit" disabled={submitting} className="btn btn-primary btn-lg w-full gap-2">
          {submitting ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          ) : (
            <LogIn size={17} />
          )}
          {tx("Sign in", "ورود به حساب")}
        </button>
      </form>

      <div className="mt-6 space-y-3 text-center text-xs text-muted">
        <p>
          {tx("New to ARION?", "تازه‌وارد ARION هستید؟")}{" "}
          <Link href={`/account/register/?return=${encodeURIComponent(returnTo)}`} className="font-semibold text-accent hover:underline">
            {tx("Create an account", "ساخت حساب کاربری")}
          </Link>
        </p>
        <div className="ds-shimmer-line" />
        <div className="flex items-center justify-between gap-2 text-[0.7rem]">
          <Link href="/" className="inline-flex items-center gap-1 text-muted hover:text-fg">
            {tx("Explore covered applications", "مشاهده اپلیکیشن‌های تحت پوشش")}
          </Link>
          <Link href="/login/" className="inline-flex items-center gap-1 text-muted hover:text-fg">
            {tx("Owner console", "کنسول مالک")}
            <ArrowRight size={12} className="rtl:rotate-180" />
          </Link>
        </div>
      </div>
    </AccountShell>
  );
}

export default function AccountLoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginContent />
    </Suspense>
  );
}
