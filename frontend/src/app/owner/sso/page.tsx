"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Copy, ExternalLink, Globe, KeyRound, Pencil, RefreshCw, RotateCcw, ShieldCheck, Smartphone } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { OAuthClientItem, OAuthSigningKey } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import { AppShell } from "@/components/shell/AppShell";
import { formatDateTime } from "@/lib/utils";
import { Badge, Button, ConfirmDialog, CopyButton, ErrorBlock, Field, LoadingBlock, Modal, PageHeader, Panel, StatusBadge } from "@/components/ui";

interface DiscoveryDoc {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint: string;
  jwks_uri: string;
  revocation_endpoint: string;
  end_session_endpoint: string;
  scopes_supported: string[];
  response_types_supported: string[];
  grant_types_supported: string[];
  subject_types_supported: string[];
  id_token_signing_alg_values_supported: string[];
  code_challenge_methods_supported: string[];
  token_endpoint_auth_methods_supported: string[];
}

const SCOPE_META: Array<{ scope: string; en: string; fa: string; descEn: string; descFa: string; required?: boolean }> = [
  { scope: "openid", en: "OpenID identity", fa: "شناسه OpenID", descEn: "Required for Login with ARION; issues an ID token and pairwise subject.", descFa: "برای ورود با ARION ضروری است؛ توکن شناسه و شناسه مستعار صادر می‌کند.", required: true },
  { scope: "profile", en: "Basic profile", fa: "پروفایل پایه", descEn: "Display name, first/last name, username, avatar and profile update time.", descFa: "نام نمایشی، نام و نام خانوادگی، نام کاربری، آواتار و زمان به‌روزرسانی پروفایل." },
  { scope: "profile:city", en: "City", fa: "شهر", descEn: "The user's optional city field from their ARION profile.", descFa: "فیلد اختیاری شهر از پروفایل ARION کاربر." },
  { scope: "phone", en: "Verified phone", fa: "شماره تلفن تأییدشده", descEn: "The user's phone number and verification status. Sensitive — request only when needed.", descFa: "شماره تلفن کاربر و وضعیت تأیید. حساس است — فقط در صورت نیاز درخواست کنید." },
];

export default function OwnerSsoPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const toast = useToast();
  const clients = useApi<{ items: OAuthClientItem[] }>("/identity/clients");
  const keys = useApi<{ items: OAuthSigningKey[]; jwks_uri: string }>("/identity/keys");
  const discovery = useApi<DiscoveryDoc>("/.well-known/openid-configuration");

  const [editing, setEditing] = useState<OAuthClientItem | null>(null);
  const [redirectsText, setRedirectsText] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveFieldErrors, setSaveFieldErrors] = useState<Record<string, string[]>>({});
  const [rotateOpen, setRotateOpen] = useState(false);
  const [rotateBusy, setRotateBusy] = useState(false);

  const openEdit = (c: OAuthClientItem) => {
    setEditing(c);
    setRedirectsText(c.redirect_uris.join("\n"));
    setScopes([...c.allowed_scopes]);
    setSaveError(null);
    setSaveFieldErrors({});
  };

  const saveClient = async () => {
    if (!editing) return;
    setSaveBusy(true);
    setSaveError(null);
    setSaveFieldErrors({});
    try {
      const redirect_uris = redirectsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s !== "");
      const res = await api<OAuthClientItem>(`/identity/clients/${editing.app_id}`, {
        method: "PUT",
        body: { redirect_uris, allowed_scopes: scopes },
      });
      toast.success(tx("OAuth client updated.", "کلاینت OAuth به‌روزرسانی شد."));
      setEditing(null);
      clients.reload();
      void res;
    } catch (err) {
      if (err instanceof ApiError) {
        setSaveError(err.message);
        setSaveFieldErrors(err.fieldErrors());
      } else {
        setSaveError(tx("Unable to update client.", "به‌روزرسانی کلاینت ممکن نشد."));
      }
    } finally {
      setSaveBusy(false);
    }
  };

  const rotateKeys = async () => {
    setRotateBusy(true);
    try {
      await api("/identity/keys/rotate", { method: "POST" });
      toast.success(tx("Signing key rotated. Old key kept for verification.", "کلید امضا چرخانده شد. کلید قبلی برای تأیید نگه داشته شد."));
      setRotateOpen(false);
      keys.reload();
      discovery.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tx("Unable to rotate signing key.", "چرخش کلید امضا ممکن نشد."));
    } finally {
      setRotateBusy(false);
    }
  };

  const doc = discovery.data;
  const endpointRows: Array<{ label: string; value: string }> = doc
    ? [
        { label: tx("Issuer", "صادرکننده"), value: doc.issuer },
        { label: tx("Authorization endpoint", "مسیر مجوز"), value: doc.authorization_endpoint },
        { label: tx("Token endpoint", "مسیر توکن"), value: doc.token_endpoint },
        { label: tx("UserInfo endpoint", "مسیر اطلاعات کاربر"), value: doc.userinfo_endpoint },
        { label: tx("JWKS URI", "آدرس JWKS"), value: doc.jwks_uri },
        { label: tx("Revocation endpoint", "مسیر ابطال"), value: doc.revocation_endpoint },
        { label: tx("End session (logout)", "پایان نشست (خروج)"), value: doc.end_session_endpoint },
      ]
    : [];

  return (
    <AppShell>
      <PageHeader
        eyebrow={tx("Identity & Community", "هویت و جامعه")}
        title={tx("SSO & OAuth / OIDC", "ورود یکپارچه و OAuth / OIDC")}
        subtitle={tx(
          "Login with ARION is an OpenID Connect provider using Authorization Code + PKCE S256 with public Android clients. Manage redirect URIs, scopes and the RS256 signing keys here.",
          "ورود با ARION یک ارائه‌دهنده OpenID Connect با روش Authorization Code + PKCE S256 برای کلاینت‌های عمومی اندروید است. آدرس‌های بازگشت، دسترسی‌ها و کلیدهای امضای RS256 را اینجا مدیریت کنید.",
        )}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/owner/consents/" className="btn btn-secondary btn-sm gap-1.5"><ShieldCheck size={14} /> {tx("Consents", "دسترسی‌ها")}</Link>
            <Button size="sm" variant="secondary" icon={RefreshCw} loading={clients.loading} onClick={() => { clients.reload(); keys.reload(); discovery.reload(); }}>{tx("Refresh", "به‌روزرسانی")}</Button>
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-7" title={tx("OpenID Connect discovery", "کشف OpenID Connect")} description={tx("Public metadata served at /.well-known/openid-configuration and /api/v1/.well-known/openid-configuration.", "فراداده عمومی ارائه‌شده در /.well-known/openid-configuration و /api/v1/.well-known/openid-configuration.")}>
          {discovery.loading && !doc ? <LoadingBlock /> : null}
          {discovery.error && !doc ? <ErrorBlock message={discovery.error.message} onRetry={discovery.reload} /> : null}
          {doc ? (
            <>
              <div className="space-y-2">
                {endpointRows.map((row) => (
                  <div key={row.label} className="ds-glass-soft flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-center">
                    <div className="w-44 shrink-0 text-[0.68rem] font-medium text-muted">{row.label}</div>
                    <div dir="ltr" className="min-w-0 flex-1 truncate font-mono text-[0.68rem] text-fg">{row.value}</div>
                    <CopyButton text={row.value} size="sm" variant="ghost" label="" className="shrink-0" />
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Badge tone="purple">response_types: {doc.response_types_supported.join(", ")}</Badge>
                <Badge tone="info">PKCE: {doc.code_challenge_methods_supported.join(", ")}</Badge>
                <Badge tone="ok">signing: {doc.id_token_signing_alg_values_supported.join(", ")}</Badge>
                <Badge tone="muted">subjects: {doc.subject_types_supported.join(", ")}</Badge>
                <Badge tone="muted">auth methods: {doc.token_endpoint_auth_methods_supported.join(", ")}</Badge>
              </div>
            </>
          ) : null}
        </Panel>

        <Panel
          className="xl:col-span-5"
          title={tx("Signing keys", "کلیدهای امضا")}
          description={tx("RS256 keys used for ID tokens. Rotate to retire the current active key; retired keys stay in JWKS for verification.", "کلیدهای RS256 برای توکن‌های شناسه. با چرخش، کلید فعال کنونی بازنشسته می‌شود و برای تأیید در JWKS می‌ماند.")}
          actions={<Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => setRotateOpen(true)}>{tx("Rotate key", "چرخش کلید")}</Button>}
        >
          {keys.loading && !keys.data ? <LoadingBlock /> : null}
          {keys.error && !keys.data ? <ErrorBlock message={keys.error.message} onRetry={keys.reload} /> : null}
          {keys.data ? (
            <div className="space-y-2">
              {keys.data.items.map((k) => (
                <div key={k.kid} className="ds-glass-soft flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <KeyRound size={14} className={k.status === "active" ? "text-ok" : "text-faint"} />
                      <span dir="ltr" className="font-mono text-[0.7rem] text-fg">{k.kid}</span>
                      <StatusBadge status={k.status} />
                    </div>
                    <div className="mt-1 text-[0.64rem] text-faint">
                      {k.alg} · {tx("created", "ایجاد")} {k.created_at ? formatDateTime(k.created_at, lang) : "—"}
                      {k.rotated_at ? ` · ${tx("retired", "بازنشسته")} ${formatDateTime(k.rotated_at, lang)}` : ""}
                    </div>
                  </div>
                  <Badge tone="muted">{k.kid}</Badge>
                </div>
              ))}
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-line bg-input/50 px-3 py-2 text-[0.66rem] text-muted">
                <span dir="ltr" className="truncate font-mono">{keys.data.jwks_uri}</span>
                <CopyButton text={keys.data.jwks_uri} size="sm" variant="ghost" label="" />
              </div>
              <p className="text-[0.66rem] leading-5 text-faint">
                {tx("Never share private keys. Only public JWKS is exposed. Rotating keys does not invalidate existing tokens signed with retired keys during their lifetime.", "هرگز کلید خصوصی را به اشتراک نگذارید. فقط JWKS عمومی افشا می‌شود. چرخش کلید، توکن‌های قبلی امضاشده با کلید بازنشسته را تا پایان عمرشان باطل نمی‌کند.")}
              </p>
            </div>
          ) : null}
        </Panel>
      </div>

      <Panel
        className="mt-4"
        title={tx("OAuth clients", "کلاینت‌های OAuth")}
        description={tx("Every registered application has one public OAuth client. Public clients have no secret; PKCE S256 is mandatory.", "هر اپلیکیشن ثبت‌شده یک کلاینت عمومی OAuth دارد. کلاینت‌های عمومی کلید محرمانه ندارند؛ PKCE S256 الزامی است.")}
        bodyClassName="px-0! pb-0!"
        actions={<Badge tone="purple">{clients.data?.items.length ?? 0} {tx("clients", "کلاینت")}</Badge>}
      >
        {clients.loading && !clients.data ? <LoadingBlock /> : null}
        {clients.error && !clients.data ? <div className="px-5"><ErrorBlock message={clients.error.message} onRetry={clients.reload} /></div> : null}
        {clients.data ? (
          <div className="divide-y divide-line/60">
            {clients.data.items.map((c) => (
              <div key={c.id} className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-3.5">
                  <span className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-line bg-accent/10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.icon_url ?? `/api/v1/apps/${c.app_id}/icon`} alt={c.app_name} className="h-full w-full object-cover" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-fg">{c.app_name}</h3>
                      <StatusBadge status={c.status} />
                      <Badge tone="info"><Smartphone size={11} /> {tx("Public client", "کلاینت عمومی")}</Badge>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[0.68rem]">
                      <span className="font-mono text-fg">{c.client_id}</span>
                      <CopyButton text={c.client_id} size="sm" variant="ghost" label="" />
                      {c.package_name ? <span className="text-faint">· {c.package_name}</span> : null}
                    </div>
                    <div className="mt-2">
                      <div className="text-[0.64rem] font-semibold uppercase tracking-wider text-faint">{tx("Redirect URIs", "آدرس‌های بازگشت")}</div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {c.redirect_uris.map((u) => (
                          <span key={u} dir="ltr" className="rounded-lg border border-line bg-input/60 px-2 py-1 font-mono text-[0.64rem] text-muted">{u}</span>
                        ))}
                      </div>
                    </div>
                    <div className="mt-2">
                      <div className="text-[0.64rem] font-semibold uppercase tracking-wider text-faint">{tx("Allowed scopes", "دسترسی‌های مجاز")}</div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {c.allowed_scopes.map((s) => (
                          <code key={s} className="rounded-md border border-line bg-accent/10 px-1.5 py-0.5 font-mono text-[0.64rem] text-fg">{s}</code>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <div className="flex flex-wrap items-center justify-end gap-3 text-[0.68rem] text-muted">
                    <span><strong className="text-fg">{c.active_consents ?? 0}</strong> {tx("active consents", "رضایت فعال")}</span>
                    <span><strong className="text-fg">{c.connected_users ?? 0}</strong> {tx("connected users", "کاربر متصل")}</span>
                  </div>
                  <Button size="sm" variant="secondary" icon={Pencil} onClick={() => openEdit(c)}>{tx("Edit client", "ویرایش کلاینت")}</Button>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </Panel>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {[
          { icon: KeyRound, title: tx("PKCE S256 only", "فقط PKCE S256"), text: tx("Plain or missing code challenges are rejected. Implicit and password grants are not supported.", "چالش‌های ساده یا خالی رد می‌شوند. روش‌های Implicit و Password پشتیبانی نمی‌شوند.") },
          { icon: ShieldCheck, title: tx("Pairwise subjects", "شناسه‌های مستعار"), text: tx("Each client receives a different HMAC-derived sub for the same user, preventing cross-app tracking.", "هر کلاینت برای یک کاربر، شناسه sub متفاوتی از HMAC دریافت می‌کند تا ردیابی بین‌اپی ممکن نباشد.") },
          { icon: Globe, title: tx("Revocable consent", "رضایت قابل لغو"), text: tx("Revoking a consent or disconnect in the portal invalidates access and refresh tokens immediately.", "لغو رضایت یا قطع اتصال در پرونده کاربری، توکن‌های دسترسی و تازه‌سازی را فوراً باطل می‌کند.") },
        ].map((card) => (
          <div key={card.title} className="ds-glass p-4">
            <card.icon size={17} className="text-accent" />
            <div className="mt-2 text-xs font-semibold text-fg">{card.title}</div>
            <p className="mt-1.5 text-[0.68rem] leading-5 text-muted">{card.text}</p>
          </div>
        ))}
      </div>

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? tx(`Edit client — ${editing.app_name}`, `ویرایش کلاینت — ${editing.app_name}`) : ""}
        subtitle={editing?.client_id}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)} disabled={saveBusy}>{tx("Cancel", "لغو")}</Button>
            <Button variant="primary" icon={CheckCircle2} loading={saveBusy} onClick={() => void saveClient()}>{tx("Save changes", "ذخیره تغییرات")}</Button>
          </>
        }
      >
        {editing ? (
          <div className="space-y-4">
            {saveError ? (
              <div className="rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs text-bad">{saveError}</div>
            ) : null}
            <Field
              label={tx("Redirect URIs (one per line)", "آدرس‌های بازگشت (هر خط یک آدرس)")}
              hint={tx("Exact match required. Use custom schemes registered in the Android app (e.g. arion-com.example.app://oauth/callback). http(s) is allowed only for secure local/web testing where appropriate; javascript/data/file schemes are rejected.", "تطابق دقیق الزامی است. از اسکیم‌های سفارشی ثبت‌شده در اپ اندروید استفاده کنید (مثلاً arion-com.example.app://oauth/callback). اسکیم‌های javascript/data/file رد می‌شوند.")}
              error={saveFieldErrors.redirect_uris?.[0] ?? saveFieldErrors.redirect_uris}
            >
              <textarea dir="ltr" className="textarea min-h-[110px] font-mono text-xs" value={redirectsText} onChange={(e) => setRedirectsText(e.target.value)} rows={4} />
            </Field>
            <Field label={tx("Allowed scopes", "دسترسی‌های مجاز")} error={saveFieldErrors.allowed_scopes?.[0] ?? saveFieldErrors.allowed_scopes}>
              <div className="space-y-2">
                {SCOPE_META.map((meta) => {
                  const checked = scopes.includes(meta.scope);
                  return (
                    <label key={meta.scope} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition ${checked ? "border-accent/35 bg-accent/10" : "border-line bg-input/50"}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={meta.required}
                        onChange={(e) => setScopes((prev) => (e.target.checked ? Array.from(new Set([...prev, meta.scope])) : prev.filter((s) => s !== meta.scope)))}
                        className="mt-1 h-4 w-4 accent-violet-500"
                      />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2 text-xs font-semibold text-fg">
                          <span>{tx(meta.en, meta.fa)}</span>
                          <code className="rounded-md border border-line bg-input px-1.5 py-0.5 font-mono text-[0.62rem] font-normal text-muted">{meta.scope}</code>
                          {meta.required ? <Badge tone="warn">{tx("required", "الزامی")}</Badge> : null}
                        </span>
                        <span className="mt-1 block text-[0.68rem] leading-5 text-muted">{tx(meta.descEn, meta.descFa)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </Field>
            <div className="ds-glass-soft flex items-start gap-2 px-3 py-2.5 text-[0.66rem] leading-5 text-muted">
              <ExternalLink size={13} className="mt-0.5 shrink-0 text-accent" />
              {tx("Changing scopes affects future authorization requests immediately. Existing tokens continue until revoked or refreshed (new tokens are narrowed to the remaining allowed scopes).", "تغییر دسترسی‌ها فوراً روی درخواست‌های بعدی اعمال می‌شود. توکن‌های موجود تا زمان ابطال یا تازه‌سازی ادامه دارند (توکن‌های جدید به دسترسی‌های مجاز باقی‌مانده محدود می‌شوند).")}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={rotateOpen}
        onClose={() => setRotateOpen(false)}
        onConfirm={rotateKeys}
        loading={rotateBusy}
        title={tx("Rotate OIDC signing key?", "چرخش کلید امضای OIDC؟")}
        description={tx(
          "A new RS256 key becomes active immediately. The current active key is marked retired and stays in the public JWKS so existing ID tokens remain verifiable. New ID tokens are signed with the new key.",
          "یک کلید RS256 جدید فوراً فعال می‌شود. کلید فعال کنونی بازنشسته شده و در JWKS عمومی می‌ماند تا توکن‌های شناسه موجود قابل تأیید بمانند. توکن‌های شناسه جدید با کلید جدید امضا می‌شوند.",
        )}
        confirmLabel={tx("Rotate key", "چرخش کلید")}
      />
    </AppShell>
  );
}
