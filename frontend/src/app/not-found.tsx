import Link from "next/link";
import { ArionMark } from "@/components/brand/Logo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="app-bg" />
      <ArionMark size={60} />
      <h1 className="text-3xl font-bold text-fg">404</h1>
      <p className="max-w-md text-sm text-muted">This page does not exist in the ARION control center.</p>
      <Link href="/" className="btn btn-primary">
        Back to overview
      </Link>
    </div>
  );
}
