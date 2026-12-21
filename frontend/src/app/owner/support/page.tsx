"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Clock3, FileText, Image as ImageIcon, LifeBuoy, MessageSquarePlus, Paperclip, RefreshCw, Search, Send, ShieldCheck, Ticket, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi, useDebounced } from "@/lib/hooks";
import type { SupportAttachment, SupportTicketDetail, SupportTicketSummary } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import { AppShell } from "@/components/shell/AppShell";
import { formatBytes, formatDateTime, formatRelative } from "@/lib/utils";
import { Badge, Button, ErrorBlock, LoadingBlock, Modal, PageHeader, Pagination, Panel, StatusBadge } from "@/components/ui";

interface UploadItem {
  id: string;
  filename: string;
  size: number;
  data_base64: string;
}
const ALLOWED = ["image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain"];

function readAttachment(file: File): Promise<UploadItem> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED.includes(file.type)) return reject(new Error("Only PNG, JPEG, WebP, PDF and TXT files are allowed."));
    if (file.size > 2 * 1024 * 1024) return reject(new Error("Each attachment must be 2 MB or smaller."));
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || "");
      resolve({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, filename: file.name, size: file.size, data_base64: s.includes(",") ? s.slice(s.indexOf(",") + 1) : s });
    };
    reader.onerror = () => reject(new Error("Unable to read file."));
    reader.readAsDataURL(file);
  });
}

function Attachments({ items, onChange, disabled }: { items: UploadItem[]; onChange: (v: UploadItem[]) => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const onFiles = async (files: FileList | null) => {
    setErr(null);
    if (!files) return;
    const next = [...items];
    for (const f of Array.from(files)) {
      if (next.length >= 3) {
        setErr("At most 3 attachments per message.");
        break;
      }
      try {
        next.push(await readAttachment(f));
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Unable to attach file.");
      }
    }
    onChange(next);
    if (ref.current) ref.current.value = "";
  };
  return (
    <div>
      <input ref={ref} type="file" multiple className="hidden" accept=".png,.jpg,.jpeg,.webp,.pdf,.txt" onChange={(e) => void onFiles(e.target.files)} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-secondary btn-sm gap-1.5" disabled={disabled || items.length >= 3} onClick={() => ref.current?.click()}>
          <Paperclip size={13} /> {items.length > 0 ? `${items.length}/3` : "Attach"}
        </button>
        <span className="text-[0.62rem] text-faint">PNG, JPEG, WebP, PDF, TXT · 2 MB max</span>
      </div>
      {items.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {items.map((it) => (
            <span key={it.id} className="inline-flex items-center gap-1 rounded-lg border border-line bg-input/60 px-2 py-1 text-[0.64rem] text-fg">
              <span className="max-w-[160px] truncate">{it.filename}</span>
              <span className="text-faint">{formatBytes(it.size)}</span>
              <button type="button" onClick={() => onChange(items.filter((x) => x.id !== it.id))} className="text-faint hover:text-bad"><X size={11} /></button>
            </span>
          ))}
        </div>
      ) : null}
      {err ? <p className="field-error">{err}</p> : null}
    </div>
  );
}

function AttachmentList({ items }: { items: SupportAttachment[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-2 space-y-1.5">
      {items.map((a) => (
        <div key={a.id}>
          {a.is_image ? (
            <a href={a.url} target="_blank" rel="noreferrer" className="inline-block overflow-hidden rounded-xl border border-line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.url} alt={a.original_name} className="max-h-44 max-w-full object-contain" />
            </a>
          ) : null}
          <a href={a.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[0.66rem] font-medium text-accent hover:underline">
            {a.is_image ? <ImageIcon size={12} /> : <FileText size={12} />}
            {a.original_name} · {formatBytes(a.size_bytes)}
          </a>
        </div>
      ))}
    </div>
  );
}

function SupportAdminContent() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const toast = useToast();
  const searchParams = useSearchParams();
  const queryTicket = searchParams.get("ticket");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 300);
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [page, setPage] = useState(1);
  const list = useApi<SupportTicketSummary[]>("/support/tickets", {
    search: debouncedSearch || undefined,
    status: status || undefined,
    priority: priority || undefined,
    page,
    per_page: 25,
  });

  const [selectedId, setSelectedId] = useState<number | null>(queryTicket && /^\d+$/.test(queryTicket) ? Number(queryTicket) : null);
  const [detail, setDetail] = useState<SupportTicketDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [replyFiles, setReplyFiles] = useState<UploadItem[]>([]);
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);

  const loadDetail = useCallback(async (id: number) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const res = await api<SupportTicketDetail>(`/support/tickets/${id}`);
      setDetail(res.data);
    } catch (err) {
      setDetail(null);
      setDetailError(err instanceof ApiError ? err.message : tx("Unable to load ticket.", "بارگذاری تیکت ممکن نشد."));
    } finally {
      setDetailLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    if (selectedId !== null) void loadDetail(selectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, status, priority]);

  const open = (id: number) => {
    setSelectedId(id);
    setDetail(null);
    setReplyBody("");
    setReplyFiles([]);
    setReplyError(null);
  };

  const close = () => {
    setSelectedId(null);
    setDetail(null);
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setReplyError(null);
    if (!replyBody.trim() && replyFiles.length === 0) {
      setReplyError("Write a reply or attach a file.");
      return;
    }
    setReplyBusy(true);
    try {
      const res = await api<SupportTicketDetail>(`/support/tickets/${detail.id}/messages`, {
        method: "POST",
        body: { body: replyBody.trim(), attachments: replyFiles.map((f) => ({ filename: f.filename, data_base64: f.data_base64 })) },
      });
      setDetail(res.data);
      setReplyBody("");
      setReplyFiles([]);
      toast.success(tx("Reply sent.", "پاسخ ارسال شد."));
      list.reload();
    } catch (err) {
      setReplyError(err instanceof ApiError ? err.message : tx("Unable to send reply.", "ارسال پاسخ ممکن نشد."));
    } finally {
      setReplyBusy(false);
    }
  };

  const patchTicket = async (body: { status?: string; priority?: string }) => {
    if (!detail) return;
    setUpdateBusy(true);
    try {
      const res = await api<SupportTicketDetail>(`/support/tickets/${detail.id}`, { method: "PATCH", body });
      setDetail(res.data);
      toast.success(tx("Ticket updated.", "تیکت به‌روزرسانی شد."));
      list.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to update ticket.", "به‌روزرسانی تیکت ممکن نشد."));
    } finally {
      setUpdateBusy(false);
    }
  };

  const counts = (list.meta?.status_counts ?? {}) as Record<string, number>;
  const statuses = ["open", "answered", "pending", "resolved", "closed"];

  return (
    <AppShell>
      <PageHeader
        eyebrow={tx("Identity & Community", "هویت و جامعه")}
        title={tx("Central support", "پشتیبانی متمرکز")}
        subtitle={tx(
          "Tickets opened from the ARION portal or connected SDK apps. Reply, change priority and status, and inspect validated attachments.",
          "تیکت‌های ثبت‌شده از پرونده ARION یا اپ‌های متصل SDK. پاسخ دهید، اولویت و وضعیت را تغییر دهید و پیوست‌های بررسی‌شده را ببینید.",
        )}
        actions={<Button size="sm" variant="secondary" icon={RefreshCw} loading={list.loading} onClick={() => list.reload()}>{tx("Refresh", "به‌روزرسانی")}</Button>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {statuses.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(status === s ? "" : s)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${status === s ? "border-accent/45 bg-accent/20 text-fg" : "border-line bg-panel2/60 text-muted hover:text-fg"}`}
          >
            {s} <span className="tnum ms-1 text-faint">{counts[s] ?? 0}</span>
          </button>
        ))}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input className="input h-9! w-56 ps-8!" placeholder={tx("Ticket no, subject, user…", "شماره تیکت، موضوع، کاربر…")} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="select h-9! w-36" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">{tx("All priorities", "همه اولویت‌ها")}</option>
            <option value="urgent">{tx("Urgent", "فوری")}</option>
            <option value="high">{tx("High", "زیاد")}</option>
            <option value="normal">{tx("Normal", "معمولی")}</option>
            <option value="low">{tx("Low", "کم")}</option>
          </select>
        </div>
      </div>

      <Panel bodyClassName="px-0! pb-0!">
        {list.loading && !list.data ? <LoadingBlock /> : null}
        {list.error && !list.data ? <div className="px-5"><ErrorBlock message={list.error.message} onRetry={list.reload} /></div> : null}
        {list.data ? (
          list.data.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-muted">{tx("No support tickets match this filter.", "تیکتی با این فیلتر یافت نشد.")}</div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{tx("Ticket", "تیکت")}</th>
                    <th>{tx("User", "کاربر")}</th>
                    <th>{tx("Application", "اپلیکیشن")}</th>
                    <th>{tx("Priority", "اولویت")}</th>
                    <th>{tx("Status", "وضعیت")}</th>
                    <th>{tx("Updated", "به‌روزرسانی")}</th>
                    <th className="text-end">{tx("Messages", "پیام‌ها")}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((tk) => (
                    <tr key={tk.id} onClick={() => open(tk.id)} className="cursor-pointer">
                      <td className="max-w-[280px]">
                        <div className="truncate text-xs font-semibold text-fg">{tk.subject}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-[0.62rem] text-faint">
                          <span className="font-mono">{tk.ticket_no}</span>
                          {tk.last_message ? <span className="truncate">· {tk.last_message}</span> : null}
                        </div>
                      </td>
                      <td>
                        <div className="text-xs font-medium text-fg">{tk.user?.display_name || tk.user?.username}</div>
                        <div className="text-[0.62rem] text-faint">@{tk.user?.username}</div>
                      </td>
                      <td className="text-[0.68rem] text-muted">{tk.application?.name ?? "—"}</td>
                      <td><Badge tone={tk.priority === "urgent" ? "bad" : tk.priority === "high" ? "warn" : "muted"}>{tk.priority}</Badge></td>
                      <td><StatusBadge status={tk.status} /></td>
                      <td className="whitespace-nowrap text-[0.66rem] text-faint">{formatRelative(tk.updated_at ?? tk.created_at, lang)}</td>
                      <td className="tnum text-end text-xs text-muted">{tk.messages_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
        {list.meta && list.meta.total > 0 ? (
          <Pagination page={list.meta.page} totalPages={list.meta.total_pages} total={list.meta.total} perPage={list.meta.per_page} onChange={setPage} />
        ) : null}
      </Panel>

      <Modal
        open={selectedId !== null}
        onClose={close}
        size="xl"
        title={detail ? `${detail.ticket_no} · ${detail.subject}` : tx("Support ticket", "تیکت پشتیبانی")}
        subtitle={detail ? `${detail.user.display_name} (@${detail.user.username})${detail.application ? ` · ${detail.application.name}` : ""}` : undefined}
        footer={
          detail ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="select h-9! w-36"
                  value={detail.priority}
                  disabled={updateBusy}
                  onChange={(e) => void patchTicket({ priority: e.target.value })}
                >
                  {["low", "normal", "high", "urgent"].map((p) => <option key={p} value={p}>{tx("Priority", "اولویت")}: {p}</option>)}
                </select>
                <select
                  className="select h-9! w-40"
                  value={detail.status}
                  disabled={updateBusy}
                  onChange={(e) => void patchTicket({ status: e.target.value })}
                >
                  {statuses.map((s) => <option key={s} value={s}>{tx("Status", "وضعیت")}: {s}</option>)}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <Link href={`/owner/identities/`} className="btn btn-ghost btn-sm">{tx("User accounts", "حساب‌های کاربری")}</Link>
                <Button size="sm" variant="secondary" onClick={close}>{tx("Close", "بستن")}</Button>
              </div>
            </div>
          ) : null
        }
      >
        {detailLoading && !detail ? <LoadingBlock /> : null}
        {detailError && !detail ? <ErrorBlock message={detailError} onRetry={() => selectedId && void loadDetail(selectedId)} /> : null}
        {detail ? (
          <div className="space-y-4">
            <div className="ds-glass-soft flex flex-wrap items-center gap-3 p-3.5 text-[0.68rem] text-muted">
              <span className="inline-flex items-center gap-1.5"><LifeBuoy size={14} className="text-accent" /> {detail.ticket_no}</span>
              <StatusBadge status={detail.status} />
              <Badge tone={detail.priority === "urgent" ? "bad" : detail.priority === "high" ? "warn" : "muted"}>{detail.priority}</Badge>
              <span className="inline-flex items-center gap-1"><Clock3 size={12} /> {tx("Opened", "ایجاد")} {formatDateTime(detail.created_at, lang)}</span>
              {detail.closed_at ? <span>{tx("Closed", "بسته‌شده")} {formatDateTime(detail.closed_at, lang)}</span> : null}
            </div>

            <div className="space-y-3">
              {detail.messages.map((m) => (
                <div key={m.id} className={`ds-glass p-4 ${m.sender_type === "owner" ? "border-accent/25 bg-accent/5" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`flex h-7 w-7 items-center justify-center rounded-lg text-[0.62rem] font-bold ${m.sender_type === "owner" ? "bg-accent/20 text-accent" : "bg-cyan/15 text-cyan"}`}>
                        {m.sender_type === "owner" ? "AR" : "U"}
                      </span>
                      <span className="text-xs font-semibold text-fg">{m.sender_name}</span>
                      <Badge tone={m.sender_type === "owner" ? "purple" : "muted"}>{m.sender_type}</Badge>
                    </div>
                    <span className="text-[0.64rem] text-faint">{formatDateTime(m.created_at, lang)}</span>
                  </div>
                  {m.body ? <p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-fg/90">{m.body}</p> : null}
                  <AttachmentList items={m.attachments} />
                </div>
              ))}
            </div>

            <form onSubmit={sendReply} className="ds-glass space-y-3 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-fg"><MessageSquarePlus size={15} className="text-accent" /> {tx("Reply as ARION Support", "پاسخ به‌عنوان پشتیبانی ARION")}</div>
              {replyError ? <div className="rounded-xl border border-bad/25 bg-bad/10 px-3 py-2 text-xs text-bad">{replyError}</div> : null}
              <textarea className="textarea" rows={4} value={replyBody} onChange={(e) => setReplyBody(e.target.value)} maxLength={5000} placeholder={tx("Write a helpful reply…", "پاسخ مفیدی بنویسید…")} />
              <Attachments items={replyFiles} onChange={setReplyFiles} disabled={replyBusy} />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.64rem] text-faint">{tx("Replying changes open/pending/answered tickets to answered.", "پاسخ دادن، تیکت‌های باز/در انتظار/پاسخ‌داده‌شده را به پاسخ‌داده‌شده تغییر می‌دهد.")}</span>
                <button type="submit" disabled={replyBusy} className="btn btn-primary btn-sm gap-1.5">
                  {replyBusy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Send size={14} />}
                  {tx("Send reply", "ارسال پاسخ")}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </Modal>
    </AppShell>
  );
}

export default function OwnerSupportPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <SupportAdminContent />
    </Suspense>
  );
}
