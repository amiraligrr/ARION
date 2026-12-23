"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Ban, CalendarClock, CheckCircle2, LifeBuoy, Send, ShieldAlert } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { AccountShell } from "@/components/account/AccountShell";
import { clearBanNotice, loadBanNotice, parseServerDate, type BanNotice } from "@/lib/ban";

function formatBanDate(value: string | null, lang: "fa" | "en"): string | null {
  const date = parseServerDate(value);
  if (!date) return null;
  try {
    return new Intl.DateTimeFormat(lang === "fa" ? "fa-IR" : "en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export default function AccountBannedPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const [notice, setNotice] = useState<BanNotice | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticketNo, setTicketNo] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNotice(loadBanNotice());
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!notice || notice.permanent || !notice.banned_until) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [notice]);

  const bannedUntilText = notice?.permanent ? null : formatBanDate(notice?.banned_until ?? null, lang);
  const bannedAtText = formatBanDate(notice?.banned_at ?? null, lang);
  const untilDate = notice && !notice.permanent ? parseServerDate(notice.banned_until) : null;
  const remainingMs = untilDate ? Math.max(0, untilDate.getTime() - now) : 0;
  const remainingLabel = (() => {
    if (!notice || notice.permanent || !untilDate) return null;
    if (remainingMs <= 0) return tx("This ban is about to be lifted.", "این مسدودیت به‌زودی برداشته می‌شود.");
    const days = Math.floor(remainingMs / 86_400_000);
    const hours = Math.floor((remainingMs % 86_400_000) / 3_600_000);
    const minutes = Math.max(1, Math.floor((remainingMs % 3_600_000) / 60_000));
    const nf = new Intl.NumberFormat(lang === "fa" ? "fa-IR" : "en-US");
    const parts: string[] = [];
    if (days > 0) parts.push(tx(`${nf.format(days)} day(s)`, `${nf.format(days)} روز`));
    if (hours > 0) parts.push(tx(`${nf.format(hours)} hour(s)`, `${nf.format(hours)} ساعت`));
    if (days === 0) parts.push(tx(`${nf.format(minutes)} minute(s)`, `${nf.format(minutes)} دقیقه`));
    return tx(`Remaining: ${parts.join(" and ")}`, `باقی‌مانده: ${parts.join(" و ")}`);
  })();

  const submitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!notice?.ban_token) {
      setError(tx("Sign in again to get a fresh support link.", "دوباره وارد شوید تا لینک تازه پشتیبانی ساخته شود."));
      return;
    }
    if (message.trim().length < 5) {
      setError(tx("Please write a short message (at least 5 characters).", "لطفاً پیام کوتاهی بنویسید (حداقل ۵ نویسه)."));
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ submitted: boolean; ticket_no: string }>("/account/ban-appeal", {
        method: "POST",
        body: { ban_token: notice.ban_token, message: message.trim() },
        skipAuthEvent: true,
      });
      setTicketNo(res.data.ticket_no);
      setMessage("");
      setSupportOpen(false);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "invalid_ban_token") {
          clearBanNotice();
          setError(tx("Your support link has expired. Please sign in again to get a new one.", "لینک پشتیبانی منقضی شده است. لطفاً دوباره وارد شوید تا لینک جدید ساخته شود."));
        } else {
          setError(err.message);
        }
      } else {
        setError(tx("Unable to send your message. Please try again.", "ارسال پیام ممکن نشد. دوباره تلاش کنید."));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AccountShell
      title={tx("You are banned from all apps", "شما از همه اپ‌ها مسدود شده‌اید")}
      subtitle={tx(
        "Your ARION account and every application covered by ARION are blocked while this ban is active.",
        "حساب ARION و همه اپلیکیشن‌های تحت پوشش ARION تا زمانی که این مسدودیت فعال است در دسترس نیستند.",
      )}
    >
      {!loaded ? null : (
        <div className="space-y-4">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-bad/25 bg-bad/10 text-bad">
              <Ban size={26} />
            </span>
          </div>

          <div className="account-ban-box rounded-2xl border border-bad/20 bg-bad/[0.07] p-4">
            <div className="flex items-center gap-2 text-[0.68rem] font-semibold text-bad">
              <ShieldAlert size={14} />
              {tx("Ban reason", "دلیل مسدودیت")}
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm font-medium leading-7 text-fg" dir="auto">
              {notice?.reason || tx("Your account was blocked by ARION administration.", "حساب شما توسط مدیریت ARION مسدود شده است.")}
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="ds-glass-soft flex items-start gap-2.5 p-3">
              <CalendarClock size={15} className="mt-0.5 shrink-0 text-accent" />
              <div className="min-w-0">
                <div className="text-[0.62rem] text-faint">{tx("Duration", "مدت مسدودیت")}</div>
                <div className="mt-0.5 text-xs font-semibold leading-5 text-fg">
                  {notice?.permanent
                    ? tx("Permanent ban", "مسدودیت دائمی")
                    : bannedUntilText
                      ? tx(`Banned until ${bannedUntilText}`, `مسدود تا ${bannedUntilText}`)
                      : tx("Timed ban", "مسدودیت زمان‌دار")}
                </div>
                {remainingLabel ? <div className="mt-1 text-[0.66rem] leading-5 text-muted">{remainingLabel}</div> : null}
              </div>
            </div>
            <div className="ds-glass-soft flex items-start gap-2.5 p-3">
              <Ban size={15} className="mt-0.5 shrink-0 text-bad" />
              <div className="min-w-0">
                <div className="text-[0.62rem] text-faint">{tx("Started", "شروع مسدودیت")}</div>
                <div className="mt-0.5 text-xs font-semibold leading-5 text-fg">
                  {bannedAtText ?? tx("Recently", "اخیراً")}
                </div>
              </div>
            </div>
          </div>

          {ticketNo ? (
            <div className="flex items-start gap-2 rounded-2xl border border-ok/25 bg-ok/10 px-3.5 py-3 text-xs leading-5 text-ok">
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              <span>
                {tx(`Your message was sent to support. Ticket: ${ticketNo}`, `پیام شما به پشتیبانی ارسال شد. شماره تیکت: ${ticketNo}`)}
              </span>
            </div>
          ) : null}

          {supportOpen ? (
            <form onSubmit={submitAppeal} className="ds-glass-soft space-y-3 p-3.5">
              <div>
                <label className="label" htmlFor="ban-appeal-message">
                  {tx("Message to support", "پیام به پشتیبانی")}
                </label>
                <textarea
                  id="ban-appeal-message"
                  className="textarea"
                  rows={4}
                  maxLength={4000}
                  placeholder={tx(
                    "Explain why this ban seems unrelated or a mistake…",
                    "توضیح دهید چرا این مسدودیت نامرتبط یا اشتباه به نظر می‌رسد…",
                  )}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  required
                />
              </div>
              {error ? <p className="field-error">{error}</p> : null}
              <div className="flex items-center justify-end gap-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSupportOpen(false)} disabled={busy}>
                  {tx("Cancel", "انصراف")}
                </button>
                <button type="submit" className="btn btn-primary btn-sm gap-1.5" disabled={busy}>
                  {busy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Send size={14} />}
                  {tx("Send to support", "ارسال به پشتیبانی")}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-2.5">
              <p className="text-center text-[0.72rem] leading-6 text-muted">
                {tx(
                  "Think this ban is unrelated or a mistake? Contact ARION Support with your reason.",
                  "فکر می‌کنید این مسدودیت نامرتبط است یا اشتباهی رخ داده؟ با دلیل خود به پشتیبانی ARION پیام بدهید.",
                )}
              </p>
              <button
                type="button"
                className="btn btn-primary w-full gap-2"
                onClick={() => {
                  setError(null);
                  setSupportOpen(true);
                }}
                disabled={!notice?.ban_token}
              >
                <LifeBuoy size={16} />
                {tx("Contact support", "ارتباط با پشتیبانی")}
              </button>
              {!notice?.ban_token ? (
                <p className="text-center text-[0.66rem] leading-5 text-faint">
                  {tx("Sign in again to refresh your support link.", "برای تازه‌سازی لینک پشتیبانی دوباره وارد شوید.")}
                </p>
              ) : null}
            </div>
          )}

          <div className="flex items-center justify-center gap-3 pt-1 text-[0.72rem]">
            <Link href="/" className="font-medium text-accent hover:underline">
              {tx("ARION home", "خانه ARION")}
            </Link>
            <span className="text-faint">·</span>
            <Link href="/account/login/" className="text-muted hover:text-fg">
              {tx("Sign in again", "ورود دوباره")}
            </Link>
          </div>
        </div>
      )}
    </AccountShell>
  );
}
