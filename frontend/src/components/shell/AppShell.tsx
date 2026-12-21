"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/I18nProvider";
import { useAuth } from "@/components/providers";
import { ArionMark } from "@/components/brand/Logo";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { CommandPalette } from "./CommandPalette";

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("arion_sidebar_collapsed");
    if (saved === "1") setCollapsed(true);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem("arion_sidebar_collapsed", collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!loading && !user && !pathname.startsWith("/login")) {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      router.replace(`/login/?next=${next}`);
    }
  }, [loading, user, pathname, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4">
        <div className="app-bg" />
        <div className="orb start-[10%] top-[14%] h-64 w-64 bg-violet-600" />
        <ArionMark size={64} className="animate-pulse" />
        <div className="text-sm text-muted">{loading ? t("common.loading") : t("login.signingIn")}</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <div className="app-bg" />
      <div className="grid-overlay" />
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className={cn("flex min-h-screen flex-col transition-[padding] duration-300", collapsed ? "lg:ps-[84px]" : "lg:ps-[268px]")}>
        <Topbar onOpenMenu={() => setMobileOpen(true)} onOpenPalette={() => setPaletteOpen(true)} />
        <main className="mx-auto w-full max-w-[1560px] flex-1 px-4 pb-10 pt-6 sm:px-6 lg:px-8">{children}</main>
        <footer className="border-t border-line/70 px-4 py-4 text-center sm:px-6">
          <p className="text-[0.68rem] text-faint" dir="ltr">
            Powered by ARION (Amiraligrr Resource &amp; Infrastructure Operations Network) · founded by Amiraligrr , for everyone , everywhere
          </p>
        </footer>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}

export function usePageTitle() {
  void 0;
}
