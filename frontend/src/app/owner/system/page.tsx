"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, ChevronDown, Database, HardDrive, RefreshCw, Server, ShieldCheck } from "lucide-react";
import { cn, formatBytes, formatDateTime, formatDecimal, formatNumber, formatRelative } from "@/lib/utils";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/i18n/I18nProvider";
import type { TranslationKey } from "@/i18n/translations";
import type { HealthComponent } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { ActivityChart } from "@/components/charts";
import { Badge, Button, ErrorBlock, JsonBlock, LoadingBlock, PageHeader, Panel, StatusBadge } from "@/components/ui";

interface HealthDetails {
  status: string;
  status_label: string;
  checked_at: string;
  components: HealthComponent[];
  recent_api_errors: Array<{ id: number; request_id: string; method: string; path: string; status_code: number; duration_ms: number; error_code: string | null; created_at: string; app_id: string | null; app_name: string | null }>;
  request_series: Array<{ date: string; requests: number; errors: number; avg_latency_ms: number }>;
  last_backup: { id: number; filename: string; size_bytes: number; status: string; trigger_type: string; created_at: string } | null;
  jobs: Array<{ name: string; label: string; last_run_at: string | null; last_status: string; last_message: string | null; duration_ms: number | null }>;
}

const compIcons: Record<string, typeof Server> = {
  backend: Server,
  database: Database,
  api: Activity,
  ingestion: Activity,
  sdk: ShieldCheck,
  storage: HardDrive,
  jobs: RefreshCw,
};

function num(metrics: Record<string, unknown> | undefined, key: string): number {
  const v = metrics?.[key];
  return typeof v === "number" ? v : Number(v ?? 0);
}

export default function SystemPage() {
  const { t, lang } = useI18n();
  const health = useApi<HealthDetails>("/system/health");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const data = health.data;

  if (health.loading && !data) {
    return <AppShell><LoadingBlock /></AppShell>;
  }
  if ((health.error && !data) || !data) {
    return (
      <AppShell>
        <PageHeader title={t("system.title")} subtitle={t("system.subtitle")} />
        <ErrorBlock message={health.error?.message ?? t("error.loadFailed")} onRetry={health.reload} />
      </AppShell>
    );
  }

  const apiComp = data.components.find((c) => c.key === "api");
  const storageComp = data.components.find((c) => c.key === "storage");
  const sdkComp = data.components.find((c) => c.key === "sdk");
  const breakdown = (apiComp?.metrics?.status_breakdown_24h ?? {}) as Record<string, number>;
  const totalStatus = Object.values(breakdown).reduce((a, b) => a + Number(b), 0) || 1;
  const sdkVersions = (sdkComp?.metrics?.sdk_versions ?? []) as Array<{ version: string; connections: number }>;

  return (
    <AppShell>
      <PageHeader
        title={t("system.title")}
        subtitle={t("system.subtitle")}
        actions={
          <>
            <Link href="/owner/security/?tab=api-logs" className="btn btn-secondary btn-sm"><ShieldCheck size={14} /> {t("system.viewSecurity")}</Link>
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={health.reload}>{t("system.refresh")}</Button>
          </>
        }
      />

      {/* Overall banner */}
      <section
        className={cn(
          "panel relative mb-5 overflow-hidden p-5 sm:p-6",
          data.status === "operational" ? "border-ok/25" : data.status === "warning" ? "border-warn/25" : "border-bad/30",
        )}
      >
        <div className={cn("pointer-events-none absolute -end-16 -top-20 h-56 w-56 rounded-full blur-3xl", data.status === "operational" ? "bg-emerald-500/20" : data.status === "warning" ? "bg-amber-500/20" : "bg-rose-500/20")} />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <div
              className={cn(
                "flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border",
                data.status === "operational" ? "border-ok/30 bg-ok/12 text-ok" : data.status === "warning" ? "border-warn/30 bg-warn/12 text-warn" : "border-bad/30 bg-bad/12 text-bad",
              )}
            >
              <ShieldCheck size={26} />
            </div>
            <div>
              <div className="text-[0.66rem] font-semibold uppercase tracking-[0.18em] text-faint">{t("system.overallStatus")}</div>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-bold tracking-tight text-fg">{t(`status.${data.status}` as never)}</h2>
                <StatusBadge status={data.status} dot />
              </div>
              <p className="mt-2 max-w-2xl text-xs leading-6 text-muted">
                {data.status === "operational" ? t("system.operationalSummary") : data.status === "warning" ? t("system.warningSummary") : t("system.errorSummary")}
              </p>
              <p className="mt-1.5 text-[0.66rem] text-faint">{t("system.checkedAt")}: {formatDateTime(data.checked_at, lang)} · {t("system.note")}</p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center md:w-72">
            <div className="rounded-xl border border-line bg-white/[0.02] px-2 py-2.5">
              <div className="tnum text-lg font-bold text-fg">{formatNumber(num(apiComp?.metrics, "requests_24h"), lang)}</div>
              <div className="text-[0.62rem] text-faint">{t("system.requests")} · 24h</div>
            </div>
            <div className="rounded-xl border border-line bg-white/[0.02] px-2 py-2.5">
              <div className="tnum text-lg font-bold text-fg">{formatDecimal(num(apiComp?.metrics, "avg_latency_ms_24h"), lang, 0)}ms</div>
              <div className="text-[0.62rem] text-faint">{t("system.avgLatency")}</div>
            </div>
            <div className="rounded-xl border border-line bg-white/[0.02] px-2 py-2.5">
              <div className="tnum text-lg font-bold text-fg">{formatDecimal(100 - num(apiComp?.metrics, "error_rate_24h"), lang, 1)}%</div>
              <div className="text-[0.62rem] text-faint">{t("system.successRate")}</div>
            </div>
          </div>
        </div>
      </section>

      {/* Component cards */}
      <div className="mb-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.components.map((c) => {
          const Icon = compIcons[c.key] ?? Server;
          const isOpen = Boolean(expanded[c.key]);
          return (
            <div key={c.key} className="panel flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className={cn("flex h-10 w-10 items-center justify-center rounded-xl border", c.status === "operational" ? "border-ok/25 bg-ok/10 text-ok" : c.status === "warning" ? "border-warn/25 bg-warn/10 text-warn" : "border-bad/25 bg-bad/10 text-bad")}>
                    <Icon size={18} />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-fg">{t(`system.comp.${c.key}` as TranslationKey) === `system.comp.${c.key}` ? c.label : t(`system.comp.${c.key}` as TranslationKey)}</h3>
                    <div className="mt-1"><StatusBadge status={c.status} dot /></div>
                  </div>
                </div>
                {c.metrics ? (
                  <button type="button" onClick={() => setExpanded((e) => ({ ...e, [c.key]: !e[c.key] }))} className="btn btn-ghost btn-sm gap-1 text-[0.68rem]">
                    {isOpen ? t("system.hideDetails") : t("system.technicalDetails")}
                    <ChevronDown size={13} className={cn("transition", isOpen && "rotate-180")} />
                  </button>
                ) : null}
              </div>
              <p className="mt-3 text-xs leading-6 text-muted">{c.summary}</p>
              {isOpen && c.metrics ? (
                <div className="mt-3">
                  <JsonBlock value={c.metrics} className="max-h-60 overflow-y-auto text-[0.68rem]" />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Request volume + breakdown */}
      <div className="mb-5 grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-8" title={t("system.requestVolume")} description={t("system.uptimeNote")}>
          <div className="mb-2 flex flex-wrap gap-4 text-[0.7rem] text-muted">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#a78bfa]" /> {t("system.requests")}</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#f87171]" /> {t("system.errors")}</span>
          </div>
          <ActivityChart
            data={data.request_series as unknown as Array<Record<string, unknown>>}
            series={[
              { key: "requests", label: t("system.requests"), color: "#a78bfa" },
              { key: "errors", label: t("system.errors"), color: "#f87171" },
            ]}
            height={250}
          />
        </Panel>
        <Panel className="xl:col-span-4" title={t("system.statusBreakdown")}>
          <div className="space-y-3.5">
            {[
              { key: "2xx", label: "2xx", color: "#34d399" },
              { key: "3xx", label: "3xx", color: "#38bdf8" },
              { key: "4xx", label: "4xx", color: "#fbbf24" },
              { key: "5xx", label: "5xx", color: "#f87171" },
            ].map((s) => {
              const val = Number(breakdown[s.key] ?? 0);
              const pct = Math.round((val / totalStatus) * 100);
              return (
                <div key={s.key}>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-muted"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} /> {s.label}</span>
                    <span className="tnum text-fg">{formatNumber(val, lang)} <span className="text-faint">· {pct}%</span></span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/5">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: s.color }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl border border-line bg-white/[0.02] px-2 py-2.5">
              <div className="tnum text-base font-bold text-fg">{formatDecimal(num(apiComp?.metrics, "p95_latency_ms_24h"), lang, 0)}ms</div>
              <div className="text-[0.62rem] text-faint">{t("system.p95Latency")}</div>
            </div>
            <div className="rounded-xl border border-line bg-white/[0.02] px-2 py-2.5">
              <div className="tnum text-base font-bold text-fg">{formatDecimal(num(apiComp?.metrics, "max_latency_ms_24h"), lang, 0)}ms</div>
              <div className="text-[0.62rem] text-faint">{t("system.maxLatency")}</div>
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        {/* Recent API errors */}
        <Panel className="xl:col-span-7" title={t("system.recentApiErrors")} actions={<Link href="/owner/security/?tab=api-logs" className="text-[0.7rem] font-medium text-accent hover:underline">{t("system.viewApiLogs")}</Link>} bodyClassName="px-0! pb-0!">
          {data.recent_api_errors.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-muted">{t("system.noRecentErrors")}</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>{t("security.statusCode")}</th><th>{t("security.method")}</th><th>{t("security.path")}</th><th>{t("common.error")}</th><th>{t("security.when")}</th></tr></thead>
                <tbody>
                  {data.recent_api_errors.slice(0, 10).map((e) => (
                    <tr key={e.id}>
                      <td><Badge tone={e.status_code >= 500 ? "bad" : "warn"}>{e.status_code}</Badge></td>
                      <td className="font-mono text-[0.68rem]" dir="ltr">{e.method}</td>
                      <td className="max-w-[220px] truncate font-mono text-[0.68rem]" dir="ltr">{e.path}</td>
                      <td className="font-mono text-[0.66rem] text-muted" dir="ltr">{e.error_code ?? "—"}</td>
                      <td className="whitespace-nowrap text-[0.66rem] text-faint">{formatRelative(e.created_at, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {/* Jobs + backups */}
        <div className="space-y-4 xl:col-span-5">
          <Panel title={t("system.backgroundJobs")} description={t("system.runNowHint")} bodyClassName="px-0! pb-0!">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>{t("common.name")}</th><th>{t("common.status")}</th><th>{t("system.lastRun")}</th></tr></thead>
                <tbody>
                  {data.jobs.map((j) => (
                    <tr key={j.name}>
                      <td>
                        <div className="text-xs font-medium text-fg">{j.label}</div>
                        {j.last_message ? <div className="mt-0.5 max-w-[240px] truncate text-[0.64rem] text-faint" title={j.last_message}>{j.last_message}</div> : null}
                      </td>
                      <td><StatusBadge status={j.last_status === "never" ? "never" : j.last_status} /></td>
                      <td className="whitespace-nowrap text-[0.68rem] text-muted">{j.last_run_at ? formatRelative(j.last_run_at, lang) : t("system.neverRun")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title={t("system.storageDetails")}>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                [t("system.databaseSize"), formatBytes(num(storageComp?.metrics, "database_bytes"))],
                [t("system.uploadsSize"), formatBytes(num(storageComp?.metrics, "uploads_bytes"))],
                [t("system.backupsSize"), formatBytes(num(storageComp?.metrics, "backups_bytes"))],
                [t("system.diskUsed"), `${formatDecimal(num(storageComp?.metrics, "disk_used_percent"), lang, 1)}%`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                  <div className="text-[0.62rem] text-faint">{k}</div>
                  <div className="tnum mt-1 text-sm font-bold text-fg">{v}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 text-[0.68rem] text-muted">
              <span>{t("system.lastBackup")}:</span>
              <span className="truncate text-fg">{data.last_backup ? `${data.last_backup.filename} · ${formatBytes(data.last_backup.size_bytes)} · ${formatRelative(data.last_backup.created_at, lang)}` : t("system.noBackups")}</span>
            </div>
            {sdkVersions.length > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line/70 pt-3">
                <span className="text-[0.66rem] text-faint">{t("system.sdkVersions")}:</span>
                {sdkVersions.map((sv) => <Badge key={sv.version} tone="muted">{sv.version} · {sv.connections}</Badge>)}
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
