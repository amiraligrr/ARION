"use client";

import { useState } from "react";
import Link from "next/link";
import { BarChart3, Clock3, Smartphone, TrendingDown, TrendingUp } from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { PortalActivity } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { formatDateOnly, formatDuration, formatNumber } from "@/lib/utils";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel } from "@/components/ui";

const RANGES = [7, 30, 90, 180];

export default function PortalPlayTimePage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const [days, setDays] = useState(30);
  const activity = useApi<PortalActivity>("/me/activity", { days });

  const data = activity.data;
  const maxDaily = data ? Math.max(1, ...data.daily.map((d) => d.usage_seconds ?? 0)) : 1;
  const totalSeconds = data?.totals.usage_seconds ?? 0;
  const appsWithUsage = data ? data.per_app.filter((a) => a.has_usage_data && a.usage_seconds !== null) : [];
  const maxAppSeconds = Math.max(1, ...appsWithUsage.map((a) => a.usage_seconds ?? 0));
  const currentWeek = data?.weekly.current.usage_seconds ?? null;
  const previousWeek = data?.weekly.previous.usage_seconds ?? null;
  const weekDiff = currentWeek !== null && previousWeek !== null ? currentWeek - previousWeek : null;

  return (
    <div>
      <PageHeader
        eyebrow={tx("ARION Portal", "پرونده کاربری ARION")}
        title={tx("Play time", "زمان استفاده")}
        subtitle={tx(
          "How long you spent in each connected app, calculated from your timed sessions.",
          "مدت زمانی که در هر اپ متصل بوده‌اید، بر اساس نشست‌های زمان‌دار شما.",
        )}
        actions={
          <div className="flex shrink-0 items-center gap-1 rounded-full border border-line bg-panel2/70 p-1">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setDays(r)}
                className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-[0.7rem] font-semibold transition ${days === r ? "bg-accent text-white" : "text-muted hover:text-fg"}`}
              >
                {formatNumber(r, lang)} {tx("d", "روز")}
              </button>
            ))}
          </div>
        }
      />

      {activity.loading && !data ? <LoadingBlock /> : null}
      {activity.error && !data ? <ErrorBlock message={activity.error.message} onRetry={activity.reload} /> : null}

      {data ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="ds-glass-strong relative overflow-hidden p-4 sm:col-span-1 sm:p-5">
              <div className="orb end-[-20%] top-[-60%] h-40 w-40 bg-violet-500/50" />
              <div className="relative flex items-center gap-2 whitespace-nowrap text-xs font-medium text-muted">
                <Clock3 size={14} className="text-accent" /> {tx("Total play time", "مجموع زمان استفاده")}
              </div>
              <div className="tnum relative mt-2 truncate text-[1.75rem] font-extrabold leading-none text-fg">
                {data.totals.has_usage_data && data.totals.usage_seconds !== null ? formatDuration(data.totals.usage_seconds, lang) : "—"}
              </div>
              <div className="relative mt-2 truncate text-[0.64rem] text-faint">
                {formatDateOnly(data.range.from, lang)} — {formatDateOnly(data.range.to, lang)}
              </div>
            </div>

            <div className="ds-glass p-4 sm:p-5">
              <div className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-muted">
                <TrendingUp size={14} className="text-cyan" /> {tx("This week", "این هفته")}
              </div>
              <div className="tnum mt-2 truncate text-[1.55rem] font-extrabold leading-none text-fg">
                {currentWeek !== null ? formatDuration(currentWeek, lang) : "—"}
              </div>
              <div className="mt-2 flex items-center gap-1 whitespace-nowrap text-[0.64rem] text-faint">
                {weekDiff !== null ? (
                  weekDiff >= 0 ? (
                    <><TrendingUp size={11} className="text-ok" /> +{formatDuration(weekDiff, lang)}</>
                  ) : (
                    <><TrendingDown size={11} className="text-bad" /> -{formatDuration(Math.abs(weekDiff), lang)}</>
                  )
                ) : (
                  tx("Compared to last week", "در مقایسه با هفته قبل")
                )}
              </div>
            </div>

            <div className="ds-glass p-4 sm:p-5">
              <div className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-muted">
                <Smartphone size={14} className="text-fuchsia-300" /> {tx("Apps with play time", "اپ‌های دارای زمان")}
              </div>
              <div className="tnum mt-2 truncate text-[1.55rem] font-extrabold leading-none text-fg">
                {formatNumber(appsWithUsage.length, lang)}
              </div>
              <div className="mt-2 truncate text-[0.64rem] text-faint">
                {tx("Previous week", "هفته قبل")}: {previousWeek !== null ? formatDuration(previousWeek, lang) : "—"}
              </div>
            </div>
          </div>

          <Panel
            title={tx("Daily play time", "زمان استفاده روزانه")}
            description={`${formatDateOnly(data.range.from, lang)} — ${formatDateOnly(data.range.to, lang)}`}
          >
            {!data.totals.has_usage_data ? (
              <EmptyState
                icon={Clock3}
                title={tx("No play time recorded yet", "هنوز زمان استفاده‌ای ثبت نشده")}
                description={tx("Open a connected app linked to your ARION account and your play time will appear here.", "یک اپ متصل به حساب ARION خود را باز کنید تا زمان استفاده شما اینجا نمایش داده شود.")}
                action={<Link href="/portal/apps/" className="btn btn-secondary btn-sm">{tx("Connected apps", "اپ‌های متصل")}</Link>}
              />
            ) : (
              <>
                <div className="flex h-36 items-end gap-[2px] overflow-hidden rounded-2xl border border-line bg-input/40 px-2 pb-2 pt-4 sm:h-44">
                  {data.daily.map((d) => {
                    const seconds = d.usage_seconds ?? 0;
                    const h = Math.round((seconds / maxDaily) * 100);
                    const label = `${formatDateOnly(d.date, lang)}: ${seconds > 0 ? formatDuration(seconds, lang) : "—"}`;
                    return (
                      <div key={d.date} className="group relative flex h-full flex-1 items-end" title={label}>
                        <div
                          className="w-full rounded-t-md bg-gradient-to-t from-violet-600/70 via-fuchsia-500/70 to-cyan-400/85 transition group-hover:from-violet-500 group-hover:to-cyan-300"
                          style={{ height: `${seconds > 0 ? Math.max(4, h) : 0}%` }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 whitespace-nowrap text-[0.64rem] text-faint">
                  <span>{formatDateOnly(data.daily[0]?.date, lang)}</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-cyan-400" /> {tx("Play time", "زمان استفاده")}</span>
                  <span>{formatDateOnly(data.daily[data.daily.length - 1]?.date, lang)}</span>
                </div>
              </>
            )}
          </Panel>

          <Panel
            title={tx("Play time by app", "زمان استفاده به تفکیک اپ")}
            description={tx("Time spent in each connected app during this range.", "زمان صرف‌شده در هر اپ متصل در این بازه.")}
          >
            {data.per_app.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title={tx("No apps yet", "هنوز اپی نیست")}
                description={tx("Connected apps will appear here with their play time once you sign in with ARION.", "اپ‌های متصل پس از ورود با ARION همراه با زمان استفاده اینجا نمایش داده می‌شوند.")}
                action={<Link href="/portal/apps/" className="btn btn-secondary btn-sm">{tx("Connected apps", "اپ‌های متصل")}</Link>}
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.per_app.map((app) => {
                  const seconds = app.has_usage_data && app.usage_seconds !== null ? app.usage_seconds : null;
                  const share = seconds !== null && totalSeconds > 0 ? Math.round((seconds / totalSeconds) * 100) : 0;
                  const width = seconds !== null ? Math.max(4, Math.round((seconds / maxAppSeconds) * 100)) : 0;
                  return (
                    <div key={app.app_id} className="ds-glass-soft p-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="h-10 w-10 shrink-0 overflow-hidden rounded-2xl border border-line bg-accent/10">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={app.icon_url} alt="" className="h-full w-full object-cover" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-fg">{app.name}</div>
                          <div className="mt-0.5 whitespace-nowrap text-[0.62rem] text-faint">
                            {seconds !== null ? `${formatNumber(share, lang)}% ${tx("of play time", "از زمان استفاده")}` : tx("No timed sessions yet", "هنوز نشست زمان‌دار نیست")}
                          </div>
                        </div>
                        <div className="tnum shrink-0 whitespace-nowrap text-sm font-bold text-fg">
                          {seconds !== null ? formatDuration(seconds, lang) : "—"}
                        </div>
                      </div>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-input">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400"
                          style={{ width: `${width}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>
      ) : null}
    </div>
  );
}
