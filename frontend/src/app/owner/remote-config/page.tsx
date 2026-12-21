"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Clock3,
  Code2,
  History,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Wrench,
} from "lucide-react";
import { cn, formatDateTime, formatNumber, formatRelative } from "@/lib/utils";
import { useApi } from "@/lib/hooks";
import { api, ApiError } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useApiErrorMessage, useToast } from "@/components/providers";
import type { TranslationKey } from "@/i18n/translations";
import type { Application } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { Badge, Button, CodeBlock, ConfirmDialog, CopyButton, EmptyState, ErrorBlock, Field, JsonBlock, LoadingBlock, Modal, PageHeader, Panel, Toggle } from "@/components/ui";

interface ConfigItem {
  key: string;
  value: unknown;
  type: "boolean" | "integer" | "number" | "string" | "json";
  description: string | null;
  version: number;
  updated_at: string;
  is_default_key: boolean;
}

interface HistoryItem {
  id: number;
  key: string;
  previous_value: unknown;
  new_value: unknown;
  previous_type: string | null;
  new_type: string | null;
  version: number;
  action: "created" | "updated" | "deleted";
  changed_by: string;
  changed_at: string;
}

interface ConfigResponse {
  app: { app_id: string; name: string; package_name: string; config_version: number; icon_url: string };
  version: number;
  items: ConfigItem[];
  history: HistoryItem[];
}

// ───────── Value editors ─────────

function FlagsEditor({ value, onChange }: { value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void }) {
  const { t } = useI18n();
  const entries = Object.entries(value ?? {});
  const [newKey, setNewKey] = useState("");
  return (
    <div className="space-y-2.5">
      {entries.length === 0 ? <p className="text-xs text-muted">{t("config.noFlags")}</p> : null}
      {entries.map(([k, v]) => (
        <div key={k} className="grid items-center gap-2 sm:grid-cols-12">
          <code className="code truncate sm:col-span-5" dir="ltr">{k}</code>
          <input
            className="input text-xs sm:col-span-6"
            dir="ltr"
            defaultValue={JSON.stringify(v)}
            onChange={(e) => {
              let parsed: unknown = e.target.value;
              try { parsed = JSON.parse(e.target.value); } catch { /* keep string */ }
              onChange({ ...value, [k]: parsed });
            }}
          />
          <Button size="sm" variant="ghost" icon={Trash2} className="text-bad! sm:col-span-1" onClick={() => { const next = { ...value }; delete next[k]; onChange(next); }} />
        </div>
      ))}
      <div className="flex gap-2 border-t border-line/70 pt-3">
        <input className="input text-xs" dir="ltr" placeholder={t("config.flagKey")} value={newKey} onChange={(e) => setNewKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))} />
        <Button size="sm" variant="secondary" icon={Plus} disabled={!newKey || newKey in value} onClick={() => { onChange({ ...value, [newKey]: true }); setNewKey(""); }}>{t("config.addFlag")}</Button>
      </div>
    </div>
  );
}

function RoutingEditor({ value, onChange }: { value: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  const { t } = useI18n();
  const entries = Object.entries(value ?? {});
  const [newKey, setNewKey] = useState("");
  return (
    <div className="space-y-2.5">
      {entries.map(([k, v]) => (
        <div key={k} className="grid items-center gap-2 sm:grid-cols-12">
          <code className="code truncate sm:col-span-5" dir="ltr">{k}</code>
          <select className="select text-xs sm:col-span-5" value={v} onChange={(e) => onChange({ ...value, [k]: e.target.value })}>
            <option value="tapsell">{t("ads.tapsell")}</option>
            <option value="arion">{t("ads.arion")}</option>
            <option value="none">{t("ads.none")}</option>
          </select>
          <Button size="sm" variant="ghost" icon={Trash2} className="text-bad! sm:col-span-2" onClick={() => { const next = { ...value }; delete next[k]; onChange(next); }} />
        </div>
      ))}
      <div className="flex gap-2 border-t border-line/70 pt-3">
        <input className="input text-xs" dir="ltr" placeholder="placement_key" value={newKey} onChange={(e) => setNewKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))} />
        <Button size="sm" variant="secondary" icon={Plus} disabled={!newKey || newKey in value} onClick={() => { onChange({ ...value, [newKey]: "arion" }); setNewKey(""); }}>{t("config.addPlacement")}</Button>
      </div>
    </div>
  );
}

function BrandingEditor({ value, onChange }: { value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void }) {
  const { t } = useI18n();
  const v = value ?? {};
  const variant = String(v.variant ?? "full");
  const theme = String(v.theme ?? "auto");
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("config.brandingVariant")}>
          <select className="select" value={variant} onChange={(e) => onChange({ ...v, variant: e.target.value })}>
            {(["full", "compact", "logo", "none"] as const).map((o) => <option key={o} value={o}>{t(`config.variant.${o}` as TranslationKey)}</option>)}
          </select>
        </Field>
        <Field label={t("config.brandingTheme")}>
          <select className="select" value={theme} onChange={(e) => onChange({ ...v, theme: e.target.value })}>
            {(["auto", "dark", "light"] as const).map((o) => <option key={o} value={o}>{t(`config.theme.${o}` as TranslationKey)}</option>)}
          </select>
        </Field>
      </div>
      <div className="space-y-2.5 rounded-xl border border-line bg-white/[0.02] p-3.5">
        <Toggle checked={v.show_on_about !== false} onChange={(next) => onChange({ ...v, show_on_about: next })} label={t("config.showOnAbout")} />
        <Toggle checked={Boolean(v.show_compact_footer)} onChange={(next) => onChange({ ...v, show_compact_footer: next })} label={t("config.showCompactFooter")} />
      </div>
      <div className="rounded-xl border border-linestrong bg-accent/[0.06] px-3.5 py-3 text-[0.72rem] leading-6 text-muted" dir="ltr">
        <div className="font-semibold text-fg">Powered by ARION</div>
        <div>(Amiraligrr Resource &amp; Infrastructure Operations Network)</div>
        <div className="italic text-faint">founded by Amiraligrr , for everyone , everywhere</div>
        <p className="mt-2 text-[0.66rem]">{t("config.brandingNote")}</p>
      </div>
    </div>
  );
}

function ValueEditor({
  configKey,
  type,
  value,
  onChange,
}: {
  configKey: string;
  type: ConfigItem["type"];
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const { t } = useI18n();
  const [jsonError, setJsonError] = useState<string | null>(null);

  if (configKey === "branding" && type === "json") {
    return <BrandingEditor value={(value as Record<string, unknown>) ?? {}} onChange={onChange} />;
  }
  if (configKey === "ad_placements" && type === "json") {
    return <RoutingEditor value={(value as Record<string, string>) ?? {}} onChange={onChange} />;
  }
  if (configKey === "feature_flags" && type === "json") {
    return <FlagsEditor value={(value as Record<string, unknown>) ?? {}} onChange={onChange} />;
  }
  if (type === "boolean") {
    return (
      <div className="rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
        <Toggle checked={Boolean(value)} onChange={onChange} label={value ? "true" : "false"} description={configKey === "maintenance_mode" ? (value ? t("config.maintenanceOn") : t("config.maintenanceOff")) : undefined} />
      </div>
    );
  }
  if (type === "integer" || type === "number") {
    return (
      <Field label={t("config.value")}>
        <input
          type="number"
          step={type === "integer" ? 1 : "any"}
          className="input"
          dir="ltr"
          value={typeof value === "number" ? value : ""}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") { onChange(null); return; }
            onChange(type === "integer" ? parseInt(raw, 10) : Number(raw));
          }}
        />
      </Field>
    );
  }
  if (type === "string") {
    if (configKey === "maintenance_message") {
      return (
        <Field label={t("config.value")}>
          <textarea className="textarea" rows={3} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
        </Field>
      );
    }
    return (
      <Field label={t("config.value")}>
        <input className="input" dir="ltr" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
      </Field>
    );
  }
  // generic json
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return (
    <Field label={t("config.value")} hint={t("config.jsonObjectHint")} error={jsonError ?? undefined}>
      <textarea
        className="textarea min-h-[180px] font-mono text-xs"
        dir="ltr"
        defaultValue={text}
        onChange={(e) => {
          try {
            onChange(JSON.parse(e.target.value));
            setJsonError(null);
          } catch {
            setJsonError(t("config.invalidJson"));
          }
        }}
      />
    </Field>
  );
}

function ConfigContent() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const searchParams = useSearchParams();
  const [appId, setAppId] = useState(searchParams.get("app") ?? "");
  const apps = useApi<{ items: Application[] }>("/apps");
  const config = useApi<ConfigResponse>(appId ? "/config" : null, { app_id: appId });
  const appsList = apps.data?.items ?? [];

  useEffect(() => {
    if (!appId && appsList.length > 0) {
      const preferred = searchParams.get("app");
      setAppId(preferred && appsList.some((a) => a.app_id === preferred) ? preferred : appsList[0].app_id);
    }
  }, [appId, appsList, searchParams]);

  const [editModal, setEditModal] = useState<{ open: boolean; item: ConfigItem | null }>({ open: false, item: null });
  const [editValue, setEditValue] = useState<unknown>(null);
  const [editNote, setEditNote] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [newType, setNewType] = useState<ConfigItem["type"]>("string");
  const [newValue, setNewValue] = useState<unknown>("");
  const [newDescription, setNewDescription] = useState("");
  const [newError, setNewError] = useState<string | null>(null);
  const [addSaving, setAddSaving] = useState(false);

  const [deleteItem, setDeleteItem] = useState<ConfigItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [historyKey, setHistoryKey] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  const items = config.data?.items ?? [];
  const history = useMemo(() => (config.data?.history ?? []).filter((h) => !historyKey || h.key === historyKey), [config.data, historyKey]);
  const app = config.data?.app;
  const refreshInterval = items.find((i) => i.key === "refresh_interval_seconds")?.value;
  const lastUpdated = useMemo(() => items.map((i) => i.updated_at).sort().reverse()[0] ?? null, [items]);
  const maintenanceItem = items.find((i) => i.key === "maintenance_mode");
  const sdkPreview = useMemo(() => {
    const cfg: Record<string, unknown> = {};
    items.forEach((i) => { cfg[i.key] = i.value; });
    return { data: { version: config.data?.version ?? 1, updated_at: lastUpdated, config: cfg } };
  }, [items, config.data, lastUpdated]);

  const saveItem = async () => {
    if (!editModal.item) return;
    setEditSaving(true);
    setEditError(null);
    try {
      await api(`/config/${appId}/${editModal.item.key}`, { method: "PUT", body: { value: editValue, note: editNote.trim() || null } });
      toast.success(t("config.saved"));
      setEditModal({ open: false, item: null });
      config.reload();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : t("error.generic"));
    } finally {
      setEditSaving(false);
    }
  };

  const quickToggle = async (item: ConfigItem) => {
    setTogglingKey(item.key);
    try {
      await api(`/config/${appId}/${item.key}`, { method: "PUT", body: { value: !Boolean(item.value) } });
      toast.success(t("config.saved"));
      config.reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setTogglingKey(null);
    }
  };

  const addKey = async () => {
    setNewError(null);
    if (!/^[a-z][a-z0-9_]{1,79}$/.test(newKey)) {
      setNewError(t("config.keyHint"));
      return;
    }
    setAddSaving(true);
    try {
      await api(`/config/${appId}/${newKey}`, { method: "PUT", body: { value: newValue, type: newType, description: newDescription.trim() || null } });
      toast.success(t("config.saved"));
      setAddOpen(false);
      setNewKey("");
      setNewType("string");
      setNewValue("");
      setNewDescription("");
      config.reload();
    } catch (err) {
      setNewError(err instanceof ApiError ? err.message : t("error.generic"));
    } finally {
      setAddSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteItem) return;
    setDeleting(true);
    try {
      await api(`/config/${appId}/${deleteItem.key}`, { method: "DELETE" });
      toast.success(t("config.saved"));
      setDeleteItem(null);
      config.reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setDeleting(false);
    }
  };

  const actionTone: Record<string, "ok" | "info" | "bad"> = { created: "ok", updated: "info", deleted: "bad" };

  return (
    <AppShell>
      <PageHeader
        title={t("config.title")}
        subtitle={t("config.subtitle")}
        actions={<Button variant="primary" icon={Plus} disabled={!appId} onClick={() => { setNewError(null); setAddOpen(true); }}>{t("config.addKey")}</Button>}
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <select className="select sm:w-72" value={appId} onChange={(e) => setAppId(e.target.value)}>
          <option value="">{t("config.selectAppPlaceholder")}</option>
          {appsList.map((a) => <option key={a.app_id} value={a.app_id}>{a.name} · {a.package_name}</option>)}
        </select>
        {app ? (
          <div className="flex flex-wrap items-center gap-2 text-[0.7rem]">
            <Badge tone="purple">{t("config.versionLabel")} v{config.data?.version}</Badge>
            <Badge tone="muted"><RefreshCw size={11} /> {String(refreshInterval ?? 900)} {t("config.seconds")}</Badge>
            <Badge tone="muted"><Clock3 size={11} /> {lastUpdated ? formatRelative(lastUpdated, lang) : "—"}</Badge>
          </div>
        ) : null}
      </div>

      {!appId ? (
        <div className="panel"><EmptyState icon={SlidersHorizontal} title={t("config.selectAppPlaceholder")} description={t("config.subtitle")} /></div>
      ) : config.loading && !config.data ? (
        <LoadingBlock />
      ) : config.error && !config.data ? (
        <ErrorBlock message={config.error.message} onRetry={config.reload} />
      ) : config.data ? (
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-8">
            {/* maintenance quick card */}
            {maintenanceItem ? (
              <div className={cn("panel flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between", maintenanceItem.value ? "border-warn/35" : "border-ok/20")}>
                <div className="flex items-start gap-3">
                  <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border", maintenanceItem.value ? "border-warn/30 bg-warn/10 text-warn" : "border-ok/25 bg-ok/10 text-ok")}>
                    <Wrench size={18} />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-fg">{t("config.maintenanceTitle", { state: maintenanceItem.value ? t("common.enabled") : t("common.disabled") })}</h3>
                    <p className="mt-1 text-xs text-muted">{maintenanceItem.value ? t("config.maintenanceOn") : t("config.maintenanceOff")}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge tone={maintenanceItem.value ? "warn" : "ok"}>{String(maintenanceItem.value)}</Badge>
                  <Toggle checked={Boolean(maintenanceItem.value)} disabled={togglingKey === "maintenance_mode"} onChange={() => void quickToggle(maintenanceItem)} label={t("config.quickToggle")} />
                </div>
              </div>
            ) : null}

            <Panel
              title={t("config.items")}
              description={t("config.itemsDesc")}
              actions={<Button size="sm" variant="secondary" icon={Code2} onClick={() => setPreviewOpen(true)}>{t("config.sdkPreview")}</Button>}
              bodyClassName="px-0! pb-0!"
            >
              {items.length === 0 ? (
                <EmptyState icon={KeyRound} title={t("config.noItems")} />
              ) : (
                <div className="divide-y divide-line/60">
                  {items.map((item) => (
                    <div key={item.key} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="rounded-md bg-accent/15 px-2 py-0.5 font-mono text-[0.74rem] font-semibold text-violet-200" dir="ltr">{item.key}</code>
                          <Badge tone={item.type === "boolean" ? "ok" : item.type === "json" ? "purple" : "info"}>{item.type}</Badge>
                          <Badge tone="muted">{item.is_default_key ? t("config.defaultKey") : t("config.custom")}</Badge>
                          <span className="font-mono text-[0.62rem] text-faint">v{item.version}</span>
                        </div>
                        {item.description ? <p className="mt-1.5 text-xs leading-6 text-muted">{item.description}</p> : null}
                        <div className="mt-2">
                          {item.type === "boolean" ? (
                            <Badge tone={item.value ? "ok" : "muted"}>{String(item.value)}</Badge>
                          ) : item.type === "json" ? (
                            <pre className="scroll-thin max-h-28 overflow-auto rounded-lg border border-line bg-black/15 px-2.5 py-2 font-mono text-[0.68rem] leading-5 text-muted" dir="ltr">{JSON.stringify(item.value, null, 1).length > 500 ? JSON.stringify(item.value).slice(0, 500) + "…" : JSON.stringify(item.value, null, 1)}</pre>
                          ) : (
                            <span className="font-mono text-xs text-fg" dir="ltr">{String(item.value)}</span>
                          )}
                        </div>
                        <div className="mt-1.5 text-[0.62rem] text-faint">{formatDateTime(item.updated_at, lang)}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button size="sm" variant="secondary" icon={Pencil} onClick={() => { setEditModal({ open: true, item }); setEditValue(item.value); setEditNote(""); setEditError(null); }}>{t("common.edit")}</Button>
                        <Button size="sm" variant="ghost" icon={Trash2} className="text-bad!" onClick={() => setDeleteItem(item)} aria-label={t("config.deleteKey")} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <div className="xl:col-span-4">
            <Panel
              className="sticky top-20"
              title={t("config.history")}
              description={t("config.historyDesc")}
              actions={<History size={15} className="text-accent" />}
            >
              <select className="select mb-3 h-9! text-xs" value={historyKey} onChange={(e) => setHistoryKey(e.target.value)}>
                <option value="">{t("config.allKeys")}</option>
                {Array.from(new Set((config.data.history ?? []).map((h) => h.key))).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
              {history.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted">{t("config.noHistory")}</p>
              ) : (
                <div className="relative space-y-0 border-s border-line ps-4">
                  {history.map((h) => (
                    <div key={h.id} className="relative pb-4 last:pb-0">
                      <span className="absolute -start-[1.32rem] top-1.5 h-2 w-2 rounded-full border border-accent bg-panelsolid" />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={actionTone[h.action] ?? "muted"}>{t(`config.actions.${h.action}` as TranslationKey)}</Badge>
                        <code className="font-mono text-[0.7rem] text-fg" dir="ltr">{h.key}</code>
                        <span className="ms-auto text-[0.62rem] text-faint">{formatRelative(h.changed_at, lang)}</span>
                      </div>
                      <div className="mt-1.5 rounded-lg border border-line bg-white/[0.02] px-2.5 py-2 text-[0.66rem]">
                        {h.action !== "created" ? (
                          <div className="flex gap-1.5 text-muted"><span className="shrink-0 text-faint">{t("config.previous")}:</span><span className="truncate font-mono" dir="ltr">{JSON.stringify(h.previous_value)}</span></div>
                        ) : null}
                        {h.action !== "deleted" ? (
                          <div className="mt-0.5 flex gap-1.5 text-fg"><span className="shrink-0 text-faint">{t("config.newValue")}:</span><span className="truncate font-mono" dir="ltr">{JSON.stringify(h.new_value)}</span></div>
                        ) : null}
                      </div>
                      <div className="mt-1 text-[0.62rem] text-faint">{h.changed_by} · v{h.version}</div>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-3 border-t border-line/70 pt-2.5 text-[0.64rem] text-faint">{t("config.showingHistory", { count: formatNumber(history.length, lang) })}</p>
            </Panel>
          </div>
        </div>
      ) : null}

      {/* Edit value modal */}
      <Modal
        open={editModal.open}
        onClose={() => setEditModal({ open: false, item: null })}
        title={`${t("config.editValue")} · ${editModal.item?.key ?? ""}`}
        subtitle={editModal.item?.description ?? undefined}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditModal({ open: false, item: null })} disabled={editSaving}>{t("common.cancel")}</Button>
            <Button variant="primary" icon={Save} loading={editSaving} onClick={() => void saveItem()}>{t("config.save")}</Button>
          </>
        }
      >
        {editModal.item ? (
          <div className="space-y-4">
            {editError ? <div className="rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-xs text-bad">{editError}</div> : null}
            <ValueEditor configKey={editModal.item.key} type={editModal.item.type} value={editValue} onChange={setEditValue} />
            <Field label={t("config.note")}>
              <input className="input text-xs" value={editNote} onChange={(e) => setEditNote(e.target.value)} placeholder={t("config.note")} />
            </Field>
            <p className="text-[0.66rem] text-faint">{t("config.deleteKeyDesc")}</p>
          </div>
        ) : null}
      </Modal>

      {/* Add key modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={t("config.addKey")}
        subtitle={t("config.keyHint")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)} disabled={addSaving}>{t("common.cancel")}</Button>
            <Button variant="primary" icon={Save} loading={addSaving} onClick={() => void addKey()}>{t("common.save")}</Button>
          </>
        }
      >
        <div className="space-y-4">
          {newError ? <div className="rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-xs text-bad">{newError}</div> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("config.key")} required hint={t("config.keyHint")}>
              <input className="input font-mono text-xs" dir="ltr" value={newKey} onChange={(e) => setNewKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))} placeholder={t("config.keyPlaceholder")} />
            </Field>
            <Field label={t("config.type")}>
              <select
                className="select"
                value={newType}
                onChange={(e) => {
                  const nt = e.target.value as ConfigItem["type"];
                  setNewType(nt);
                  setNewValue(nt === "boolean" ? false : nt === "integer" || nt === "number" ? 0 : nt === "json" ? {} : "");
                }}
              >
                <option value="string">{t("config.string")}</option>
                <option value="boolean">{t("config.boolean")}</option>
                <option value="integer">{t("config.integer")}</option>
                <option value="number">{t("config.number")}</option>
                <option value="json">{t("config.json")}</option>
              </select>
            </Field>
          </div>
          <ValueEditor configKey={newKey} type={newType} value={newValue} onChange={setNewValue} />
          <Field label={t("config.description")}>
            <input className="input text-xs" value={newDescription} onChange={(e) => setNewDescription(e.target.value)} placeholder={t("common.optional")} />
          </Field>
        </div>
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={deleteItem !== null}
        onClose={() => setDeleteItem(null)}
        onConfirm={() => void confirmDelete()}
        title={t("config.deleteKeyConfirm", { key: deleteItem?.key ?? "" })}
        description={
          <div className="space-y-2">
            <p>{t("config.deleteKeyDesc")}</p>
            {deleteItem?.is_default_key ? <p className="rounded-xl border border-warn/30 bg-warn/10 px-3 py-2.5 text-warn">{t("config.deleteDefaultWarning")}</p> : null}
          </div>
        }
        confirmLabel={t("config.confirmDelete")}
        danger
        loading={deleting}
      />

      {/* SDK preview modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={t("config.sdkPreview")}
        subtitle={t("config.sdkPreviewDesc")}
        size="lg"
        footer={
          <>
            <CopyButton text={JSON.stringify(sdkPreview, null, 2)} label={t("common.copy")} />
            <Button onClick={() => setPreviewOpen(false)}>{t("common.close")}</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white/[0.02] px-3.5 py-2.5 text-xs">
            <code className="font-mono text-[0.7rem] text-violet-200" dir="ltr">GET {typeof window !== "undefined" ? window.location.origin : ""}/api/v1/sdk/config</code>
            <CopyButton text={`${typeof window !== "undefined" ? window.location.origin : ""}/api/v1/sdk/config`} label={t("config.copyEndpoint")} size="sm" variant="ghost" />
          </div>
          <JsonBlock value={sdkPreview} className="max-h-[55vh] overflow-y-auto" />
        </div>
      </Modal>
    </AppShell>
  );
}

export default function RemoteConfigPage() {
  return (
    <Suspense fallback={<AppShell><LoadingBlock /></AppShell>}>
      <ConfigContent />
    </Suspense>
  );
}
