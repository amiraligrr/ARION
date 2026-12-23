import type { ApiEnvelope } from "./types";
import { storeBanNotice } from "./ban";

export class ApiError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown>;
  requestId?: string;

  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}, requestId?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  fieldErrors(): Record<string, string[]> {
    const fields = this.details?.fields;
    if (fields && typeof fields === "object") {
      return fields as Record<string, string[]>;
    }
    return {};
  }
}

let csrfToken: string | null = null;
let userCsrfToken: string | null = null;

/** Owner console CSRF token (separate auth domain: `arion_session`). */
export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

/** ARION end-user CSRF token (separate auth domain: `arion_user_session`). */
export function setUserCsrfToken(token: string | null): void {
  userCsrfToken = token;
}

export function getUserCsrfToken(): string | null {
  return userCsrfToken;
}

/** Selected endpoints belong to the ARION end-user domain and must never reuse the owner CSRF token. */
export function isUserScopedPath(path: string): boolean {
  const p = path.split("?")[0];
  return p === "/account" || p.startsWith("/account/") || p === "/me" || p.startsWith("/me/") || p === "/oauth/consent";
}

type QueryValue = string | number | boolean | undefined | null;

export function buildQuery(params: Record<string, QueryValue> | string | undefined): string {
  if (!params) return "";
  if (typeof params === "string") return params.startsWith("?") ? params : params ? `?${params}` : "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const q = search.toString();
  return q ? `?${q}` : "";
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, QueryValue> | string;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  skipAuthEvent?: boolean;
}

const API_BASE = "/api/v1";

export async function api<T>(path: string, options: RequestOptions = {}): Promise<ApiEnvelope<T>> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.headers ?? {}),
  };
  let body: BodyInit | undefined;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const scopedToken = isUserScopedPath(path) ? userCsrfToken : csrfToken;
  if (method !== "GET" && method !== "HEAD" && scopedToken) {
    headers["X-CSRF-Token"] = scopedToken;
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}${buildQuery(options.query)}`, {
      method,
      headers,
      body,
      credentials: "same-origin",
      signal: options.signal,
      cache: "no-store",
    });
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    throw new ApiError(0, "network_error", "Unable to reach the ARION server. Check your connection and try again.");
  }

  if (response.status === 204) {
    return { data: undefined as T };
  }

  const requestId = response.headers.get("X-Request-Id") ?? undefined;
  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const errObj = (parsed as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null)?.error;
    const error = new ApiError(
      response.status,
      errObj?.code ?? "request_failed",
      errObj?.message ?? `Request failed with status ${response.status}.`,
      errObj?.details ?? {},
      requestId,
    );
    if (error.code === "account_banned" && typeof window !== "undefined") {
      storeBanNotice(error.details);
      if (!window.location.pathname.startsWith("/account/banned")) {
        window.location.assign("/account/banned/");
      }
    }
    const ownerPath = !path.startsWith("/auth/login") && !path.startsWith("/auth/me") && !isUserScopedPath(path) && !path.startsWith("/oauth/");
    if (response.status === 401 && !options.skipAuthEvent && ownerPath) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("arion:unauthorized"));
      }
    }
    if (response.status === 401 && !options.skipAuthEvent && isUserScopedPath(path) && !path.startsWith("/account/login")) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("arion:user-unauthorized"));
      }
    }
    throw error;
  }

  return (parsed ?? { data: null }) as ApiEnvelope<T>;
}

export function getData<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return api<T>(path, options).then((res) => res.data);
}

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const utf = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf?.[1]) {
    try {
      return decodeURIComponent(utf[1]);
    } catch {
      /* ignore */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain?.[1] ?? null;
}

export async function downloadFile(path: string, fallbackName: string, query?: Record<string, QueryValue> | string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}${buildQuery(query)}`, { credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "network_error", "Unable to reach the ARION server.");
  }
  if (!response.ok) {
    let payload: { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    throw new ApiError(
      response.status,
      payload?.error?.code ?? "download_failed",
      payload?.error?.message ?? "Download failed.",
      payload?.error?.details ?? {},
    );
  }
  const blob = await response.blob();
  const name = filenameFromDisposition(response.headers.get("Content-Disposition")) ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function readFileAsDataUrl(file: File, maxKb = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      reject(new Error("Only PNG, JPEG and WebP images are supported."));
      return;
    }
    if (file.size > maxKb * 1024) {
      reject(new Error(`Image must be ${maxKb} KB or smaller.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Unable to read the selected image."));
    reader.readAsDataURL(file);
  });
}
