import {
  Activity,
  BarChart3,
  BookOpen,
  Code2,
  Database,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  Megaphone,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trophy,
  UserRoundCheck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { TranslationKey } from "@/i18n/translations";

export interface NavItem {
  href: string;
  labelKey: TranslationKey;
  icon: LucideIcon;
  group: "control" | "identity" | "ecosystem" | "platform";
  keywords: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/owner/", labelKey: "nav.overview", icon: LayoutDashboard, group: "control", keywords: "overview dashboard home" },
  { href: "/owner/apps/", labelKey: "nav.apps", icon: Smartphone, group: "control", keywords: "apps applications android register" },
  { href: "/owner/analytics/", labelKey: "nav.analytics", icon: BarChart3, group: "control", keywords: "analytics stats events retention users" },
  { href: "/owner/users/", labelKey: "nav.users", icon: Users, group: "control", keywords: "users sessions installations" },
  { href: "/owner/dynamic-data/", labelKey: "nav.data", icon: Database, group: "control", keywords: "dynamic data records schemas" },
  { href: "/owner/ads/", labelKey: "nav.ads", icon: Megaphone, group: "control", keywords: "ads campaigns tapsell internal promotion" },
  { href: "/owner/identities/", labelKey: "nav.identities", icon: UserRoundCheck, group: "identity", keywords: "arion accounts users identities central login" },
  { href: "/owner/sso/", labelKey: "nav.sso", icon: KeyRound, group: "identity", keywords: "sso oauth oidc clients redirect uris scopes jwks keys" },
  { href: "/owner/consents/", labelKey: "nav.consents", icon: ShieldCheck, group: "identity", keywords: "consents permissions revoke apps connections" },
  { href: "/owner/gamification/", labelKey: "nav.gamification", icon: Trophy, group: "identity", keywords: "gamification achievements points rules leaderboard ledger" },
  { href: "/owner/support/", labelKey: "nav.support", icon: LifeBuoy, group: "identity", keywords: "support tickets messages help inbox" },
  { href: "/owner/our-apps/", labelKey: "nav.ourApps", icon: LayoutGrid, group: "ecosystem", keywords: "our apps catalog" },
  { href: "/owner/remote-config/", labelKey: "nav.config", icon: SlidersHorizontal, group: "ecosystem", keywords: "remote config flags maintenance branding" },
  { href: "/owner/api-sdk/", labelKey: "nav.apiSdk", icon: Code2, group: "ecosystem", keywords: "api sdk key integration ai instructions" },
  { href: "/owner/security/", labelKey: "nav.security", icon: ShieldCheck, group: "ecosystem", keywords: "security logs errors audit api logs" },
  { href: "/owner/docs/", labelKey: "nav.docs", icon: BookOpen, group: "platform", keywords: "docs documentation guide ai implementation" },
  { href: "/owner/settings/", labelKey: "nav.settings", icon: Settings, group: "platform", keywords: "settings general branding retention backup notifications" },
];

export const EXTRA_PAGES: NavItem[] = [
  { href: "/owner/apps/new/", labelKey: "apps.register", icon: Smartphone, group: "control", keywords: "new app register provision" },
  { href: "/owner/system/", labelKey: "nav.system", icon: Activity, group: "platform", keywords: "system health monitoring status jobs" },
];

export function normalizePath(path: string): string {
  const p = path.replace(/\/+$/, "");
  return p === "" ? "/" : p;
}

export function isNavActive(pathname: string, href: string): boolean {
  const p = normalizePath(pathname);
  const h = normalizePath(href);
  if (h === "/owner") return p === "/owner" || p === "/owner/overview";
  return p === h || p.startsWith(h + "/");
}
