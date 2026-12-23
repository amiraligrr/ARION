"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Circle,
  Code2,
  Copy,
  Download,
  FileText,
  ImagePlus,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { cn, formatBytes, formatDateTime, formatDuration, formatNumber, formatRelative, prettyJson } from "@/lib/utils";
import { useApi } from "@/lib/hooks";
import { api, ApiError, copyText, downloadFile, readFileAsDataUrl } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useApiErrorMessage, useToast } from "@/components/providers";
import type { TranslationKey } from "@/i18n/translations";
import type { AppDetail, Application, DynamicRecord, HealthComponent } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { ActivityChart } from "@/components/charts";
import { Badge, Button, CodeBlock, ConfirmDialog, CopyButton, EmptyState, ErrorBlock, Field, JsonBlock, LoadingBlock, Modal, PageHeader, Panel, StatusBadge, Tabs, Toggle } from "@/components/ui";

type TabKey = "overview" | "analytics" | "events" | "records" | "config" | "errors" | "integration" | "danger";

const CATEGORIES = ["game", "utility", "productivity", "lifestyle", "education", "finance", "health", "social", "entertainment", "other"];
const PACKAGE_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

interface AiDoc {
  markdown: string;
  base_url: string;
  sdk_version: string;
  enabled_modules: string[];
  generated_at: string;
}

function AppDetailContent() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get("id") || "";
  const initialTab = (searchParams.get("tab") as TabKey | null) ?? "overview";

  const app = useApi<AppDetail>(id ? `/apps/${encodeURIComponent(id)}` : null);
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [editOpen, setEditOpen] = useState(false);
  const [modulesOpen, setModulesOpen] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [keyLoading, setKeyLoading] = useState(false);
  const [aiDoc, setAiDoc] = useState<AiDoc | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const detail = app.data;

  // Aggregate health list for analytics tab; silent failure is fine here.
  const analytics = useApi<{
    metrics: Record<string, number | null>;
    series: Array<Record<string, unknown>>;
    event_breakdown: Array<{ name: string; count: number; unique_users: number }>;
    version_distribution: Array<{ version: string; events: number; users: number }>;
  }>(detail && tab === "analytics" ? "/analytics/overview" : null, { app_id: id, from: new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) });

  const [eventPage, setEventPage] = useState(1);
  const [eventSearch, setEventSearch] = useState("");
  const events = useApi<Array<{ id: number; name: string; occurred_at: string; app_version: string | null; installation_uid: string | null; external_user_id: string | null; properties: Record<string, unknown> | null; session_uid: string | null; sdk_version: string | null; received_at: string }>>(
    detail && tab === "events" ? "/events" : null,
    { app_id: id, page: eventPage, per_page: 15, search: eventSearch },
  );
  const [eventDetail, setEventDetail] = useState<Record<string, unknown> | null>(null);

  const errPage = useApi<Array<{ id: number; message: string; stack_trace: string | null; context: Record<string, unknown> | null; occurred_at: string; received_at: string; app_version: string | null; sdk_version: string | null; installation_uid: string | null; external_user_id: string | null; status: string; icon_url: string }>>(
    detail && tab === "errors" ? "/security/errors" : null,
    { app_id: id, per_page: 20 },
  );

  useEffect(() => {
    if (!detail) return;
    if (tab !== "integration" || aiDoc || aiLoading) return;
    void generateAi();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, detail]);

  const moduleNames = useMemo<Record<string, string>>(
    () => ({
      analytics: lang === "fa" ? "تحلیل و رویدادها" : "Analytics & Events",
      records: lang === "fa" ? "داده‌های پویا" : "Dynamic Records",
      our_apps: lang === "fa" ? "اپ‌های ما" : "Our Apps",
      ads: lang === "fa" ? "تبلیغات داخلی" : "Internal Ads",
      remote_config: lang === "fa" ? "تنظیمات از راه دور" : "Remote Config",
      branding: lang === "fa" ? "برندینگ آریون" : "ARION Branding",
      error_reports: lang === "fa" ? "گزارش خطاها" : "Error Reports",
    }),
    [lang],
  );

  if (!id) {
    return (
      <AppShell>
        <ErrorBlock message={t("apps.detail.notFound")} />
      </AppShell>
    );
  }
  if (app.loading && !detail) {
    return (
      <AppShell>
        <LoadingBlock />
      </AppShell>
    );
  }
  if (app.error && !detail) {
    return (
      <AppShell>
        <div className="mb-4"><Link href="/owner/apps/" className="btn btn-ghost btn-sm"><ArrowLeft size={14} className="rtl:rotate-180" /> {t("apps.backToApps")}</Link></div>
        <ErrorBlock message={app.error.status === 404 ? t("apps.detail.notFound") : app.error.message} onRetry={app.reload} />
      </AppShell>
    );
  }
  if (!detail) return <AppShell><LoadingBlock /></AppShell>;

  const v = detail.verification;
  const baseUrl = aiDoc?.base_url ?? `${typeof window !== "undefined" ? window.location.origin : ""}/api/v1`;
  const sdkVersion = aiDoc?.sdk_version ?? v.latest_sdk_version ?? "1.0.0";

  const generateAi = async () => {
    setAiLoading(true);
    try {
      const res = await api<AiDoc>(`/apps/${detail.app_id}/ai-instructions`, { skipAuthEvent: true });
      setAiDoc(res.data);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setAiLoading(false);
    }
  };

  const revealKey = async () => {
    if (revealedKey) {
      setRevealedKey(null);
      return;
    }
    setKeyLoading(true);
    try {
      const res = await api<{ client_api_key: string }>(`/apps/${detail.app_id}/key`);
      setRevealedKey(res.data.client_api_key);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setKeyLoading(false);
    }
  };

  const toggleStatus = async () => {
    setBusy(true);
    try {
      const next = detail.status === "active" ? "disabled" : "active";
      await api(`/apps/${detail.app_id}/status`, { method: "POST", body: { status: next } });
      toast.success(next === "active" ? t("apps.statusEnabled") : t("apps.statusDisabled"));
      app.reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const regenerateKey = async () => {
    setBusy(true);
    try {
      const res = await api<{ client_api_key: string }>(`/apps/${detail.app_id}/regenerate-key`, { method: "POST" });
      setRegenOpen(false);
      setNewKey(res.data.client_api_key);
      setRevealedKey(null);
      setAiDoc(null);
      app.reload();
      toast.success(t("apps.detail.newKeyTitle"));
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const checklist = [
    { label: t("apps.detail.checklistKey"), done: Boolean(detail.client_key_prefix), detail: detail.client_key_prefix + "…" },
    { label: t("apps.detail.checklistSdk"), done: v.sdk_connected, detail: v.last_seen_at ? formatRelative(v.last_seen_at, lang) : t("common.never") },
    { label: t("apps.detail.checklistModules"), done: v.modules_verified, detail: `${v.verified_modules.length}/${detail.modules.filter((m) => m.enabled).length}` },
    { label: t("apps.detail.checklistEvents"), done: (detail.stats.events_24h ?? 0) > 0, detail: formatNumber(detail.stats.events_24h ?? 0, lang) },
  ];

  const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
    { key: "overview", label: t("apps.detail.overview") },
    { key: "analytics", label: t("apps.detail.analytics") },
    { key: "events", label: t("apps.detail.events"), count: detail.stats.events_total },
    { key: "records", label: t("apps.detail.records"), count: detail.stats.records_total },
    { key: "config", label: t("apps.detail.config") },
    { key: "errors", label: t("apps.detail.errors"), count: detail.stats.open_errors },
    { key: "integration", label: t("apps.detail.integration") },
    { key: "danger", label: t("apps.detail.danger") },
  ];

  const statCards = [
    { label: t("apps.detail.statsEventsToday"), value: detail.stats.events_24h, tone: "text-violet-300" },
    { label: t("apps.detail.statsUsers7d"), value: detail.stats.active_users_7d, tone: "text-cyan" },
    { label: t("apps.detail.statsSessions"), value: detail.stats.sessions_total, tone: "text-ok" },
    { label: t("apps.detail.statsRecords"), value: detail.stats.records_total, tone: "text-fuchsia-300" },
  ];

  return (
    <AppShell>
      <div className="mb-4 flex items-center justify-between gap-2">
        <Link href="/owner/apps/" className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-fg">
          <ArrowLeft size={14} className="rtl:rotate-180" /> {t("apps.detail.backLink")}
        </Link>
        <span className="font-mono text-[0.66rem] text-faint" dir="ltr">{detail.app_id}</span>
      </div>

      {/* Header card */}
      <section className="panel relative mb-5 overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -end-16 -top-20 h-56 w-56 rounded-full bg-violet-600/15 blur-3xl" />
        <div className="relative flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={detail.icon_url} alt="" className="h-16 w-16 shrink-0 rounded-2xl border border-linestrong object-cover shadow-xl sm:h-[72px] sm:w-[72px]" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-fg sm:text-2xl">{detail.name}</h1>
                <StatusBadge status={detail.status === "active" ? "active" : "disabled"} dot />
                <StatusBadge status={detail.connection_status} dot />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span className="font-mono" dir="ltr">{detail.package_name}</span>
                <span>·</span>
                <span className="font-mono" dir="ltr">v{detail.current_version}</span>
                <span>·</span>
                <span>{t(`apps.category.${detail.category}` as TranslationKey)}</span>
                <span>·</span>
                <span className="font-mono" dir="ltr">{detail.app_id}</span>
                <CopyButton text={detail.app_id} label="" variant="ghost" size="sm" className="!h-6 !px-1.5" />
              </div>
              {detail.description ? <p className="mt-2 max-w-3xl text-xs leading-6 text-muted">{detail.description}</p> : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={Sparkles} onClick={() => { setTab("integration"); void generateAi(); }}>
              {t("apps.detail.aiInstructions")}
            </Button>
            <Button icon={Pencil} onClick={() => setEditOpen(true)}>{t("common.edit")}</Button>
            <Button icon={Settings2} onClick={() => setModulesOpen(true)}>{t("apps.detail.configureModules")}</Button>
            <Button variant={detail.status === "active" ? "secondary" : "primary"} loading={busy} onClick={() => void toggleStatus()}>
              {detail.status === "active" ? t("apps.disable") : t("apps.enable")}
            </Button>
          </div>
        </div>
      </section>

      <Tabs tabs={tabs} active={tab} onChange={setTab} className="mb-5" />

      {/* OVERVIEW */}
      {tab === "overview" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {statCards.map((s) => (
              <div key={s.label} className="panel px-4 py-3.5">
                <div className="text-[0.7rem] text-muted">{s.label}</div>
                <div className={cn("tnum mt-1.5 text-2xl font-bold", s.tone)}>{formatNumber(s.value ?? 0, lang)}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <Panel className="xl:col-span-7" title={t("apps.detail.verification")} description={t("apps.detail.verificationDesc")} actions={<StatusBadge status={v.sdk_connected ? "connected" : "never"} dot />}>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {checklist.map((c) => (
                  <div key={c.label} className={cn("flex items-start gap-2.5 rounded-xl border px-3.5 py-3", c.done ? "border-ok/25 bg-ok/[0.06]" : "border-line bg-white/[0.02]")}>
                    {c.done ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-ok" /> : <Circle size={17} className="mt-0.5 shrink-0 text-faint" />}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-fg">{c.label}</div>
                      <div className="mt-0.5 text-[0.68rem] text-muted">{c.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4">
                <div className="mb-2 text-[0.68rem] font-medium text-faint">{t("apps.detail.enabledModules")}</div>
                <div className="flex flex-wrap gap-1.5">
                  {detail.modules.filter((m) => m.enabled).map((m) => {
                    const verified = v.verified_modules.includes(m.key);
                    return (
                      <span key={m.key} className={cn("badge", verified ? "badge-ok" : v.sdk_connected ? "badge-warn" : "badge-muted")}>
                        {verified ? <CheckCircle2 size={11} /> : <Circle size={11} />}
                        {moduleNames[m.key] ?? m.label}
                      </span>
                    );
                  })}
                </div>
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <div className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                  <div className="text-[0.64rem] text-faint">{t("apps.detail.sdkVersionLabel")}</div>
                  <div className="mt-0.5 font-mono text-xs text-fg" dir="ltr">{v.latest_sdk_version ?? "—"}</div>
                </div>
                <div className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                  <div className="text-[0.64rem] text-faint">{t("apps.detail.appVersionLabel")}</div>
                  <div className="mt-0.5 font-mono text-xs text-fg" dir="ltr">{v.latest_app_version ?? "—"}</div>
                </div>
                <div className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                  <div className="text-[0.64rem] text-faint">{t("apps.detail.configVersion")}</div>
                  <div className="mt-0.5 font-mono text-xs text-fg" dir="ltr">v{detail.config_version}</div>
                </div>
              </div>
            </Panel>

            <Panel className="xl:col-span-5" title={t("apps.detail.sdkConnections")} description={t("apps.detail.sdkConnectionsDesc")} bodyClassName="!px-0 !pb-0">
              {detail.sdk_connections.length === 0 ? (
                <EmptyState icon={Code2} title={t("apps.detail.noConnections")} description={t("apps.detail.integrationDesc")} />
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t("apps.detail.device")}</th>
                        <th>{t("apps.detail.sdkVersionLabel")}</th>
                        <th>{t("apps.detail.lastSeen")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.sdk_connections.map((c) => (
                        <tr key={c.installation_uid}>
                          <td>
                            <div className="font-medium text-fg">{c.device_model || c.platform || "Android"}</div>
                            <div className="mt-0.5 font-mono text-[0.64rem] text-faint" dir="ltr">{c.installation_uid.slice(0, 14)}…</div>
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {c.modules.slice(0, 4).map((m) => (
                                <span key={m} className="rounded bg-white/5 px-1 py-0.5 text-[0.58rem] text-muted">{moduleNames[m] ?? m}</span>
                              ))}
                              {c.modules.length > 4 ? <span className="text-[0.58rem] text-faint">+{c.modules.length - 4}</span> : null}
                            </div>
                          </td>
                          <td className="font-mono text-[0.7rem]" dir="ltr">v{c.sdk_version ?? "—"}<div className="text-faint">app v{c.app_version ?? "—"}</div></td>
                          <td className="whitespace-nowrap text-[0.7rem] text-muted">{formatRelative(c.last_seen_at, lang)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Panel title={t("apps.detail.recentEvents")} actions={<Link href="/owner/analytics/" className="text-[0.7rem] font-medium text-accent hover:underline">{t("apps.detail.analyticsLink")}</Link>} bodyClassName="!px-0 !pb-2">
              {detail.recent_events.length === 0 ? (
                <EmptyState icon={BarChart3} title={t("apps.detail.noEvents")} />
              ) : (
                <div className="divide-y divide-line/60">
                  {detail.recent_events.map((e) => (
                    <div key={e.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-accent/15 px-1.5 py-0.5 font-mono text-[0.68rem] text-violet-200" dir="ltr">{e.name}</span>
                          <span className="font-mono text-[0.64rem] text-faint" dir="ltr">{e.installation_uid?.slice(0, 12) ?? "—"}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[0.66rem] text-faint">{e.external_user_id ?? t("users.anonymous")} · v{e.app_version ?? "—"}</div>
                      </div>
                      <span className="shrink-0 text-[0.66rem] text-faint">{formatRelative(e.occurred_at, lang)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title={t("apps.detail.recentErrors")} bodyClassName="!px-0 !pb-2">
              {detail.recent_errors.length === 0 ? (
                <EmptyState icon={CheckCircle2} title={t("apps.detail.noRecordsForErrors")} />
              ) : (
                <div className="divide-y divide-line/60">
                  {detail.recent_errors.map((e) => (
                    <div key={e.id} className="flex items-start justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-fg">{e.message}</div>
                        <div className="mt-1 text-[0.66rem] text-faint">app v{e.app_version ?? "—"} · SDK v{e.sdk_version ?? "—"}</div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <StatusBadge status={e.status} />
                        <span className="text-[0.62rem] text-faint">{formatRelative(e.occurred_at, lang)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>
      ) : null}

      {/* ANALYTICS */}
      {tab === "analytics" ? (
        <div className="space-y-4">
          {analytics.loading && !analytics.data ? (
            <LoadingBlock />
          ) : analytics.error ? (
            <ErrorBlock message={analytics.error.message} onRetry={analytics.reload} />
          ) : analytics.data ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  { l: t("analytics.activeUsers"), v: analytics.data.metrics.active_users },
                  { l: t("analytics.eventsTotal"), v: analytics.data.metrics.events_total },
                  { l: t("analytics.sessions"), v: analytics.data.metrics.sessions },
                  { l: t("analytics.newInstallations"), v: analytics.data.metrics.new_installations },
                  { l: t("analytics.appOpens"), v: analytics.data.metrics.app_opens },
                  { l: t("analytics.dauAvg"), v: analytics.data.metrics.dau_avg },
                  { l: t("analytics.mau"), v: analytics.data.metrics.mau },
                  { l: t("analytics.avgDuration"), v: analytics.data.metrics.avg_session_duration_seconds, duration: true },
                ].map((m) => (
                  <div key={m.l} className="panel px-4 py-3.5">
                    <div className="text-[0.7rem] text-muted">{m.l}</div>
                    <div className="tnum mt-1.5 text-xl font-bold text-fg">
                      {m.duration ? formatDuration(Number(m.v ?? 0), lang) : formatNumber(Number(m.v ?? 0), lang)}
                    </div>
                  </div>
                ))}
              </div>
              <Panel title={t("analytics.trend")} description={t("analytics.trendDesc")} actions={<Link href={`/owner/analytics/?app=${detail.app_id}`} className="btn btn-secondary btn-sm">{t("apps.detail.analyticsLink")}</Link>}>
                <ActivityChart
                  data={analytics.data.series}
                  series={[
                    { key: "events", label: t("overview.events"), color: "#a78bfa" },
                    { key: "active_users", label: t("overview.activeUsers"), color: "#38bdf8" },
                  ]}
                  height={260}
                />
              </Panel>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title={t("analytics.eventBreakdown")}>
                  {analytics.data.event_breakdown.length === 0 ? (
                    <EmptyState icon={BarChart3} title={t("overview.noEventsYet")} />
                  ) : (
                    <div className="space-y-2">
                      {analytics.data.event_breakdown.slice(0, 10).map((e) => (
                        <div key={e.name} className="flex items-center justify-between gap-3 text-xs">
                          <span className="font-mono text-[0.72rem] text-violet-200" dir="ltr">{e.name}</span>
                          <span className="tnum text-muted">{formatNumber(e.count, lang)} · {formatNumber(e.unique_users, lang)} {t("analytics.uniqueUsers").toLowerCase()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Panel>
                <Panel title={t("analytics.versionDistribution")}>
                  {analytics.data.version_distribution.length === 0 ? (
                    <EmptyState icon={BarChart3} title={t("common.noData")} />
                  ) : (
                    <div className="space-y-2">
                      {analytics.data.version_distribution.map((vd) => (
                        <div key={vd.version} className="flex items-center justify-between gap-3 text-xs">
                          <span className="font-mono text-[0.72rem] text-fg" dir="ltr">v{vd.version}</span>
                          <span className="tnum text-muted">{formatNumber(vd.events, lang)} {t("overview.events").toLowerCase()} · {formatNumber(vd.users, lang)} {t("overview.activeUsers").toLowerCase()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Panel>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {/* EVENTS */}
      {tab === "events" ? (
        <Panel
          title={t("apps.detail.events")}
          actions={
            <input
              className="input !h-9 w-56 text-xs"
              placeholder={t("analytics.searchEvents")}
              value={eventSearch}
              onChange={(e) => { setEventSearch(e.target.value); setEventPage(1); }}
            />
          }
          bodyClassName="!px-0 !pb-0"
        >
          {events.loading && !events.data ? (
            <LoadingBlock />
          ) : (events.data ?? []).length === 0 ? (
            <EmptyState icon={BarChart3} title={t("analytics.noEvents")} />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("analytics.eventName")}</th>
                      <th>{t("users.installationId")}</th>
                      <th>{t("users.version")}</th>
                      <th>{t("analytics.occurredAt")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(events.data ?? []).map((e) => (
                      <tr key={e.id} className="cursor-pointer" onClick={() => setEventDetail(e as unknown as Record<string, unknown>)}>
                        <td><span className="rounded-md bg-accent/15 px-1.5 py-0.5 font-mono text-[0.7rem] text-violet-200" dir="ltr">{e.name}</span></td>
                        <td>
                          <div className="font-mono text-[0.68rem] text-fg" dir="ltr">{e.installation_uid?.slice(0, 16) ?? "—"}</div>
                          <div className="text-[0.64rem] text-faint">{e.external_user_id ?? t("users.anonymous")}</div>
                        </td>
                        <td className="font-mono text-[0.7rem]" dir="ltr">v{e.app_version ?? "—"}</td>
                        <td className="whitespace-nowrap text-[0.7rem] text-muted">{formatDateTime(e.occurred_at, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-xs text-muted">
                <span className="tnum">{formatNumber(events.meta?.total ?? 0, lang)} {t("common.results")}</span>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="ghost" disabled={eventPage <= 1} onClick={() => setEventPage((p) => p - 1)}>{t("common.previous")}</Button>
                  <span className="tnum px-2 py-1 text-fg">{eventPage} / {Math.max(1, events.meta?.total_pages ?? 1)}</span>
                  <Button size="sm" variant="ghost" disabled={eventPage >= (events.meta?.total_pages ?? 1)} onClick={() => setEventPage((p) => p + 1)}>{t("common.next")}</Button>
                </div>
              </div>
            </>
          )}
        </Panel>
      ) : null}

      {/* RECORDS */}
      {tab === "records" ? (
        <Panel
          title={t("apps.detail.recordsSchemas")}
          actions={<Link href={`/owner/dynamic-data/?tab=schemas&app=${detail.app_id}`} className="btn btn-primary btn-sm"><Plus size={14} /> {t("dynamic.newSchema")}</Link>}
          bodyClassName="!px-0 !pb-0"
        >
          {detail.schemas.length === 0 ? (
            <EmptyState icon={FileText} title={t("apps.detail.noSchemas")} description={t("dynamic.noSchemasDesc")} action={<Link href={`/owner/dynamic-data/?tab=schemas&app=${detail.app_id}`} className="btn btn-primary btn-sm"><Plus size={14} /> {t("dynamic.newSchema")}</Link>} />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("dynamic.schema")}</th>
                    <th>{t("common.version")}</th>
                    <th>{t("dynamic.retention")}</th>
                    <th>{t("dynamic.records")}</th>
                    <th>{t("common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.schemas.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="font-mono text-xs text-fg" dir="ltr">{s.name}</div>
                        <div className="mt-0.5 max-w-xs truncate text-[0.66rem] text-faint">{s.description || "—"}</div>
                      </td>
                      <td className="tnum text-muted">v{s.version}</td>
                      <td className="text-[0.7rem] text-muted">{s.retention_days !== null ? `${s.retention_days} ${t("common.days")}` : t("dynamic.retentionDefault")}</td>
                      <td className="tnum font-semibold text-fg">{formatNumber(s.records_count, lang)}</td>
                      <td>
                        <Link href={`/owner/dynamic-data/?tab=explorer&app=${detail.app_id}&schema=${s.id}`} className="btn btn-secondary btn-sm">{t("apps.detail.openData")}</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      ) : null}

      {/* CONFIG */}
      {tab === "config" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title={t("apps.detail.config")} actions={<Link href={`/owner/remote-config/?app=${detail.app_id}`} className="btn btn-primary btn-sm">{t("apps.detail.openConfig")}</Link>}>
            <dl className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
                <dt className="text-muted">{t("apps.detail.configVersion")}</dt>
                <dd className="font-mono text-fg" dir="ltr">v{detail.config.version}</dd>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
                <dt className="text-muted">{t("apps.detail.maintenance")}</dt>
                <dd><Badge tone={detail.config.maintenance_mode ? "warn" : "ok"}>{detail.config.maintenance_mode ? t("common.enabled") : t("common.disabled")}</Badge></dd>
              </div>
              <div className="rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
                <dt className="mb-1.5 text-muted">{t("apps.detail.branding")}</dt>
                {detail.config.branding ? (
                  <dd className="flex flex-wrap gap-1.5">
                    {Object.entries(detail.config.branding).map(([k, val]) => (
                      <span key={k} className="rounded-md border border-line bg-white/[0.03] px-1.5 py-0.5 font-mono text-[0.66rem] text-muted" dir="ltr">{k}: {String(val)}</span>
                    ))}
                  </dd>
                ) : <dd className="text-faint">—</dd>}
              </div>
              <div className="rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
                <dt className="mb-2 text-muted">{t("apps.detail.adRouting")}</dt>
                {detail.config.ad_placements ? (
                  <dd className="space-y-1.5">
                    {Object.entries(detail.config.ad_placements).map(([k, val]) => (
                      <div key={k} className="flex items-center justify-between gap-2" dir="ltr">
                        <code className="code">{k}</code>
                        <Badge tone={val === "arion" ? "purple" : val === "tapsell" ? "info" : "muted"}>{val}</Badge>
                      </div>
                    ))}
                  </dd>
                ) : <dd className="text-faint">—</dd>}
              </div>
            </dl>
          </Panel>
          <Panel title={t("apps.detail.integration")} description={t("apps.detail.integrationDesc")}>
            <div className="space-y-3">
              <div className="rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
                <div className="text-[0.66rem] text-faint">{t("apps.detail.baseUrl")}</div>
                <div className="mt-1 break-all font-mono text-xs text-fg" dir="ltr">{typeof window !== "undefined" ? window.location.origin : ""}/api/v1</div>
              </div>
              <div className="rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
                <div className="text-[0.66rem] text-faint">{t("apps.detail.enabledModules")}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {detail.modules.filter((m) => m.enabled).map((m) => <Badge key={m.key} tone="purple">{moduleNames[m.key] ?? m.label}</Badge>)}
                </div>
              </div>
              <Button variant="primary" icon={Sparkles} onClick={() => { setTab("integration"); void generateAi(); }}>{t("apps.detail.generateAi")}</Button>
            </div>
          </Panel>
        </div>
      ) : null}

      {/* ERRORS */}
      {tab === "errors" ? (
        <Panel title={t("apps.detail.recentErrors")} actions={<Link href={`/owner/security/?tab=errors&app=${detail.app_id}`} className="btn btn-secondary btn-sm">{t("security.tabErrors")}</Link>} bodyClassName="!px-0 !pb-0">
          {errPage.loading && !errPage.data ? (
            <LoadingBlock />
          ) : (errPage.data ?? []).length === 0 ? (
            <EmptyState icon={CheckCircle2} title={t("apps.detail.noErrors")} />
          ) : (
            <div className="divide-y divide-line/60">
              {(errPage.data ?? []).map((e) => (
                <div key={e.id} className="px-5 py-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-fg">{e.message}</div>
                      <div className="mt-1 text-[0.66rem] text-faint">{formatDateTime(e.occurred_at, lang)} · app v{e.app_version ?? "—"} · SDK v{e.sdk_version ?? "—"}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={e.status} />
                      {e.status !== "resolved" ? (
                        <Button size="sm" variant="secondary" onClick={async () => { try { await api(`/security/errors/${e.id}`, { method: "PATCH", body: { status: "resolved" } }); errPage.reload(); app.reload(); } catch (err) { toast.error(errMsg(err)); } }}>{t("security.resolve")}</Button>
                      ) : null}
                    </div>
                  </div>
                  {e.stack_trace ? <pre className="pre-block mt-2.5 max-h-40 overflow-auto text-[0.68rem]" dir="ltr">{e.stack_trace}</pre> : null}
                </div>
              ))}
            </div>
          )}
        </Panel>
      ) : null}

      {/* INTEGRATION */}
      {tab === "integration" ? (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-12">
            <Panel className="lg:col-span-5" title={t("apps.detail.apiKey")} description={t("apisdk.keyDesc")}>
              <div className="flex items-center gap-2 rounded-xl border border-linestrong bg-input px-3 py-2.5">
                <KeyRound size={15} className="shrink-0 text-accent" />
                <code className="scroll-thin flex-1 overflow-x-auto whitespace-nowrap font-mono text-[0.72rem] text-fg" dir="ltr">
                  {revealedKey ?? detail.client_key_prefix + "••••••••••••••••••••••••••••"}
                </code>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="secondary" icon={KeyRound} loading={keyLoading} onClick={() => void revealKey()}>
                  {revealedKey ? t("apps.detail.hideKey") : t("apps.detail.revealKey")}
                </Button>
                {revealedKey ? <CopyButton text={revealedKey} label={t("apisdk.copyKey")} variant="primary" /> : null}
                <Button variant="danger-soft" icon={RefreshCw} onClick={() => setRegenOpen(true)}>{t("apps.detail.regenerateKey")}</Button>
              </div>
              <div className="mt-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white/[0.02] px-3.5 py-2.5">
                  <span className="text-muted">{t("apps.detail.baseUrl")}</span>
                  <span className="flex min-w-0 items-center gap-1.5">
                    <code className="truncate font-mono text-[0.68rem] text-fg" dir="ltr">{baseUrl}</code>
                    <CopyButton text={baseUrl} label="" variant="ghost" size="sm" className="!h-6 !px-1.5" />
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-line bg-white/[0.02] px-3.5 py-2.5">
                  <span className="text-muted">{t("apps.detail.sdkVersion")}</span>
                  <code className="font-mono text-[0.7rem] text-fg" dir="ltr">{sdkVersion}</code>
                </div>
                <div className="rounded-xl border border-line bg-white/[0.02] px-3.5 py-2.5">
                  <div className="text-muted">{t("apps.detail.enabledModules")}</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {detail.modules.filter((m) => m.enabled).map((m) => (
                      <Badge key={m.key} tone={v.verified_modules.includes(m.key) ? "ok" : "muted"}>{moduleNames[m.key] ?? m.label}</Badge>
                    ))}
                  </div>
                </div>
              </div>
            </Panel>

            <Panel className="lg:col-span-7" title={t("apps.detail.verification")} description={t("apps.detail.verificationDesc")}>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {checklist.map((c) => (
                  <div key={c.label} className={cn("flex items-start gap-2.5 rounded-xl border px-3.5 py-3", c.done ? "border-ok/25 bg-ok/[0.06]" : "border-line bg-white/[0.02]")}>
                    {c.done ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-ok" /> : <Circle size={17} className="mt-0.5 shrink-0 text-faint" />}
                    <div>
                      <div className="text-xs font-medium text-fg">{c.label}</div>
                      <div className="mt-0.5 text-[0.68rem] text-muted">{c.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 text-[0.66rem] font-medium text-faint">{t("apps.detail.verified")} ({v.verified_modules.length})</div>
                  <div className="flex flex-wrap gap-1.5">
                    {v.verified_modules.length === 0 ? <span className="text-[0.68rem] text-faint">—</span> : v.verified_modules.map((m) => <Badge key={m} tone="ok">{moduleNames[m] ?? m}</Badge>)}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 text-[0.66rem] font-medium text-faint">{t("apps.detail.pending")} ({v.pending_modules.length})</div>
                  <div className="flex flex-wrap gap-1.5">
                    {v.pending_modules.length === 0 ? <span className="text-[0.68rem] text-faint">—</span> : v.pending_modules.map((m) => <Badge key={m} tone="warn">{moduleNames[m] ?? m}</Badge>)}
                  </div>
                </div>
              </div>
              {detail.sdk_connections.length > 0 ? (
                <div className="mt-4 rounded-xl border border-line bg-white/[0.02] px-3.5 py-2.5 text-[0.7rem] text-muted">
                  {t("apps.detail.lastSeen")}: {formatDateTime(v.last_seen_at, lang)} · {detail.sdk_connections[0].device_model ?? "Android"} (SDK v{detail.sdk_connections[0].sdk_version ?? "—"})
                </div>
              ) : null}
            </Panel>
          </div>

          <Panel
            title={t("apps.detail.aiInstructions")}
            description={t("apps.detail.integrationDesc")}
            actions={
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" size="sm" icon={Sparkles} loading={aiLoading} onClick={() => void generateAi()}>{t("apps.detail.generateAi")}</Button>
                {aiDoc ? <CopyButton text={aiDoc.markdown} label={t("apps.detail.copyInstructions")} size="sm" /> : null}
                {aiDoc ? (
                  <Button size="sm" variant="secondary" icon={Download} onClick={() => void downloadFile(`/apps/${detail.app_id}/ai-instructions`, `ARION-INTEGRATION-${detail.app_id}.md`, { format: "markdown", download: 1 }).catch((err) => toast.error(errMsg(err)))}>
                    {t("apps.detail.downloadInstructions")}
                  </Button>
                ) : null}
              </div>
            }
          >
            {aiLoading && !aiDoc ? (
              <LoadingBlock label={t("apisdk.generating")} />
            ) : aiDoc ? (
              <div dir="ltr" className="scroll-thin max-h-[620px] overflow-y-auto rounded-xl border border-line bg-black/15 p-4 sm:p-5 text-start">
                <div className="prose-arion">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiDoc.markdown}</ReactMarkdown>
                </div>
              </div>
            ) : (
              <EmptyState icon={Sparkles} title={t("apps.detail.aiInstructions")} description={t("apps.detail.integrationDesc")} action={<Button variant="primary" icon={Sparkles} loading={aiLoading} onClick={() => void generateAi()}>{t("apps.detail.generateAi")}</Button>} />
            )}
          </Panel>
        </div>
      ) : null}

      {/* DANGER */}
      {tab === "danger" ? <DangerZone detail={detail} onDeleted={() => router.push("/owner/apps/")} onReload={app.reload} /> : null}

      {/* Modals */}
      <EditAppModal open={editOpen} onClose={() => setEditOpen(false)} detail={detail} onSaved={() => { setEditOpen(false); app.reload(); }} />

      <ModulesModal open={modulesOpen} onClose={() => setModulesOpen(false)} detail={detail} moduleNames={moduleNames} onSaved={() => { setModulesOpen(false); setAiDoc(null); app.reload(); }} />

      <ConfirmDialog
        open={regenOpen}
        onClose={() => setRegenOpen(false)}
        onConfirm={() => void regenerateKey()}
        title={t("apps.detail.regenerateTitle")}
        description={
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn/10 px-3.5 py-3 text-warn">
              <ShieldAlert size={18} className="mt-0.5 shrink-0" />
              <span>{t("apps.detail.regenerateWarning")}</span>
            </div>
            <p className="text-xs text-faint">{detail.package_name}</p>
          </div>
        }
        confirmLabel={t("apps.detail.regenerateConfirm")}
        danger
        loading={busy}
      />

      <Modal
        open={newKey !== null}
        onClose={() => setNewKey(null)}
        title={t("apps.detail.newKeyTitle")}
        subtitle={t("apps.detail.newKeyNote")}
        footer={<Button variant="primary" onClick={() => setNewKey(null)}>{t("common.close")}</Button>}
      >
        {newKey ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-ok/30 bg-ok/10 p-3">
              <code className="block break-all font-mono text-xs text-fg" dir="ltr">{newKey}</code>
            </div>
            <CopyButton text={newKey} label={t("apisdk.copyKey")} variant="primary" />
          </div>
        ) : null}
      </Modal>

      <Modal open={eventDetail !== null} onClose={() => setEventDetail(null)} title={t("analytics.eventDetails")} size="lg" footer={<Button onClick={() => setEventDetail(null)}>{t("common.close")}</Button>}>
        {eventDetail ? (
          <div className="space-y-3 text-xs">
            <div className="grid gap-2 sm:grid-cols-2">
              {([
                ["Event", String(eventDetail.name ?? "")],
                [t("analytics.installation"), String(eventDetail.installation_uid ?? "—")],
                [t("users.externalUser"), String(eventDetail.external_user_id ?? "—")],
                [t("users.sessionUid"), String(eventDetail.session_uid ?? "—")],
                [t("analytics.occurredAt"), formatDateTime(String(eventDetail.occurred_at ?? ""), lang)],
                [t("analytics.receivedAt"), formatDateTime(String(eventDetail.received_at ?? ""), lang)],
                [t("common.version"), `app v${String(eventDetail.app_version ?? "—")} · SDK v${String(eventDetail.sdk_version ?? "—")}`],
                [t("users.platform"), String(eventDetail.platform ?? "—")],
              ] as Array<[string, string]>).map(([k, val]) => (
                <div key={String(k)} className="rounded-lg border border-line bg-white/[0.02] px-3 py-2">
                  <div className="text-[0.64rem] text-faint">{k}</div>
                  <div className="mt-0.5 break-all font-mono text-[0.7rem] text-fg" dir="ltr">{String(val)}</div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-1.5 text-[0.68rem] font-medium text-faint">{t("analytics.properties")}</div>
              <JsonBlock value={eventDetail.properties ?? {}} />
            </div>
          </div>
        ) : null}
      </Modal>
    </AppShell>
  );
}

// Edit modal
function EditAppModal({ open, onClose, detail, onSaved }: { open: boolean; onClose: () => void; detail: AppDetail; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [form, setForm] = useState({
    name: detail.name,
    package_name: detail.package_name,
    description: detail.description ?? "",
    category: detail.category,
    current_version: detail.current_version,
    myket_url: detail.myket_url ?? "",
    bazaar_url: detail.bazaar_url ?? "",
    website_url: detail.website_url ?? "",
  });
  const [icon, setIcon] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (open) {
      setForm({
        name: detail.name,
        package_name: detail.package_name,
        description: detail.description ?? "",
        category: detail.category,
        current_version: detail.current_version,
        myket_url: detail.myket_url ?? "",
        bazaar_url: detail.bazaar_url ?? "",
        website_url: detail.website_url ?? "",
      });
      setIcon(null);
      setErrors({});
    }
  }, [open, detail]);

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    const errs: Record<string, string[]> = {};
    if (form.name.trim().length < 2) errs.name = [t("apps.required")];
    if (!PACKAGE_RE.test(form.package_name.trim())) errs.package_name = [t("apps.packageInvalid")];
    for (const k of ["myket_url", "bazaar_url", "website_url"] as const) {
      if (form[k].trim() && !/^https?:\/\/.+/i.test(form[k].trim())) errs[k] = ["Must be a valid http(s) URL."];
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        package_name: form.package_name.trim().toLowerCase(),
        description: form.description.trim(),
        category: form.category,
        current_version: form.current_version.trim(),
        myket_url: form.myket_url.trim() || null,
        bazaar_url: form.bazaar_url.trim() || null,
        website_url: form.website_url.trim() || null,
      };
      if (icon) body.icon = icon;
      await api(`/apps/${detail.app_id}`, { method: "PATCH", body });
      toast.success(t("apps.appUpdated"));
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("apps.editTitle")}
      subtitle={detail.app_id}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>{t("common.saveChanges")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("apps.appName")} required error={errors.name}>
            <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label={t("apps.packageName")} required error={errors.package_name}>
            <input className="input font-mono text-xs" dir="ltr" value={form.package_name} onChange={(e) => set("package_name", e.target.value)} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("apps.category")}>
            <select className="select" value={form.category} onChange={(e) => set("category", e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`apps.category.${c}` as TranslationKey)}</option>)}
            </select>
          </Field>
          <Field label={t("apps.currentVersion")}>
            <input className="input font-mono text-xs" dir="ltr" value={form.current_version} onChange={(e) => set("current_version", e.target.value)} />
          </Field>
        </div>
        <Field label={t("apps.description")}>
          <textarea className="textarea" rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t("apps.myketUrl")} error={errors.myket_url}>
            <input className="input text-xs" dir="ltr" value={form.myket_url} onChange={(e) => set("myket_url", e.target.value)} />
          </Field>
          <Field label={t("apps.bazaarUrl")} error={errors.bazaar_url}>
            <input className="input text-xs" dir="ltr" value={form.bazaar_url} onChange={(e) => set("bazaar_url", e.target.value)} />
          </Field>
          <Field label={t("apps.websiteUrl")} error={errors.website_url}>
            <input className="input text-xs" dir="ltr" value={form.website_url} onChange={(e) => set("website_url", e.target.value)} />
          </Field>
        </div>
        <Field label={t("apps.icon")} hint={t("apps.editIconHint")}>
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={icon ?? detail.icon_url} alt="" className="h-14 w-14 rounded-xl border border-line object-cover" />
            <label className="btn btn-secondary btn-sm cursor-pointer">
              <ImagePlus size={14} /> {t("apps.chooseImage")}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try { setIcon(await readFileAsDataUrl(file, 512)); } catch (err) { toast.error((err as Error).message); }
                }}
              />
            </label>
            {icon ? <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setIcon(null)}>{t("apps.removeImage")}</Button> : null}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

// Modules modal
function ModulesModal({ open, onClose, detail, moduleNames, onSaved }: { open: boolean; onClose: () => void; detail: AppDetail; moduleNames: Record<string, string>; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [state, setState] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setState(Object.fromEntries(detail.modules.map((m) => [m.key, m.enabled])));
  }, [open, detail]);

  const save = async () => {
    setSaving(true);
    try {
      await api(`/apps/${detail.app_id}/modules`, { method: "PUT", body: { modules: state } });
      toast.success(t("apps.detail.modulesSaved"));
      onSaved();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const reported = detail.verification.reported_modules;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("apps.detail.configureModules")}
      subtitle={t("apps.modulesHint")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>{t("common.saveChanges")}</Button>
        </>
      }
    >
      <div className="space-y-2.5">
        {detail.modules.map((m) => (
          <div key={m.key} className={cn("rounded-xl border p-3.5", state[m.key] ? "border-accent/35 bg-accent/[0.06]" : "border-line bg-white/[0.02]")}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1">
                <Toggle
                  checked={Boolean(state[m.key])}
                  onChange={(next) => setState((s) => ({ ...s, [m.key]: next }))}
                  label={moduleNames[m.key] ?? m.label}
                  description={m.description}
                />
              </div>
              {detail.verification.sdk_connected ? (
                <Badge tone={reported.includes(m.key) ? "ok" : "muted"}>{reported.includes(m.key) ? t("apps.detail.verified") : t("apps.detail.pending")}</Badge>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

// Danger zone (purge + delete)
function DangerZone({ detail, onDeleted, onReload }: { detail: AppDetail; onDeleted: () => void; onReload: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [purgeScopes, setPurgeScopes] = useState<string[]>([]);
  const [purgeConfirm, setPurgeConfirm] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [purging, setPurging] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const scopeDefs = [
    { key: "events", label: t("apps.detail.purgeEvents") },
    { key: "sessions", label: t("apps.detail.purgeSessions") },
    { key: "users", label: t("apps.detail.purgeUsers") },
    { key: "records", label: t("apps.detail.purgeRecords") },
    { key: "errors", label: t("apps.detail.purgeErrors") },
    { key: "ads", label: t("apps.detail.purgeAds") },
    { key: "all_data", label: t("apps.detail.purgeAll") },
  ];

  const toggleScope = (key: string) => {
    setPurgeScopes((prev) => {
      if (key === "all_data") return prev.includes("all_data") ? [] : ["all_data"];
      const without = prev.filter((s) => s !== "all_data");
      return without.includes(key) ? without.filter((s) => s !== key) : [...without, key];
    });
  };

  const resetTestData = async () => {
    setResetting(true);
    try {
      const res = await api<{ deleted: Record<string, number> }>(`/apps/${detail.app_id}/purge`, {
        method: "POST",
        body: { scopes: ["test_data"], confirm: detail.package_name },
      });
      const count = Object.entries(res.data.deleted)
        .filter(([key]) => key !== "test_data")
        .reduce((sum, [, value]) => sum + Number(value || 0), 0);
      toast.success(t("apps.detail.resetTestSuccess", { app: detail.name, count }));
      setResetOpen(false);
      onReload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setResetting(false);
    }
  };

  const purge = async () => {
    if (purgeScopes.length === 0 || purgeConfirm !== detail.package_name) {
      toast.error(t("apps.detail.purgeConfirmLabel", { package: detail.package_name }));
      return;
    }
    setPurging(true);
    try {
      const res = await api<{ deleted: Record<string, number> }>(`/apps/${detail.app_id}/purge`, { method: "POST", body: { scopes: purgeScopes, confirm: purgeConfirm } });
      const counts = Object.entries(res.data.deleted).filter(([, v]) => v > 0).map(([k, v]) => `${k}: ${v}`).join(", ") || "0";
      toast.success(t("apps.detail.purgeSuccess", { counts }));
      setPurgeScopes([]);
      setPurgeConfirm("");
      onReload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setPurging(false);
    }
  };

  const remove = async () => {
    if (deleteConfirm !== detail.package_name) {
      toast.error(t("apps.detail.deleteConfirmLabel", { package: detail.package_name }));
      return;
    }
    setDeleting(true);
    try {
      await api(`/apps/${detail.app_id}`, { method: "DELETE", body: { confirm: deleteConfirm } });
      toast.success(t("apps.detail.deleteSuccess"));
      onDeleted();
    } catch (err) {
      toast.error(errMsg(err));
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Panel title={t("apps.detail.dangerTitle")} description={t("apps.detail.dangerDesc")}>
        <div className="mb-4 rounded-2xl border border-accent/30 bg-accent/[0.06] p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent"><RotateCcw size={17} /></span>
              <div>
                <h3 className="text-sm font-semibold text-fg">{t("apps.detail.resetTestTitle")}</h3>
                <p className="mt-1 max-w-2xl text-xs leading-6 text-muted">{t("apps.detail.resetTestDesc")}</p>
              </div>
            </div>
            <Button variant="danger-soft" icon={RotateCcw} onClick={() => setResetOpen(true)} className="shrink-0">
              {t("apps.detail.resetTestButton")}
            </Button>
          </div>
        </div>

        <div className="rounded-2xl border border-warn/30 bg-warn/[0.05] p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-warn/30 bg-warn/10 text-warn"><AlertTriangle size={17} /></span>
            <div>
              <h3 className="text-sm font-semibold text-fg">{t("apps.detail.purgeTitle")}</h3>
              <p className="mt-1 max-w-2xl text-xs leading-6 text-muted">{t("apps.detail.purgeDesc")}</p>
            </div>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {scopeDefs.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => toggleScope(s.key)}
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start text-xs transition",
                  purgeScopes.includes(s.key) ? "border-warn/45 bg-warn/10 text-fg" : "border-line bg-white/[0.02] text-muted hover:border-linestrong",
                )}
              >
                <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border", purgeScopes.includes(s.key) ? "border-warn bg-warn text-black" : "border-linestrong")}>
                  {purgeScopes.includes(s.key) ? <CheckCircle2 size={12} /> : null}
                </span>
                {s.label}
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <Field className="flex-1" label={t("apps.detail.purgeConfirmLabel", { package: detail.package_name })}>
              <input className="input font-mono text-xs" dir="ltr" value={purgeConfirm} onChange={(e) => setPurgeConfirm(e.target.value)} placeholder={detail.package_name} />
            </Field>
            <Button variant="danger" icon={Trash2} loading={purging} disabled={purgeScopes.length === 0 || purgeConfirm !== detail.package_name} onClick={() => void purge()}>
              {t("apps.detail.purgeButton")}
            </Button>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-bad/30 bg-bad/[0.05] p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-bad/30 bg-bad/10 text-bad"><XCircle size={17} /></span>
            <div>
              <h3 className="text-sm font-semibold text-fg">{t("apps.detail.deleteTitle")}</h3>
              <p className="mt-1 max-w-2xl text-xs leading-6 text-muted">{t("apps.detail.deleteDesc")}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <Field className="flex-1" label={t("apps.detail.deleteConfirmLabel", { package: detail.package_name })}>
              <input className="input font-mono text-xs" dir="ltr" value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} placeholder={detail.package_name} />
            </Field>
            <Button variant="danger" icon={Trash2} loading={deleting} disabled={deleteConfirm !== detail.package_name} onClick={() => void remove()}>
              {t("apps.detail.deleteButton")}
            </Button>
          </div>
        </div>
      </Panel>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => { if (!resetting) setResetOpen(false); }}
        onConfirm={resetTestData}
        loading={resetting}
        danger
        title={t("apps.detail.resetTestConfirmTitle", { app: detail.name })}
        description={t("apps.detail.resetTestConfirmDesc")}
        confirmLabel={t("apps.detail.resetTestButton")}
      />
    </div>
  );
}

export default function AppDetailPage() {
  return (
    <Suspense fallback={<AppShell><LoadingBlock /></AppShell>}>
      <AppDetailContent />
    </Suspense>
  );
}
