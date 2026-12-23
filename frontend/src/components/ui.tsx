"use client";

import { useEffect, useState } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Inbox,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { copyText } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import type { TranslationKey } from "@/i18n/translations";
import { useToast } from "./providers";

// ───────────────────────────── Button ─────────────────────────────

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "danger-soft";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  icon?: LucideIcon;
  iconEnd?: LucideIcon;
}

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  icon: Icon,
  iconEnd: IconEnd,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "btn",
        variant === "primary" && "btn-primary",
        variant === "secondary" && "btn-secondary",
        variant === "ghost" && "btn-ghost",
        variant === "danger" && "btn-danger",
        variant === "danger-soft" && "btn-danger-soft",
        size === "sm" && "btn-sm",
        size === "lg" && "btn-lg",
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 size={15} className="animate-spin" /> : Icon ? <Icon size={size === "sm" ? 14 : 16} /> : null}
      {children}
      {IconEnd && !loading ? <IconEnd size={size === "sm" ? 14 : 16} /> : null}
    </button>
  );
}

// ───────────────────────────── Badges ─────────────────────────────

export type Tone = "ok" | "warn" | "bad" | "info" | "purple" | "muted";

const toneClass: Record<Tone, string> = {
  ok: "badge-ok",
  warn: "badge-warn",
  bad: "badge-bad",
  info: "badge-info",
  purple: "badge-purple",
  muted: "badge-muted",
};

export function Badge({ tone = "muted", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("badge", toneClass[tone], className)}>{children}</span>;
}

export function statusTone(status: string): Tone {
  const ok = ["operational", "active", "connected", "released", "completed", "success", "resolved", "replied"];
  const warn = ["warning", "paused", "scheduled", "idle", "beta", "coming_soon", "exhausted", "running", "open"];
  const bad = ["error", "failed", "disconnected", "unavailable"];
  if (ok.includes(status)) return "ok";
  if (bad.includes(status)) return "bad";
  if (warn.includes(status)) return "warn";
  if (status === "purple") return "purple";
  return "muted";
}

export function StatusBadge({ status, label, dot = false }: { status: string; label?: string; dot?: boolean }) {
  const { t } = useI18n();
  const key = `status.${status}` as TranslationKey;
  let text = label;
  if (!text) {
    const translated = t(key);
    text = translated === key ? status.replace(/_/g, " ") : translated;
  }
  const tone = statusTone(status);
  const dotClass =
    tone === "ok" ? "status-dot-ok" : tone === "warn" ? "status-dot-warn" : tone === "bad" ? "status-dot-bad" : "status-dot-muted";
  return (
    <Badge tone={tone}>
      {dot && <span className={cn("status-dot", dotClass)} />}
      {text}
    </Badge>
  );
}

export function Dot({ tone }: { tone: Tone }) {
  return (
    <span
      className={cn(
        "status-dot",
        tone === "ok" ? "status-dot-ok" : tone === "warn" ? "status-dot-warn" : tone === "bad" ? "status-dot-bad" : "status-dot-muted",
      )}
    />
  );
}

// ───────────────────────────── Modal ─────────────────────────────

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "full";
}

const modalSizes: Record<NonNullable<ModalProps["size"]>, string> = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
  full: "max-w-6xl",
};

export function Modal({ open, onClose, title, subtitle, children, footer, size = "md" }: ModalProps) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={cn("modal-card", modalSizes[size])} role="dialog" aria-modal="true">
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-fg">{title}</h2>
            {subtitle ? <p className="mt-1 text-xs leading-5 text-muted">{subtitle}</p> : null}
          </div>
          <button type="button" className="btn btn-ghost btn-icon -me-1 -mt-1 shrink-0" onClick={onClose} aria-label={t("common.close")}>
            <X size={18} />
          </button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-black/10 px-5 py-3.5 sm:px-6">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  children?: ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  danger = false,
  loading = false,
  children,
}: ConfirmDialogProps) {
  const { t } = useI18n();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            {cancelLabel ?? t("common.cancel")}
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={() => void onConfirm()} loading={loading}>
            {confirmLabel ?? t("common.confirm")}
          </Button>
        </>
      }
    >
      {description ? <div className="text-sm leading-7 text-muted">{description}</div> : null}
      {children}
    </Modal>
  );
}

// ───────────────────────────── Forms ─────────────────────────────

export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {label ? (
        <label className="label">
          {label}
          {required ? <span className="text-bad"> *</span> : null}
        </label>
      ) : null}
      {children}
      {error ? <p className="field-error">{Array.isArray(error) ? error.join(" ") : error}</p> : null}
      {hint && !error ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex items-start gap-3", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-[22px] w-[40px] shrink-0 items-center rounded-full border transition-colors",
          checked ? "border-accent/60 bg-accent" : "border-line bg-input",
        )}
        style={{ background: checked ? "linear-gradient(135deg,#7c3aed,#9333ea)" : "var(--input-bg)" }}
      >
        <span
          className="absolute top-[2px] inline-block h-4 w-4 rounded-full bg-white shadow transition-all"
          style={{ insetInlineStart: checked ? 20 : 2 }}
        />
      </button>
      {(label || description) && (
        <span className="min-w-0">
          {label ? <span className="block text-sm font-medium text-fg">{label}</span> : null}
          {description ? <span className="mt-0.5 block text-xs leading-5 text-muted">{description}</span> : null}
        </span>
      )}
    </label>
  );
}

// ───────────────────────────── Feedback ─────────────────────────────

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn("animate-spin text-accent", className)} />;
}

export function LoadingBlock({ label, className }: { label?: string; className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 py-14 text-sm text-muted", className)}>
      <Spinner size={22} />
      <span>{label ?? t("common.loading")}</span>
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-bad/25 bg-bad/5 px-6 py-10 text-center">
      <AlertTriangle size={22} className="text-bad" />
      <p className="max-w-md text-sm text-fg">{message}</p>
      {onRetry ? (
        <Button size="sm" variant="secondary" icon={RefreshCw} onClick={onRetry}>
          {t("common.retry")}
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-linestrong bg-accent/10 text-accent">
        <Icon size={24} />
      </div>
      <h3 className="text-sm font-semibold text-fg">{title}</h3>
      {description ? <p className="mt-1.5 max-w-md text-xs leading-6 text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

// ───────────────────────────── Layout pieces ─────────────────────────────

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow ? <div className="mb-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-accent">{eyebrow}</div> : null}
        <h1 className="page-title text-fg">{title}</h1>
        {subtitle ? <p className="page-subtitle mt-1.5 max-w-2xl text-sm leading-6 text-muted" title={subtitle}>{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-header-actions flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("panel overflow-hidden", className)}>
      {title || actions ? (
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-2 pt-5">
          <div className="min-w-0">
            {title ? <h2 className="section-title text-fg">{title}</h2> : null}
            {description ? <p className="panel-desc mt-1 text-xs leading-5 text-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn("px-5 pb-5 pt-3", bodyClassName)}>{children}</div>
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "purple",
  loading,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  loading?: boolean;
}) {
  const iconStyles: Record<Tone, string> = {
    ok: "from-emerald-500/25 to-emerald-500/5 text-ok border-emerald-400/25",
    warn: "from-amber-500/25 to-amber-500/5 text-warn border-amber-400/25",
    bad: "from-rose-500/25 to-rose-500/5 text-bad border-rose-400/25",
    info: "from-sky-500/25 to-sky-500/5 text-cyan border-sky-400/25",
    purple: "from-violet-500/30 to-indigo-500/10 text-violet-300 border-violet-400/25",
    muted: "from-white/10 to-white/5 text-muted border-line",
  };
  return (
    <div className="panel stat-card group relative overflow-hidden p-4 transition duration-300 hover:border-linestrong sm:p-5" data-tone={tone}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium leading-5 text-muted" title={label} data-stat-label>{label}</p>
          {loading ? (
            <div className="skeleton mt-2.5 h-8 w-24" />
          ) : (
            <div className="tnum mt-2 truncate text-[1.7rem] font-bold leading-none tracking-tight text-fg" data-stat-value>{value}</div>
          )}
          {hint ? <div className="mt-2.5 truncate text-[0.7rem] leading-5 text-faint" data-stat-hint>{hint}</div> : null}
        </div>
        {Icon ? (
          <div data-stat-icon data-tone={tone} className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-gradient-to-br", iconStyles[tone])}>
            <Icon size={18} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Tabs<K extends string>({
  tabs,
  active,
  onChange,
  className,
}: {
  tabs: Array<{ key: K; label: string; count?: number; icon?: LucideIcon }>;
  active: K;
  onChange: (key: K) => void;
  className?: string;
}) {
  return (
    <div className={cn("scroll-thin flex gap-1 overflow-x-auto rounded-xl border border-line bg-panel2/60 p-1", className)}>
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = tab.key === active;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onChange(tab.key)}
            className={cn(
              "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition",
              isActive ? "bg-accent text-white shadow-[0_8px_20px_-10px_rgba(139,92,246,0.9)]" : "text-muted hover:bg-white/5 hover:text-fg",
            )}
          >
            {Icon ? <Icon size={14} /> : null}
            {tab.label}
            {tab.count !== undefined ? (
              <span className={cn("rounded-md px-1.5 py-0.5 text-[0.65rem] tnum", isActive ? "bg-white/20 text-white" : "bg-white/5 text-muted")}>{tab.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  total,
  perPage,
  onChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  perPage: number;
  onChange: (page: number) => void;
}) {
  const { t } = useI18n();
  if (total <= 0) return null;
  const from = (page - 1) * perPage + 1;
  const to = Math.min(total, page * perPage);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-muted">
      <span className="tnum">
        {from}–{to} {t("common.of")} {total} {t("common.results")}
      </span>
      <div className="flex items-center gap-1.5">
        <Button size="sm" variant="ghost" icon={ChevronLeft} disabled={page <= 1} onClick={() => onChange(page - 1)}>
          {t("common.previous")}
        </Button>
        <span className="tnum px-2 text-fg">
          {page} / {Math.max(1, totalPages)}
        </span>
        <Button size="sm" variant="ghost" iconEnd={ChevronRight} disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
          {t("common.next")}
        </Button>
      </div>
    </div>
  );
}

// ───────────────────────────── Code & copy ─────────────────────────────

export function CopyButton({
  text,
  label,
  className,
  variant = "secondary",
  size = "sm",
}: {
  text: string;
  label?: string;
  className?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size={size}
      variant={variant}
      icon={copied ? Check : Copy}
      className={className}
      onClick={async () => {
        const ok = await copyText(text);
        if (ok) {
          setCopied(true);
          toast.success(t("common.copied"));
          setTimeout(() => setCopied(false), 1800);
        } else {
          toast.error(t("common.copyFailed"));
        }
      }}
    >
      {label ?? t("common.copy")}
    </Button>
  );
}

export function CodeBlock({ code, className, label }: { code: string; className?: string; label?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn("relative", className)}>
      <pre className="pre-block scroll-thin" dir="ltr">
        {code}
      </pre>
      <div className="absolute end-2 top-2">
        <CopyButton text={code} label={t("common.copy")} size="sm" variant="ghost" className="bg-black/30 backdrop-blur" />
      </div>
      {label ? <p className="mt-1.5 text-[0.68rem] text-faint">{label}</p> : null}
    </div>
  );
}

export function JsonBlock({ value, className }: { value: unknown; className?: string }) {
  let text: string;
  try {
    text = JSON.stringify(value, null, 2);
  } catch {
    text = String(value);
  }
  return (
    <pre className={cn("pre-block scroll-thin", className)} dir="ltr">
      {text}
    </pre>
  );
}

export function InlineCode({ children }: { children: ReactNode }) {
  return <code className="code">{children}</code>;
}
