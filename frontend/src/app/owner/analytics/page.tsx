"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Activity, BarChart3, Filter, RotateCcw, Search, Users, Zap } from "lucide-react";
import { cn, daysAgoUtc, formatDateTime, formatDecimal, formatDuration, formatNumber, formatRelative, todayUtc } from "@/lib/utils";
import { useApi, useDebounced } from "@/lib/hooks";
import { useI18n } from "@/i18n/I18nProvider";
import type { Application } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { ActivityChart, BreakdownBarChart } from "@/components/charts";
import { Badge, Button, EmptyState, ErrorBlock, Field, JsonBlock, LoadingBlock, Modal, PageHeader, Panel, Pagination, StatCard, Tabs } from "@/components/ui";

interface AnalyticsData {
  range: { from: string; to: string; days: number; previous_from: string; previous_to: string };
  metrics: {
    active_users: number;
    dau_avg: number;
    mau: number;
    new_installations: number;
    sessions: number;
    avg_session_duration_seconds: number;
    total_session_duration_seconds: number;
    app_opens: number;
    events_total: number;
    retention: { d1: number | null; d7: number | null; d30: number | null };
  };
  deltas: Record<string, number | null>;
  series: Array<{ date: string; events: number; active_users: number; app_opens: number; sessions: number; avg_session_duration_seconds: number; new_installations: number }>;
  event_breakdown: Array<{ name: string; count: number; unique_users: number }>;
  event_focus: { name: string; count: number; unique_users: number; series: Array<{ date: string; count: number; unique_users: number }> } | null;
  feature_usage: Array<{ feature: string; count: number; unique_users: number }>;
  version_distribution: Array<{ version: string; events: number; users: number }>;
  app_comparison: Array<{ app_id: string; name: string; icon_url: string; events: number; active_users: number; sessions: number; new_installations: number }>;
  retention: {
    cohort: { from: string; to: string; users: number };
    rates: { d1: number | null; d7: number | null; d30: number | null };
    cohorts: Array<{ cohort_date: string; users: number; d1: number | null; d7: number | null; d30: number | null }>;
  };
}

interface EventRow {
  id: number;
  name: string;
  occurred_at: string;
  received_at: string;
  app_id: string;
  app_name: string;
  icon_url: string;
  app_version: string | null;
  sdk_version: string | null;
  platform: string | null;
  properties: Record<string, unknown> | null;
  installation_uid: string | null;
  external_user_id: string | null;
  session_uid: string | null;
}

const STANDARD_EVENTS = ["app_open", "app_close", "session_start", "session_end", "screen_view", "button_click", "ad_view", "ad_click", "purchase", "feature_used"];

function DeltaBadge({ value }: { value: number | null | undefined }) {
  const { lang } = useI18n();
  if (value === null || value === undefined) return <span className="text-faint">—</span>;
  const positive = value > 0;
  const negative = value < 0;
  return (
    <span className={cn("tnum font-medium", positive && "text-ok", negative && "text-bad", value === 0 && "text-faint")}>
      {value > 0 ? "+" : ""}
      {formatDecimal(value, lang, 1)}%
    </span>
  );
}

function AnalyticsContent() {
  const { t, lang } = useI18n();
  const searchParams = useSearchParams();
  const [appId, setAppId] = useState(searchParams.get("app") ?? "");
  const [from, setFrom] = useState(daysAgoUtc(6));
  const [to, setTo] = useState(todayUtc());
  const [version, setVersion] = useState("");
  const [eventName, setEventName] = useState("");
  const [logName, setLogName] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [logPage, setLogPage] = useState(1);
  const [selectedEvent, setSelectedEvent] = useState<EventRow | null>(null);
  const debouncedLogSearch = useDebounced(logSearch, 350);

  const apps = useApi<{ items: Application[] }>("/apps");
  const versions = useApi<{ items: string[] }>("/analytics/versions", { app_id: appId || undefined });
  const query = useMemo(() => ({ app_id: appId || undefined, from, to, version: version || undefined, event_name: eventName || undefined }), [appId, from, to, version, eventName]);
  const analytics = useApi<AnalyticsData>("/analytics/overview", query);
  const events = useApi<EventRow[]>("/events", {
    app_id: appId || undefined,
    name: logName || eventName || undefined,
    version: version || undefined,
    from,
    to,
    search: debouncedLogSearch || undefined,
    page: logPage,
    per_page: 10,
  });

  useEffect(() => {
    setLogPage(1);
  }, [appId, from, to, version, logName, eventName, debouncedLogSearch]);

  const data = analytics.data;
  const eventOptions = useMemo(() => {
    const names = new Set<string>(STANDARD_EVENTS);
    (data?.event_breakdown ?? []).forEach((e) => names.add(e.name));
    if (eventName) names.add(eventName);
    return Array.from(names);
  }, [data, eventName]);

  const applyPreset = (days: number) => {
    setFrom(daysAgoUtc(days - 1));
    setTo(todayUtc());
  };
  const reset = () => {
    setAppId("");
    setFrom(daysAgoUtc(6));
    setTo(todayUtc());
    setVersion("");
    setEventName("");
    setLogName("");
    setLogSearch("");
  };

  const metricDefs = data
    ? [
        { label: t("analytics.activeUsers"), value: formatNumber(data.metrics.active_users, lang), delta: data.deltas.active_users, icon: Users, tone: "info" as const },
        { label: t("analytics.dauAvg"), value: formatDecimal(data.metrics.dau_avg, lang, 1), delta: null, icon: Activity, tone: "purple" as const },
        { label: t("analytics.mau"), value: formatNumber(data.metrics.mau, lang), delta: null, icon: Users, tone: "purple" as const },
        { label: t("analytics.newInstallations"), value: formatNumber(data.metrics.new_installations, lang), delta: data.deltas.new_installations, icon: Zap, tone: "ok" as const },
        { label: t("analytics.sessions"), value: formatNumber(data.metrics.sessions, lang), delta: data.deltas.sessions, icon: Activity, tone: "info" as const },
        { label: t("analytics.avgDuration"), value: formatDuration(data.metrics.avg_session_duration_seconds, lang), delta: data.deltas.avg_session_duration_seconds, icon: Activity, tone: "warn" as const },
        { label: t("analytics.appOpens"), value: formatNumber(data.metrics.app_opens, lang), delta: data.deltas.app_opens, icon: Zap, tone: "ok" as const },
        { label: t("analytics.eventsTotal"), value: formatNumber(data.metrics.events_total, lang), delta: data.deltas.events_total, icon: BarChart3, tone: "purple" as const },
      ]
    : [];

  return (
    <AppShell>
      <PageHeader title={t("analytics.title")} subtitle={t("analytics.subtitle")} />

      <Panel className="mb-5" bodyClassName="!py-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Field label={t("analytics.appFilter")} className="lg:col-span-2">
            <select className="select" value={appId} onChange={(e) => { setAppId(e.target.value); setVersion(""); }}>
              <option value="">{t("analytics.allApps")}</option>
              {(apps.data?.items ?? []).map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label={t("analytics.from")}>
            <input type="date" className="input text-xs" dir="ltr" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label={t("analytics.to")}>
            <input type="date" className="input text-xs" dir="ltr" value={to} min={from} max={todayUtc()} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label={t("analytics.versionFilter")}>
            <select className="select" value={version} onChange={(e) => setVersion(e.target.value)}>
              <option value="">{t("analytics.allVersions")}</option>
              {(versions.data?.items ?? []).map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </Field>
          <Field label={t("analytics.eventFilter")}>
            <select className="select" value={eventName} onChange={(e) => setEventName(e.target.value)}>
              <option value="">{t("analytics.allEvents")}</option>
              {eventOptions.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {[7, 30, 90].map((d) => (
              <Button key={d} size="sm" variant={from === daysAgoUtc(d - 1) && to === todayUtc() ? "primary" : "secondary"} onClick={() => applyPreset(d)}>
                {t(`common.last${d}` as never)}
              </Button>
            ))}
          </div>
          <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reset}>{t("analytics.reset")}</Button>
        </div>
      </Panel>

      {analytics.loading && !data ? (
        <LoadingBlock />
      ) : analytics.error && !data ? (
        <ErrorBlock message={analytics.error.message} onRetry={analytics.reload} />
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { l: t("analytics.activeUsers"), v: data.metrics.active_users, key: "active_users" },
              { l: t("analytics.dauAvg"), v: data.metrics.dau_avg, key: "dau" },
              { l: t("analytics.mau"), v: data.metrics.mau, key: "mau" },
              { l: t("analytics.newInstallations"), v: data.metrics.new_installations, key: "new_installations" },
              { l: t("analytics.sessions"), v: data.metrics.sessions, key: "sessions" },
              { l: t("analytics.avgDuration"), v: data.metrics.avg_session_duration_seconds, key: "duration", duration: true },
              { l: t("analytics.appOpens"), v: data.metrics.app_opens, key: "app_opens" },
              { l: t("analytics.eventsTotal"), v: data.metrics.events_total, key: "events_total" },
            ].map((m) => (
              <div key={m.key} className="panel px-4 py-3.5">
                <div className="text-[0.7rem] text-muted">{m.l}</div>
                <div className="tnum mt-1.5 text-[1.55rem] font-bold leading-none text-fg">
                  {m.duration ? formatDuration(Number(m.v), lang) : formatNumber(Number(m.v), lang)}
                </div>
                {!m.duration && data.deltas[m.key] !== undefined ? (
                  <div className="mt-2 text-[0.66rem] text-faint">
                    <DeltaBadge value={data.deltas[m.key]} /> {t("analytics.vsPrevious")}
                  </div>
                ) : (
                  <div className="mt-2 text-[0.66rem] text-faint">{data.range.previous_from} → {data.range.previous_to}</div>
                )}
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-12">
            <Panel className="xl:col-span-8" title={t("analytics.trend")} description={t("analytics.trendDesc")}>
              <div className="mb-2 flex flex-wrap gap-4 text-[0.7rem] text-muted">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#a78bfa]" /> {t("overview.events")}</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#38bdf8]" /> {t("overview.activeUsers")}</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#34d399]" /> {t("analytics.sessions")}</span>
              </div>
              {data.series.length > 0 ? (
                <ActivityChart
                  data={data.series as unknown as Array<Record<string, unknown>>}
                  series={[
                    { key: "events", label: t("overview.events"), color: "#a78bfa" },
                    { key: "active_users", label: t("overview.activeUsers"), color: "#38bdf8" },
                    { key: "sessions", label: t("analytics.sessions"), color: "#34d399" },
                  ]}
                  height={290}
                />
              ) : (
                <EmptyState icon={BarChart3} title={t("common.noData")} />
              )}
            </Panel>

            <div className="flex flex-col gap-4 xl:col-span-4">
              <Panel title={t("analytics.retention")} description={t("analytics.retentionDesc")}>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { label: t("analytics.d1"), value: data.metrics.retention.d1 },
                    { label: t("analytics.d7"), value: data.metrics.retention.d7 },
                    { label: t("analytics.d30"), value: data.metrics.retention.d30 },
                  ].map((r) => (
                    <div key={r.label} className="rounded-xl border border-line bg-white/[0.02] px-3 py-3 text-center">
                      <div className="text-[0.66rem] text-faint">{r.label}</div>
                      <div className="tnum mt-1.5 text-xl font-bold text-fg">{r.value === null ? "—" : `${formatDecimal(r.value, lang, 1)}%`}</div>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[0.66rem] leading-5 text-faint">
                  {t("analytics.cohortUsers")}: {formatNumber(data.retention.cohort.users, lang)} · {data.retention.cohort.from} → {data.retention.cohort.to}
                </p>
              </Panel>
              <Panel title={t("analytics.featureUsage")}>
                {data.feature_usage.length === 0 ? (
                  <p className="text-xs text-muted">{t("analytics.noFeatureUsage")}</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.feature_usage.slice(0, 6).map((f) => {
                      const max = Math.max(...data.feature_usage.map((x) => x.count), 1);
                      return (
                        <div key={f.feature}>
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="font-mono text-[0.7rem] text-fg" dir="ltr">{f.feature}</span>
                            <span className="tnum text-muted">{formatNumber(f.count, lang)}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                            <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500" style={{ width: `${Math.max(4, (f.count / max) * 100)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>
            </div>
          </div>

          {data.event_focus ? (
            <Panel className="mt-4" title={t("analytics.eventFocus", { name: data.event_focus.name })} description={t("analytics.eventFocusDesc")}>
              <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
                <span>{t("overview.events")}: <strong className="tnum text-fg">{formatNumber(data.event_focus.count, lang)}</strong></span>
                <span>{t("analytics.uniqueUsers")}: <strong className="tnum text-fg">{formatNumber(data.event_focus.unique_users, lang)}</strong></span>
              </div>
              <ActivityChart
                data={data.event_focus.series as unknown as Array<Record<string, unknown>>}
                series={[{ key: "count", label: data.event_focus.name, color: "#c084fc" }]}
                height={200}
              />
            </Panel>
          ) : null}

          <div className="mt-4 grid gap-4 xl:grid-cols-12">
            <Panel className="xl:col-span-7" title={t("analytics.eventBreakdown")} description={t("overview.events")}>
              {data.event_breakdown.length === 0 ? (
                <EmptyState icon={BarChart3} title={t("overview.noEventsYet")} description={t("analytics.noEvents")} />
              ) : (
                <>
                  <BreakdownBarChart data={data.event_breakdown.slice(0, 8).map((e) => ({ label: e.name, value: e.count }))} height={250} />
                  <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-line scroll-thin">
                    <table className="table">
                      <thead><tr><th>{t("analytics.eventName")}</th><th>{t("overview.events")}</th><th>{t("analytics.uniqueUsers")}</th></tr></thead>
                      <tbody>
                        {data.event_breakdown.map((e) => (
                          <tr key={e.name}>
                            <td><button type="button" className="font-mono text-[0.72rem] text-violet-300 hover:underline" dir="ltr" onClick={() => setEventName(e.name === eventName ? "" : e.name)}>{e.name}</button></td>
                            <td className="tnum">{formatNumber(e.count, lang)}</td>
                            <td className="tnum text-muted">{formatNumber(e.unique_users, lang)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </Panel>
            <Panel className="xl:col-span-5" title={t("analytics.versionDistribution")}>
              {data.version_distribution.length === 0 ? (
                <EmptyState icon={BarChart3} title={t("common.noData")} />
              ) : (
                <div className="space-y-3">
                  {data.version_distribution.map((v) => {
                    const max = Math.max(...data.version_distribution.map((x) => x.events), 1);
                    return (
                      <div key={v.version}>
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <span className="font-mono text-fg" dir="ltr">v{v.version}</span>
                          <span className="tnum text-muted">{formatNumber(v.events, lang)} {t("overview.events").toLowerCase()} · {formatNumber(v.users, lang)} {t("overview.activeUsers").toLowerCase()}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-white/5">
                          <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400" style={{ width: `${Math.max(4, (v.events / max) * 100)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-12">
            <Panel className="xl:col-span-7" title={t("analytics.appComparison")} bodyClassName="!px-0 !pb-0">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>{t("catalog.app")}</th><th>{t("overview.events")}</th><th>{t("overview.activeUsers")}</th><th>{t("analytics.sessions")}</th><th>{t("analytics.newInstallations")}</th></tr></thead>
                  <tbody>
                    {data.app_comparison.slice(0, 10).map((a) => (
                      <tr key={a.app_id} className={appId === a.app_id ? "bg-accent/[0.06]" : undefined}>
                        <td>
                          <div className="flex items-center gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={a.icon_url} alt="" className="h-7 w-7 rounded-lg border border-line object-cover" />
                            <span className="text-xs font-medium text-fg">{a.name}</span>
                          </div>
                        </td>
                        <td className="tnum">{formatNumber(a.events, lang)}</td>
                        <td className="tnum">{formatNumber(a.active_users, lang)}</td>
                        <td className="tnum">{formatNumber(a.sessions, lang)}</td>
                        <td className="tnum">{formatNumber(a.new_installations, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
            <Panel className="xl:col-span-5" title={t("analytics.cohortRetention")} bodyClassName="!px-0 !pb-0">
              {data.retention.cohorts.length === 0 ? (
                <EmptyState icon={Users} title={t("analytics.notEnoughData")} description={t("analytics.retentionDesc")} />
              ) : (
                <div className="table-wrap max-h-80 overflow-y-auto scroll-thin">
                  <table className="table">
                    <thead><tr><th>{t("analytics.cohortDate")}</th><th>{t("analytics.cohortUsers")}</th><th>{t("analytics.d1")}</th><th>{t("analytics.d7")}</th><th>{t("analytics.d30")}</th></tr></thead>
                    <tbody>
                      {[...data.retention.cohorts].reverse().map((c) => (
                        <tr key={c.cohort_date}>
                          <td className="font-mono text-[0.7rem]" dir="ltr">{c.cohort_date}</td>
                          <td className="tnum">{formatNumber(c.users, lang)}</td>
                          {[c.d1, c.d7, c.d30].map((v, i) => (
                            <td key={i} className="tnum">{v === null ? <span className="text-faint">—</span> : `${formatDecimal(v, lang, 0)}%`}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        </>
      ) : null}

      {/* Events log */}
      <div id="events-log" className="mt-6 scroll-mt-24">
        <Panel
          title={t("analytics.eventsLog")}
          description={t("analytics.eventsLogDesc")}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <select className="select !h-9 w-40 text-xs" value={logName} onChange={(e) => { setLogName(e.target.value); setLogPage(1); }}>
                <option value="">{t("analytics.allEvents")}</option>
                {eventOptions.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-faint" />
                <input className="input !h-9 w-52 ps-8! text-xs" value={logSearch} onChange={(e) => setLogSearch(e.target.value)} placeholder={t("analytics.searchEvents")} />
              </div>
            </div>
          }
          bodyClassName="!px-0 !pb-0"
        >
          {events.loading && !events.data ? (
            <LoadingBlock />
          ) : (events.data ?? []).length === 0 ? (
            <EmptyState icon={Filter} title={t("analytics.noEvents")} />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("analytics.eventName")}</th>
                      <th>{t("catalog.app")}</th>
                      <th>{t("users.installationId")}</th>
                      <th>{t("users.version")}</th>
                      <th>{t("analytics.occurredAt")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(events.data ?? []).map((e) => (
                      <tr key={e.id} className="cursor-pointer" onClick={() => setSelectedEvent(e)}>
                        <td><span className="rounded-md bg-accent/15 px-1.5 py-0.5 font-mono text-[0.7rem] text-violet-200" dir="ltr">{e.name}</span></td>
                        <td>
                          <div className="flex items-center gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={e.icon_url} alt="" className="h-6 w-6 rounded-md border border-line object-cover" />
                            <span className="text-xs">{e.app_name}</span>
                          </div>
                        </td>
                        <td>
                          <div className="font-mono text-[0.68rem] text-fg" dir="ltr">{e.installation_uid?.slice(0, 14) ?? "—"}</div>
                          <div className="text-[0.64rem] text-faint">{e.external_user_id ?? t("users.anonymous")}</div>
                        </td>
                        <td className="font-mono text-[0.7rem]" dir="ltr">v{e.app_version ?? "—"}</td>
                        <td className="whitespace-nowrap text-[0.7rem] text-muted">{formatRelative(e.occurred_at, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={events.meta?.page ?? 1} totalPages={events.meta?.total_pages ?? 1} total={events.meta?.total ?? 0} perPage={events.meta?.per_page ?? 10} onChange={setLogPage} />
            </>
          )}
        </Panel>
      </div>

      <Modal open={selectedEvent !== null} onClose={() => setSelectedEvent(null)} title={t("analytics.eventDetails")} size="lg" footer={<Button onClick={() => setSelectedEvent(null)}>{t("common.close")}</Button>}>
        {selectedEvent ? (
          <div className="space-y-3 text-xs">
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                [t("analytics.eventName"), selectedEvent.name],
                [t("catalog.app"), selectedEvent.app_name],
                [t("users.installationId"), selectedEvent.installation_uid ?? "—"],
                [t("users.externalUser"), selectedEvent.external_user_id ?? "—"],
                [t("users.sessionUid"), selectedEvent.session_uid ?? "—"],
                [t("analytics.occurredAt"), formatDateTime(selectedEvent.occurred_at, lang)],
                [t("analytics.receivedAt"), formatDateTime(selectedEvent.received_at, lang)],
                [t("users.version"), `app v${selectedEvent.app_version ?? "—"} · SDK v${selectedEvent.sdk_version ?? "—"}`],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-lg border border-line bg-white/[0.02] px-3 py-2">
                  <div className="text-[0.64rem] text-faint">{k}</div>
                  <div className="mt-0.5 break-all font-mono text-[0.7rem] text-fg" dir="ltr">{String(v)}</div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-1.5 text-[0.68rem] font-medium text-faint">{t("analytics.properties")}</div>
              <JsonBlock value={selectedEvent.properties ?? {}} />
            </div>
          </div>
        ) : null}
      </Modal>
    </AppShell>
  );
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<AppShell><LoadingBlock /></AppShell>}>
      <AnalyticsContent />
    </Suspense>
  );
}
