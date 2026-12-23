"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, Database, Plus, Rocket, RotateCcw, Search, Smartphone, Users, Zap } from "lucide-react";
import { cn, formatNumber, formatRelative } from "@/lib/utils";
import { useApi, useDebounced } from "@/lib/hooks";
import { useI18n } from "@/i18n/I18nProvider";
import type { Application } from "@/lib/types";
import { api } from "@/lib/api";
import { useToast } from "@/components/providers";
import { AppShell } from "@/components/shell/AppShell";
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBlock, PageHeader, StatusBadge } from "@/components/ui";

interface AppsResponse {
  items: Application[];
  summary: { total: number; active: number; disabled: number; connected: number };
}

export default function AppsPage() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [resetTarget, setResetTarget] = useState<Application | null>(null);
  const [resetting, setResetting] = useState(false);
  const debounced = useDebounced(search, 300);
  const apps = useApi<AppsResponse>("/apps", { search: debounced, status });
  const data = apps.data;
  const items = data?.items ?? [];
  const summary = data?.summary;

  const moduleNames: Record<string, string> = useMemo(
    () => ({
      analytics: lang === "fa" ? "تحلیل" : "Analytics",
      records: lang === "fa" ? "رکورد" : "Records",
      our_apps: lang === "fa" ? "اپ‌های ما" : "Our Apps",
      ads: lang === "fa" ? "تبلیغات" : "Ads",
      remote_config: lang === "fa" ? "تنظیمات" : "Config",
      branding: lang === "fa" ? "برندینگ" : "Branding",
      error_reports: lang === "fa" ? "خطاها" : "Errors",
    }),
    [lang],
  );

  const summaryCards = [
    { label: t("apps.summaryTotal"), value: summary?.total ?? 0, icon: Smartphone, tone: "text-violet-300" },
    { label: t("apps.summaryActive"), value: summary?.active ?? 0, icon: Rocket, tone: "text-ok" },
    { label: t("apps.summaryConnected"), value: summary?.connected ?? 0, icon: Zap, tone: "text-cyan" },
    { label: t("apps.summaryDisabled"), value: summary?.disabled ?? 0, icon: AlertTriangle, tone: "text-muted" },
  ];

  const resetTestData = async () => {
    if (!resetTarget) return;
    setResetting(true);
    try {
      const res = await api<{ deleted: Record<string, number> }>(`/apps/${resetTarget.app_id}/purge`, {
        method: "POST",
        body: { scopes: ["test_data"], confirm: resetTarget.package_name },
      });
      const count = Object.entries(res.data.deleted)
        .filter(([key]) => key !== "test_data")
        .reduce((sum, [, value]) => sum + Number(value || 0), 0);
      toast.success(t("apps.detail.resetTestSuccess", { app: resetTarget.name, count }));
      setResetTarget(null);
      await apps.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("error.generic"));
    } finally {
      setResetting(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        title={t("apps.title")}
        subtitle={t("apps.subtitle")}
        actions={
          <Link href="/owner/apps/new/" className="btn btn-primary">
            <Plus size={16} /> {t("apps.register")}
          </Link>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summaryCards.map((c) => (
          <div key={c.label} className="panel flex items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <div className="text-[0.7rem] text-muted">{c.label}</div>
              <div className="tnum mt-1 text-xl font-bold text-fg">{formatNumber(c.value, lang)}</div>
            </div>
            <c.icon size={19} className={c.tone} />
          </div>
        ))}
      </div>

      <div className="mb-5 flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-faint" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("apps.searchPlaceholder")} className="input ps-9!" />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="select sm:w-48">
          <option value="">{t("apps.allStatuses")}</option>
          <option value="active">{t("common.active")}</option>
          <option value="disabled">{t("common.disabled")}</option>
        </select>
      </div>

      {apps.loading && !data ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="panel h-64 p-5">
              <div className="skeleton h-12 w-12 rounded-xl" />
              <div className="skeleton mt-4 h-4 w-40" />
              <div className="skeleton mt-2 h-3 w-52" />
              <div className="skeleton mt-6 h-16 w-full" />
            </div>
          ))}
        </div>
      ) : apps.error && !data ? (
        <ErrorBlock message={apps.error.message} onRetry={apps.reload} />
      ) : items.length === 0 ? (
        <div className="panel">
          {search || status ? (
            <EmptyState icon={Search} title={t("apps.noResults")} description={t("apps.searchPlaceholder")} />
          ) : (
            <EmptyState
              icon={Smartphone}
              title={t("apps.empty")}
              description={t("apps.emptyDesc")}
              action={
                <Link href="/owner/apps/new/" className="btn btn-primary">
                  <Plus size={16} /> {t("apps.register")}
                </Link>
              }
            />
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((app) => (
            <article
              key={app.app_id}
              className="panel group relative flex flex-col gap-4 p-5 transition duration-300 hover:-translate-y-0.5 hover:border-linestrong hover:shadow-[0_24px_50px_-26px_rgba(124,58,237,0.55)]"
            >
              <Link
                href={`/owner/apps/detail/?id=${app.app_id}`}
                className="absolute inset-0 z-0 rounded-[inherit]"
                aria-label={`${t("apps.viewDetails")}: ${app.name}`}
              />
              <div className="pointer-events-none relative z-10 flex flex-1 flex-col gap-4">
              <div className="flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={app.icon_url} alt="" className="h-13 w-13 h-[52px] w-[52px] rounded-2xl border border-line object-cover shadow-lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-fg transition group-hover:text-violet-300">{app.name}</h3>
                    {app.status === "disabled" ? <Badge tone="muted">{t("common.disabled")}</Badge> : null}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[0.68rem] text-faint" dir="ltr">{app.package_name}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={app.connection_status} dot />
                    <Badge tone="muted">v{app.current_version}</Badge>
                    <Badge tone="muted">{t(`apps.category.${app.category}` as never)}</Badge>
                  </div>
                </div>
                <ArrowUpRight size={16} className="shrink-0 text-faint transition group-hover:text-accent rtl:rotate-[-90deg]" />
              </div>

              <p className="line-clamp-2 min-h-[2.5rem] text-xs leading-5 text-muted">{app.description || "—"}</p>

              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: t("apps.events7d"), value: app.summary?.events_7d ?? 0, icon: Zap },
                  { label: t("apps.users7d"), value: app.summary?.active_users_7d ?? 0, icon: Users },
                  { label: t("apps.records"), value: app.summary?.records_count ?? 0, icon: Database },
                  { label: t("apps.openErrors"), value: app.summary?.open_errors ?? 0, icon: AlertTriangle, alert: (app.summary?.open_errors ?? 0) > 0 },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl border border-line/70 bg-white/[0.02] px-2 py-2 text-center">
                    <div className={cn("tnum text-sm font-bold", s.alert ? "text-bad" : "text-fg")}>{formatNumber(s.value, lang)}</div>
                    <div className="mt-0.5 truncate text-[0.58rem] text-faint">{s.label}</div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-3">
                <div className="flex flex-wrap gap-1">
                  {(app.summary?.enabled_modules ?? []).slice(0, 4).map((m) => (
                    <span key={m} className="rounded-md border border-line bg-white/[0.03] px-1.5 py-0.5 text-[0.6rem] text-muted">
                      {moduleNames[m] ?? m}
                    </span>
                  ))}
                  {(app.summary?.enabled_modules?.length ?? 0) > 4 ? (
                    <span className="rounded-md px-1 py-0.5 text-[0.6rem] text-faint">+{(app.summary?.enabled_modules?.length ?? 0) - 4}</span>
                  ) : null}
                </div>
                <span className="shrink-0 text-[0.64rem] text-faint">
                  {app.last_connected_at ? formatRelative(app.last_connected_at, lang) : t("apps.neverConnected")}
                </span>
              </div>
              </div>
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setResetTarget(app); }}
                className="pointer-events-auto relative z-20 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-warn/30 bg-warn/10 px-3 py-2 text-[0.68rem] font-semibold text-warn transition hover:border-warn/45 hover:bg-warn/15"
              >
                <RotateCcw size={13} /> {t("apps.detail.resetTestShort")}
              </button>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={resetTarget !== null}
        onClose={() => { if (!resetting) setResetTarget(null); }}
        onConfirm={resetTestData}
        loading={resetting}
        danger
        title={resetTarget ? t("apps.detail.resetTestConfirmTitle", { app: resetTarget.name }) : t("apps.detail.resetTestTitle")}
        description={t("apps.detail.resetTestConfirmDesc")}
        confirmLabel={t("apps.detail.resetTestButton")}
      />
    </AppShell>
  );
}
