"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, CheckCircle2, Clock3, ExternalLink, Link2, ShieldCheck, Smartphone, Trophy, Unlink } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { ConnectedApp } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import { formatDateTime, formatDuration, formatNumber, formatRelative } from "@/lib/utils";
import { ConfirmDialog, EmptyState, ErrorBlock, LoadingBlock, PageHeader } from "@/components/ui";

const FA_PERMS: Record<string, string> = {
  openid: "ورود امن با ARION",
  profile: "پروفایل پایه (نام، نام کاربری، تصویر)",
  "profile:city": "شهر",
  phone: "شماره تلفن تأییدشده",
};

export default function PortalAppsPage() {
  const { lang } = useI18n();
  const toast = useToast();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const apps = useApi<{ items: ConnectedApp[] }>("/account/apps");
  const [disconnectApp, setDisconnectApp] = useState<ConnectedApp | null>(null);
  const [busy, setBusy] = useState(false);

  const confirmDisconnect = async () => {
    if (!disconnectApp) return;
    setBusy(true);
    try {
      await api(`/account/apps/${disconnectApp.app_id}/disconnect`, { method: "POST" });
      toast.success(tx(`${disconnectApp.name} disconnected. Its access tokens were revoked.`, `${disconnectApp.name} قطع شد. توکن‌های دسترسی آن باطل شد.`));
      setDisconnectApp(null);
      apps.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to disconnect the app.", "قطع اتصال اپ ممکن نشد."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow={tx("ARION Portal", "پرونده کاربری ARION")}
        title={tx("Connected applications", "اپلیکیشن‌های متصل")}
        subtitle={tx(
          "Every Amiraligrr app that signed you in with ARION. Review its permissions and disconnect instantly if you no longer use it.",
          "هر اپلیکیشن امیرعلی‌گر که با ARION وارد شده‌اید. دسترسی‌های آن را بررسی کنید و اگر دیگر استفاده نمی‌کنید فوراً قطع کنید.",
        )}
        actions={<Link href="/#ecosystem" className="btn btn-secondary btn-sm gap-1.5"><Smartphone size={14} /> {tx("Explore apps", "مشاهده اپ‌ها")}</Link>}
      />

      {apps.loading && !apps.data ? <LoadingBlock /> : null}
      {apps.error && !apps.data ? <ErrorBlock message={apps.error.message} onRetry={apps.reload} /> : null}

      {apps.data && apps.data.items.length === 0 ? (
        <div className="ds-glass">
          <EmptyState
            icon={Link2}
            title={tx("No connected applications", "هیچ اپلیکیشن متصلی وجود ندارد")}
            description={tx("When you choose “Login with ARION” inside an Amiraligrr app and approve it, the app appears here with the permissions you granted.", "وقتی داخل یک اپلیکیشن امیرعلی‌گر گزینه «ورود با ARION» را انتخاب و تأیید کنید، اپلیکیشن با دسترسی‌های اعطاشده اینجا نمایش داده می‌شود.")}
            action={<Link href="/account/login/" className="btn btn-primary btn-sm">{tx("Go to sign in", "رفتن به صفحه ورود")}</Link>}
          />
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        {apps.data?.items.map((app) => (
          <article key={app.app_id} className="ds-glass ds-glass-hover flex flex-col p-5">
            <div className="flex items-start gap-3.5">
              <span className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-line bg-accent/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={app.icon_url} alt={app.name} className="h-full w-full object-cover" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-base font-semibold text-fg">{app.name}</h2>
                  <span className="badge badge-ok"><span className="status-dot status-dot-ok" /> {tx("Connected", "متصل")}</span>
                </div>
                <div className="mt-1 truncate font-mono text-[0.65rem] text-faint">{app.package_name}</div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.68rem] text-muted">
                  {app.category ? <span>{app.category}</span> : null}
                  {app.current_version ? <span>v{app.current_version}</span> : null}
                  {app.last_activity_at ? (
                    <span className="inline-flex items-center gap-1"><Clock3 size={11} /> {formatRelative(app.last_activity_at, lang)}</span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="ds-glass-soft px-3 py-2.5">
                <div className="text-[0.62rem] text-faint">{tx("Time in app", "زمان استفاده")}</div>
                <div className="mt-1 text-sm font-semibold text-fg">
                  {app.usage.has_usage_data && app.usage.usage_seconds !== null ? formatDuration(app.usage.usage_seconds, lang) : "—"}
                </div>
              </div>
              <div className="ds-glass-soft px-3 py-2.5">
                <div className="text-[0.62rem] text-faint">{tx("Sessions", "نشست‌ها")}</div>
                <div className="mt-1 text-sm font-semibold text-fg">{formatNumber(app.usage.sessions, lang)}</div>
              </div>
              <div className="ds-glass-soft px-3 py-2.5">
                <div className="text-[0.62rem] text-faint">{tx("Events", "رویدادها")}</div>
                <div className="mt-1 text-sm font-semibold text-fg">{formatNumber(app.usage.events, lang)}</div>
              </div>
            </div>
            {!app.usage.has_usage_data ? (
              <p className="mt-2 text-[0.64rem] text-faint">{tx("No timed session data yet — event counts are still tracked.", "هنوز داده زمان‌دار نشست ثبت نشده — شمارش رویدادها همچنان انجام می‌شود.")}</p>
            ) : null}

            <div className="mt-4">
              <div className="mb-2 text-[0.68rem] font-semibold uppercase tracking-wider text-faint">{tx("Permissions you granted", "دسترسی‌های اعطاشده")}</div>
              <div className="space-y-1.5">
                {app.permissions.map((p) => (
                  <div key={p.scope} className="flex items-start gap-2 rounded-lg border border-line/70 bg-input/50 px-3 py-2 text-[0.7rem]">
                    <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-ok" />
                    <div className="min-w-0">
                      <span className="font-medium text-fg">{lang === "fa" && FA_PERMS[p.scope] ? FA_PERMS[p.scope] : p.label}</span>
                      <span className="text-faint"> · </span>
                      <span className="text-muted">{lang === "fa" && FA_PERMS[p.scope] ? `${p.scope}` : p.description}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <div className="text-[0.64rem] text-faint">
                {app.granted_at ? `${tx("Granted", "تاریخ دسترسی")}: ${formatDateTime(app.granted_at, lang)}` : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {app.links.bazaar_url ? (
                  <a href={app.links.bazaar_url} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm gap-1">
                    {tx("Bazaar", "بازار")} <ExternalLink size={12} />
                  </a>
                ) : null}
                {app.links.myket_url ? (
                  <a href={app.links.myket_url} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm gap-1">
                    {tx("Myket", "مایکت")} <ExternalLink size={12} />
                  </a>
                ) : null}
                <button type="button" onClick={() => setDisconnectApp(app)} className="btn btn-danger-soft btn-sm gap-1.5">
                  <Unlink size={13} /> {tx("Disconnect", "قطع اتصال")}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="ds-glass mt-6 flex items-start gap-3 p-4">
        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-accent" />
        <p className="text-[0.7rem] leading-6 text-muted">
          {tx(
            "Disconnecting an app revokes every access token and refresh token issued to it immediately and asks for your consent again next time. Your achievements and points stay on your ARION account.",
            "قطع اتصال اپ، همه توکن‌های دسترسی و تازه‌سازی صادرشده برای آن را فوراً باطل می‌کند و دفعه بعد دوباره رضایت شما را می‌خواهد. دستاوردها و امتیازهای شما در حساب ARION باقی می‌ماند.",
          )}
        </p>
      </div>

      <ConfirmDialog
        open={disconnectApp !== null}
        onClose={() => setDisconnectApp(null)}
        onConfirm={confirmDisconnect}
        loading={busy}
        danger
        title={tx("Disconnect application?", "قطع اتصال اپلیکیشن؟")}
        description={
          disconnectApp
            ? tx(
                `Disconnect ${disconnectApp.name}? All of its access tokens will be revoked immediately and the app will need to ask for your permission again.`,
                `اتصال ${disconnectApp.name} قطع شود؟ همه توکن‌های دسترسی آن فوراً باطل می‌شوند و اپ باید دوباره از شما اجازه بگیرد.`,
              )
            : null
        }
        confirmLabel={tx("Disconnect", "قطع اتصال")}
      />
    </div>
  );
}
