"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  FileText,
  Image as ImageIcon,
  LifeBuoy,
  MessageSquarePlus,
  Paperclip,
  Plus,
  Send,
  ShieldCheck,
  Ticket,
  X,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { ConnectedApp, SupportAttachment, SupportTicketDetail, SupportTicketSummary } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import { formatBytes, formatDateTime } from "@/lib/utils";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, StatusBadge } from "@/components/ui";

interface UploadItem {
  id: string;
  filename: string;
  size: number;
  mime: string;
  data_base64: string;
}

const ALLOWED_MIME = ["image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain"];
const MAX_FILE = 2 * 1024 * 1024;

type AttachmentErrorCode = "type" | "size" | "read";

function readFileAttachment(file: File): Promise<{ filename: string; mime: string; size: number; data_base64: string }> {
  return new Promise((resolve, reject) => {
    const mime = file.type || "application/octet-stream";
    if (!ALLOWED_MIME.includes(mime)) {
      reject(new Error("type" satisfies AttachmentErrorCode));
      return;
    }
    if (file.size > MAX_FILE) {
      reject(new Error("size" satisfies AttachmentErrorCode));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.slice(result.indexOf(",") + 1) : result;
      resolve({ filename: file.name.slice(0, 180), mime, size: file.size, data_base64: base64 });
    };
    reader.onerror = () => reject(new Error("read" satisfies AttachmentErrorCode));
    reader.readAsDataURL(file);
  });
}

function AttachmentPicker({
  items,
  onChange,
  disabled,
  label,
}: {
  items: UploadItem[];
  onChange: (next: UploadItem[]) => void;
  disabled?: boolean;
  label: string;
}) {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const onFiles = async (files: FileList | null) => {
    setErr(null);
    if (!files || files.length === 0) return;
    const next = [...items];
    for (const file of Array.from(files)) {
      if (next.length >= 3) {
        setErr(tx("You can attach at most 3 files.", "حداکثر می‌توانید ۳ فایل پیوست کنید."));
        break;
      }
      try {
        const read = await readFileAttachment(file);
        next.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, ...read });
      } catch (e) {
        const code = e instanceof Error ? e.message : "";
        setErr(
          code === "type"
            ? tx("Only PNG, JPEG, WebP, PDF and plain text files are allowed.", "فقط فایل‌های PNG، JPEG، WebP، PDF و متن ساده مجاز هستند.")
            : code === "size"
              ? tx("Each attachment must be 2 MB or smaller.", "حجم هر پیوست باید حداکثر ۲ مگابایت باشد.")
              : tx("Unable to attach this file.", "پیوست کردن این فایل ممکن نشد."),
        );
      }
    }
    onChange(next);
    if (inputRef.current) inputRef.current.value = "";
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,image/png,image/jpeg,image/webp,application/pdf,text/plain"
          className="hidden"
          disabled={disabled}
          onChange={(e) => void onFiles(e.target.files)}
        />
        <button type="button" disabled={disabled || items.length >= 3} onClick={() => inputRef.current?.click()} className="btn btn-secondary btn-sm gap-1.5">
          <Paperclip size={14} /> {label}
        </button>
        <span className="text-[0.64rem] text-faint">
          {tx("PNG, JPEG, WebP, PDF, TXT · max 2 MB · up to 3", "PNG، JPEG، WebP، PDF، TXT · حداکثر ۲ مگابایت · تا ۳ فایل")}
        </span>
      </div>
      {items.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {items.map((it) => (
            <span key={it.id} className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-line bg-input/70 px-2 py-1 text-[0.68rem] text-fg">
              {it.mime.startsWith("image/") ? <ImageIcon size={12} className="shrink-0 text-accent" /> : <FileText size={12} className="shrink-0 text-accent" />}
              <span className="max-w-[180px] truncate">{it.filename}</span>
              <span className="shrink-0 text-faint">{formatBytes(it.size)}</span>
              <button type="button" onClick={() => onChange(items.filter((x) => x.id !== it.id))} className="ms-0.5 text-faint hover:text-bad" aria-label={tx("Remove attachment", "حذف پیوست")}>
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {err ? <p className="field-error">{err}</p> : null}
    </div>
  );
}

function AttachmentView({ attachment }: { attachment: SupportAttachment }) {
  return (
    <div className="mt-2">
      {attachment.is_image ? (
        <a href={attachment.url} target="_blank" rel="noreferrer" className="inline-block overflow-hidden rounded-xl border border-line">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={attachment.url} alt={attachment.original_name} className="max-h-48 max-w-full object-contain" />
        </a>
      ) : null}
      <a href={attachment.url} target="_blank" rel="noreferrer" download={attachment.original_name} className="mt-1.5 inline-flex items-center gap-1.5 text-[0.68rem] font-medium text-accent hover:underline">
        {attachment.is_image ? <ImageIcon size={13} /> : <FileText size={13} />}
        {attachment.original_name} · {formatBytes(attachment.size_bytes)}
      </a>
    </div>
  );
}

function SupportContent() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const toast = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const ticketParam = searchParams.get("ticket");
  const selectedId = ticketParam && /^\d+$/.test(ticketParam) ? Number(ticketParam) : null;

  const list = useApi<SupportTicketSummary[]>("/me/support/tickets", { per_page: 50 });
  const apps = useApi<{ items: ConnectedApp[] }>("/account/apps");

  const [detail, setDetail] = useState<SupportTicketDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("normal");
  const [sourceApp, setSourceApp] = useState("");
  const [newAttachments, setNewAttachments] = useState<UploadItem[]>([]);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [replyBody, setReplyBody] = useState("");
  const [replyAttachments, setReplyAttachments] = useState<UploadItem[]>([]);
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const loadDetail = useCallback(async (id: number) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const res = await api<SupportTicketDetail>(`/me/support/tickets/${id}`);
      setDetail(res.data);
    } catch (err) {
      setDetail(null);
      setDetailError(err instanceof ApiError ? err.message : tx("Unable to load this ticket.", "بارگذاری این تیکت ممکن نشد."));
    } finally {
      setDetailLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    if (selectedId === null) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    void loadDetail(selectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const createTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (subject.trim().length < 3) {
      setCreateError(tx("Subject must be at least 3 characters.", "موضوع باید حداقل ۳ کاراکتر باشد."));
      return;
    }
    if (!description.trim()) {
      setCreateError(tx("Please describe the issue.", "لطفاً مشکل را توضیح دهید."));
      return;
    }
    setCreateBusy(true);
    try {
      const res = await api<SupportTicketDetail>("/me/support/tickets", {
        method: "POST",
        body: {
          subject: subject.trim(),
          description: description.trim(),
          priority,
          source_application_id: sourceApp || undefined,
          attachments: newAttachments.map((a) => ({ filename: a.filename, data_base64: a.data_base64 })),
        },
      });
      toast.success(tx("Support ticket created.", "تیکت پشتیبانی ثبت شد."));
      setCreating(false);
      setSubject("");
      setDescription("");
      setPriority("normal");
      setSourceApp("");
      setNewAttachments([]);
      list.reload();
      router.push(`/portal/support/?ticket=${res.data.id}`);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : tx("Unable to create the ticket.", "ثبت تیکت ممکن نشد."));
    } finally {
      setCreateBusy(false);
    }
  };

  const reply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setReplyError(null);
    if (!replyBody.trim() && replyAttachments.length === 0) {
      setReplyError(tx("Write a message or attach a file.", "پیامی بنویسید یا فایلی پیوست کنید."));
      return;
    }
    setReplyBusy(true);
    try {
      const res = await api<SupportTicketDetail>(`/me/support/tickets/${detail.id}/messages`, {
        method: "POST",
        body: {
          body: replyBody.trim(),
          attachments: replyAttachments.map((a) => ({ filename: a.filename, data_base64: a.data_base64 })),
        },
      });
      setDetail(res.data);
      setReplyBody("");
      setReplyAttachments([]);
      list.reload();
    } catch (err) {
      setReplyError(err instanceof ApiError ? err.message : tx("Unable to send your reply.", "ارسال پاسخ ممکن نشد."));
    } finally {
      setReplyBusy(false);
    }
  };

  const priorityLabel = (p: string) =>
    p === "urgent" ? tx("Urgent", "فوری") : p === "high" ? tx("High", "زیاد") : p === "low" ? tx("Low", "کم") : tx("Normal", "معمولی");

  return (
    <div>
      {selectedId === null ? (
        <>
          <PageHeader
            eyebrow={tx("ARION Portal", "پرونده کاربری ARION")}
            title={tx("Support center", "مرکز پشتیبانی")}
            subtitle={tx(
              "Open a ticket for any connected app or your ARION account. Attach screenshots or logs and follow the conversation with ARION Support in one place.",
              "برای هر اپ متصل یا حساب ARION تیکت ثبت کنید. اسکرین‌شات یا لاگ پیوست کنید و گفتگو با پشتیبانی ARION را در یک جا دنبال کنید.",
            )}
            actions={
              <button type="button" onClick={() => setCreating((v) => !v)} className="btn btn-primary btn-sm gap-1.5">
                {creating ? <X size={14} /> : <Plus size={14} />}
                {creating ? tx("Cancel", "لغو") : tx("New ticket", "تیکت جدید")}
              </button>
            }
          />

          {creating ? (
            <form onSubmit={createTicket} className="ds-glass mb-5 space-y-4 p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <MessageSquarePlus size={16} className="text-accent" /> {tx("Create a support ticket", "ثبت تیکت پشتیبانی")}
              </div>
              {createError ? (
                <div className="flex items-start gap-2 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs text-bad">
                  <ShieldCheck size={15} className="mt-0.5 shrink-0" /> {createError}
                </div>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-[1fr_180px_180px]">
                <div>
                  <label className="label" htmlFor="tk-subject">{tx("Subject", "موضوع")}</label>
                  <input id="tk-subject" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={160} placeholder={tx("Short summary of the issue", "خلاصه کوتاه مشکل")} required />
                </div>
                <div>
                  <label className="label" htmlFor="tk-priority">{tx("Priority", "اولویت")}</label>
                  <select id="tk-priority" className="select" value={priority} onChange={(e) => setPriority(e.target.value)}>
                    <option value="low">{tx("Low", "کم")}</option>
                    <option value="normal">{tx("Normal", "معمولی")}</option>
                    <option value="high">{tx("High", "زیاد")}</option>
                    <option value="urgent">{tx("Urgent", "فوری")}</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="tk-app">{tx("Related app (optional)", "اپ مرتبط (اختیاری)")}</label>
                  <select id="tk-app" className="select" value={sourceApp} onChange={(e) => setSourceApp(e.target.value)}>
                    <option value="">{tx("ARION account / other", "حساب ARION / سایر")}</option>
                    {apps.data?.items.map((a) => (
                      <option key={a.app_id} value={a.app_id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="tk-desc">{tx("Description", "توضیحات")}</label>
                <textarea id="tk-desc" className="textarea" rows={5} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} placeholder={tx("What happened? What did you expect? Include steps if possible.", "چه اتفاقی افتاد؟ چه انتظاری داشتید؟ در صورت امکان مراحل را بنویسید.")} required />
              </div>
              <AttachmentPicker items={newAttachments} onChange={setNewAttachments} disabled={createBusy} label={tx("Attach files", "پیوست فایل")} />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCreating(false)} className="btn btn-ghost btn-sm">{tx("Cancel", "لغو")}</button>
                <button type="submit" disabled={createBusy} className="btn btn-primary btn-sm gap-1.5">
                  {createBusy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Send size={14} />}
                  {tx("Submit ticket", "ارسال تیکت")}
                </button>
              </div>
            </form>
          ) : null}

          {list.loading && !list.data ? <LoadingBlock /> : null}
          {list.error && !list.data ? <ErrorBlock message={list.error.message} onRetry={list.reload} /> : null}
          {list.data && list.data.length === 0 ? (
            <div className="ds-glass">
              <EmptyState
                icon={LifeBuoy}
                title={tx("No support tickets yet", "هنوز تیکتی ثبت نشده")}
                description={tx("Need help with an app or your account? Create a ticket and the ARION team will reply here.", "برای اپ یا حسابتان کمک لازم دارید؟ تیکت بسازید تا تیم ARION همین‌جا پاسخ دهد.")}
                action={<button type="button" onClick={() => setCreating(true)} className="btn btn-primary btn-sm gap-1.5"><Plus size={14} /> {tx("New ticket", "تیکت جدید")}</button>}
              />
            </div>
          ) : (
            <div className="grid gap-3">
              {list.data?.map((tk) => (
                <Link key={tk.id} href={`/portal/support/?ticket=${tk.id}`} className="ds-glass ds-glass-hover flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-accent/10 text-accent">
                    <Ticket size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">{tk.subject}</span>
                      <StatusBadge status={tk.status} />
                      <span className="badge badge-muted shrink-0">{priorityLabel(tk.priority)}</span>
                    </span>
                    <span className="portal-chip-row mt-1 text-[0.66rem] text-faint">
                      <span className="shrink-0 font-mono">{tk.ticket_no}</span>
                      {tk.application ? <span className="max-w-[130px] shrink-0 truncate">{tk.application.name}</span> : null}
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"><Clock3 size={11} /> {formatDateTime(tk.updated_at ?? tk.created_at, lang)}</span>
                      <span className="shrink-0 whitespace-nowrap">{tk.messages_count} {tx("messages", "پیام")}</span>
                    </span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-[0.7rem] font-medium text-accent">{tx("Open", "مشاهده")}</span>
                </Link>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mb-4">
            <button type="button" onClick={() => router.push("/portal/support/")} className="btn btn-ghost btn-sm gap-1.5">
              <ArrowLeft size={14} className="rtl:rotate-180" /> {tx("All tickets", "همه تیکت‌ها")}
            </button>
          </div>

          {detailLoading && !detail ? <LoadingBlock /> : null}
          {detailError && !detail ? <ErrorBlock message={detailError} onRetry={() => void loadDetail(selectedId)} /> : null}

          {detail ? (
            <div className="space-y-4">
              <div className="ds-glass-strong p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="portal-chip-row gap-2">
                      <span className="shrink-0 font-mono text-[0.7rem] text-faint">{detail.ticket_no}</span>
                      <StatusBadge status={detail.status} />
                      <span className="badge badge-muted shrink-0">{priorityLabel(detail.priority)}</span>
                    </div>
                    <h1 className="mt-1.5 truncate whitespace-nowrap text-xl font-bold text-fg">{detail.subject}</h1>
                    <div className="mt-1.5 flex items-center gap-2 whitespace-nowrap text-[0.68rem] text-muted">
                      <span className="truncate">{tx("Opened", "ایجاد")}: {formatDateTime(detail.created_at, lang)}</span>
                      {detail.application ? <span className="truncate">· {detail.application.name}</span> : null}
                    </div>
                  </div>
                  {detail.application ? (
                    <span className="flex items-center gap-2 rounded-xl border border-line bg-input/60 px-3 py-2 text-xs text-fg">
                      <span className="h-7 w-7 overflow-hidden rounded-lg border border-line bg-accent/10">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={detail.application.icon_url} alt="" className="h-full w-full object-cover" />
                      </span>
                      {detail.application.name}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="space-y-3">
                {detail.messages.map((msg) => {
                  const mine = msg.sender_type === "user";
                  const owner = msg.sender_type === "owner";
                  return (
                    <div key={msg.id} className={`ds-glass p-4 ${mine ? "sm:ms-10" : "sm:me-10"}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[0.65rem] font-bold ${owner ? "bg-accent/20 text-accent" : "bg-cyan/15 text-cyan"}`}>
                            {owner ? "AR" : mine ? "ME" : "SY"}
                          </span>
                          <span className="truncate whitespace-nowrap text-xs font-semibold text-fg">{msg.sender_name}</span>
                          {owner ? <span className="badge badge-purple shrink-0 py-0! text-[0.6rem]">{tx("ARION Support", "پشتیبانی ARION")}</span> : null}
                        </div>
                        <span className="shrink-0 whitespace-nowrap text-[0.64rem] text-faint">{formatDateTime(msg.created_at, lang)}</span>
                      </div>
                      {msg.body ? <p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-fg/90">{msg.body}</p> : null}
                      {msg.attachments.map((att) => (
                        <AttachmentView key={att.id} attachment={att} />
                      ))}
                    </div>
                  );
                })}
              </div>

              {detail.status === "closed" ? (
                <div className="ds-glass flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-muted">
                  <span className="inline-flex items-center gap-2"><CheckCircle2 size={15} className="text-ok" /> {tx("This ticket is closed. Create a new ticket if you need more help.", "این تیکت بسته شده است. برای ادامه، تیکت جدید بسازید.")}</span>
                  <button type="button" onClick={() => router.push("/portal/support/")} className="btn btn-secondary btn-sm">{tx("New ticket", "تیکت جدید")}</button>
                </div>
              ) : (
                <form onSubmit={reply} className="ds-glass space-y-3 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-fg"><MessageSquarePlus size={15} className="text-accent" /> {tx("Reply to support", "پاسخ به پشتیبانی")}</div>
                  {replyError ? (
                    <div className="flex items-start gap-2 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs text-bad">
                      <ShieldCheck size={15} className="mt-0.5 shrink-0" /> {replyError}
                    </div>
                  ) : null}
                  <textarea className="textarea" rows={4} value={replyBody} onChange={(e) => setReplyBody(e.target.value)} maxLength={5000} placeholder={tx("Write your reply…", "پاسخ خود را بنویسید…")} />
                  <AttachmentPicker items={replyAttachments} onChange={setReplyAttachments} disabled={replyBusy} label={tx("Attach files", "پیوست فایل")} />
                  <div className="flex justify-end">
                    <button type="submit" disabled={replyBusy} className="btn btn-primary btn-sm gap-1.5">
                      {replyBusy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Send size={14} />}
                      {tx("Send reply", "ارسال پاسخ")}
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function PortalSupportPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <SupportContent />
    </Suspense>
  );
}
