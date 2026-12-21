"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/I18nProvider";

interface MarkProps {
  size?: number;
  className?: string;
}

/** ARION orbit mark — stylised "A" with an orbital ring and sparkle. */
export function ArionMark({ size = 36, className }: MarkProps) {
  const uid = useId().replace(/[:]/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`ag-${uid}`} x1="10" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
          <stop stopColor="#c4b5fd" />
          <stop offset="0.45" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#4f46e5" />
        </linearGradient>
        <linearGradient id={`og-${uid}`} x1="2" y1="36" x2="62" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7c3aed" stopOpacity="0.15" />
          <stop offset="0.4" stopColor="#c084fc" />
          <stop offset="0.7" stopColor="#f0abfc" />
          <stop offset="1" stopColor="#818cf8" stopOpacity="0.4" />
        </linearGradient>
        <radialGradient id={`glow-${uid}`} cx="0.5" cy="0.5" r="0.5">
          <stop stopColor="#a855f7" stopOpacity="0.55" />
          <stop offset="1" stopColor="#a855f7" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill={`url(#glow-${uid})`} opacity="0.5" />
      <ellipse cx="32" cy="40" rx="29" ry="10" stroke={`url(#og-${uid})`} strokeWidth="2.6" transform="rotate(-22 32 40)" />
      <path
        d="M31.2 6.8c2.5 0 4.5 1.4 5.6 3.6l17.4 40.8h-10l-4.7-11.4H24.6l-4.7 11.4h-9.9L27.2 10.4c1.1-2.2 3-3.6 4-3.6Zm0 15.8-5.5 13.2h10.9l-5.4-13.2Z"
        fill={`url(#ag-${uid})`}
        fillRule="evenodd"
      />
      <path d="M8.5 40.5c6.5 5.5 26 1.8 43-6.3 4.6-2.2 7.5-3.9 8.2-2.4" stroke={`url(#og-${uid})`} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M52.2 10.2c.4 3.2 1.2 4.1 4.4 4.6-3.2.4-4 1.3-4.4 4.5-.4-3.2-1.2-4.1-4.4-4.5 3.2-.5 4-1.4 4.4-4.6Z" fill="#f5d0fe" />
    </svg>
  );
}

interface LogoProps {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
  markClassName?: string;
}

export function ArionLogo({ size = 36, showWordmark = true, subtitle, className, markClassName }: LogoProps) {
  const { t } = useI18n();
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <ArionMark size={size} className={cn("shrink-0 drop-shadow-[0_0_14px_rgba(139,92,246,0.45)]", markClassName)} />
      {showWordmark && (
        <div className="min-w-0 leading-none">
          <div className="text-gradient text-[1.35rem] font-extrabold tracking-[0.14em]">ARION</div>
          <div className="mt-1 truncate text-[0.62rem] font-medium tracking-wide text-muted">{subtitle ?? t("nav.ecosystem")}</div>
        </div>
      )}
    </div>
  );
}

interface BrandingProps {
  variant?: "full" | "compact" | "logo";
  className?: string;
  align?: "start" | "center";
}

/**
 * Official ARION attribution block. The wording below is mandatory and exact and
 * must never be translated, shortened or rewritten.
 */
export function PoweredByArion({ variant = "full", className, align = "start" }: BrandingProps) {
  if (variant === "logo") {
    return (
      <div className={cn("inline-flex items-center", className)}>
        <ArionMark size={44} />
      </div>
    );
  }
  if (variant === "compact") {
    return (
      <div className={cn("flex flex-col gap-1.5", align === "center" ? "items-center text-center" : "items-start text-start", className)} dir="ltr">
        <div className="flex items-center gap-2">
          <ArionMark size={22} />
          <span className="text-[0.74rem] font-semibold tracking-wide text-fg">
            Powered by ARION <span className="font-normal text-muted">(Amiraligrr Resource &amp; Infrastructure Operations Network)</span>
          </span>
        </div>
        <p className="text-[0.68rem] tracking-wide text-faint">founded by Amiraligrr , for everyone , everywhere</p>
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col gap-2.5", align === "center" ? "items-center text-center" : "items-start text-start", className)} dir="ltr">
      <div className="flex items-center gap-3">
        <ArionMark size={40} className="shrink-0" />
        <div>
          <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted">Powered by ARION</div>
          <div className="text-lg font-extrabold leading-tight tracking-[0.14em] text-fg">ARION</div>
        </div>
      </div>
      <p className="text-[0.78rem] leading-6 text-muted">(Amiraligrr Resource &amp; Infrastructure Operations Network)</p>
      <p className="text-[0.74rem] italic tracking-wide text-faint">founded by Amiraligrr , for everyone , everywhere</p>
    </div>
  );
}
