"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ExternalLink, ImagePlus, LayoutGrid, Pencil, Plus, Trash2 } from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";
import { useApi } from "@/lib/hooks";
import { api, ApiError, readFileAsDataUrl } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useApiErrorMessage, useToast } from "@/components/providers";
import type { TranslationKey } from "@/i18n/translations";
import type { Application } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { Badge, Button, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader, Panel, StatusBadge, Toggle } from "@/components/ui";

const CATEGORIES = ["game", "utility", "productivity", "lifestyle", "education", "finance", "health", "social", "entertainment", "other"];
const RELEASE_STATUSES = ["released", "beta", "coming_soon", "hidden"] as const;

function CatalogEditModal({ open, onClose, app, onSaved }: { open: boolean; onClose: () => void; app: Application | null; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [form, setForm] = useState({ description: "", category: "other", current_version: "", myket_url: "", bazaar_url: "", website_url: "", release_status: "released", sort_order: "0", catalog_listed: true });
  const [icon, setIcon] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!open || !app) return;
    setErrors({});
    setIcon(null);
    setForm({
      description: app.description ?? "",
      category: app.category,
      current_version: app.current_version,
      myket_url: app.myket_url ?? "",
      bazaar_url: app.bazaar_url ?? "",
      website_url: app.website_url ?? "",
      release_status: app.release_status,
      sort_order: String(app.sort_order ?? 0),
      catalog_listed: app.catalog_listed,
    });
  }, [open, app]);

  if (!app) return null;
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      const body: Record<string, unknown> = {
        description: form.description.trim() || null,
        category: form.category,
        current_version: form.current_version.trim(),
        myket_url: form.myket_url.trim() || null,
        bazaar_url: form.bazaar_url.trim() || null,
        website_url: form.website_url.trim() || null,
        release_status: form.release_status,
        sort_order: Number(form.sort_order || 0),
        catalog_listed: form.catalog_listed,
      };
      if (icon) body.icon = icon;
      await api(`/our-apps/${app.app_id}`, { method: "PATCH", body });
      toast.success(t("catalog.updated"));
      onSaved();
      onClose();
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
      title={t("catalog.editCatalog")}
      subtitle={app.name}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>{t("catalog.save")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("catalog.releaseStatus")}>
            <select className="select" value={form.release_status} onChange={(e) => set("release_status", e.target.value)}>
              {RELEASE_STATUSES.map((s) => <option key={s} value={s}>{t(`catalog.${s === "coming_soon" ? "comingSoon" : s}` as TranslationKey)}</option>)}
            </select>
          </Field>
          <Field label={t("catalog.order")}>
            <input type="number" min={0} className="input text-xs" dir="ltr" value={form.sort_order} onChange={(e) => set("sort_order", e.target.value)} />
          </Field>
          <Field label={t("apps.category")}>
            <select className="select" value={form.category} onChange={(e) => set("category", e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`apps.category.${c}` as TranslationKey)}</option>)}
            </select>
          </Field>
          <Field label={t("catalog.version")} error={errors.current_version}>
            <input className="input font-mono text-xs" dir="ltr" value={form.current_version} onChange={(e) => set("current_version", e.target.value)} />
          </Field>
        </div>
        <Field label={t("catalog.description")} error={errors.description}>
          <textarea className="textarea" rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t("catalog.myket")} error={errors.myket_url}>
            <input className="input text-xs" dir="ltr" value={form.myket_url} onChange={(e) => set("myket_url", e.target.value)} placeholder="https://myket.ir/..." />
          </Field>
          <Field label={t("catalog.bazaar")} error={errors.bazaar_url}>
            <input className="input text-xs" dir="ltr" value={form.bazaar_url} onChange={(e) => set("bazaar_url", e.target.value)} placeholder="https://cafebazaar.ir/..." />
          </Field>
          <Field label={t("catalog.website")} error={errors.website_url}>
            <input className="input text-xs" dir="ltr" value={form.website_url} onChange={(e) => set("website_url", e.target.value)} placeholder="https://..." />
          </Field>
        </div>
        <div className="grid items-center gap-4 sm:grid-cols-2">
          <Field label={t("catalog.icon")}>
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={icon ?? app.icon_url} alt="" className="h-12 w-12 rounded-xl border border-line object-cover" />
              <label className="btn btn-secondary btn-sm cursor-pointer">
                <ImagePlus size={14} /> {t("apps.chooseImage")}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setIcon(await readFileAsDataUrl(f, 512)); } catch (err) { toast.error((err as Error).message); } }} />
              </label>
              {icon ? <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setIcon(null)}>{t("apps.removeImage")}</Button> : null}
            </div>
          </Field>
          <div className="rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
            <Toggle checked={form.catalog_listed} onChange={(v) => set("catalog_listed", v)} label={t("catalog.catalogVisibility")} description={t("catalog.listedHint")} />
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default function OurAppsPage() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const catalog = useApi<{ items: Application[] }>("/our-apps");
  const [editApp, setEditApp] = useState<Application | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);

  const items = catalog.data?.items ?? [];
  const sorted = useMemo(() => [...items].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)), [items]);
  const preview = useMemo(
    () => sorted.filter((a) => a.status === "active" && a.catalog_listed && a.release_status !== "hidden"),
    [sorted],
  );

  const patch = async (app: Application, body: Record<string, unknown>, okMessage?: string) => {
    setBusyId(app.app_id);
    try {
      await api(`/our-apps/${app.app_id}`, { method: "PATCH", body });
      if (okMessage) toast.success(okMessage);
      catalog.reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  };

  const move = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sorted.length) return;
    const ids = sorted.map((a) => a.app_id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setOrdering(true);
    try {
      await api("/our-apps/order", { method: "PUT", body: { ids } });
      toast.success(t("catalog.orderUpdated"));
      catalog.reload();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setOrdering(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        title={t("catalog.title")}
        subtitle={t("catalog.subtitle")}
        actions={<Link href="/owner/apps/new/" className="btn btn-primary"><Plus size={16} /> {t("apps.register")}</Link>}
      />

      <div className="mb-5 rounded-2xl border border-line bg-accent/[0.06] px-4 py-3 text-xs leading-6 text-muted">
        <LayoutGrid size={14} className="me-1.5 inline text-accent" />
        {t("catalog.note")}
      </div>

      {catalog.loading && !catalog.data ? (
        <LoadingBlock />
      ) : catalog.error && !catalog.data ? (
        <ErrorBlock message={catalog.error.message} onRetry={catalog.reload} />
      ) : sorted.length === 0 ? (
        <div className="panel">
          <EmptyState icon={LayoutGrid} title={t("catalog.noApps")} description={t("catalog.noAppsDesc")} action={<Link href="/owner/apps/new/" className="btn btn-primary"><Plus size={16} /> {t("catalog.registerFirst")}</Link>} />
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="space-y-3 xl:col-span-8">
            {sorted.map((app, index) => (
              <div key={app.app_id} className="panel flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                <div className="flex items-center gap-2 sm:flex-col">
                  <button type="button" disabled={index === 0 || ordering} onClick={() => void move(index, -1)} className="btn btn-secondary btn-icon h-8! w-8!" aria-label={t("catalog.moveUp")}>
                    <ArrowUp size={14} />
                  </button>
                  <span className="tnum w-6 text-center text-xs font-bold text-faint">{index + 1}</span>
                  <button type="button" disabled={index === sorted.length - 1 || ordering} onClick={() => void move(index, 1)} className="btn btn-secondary btn-icon h-8! w-8!" aria-label={t("catalog.moveDown")}>
                    <ArrowDown size={14} />
                  </button>
                </div>

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={app.icon_url} alt="" className="h-14 w-14 shrink-0 rounded-2xl border border-line object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-fg">{app.name}</h3>
                    <StatusBadge status={app.release_status} />
                    {app.status === "disabled" ? <Badge tone="bad">{t("status.disabled")}</Badge> : null}
                    <Badge tone="muted">v{app.current_version}</Badge>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[0.68rem] text-faint" dir="ltr">{app.package_name}</div>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-muted">{app.description || "—"}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-[0.66rem]">
                    {app.myket_url ? <a href={app.myket_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">{t("catalog.myket")} <ExternalLink size={11} /></a> : null}
                    {app.bazaar_url ? <a href={app.bazaar_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">{t("catalog.bazaar")} <ExternalLink size={11} /></a> : null}
                    {app.website_url ? <a href={app.website_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">{t("catalog.website")} <ExternalLink size={11} /></a> : null}
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:w-44">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white/[0.02] px-3 py-2">
                    <span className="text-[0.68rem] text-muted">{t("catalog.listed")}</span>
                    <Toggle checked={app.catalog_listed} disabled={busyId === app.app_id} onChange={(v) => void patch(app, { catalog_listed: v }, t("catalog.updated"))} />
                  </div>
                  <select
                    className="select h-9! text-xs"
                    value={app.release_status}
                    disabled={busyId === app.app_id}
                    onChange={(e) => void patch(app, { release_status: e.target.value }, t("catalog.updated"))}
                  >
                    {RELEASE_STATUSES.map((s) => <option key={s} value={s}>{t(`catalog.${s === "coming_soon" ? "comingSoon" : s}` as TranslationKey)}</option>)}
                  </select>
                  <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditApp(app)}>{t("common.edit")}</Button>
                </div>
              </div>
            ))}
          </div>

          <div className="xl:col-span-4">
            <Panel className="sticky top-20" title={t("catalog.preview")} description={t("catalog.previewDesc")}>
              {preview.length === 0 ? (
                <p className="text-xs text-muted">{t("catalog.emptyPreview")}</p>
              ) : (
                <div className="space-y-3">
                  {preview.map((app) => (
                    <div key={app.app_id} className="flex items-start gap-3 rounded-xl border border-line bg-white/[0.02] p-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={app.icon_url} alt="" className="h-11 w-11 shrink-0 rounded-xl border border-line object-cover" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-fg">{app.name}</span>
                          <StatusBadge status={app.release_status} />
                        </div>
                        <p className="mt-1 line-clamp-2 text-[0.68rem] leading-5 text-muted">{app.description || "—"}</p>
                        <div className="mt-1.5 flex items-center justify-between text-[0.62rem] text-faint">
                          <span>v{app.current_version} · {t(`apps.category.${app.category}` as TranslationKey)}</span>
                          <span className="font-mono" dir="ltr">{app.app_id}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="rounded-xl border border-dashed border-line px-3 py-2.5 text-center text-[0.64rem] text-faint">
                    GET /api/v1/sdk/our-apps · {formatNumber(preview.length, lang)} {t("common.results")}
                  </div>
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}

      <CatalogEditModal open={editApp !== null} onClose={() => setEditApp(null)} app={editApp} onSaved={catalog.reload} />
    </AppShell>
  );
}
