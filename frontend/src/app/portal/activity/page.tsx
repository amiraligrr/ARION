"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, BarChart3, Clock3, LayoutList, Smartphone, TrendingDown, TrendingUp } from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { PortalActivity } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { formatDateOnly, formatDateTime, formatDuration, formatNumber, formatRelative } from "@/lib/utils";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel } from "@/components/ui";

const RANGES = [7, 30, 90, 180];

export default function PortalActivityPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const [days, setDays] = useState(30);
  const activity = useApi<PortalActivity>("/me/activity", { days });

  const data = activity.data;
  const maxDaily = data ? Math.max(1, ...data.daily.map((d) => d.events + d.sessions)) : 1;

  return (
    <div>
      <PageHeader
        eyebrow={tx("ARION Portal", "پرونده کاربری ARION")}
        title={tx("Activity & usage", "فعالیت و میزان استفاده")}
        subtitle={tx(
          "A transparent view of your own activity across connected apps: events, sessions and usage time linked to your ARION account.",
          "نمای شفاف فعالیت خود شما در اپ‌های متصل: رویدادها، نشست‌ها و زمان استفاده متصل به حساب ARION.",
        )}
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-line bg-panel2/70 p-1">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setDays(r)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${days === r ? "bg-accent text-white" : "text-muted hover:text-fg"}`}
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
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="ds-glass p-4">
              <div className="flex items-center gap-2 text-xs text-muted"><Clock3 size={14} className="text-accent" /> {tx("Usage time", "زمان استفاده")}</div>
              <div className="tnum mt-2 text-2xl font-bold text-fg">{data.totals.has_usage_data && data.totals.usage_seconds !== null ? formatDuration(data.totals.usage_seconds, lang) : "—"}</div>
              <div className="mt-1 text-[0.65rem] text-faint">{data.totals.has_usage_data ? tx("From closed, timed sessions", "از نشست‌های زمان‌دار بسته‌شده") : tx("No timed data yet", "هنوز داده زمان‌دار ثبت نشده")}</div>
            </div>
            <div className="ds-glass p-4">
              <div className="flex items-center gap-2 text-xs text-muted"><Activity size={14} className="text-cyan" /> {tx("Events", "رویدادها")}</div>
              <div className="tnum mt-2 text-2xl font-bold text-fg">{formatNumber(data.totals.events, lang)}</div>
              <div className="mt-1 text-[0.65rem] text-faint">{tx("In selected range", "در بازه انتخابی")}</div>
            </div>
            <div className="ds-glass p-4">
              <div className="flex items-center gap-2 text-xs text-muted"><LayoutList size={14} className="text-fuchsia-300" /> {tx("Sessions", "نشست‌ها")}</div>
              <div className="tnum mt-2 text-2xl font-bold text-fg">{formatNumber(data.totals.sessions, lang)}</div>
              <div className="mt-1 text-[0.65rem] text-faint">{tx("App sessions started", "نشست‌های شروع‌شده اپ")}</div>
            </div>
            <div className="ds-glass p-4">
              <div className="flex items-center gap-2 text-xs text-muted"><BarChart3 size={14} className="text-ok" /> {tx("Active days", "روزهای فعال")}</div>
              <div className="tnum mt-2 text-2xl font-bold text-fg">{formatNumber(data.totals.active_days, lang)}</div>
              <div className="mt-1 text-[0.65rem] text-faint">{tx("Days with activity", "روزهای دارای فعالیت")}</div>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Panel
              className="xl:col-span-2"
              title={tx("Daily activity", "فعالیت روزانه")}
              description={`${formatDateOnly(data.range.from, lang)} — ${formatDateOnly(data.range.to, lang)}`}
            >
              {data.totals.events === 0 && data.totals.sessions === 0 ? (
                <EmptyState icon={Activity} title={tx("No activity in this range", "فعالیتی در این بازه نیست")} description={tx("Use a connected app and its events will appear here once linked to your account.", "از یک اپ متصل استفاده کنید تا رویدادهای آن پس از اتصال به حساب شما اینجا نمایش داده شود.")} />
              ) : (
                <>
                  <div className="flex h-44 items-end gap-[2px] overflow-hidden rounded-xl border border-line bg-input/40 px-2 pb-2 pt-3">
                    {data.daily.map((d) => {
                      const total = d.events + d.sessions;
                      const h = Math.round((total / maxDaily) * 100);
                      return (
                        <div key={d.date} className="group relative flex h-full flex-1 items-end" title={`${d.date}: ${d.events} events · ${d.sessions} sessions`}>
                          <div
                            className="w-full rounded-t-sm bg-gradient-to-t from-violet-600/70 to-cyan-400/80 transition group-hover:from-violet-500 group-hover:to-cyan-300"
                            style={{ height: `${total > 0 ? Math.max(3, h) : 0}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.65rem] text-faint">
                    <span>{formatDateOnly(data.daily[0]?.date, lang)}</span>
                    <span className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-cyan-400" /> {tx("events + sessions", "رویداد + نشست")}</span>
                    </span>
                    <span>{formatDateOnly(data.daily[data.daily.length - 1]?.date, lang)}</span>
                  </div>
                </>
              )}
            </Panel>

            <Panel title={tx("This week vs last week", "این هفته در برابر هفته قبل")}>
              <div className="space-y-3">
                <CompareRow
                  label={tx("Events", "رویدادها")}
                  current={data.weekly.current.events}
                  previous={data.weekly.previous.events}
                  lang={lang}
                />
                <CompareRow
                  label={tx("Sessions", "نشست‌ها")}
                  current={data.weekly.current.sessions}
                  previous={data.weekly.previous.sessions}
                  lang={lang}
                />
                <div className="ds-glass-soft px-3.5 py-3">
                  <div className="text-[0.68rem] text-faint">{tx("Time in apps", "زمان استفاده")}</div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-fg">
                      {data.weekly.current.has_usage_data && data.weekly.current.usage_seconds !== null
                        ? formatDuration(data.weekly.current.usage_seconds, lang)
                        : tx("No timed data yet", "هنوز داده زمان‌دار نشده")}
                    </span>
                    <span className="text-[0.65rem] text-muted">
                      {tx("prev", "قبل")}:{" "}
                      {data.weekly.previous.has_usage_data && data.weekly.previous.usage_seconds !== null
                        ? formatDuration(data.weekly.previous.usage_seconds, lang)
                        : "—"}
                    </span>
                  </div>
                </div>
              </div>
            </Panel>
          </div>

          <Panel title={tx("By application", "به تفکیک اپلیکیشن")} description={tx("Only apps with activity in the selected range.", "فقط اپ‌هایی که در بازه انتخابی فعالیت داشته‌اند.")}>
            {data.per_app.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted">{tx("No app activity in this range.", "فعالیت اپی در این بازه نیست.")}</div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.per_app.map((app) => (
                  <div key={app.app_id} className="ds-glass-soft p-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-line bg-accent/10">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={app.icon_url} alt="" className="h-full w-full object-cover" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-fg">{app.name}</div>
                        <div className="text-[0.64rem] text-faint">{app.last_activity_at ? formatRelative(app.last_activity_at, lang) : "—"}</div>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div>
                        <div className="text-[0.6rem] text-faint">{tx("Events", "رویداد")}</div>
                        <div className="tnum mt-0.5 text-xs font-semibold text-fg">{formatNumber(app.events, lang)}</div>
                      </div>
                      <div>
                        <div className="text-[0.6rem] text-faint">{tx("Sessions", "نشست")}</div>
                        <div className="tnum mt-0.5 text-xs font-semibold text-fg">{formatNumber(app.sessions, lang)}</div>
                      </div>
                      <div>
                        <div className="text-[0.6rem] text-faint">{tx("Time", "زمان")}</div>
                        <div className="tnum mt-0.5 text-xs font-semibold text-fg">
                          {app.has_usage_data && app.usage_seconds !== null ? formatDuration(app.usage_seconds, lang) : "—"}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title={tx("Recent sessions", "نشست‌های اخیر")} bodyClassName="px-0! pb-0!">
              {data.recent_sessions.length === 0 ? (
                <div className="px-5 pb-5 text-center text-xs text-muted">{tx("No sessions recorded yet.", "هنوز نشستی ثبت نشده.")}</div>
              ) : (
                <div className="divide-y divide-line/60">
                  {data.recent_sessions.slice(0, 10).map((s) => (
                    <div key={s.id} className="flex items-center gap-3 px-5 py-2.5">
                      <span className="h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-line bg-accent/10">
                        {s.application ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={s.application.icon_url} alt="" className="h-full w-full object-cover" />
                        ) : null}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-fg">{s.application?.name ?? tx("Unknown app", "اپ ناشناس")}</div>
                        <div className="mt-0.5 text-[0.64rem] text-faint">
                          {formatDateTime(s.started_at, lang)}
                          {s.device_model ? ` · ${s.device_model}` : ""}
                          {s.app_version ? ` · v${s.app_version}` : ""}
                        </div>
                      </div>
                      <div className="shrink-0 text-end">
                        <div className="tnum text-xs font-semibold text-fg">{s.duration_seconds !== null ? formatDuration(s.duration_seconds, lang) : tx("Open", "باز")}</div>
                        <div className="tnum text-[0.62rem] text-faint">{formatNumber(s.events_count, lang)} {tx("events", "رویداد")}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title={tx("Recent events", "رویدادهای اخیر")} bodyClassName="px-0! pb-0!">
              {data.recent_events.length === 0 ? (
                <div className="px-5 pb-5 text-center text-xs text-muted">{tx("No events recorded yet.", "هنوز رویدادی ثبت نشده.")}</div>
              ) : (
                <div className="divide-y divide-line/60">
                  {data.recent_events.slice(0, 10).map((ev) => (
                    <div key={ev.id} className="flex items-center gap-3 px-5 py-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-accent/10 text-accent">
                        <Activity size={13} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium text-fg">{ev.name}</span>
                          {ev.application ? <span className="ds-chip py-0! text-[0.6rem]">{ev.application.name}</span> : null}
                        </div>
                        <div className="mt-0.5 text-[0.64rem] text-faint">{formatDateTime(ev.occurred_at, lang)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <div className="ds-glass flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-muted">
            <span className="inline-flex items-center gap-2"><Smartphone size={15} className="text-accent" /> {tx("Want to manage which apps are linked?", "می‌خواهید اپ‌های متصل را مدیریت کنید؟")}</span>
            <Link href="/portal/apps/" className="btn btn-secondary btn-sm">{tx("Connected apps", "اپ‌های متصل")}</Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CompareRow({ label, current, previous, lang }: { label: string; current: number; previous: number; lang: string }) {
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const diff = current - previous;
  const up = diff > 0;
  return (
    <div className="ds-glass-soft flex items-center justify-between gap-2 px-3.5 py-3">
      <span className="text-xs text-muted">{label}</span>
      <span className="flex items-center gap-2">
        <span className="tnum text-sm font-semibold text-fg">{formatNumber(current, lang)}</span>
        <span className={`inline-flex items-center gap-1 text-[0.65rem] ${up ? "text-ok" : diff < 0 ? "text-bad" : "text-faint"}`}>
          {up ? <TrendingUp size={12} /> : diff < 0 ? <TrendingDown size={12} /> : null}
          {diff === 0 ? "0" : `${up ? "+" : ""}${formatNumber(diff, lang)}`}
        </span>
      </span>
    </div>
  );
}
