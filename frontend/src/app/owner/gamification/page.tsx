"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  BarChart3,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  History,
  Medal,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Shield,
  Sparkles,
  Star,
  Target,
  Trash2,
  Trophy,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi, useDebounced } from "@/lib/hooks";
import type { AchievementItem, LeaderboardData, PointHistoryItem } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import { AppShell } from "@/components/shell/AppShell";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { Badge, Button, ConfirmDialog, ErrorBlock, Field, LoadingBlock, Modal, PageHeader, Pagination, Panel, Tabs } from "@/components/ui";

interface AppLite {
  app_id: string;
  name: string;
}

interface PointRuleItem {
  id: number;
  app_id: string | null;
  app_name: string | null;
  code: string;
  description: string;
  event: string;
  conditions: { event?: string; property?: string; operator?: string; value?: unknown; count?: number } | null;
  points: number;
  daily_limit: number | null;
  active: boolean;
  scope: "global" | "application";
}

interface LedgerItem extends PointHistoryItem {
  user_id: string;
  username: string;
  display_name: string;
  icon_url: string | null;
}

interface SnapshotItem {
  id: number;
  period: string;
  scope_key: string;
  payload: LeaderboardData;
  generated_at: string;
}

type TabKey = "achievements" | "rules" | "ledger" | "leaderboard";

const ICON_OPTIONS = ["trophy", "star", "medal", "sparkles", "crown", "flame", "rocket", "target", "shield", "award", "coins", "check"];
const ICON_COMPONENTS: Record<string, typeof Trophy> = {
  trophy: Trophy,
  star: Star,
  medal: Medal,
  sparkles: Sparkles,
  crown: Crown,
  flame: Flame,
  rocket: Rocket,
  target: Target,
  shield: Shield,
  award: Award,
  coins: Coins,
  check: CheckCircle2,
};
const OPERATORS = [">=", ">", "<=", "<", "==", "!=", "contains"];

interface AchievementForm {
  id: number | null;
  application_id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  points: string;
  event: string;
  property: string;
  operator: string;
  value: string;
  count: string;
  active: boolean;
}

const EMPTY_ACH: AchievementForm = {
  id: null,
  application_id: "",
  code: "",
  name: "",
  description: "",
  icon: "trophy",
  points: "0",
  event: "",
  property: "",
  operator: ">=",
  value: "",
  count: "1",
  active: true,
};

interface RuleForm {
  id: number | null;
  application_id: string;
  code: string;
  description: string;
  event: string;
  property: string;
  operator: string;
  value: string;
  points: string;
  daily_limit: string;
  active: boolean;
}

const EMPTY_RULE: RuleForm = {
  id: null,
  application_id: "",
  code: "",
  description: "",
  event: "",
  property: "",
  operator: ">=",
  value: "",
  points: "1",
  daily_limit: "",
  active: true,
};

function ruleValue(raw: string): unknown {
  if (raw === "") return "";
  if (/^-?\d+(\.\d+)?$/.test(raw)) return raw.includes(".") ? Number(raw) : Number(raw);
  return raw;
}

export default function OwnerGamificationPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const toast = useToast();
  const [tab, setTab] = useState<TabKey>("achievements");
  const apps = useApi<{ items: AppLite[] }>("/apps");

  const achievements = useApi<{ items: AchievementItem[] }>("/achievements");
  const rules = useApi<{ items: PointRuleItem[] }>("/point-rules");

  const [achForm, setAchForm] = useState<AchievementForm | null>(null);
  const [achError, setAchError] = useState<string | null>(null);
  const [achFields, setAchFields] = useState<Record<string, string[]>>({});
  const [achBusy, setAchBusy] = useState(false);
  const [deleteAch, setDeleteAch] = useState<AchievementItem | null>(null);

  const [ruleForm, setRuleForm] = useState<RuleForm | null>(null);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [ruleFields, setRuleFields] = useState<Record<string, string[]>>({});
  const [ruleBusy, setRuleBusy] = useState(false);
  const [deleteRule, setDeleteRule] = useState<PointRuleItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerUser, setLedgerUser] = useState("");
  const [ledgerApp, setLedgerApp] = useState("");
  const [ledgerSource, setLedgerSource] = useState("");
  const debouncedLedgerUser = useDebounced(ledgerUser, 350);
  const ledger = useApi<LedgerItem[]>(
    tab === "ledger" ? "/points/ledger" : null,
    { user_id: debouncedLedgerUser.trim() || undefined, app_id: ledgerApp || undefined, source_type: ledgerSource || undefined, page: ledgerPage, per_page: 20 },
  );
  const [adjustUser, setAdjustUser] = useState("");
  const [adjustPoints, setAdjustPoints] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustBusy, setAdjustBusy] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);

  const [lbPeriod, setLbPeriod] = useState<"global" | "weekly" | "monthly">("global");
  const [lbApp, setLbApp] = useState("");
  const leaderboard = useApi<LeaderboardData>(tab === "leaderboard" ? "/leaderboard" : null, { period: lbPeriod, app_id: lbApp || undefined, limit: 50 });
  const snapshots = useApi<{ items: SnapshotItem[] }>("/leaderboard/snapshots");
  const [snapshotBusy, setSnapshotBusy] = useState(false);

  useEffect(() => {
    setLedgerPage(1);
  }, [debouncedLedgerUser, ledgerApp, ledgerSource]);

  const openAch = (a?: AchievementItem) => {
    setAchError(null);
    setAchFields({});
    if (a) {
      setAchForm({
        id: a.id,
        application_id: a.app_id ?? "",
        code: a.code,
        name: a.name,
        description: a.description,
        icon: a.icon || "trophy",
        points: String(a.points),
        event: a.rule?.event ?? "",
        property: a.rule?.property ?? "",
        operator: a.rule?.operator ?? ">=",
        value: a.rule?.value !== undefined && a.rule?.value !== null ? String(a.rule.value) : "",
        count: String(a.rule?.count ?? 1),
        active: a.active,
      });
    } else {
      setAchForm({ ...EMPTY_ACH });
    }
  };

  const saveAch = async () => {
    if (!achForm) return;
    setAchBusy(true);
    setAchError(null);
    setAchFields({});
    try {
      const rule: Record<string, unknown> = { event: achForm.event.trim(), count: Number(achForm.count) || 1 };
      if (achForm.property.trim()) {
        rule.property = achForm.property.trim();
        rule.operator = achForm.operator;
        rule.value = ruleValue(achForm.value);
      }
      const body = {
        application_id: achForm.application_id || null,
        code: achForm.code.trim(),
        name: achForm.name.trim(),
        description: achForm.description.trim(),
        icon: achForm.icon,
        points: Number(achForm.points) || 0,
        rule,
        active: achForm.active,
      };
      if (achForm.id) await api(`/achievements/${achForm.id}`, { method: "PATCH", body });
      else await api("/achievements", { method: "POST", body });
      toast.success(achForm.id ? tx("Achievement updated.", "دستاورد به‌روزرسانی شد.") : tx("Achievement created.", "دستاورد ساخته شد."));
      setAchForm(null);
      achievements.reload();
    } catch (err) {
      if (err instanceof ApiError) {
        setAchError(err.message);
        setAchFields(err.fieldErrors());
      } else setAchError(tx("Unable to save achievement.", "ذخیره دستاورد ممکن نشد."));
    } finally {
      setAchBusy(false);
    }
  };

  const deleteAchievement = async () => {
    if (!deleteAch) return;
    setDeleteBusy(true);
    try {
      await api(`/achievements/${deleteAch.id}`, { method: "DELETE" });
      toast.success(tx("Achievement deleted.", "دستاورد حذف شد."));
      setDeleteAch(null);
      achievements.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to delete achievement.", "حذف دستاورد ممکن نشد."));
    } finally {
      setDeleteBusy(false);
    }
  };

  const openRule = (r?: PointRuleItem) => {
    setRuleError(null);
    setRuleFields({});
    if (r) {
      const c = r.conditions ?? {};
      setRuleForm({
        id: r.id,
        application_id: r.app_id ?? "",
        code: r.code,
        description: r.description,
        event: r.event,
        property: c.property ?? "",
        operator: c.operator ?? ">=",
        value: c.value !== undefined && c.value !== null ? String(c.value) : "",
        points: String(r.points),
        daily_limit: r.daily_limit !== null ? String(r.daily_limit) : "",
        active: r.active,
      });
    } else {
      setRuleForm({ ...EMPTY_RULE });
    }
  };

  const saveRule = async () => {
    if (!ruleForm) return;
    setRuleBusy(true);
    setRuleError(null);
    setRuleFields({});
    try {
      const body: Record<string, unknown> = {
        application_id: ruleForm.application_id || null,
        code: ruleForm.code.trim(),
        description: ruleForm.description.trim(),
        event: ruleForm.event.trim(),
        points: Number(ruleForm.points) || 1,
        daily_limit: ruleForm.daily_limit.trim() === "" ? null : Number(ruleForm.daily_limit),
        active: ruleForm.active,
      };
      if (ruleForm.property.trim()) {
        body.property = ruleForm.property.trim();
        body.operator = ruleForm.operator;
        body.value = ruleValue(ruleForm.value);
      }
      if (ruleForm.id) await api(`/point-rules/${ruleForm.id}`, { method: "PATCH", body });
      else await api("/point-rules", { method: "POST", body });
      toast.success(ruleForm.id ? tx("Point rule updated.", "قانون امتیاز به‌روزرسانی شد.") : tx("Point rule created.", "قانون امتیاز ساخته شد."));
      setRuleForm(null);
      rules.reload();
    } catch (err) {
      if (err instanceof ApiError) {
        setRuleError(err.message);
        setRuleFields(err.fieldErrors());
      } else setRuleError(tx("Unable to save point rule.", "ذخیره قانون امتیاز ممکن نشد."));
    } finally {
      setRuleBusy(false);
    }
  };

  const deletePointRule = async () => {
    if (!deleteRule) return;
    setDeleteBusy(true);
    try {
      await api(`/point-rules/${deleteRule.id}`, { method: "DELETE" });
      toast.success(tx("Point rule deleted.", "قانون امتیاز حذف شد."));
      setDeleteRule(null);
      rules.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to delete point rule.", "حذف قانون امتیاز ممکن نشد."));
    } finally {
      setDeleteBusy(false);
    }
  };

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdjustBusy(true);
    setAdjustError(null);
    try {
      await api("/points/adjust", {
        method: "POST",
        body: { user_id: adjustUser.trim(), points: Number(adjustPoints), reason: adjustReason.trim() },
      });
      toast.success(tx("Balance adjusted.", "موجودی تنظیم شد."));
      setAdjustUser("");
      setAdjustPoints("");
      setAdjustReason("");
      ledger.reload();
    } catch (err) {
      setAdjustError(err instanceof ApiError ? err.message : tx("Unable to adjust points.", "تنظیم امتیاز ممکن نشد."));
    } finally {
      setAdjustBusy(false);
    }
  };

  const createSnapshot = async () => {
    setSnapshotBusy(true);
    try {
      await api("/leaderboard/snapshots", { method: "POST" });
      toast.success(tx("Leaderboard snapshots created.", "عکس‌های لحظه‌ای جدول امتیازات ساخته شد."));
      snapshots.reload();
      leaderboard.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to create snapshot.", "ساخت عکس لحظه‌ای ممکن نشد."));
    } finally {
      setSnapshotBusy(false);
    }
  };

  const errorText = (fields: Record<string, string[]>, key: string) => {
    const direct = fields[key]?.[0];
    if (direct) return direct;
    const nested = Object.keys(fields).find((k) => k.startsWith(key + "."));
    return nested ? fields[nested][0] : undefined;
  };

  const appOptions = apps.data?.items ?? [];

  return (
    <AppShell>
      <PageHeader
        eyebrow={tx("Identity & Community", "هویت و جامعه")}
        title={tx("Gamification", "دستاوردها و امتیازها")}
        subtitle={tx(
          "Achievements and point rules are evaluated only on the server after fresh events are ingested for linked ARION accounts. Client-submitted point values are never trusted.",
          "دستاوردها و قوانین امتیاز فقط در سرور و پس از دریافت رویدادهای تازه برای حساب‌های متصل ARION ارزیابی می‌شوند. مقادیر امتیازی ارسالی کلاینت هرگز پذیرفته نمی‌شوند.",
        )}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/owner/identities/" className="btn btn-secondary btn-sm">{tx("ARION accounts", "حساب‌های ARION")}</Link>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => { achievements.reload(); rules.reload(); snapshots.reload(); if (tab === "ledger") ledger.reload(); if (tab === "leaderboard") leaderboard.reload(); }}>{tx("Refresh", "به‌روزرسانی")}</Button>
          </div>
        }
      />

      <Tabs<TabKey>
        className="mb-4"
        active={tab}
        onChange={setTab}
        tabs={[
          { key: "achievements", label: tx("Achievements", "دستاوردها"), count: achievements.data?.items.length, icon: Trophy },
          { key: "rules", label: tx("Point rules", "قوانین امتیاز"), count: rules.data?.items.length, icon: Coins },
          { key: "ledger", label: tx("Points ledger", "دفتر امتیازها"), icon: History },
          { key: "leaderboard", label: tx("Leaderboard & snapshots", "جدول امتیازات و عکس‌ها"), icon: BarChart3 },
        ]}
      />

      {tab === "achievements" ? (
        <div>
          <Panel
            title={tx("Achievements", "دستاوردها")}
            description={tx("Global achievements apply to every app; per-app achievements only to that app. Rule shape: event + optional property condition + count.", "دستاوردهای سراسری برای همه اپ‌ها و دستاوردهای اپی فقط برای همان اپ هستند. ساختار قانون: رویداد + شرط ویژگی اختیاری + تعداد.")}
            actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => openAch()}>{tx("New achievement", "دستاورد جدید")}</Button>}
          >
            {achievements.loading && !achievements.data ? <LoadingBlock /> : null}
            {achievements.error && !achievements.data ? <ErrorBlock message={achievements.error.message} onRetry={achievements.reload} /> : null}
            {achievements.data && achievements.data.items.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted">{tx("No achievements yet. Create the first one to reward real activity.", "هنوز دستاوردی نیست. اولین دستاورد را برای پاداش فعالیت واقعی بسازید.")}</div>
            ) : null}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {achievements.data?.items.map((a) => {
                const Icon = ICON_COMPONENTS[a.icon?.toLowerCase()] ?? Trophy;
                return (
                  <article key={a.id} className="ds-glass-soft flex flex-col p-4">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/10 text-amber-300">
                        <Icon size={18} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-fg">{a.name}</h3>
                          <Badge tone={a.active ? "ok" : "muted"}>{a.active ? tx("Active", "فعال") : tx("Inactive", "غیرفعال")}</Badge>
                        </div>
                        <div className="mt-1 font-mono text-[0.64rem] text-faint">{a.code}</div>
                      </div>
                    </div>
                    <p className="mt-2.5 flex-1 text-[0.7rem] leading-5 text-muted">{a.description || tx("No description.", "بدون توضیح.")}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge tone="purple"><Coins size={11} /> {a.points} {tx("pts", "امتیاز")}</Badge>
                      <Badge tone={a.scope === "global" ? "info" : "muted"}>{a.scope === "global" ? tx("Global", "سراسری") : a.app_name ?? a.app_id}</Badge>
                      <Badge tone="muted">{a.unlocked_count ?? 0} {tx("unlocked", "بازشده")}</Badge>
                    </div>
                    <div className="mt-3 rounded-lg border border-line/60 bg-input/40 px-2.5 py-2 font-mono text-[0.62rem] text-muted">
                      {a.rule?.event}
                      {a.rule?.property ? ` · ${a.rule.property} ${a.rule.operator ?? "=="} ${String(a.rule.value ?? "")}` : ""}
                      {a.rule?.count && a.rule.count > 1 ? ` ×${a.rule.count}` : ""}
                    </div>
                    <div className="mt-3 flex items-center justify-end gap-2 border-t border-line pt-3">
                      <Button size="sm" variant="secondary" icon={Pencil} onClick={() => openAch(a)}>{tx("Edit", "ویرایش")}</Button>
                      <Button size="sm" variant="danger-soft" icon={Trash2} onClick={() => setDeleteAch(a)}>{tx("Delete", "حذف")}</Button>
                    </div>
                  </article>
                );
              })}
            </div>
          </Panel>
        </div>
      ) : null}

      {tab === "rules" ? (
        <Panel
          title={tx("Point rules", "قوانین امتیاز")}
          description={tx("Each matching event awards points once per event id (idempotent). Optional daily limit caps awards per UTC day. Choose an app or global scope.", "هر رویداد مطابق، یک‌بار به ازای هر شناسه رویداد امتیاز می‌دهد (تکرارناپذیر). سقف روزانه اختیاری، تعداد پاداش در هر روز UTC را محدود می‌کند.")}
          actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => openRule()}>{tx("New point rule", "قانون امتیاز جدید")}</Button>}
          bodyClassName="px-0! pb-0!"
        >
          {rules.loading && !rules.data ? <LoadingBlock /> : null}
          {rules.error && !rules.data ? <div className="px-5"><ErrorBlock message={rules.error.message} onRetry={rules.reload} /></div> : null}
          {rules.data && rules.data.items.length > 0 ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{tx("Rule", "قانون")}</th>
                    <th>{tx("Scope", "دامنه")}</th>
                    <th>{tx("Event / condition", "رویداد / شرط")}</th>
                    <th className="text-end">{tx("Points", "امتیاز")}</th>
                    <th className="text-end">{tx("Daily limit", "سقف روزانه")}</th>
                    <th>{tx("Status", "وضعیت")}</th>
                    <th className="text-end">{tx("Actions", "عملیات")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.data.items.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div className="text-xs font-semibold text-fg">{r.description || r.code}</div>
                        <div className="mt-0.5 font-mono text-[0.62rem] text-faint">{r.code}</div>
                      </td>
                      <td><Badge tone={r.scope === "global" ? "info" : "muted"}>{r.scope === "global" ? tx("Global", "سراسری") : r.app_name ?? r.app_id}</Badge></td>
                      <td>
                        <div className="font-mono text-[0.68rem] text-fg">{r.event}</div>
                        {r.conditions?.property ? (
                          <div className="mt-0.5 font-mono text-[0.62rem] text-muted">{r.conditions.property} {r.conditions.operator} {String(r.conditions.value ?? "")}</div>
                        ) : null}
                      </td>
                      <td className="tnum text-end text-xs font-bold text-ok">+{r.points}</td>
                      <td className="tnum text-end text-xs text-muted">{r.daily_limit ?? "—"}</td>
                      <td><Badge tone={r.active ? "ok" : "muted"}>{r.active ? tx("Active", "فعال") : tx("Inactive", "غیرفعال")}</Badge></td>
                      <td className="text-end">
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="secondary" icon={Pencil} onClick={() => openRule(r)}>{tx("Edit", "ویرایش")}</Button>
                          <Button size="sm" variant="danger-soft" icon={Trash2} onClick={() => setDeleteRule(r)}>{tx("Delete", "حذف")}</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : rules.data ? (
            <div className="px-5 pb-6 text-center text-xs text-muted">{tx("No point rules yet.", "هنوز قانون امتیازی نیست.")}</div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "ledger" ? (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-12">
            <Panel className="xl:col-span-8" title={tx("Points ledger", "دفتر امتیازها")} description={tx("Every award, achievement bonus and manual adjustment with its source.", "همه پاداش‌ها، امتیاز دستاوردها و تنظیم‌های دستی همراه با منبع.")} bodyClassName="px-0! pb-0!"
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <input className="input h-9! w-56 font-mono text-xs" placeholder={tx("User ID (usr_…)", "شناسه کاربر (usr_…)")} value={ledgerUser} onChange={(e) => setLedgerUser(e.target.value)} />
                  <select className="select h-9! w-36" value={ledgerApp} onChange={(e) => setLedgerApp(e.target.value)}>
                    <option value="">{tx("All apps", "همه اپ‌ها")}</option>
                    {appOptions.map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
                  </select>
                  <select className="select h-9! w-36" value={ledgerSource} onChange={(e) => setLedgerSource(e.target.value)}>
                    <option value="">{tx("All sources", "همه منابع")}</option>
                    <option value="rule">{tx("Rule", "قانون")}</option>
                    <option value="achievement">{tx("Achievement", "دستاورد")}</option>
                    <option value="adjustment">{tx("Adjustment", "تنظیم دستی")}</option>
                    <option value="redemption">{tx("Redemption", "برداشت")}</option>
                  </select>
                </div>
              }
            >
              {ledger.loading && !ledger.data ? <LoadingBlock /> : null}
              {ledger.error && !ledger.data ? <div className="px-5"><ErrorBlock message={ledger.error.message} onRetry={ledger.reload} /></div> : null}
              {ledger.data ? (
                ledger.data.length === 0 ? (
                  <div className="px-5 pb-6 text-center text-xs text-muted">{tx("No ledger entries match this filter.", "رکوردی در دفتر امتیازها با این فیلتر نیست.")}</div>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{tx("User", "کاربر")}</th>
                          <th>{tx("Reason", "دلیل")}</th>
                          <th>{tx("Source", "منبع")}</th>
                          <th>{tx("App", "اپ")}</th>
                          <th className="text-end">{tx("Points", "امتیاز")}</th>
                          <th>{tx("When", "زمان")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledger.data.map((l) => (
                          <tr key={l.id}>
                            <td>
                              <div className="text-xs font-semibold text-fg">{l.display_name || l.username}</div>
                              <div className="text-[0.62rem] text-faint">@{l.username} · {l.user_id}</div>
                            </td>
                            <td className="max-w-[240px]"><div className="truncate text-xs text-fg/90">{l.reason}</div></td>
                            <td><Badge tone={l.source_type === "achievement" ? "purple" : l.source_type === "rule" ? "info" : "warn"}>{l.source_type}</Badge></td>
                            <td className="text-[0.68rem] text-muted">{l.app_name ?? tx("Global", "سراسری")}</td>
                            <td className={`tnum text-end text-xs font-bold ${l.points >= 0 ? "text-ok" : "text-bad"}`}>{l.points > 0 ? "+" : ""}{l.points}</td>
                            <td className="whitespace-nowrap text-[0.64rem] text-faint">{formatDateTime(l.created_at, lang)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : null}
              {ledger.meta && ledger.meta.total > 0 ? (
                <Pagination page={ledger.meta.page} totalPages={ledger.meta.total_pages} total={ledger.meta.total} perPage={ledger.meta.per_page} onChange={setLedgerPage} />
              ) : null}
            </Panel>

            <form onSubmit={submitAdjust} className="panel h-fit p-5 xl:col-span-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg"><Coins size={16} className="text-amber-300" /> {tx("Manual adjustment", "تنظیم دستی")}</div>
              <p className="mt-1.5 text-[0.68rem] leading-5 text-muted">{tx("Apply an audited adjustment to an ARION account. Positive adds points; negative deducts. A reason is required.", "یک تنظیم ثبت‌شده روی حساب ARION اعمال کنید. مثبت امتیاز اضافه و منفی کم می‌کند. دلیل الزامی است.")}</p>
              {adjustError ? <div className="mt-3 rounded-xl border border-bad/25 bg-bad/10 px-3 py-2.5 text-[0.68rem] text-bad">{adjustError}</div> : null}
              <div className="mt-4 space-y-3">
                <Field label={tx("User ID", "شناسه کاربر")} hint="usr_…">
                  <input className="input font-mono text-xs" value={adjustUser} onChange={(e) => setAdjustUser(e.target.value)} placeholder="usr_..." required />
                </Field>
                <Field label={tx("Points (± integer)", "امتیاز (عدد صحیح ±)")}>
                  <input className="input" type="number" value={adjustPoints} onChange={(e) => setAdjustPoints(e.target.value)} placeholder="10" required />
                </Field>
                <Field label={tx("Reason", "دلیل")}>
                  <input className="input" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} maxLength={160} placeholder={tx("e.g. Community contribution", "مثلاً مشارکت در جامعه")} required />
                </Field>
                <button type="submit" disabled={adjustBusy} className="btn btn-primary w-full gap-2">
                  {adjustBusy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Save size={15} />}
                  {tx("Apply adjustment", "اعمال تنظیم")}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {tab === "leaderboard" ? (
        <div className="grid gap-4 xl:grid-cols-12">
          <Panel
            className="xl:col-span-8"
            title={tx("Leaderboard", "جدول امتیازات")}
            description={tx("Only opted-in active accounts with points are shown. Phone numbers are never included.", "فقط حساب‌های فعال دارای رضایت و امتیاز نمایش داده می‌شوند. شماره تلفن هرگز شامل نمی‌شود.")}
            bodyClassName="px-0! pb-0!"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <select className="select h-9! w-32" value={lbPeriod} onChange={(e) => setLbPeriod(e.target.value as "global" | "weekly" | "monthly")}>
                  <option value="global">{tx("Global", "کلی")}</option>
                  <option value="weekly">{tx("Weekly", "هفتگی")}</option>
                  <option value="monthly">{tx("Monthly", "ماهانه")}</option>
                </select>
                <select className="select h-9! w-40" value={lbApp} onChange={(e) => setLbApp(e.target.value)}>
                  <option value="">{tx("All apps", "همه اپ‌ها")}</option>
                  {appOptions.map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
                </select>
              </div>
            }
          >
            {leaderboard.loading && !leaderboard.data ? <LoadingBlock /> : null}
            {leaderboard.error && !leaderboard.data ? <div className="px-5"><ErrorBlock message={leaderboard.error.message} onRetry={leaderboard.reload} /></div> : null}
            {leaderboard.data ? (
              leaderboard.data.enabled === false ? (
                <div className="px-5 pb-6 text-center text-xs text-muted">{tx("Leaderboard is disabled in platform settings.", "جدول امتیازات در تنظیمات پلتفرم غیرفعال است.")}</div>
              ) : leaderboard.data.items.length === 0 ? (
                <div className="px-5 pb-6 text-center text-xs text-muted">{tx("No opted-in ranked users for this period/filter.", "کاربر دارای رضایت و رتبه‌ای برای این بازه یا فیلتر نیست.")}</div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{tx("Rank", "رتبه")}</th>
                        <th>{tx("User", "کاربر")}</th>
                        <th className="text-end">{tx("Points", "امتیاز")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leaderboard.data.items.map((e) => (
                        <tr key={e.user_id}>
                          <td className="tnum font-semibold text-fg">#{e.rank}</td>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <span className="h-8 w-8 shrink-0 overflow-hidden rounded-xl border border-line bg-accent/15">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={e.avatar_url} alt="" className="h-full w-full object-cover" />
                              </span>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-fg">{e.display_name}</div>
                                <div className="truncate text-[0.64rem] text-faint">{e.username ? `@${e.username}` : `${e.user_id} · private`}</div>
                              </div>
                            </div>
                          </td>
                          <td className="tnum text-end text-xs font-bold text-fg">{formatNumber(e.points, lang)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : null}
          </Panel>

          <Panel
            className="xl:col-span-4"
            title={tx("Snapshots", "عکس‌های لحظه‌ای")}
            description={tx("Stored leaderboard snapshots created by the jobs worker or manually.", "عکس‌های ذخیره‌شده جدول امتیازات که توسط کارگر پس‌زمینه یا دستی ساخته شده‌اند.")}
            actions={<Button size="sm" variant="primary" icon={RefreshCw} loading={snapshotBusy} onClick={() => void createSnapshot()}>{tx("Create now", "ساخت فوری")}</Button>}
          >
            {snapshots.loading && !snapshots.data ? <LoadingBlock /> : null}
            {snapshots.error && !snapshots.data ? <ErrorBlock message={snapshots.error.message} onRetry={snapshots.reload} /> : null}
            {snapshots.data && snapshots.data.items.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted">{tx("No snapshots yet. Create one or wait for the daily snapshots job.", "هنوز عکسی ساخته نشده. یکی بسازید یا منتظر کار روزانه بمانید.")}</div>
            ) : (
              <div className="space-y-3">
                {snapshots.data?.items.slice(0, 8).map((s) => (
                  <div key={s.id} className="ds-glass-soft p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-fg"><Medal size={13} className="text-amber-300" /> {s.period}</span>
                      <span className="text-[0.62rem] text-faint">{formatDateTime(s.generated_at, lang)}</span>
                    </div>
                    <div className="mt-2 space-y-1 text-[0.66rem] text-muted">
                      {(s.payload?.items ?? []).slice(0, 3).map((it) => (
                        <div key={it.user_id} className="flex items-center justify-between gap-2">
                          <span className="truncate">#{it.rank} {it.display_name}</span>
                          <span className="tnum shrink-0 font-semibold text-fg">{formatNumber(it.points, lang)}</span>
                        </div>
                      ))}
                      {(s.payload?.items ?? []).length === 0 ? <span className="text-faint">{tx("Empty snapshot", "عکس خالی")}</span> : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      ) : null}

      {/* Achievement modal */}
      <Modal
        open={achForm !== null}
        onClose={() => setAchForm(null)}
        title={achForm?.id ? tx("Edit achievement", "ویرایش دستاورد") : tx("New achievement", "دستاورد جدید")}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAchForm(null)} disabled={achBusy}>{tx("Cancel", "لغو")}</Button>
            <Button variant="primary" icon={Save} loading={achBusy} onClick={() => void saveAch()}>{tx("Save achievement", "ذخیره دستاورد")}</Button>
          </>
        }
      >
        {achForm ? (
          <div className="space-y-4">
            {achError ? <div className="rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs text-bad">{achError}</div> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tx("Scope", "دامنه")} error={errorText(achFields, "application_id")}>
                <select className="select" value={achForm.application_id} onChange={(e) => setAchForm({ ...achForm, application_id: e.target.value })}>
                  <option value="">{tx("Global — all applications", "سراسری — همه اپلیکیشن‌ها")}</option>
                  {appOptions.map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label={tx("Code", "کد")} hint="lower_snake_case · unique per scope" error={errorText(achFields, "code")}>
                <input className="input font-mono text-xs" value={achForm.code} onChange={(e) => setAchForm({ ...achForm, code: e.target.value.toLowerCase() })} placeholder="first_project" />
              </Field>
              <Field label={tx("Name", "نام")} error={errorText(achFields, "name")}>
                <input className="input" value={achForm.name} onChange={(e) => setAchForm({ ...achForm, name: e.target.value })} placeholder={tx("First Project", "اولین پروژه")} />
              </Field>
              <Field label={tx("Icon", "آیکون")} error={errorText(achFields, "icon")}>
                <select className="select" value={achForm.icon} onChange={(e) => setAchForm({ ...achForm, icon: e.target.value })}>
                  {ICON_OPTIONS.map((i) => <option key={i} value={i}>{i}</option>)}
                </select>
              </Field>
            </div>
            <Field label={tx("Description", "توضیحات")} error={errorText(achFields, "description")}>
              <textarea className="textarea" rows={2} value={achForm.description} onChange={(e) => setAchForm({ ...achForm, description: e.target.value })} maxLength={500} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={tx("Bonus points", "امتیاز هدیه")} error={errorText(achFields, "points")}>
                <input className="input" type="number" value={achForm.points} onChange={(e) => setAchForm({ ...achForm, points: e.target.value })} />
              </Field>
              <Field label={tx("Rule event", "رویداد قانون")} error={errorText(achFields, "rule.event") ?? errorText(achFields, "rule")}>
                <input className="input font-mono text-xs" value={achForm.event} onChange={(e) => setAchForm({ ...achForm, event: e.target.value.toLowerCase() })} placeholder="project_created" />
              </Field>
              <Field label={tx("Count", "تعداد")} hint="≥ 1 matching events" error={errorText(achFields, "rule.count")}>
                <input className="input" type="number" min={1} value={achForm.count} onChange={(e) => setAchForm({ ...achForm, count: e.target.value })} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={tx("Property (optional)", "ویژگی (اختیاری)")} error={errorText(achFields, "rule.property")}>
                <input className="input font-mono text-xs" value={achForm.property} onChange={(e) => setAchForm({ ...achForm, property: e.target.value })} placeholder="score" />
              </Field>
              <Field label={tx("Operator", "عملگر")} error={errorText(achFields, "rule.operator")}>
                <select className="select" value={achForm.operator} onChange={(e) => setAchForm({ ...achForm, operator: e.target.value })} disabled={!achForm.property.trim()}>
                  {OPERATORS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </Field>
              <Field label={tx("Value", "مقدار")} error={errorText(achFields, "rule.value")}>
                <input className="input" value={achForm.value} onChange={(e) => setAchForm({ ...achForm, value: e.target.value })} disabled={!achForm.property.trim()} placeholder="100" />
              </Field>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-fg">
              <input type="checkbox" checked={achForm.active} onChange={(e) => setAchForm({ ...achForm, active: e.target.checked })} className="h-4 w-4 accent-violet-500" />
              {tx("Active — evaluate this achievement on new events", "فعال — این دستاورد روی رویدادهای جدید ارزیابی شود")}
            </label>
          </div>
        ) : null}
      </Modal>

      {/* Point rule modal */}
      <Modal
        open={ruleForm !== null}
        onClose={() => setRuleForm(null)}
        title={ruleForm?.id ? tx("Edit point rule", "ویرایش قانون امتیاز") : tx("New point rule", "قانون امتیاز جدید")}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRuleForm(null)} disabled={ruleBusy}>{tx("Cancel", "لغو")}</Button>
            <Button variant="primary" icon={Save} loading={ruleBusy} onClick={() => void saveRule()}>{tx("Save rule", "ذخیره قانون")}</Button>
          </>
        }
      >
        {ruleForm ? (
          <div className="space-y-4">
            {ruleError ? <div className="rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs text-bad">{ruleError}</div> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tx("Scope", "دامنه")} error={errorText(ruleFields, "application_id")}>
                <select className="select" value={ruleForm.application_id} onChange={(e) => setRuleForm({ ...ruleForm, application_id: e.target.value })}>
                  <option value="">{tx("Global — all applications", "سراسری — همه اپلیکیشن‌ها")}</option>
                  {appOptions.map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label={tx("Code", "کد")} hint="lower_snake_case · unique per scope" error={errorText(ruleFields, "code")}>
                <input className="input font-mono text-xs" value={ruleForm.code} onChange={(e) => setRuleForm({ ...ruleForm, code: e.target.value.toLowerCase() })} placeholder="app_open_points" />
              </Field>
              <Field label={tx("Description", "توضیحات")} error={errorText(ruleFields, "description")}>
                <input className="input" value={ruleForm.description} onChange={(e) => setRuleForm({ ...ruleForm, description: e.target.value })} maxLength={255} placeholder={tx("Open reward", "پاداش باز کردن")} />
              </Field>
              <Field label={tx("Rule event", "رویداد قانون")} error={errorText(ruleFields, "event") ?? errorText(ruleFields, "rule.event")}>
                <input className="input font-mono text-xs" value={ruleForm.event} onChange={(e) => setRuleForm({ ...ruleForm, event: e.target.value.toLowerCase() })} placeholder="app_open" />
              </Field>
              <Field label={tx("Points per event", "امتیاز هر رویداد")} error={errorText(ruleFields, "points")}>
                <input className="input" type="number" min={1} value={ruleForm.points} onChange={(e) => setRuleForm({ ...ruleForm, points: e.target.value })} />
              </Field>
              <Field label={tx("Daily limit (optional)", "سقف روزانه (اختیاری)")} hint={tx("Empty = unlimited", "خالی = بدون محدودیت")} error={errorText(ruleFields, "daily_limit")}>
                <input className="input" type="number" min={1} value={ruleForm.daily_limit} onChange={(e) => setRuleForm({ ...ruleForm, daily_limit: e.target.value })} placeholder="3" />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={tx("Property (optional)", "ویژگی (اختیاری)")} error={errorText(ruleFields, "property") ?? errorText(ruleFields, "rule.property")}>
                <input className="input font-mono text-xs" value={ruleForm.property} onChange={(e) => setRuleForm({ ...ruleForm, property: e.target.value })} placeholder="score" />
              </Field>
              <Field label={tx("Operator", "عملگر")} error={errorText(ruleFields, "operator") ?? errorText(ruleFields, "rule.operator")}>
                <select className="select" value={ruleForm.operator} onChange={(e) => setRuleForm({ ...ruleForm, operator: e.target.value })} disabled={!ruleForm.property.trim()}>
                  {OPERATORS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </Field>
              <Field label={tx("Value", "مقدار")} error={errorText(ruleFields, "value") ?? errorText(ruleFields, "rule.value")}>
                <input className="input" value={ruleForm.value} onChange={(e) => setRuleForm({ ...ruleForm, value: e.target.value })} disabled={!ruleForm.property.trim()} placeholder="100" />
              </Field>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-fg">
              <input type="checkbox" checked={ruleForm.active} onChange={(e) => setRuleForm({ ...ruleForm, active: e.target.checked })} className="h-4 w-4 accent-violet-500" />
              {tx("Active — award points for matching new events", "فعال — برای رویدادهای جدید مطابق امتیاز بده")}
            </label>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={deleteAch !== null}
        onClose={() => setDeleteAch(null)}
        onConfirm={deleteAchievement}
        loading={deleteBusy}
        danger
        title={tx("Delete achievement?", "حذف دستاورد؟")}
        description={deleteAch ? tx(`Delete “${deleteAch.name}”? Users who unlocked it keep their points ledger entries, but the achievement definition and unlock records are removed.`, `دستاورد «${deleteAch.name}» حذف شود؟ کاربرانی که آن را باز کرده‌اند امتیازهای دفتر خود را نگه می‌دارند، اما تعریف دستاورد و سوابق باز شدن حذف می‌شوند.`) : null}
        confirmLabel={tx("Delete achievement", "حذف دستاورد")}
      />
      <ConfirmDialog
        open={deleteRule !== null}
        onClose={() => setDeleteRule(null)}
        onConfirm={deletePointRule}
        loading={deleteBusy}
        danger
        title={tx("Delete point rule?", "حذف قانون امتیاز؟")}
        description={deleteRule ? tx(`Delete point rule “${deleteRule.code}”? Future events will no longer award these points; existing ledger entries remain.`, `قانون امتیاز «${deleteRule.code}» حذف شود؟ رویدادهای بعدی دیگر این امتیازها را نمی‌دهند؛ رکوردهای قبلی دفتر باقی می‌مانند.`) : null}
        confirmLabel={tx("Delete rule", "حذف قانون")}
      />
    </AppShell>
  );
}
