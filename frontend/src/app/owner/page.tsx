"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  Clock3,
  Eye,
  Megaphone,
  MousePointerClick,
  Plus,
  Rocket,
  Server,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Trophy,
  Users,
  UserRoundCheck,
  Coins,
  LifeBuoy,
  KeyRound,
  Zap,
} from "lucide-react";
import { formatDateTime, formatNumber, formatRelative, formatDecimal, daysAgoUtc, todayUtc, cn, truncateMiddle, formatDateOnly, formatDuration } from "@/lib/utils";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/i18n/I18nProvider";
import { useAuth } from "@/components/providers";
import { AppShell } from "@/components/shell/AppShell";
import { PoweredByArion } from "@/components/brand/Logo";
import { ActivityChart, MiniAreaChart } from "@/components/charts";
import { Button, Dot, EmptyState, ErrorBlock, LoadingBlock, Panel, StatCard, StatusBadge } from "@/components/ui";

interface OverviewData {
  generated_at: string;
  today: string;
  stats: {
    total_apps: number;
    active_apps: number;
    disabled_apps: number;
    new_apps_this_month: number;
    active_users_today: number;
    active_users_yesterday: number;
    events_today: number;
    events_yesterday: number;
    sessions_today: number;
    new_installations_today: number;
    app_opens_today: number;
    usage_seconds_today?: number;
    usage_seconds_7d?: number;
    api_availability: number;
    api_requests_24h: number;
    api_avg_latency_ms_24h: number;
  };
  activity: Array<{ date: string; events: number; active_users: number; app_opens: number; sessions: number; new_installations: number }>;
  app_usage: Array<{ id: number; app_id: string; name: string; icon_url: string; status: string; events: number; active_users: number; sessions: number; records: number }>;
  ranking: Array<{ id: number; app_id: string; name: string; icon_url: string; events: number; active_users: number }>;
  recent_events: Array<{ id: number; name: string; occurred_at: string; app_id: string; app_name: string; icon_url: string; installation_uid: string | null; external_user_id: string | null }>;
  recent_api_activity: Array<{ id: number; method: string; path: string; status_code: number; duration_ms: number; created_at: string; app_id: string | null; app_name: string | null }>;
  ad_performance: {
    totals: { impressions: number; clicks: number; ctr: number; reach: number; active_campaigns: number; total_campaigns: number };
    series: Array<{ date: string; impressions: number; clicks: number }>;
    range: { from: string; to: string };
  };
  health: {
    status: string;
    status_label: string;
    checked_at: string;
    components: Array<{ key: string; label: string; status: string; status_label: string; summary: string }>;
  };
  identity?: {
    stats: {
      total_accounts: number;
      active_accounts: number;
      new_today: number;
      new_7d: number;
      active_today: number;
      dau_avg_7d: number;
      mau: number;
      ecosystem_active_7d: number;
      linked_installations: number;
      total_installations: number;
      connected_apps: number;
      active_consents: number;
      oauth_clients: number;
      active_access_tokens: number;
      achievements_unlocked: number;
      points_awarded: number;
      open_tickets: number;
    };
    series: Array<{ date: string; active_users: number }>;
  };
}

function Delta({ current, previous, suffix }: { current: number; previous: number; suffix?: string }) {
  const { t, lang } = useI18n();
  const diff = current - previous;
  const positive = diff > 0;
  const negative = diff < 0;
  const Icon = positive ? ArrowUpRight : negative ? ArrowDownRight : Activity;
  return (
    <span className={cn("inline-flex items-center gap-1", positive && "text-ok", negative && "text-bad", diff === 0 && "text-faint")}>
      <Icon size={12} />
      <span className="tnum">{diff === 0 ? "0" : `${positive ? "+" : ""}${formatNumber(diff, lang)}`}</span>
      {suffix ? <span className="text-faint">{suffix}</span> : null}
    </span>
  );
}

export default function OverviewPage() {
  const { t, lang, dir } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const { user } = useAuth();
  const [range, setRange] = useState<7 | 30 | 90>(7);
  const overview = useApi<OverviewData>("/dashboard/overview");
  const rangeQuery = useMemo(() => ({ from: daysAgoUtc(range - 1), to: todayUtc() }), [range]);
  const rangeAnalytics = useApi<{ series: OverviewData["activity"] }>(range === 7 ? null : "/analytics/overview", rangeQuery);

  if (overview.loading && !overview.data) {
    return (
      <AppShell>
        <LoadingBlock />
      </AppShell>
    );
  }
  if (overview.error && !overview.data) {
    return (
      <AppShell>
        <ErrorBlock message={overview.error.message} onRetry={overview.reload} />
      </AppShell>
    );
  }
  const data = overview.data;
  if (!data) return <AppShell><LoadingBlock /></AppShell>;

  const { stats, health } = data;
  const activity = range === 7 ? data.activity : rangeAnalytics.data?.series ?? [];
  const healthy = health.status === "operational";
  const maxAppEvents = Math.max(1, ...data.app_usage.map((a) => a.events));
  const topApps = data.app_usage.slice(0, 6);
  const methodColor: Record<string, string> = {
    GET: "text-cyan border-cyan/30 bg-cyan/10",
    POST: "text-ok border-ok/30 bg-ok/10",
    PUT: "text-warn border-warn/30 bg-warn/10",
    PATCH: "text-warn border-warn/30 bg-warn/10",
    DELETE: "text-bad border-bad/30 bg-bad/10",
  };
  const rankColors = ["from-amber-300/80 to-amber-500/40 text-amber-950", "from-slate-200/80 to-slate-400/40 text-slate-900", "from-orange-300/80 to-orange-600/40 text-orange-950"];
  const apiSeries = data.ad_performance.series;

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Welcome banner */}
        <section className="relative overflow-hidden rounded-[1.6rem] border border-linestrong bg-gradient-to-br from-[#1a1454] via-[#12103a] to-[#0b1030] px-5 py-6 shadow-[0_30px_70px_-35px_rgba(99,102,241,0.75)] sm:px-8 sm:py-7">
          <div className="pointer-events-none absolute inset-0 opacity-80">
            <div className="absolute -end-24 -top-28 h-80 w-80 rounded-full bg-fuchsia-600/25 blur-3xl" />
            <div className="absolute start-1/3 top-1/2 h-56 w-56 rounded-full bg-indigo-500/25 blur-3xl" />
            <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1200 260" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="wave1" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#a855f7" stopOpacity="0.0" />
                  <stop offset="45%" stopColor="#a855f7" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.15" />
                </linearGradient>
                <linearGradient id="wave2" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#6366f1" stopOpacity="0.0" />
                  <stop offset="55%" stopColor="#818cf8" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#c084fc" stopOpacity="0.05" />
                </linearGradient>
              </defs>
              <path d="M0 190 C 180 80, 320 240, 520 150 S 860 40, 1200 160" fill="none" stroke="url(#wave1)" strokeWidth="2" />
              <path d="M0 215 C 220 130, 360 260, 600 180 S 900 100, 1200 205" fill="none" stroke="url(#wave2)" strokeWidth="1.5" />
              <path d="M0 240 C 260 180, 450 260, 700 205 S 980 160, 1200 235" fill="none" stroke="url(#wave1)" strokeWidth="1" opacity="0.5" />
            </svg>
          </div>

          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="hidden shrink-0 rounded-2xl border border-white/10 bg-white/5 p-2.5 backdrop-blur sm:block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/arion-logo-128.png" alt="ARION" className="h-14 w-14 rounded-xl object-cover" />
              </div>
              <div>
                <div className="mb-1 text-[0.64rem] font-semibold uppercase tracking-[0.24em] text-violet-300/80">{tx("ARION · Control center", "ARION · مرکز کنترل")}</div>
                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-[1.75rem]">
                  {t("overview.greeting", { name: user?.name ?? tx("Owner", "مالک") })}
                  <span className="ms-2 inline-block">👋</span>
                </h1>
                <p className="mt-2 text-sm text-indigo-100/70">{t("overview.welcomeBack")}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.7rem] text-indigo-100/55">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 size={13} /> {formatDateOnly(data.today + "T00:00:00Z", lang)}
                  </span>
                  <span>{t("overview.systemTime")}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-start gap-2.5 lg:items-end">
              <Link
                href="/owner/system/"
                className={cn(
                  "inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-medium backdrop-blur transition hover:brightness-110",
                  healthy ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200" : "border-amber-400/30 bg-amber-500/15 text-amber-100",
                )}
              >
                <span className={cn("flex h-6 w-6 items-center justify-center rounded-full", healthy ? "bg-emerald-400 text-emerald-950" : "bg-amber-400 text-amber-950")}>
                  {healthy ? <CheckCircle2 size={15} /> : <Zap size={14} />}
                </span>
                {healthy ? t("overview.allOperational") : t("overview.someIssues")}
              </Link>
              <span className="text-[0.64rem] text-indigo-100/50">
                {t("overview.viewHealth")} · {health.components.filter((c) => c.status === "operational").length}/{health.components.length} {t("status.operational")}
              </span>
            </div>
          </div>
        </section>

        {/* Stat cards */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard
            label={t("overview.totalApps")}
            value={formatNumber(stats.total_apps, lang)}
            hint={t("overview.newThisMonth", { count: formatNumber(stats.new_apps_this_month, lang) })}
            icon={Smartphone}
            tone="purple"
            loading={overview.loading}
          />
          <StatCard
            label={t("overview.activeApps")}
            value={formatNumber(stats.active_apps, lang)}
            hint={`${formatNumber(stats.disabled_apps, lang)} ${t("status.disabled")}`}
            icon={Rocket}
            tone="ok"
            loading={overview.loading}
          />
          <StatCard
            label={t("overview.activeUsersToday")}
            value={formatNumber(stats.active_users_today, lang)}
            hint={
              <span className="flex flex-wrap items-center gap-1.5">
                <Delta current={stats.active_users_today} previous={stats.active_users_yesterday} />
                <span>{t("overview.vsYesterday")}</span>
              </span>
            }
            icon={Users}
            tone="info"
            loading={overview.loading}
          />
          <StatCard
            label={t("overview.eventsToday")}
            value={formatNumber(stats.events_today, lang)}
            hint={
              <span className="flex flex-wrap items-center gap-1.5">
                <Delta current={stats.events_today} previous={stats.events_yesterday} />
                <span>{t("overview.vsYesterday")}</span>
              </span>
            }
            icon={Zap}
            tone="warn"
            loading={overview.loading}
          />
          <StatCard
            label={t("overview.apiAvailability")}
            value={`${formatDecimal(stats.api_availability, lang, 2)}%`}
            hint={t("overview.requests24h", { count: formatNumber(stats.api_requests_24h, lang) })}
            icon={ShieldCheck}
            tone={stats.api_availability >= 99 ? "ok" : stats.api_availability >= 95 ? "warn" : "bad"}
            loading={overview.loading}
          />
        </div>

        {/* Quick start for empty state */}
        {stats.total_apps === 0 ? (
          <section className="panel relative overflow-hidden p-5 sm:p-6">
            <div className="pointer-events-none absolute -end-10 -top-10 h-40 w-40 rounded-full bg-violet-600/20 blur-3xl" />
            <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-violet-400/30 bg-gradient-to-br from-violet-500/30 to-indigo-500/10 text-violet-200">
                  <Plus size={20} />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-fg">{t("overview.quickStartTitle")}</h2>
                  <p className="mt-1 max-w-2xl text-xs leading-6 text-muted">{t("overview.quickStartDesc")}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/owner/apps/new/" className="btn btn-primary">
                  <Plus size={16} /> {t("overview.registerFirstApp")}
                </Link>
                <Link href="/owner/docs/?slug=ai-implementation" className="btn btn-secondary">
                  <BookOpen size={15} /> {t("overview.readAiGuide")}
                </Link>
              </div>
            </div>
          </section>
        ) : null}

        {/* Connected ecosystem overview */}
        {data.identity ? (
          <Panel
            title={lang === "fa" ? "اکوسیستم متصل ARION" : "Connected ARION ecosystem"}
            description={
              lang === "fa"
                ? "حساب‌های مرکزی، اتصال اپلیکیشن‌ها، دستاوردها و پشتیبانی — همه از داده واقعی سرور."
                : "Central accounts, app connections, achievements and support — all from live server data."
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/owner/identities/" className="btn btn-secondary btn-sm gap-1.5"><UserRoundCheck size={14} /> {lang === "fa" ? "حساب‌ها" : "Accounts"}</Link>
                <Link href="/owner/sso/" className="btn btn-ghost btn-sm gap-1.5"><KeyRound size={14} /> {lang === "fa" ? "SSO" : "SSO & OAuth"}</Link>
                <Link href="/owner/support/" className="btn btn-ghost btn-sm gap-1.5"><LifeBuoy size={14} /> {lang === "fa" ? "پشتیبانی" : "Support"}</Link>
              </div>
            }
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              {[
                { icon: UserRoundCheck, label: lang === "fa" ? "کل حساب‌ها" : "ARION accounts", value: data.identity.stats.total_accounts, hint: `+${formatNumber(data.identity.stats.new_7d, lang)} / 7d`, tone: "text-violet-300" },
                { icon: Users, label: lang === "fa" ? "فعال امروز" : "Active today", value: data.identity.stats.active_today, hint: `MAU ${formatNumber(data.identity.stats.mau, lang)}`, tone: "text-cyan-300" },
                { icon: Smartphone, label: lang === "fa" ? "نصب‌های متصل" : "Linked installs", value: data.identity.stats.linked_installations, hint: `${formatNumber(data.identity.stats.total_installations, lang)} ${lang === "fa" ? "کل" : "total"}`, tone: "text-emerald-300" },
                { icon: KeyRound, label: lang === "fa" ? "اپ‌های متصل" : "Connected apps", value: data.identity.stats.connected_apps, hint: `${formatNumber(data.identity.stats.active_access_tokens, lang)} ${lang === "fa" ? "توکن فعال" : "active tokens"}`, tone: "text-sky-300" },
                { icon: Trophy, label: lang === "fa" ? "دستاورد بازشده" : "Achievements", value: data.identity.stats.achievements_unlocked, hint: `${formatNumber(data.identity.stats.points_awarded, lang)} ${lang === "fa" ? "امتیاز" : "pts awarded"}`, tone: "text-amber-300" },
                { icon: Coins, label: lang === "fa" ? "زمان استفاده ۷ روز" : "Usage time 7d", value: formatDuration(data.stats.usage_seconds_7d ?? 0, lang), hint: `${formatDuration(data.stats.usage_seconds_today ?? 0, lang)} ${lang === "fa" ? "امروز" : "today"}`, tone: "text-fuchsia-300" },
              ].map((card) => (
                <div key={card.label} className="ds-glass-soft p-3.5">
                  <card.icon size={16} className={card.tone} />
                  <div className="mt-2 text-[0.66rem] text-muted">{card.label}</div>
                  <div className="tnum mt-1 text-xl font-bold text-fg">{typeof card.value === "number" ? formatNumber(card.value, lang) : card.value}</div>
                  <div className="mt-1 text-[0.62rem] text-faint">{card.hint}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-input/50 px-3.5 py-2.5 text-[0.7rem] text-muted">
              <span>
                {lang === "fa"
                  ? `${formatNumber(data.identity.stats.open_tickets, lang)} تیکت پشتیبانی باز · ${formatNumber(data.identity.stats.active_consents, lang)} رضایت فعال`
                  : `${formatNumber(data.identity.stats.open_tickets, lang)} open support tickets · ${formatNumber(data.identity.stats.active_consents, lang)} active consents`}
              </span>
              <Link href="/owner/gamification/" className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                {lang === "fa" ? "مدیریت دستاوردها و امتیازها" : "Manage gamification"} <ChevronLeft size={13} className="rtl:rotate-0 ltr:rotate-180" />
              </Link>
            </div>
          </Panel>
        ) : null}

        {/* Charts row */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <Panel
            className="xl:col-span-8"
            title={t("overview.globalActivity")}
            description={t("overview.activityDesc")}
            actions={
              <div className="flex items-center gap-1 rounded-xl border border-line bg-input p-1">
                {([7, 30, 90] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setRange(d)}
                    className={cn(
                      "rounded-lg px-2.5 py-1.5 text-[0.7rem] font-medium transition",
                      range === d ? "bg-accent text-white shadow-[0_6px_16px_-8px_rgba(139,92,246,0.9)]" : "text-muted hover:text-fg",
                    )}
                  >
                    {d} {t("common.days")}
                  </button>
                ))}
              </div>
            }
          >
            <div className="mb-2 flex flex-wrap items-center gap-4 text-[0.7rem] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#a78bfa]" /> {t("overview.events")}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#38bdf8]" /> {t("overview.activeUsers")}
              </span>
              {range !== 7 && rangeAnalytics.loading ? <span className="text-faint">{t("common.loading")}</span> : null}
            </div>
            {activity.length > 0 ? (
              <ActivityChart
                data={activity as unknown as Array<Record<string, unknown>>}
                series={[
                  { key: "events", label: t("overview.events"), color: "#a78bfa" },
                  { key: "active_users", label: t("overview.activeUsers"), color: "#38bdf8" },
                ]}
                height={286}
              />
            ) : (
              <EmptyState icon={Activity} title={t("overview.noEventsYet")} description={t("overview.noEventsDesc")} />
            )}
          </Panel>

          <Panel
            className="xl:col-span-4"
            title={t("overview.infrastructureHealth")}
            description={formatRelative(health.checked_at, lang)}
            actions={<StatusBadge status={health.status} dot />}
          >
            <div className="flex flex-col gap-2.5">
              {health.components.map((c) => (
                <div key={c.key} className="flex items-center justify-between gap-3 rounded-xl border border-line/80 bg-white/[0.02] px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-fg">
                      <Dot tone={c.status === "operational" ? "ok" : c.status === "warning" ? "warn" : "bad"} />
                      {c.label}
                    </div>
                    <div className="mt-0.5 truncate ps-4 text-[0.68rem] text-faint">{c.summary}</div>
                  </div>
                  <StatusBadge status={c.status} />
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-line bg-input px-3.5 py-2.5 text-[0.7rem] text-muted">
              <span className="flex items-center gap-2">
                <Server size={14} className="text-accent" /> {t("overview.apiAvailability")}
              </span>
              <Link href="/owner/system/" className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                {t("overview.viewHealth")} <ChevronLeft size={13} className="rtl:rotate-0 ltr:rotate-180" />
              </Link>
            </div>
          </Panel>
        </div>

        {/* Usage / ranking / ads */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <Panel
            className="xl:col-span-5"
            title={t("overview.appUsage")}
            description={t("overview.appUsageDesc")}
            actions={
              <Link href="/owner/analytics/" className="text-[0.7rem] font-medium text-accent hover:underline">
                {t("overview.viewAnalytics")}
              </Link>
            }
          >
            {topApps.length === 0 ? (
              <EmptyState icon={Smartphone} title={t("apps.empty")} description={t("overview.noUsage")} action={<Link href="/owner/apps/new/" className="btn btn-primary btn-sm"><Plus size={14} /> {t("apps.register")}</Link>} />
            ) : (
              <div className="space-y-3.5">
                {topApps.map((app) => (
                  <Link key={app.app_id} href={`/owner/apps/detail/?id=${app.app_id}`} className="group block">
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={app.icon_url} alt="" className="h-8 w-8 rounded-lg border border-line object-cover" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-fg transition group-hover:text-violet-300">{app.name}</div>
                          <div className="text-[0.64rem] text-faint">
                            {formatNumber(app.active_users, lang)} {t("overview.activeUsers").toLowerCase()} · {formatNumber(app.sessions, lang)} {t("analytics.sessions").toLowerCase()}
                          </div>
                        </div>
                      </div>
                      <span className="tnum shrink-0 text-xs font-semibold text-fg">{formatNumber(app.events, lang)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                      <div className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-indigo-400 transition-all" style={{ width: `${Math.max(3, (app.events / maxAppEvents) * 100)}%` }} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          <Panel
            className="xl:col-span-3"
            title={t("overview.appRanking")}
            description={t("overview.appRankingDesc")}
            actions={<TrendingUp size={16} className="text-accent" />}
          >
            {data.ranking.length === 0 ? (
              <EmptyState icon={TrendingUp} title={t("overview.appRanking")} description={t("overview.noRanking")} />
            ) : (
              <div className="space-y-3">
                {data.ranking.map((app, i) => (
                  <Link key={app.app_id} href={`/owner/apps/detail/?id=${app.app_id}`} className="group flex items-center gap-3 rounded-xl border border-transparent px-1.5 py-1.5 transition hover:border-line hover:bg-white/[0.03]">
                    <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-xs font-bold", rankColors[i] ?? "from-white/10 to-white/5 text-muted")}>
                      {i + 1}
                    </span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={app.icon_url} alt="" className="h-8 w-8 rounded-lg border border-line object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-fg group-hover:text-violet-300">{app.name}</div>
                      <div className="tnum text-[0.66rem] text-faint">{formatNumber(app.events, lang)} {t("overview.events").toLowerCase()} · {formatNumber(app.active_users, lang)} {t("overview.activeUsers").toLowerCase()}</div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          <Panel
            className="xl:col-span-4"
            title={t("overview.adPerformance")}
            description={t("ads.period")}
            actions={
              <Link href="/owner/ads/" className="inline-flex items-center gap-1 text-[0.7rem] font-medium text-accent hover:underline">
                {t("overview.viewAds")} <ChevronLeft size={13} className="ltr:rotate-180" />
              </Link>
            }
          >
            {data.ad_performance.totals.total_campaigns === 0 ? (
              <EmptyState
                icon={Megaphone}
                title={t("overview.noCampaigns")}
                description={t("overview.noCampaignsDesc")}
                action={<Link href="/owner/ads/" className="btn btn-secondary btn-sm"><Plus size={14} /> {t("ads.newCampaign")}</Link>}
              />
            ) : (
              <div>
                <div className="mb-3 grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                    <div className="flex items-center gap-1.5 text-[0.64rem] text-faint"><Eye size={12} /> {t("overview.impressions")}</div>
                    <div className="tnum mt-1 text-base font-bold text-fg">{formatNumber(data.ad_performance.totals.impressions, lang)}</div>
                  </div>
                  <div className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                    <div className="flex items-center gap-1.5 text-[0.64rem] text-faint"><MousePointerClick size={12} /> {t("overview.clicks")}</div>
                    <div className="tnum mt-1 text-base font-bold text-fg">{formatNumber(data.ad_performance.totals.clicks, lang)}</div>
                  </div>
                  <div className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                    <div className="flex items-center gap-1.5 text-[0.64rem] text-faint"><TrendingUp size={12} /> {t("overview.ctr")}</div>
                    <div className="tnum mt-1 text-base font-bold text-fg">{formatDecimal(data.ad_performance.totals.ctr, lang, 2)}%</div>
                  </div>
                </div>
                <MiniAreaChart
                  data={apiSeries as unknown as Array<Record<string, unknown>>}
                  series={[
                    { key: "impressions", label: t("overview.impressions"), color: "#a855f7" },
                    { key: "clicks", label: t("overview.clicks"), color: "#38bdf8" },
                  ]}
                  height={110}
                />
                <div className="mt-2 flex items-center justify-between text-[0.68rem] text-muted">
                  <span>{t("overview.activeCampaigns")}</span>
                  <span className="tnum font-semibold text-fg">
                    {formatNumber(data.ad_performance.totals.active_campaigns, lang)} / {formatNumber(data.ad_performance.totals.total_campaigns, lang)}
                  </span>
                </div>
              </div>
            )}
          </Panel>
        </div>

        {/* Recent events / API activity */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <Panel
            className="xl:col-span-6"
            title={t("overview.recentEvents")}
            actions={
              <Link href="/owner/analytics/#events-log" className="text-[0.7rem] font-medium text-accent hover:underline">
                {t("common.viewAllEvents")}
              </Link>
            }
            bodyClassName="px-0! pb-2!"
          >
            {data.recent_events.length === 0 ? (
              <EmptyState icon={Zap} title={t("overview.noEventsYet")} description={t("overview.noEventsDesc")} />
            ) : (
              <div className="divide-y divide-line/60">
                {data.recent_events.map((e) => (
                  <div key={e.id} className="flex items-center gap-3 px-5 py-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={e.icon_url} alt="" className="h-8 w-8 shrink-0 rounded-lg border border-line object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-accent/15 px-1.5 py-0.5 font-mono text-[0.68rem] text-violet-200" dir="ltr">{e.name}</span>
                        <span className="truncate text-xs text-muted">{e.app_name}</span>
                      </div>
                      <div className="mt-1 truncate text-[0.66rem] text-faint" dir="ltr">
                        {e.external_user_id ? `${e.external_user_id} · ` : ""}
                        {truncateMiddle(e.installation_uid, 14, 6)}
                      </div>
                    </div>
                    <span className="shrink-0 text-[0.66rem] text-faint">{formatRelative(e.occurred_at, lang)}</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel
            className="xl:col-span-6"
            title={t("overview.recentApiActivity")}
            actions={
              <Link href="/owner/security/?tab=api-logs" className="text-[0.7rem] font-medium text-accent hover:underline">
                {t("common.viewAll")}
              </Link>
            }
            bodyClassName="px-0! pb-2!"
          >
            {data.recent_api_activity.length === 0 ? (
              <EmptyState icon={Server} title={t("overview.noApiActivity")} />
            ) : (
              <div className="divide-y divide-line/60">
                {data.recent_api_activity.map((log) => (
                  <div key={log.id} className="flex items-center gap-2.5 px-5 py-2.5">
                    <span className={cn("w-14 shrink-0 rounded-md border px-1.5 py-0.5 text-center font-mono text-[0.62rem] font-semibold", methodColor[log.method] ?? "text-muted border-line bg-white/5")} dir="ltr">
                      {log.method}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-[0.72rem] text-fg" dir="ltr">{log.path}</div>
                      <div className="mt-0.5 truncate text-[0.64rem] text-faint">{log.app_name ?? log.app_id ?? "owner / public"}</div>
                    </div>
                    <div className="shrink-0 text-end">
                      <div className={cn("tnum text-[0.7rem] font-semibold", log.status_code >= 500 ? "text-bad" : log.status_code >= 400 ? "text-warn" : "text-ok")}>{log.status_code}</div>
                      <div className="tnum text-[0.62rem] text-faint">{formatDecimal(log.duration_ms, lang, 0)} ms</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        <div className="flex flex-col items-center gap-1.5 pt-2 text-center">
          <PoweredByArion variant="compact" align="center" className="opacity-80" />
        </div>
      </div>
    </AppShell>
  );
}
