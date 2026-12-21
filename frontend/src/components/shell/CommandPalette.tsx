"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, CornerDownLeft, Database, FileText, LayoutDashboard, Megaphone, Search, Smartphone, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDebounced } from "@/lib/hooks";
import { api } from "@/lib/api";
import { NAV_ITEMS, EXTRA_PAGES } from "@/lib/nav";
import { useI18n } from "@/i18n/I18nProvider";
import type { TranslationKey } from "@/i18n/translations";

interface PaletteEntry {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  icon: typeof Search;
  href: string;
  iconUrl?: string;
}

interface SearchResult {
  apps: Array<{ app_id: string; name: string; package_name: string; icon_url: string }>;
  schemas: Array<{ id: number; name: string; app_id: string; app_name: string; records_count: number }>;
  campaigns: Array<{ id: number; name: string; title: string; effective_status: string }>;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query, 220);
  const [results, setResults] = useState<SearchResult | null>(null);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResults(null);
    setIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = debounced.trim();
    if (q.length < 2) {
      setResults(null);
      return;
    }
    let cancelled = false;
    api<SearchResult>("/search", { query: { q }, skipAuthEvent: true })
      .then((res) => {
        if (!cancelled) setResults(res.data);
      })
      .catch(() => {
        if (!cancelled) setResults(null);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, open]);

  const pages = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const qFa = query.trim();
    return [...NAV_ITEMS, ...EXTRA_PAGES]
      .filter((item) => {
        if (!q) return true;
        const label = t(item.labelKey as TranslationKey);
        const labelEn = item.labelKey.split(".").pop() ?? "";
        return (
          label.toLowerCase().includes(q) ||
          label.includes(qFa) ||
          item.keywords.includes(q) ||
          item.href.includes(q)
        );
      })
      .map((item) => ({
        id: `page-${item.href}`,
        group: t("topbar.pages"),
        title: t(item.labelKey as TranslationKey),
        icon: item.icon,
        href: item.href,
      }));
  }, [query, t]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const list: PaletteEntry[] = [...pages];
    if (results) {
      for (const app of results.apps) {
        list.push({
          id: `app-${app.app_id}`,
          group: lang === "fa" ? "اپلیکیشن‌ها" : "Applications",
          title: app.name,
          subtitle: `${app.package_name} · ${app.app_id}`,
          icon: Smartphone,
          iconUrl: app.icon_url,
          href: `/owner/apps/detail/?id=${app.app_id}`,
        });
      }
      for (const schema of results.schemas) {
        list.push({
          id: `schema-${schema.id}`,
          group: lang === "fa" ? "اسکیماها" : "Schemas",
          title: schema.name,
          subtitle: `${schema.app_name} · ${schema.records_count} ${lang === "fa" ? "رکورد" : "records"}`,
          icon: Database,
          href: `/owner/dynamic-data/?tab=schemas&schema=${schema.id}&app=${schema.app_id}`,
        });
      }
      for (const c of results.campaigns) {
        list.push({
          id: `campaign-${c.id}`,
          group: lang === "fa" ? "کمپین‌ها" : "Campaigns",
          title: c.name,
          subtitle: c.title,
          icon: Megaphone,
          href: `/owner/ads/?campaign=${c.id}`,
        });
      }
    }
    return list;
  }, [pages, results, lang]);

  useEffect(() => {
    setIndex(0);
  }, [entries.length, query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => Math.min(entries.length - 1, i + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const entry = entries[index];
        if (entry) {
          onClose();
          router.push(entry.href);
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, entries, index, onClose, router]);

  if (!open) return null;

  let lastGroup = "";
  const quickIcons: Record<string, typeof Search> = {
    "/owner/": LayoutDashboard,
    "/owner/apps/": Smartphone,
    "/owner/analytics/": BarChart3,
    "/owner/dynamic-data/": Database,
    "/owner/docs/": FileText,
    "/owner/ads/": Megaphone,
  };

  return (
    <div className="modal-backdrop items-start! pt-[10vh]!" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card max-w-2xl" role="dialog" aria-modal="true">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
          <Search size={18} className="text-accent" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("topbar.searchHint")}
            className="flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-faint"
          />
          <button type="button" onClick={onClose} className="btn btn-ghost btn-icon h-8! w-8!">
            <X size={16} />
          </button>
        </div>
        <div className="scroll-thin max-h-[55vh] overflow-y-auto p-2">
          {entries.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-muted">{t("topbar.noResults")}</div>
          ) : (
            entries.map((entry, i) => {
              const Icon = entry.icon ?? quickIcons[entry.href] ?? Search;
              const showGroup = entry.group !== lastGroup;
              lastGroup = entry.group;
              return (
                <div key={entry.id}>
                  {showGroup ? (
                    <div className="px-3 pb-1 pt-2.5 text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-faint">{entry.group}</div>
                  ) : null}
                  <button
                    type="button"
                    onMouseEnter={() => setIndex(i)}
                    onClick={() => {
                      onClose();
                      router.push(entry.href);
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start text-sm transition",
                      i === index ? "bg-accent/20 text-fg" : "text-muted hover:bg-white/5 hover:text-fg",
                    )}
                  >
                    {entry.iconUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={entry.iconUrl} alt="" className="h-7 w-7 rounded-lg border border-line object-cover" />
                    ) : (
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-white/5">
                        <Icon size={15} />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.83rem] font-medium">{entry.title}</span>
                      {entry.subtitle ? <span className="block truncate text-[0.68rem] text-faint">{entry.subtitle}</span> : null}
                    </span>
                    {i === index ? <CornerDownLeft size={14} className="text-faint" /> : null}
                  </button>
                </div>
              );
            })
          )}
        </div>
        <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[0.66rem] text-faint">
          <span>{t("topbar.typeToSearch")}</span>
          <span className="flex items-center gap-1.5">
            <span className="kbd">↑</span>
            <span className="kbd">↓</span>
            <span className="kbd">Enter</span>
            <span className="kbd">Esc</span>
          </span>
        </div>
      </div>
    </div>
  );
}
