"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, BadgeCheck, CheckCircle2, Eye, EyeOff, KeyRound, Phone, ShieldCheck, Sparkles } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { AccountShell } from "@/components/account/AccountShell";
import { normalizeDigits } from "@/lib/utils";

type Step = "phone" | "otp" | "reset" | "done";

function safeReturn(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/portal/";
  if (raw.startsWith("/account/login") || raw.startsWith("/account/forgot-password")) return "/portal/";
  return raw;
}

function ForgotPasswordContent() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const searchParams = useSearchParams();
  const returnTo = safeReturn(searchParams.get("return"));
  const loginHref = `/account/login/?return=${encodeURIComponent(returnTo)}`;
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [debugAutoFilled, setDebugAutoFilled] = useState(false);
  const [verificationToken, setVerificationToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  const localizedError = (err: unknown): string => {
    if (err instanceof ApiError) {
      if (err.status === 0) return tx("Unable to reach the ARION server.", "دسترسی به سرور ARION برقرار نشد.");
      if (err.status === 429) return tx("Too many requests. Please wait a moment and try again.", "درخواست‌ها زیاد است. کمی صبر کنید و دوباره تلاش کنید.");
      if (err.code === "sms_not_configured") return tx("SMS delivery is not configured on this server yet. Please try again later.", "ارسال پیامک هنوز روی این سرور پیکربندی نشده است. لطفاً بعداً تلاش کنید.");
      if (err.code === "password_reset_disabled") return tx("Password recovery is temporarily disabled. Please sign in or contact support.", "بازیابی رمز عبور در حال حاضر موقتاً غیرفعال است. لطفاً وارد شوید یا با پشتیبانی تماس بگیرید.");
      if (err.code === "invalid_code") {
        const remaining = err.details?.attempts_remaining;
        return typeof remaining === "number"
          ? tx(`Incorrect code. ${remaining} attempt(s) remaining.`, `کد نادرست است. ${remaining} تلاش باقی مانده.`)
          : tx("The verification code is incorrect.", "کد تأیید نادرست است.");
      }
      if (err.code === "verification_required") return tx("Phone verification expired or is missing. Please request a new code.", "تأیید شماره منقضی شده یا موجود نیست. لطفاً کد جدید بگیرید.");
      return err.message;
    }
    return tx("Something went wrong. Please try again.", "مشکلی پیش آمد. دوباره تلاش کنید.");
  };

  const requestOtp = async (isResend = false) => {
    setError(null);
    setNotice(null);
    const cleanPhone = normalizeDigits(phone).trim();
    if (!cleanPhone) {
      setError(tx("Enter your phone number first.", "ابتدا شماره تلفن خود را وارد کنید."));
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ sent: boolean; resend_after: number; debug_code?: string; autofill?: boolean }>("/account/otp/request", {
        method: "POST",
        body: { phone: cleanPhone, purpose: "reset" },
        skipAuthEvent: true,
      });
      const debug = res.data.debug_code ?? null;
      const autofilled = Boolean(debug && res.data.autofill !== false);
      setDevCode(debug);
      setDebugAutoFilled(autofilled);
      setResendIn(Math.max(15, Number(res.data.resend_after) || 60));
      setOtp(autofilled ? debug ?? "" : "");
      setStep("otp");
      if (autofilled) setNotice(tx("Debug mode is active: the development code was filled automatically.", "حالت دیباگ فعال است: کد محیط توسعه به‌صورت خودکار وارد شد."));
      else if (isResend) setNotice(tx("A new verification code was sent.", "کد تأیید جدید ارسال شد."));
    } catch (err) {
      setError(localizedError(err));
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const cleanCode = normalizeDigits(otp).trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError(tx("Enter the 6-digit verification code.", "کد تأیید ۶ رقمی را وارد کنید."));
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ verification_token: string }>("/account/otp/verify", {
        method: "POST",
        body: { phone: normalizeDigits(phone).trim(), purpose: "reset", code: cleanCode },
        skipAuthEvent: true,
      });
      setVerificationToken(res.data.verification_token);
      setStep("reset");
    } catch (err) {
      setError(localizedError(err));
    } finally {
      setBusy(false);
    }
  };

  const passwordChecks = [
    { ok: password.length >= 8, label: tx("At least 8 characters", "حداقل ۸ کاراکتر") },
    { ok: /[A-Za-z]/.test(password) && /[0-9]/.test(password), label: tx("One letter and one number", "حداقل یک حرف و یک عدد") },
    { ok: password.length > 0 && password === confirmPassword, label: tx("Passwords match", "تکرار رمز یکسان است") },
  ];

  const resetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError(tx("Password must be at least 8 characters.", "رمز عبور باید حداقل ۸ کاراکتر باشد."));
      return;
    }
    if (password !== confirmPassword) {
      setError(tx("Passwords do not match.", "رمز عبور و تکرار آن یکسان نیستند."));
      return;
    }
    setBusy(true);
    try {
      await api("/account/password/reset", {
        method: "POST",
        body: { phone: normalizeDigits(phone).trim(), verification_token: verificationToken, password },
        skipAuthEvent: true,
      });
      setStep("done");
    } catch (err) {
      if (err instanceof ApiError && err.code === "verification_required") {
        setStep("otp");
        setVerificationToken("");
      }
      setError(localizedError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AccountShell
      title={step === "done" ? tx("Password updated", "رمز عبور به‌روزرسانی شد") : tx("Reset your password", "بازیابی رمز عبور")}
      subtitle={
        step === "done"
          ? tx("You can now sign in with your new password. All previous sessions and app tokens were signed out.", "اکنون می‌توانید با رمز جدید وارد شوید. همه نشست‌ها و توکن‌های قبلی اپلیکیشن‌ها خارج شدند.")
          : tx("Verify your phone number with a one-time code to choose a new password.", "برای انتخاب رمز جدید، شماره تلفن خود را با کد یک‌بارمصرف تأیید کنید.")
      }
    >
      {step === "done" ? (
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-xl border border-ok/25 bg-ok/10 px-4 py-3.5 text-sm text-ok">
            <CheckCircle2 size={20} className="shrink-0" />
            {tx("Your password has been reset successfully.", "رمز عبور شما با موفقیت بازیابی شد.")}
          </div>
          <Link href={loginHref} className="btn btn-primary btn-lg w-full gap-2">
            <KeyRound size={17} />
            {tx("Sign in with new password", "ورود با رمز جدید")}
          </Link>
        </div>
      ) : (
        <>
          {error ? (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs leading-5 text-bad">
              <ShieldCheck size={15} className="mt-0.5 shrink-0" />
              {error}
            </div>
          ) : null}
          {notice ? (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-ok/25 bg-ok/10 px-3.5 py-3 text-xs leading-5 text-ok">
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              {notice}
            </div>
          ) : null}

          {step === "phone" ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void requestOtp(false);
              }}
            >
              <div>
                <label className="label" htmlFor="fp-phone">{tx("Phone number", "شماره تلفن")}</label>
                <input
                  id="fp-phone"
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  autoComplete="tel"
                  className="input text-start"
                  placeholder="0912 123 4567"
                  value={phone}
                  onChange={(e) => { setPhone(normalizeDigits(e.target.value)); setError(null); }}
                  required
                />
              </div>
              <button type="submit" disabled={busy} className="btn btn-primary btn-lg w-full gap-2">
                {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Phone size={16} />}
                {tx("Send reset code", "ارسال کد بازیابی")}
              </button>
            </form>
          ) : null}

          {step === "otp" ? (
            <form onSubmit={verifyOtp} className="space-y-4">
              <button type="button" onClick={() => { setStep("phone"); setError(null); setDevCode(null); setDebugAutoFilled(false); setOtp(""); }} className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg">
                <ArrowLeft size={14} className="rtl:rotate-180" />
                {tx("Change phone number", "تغییر شماره تلفن")}
              </button>
              <div className="ds-glass-soft px-4 py-3">
                <div className="text-[0.68rem] text-faint">{tx("Code sent to", "کد ارسال‌شده به")}</div>
                <div dir="ltr" className="mt-0.5 text-start text-sm font-semibold text-fg">{phone}</div>
                {debugAutoFilled ? (
                  <div className="mt-2 rounded-lg border border-warn/25 bg-warn/10 px-3 py-2 text-[0.7rem] leading-5 text-warn">
                    <div className="flex items-center gap-2 font-semibold">
                      <Sparkles size={14} />
                      {tx("Debug mode — code auto-filled", "حالت دیباگ — کد خودکار وارد شد")}
                    </div>
                    <div className="mt-1 text-fg/90">
                      {tx("The development code was filled in automatically below.", "کد محیط توسعه به‌صورت خودکار در کادر زیر وارد شد.")}{" "}
                      <span dir="ltr" className="font-mono font-bold text-fg">{devCode}</span>
                    </div>
                  </div>
                ) : devCode ? (
                  <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-warn/25 bg-warn/10 px-2.5 py-1.5 text-[0.7rem] text-warn">
                    <Sparkles size={13} />
                    {tx("Development code", "کد محیط توسعه")}: <span className="font-mono font-bold">{devCode}</span>
                  </div>
                ) : null}
              </div>
              <div>
                <label className="label" htmlFor="fp-otp">{tx("6-digit verification code", "کد تأیید ۶ رقمی")}</label>
                <input
                  id="fp-otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  dir="ltr"
                  maxLength={6}
                  className="input h-12 text-center font-mono text-xl tracking-[0.4em] sm:text-lg sm:tracking-[0.5em]"
                  placeholder="······"
                  value={otp}
                  onChange={(e) => { setOtp(normalizeDigits(e.target.value).replace(/\D/g, "").slice(0, 6)); setError(null); }}
                  required
                />
              </div>
              <button type="submit" disabled={busy} className="btn btn-primary btn-lg w-full gap-2">
                {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <BadgeCheck size={17} />}
                {tx("Verify code", "تأیید کد")}
              </button>
              <div className="text-center text-xs text-muted">
                {resendIn > 0 ? (
                  <span>{tx(`Resend available in ${resendIn}s`, `ارسال مجدد تا ${resendIn} ثانیه دیگر`)}</span>
                ) : (
                  <button type="button" onClick={() => void requestOtp(true)} disabled={busy} className="font-medium text-accent hover:underline">
                    {tx("Resend verification code", "ارسال مجدد کد تأیید")}
                  </button>
                )}
              </div>
            </form>
          ) : null}

          {step === "reset" ? (
            <form onSubmit={resetPassword} className="space-y-4">
              <div>
                <label className="label" htmlFor="fp-pass">{tx("New password", "رمز عبور جدید")}</label>
                <div className="relative">
                  <input
                    id="fp-pass"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    className="input pe-10"
                    placeholder={tx("At least 8 characters", "حداقل ۸ کاراکتر")}
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(null); }}
                    required
                    minLength={8}
                  />
                  <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute end-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-faint hover:text-fg" aria-label={tx("Toggle password visibility", "نمایش یا پنهان کردن رمز")}>
                    {showPassword ? <EyeOff size={15} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="fp-pass2">{tx("Confirm new password", "تکرار رمز عبور جدید")}</label>
                <input
                  id="fp-pass2"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  className="input"
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => { setConfirmPassword(e.target.value); setError(null); }}
                  required
                  minLength={8}
                />
              </div>
              <div className="ds-glass-soft flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2.5 text-[0.68rem]">
                {passwordChecks.map((check) => (
                  <span key={check.label} className={`inline-flex items-center gap-1.5 whitespace-nowrap ${check.ok ? "text-ok" : "text-muted"}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${check.ok ? "bg-ok" : "bg-faint"}`} />
                    {check.label}
                  </span>
                ))}
              </div>
              <button type="submit" disabled={busy} className="btn btn-primary btn-lg w-full gap-2">
                {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <KeyRound size={17} />}
                {tx("Update password", "به‌روزرسانی رمز عبور")}
              </button>
            </form>
          ) : null}

          <div className="mt-6 text-center text-xs text-muted">
            {tx("Remembered your password?", "رمز عبور را به یاد آوردید؟")}{" "}
            <Link href={loginHref} className="font-semibold text-accent hover:underline">
              {tx("Back to sign in", "بازگشت به ورود")}
            </Link>
          </div>
        </>
      )}
    </AccountShell>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordContent />
    </Suspense>
  );
}
