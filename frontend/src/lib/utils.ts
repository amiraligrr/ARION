
/** Convert Persian/Arabic-Indic digits to Latin digits while keeping other characters. */
export function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** Parse API datetimes ("YYYY-MM-DD HH:mm:ss", UTC) safely. */
export function parseUtc(value: string | null | undefined): Date | null {
  if (!value) return null;
  let iso = value.trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(iso)) {
    iso = iso.replace(" ", "T") + "Z";
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    iso = iso + "T00:00:00Z";
  }
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function localeFor(lang: string): string {
  return lang === "fa" ? "fa-IR" : "en-US";
}

export function formatNumber(value: number | string | null | undefined, lang = "en"): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  try {
    return new Intl.NumberFormat(localeFor(lang)).format(n);
  } catch {
    return String(n);
  }
}

export function formatDecimal(value: number | null | undefined, lang = "en", digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  try {
    return new Intl.NumberFormat(localeFor(lang), { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);
  } catch {
    return String(value);
  }
}

export function formatDateTime(value: string | Date | null | undefined, lang = "en", withTime = true): string {
  const d = value instanceof Date ? value : parseUtc(value);
  if (!d) return "—";
  try {
    const opts: Intl.DateTimeFormatOptions = withTime
      ? { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }
      : { year: "numeric", month: "short", day: "numeric" };
    return new Intl.DateTimeFormat(localeFor(lang), opts).format(d);
  } catch {
    return d.toISOString();
  }
}

export function formatDateShort(value: string | Date | null | undefined, lang = "en"): string {
  const d = value instanceof Date ? value : parseUtc(value);
  if (!d) return "—";
  try {
    return new Intl.DateTimeFormat(localeFor(lang), { month: "short", day: "numeric" }).format(d);
  } catch {
    return d.toISOString().slice(5, 10);
  }
}

export function formatTime(value: string | Date | null | undefined, lang = "en"): string {
  const d = value instanceof Date ? value : parseUtc(value);
  if (!d) return "—";
  try {
    return new Intl.DateTimeFormat(localeFor(lang), { hour: "2-digit", minute: "2-digit" }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

export function formatRelative(value: string | Date | null | undefined, lang = "en"): string {
  const d = value instanceof Date ? value : parseUtc(value);
  if (!d) return "—";
  const diffSec = Math.round((d.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  const rtf = (() => {
    try {
      return new Intl.RelativeTimeFormat(localeFor(lang), { numeric: "auto" });
    } catch {
      return null;
    }
  })();
  const pick = (n: number, unit: Intl.RelativeTimeFormatUnit) => (rtf ? rtf.format(n, unit) : `${Math.abs(n)} ${unit}${Math.abs(n) === 1 ? "" : "s"} ago`);
  if (abs < 45) return pick(diffSec, "second");
  if (abs < 3600) return pick(Math.round(diffSec / 60), "minute");
  if (abs < 86400) return pick(Math.round(diffSec / 3600), "hour");
  if (abs < 86400 * 30) return pick(Math.round(diffSec / 86400), "day");
  if (abs < 86400 * 365) return pick(Math.round(diffSec / (86400 * 30)), "month");
  return pick(Math.round(diffSec / (86400 * 365)), "year");
}

export function formatDuration(seconds: number | null | undefined, lang = "en"): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return "—";
  const s = Math.max(0, Math.round(seconds));
  const fa = lang === "fa";
  if (s < 60) return fa ? `${formatNumber(s, lang)} ثانیه` : `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) {
    if (fa) return rem ? `${formatNumber(m, lang)} دقیقه و ${formatNumber(rem, lang)} ثانیه` : `${formatNumber(m, lang)} دقیقه`;
    return rem ? `${m}m ${rem}s` : `${m}m`;
  }
  const h = Math.floor(m / 60);
  const remM = m % 60;
  if (fa) return remM ? `${formatNumber(h, lang)} ساعت و ${formatNumber(remM, lang)} دقیقه` : `${formatNumber(h, lang)} ساعت`;
  return remM ? `${h}h ${remM}m` : `${h}h`;
}

/** Short duration for compact stat tiles (avoids truncation on mobile). */
export function formatDurationCompact(seconds: number | null | undefined, lang = "en"): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return "—";
  const s = Math.max(0, Math.round(seconds));
  const fa = lang === "fa";
  if (s < 60) return fa ? `${formatNumber(s, lang)} ثانیه` : `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return fa ? `${formatNumber(m, lang)} دقیقه` : `${m}m`;
  const h = Math.floor(m / 60);
  return fa ? `${formatNumber(h, lang)} ساعت` : `${h}h`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[i]}`;
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function daysAgoUtc(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export function truncateMiddle(value: string | null | undefined, head = 10, tail = 6): string {
  if (!value) return "—";
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function formatDateOnly(value: string | null | undefined, lang = "en"): string {
  return formatDateTime(value, lang, false);
}

export function percentDelta(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / previous) * 100;
}

export function toLocalInputValue(iso: string | null | undefined): string {
  const d = parseUtc(iso);
  if (!d) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInputValue(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function prettyJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
