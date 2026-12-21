"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, BadgeCheck, CheckCircle2, ExternalLink, LockKeyhole, ShieldCheck, Smartphone, UserRound, XCircle } from "lucide-react";
import { api, ApiError, setUserCsrfToken } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { AccountShell } from "@/components/account/AccountShell";

interface ConsentInfo {
  application: { app_id: string; name: string; package_name: string; icon_url: string };
  client_id: string;
  scopes: Array<{ scope: string; label: string; description: string; required: boolean }>;
  already_granted: string[];
  user: { display_name: string; username: string; avatar_url: string } | null;
}

const FA_SCOPES: Record<string, { label: string; description: string }> = {
  openid: { label: "شناسه ARION", description: "برای ورود امن شما به اپلیکیشن با حساب ARION ضروری است." },
  profile: { label: "پروفایل پایه", description: "نام، نام کاربری و تصویر پروفایل شما را با اپلیکیشن به اشتراک می‌گذارد." },
  "profile:city": { label: "شهر", description: "شهر انتخابی شما را با اپلیکیشن به اشتراک می‌گذارد." },
  phone: { label: "شماره تلفن تأییدشده", description: "شماره تلفن تأییدشده شما را با اپلیکیشن به اشتراک می‌گذارد." },
};

function ConsentContent() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const paramsObj = useMemo<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    new URLSearchParams(search).forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }, [search]);

  const [info, setInfo] = useState<ConsentInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyDecision, setBusyDecision] = useState<"approve" | "deny" | null>(null);
  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
  const [decision, setDecision] = useState<"approve" | "deny" | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await api<{ user: unknown; csrf_token: string }>("/account/me", { skipAuthEvent: true });
        if (!active) return;
        setUserCsrfToken(me.data.csrf_token);
        const res = await api<ConsentInfo>("/oauth/consent-info", { query: paramsObj, skipAuthEvent: true });
        if (!active) return;
        setInfo(res.data);
        setLoading(false);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          const ret = `/api/v1/oauth/authorize${search ? `?${search}` : ""}`;
          window.location.assign(`/account/login/?return=${encodeURIComponent(ret)}`);
          return;
        }
        setError(err instanceof ApiError ? err.message : tx("Unable to load this authorization request.", "بارگذاری این درخواست مجوز ممکن نیست."));
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [paramsObj, search]);

  const decide = async (choice: "approve" | "deny") => {
    setBusyDecision(choice);
    setError(null);
    try {
      const res = await api<{ redirect_url: string; decision: string }>("/oauth/consent", {
        method: "POST",
        body: { ...paramsObj, decision: choice },
        skipAuthEvent: true,
      });
      setDecision(choice);
      setRedirectUrl(res.data.redirect_url);
      window.setTimeout(() => {
        try {
          window.location.assign(res.data.redirect_url);
        } catch {
          /* custom scheme navigation may be blocked in desktop browsers; manual button remains */
        }
      }, 900);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tx("Unable to submit your decision. Please try again.", "ثبت تصمیم شما ممکن نشد. دوباره تلاش کنید."));
    } finally {
      setBusyDecision(null);
    }
  };

  if (loading) {
    return (
      <AccountShell title={tx("Authorize application", "تأیید دسترسی اپلیکیشن")} subtitle={tx("Checking your ARION session and this authorization request…", "در حال بررسی نشست ARION و درخواست مجوز…")}>
        <div className="flex items-center justify-center py-10">
          <span className="h-6 w-6 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
        </div>
      </AccountShell>
    );
  }

  if (redirectUrl && info) {
    const allowed = decision === "approve";
    return (
      <AccountShell
        title={allowed ? tx("Authorization approved", "دسترسی تأیید شد") : tx("Authorization denied", "دسترسی رد شد")}
        subtitle={
          allowed
            ? tx(`Returning you to ${info.application.name}…`, `در حال بازگشت به ${info.application.name}…`)
            : tx(`No access was granted. Returning you to ${info.application.name}…`, `هیچ دسترسی داده نشد. در حال بازگشت به ${info.application.name}…`)
        }
      >
        <div className="space-y-5 text-center">
          <span className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${allowed ? "bg-ok/15 text-ok" : "bg-bad/15 text-bad"}`}>
            {allowed ? <CheckCircle2 size={28} /> : <XCircle size={28} />}
          </span>
          <p className="text-xs leading-6 text-muted">
            {allowed
              ? tx("The browser will open the app using its registered callback address. If nothing happens, use the button below.", "مرورگر اپلیکیشن را با آدرس بازگشت ثبت‌شده باز می‌کند. اگر اتفاقی نیفتاد، از دکمه زیر استفاده کنید.")
              : tx("The app received an access_denied response. You can close this page or return to ARION.", "اپلیکیشن پاسخ access_denied دریافت کرد. می‌توانید این صفحه را ببندید یا به ARION بازگردید.")}
          </p>
          <a href={redirectUrl} className="btn btn-primary btn-lg w-full gap-2">
            <ExternalLink size={16} />
            {tx(`Open ${info.application.name}`, `باز کردن ${info.application.name}`)}
          </a>
          <Link href="/portal/" className="btn btn-secondary w-full">
            {tx("Go to ARION portal", "رفتن به پرونده ARION")}
          </Link>
        </div>
      </AccountShell>
    );
  }

  if (error || !info) {
    return (
      <AccountShell title={tx("Authorization request unavailable", "درخواست مجوز در دسترس نیست")} subtitle={error ?? undefined}>
        <div className="space-y-4">
          <div className="flex items-start gap-2 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs leading-5 text-bad">
            <ShieldCheck size={15} className="mt-0.5 shrink-0" />
            {error ?? tx("This authorization link is invalid or expired.", "این لینک مجوز نامعتبر یا منقضی است.")}
          </div>
          <Link href="/portal/" className="btn btn-primary w-full">
            {tx("Back to ARION portal", "بازگشت به پرونده ARION")}
          </Link>
        </div>
      </AccountShell>
    );
  }

  return (
    <AccountShell
      wide
      title={tx("Authorize this application", "تأیید دسترسی این اپلیکیشن")}
      subtitle={tx("Review the permissions below before continuing with Login with ARION.", "قبل از ادامه ورود با ARION، دسترسی‌های زیر را بررسی کنید.")}
    >
      <div className="space-y-5">
        <div className="ds-glass-soft flex items-center gap-3.5 p-4">
          <span className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-line bg-accent/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={info.application.icon_url} alt={info.application.name} className="h-full w-full object-cover" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-base font-semibold text-fg">{info.application.name}</h3>
              <span className="ds-chip py-0.5! text-[0.62rem]">
                <Smartphone size={11} /> {tx("Android app", "اپ اندروید")}
              </span>
            </div>
            <div className="mt-1 truncate font-mono text-[0.68rem] text-faint">{info.client_id}</div>
            <div className="mt-0.5 truncate text-[0.68rem] text-muted">{info.application.package_name}</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-line bg-input/60 px-3.5 py-2.5">
          <span className="h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-line bg-accent/15">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={info.user?.avatar_url ?? ""} alt="" className="h-full w-full object-cover" />
          </span>
          <div className="min-w-0 flex-1 text-xs">
            <span className="text-faint">{tx("Signed in as", "واردشده به‌عنوان")} </span>
            <span className="font-semibold text-fg">{info.user?.display_name}</span>
            <span className="text-muted"> @{info.user?.username}</span>
          </div>
          <UserRound size={15} className="text-accent" />
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold text-fg">{tx("This app is requesting access to:", "این اپلیکیشن درخواست دسترسی به موارد زیر دارد:")}</div>
          <ul className="space-y-2">
            {info.scopes.map((s) => {
              const fa = FA_SCOPES[s.scope];
              const label = lang === "fa" && fa ? fa.label : s.label;
              const desc = lang === "fa" && fa ? fa.description : s.description;
              const granted = info.already_granted.includes(s.scope);
              return (
                <li key={s.scope} className="ds-glass-soft flex items-start gap-3 px-3.5 py-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-accent/12 text-accent">
                    {s.scope === "phone" ? <BadgeCheck size={14} /> : s.scope === "openid" ? <LockKeyhole size={14} /> : <UserRound size={14} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-xs font-semibold text-fg">
                      {label}
                      <code className="rounded-md border border-line bg-input px-1.5 py-0.5 font-mono text-[0.62rem] font-normal text-muted">{s.scope}</code>
                      {granted ? <span className="badge badge-ok py-0! text-[0.6rem]">{tx("Previously granted", "قبلاً داده‌شده")}</span> : null}
                    </span>
                    <span className="mt-1 block text-[0.7rem] leading-5 text-muted">{desc}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rounded-xl border border-line bg-input/50 px-3.5 py-3 text-[0.68rem] leading-5 text-muted">
          {tx(
            "ARION will share only the permissions you approve. The app receives a unique pseudonymous subject for your account, never your phone number or password unless you explicitly allow the phone permission. You can revoke access anytime in the portal.",
            "ARION فقط دسترسی‌هایی را که تأیید کنید به اشتراک می‌گذارد. اپلیکیشن یک شناسه یکتا و مستعار برای حساب شما دریافت می‌کند، نه شماره تلفن یا رمز عبور شما را مگر اینکه دسترسی تلفن را صریحاً اجازه دهید. هر زمان می‌توانید در پرونده کاربری دسترسی را لغو کنید.",
          )}
        </div>

        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs leading-5 text-bad">
            <ShieldCheck size={15} className="mt-0.5 shrink-0" />
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busyDecision !== null}
            onClick={() => void decide("deny")}
            className="btn btn-secondary btn-lg"
          >
            {busyDecision === "deny" ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" /> : <XCircle size={16} />}
            {tx("Deny", "رد کردن")}
          </button>
          <button
            type="button"
            disabled={busyDecision !== null}
            onClick={() => void decide("approve")}
            className="btn btn-primary btn-lg"
          >
            {busyDecision === "approve" ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <ArrowRight size={16} className="rtl:rotate-180" />}
            {tx("Allow & continue", "اجازه و ادامه")}
          </button>
        </div>
      </div>
    </AccountShell>
  );
}

export default function ConsentPage() {
  return (
    <Suspense fallback={null}>
      <ConsentContent />
    </Suspense>
  );
}
