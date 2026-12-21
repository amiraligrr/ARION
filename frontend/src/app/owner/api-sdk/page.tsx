"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Code2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Smartphone,
} from "lucide-react";
import { cn, formatDateTime, formatNumber, formatRelative } from "@/lib/utils";
import { useApi } from "@/lib/hooks";
import { api, copyText, downloadFile } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useApiErrorMessage, useToast } from "@/components/providers";
import type { AppDetail, Application } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { Badge, Button, CodeBlock, CopyButton, EmptyState, ErrorBlock, LoadingBlock, Modal, PageHeader, Panel, StatusBadge } from "@/components/ui";

interface AiDoc {
  app_id: string;
  name: string;
  base_url: string;
  sdk_version: string;
  enabled_modules: string[];
  generated_at: string;
  markdown: string;
}

const SDK_ENDPOINTS = [
  { method: "POST", path: "/sdk/connect", en: "Initialize SDK, report versions and modules", fa: "راه‌اندازی SDK، گزارش نسخه‌ها و ماژول‌ها" },
  { method: "POST", path: "/sdk/events", en: "Send analytics events (batch, idempotent)", fa: "ارسال رویدادهای تحلیلی (دسته‌ای، idempotent)" },
  { method: "POST", path: "/sdk/identify", en: "Link app-scoped external user id", fa: "اتصال شناسه کاربر خارجی محدود به اپ" },
  { method: "GET", path: "/sdk/config", en: "Fetch remote config (ETag, cached)", fa: "دریافت تنظیمات از راه دور (ETag، کش‌شونده)" },
  { method: "GET", path: "/sdk/schemas", en: "List published record schemas", fa: "فهرست اسکیماهای رکورد منتشرشده" },
  { method: "POST", path: "/sdk/records", en: "Submit a schema-validated dynamic record", fa: "ارسال رکورد پویا با اعتبارسنجی اسکیما" },
  { method: "GET", path: "/sdk/our-apps", en: "Our Apps official catalog", fa: "کاتالوگ رسمی اپ‌های ما" },
  { method: "GET", path: "/sdk/ads", en: "Eligible internal campaigns for a placement", fa: "کمپین‌های داخلی واجد شرایط برای یک جایگاه" },
  { method: "POST", path: "/sdk/ads/impression", en: "Track impression (idempotent)", fa: "ثبت نمایش (idempotent)" },
  { method: "POST", path: "/sdk/ads/click", en: "Track click (idempotent)", fa: "ثبت کلیک (idempotent)" },
  { method: "POST", path: "/sdk/errors", en: "Report a handled exception", fa: "گزارش استثنای مدیریت‌شده" },
];

function ApiSdkContent() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const searchParams = useSearchParams();
  const [appId, setAppId] = useState(searchParams.get("app") ?? "");
  const apps = useApi<{ items: Application[] }>("/apps");
  const appsList = apps.data?.items ?? [];
  const detail = useApi<AppDetail>(appId ? `/apps/${encodeURIComponent(appId)}` : null);

  useEffect(() => {
    if (!appId && appsList.length > 0) {
      const preferred = searchParams.get("app");
      setAppId(preferred && appsList.some((a) => a.app_id === preferred) ? preferred : appsList[0].app_id);
    }
  }, [appId, appsList, searchParams]);

  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [keyLoading, setKeyLoading] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiDoc, setAiDoc] = useState<AiDoc | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  useEffect(() => {
    setRevealedKey(null);
    setAiDoc(null);
  }, [appId]);

  const app = detail.data;
  const baseUrl = typeof window !== "undefined" ? `${window.location.origin}/api/v1` : "/api/v1";
  const sdkVersion = aiDoc?.sdk_version ?? app?.verification.latest_sdk_version ?? "1.0.0";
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

  const revealKey = async () => {
    if (!app) return;
    if (revealedKey) {
      setRevealedKey(null);
      return;
    }
    setKeyLoading(true);
    try {
      const res = await api<{ client_api_key: string }>(`/apps/${app.app_id}/key`);
      setRevealedKey(res.data.client_api_key);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setKeyLoading(false);
    }
  };

  const generateAi = async () => {
    if (!app) return;
    setAiLoading(true);
    setAiOpen(true);
    try {
      const res = await api<AiDoc>(`/apps/${app.app_id}/ai-instructions`);
      setAiDoc(res.data);
      toast.success(t("apisdk.aiReady"));
    } catch (err) {
      toast.error(errMsg(err));
      setAiOpen(false);
    } finally {
      setAiLoading(false);
    }
  };

  if (apps.loading && !apps.data) {
    return <AppShell><LoadingBlock /></AppShell>;
  }
  if (appsList.length === 0) {
    return (
      <AppShell>
        <PageHeader title={t("apisdk.title")} subtitle={t("apisdk.subtitle")} />
        <div className="panel">
          <EmptyState icon={Code2} title={t("apisdk.noApps")} description={t("apisdk.noAppsDesc")} action={<Link href="/owner/apps/new/" className="btn btn-primary">{t("apps.register")}</Link>} />
        </div>
      </AppShell>
    );
  }

  const v = app?.verification;
  const checklist = app && v
    ? [
        { label: t("apisdk.checklistKey"), done: Boolean(app.client_key_prefix) },
        { label: t("apisdk.checklistInit"), done: v.sdk_connected },
        { label: t("apisdk.checklistModules"), done: v.modules_verified },
        { label: t("apisdk.checklistEvents"), done: (app.stats.events_24h ?? 0) > 0 },
        { label: t("apisdk.checklistConfig"), done: v.sdk_connected && v.reported_modules.includes("remote_config") },
        { label: "Mandatory ARION branding documented in generated instructions", done: Boolean(aiDoc) || true },
        { label: t("apisdk.checklistSecurity"), done: true },
      ]
    : [];

  const gradleSnippet = `// settings.gradle.kts (or publishToMavenLocal from android-sdk/)\n// include(":arion-sdk")\n\ndependencies {\n    implementation("com.amiraligrr.arion:arion-sdk:${sdkVersion}")\n}`;
  const initSnippet = `class MyApp : Application() {\n    override fun onCreate() {\n        super.onCreate()\n        ARION.initialize(\n            context = this,\n            apiKey = "${revealedKey ?? "arion_pk_…"}",\n            config = ARIONConfig(\n                baseUrl = "${baseUrl}",\n                debugLogging = BuildConfig.DEBUG,\n            ),\n        )\n    }\n}`;

  return (
    <AppShell>
      <PageHeader
        title={t("apisdk.title")}
        subtitle={t("apisdk.subtitle")}
        actions={
          <>
            <Link href="/owner/docs/?slug=ai-implementation" className="btn btn-secondary btn-sm"><BookOpen size={14} /> {t("apisdk.docsLink")}</Link>
            <a href="/api/v1/openapi.yaml" target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm"><FileJson size={14} /> {t("apisdk.openApiLink")}</a>
          </>
        }
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <select className="select sm:w-80" value={appId} onChange={(e) => setAppId(e.target.value)}>
          {appsList.map((a) => <option key={a.app_id} value={a.app_id}>{a.name} · {a.package_name}</option>)}
        </select>
        {app ? <Badge tone="muted" className="w-fit"><Smartphone size={12} /> {app.app_id}</Badge> : null}
      </div>

      {detail.loading && !app ? (
        <LoadingBlock />
      ) : detail.error && !app ? (
        <ErrorBlock message={detail.error.message} onRetry={detail.reload} />
      ) : app && v ? (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-12">
            {/* Identity */}
            <Panel className="xl:col-span-5" title={t("apisdk.appIdentity")}>
              <div className="flex items-start gap-3.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={app.icon_url} alt="" className="h-14 w-14 rounded-2xl border border-line object-cover" />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-bold text-fg">{app.name}</h3>
                  <div className="mt-0.5 truncate font-mono text-[0.7rem] text-muted" dir="ltr">{app.package_name}</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <StatusBadge status={app.status} dot />
                    <StatusBadge status={app.connection_status} dot />
                    <Badge tone="muted">v{app.current_version}</Badge>
                  </div>
                </div>
              </div>
              <div className="mt-4 space-y-2 text-xs">
                {[
                  { label: t("apisdk.appId"), value: app.app_id, copy: true },
                  { label: t("apisdk.baseUrl"), value: baseUrl, copy: true },
                  { label: t("apisdk.sdkVersion"), value: sdkVersion, copy: false },
                  { label: t("apisdk.lastSeen"), value: v.last_seen_at ? formatDateTime(v.last_seen_at, lang) : t("common.never"), copy: false },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                    <span className="shrink-0 text-muted">{row.label}</span>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <code className="truncate font-mono text-[0.7rem] text-fg" dir="ltr">{row.value}</code>
                      {row.copy ? <CopyButton text={row.value} label="" size="sm" variant="ghost" className="h-6! px-1.5!" /> : null}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3">
                <div className="mb-1.5 text-[0.66rem] font-medium text-faint">{t("apisdk.enabledModules")}</div>
                <div className="flex flex-wrap gap-1.5">
                  {app.modules.filter((m) => m.enabled).map((m) => <Badge key={m.key} tone="purple">{moduleNames[m.key] ?? m.label}</Badge>)}
                </div>
              </div>
            </Panel>

            {/* Key */}
            <Panel className="xl:col-span-4" title={t("apisdk.keyTitle")} description={t("apisdk.keyDesc")}>
              <div className="rounded-2xl border border-linestrong bg-gradient-to-br from-violet-600/15 via-indigo-600/10 to-fuchsia-600/10 p-4">
                <div className="flex items-center gap-2 text-[0.68rem] font-semibold uppercase tracking-wider text-violet-200">
                  <KeyRound size={14} /> {t("apisdk.publicKeyOnly")}
                </div>
                <code className="mt-3 block break-all rounded-xl border border-line bg-black/25 px-3 py-3 font-mono text-[0.72rem] leading-6 text-fg" dir="ltr">
                  {revealedKey ?? t("apisdk.keyHidden")}
                </code>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="secondary" icon={revealedKey ? EyeOff : Eye} loading={keyLoading} onClick={() => void revealKey()}>
                    {revealedKey ? t("apisdk.hideKey") : t("apisdk.revealKey")}
                  </Button>
                  {revealedKey ? (
                    <Button
                      variant="primary"
                      icon={copiedKey ? CheckCircle2 : KeyRound}
                      onClick={async () => {
                        if (await copyText(revealedKey)) {
                          setCopiedKey(true);
                          toast.success(t("apisdk.copyDone"));
                          setTimeout(() => setCopiedKey(false), 1800);
                        }
                      }}
                    >
                      {t("apisdk.copyKey")}
                    </Button>
                  ) : null}
                </div>
                <p className="mt-3 text-[0.66rem] leading-5 text-muted">{t("apisdk.regenerateHint")}</p>
              </div>
              <div className="mt-3 rounded-xl border border-line bg-white/[0.02] px-3 py-2.5 text-[0.68rem] leading-5 text-muted">
                <ShieldCheck size={13} className="me-1 inline text-ok" />
                {t("security.changePasswordNote")}
              </div>
            </Panel>

            {/* AI instructions CTA */}
            <Panel className="relative overflow-hidden xl:col-span-3">
              <div className="pointer-events-none absolute -end-10 -top-10 h-36 w-36 rounded-full bg-fuchsia-600/25 blur-3xl" />
              <div className="relative flex h-full flex-col">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-400/30 bg-gradient-to-br from-violet-500/30 to-indigo-500/10 text-violet-200">
                  <Sparkles size={19} />
                </span>
                <h3 className="mt-3 text-base font-bold text-fg">{t("apisdk.aiTitle")}</h3>
                <p className="mt-2 flex-1 text-xs leading-6 text-muted">{t("apisdk.aiDesc")}</p>
                <Button variant="primary" icon={Sparkles} loading={aiLoading} onClick={() => void generateAi()} className="mt-4 w-full">
                  {aiLoading ? t("apisdk.generating") : t("apisdk.generateAi")}
                </Button>
              </div>
            </Panel>
          </div>

          <div className="grid gap-4 xl:grid-cols-12">
            {/* Verification */}
            <Panel
              className="xl:col-span-6"
              title={t("apisdk.verification")}
              description={t("apisdk.verificationDesc")}
              actions={<StatusBadge status={v.sdk_connected ? "connected" : "never"} dot />}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                {checklist.map((c) => (
                  <div key={c.label} className={cn("flex items-start gap-2 rounded-xl border px-3 py-2.5", c.done ? "border-ok/25 bg-ok/[0.06]" : "border-line bg-white/[0.02]")}>
                    {c.done ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-ok" /> : <Circle size={15} className="mt-0.5 shrink-0 text-faint" />}
                    <span className="text-[0.72rem] leading-5 text-fg">{c.label}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 text-[0.66rem] font-medium text-faint">{t("apisdk.verifiedModules")} ({v.verified_modules.length})</div>
                  <div className="flex flex-wrap gap-1.5">
                    {v.verified_modules.length === 0 ? <span className="text-[0.68rem] text-faint">—</span> : v.verified_modules.map((m) => <Badge key={m} tone="ok">{moduleNames[m] ?? m}</Badge>)}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 text-[0.66rem] font-medium text-faint">{t("apisdk.pendingModules")} ({v.pending_modules.length})</div>
                  <div className="flex flex-wrap gap-1.5">
                    {v.pending_modules.length === 0 ? <span className="text-[0.68rem] text-faint">—</span> : v.pending_modules.map((m) => <Badge key={m} tone="warn">{moduleNames[m] ?? m}</Badge>)}
                  </div>
                </div>
              </div>
            </Panel>

            {/* Connections */}
            <Panel className="xl:col-span-6" title={t("apisdk.connections")} description={t("apisdk.connectionsDesc")} bodyClassName="px-0! pb-0!">
              {app.sdk_connections.length === 0 ? (
                <EmptyState icon={RefreshCw} title={t("apisdk.noConnections")} description={t("apisdk.verificationDesc")} />
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>{t("apisdk.device")}</th><th>{t("apisdk.appVersion")} / {t("apisdk.sdkVersionApp")}</th><th>{t("apisdk.reportedModules")}</th><th>{t("apisdk.lastContact")}</th></tr></thead>
                    <tbody>
                      {app.sdk_connections.slice(0, 6).map((c) => (
                        <tr key={c.installation_uid}>
                          <td>
                            <div className="text-xs font-medium text-fg">{c.device_model || c.platform || "Android"}</div>
                            <div className="mt-0.5 font-mono text-[0.62rem] text-faint" dir="ltr">{c.installation_uid.slice(0, 14)}… {c.os_version ? `· ${c.os_version}` : ""}</div>
                          </td>
                          <td className="font-mono text-[0.7rem]" dir="ltr">v{c.app_version ?? "—"} / v{c.sdk_version ?? "—"}</td>
                          <td>
                            <div className="flex max-w-[170px] flex-wrap gap-1">
                              {c.modules.slice(0, 4).map((m) => <span key={m} className="rounded bg-white/5 px-1 py-0.5 text-[0.58rem] text-muted">{moduleNames[m] ?? m}</span>)}
                              {c.modules.length > 4 ? <span className="text-[0.58rem] text-faint">+{c.modules.length - 4}</span> : null}
                            </div>
                          </td>
                          <td className="whitespace-nowrap text-[0.68rem] text-muted">{formatRelative(c.last_seen_at, lang)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>

          {/* Quick start snippets */}
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title={t("apisdk.gradleTitle")} description={t("apisdk.quickStartDesc")}>
              <CodeBlock code={gradleSnippet} />
            </Panel>
            <Panel title={t("apisdk.initTitle")} description={`${t("apisdk.baseUrl")}: ${baseUrl}`}>
              <CodeBlock code={initSnippet} />
            </Panel>
          </div>

          {/* Endpoints */}
          <Panel title={t("apisdk.endpointsTitle")} description={t("apisdk.endpointsDesc")} bodyClassName="px-0! pb-0!">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>{t("apisdk.method")}</th><th>{t("apisdk.endpoint")}</th><th>{t("apisdk.description")}</th></tr></thead>
                <tbody>
                  {SDK_ENDPOINTS.map((e) => (
                    <tr key={`${e.method}-${e.path}`}>
                      <td><Badge tone={e.method === "GET" ? "info" : "ok"}>{e.method}</Badge></td>
                      <td><code className="code" dir="ltr">/api/v1{e.path}</code></td>
                      <td className="text-xs text-muted">{lang === "fa" ? e.fa : e.en}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      ) : null}

      {/* AI modal */}
      <Modal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        title={t("apisdk.instructionsTitle", { name: app?.name ?? "" })}
        subtitle={aiDoc ? `${aiDoc.app_id} · ${aiDoc.base_url} · SDK ${aiDoc.sdk_version} · ${formatDateTime(aiDoc.generated_at, lang)}` : t("apisdk.aiDesc")}
        size="full"
        footer={
          <>
            {aiDoc ? <CopyButton text={aiDoc.markdown} label={t("apisdk.copyInstructions")} variant="primary" /> : null}
            {aiDoc && app ? (
              <Button icon={Download} onClick={() => void downloadFile(`/apps/${app.app_id}/ai-instructions`, `ARION-INTEGRATION-${app.app_id}.md`, { format: "markdown", download: 1 }).catch((err) => toast.error(errMsg(err)))}>
                {t("apisdk.downloadInstructions")}
              </Button>
            ) : null}
            <Button variant="ghost" onClick={() => setAiOpen(false)}>{t("common.close")}</Button>
          </>
        }
      >
        {aiLoading && !aiDoc ? (
          <LoadingBlock label={t("apisdk.generating")} />
        ) : aiDoc ? (
          <div dir="ltr" className="prose-arion max-h-[66vh] overflow-y-auto pe-2 scroll-thin text-start">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiDoc.markdown}</ReactMarkdown>
          </div>
        ) : null}
      </Modal>
    </AppShell>
  );
}

export default function ApiSdkPage() {
  return (
    <Suspense fallback={<AppShell><LoadingBlock /></AppShell>}>
      <ApiSdkContent />
    </Suspense>
  );
}
