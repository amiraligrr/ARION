"use client";

import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Clock3,
  Coins,
  LifeBuoy,
  Smartphone,
  Sparkles,
  Ticket,
  Trophy,
} from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { PortalOverview } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { usePortal } from "@/components/portal/PortalShell";
import { formatDateTime, formatDuration, formatDurationCompact, formatNumber } from "@/lib/utils";
import { EmptyState, ErrorBlock, LoadingBlock, Panel, StatCard, StatusBadge } from "@/components/ui";

function ShieldMini() {
  return <BadgeCheck size={12} className="text-ok" />;
}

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
  const unlockedPct = s.achievements_total > 0 ? Math.round((s.achievements_unlocked / s.achievements_total) * 100) : 0;
  const maxPlay = Math.max(1, ...data.usage_by_app.map((a) => a.usage_seconds ?? 0));

  return (
    <div className="space-y-4 sm:space-y-5">
      <section className="portal-hero ds-glass-strong relative overflow-hidden p-4 sm:p-7">
        <div className="orb end-[-8%] top-[-80%] h-72 w-72 bg-violet-500/50" />
        <div className="orb bottom-[-90%] start-[18%] h-64 w-64 bg-cyan-400/30" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
            <span className="avatar-ring relative h-[56px] w-[56px] shrink-0 rounded-[20px] sm:h-[72px] sm:w-[72px] sm:rounded-[24px]">
              <span className="block h-full w-full overflow-hidden rounded-[18px] sm:rounded-[22px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
              </span>
            </span>
            <div className="min-w-0 flex-1">
              <div className="ds-eyebrow">{tx("ARION Portal", "پرونده کاربری ARION")}</div>
              <h1 className="mt-1.5 text-[1.45rem] font-extrabold leading-tight tracking-tight text-fg sm:text-2xl">
                {tx("Welcome back,", "خوش آمدید،")} <span className="glass-highlight-text">{user.display_name || user.username}</span>
              </h1>
              <div className="portal-chip-row mt-2.5 text-[0.7rem] text-muted">
                <span className="ds-chip min-w-0 max-w-[170px]">
                  {user.phone_verified ? <BadgeCheck size={12} className="shrink-0 text-ok" /> : <ShieldMini />}
                  <span className="truncate">@{user.username}</span>
                </span>
                <span className="ds-chip"><Coins size={12} className="text-accent" />{formatNumber(user.points_balance, lang)} {tx("points", "امتیاز")}</span>
              </div>
            </div>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 lg:w-auto lg:grid-cols-1">
            <Link href="/portal/apps/" className="btn btn-primary btn-sm gap-1.5">
              <Smartphone size={14} /> {tx("Connected apps", "اپ‌های متصل")}
            </Link>
            <Link href="/portal/support/" className="btn btn-secondary btn-sm gap-1.5">
              <LifeBuoy size={14} /> {tx("Get support", "درخواست پشتیبانی")}
            </Link>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <StatCard label={tx("Play time", "زمان استفاده")} value={s.has_usage_data && s.usage_seconds !== null ? formatDurationCompact(s.usage_seconds, lang) : "—"} icon={Clock3} tone="info" hint={<Link href="/portal/activity/" className="text-accent hover:underline">{tx("Play time by app", "زمان استفاده هر اپ")}</Link>} />
        <StatCard label={tx("Achievements", "دستاوردها")} value={`${formatNumber(s.achievements_unlocked, lang)} / ${formatNumber(s.achievements_total, lang)}`} icon={Trophy} tone="warn" hint={`${formatNumber(unlockedPct, lang)}%`} />
        <StatCard label={tx("Points balance", "موجودی امتیاز")} value={formatNumber(s.points, lang)} icon={Coins} tone="purple" hint={<Link href="/portal/points/" className="text-accent hover:underline">{tx("View history", "مشاهده تاریخچه")}</Link>} />
        <StatCard label={tx("Connected apps", "اپ‌های متصل")} value={formatNumber(s.connected_apps, lang)} icon={Smartphone} tone="ok" hint={tx("Linked to ARION", "متصل به ARION")} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title={tx("Connected applications", "اپلیکیشن‌های متصل")}
          description={tx("Apps linked to your ARION account.", "اپ‌های متصل به حساب ARION شما.")}
          actions={<Link href="/portal/apps/" className="whitespace-nowrap text-[0.7rem] font-medium text-accent hover:underline">{tx("Manage apps", "مدیریت اپ‌ها")}</Link>}
        >
          {data.connected_apps.length === 0 ? (
            <EmptyState
              icon={Smartphone}
              title={tx("No connected apps yet", "هنوز اپلیکیشنی متصل نیست")}
              description={tx("Sign in to any app covered by ARION with your ARION account and it will appear here.", "در هر اپلیکیشن تحت پوشش ARION با حساب ARION خود وارد شوید تا اینجا نمایش داده شود.")}
              action={<Link href="/#ecosystem" className="btn btn-secondary btn-sm">{tx("Explore apps", "مشاهده اپلیکیشن‌ها")}</Link>}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {data.connected_apps.map((app) => (
                <Link key={app.app_id} href="/portal/apps/" className="ds-glass-soft ds-glass-hover flex items-center gap-3 p-3">
                  <span className="h-11 w-11 shrink-0 overflow-hidden rounded-2xl border border-line bg-accent/10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={app.icon_url} alt={app.name} className="h-full w-full object-cover" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-fg">{app.name}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-[0.64rem] text-muted">
                      <Clock3 size={11} className="shrink-0 text-accent" />
                      {app.usage.has_usage_data && app.usage.usage_seconds !== null
                        ? formatDuration(app.usage.usage_seconds, lang)
                        : tx("No play time yet", "هنوز زمان استفاده‌ای نیست")}
                    </span>
                    <span className="mt-1 block truncate text-[0.6rem] text-faint">
                      {formatNumber(app.usage.achievements, lang)} {tx("achievements", "دستاورد")}
                    </span>
                  </span>
                  <ArrowRight size={14} className="shrink-0 text-faint rtl:rotate-180" />
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title={tx("Play time by app", "زمان استفاده هر اپ")}
          description={tx("Time spent in connected apps.", "زمان صرف‌شده در اپ‌های متصل.")}
          actions={<Link href="/portal/activity/" className="whitespace-nowrap text-[0.7rem] font-medium text-accent hover:underline">{tx("Details", "جزئیات")}</Link>}
        >
          {data.usage_by_app.length === 0 ? (
            <div className="py-8 text-center text-xs leading-6 text-muted">
              {tx("Play time will appear here after you use a connected app.", "پس از استفاده از یک اپ متصل، زمان استفاده اینجا نمایش داده می‌شود.")}
            </div>
          ) : (
            <div className="space-y-3.5">
              {data.usage_by_app.slice(0, 6).map((app) => {
                const seconds = app.usage_seconds ?? 0;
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
                      <span className="tnum shrink-0 whitespace-nowrap text-[0.68rem] text-muted">{formatDuration(seconds, lang)}</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-input">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400"
                        style={{ width: `${Math.max(6, Math.round((seconds / maxPlay) * 100))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <Panel
        title={tx("Support", "پشتیبانی")}
        description={tx("Your recent support conversations with the ARION team.", "آخرین گفتگوهای پشتیبانی شما با تیم ARION.")}
        actions={
          <Link href="/portal/support/" className="inline-flex items-center gap-1 whitespace-nowrap text-[0.7rem] font-medium text-accent hover:underline">
            <LifeBuoy size={13} /> {tx("Support center", "مرکز پشتیبانی")}
          </Link>
        }
      >
        {data.recent_tickets.length === 0 ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-line bg-accent/10 text-accent">
                <LifeBuoy size={18} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-fg">{tx("No support tickets yet", "هنوز تیکت پشتیبانی ندارید")}</div>
                <div className="mt-0.5 truncate text-[0.66rem] text-muted">
                  {tx("Need help with an app or your ARION account? Open a ticket anytime.", "برای اپ یا حساب ARION کمک لازم دارید؟ هر زمان تیکت ثبت کنید.")}
                </div>
              </div>
            </div>
            <Link href="/portal/support/" className="btn btn-secondary btn-sm shrink-0 gap-1.5">
              <Ticket size={14} /> {tx("New ticket", "تیکت جدید")}
            </Link>
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {data.recent_tickets.slice(0, 4).map((tk) => (
              <Link key={tk.id} href={`/portal/support/?ticket=${tk.id}`} className="ds-glass-soft ds-glass-hover flex min-w-0 items-center gap-3 p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-accent/10 text-accent">
                  <Ticket size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-fg">{tk.subject}</span>
                    <StatusBadge status={tk.status} />
                  </span>
                  <span className="mt-1 flex items-center gap-2 whitespace-nowrap text-[0.62rem] text-faint">
                    <span className="font-mono">{tk.ticket_no}</span>
                    <span className="truncate">{formatDateTime(tk.updated_at, lang)}</span>
                  </span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </Panel>

      <section className="ds-glass relative overflow-hidden p-4 sm:p-5">
        <div className="orb end-[-14%] top-[-130%] h-56 w-56 bg-amber-400/25" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-500/15 text-amber-300">
              <Trophy size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-fg">{tx("Achievement progress", "پیشرفت دستاوردها")}</div>
              <div className="mt-0.5 truncate text-[0.68rem] text-muted">
                {formatNumber(s.achievements_unlocked, lang)} / {formatNumber(s.achievements_total, lang)} {tx("unlocked", "باز شده")} · {formatNumber(unlockedPct, lang)}%
              </div>
              <div className="mt-2 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-input">
                <div className="h-full rounded-full bg-gradient-to-r from-amber-400 via-fuchsia-500 to-violet-500" style={{ width: `${unlockedPct}%` }} />
              </div>
            </div>
          </div>
          <Link href="/portal/achievements/" className="btn btn-primary btn-sm shrink-0 gap-1.5">
            <Sparkles size={14} /> {tx("View achievements", "مشاهده دستاوردها")}
          </Link>
        </div>
      </section>
    </div>
  );
}
