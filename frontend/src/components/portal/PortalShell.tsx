"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Coins,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Medal,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trophy,
  UserRound,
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
  shortFa: string;
  icon: LucideIcon;
}

const PORTAL_NAV: PortalNavItem[] = [
  { href: "/portal/", labelEn: "Overview", labelFa: "نمای کلی", shortFa: "کلی", icon: LayoutDashboard },
  { href: "/portal/apps/", labelEn: "Connected apps", labelFa: "اپ‌های متصل", shortFa: "اپ‌ها", icon: Smartphone },
  { href: "/portal/activity/", labelEn: "Activity", labelFa: "فعالیت", shortFa: "فعالیت", icon: Activity },
  { href: "/portal/achievements/", labelEn: "Achievements", labelFa: "دستاوردها", shortFa: "دستاورد", icon: Trophy },
  { href: "/portal/points/", labelEn: "Points", labelFa: "امتیازها", shortFa: "امتیاز", icon: Coins },
  { href: "/portal/leaderboard/", labelEn: "Leaderboard", labelFa: "جدول امتیازات", shortFa: "رتبه‌ها", icon: Medal },
  { href: "/portal/support/", labelEn: "Support", labelFa: "پشتیبانی", shortFa: "پشتیبانی", icon: LifeBuoy },
  { href: "/portal/settings/", labelEn: "Profile & privacy", labelFa: "پروفایل و حریم خصوصی", shortFa: "پروفایل", icon: UserRound },
  { href: "/portal/security/", labelEn: "Security", labelFa: "امنیت", shortFa: "امنیت", icon: ShieldCheck },
];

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

  const initials = (user.display_name || user.username || "A").trim().charAt(0).toUpperCase();

  return (
    <PortalContext.Provider value={value}>
      <div className="user-skin min-h-screen">
        <div className="app-bg" />
        <div className="grid-overlay" />

        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 start-0 z-40 hidden w-[252px] flex-col border-e border-line bg-panel2/80 backdrop-blur-2xl lg:flex">
          <div className="px-4 pb-4 pt-5">
            <Link href="/" className="block">
              <ArionLogo size={34} subtitle={tx("User Portal", "پرونده کاربری")} />
            </Link>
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
          <div className="mx-3 mb-3 rounded-lg border border-line bg-input p-3.5">
            <div className="flex items-center gap-2 text-[0.68rem] font-medium text-muted">
              <Sparkles size={13} className="text-accent" />
              {tx("Points balance", "موجودی امتیاز")}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="ds-mono text-2xl font-bold text-fg">{user.points_balance}</span>
              <span className="text-[0.66rem] text-faint">{tx("points", "امتیاز")}</span>
            </div>
            <Link href="/portal/points/" className="mt-2 inline-flex items-center gap-1 text-[0.68rem] font-medium text-accent hover:underline">
              {tx("View points & history", "مشاهده امتیازها و تاریخچه")}
            </Link>
          </div>
          <div className="border-t border-line px-3 py-3">
            <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-linestrong bg-accent/15 text-sm font-bold text-fg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-fg">{user.display_name || user.username}</span>
                <span className="block truncate text-[0.65rem] text-muted">@{user.username}</span>
              </span>
              <button type="button" onClick={() => void logout()} className="btn btn-ghost btn-icon h-8! w-8!" title={tx("Sign out", "خروج")}>
                <LogOut size={15} />
              </button>
            </div>
          </div>
        </aside>

        <div className="flex min-h-screen flex-col transition-[padding] duration-300 lg:ps-[252px]">
          <header className="sticky top-0 z-30 border-b border-line bg-bg/70 backdrop-blur-2xl">
            <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center gap-3 px-4 sm:px-6 lg:px-8">
              <Link href="/" className="min-w-0 lg:hidden">
                <ArionLogo size={32} showWordmark subtitle={tx("User Portal", "پرونده کاربری")} />
              </Link>
              <div className="hidden min-w-0 flex-1 items-center gap-2 text-sm text-muted lg:flex">
                <span className="ds-chip">
                  <span className="status-dot status-dot-ok" />
                  {tx("Signed in with ARION", "واردشده با ARION")}
                </span>
                <span className="truncate text-xs text-faint">@{user.username}</span>
              </div>
              <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
                <PrefsToggles compact />
                <Link href="/portal/settings/" className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-linestrong bg-accent/15 text-xs font-bold text-fg lg:hidden" aria-label={tx("Profile", "پروفایل")}>
                  <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
                </Link>
                <button type="button" onClick={() => void logout()} className="btn btn-ghost btn-icon h-9! w-9! lg:hidden" aria-label={tx("Sign out", "خروج")}>
                  <LogOut size={17} />
                </button>
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-10">{children}</main>

          <footer className="hidden border-t border-line/70 px-6 py-4 text-center lg:block">
            <p className="text-[0.68rem] text-faint" dir="ltr">
              Powered by ARION (Amiraligrr Resource &amp; Infrastructure Operations Network) · founded by Amiraligrr , for everyone , everywhere
            </p>
          </footer>
        </div>

        {/* Mobile bottom navigation */}
        <nav className="portal-bottom-nav fixed inset-x-0 bottom-0 z-50 border-t border-linestrong bg-panel2/95 backdrop-blur-xl lg:hidden">
          <div className="ds-scroll-x flex items-stretch gap-0.5 px-1.5 pt-1.5">
            {PORTAL_NAV.map((item) => {
              const Icon = item.icon;
              const active = isPortalActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex min-w-[62px] flex-1 flex-col items-center gap-1 rounded-md px-1 py-1.5 text-[0.6rem] font-medium transition",
                    active ? "border border-accent/25 bg-accent/10 text-fg" : "border border-transparent text-muted hover:text-fg",
                  )}
                >
                  <Icon size={18} className={active ? "text-accent" : ""} />
                  <span className="truncate">{tx(item.labelEn, item.shortFa)}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </PortalContext.Provider>
  );
}
