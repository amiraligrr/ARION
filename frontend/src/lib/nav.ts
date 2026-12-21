import {
  Activity,
  BarChart3,
  BookOpen,
  Code2,
  Database,
  LayoutDashboard,
  LayoutGrid,
  Megaphone,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { TranslationKey } from "@/i18n/translations";

export interface NavItem {
  href: string;
  labelKey: TranslationKey;
  icon: LucideIcon;
  group: "control" | "ecosystem" | "platform";
  keywords: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", labelKey: "nav.overview", icon: LayoutDashboard, group: "control", keywords: "overview dashboard home" },
  { href: "/apps/", labelKey: "nav.apps", icon: Smartphone, group: "control", keywords: "apps applications android register" },
  { href: "/analytics/", labelKey: "nav.analytics", icon: BarChart3, group: "control", keywords: "analytics stats events retention users" },
  { href: "/users/", labelKey: "nav.users", icon: Users, group: "control", keywords: "users sessions installations" },
  { href: "/dynamic-data/", labelKey: "nav.data", icon: Database, group: "control", keywords: "dynamic data records schemas" },
  { href: "/ads/", labelKey: "nav.ads", icon: Megaphone, group: "control", keywords: "ads campaigns tapsell internal promotion" },
  { href: "/our-apps/", labelKey: "nav.ourApps", icon: LayoutGrid, group: "ecosystem", keywords: "our apps catalog" },
  { href: "/remote-config/", labelKey: "nav.config", icon: SlidersHorizontal, group: "ecosystem", keywords: "remote config flags maintenance branding" },
  { href: "/api-sdk/", labelKey: "nav.apiSdk", icon: Code2, group: "ecosystem", keywords: "api sdk key integration ai instructions" },
  { href: "/security/", labelKey: "nav.security", icon: ShieldCheck, group: "ecosystem", keywords: "security logs errors audit api logs" },
  { href: "/docs/", labelKey: "nav.docs", icon: BookOpen, group: "platform", keywords: "docs documentation guide ai implementation" },
  { href: "/settings/", labelKey: "nav.settings", icon: Settings, group: "platform", keywords: "settings general branding retention backup notifications" },
];

export const EXTRA_PAGES: NavItem[] = [
  { href: "/apps/new/", labelKey: "apps.register", icon: Smartphone, group: "control", keywords: "new app register provision" },
  { href: "/system/", labelKey: "nav.system", icon: Activity, group: "platform", keywords: "system health monitoring status jobs" },
];

export function normalizePath(path: string): string {
  const p = path.replace(/\/+$/, "");
  return p === "" ? "/" : p;
}

export function isNavActive(pathname: string, href: string): boolean {
  const p = normalizePath(pathname);
  const h = normalizePath(href);
  if (h === "/") return p === "/" || p === "/overview";
  return p === h || p.startsWith(h + "/");
}
