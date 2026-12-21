"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  BarChart3,
  Eye,
  ImagePlus,
  Megaphone,
  MousePointerClick,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  cn,
  daysAgoUtc,
  formatDateTime,
  formatDecimal,
  formatNumber,
  fromLocalInputValue,
  toLocalInputValue,
  todayUtc,
  truncateMiddle,
} from "@/lib/utils";
import { useApi } from "@/lib/hooks";
import { api, ApiError, readFileAsDataUrl } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useApiErrorMessage, useToast } from "@/components/providers";
import type { TranslationKey } from "@/i18n/translations";
import type { Application } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { ActivityChart, ProgressBar } from "@/components/charts";
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader, Panel, StatCard, StatusBadge, Toggle } from "@/components/ui";

interface PlacementDraft {
  key: string;
  daily_cap: string;
  session_cap: string;
}

interface CampaignStats {
  impressions: number;
  clicks: number;
  ctr: number;
  reach: number;
}

interface Campaign {
  id: number;
  name: string;
  title: string;
  description: string | null;
  image_url: string | null;
  destination_type: "app" | "url";
  destination_app_id: number | null;
  destination_app: { id: number; app_id: string; name: string; icon_url: string } | null;
  destination_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  priority: number;
  active: boolean;
  effective_status: string;
  impression_limit: number | null;
  sources: Array<{ id: number; app_id: string; name: string; icon_url: string }>;
  placements: Array<{ key: string; daily_cap: number | null; session_cap: number | null }>;
  stats: CampaignStats;
  created_at: string;
  updated_at: string;
}

interface CampaignDetail extends Campaign {
  range: { from: string; to: string };
  series: Array<{ date: string; impressions: number; clicks: number }>;
  placement_stats: Array<{ placement: string; impressions: number; clicks: number; ctr: number }>;
}

interface Performance {
  range: { from: string; to: string };
  totals: { impressions: number; clicks: number; ctr: number; reach: number; active_campaigns: number; total_campaigns: number };
  series: Array<{ date: string; impressions: number; clicks: number }>;
  placements: Array<{ placement: string; impressions: number; clicks: number; ctr: number; reach: number }>;
  campaigns: Array<{ id: number; name: string; title: string; effective_status: string; priority: number; impressions: number; clicks: number; ctr: number; reach: number; impression_limit: number | null }>;
}

interface CampaignFormState {
  name: string;
  title: string;
  description: string;
  destination_type: "app" | "url";
  destination_app_id: string;
  destination_url: string;
  source_app_ids: number[];
  placements: PlacementDraft[];
  starts_at: string;
  ends_at: string;
  priority: string;
  impression_limit: string;
  active: boolean;
  image: string | null;
  existingImage: string | null;
}

function emptyCampaignForm(defaultAppId?: number): CampaignFormState {
  return {
    name: "",
    title: "",
    description: "",
    destination_type: "app",
    destination_app_id: defaultAppId ? String(defaultAppId) : "",
    destination_url: "",
    source_app_ids: defaultAppId ? [defaultAppId] : [],
    placements: [{ key: "home_native", daily_cap: "3", session_cap: "1" }],
    starts_at: "",
    ends_at: "",
    priority: "0",
    impression_limit: "",
    active: true,
    image: null,
    existingImage: null,
  };
}

function CampaignFormModal({
  open,
  onClose,
  campaign,
  apps,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  campaign: Campaign | null;
  apps: Application[];
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [form, setForm] = useState<CampaignFormState>(emptyCampaignForm());
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setLocalError(null);
    if (campaign) {
      setForm({
        name: campaign.name,
        title: campaign.title,
        description: campaign.description ?? "",
        destination_type: campaign.destination_type,
        destination_app_id: campaign.destination_app_id ? String(campaign.destination_app_id) : "",
        destination_url: campaign.destination_url ?? "",
        source_app_ids: campaign.sources.map((s) => s.id),
        placements: campaign.placements.map((p) => ({ key: p.key, daily_cap: p.daily_cap !== null ? String(p.daily_cap) : "", session_cap: p.session_cap !== null ? String(p.session_cap) : "" })),
        starts_at: toLocalInputValue(campaign.starts_at),
        ends_at: toLocalInputValue(campaign.ends_at),
        priority: String(campaign.priority),
        impression_limit: campaign.impression_limit !== null ? String(campaign.impression_limit) : "",
        active: campaign.active,
        image: null,
        existingImage: campaign.image_url,
      });
    } else {
      setForm(emptyCampaignForm(apps[0]?.id));
    }
  }, [open, campaign, apps]);

  const set = <K extends keyof CampaignFormState>(k: K, v: CampaignFormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const toggleSource = (id: number) => {
    set("source_app_ids", form.source_app_ids.includes(id) ? form.source_app_ids.filter((x) => x !== id) : [...form.source_app_ids, id]);
  };

  const save = async () => {
    setLocalError(null);
    if (!form.name.trim() || !form.title.trim()) {
      setLocalError(t("apps.required"));
      return;
    }
    if (form.source_app_ids.length === 0) {
      setLocalError(t("ads.selectApps"));
      return;
    }
    if (form.placements.length === 0 || form.placements.some((p) => !/^[a-z][a-z0-9_]{1,63}$/.test(p.key))) {
      setLocalError(t("ads.selectPlacement"));
      return;
    }
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        title: form.title.trim(),
        description: form.description.trim() || null,
        destination_type: form.destination_type,
        destination_app_id: form.destination_type === "app" ? Number(form.destination_app_id) : null,
        destination_url: form.destination_type === "url" ? form.destination_url.trim() : null,
        source_app_ids: form.source_app_ids,
        placements: form.placements.map((p) => ({
          key: p.key.trim(),
          daily_cap: p.daily_cap.trim() === "" ? null : Number(p.daily_cap),
          session_cap: p.session_cap.trim() === "" ? null : Number(p.session_cap),
        })),
        starts_at: fromLocalInputValue(form.starts_at),
        ends_at: fromLocalInputValue(form.ends_at),
        priority: Number(form.priority || 0),
        impression_limit: form.impression_limit.trim() === "" ? null : Number(form.impression_limit),
        active: form.active,
      };
      if (form.image) body.image = form.image;
      if (campaign) {
        await api(`/ads/campaigns/${campaign.id}`, { method: "PATCH", body });
        toast.success(t("ads.campaignUpdated"));
      } else {
        await api("/ads/campaigns", { method: "POST", body });
        toast.success(t("ads.campaignCreated"));
      }
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors());
        setLocalError(err.message);
      } else {
        setLocalError(t("error.generic"));
      }
    } finally {
      setSaving(false);
    }
  };

  const updatePlacement = (i: number, patch: Partial<PlacementDraft>) => set("placements", form.placements.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={campaign ? t("ads.editCampaign") : t("ads.createCampaign")}
      subtitle={t("ads.subtitle")}
      size="xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>{t("ads.saveCampaign")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {localError ? <div className="rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-xs text-bad">{localError}</div> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("ads.campaignName")} required error={errors.name}>
            <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder={t("ads.campaignNamePlaceholder")} />
          </Field>
          <Field label={t("ads.campaignTitle")} required error={errors.title}>
            <input className="input" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder={t("ads.campaignTitlePlaceholder")} />
          </Field>
        </div>
        <Field label={t("ads.campaignDescription")} error={errors.description}>
          <textarea className="textarea" rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} />
        </Field>

        <Field label={t("ads.image")} hint={t("ads.imageHint")}>
          <div className="flex items-center gap-3">
            {form.image || form.existingImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.image ?? form.existingImage ?? ""} alt="" className="h-14 w-24 rounded-xl border border-line object-cover" />
            ) : (
              <div className="flex h-14 w-24 items-center justify-center rounded-xl border border-dashed border-linestrong bg-white/[0.02] text-faint"><ImagePlus size={18} /></div>
            )}
            <label className="btn btn-secondary btn-sm cursor-pointer">
              <ImagePlus size={14} /> {t("apps.chooseImage")}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try { set("image", await readFileAsDataUrl(file, 512)); } catch (err) { toast.error((err as Error).message); }
                }}
              />
            </label>
            {form.image ? <Button size="sm" variant="ghost" icon={Trash2} onClick={() => set("image", null)}>{t("apps.removeImage")}</Button> : null}
          </div>
        </Field>

        <div className="grid gap-4 rounded-2xl border border-line bg-white/[0.02] p-4 sm:grid-cols-2">
          <Field label={t("ads.destinationType")}>
            <select className="select" value={form.destination_type} onChange={(e) => set("destination_type", e.target.value as "app" | "url")}>
              <option value="app">{t("ads.destinationApp")}</option>
              <option value="url">{t("ads.destinationUrl")}</option>
            </select>
          </Field>
          {form.destination_type === "app" ? (
            <Field label={t("ads.destinationApp")} required error={errors.destination_app_id}>
              <select className="select" value={form.destination_app_id} onChange={(e) => set("destination_app_id", e.target.value)}>
                <option value="">—</option>
                {apps.map((a) => <option key={a.id} value={String(a.id)}>{a.name}</option>)}
              </select>
            </Field>
          ) : (
            <Field label={t("ads.destinationUrlLabel")} required error={errors.destination_url}>
              <input className="input text-xs" dir="ltr" value={form.destination_url} onChange={(e) => set("destination_url", e.target.value)} placeholder="https://example.com" />
            </Field>
          )}
        </div>

        <div>
          <div className="label">{t("ads.sourceApps")} <span className="text-bad">*</span></div>
          <p className="mb-2 text-[0.68rem] text-faint">{t("ads.sourceAppsHint")}</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {apps.map((a) => {
              const checked = form.source_app_ids.includes(a.id);
              return (
                <button type="button" key={a.id} onClick={() => toggleSource(a.id)} className={cn("flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-start text-xs transition", checked ? "border-accent/45 bg-accent/10 text-fg" : "border-line bg-white/[0.02] text-muted hover:border-linestrong")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.icon_url} alt="" className="h-7 w-7 rounded-lg border border-line object-cover" />
                  <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
                  <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[0.6rem]", checked ? "border-accent bg-accent text-white" : "border-linestrong")}>{checked ? "✓" : ""}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <div>
              <div className="label !mb-0">{t("ads.placementsTitle")} <span className="text-bad">*</span></div>
              <p className="mt-0.5 text-[0.68rem] text-faint">{t("ads.placementsHint")}</p>
            </div>
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => set("placements", [...form.placements, { key: "", daily_cap: "", session_cap: "" }])}>{t("ads.addPlacement")}</Button>
          </div>
          <div className="space-y-2">
            {form.placements.map((p, i) => (
              <div key={i} className="grid items-end gap-2 rounded-xl border border-line bg-white/[0.02] p-3 sm:grid-cols-12">
                <Field label={t("ads.placementKey")} className="sm:col-span-4">
                  <input className="input font-mono text-xs" dir="ltr" value={p.key} onChange={(e) => updatePlacement(i, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} placeholder="home_native" />
                </Field>
                <Field label={t("ads.dailyCap")} className="sm:col-span-3">
                  <input type="number" min={1} max={1000} className="input text-xs" dir="ltr" value={p.daily_cap} onChange={(e) => updatePlacement(i, { daily_cap: e.target.value })} placeholder={t("ads.unlimited")} />
                </Field>
                <Field label={t("ads.sessionCap")} className="sm:col-span-3">
                  <input type="number" min={1} max={1000} className="input text-xs" dir="ltr" value={p.session_cap} onChange={(e) => updatePlacement(i, { session_cap: e.target.value })} placeholder={t("ads.unlimited")} />
                </Field>
                <div className="sm:col-span-2">
                  <Button size="sm" variant="ghost" icon={Trash2} className="text-bad!" disabled={form.placements.length <= 1} onClick={() => set("placements", form.placements.filter((_, idx) => idx !== i))} aria-label={t("dynamic.removeField")} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t("ads.startsAt")} error={errors.starts_at}>
            <input type="datetime-local" className="input text-xs" dir="ltr" value={form.starts_at} onChange={(e) => set("starts_at", e.target.value)} />
          </Field>
          <Field label={t("ads.endsAt")} error={errors.ends_at}>
            <input type="datetime-local" className="input text-xs" dir="ltr" value={form.ends_at} onChange={(e) => set("ends_at", e.target.value)} />
          </Field>
          <Field label={t("ads.priority")} error={errors.priority}>
            <input type="number" min={0} max={1000} className="input text-xs" dir="ltr" value={form.priority} onChange={(e) => set("priority", e.target.value)} />
          </Field>
          <Field label={t("ads.impressionLimit")} hint={t("ads.unlimited")} error={errors.impression_limit}>
            <input type="number" min={1} className="input text-xs" dir="ltr" value={form.impression_limit} onChange={(e) => set("impression_limit", e.target.value)} placeholder={t("ads.unlimited")} />
          </Field>
        </div>

        <div className="rounded-xl border border-line bg-white/[0.02] px-3.5 py-3">
          <Toggle checked={form.active} onChange={(v) => set("active", v)} label={t("ads.activeLabel")} description={t("ads.statusPaused") + " / " + t("ads.statusActive")} />
        </div>
      </div>
    </Modal>
  );
}

function AdsContent() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const searchParams = useSearchParams();
  const [formModal, setFormModal] = useState<{ open: boolean; campaign: Campaign | null }>({ open: false, campaign: null });
  const [detailId, setDetailId] = useState<number | null>(searchParams.get("campaign") ? Number(searchParams.get("campaign")) : null);
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [refresh, setRefresh] = useState(0);

  const perfQuery = useMemo(() => ({ from: daysAgoUtc(13), to: todayUtc() }), []);
  const performance = useApi<Performance>("/ads/performance", perfQuery);
  const campaigns = useApi<{ items: Campaign[] }>("/ads/campaigns", `r=${refresh}`);
  const placements = useApi<{ note: string; apps: Array<{ app_id: string; name: string; icon_url: string; placements: Record<string, string> }> }>("/ads/placements");
  const apps = useApi<{ items: Application[] }>("/apps");
  const detail = useApi<CampaignDetail>(detailId ? `/ads/campaigns/${detailId}` : null);

  const reloadAll = () => {
    campaigns.reload();
    performance.reload();
    setRefresh((r) => r + 1);
  };

  const toggle = async (c: Campaign) => {
    setTogglingId(c.id);
    try {
      await api(`/ads/campaigns/${c.id}/toggle`, { method: "POST", body: { active: !c.active } });
      toast.success(c.active ? t("ads.pausedSuccess") : t("ads.resumedSuccess"));
      reloadAll();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/ads/campaigns/${deleteTarget.id}`, { method: "DELETE" });
      toast.success(t("ads.campaignDeleted"));
      setDeleteTarget(null);
      if (detailId === deleteTarget.id) setDetailId(null);
      reloadAll();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setDeleting(false);
    }
  };

  const items = campaigns.data?.items ?? [];
  const perf = performance.data;

  return (
    <AppShell>
      <PageHeader
        title={t("ads.title")}
        subtitle={t("ads.subtitle")}
        actions={<Button variant="primary" icon={Plus} onClick={() => setFormModal({ open: true, campaign: null })}>{t("ads.newCampaign")}</Button>}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label={t("ads.impressions")} value={formatNumber(perf?.totals.impressions ?? 0, lang)} icon={Eye} tone="purple" loading={performance.loading} />
        <StatCard label={t("ads.clicks")} value={formatNumber(perf?.totals.clicks ?? 0, lang)} icon={MousePointerClick} tone="info" loading={performance.loading} />
        <StatCard label={t("ads.ctr")} value={`${formatDecimal(perf?.totals.ctr ?? 0, lang, 2)}%`} icon={TrendingUp} tone="ok" loading={performance.loading} hint={t("ads.period")} />
        <StatCard label={t("ads.reach")} value={formatNumber(perf?.totals.reach ?? 0, lang)} icon={Users} tone="warn" loading={performance.loading} hint={t("ads.period")} />
        <StatCard label={t("ads.activeCampaigns")} value={`${formatNumber(perf?.totals.active_campaigns ?? 0, lang)} / ${formatNumber(perf?.totals.total_campaigns ?? 0, lang)}`} icon={Megaphone} tone="purple" loading={performance.loading} hint={t("overview.activeCampaigns")} />
      </div>

      <div className="mb-5 grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-7" title={t("ads.performance")} description={t("ads.performanceDesc")}>
          <div className="mb-2 flex flex-wrap gap-4 text-[0.7rem] text-muted">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#a855f7]" /> {t("ads.impressions")}</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#38bdf8]" /> {t("ads.clicks")}</span>
          </div>
          {perf && perf.series.length > 0 ? (
            <ActivityChart
              data={perf.series as unknown as Array<Record<string, unknown>>}
              series={[
                { key: "impressions", label: t("ads.impressions"), color: "#a855f7" },
                { key: "clicks", label: t("ads.clicks"), color: "#38bdf8" },
              ]}
              height={250}
            />
          ) : (
            <EmptyState icon={BarChart3} title={t("common.noData")} />
          )}
          {perf && perf.placements.length > 0 ? (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {perf.placements.map((p) => (
                <div key={p.placement} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white/[0.02] px-3 py-2.5 text-xs">
                  <code className="code">{p.placement}</code>
                  <span className="tnum text-muted">{formatNumber(p.impressions, lang)} / {formatNumber(p.clicks, lang)} / {formatDecimal(p.ctr, lang, 1)}%</span>
                </div>
              ))}
            </div>
          ) : null}
        </Panel>

        <Panel className="xl:col-span-5" title={t("ads.placementRouting")} description={t("ads.routingNote")}>
          <div className="space-y-3">
            {(placements.data?.apps ?? []).filter((a) => Object.keys(a.placements).length > 0).map((a) => (
              <div key={a.app_id} className="rounded-xl border border-line bg-white/[0.02] p-3">
                <div className="mb-2 flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.icon_url} alt="" className="h-6 w-6 rounded-md border border-line object-cover" />
                  <span className="text-xs font-medium text-fg">{a.name}</span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {Object.entries(a.placements).map(([placement, provider]) => (
                    <div key={placement} className="flex items-center justify-between gap-2 text-[0.7rem]" dir="ltr">
                      <code className="code">{placement}</code>
                      <Badge tone={provider === "arion" ? "purple" : provider === "tapsell" ? "info" : "muted"}>
                        {provider === "arion" ? t("ads.arion") : provider === "tapsell" ? t("ads.tapsell") : t("ads.none")}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {(placements.data?.apps ?? []).filter((a) => Object.keys(a.placements).length > 0).length === 0 ? (
              <p className="text-xs text-muted">{t("common.noData")}</p>
            ) : null}
          </div>
        </Panel>
      </div>

      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="section-title text-fg">{t("ads.campaigns")}</h2>
          <p className="mt-0.5 text-xs text-muted">{t("ads.campaignsDesc")}</p>
        </div>
      </div>

      {campaigns.loading && !campaigns.data ? (
        <LoadingBlock />
      ) : campaigns.error && !campaigns.data ? (
        <ErrorBlock message={campaigns.error.message} onRetry={campaigns.reload} />
      ) : items.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={Megaphone}
            title={t("ads.noCampaigns")}
            description={t("ads.noCampaignsDesc")}
            action={<Button variant="primary" icon={Plus} onClick={() => setFormModal({ open: true, campaign: null })}>{t("ads.createFirst")}</Button>}
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((c) => (
            <div key={c.id} className="panel overflow-hidden">
              <div className="flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
                <div className="relative h-28 w-full shrink-0 overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-violet-700/45 via-indigo-700/30 to-fuchsia-700/30 sm:h-28 sm:w-40">
                  {c.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.image_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-violet-200/70"><Megaphone size={30} /></div>
                  )}
                  <div className="absolute start-2 top-2"><StatusBadge status={c.effective_status} dot /></div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-fg">{c.name}</h3>
                      <p className="mt-0.5 truncate text-xs text-muted">{c.title}</p>
                    </div>
                    <Badge tone="muted">P{c.priority}</Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.66rem]">
                    {c.destination_type === "app" && c.destination_app ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-line bg-white/[0.03] px-1.5 py-0.5 text-muted">
                        → {c.destination_app.name}
                      </span>
                    ) : (
                      <span className="inline-flex max-w-[180px] items-center gap-1 truncate rounded-md border border-line bg-white/[0.03] px-1.5 py-0.5 text-muted" dir="ltr">→ {c.destination_url}</span>
                    )}
                    <span className="text-faint">·</span>
                    <span className="truncate text-faint">{c.sources.map((s) => s.name).join(", ")}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {c.placements.map((p) => (
                      <span key={p.key} className="rounded-md border border-accent/25 bg-accent/10 px-1.5 py-0.5 font-mono text-[0.62rem] text-violet-200" dir="ltr">
                        {p.key}
                        <span className="text-faint"> · {p.daily_cap ?? "∞"}/{p.session_cap ?? "∞"}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t border-line/70 px-4 py-3.5 sm:px-5">
                <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-4">
                  <div className="rounded-lg border border-line/70 bg-white/[0.02] px-2 py-2">
                    <div className="text-[0.6rem] text-faint">{t("ads.impressions")}</div>
                    <div className="tnum mt-0.5 text-sm font-bold text-fg">{formatNumber(c.stats.impressions, lang)}</div>
                  </div>
                  <div className="rounded-lg border border-line/70 bg-white/[0.02] px-2 py-2">
                    <div className="text-[0.6rem] text-faint">{t("ads.clicks")}</div>
                    <div className="tnum mt-0.5 text-sm font-bold text-fg">{formatNumber(c.stats.clicks, lang)}</div>
                  </div>
                  <div className="rounded-lg border border-line/70 bg-white/[0.02] px-2 py-2">
                    <div className="text-[0.6rem] text-faint">{t("ads.ctr")}</div>
                    <div className="tnum mt-0.5 text-sm font-bold text-fg">{formatDecimal(c.stats.ctr, lang, 2)}%</div>
                  </div>
                  <div className="hidden rounded-lg border border-line/70 bg-white/[0.02] px-2 py-2 sm:block">
                    <div className="text-[0.6rem] text-faint">{t("ads.reach")}</div>
                    <div className="tnum mt-0.5 text-sm font-bold text-fg">{formatNumber(c.stats.reach, lang)}</div>
                  </div>
                </div>
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between text-[0.64rem] text-faint">
                    <span>{c.impression_limit !== null ? t("ads.progress", { current: formatNumber(c.stats.impressions, lang), limit: formatNumber(c.impression_limit, lang) }) : t("ads.noLimit")}</span>
                    <span>{c.starts_at || c.ends_at ? `${c.starts_at ? formatDateTime(c.starts_at, lang, false) : "…"} → ${c.ends_at ? formatDateTime(c.ends_at, lang, false) : "…"}` : t("ads.unlimited")}</span>
                  </div>
                  {c.impression_limit !== null ? <ProgressBar value={c.stats.impressions} max={c.impression_limit} color={c.stats.impressions >= c.impression_limit ? "#f87171" : "#8b5cf6"} /> : <div className="h-1.5 rounded-full bg-white/5" />}
                </div>
                <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="secondary" icon={BarChart3} onClick={() => setDetailId(c.id)}>{t("ads.viewStats")}</Button>
                  <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setFormModal({ open: true, campaign: c })}>{t("common.edit")}</Button>
                  <Button size="sm" variant="ghost" icon={c.active ? Pause : Play} loading={togglingId === c.id} onClick={() => void toggle(c)}>{c.active ? t("ads.pause") : t("ads.resume")}</Button>
                  <Button size="sm" variant="ghost" icon={Trash2} className="ms-auto text-bad!" onClick={() => setDeleteTarget(c)} aria-label={t("common.delete")} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <CampaignFormModal
        open={formModal.open}
        onClose={() => setFormModal({ open: false, campaign: null })}
        campaign={formModal.campaign}
        apps={apps.data?.items ?? []}
        onSaved={reloadAll}
      />

      <Modal
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        title={t("ads.details")}
        subtitle={detail.data ? `${detail.data.name} · ${detail.data.title}` : undefined}
        size="lg"
        footer={<Button onClick={() => setDetailId(null)}>{t("common.close")}</Button>}
      >
        {detail.loading && !detail.data ? (
          <LoadingBlock />
        ) : detail.data ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detail.data.effective_status} dot />
              <Badge tone="muted">P{detail.data.priority}</Badge>
              {detail.data.destination_type === "app" && detail.data.destination_app ? <Badge tone="purple">→ {detail.data.destination_app.name}</Badge> : <Badge tone="purple">→ {detail.data.destination_url}</Badge>}
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                [t("ads.impressions"), formatNumber(detail.data.stats.impressions, lang)],
                [t("ads.clicks"), formatNumber(detail.data.stats.clicks, lang)],
                [t("ads.ctr"), `${formatDecimal(detail.data.stats.ctr, lang, 2)}%`],
                [t("ads.reach"), formatNumber(detail.data.stats.reach, lang)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                  <div className="text-[0.62rem] text-faint">{k}</div>
                  <div className="tnum mt-1 text-lg font-bold text-fg">{v}</div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-1.5 text-xs font-semibold text-fg">{t("ads.dailyPerformance")} · {detail.data.range.from} → {detail.data.range.to}</div>
              <ActivityChart
                data={detail.data.series as unknown as Array<Record<string, unknown>>}
                series={[
                  { key: "impressions", label: t("ads.impressions"), color: "#a855f7" },
                  { key: "clicks", label: t("ads.clicks"), color: "#38bdf8" },
                ]}
                height={210}
              />
            </div>
            {detail.data.placement_stats.length > 0 ? (
              <div>
                <div className="mb-1.5 text-xs font-semibold text-fg">{t("ads.placementStats")}</div>
                <div className="overflow-hidden rounded-xl border border-line">
                  <table className="table">
                    <thead><tr><th>{t("ads.placement")}</th><th>{t("ads.impressions")}</th><th>{t("ads.clicks")}</th><th>{t("ads.ctr")}</th></tr></thead>
                    <tbody>
                      {detail.data.placement_stats.map((p) => (
                        <tr key={p.placement}>
                          <td><code className="code">{p.placement}</code></td>
                          <td className="tnum">{formatNumber(p.impressions, lang)}</td>
                          <td className="tnum">{formatNumber(p.clicks, lang)}</td>
                          <td className="tnum">{formatDecimal(p.ctr, lang, 2)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
            <div className="grid gap-2 text-[0.7rem] text-muted sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                <span className="text-faint">{t("ads.sources")}: </span>{detail.data.sources.map((s) => s.name).join(", ")}
              </div>
              <div className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                <span className="text-faint">{t("ads.schedule")}: </span>
                {detail.data.starts_at ? formatDateTime(detail.data.starts_at, lang) : "∞"} → {detail.data.ends_at ? formatDateTime(detail.data.ends_at, lang) : "∞"}
              </div>
            </div>
          </div>
        ) : detail.error ? <ErrorBlock message={detail.error.message} onRetry={detail.reload} /> : null}
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
        title={t("ads.confirmDeleteCampaign", { name: deleteTarget?.name ?? "" })}
        description={t("ads.deleteCampaignDesc")}
        confirmLabel={t("common.delete")}
        danger
        loading={deleting}
      />
    </AppShell>
  );
}

export default function AdsPage() {
  return (
    <Suspense fallback={<AppShell><LoadingBlock /></AppShell>}>
      <AdsContent />
    </Suspense>
  );
}
