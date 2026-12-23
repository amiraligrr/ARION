"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BadgeCheck,
  Ban,
  CheckCircle2,
  Coins,
  KeyRound,
  LifeBuoy,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  Trophy,
  UserRoundCheck,
  Users,
  Eye,
  EyeOff,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi, useDebounced } from "@/lib/hooks";
import type { ArionUser, AuthEventItem, IdentityAccountDetail, IdentityOverviewData } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import { AppShell } from "@/components/shell/AppShell";
import { formatDateTime, formatNumber, formatRelative } from "@/lib/utils";
import { Badge, Button, ErrorBlock, Field, LoadingBlock, Modal, PageHeader, Pagination, Panel, StatCard, StatusBadge, Toggle } from "@/components/ui";

const PAGE_SIZE = 20;

export default function OwnerIdentitiesPage() {
  const { lang, t } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const toast = useToast();
  const overview = useApi<IdentityOverviewData>("/identity/overview");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 300);
  const [status, setStatus] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [page, setPage] = useState(1);
  const accounts = useApi<ArionUser[]>("/identity/accounts", { search: debouncedSearch || undefined, status: status || undefined, role: roleFilter || undefined, page, per_page: PAGE_SIZE });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<IdentityAccountDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [banTarget, setBanTarget] = useState<{ id: string; name: string } | null>(null);
  const [banReason, setBanReason] = useState("");
  const [banMode, setBanMode] = useState<"permanent" | "temporary">("permanent");
  const [banDays, setBanDays] = useState("7");
  const events = useApi<AuthEventItem[]>("/identity/auth-events", { per_page: 8, page: 1 });
  const settingsApi = useApi<{ settings: { identity?: { otp_delivery_mode?: string; otp_debug_autofill?: boolean } } }>("/settings");
  const otpPreview = useApi<{ mode: string; sms_configured?: boolean; debug_mode?: boolean; debug_autofill?: boolean; items: Array<{ id: number; phone: string; purpose: string; code: string; attempts: number; max_attempts: number; expires_at: string; created_at: string }> }>("/identity/otp-preview");
  const otpMode = otpPreview.data?.mode ?? settingsApi.data?.settings?.identity?.otp_delivery_mode ?? "sms";
  const debugAutofill = otpPreview.data?.debug_autofill ?? settingsApi.data?.settings?.identity?.otp_debug_autofill ?? true;
  const [modeBusy, setModeBusy] = useState(false);

  useEffect(() => {
    if (otpMode !== "onscreen") return;
    const timer = window.setInterval(() => otpPreview.reload(), 8000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otpMode]);

  const toggleOnscreenMode = async () => {
    const next = otpMode === "onscreen" ? "sms" : "onscreen";
    setModeBusy(true);
    try {
      await api("/settings", { method: "PUT", body: { identity: { otp_delivery_mode: next } } });
      toast.success(next === "onscreen" ? tx("On-screen verification enabled. Password recovery is disabled.", "حالت تأیید بدون پیامک فعال شد. بازیابی رمز عبور غیرفعال است.") : tx("SMS verification enabled.", "حالت ارسال پیامک فعال شد."));
      settingsApi.reload();
      otpPreview.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to change verification mode.", "تغییر حالت تأیید ممکن نشد."));
    } finally {
      setModeBusy(false);
    }
  };

  const toggleDebugAutofill = async () => {
    const next = !debugAutofill;
    setModeBusy(true);
    try {
      await api("/settings", { method: "PUT", body: { identity: { otp_debug_autofill: next } } });
      toast.success(
        next
          ? tx("Debug auto-fill enabled. Development codes fill automatically.", "پرکردن خودکار کد در حالت دیباگ فعال شد. کد محیط توسعه خودکار وارد می‌شود.")
          : tx("Debug auto-fill disabled. Development codes are shown but not filled.", "پرکردن خودکار کد در حالت دیباگ غیرفعال شد. کد محیط توسعه نمایش داده می‌شود ولی خودکار وارد نمی‌شود."),
      );
      settingsApi.reload();
      otpPreview.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to change debug auto-fill.", "تغییر پرکردن خودکار کد دیباگ ممکن نشد."));
    } finally {
      setModeBusy(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, status, roleFilter]);

  const loadDetail = async (id: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const res = await api<IdentityAccountDetail>(`/identity/accounts/${id}`);
      setDetail(res.data);
    } catch (err) {
      setDetail(null);
      setDetailError(err instanceof ApiError ? err.message : tx("Unable to load account.", "بارگذاری حساب ممکن نشد."));
    } finally {
      setDetailLoading(false);
    }
  };

  const openAccount = (user: ArionUser) => {
    setSelectedId(user.user_id);
    setDeleteConfirm("");
    void loadDetail(user.user_id);
  };

  const refreshAll = () => {
    overview.reload();
    accounts.reload();
    events.reload();
    if (selectedId) void loadDetail(selectedId);
  };

  const runAction = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      toast.success(label);
      refreshAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Action failed.", "عملیات ناموفق بود."));
    } finally {
      setBusy(false);
    }
  };

  const setAccountStatus = (id: string, next: "active" | "suspended") =>
    runAction(next === "active" ? tx("Account activated.", "حساب فعال شد.") : tx("Account suspended.", "حساب معلق شد."), async () => {
      const res = await api<ArionUser>(`/identity/accounts/${id}`, { method: "PATCH", body: { status: next } });
      setDetail((prev) => (prev ? { ...prev, user: { ...prev.user, status: res.data.status ?? next } } : prev));
    });

  const openBanDialog = () => {
    if (!detail) return;
    setBanReason("");
    setBanMode("permanent");
    setBanDays("7");
    setBanTarget({ id: detail.user.user_id, name: detail.user.display_name || detail.user.username });
  };

  const banAccount = async () => {
    if (!banTarget) return;
    const reason = banReason.trim();
    if (!reason) {
      toast.error(tx("Enter a reason for the ban.", "دلیل مسدودیت را وارد کنید."));
      return;
    }
    let days: number | null = null;
    if (banMode === "temporary") {
      days = Number(banDays);
      if (!Number.isInteger(days) || days < 1 || days > 3650) {
        toast.error(tx("Enter a valid number of days (1 to 3650).", "تعداد روزها را درست وارد کنید (۱ تا ۳۶۵۰)."));
        return;
      }
    }
    await runAction(tx("Account banned from all applications.", "حساب از همه اپلیکیشن‌ها مسدود شد."), async () => {
      const res = await api<ArionUser>(`/identity/accounts/${banTarget.id}`, {
        method: "PATCH",
        body: { status: "suspended", ban_reason: reason, ban_days: days },
      });
      setDetail((prev) => (prev ? { ...prev, user: { ...prev.user, ...res.data, status: "suspended" } } : prev));
      setBanTarget(null);
    });
  };

  const setAccountRole = (id: string, next: "user" | "admin") =>
    runAction(next === "admin" ? tx("ARION admin access granted.", "دسترسی مدیر ARION داده شد.") : tx("ARION admin access removed.", "دسترسی مدیر ARION گرفته شد."), async () => {
      const res = await api<ArionUser>(`/identity/accounts/${id}`, { method: "PATCH", body: { role: next } });
      setDetail((prev) =>
        prev
          ? { ...prev, user: { ...prev.user, role: res.data.role ?? next, is_admin: res.data.is_admin ?? next === "admin" } }
          : prev,
      );
    });

  const revokeSessions = (id: string) =>
    runAction(tx("User sessions revoked.", "نشست‌های کاربر خارج شدند."), () => api(`/identity/accounts/${id}/revoke-sessions`, { method: "POST" }));

  const revokeTokens = (id: string) =>
    runAction(tx("OAuth tokens revoked.", "توکن‌های OAuth باطل شدند."), () => api(`/identity/accounts/${id}/revoke-tokens`, { method: "POST" }));

  const deleteAccount = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      await api(`/identity/accounts/${detail.user.user_id}`, { method: "DELETE", body: { confirm: deleteConfirm } });
      toast.success(tx("Account permanently deleted.", "حساب به‌طور کامل حذف شد."));
      setSelectedId(null);
      setDetail(null);
      refreshAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to delete account.", "حذف حساب ممکن نشد."));
    } finally {
      setBusy(false);
    }
  };

  const stats = overview.data?.stats;
  const series = overview.data?.series ?? [];
  const maxSeries = Math.max(1, ...series.map((s) => s.active_users));
  const meta = accounts.meta;

  return (
    <AppShell>
      <PageHeader
        eyebrow={tx("Identity & Community", "هویت و جامعه")}
        title={tx("ARION Accounts", "حساب‌های ARION")}
        subtitle={tx(
          "Central end-user accounts across the ecosystem. Search accounts, inspect linked apps and sessions, suspend access or revoke tokens instantly.",
          "حساب‌های کاربری مرکزی در سراسر اکوسیستم. حساب‌ها را جستجو کنید، اپ‌ها و نشست‌های متصل را ببینید، دسترسی را معلق یا توکن‌ها را فوراً باطل کنید.",
        )}
        actions={
          <div className="flex items-center gap-2">
            <Link href="/owner/consents/" className="btn btn-secondary btn-sm gap-1.5"><ShieldCheck size={14} /> {tx("Consents", "دسترسی‌ها")}</Link>
            <Button size="sm" variant="secondary" icon={RefreshCw} loading={overview.loading} onClick={refreshAll}>{tx("Refresh", "به‌روزرسانی")}</Button>
          </div>
        }
      />

      <Panel
        className="mb-4"
        title={tx("Verification delivery mode", "حالت ارسال کد تأیید")}
        description={tx(
          "Switch between real SMS delivery and on-screen verification. On-screen mode auto-fills the code on the registration page, disables password recovery, and shows active codes here for testing. In debug mode the returned development code is auto-filled on registration and password recovery pages.",
          "بین ارسال واقعی پیامک و حالت تأیید بدون پیامک جابه‌جا شوید. در حالت بدون پیامک، کد در صفحه ثبت‌نام خودکار وارد می‌شود، بازیابی رمز عبور غیرفعال است و کدهای فعال اینجا نمایش داده می‌شوند. در حالت دیباگ هم کد محیط توسعه در صفحه‌های ثبت‌نام و بازیابی رمز خودکار پر می‌شود.",
        )}
        actions={
          <Badge tone={otpMode === "onscreen" ? "warn" : "ok"}>{otpMode === "onscreen" ? tx("On-screen mode", "حالت بدون پیامک") : tx("SMS mode", "حالت پیامک")}</Badge>
        }
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <Toggle
            checked={otpMode === "onscreen"}
            disabled={modeBusy}
            onChange={() => void toggleOnscreenMode()}
            label={otpMode === "onscreen" ? tx("On-screen verification is ON", "تأیید بدون پیامک فعال است") : tx("On-screen verification is OFF", "تأیید بدون پیامک غیرفعال است")}
            description={
              otpMode === "onscreen"
                ? tx("Registration works without SMS; password recovery is disabled. Turn off once MeliPayamak SMS is delivering.", "ثبت‌نام بدون پیامک کار می‌کند و بازیابی رمز عبور غیرفعال است. پس از درست‌شدن پیامک MeliPayamak این را خاموش کنید.")
                : tx("Codes are delivered by SMS (MeliPayamak). Turn on to auto-fill registration codes without SMS.", "کدها با پیامک MeliPayamak ارسال می‌شوند. برای وارد شدن خودکار کد در ثبت‌نام بدون پیامک، روشن کنید.")
            }
          />
          <Button size="sm" variant="secondary" icon={RefreshCw} loading={otpPreview.loading} onClick={() => otpPreview.reload()}>{tx("Refresh codes", "بروزرسانی کدها")}</Button>
        </div>
        {otpPreview.data?.sms_configured === false ? (
          <div className="mt-3 rounded-lg border border-warn/25 bg-warn/10 px-3 py-2 text-xs leading-5 text-warn">
            {otpMode === "onscreen"
              ? tx("SMS provider is not connected. On-screen verification is delivering codes instead.", "سرویس پیامک متصل نیست. کدهای تأیید در حالت بدون پیامک ارائه می‌شوند.")
              : tx("SMS provider is not connected. Turn on on-screen verification to auto-fill codes without SMS.", "سرویس پیامک متصل نیست. برای پرکردن خودکار کد بدون پیامک، حالت بدون پیامک را روشن کنید.")}
          </div>
        ) : null}
        {otpPreview.data?.debug_mode ? (
          <div className="mt-4 border-t border-line pt-4">
            <Toggle
              checked={debugAutofill}
              disabled={modeBusy}
              onChange={() => void toggleDebugAutofill()}
              label={debugAutofill ? tx("Debug auto-fill is ON", "پرکردن خودکار کد دیباگ فعال است") : tx("Debug auto-fill is OFF", "پرکردن خودکار کد دیباگ غیرفعال است")}
              description={
                debugAutofill
                  ? tx("Development codes returned by the log SMS provider are filled automatically in registration and password recovery forms.", "کدهای محیط توسعه که ارائه‌دهنده لاگ برمی‌گرداند به‌صورت خودکار در فرم‌های ثبت‌نام و بازیابی رمز وارد می‌شوند.")
                  : tx("Development codes are shown as a badge only and must be entered manually.", "کدهای محیط توسعه فقط به‌صورت نشان نمایش داده می‌شوند و باید دستی وارد شوند.")
              }
            />
          </div>
        ) : null}
        {otpMode === "onscreen" ? (
          <div className="mt-4 border-t border-line pt-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-fg"><Eye size={14} className="text-accent" /> {tx("Active verification codes", "کدهای تأیید فعال")}</div>
            {otpPreview.data && otpPreview.data.items.length > 0 ? (
              <div className="table-wrap rounded-lg border border-line">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{tx("Phone", "شماره")}</th>
                      <th>{tx("Purpose", "کاربرد")}</th>
                      <th>{tx("Code", "کد")}</th>
                      <th>{tx("Attempts", "تلاش‌ها")}</th>
                      <th>{tx("Expires", "انقضا")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {otpPreview.data.items.map((c) => (
                      <tr key={c.id}>
                        <td dir="ltr" className="font-mono text-xs text-fg">{c.phone}</td>
                        <td><Badge tone={c.purpose === "register" ? "info" : "warn"}>{c.purpose}</Badge></td>
                        <td><span dir="ltr" className="ds-mono rounded-md border border-accent/30 bg-accent/10 px-2 py-1 text-sm font-bold tracking-[0.2em] text-fg">{c.code}</span></td>
                        <td className="tnum text-xs text-muted">{c.attempts} / {c.max_attempts}</td>
                        <td className="whitespace-nowrap text-[0.66rem] text-faint">{formatDateTime(c.expires_at, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-lg border border-line bg-input/50 px-3 py-3 text-xs text-muted">{tx("No active on-screen codes right now. They appear here as users request verification.", "در حال حاضر کد فعالی وجود ندارد. با درخواست کاربران، کدها اینجا نمایش داده می‌شوند.")}</div>
            )}
            <p className="mt-2 text-[0.66rem] text-faint">{tx("Codes disappear after verification or expiry. Password recovery requests are rejected in this mode.", "کدها پس از تأیید یا انقضا حذف می‌شوند. در این حالت درخواست بازیابی رمز عبور رد می‌شود.")}</p>
          </div>
        ) : null}
      </Panel>

      {overview.loading && !overview.data ? <LoadingBlock /> : null}
      {overview.error && !overview.data ? <ErrorBlock message={overview.error.message} onRetry={overview.reload} /> : null}

      {stats ? (
        <>
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label={tx("Total accounts", "کل حساب‌ها")} value={formatNumber(stats.total_accounts, lang)} hint={`${formatNumber(stats.active_accounts, lang)} ${tx("active", "فعال")}`} icon={UserRoundCheck} tone="purple" />
            <StatCard label={tx("New today", "جدید امروز")} value={formatNumber(stats.new_today, lang)} hint={`+${formatNumber(stats.new_7d, lang)} / 7d`} icon={Users} tone="info" />
            <StatCard label={tx("Active today", "فعال امروز")} value={formatNumber(stats.active_today, lang)} hint={`DAU avg ${formatNumber(stats.dau_avg_7d, lang)}`} icon={Activity} tone="ok" />
            <StatCard label={tx("MAU", "کاربران فعال ماهانه")} value={formatNumber(stats.mau, lang)} hint={`${formatNumber(stats.ecosystem_active_7d, lang)} / 7d`} icon={Smartphone} tone="info" />
            <StatCard label={tx("Linked installs", "نصب‌های متصل")} value={formatNumber(stats.linked_installations, lang)} hint={`${formatNumber(stats.total_installations, lang)} ${tx("total", "کل")}`} icon={BadgeCheck} tone="ok" />
            <StatCard label={tx("Connected apps", "اپ‌های متصل")} value={formatNumber(stats.connected_apps, lang)} hint={`${formatNumber(stats.active_consents, lang)} ${tx("consents", "رضایت")}`} icon={KeyRound} tone="purple" />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-12">
            <Panel className="xl:col-span-4" title={tx("Ecosystem signals", "شاخص‌های اکوسیستم")} description={tx("Points, achievements, tokens and support.", "امتیازها، دستاوردها، توکن‌ها و پشتیبانی.")}>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: tx("Achievements unlocked", "دستاورد بازشده"), value: stats.achievements_unlocked, icon: Trophy, tone: "text-amber-300" },
                  { label: tx("Points awarded", "امتیاز اعطاشده"), value: stats.points_awarded, icon: Coins, tone: "text-fuchsia-300" },
                  { label: tx("Active access tokens", "توکن‌های فعال"), value: stats.active_access_tokens, icon: KeyRound, tone: "text-cyan-300" },
                  { label: tx("Open support tickets", "تیکت‌های باز"), value: stats.open_tickets, icon: LifeBuoy, tone: "text-emerald-300" },
                ].map((item) => (
                  <div key={item.label} className="ds-glass-soft p-3.5">
                    <item.icon size={16} className={item.tone} />
                    <div className="mt-2 text-[0.66rem] text-muted">{item.label}</div>
                    <div className="tnum mt-1 text-xl font-bold text-fg">{formatNumber(item.value, lang)}</div>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel className="xl:col-span-4" title={tx("Active ARION users — 7 days", "کاربران فعال ARION — ۷ روز")} description={tx("Distinct linked accounts with events per day.", "حساب‌های متصل متمایز دارای رویداد در هر روز.")}>
              <div className="flex h-40 items-end gap-2">
                {series.map((s) => (
                  <div key={s.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${s.date}: ${s.active_users}`}>
                    <span className="tnum text-[0.62rem] text-muted">{formatNumber(s.active_users, lang)}</span>
                    <div className="w-full rounded-t-md bg-gradient-to-t from-violet-600/60 to-cyan-400/80" style={{ height: `${Math.max(4, Math.round((s.active_users / maxSeries) * 100))}%` }} />
                    <span className="text-[0.58rem] text-faint">{s.date.slice(5)}</span>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel className="xl:col-span-4" title={tx("Recent auth activity", "فعالیت‌های اخیر احراز هویت")} actions={<Link href="/owner/security/" className="text-[0.7rem] font-medium text-accent hover:underline">{tx("Audit logs", "گزارش‌های حسابرسی")}</Link>} bodyClassName="px-0! pb-0!">
              {events.data && events.data.length > 0 ? (
                <div className="divide-y divide-line/60">
                  {events.data.slice(0, 8).map((ev) => (
                    <div key={ev.id} className="flex items-start gap-2.5 px-5 py-2.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-[0.68rem] text-fg">{ev.action}</div>
                        <div className="mt-0.5 text-[0.64rem] text-faint">{ev.actor_type} · {formatRelative(ev.created_at, lang)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 pb-5 text-xs text-muted">{tx("No identity events yet.", "هنوز رویداد هویتی ثبت نشده.")}</div>
              )}
            </Panel>
          </div>
        </>
      ) : null}

      <Panel
        className="mt-4"
        title={tx("All ARION accounts", "همه حساب‌های ARION")}
        description={tx("Search by username, name, phone or user id. ARION admin role unlocks admin badges and console links inside connected apps; owner APIs remain protected by the separate owner session.", "جستجو با نام کاربری، نام، شماره تلفن یا شناسه کاربر. نقش مدیر ARION نشان مدیر و لینک کنسول را در اپ‌های متصل فعال می‌کند؛ APIهای مالک همچنان با نشست جداگانه مالک محافظت می‌شوند.")}
        bodyClassName="px-0! pb-0!"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-faint" />
              <input className="input h-9! w-56 ps-8!" placeholder={tx("Search accounts…", "جستجوی حساب‌ها…")} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className="select h-9! w-36" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{tx("All statuses", "همه وضعیت‌ها")}</option>
              <option value="active">{tx("Active", "فعال")}</option>
              <option value="suspended">{tx("Banned", "مسدود")}</option>
              <option value="pending_deletion">{tx("Pending deletion", "در انتظار حذف")}</option>
            </select>
            <select className="select h-9! w-36" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">{tx("All roles", "همه نقش‌ها")}</option>
              <option value="user">{tx("User", "کاربر")}</option>
              <option value="admin">{tx("ARION Admin", "مدیر ARION")}</option>
            </select>
          </div>
        }
      >
        {accounts.loading && !accounts.data ? <LoadingBlock /> : null}
        {accounts.error && !accounts.data ? <div className="px-5"><ErrorBlock message={accounts.error.message} onRetry={accounts.reload} /></div> : null}
        {accounts.data ? (
          accounts.data.length === 0 ? (
            <div className="px-5 pb-5 text-center text-xs text-muted">{tx("No accounts match this filter.", "حسابی با این فیلتر یافت نشد.")}</div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{tx("Account", "حساب")}</th>
                    <th>{tx("User ID", "شناسه کاربر")}</th>
                    <th>{tx("Phone", "تلفن")}</th>
                    <th>{tx("Status", "وضعیت")}</th>
                    <th className="text-end">{tx("Points", "امتیاز")}</th>
                    <th>{tx("Created", "ایجاد")}</th>
                    <th className="text-end">{tx("Actions", "عملیات")}</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.data.map((u) => (
                    <tr key={u.user_id}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <span className="h-8 w-8 shrink-0 overflow-hidden rounded-xl border border-line bg-accent/10">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={u.avatar_url} alt="" className="h-full w-full object-cover" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-fg">{u.display_name || `${u.first_name} ${u.last_name}`}</span>
                              {u.is_admin || u.role === "admin" ? (
                                <Badge tone="warn" className="shrink-0"><ShieldCheck size={10} /> {tx("Admin", "مدیر")}</Badge>
                              ) : null}
                            </div>
                            <div className="truncate text-[0.65rem] text-faint">@{u.username}</div>
                          </div>
                        </div>
                      </td>
                      <td className="font-mono text-[0.68rem] text-muted">{u.user_id}</td>
                      <td dir="ltr" className="font-mono text-[0.68rem] text-muted">{u.phone ?? "—"}</td>
                      <td><StatusBadge status={u.status ?? "active"} label={u.status === "suspended" ? tx("Banned", "مسدود") : undefined} /></td>
                      <td className="tnum text-end text-xs font-semibold text-fg">{formatNumber(u.points_balance, lang)}</td>
                      <td className="whitespace-nowrap text-[0.66rem] text-faint">{formatDateTime(u.created_at, lang)}</td>
                      <td className="text-end">
                        <button type="button" onClick={() => openAccount(u)} className="btn btn-secondary btn-sm">{tx("Inspect", "بررسی")}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
        {meta && meta.total > 0 ? (
          <Pagination page={meta.page} totalPages={meta.total_pages} total={meta.total} perPage={meta.per_page} onChange={setPage} />
        ) : null}
      </Panel>

      <Modal
        open={selectedId !== null}
        onClose={() => { setSelectedId(null); setDetail(null); }}
        title={detail ? `${detail.user.display_name} · @${detail.user.username}` : tx("Account detail", "جزئیات حساب")}
        subtitle={detail ? detail.user.user_id : undefined}
        size="xl"
        footer={
          detail ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {detail.user.status === "active" ? (
                  <Button size="sm" variant="secondary" icon={Ban} loading={busy} onClick={openBanDialog}>{tx("Ban from all apps", "مسدود کردن از همه اپ‌ها")}</Button>
                ) : (
                  <Button size="sm" variant="secondary" icon={CheckCircle2} loading={busy} onClick={() => void setAccountStatus(detail.user.user_id, "active")}>{tx("Activate", "فعال کردن")}</Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  icon={ShieldCheck}
                  loading={busy}
                  onClick={() => void setAccountRole(detail.user.user_id, detail.user.is_admin || detail.user.role === "admin" ? "user" : "admin")}
                >
                  {detail.user.is_admin || detail.user.role === "admin" ? tx("Remove ARION admin", "حذف مدیر ARION") : tx("Make ARION admin", "تعیین مدیر ARION")}
                </Button>
                <Button size="sm" variant="secondary" icon={RefreshCw} loading={busy} onClick={() => void revokeSessions(detail.user.user_id)}>{tx("Revoke sessions", "خارج کردن نشست‌ها")}</Button>
                <Button size="sm" variant="secondary" icon={KeyRound} loading={busy} onClick={() => void revokeTokens(detail.user.user_id)}>{tx("Revoke OAuth tokens", "باطل کردن توکن‌ها")}</Button>
              </div>
              <Button size="sm" variant="ghost" onClick={() => { setSelectedId(null); setDetail(null); }}>{tx("Close", "بستن")}</Button>
            </div>
          ) : null
        }
      >
        {detailLoading && !detail ? <LoadingBlock /> : null}
        {detailError && !detail ? <ErrorBlock message={detailError} onRetry={() => selectedId && void loadDetail(selectedId)} /> : null}
        {detail ? (
          <div className="space-y-4">
            <div className="ds-glass-soft flex flex-wrap items-center gap-4 p-4">
              <span className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-line bg-accent/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={detail.user.avatar_url} alt="" className="h-full w-full object-cover" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-fg">{detail.user.display_name}</span>
                  <StatusBadge status={detail.user.status ?? "active"} label={detail.user.status === "suspended" ? tx("Banned", "مسدود") : undefined} />
                  {detail.user.is_admin || detail.user.role === "admin" ? <Badge tone="warn"><ShieldCheck size={11} /> {tx("ARION Admin", "مدیر ARION")}</Badge> : null}
                  {detail.user.phone_verified ? <Badge tone="ok"><BadgeCheck size={11} /> {tx("Phone verified", "شماره تأییدشده")}</Badge> : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.68rem] text-muted">
                  <span>@{detail.user.username}</span>
                  <span dir="ltr" className="font-mono">{detail.user.phone ?? "—"}</span>
                  {detail.user.city ? <span>{detail.user.city}</span> : null}
                  <span>{tx("Member since", "عضو از")} {formatDateTime(detail.user.created_at, lang)}</span>
                </div>
                {detail.user.deletion_requested_at ? (
                  <div className="mt-2 inline-flex rounded-lg border border-warn/25 bg-warn/10 px-2.5 py-1 text-[0.66rem] text-warn">
                    {tx("Deletion requested", "درخواست حذف")} · {formatDateTime(detail.user.deletion_requested_at, lang)}
                  </div>
                ) : null}
                {detail.user.status === "suspended" ? (
                  <div className="mt-2 rounded-xl border border-bad/25 bg-bad/10 px-3 py-2 text-[0.66rem] leading-5 text-bad">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Ban size={12} />
                      {detail.user.ban_permanent || !detail.user.ban_until
                        ? tx("Permanently banned from all apps", "مسدودیت دائمی از همه اپ‌ها")
                        : tx(`Banned until ${formatDateTime(detail.user.ban_until, lang)}`, `مسدود تا ${formatDateTime(detail.user.ban_until, lang)}`)}
                    </div>
                    {detail.user.ban_reason ? (
                      <div className="mt-1 text-fg/85">
                        {tx("Reason", "دلیل")}: <span className="whitespace-pre-wrap">{detail.user.ban_reason}</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-line bg-input/50 px-3 py-2">
                  <div className="text-[0.6rem] text-faint">{tx("Points", "امتیاز")}</div>
                  <div className="tnum text-sm font-bold text-fg">{formatNumber(detail.user.points_balance ?? detail.stats.points_lifetime ?? 0, lang)}</div>
                </div>
                <div className="rounded-xl border border-line bg-input/50 px-3 py-2">
                  <div className="text-[0.6rem] text-faint">{tx("Achievements", "دستاورد")}</div>
                  <div className="tnum text-sm font-bold text-fg">{formatNumber(detail.stats.achievements, lang)}</div>
                </div>
                <div className="rounded-xl border border-line bg-input/50 px-3 py-2">
                  <div className="text-[0.6rem] text-faint">{tx("Records", "رکورد")}</div>
                  <div className="tnum text-sm font-bold text-fg">{formatNumber(detail.stats.records ?? 0, lang)}</div>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="mb-2 text-xs font-semibold text-fg">{tx("Connected apps", "اپ‌های متصل")}</h3>
                {((detail.connections ?? detail.connected_apps ?? []).length > 0) ? (
                  <div className="space-y-2">
                    {(detail.connections ?? []).map((app) => (
                      <div key={app.app_id} className="ds-glass-soft flex items-center gap-2.5 p-2.5 text-xs">
                        <span className="h-7 w-7 overflow-hidden rounded-lg border border-line bg-accent/10">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={app.icon_url} alt="" className="h-full w-full object-cover" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-fg">{app.app_name}</div>
                          <div className="truncate text-[0.62rem] text-faint">{app.scopes?.join(" ") || app.app_id}</div>
                        </div>
                        {app.last_connected_at ? <span className="text-[0.62rem] text-faint">{formatRelative(app.last_connected_at, lang)}</span> : null}
                      </div>
                    ))}
                    {(detail.connected_apps ?? []).map((app) => (
                      <div key={app.app_id} className="ds-glass-soft flex items-center gap-2.5 p-2.5 text-xs">
                        <span className="h-7 w-7 overflow-hidden rounded-lg border border-line bg-accent/10">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={app.icon_url} alt="" className="h-full w-full object-cover" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-fg">{app.name}</div>
                          <div className="truncate text-[0.62rem] text-faint">{app.scopes?.join(" ") || app.app_id}</div>
                        </div>
                        {app.last_connected_at ? <span className="text-[0.62rem] text-faint">{formatRelative(app.last_connected_at, lang)}</span> : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ds-glass-soft p-3 text-[0.7rem] text-muted">{tx("No connected apps.", "اپ متصلی ندارد.")}</div>
                )}
              </div>
              <div>
                <h3 className="mb-2 text-xs font-semibold text-fg">{tx("Unlocked achievements", "دستاوردهای بازشده")}</h3>
                {detail.achievements && detail.achievements.length > 0 ? (
                  <div className="space-y-2">
                    {detail.achievements.map((a) => (
                      <div key={a.id} className="ds-glass-soft flex items-center gap-2.5 p-2.5 text-xs">
                        <Trophy size={14} className="shrink-0 text-amber-300" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-fg">{a.name}</div>
                          <div className="truncate text-[0.62rem] text-faint">{a.app_name ?? tx("Global", "سراسری")}{a.points ? ` · +${a.points}` : ""}</div>
                        </div>
                        {a.unlocked_at ? <span className="text-[0.62rem] text-faint">{formatDateTime(a.unlocked_at, lang)}</span> : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ds-glass-soft p-3 text-[0.7rem] text-muted">{tx("No achievements unlocked yet.", "هنوز دستاوردی باز نشده.")}</div>
                )}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="mb-2 text-xs font-semibold text-fg">{tx("Recent support tickets", "تیکت‌های اخیر پشتیبانی")}</h3>
                {detail.tickets && detail.tickets.length > 0 ? (
                  <div className="space-y-2">
                    {detail.tickets.map((tk) => (
                      <Link key={tk.id} href={`/owner/support/?ticket=${tk.id}`} className="ds-glass-soft flex items-center gap-2 p-2.5 text-xs transition hover:border-linestrong">
                        <LifeBuoy size={14} className="shrink-0 text-accent" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-fg">{tk.subject}</div>
                          <div className="text-[0.62rem] text-faint">{tk.ticket_no} · {formatRelative(tk.updated_at ?? tk.created_at ?? new Date().toISOString(), lang)}</div>
                        </div>
                        <StatusBadge status={tk.status} />
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="ds-glass-soft p-3 text-[0.7rem] text-muted">{tx("No support tickets.", "تیکتی ندارد.")}</div>
                )}
              </div>
              <div>
                <h3 className="mb-2 text-xs font-semibold text-fg">{tx("Sessions", "نشست‌ها")}</h3>
                {detail.sessions && detail.sessions.length > 0 ? (
                  <div className="space-y-2">
                    {detail.sessions.slice(0, 6).map((s) => (
                      <div key={s.id} className="ds-glass-soft flex items-center justify-between gap-2 p-2.5 text-[0.68rem]">
                        <span className="min-w-0 truncate text-fg">{s.user_agent || tx("Unknown device", "دستگاه ناشناس")}</span>
                        <span className="shrink-0 text-faint">{formatRelative(s.last_seen_at ?? s.created_at, lang)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ds-glass-soft p-3 text-[0.7rem] text-muted">{tx("No active sessions.", "نشست فعالی ندارد.")}</div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-bad/25 bg-bad/5 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-bad"><Trash2 size={14} /> {tx("Permanently delete account", "حذف دائمی حساب")}</div>
              <p className="mt-1.5 text-[0.68rem] leading-5 text-muted">
                {tx("This removes the account, sessions, OAuth tokens, connections, achievements, points, support tickets and avatars immediately. Type the exact username to confirm.", "حساب، نشست‌ها، توکن‌ها، اتصال‌ها، دستاوردها، امتیازها، تیکت‌ها و آواتارها فوراً حذف می‌شوند. برای تأیید نام کاربری را دقیق وارد کنید.")}
              </p>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <Field label={tx("Type username", "نام کاربری را وارد کنید")} className="min-w-[180px] flex-1">
                  <input className="input h-9!" placeholder={detail.user.username} value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} />
                </Field>
                <Button size="sm" variant="danger" icon={Trash2} disabled={deleteConfirm !== detail.user.username || busy} loading={busy} onClick={() => void deleteAccount()}>{tx("Delete forever", "حذف دائمی")}</Button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={banTarget !== null}
        onClose={() => setBanTarget(null)}
        title={tx("Ban account from all applications", "مسدود کردن حساب از همه اپلیکیشن‌ها")}
        subtitle={banTarget?.name}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setBanTarget(null)} disabled={busy}>{tx("Cancel", "انصراف")}</Button>
            <Button variant="danger" icon={Ban} loading={busy} onClick={() => void banAccount()}>{tx("Ban account", "مسدود کردن حساب")}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-bad/20 bg-bad/5 px-3 py-2.5 text-xs leading-6 text-muted">
            {tx(
              "The user will be banned from all applications covered by ARION. All sessions, tokens, app connections and linked installations are revoked immediately. The user sees the reason and duration on the banned page with a support button.",
              "کاربر از همه اپلیکیشن‌های تحت پوشش ARION مسدود می‌شود. همه نشست‌ها، توکن‌ها، اتصال اپ‌ها و نصب‌های متصل فوراً باطل می‌شوند. کاربر دلیل و مدت را در صفحه مسدودیت همراه با دکمه پشتیبانی می‌بیند.",
            )}
          </div>
          <Field label={tx("Ban reason", "دلیل مسدودیت")} required>
            <textarea
              className="textarea"
              rows={3}
              maxLength={500}
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              placeholder={tx("Explain why this account is being banned…", "دلیل مسدود کردن این حساب را بنویسید…")}
            />
          </Field>
          <div>
            <div className="label">{tx("Ban duration", "مدت مسدودیت")}</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBanMode("permanent")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${banMode === "permanent" ? "border-bad/40 bg-bad/10 text-bad" : "border-line bg-input/50 text-muted hover:text-fg"}`}
              >
                {tx("Permanent", "دائمی")}
              </button>
              <button
                type="button"
                onClick={() => setBanMode("temporary")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${banMode === "temporary" ? "border-bad/40 bg-bad/10 text-bad" : "border-line bg-input/50 text-muted hover:text-fg"}`}
              >
                {tx("Temporary", "زمان‌دار")}
              </button>
            </div>
          </div>
          {banMode === "temporary" ? (
            <Field label={tx("Number of days", "تعداد روزها")} hint={tx("The ban is lifted automatically after this many days.", "پس از این تعداد روز، مسدودیت به‌صورت خودکار برداشته می‌شود.")}>
              <input
                type="number"
                min={1}
                max={3650}
                className="input"
                value={banDays}
                onChange={(e) => setBanDays(e.target.value)}
              />
            </Field>
          ) : (
            <div className="text-[0.68rem] leading-5 text-faint">
              {tx("A permanent ban stays active until you activate the account again.", "مسدودیت دائمی تا زمانی که حساب را دوباره فعال کنید باقی می‌ماند.")}
            </div>
          )}
        </div>
      </Modal>
    </AppShell>
  );
}
