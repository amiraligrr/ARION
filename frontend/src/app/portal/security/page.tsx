"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, KeyRound, Laptop, LogOut, MonitorSmartphone, ShieldCheck, Trash2 } from "lucide-react";
import { api, ApiError, setUserCsrfToken } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import { formatDateTime } from "@/lib/utils";
import { ConfirmDialog, ErrorBlock, LoadingBlock, PageHeader, Panel } from "@/components/ui";

interface SessionItem {
  id: number;
  device: string;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  is_current: boolean;
}

export default function PortalSecurityPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const toast = useToast();
  const sessions = useApi<{ items: SessionItem[] }>("/account/sessions");

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  const [revoking, setRevoking] = useState<number | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deletion, setDeletion] = useState<{ grace_days: number; purge_after?: string | null } | null>(null);

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);
    if (next.length < 8) {
      setPwError(tx("New password must be at least 8 characters.", "رمز عبور جدید باید حداقل ۸ کاراکتر باشد."));
      return;
    }
    if (next !== confirm) {
      setPwError(tx("New password and confirmation do not match.", "رمز جدید و تکرار آن یکسان نیستند."));
      return;
    }
    setPwBusy(true);
    try {
      const res = await api<{ success: boolean; message: string }>("/account/change-password", {
        method: "POST",
        body: { current_password: current, new_password: next },
      });
      setPwSuccess(res.data.message || tx("Password updated. Other sessions were signed out.", "رمز عبور به‌روزرسانی شد. سایر نشست‌ها خارج شدند."));
      setCurrent("");
      setNext("");
      setConfirm("");
      sessions.reload();
      toast.success(tx("Password changed.", "رمز عبور تغییر کرد."));
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fieldErrors();
        setPwError(fields.new_password?.[0] ?? fields.current_password?.[0] ?? err.message);
      } else {
        setPwError(tx("Unable to change password.", "تغییر رمز عبور ممکن نشد."));
      }
    } finally {
      setPwBusy(false);
    }
  };

  const revokeSession = async (id: number, isCurrent: boolean) => {
    setRevoking(id);
    try {
      await api(`/account/sessions/${id}`, { method: "DELETE" });
      if (isCurrent) {
        setUserCsrfToken(null);
        window.location.assign("/account/login/");
        return;
      }
      toast.success(tx("Session signed out.", "نشست خارج شد."));
      sessions.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to revoke the session.", "خارج کردن نشست ممکن نشد."));
    } finally {
      setRevoking(null);
    }
  };

  const requestDeletion = async () => {
    setDeleteError(null);
    if (!deletePassword) {
      setDeleteError(tx("Enter your password to confirm.", "برای تأیید، رمز عبور را وارد کنید."));
      return;
    }
    setDeleteBusy(true);
    try {
      const res = await api<{ requested: boolean; grace_days: number; purge_after?: string | null }>("/account/delete-request", {
        method: "POST",
        body: { password: deletePassword },
      });
      setUserCsrfToken(null);
      setDeletion(res.data);
      setDeleteOpen(false);
    } catch (err) {
      if (err instanceof ApiError) setDeleteError(err.message);
      else setDeleteError(tx("Unable to request account deletion.", "درخواست حذف حساب ممکن نشد."));
    } finally {
      setDeleteBusy(false);
    }
  };

  if (deletion) {
    return (
      <div>
        <PageHeader eyebrow={tx("ARION Portal", "پرونده کاربری ARION")} title={tx("Account deletion requested", "درخواست حذف حساب ثبت شد")} />
        <div className="ds-glass-strong mx-auto max-w-xl p-6 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-warn/15 text-warn">
            <AlertTriangle size={26} />
          </span>
          <h2 className="mt-4 text-lg font-bold text-fg">{tx("Your account is scheduled for deletion", "حساب شما برای حذف زمان‌بندی شد")}</h2>
          <p className="mt-3 text-xs leading-6 text-muted">
            {tx(
              `You have been signed out everywhere. Your account and linked data will be permanently purged after ${deletion.grace_days} day(s). Contact support before then if you change your mind.`,
              `شما از همه‌جا خارج شدید. حساب و داده‌های متصل شما پس از ${deletion.grace_days} روز به‌طور کامل حذف می‌شوند. اگر نظرتان عوض شد تا قبل از آن با پشتیبانی تماس بگیرید.`,
            )}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Link href="/account/login/" className="btn btn-primary btn-sm">{tx("Go to sign in", "رفتن به صفحه ورود")}</Link>
            <Link href="/" className="btn btn-secondary btn-sm">{tx("ARION home", "خانه ARION")}</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={tx("ARION Portal", "پرونده کاربری ARION")}
        title={tx("Security & sessions", "امنیت و نشست‌ها")}
        subtitle={tx("Change your password, review devices signed in to your ARION account and control account deletion.", "رمز عبور را تغییر دهید، دستگاه‌های واردشده به حساب ARION را بررسی کنید و حذف حساب را کنترل کنید.")}
        actions={<Link href="/portal/settings/" className="btn btn-secondary btn-sm">{tx("Profile & privacy", "پروفایل و حریم خصوصی")}</Link>}
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <form onSubmit={changePassword} className="ds-glass p-5 sm:p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg">
            <KeyRound size={16} className="text-accent" /> {tx("Change password", "تغییر رمز عبور")}
          </div>
          <p className="mt-1.5 text-[0.7rem] leading-6 text-muted">
            {tx("Your current session stays signed in. All other account sessions and OAuth tokens will be signed out.", "نشست فعلی شما باقی می‌ماند. سایر نشست‌های حساب و توکن‌های OAuth خارج می‌شوند.")}
          </p>
          {pwError ? (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs leading-5 text-bad">
              <ShieldCheck size={15} className="mt-0.5 shrink-0" /> {pwError}
            </div>
          ) : null}
          {pwSuccess ? (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-ok/25 bg-ok/10 px-3.5 py-3 text-xs leading-5 text-ok">
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> {pwSuccess}
            </div>
          ) : null}
          <div className="mt-4 space-y-3.5">
            <div>
              <label className="label" htmlFor="sec-current">{tx("Current password", "رمز عبور فعلی")}</label>
              <input id="sec-current" type={showPass ? "text" : "password"} autoComplete="current-password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="sec-new">{tx("New password", "رمز عبور جدید")}</label>
                <div className="relative">
                  <input id="sec-new" type={showPass ? "text" : "password"} autoComplete="new-password" className="input pe-10" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />
                  <button type="button" onClick={() => setShowPass((v) => !v)} className="absolute end-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-faint hover:text-fg" aria-label={tx("Toggle password visibility", "نمایش یا پنهان کردن رمز")}>
                    {showPass ? <EyeOff size={15} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="sec-confirm">{tx("Confirm new password", "تکرار رمز جدید")}</label>
                <input id="sec-confirm" type={showPass ? "text" : "password"} autoComplete="new-password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
              </div>
            </div>
            <button type="submit" disabled={pwBusy} className="btn btn-primary w-full gap-2">
              {pwBusy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <KeyRound size={15} />}
              {tx("Update password", "به‌روزرسانی رمز عبور")}
            </button>
          </div>
        </form>

        <div className="space-y-5">
          <Panel
            title={tx("Active sessions", "نشست‌های فعال")}
            description={tx("Devices currently signed in to your ARION account.", "دستگاه‌هایی که اکنون وارد حساب ARION شما هستند.")}
            actions={<button type="button" onClick={() => sessions.reload()} className="text-[0.7rem] font-medium text-accent hover:underline">{tx("Refresh", "به‌روزرسانی")}</button>}
            bodyClassName="px-0! pb-0!"
          >
            {sessions.loading && !sessions.data ? (
              <div className="px-5 pb-5"><LoadingBlock /></div>
            ) : sessions.error && !sessions.data ? (
              <div className="px-5 pb-5"><ErrorBlock message={sessions.error.message} onRetry={sessions.reload} /></div>
            ) : (
              <div className="divide-y divide-line/60">
                {sessions.data?.items.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-accent/10 text-accent">
                      {s.device.toLowerCase().includes("android") || s.device.toLowerCase().includes("ios") ? <MonitorSmartphone size={16} /> : <Laptop size={16} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-fg">
                        <span className="truncate whitespace-nowrap">{s.device}</span>
                        {s.is_current ? <span className="badge badge-ok shrink-0 py-0! text-[0.6rem]">{tx("Current", "فعلی")}</span> : null}
                      </div>
                      <div className="mt-0.5 truncate whitespace-nowrap text-[0.64rem] text-faint">
                        {tx("Last seen", "آخرین فعالیت")}: {formatDateTime(s.last_seen_at, lang)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={revoking === s.id}
                      onClick={() => void revokeSession(s.id, s.is_current)}
                      className="btn btn-ghost btn-sm shrink-0 gap-1 text-bad!"
                    >
                      <LogOut size={13} /> {tx("Revoke", "خارج کردن")}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <div className="ds-glass border-bad/20 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-bad">
              <AlertTriangle size={16} /> {tx("Danger zone", "منطقه خطر")}
            </div>
            <p className="mt-2 text-[0.7rem] leading-6 text-muted">
              {tx(
                "Deleting your ARION account signs you out everywhere immediately and schedules permanent deletion of your profile, sessions, tokens, connected apps, achievements, points and support tickets after the grace period.",
                "حذف حساب ARION شما را فوراً از همه‌جا خارج می‌کند و حذف دائمی پروفایل، نشست‌ها، توکن‌ها، اپ‌های متصل، دستاوردها، امتیازها و تیکت‌های پشتیبانی را پس از مهلت مشخص زمان‌بندی می‌کند.",
              )}
            </p>
            <button type="button" onClick={() => { setDeletePassword(""); setDeleteError(null); setDeleteOpen(true); }} className="btn btn-danger-soft btn-sm mt-4 gap-1.5">
              <Trash2 size={14} /> {tx("Delete my account", "حذف حساب من")}
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={requestDeletion}
        loading={deleteBusy}
        danger
        title={tx("Delete ARION account?", "حذف حساب ARION؟")}
        description={tx(
          "This action cannot be undone after the grace period. Enter your password to confirm. You will be signed out immediately.",
          "این اقدام پس از پایان مهلت قابل بازگشت نیست. برای تأیید رمز عبور خود را وارد کنید. بلافاصله از حساب خارج می‌شوید.",
        )}
        confirmLabel={tx("Request deletion", "درخواست حذف")}
      >
        <div className="mt-4">
          <label className="label" htmlFor="del-pass">{tx("Password", "رمز عبور")}</label>
          <input id="del-pass" type="password" autoComplete="current-password" className="input" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} />
          {deleteError ? <p className="field-error">{deleteError}</p> : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}
