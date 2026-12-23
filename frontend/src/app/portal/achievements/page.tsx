"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Award, CheckCircle2, Coins, Crown, Flame, Lock, Medal, Rocket, Search, Shield, Sparkles, Star, Target, Trophy, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { AchievementItem } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader } from "@/components/ui";

const ICONS: Record<string, LucideIcon> = {
  trophy: Trophy,
  award: Award,
  medal: Medal,
  star: Star,
  sparkles: Sparkles,
  crown: Crown,
  flame: Flame,
  rocket: Rocket,
  target: Target,
  shield: Shield,
  check: CheckCircle2,
  coins: Coins,
};

type Filter = "all" | "unlocked" | "locked";

export default function PortalAchievementsPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const ach = useApi<{ items: AchievementItem[]; unlocked: number; total: number }>("/me/achievements");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const data = ach.data;
  const items = useMemo(() => {
    const list = data?.items ?? [];
    const filtered = filter === "unlocked" ? list.filter((a) => a.unlocked) : filter === "locked" ? list.filter((a) => !a.unlocked) : list;
    const q = query.trim().toLowerCase();
    if (!q) return filtered;
    return filtered.filter((a) => `${a.name} ${a.description} ${a.app_name ?? ""} ${a.code}`.toLowerCase().includes(q));
  }, [data, filter, query]);
  const pct = data && data.total > 0 ? Math.round((data.unlocked / data.total) * 100) : 0;
  const unlockedPoints = useMemo(() => (data?.items ?? []).filter((a) => a.unlocked).reduce((sum, a) => sum + (a.points || 0), 0), [data]);

  return (
    <div>
      <PageHeader
        eyebrow={tx("ARION Portal", "پرونده کاربری ARION")}
        title={tx("Achievements", "دستاوردها")}
        subtitle={tx(
          "Achievements are unlocked automatically by server-side rules when your linked apps send real events. Nobody can grant themselves points from the app.",
          "دستاوردها به‌صورت خودکار با قوانین سرور و وقتی اپ‌های متصل شما رویداد واقعی ارسال کنند باز می‌شوند. هیچ‌کس نمی‌تواند از داخل اپ به خودش امتیاز بدهد.",
        )}
        actions={<Link href="/portal/points/" className="btn btn-secondary btn-sm gap-1.5"><Coins size={14} /> {tx("Points & history", "امتیازها و تاریخچه")}</Link>}
      />

      {ach.loading && !data ? <LoadingBlock /> : null}
      {ach.error && !data ? <ErrorBlock message={ach.error.message} onRetry={ach.reload} /> : null}

      {data ? (
        <div className="space-y-5">
          <div className="ds-glass-strong p-4 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-500/12 text-amber-300 sm:h-12 sm:w-12">
                  <Trophy size={20} className="sm:h-[22px] sm:w-[22px]" />
                </span>
                <div className="min-w-0">
                  <div className="truncate whitespace-nowrap text-sm font-semibold text-fg">{tx("Your achievement progress", "پیشرفت دستاوردهای شما")}</div>
                  <div className="mt-0.5 whitespace-nowrap text-xs text-muted">
                    <span className="tnum font-semibold text-fg">{formatNumber(data.unlocked, lang)}</span> / {formatNumber(data.total, lang)} {tx("unlocked", "باز شده")}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1 rounded-full border border-line bg-panel2/60 p-1">
                {(["all", "unlocked", "locked"] as Filter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition ${filter === f ? "bg-accent text-white" : "text-muted hover:text-fg"}`}
                  >
                    {f === "all" ? tx("All", "همه") : f === "unlocked" ? tx("Unlocked", "باز شده") : tx("Locked", "قفل")}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-input">
              <div className="h-full rounded-full bg-gradient-to-r from-amber-400 via-fuchsia-500 to-violet-500 transition-all" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1.5 text-end text-[0.65rem] text-faint">{formatNumber(pct, lang)}%</div>
          </div>

          <div className="ds-glass flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-faint" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tx("Search achievements or apps…", "جستجوی دستاورد یا اپ…")}
                className="input ps-9! pe-9!"
                aria-label={tx("Search achievements", "جستجوی دستاوردها")}
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute end-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-faint transition hover:text-fg"
                  aria-label={tx("Clear search", "پاک کردن جستجو")}
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[0.68rem] text-muted">
              <span className="ds-chip">
                <Coins size={11} className="text-amber-300" />
                {tx("Unlocked points", "امتیاز دستاوردها")}: <span className="tnum font-semibold text-fg">{formatNumber(unlockedPoints, lang)}</span>
              </span>
              <span className="ds-chip">
                {formatNumber(items.length, lang)} {tx("shown", "نمایش")}
              </span>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="ds-glass">
              <EmptyState
                icon={Trophy}
                title={
                  data.total === 0
                    ? tx("No achievements configured yet", "هنوز دستاوردی تعریف نشده")
                    : query.trim()
                      ? tx("No matching achievements", "دستاوردی با این جستجو پیدا نشد")
                      : tx("Nothing in this filter", "موردی در این فیلتر نیست")
                }
                description={
                  data.total === 0
                    ? tx("The ARION team will publish achievements for connected apps soon. Use a connected app to start earning points.", "به‌زودی دستاوردهای اپ‌های متصل منتشر می‌شوند. برای شروع امتیازگیری از یک اپ متصل استفاده کنید.")
                    : query.trim()
                      ? tx("Try a different word or clear the search.", "کلمه دیگری امتحان کنید یا جستجو را پاک کنید.")
                      : tx("Try a different filter or keep using your connected apps.", "فیلتر دیگری را امتحان کنید یا به استفاده از اپ‌های متصل ادامه دهید.")
                }
                action={query.trim() ? <button type="button" onClick={() => setQuery("")} className="btn btn-secondary btn-sm gap-1.5"><X size={13} /> {tx("Clear search", "پاک کردن جستجو")}</button> : undefined}
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((a) => {
                const Icon = ICONS[a.icon?.toLowerCase()] ?? Trophy;
                const currentProgress = a.progress?.current ?? a.progress_current ?? 0;
                const targetProgress = a.progress?.target ?? a.progress_target ?? 1;
                const progress = a.unlocked ? 100 : Math.min(100, Math.round((currentProgress / Math.max(1, targetProgress)) * 100));
                return (
                  <article key={a.id} className={`ds-glass ds-glass-hover relative overflow-hidden p-5 ${a.unlocked ? "" : "opacity-85"}`}>
                    {a.unlocked ? <div className="pointer-events-none absolute -end-8 -top-8 h-28 w-28 rounded-full bg-amber-400/15 blur-2xl" /> : null}
                    <div className="relative flex items-start gap-3.5">
                      <span
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${
                          a.unlocked ? "border-amber-400/30 bg-amber-500/15 text-amber-300" : "border-line bg-input text-faint"
                        }`}
                      >
                        <Icon size={22} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="text-sm font-semibold leading-5 text-fg">{a.name}</h2>
                          <span className={`badge shrink-0 ${a.unlocked ? "badge-ok" : "badge-muted"}`}>
                            {a.unlocked ? <CheckCircle2 size={11} /> : <Lock size={11} />}
                            {a.unlocked ? tx("Unlocked", "باز شده") : tx("Locked", "قفل")}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-muted">{a.description || tx("Complete the required activity in the app to unlock.", "برای باز شدن، فعالیت لازم را در اپ کامل کنید.")}</p>
                        <div className="portal-chip-row mt-2 text-[0.65rem]">
                          <span className="ds-chip py-0! text-[0.62rem]"><Coins size={11} className="text-amber-300" /> +{formatNumber(a.points, lang)} {tx("points", "امتیاز")}</span>
                          <span className="ds-chip max-w-full truncate py-0! text-[0.62rem]">{a.scope === "global" ? tx("All apps", "همه اپ‌ها") : a.app_name ?? tx("App", "اپ")}</span>
                        </div>
                      </div>
                    </div>
                    <div className="relative mt-4">
                      <div className="flex items-center justify-between gap-2 whitespace-nowrap text-[0.64rem] text-faint">
                        <span className="min-w-0 flex-1 truncate">
                          {a.unlocked
                            ? a.unlocked_at
                              ? `${tx("Unlocked", "باز شده")} ${formatDateTime(a.unlocked_at, lang)}`
                              : tx("Unlocked", "باز شده")
                            : `${tx("Progress", "پیشرفت")}: ${formatNumber(currentProgress, lang)} / ${formatNumber(targetProgress, lang)}`}
                        </span>
                        <span className="tnum shrink-0">{formatNumber(progress, lang)}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-input">
                        <div className={`h-full rounded-full ${a.unlocked ? "bg-gradient-to-r from-amber-400 to-fuchsia-400" : "bg-accent/70"}`} style={{ width: `${Math.max(a.unlocked ? 100 : 4, progress)}%` }} />
                      </div>
                    </div>
                    {a.rule ? (
                      <div className="relative mt-3 truncate whitespace-nowrap rounded-lg border border-line/60 bg-input/40 px-2.5 py-2 font-mono text-[0.62rem] text-faint">
                        {a.rule.event}
                        {a.rule.property ? ` · ${a.rule.property} ${a.rule.operator ?? "=="} ${String(a.rule.value ?? "")}` : ""}
                        {a.rule.count && a.rule.count > 1 ? ` ×${a.rule.count}` : ""}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
