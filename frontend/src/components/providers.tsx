"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from "lucide-react";
import { api, ApiError, setCsrfToken } from "@/lib/api";
import type { Owner } from "@/lib/types";
import { I18nProvider, useI18n } from "@/i18n/I18nProvider";

// ───────────────────────────── Theme ─────────────────────────────

type ThemeMode = "dark" | "light" | "system";
type ResolvedTheme = "dark" | "light";

interface ThemeContextValue {
  theme: ThemeMode;
  resolved: ResolvedTheme;
  setTheme: (theme: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [resolved, setResolved] = useState<ResolvedTheme>("dark");

  useEffect(() => {
    const saved = window.localStorage.getItem("arion_theme");
    if (saved === "dark" || saved === "light" || saved === "system") {
      setThemeState(saved);
    }
  }, []);

  useEffect(() => {
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      setResolved(dark ? "dark" : "light");
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    };
    apply();
    try {
      window.localStorage.setItem("arion_theme", theme);
    } catch {
      /* ignore */
    }
    if (theme === "system") {
      const mql = window.matchMedia("(prefers-color-scheme: dark)");
      mql.addEventListener("change", apply);
      return () => mql.removeEventListener("change", apply);
    }
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => setThemeState(next), []);
  const value = useMemo(() => ({ theme, resolved, setTheme }), [theme, resolved, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}

// ───────────────────────────── Toasts ─────────────────────────────

type ToastTone = "success" | "error" | "info" | "warning";

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}

interface ToastContextValue {
  toast: (tone: ToastTone, message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
  warning: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (tone: ToastTone, message: string) => {
      counter.current += 1;
      const id = counter.current;
      setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
      window.setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      success: (m) => toast("success", m),
      error: (m) => toast("error", m),
      info: (m) => toast("info", m),
      warning: (m) => toast("warning", m),
    }),
    [toast],
  );

  const icons: Record<ToastTone, ReactNode> = {
    success: <CheckCircle2 size={17} className="text-ok shrink-0" />,
    error: <XCircle size={17} className="text-bad shrink-0" />,
    info: <Info size={17} className="text-cyan shrink-0" />,
    warning: <TriangleAlert size={17} className="text-warn shrink-0" />,
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed bottom-4 end-4 z-[120] flex w-[min(92vw,380px)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="animate-in flex items-start gap-2.5 rounded-xl border border-linestrong bg-panelsolid/95 px-3.5 py-3 text-sm shadow-2xl backdrop-blur-xl"
            role="status"
          >
            {icons[t.tone]}
            <p className="flex-1 leading-6 text-fg">{t.message}</p>
            <button onClick={() => dismiss(t.id)} className="text-faint transition hover:text-fg" aria-label="Close">
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}

// ───────────────────────────── Auth ─────────────────────────────

interface AuthContextValue {
  user: Owner | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (owner: Owner) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Owner | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ owner: Owner; csrf_token: string }>("/auth/me", { skipAuthEvent: true });
      setCsrfToken(res.data.csrf_token);
      setUser(res.data.owner);
    } catch {
      setCsrfToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onUnauthorized = () => {
      setCsrfToken(null);
      setUser(null);
      if (window.location.pathname !== "/login" && !window.location.pathname.startsWith("/login")) {
        const next = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.assign(`/login/?next=${next}`);
      }
    };
    window.addEventListener("arion:unauthorized", onUnauthorized);
    return () => window.removeEventListener("arion:unauthorized", onUnauthorized);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api<{ owner: Owner; csrf_token: string }>("/auth/login", {
      method: "POST",
      body: { username, password },
      skipAuthEvent: true,
    });
    setCsrfToken(res.data.csrf_token);
    setUser(res.data.owner);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
    setCsrfToken(null);
    setUser(null);
    window.location.assign("/login/");
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, login, logout, refresh, setUser }),
    [user, loading, login, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function apiErrorMessage(err: unknown, t: (key: never) => string): string {
  void t;
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Unexpected error";
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>{children}</AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}

/** Helper used inside client components that need the current translator. */
export function useApiErrorMessage() {
  const { t } = useI18n();
  return useCallback(
    (err: unknown): string => {
      if (err instanceof ApiError) {
        if (err.status === 0) return t("error.network");
        if (err.code === "csrf_invalid" || err.code === "unauthenticated") return t("error.sessionExpired");
        if (err.status === 429) return t("error.rateLimited");
        return err.message;
      }
      if (err instanceof Error) return err.message;
      return t("error.generic");
    },
    [t],
  );
}
