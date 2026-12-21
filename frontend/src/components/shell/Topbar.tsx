"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, ChevronDown, Globe, LogOut, Menu, Monitor, Moon, Search, Settings, Sun } from "lucide-react";
import { cn, formatRelative } from "@/lib/utils";
import { useApi } from "@/lib/hooks";
import { api } from "@/lib/api";
import type { NotificationItem } from "@/lib/types";
import { useI18n } from "@/i18n/I18nProvider";
import { useAuth, useTheme, useToast } from "@/components/providers";
import { useClickOutside } from "@/lib/hooks";
import { ArionMark } from "@/components/brand/Logo";

export function Topbar({ onOpenMenu, onOpenPalette }: { onOpenMenu: () => void; onOpenPalette: () => void }) {
  const { t, lang, setLang } = useI18n();
  const { theme, setTheme } = useTheme();
  const { user, logout } = useAuth();
  const toast = useToast();
  const router = useRouter();

  const [openMenu, setOpenMenu] = useState<"none" | "notifications" | "profile" | "theme" | "lang">("none");
  const closeMenus = () => setOpenMenu("none");
  const menuRef = useClickOutside<HTMLDivElement>(closeMenus);

  const notifications = useApi<{ items: NotificationItem[]; unread: number }>("/notifications", { limit: 20 });
  const items = notifications.data?.items ?? [];
  const unread = notifications.data?.unread ?? 0;

  useEffect(() => {
    const timer = window.setInterval(() => notifications.reload(), 60000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (openMenu === "notifications") notifications.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openMenu]);

  const markAllRead = async () => {
    try {
      await api("/notifications/read-all", { method: "POST" });
      notifications.reload();
    } catch {
      toast.error(t("error.generic"));
    }
  };

  const openNotification = async (n: NotificationItem) => {
    try {
      if (!n.is_read) await api(`/notifications/${n.id}/read`, { method: "POST" });
    } catch {
      /* ignore */
    }
    setOpenMenu("none");
    notifications.reload();
    if (n.link) router.push(n.link.endsWith("/") ? n.link : n.link);
  };

  const themeOptions: Array<{ key: "dark" | "light" | "system"; icon: typeof Sun; labelKey: "common.dark" | "common.light" | "common.system" }> = [
    { key: "dark", icon: Moon, labelKey: "common.dark" },
    { key: "light", icon: Sun, labelKey: "common.light" },
    { key: "system", icon: Monitor, labelKey: "common.system" },
  ];
  const ThemeIcon = theme === "light" ? Sun : theme === "system" ? Monitor : Moon;

  const severityDot: Record<string, string> = {
    success: "status-dot-ok",
    info: "status-dot-muted",
    warning: "status-dot-warn",
    error: "status-dot-bad",
  };

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/70 backdrop-blur-2xl">
      <div className="mx-auto flex h-16 w-full max-w-[1560px] items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
        <button type="button" className="btn btn-ghost btn-icon lg:hidden" onClick={onOpenMenu} aria-label={t("nav.menu")}>
          <Menu size={19} />
        </button>

        <button
          type="button"
          onClick={onOpenPalette}
          className="group flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-line bg-input px-3 text-start text-xs text-faint transition hover:border-linestrong sm:max-w-md"
        >
          <Search size={15} className="shrink-0 text-muted transition group-hover:text-accent" />
          <span className="flex-1 truncate">{t("topbar.searchPlaceholder")}</span>
          <span className="kbd hidden sm:inline-flex">Ctrl + K</span>
        </button>

        <div className="ms-auto flex items-center gap-1 sm:gap-1.5" ref={menuRef}>
          {/* Notifications */}
          <div className="relative">
            <button
              type="button"
              className={cn("btn btn-ghost btn-icon relative", openMenu === "notifications" && "bg-white/5 text-fg")}
              onClick={() => setOpenMenu(openMenu === "notifications" ? "none" : "notifications")}
              aria-label={t("topbar.notifications")}
            >
              <Bell size={18} />
              {unread > 0 && (
                <span className="absolute end-2 top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-500 to-rose-500 px-1 text-[0.58rem] font-bold text-white shadow">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </button>
            {openMenu === "notifications" && (
              <div className="animate-in absolute end-0 top-12 z-50 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-linestrong bg-panel2 shadow-2xl">
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <div className="text-sm font-semibold text-fg">
                    {t("topbar.notifications")}
                    {unread > 0 ? <span className="ms-2 text-[0.68rem] font-normal text-muted">{unread} {t("topbar.unread")}</span> : null}
                  </div>
                  {unread > 0 ? (
                    <button type="button" onClick={markAllRead} className="flex items-center gap-1 text-[0.7rem] text-accent hover:underline">
                      <CheckCheck size={13} /> {t("topbar.markAllRead")}
                    </button>
                  ) : null}
                </div>
                <div className="scroll-thin max-h-[380px] overflow-y-auto">
                  {items.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-muted">{t("topbar.noNotifications")}</div>
                  ) : (
                    items.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => void openNotification(n)}
                        className={cn("flex w-full items-start gap-2.5 border-b border-line/60 px-4 py-3 text-start transition hover:bg-white/5", !n.is_read && "bg-accent/[0.07]")}
                      >
                        <span className={cn("status-dot mt-1.5", severityDot[n.severity] ?? "status-dot-muted", n.severity === "info" && "bg-cyan!")} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium text-fg">{n.title}</span>
                          {n.message ? <span className="mt-0.5 block line-clamp-2 text-[0.7rem] leading-5 text-muted">{n.message}</span> : null}
                          <span className="mt-1 block text-[0.64rem] text-faint">{formatRelative(n.created_at, lang)}</span>
                        </span>
                        {!n.is_read ? <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> : null}
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Theme */}
          <div className="relative">
            <button
              type="button"
              className={cn("btn btn-ghost btn-icon", openMenu === "theme" && "bg-white/5 text-fg")}
              onClick={() => setOpenMenu(openMenu === "theme" ? "none" : "theme")}
              aria-label={t("topbar.switchTheme")}
            >
              <ThemeIcon size={17} />
            </button>
            {openMenu === "theme" && (
              <div className="animate-in absolute end-0 top-12 z-50 w-40 overflow-hidden rounded-xl border border-linestrong bg-panel2 p-1.5 shadow-2xl">
                {themeOptions.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setTheme(opt.key);
                        closeMenus();
                      }}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition",
                        theme === opt.key ? "bg-accent/20 text-fg" : "text-muted hover:bg-white/5 hover:text-fg",
                      )}
                    >
                      <Icon size={14} /> {t(opt.labelKey)}
                      {theme === opt.key ? <span className="ms-auto h-1.5 w-1.5 rounded-full bg-accent" /> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Language */}
          <div className="relative">
            <button
              type="button"
              className={cn("btn btn-ghost h-[38px] gap-1.5 px-2.5", openMenu === "lang" && "bg-white/5 text-fg")}
              onClick={() => setOpenMenu(openMenu === "lang" ? "none" : "lang")}
              aria-label={t("topbar.selectLanguage")}
            >
              <Globe size={17} />
              <span className="hidden text-xs font-medium sm:inline">{lang === "fa" ? "فا" : "EN"}</span>
            </button>
            {openMenu === "lang" && (
              <div className="animate-in absolute end-0 top-12 z-50 w-44 overflow-hidden rounded-xl border border-linestrong bg-panel2 p-1.5 shadow-2xl">
                {(["fa", "en"] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setLang(code);
                      closeMenus();
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition",
                      lang === code ? "bg-accent/20 text-fg" : "text-muted hover:bg-white/5 hover:text-fg",
                    )}
                  >
                    <span className="w-6 text-[0.66rem] font-semibold uppercase text-faint">{code}</span>
                    {code === "fa" ? "فارسی" : "English"}
                    {lang === code ? <span className="ms-auto h-1.5 w-1.5 rounded-full bg-accent" /> : null}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mx-1 hidden h-7 w-px bg-line sm:block" />

          {/* Profile */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === "profile" ? "none" : "profile")}
              className={cn("flex items-center gap-2.5 rounded-xl px-1.5 py-1 transition hover:bg-white/5", openMenu === "profile" && "bg-white/5")}
            >
              <span className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-linestrong bg-gradient-to-br from-violet-600/40 to-indigo-600/30">
                <ArionMark size={24} />
              </span>
              <span className="hidden text-start leading-tight md:block">
                <span className="block max-w-[120px] truncate text-xs font-semibold text-fg">{user?.name ?? "Amiraligrr"}</span>
                <span className="block text-[0.64rem] text-muted">{t("topbar.ownerAccount")}</span>
              </span>
              <ChevronDown size={14} className="hidden text-faint md:block" />
            </button>
            {openMenu === "profile" && (
              <div className="animate-in absolute end-0 top-12 z-50 w-60 overflow-hidden rounded-2xl border border-linestrong bg-panel2 shadow-2xl">
                <div className="border-b border-line px-4 py-3">
                  <div className="text-[0.64rem] uppercase tracking-wider text-faint">{t("topbar.signedInAs")}</div>
                  <div className="mt-0.5 truncate text-sm font-semibold text-fg">{user?.name}</div>
                  <div className="truncate text-xs text-muted">@{user?.username}</div>
                </div>
                <div className="p-1.5">
                  <Link href="/owner/settings/" onClick={closeMenus} className="nav-item py-2! text-xs">
                    <Settings size={15} /> {t("topbar.profile")}
                  </Link>
                  <Link href="/owner/security/?tab=owner" onClick={closeMenus} className="nav-item py-2! text-xs">
                    <Monitor size={15} /> {t("topbar.changePassword")}
                  </Link>
                  <button type="button" onClick={() => void logout()} className="nav-item w-full py-2! text-xs text-bad! hover:bg-bad/10!">
                    <LogOut size={15} /> {t("common.logout")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
