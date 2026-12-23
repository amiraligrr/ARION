export interface BanNotice {
  reason: string | null;
  permanent: boolean;
  banned_until: string | null;
  banned_at: string | null;
  ban_token: string | null;
  saved_at: number;
}

const STORAGE_KEY = "arion-ban-notice";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function storeBanNotice(details: Record<string, unknown> | undefined | null): BanNotice | null {
  if (!details || typeof details !== "object") return null;
  const ban = typeof details.ban === "object" && details.ban !== null ? (details.ban as Record<string, unknown>) : {};
  const reason = typeof ban.reason === "string" && ban.reason.trim() ? ban.reason.trim() : null;
  const bannedUntil = typeof ban.banned_until === "string" && ban.banned_until.trim() ? ban.banned_until.trim() : null;
  const bannedAt = typeof ban.banned_at === "string" && ban.banned_at.trim() ? ban.banned_at.trim() : null;
  const banToken = typeof details.ban_token === "string" && details.ban_token ? details.ban_token : null;
  const notice: BanNotice = {
    reason,
    permanent: ban.permanent === true || !bannedUntil,
    banned_until: bannedUntil,
    banned_at: bannedAt,
    ban_token: banToken,
    saved_at: Date.now(),
  };
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(notice));
    }
  } catch {
    // Storage may be disabled; the page still renders generic ban information.
  }
  return notice;
}

export function loadBanNotice(): BanNotice | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BanNotice> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const savedAt = typeof parsed.saved_at === "number" ? parsed.saved_at : 0;
    if (!savedAt || Date.now() - savedAt > MAX_AGE_MS) return null;
    return {
      reason: typeof parsed.reason === "string" && parsed.reason ? parsed.reason : null,
      permanent: parsed.permanent !== false,
      banned_until: typeof parsed.banned_until === "string" && parsed.banned_until ? parsed.banned_until : null,
      banned_at: typeof parsed.banned_at === "string" && parsed.banned_at ? parsed.banned_at : null,
      ban_token: typeof parsed.ban_token === "string" && parsed.ban_token ? parsed.ban_token : null,
      saved_at: savedAt,
    };
  } catch {
    return null;
  }
}

export function clearBanNotice(): void {
  try {
    if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function parseServerDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const normalized = value.includes("T") ? value : value.replace(" ", "T");
  const withZone = /Z$|[+-]\d\d:?\d\d$/.test(normalized) ? normalized : `${normalized}Z`;
  const date = new Date(withZone);
  return Number.isNaN(date.getTime()) ? null : date;
}
