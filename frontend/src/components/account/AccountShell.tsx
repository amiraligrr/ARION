"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { ArionLogo } from "@/components/brand/Logo";
import { PrefsToggles } from "@/components/public/Prefs";

export function AccountShell({
  title,
  subtitle,
  children,
  backHref = "/",
  backLabel,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  backHref?: string;
  backLabel?: string;
  wide?: boolean;
}) {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const facts = [
    {
      n: "01",
      title: tx("One account", "یک حساب"),
      text: tx("Use the same ARION account across every app covered by ARION.", "با یک حساب ARION در همه اپلیکیشن‌های تحت پوشش ARION وارد شوید."),
    },
    {
      n: "02",
      title: tx("Connected apps", "اپلیکیشن‌های متصل"),
      text: tx("See your linked apps, permissions and recent activity in the portal.", "اپ‌های متصل، دسترسی‌ها و فعالیت‌های اخیر را در پرونده کاربری ببینید."),
    },
    {
      n: "03",
      title: tx("Progress & support", "پیشرفت و پشتیبانی"),
      text: tx("Follow achievements and points and get help in one place.", "دستاوردها و امتیازها را دنبال کنید و در یک جا پشتیبانی بگیرید."),
    },
  ];

  return (
    <div className="user-skin relative flex min-h-screen flex-col">
      <div className="app-bg" />
      <div className="relative z-10 mx-auto grid w-full max-w-[1280px] flex-1 items-stretch gap-0 px-4 py-6 sm:px-6 lg:grid-cols-[1.04fr_0.96fr] lg:gap-14 lg:px-8 lg:py-10">
        {/* Brand / editorial side */}
        <aside className="hidden lg:flex lg:flex-col lg:justify-between lg:border-e lg:border-line lg:pe-12">
          <div>
            <Link href="/" className="inline-flex w-fit">
              <ArionLogo size={42} subtitle={tx("Apps covered by ARION", "اپلیکیشن‌های تحت پوشش ARION")} />
            </Link>
            <div className="mt-14 max-w-xl">
              <div className="ds-kicker-row">{tx("ARION · Account", "ARION · حساب کاربری")}</div>
              <h1 className="ds-hero-title mt-4 text-4xl text-fg xl:text-[2.9rem]">
                {tx("One account for the apps", "یک حساب برای اپلیکیشن‌های")}
                <span className="mt-1 block text-accent">{tx("covered by ARION.", "تحت پوشش ARION.")}</span>
              </h1>
              <p className="mt-5 max-w-lg text-sm leading-8 text-muted">
                {tx(
                  "ARION keeps your account, connected apps, achievements and support together for every application covered by ARION.",
                  "ARION حساب کاربری، اپلیکیشن‌های متصل، دستاوردها و پشتیبانی شما را برای همه اپلیکیشن‌های تحت پوشش خود در یک جا نگه می‌دارد.",
                )}
              </p>
            </div>

            <ol className="mt-10 max-w-xl border-t border-line">
              {facts.map((f) => (
                <li key={f.n} className="grid grid-cols-[2.2rem_1fr] gap-3 border-b border-line py-4">
                  <span className="ds-number pt-0.5">{f.n}</span>
                  <span>
                    <span className="block text-sm font-semibold text-fg">{f.title}</span>
                    <span className="mt-1 block text-xs leading-5 text-muted">{f.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>


        </aside>

        {/* Form side */}
        <div className="mx-auto flex w-full max-w-md flex-col justify-center">
          <div className="mb-5 flex items-center justify-between gap-3">
            <Link href={backHref} className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-fg">
              <ArrowLeft size={14} className="rtl:rotate-180" />
              {backLabel ?? tx("Back to ARION", "بازگشت به ARION")}
            </Link>
            <PrefsToggles compact />
          </div>
          <Link href="/" className="mb-6 flex justify-center lg:hidden">
            <ArionLogo size={38} subtitle={tx("Apps covered by ARION", "اپلیکیشن‌های تحت پوشش ARION")} />
          </Link>
          <div className={`panel relative p-6 sm:p-8 ${wide ? "max-w-none" : ""}`}>
            <div className="ds-rule mb-5 flex items-center justify-between pb-4 text-[0.64rem] text-faint">
              <span className="ds-mono uppercase tracking-wider">ARION Account</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-ok" />{tx("Secure", "امن")}</span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-fg">{title}</h2>
            {subtitle ? <p className="mt-2 text-xs leading-6 text-muted">{subtitle}</p> : null}
            <div className="mt-6">{children}</div>
          </div>
        </div>
      </div>
      <footer className="relative z-10 border-t border-line px-4 py-4 text-center">
        <p dir="ltr" className="text-[0.62rem] leading-5 text-faint">
          Powered by ARION (Amiraligrr Resource &amp; Infrastructure Operations Network) · founded by Amiraligrr , for everyone , everywhere
        </p>
      </footer>
    </div>
  );
}
