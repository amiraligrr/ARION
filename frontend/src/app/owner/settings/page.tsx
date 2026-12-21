"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Bell,
  Clock3,
  Database,
  Download,
  HardDrive,
  KeyRound,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Server,
  Settings2,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import { cn, formatBytes, formatDateTime, formatNumber, formatRelative } from "@/lib/utils";
import { useApi } from "@/lib/hooks";
import { api, ApiError, downloadFile } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useApiErrorMessage, useAuth, useToast } from "@/components/providers";
import type { TranslationKey } from "@/i18n/translations";
import type { Owner } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBlock, Field, LoadingBlock, PageHeader, Panel, StatusBadge, Tabs, Toggle } from "@/components/ui";

type SettingsTab = "general" | "branding" | "api" | "retention" | "backup" | "security" | "notifications";
type SettingsMap = Record<string, Record<string, unknown>>;

interface SettingsResponse {
  settings: SettingsMap;
  owner: Owner;
  system: { api_base_url: string; public_url: string; sdk_version: string; environment: string; php_version: string; platform_version: string };
}

interface BackupRow {
  id: number;
  filename: string;
  size_bytes: number;
  status: string;
  trigger_type: string;
  message: string | null;
  created_at: string;
  download_url: string | null;
}

function SettingsContent() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const { setUser } = useAuth();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const validTabs: SettingsTab[] = ["general", "branding", "api", "retention", "backup", "security", "notifications"];
  const [tab, setTab] = useState<SettingsTab>(validTabs.includes(rawTab as SettingsTab) ? (rawTab as SettingsTab) : "general");
  const settingsApi = useApi<SettingsResponse>("/settings");
  const backups = useApi<{ items: BackupRow[]; settings: Record<string, unknown>; backups_bytes: number }>(tab === "backup" ? "/backups" : null);
  const [draft, setDraft] = useState<SettingsMap>({});
  const [savingGroup, setSavingGroup] = useState<string | null>(null);
  const [profile, setProfile] = useState({ name: "", username: "", email: "" });
  const [profileSaving, setProfileSaving] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [deleteBackup, setDeleteBackup] = useState<BackupRow | null>(null);
  const [deletingBackup, setDeletingBackup] = useState(false);

  useEffect(() => {
    if (settingsApi.data) {
      setDraft(settingsApi.data.settings);
      setProfile({ name: settingsApi.data.owner.name, username: settingsApi.data.owner.username, email: settingsApi.data.owner.email ?? "" });
    }
  }, [settingsApi.data]);

  const g = (group: string, key: string): unknown => draft[group]?.[key];
  const setVal = (group: string, key: string, value: unknown) => setDraft((d) => ({ ...d, [group]: { ...(d[group] ?? {}), [key]: value } }));

  const saveGroup = async (group: string, keys: string[]) => {
    setSavingGroup(group);
    try {
      const payload: Record<string, unknown> = {};
      keys.forEach((k) => { payload[k] = draft[group]?.[k]; });
      await api("/settings", { method: "PUT", body: { [group]: payload } });
      toast.success(t("settings.saved"));
      settingsApi.reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSavingGroup(null);
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSaving(true);
    try {
      const res = await api<{ owner: Owner }>("/auth/profile", { method: "PUT", body: { name: profile.name, username: profile.username, email: profile.email.trim() || null } });
      setUser(res.data.owner);
      toast.success(t("settings.profileSaved"));
      settingsApi.reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setProfileSaving(false);
    }
  };

  const createBackup = async () => {
    setCreatingBackup(true);
    try {
      await api("/backups", { method: "POST", body: {} });
      toast.success(t("settings.backupCreated"));
      backups.reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setCreatingBackup(false);
    }
  };

  const confirmDeleteBackup = async () => {
    if (!deleteBackup) return;
    setDeletingBackup(true);
    try {
      await api(`/backups/${deleteBackup.id}`, { method: "DELETE" });
      toast.success(t("settings.backupDeleted"));
      setDeleteBackup(null);
      backups.reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setDeletingBackup(false);
    }
  };

  const tabs: Array<{ key: SettingsTab; label: string; icon: typeof Settings2 }> = [
    { key: "general", label: t("settings.tabGeneral"), icon: Settings2 },
    { key: "branding", label: t("settings.tabBranding"), icon: Palette },
    { key: "api", label: t("settings.tabApi"), icon: Server },
    { key: "retention", label: t("settings.tabRetention"), icon: Database },
    { key: "backup", label: t("settings.tabBackup"), icon: HardDrive },
    { key: "security", label: t("settings.tabSecurity"), icon: ShieldCheck },
    { key: "notifications", label: t("settings.tabNotifications"), icon: Bell },
  ];

  const numInput = (group: string, key: string, min: number, max: number) => (
    <input type="number" min={min} max={max} className="input" dir="ltr" value={String(g(group, key) ?? "")} onChange={(e) => setVal(group, key, e.target.value === "" ? "" : Number(e.target.value))} />
  );
  const textInput = (group: string, key: string) => (
    <input className="input" value={String(g(group, key) ?? "")} onChange={(e) => setVal(group, key, e.target.value)} />
  );
  const boolToggle = (group: string, key: string, label: string, description?: string) => (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
      <Toggle checked={Boolean(g(group, key))} onChange={(v) => setVal(group, key, v)} label={label} description={description} />
    </div>
  );
  const saveButton = (group: string, keys: string[], label = t("settings.saveSettings")) => (
    <div className="flex justify-end border-t border-line pt-4">
      <Button variant="primary" icon={Save} loading={savingGroup === group} onClick={() => void saveGroup(group, keys)}>{label}</Button>
    </div>
  );

  return (
    <AppShell>
      <PageHeader title={t("settings.title")} subtitle={t("settings.subtitle")} />

      <Tabs tabs={tabs} active={tab} onChange={setTab} className="mb-5" />

      {settingsApi.loading && !settingsApi.data ? (
        <LoadingBlock />
      ) : settingsApi.error && !settingsApi.data ? (
        <ErrorBlock message={settingsApi.error.message} onRetry={settingsApi.reload} />
      ) : settingsApi.data ? (
        <div className="mx-auto max-w-4xl space-y-4">
          {/* GENERAL */}
          {tab === "general" ? (
            <>
              <Panel title={t("settings.generalTitle")} description={t("settings.generalDesc")}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("settings.platformName")}>{textInput("general", "platform_name")}</Field>
                  <Field label={t("settings.defaultLanguage")}>
                    <select className="select" value={String(g("general", "default_language") ?? "en")} onChange={(e) => setVal("general", "default_language", e.target.value)}>
                      <option value="en">{t("common.english")}</option>
                      <option value="fa">{t("common.persian")}</option>
                    </select>
                  </Field>
                  <Field label={t("settings.timezone")} hint={t("settings.timezoneHint")}>{textInput("general", "timezone")}</Field>
                </div>
                {saveButton("general", ["platform_name", "default_language", "timezone"])}
              </Panel>

              <Panel title={t("settings.ownerProfile")} description={t("settings.ownerProfileDesc")}>
                <form onSubmit={saveProfile} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={t("settings.name")} required>
                      <input className="input" value={profile.name} onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))} />
                    </Field>
                    <Field label={t("settings.username")} required>
                      <input className="input font-mono text-xs" dir="ltr" value={profile.username} onChange={(e) => setProfile((p) => ({ ...p, username: e.target.value }))} />
                    </Field>
                    <Field label={t("settings.email")} className="sm:col-span-2">
                      <input type="email" className="input" dir="ltr" value={profile.email} onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))} />
                    </Field>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                    <span className="text-[0.68rem] text-faint">
                      {t("settings.ownerSince")}: {formatDateTime(settingsApi.data.owner.created_at, lang)} · {t("settings.lastLogin")}: {settingsApi.data.owner.last_login_at ? formatRelative(settingsApi.data.owner.last_login_at, lang) : "—"}
                    </span>
                    <Button type="submit" variant="primary" icon={UserRound} loading={profileSaving}>{t("settings.saveProfile")}</Button>
                  </div>
                </form>
              </Panel>

              <Panel title={t("settings.overviewTitle")}>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {[
                    [t("apps.detail.baseUrl"), settingsApi.data.system.api_base_url],
                    [t("apisdk.sdkVersion"), settingsApi.data.system.sdk_version],
                    ["Environment", settingsApi.data.system.environment],
                    ["PHP", settingsApi.data.system.php_version],
                    ["Platform", settingsApi.data.system.platform_version],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5 text-xs">
                      <div className="text-[0.62rem] text-faint">{k}</div>
                      <div className="mt-0.5 break-all font-mono text-[0.7rem] text-fg" dir="ltr">{v}</div>
                    </div>
                  ))}
                </div>
              </Panel>
            </>
          ) : null}

          {/* BRANDING */}
          {tab === "branding" ? (
            <Panel title={t("settings.brandingTitle")} description={t("settings.brandingDesc")}>
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("settings.defaultVariant")}>
                    <select className="select" value={String(g("branding", "default_variant") ?? "full")} onChange={(e) => setVal("branding", "default_variant", e.target.value)}>
                      {(["full", "compact", "logo", "none"] as const).map((o) => <option key={o} value={o}>{t(`config.variant.${o}` as TranslationKey)}</option>)}
                    </select>
                  </Field>
                  <Field label={t("settings.defaultTheme")}>
                    <select className="select" value={String(g("branding", "theme") ?? "auto")} onChange={(e) => setVal("branding", "theme", e.target.value)}>
                      {(["auto", "dark", "light"] as const).map((o) => <option key={o} value={o}>{t(`config.theme.${o}` as TranslationKey)}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="space-y-2.5">
                  {boolToggle("branding", "show_on_about", t("settings.showOnAbout"))}
                  {boolToggle("branding", "show_compact_footer", t("settings.showCompactFooter"))}
                </div>
                <div className="rounded-xl border border-linestrong bg-accent/[0.06] px-4 py-3 text-[0.72rem] leading-6 text-muted" dir="ltr">
                  <div className="font-semibold text-fg">Powered by ARION</div>
                  <div>(Amiraligrr Resource &amp; Infrastructure Operations Network)</div>
                  <div className="italic text-faint">founded by Amiraligrr , for everyone , everywhere</div>
                </div>
                <p className="text-[0.68rem] leading-5 text-muted">{t("settings.brandingNote")}</p>
                {saveButton("branding", ["default_variant", "theme", "show_on_about", "show_compact_footer"])}
              </div>
            </Panel>
          ) : null}

          {/* API */}
          {tab === "api" ? (
            <Panel title={t("settings.apiTitle")} description={t("settings.apiDesc")}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("settings.clientRateLimit")}>{numInput("api", "default_rate_limit_per_minute", 10, 10000)}</Field>
                <Field label={t("settings.adminRateLimit")}>{numInput("api", "admin_rate_limit_per_minute", 60, 10000)}</Field>
                <Field label={t("settings.eventBatchSize")}>{numInput("api", "event_batch_size", 1, 500)}</Field>
                <Field label={t("settings.maxPayloadKb")}>{numInput("api", "max_payload_kb", 16, 1024)}</Field>
              </div>
              <p className="mt-3 text-[0.68rem] text-faint">{t("settings.apiNote")}</p>
              <div className="mt-4">{saveButton("api", ["default_rate_limit_per_minute", "admin_rate_limit_per_minute", "event_batch_size", "max_payload_kb"])}</div>
            </Panel>
          ) : null}

          {/* RETENTION */}
          {tab === "retention" ? (
            <Panel title={t("settings.retentionTitle")} description={t("settings.retentionDesc")}>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label={t("settings.retentionEvents")}>{numInput("retention", "events_days", 1, 3650)}</Field>
                <Field label={t("settings.retentionRecords")}>{numInput("retention", "records_days", 1, 3650)}</Field>
                <Field label={t("settings.retentionErrors")}>{numInput("retention", "error_reports_days", 1, 3650)}</Field>
                <Field label={t("settings.retentionApiLogs")}>{numInput("retention", "api_logs_days", 1, 3650)}</Field>
                <Field label={t("settings.retentionAuditLogs")}>{numInput("retention", "audit_logs_days", 1, 3650)}</Field>
                <Field label={t("settings.retentionAdStats")}>{numInput("retention", "ad_stats_days", 1, 3650)}</Field>
              </div>
              <div className="mt-4 rounded-xl border border-warn/30 bg-warn/[0.06] px-3.5 py-3 text-[0.7rem] leading-6 text-warn">{t("settings.retentionWarning")}</div>
              <div className="mt-4">{saveButton("retention", ["events_days", "records_days", "error_reports_days", "api_logs_days", "audit_logs_days", "ad_stats_days"])}</div>
            </Panel>
          ) : null}

          {/* BACKUP */}
          {tab === "backup" ? (
            <>
              <Panel title={t("settings.backupTitle")} description={t("settings.backupDesc")}>
                <div className="space-y-3">
                  {boolToggle("backup", "enabled", t("settings.backupEnabled"), t("settings.backupTimeHint"))}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={t("settings.backupTime")} hint={t("settings.backupTimeHint")}>
                      <input type="time" className="input" dir="ltr" value={String(g("backup", "time") ?? "02:30")} onChange={(e) => setVal("backup", "time", e.target.value)} />
                    </Field>
                    <Field label={t("settings.backupKeep")}>{numInput("backup", "keep", 1, 365)}</Field>
                  </div>
                </div>
                <div className="mt-4">{saveButton("backup", ["enabled", "schedule", "time", "keep"])}</div>
              </Panel>

              <Panel
                title={t("settings.backupNowTitle")}
                description={t("settings.backupNowDesc")}
                actions={<Button variant="primary" icon={Plus} loading={creatingBackup} onClick={() => void createBackup()}>{creatingBackup ? t("settings.creatingBackup") : t("settings.createBackup")}</Button>}
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white/[0.02] px-3.5 py-2.5 text-xs">
                  <span className="text-muted">{t("settings.storageUsed")}</span>
                  <span className="tnum font-semibold text-fg">{formatBytes(backups.data?.backups_bytes ?? 0)}</span>
                </div>
                {backups.loading && !backups.data ? <LoadingBlock /> : (backups.data?.items ?? []).length === 0 ? (
                  <EmptyState icon={HardDrive} title={t("settings.noBackups")} description={t("settings.dangerHint")} />
                ) : (
                  <div className="overflow-hidden rounded-xl border border-line">
                    <div className="table-wrap">
                      <table className="table">
                        <thead><tr><th>{t("common.name")}</th><th>{t("settings.backupSize")}</th><th>{t("settings.backupTrigger")}</th><th>{t("common.status")}</th><th>{t("common.created")}</th><th /></tr></thead>
                        <tbody>
                          {(backups.data?.items ?? []).map((b) => (
                            <tr key={b.id}>
                              <td>
                                <div className="font-mono text-[0.68rem] text-fg" dir="ltr">{b.filename}</div>
                                {b.message ? <div className="mt-0.5 max-w-[260px] truncate text-[0.64rem] text-bad" title={b.message}>{b.message}</div> : null}
                              </td>
                              <td className="tnum whitespace-nowrap">{formatBytes(b.size_bytes)}</td>
                              <td><Badge tone="muted">{b.trigger_type === "manual" ? t("settings.manual") : t("settings.scheduled")}</Badge></td>
                              <td><StatusBadge status={b.status} /></td>
                              <td className="whitespace-nowrap text-[0.68rem] text-muted">{formatDateTime(b.created_at, lang)}</td>
                              <td>
                                <div className="flex justify-end gap-1">
                                  {b.status === "completed" ? (
                                    <Button size="sm" variant="secondary" icon={Download} onClick={() => void downloadFile(`/backups/${b.id}/download`, b.filename).catch((err) => toast.error(errMsg(err)))}>{t("settings.download")}</Button>
                                  ) : null}
                                  {b.status !== "running" ? (
                                    <Button size="sm" variant="ghost" icon={Trash2} className="text-bad!" onClick={() => setDeleteBackup(b)} aria-label={t("settings.deleteBackup")} />
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
                <p className="mt-3 text-[0.66rem] text-faint">{t("settings.dangerHint")} {t("settings.backupTimeHint")}</p>
              </Panel>
            </>
          ) : null}

          {/* SECURITY */}
          {tab === "security" ? (
            <Panel title={t("settings.securityTitle")} description={t("settings.securityDesc")}>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label={t("settings.sessionLifetime")}>{numInput("security", "session_lifetime_hours", 1, 720)}</Field>
                <Field label={t("settings.maxLoginAttempts")}>{numInput("security", "login_max_attempts", 3, 20)}</Field>
                <Field label={t("settings.loginWindow")}>{numInput("security", "login_window_minutes", 1, 1440)}</Field>
              </div>
              <div className="mt-4 rounded-xl border border-line bg-white/[0.02] px-3.5 py-3 text-[0.7rem] leading-6 text-muted">{t("settings.securityNote")}</div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                <Link href="/owner/security/?tab=owner" className="btn btn-secondary btn-sm"><KeyRound size={14} /> {t("security.passwordTitle")}</Link>
                <Button variant="primary" icon={Save} loading={savingGroup === "security"} onClick={() => void saveGroup("security", ["session_lifetime_hours", "login_max_attempts", "login_window_minutes"])}>{t("settings.saveSettings")}</Button>
              </div>
            </Panel>
          ) : null}

          {/* NOTIFICATIONS */}
          {tab === "notifications" ? (
            <Panel title={t("settings.notificationsTitle")} description={t("settings.notificationsDesc")}>
              <div className="space-y-2.5">
                {[
                  ["on_new_app", "settings.notifNewApp"],
                  ["on_sdk_connect", "settings.notifSdkConnect"],
                  ["on_key_rotated", "settings.notifKeyRotated"],
                  ["on_new_error", "settings.notifNewError"],
                  ["on_backup", "settings.notifBackup"],
                ].map(([key, labelKey]) => (
                  <div key={key}>{boolToggle("notifications", key, t(labelKey as TranslationKey))}</div>
                ))}
              </div>
              {saveButton("notifications", ["on_new_app", "on_sdk_connect", "on_key_rotated", "on_new_error", "on_backup"])}
            </Panel>
          ) : null}

          <p className="text-center text-[0.66rem] text-faint">{t("common.persian")} · English · ARION v{settingsApi.data.system.platform_version}</p>
        </div>
      ) : null}

      <ConfirmDialog
        open={deleteBackup !== null}
        onClose={() => setDeleteBackup(null)}
        onConfirm={() => void confirmDeleteBackup()}
        title={t("settings.confirmDeleteBackup")}
        description={deleteBackup?.filename}
        confirmLabel={t("common.delete")}
        danger
        loading={deletingBackup}
      />
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<AppShell><LoadingBlock /></AppShell>}>
      <SettingsContent />
    </Suspense>
  );
}
