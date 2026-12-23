import Link from "next/link";
import { ArionMark, PoweredByArion } from "@/components/brand/Logo";

export default function NotFound() {
  return (
    <div className="user-skin public-shell relative flex min-h-screen flex-col items-center justify-center gap-5 overflow-hidden px-6 text-center">
      <div className="app-bg" />
      <div className="hero-orb start-[12%] top-[10%] h-56 w-56 bg-violet-400/25" />
      <div className="hero-orb end-[10%] bottom-[12%] h-56 w-56 bg-sky-300/20" />
      <div className="relative z-10 flex flex-col items-center gap-4">
        <ArionMark size={54} />
        <span className="ds-chip gap-1.5">
          <span className="status-dot status-dot-bad" />
          404
        </span>
        <div>
          <h1 className="ds-hero-title text-[1.65rem] text-fg sm:text-[2rem]">صفحه پیدا نشد</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-muted">
            این نشانی تغییر کرده یا دیگر در دسترس نیست. به خانهٔ ARION برگردید.
          </p>
          <p dir="ltr" className="mx-auto mt-1 max-w-md text-xs leading-6 text-faint">
            This page does not exist. Return to the ARION home page to continue.
          </p>
        </div>
        <Link href="/" className="btn btn-primary justify-center gap-2">
          بازگشت به خانهٔ ARION
        </Link>
        <PoweredByArion variant="compact" align="center" className="mt-2 opacity-80" />
      </div>
    </div>
  );
}
