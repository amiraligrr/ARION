"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Copy, ImagePlus, KeyRound, Sparkles, Trash2 } from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";
import { api, ApiError, copyText, readFileAsDataUrl } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import type { TranslationKey } from "@/i18n/translations";
import type { Application } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { ArionMark } from "@/components/brand/Logo";
import { Button, Field, PageHeader, Toggle } from "@/components/ui";

interface ModuleDef {
  key: string;
  label: string;
  desc: string;
}

const MODULES_FA: ModuleDef[] = [
  { key: "analytics", label: "تحلیل و رویدادها", desc: "جمع‌آوری رویداد، نشست‌ها، نصب‌ها و آمار." },
  { key: "records", label: "داده‌های پویا", desc: "ذخیره رکوردهای سفارشی با اعتبارسنجی اسکیما." },
  { key: "our_apps", label: "اپ‌های ما", desc: "کاتالوگ رسمی اپلیکیشن‌های امیرعلی‌گر." },
  { key: "ads", label: "تبلیغات داخلی", desc: "کمپین‌های معرفی متقابل، مستقل از تپسل." },
  { key: "remote_config", label: "تنظیمات از راه دور", desc: "فلگ‌ها، حالت تعمیر و تنظیمات بدون APK جدید." },
  { key: "branding", label: "برندینگ آریون", desc: "نمایش «Powered by ARION» در اپ." },
  { key: "error_reports", label: "گزارش خطاها", desc: "گزارش استثناهای مدیریت‌شده از SDK." },
];
const MODULES_EN: ModuleDef[] = [
  { key: "analytics", label: "Analytics & Events", desc: "Event collection, sessions, installations and analytics." },
  { key: "records", label: "Dynamic Records", desc: "Schema-validated custom record storage." },
  { key: "our_apps", label: "Our Apps", desc: "Official catalog of Amiraligrr applications." },
  { key: "ads", label: "Internal Ads", desc: "Private cross-promotion campaigns, independent from Tapsell." },
  { key: "remote_config", label: "Remote Config", desc: "Feature flags, maintenance mode and settings without new APKs." },
  { key: "branding", label: "ARION Branding", desc: "Official Powered by ARION branding components." },
  { key: "error_reports", label: "Error Reports", desc: "Handled exception reporting from the SDK." },
];
const CATEGORIES = ["game", "utility", "productivity", "lifestyle", "education", "finance", "health", "social", "entertainment", "other"];
const PACKAGE_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const VERSION_RE = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,39}$/;

export default function NewAppPage() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const modulesDef = lang === "fa" ? MODULES_FA : MODULES_EN;

  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [form, setForm] = useState({
    name: "",
    package_name: "",
    description: "",
    category: "other",
    current_version: "1.0.0",
    myket_url: "",
    bazaar_url: "",
    website_url: "",
  });
  const [icon, setIcon] = useState<string | null>(null);
  const [modules, setModules] = useState<Record<string, boolean>>(Object.fromEntries(modulesDef.map((m) => [m.key, true])));
  const [created, setCreated] = useState<{ app: Application; key: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const set = (key: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => {
      const next = { ...e };
      delete next[key];
      return next;
    });
  };

  const validateStep = (target: number): boolean => {
    const errs: Record<string, string[]> = {};
    if (target > 1) {
      if (form.name.trim().length < 2) errs.name = [t("apps.required")];
      if (!PACKAGE_RE.test(form.package_name.trim())) errs.package_name = [t("apps.packageInvalid")];
      if (!VERSION_RE.test(form.current_version.trim())) errs.current_version = [t("apps.required")];
      for (const k of ["myket_url", "bazaar_url", "website_url"] as const) {
        if (form[k].trim() && !/^https?:\/\/.+/i.test(form[k].trim())) errs[k] = ["Must be a valid http(s) URL."];
      }
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const goNext = () => {
    if (validateStep(step + 1)) setStep((s) => Math.min(4, s + 1));
  };

  const onIcon = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file, 512);
      setIcon(dataUrl);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const submit = async () => {
    if (!validateStep(2)) {
      setStep(1);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        package_name: form.package_name.trim().toLowerCase(),
        description: form.description.trim(),
        category: form.category,
        current_version: form.current_version.trim(),
        modules,
      };
      if (icon) body.icon = icon;
      for (const k of ["myket_url", "bazaar_url", "website_url"] as const) {
        if (form[k].trim()) body[k] = form[k].trim();
      }
      const res = await api<{ app: Application; client_api_key: string }>("/apps", { method: "POST", body });
      setCreated({ app: res.data.app, key: res.data.client_api_key });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors());
        toast.error(err.message);
      } else {
        toast.error(t("error.generic"));
      }
    } finally {
      setSaving(false);
    }
  };

  const steps: Array<{ n: number; label: string }> = [
    { n: 1, label: t("apps.stepIdentity") },
    { n: 2, label: t("apps.stepLinks") },
    { n: 3, label: t("apps.stepModules") },
    { n: 4, label: t("apps.stepReview") },
  ];

  return (
    <AppShell>
      <div className="mb-4">
        <Link href="/owner/apps/" className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-fg">
          <ArrowLeft size={14} className="rtl:rotate-180" /> {t("apps.backToApps")}
        </Link>
      </div>
      <PageHeader title={t("apps.registerTitle")} subtitle={t("apps.registerSubtitle")} />

      {created ? (
        <div className="mx-auto max-w-2xl">
          <div className="panel relative overflow-hidden p-6 text-center sm:p-8">
            <div className="pointer-events-none absolute -top-20 start-1/2 h-48 w-48 -translate-x-1/2 rounded-full bg-violet-600/30 blur-3xl" />
            <div className="relative">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-ok/30 bg-ok/15 text-ok">
                <CheckCircle2 size={26} />
              </div>
              <h2 className="mt-4 text-lg font-bold text-fg">{t("apps.appCreated")}</h2>
              <p className="mt-1 text-xs text-muted">{created.app.name} · {created.app.package_name}</p>

              <div className="mt-6 grid gap-3 text-start sm:grid-cols-2">
                <div className="rounded-xl border border-line bg-input px-4 py-3">
                  <div className="text-[0.64rem] uppercase tracking-wider text-faint">{t("apps.detail.appId")}</div>
                  <div className="mt-1 font-mono text-sm text-fg" dir="ltr">{created.app.app_id}</div>
                </div>
                <div className="rounded-xl border border-line bg-input px-4 py-3">
                  <div className="text-[0.64rem] uppercase tracking-wider text-faint">{t("apps.currentVersion")}</div>
                  <div className="mt-1 font-mono text-sm text-fg" dir="ltr">v{created.app.current_version}</div>
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-linestrong bg-gradient-to-br from-violet-600/20 via-indigo-600/10 to-fuchsia-600/10 p-4 text-start">
                <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                  <KeyRound size={16} className="text-violet-300" /> {t("apps.keyOnceTitle")}
                </div>
                <p className="mt-1 text-xs leading-6 text-muted">{t("apps.keyOnceDesc")}</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <code className="scroll-thin flex-1 overflow-x-auto rounded-xl border border-line bg-black/25 px-3 py-2.5 font-mono text-[0.72rem] text-violet-100" dir="ltr">
                    {created.key}
                  </code>
                  <Button
                    variant="primary"
                    icon={copied ? Check : Copy}
                    onClick={async () => {
                      if (await copyText(created.key)) {
                        setCopied(true);
                        toast.success(t("common.copied"));
                        setTimeout(() => setCopied(false), 1800);
                      }
                    }}
                  >
                    {t("apps.copyKey")}
                  </Button>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                <Link href={`/owner/apps/detail/?id=${created.app.app_id}`} className="btn btn-primary">
                  <Sparkles size={15} /> {t("apps.openApp")}
                </Link>
                <Link href={`/owner/apps/detail/?id=${created.app.app_id}&tab=integration`} className="btn btn-secondary">
                  {t("apps.detail.aiInstructions")}
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-3xl">
          {/* Stepper */}
          <ol className="mb-5 grid grid-cols-4 gap-2">
            {steps.map((s) => (
              <li key={s.n}>
                <button
                  type="button"
                  onClick={() => s.n < step && setStep(s.n)}
                  className={cn(
                    "flex w-full flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-[0.68rem] font-medium transition sm:flex-row sm:justify-center",
                    s.n === step
                      ? "border-accent/50 bg-accent/15 text-fg"
                      : s.n < step
                        ? "border-ok/25 bg-ok/5 text-ok"
                        : "border-line bg-white/[0.02] text-faint",
                  )}
                >
                  <span className={cn("flex h-5 w-5 items-center justify-center rounded-full text-[0.62rem] font-bold", s.n === step ? "bg-accent text-white" : s.n < step ? "bg-ok/20 text-ok" : "bg-white/5 text-faint")}>
                    {s.n < step ? <Check size={12} /> : s.n}
                  </span>
                  {s.label}
                </button>
              </li>
            ))}
          </ol>

          <div className="panel p-5 sm:p-6">
            {step === 1 ? (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("apps.appName")} required error={errors.name}>
                    <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder={t("apps.appNamePlaceholder")} autoFocus />
                  </Field>
                  <Field label={t("apps.packageName")} required hint={t("apps.packageHint")} error={errors.package_name}>
                    <input className="input font-mono text-xs" dir="ltr" value={form.package_name} onChange={(e) => set("package_name", e.target.value)} placeholder={t("apps.packageNamePlaceholder")} />
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("apps.category")}>
                    <select className="select" value={form.category} onChange={(e) => set("category", e.target.value)}>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {t(`apps.category.${c}` as TranslationKey)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t("apps.currentVersion")} error={errors.current_version}>
                    <input className="input font-mono text-xs" dir="ltr" value={form.current_version} onChange={(e) => set("current_version", e.target.value)} placeholder="1.0.0" />
                  </Field>
                </div>
                <Field label={t("apps.description")}>
                  <textarea className="textarea" value={form.description} onChange={(e) => set("description", e.target.value)} placeholder={t("apps.descriptionPlaceholder")} rows={3} />
                </Field>
                <Field label={t("apps.icon")} hint={t("apps.iconHint")}>
                  <div className="flex items-center gap-4">
                    {icon ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={icon} alt="icon preview" className="h-16 w-16 rounded-2xl border border-linestrong object-cover" />
                    ) : (
                      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-dashed border-linestrong bg-white/[0.02] text-faint">
                        <ArionMark size={32} />
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <label className="btn btn-secondary btn-sm cursor-pointer">
                        <ImagePlus size={14} /> {t("apps.chooseImage")}
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void onIcon(e.target.files?.[0] ?? null)} />
                      </label>
                      {icon ? (
                        <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setIcon(null)}>
                          {t("apps.removeImage")}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </Field>
              </div>
            ) : null}

            {step === 2 ? (
              <div className="space-y-4">
                <p className="text-xs leading-6 text-muted">{t("apps.linksHint")}</p>
                <Field label={t("apps.myketUrl")} error={errors.myket_url}>
                  <input className="input text-xs" dir="ltr" value={form.myket_url} onChange={(e) => set("myket_url", e.target.value)} placeholder="https://myket.ir/app/com.example.app" />
                </Field>
                <Field label={t("apps.bazaarUrl")} error={errors.bazaar_url}>
                  <input className="input text-xs" dir="ltr" value={form.bazaar_url} onChange={(e) => set("bazaar_url", e.target.value)} placeholder="https://cafebazaar.ir/app/com.example.app" />
                </Field>
                <Field label={t("apps.websiteUrl")} hint={t("common.optional")} error={errors.website_url}>
                  <input className="input text-xs" dir="ltr" value={form.website_url} onChange={(e) => set("website_url", e.target.value)} placeholder="https://example.com" />
                </Field>
              </div>
            ) : null}

            {step === 3 ? (
              <div>
                <h3 className="text-sm font-semibold text-fg">{t("apps.modulesTitle")}</h3>
                <p className="mt-1 text-xs leading-6 text-muted">{t("apps.modulesHint")}</p>
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  {modulesDef.map((m) => (
                    <div
                      key={m.key}
                      className={cn(
                        "rounded-xl border p-3.5 transition",
                        modules[m.key] ? "border-accent/35 bg-accent/[0.07]" : "border-line bg-white/[0.02]",
                      )}
                    >
                      <Toggle
                        checked={Boolean(modules[m.key])}
                        onChange={(next) => setModules((prev) => ({ ...prev, [m.key]: next }))}
                        label={m.label}
                        description={m.desc}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {step === 4 ? (
              <div>
                <h3 className="text-sm font-semibold text-fg">{t("apps.reviewTitle")}</h3>
                <p className="mt-1 text-xs leading-6 text-muted">{t("apps.reviewHint")}</p>
                <div className="mt-4 space-y-3">
                  <div className="flex items-center gap-3 rounded-2xl border border-line bg-white/[0.02] p-3.5">
                    {icon ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={icon} alt="" className="h-12 w-12 rounded-xl border border-line object-cover" />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-white/[0.03]">
                        <ArionMark size={26} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-fg">{form.name}</div>
                      <div className="truncate font-mono text-[0.68rem] text-muted" dir="ltr">{form.package_name.toLowerCase()}</div>
                    </div>
                    <div className="ms-auto text-end">
                      <div className="font-mono text-xs text-fg" dir="ltr">v{form.current_version}</div>
                      <div className="text-[0.64rem] text-faint">{t(`apps.category.${form.category}` as TranslationKey)}</div>
                    </div>
                  </div>
                  {form.description ? <p className="rounded-xl border border-line bg-white/[0.02] px-3.5 py-3 text-xs leading-6 text-muted">{form.description}</p> : null}
                  <div className="rounded-xl border border-line bg-white/[0.02] p-3.5 text-xs">
                    <div className="mb-2 text-[0.68rem] font-medium text-faint">{t("apps.modulesTitle")}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {modulesDef.filter((m) => modules[m.key]).map((m) => (
                        <span key={m.key} className="badge badge-purple">{m.label}</span>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-xl border border-line bg-white/[0.02] p-3.5 text-xs">
                    <div className="mb-1.5 text-[0.68rem] font-medium text-faint">{t("apps.stepLinks")}</div>
                    <div className="space-y-1 text-muted">
                      <div dir="ltr" className="truncate">{form.myket_url || "—"}</div>
                      <div dir="ltr" className="truncate">{form.bazaar_url || "—"}</div>
                      <div dir="ltr" className="truncate">{form.website_url || "—"}</div>
                    </div>
                  </div>
                  {Object.keys(errors).length > 0 ? (
                    <div className="rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-3 text-xs text-bad">
                      {Object.entries(errors).map(([k, v]) => (
                        <div key={k}>{k}: {v.join(" ")}</div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="mt-6 flex items-center justify-between gap-2 border-t border-line pt-4">
              <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={step === 1 || saving} className="rtl:flex-row-reverse">
                {t("common.previous")}
              </Button>
              {step < 4 ? (
                <Button variant="primary" iconEnd={ArrowRight} onClick={goNext} className="rtl:flex-row-reverse">
                  {t("common.next")}
                </Button>
              ) : (
                <Button variant="primary" icon={Sparkles} loading={saving} onClick={() => void submit()}>
                  {saving ? t("apps.creating") : t("apps.createApp")}
                </Button>
              )}
            </div>
          </div>

          <p className="mt-4 text-center text-[0.68rem] text-faint" dir="ltr">
            Powered by ARION · Amiraligrr Resource &amp; Infrastructure Operations Network{lang === "fa" ? "" : ""}
          </p>
        </div>
      )}
    </AppShell>
  );
}
