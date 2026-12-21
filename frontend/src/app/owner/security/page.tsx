"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Activity, AlertTriangle, CheckCircle2, FileClock, KeyRound, LockKeyhole, Monitor, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { cn, formatDateTime, formatNumber, formatRelative, prettyJson } from "@/lib/utils";
import { useApi, useDebounced } from "@/lib/hooks";
import { api, ApiError } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useApiErrorMessage, useToast } from "@/components/providers";
import type { Application } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBlock, Field, JsonBlock, LoadingBlock, Modal, PageHeader, Pagination, Panel, StatusBadge, Tabs } from "@/components/ui";

type SecTab = "errors" | "audit" | "apilogs" | "owner";

interface ErrorRow {
  id: number;
  app_id: string;
  app_name: string;
  icon_url: string;
  installation_uid: string | null;
  external_user_id: string | null;
  message: string;
  stack_trace: string | null;
  context: Record<string, unknown> | null;
  sdk_version: string | null;
  app_version: string | null;
  occurred_at: string;
  received_at: string;
  status: string;
}

interface AuditRow {
  id: number;
  actor_type: string;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

interface ApiLogRow {
  id: number;
  request_id: string;
  method: string;
  path: string;
  status_code: number;
  duration_ms: number;
  error_code: string | null;
  created_at: string;
  app_id: string | null;
  app_name: string | null;
  actor: string;
}

interface OwnerSession {
  id: number;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  is_current: boolean;
}

function SecurityContent() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const initialTab: SecTab = rawTab === "audit" ? "audit" : rawTab === "api-logs" ? "apilogs" : rawTab === "owner" ? "owner" : "errors";
  const [tab, setTab] = useState<SecTab>(initialTab);
  const [appId, setAppId] = useState(searchParams.get("app") ?? "");
  const apps = useApi<{ items: Application[] }>("/apps");

  // Errors
  const [errStatus, setErrStatus] = useState("");
  const [errPage, setErrPage] = useState(1);
  const [detailError, setDetailError] = useState<ErrorRow | null>(null);
  const [updatingError, setUpdatingError] = useState<number | null>(null);
  const errors = useApi<ErrorRow[]>(tab === "errors" ? "/security/errors" : null, { app_id: appId || undefined, status: errStatus || undefined, page: errPage, per_page: 15 });

  // Audit
  const [actorType, setActorType] = useState("");
  const [actionSearch, setActionSearch] = useState("");
  const [auditPage, setAuditPage] = useState(1);
  const debouncedAction = useDebounced(actionSearch, 350);
  const audit = useApi<AuditRow[]>(tab === "audit" ? "/security/audit-logs" : null, { actor_type: actorType || undefined, action: debouncedAction || undefined, page: auditPage, per_page: 20 });

  // API logs
  const [logErrorsOnly, setLogErrorsOnly] = useState(false);
  const [logClass, setLogClass] = useState("");
  const [logMethod, setLogMethod] = useState("");
  const [logPath, setLogPath] = useState("");
  const [logPage, setLogPage] = useState(1);
  const debouncedPath = useDebounced(logPath, 350);
  const apiLogs = useApi<ApiLogRow[]>(tab === "apilogs" ? "/system/api-logs" : null, {
    errors_only: logErrorsOnly ? 1 : undefined,
    status_class: logClass || undefined,
    method: logMethod || undefined,
    path: debouncedPath || undefined,
    app_id: appId || undefined,
    page: logPage,
    per_page: 20,
  });

  // Owner security
  const sessions = useApi<{ items: OwnerSession[] }>(tab === "owner" ? "/auth/sessions" : null);
  const [revokeTarget, setRevokeTarget] = useState<OwnerSession | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [pwForm, setPwForm] = useState({ current: "", next: "", confirm: "" });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  useEffect(() => setErrPage(1), [appId, errStatus]);
  useEffect(() => setAuditPage(1), [actorType, debouncedAction]);
  useEffect(() => setLogPage(1), [appId, logErrorsOnly, logClass, logMethod, debouncedPath]);

  const updateErrorStatus = async (row: ErrorRow, status: string) => {
    setUpdatingError(row.id);
    try {
      await api(`/security/errors/${row.id}`, { method: "PATCH", body: { status } });
      toast.success(t("common.success"));
      errors.reload();
      if (detailError?.id === row.id) setDetailError({ ...detailError, status });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setUpdatingError(null);
    }
  };

  const revokeSession = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await api(`/auth/sessions/${revokeTarget.id}`, { method: "DELETE" });
      toast.success(t("security.revoked"));
      setRevokeTarget(null);
      sessions.reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setRevoking(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (pwForm.next !== pwForm.confirm) {
      setPwError(t("security.passwordMismatch"));
      return;
    }
    setPwSaving(true);
    try {
      await api("/auth/change-password", { method: "POST", body: { current_password: pwForm.current, new_password: pwForm.next } });
      toast.success(t("security.passwordChanged"));
      setPwForm({ current: "", next: "", confirm: "" });
      sessions.reload();
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fieldErrors();
        setPwError(Object.values(fields).flat().join(" ") || err.message);
      } else {
        setPwError(t("error.generic"));
      }
    } finally {
      setPwSaving(false);
    }
  };

  const tabs: Array<{ key: SecTab; label: string; icon: typeof AlertTriangle }> = [
    { key: "errors", label: t("security.tabErrors"), icon: AlertTriangle },
    { key: "audit", label: t("security.tabAudit"), icon: FileClock },
    { key: "apilogs", label: t("security.tabApiLogs"), icon: Activity },
    { key: "owner", label: t("security.tabOwner"), icon: LockKeyhole },
  ];

  const methodColor: Record<string, string> = {
    GET: "text-cyan border-cyan/30 bg-cyan/10",
    POST: "text-ok border-ok/30 bg-ok/10",
    PUT: "text-warn border-warn/30 bg-warn/10",
    PATCH: "text-warn border-warn/30 bg-warn/10",
    DELETE: "text-bad border-bad/30 bg-bad/10",
  };

  return (
    <AppShell>
      <PageHeader
        title={t("security.title")}
        subtitle={t("security.subtitle")}
        actions={<Link href="/owner/system/" className="btn btn-secondary btn-sm"><ShieldCheck size={14} /> {t("security.systemHealth")}</Link>}
      />

      <Tabs tabs={tabs} active={tab} onChange={setTab} className="mb-5" />

      {/* ERRORS */}
      {tab === "errors" ? (
        <>
          <div className="mb-4 rounded-xl border border-line bg-white/[0.02] px-4 py-3 text-[0.7rem] leading-6 text-muted">{t("security.errorsNote")}</div>
          <div className="mb-4 flex flex-col gap-2.5 sm:flex-row">
            <select className="select sm:w-64" value={appId} onChange={(e) => setAppId(e.target.value)}>
              <option value="">{t("security.allApps")}</option>
              {(apps.data?.items ?? []).map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
            </select>
            <select className="select sm:w-48" value={errStatus} onChange={(e) => setErrStatus(e.target.value)}>
              <option value="">{t("security.allStatuses")}</option>
              <option value="open">{t("status.open")}</option>
              <option value="resolved">{t("status.resolved")}</option>
              <option value="ignored">{t("status.ignored")}</option>
            </select>
          </div>
          <Panel bodyClassName="px-0! pb-0!">
            {errors.loading && !errors.data ? <LoadingBlock /> : errors.error && !errors.data ? <ErrorBlock message={errors.error.message} onRetry={errors.reload} /> : (errors.data ?? []).length === 0 ? (
              <EmptyState icon={CheckCircle2} title={t("security.noErrors")} description={t("security.errorsDesc")} />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>{t("security.errorMessage")}</th><th>{t("catalog.app")}</th><th>{t("security.reportedBy")}</th><th>{t("common.status")}</th><th>{t("security.received")}</th><th /></tr></thead>
                    <tbody>
                      {(errors.data ?? []).map((e) => (
                        <tr key={e.id} className="cursor-pointer" onClick={() => setDetailError(e)}>
                          <td>
                            <div className="max-w-sm truncate text-xs font-medium text-fg">{e.message}</div>
                            <div className="mt-0.5 text-[0.64rem] text-faint">app v{e.app_version ?? "—"} · SDK v{e.sdk_version ?? "—"}</div>
                          </td>
                          <td>
                            <div className="flex items-center gap-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={e.icon_url} alt="" className="h-6 w-6 rounded-md border border-line object-cover" />
                              <span className="max-w-[120px] truncate text-xs">{e.app_name}</span>
                            </div>
                          </td>
                          <td>
                            <div className="font-mono text-[0.66rem] text-fg" dir="ltr">{e.external_user_id ?? "—"}</div>
                            <div className="font-mono text-[0.62rem] text-faint" dir="ltr">{e.installation_uid?.slice(0, 12) ?? "—"}</div>
                          </td>
                          <td><StatusBadge status={e.status} /></td>
                          <td className="whitespace-nowrap text-[0.68rem] text-muted">{formatRelative(e.received_at, lang)}</td>
                          <td onClick={(ev) => ev.stopPropagation()}>
                            <div className="flex justify-end gap-1.5">
                              {e.status !== "resolved" ? <Button size="sm" variant="secondary" loading={updatingError === e.id} onClick={() => void updateErrorStatus(e, "resolved")}>{t("security.resolve")}</Button> : null}
                              {e.status !== "ignored" ? <Button size="sm" variant="ghost" onClick={() => void updateErrorStatus(e, "ignored")}>{t("security.ignore")}</Button> : null}
                              {e.status !== "open" ? <Button size="sm" variant="ghost" onClick={() => void updateErrorStatus(e, "open")}>{t("security.reopen")}</Button> : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={errors.meta?.page ?? 1} totalPages={errors.meta?.total_pages ?? 1} total={errors.meta?.total ?? 0} perPage={errors.meta?.per_page ?? 15} onChange={setErrPage} />
              </>
            )}
          </Panel>
        </>
      ) : null}

      {/* AUDIT */}
      {tab === "audit" ? (
        <>
          <div className="mb-4 rounded-xl border border-line bg-white/[0.02] px-4 py-3 text-[0.7rem] leading-6 text-muted">{t("security.auditNote")}</div>
          <div className="mb-4 flex flex-col gap-2.5 sm:flex-row">
            <select className="select sm:w-48" value={actorType} onChange={(e) => setActorType(e.target.value)}>
              <option value="">{t("security.allActors")}</option>
              <option value="owner">{t("security.actorOwner")}</option>
              <option value="application">{t("security.actorApplication")}</option>
              <option value="system">{t("security.actorSystem")}</option>
            </select>
            <input className="input sm:w-72" value={actionSearch} onChange={(e) => setActionSearch(e.target.value)} placeholder="app.registered, config.updated, auth.login…" dir="ltr" />
          </div>
          <Panel bodyClassName="px-0! pb-0!">
            {audit.loading && !audit.data ? <LoadingBlock /> : audit.error && !audit.data ? <ErrorBlock message={audit.error.message} onRetry={audit.reload} /> : (audit.data ?? []).length === 0 ? (
              <EmptyState icon={FileClock} title={t("security.noAudit")} />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>{t("security.when")}</th><th>{t("security.actor")}</th><th>{t("security.action")}</th><th>{t("security.entity")}</th><th>{t("security.metadata")}</th></tr></thead>
                    <tbody>
                      {(audit.data ?? []).map((a) => (
                        <tr key={a.id}>
                          <td className="whitespace-nowrap text-[0.68rem] text-muted">{formatDateTime(a.created_at, lang)}</td>
                          <td>
                            <Badge tone={a.actor_type === "owner" ? "purple" : a.actor_type === "application" ? "info" : "muted"}>{t(`security.actor${a.actor_type === "owner" ? "Owner" : a.actor_type === "application" ? "Application" : "System"}` as never)}</Badge>
                            <div className="mt-0.5 font-mono text-[0.62rem] text-faint" dir="ltr">{a.actor_id ?? "—"}</div>
                          </td>
                          <td><code className="code" dir="ltr">{a.action}</code></td>
                          <td className="text-[0.68rem] text-muted" dir="ltr">{a.entity_type ? `${a.entity_type}${a.entity_id ? ` · ${a.entity_id}` : ""}` : "—"}</td>
                          <td>
                            {a.metadata ? (
                              <span className="block max-w-[260px] truncate font-mono text-[0.64rem] text-faint" dir="ltr" title={JSON.stringify(a.metadata)}>{JSON.stringify(a.metadata)}</span>
                            ) : <span className="text-faint">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={audit.meta?.page ?? 1} totalPages={audit.meta?.total_pages ?? 1} total={audit.meta?.total ?? 0} perPage={audit.meta?.per_page ?? 20} onChange={setAuditPage} />
              </>
            )}
          </Panel>
        </>
      ) : null}

      {/* API LOGS */}
      {tab === "apilogs" ? (
        <>
          <div className="mb-4 rounded-xl border border-line bg-white/[0.02] px-4 py-3 text-[0.7rem] leading-6 text-muted">{t("security.apiLogsNote")}</div>
          <Panel className="mb-4" bodyClassName="!py-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Field label={t("security.appFilter")}>
                <select className="select text-xs" value={appId} onChange={(e) => setAppId(e.target.value)}>
                  <option value="">{t("security.allApps")}</option>
                  {(apps.data?.items ?? []).map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label={t("security.method")}>
                <select className="select text-xs" value={logMethod} onChange={(e) => setLogMethod(e.target.value)}>
                  <option value="">{t("security.allMethods")}</option>
                  {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </Field>
              <Field label={t("security.statusClass")}>
                <select className="select text-xs" value={logClass} onChange={(e) => setLogClass(e.target.value)}>
                  <option value="">{t("security.allStatuses")}</option>
                  <option value="2xx">2xx</option>
                  <option value="4xx">4xx</option>
                  <option value="5xx">5xx</option>
                </select>
              </Field>
              <Field label={t("security.filterPath")}>
                <input className="input text-xs" dir="ltr" value={logPath} onChange={(e) => setLogPath(e.target.value)} placeholder="/sdk/events" />
              </Field>
              <div className="flex items-end">
                <button type="button" onClick={() => setLogErrorsOnly((v) => !v)} className={cn("btn w-full", logErrorsOnly ? "btn-primary" : "btn-secondary")}>
                  {t("security.errorsOnly")}
                </button>
              </div>
            </div>
          </Panel>
          <Panel bodyClassName="px-0! pb-0!">
            {apiLogs.loading && !apiLogs.data ? <LoadingBlock /> : apiLogs.error && !apiLogs.data ? <ErrorBlock message={apiLogs.error.message} onRetry={apiLogs.reload} /> : (apiLogs.data ?? []).length === 0 ? (
              <EmptyState icon={Activity} title={t("security.noApiLogs")} />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>{t("security.when")}</th><th>{t("security.method")}</th><th>{t("security.path")}</th><th>{t("security.statusCode")}</th><th>{t("security.duration")}</th><th>{t("security.actor")}</th><th>{t("security.requestId")}</th></tr></thead>
                    <tbody>
                      {(apiLogs.data ?? []).map((l) => (
                        <tr key={l.id}>
                          <td className="whitespace-nowrap text-[0.66rem] text-muted">{formatDateTime(l.created_at, lang)}</td>
                          <td><span className={cn("inline-block w-14 rounded-md border px-1.5 py-0.5 text-center font-mono text-[0.62rem] font-semibold", methodColor[l.method] ?? "border-line bg-white/5 text-muted")} dir="ltr">{l.method}</span></td>
                          <td className="max-w-[260px] truncate font-mono text-[0.68rem] text-fg" dir="ltr">{l.path}</td>
                          <td>
                            <span className={cn("tnum font-mono text-xs font-semibold", l.status_code >= 500 ? "text-bad" : l.status_code >= 400 ? "text-warn" : "text-ok")}>{l.status_code}</span>
                            {l.error_code ? <div className="font-mono text-[0.6rem] text-faint" dir="ltr">{l.error_code}</div> : null}
                          </td>
                          <td className="tnum whitespace-nowrap text-[0.68rem] text-muted">{formatNumber(l.duration_ms, lang)} ms</td>
                          <td className="max-w-[130px] truncate text-[0.68rem] text-muted">{l.actor}</td>
                          <td className="font-mono text-[0.62rem] text-faint" dir="ltr">{l.request_id}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={apiLogs.meta?.page ?? 1} totalPages={apiLogs.meta?.total_pages ?? 1} total={apiLogs.meta?.total ?? 0} perPage={apiLogs.meta?.per_page ?? 20} onChange={setLogPage} />
              </>
            )}
          </Panel>
        </>
      ) : null}

      {/* OWNER SECURITY */}
      {tab === "owner" ? (
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-7">
            <div className="rounded-xl border border-line bg-white/[0.02] px-4 py-3 text-[0.7rem] leading-6 text-muted">
              <ShieldCheck size={14} className="me-1.5 inline text-ok" /> {t("security.securityNote")}
            </div>
            <Panel title={t("security.sessionsTitle")} description={t("security.sessionsDesc")} actions={<Button size="sm" variant="secondary" icon={RefreshCw} onClick={sessions.reload}>{t("common.refresh")}</Button>} bodyClassName="px-0! pb-0!">
              {sessions.loading && !sessions.data ? <LoadingBlock /> : (
                <div className="divide-y divide-line/60">
                  {(sessions.data?.items ?? []).map((s) => (
                    <div key={s.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3">
                        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border", s.is_current ? "border-ok/30 bg-ok/10 text-ok" : "border-line bg-white/[0.03] text-muted")}>
                          <Monitor size={16} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-fg">{s.user_agent || "Unknown device"}</span>
                            {s.is_current ? <Badge tone="ok">{t("security.currentSession")}</Badge> : null}
                          </div>
                          <div className="mt-1 grid gap-x-4 gap-y-0.5 text-[0.66rem] text-faint sm:grid-cols-2">
                            <span>{t("security.created")}: {formatDateTime(s.created_at, lang)}</span>
                            <span>{t("security.lastActive")}: {formatRelative(s.last_seen_at, lang)}</span>
                            <span>{t("security.expires")}: {formatDateTime(s.expires_at, lang)}</span>
                          </div>
                        </div>
                      </div>
                      {!s.is_current ? (
                        <Button size="sm" variant="danger-soft" icon={XCircle} onClick={() => setRevokeTarget(s)}>{t("security.revoke")}</Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <div className="xl:col-span-5">
            <Panel title={t("security.passwordTitle")} description={t("security.passwordDesc")}>
              <form onSubmit={changePassword} className="space-y-3.5">
                <div className="flex items-start gap-2.5 rounded-xl border border-line bg-white/[0.02] px-3.5 py-3 text-[0.7rem] leading-6 text-muted">
                  <KeyRound size={15} className="mt-0.5 shrink-0 text-accent" />
                  {t("security.changePasswordNote")}
                </div>
                <Field label={t("security.currentPassword")} required>
                  <input type="password" autoComplete="current-password" className="input" dir="ltr" value={pwForm.current} onChange={(e) => setPwForm((f) => ({ ...f, current: e.target.value }))} />
                </Field>
                <Field label={t("security.newPassword")} required hint={t("security.passwordHint")}>
                  <input type="password" autoComplete="new-password" className="input" dir="ltr" value={pwForm.next} onChange={(e) => setPwForm((f) => ({ ...f, next: e.target.value }))} />
                </Field>
                <Field label={t("security.confirmPassword")} required error={pwError ?? undefined}>
                  <input type="password" autoComplete="new-password" className="input" dir="ltr" value={pwForm.confirm} onChange={(e) => setPwForm((f) => ({ ...f, confirm: e.target.value }))} />
                </Field>
                <Button type="submit" variant="primary" icon={LockKeyhole} loading={pwSaving} disabled={!pwForm.current || !pwForm.next || !pwForm.confirm}>
                  {t("security.changePassword")}
                </Button>
              </form>
            </Panel>
          </div>
        </div>
      ) : null}

      {/* Error detail modal */}
      <Modal
        open={detailError !== null}
        onClose={() => setDetailError(null)}
        title={t("security.tabErrors")}
        subtitle={detailError ? `${detailError.app_name} · ${formatDateTime(detailError.received_at, lang)}` : undefined}
        size="lg"
        footer={
          <>
            {detailError ? (
              <>
                {detailError.status !== "resolved" ? <Button variant="primary" loading={updatingError === detailError.id} onClick={() => void updateErrorStatus(detailError, "resolved")}>{t("security.resolve")}</Button> : null}
                {detailError.status !== "ignored" ? <Button variant="secondary" onClick={() => void updateErrorStatus(detailError, "ignored")}>{t("security.ignore")}</Button> : null}
                {detailError.status !== "open" ? <Button variant="secondary" onClick={() => void updateErrorStatus(detailError, "open")}>{t("security.reopen")}</Button> : null}
              </>
            ) : null}
            <Button variant="ghost" onClick={() => setDetailError(null)}>{t("common.close")}</Button>
          </>
        }
      >
        {detailError ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-bad/25 bg-bad/[0.06] px-4 py-3 text-sm font-medium text-fg">{detailError.message}</div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {[
                [t("catalog.app"), detailError.app_name],
                [t("users.installationId"), detailError.installation_uid ?? "—"],
                [t("users.externalUser"), detailError.external_user_id ?? t("users.anonymous")],
                [t("users.version"), `app v${detailError.app_version ?? "—"} · SDK v${detailError.sdk_version ?? "—"}`],
                [t("security.occurred"), formatDateTime(detailError.occurred_at, lang)],
                [t("security.received"), formatDateTime(detailError.received_at, lang)],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5 text-xs">
                  <div className="text-[0.62rem] text-faint">{k}</div>
                  <div className="mt-0.5 break-all font-medium text-fg">{String(v)}</div>
                </div>
              ))}
            </div>
            {detailError.stack_trace ? (
              <div>
                <div className="mb-1.5 text-xs font-semibold text-fg">{t("security.stackTrace")}</div>
                <pre className="pre-block scroll-thin max-h-64 overflow-auto" dir="ltr">{detailError.stack_trace}</pre>
              </div>
            ) : null}
            {detailError.context ? (
              <div>
                <div className="mb-1.5 text-xs font-semibold text-fg">{t("security.context")}</div>
                <JsonBlock value={detailError.context} className="max-h-48 overflow-auto" />
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        onConfirm={() => void revokeSession()}
        title={t("security.revoke")}
        description={t("security.revokeConfirm")}
        confirmLabel={t("security.revoke")}
        danger
        loading={revoking}
      />
    </AppShell>
  );
}

export default function SecurityPage() {
  return (
    <Suspense fallback={<AppShell><LoadingBlock /></AppShell>}>
      <SecurityContent />
    </Suspense>
  );
}
