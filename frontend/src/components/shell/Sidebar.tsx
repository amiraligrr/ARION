"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_ITEMS, isNavActive } from "@/lib/nav";
import { useI18n } from "@/i18n/I18nProvider";
import { ArionLogo } from "@/components/brand/Logo";

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }: SidebarProps) {
  const { t } = useI18n();
  const pathname = usePathname();

  const groups: Array<{ key: "control" | "identity" | "ecosystem" | "platform"; labelKey: "nav.section.control" | "nav.section.identity" | "nav.section.ecosystem" | "nav.section.platform" }> = [
    { key: "control", labelKey: "nav.section.control" },
    { key: "identity", labelKey: "nav.section.identity" },
    { key: "ecosystem", labelKey: "nav.section.ecosystem" },
    { key: "platform", labelKey: "nav.section.platform" },
  ];

  const content = (mobile: boolean) => (
    <div className="flex h-full flex-col">
      <div className={cn("flex items-center gap-2 px-4 pb-3 pt-5", collapsed && !mobile ? "justify-center px-2" : "justify-between")}>
        <Link href="/owner/" onClick={mobile ? onCloseMobile : undefined} className="min-w-0">
          <ArionLogo size={collapsed && !mobile ? 34 : 36} showWordmark={mobile || !collapsed} subtitle={t("nav.ecosystem")} />
        </Link>
        {mobile ? (
          <button type="button" className="btn btn-ghost btn-icon" onClick={onCloseMobile} aria-label={t("common.close")}>
            <X size={18} />
          </button>
        ) : null}
      </div>

      <nav className="scroll-thin flex-1 overflow-y-auto px-3 pb-4 pt-1">
        {groups.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group.key);
          return (
            <div key={group.key} className="mb-4">
              {(!collapsed || mobile) && (
                <div className="mb-1.5 px-3 text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-faint">{t(group.labelKey)}</div>
              )}
              <div className="flex flex-col gap-1">
                {items.map((item) => {
                  const active = isNavActive(pathname, item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={mobile ? onCloseMobile : undefined}
                      title={collapsed && !mobile ? t(item.labelKey) : undefined}
                      className={cn("nav-item", active && "nav-item-active", collapsed && !mobile && "justify-center px-0 py-2.5")}
                    >
                      <Icon size={17} className="shrink-0" />
                      {(!collapsed || mobile) && <span className="truncate">{t(item.labelKey)}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {!mobile && (
        <div className="border-t border-line px-3 py-3">
          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn("nav-item w-full", collapsed && "justify-center px-0")}
            title={collapsed ? t("nav.expand") : t("nav.collapse")}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            {!collapsed && <span>{t("nav.collapse")}</span>}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop */}
      <aside
        className={cn(
          "fixed inset-y-0 start-0 z-40 hidden border-e border-line bg-panel2/80 backdrop-blur-2xl transition-[width] duration-300 lg:block",
          collapsed ? "w-[84px]" : "w-[268px]",
        )}
      >
        {content(false)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onCloseMobile} />
          <aside className="animate-in absolute inset-y-0 start-0 w-[286px] max-w-[86vw] border-e border-linestrong bg-panel2 shadow-2xl">
            {content(true)}
          </aside>
        </div>
      )}
    </>
  );
}
