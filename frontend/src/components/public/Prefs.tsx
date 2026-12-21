"use client";

import { Globe, Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/I18nProvider";
import { useTheme } from "@/components/providers";

/** Language + theme controls shared by public, account and portal surfaces. */
export function PrefsToggles({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { lang, setLang, t } = useI18n();
  const { theme, setTheme } = useTheme();
  const ThemeIcon = theme === "light" ? Sun : theme === "system" ? Monitor : Moon;
  const cycleTheme = () => setTheme(theme === "dark" ? "light" : theme === "light" ? "system" : "dark");
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <button
        type="button"
        onClick={() => setLang(lang === "fa" ? "en" : "fa")}
        className={cn("btn btn-secondary backdrop-blur", compact ? "btn-icon h-8! w-8!" : "btn-sm gap-1.5")}
        aria-label={t("topbar.selectLanguage")}
        title={t("topbar.selectLanguage")}
      >
        <Globe size={compact ? 15 : 14} />
        {!compact ? <span>{lang === "fa" ? "English" : "فارسی"}</span> : null}
      </button>
      <button
        type="button"
        onClick={cycleTheme}
        className={cn("btn btn-secondary backdrop-blur", compact ? "btn-icon h-8! w-8!" : "btn-icon h-8! w-8!")}
        aria-label={t("topbar.switchTheme")}
        title={t("topbar.switchTheme")}
      >
        <ThemeIcon size={15} />
      </button>
    </div>
  );
}
