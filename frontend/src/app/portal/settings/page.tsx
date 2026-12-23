"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { BadgeCheck, Camera, Coins, Eye, EyeOff, Save, ShieldCheck, UserRound } from "lucide-react";
import { api, ApiError, readFileAsDataUrl } from "@/lib/api";
import type { ArionPrivacy, ArionUser } from "@/lib/ecosystem-types";
import { useI18n } from "@/i18n/I18nProvider";
import { usePortal } from "@/components/portal/PortalShell";
import { useToast } from "@/components/providers";
import { formatDateTime } from "@/lib/utils";
import { PageHeader, Toggle } from "@/components/ui";

export default function PortalSettingsPage() {
  const { lang } = useI18n();
  const tx = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const toast = useToast();
  const { user, setUser } = usePortal();

  const [firstName, setFirstName] = useState(user.first_name);
  const [lastName, setLastName] = useState(user.last_name);
  const [username, setUsername] = useState(user.username);
  const [city, setCity] = useState(user.city ?? "");
  const [gender, setGender] = useState<"male" | "female">(user.gender === "female" ? "female" : "male");
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarData, setAvatarData] = useState<string | null>(null);
  const [busyProfile, setBusyProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [privacy, setPrivacy] = useState<ArionPrivacy>(user.privacy ?? { leaderboard_opt_in: false, public_profile: true });
  const [busyPrivacy, setBusyPrivacy] = useState(false);

  const pickAvatar = async (file: File | undefined) => {
    if (!file) return;
    setProfileError(null);
    try {
      const data = await readFileAsDataUrl(file, 512);
      setAvatarData(data);
      setAvatarPreview(data);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : tx("Unable to read the selected image.", "خواندن تصویر انتخاب‌شده ممکن نشد."));
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setFieldErrors({});
    setBusyProfile(true);
    try {
      const body: Record<string, unknown> = {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        username: username.trim().toLowerCase(),
        city: city.trim() || null,
        gender,
      };
      if (avatarData) body.avatar = avatarData;
      const res = await api<{ user: ArionUser }>("/account/profile", { method: "PUT", body });
      setUser({ ...user, ...res.data.user });
      setAvatarData(null);
      setAvatarPreview(null);
      toast.success(tx("Profile updated.", "پروفایل به‌روزرسانی شد."));
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fieldErrors());
        setProfileError(err.message);
      } else {
        setProfileError(tx("Unable to update profile.", "به‌روزرسانی پروفایل ممکن نشد."));
      }
    } finally {
      setBusyProfile(false);
    }
  };

  const updatePrivacy = async (next: ArionPrivacy) => {
    setPrivacy(next);
    setBusyPrivacy(true);
    try {
      const res = await api<{ privacy: ArionPrivacy }>("/account/privacy", { method: "PUT", body: next });
      setPrivacy(res.data.privacy);
      setUser({ ...user, privacy: res.data.privacy });
      toast.success(tx("Privacy settings saved.", "تنظیمات حریم خصوصی ذخیره شد."));
    } catch (err) {
      setPrivacy(user.privacy ?? { leaderboard_opt_in: false, public_profile: true });
      toast.error(err instanceof ApiError ? err.message : tx("Unable to save privacy settings.", "ذخیره تنظیمات حریم خصوصی ممکن نشد."));
    } finally {
      setBusyPrivacy(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow={tx("ARION Portal", "پرونده کاربری ARION")}
        title={tx("Profile & privacy", "پروفایل و حریم خصوصی")}
        subtitle={tx("Update your public profile information and choose how you appear on the opt-in leaderboard.", "اطلاعات پروفایل عمومی خود را به‌روزرسانی کنید و نحوه نمایش در جدول امتیازات اختیاری را انتخاب کنید.")}
        actions={<Link href="/portal/security/" className="btn btn-secondary btn-sm gap-1.5"><ShieldCheck size={14} /> {tx("Security & sessions", "امنیت و نشست‌ها")}</Link>}
      />

      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <form onSubmit={saveProfile} className="ds-glass p-5 sm:p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg">
            <UserRound size={16} className="text-accent" /> {tx("Account profile", "پروفایل حساب")}
          </div>
          {profileError ? (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-3 text-xs leading-5 text-bad">
              <ShieldCheck size={15} className="mt-0.5 shrink-0" /> {profileError}
            </div>
          ) : null}

          <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-linestrong bg-accent/15">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={avatarPreview ?? user.avatar_url} alt="" className="h-full w-full object-cover" />
            </span>
            <div>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void pickAvatar(e.target.files?.[0])} />
              <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-secondary btn-sm gap-1.5">
                <Camera size={14} /> {tx("Change avatar", "تغییر تصویر پروفایل")}
              </button>
              <p className="mt-1.5 text-[0.64rem] text-faint">{tx("PNG, JPEG or WebP up to 512 KB.", "PNG، JPEG یا WebP حداکثر ۵۱۲ کیلوبایت.")}</p>
              {avatarPreview ? (
                <button type="button" onClick={() => { setAvatarPreview(null); setAvatarData(null); }} className="mt-1 text-[0.68rem] text-bad hover:underline">
                  {tx("Cancel avatar change", "لغو تغییر تصویر")}
                </button>
              ) : null}
            </div>
            <div className="ms-auto max-w-full rounded-xl border border-line bg-input/60 px-3.5 py-2.5 text-[0.68rem] sm:ms-auto">
              <div className="text-faint">{tx("User ID", "شناسه کاربر")}</div>
              <div className="mt-0.5 truncate whitespace-nowrap font-mono text-fg">{user.user_id}</div>
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="ps-first">{tx("First name", "نام")}</label>
              <input id="ps-first" className="input" value={firstName} onChange={(e) => setFirstName(e.target.value)} required maxLength={80} />
              {fieldErrors.first_name?.[0] ? <p className="field-error">{fieldErrors.first_name[0]}</p> : null}
            </div>
            <div>
              <label className="label" htmlFor="ps-last">{tx("Last name", "نام خانوادگی")}</label>
              <input id="ps-last" className="input" value={lastName} onChange={(e) => setLastName(e.target.value)} required maxLength={80} />
              {fieldErrors.last_name?.[0] ? <p className="field-error">{fieldErrors.last_name[0]}</p> : null}
            </div>
            <div>
              <label className="label" htmlFor="ps-username">{tx("Username", "نام کاربری")}</label>
              <input id="ps-username" dir="ltr" className="input text-start font-mono" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} required maxLength={30} />
              {fieldErrors.username?.[0] ? <p className="field-error">{fieldErrors.username[0]}</p> : <p className="hint">{tx("Lowercase letters, numbers and underscores; starts with a letter.", "حروف کوچک انگلیسی، اعداد و زیرخط؛ با حرف شروع شود.")}</p>}
            </div>
            <div>
              <label className="label" htmlFor="ps-city">{tx("City (optional)", "شهر (اختیاری)")}</label>
              <input id="ps-city" className="input" value={city} onChange={(e) => setCity(e.target.value)} maxLength={100} />
              {fieldErrors.city?.[0] ? <p className="field-error">{fieldErrors.city[0]}</p> : null}
            </div>
            <div>
              <label className="label" htmlFor="ps-gender">{tx("Gender", "جنسیت")} <span className="text-bad">*</span></label>
              <select id="ps-gender" className="select" value={gender} onChange={(e) => setGender(e.target.value === "female" ? "female" : "male")} required>
                <option value="female">{tx("Female", "دختر")}</option>
                <option value="male">{tx("Male", "پسر")}</option>
              </select>
              {fieldErrors.gender?.[0] ? <p className="field-error">{fieldErrors.gender[0]}</p> : null}
            </div>
            <div>
              <label className="label">{tx("Phone number", "شماره تلفن")}</label>
              <div className="input flex items-center justify-between gap-2 opacity-90" dir="ltr">
                <span className="font-mono text-xs">{user.phone ?? "—"}</span>
                {user.phone_verified ? <span className="badge badge-ok py-0! text-[0.6rem]"><BadgeCheck size={11} /> {tx("Verified", "تأییدشده")}</span> : null}
              </div>
              <p className="hint">{tx("Your verified phone number is used for sign-in and is never shown publicly.", "شماره تلفن تأییدشده برای ورود استفاده می‌شود و هرگز به‌صورت عمومی نمایش داده نمی‌شود.")}</p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <span className="text-[0.66rem] text-faint">
              {tx("Member since", "عضو از")}: {formatDateTime(user.created_at, lang)}
            </span>
            <button type="submit" disabled={busyProfile} className="btn btn-primary gap-2">
              {busyProfile ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Save size={15} />}
              {tx("Save profile", "ذخیره پروفایل")}
            </button>
          </div>
        </form>

        <div className="space-y-4">
          <div className="ds-glass p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg">
              <Eye size={16} className="text-accent" /> {tx("Privacy controls", "کنترل‌های حریم خصوصی")}
            </div>
            <p className="mt-1.5 text-[0.7rem] leading-6 text-muted">
              {tx("You decide what appears publicly. Changes apply immediately across leaderboards and shared profile responses.", "شما تعیین می‌کنید چه چیزی عمومی باشد. تغییرات فوراً در جدول امتیازات و پاسخ‌های عمومی پروفایل اعمال می‌شود.")}
            </p>
            <div className="mt-4 space-y-4">
              <div className="ds-glass-soft p-3.5">
                <Toggle
                  checked={privacy.leaderboard_opt_in}
                  disabled={busyPrivacy}
                  onChange={(next) => void updatePrivacy({ ...privacy, leaderboard_opt_in: next })}
                  label={tx("Show me on the leaderboard", "نمایش من در جدول امتیازات")}
                  description={tx("When off, you are hidden from every leaderboard immediately. Only opted-in users appear.", "وقتی خاموش باشد، فوراً از همه جدول‌های امتیازات حذف می‌شوید. فقط کاربران دارای رضایت نمایش داده می‌شوند.")}
                />
              </div>
              <div className="ds-glass-soft p-3.5">
                <Toggle
                  checked={privacy.public_profile}
                  disabled={busyPrivacy}
                  onChange={(next) => void updatePrivacy({ ...privacy, public_profile: next })}
                  label={tx("Show my username publicly", "نمایش عمومی نام کاربری")}
                  description={tx("When off, leaderboard rows show your display name and avatar with a private username.", "وقتی خاموش باشد، ردیف‌های جدول امتیازات نام نمایشی و آواتار را با نام کاربری خصوصی نشان می‌دهند.")}
                />
              </div>
            </div>
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-input/50 px-3 py-2.5 text-[0.66rem] leading-5 text-faint">
              <EyeOff size={14} className="mt-0.5 shrink-0" />
              {tx("Phone number, city, gender and account status are never exposed by the leaderboard or OIDC userinfo without explicit scopes.", "شماره تلفن، شهر، جنسیت و وضعیت حساب هرگز بدون دسترسی صریح در جدول امتیازات یا userinfo افشا نمی‌شوند.")}
            </div>
          </div>

          <div className="ds-glass p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg"><Coins size={16} className="text-amber-300" /> {tx("Account summary", "خلاصه حساب")}</div>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3"><span className="shrink-0 whitespace-nowrap text-muted">{tx("Display name", "نام نمایشی")}</span><span className="min-w-0 truncate whitespace-nowrap font-medium text-fg">{user.display_name}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="shrink-0 whitespace-nowrap text-muted">{tx("Points balance", "موجودی امتیاز")}</span><span className="tnum shrink-0 font-semibold text-fg">{user.points_balance}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="shrink-0 whitespace-nowrap text-muted">{tx("Status", "وضعیت")}</span><span className="badge badge-ok">{user.status ?? "active"}</span></div>
            </div>
            <Link href="/portal/security/" className="btn btn-secondary btn-sm mt-4 w-full">{tx("Change password & sessions", "تغییر رمز عبور و نشست‌ها")}</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
