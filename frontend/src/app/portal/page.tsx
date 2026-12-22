"use client";

import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  Clock3,
  Coins,
  LifeBuoy,
  Link2,
  Smartphone,
  Sparkles,
  Ticket,
  Trophy,
  Users,
} from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { PortalOverview } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { usePortal } from "@/components/portal/PortalShell";
import { formatDateTime, formatDuration, formatNumber, formatRelative } from "@/lib/utils";
import { Button, EmptyState, ErrorBlock, LoadingBlock, Panel, StatCard, StatusBadge } from "@/components/ui";

export default function PortalOverviewPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const { user } = usePortal();
  const overview = useApi<PortalOverview>("/account/overview");

  if (overview.loading && !overview.data) return <LoadingBlock />;
  if (overview.error && !overview.data) return <ErrorBlock message={overview.error.message} onRetry={overview.reload} />;
  const data = overview.data;
  if (!data) return <LoadingBlock />;
  const s = data.stats;
  const maxAppActivity = Math.max(1, ...data.usage_by_app.map((a) => a.events + a.sessions));
  const unlockedPct = s.achievements_total > 0 ? Math.round((s.achievements_unlocked / s.achievements_total) * 100) : 0;

  return (
    <div className="space-y-6">
      <section className="portal-hero ds-glass-strong relative overflow-hidden p-5 sm:p-7">
        <div className="orb end-[-8%] top-[-80%] h-72 w-72 bg-violet-500/50" />
        <div className="orb bottom-[-90%] start-[18%] h-64 w-64 bg-cyan-400/30" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="avatar-ring relative h-[72px] w-[72px] shrink-0 rounded-[24px]">
              <span className="block h-full w-full overflow-hidden rounded-[22px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
              </span>
            </span>
            <div className="min-w-0">
              <div className="ds-eyebrow">{tx("ARION Portal", "پرونده کاربری ARION")}</div>
              <h1 className="mt-1.5 text-[1.45rem] font-extrabold leading-tight tracking-tight text-fg sm:text-2xl">
                {tx("Welcome back,", "خوش آمدید،")} <span className="glass-highlight-text">{user.display_name || user.username}</span>
              </h1>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[0.7rem] text-muted">
                <span className="ds-chip"><BadgeCheck size={12} className="text-ok" />@{user.username}</span>
                {user.phone_verified ? <span className="ds-chip"><ShieldMini />{tx("Phone verified", "شماره تأییدشده")}</span> : null}
                {user.city ? <span className="ds-chip">{user.city}</span> : null}
                <span className="ds-chip"><Coins size={12} className="text-accent" />{formatNumber(user.points_balance, lang)} {tx("points", "امتیاز")}</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 lg:flex-col lg:items-stretch">
            <Link href="/portal/apps/" className="btn btn-primary btn-sm gap-1.5">
              <Smartphone size={14} /> {tx("Connected apps", "اپ‌های متصل")}
            </Link>
            <Link href="/portal/support/" className="btn btn-secondary btn-sm gap-1.5">
              <LifeBuoy size={14} /> {tx("Get support", "درخواست پشتیبانی")}
            </Link>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
        <StatCard label={tx("Connected apps", "اپ‌های متصل")} value={formatNumber(s.connected_apps, lang)} icon={Smartphone} tone="info" />
        <StatCard
          label={tx("Points balance", "موجودی امتیاز")}
          value={formatNumber(s.points, lang)}
          icon={Coins}
          tone="purple"
          hint={<Link href="/portal/points/" className="text-accent hover:underline">{tx("View history", "مشاهده تاریخچه")}</Link>}
        />
        <StatCard label={tx("Achievements", "دستاوردها")} value={`${formatNumber(s.achievements_unlocked, lang)} / ${formatNumber(s.achievements_total, lang)}`} icon={Trophy} tone="warn" hint={`${formatNumber(unlockedPct, lang)}%`} />
        <StatCard
          label={tx("Time in apps", "زمان استفاده")}
          value={s.has_usage_data && s.usage_seconds !== null ? formatDuration(s.usage_seconds, lang) : "—"}
          icon={Clock3}
          tone="info"
          hint={s.has_usage_data ? `${formatNumber(s.sessions, lang)} ${tx("sessions", "نشست")}` : tx("No timed data yet", "هنوز داده زمان‌دار ثبت نشده")}
        />
        <StatCard label={tx("Tracked events", "رویدادهای ثبت‌شده")} value={formatNumber(s.events, lang)} icon={Activity} tone="ok" hint={`${formatNumber(s.active_days, lang)} ${tx("active days", "روز فعال")}`} />
        <StatCard label={tx("Open tickets", "تیکت‌های باز")} value={formatNumber(s.open_tickets, lang)} icon={Ticket} tone="muted" hint={`${formatNumber(s.total_tickets, lang)} ${tx("total", "مجموع")}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title={tx("Connected applications", "اپلیکیشن‌های متصل")}
          description={tx("Apps linked to your ARION account and their activity.", "اپلیکیشن‌های متصل به حساب ARION و فعالیت آن‌ها.")}
          actions={<Link href="/portal/apps/" className="text-[0.7rem] font-medium text-accent hover:underline">{tx("Manage apps", "مدیریت اپ‌ها")}</Link>}
        >
          {data.connected_apps.length === 0 ? (
            <EmptyState
              icon={Smartphone}
              title={tx("No connected apps yet", "هنوز اپلیکیشنی متصل نیست")}
              description={tx("Sign in to any app covered by ARION with your ARION account and it will appear here with the permissions you granted.", "در هر اپلیکیشن تحت پوشش ARION با حساب ARION خود وارد شوید تا اینجا همراه با دسترسی‌های اعطاشده نمایش داده شود.")}
              action={<Link href="/#ecosystem" className="btn btn-secondary btn-sm">{tx("Explore apps", "مشاهده اپلیکیشن‌ها")}</Link>}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {data.connected_apps.map((app) => (
                <Link key={app.app_id} href="/portal/apps/" className="ds-glass-soft ds-glass-hover flex items-start gap-3 p-3.5">
                  <span className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-line bg-accent/10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={app.icon_url} alt={app.name} className="h-full w-full object-cover" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-fg">{app.name}</span>
                    <span className="mt-0.5 block truncate text-[0.66rem] text-faint">{app.package_name}</span>
                    <span className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.65rem] text-muted">
                      <span className="ds-chip py-0! text-[0.62rem]">{app.permissions.length} {tx("permissions", "دسترسی")}</span>
                      <span className="ds-chip py-0! text-[0.62rem]">
                        {app.usage.has_usage_data && app.usage.usage_seconds !== null
                          ? formatDuration(app.usage.usage_seconds, lang)
                          : `${formatNumber(app.usage.events, lang)} ${tx("events", "رویداد")}`}
                      </span>
                    </span>
                    <span className="mt-1.5 block text-[0.64rem] text-faint">
                      {app.last_activity_at ? `${tx("Last active", "آخرین فعالیت")}: ${formatRelative(app.last_activity_at, lang)}` : tx("No activity recorded yet", "هنوز فعالیتی ثبت نشده")}
                    </span>
                  </span>
                  <ArrowRight size={14} className="mt-1 shrink-0 text-faint rtl:rotate-180" />
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <Panel title={tx("Usage by app", "استفاده به تفکیک اپ")} description={tx("Tracked events and sessions in your connected apps.", "رویدادها و نشست‌های ثبت‌شده در اپ‌های متصل.")}>
          {data.usage_by_app.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted">{tx("No usage data yet. Use a connected app to see activity here.", "هنوز داده استفاده‌ای وجود ندارد. از یک اپ متصل استفاده کنید تا فعالیت اینجا نمایش داده شود.")}</div>
          ) : (
            <div className="space-y-4">
              {data.usage_by_app.map((app) => {
                const total = app.events + app.sessions;
                return (
                  <div key={app.app_id}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="h-6 w-6 shrink-0 overflow-hidden rounded-lg border border-line bg-accent/10">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={app.icon_url} alt="" className="h-full w-full object-cover" />
                        </span>
                        <span className="truncate font-medium text-fg">{app.name}</span>
                      </span>
                      <span className="tnum shrink-0 text-[0.68rem] text-muted">
                        {app.has_usage_data && app.usage_seconds !== null ? formatDuration(app.usage_seconds, lang) : `${formatNumber(app.events, lang)} ${tx("events", "رویداد")}`}
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-input">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400"
                        style={{ width: `${Math.max(6, Math.round((total / maxAppActivity) * 100))}%` }}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[0.62rem] text-faint">
                      <span>{formatNumber(app.events, lang)} {tx("events", "رویداد")} · {formatNumber(app.sessions, lang)} {tx("sessions", "نشست")}</span>
                      <span>{app.last_activity_at ? formatRelative(app.last_activity_at, lang) : "—"}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title={tx("Recent activity", "فعالیت‌های اخیر")}
          description={tx("Latest events linked to your account.", "آخرین رویدادهای متصل به حساب شما.")}
          actions={<Link href="/portal/activity/" className="text-[0.7rem] font-medium text-accent hover:underline">{tx("Full activity", "همه فعالیت‌ها")}</Link>}
          bodyClassName="px-0! pb-0!"
        >
          {data.recent_activity.length === 0 ? (
            <div className="px-5 pb-5 text-center text-xs text-muted">{tx("No activity yet.", "هنوز فعالیتی ثبت نشده.")}</div>
          ) : (
            <div className="divide-y divide-line/60">
              {data.recent_activity.slice(0, 8).map((ev) => (
                <div key={ev.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-accent/10 text-accent">
                    <Activity size={14} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-fg">{ev.name}</span>
                      {ev.application ? <span className="ds-chip py-0! text-[0.62rem]">{ev.application.name}</span> : null}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[0.65rem] text-faint">
                      <Clock3 size={11} />
                      {formatDateTime(ev.occurred_at, lang)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title={tx("Recent tickets", "تیکت‌های اخیر")}
          description={tx("Your support conversations.", "گفتگوهای پشتیبانی شما.")}
          actions={<Link href="/portal/support/" className="text-[0.7rem] font-medium text-accent hover:underline">{tx("Support", "پشتیبانی")}</Link>}
        >
          {data.recent_tickets.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted">
              {tx("No support tickets yet.", "هنوز تیکت پشتیبانی ندارید.")}
              <div className="mt-3">
                <Link href="/portal/support/" className="btn btn-secondary btn-sm">{tx("Open a ticket", "ثبت تیکت")}</Link>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {data.recent_tickets.map((tk) => (
                <Link key={tk.id} href={`/portal/support/?ticket=${tk.id}`} className="ds-glass-soft flex items-start gap-2.5 p-3 transition hover:border-linestrong">
                  <Ticket size={15} className="mt-0.5 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-fg">{tk.subject}</span>
                    <span className="mt-1 flex items-center gap-2 text-[0.64rem] text-faint">
                      <span className="font-mono">{tk.ticket_no}</span>
                      <StatusBadge status={tk.status} />
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="ds-glass flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-fuchsia-500/15 text-fuchsia-300">
            <Sparkles size={16} />
          </span>
          <div>
            <div className="text-xs font-semibold text-fg">{tx("Privacy & leaderboard", "حریم خصوصی و جدول امتیازات")}</div>
            <div className="text-[0.68rem] text-muted">
              {user.privacy?.leaderboard_opt_in
                ? tx("You are visible on the opt-in leaderboard. You can opt out anytime.", "شما در جدول امتیازات اختیاری نمایش داده می‌شوید. هر زمان می‌توانید خارج شوید.")
                : tx("You are hidden from the leaderboard. Opt in from profile & privacy settings.", "شما در جدول امتیازات نمایش داده نمی‌شوید. از تنظیمات پروفایل و حریم خصوصی می‌توانید فعال کنید.")}
            </div>
          </div>
        </div>
        <Link href="/portal/settings/" className="btn btn-secondary btn-sm">{tx("Privacy settings", "تنظیمات حریم خصوصی")}</Link>
      </div>
    </div>
  );
}

function ShieldMini() {
  return <BadgeCheck size={12} className="text-ok" />;
}
