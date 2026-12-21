import Link from "next/link";
import { ArionMark } from "@/components/brand/Logo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 px-6 text-center">
      <div className="app-bg" />
      <ArionMark size={54} />
      <div>
        <div className="ds-kicker-row justify-center">Error 404</div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-fg">This page does not exist.</h1>
        <p className="mx-auto mt-2 max-w-md text-xs leading-6 text-muted">
          The address may have changed, or the page is no longer available. Return to the ARION home page to continue.
        </p>
      </div>
      <Link href="/" className="btn btn-primary gap-2">
        Back to ARION home
      </Link>
    </div>
  );
}
