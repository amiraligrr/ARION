"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronRight,
  Clock3,
  Coins,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  Medal,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trophy,
  UserRound,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, setUserCsrfToken } from "@/lib/api";
import type { ArionUser } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import { ArionLogo, ArionMark } from "@/components/brand/Logo";
import { PrefsToggles } from "@/components/public/Prefs";

interface PortalContextValue {
  user: ArionUser;
  setUser: (user: ArionUser) => void;
  reloadUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

export function usePortal(): PortalContextValue {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error("usePortal must be used inside PortalShell");
  return ctx;
}

interface PortalNavItem {
  href: string;
  labelEn: string;
  labelFa: string;
  shortEn?: string;
  shortFa: string;
  icon: LucideIcon;
  primary?: boolean;
}

const PORTAL_NAV: PortalNavItem[] = [
  { href: "/portal/", labelEn: "Overview", labelFa: "نمای کلی", shortEn: "Overview", shortFa: "کلی", icon: LayoutDashboard, primary: true },
  { href: "/portal/apps/", labelEn: "Connected apps", labelFa: "اپ‌های متصل", shortEn: "Apps", shortFa: "اپ‌ها", icon: Smartphone },
  { href: "/portal/activity/", labelEn: "Play time", labelFa: "زمان استفاده", shortEn: "Play time", shortFa: "زمان", icon: Clock3, primary: true },
  { href: "/portal/achievements/", labelEn: "Achievements", labelFa: "دستاوردها", shortEn: "Awards", shortFa: "دستاورد", icon: Trophy, primary: true },
  { href: "/portal/points/", labelEn: "Points", labelFa: "امتیازها", shortEn: "Points", shortFa: "امتیاز", icon: Coins },
  { href: "/portal/leaderboard/", labelEn: "Leaderboard", labelFa: "جدول امتیازات", shortEn: "Leaderboard", shortFa: "رتبه‌ها", icon: Medal },
  { href: "/portal/support/", labelEn: "Support", labelFa: "پشتیبانی", shortEn: "Support", shortFa: "پشتیبانی", icon: LifeBuoy },
  { href: "/portal/settings/", labelEn: "Profile & privacy", labelFa: "پروفایل و حریم خصوصی", shortEn: "Profile", shortFa: "پروفایل", icon: UserRound },
  { href: "/portal/security/", labelEn: "Security", labelFa: "امنیت", shortEn: "Security", shortFa: "امنیت", icon: ShieldCheck },
];

const PRIMARY_NAV = PORTAL_NAV.filter((item) => item.primary);
const MORE_NAV = PORTAL_NAV.filter((item) => !item.primary);

function isPortalActive(pathname: string, href: string): boolean {
  const p = pathname.replace(/\/+$/, "") || "/";
  const h = href.replace(/\/+$/, "") || "/";
  if (h === "/portal") return p === "/portal";
  return p === h || p.startsWith(h + "/");
}

export function PortalShell({ children }: { children: ReactNode }) {
  const { lang } = useI18n();
  const toast = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUserState] = useState<ArionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);

  const redirectToLogin = useCallback(() => {
    const current = typeof window !== "undefined" ? window.location.pathname + window.location.search : "/portal/";
    router.replace(`/account/login/?return=${encodeURIComponent(current)}`);
  }, [router]);

  const load = useCallback(async () => {
    try {
      const res = await api<{ user: ArionUser; csrf_token: string }>("/account/me", { skipAuthEvent: true });
      setUserCsrfToken(res.data.csrf_token);
      setUserState(res.data.user);
      setLoading(false);
      return true;
    } catch {
      setUserCsrfToken(null);
      setUserState(null);
      setLoading(false);
      redirectToLogin();
      return false;
    }
  }, [redirectToLogin]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onUnauthorized = () => {
      setUserCsrfToken(null);
      setUserState(null);
      redirectToLogin();
    };
    window.addEventListener("arion:user-unauthorized", onUnauthorized);
    return () => window.removeEventListener("arion:user-unauthorized", onUnauthorized);
  }, [redirectToLogin]);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [moreOpen]);

  const logout = useCallback(async () => {
    try {
      await api("/account/logout", { method: "POST" });
    } catch {
      /* session may already be gone */
    }
    setUserCsrfToken(null);
    setUserState(null);
    router.replace("/account/login/");
  }, [router]);

  const reloadUser = useCallback(async () => {
    try {
      const res = await api<{ user: ArionUser; csrf_token: string }>("/account/me", { skipAuthEvent: true });
      setUserCsrfToken(res.data.csrf_token);
      setUserState(res.data.user);
    } catch {
      /* handled by page */
    }
  }, []);

  const setUser = useCallback((next: ArionUser) => setUserState(next), []);

  const value = useMemo<PortalContextValue | null>(
    () => (user ? { user, setUser, reloadUser, logout } : null),
    [user, setUser, reloadUser, logout],
  );

  if (loading || !user || !value) {
    return (
      <div className="user-skin flex min-h-screen flex-col items-center justify-center gap-4">
        <div className="app-bg" />
        <div className="orb start-[10%] top-[14%] h-64 w-64 bg-violet-600" />
        <ArionMark size={64} className="animate-pulse" />
        <div className="text-sm text-muted">{tx("Opening your ARION portal…", "در حال باز کردن پرونده ARION شما…")}</div>
      </div>
    );
  }

  const isAdmin = Boolean(user.is_admin || user.role === "admin");
  const moreActive = MORE_NAV.some((item) => isPortalActive(pathname, item.href));

  return (
    <PortalContext.Provider value={value}>
      <div className="user-skin portal-root min-h-screen">
        <div className="app-bg" />
        <div className="grid-overlay" />

        {/* Desktop sidebar */}
        <aside className="portal-sidebar fixed inset-y-0 start-0 z-40 hidden w-[264px] flex-col border-e border-line backdrop-blur-2xl lg:flex">
          <div className="px-5 pb-4 pt-5">
            <Link href="/" className="block">
              <ArionLogo size={36} subtitle={tx("User Portal", "پرونده کاربری")} />
            </Link>
            <p className="mt-2 text-[0.57rem] font-medium leading-4 text-faint" dir="ltr">
              Amiraligrr Resource &amp; Intelligence Operations Network
            </p>
          </div>
          <nav className="scroll-thin flex-1 overflow-y-auto px-3 pb-4">
            <div className="mb-2 px-3 text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-faint">
              {tx("ARION Account", "حساب ARION")}
            </div>
            <div className="flex flex-col gap-1">
              {PORTAL_NAV.map((item) => {
                const Icon = item.icon;
                const active = isPortalActive(pathname, item.href);
                return (
                  <Link key={item.href} href={item.href} className={cn("nav-item", active && "nav-item-active")}>
                    <Icon size={17} className="shrink-0" />
                    <span className="truncate">{tx(item.labelEn, item.labelFa)}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
          <div className="mx-3 mb-3 rounded-2xl border border-white/15 bg-white/[0.05] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl">
            <div className="flex items-center gap-2 text-[0.68rem] font-medium text-muted">
              <Sparkles size={13} className="text-accent" />
              {tx("Points balance", "موجودی امتیاز")}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="glass-highlight-text ds-mono text-2xl font-bold">{user.points_balance}</span>
              <span className="text-[0.66rem] text-faint">{tx("points", "امتیاز")}</span>
            </div>
            <Link href="/portal/points/" className="mt-2 inline-flex items-center gap-1 whitespace-nowrap text-[0.68rem] font-medium text-accent hover:underline">
              {tx("View points & history", "مشاهده امتیازها و تاریخچه")}
            </Link>
          </div>
          <div className="border-t border-line px-3 py-3">
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] px-2.5 py-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-linestrong bg-accent/15 text-sm font-bold text-fg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-fg">{user.display_name || user.username}</span>
                <span className="block truncate text-[0.65rem] text-muted">@{user.username}</span>
              </span>
              {isAdmin ? <ShieldCheck size={15} className="shrink-0 text-warn" aria-label={tx("ARION Admin", "مدیر ARION")} /> : null}
              <button type="button" onClick={() => void logout()} className="btn btn-ghost btn-icon h-8! w-8!" title={tx("Sign out", "خروج")}>
                <LogOut size={15} />
              </button>
            </div>
            {isAdmin ? (
              <Link href="/owner/" className="portal-admin-link mt-2">
                <ShieldCheck size={13} />
                <span className="truncate">{tx("Owner console", "کنسول مالک")}</span>
              </Link>
            ) : null}
          </div>
        </aside>

        <div className="flex min-h-screen flex-col transition-[padding] duration-300 lg:ps-[264px]">
          <header className="portal-topbar sticky top-0 z-30 border-b border-line bg-bg/70 backdrop-blur-2xl">
            <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center gap-2 px-3 sm:gap-3 sm:px-6 lg:px-8">
              <Link href="/" className="min-w-0 shrink lg:hidden" aria-label="ARION home">
                <ArionLogo
                  size={30}
                  className="gap-2"
                  subtitle={tx("User Portal", "پرونده کاربری")}
                  subtitleClassName="hidden sm:block"
                />
              </Link>
              <div className="hidden min-w-0 flex-1 items-center gap-2.5 text-sm text-muted lg:flex">
                <span className="ds-chip whitespace-nowrap">
                  <span className="status-dot status-dot-ok" />
                  {tx("Signed in with ARION", "واردشده با ARION")}
                </span>
                {isAdmin ? (
                  <span className="ds-chip whitespace-nowrap border-warn/30 text-warn">
                    <ShieldCheck size={12} />
                    {tx("ARION Admin", "مدیر ARION")}
                  </span>
                ) : null}
                <span className="truncate text-xs text-faint">@{user.username}</span>
              </div>
              <div className="portal-topbar-actions ms-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
                <PrefsToggles compact />
                <Link
                  href="/portal/settings/"
                  className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-linestrong bg-accent/15 text-xs font-bold text-fg lg:hidden"
                  aria-label={tx("Profile & privacy", "پروفایل و حریم خصوصی")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
                </Link>
              </div>
            </div>
          </header>

          <main className="portal-main mx-auto w-full max-w-[1280px] flex-1 px-3.5 pb-32 pt-5 sm:px-6 sm:pb-36 sm:pt-6 lg:px-8 lg:pb-10">{children}</main>
        </div>

        {/* Mobile liquid-glass floating dock: primary items + More sheet */}
        <nav className="portal-bottom-nav fixed inset-x-0 bottom-0 z-50 px-2.5 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-1 lg:hidden" aria-label={tx("Portal navigation", "ناوبری پرونده")}>
          <div className="portal-dock mx-auto grid max-w-[540px] grid-cols-5 items-stretch gap-0.5 rounded-[26px] p-1.5">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = isPortalActive(pathname, item.href);
              return (
                <Link key={item.href} href={item.href} data-active={active ? "true" : "false"}>
                  <Icon size={18} />
                  <span className="portal-dock-label">{tx(item.shortEn ?? item.labelEn, item.shortFa)}</span>
                </Link>
              );
            })}
            <button
              type="button"
              className="portal-dock-more"
              data-active={moreActive || moreOpen ? "true" : "false"}
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
            >
              <LayoutGrid size={18} />
              <span className="portal-dock-label">{tx("More", "بیشتر")}</span>
            </button>
          </div>
        </nav>

        {moreOpen ? (
          <div
            className="portal-more-backdrop lg:hidden"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setMoreOpen(false);
            }}
          >
            <div className="portal-more-sheet" role="dialog" aria-modal="true" aria-label={tx("More", "بیشتر")}>
              <div className="portal-more-handle" aria-hidden="true" />
              <div className="flex items-start justify-between gap-3 px-1 pb-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-linestrong bg-accent/15 text-sm font-bold text-fg">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-fg">{user.display_name || user.username}</span>
                      {isAdmin ? (
                        <span className="ds-chip shrink-0 border-warn/30 px-1.5! py-0.5! text-[0.58rem] text-warn">
                          <ShieldCheck size={10} /> {tx("Admin", "مدیر")}
                        </span>
                      ) : null}
                    </div>
                    <span className="mt-0.5 block truncate text-[0.66rem] text-muted">@{user.username}</span>
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-icon h-9! w-9! shrink-0" onClick={() => setMoreOpen(false)} aria-label={tx("Close", "بستن")}>
                  <X size={17} />
                </button>
              </div>

              <div className="portal-more-list">
                {MORE_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = isPortalActive(pathname, item.href);
                  return (
                    <Link key={item.href} href={item.href} className={cn("portal-more-item", active && "is-active")} onClick={() => setMoreOpen(false)}>
                      <span className="portal-more-icon">
                        <Icon size={17} />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{tx(item.labelEn, item.labelFa)}</span>
                      <ChevronRight size={15} className="shrink-0 text-faint rtl:rotate-180" />
                    </Link>
                  );
                })}
                {isAdmin ? (
                  <Link href="/owner/" className="portal-more-item is-admin" onClick={() => setMoreOpen(false)}>
                    <span className="portal-more-icon">
                      <ShieldCheck size={17} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{tx("Owner console", "کنسول مالک")}</span>
                    <ChevronRight size={15} className="shrink-0 text-faint rtl:rotate-180" />
                  </Link>
                ) : null}
              </div>

              <button type="button" className="portal-more-signout" onClick={() => void logout()}>
                <LogOut size={16} />
                <span>{tx("Sign out", "خروج از حساب")}</span>
              </button>
              <p className="mt-3 text-center text-[0.58rem] leading-4 text-faint" dir="ltr">
                Powered by ARION · Amiraligrr Resource &amp; Intelligence Operations Network
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </PortalContext.Provider>
  );
}
