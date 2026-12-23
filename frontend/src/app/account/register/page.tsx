"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, BadgeCheck, CheckCircle2, Eye, EyeOff, Phone, ShieldCheck, Sparkles } from "lucide-react";
import { api, ApiError, setUserCsrfToken } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { AccountShell } from "@/components/account/AccountShell";
import { cn, normalizeDigits } from "@/lib/utils";
import type { ArionUser } from "@/lib/ecosystem-types";

type Step = "phone" | "otp" | "name" | "gender" | "account";
type Gender = "female" | "male";

function safeReturn(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/portal/";
  if (raw.startsWith("/account/register")) return "/portal/";
  return raw;
}

function isLikelyIranianMobile(raw: string): boolean {
  let v = normalizeDigits(raw).replace(/[\s\-().]/g, "");
  if (v.startsWith("+98")) v = v.slice(3);
  else if (v.startsWith("0098")) v = v.slice(4);
  else if (v.startsWith("98") && v.length === 12) v = v.slice(2);
  else if (v.startsWith("0") && v.length === 11) v = v.slice(1);
  return /^9\d{9}$/.test(v);
}

function RegisterContent() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const num = (n: number | string) => (lang === "fa" ? String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]) : String(n));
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
  const [gender, setGender] = useState<Gender | "">("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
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

  const steps: Array<{ key: Step; label: string }> = [
    { key: "phone", label: tx("Phone", "شماره") },
    { key: "otp", label: tx("Code", "کد تأیید") },
    { key: "name", label: tx("Name", "نام") },
    { key: "gender", label: tx("Gender", "جنسیت") },
    { key: "account", label: tx("Account", "حساب") },
  ];
  const stepIndex = Math.max(0, steps.findIndex((s) => s.key === step));

  const clearFieldError = (field: string) => {
    setError(null);
    if (field === "phone") setAccountExists(false);
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const localizeFieldMessage = (field: string, raw: string): string => {
    if (lang !== "fa") return raw;
    const m = raw.toLowerCase();
    if (m.includes("required")) {
      const map: Record<string, string> = {
        first_name: "نام را وارد کنید.",
        last_name: "نام خانوادگی را وارد کنید.",
        username: "نام کاربری را وارد کنید.",
        password: "رمز عبور را وارد کنید.",
        gender: "جنسیت را انتخاب کنید: دختر یا پسر.",
        phone: "شماره تلفن را وارد کنید.",
        code: "کد تأیید را وارد کنید.",
      };
      return map[field] ?? "این بخش الزامی است.";
    }
    if (m.includes("already taken")) return "این نام کاربری قبلاً گرفته شده است. نام کاربری دیگری انتخاب کنید.";
    if (m.includes("reserved")) return "این نام کاربری قابل استفاده نیست. نام دیگری انتخاب کنید.";
    if (m.includes("username must") || m.includes("invalid format")) return "نام کاربری باید با حرف شروع شود و فقط شامل حروف کوچک انگلیسی، اعداد و زیرخط باشد (۳ تا ۳۰ کاراکتر).";
    if (m.includes("at least") && m.includes("character")) return "رمز عبور باید حداقل ۸ کاراکتر باشد.";
    if (m.includes("letter") && m.includes("digit")) return "رمز عبور باید حداقل شامل یک حرف و یک عدد باشد.";
    if (m.includes("gender")) return "جنسیت را انتخاب کنید: دختر یا پسر.";
    if (m.includes("iranian mobile")) return "شماره موبایل ایرانی معتبر وارد کنید؛ مثلاً ۰۹۱۲۳۴۵۶۷۸۹.";
    return raw;
  };

  const mapFieldErrors = (err: ApiError): Record<string, string[]> => {
    const raw = err.fieldErrors();
    const out: Record<string, string[]> = {};
    Object.entries(raw).forEach(([field, messages]) => {
      const list = Array.isArray(messages) ? messages : [String(messages)];
      out[field] = list.map((m) => localizeFieldMessage(field, String(m)));
    });
    return out;
  };

  const localizedError = (err: unknown): string => {
    if (err instanceof ApiError) {
      if (err.status === 0) return tx("Unable to reach the ARION server. Check your connection and try again.", "دسترسی به سرور ARION برقرار نشد. اتصال خود را بررسی کنید و دوباره تلاش کنید.");
      if (err.code === "sms_not_configured") return tx("SMS delivery is not configured on this server yet. Please try again later.", "ارسال پیامک هنوز روی این سرور پیکربندی نشده است. لطفاً بعداً تلاش کنید.");
      if (err.code === "account_exists") return tx("An ARION account with this phone number already exists. Please sign in.", "حساب ARION با این شماره تلفن از قبل وجود دارد. لطفاً وارد شوید.");
      if (err.code === "registration_disabled") return tx("New account registration is temporarily disabled.", "ثبت‌نام حساب جدید موقتاً غیرفعال است.");
      if (err.code === "invalid_code") {
        const remaining = err.details?.attempts_remaining;
        return typeof remaining === "number"
          ? tx(`Incorrect code. ${remaining} attempt(s) remaining.`, `کد نادرست است. ${num(remaining)} تلاش باقی مانده.`)
          : tx("The verification code is incorrect.", "کد تأیید نادرست است.");
      }
      if (err.code === "verification_required") return tx("Phone verification expired or is missing. Please request a new code.", "تأیید شماره منقضی شده یا موجود نیست. لطفاً کد جدید بگیرید.");
      if (err.code === "otp_cooldown" || err.code === "otp_rate_limited" || err.status === 429) {
        const retry = Number(err.details?.retry_after ?? 0);
        if (retry > 0) {
          return tx(`Please wait ${retry} seconds before trying again.`, `لطفاً ${num(retry)} ثانیه دیگر دوباره تلاش کنید.`);
        }
        return tx("Too many requests. Please wait a moment and try again.", "درخواست‌ها زیاد است. کمی صبر کنید و دوباره تلاش کنید.");
      }
      if (err.code === "validation_error") {
        const fields = err.fieldErrors();
        const first = Object.entries(fields)[0];
        if (first) {
          const list = Array.isArray(first[1]) ? first[1] : [String(first[1])];
          return localizeFieldMessage(first[0], String(list[0]));
        }
        return tx("Please check the information you entered.", "لطفاً اطلاعات واردشده را بررسی کنید.");
      }
      return err.message;
    }
    return tx("Something went wrong. Please try again.", "مشکلی پیش آمد. دوباره تلاش کنید.");
  };

  const resetToPhone = () => {
    setStep("phone");
    setError(null);
    setNotice(null);
    setFieldErrors({});
    setAccountExists(false);
    setOnscreenCode(null);
    setDevCode(null);
    setDebugAutoFilled(false);
    setOtp("");
    setVerificationToken("");
  };

  const requestOtp = async (isResend = false) => {
    setError(null);
    setNotice(null);
    setFieldErrors({});
    setAccountExists(false);
    if (!phone.trim()) {
      setFieldErrors({ phone: [tx("Enter your phone number.", "شماره تلفن را وارد کنید.")] });
      setError(tx("Enter your phone number first.", "ابتدا شماره تلفن خود را وارد کنید."));
      return;
    }
    if (!isLikelyIranianMobile(phone)) {
      setFieldErrors({ phone: [tx("Enter a valid Iranian mobile number, e.g. 09123456789.", "شماره موبایل ایرانی معتبر وارد کنید؛ مثلاً ۰۹۱۲۳۴۵۶۷۸۹.")] });
      setError(tx("Enter a valid Iranian mobile number, e.g. 09123456789.", "شماره موبایل ایرانی معتبر وارد کنید؛ مثلاً ۰۹۱۲۳۴۵۶۷۸۹."));
      return;
    }
    setBusy(true);
    try {
      if (!isResend) {
        const lookup = await api<{ exists: boolean; phone: string }>("/account/lookup", {
          method: "POST",
          body: { phone: normalizeDigits(phone).trim() },
          skipAuthEvent: true,
        });
        if (lookup.data.exists) {
          setAccountExists(true);
          setFieldErrors({ phone: [tx("An ARION account with this phone number already exists. Please sign in.", "حساب ARION با این شماره تلفن از قبل وجود دارد. لطفاً وارد شوید.")] });
          setError(tx("An ARION account with this phone number already exists. Please sign in.", "حساب ARION با این شماره تلفن از قبل وجود دارد. لطفاً وارد شوید."));
          return;
        }
      }
      const res = await api<{ sent: boolean; phone: string; expires_in: number; resend_after: number; debug_code?: string; onscreen_code?: string; delivery?: string; autofill?: boolean }>("/account/otp/request", {
        method: "POST",
        body: { phone: normalizeDigits(phone).trim(), purpose: "register" },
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
      if (err instanceof ApiError) {
        setFieldErrors(mapFieldErrors(err));
        if (err.code === "account_exists") setAccountExists(true);
      }
      setError(localizedError(err));
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setFieldErrors({});
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldErrors({ code: [tx("Enter the 6-digit verification code.", "کد تأیید ۶ رقمی را وارد کنید.")] });
      setError(tx("Enter the 6-digit verification code.", "کد تأیید ۶ رقمی را وارد کنید."));
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ verification_token: string }>("/account/otp/verify", {
        method: "POST",
        body: { phone: normalizeDigits(phone).trim(), purpose: "register", code: normalizeDigits(otp).trim() },
        skipAuthEvent: true,
      });
      setVerificationToken(res.data.verification_token);
      setStep("name");
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(mapFieldErrors(err));
      setError(localizedError(err));
    } finally {
      setBusy(false);
    }
  };

  const submitName = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setFieldErrors({});
    const fn = firstName.trim();
    const ln = lastName.trim();
    const fe: Record<string, string[]> = {};
    if (!fn) fe.first_name = [tx("Enter your first name.", "نام را وارد کنید.")];
    if (!ln) fe.last_name = [tx("Enter your last name.", "نام خانوادگی را وارد کنید.")];
    if (Object.keys(fe).length > 0) {
      setFieldErrors(fe);
      setError(tx("Please enter your first and last name.", "لطفاً نام و نام خانوادگی خود را وارد کنید."));
      return;
    }
    setStep("gender");
  };

  const submitGender = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setFieldErrors({});
    if (gender !== "female" && gender !== "male") {
      setFieldErrors({ gender: [tx("Please choose Female or Male.", "لطفاً جنسیت خود را انتخاب کنید: دختر یا پسر.")] });
      setError(tx("Please choose your gender: Female or Male.", "لطفاً جنسیت خود را انتخاب کنید: دختر یا پسر."));
      return;
    }
    setStep("account");
  };

  const usernamesSuggestions = useMemo(() => {
    const base = (firstName.trim() + lastName.trim()).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (base && /^[a-z]/.test(base) && base.length >= 3) return `${base.slice(0, 20)}_arion`;
    const suffix = normalizeDigits(phone).replace(/\D/g, "").slice(-4);
    return suffix.length === 4 ? `arion_${suffix}` : "arion_user";
  }, [firstName, lastName, phone]);

  const passwordChecks = [
    { ok: password.length >= 8, label: tx("At least 8 characters", "حداقل ۸ کاراکتر") },
    { ok: /[A-Za-z]/.test(password) && /[0-9]/.test(password), label: tx("One letter and one number", "حداقل یک حرف و یک عدد") },
    { ok: password.length > 0 && password === confirmPassword, label: tx("Passwords match", "تکرار رمز یکسان است") },
  ];

  const submitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setFieldErrors({});
    const usernameClean = username.trim().toLowerCase();
    const fe: Record<string, string[]> = {};
    if (!usernameClean) {
      fe.username = [tx("Enter a username.", "نام کاربری را وارد کنید.")];
    } else if (!/^[a-z][a-z0-9_]{2,29}$/.test(usernameClean)) {
      fe.username = [tx("Username must start with a letter and use only lowercase letters, numbers and underscores (3–30 characters).", "نام کاربری باید با حرف شروع شود و فقط شامل حروف کوچک انگلیسی، اعداد و زیرخط باشد (۳ تا ۳۰ کاراکتر).")];
    }
    if (!password) {
      fe.password = [tx("Enter a password.", "رمز عبور را وارد کنید.")];
    } else if (password.length < 8) {
      fe.password = [tx("Password must be at least 8 characters.", "رمز عبور باید حداقل ۸ کاراکتر باشد.")];
    } else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      fe.password = [tx("Password must include at least one letter and one number.", "رمز عبور باید حداقل شامل یک حرف و یک عدد باشد.")];
    }
    if (password !== confirmPassword) {
      fe.confirm_password = [tx("Passwords do not match.", "رمز عبور و تکرار آن یکسان نیستند.")];
    }
    if (gender !== "female" && gender !== "male") {
      setFieldErrors({ gender: [tx("Please choose Female or Male.", "لطفاً جنسیت خود را انتخاب کنید: دختر یا پسر.")] });
      setError(tx("Please choose your gender: Female or Male.", "لطفاً جنسیت خود را انتخاب کنید: دختر یا پسر."));
      setStep("gender");
      return;
    }
    if (Object.keys(fe).length > 0) {
      setFieldErrors(fe);
      setError(tx("Please fix the highlighted fields to continue.", "لطفاً موارد مشخص‌شده را برای ادامه اصلاح کنید."));
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ user: ArionUser; csrf_token: string }>("/account/register", {
        method: "POST",
        body: {
          phone: normalizeDigits(phone).trim(),
          verification_token: verificationToken,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          username: usernameClean,
          password,
          gender,
          privacy: { leaderboard_opt_in: leaderboardOptIn, public_profile: true },
        },
        skipAuthEvent: true,
      });
      setUserCsrfToken(res.data.csrf_token);
      window.location.assign(returnTo);
    } catch (err) {
      if (err instanceof ApiError) {
        const mapped = mapFieldErrors(err);
        setFieldErrors(mapped);
        if (err.code === "verification_required") {
          setStep("otp");
          setVerificationToken("");
        } else if (mapped.gender) {
          setStep("gender");
        }
      }
      setError(localizedError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AccountShell
      title={tx("Create your ARION account", "ساخت حساب ARION")}
      subtitle={tx("A few quick steps. One phone-verified account for every application covered by ARION.", "چند مرحله کوتاه؛ یک حساب تأییدشده با شماره تلفن برای همه اپلیکیشن‌های تحت پوشش ARION.")}
    >
      {/* Compact responsive progress */}
      <div className="mb-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-fg">
            {tx(`Step ${stepIndex + 1} of ${steps.length}`, `مرحله ${num(stepIndex + 1)} از ${num(steps.length)}`)}
          </span>
          <span className="text-[0.68rem] text-muted">{steps[stepIndex].label}</span>
        </div>
        <div className="flex gap-1.5" aria-hidden="true">
          {steps.map((s, i) => (
            <span
              key={s.key}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors",
                i <= stepIndex ? "bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400" : "bg-input",
              )}
            />
          ))}
        </div>
      </div>

      {error ? (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs leading-5 text-bad">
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

      {/* 1. Phone */}
      {step === "phone" ? (
        <form
          noValidate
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
              autoFocus
              className="input h-12 text-base text-start sm:h-11"
              placeholder="0912 123 4567"
              value={phone}
              onChange={(e) => { setPhone(normalizeDigits(e.target.value)); clearFieldError("phone"); }}
              aria-invalid={Boolean(fieldErrors.phone?.[0])}
              required
            />
            {fieldErrors.phone?.[0] ? (
              <p className="field-error">{fieldErrors.phone[0]}</p>
            ) : (
              <p className="hint">{tx("We will send a 6-digit verification code by SMS. Iranian numbers like 09123456789 or +989123456789 are accepted.", "یک کد تأیید ۶ رقمی با پیامک ارسال می‌شود. شماره‌های ایران مانند ۰۹۱۲۳۴۵۶۷۸۹ یا +989123456789 پذیرفته می‌شوند.")}</p>
            )}
          </div>
          <button type="submit" disabled={busy} className="btn btn-primary btn-lg h-12 w-full gap-2 text-base sm:h-11 sm:text-sm">
            {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Phone size={17} />}
            {tx("Send verification code", "ارسال کد تأیید")}
          </button>
          <p className="text-center text-[0.68rem] leading-5 text-faint">
            {tx("By creating an account you agree to keep your credentials private and use ARION responsibly.", "با ساخت حساب موافقت می‌کنید اطلاعات ورود خود را خصوصی نگه دارید و از ARION مسئولانه استفاده کنید.")}
          </p>
        </form>
      ) : null}

      {/* 2. OTP */}
      {step === "otp" ? (
        <form noValidate onSubmit={verifyOtp} className="space-y-4">
          <button type="button" onClick={resetToPhone} className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg">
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
              className="input h-12 text-center font-mono text-xl tracking-[0.4em] sm:h-11 sm:text-lg sm:tracking-[0.5em]"
              placeholder="······"
              value={otp}
              onChange={(e) => { setOtp(normalizeDigits(e.target.value).replace(/\D/g, "").slice(0, 6)); clearFieldError("code"); }}
              aria-invalid={Boolean(fieldErrors.code?.[0])}
              required
            />
            {fieldErrors.code?.[0] ? <p className="field-error">{fieldErrors.code[0]}</p> : null}
          </div>
          <button type="submit" disabled={busy} className="btn btn-primary btn-lg h-12 w-full gap-2 text-base sm:h-11 sm:text-sm">
            {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <BadgeCheck size={17} />}
            {tx("Verify code", "تأیید کد")}
          </button>
          <div className="text-center text-xs text-muted">
            {resendIn > 0 ? (
              <span>{tx(`Resend available in ${resendIn}s`, `ارسال مجدد تا ${num(resendIn)} ثانیه دیگر`)}</span>
            ) : (
              <button type="button" onClick={() => void requestOtp(true)} disabled={busy} className="font-medium text-accent hover:underline">
                {tx("Resend verification code", "ارسال مجدد کد تأیید")}
              </button>
            )}
          </div>
        </form>
      ) : null}

      {/* 3. Name */}
      {step === "name" ? (
        <form noValidate onSubmit={submitName} className="space-y-4">
          <div>
            <label className="label" htmlFor="reg-first">{tx("First name", "نام")}</label>
            <input
              id="reg-first"
              autoFocus
              autoComplete="given-name"
              className="input h-12 text-base sm:h-11"
              value={firstName}
              onChange={(e) => { setFirstName(e.target.value); clearFieldError("first_name"); }}
              aria-invalid={Boolean(fieldErrors.first_name?.[0])}
              required
              maxLength={80}
            />
            {fieldErrors.first_name?.[0] ? <p className="field-error">{fieldErrors.first_name[0]}</p> : null}
          </div>
          <div>
            <label className="label" htmlFor="reg-last">{tx("Last name", "نام خانوادگی")}</label>
            <input
              id="reg-last"
              autoComplete="family-name"
              className="input h-12 text-base sm:h-11"
              value={lastName}
              onChange={(e) => { setLastName(e.target.value); clearFieldError("last_name"); }}
              aria-invalid={Boolean(fieldErrors.last_name?.[0])}
              required
              maxLength={80}
            />
            {fieldErrors.last_name?.[0] ? <p className="field-error">{fieldErrors.last_name[0]}</p> : null}
          </div>
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
            <button type="button" onClick={resetToPhone} className="btn btn-secondary btn-lg h-12 w-full text-base sm:h-11 sm:w-auto sm:flex-1 sm:text-sm">
              <ArrowLeft size={15} className="rtl:rotate-180" />
              {tx("Back", "بازگشت")}
            </button>
            <button type="submit" id="reg-next-name" className="btn btn-primary btn-lg h-12 w-full gap-2 text-base sm:h-11 sm:flex-[1.4] sm:text-sm">
              {tx("Next", "بعدی")}
              <ArrowRight size={16} className="rtl:rotate-180" />
            </button>
          </div>
        </form>
      ) : null}

      {/* 4. Gender */}
      {step === "gender" ? (
        <form noValidate onSubmit={submitGender} className="space-y-4">
          <div>
            <div className="label">{tx("Gender", "جنسیت")} <span className="text-bad">*</span></div>
            <p className="mb-3 text-xs leading-6 text-muted">{tx("Choose your gender. This is required.", "جنسیت خود را انتخاب کنید. این مورد الزامی است.")}</p>
            <div className="grid grid-cols-2 gap-3" role="group" aria-label={tx("Gender", "جنسیت")}>
              {([
                { value: "female" as const, symbol: "♀", label: tx("Female", "دختر") },
                { value: "male" as const, symbol: "♂", label: tx("Male", "پسر") },
              ]).map((option) => {
                const selected = gender === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => { setGender(option.value); clearFieldError("gender"); setError(null); }}
                    className={cn(
                      "flex min-h-[112px] flex-col items-center justify-center rounded-2xl border px-3 py-4 text-center transition",
                      selected
                        ? "border-accent bg-accent/15 text-fg shadow-[0_0_0_4px_rgba(139,92,246,0.12)]"
                        : "border-line bg-input/60 text-muted hover:border-linestrong hover:text-fg",
                    )}
                  >
                    <span className={cn("flex h-11 w-11 items-center justify-center rounded-full border text-2xl leading-none", selected ? "border-accent/50 bg-accent/20 text-fg" : "border-line bg-input text-faint")}>
                      {option.symbol}
                    </span>
                    <span className="mt-2 text-sm font-semibold">{option.label}</span>
                  </button>
                );
              })}
            </div>
            {fieldErrors.gender?.[0] ? <p className="field-error mt-2">{fieldErrors.gender[0]}</p> : null}
          </div>
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
            <button type="button" onClick={() => { setStep("name"); setError(null); setFieldErrors({}); }} className="btn btn-secondary btn-lg h-12 w-full text-base sm:h-11 sm:w-auto sm:flex-1 sm:text-sm">
              <ArrowLeft size={15} className="rtl:rotate-180" />
              {tx("Back", "بازگشت")}
            </button>
            <button type="submit" id="reg-next-gender" className="btn btn-primary btn-lg h-12 w-full gap-2 text-base sm:h-11 sm:flex-[1.4] sm:text-sm">
              {tx("Next", "بعدی")}
              <ArrowRight size={16} className="rtl:rotate-180" />
            </button>
          </div>
        </form>
      ) : null}

      {/* 5. Account credentials */}
      {step === "account" ? (
        <form noValidate onSubmit={submitRegistration} className="space-y-4">
          <div>
            <label className="label" htmlFor="reg-username">{tx("Username", "نام کاربری")}</label>
            <input
              id="reg-username"
              dir="ltr"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              className="input h-12 text-base text-start font-mono sm:h-11"
              placeholder={usernamesSuggestions}
              value={username}
              onChange={(e) => { setUsername(e.target.value.toLowerCase()); clearFieldError("username"); }}
              aria-invalid={Boolean(fieldErrors.username?.[0])}
              required
              maxLength={30}
            />
            {fieldErrors.username?.[0] ? (
              <p className="field-error">{fieldErrors.username[0]}</p>
            ) : (
              <p className="hint">{tx("Lowercase letters, numbers and underscores; starts with a letter.", "حروف کوچک انگلیسی، اعداد و زیرخط؛ با حرف شروع شود.")}</p>
            )}
            {usernamesSuggestions !== username ? (
              <button
                type="button"
                onClick={() => { setUsername(usernamesSuggestions); clearFieldError("username"); }}
                className="ds-chip mt-2 max-w-full gap-1.5 border-accent/30! text-accent! transition hover:bg-accent/15"
              >
                <Sparkles size={11} />
                <span className="whitespace-nowrap">{tx("Use suggestion", "پیشنهاد")}:</span>
                <span dir="ltr" className="truncate font-mono">{usernamesSuggestions}</span>
              </button>
            ) : null}
          </div>
          <div>
            <label className="label" htmlFor="reg-pass">{tx("Password", "رمز عبور")}</label>
            <div className="relative">
              <input
                id="reg-pass"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                className="input h-12 pe-11 text-base sm:h-11"
                placeholder={tx("At least 8 characters", "حداقل ۸ کاراکتر")}
                value={password}
                onChange={(e) => { setPassword(e.target.value); clearFieldError("password"); }}
                aria-invalid={Boolean(fieldErrors.password?.[0])}
                required
                minLength={8}
              />
              <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute end-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-faint hover:text-fg" aria-label={tx("Toggle password visibility", "نمایش یا پنهان کردن رمز")}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {fieldErrors.password?.[0] ? (
              <p className="field-error">{fieldErrors.password[0]}</p>
            ) : (
              <p className="hint">{tx("At least 8 characters with one letter and one number.", "حداقل ۸ کاراکتر، شامل یک حرف و یک عدد.")}</p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.66rem]">
              {passwordChecks.map((check) => (
                <span key={check.label} className={`inline-flex items-center gap-1.5 whitespace-nowrap ${check.ok ? "text-ok" : "text-faint"}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${check.ok ? "bg-ok" : "bg-faint"}`} />
                  {check.label}
                </span>
              ))}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="reg-pass2">{tx("Confirm password", "تکرار رمز عبور")}</label>
            <input
              id="reg-pass2"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              className="input h-12 text-base sm:h-11"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => { setConfirmPassword(e.target.value); clearFieldError("confirm_password"); }}
              aria-invalid={Boolean(fieldErrors.confirm_password?.[0])}
              required
              minLength={8}
            />
            {fieldErrors.confirm_password?.[0] ? <p className="field-error">{fieldErrors.confirm_password[0]}</p> : null}
          </div>
          <label className="ds-glass-soft flex cursor-pointer items-start gap-3 px-3.5 py-3">
            <input
              type="checkbox"
              checked={leaderboardOptIn}
              onChange={(e) => setLeaderboardOptIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-violet-500"
            />
            <span>
              <span className="block text-xs font-medium text-fg">{tx("Show me on the opt-in leaderboard", "نمایش من در جدول امتیازات اختیاری")}</span>
              <span className="mt-0.5 block text-[0.68rem] leading-5 text-muted">
                {tx("Only your display name, username, avatar and points are shown. Your phone number is never exposed. You can change this anytime.", "فقط نام نمایشی، نام کاربری، آواتار و امتیاز شما نمایش داده می‌شود. شماره تلفن هرگز نمایش داده نمی‌شود. هر زمان می‌توانید تغییر دهید.")}
              </span>
            </span>
          </label>
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
            <button type="button" onClick={() => { setStep("gender"); setError(null); setFieldErrors({}); }} className="btn btn-secondary btn-lg h-12 w-full text-base sm:h-11 sm:w-auto sm:flex-1 sm:text-sm">
              <ArrowLeft size={15} className="rtl:rotate-180" />
              {tx("Back", "بازگشت")}
            </button>
            <button type="submit" id="reg-submit" disabled={busy} className="btn btn-primary btn-lg h-12 w-full gap-2 text-base sm:h-11 sm:flex-[1.5] sm:text-sm">
              {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <ArrowRight size={17} className="rtl:rotate-180" />}
              {tx("Create account & open portal", "ساخت حساب و ورود به پرونده")}
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-6 text-center text-xs text-muted">
        {tx("Already have an account?", "از قبل حساب دارید؟")}{" "}
        <Link href={`/account/login/?return=${encodeURIComponent(returnTo)}`} className="font-semibold text-accent hover:underline">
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
