# ARION Upgrade Audit (pre-upgrade baseline)

Date: 2026-12-22. Scope: actual code in this repository at commit `7d6d4d7` (verified by reading backend routes/services/controllers, migrations, frontend routes/components, Android SDK sources and deployment scripts — not inferred from documentation).

## 1. Existing working features (verified)

### Backend (PHP 8.3+, zero Composer runtime deps)
- Owner-only authentication: single `owners` row, Argon2id hashing, `arion_session` HttpOnly cookie, CSRF (`X-CSRF-Token`), failed-login lockout, session list/revoke, password change, profile update (`AuthService`, `Middleware::owner`).
- Route table (`backend/routes/api.php`): **89 routes**; groups: auth, dashboard/overview, search, notifications, docs, apps, analytics/events/users/sessions, schemas/records (+export/stats), ads/campaigns/performance/placements, our-apps, config (+history), system health/api logs, security audit/errors, settings, backups, SDK client API.
- Application lifecycle: register/provision App ID + `arion_pk_…` public key (SHA-256 hash + libsodium secretbox ciphertext), edit, enable/disable, key reveal/rotation, per-app module flags (7 modules), generated SVG fallback icon, icon upload, purge scopes, delete with typed package confirmation.
- SDK client API: `/sdk/connect`, `/sdk/events` (batch, per-event validation, idempotent), `/sdk/identify`, `/sdk/schemas`, `/sdk/records`, `/sdk/our-apps`, `/sdk/ads` (+impression/click caps & idempotency), `/sdk/config` (ETag/304), `/sdk/errors`.
- Analytics: dashboard overview, metrics (active users, DAU avg, MAU, new installs, sessions, avg duration, app opens, events, D1/D7/D30 retention), trends, event breakdown/focus, feature usage, version distribution, app comparison, cohorts, events log, users/sessions explorer.
- Dynamic data: schema CRUD with compatibility rules, field validator (string/integer/decimal/boolean/date/datetime/json/enum), optional index table, record explorer with validated filters/search/sort/pagination, streamed CSV/JSON export, stats, schema auto-docs.
- Internal Ads: campaign CRUD with sources/placements/caps/windows/priority/limit, effective status, idempotent impressions/clicks, performance breakdowns, Tapsell/ARION placement routing view.
- Our Apps catalog, Remote Config (typed keys, validation, history, config version, ETag), error reports, API logs, audit logs, owner notifications.
- System health (components, latency, status breakdown, recent API errors, jobs, storage, SDK versions, last backup), settings groups (general/branding/api/retention/backup/security/notifications), manual/scheduled backups (`mysqldump | gzip` + pure-PHP SQL dump fallback), retention job, backup prune/download/delete.
- AI integration doc generator per app (never contains admin secrets), docs API (`/docs`, `/docs/{slug}`), OpenAPI served at `/api/v1/openapi.yaml`.

### Frontend (Next.js App Router, static-exportable)
- 19 static routes: owner login, overview, apps list/new/detail, analytics, users & sessions, dynamic data (explorer/schemas), internal ads, our apps, remote config, API & SDK, security & logs (errors/audit/api logs/owner security), docs (markdown renderer), settings, system health.
- Bilingual EN/FA with RTL/LTR, dark/light/system theme (localStorage), command palette (Ctrl+K global search), notifications dropdown, collapsible sidebar, mobile drawers.
- Recharts visualizations, modal forms, inline API field errors, toasts, branding components.
- Served on shared hosting via static export + nginx-style `/api` proxy behavior (Apache `.htaccess` in deployment).

### Android SDK (`android-sdk/arion-sdk`, Kotlin, zero third-party runtime deps)
- `ARION.initialize(context, apiKey, ARIONConfig)`, modules: analytics events/sessions/lifecycle callbacks, `identify`, SQLite offline event queue with backoff/retry/trim, remote config cache + dot-path getters + ETag refresh, dynamic records, Our Apps with cache, internal ads with impression/click helpers, error reports, `ARIONBrandingView` (FULL/COMPACT/LOGO × AUTO/DARK/LIGHT) with exact mandatory wording.
- Sample app (`arion-sdk/sample-app`), 9 JVM unit tests, AAR + APK assemble, Maven Local publish.

### Auth domains (existing)
1. **Owner**: `arion_session` cookie + CSRF; `/api/v1/auth/*`; all non-public, non-`/sdk/*` routes.
2. **Public client**: `X-ARION-Key` (`arion_pk_…`), strictly app-scoped, `/api/v1/sdk/*` only; app identity derived from key hash only.

### Security boundaries (existing)
- Prepared statements everywhere; allow-listed sort/filter identifiers; body limits (global 2 MB, SDK 256 KB); rate limiter (client/owner/login); login lockout; uploads validated & PHP execution denied; `.env`/backend denied via `.htaccess`; IP hashed in logs; Argon2id; Sodium encryption; audit trail; retention deletion.

## 2. Existing incomplete / limitation notes
- **No ordinary user accounts, OAuth/OIDC, SSO, user portal, public landing page, achievements/points, leaderboard or central support** (this upgrade adds them).
- SMS/OTP delivery: not implemented previously (MeliPayamak adapter added in this upgrade; credentials still required on server).
- Scheduled backups and retention require the worker container or the cron endpoint (`/api/v1/cron/run?key=…`); shared-host cron must be configured in the hosting panel.
- `docs/testing.md` notes all backend/API/SDK checks were executed, including an emulator run against production.
- Owner dashboard `/` was also the landing route; unauthenticated visitors were redirected to `/login/`. No public website existed.

## 3. Existing database tables (6 migrations)
- `001_auth.sql`: `owners`, `owner_sessions`, `login_attempts`, `settings`, `notifications`, `rate_limits`.
- `002_applications.sql`: `applications`, `application_modules`, `application_versions`.
- `003_analytics.sql`: `installations`, `identity_links`, `sessions`, `events`.
- `004_dynamic_data.sql`: `record_schemas`, `dynamic_records`, `dynamic_record_indexes`.
- `005_ads.sql`: `campaigns`, `campaign_sources`, `campaign_placements`, `ad_impressions`, `ad_clicks`.
- `006_config_ops.sql`: `remote_configs`, `remote_config_history`, `sdk_connections`, `error_reports`, `api_logs`, `audit_logs`, `job_runs`, `backups` (+ `schema_migrations` created by migrator).
- Note: `identity_links` currently stores app-installation ↔ external app-user-id history only; `installations` has no link to a central ARION account.

## 4. Existing API endpoints (verified from `routes/api.php`)
- Public: `POST /auth/login`, `GET /health`, `GET /openapi.yaml`, `GET /cron/run`, `GET /apps/{id}/icon`.
- Owner groups (all require `arion_session` + CSRF on writes): `/auth/*` (me, logout, change-password, sessions, sessions/{id}, profile), `/dashboard/overview`, `/search`, `/notifications*`, `/docs*`, `/apps*` (list/store/show/update/delete/status/regenerate-key/key/modules/ai-instructions/purge), `/analytics/*`, `/events*`, `/users*`, `/sessions*`, `/schemas*`, `/records*`, `/ads/*`, `/our-apps*`, `/config*`, `/system/*`, `/security/*`, `/settings`, `/backups*`.
- SDK client (`X-ARION-Key`): `/sdk/connect`, `/sdk/events`, `/sdk/identify`, `/sdk/schemas`, `/sdk/records`, `/sdk/our-apps`, `/sdk/ads`, `/sdk/ads/impression`, `/sdk/ads/click`, `/sdk/config`, `/sdk/errors`.
- Full inventory and schemas: `docs/openapi.yaml` (verified 89 operations ↔ 89 routes before upgrade).

## 5. Existing owner dashboard structure
`/login`, `/` (overview), `/apps`, `/apps/new`, `/apps/detail`, `/analytics`, `/users`, `/dynamic-data`, `/ads`, `/our-apps`, `/remote-config`, `/api-sdk`, `/security`, `/docs`, `/settings`, `/system`; shell in `components/shell/AppShell.tsx` with `Sidebar`, `Topbar`, `CommandPalette`; UI primitives in `components/ui.tsx`; charts in `components/charts.tsx`; tokens in `src/app/globals.css` (deep navy/violet theme from original spec).

## 6. Existing SDK capabilities (verified)
`ARION` object (initialize, track, screen, identify, record, flush, reportError, apps, config, ads, status helpers); `ARIONConfig`; `ARIONBrandingView` + `ArionBranding` constants; `ArionHttp` (GET/POST JSON with X-ARION-Key); `ArionPrefs`; `EventQueue`; `ArionRuntime` (sessions, lifecycle, network callback, executor, degraded behaviour); sample app with buttons; 9 unit tests. No identity/OAuth classes exist yet.

## 7. Upgrade plan (extensions, not replacements)

### Preserve unchanged
- All 89 existing routes and their contracts; existing tables/columns; owner auth & CSRF; client key auth; analytics ingestion; dynamic data; ads; catalog; remote config; backups; SDK core modules; sample app existing buttons; branding wording.

### Additive backend changes
- Migrations `007_identity_oauth.sql`, `008_ecosystem.sql` (central users, sessions, OTP, OAuth clients/codes/tokens/keys, consents, app connections, `installations.arion_user_id`, achievements, point rules, ledger, snapshots, support tickets/messages/attachments; extend `audit_logs.actor_type` with `user`; backfill OAuth clients for existing apps; seed `identity_login_enabled` config for existing apps).
- New services: `SmsService` (MeliPayamak adapter + dev log provider), `IdentityService`, `OAuthService` (RS256 keys/JWKS, discovery, authorize/consent/token/refresh rotation/userinfo/revoke/logout), `GamificationService`, `SupportService`, `PortalService`.
- New controllers/routes: `/account/*`, `/me/*`, `/oauth/*`, `/.well-known/openid-configuration`, owner `/identity/*`, `/achievements*`, `/point-rules*`, `/points/*`, `/leaderboard/*`, `/support/*`; `/public/apps`; SDK `/sdk/identity/link`, `/sdk/identity/unlink`.
- Middleware: `user()` (ARION user session + CSRF) and `userOrBearer()` (portal session or OAuth bearer token).
- Existing changes: `connect` includes OAuth client info; event ingestion evaluates gamification rules for linked users; overview/analytics add identity/ecosystem metrics; retention/snapshots job; docs catalog/OpenAPI.

### Additive frontend changes
- ARION Design System v1.0 tokens + glass components applied across the app; pre-paint theme/lang script.
- New public landing at `/`; owner console moved under `/owner/*` (all existing pages preserved); owner login stays `/login`.
- New `/account/*` flows (register with OTP steps, login, forgot password, OAuth consent); `/portal/*` user portal (9 sections) with mobile bottom nav.
- New owner pages: `/owner/identities`, `/owner/sso`, `/owner/consents`, `/owner/gamification`, `/owner/support`; upgraded owner overview & bidirectional navigation.
- Bilingual EN/FA + RTL/LTR, dark/light/system across new surfaces.

### Additive Android SDK changes
- `ARIONIdentity` (OAuth 2.0 Authorization Code + PKCE S256 via browser + redirect intent handling, token storage/refresh/rotation/revocation, userinfo, link/unlink installation, achievements, points, support), `ArionHttp` form POST, prefs fields, sample app update with redirect intent filter, new unit tests (PKCE, URL builder, parsing); all existing APIs/modules unchanged.

### Required external inputs (not available in repo)
- MeliPayamak credentials (`MELIPAYAMAK_API_KEY` or `MELIPAYAMAK_USERNAME`/`MELIPAYAMAK_PASSWORD` + `MELIPAYAMAK_FROM`) must be supplied in production `.env`; until then OTP requests return `503 sms_not_configured` (no simulated SMS in production).
