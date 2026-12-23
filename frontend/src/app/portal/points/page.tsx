"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Coins, History, Medal, ShieldCheck, Sparkles, Trophy } from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { PointsSummary } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader } from "@/components/ui";

type Filter = "all" | "rule" | "achievement" | "adjustment";

const SOURCE_STYLE: Record<string, string> = {
  rule: "badge-info",
  achievement: "badge-purple",
  adjustment: "badge-warn",
  redemption: "badge-muted",
};

export default function PortalPointsPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const points = useApi<PointsSummary>("/me/points", { history_limit: 100 });
  const [filter, setFilter] = useState<Filter>("all");
  const data = points.data;

  const sourceLabel = (s: string) =>
    s === "rule"
      ? tx("Event rule", "قانون رویداد")
      : s === "achievement"
        ? tx("Achievement", "دستاورد")
        : s === "adjustment"
          ? tx("Manual adjustment", "تنظیم دستی")
          : s;

  const items = useMemo(() => {
    const list = data?.history ?? [];
    return filter === "all" ? list : list.filter((h) => h.source_type === filter);
  }, [data, filter]);

  const negative = useMemo(() => (data?.history ?? []).filter((h) => h.points < 0).reduce((acc, h) => acc + Math.abs(h.points), 0), [data]);
  const sourceCounts = useMemo(() => {
    const acc: Record<string, number> = { all: data?.history.length ?? 0, rule: 0, achievement: 0, adjustment: 0 };
    for (const h of data?.history ?? []) {
      acc[h.source_type] = (acc[h.source_type] ?? 0) + 1;
    }
    return acc;
  }, [data]);

  return (
    <div>
      <PageHeader
        eyebrow={tx("ARION Portal", "پرونده کاربری ARION")}
        title={tx("Points & ledger", "امتیازها و دفتر ثبت")}
        subtitle={tx(
          "Every point comes from a server-side rule evaluated on real in-app events or from an audited owner adjustment. Points are never accepted from the app itself.",
          "هر امتیاز از یک قانون سرور روی رویدادهای واقعی اپ یا یک تنظیم دستی ثبت‌شده توسط مالک می‌آید. امتیاز هرگز از خود اپلیکیشن پذیرفته نمی‌شود.",
        )}
        actions={<Link href="/portal/leaderboard/" className="btn btn-secondary btn-sm gap-1.5"><Medal size={14} /> {tx("Leaderboard", "جدول امتیازات")}</Link>}
      />

      {points.loading && !data ? <LoadingBlock /> : null}
      {points.error && !data ? <ErrorBlock message={points.error.message} onRetry={points.reload} /> : null}

      {data ? (
        <div className="space-y-4">
          <div className="ds-glass-strong relative overflow-hidden p-5 sm:p-7">
            <div className="orb end-[-8%] top-[-80%] h-72 w-72 bg-fuchsia-600/35" />
            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-muted">
                  <Coins size={15} className="text-amber-300" /> {tx("Current balance", "موجودی فعلی")}
                </div>
                <div className="tnum mt-2 flex items-baseline gap-2">
                  <span className="text-4xl font-extrabold tracking-tight text-fg sm:text-5xl">{formatNumber(data.balance, lang)}</span>
                  <span className="text-sm text-muted">{tx("points", "امتیاز")}</span>
                </div>
                <p className="mt-2 max-w-lg text-[0.7rem] leading-6 text-muted">
                  {tx("Points unlock achievements, prestige and opt-in leaderboard ranking. Activity is verified on the server from connected apps.", "امتیازها دستاوردها، اعتبار و رتبه در جدول اختیاری را باز می‌کنند. فعالیت در سرور از اپ‌های متصل بررسی می‌شود.")}
                </p>
              </div>
              <div className="grid w-full grid-cols-2 gap-3 sm:min-w-[280px] sm:w-auto">
                <div className="ds-glass-soft min-w-0 px-4 py-3">
                  <div className="truncate whitespace-nowrap text-[0.65rem] text-faint">{tx("Lifetime earned", "مجموع کسب‌شده")}</div>
                  <div className="tnum mt-1 inline-flex items-center gap-1 whitespace-nowrap text-lg font-bold text-ok">
                    <ArrowUpRight size={15} /> {formatNumber(data.lifetime_earned, lang)}
                  </div>
                </div>
                <div className="ds-glass-soft min-w-0 px-4 py-3">
                  <div className="truncate whitespace-nowrap text-[0.65rem] text-faint">{tx("Deductions", "کسرها")}</div>
                  <div className="tnum mt-1 inline-flex items-center gap-1 whitespace-nowrap text-lg font-bold text-bad">
                    <ArrowDownRight size={15} /> {formatNumber(negative, lang)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="ds-glass p-4 lg:col-span-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-fg"><ShieldCheck size={15} className="text-accent" /> {tx("How points are earned", "نحوه کسب امتیاز")}</div>
              <ul className="mt-3 space-y-2.5 text-[0.7rem] leading-6 text-muted">
                <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />{tx("Connected apps send events to ARION; server rules award points per event with optional daily limits.", "اپ‌های متصل رویدادها را به ARION می‌فرستند؛ قوانین سرور برای هر رویداد با سقف روزانه اختیاری امتیاز می‌دهند.")}</li>
                <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />{tx("Unlocking an achievement may grant bonus points once.", "باز کردن یک دستاورد ممکن است یک‌بار امتیاز هدیه بدهد.")}</li>
                <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300" />{tx("Duplicate events are ignored by idempotency, so retries never double-award points.", "رویدادهای تکراری با شناسه یکتا نادیده گرفته می‌شوند، پس تلاش مجدد امتیاز را دوباره نمی‌دهد.")}</li>
                <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ok" />{tx("The owner can apply a documented manual adjustment; all changes stay in this ledger.", "مالک می‌تواند تنظیم دستی مستند انجام دهد؛ همه تغییرات در همین دفتر ثبت می‌مانند.")}</li>
              </ul>
            </div>

            <div className="ds-glass overflow-hidden lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-fg"><History size={16} className="text-accent" /> {tx("Points history", "تاریخچه امتیازها")}</div>
                <div className="scroll-thin flex max-w-full items-center gap-1 overflow-x-auto">
                  {(["all", "rule", "achievement", "adjustment"] as Filter[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFilter(f)}
                      className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[0.68rem] font-medium transition ${filter === f ? "bg-accent text-white" : "text-muted hover:bg-white/5 hover:text-fg"}`}
                    >
                      {f === "all" ? tx("All", "همه") : sourceLabel(f)}
                      <span className="tnum ms-1 opacity-70">{formatNumber(sourceCounts[f] ?? 0, lang)}</span>
                    </button>
                  ))}
                </div>
              </div>
              {items.length === 0 ? (
                <EmptyState
                  icon={Sparkles}
                  title={tx("No points yet", "هنوز امتیازی نیست")}
                  description={tx("Use a connected app linked to your ARION account. When it sends matching events, your points appear here automatically.", "از یک اپ متصل به حساب ARION استفاده کنید. وقتی رویدادهای مطابق ارسال شوند، امتیازها به‌صورت خودکار اینجا نمایش داده می‌شوند.")}
                  action={<Link href="/portal/apps/" className="btn btn-secondary btn-sm">{tx("Connected apps", "اپ‌های متصل")}</Link>}
                />
              ) : (
                <div className="table-wrap scroll-thin max-h-[520px] overflow-y-auto">
                  <table className="table min-w-[560px]">
                    <thead>
                      <tr>
                        <th>{tx("Reason", "دلیل")}</th>
                        <th>{tx("Source", "منبع")}</th>
                        <th>{tx("App", "اپ")}</th>
                        <th className="text-end">{tx("Points", "امتیاز")}</th>
                        <th>{tx("When", "زمان")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((h) => (
                        <tr key={h.id}>
                          <td className="max-w-[260px]">
                            <div className="truncate text-xs font-medium text-fg">{h.reason}</div>
                          </td>
                          <td>
                            <span className={`badge ${SOURCE_STYLE[h.source_type] ?? "badge-muted"}`}>{sourceLabel(h.source_type)}</span>
                          </td>
                          <td className="text-xs text-muted">{h.app_name ?? tx("Global", "سراسری")}</td>
                          <td className={`tnum text-end text-xs font-bold ${h.points >= 0 ? "text-ok" : "text-bad"}`}>
                            {h.points > 0 ? "+" : ""}
                            {formatNumber(h.points, lang)}
                          </td>
                          <td className="whitespace-nowrap text-[0.68rem] text-faint">{formatDateTime(h.created_at, lang)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="ds-glass flex flex-col items-start gap-3 p-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
            <span className="inline-flex min-w-0 max-w-full items-center gap-2 whitespace-nowrap"><Trophy size={15} className="shrink-0 text-amber-300" /> <span className="truncate">{tx("Want to see how you rank?", "می‌خواهید رتبه خود را ببینید؟")}</span></span>
            <Link href="/portal/leaderboard/" className="btn btn-primary btn-sm shrink-0 gap-1.5"><Medal size={14} /> {tx("Open leaderboard", "باز کردن جدول امتیازات")}</Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
