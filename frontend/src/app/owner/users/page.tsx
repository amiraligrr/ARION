"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Activity, Clock3, Fingerprint, Search, UserRound, Users } from "lucide-react";
import { cn, formatDateTime, formatDuration, formatNumber, formatRelative } from "@/lib/utils";
import { useApi, useDebounced } from "@/lib/hooks";
import { useI18n } from "@/i18n/I18nProvider";
import type { Application } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import { Badge, Button, EmptyState, JsonBlock, LoadingBlock, Modal, PageHeader, Pagination, Panel, StatusBadge, Tabs } from "@/components/ui";

interface UserRow {
  id: number;
  app_id: string;
  app_name: string;
  icon_url: string;
  installation_uid: string;
  external_user_id: string | null;
  first_seen_at: string;
  last_seen_at: string;
  app_version: string | null;
  first_app_version: string | null;
  sdk_version: string | null;
  platform: string | null;
  os_version: string | null;
  device_model: string | null;
  locale: string | null;
  session_count: number;
  active_days: number;
  total_events: number;
}

interface UserDetail extends UserRow {
  package_name: string;
  records_count: number;
  identity_links: Array<{ external_user_id: string; linked_at: string }>;
  sessions: Array<{ id: number; session_uid: string; started_at: string; ended_at: string | null; duration_seconds: number | null; events_count: number; app_version: string | null; sdk_version: string | null }>;
  recent_events: Array<{ id: number; name: string; occurred_at: string; app_version: string | null; sdk_version: string | null; properties: Record<string, unknown> | null; session_uid: string | null }>;
}

interface SessionRow {
  id: number;
  app_id: string;
  app_name: string;
  session_uid: string;
  user_id: number;
  installation_uid: string;
  external_user_id: string | null;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  events_count: number;
  app_version: string | null;
  sdk_version: string | null;
}

function UsersContent() {
  const { t, lang } = useI18n();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<"users" | "sessions">("users");
  const [appId, setAppId] = useState(searchParams.get("app") ?? "");
  const [search, setSearch] = useState("");
  const [version, setVersion] = useState("");
  const [identified, setIdentified] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("last_seen_at");
  const [order, setOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [selectedUser, setSelectedUser] = useState<number | null>(null);
  const [selectedSession, setSelectedSession] = useState<number | null>(null);
  const debouncedSearch = useDebounced(search, 350);

  const apps = useApi<{ items: Application[] }>("/apps");
  const versions = useApi<{ items: string[] }>("/analytics/versions", { app_id: appId || undefined });

  const userFilters = useMemo(
    () => ({ app_id: appId || undefined, search: debouncedSearch || undefined, version: version || undefined, identified: identified || undefined, from: from || undefined, to: to || undefined, sort, order, page, per_page: 15 }),
    [appId, debouncedSearch, version, identified, from, to, sort, order, page],
  );
  const sessionFilters = useMemo(
    () => ({ app_id: appId || undefined, search: debouncedSearch || undefined, version: version || undefined, from: from || undefined, to: to || undefined, sort, order, page, per_page: 15 }),
    [appId, debouncedSearch, version, from, to, sort, order, page],
  );

  const users = useApi<UserRow[]>(tab === "users" ? "/users" : null, userFilters);
  const sessions = useApi<SessionRow[]>(tab === "sessions" ? "/sessions" : null, sessionFilters);
  const userDetail = useApi<UserDetail>(selectedUser !== null ? `/users/${selectedUser}` : null);
  const sessionDetail = useApi<{
    id: number;
    app_name: string;
    session_uid: string;
    installation_uid: string;
    external_user_id: string | null;
    started_at: string;
    ended_at: string | null;
    duration_seconds: number | null;
    events_count: number;
    app_version: string | null;
    sdk_version: string | null;
    events: Array<{ id: number; name: string; occurred_at: string; properties: Record<string, unknown> | null }>;
  }>(selectedSession !== null ? `/sessions/${selectedSession}` : null);

  useEffect(() => setPage(1), [appId, debouncedSearch, version, identified, from, to, tab, sort, order]);

  const active = tab === "users" ? users : sessions;
  const rows = active.data ?? [];

  return (
    <AppShell>
      <PageHeader title={t("users.title")} subtitle={t("users.subtitle")} />

      <Tabs
        className="mb-4 w-fit"
        tabs={[
          { key: "users", label: t("users.tabUsers"), icon: Users },
          { key: "sessions", label: t("users.tabSessions"), icon: Activity },
        ]}
        active={tab}
        onChange={(k) => setTab(k)}
      />

      <div className="mb-4 rounded-xl border border-line bg-white/[0.02] px-4 py-3 text-[0.7rem] leading-6 text-muted">
        <Fingerprint size={14} className="me-1.5 inline text-accent" />
        {t("users.privacyNote")}
      </div>

      <Panel className="mb-4" bodyClassName="!py-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <label className="label">{t("common.search")}</label>
            <Search size={14} className="pointer-events-none absolute start-3 top-[2.15rem] text-faint" />
            <input className="input ps-8!" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("users.searchPlaceholder")} />
          </div>
          <div>
            <label className="label">{t("users.appFilter")}</label>
            <select className="select" value={appId} onChange={(e) => { setAppId(e.target.value); setVersion(""); }}>
              <option value="">{t("analytics.allApps")}</option>
              {(apps.data?.items ?? []).map((a) => <option key={a.app_id} value={a.app_id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">{t("users.version")}</label>
            <select className="select" value={version} onChange={(e) => setVersion(e.target.value)}>
              <option value="">{t("analytics.allVersions")}</option>
              {(versions.data?.items ?? []).map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="label">{t("users.from")}</label>
            <input type="date" className="input text-xs" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="label">{t("users.to")}</label>
            <input type="date" className="input text-xs" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          {tab === "users" ? (
            <div>
              <label className="label">{t("users.tabUsers")}</label>
              <select className="select !h-9 w-44 text-xs" value={identified} onChange={(e) => setIdentified(e.target.value)}>
                <option value="">{t("users.allUsers")}</option>
                <option value="yes">{t("users.identifiedOnly")}</option>
                <option value="no">{t("users.anonymousOnly")}</option>
              </select>
            </div>
          ) : null}
          <div>
            <label className="label">{t("dynamic.sortBy")}</label>
            <select className="select !h-9 w-44 text-xs" value={`${sort}:${order}`} onChange={(e) => { const [s, o] = e.target.value.split(":"); setSort(s); setOrder(o); }}>
              <option value="last_seen_at:desc">{t("users.sortLastSeen")} ↓</option>
              <option value="first_seen_at:desc">{t("users.sortFirstSeen")} ↓</option>
              <option value="session_count:desc">{t("users.sortSessions")} ↓</option>
              <option value="total_events:desc">{t("users.sortEvents")} ↓</option>
              <option value="active_days:desc">{t("users.sortActiveDays")} ↓</option>
              <option value="last_seen_at:asc">{t("users.sortLastSeen")} ↑</option>
            </select>
          </div>
        </div>
      </Panel>

      <Panel bodyClassName="px-0! pb-0!">
        {active.loading && !active.data ? (
          <LoadingBlock />
        ) : (active.error && !active.data) ? (
          <EmptyState icon={Users} title={t("error.loadFailed")} description={active.error.message} />
        ) : rows.length === 0 ? (
          <EmptyState icon={Users} title={tab === "users" ? t("users.noUsers") : t("users.noSessions")} description={t("users.subtitle")} />
        ) : tab === "users" ? (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("users.installationId")}</th>
                    <th>{t("catalog.app")}</th>
                    <th>{t("users.externalUser")}</th>
                    <th>{t("users.lastSeen")}</th>
                    <th>{t("users.sessionsCount")}</th>
                    <th>{t("users.activeDays")}</th>
                    <th>{t("users.totalEvents")}</th>
                    <th>{t("users.version")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {(users.data ?? []).map((u) => (
                    <tr key={u.id} className="cursor-pointer" onClick={() => setSelectedUser(u.id)}>
                      <td>
                        <div className="font-mono text-[0.7rem] text-fg" dir="ltr">{u.installation_uid.slice(0, 16)}{u.installation_uid.length > 16 ? "…" : ""}</div>
                        <div className="mt-0.5 text-[0.64rem] text-faint">{t("users.firstSeen")}: {formatRelative(u.first_seen_at, lang)}</div>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={u.icon_url} alt="" className="h-6 w-6 rounded-md border border-line object-cover" />
                          <span className="max-w-[130px] truncate text-xs">{u.app_name}</span>
                        </div>
                      </td>
                      <td>{u.external_user_id ? <Badge tone="purple">{u.external_user_id}</Badge> : <Badge tone="muted">{t("users.anonymous")}</Badge>}</td>
                      <td className="whitespace-nowrap text-[0.7rem] text-muted">{formatRelative(u.last_seen_at, lang)}</td>
                      <td className="tnum">{formatNumber(u.session_count, lang)}</td>
                      <td className="tnum">{formatNumber(u.active_days, lang)}</td>
                      <td className="tnum">{formatNumber(u.total_events, lang)}</td>
                      <td className="font-mono text-[0.7rem]" dir="ltr">v{u.app_version ?? "—"}</td>
                      <td><Button size="sm" variant="ghost">{t("common.view")}</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={users.meta?.page ?? 1} totalPages={users.meta?.total_pages ?? 1} total={users.meta?.total ?? 0} perPage={users.meta?.per_page ?? 15} onChange={setPage} />
          </>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("users.sessionUid")}</th>
                    <th>{t("catalog.app")}</th>
                    <th>{t("users.externalUser")}</th>
                    <th>{t("users.startedAt")}</th>
                    <th>{t("users.duration")}</th>
                    <th>{t("users.eventsCount")}</th>
                    <th>{t("users.version")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {(sessions.data ?? []).map((s) => (
                    <tr key={s.id} className="cursor-pointer" onClick={() => setSelectedSession(s.id)}>
                      <td>
                        <div className="font-mono text-[0.7rem] text-fg" dir="ltr">{s.session_uid.slice(0, 14)}…</div>
                        <div className="mt-0.5 font-mono text-[0.62rem] text-faint" dir="ltr">{s.installation_uid.slice(0, 12)}…</div>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={(apps.data?.items.find((a) => a.app_id === s.app_id)?.icon_url) ?? "/brand/arion-logo-128.png"} alt="" className="h-6 w-6 rounded-md border border-line object-cover" />
                          <span className="max-w-[130px] truncate text-xs">{s.app_name}</span>
                        </div>
                      </td>
                      <td>{s.external_user_id ? <Badge tone="purple">{s.external_user_id}</Badge> : <Badge tone="muted">{t("users.anonymous")}</Badge>}</td>
                      <td className="whitespace-nowrap text-[0.7rem] text-muted">{formatDateTime(s.started_at, lang)}</td>
                      <td className="tnum whitespace-nowrap">{formatDuration(s.duration_seconds, lang)}</td>
                      <td className="tnum">{formatNumber(s.events_count, lang)}</td>
                      <td className="font-mono text-[0.7rem]" dir="ltr">v{s.app_version ?? "—"}</td>
                      <td><Button size="sm" variant="ghost">{t("common.view")}</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={sessions.meta?.page ?? 1} totalPages={sessions.meta?.total_pages ?? 1} total={sessions.meta?.total ?? 0} perPage={sessions.meta?.per_page ?? 15} onChange={setPage} />
          </>
        )}
      </Panel>

      {/* User detail modal */}
      <Modal open={selectedUser !== null} onClose={() => setSelectedUser(null)} title={t("users.userDetails")} subtitle={userDetail.data?.installation_uid} size="xl" footer={<Button onClick={() => setSelectedUser(null)}>{t("common.close")}</Button>}>
        {userDetail.loading && !userDetail.data ? (
          <LoadingBlock />
        ) : userDetail.data ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={userDetail.data.external_user_id ? "purple" : "muted"}>
                {userDetail.data.external_user_id ?? t("users.anonymous")}
              </Badge>
              <Badge tone="muted">{userDetail.data.app_name}</Badge>
              <Badge tone="muted">app v{userDetail.data.app_version ?? "—"}</Badge>
              <Badge tone="muted">SDK v{userDetail.data.sdk_version ?? "—"}</Badge>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {[
                [t("users.firstSeen"), formatDateTime(userDetail.data.first_seen_at, lang)],
                [t("users.lastSeen"), formatDateTime(userDetail.data.last_seen_at, lang)],
                [t("users.sessionsCount"), formatNumber(userDetail.data.session_count, lang)],
                [t("users.activeDays"), formatNumber(userDetail.data.active_days, lang)],
                [t("users.totalEvents"), formatNumber(userDetail.data.total_events, lang)],
                [t("users.records"), formatNumber(userDetail.data.records_count, lang)],
                [t("users.deviceModel"), userDetail.data.device_model ?? "—"],
                [t("users.osVersion"), `${userDetail.data.platform ?? "—"} ${userDetail.data.os_version ?? ""}`],
                [t("users.locale"), userDetail.data.locale ?? "—"],
                [t("users.firstVersion"), userDetail.data.first_app_version ?? "—"],
                [t("users.installationId"), userDetail.data.installation_uid],
                [t("apps.packageName"), userDetail.data.package_name],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                  <div className="text-[0.62rem] text-faint">{k}</div>
                  <div className="mt-0.5 truncate text-[0.72rem] font-medium text-fg" dir="ltr">{String(v)}</div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <h4 className="mb-2 text-xs font-semibold text-fg">{t("users.identityLinks")}</h4>
                {userDetail.data.identity_links.length === 0 ? (
                  <p className="rounded-xl border border-line bg-white/[0.02] px-3 py-3 text-xs text-muted">{t("users.anonymousHint")}</p>
                ) : (
                  <div className="space-y-1.5">
                    {userDetail.data.identity_links.map((l, i) => (
                      <div key={i} className="flex items-center justify-between rounded-xl border border-line bg-white/[0.02] px-3 py-2 text-xs">
                        <span className="font-mono text-[0.7rem] text-fg" dir="ltr">{l.external_user_id}</span>
                        <span className="text-[0.66rem] text-faint">{formatDateTime(l.linked_at, lang)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <h4 className="mb-2 text-xs font-semibold text-fg">{t("users.sessionHistory")}</h4>
                {userDetail.data.sessions.length === 0 ? (
                  <p className="rounded-xl border border-line bg-white/[0.02] px-3 py-3 text-xs text-muted">{t("users.noSessions")}</p>
                ) : (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto scroll-thin">
                    {userDetail.data.sessions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedSession(s.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-white/[0.02] px-3 py-2 text-start text-xs transition hover:border-linestrong hover:bg-white/[0.04]"
                      >
                        <span>
                          <span className="block text-fg">{formatDateTime(s.started_at, lang)}</span>
                          <span className="mt-0.5 block font-mono text-[0.62rem] text-faint" dir="ltr">{s.session_uid.slice(0, 16)}…</span>
                        </span>
                        <span className="tnum text-end text-[0.68rem] text-muted">
                          {formatDuration(s.duration_seconds, lang)}
                          <span className="block text-faint">{s.events_count} {t("overview.events").toLowerCase()}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold text-fg">{t("users.recentEvents")}</h4>
              {userDetail.data.recent_events.length === 0 ? (
                <p className="text-xs text-muted">{t("users.noRecentEvents")}</p>
              ) : (
                <div className="max-h-64 divide-y divide-line/60 overflow-y-auto rounded-xl border border-line scroll-thin">
                  {userDetail.data.recent_events.map((e) => (
                    <div key={e.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <span className="rounded-md bg-accent/15 px-1.5 py-0.5 font-mono text-[0.68rem] text-violet-200" dir="ltr">{e.name}</span>
                        {e.properties && Object.keys(e.properties).length > 0 ? (
                          <div className="mt-1.5 max-w-md"><JsonBlock value={e.properties} className="!p-2 !text-[0.64rem]" /></div>
                        ) : null}
                      </div>
                      <span className="shrink-0 text-[0.66rem] text-faint">{formatDateTime(e.occurred_at, lang)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Session detail modal */}
      <Modal open={selectedSession !== null} onClose={() => setSelectedSession(null)} title={t("users.sessionDetails")} subtitle={sessionDetail.data?.session_uid} size="lg" footer={<Button onClick={() => setSelectedSession(null)}>{t("common.close")}</Button>}>
        {sessionDetail.loading && !sessionDetail.data ? (
          <LoadingBlock />
        ) : sessionDetail.data ? (
          <div className="space-y-4">
            <div className="grid gap-2.5 sm:grid-cols-3">
              {[
                [t("catalog.app"), sessionDetail.data.app_name],
                [t("users.installationId"), sessionDetail.data.installation_uid.slice(0, 18) + "…"],
                [t("users.externalUser"), sessionDetail.data.external_user_id ?? t("users.anonymous")],
                [t("users.startedAt"), formatDateTime(sessionDetail.data.started_at, lang)],
                [t("users.endedAt"), sessionDetail.data.ended_at ? formatDateTime(sessionDetail.data.ended_at, lang) : t("common.unknown")],
                [t("users.duration"), formatDuration(sessionDetail.data.duration_seconds, lang)],
                [t("users.eventsCount"), formatNumber(sessionDetail.data.events_count, lang)],
                [t("users.version"), `app v${sessionDetail.data.app_version ?? "—"} · SDK v${sessionDetail.data.sdk_version ?? "—"}`],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
                  <div className="text-[0.62rem] text-faint">{k}</div>
                  <div className="mt-0.5 truncate text-[0.72rem] font-medium text-fg">{String(v)}</div>
                </div>
              ))}
            </div>
            <div>
              <h4 className="mb-2 text-xs font-semibold text-fg">{t("users.sessionEvents")}</h4>
              {sessionDetail.data.events.length === 0 ? (
                <p className="text-xs text-muted">{t("users.noEventsInSession")}</p>
              ) : (
                <div className="relative space-y-0 border-s border-line ps-4">
                  {sessionDetail.data.events.map((e) => (
                    <div key={e.id} className="relative pb-3.5 last:pb-0">
                      <span className="absolute -start-[1.33rem] top-1.5 h-2 w-2 rounded-full border border-accent bg-panelsolid" />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-md bg-accent/15 px-1.5 py-0.5 font-mono text-[0.68rem] text-violet-200" dir="ltr">{e.name}</span>
                        <span className="text-[0.64rem] text-faint">{formatDateTime(e.occurred_at, lang)}</span>
                      </div>
                      {e.properties && Object.keys(e.properties).length > 0 ? <div className="mt-1.5"><JsonBlock value={e.properties} className="!p-2 !text-[0.64rem]" /></div> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </AppShell>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={<AppShell><LoadingBlock /></AppShell>}>
      <UsersContent />
    </Suspense>
  );
}
