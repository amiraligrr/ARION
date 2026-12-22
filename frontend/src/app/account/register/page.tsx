"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, BadgeCheck, CheckCircle2, Eye, EyeOff, Phone, ShieldCheck, Sparkles, UserPlus } from "lucide-react";
import { api, ApiError, setUserCsrfToken } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { AccountShell } from "@/components/account/AccountShell";
import type { ArionUser } from "@/lib/ecosystem-types";

type Step = "phone" | "otp" | "profile";

function safeReturn(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/portal/";
  if (raw.startsWith("/account/register")) return "/portal/";
  return raw;
}

function RegisterContent() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const searchParams = useSearchParams();
  const returnTo = safeReturn(searchParams.get("return"));

  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [onscreenCode, setOnscreenCode] = useState<string | null>(null);
  const [debugAutoFilled, setDebugAutoFilled] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [city, setCity] = useState("");
  const [gender, setGender] = useState("unspecified");
  const [leaderboardOptIn, setLeaderboardOptIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountExists, setAccountExists] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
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
      if (err.code === "account_exists") return tx("An ARION account with this phone number already exists. Please sign in.", "حساب ARION با این شماره تلفن از قبل وجود دارد. لطفاً وارد شوید.");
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
    setFieldErrors({});
    setAccountExists(false);
    if (!phone.trim()) {
      setError(tx("Enter your phone number first.", "ابتدا شماره تلفن خود را وارد کنید."));
      return;
    }
    setBusy(true);
    try {
      if (!isResend) {
        const lookup = await api<{ exists: boolean; phone: string }>("/account/lookup", {
          method: "POST",
          body: { phone: phone.trim() },
          skipAuthEvent: true,
        });
        if (lookup.data.exists) {
          setAccountExists(true);
          setError(tx("An ARION account with this phone number already exists. Please sign in.", "حساب ARION با این شماره تلفن از قبل وجود دارد. لطفاً وارد شوید."));
          return;
        }
      }
      const res = await api<{ sent: boolean; phone: string; expires_in: number; resend_after: number; debug_code?: string; onscreen_code?: string; delivery?: string; autofill?: boolean }>("/account/otp/request", {
        method: "POST",
        body: { phone: phone.trim(), purpose: "register" },
        skipAuthEvent: true,
      });
      const debug = res.data.debug_code ?? null;
      setDevCode(debug);
      const onscreen = res.data.onscreen_code ?? null;
      setOnscreenCode(onscreen);
      const shouldAutofill = res.data.autofill !== false;
      const debugFilled = Boolean(!onscreen && shouldAutofill && debug);
      const code = onscreen ?? (debugFilled ? debug : null);
      setDebugAutoFilled(debugFilled);
      setResendIn(Math.max(15, Number(res.data.resend_after) || 60));
      setOtp(code ?? "");
      setStep("otp");
      if (onscreen) setNotice(tx("On-screen verification is active: the code was filled automatically.", "حالت بدون پیامک فعال است: کد به‌صورت خودکار وارد شد."));
      else if (debugFilled) setNotice(tx("Debug mode is active: the development code was filled automatically.", "حالت دیباگ فعال است: کد محیط توسعه به‌صورت خودکار وارد شد."));
      else if (isResend) setNotice(tx("A new verification code was sent.", "کد تأیید جدید ارسال شد."));
    } catch (err) {
      if (err instanceof ApiError && err.code === "account_exists") setAccountExists(true);
      setError(localizedError(err));
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      setError(tx("Enter the 6-digit verification code.", "کد تأیید ۶ رقمی را وارد کنید."));
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ verification_token: string }>("/account/otp/verify", {
        method: "POST",
        body: { phone: phone.trim(), purpose: "register", code: otp.trim() },
        skipAuthEvent: true,
      });
      setVerificationToken(res.data.verification_token);
      setStep("profile");
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors());
      setError(localizedError(err));
    } finally {
      setBusy(false);
    }
  };

  const usernamesSuggestions = useMemo(() => {
    const base = (firstName.trim() + lastName.trim() || "arion").toLowerCase().replace(/[^a-z0-9]/g, "");
    return base && /^[a-z]/.test(base) && base.length >= 3 ? `${base.slice(0, 20)}_arion` : "arion_user";
  }, [firstName, lastName]);

  const submitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setFieldErrors({});
    const usernameClean = username.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{2,29}$/.test(usernameClean)) {
      setError(tx("Username must start with a letter and contain only lowercase letters, numbers and underscores (3–30 characters).", "نام کاربری باید با حرف شروع شود و فقط شامل حروف کوچک انگلیسی، اعداد و زیرخط باشد (۳ تا ۳۰ کاراکتر)."));
      return;
    }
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
      const res = await api<{ user: ArionUser; csrf_token: string }>("/account/register", {
        method: "POST",
        body: {
          phone: phone.trim(),
          verification_token: verificationToken,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          username: usernameClean,
          password,
          city: city.trim() || undefined,
          gender,
          privacy: { leaderboard_opt_in: leaderboardOptIn, public_profile: true },
        },
        skipAuthEvent: true,
      });
      setUserCsrfToken(res.data.csrf_token);
      window.location.assign(returnTo);
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fieldErrors());
        if (err.code === "verification_required") {
          setStep("otp");
          setVerificationToken("");
        }
      }
      setError(localizedError(err));
    } finally {
      setBusy(false);
    }
  };

  const stepIndex = step === "phone" ? 0 : step === "otp" ? 1 : 2;
  const steps = [
    { label: tx("Phone", "شماره تلفن"), icon: Phone },
    { label: tx("Verify", "تأیید کد"), icon: BadgeCheck },
    { label: tx("Profile", "پروفایل"), icon: UserPlus },
  ];

  return (
    <AccountShell
      title={tx("Create your ARION account", "ساخت حساب ARION")}
      subtitle={tx("One phone-verified account for every application covered by ARION.", "یک حساب تأییدشده با شماره تلفن برای همه اپلیکیشن‌های تحت پوشش ARION.")}
    >
      <div className="mb-6 flex items-center gap-1.5">
        {steps.map((s, i) => {
          const Icon = s.icon;
          const done = i < stepIndex;
          const active = i === stepIndex;
          return (
            <div key={s.label} className="flex min-w-0 flex-1 items-center gap-1.5">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-xs font-semibold transition ${
                  done
                    ? "border-ok/30 bg-ok/15 text-ok"
                    : active
                      ? "border-accent/50 bg-accent/20 text-fg shadow-[0_0_0_4px_rgba(139,92,246,0.12)]"
                      : "border-line bg-input text-faint"
                }`}
              >
                {done ? <CheckCircle2 size={15} /> : <Icon size={14} />}
              </div>
              <span className={`hidden truncate text-[0.7rem] font-medium sm:block ${active ? "text-fg" : "text-muted"}`}>{s.label}</span>
              {i < steps.length - 1 ? <div className={`h-px flex-1 ${done ? "bg-ok/40" : "bg-line"}`} /> : null}
            </div>
          );
        })}
      </div>

      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs leading-5 text-bad">
          <ShieldCheck size={15} className="mt-0.5 shrink-0" />
          <div>
            {error}
            {accountExists ? (
              <div className="mt-1.5">
                <Link href={`/account/login/?return=${encodeURIComponent(returnTo)}`} className="font-semibold underline">
                  {tx("Go to sign in", "رفتن به صفحه ورود")}
                </Link>
              </div>
            ) : null}
          </div>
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
            <label className="label" htmlFor="reg-phone">{tx("Phone number", "شماره تلفن")}</label>
            <input
              id="reg-phone"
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
            <p className="hint">{tx("We will send a 6-digit verification code by SMS. Iranian numbers like 09123456789 or +989123456789 are accepted.", "یک کد تأیید ۶ رقمی با پیامک ارسال می‌شود. شماره‌های ایران مانند ۰۹۱۲۳۴۵۶۷۸۹ یا +989123456789 پذیرفته می‌شوند.")}</p>
          </div>
          <button type="submit" disabled={busy} className="btn btn-primary btn-lg w-full gap-2">
            {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Phone size={16} />}
            {tx("Send verification code", "ارسال کد تأیید")}
          </button>
          <p className="text-center text-[0.7rem] leading-5 text-faint">
            {tx("By creating an account you agree to keep your credentials private and use ARION responsibly.", "با ساخت حساب موافقت می‌کنید اطلاعات ورود خود را خصوصی نگه دارید و از ARION مسئولانه استفاده کنید.")}
          </p>
        </form>
      ) : null}

      {step === "otp" ? (
        <form onSubmit={verifyOtp} className="space-y-4">
          <button type="button" onClick={() => { setStep("phone"); setError(null); setAccountExists(false); setOnscreenCode(null); setDevCode(null); setDebugAutoFilled(false); setOtp(""); }} className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg">
            <ArrowLeft size={14} className="rtl:rotate-180" />
            {tx("Change phone number", "تغییر شماره تلفن")}
          </button>
          <div className="ds-glass-soft px-4 py-3">
            <div className="text-[0.68rem] text-faint">{onscreenCode ? tx("Verification code for", "کد تأیید برای") : tx("Code sent to", "کد ارسال‌شده به")}</div>
            <div dir="ltr" className="mt-0.5 text-start text-sm font-semibold text-fg">{phone}</div>
            {onscreenCode ? (
              <div className="mt-2 rounded-lg border border-ok/25 bg-ok/10 px-3 py-2 text-[0.7rem] leading-5 text-ok">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 size={14} />
                  {tx("On-screen verification mode", "حالت تأیید بدون پیامک")}
                </div>
                <div className="mt-1 text-fg/90">
                  {tx("The code was filled in automatically below.", "کد به‌صورت خودکار در کادر زیر وارد شد.")}{" "}
                  <span dir="ltr" className="font-mono font-bold text-fg">{onscreenCode}</span>
                </div>
              </div>
            ) : null}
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
            <label className="label" htmlFor="reg-otp">{tx("6-digit verification code", "کد تأیید ۶ رقمی")}</label>
            <input
              id="reg-otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              dir="ltr"
              maxLength={6}
              className="input text-center font-mono text-lg tracking-[0.5em]"
              placeholder="······"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
              required
            />
            {fieldErrors.code?.[0] ? <p className="field-error">{fieldErrors.code[0]}</p> : null}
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

      {step === "profile" ? (
        <form onSubmit={submitRegistration} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="reg-first">{tx("First name", "نام")}</label>
              <input id="reg-first" className="input" value={firstName} onChange={(e) => setFirstName(e.target.value)} required maxLength={80} />
              {fieldErrors.first_name?.[0] ? <p className="field-error">{fieldErrors.first_name[0]}</p> : null}
            </div>
            <div>
              <label className="label" htmlFor="reg-last">{tx("Last name", "نام خانوادگی")}</label>
              <input id="reg-last" className="input" value={lastName} onChange={(e) => setLastName(e.target.value)} required maxLength={80} />
              {fieldErrors.last_name?.[0] ? <p className="field-error">{fieldErrors.last_name[0]}</p> : null}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="reg-username">{tx("Username", "نام کاربری")}</label>
            <input
              id="reg-username"
              dir="ltr"
              autoComplete="username"
              className="input text-start font-mono"
              placeholder={usernamesSuggestions}
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase())}
              required
              maxLength={30}
            />
            {fieldErrors.username?.[0] ? (
              <p className="field-error">{fieldErrors.username[0]}</p>
            ) : (
              <p className="hint">{tx("Lowercase letters, numbers and underscores; starts with a letter. This is visible to you and in the leaderboard if you opt in.", "حروف کوچک انگلیسی، اعداد و زیرخط؛ با حرف شروع شود. در صورت فعال‌کردن جدول امتیازات نمایش داده می‌شود.")}</p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="reg-pass">{tx("Password", "رمز عبور")}</label>
              <div className="relative">
                <input
                  id="reg-pass"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  className="input pe-10"
                  placeholder={tx("At least 8 characters", "حداقل ۸ کاراکتر")}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                />
                <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute end-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-faint hover:text-fg" aria-label={tx("Toggle password visibility", "نمایش یا پنهان کردن رمز")}>
                  {showPassword ? <EyeOff size={15} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="reg-pass2">{tx("Confirm password", "تکرار رمز عبور")}</label>
              <input
                id="reg-pass2"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                className="input"
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="reg-city">{tx("City (optional)", "شهر (اختیاری)")}</label>
              <input id="reg-city" className="input" value={city} onChange={(e) => setCity(e.target.value)} maxLength={100} placeholder={tx("e.g. Tehran", "مثلاً تهران")} />
            </div>
            <div>
              <label className="label" htmlFor="reg-gender">{tx("Gender (optional)", "جنسیت (اختیاری)")}</label>
              <select id="reg-gender" className="select" value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="unspecified">{tx("Prefer not to say", "ترجیح می‌دهم نگویم")}</option>
                <option value="male">{tx("Male", "مرد")}</option>
                <option value="female">{tx("Female", "زن")}</option>
                <option value="other">{tx("Other", "سایر")}</option>
              </select>
            </div>
          </div>
          <label className="ds-glass-soft flex cursor-pointer items-start gap-3 px-3.5 py-3">
            <input
              type="checkbox"
              checked={leaderboardOptIn}
              onChange={(e) => setLeaderboardOptIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-violet-500"
            />
            <span>
              <span className="block text-xs font-medium text-fg">{tx("Show me on the opt-in leaderboard", "نمایش من در جدول امتیازات اختیاری")}</span>
              <span className="mt-0.5 block text-[0.68rem] leading-5 text-muted">
                {tx("Only your display name, username, avatar and points are shown. Your phone number is never exposed. You can change this anytime.", "فقط نام نمایشی، نام کاربری، آواتار و امتیاز شما نمایش داده می‌شود. شماره تلفن هرگز نمایش داده نمی‌شود. هر زمان می‌توانید تغییر دهید.")}
              </span>
            </span>
          </label>
          <button type="submit" disabled={busy} className="btn btn-primary btn-lg w-full gap-2">
            {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <ArrowRight size={17} className="rtl:rotate-180" />}
            {tx("Create account & open portal", "ساخت حساب و ورود به پرونده")}
          </button>
        </form>
      ) : null}

      <div className="mt-6 text-center text-xs text-muted">
        {tx("Already have an account?", "از قبل حساب دارید؟")}{" "}
        <Link href="/account/login/" className="font-semibold text-accent hover:underline">
          {tx("Sign in", "وارد شوید")}
        </Link>
      </div>
    </AccountShell>
  );
}

export default function AccountRegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterContent />
    </Suspense>
  );
}
