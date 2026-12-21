"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, Search, ShieldCheck, ShieldOff, Smartphone, UserRound } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi, useDebounced } from "@/lib/hooks";
import type { ConsentItem } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import { AppShell } from "@/components/shell/AppShell";
import { formatDateTime } from "@/lib/utils";
import { Button, ConfirmDialog, ErrorBlock, LoadingBlock, PageHeader, Pagination, Panel, StatusBadge } from "@/components/ui";

const PAGE_SIZE = 25;

export default function OwnerConsentsPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const toast = useToast();
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search, 300);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const consents = useApi<ConsentItem[]>("/identity/consents", {
    search: debounced || undefined,
    status: status || undefined,
    page,
    per_page: PAGE_SIZE,
  });
  const [revoking, setRevoking] = useState<ConsentItem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [debounced, status]);

  const revoke = async () => {
    if (!revoking) return;
    setBusy(true);
    try {
      await api(`/identity/consents/${revoking.id}`, { method: "DELETE" });
      toast.success(tx("Consent revoked. The user's tokens for this app are now invalid.", "رضایت لغو شد. توکن‌های کاربر برای این اپ اکنون نامعتبر هستند."));
      setRevoking(null);
      consents.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to revoke consent.", "لغو رضایت ممکن نشد."));
    } finally {
      setBusy(false);
    }
  };

  const meta = consents.meta;
  const items = consents.data ?? [];

  return (
    <AppShell>
      <PageHeader
        eyebrow={tx("Identity & Community", "هویت و جامعه")}
        title={tx("User consents", "دسترسی‌های کاربران")}
        subtitle={tx(
          "Every OAuth consent granted to a connected application. Revoking a consent deletes the connection and immediately invalidates all access and refresh tokens for that user + app.",
          "همه رضایت‌های OAuth اعطاشده به اپلیکیشن‌های متصل. لغو رضایت، اتصال را حذف و همه توکن‌های دسترسی و تازه‌سازی آن کاربر و اپ را فوراً باطل می‌کند.",
        )}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/owner/sso/" className="btn btn-secondary btn-sm gap-1.5"><ShieldCheck size={14} /> {tx("SSO & OAuth", "SSO و OAuth")}</Link>
            <Button size="sm" variant="secondary" icon={RefreshCw} loading={consents.loading} onClick={() => consents.reload()}>{tx("Refresh", "به‌روزرسانی")}</Button>
          </div>
        }
      />

      <Panel
        title={tx("Consent records", "سوابق رضایت")}
        description={tx("Consents are recorded per user + application and remember the granted scopes. Revoked rows remain for audit.", "رضایت‌ها برای هر کاربر و اپلیکیشن ثبت می‌شوند و دسترسی‌های اعطاشده را نگه می‌دارند. ردیف‌های لغوشده برای حسابرسی باقی می‌مانند.")}
        bodyClassName="px-0! pb-0!"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-faint" />
              <input className="input h-9! w-56 ps-8!" placeholder={tx("User, app or user id…", "کاربر، اپ یا شناسه کاربر…")} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className="select h-9! w-36" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{tx("All", "همه")}</option>
              <option value="active">{tx("Active", "فعال")}</option>
              <option value="revoked">{tx("Revoked", "لغوشده")}</option>
            </select>
          </div>
        }
      >
        {consents.loading && !consents.data ? <LoadingBlock /> : null}
        {consents.error && !consents.data ? <div className="px-5"><ErrorBlock message={consents.error.message} onRetry={consents.reload} /></div> : null}
        {consents.data ? (
          items.length === 0 ? (
            <div className="px-5 pb-6 text-center text-xs text-muted">{tx("No consent records match this filter.", "سابقه رضایتی با این فیلتر یافت نشد.")}</div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{tx("User", "کاربر")}</th>
                    <th>{tx("Application", "اپلیکیشن")}</th>
                    <th>{tx("Scopes", "دسترسی‌ها")}</th>
                    <th>{tx("Granted", "تاریخ اعطا")}</th>
                    <th>{tx("Status", "وضعیت")}</th>
                    <th className="text-end">{tx("Actions", "عملیات")}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <span className="h-8 w-8 shrink-0 overflow-hidden rounded-xl border border-line bg-accent/10">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={c.user.avatar_url} alt="" className="h-full w-full object-cover" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-fg">{c.user.display_name || c.user.username}</div>
                            <div className="truncate text-[0.65rem] text-faint">@{c.user.username} · {c.user.user_id}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <span className="h-8 w-8 shrink-0 overflow-hidden rounded-xl border border-line bg-accent/10">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={c.application.icon_url} alt="" className="h-full w-full object-cover" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-fg">{c.application.name}</div>
                            <div className="truncate font-mono text-[0.62rem] text-faint">{c.client_id}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="flex max-w-[240px] flex-wrap gap-1">
                          {c.scopes.map((s) => (
                            <code key={s} className="rounded-md border border-line bg-accent/10 px-1.5 py-0.5 font-mono text-[0.62rem] text-fg">{s}</code>
                          ))}
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-[0.66rem] text-faint">{formatDateTime(c.granted_at, lang)}</td>
                      <td>
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={c.status} />
                          {c.revoked_at ? <span className="text-[0.62rem] text-faint">{formatDateTime(c.revoked_at, lang)}</span> : null}
                        </div>
                      </td>
                      <td className="text-end">
                        {c.status === "active" ? (
                          <Button size="sm" variant="danger-soft" icon={ShieldOff} onClick={() => setRevoking(c)}>{tx("Revoke", "لغو")}</Button>
                        ) : (
                          <span className="text-[0.66rem] text-faint">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
        {meta && meta.total > 0 ? (
          <Pagination page={meta.page} totalPages={meta.total_pages} total={meta.total} perPage={meta.per_page} onChange={setPage} />
        ) : null}
      </Panel>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {[
          { icon: UserRound, title: tx("Per-user isolation", "جداسازی هر کاربر"), text: tx("Each consent row belongs to one user id and one application id, enforced by unique constraints and foreign keys.", "هر ردیف رضایت متعلق به یک شناسه کاربر و یک اپلیکیشن است و با محدودیت یکتا و کلید خارجی تضمین می‌شود.") },
          { icon: Smartphone, title: tx("App connection sync", "همگام‌سازی اتصال اپ"), text: tx("Approving creates or refreshes a connection so the app appears in the user's portal immediately.", "تأیید، اتصال را ایجاد یا به‌روز می‌کند تا اپ فوراً در پرونده کاربری نمایش داده شود.") },
          { icon: ShieldCheck, title: tx("Immediate revocation", "ابطال فوری"), text: tx("Revocation invalidates access tokens, rotates refresh tokens offline and forces fresh consent on next login.", "لغو، توکن‌های دسترسی را باطل می‌کند، تازه‌سازی را از کار می‌اندازد و ورود بعدی را نیازمند رضایت جدید می‌کند.") },
        ].map((card) => (
          <div key={card.title} className="ds-glass p-4">
            <card.icon size={17} className="text-accent" />
            <div className="mt-2 text-xs font-semibold text-fg">{card.title}</div>
            <p className="mt-1.5 text-[0.68rem] leading-5 text-muted">{card.text}</p>
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={revoking !== null}
        onClose={() => setRevoking(null)}
        onConfirm={revoke}
        loading={busy}
        danger
        title={tx("Revoke user consent?", "لغو رضایت کاربر؟")}
        description={
          revoking
            ? tx(
                `Revoke ${revoking.user.display_name}'s consent for ${revoking.application.name}? All access and refresh tokens for this user + app will be invalidated immediately and the app will disappear from their connected apps.`,
                `رضایت ${revoking.user.display_name} برای ${revoking.application.name} لغو شود؟ همه توکن‌های دسترسی و تازه‌سازی این کاربر و اپ فوراً باطل می‌شوند و اپ از فهرست متصل حذف می‌شود.`,
              )
            : null
        }
        confirmLabel={tx("Revoke consent", "لغو رضایت")}
      />
    </AppShell>
  );
}
