"use client";

import { useState } from "react";
import Link from "next/link";
import { Crown, EyeOff, Medal, Settings2, ShieldCheck, Trophy, UserRound } from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { ConnectedApp, LeaderboardData } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { usePortal } from "@/components/portal/PortalShell";
import { formatNumber } from "@/lib/utils";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader } from "@/components/ui";

type Period = "global" | "weekly" | "monthly";

export default function PortalLeaderboardPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const { user } = usePortal();
  const [period, setPeriod] = useState<Period>("global");
  const [appId, setAppId] = useState("");
  const apps = useApi<{ items: ConnectedApp[] }>("/account/apps");
  const board = useApi<LeaderboardData>("/me/leaderboard", { period, app_id: appId || undefined, limit: 50 });

  const data = board.data;
  const optedIn = user.privacy?.leaderboard_opt_in === true;
  const podium = data?.items.slice(0, 3) ?? [];
  const rest = data?.items.slice(3) ?? [];

  return (
    <div>
      <PageHeader
        eyebrow={tx("ARION Portal", "پرونده کاربری ARION")}
        title={tx("Opt-in leaderboard", "جدول امتیازات اختیاری")}
        subtitle={tx(
          "Compare points globally, weekly or monthly and per connected app. Only users who opted in appear here — phone numbers are never shown.",
          "امتیازها را کلی، هفتگی یا ماهانه و برای هر اپ متصل مقایسه کنید. فقط کاربرانی که رضایت داده‌اند اینجا نمایش داده می‌شوند — شماره تلفن هرگز نمایش داده نمی‌شود.",
        )}
        actions={
          <Link href="/portal/settings/" className="btn btn-secondary btn-sm gap-1.5">
            <Settings2 size={14} /> {tx("Privacy settings", "تنظیمات حریم خصوصی")}
          </Link>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex shrink-0 items-center gap-1 rounded-full border border-line bg-panel2/70 p-1">
          {(["global", "weekly", "monthly"] as Period[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition ${period === p ? "bg-accent text-white" : "text-muted hover:text-fg"}`}
            >
              {p === "global" ? tx("Global", "کلی") : p === "weekly" ? tx("Weekly", "هفتگی") : tx("Monthly", "ماهانه")}
            </button>
          ))}
        </div>
        <select className="select w-full sm:max-w-xs" value={appId} onChange={(e) => setAppId(e.target.value)}>
          <option value="">{tx("All applications", "همه اپلیکیشن‌ها")}</option>
          {apps.data?.items.map((a) => (
            <option key={a.app_id} value={a.app_id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      {!optedIn ? (
        <div className="ds-glass mb-4 flex flex-col items-start justify-between gap-3 border-warn/25 p-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-start gap-2">
            <EyeOff size={17} className="mt-0.5 shrink-0 text-warn" />
            <p className="min-w-0 text-xs leading-6 text-muted">
              {tx("You are currently hidden from the leaderboard. You can still browse, and you can join or leave anytime from privacy settings.", "شما در حال حاضر در جدول امتیازات نمایش داده نمی‌شوید. همچنان می‌توانید مشاهده کنید و هر زمان از تنظیمات حریم خصوصی عضو یا خارج شوید.")}
            </p>
          </div>
          <Link href="/portal/settings/" className="btn btn-secondary btn-sm shrink-0">{tx("Change privacy", "تغییر حریم خصوصی")}</Link>
        </div>
      ) : null}

      {board.loading && !data ? <LoadingBlock /> : null}
      {board.error && !data ? <ErrorBlock message={board.error.message} onRetry={board.reload} /> : null}

      {data && data.enabled === false ? (
        <div className="ds-glass">
          <EmptyState icon={Trophy} title={tx("Leaderboard is currently disabled", "جدول امتیازات فعلاً غیرفعال است")} description={tx("The platform owner has disabled the leaderboard for now. Your points are still recorded.", "مالک پلتفرم فعلاً جدول امتیازات را غیرفعال کرده است. امتیازهای شما همچنان ثبت می‌شوند.")} />
        </div>
      ) : null}

      {data && data.enabled !== false ? (
        <div className="space-y-4">
          {data.items.length === 0 ? (
            <div className="ds-glass">
              <EmptyState
                icon={Medal}
                title={tx("No ranked users yet", "هنوز کاربر رتبه‌داری نیست")}
                description={tx("Leaderboards fill up as opted-in users earn points from connected apps. Opt in from privacy settings to join.", "جدول امتیازات با کسب امتیاز کاربران دارای رضایت از اپ‌های متصل پر می‌شود. برای عضویت از تنظیمات حریم خصوصی فعال کنید.")}
                action={<Link href="/portal/points/" className="btn btn-secondary btn-sm">{tx("View my points", "مشاهده امتیازهای من")}</Link>}
              />
            </div>
          ) : (
            <>
              {podium.length > 0 ? (
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  {[1, 0, 2].map((index) => {
                    const entry = podium[index];
                    if (!entry) return <div key={index} className="hidden sm:block" />;
                    const me = entry.user_id === user.user_id;
                    const rank = entry.rank;
                    const tone =
                      rank === 1
                        ? "border-amber-400/35 bg-amber-500/10 text-amber-300"
                        : rank === 2
                          ? "border-slate-300/30 bg-slate-400/10 text-slate-200"
                          : "border-orange-400/30 bg-orange-500/10 text-orange-300";
                    return (
                      <div key={entry.user_id} className={`ds-glass relative min-w-0 overflow-hidden p-3 text-center sm:p-5 ${me ? "ds-ring-accent" : ""} ${index === 0 ? "sm:-translate-y-2" : ""}`}>
                        <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-xl border border-line bg-input sm:h-10 sm:w-10 sm:rounded-2xl">
                          {rank === 1 ? <Crown size={16} className="text-amber-300 sm:h-[18px] sm:w-[18px]" /> : <Medal size={16} className={rank === 2 ? "text-slate-300 sm:h-[18px] sm:w-[18px]" : "text-orange-300 sm:h-[18px] sm:w-[18px]"} />}
                        </div>
                        <div className="relative mx-auto mt-2.5 h-12 w-12 overflow-hidden rounded-2xl border border-linestrong bg-accent/15 sm:mt-3 sm:h-16 sm:w-16">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={entry.avatar_url} alt="" className="h-full w-full object-cover" />
                        </div>
                        <div className="mt-2 truncate text-xs font-semibold text-fg sm:text-sm">{entry.display_name}</div>
                        <div className="truncate text-[0.62rem] text-muted sm:text-[0.68rem]">@{entry.username ?? "private"}</div>
                        <div className={`mx-auto mt-2.5 inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.62rem] font-bold sm:mt-3 sm:gap-1.5 sm:px-3 sm:py-1 sm:text-xs ${tone}`}>
                          <Trophy size={11} className="shrink-0 sm:h-[13px] sm:w-[13px]" /> <span className="truncate">{formatNumber(entry.points, lang)} {tx("pts", "امتیاز")}</span>
                        </div>
                        <div className="mt-1.5 text-[0.62rem] text-faint">#{rank}</div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              <div className="ds-glass overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2 whitespace-nowrap text-sm font-semibold text-fg">
                    <Medal size={16} className="shrink-0 text-accent" /> <span className="truncate">{tx("Rankings", "رتبه‌بندی")}</span>
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-[0.66rem] text-faint">
                    {period === "global" ? tx("All-time points", "امتیاز کل دوران") : period === "weekly" ? tx("Last 7 days", "۷ روز گذشته") : tx("Last 30 days", "۳۰ روز گذشته")}
                  </span>
                </div>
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
                      {[...podium, ...rest].map((entry) => {
                        const me = entry.user_id === user.user_id;
                        return (
                          <tr key={entry.user_id} className={me ? "bg-accent/10" : ""}>
                            <td className="tnum font-semibold text-fg">#{entry.rank}</td>
                            <td>
                              <div className="flex items-center gap-2.5">
                                <span className="h-8 w-8 shrink-0 overflow-hidden rounded-xl border border-line bg-accent/15">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={entry.avatar_url} alt="" className="h-full w-full object-cover" />
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-fg">
                                    {entry.display_name}
                                    {me ? <span className="badge badge-purple ms-2 py-0! text-[0.6rem]">{tx("You", "شما")}</span> : null}
                                  </div>
                                  <div className="truncate text-[0.65rem] text-faint">{entry.username ? `@${entry.username}` : tx("Private username", "نام کاربری خصوصی")}</div>
                                </div>
                              </div>
                            </td>
                            <td className="tnum text-end text-xs font-bold text-fg">{formatNumber(entry.points, lang)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
          <div className="ds-glass flex items-start gap-3 p-4">
            <ShieldCheck size={17} className="mt-0.5 shrink-0 text-accent" />
            <p className="text-[0.68rem] leading-6 text-muted">
              {tx("Privacy: ranking only shows your display name, username (if your profile is public), avatar and points. Phone numbers, city and private details are never part of leaderboard responses.", "حریم خصوصی: رتبه‌بندی فقط نام نمایشی، نام کاربری (در صورت عمومی بودن پروفایل)، آواتار و امتیاز شما را نشان می‌دهد. شماره تلفن، شهر و جزئیات خصوصی هرگز در پاسخ جدول امتیازات نیستند.")}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
