<div align="center">

<img src="branding/exports/arion-logo-256.png" alt="ARION logo" width="140" />

# ARION 

### Powered by ARION

A private, single-owner platform **and connected account layer** for the Android applications covered by ARION.

[![Owner](https://img.shields.io/badge/owner-Amiraligrr-8b5cf6?style=flat-square)](https://github.com/amiraligrr)
[![Platform](https://img.shields.io/badge/platform-private%20ecosystem-6366f1?style=flat-square)](#ownership-model)
[![Backend](https://img.shields.io/badge/backend-PHP%208.3%2B%20%C2%B7%20MariaDB-38bdf8?style=flat-square)](#architecture)
[![Identity](https://img.shields.io/badge/identity-OAuth%202.0%20%2B%20OIDC%20PKCE-a855f7?style=flat-square)](#identity--login-with-arion)
[![Dashboard](https://img.shields.io/badge/dashboard-Next.js%20%C2%B7%20Design%20System%20v1.2-a855f7?style=flat-square)](#architecture)
[![SDK](https://img.shields.io/badge/SDK-Kotlin%20%C2%B7%20Android-34d399?style=flat-square)](#android-sdk)

</div>

---

## What is ARION?
https://arion.amiraligrr.ir
ARION is the shared account, progress and support layer for the applications covered by it. Only Android applications owned and built by Amiraligrr are covered — ARION is not a public developer platform, store or marketplace. The owner registers an application once inside ARION and the platform provisions everything the application needs:

- **Unique App ID** (`app_…`) and package identity
- **Public client API key** safe to embed in the Android APK
- **Per-application configuration** with safe defaults and versioning
- **Enabled infrastructure modules** that can be toggled per app
- **Analytics and event collection** with offline delivery and idempotent ingestion
- **Dynamic data engine** — schema-validated structured records without new tables per app
- **Users & sessions explorer** using anonymous, privacy-conscious installation identities
- **Internal ads network** — private cross-promotion campaigns for the owner's own apps
- **Our Apps catalog** — the official directory of the owner's applications
- **Remote configuration** — feature flags, maintenance mode, settings and branding without new APKs
- **Central ARION user accounts** — phone + OTP registration via MeliPayamak (end-user accounts, never owner accounts)
- **Login with ARION** — OAuth 2.0 / OpenID Connect Authorization Code + PKCE S256 for Android apps
- **ARION User Portal** — connected apps, activity, achievements, points, opt-in leaderboard, support and security
- **Achievements & points** — evaluated server-side from ingested events (client point values are never trusted)
- **Central Support** — tickets, threaded messages and validated attachments shared by the portal, SDK and owner console
- **Official Android SDK** in Kotlin with Java interop, including `ARIONIdentity`
- **AI-first documentation** and per-application generated integration instructions

> **ARION is not a SaaS platform.** It has exactly one owner: **Amiraligrr**. There is no public owner signup, no external developer accounts, no customer tenants, no subscription plans, no billing and no third-party marketplace. Central ARION accounts are end-user accounts for people using the owner's applications — they can never access the owner console or admin APIs.

---

## Ownership model & authentication domains

| Principle | Implementation |
| --- | --- |
| One platform owner | A single owner account row; `POST /api/v1/auth/login` is the only way into the console |
| No public owner signup | There is no owner registration endpoint, no invite flow, no onboarding for third parties |
| No billing / plans / tenants | No subscription, payment or tenant code exists anywhere in the codebase |
| All apps belong to the owner | Applications are clients of the infrastructure, never tenants or customers |
| **Three separate auth domains** | 1) **Owner**: `arion_session` HttpOnly cookie + CSRF<br>2) **App client**: `X-ARION-Key` public key, strictly app-scoped under `/sdk/*`<br>3) **ARION end-user**: `arion_user_session` HttpOnly cookie + CSRF, or an OAuth access token bearer |
| Domains never share privilege | User endpoints (`/account/*`, `/me/*`, `/oauth/consent`) never accept the owner session; owner endpoints never accept user sessions or OAuth tokens; client keys never grant account access |
| Secrets never in APKs | Admin credentials, the owner password, OTP credentials and server secrets never appear in generated instructions, SDK code or public config |
| Public clients only | Android apps are OAuth public clients with PKCE S256 — **no OAuth client secret exists in APKs** |

Owner credentials are provisioned once through environment variables / the CLI (`bin/console install`) and stored as an **Argon2id** hash. No credentials, database names, server addresses or personal information are stored in this repository.

---

## Platform branding

Every connected Android application must display the official attribution. This wording is exact and mandatory — it must not be translated, shortened or replaced:

```text
Powered by ARION
```

- **Full branding component** (`ARIONBrandingView` — variant `FULL`): logo + `Powered by ARION`. Required in the application's About / information screen.
- **Compact component** (`COMPACT`): compact `Powered by ARION` attribution, ideal for an opt-in main-screen footer.
- **Logo-only component** (`LOGO`): ARION mark only.
- **Dark / light variants** (`theme = auto | dark | light`).
- The same exact wording is used in the public landing page, user portal, owner console and generated integration docs.
- Presentation is configurable per application through Remote Config (`branding` key) and never forced as a large banner on every screen.

See [`branding/BRANDING.md`](branding/BRANDING.md) for the complete visual identity, palette and asset list.

---

## Architecture

```
┌──────────────────────────────┐   ┌───────────────────────────────┐   ┌──────────────────────────────┐
│  Android applications        │   │  Public website (Next.js)     │   │  Owner Console (/owner/*)    │
│  Kotlin / Java + ARION SDK   │   │  Landing · App catalog        │   │  Overview · Apps · Identity  │
│  core · analytics · records  │   │  /account/register|login      │   │  SSO · Consents · Gamification│
│  our apps · ads · config     │   │  /account/forgot-password     │   │  Support · Analytics · Docs  │
│  branding · ARIONIdentity    │   │  /account/consent             │   │  Settings · System · Security│
└──────────────┬───────────────┘   │  /portal/* (9 sections)       │   └───────────────┬──────────────┘
               │                   └───────────────┬───────────────┘                   │
               │ X-ARION-Key                        │ arion_user_session + CSRF        │ arion_session + CSRF
               │ + OAuth bearer (user-scoped)       │                                  │
               ▼                                    ▼                                  ▼
┌────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                              ARION REST API  /api/v1/*                                              │
│  PHP 8.3+ · zero external runtime dependencies · PSR-4 modular architecture                        │
│                                                                                                    │
│  App client API              ARION end-user & OAuth APIs                Owner APIs                  │
│  /sdk/connect                /account/* (lookup, otp, register, login)  /auth/* /apps/*             │
│  /sdk/events /identify       /oauth/authorize /consent /token /userinfo  /dashboard/overview        │
│  /sdk/records /schemas       /oauth/jwks /revoke /logout                /identity/* /sso clients    │
│  /sdk/config /our-apps       /.well-known/openid-configuration          /identity/consents          │
│  /sdk/ads/* /errors          /me/profile /apps /activity                /achievements* /point-rules* │
│  /sdk/identity/link|unlink   /me/achievements /points /leaderboard      /points/* /leaderboard/*    │
│                              /me/support/tickets (+ attachments)        /support/tickets*           │
│  Public: /public/apps · /users/{id}/avatar · /health · /openapi.yaml · /cron/run?key=…              │
└──────────────────────────────────────────────┬─────────────────────────────────────────────────────┘
                                               │ PDO (prepared statements only)
                                               ▼
┌────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                    MariaDB 10.3+ / MySQL 8+ centralized database                                   │
│  Logical app_id isolation · JSON records + validated index table · RSA signing keys                │
│  Versioned SQL migrations (001…008) · indexes designed for date-based analytics                    │
└────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### Technology stack

| Layer | Technology |
| --- | --- |
| Public site, portal & owner console | Next.js (App Router) · React · TypeScript · Tailwind CSS v4 · Recharts · Lucide icons · react-markdown |
| Design system | **Hybrid v1.2** — owner/admin console keeps classic ARION v1.0 deep-navy/violet glass styling; public landing, account pages and user portal use a new aurora-glass Gen-Z skin (floating glass surfaces, gradient buttons, vibrant pills, light/dark themes, EN/FA RTL/LTR, pre-paint theme/language script) |
| Delivery | Server mode for local development; **static export** (`out/`) for PHP + SQL shared hosting — talks to the API on the same origin |
| Backend | PHP 8.3+ (tested on PHP 8.3 and 8.5) · modular MVC-style architecture · no framework or Composer runtime dependency needed |
| Database | MariaDB 10.3+ / MySQL 8+ (tested on MariaDB 10.3.39 and MariaDB 10.11) · PDO with native prepared statements |
| Identity | OAuth 2.0 Authorization Code + PKCE S256 · OpenID Connect discovery + JWKS · RS256 ID tokens · pairwise subjects · rotating refresh tokens |
| SMS | MeliPayamak adapter for OTP; a development-only `log` provider is allowed **only** when `ARION_ENV != production` |
| Android SDK | Kotlin · Gradle · zero third-party runtime dependencies (uses `HttpURLConnection`, `org.json`, SQLite, SharedPreferences, Custom Tabs/browser `Intent`) |
| Documentation | OpenAPI 3 YAML · Markdown guides · `docs/AI_IMPLEMENTATION.md` · generated per-application AI instructions |
| Local development | Docker Compose (MariaDB + PHP/Apache + worker) · environment variables · migrations |
| Shared hosting | PHP-only deployment layout with `.htaccess` protections, static site, optional cron endpoint |

---

## Repository layout

```text
arion/
├── README.md                  ← you are here
├── LICENSE                    ← proprietary, owner-only
├── .env.example               ← every environment variable (no real secrets)
├── docker-compose.yml         ← local MariaDB + backend + worker + static preview
├── docker/php/                ← backend container image + entrypoint
├── backend/
│   ├── public/                ← web root (front controller, .htaccess, uploads)
│   ├── routes/api.php         ← single source of truth for every API route
│   ├── src/
│   │   ├── Core/              ← Router, Request, Response, Database, Validator, Crypto, RateLimiter, Migrator, Settings…
│   │   ├── Http/              ← base controller
│   │   ├── Controllers/       ← Auth, App, Analytics, Schema, Record, Ads, Catalog, Config, Sdk, Dashboard,
│   │   │                        Account, OAuth, Me, IdentityAdmin, GamificationAdmin, SupportAdmin, Health…
│   │   └── Services/          ← AppService, AnalyticsService, IngestService, SchemaService, RecordService,
│   │                            AdService, CatalogService, RemoteConfigService, HealthService, BackupService,
│   │                            JobService, IntegrationDocService, AuditService, NotificationService, DocsService,
│   │                            IdentityService, OAuthService, SmsService, GamificationService, SupportService, PortalService
│   ├── database/migrations/   ← versioned SQL migrations (001…008)
│   ├── bin/console            ← CLI: migrate, install, owner:*, jobs:*, backup:create, routes
│   └── .htaccess              ← denies web access to source/config/storage
├── frontend/                  ← Next.js public site + user portal + owner console (static-export compatible)
│   └── src/app/               ← / (landing) · /login · /account/* · /portal/* · /owner/*
├── android-sdk/               ← Kotlin SDK library + sample application
├── branding/                  ← official logo, banner, dashboard reference, exports, BRANDING.md
├── docs/                      ← OpenAPI + AI-first documentation set
├── tests/                     ← smoke/security suite + identity/OAuth/gamification/support e2e suite
└── scripts/                   ← deployment, backup/restore and test helpers
```

---

## Feature modules

### 1. Applications
Register an Android app once with name, package name, description, category, icon, current version, Myket URL, Bazaar URL and optional website. ARION automatically provisions:

- unique App ID (`app_` + 12 hex chars)
- 144-bit public client key (`arion_pk_…`) stored only as a SHA-256 lookup hash plus a Sodium-encrypted copy (revealable by the owner, never by clients)
- an OAuth client (`arion_app_<app_id>`) with default redirect URI `arion-<packageName>://oauth/callback` and default scopes `openid profile profile:city phone`
- default Remote Config (maintenance mode, branding, feature flags, `identity_login_enabled`, ad placement routing, refresh interval…)
- all infrastructure modules, enabled by default and individually toggleable
- AI integration instructions generated from the real application configuration

Actions: edit, enable/disable, regenerate public key (with explicit warning; old keys stop working immediately), reveal key, configure modules, view analytics, open records, purge selected data, delete application.

### 2. Analytics & event collection
- Standard events: `app_open`, `app_close`, `session_start`, `session_end`, `screen_view`, `button_click`, `ad_view`, `ad_click`, `purchase`, `feature_used` — plus any custom `lower_snake_case` event name.
- Batch ingestion (up to the configured limit, default 100 events per request) with **per-event idempotency** via `(application_id, event_uid)`. Retries never double-count.
- Accurate aggregations: distinct installations for active users, unique session ids for sessions, unique installation records for new installations, distinct calendar days for active days, idempotent impressions/clicks.
- Metrics: DAU average, MAU (rolling 30 days), active users, **authenticated vs anonymous users**, new installations, sessions, average session duration, app opens, event counts, D1/D7/D30 calendar-day retention, event breakdown, feature usage, version distribution, daily trends, application comparison, cohort table.
- Filters: application, date range (max 366 days), event type (event focus), app version.
- Anonymous installation analytics remain fully functional without any ARION account; linked accounts add identity metrics only.

Exact metric definitions live in [`docs/metrics-definitions.md`](docs/metrics-definitions.md).

### 3. Users & sessions
- Anonymous installation identity generated by the SDK (UUID), privacy-conscious and app-scoped.
- Optional `ARION.identify(userId)` links the application's own authenticated user identifier to the installation; a client-supplied user id is **attribution only, never proof of authentication**.
- Optional central ARION account link via `installations.arion_user_id` (set only by authenticated SDK identity link or OAuth login).
- Users are **isolated per application** — app-scoped external ids and legacy profiles are never shared across applications.
- Explorer shows installation id, linked external user id, ARION account link, first/last seen, session count, active days, total events, app version, identity link history, recent events, session history and session event timelines with pagination, search, filtering and sorting.

### 4. Dynamic Data Engine
A centralized schema-validated record engine — no new database table per application.

- **Supported field types**: `string`, `integer`, `decimal`, `boolean`, `date`, `datetime`, `json`, `enum`.
- **Field options**: required, default, `max_length` / `min_length` (string), `min` / `max` (numeric), `enum` values, optional indexing (up to 10 indexed scalar fields per schema), description.
- **Schema builder** in the dashboard with automatic API documentation per schema.
- **Compatibility rules**: while records exist, fields cannot be removed or retyped and new fields must be optional or have a default. Schema version increments.
- **Validation engine** rejects unknown fields, enforces types/ranges/formats and applies defaults server-side.
- **Record Explorer**: list, full-text search, field filters (index-backed for indexed fields, JSON comparison otherwise), sorting, pagination, detail view, edit, delete, manual create, statistics and CSV/JSON export (streamed, formula-injection safe, up to 50,000 rows).
- **Retention** per schema or platform default, applied by the retention job.

### 5. Internal Ads Network
Private cross-promotion for the owner's own applications — completely separate from Tapsell.

- Campaigns: name, title, description, image, destination (own application or `https` URL), source applications, placements, daily cap per user, session cap, start/end dates, priority, active toggle, total impression limit.
- Client eligibility respects: app targeting, placement, active window, priority, total limit, per-user daily cap and per-session cap.
- Idempotent impression and click tracking (`impression_uid`, `click_uid`), CTR, reach, daily series, per-placement and per-campaign performance.
- **Tapsell separation**: placement routing is stored in Remote Config (`ad_placements`, e.g. `home_banner → tapsell`, `home_native → arion`). Tapsell banners, rewarded videos and reward verification remain owned by the official Tapsell SDK. ARION never fakes a rewarded video or reward confirmation. If ARION ads are unavailable, the host app continues normally.

### 6. Our Apps & public catalog
The official catalog of all applications covered by ARION: name, description, icon, category, version, release status (`released`, `beta`, `coming_soon`, `hidden`), catalog visibility, sort order, Myket/Bazaar/website links. Managed from **Our Apps** and served to SDK clients via `GET /api/v1/sdk/our-apps` (only active, listed, non-hidden apps). The public landing page uses `GET /api/v1/public/apps` (no authentication, published apps only).

### 7. Remote Configuration
Feature flags, maintenance mode, messages, branding presentation, ad placement routing, identity login toggle, numeric/text/JSON values — versioned, validated, with full change history (who/when/previous → new). Each change increments the application's `config_version`; SDK responses carry an `ETag` (`If-None-Match` → `304`). SDKs cache the last valid configuration and fall back to safe defaults when offline.

### 8. Identity & Login with ARION
The new central ecosystem layer with three strict boundaries described above.

- **Central ARION accounts** (`arion_users`): unique phone number in E.164 format, unique lowercase username, first/last name, display name, avatar, city, required gender (`female` or `male`), Argon2id password hash, status (`active`, `suspended`, `pending_deletion`), privacy preferences, points balance.
- **Phone verification / OTP**: `POST /account/lookup`, `/account/otp/request`, `/account/otp/verify` with hashed 6-digit codes, expiry, resend cooldown, per-phone/per-IP hourly limits, max attempts and single-use verification tokens. Registration (`POST /account/register`) and password reset (`POST /account/password/reset`) require a valid verification token.
- **SMS adapter**: MeliPayamak (`MELIPAYAMAK_API_KEY` console API or `MELIPAYAMAK_USERNAME`/`MELIPAYAMAK_PASSWORD` + `MELIPAYAMAK_FROM`). When credentials are missing, production OTP requests return `503 sms_not_configured` — production **never simulates SMS**. `SMS_DRIVER` is accepted as an alias when `ARION_SMS_PROVIDER` is unset. A development/test-only `log` provider is rejected when `ARION_ENV=production`. In the production deployment, MeliPayamak credentials are stored only in the server `.env` (`provider=melipayamak`, `configured=true`); production never simulates SMS.
- **User sessions**: `arion_user_session` HttpOnly cookie, hashed session tokens, per-session CSRF token, session list/revoke, password change (revokes other sessions), password reset (revokes all sessions and OAuth tokens).
- **OAuth 2.0 / OpenID Connect provider** under `/api/v1/oauth/*` and discovery at `/.well-known/openid-configuration` (also rewritten at the site root):
  - Authorization Code + **PKCE S256 only** (implicit/plain rejected)
  - public Android clients (no client secret), exact redirect URI matching, exact scope validation (`openid`, `profile`, `profile:city`, `phone`), fixed bearer audience
  - consent records (`user_consents`); denying/revoking or disconnecting from the portal invalidates codes, refresh tokens and access tokens immediately
  - RS256-signed `id_token` with rotating signing keys (`kid`, public JWKS, retired keys kept for verification); owner can rotate keys
  - **pairwise per-client `sub`** derived with HMAC of the user's opaque id + client id — the same user has a different subject in every app
  - rotating refresh tokens with **reuse detection**: replaying an old refresh token revokes the entire token family and active access tokens
  - token revocation endpoint, OIDC logout with registered post-logout redirect, userinfo endpoint
- **Owner identity console**: `/owner/identities`, `/owner/sso`, `/owner/consents` with account search/status/session/token controls, safe deletion with typed username confirmation, OAuth client scope/redirect editing, consent revocation, signing-key rotation and identity auth event audit trail.

- **On-screen verification mode (owner toggle)**: `/owner/identities` can switch `identity.otp_delivery_mode` between `sms` (default) and `onscreen`. In `onscreen` mode registration OTPs are generated/stored and auto-filled on the registration page without calling SMS, password recovery is disabled (`403 password_reset_disabled`), and active codes are visible to the owner via `/api/v1/identity/otp-preview` and the identities page. In development with the `log` SMS provider, `debug_code` is auto-filled on registration and password-recovery forms when `identity.otp_debug_autofill` is on (owner toggle in the same panel, default on); non-production stacks with no configured SMS provider fall back to on-screen mode automatically, while production always requires the explicit owner toggle. Free-text MeliPayamak messages append the required `لغو11` opt-out suffix.

### 9. Gamification — achievements, points & leaderboard
- **Server-side rule evaluation only**: points and achievements are awarded after fresh events are ingested for an installation linked to an ARION account. Client-supplied points, balances or achievement flags are never accepted.
- **Achievements** (`achievements`, `user_achievements`) — global or per-app; rule shape `{event, property?, operator?, value?, count?}` with operators `>=`, `>`, `<=`, `<`, `==`, `!=`, `contains`; unique `(user_id, achievement_id)`, one-time unlock, optional bonus points.
- **Point rules** (`point_rules`, `points_ledger`) — per event with optional property conditions and daily limit; idempotent ledger key prevents double-awarding duplicate events; positive/negative sums tracked.
- **Ledger & manual adjustments** — every point change is a ledger row with source type (`rule`, `achievement`, `manual`, …); owner can inspect and adjust with a reason.
- **Leaderboards** — global, weekly, monthly; optional per-app filter; snapshots stored by job/manual trigger. **Opt-in only**: users appear only when `privacy.leaderboard_opt_in` is true; opting out hides them immediately; phone numbers are never exposed.
- **User portal surfaces** — achievements progress, points balance/history and leaderboard with private-by-default profile visibility.

### 10. Central Support
- Shared ticket system (`support_tickets`, `support_messages`, `support_attachments`) usable from the user portal, connected Android apps via OAuth bearer tokens, and the owner console.
- Ticket numbers (`TK-…`), priority (`low`, `normal`, `high`, `urgent`), statuses (`open`, `answered`, `pending`, `resolved`, `closed`), threaded replies, application association (inferred from OAuth token on SDK tickets).
- Attachments are stored under `ARION_SUPPORT_PATH` (outside the public web root), validated by real MIME (`finfo`), size ≤ 2 MB, allowed PNG/JPEG/WebP/PDF/text, image dimension checks, randomized filenames, randomized/private download endpoints with owner/user authorization checks; closed tickets reject new user replies.
- Owner notifications for new tickets, priority/status updates, owner reply workflow and status counts; user portal creates and follows tickets with attachment previews/downloads.

### 11. Error reports
SDK error reports with idempotent `error_uid`, stack trace, context JSON and application/SDK versions. Dashboard lists them with filters; statuses `open`, `resolved`, `ignored`; throttled owner notifications.

### 12. System monitoring, security & logs
- **System health** page with human-friendly statuses: Operational / Warning / Error / Unavailable across backend, database, API, event ingestion, SDK connections, storage, queue and background jobs — technical metrics behind expandable details.
- API request logs (method, path, status, latency, actor, error code, request id), audit logs for every administrative/security action (including user/identity/OAuth/support actions via `audit_logs.actor_type`), error reports.
- **Backups**: `mysqldump | gzip` to a protected directory, manual creation + download + delete + retention pruning, optional daily schedule via worker/cron. Every backup is recorded in the database and audited.
- **Background jobs**: retention cleanup (events, sessions, records, errors, logs, ads stats, phone verifications, expired OAuth codes/tokens, login attempts, expired account deletions), scheduled backups, leaderboard snapshots, status tracking in `job_runs`.

---

## Security model

| Control | Implementation |
| --- | --- |
| Owner password hashing | `password_hash(..., PASSWORD_ARGON2ID)` with automatic rehash |
| End-user password hashing | `password_hash(..., PASSWORD_ARGON2ID)` with configurable minimum password policy |
| Login throttling | Progressive lockout per username/phone + IP hash within a window; IP rate limits on login/OTP endpoints |
| Owner sessions | 256-bit random token, only SHA-256 stored; `HttpOnly`, `SameSite=Lax`, `Secure` configurable; expiry; revocation; session list |
| ARION user sessions | Separate `arion_user_session` cookie, only SHA-256 stored, own CSRF token, session list/revoke, name/domain isolated from owner cookie semantics |
| CSRF | Every state-changing owner request and user request requires `X-CSRF-Token` matching the session's own token (constant-time comparison); frontend selects the correct token by domain-path and never reuses owner CSRF for user APIs |
| OTP security | Codes stored as keyed hashes, never plaintext; expiry, resend cooldown, hourly phone/IP limits, max attempts, single-use verification token consumed atomically in registration/reset |
| OAuth / OIDC | Authorization Code + PKCE S256 only; exact redirect URI / scope / audience validation; state + nonce; single-use hashed codes; short-lived access tokens; rotating refresh tokens with reuse detection revoking the token family; RS256 ID tokens signed with rotating keys; pairwise subjects; consent revocation invalidates access immediately |
| Client credentials | Public key hashed (SHA-256) for lookup; encrypted at rest (libsodium secretbox); regenerable; no admin privilege |
| Authorization boundaries | Owner routes require owner session; `/sdk/*` routes derive the application exclusively from the key; `/me/*` accepts only user session or OAuth bearer bound to the same application; client-supplied `app_id` is never trusted; token audience mismatch is rejected |
| App isolation | Every query is scoped by the authenticated application or owner-selected app id; cross-app schema/record/config/token access is rejected; pairwise OAuth subjects prevent cross-app user correlation |
| SQL injection | 100% PDO prepared statements; sort/filter identifiers use strict allow-lists; no arbitrary SQL endpoint; migrations MariaDB 10.3 compatible |
| Input validation | Central validator + per-domain validation + dynamic record validation engine; unknown fields rejected; OAuth client redirect URIs restricted to safe schemes |
| XSS | JSON API, no HTML rendering of user content; security headers; generated SVG icons/avatars escape all user text; no SVG uploads accepted |
| Uploads | PNG/JPEG/WebP for images (verified via `finfo` + `getimagesize`, size limits, randomized names, PHP execution disabled in uploads directory); support attachments (PNG/JPEG/WebP/PDF/text ≤ 2 MB) stored outside the web root with private download endpoints |
| Rate limiting | MySQL fixed-window limiter shared across workers — per client app+IP, per owner session+IP, per user session+IP, per IP on sensitive endpoints, login attempt tracking, OTP limits |
| Payload limits | Global body limit (default 2 MB); SDK body limit (default 256 KB, configurable); event batch limit; properties ≤ 8 KB; JSON record fields ≤ 16 KB; attachment ≤ 2 MB |
| Encryption | libsodium secretbox for stored public keys and OIDC private signing keys; HMAC-SHA256 for IP hashing and pairwise OAuth subjects/OTP hashes |
| Audit trail | Owner, application, user and system actions recorded in `audit_logs` with metadata and IP hash |
| Safe errors | Uniform JSON error envelope with codes, no stack traces or SQL details; request id for correlation |
| Data minimization | Anonymous installation ids remain default; optional app-scoped external id; central accounts collect only phone/name/username/city/gender/avatar; leaderboard opt-in only; phone numbers never exposed publicly |
| Account deletion | User self-service deletion request with grace period, automatic purge job after grace, and owner permanent delete requiring typed username confirmation; removes sessions, tokens, connections, achievements, points and support data/attachments |
| Secrets | `.env` files, `passes.txt` and `android-sdk/local.properties` are git-ignored; `.env.example` contains placeholders only; backend directory denied by Apache; deploy script reads credentials at runtime only |

---

## API overview

Base path: **`/api/v1`** — JSON request/response. Full contract: [`docs/openapi.yaml`](docs/openapi.yaml) (also served at `GET /api/v1/openapi.yaml`).

Success envelope: `{"data": ...}` (with `meta` for paginated lists).
Error envelope: `{"error": {"code": "...", "message": "...", "details": {...}}}` plus `X-Request-Id`.

### Public client API (`X-ARION-Key: arion_pk_…`)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/sdk/connect` | Initialize SDK, report versions/modules, receive enabled modules + config version + OAuth client info |
| POST | `/sdk/events` | Batch analytics events (idempotent; evaluates gamification rules for linked accounts) |
| POST | `/sdk/identify` | Link app-scoped external user id to an installation |
| POST | `/sdk/identity/link` | Link installation to an ARION account using an app-bound OAuth access token |
| POST | `/sdk/identity/unlink` | Unlink installation on SDK logout (consent remains until portal disconnect) |
| GET | `/sdk/schemas` | List published record schemas |
| POST | `/sdk/records` | Submit a schema-validated dynamic record |
| GET | `/sdk/our-apps` | Official catalog of the owner's applications |
| GET | `/sdk/ads` | Eligible internal campaigns for a placement |
| POST | `/sdk/ads/impression` | Idempotent impression tracking |
| POST | `/sdk/ads/click` | Idempotent click tracking |
| GET | `/sdk/config` | Remote configuration (versioned, ETag) |
| POST | `/sdk/errors` | Report a handled exception (idempotent) |

### ARION account, OAuth & user portal APIs

| Group | Endpoints |
| --- | --- |
| Account public | `POST /account/lookup`, `POST /account/otp/request`, `POST /account/otp/verify`, `POST /account/register`, `POST /account/login`, `POST /account/password/reset` |
| Account session (`arion_user_session` + CSRF) | `GET /account/me`, `POST /account/logout`, `POST /account/change-password`, `GET /account/sessions`, `DELETE /account/sessions/{id}`, `PUT /account/profile`, `PUT /account/privacy`, `POST /account/delete-request`, `GET /account/overview`, `GET /account/apps`, `POST /account/apps/{app_id}/disconnect` |
| OAuth 2.0 / OIDC | `GET /.well-known/openid-configuration`, `GET /oauth/jwks`, `GET /oauth/authorize`, `GET /oauth/consent-info`, `POST /oauth/consent`, `POST /oauth/token`, `GET /oauth/userinfo`, `POST /oauth/revoke`, `GET /oauth/logout` |
| User portal / SDK bearer (session cookie or `Authorization: Bearer ar_at_…`) | `GET /me/profile`, `GET /me/apps`, `GET /me/activity`, `GET /me/achievements`, `GET /me/points`, `GET /me/leaderboard`, `GET/POST /me/support/tickets`, `GET /me/support/tickets/{id}`, `POST /me/support/tickets/{id}/messages`, `GET /me/support/attachments/{id}` |
| Public | `GET /public/apps`, `GET /users/{id}/avatar`, `GET /apps/{id}/icon`, `GET /health`, `GET /openapi.yaml`, `GET /cron/run?key=…` |

### Owner API (`arion_session` cookie + `X-CSRF-Token` on writes)

| Group | Endpoints |
| --- | --- |
| Auth | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `POST /auth/change-password`, `GET /auth/sessions`, `DELETE /auth/sessions/{id}`, `PUT /auth/profile` |
| Dashboard | `GET /dashboard/overview`, `GET /search`, `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all` |
| Applications | `GET/POST /apps`, `GET/PATCH/DELETE /apps/{id}`, `POST /apps/{id}/status`, `POST /apps/{id}/regenerate-key`, `GET /apps/{id}/key`, `GET/PUT /apps/{id}/modules`, `GET /apps/{id}/ai-instructions`, `POST /apps/{id}/purge` |
| Identity | `GET /identity/overview`, `GET /identity/accounts`, `GET/PATCH/DELETE /identity/accounts/{id}`, `POST /identity/accounts/{id}/revoke-sessions`, `POST /identity/accounts/{id}/revoke-tokens`, `GET /identity/clients`, `PUT /identity/clients/{app_id}`, `GET /identity/consents`, `DELETE /identity/consents/{id}`, `GET /identity/auth-events`, `GET /identity/keys`, `POST /identity/keys/rotate` |
| Gamification | `GET/POST /achievements`, `GET/PATCH/DELETE /achievements/{id}`, `GET/POST /point-rules`, `PATCH/DELETE /point-rules/{id}`, `GET /points/ledger`, `POST /points/adjust`, `GET /leaderboard`, `GET/POST /leaderboard/snapshots` |
| Support | `GET /support/tickets`, `GET /support/tickets/{id}`, `POST /support/tickets/{id}/messages`, `PATCH /support/tickets/{id}`, `GET /support/attachments/{id}` |
| Analytics | `GET /analytics/overview`, `GET /analytics/versions`, `GET /events`, `GET /events/{id}`, `GET /users`, `GET /users/{id}`, `GET /sessions`, `GET /sessions/{id}` |
| Dynamic data | `GET/POST /schemas`, `GET/PUT/DELETE /schemas/{id}`, `GET /schemas/{id}/docs`, `GET /schemas/{id}/stats`, `GET/POST /records`, `GET /records/export`, `GET /records/stats`, `GET/PATCH/DELETE /records/{id}` |
| Internal Ads | `GET/POST /ads/campaigns`, `GET/PATCH/DELETE /ads/campaigns/{id}`, `POST /ads/campaigns/{id}/toggle`, `GET /ads/performance`, `GET /ads/placements` |
| Our Apps | `GET /our-apps`, `PUT /our-apps/order`, `PATCH /our-apps/{id}` |
| Remote Config | `GET /config`, `GET /config/{app_id}/history`, `PUT /config/{app_id}/{key}`, `DELETE /config/{app_id}/{key}` |
| System & security | `GET /system/health`, `GET /system/api-logs`, `GET /security/audit-logs`, `GET /security/errors`, `PATCH /security/errors/{id}`, `GET/PUT /settings` (incl. `identity` and `gamification` groups), `GET/POST /backups`, `GET /backups/{id}/download`, `DELETE /backups/{id}`, `GET /docs`, `GET /docs/{slug}` |

Error codes are documented in [`docs/error-codes.md`](docs/error-codes.md).

---

## Database design

Centralized MariaDB/MySQL database with logical isolation by `application_id`. Migrations run sequentially from `backend/database/migrations/` and are tracked in `schema_migrations`. All migrations are compatible with **MariaDB 10.3** (JSON stored as `LONGTEXT`, `INSERT IGNORE`, no MySQL 8-only syntax).

| Domain | Tables |
| --- | --- |
| Owner & platform | `owners`, `owner_sessions`, `login_attempts`, `settings`, `notifications`, `rate_limits`, `schema_migrations` |
| Applications | `applications`, `application_modules`, `application_versions` |
| Analytics | `installations` (including `arion_user_id`), `identity_links`, `sessions`, `events` |
| Dynamic data | `record_schemas`, `dynamic_records`, `dynamic_record_indexes` |
| Internal ads | `campaigns`, `campaign_sources`, `campaign_placements`, `ad_impressions`, `ad_clicks` |
| Remote config | `remote_configs`, `remote_config_history` |
| Operations | `sdk_connections`, `error_reports`, `api_logs`, `audit_logs`, `job_runs`, `backups` |
| Identity & OAuth | `arion_users`, `arion_user_sessions`, `phone_verifications`, `oauth_clients`, `oauth_authorization_codes`, `oauth_access_tokens`, `oauth_refresh_tokens`, `oauth_signing_keys`, `user_consents`, `user_app_connections` |
| Ecosystem | `achievements`, `point_rules`, `user_achievements`, `points_ledger`, `leaderboard_snapshots`, `support_tickets`, `support_messages`, `support_attachments` |

Key design points:

- Surrogate numeric ids internally; public opaque ids (`app_id`, `usr_…`) at API boundaries.
- Unique constraints enforce idempotency: `(application_id, event_uid)`, `(application_id, session_uid)`, `(application_id, impression_uid)`, `(application_id, click_uid)`, `(application_id, error_uid)`, `(application_id, installation_uid)`, `(application_id, config_key)`, `(application_id, schema name)`, points idempotency keys, `(user_id, achievement_id)`, consent pairs.
- Only hashes are stored for session tokens, OTP codes, verification tokens, authorization codes, access tokens and refresh tokens.
- Date-range analytics indexes: `events(application_id, occurred_at)`, `events(application_id, name, occurred_at)`, `events(occurred_at)`, `sessions(application_id, started_at)`, `installations(application_id, first_seen_at)`, `ad_impressions(campaign_id, shown_at)`.
- Dynamic records: JSON payload plus a normalized `dynamic_record_indexes` table (`string_value`, `number_value`, `bool_value`, `date_value`) so optional indexed fields get real B-tree indexes without dynamic DDL.
- Foreign keys cascade on app/user deletion where appropriate; installation links use `SET NULL` where event history should survive; `installations.arion_user_id` links central accounts without removing anonymous analytics.
- Migrations `007_identity_oauth.sql` and `008_ecosystem.sql` are additive and backfill OAuth clients + default `identity_login_enabled` for existing apps.
- Full ER overview and indexing rationale: [`docs/database.md`](docs/database.md).

---

## Android SDK

Official Kotlin SDK living in [`android-sdk/`](android-sdk/). Designed for AI coding agents: one dependency, one `initialize` call, safe no-op behaviour when ARION is unreachable, and **zero third-party runtime dependencies** (minSdk 24).

```kotlin
class MyApp : Application() {
    override fun onCreate() {
        super.onCreate()
        ARION.initialize(
            context = this,
            apiKey = "arion_pk_…",            // public client key only
            config = ARIONConfig(baseUrl = "https://your-arion-host/api/v1", debugLogging = BuildConfig.DEBUG),
        )
    }
}

ARION.track("screen_view", mapOf("screen" to "home"))
ARION.track("purchase", mapOf("sku" to "pro", "value" to 49000))
ARION.identify("user-12345")
ARION.record("wheel_spin", mapOf("user_id" to "user-12345", "wheel_id" to 7, "reward" to "gem"))
ARION.apps.getAll { result -> /* Result<List<ArionApp>> */ }
ARION.config.getBool("maintenance_mode", false)
ARION.ads.load("home_native") { result -> /* Result<List<ArionAd>> */ }
ARION.reportError(throwable, mapOf("screen" to "checkout"))
```

### Login with ARION in Android

```kotlin
// Redirect intent filter (default scheme: arion-<packageName>://oauth/callback)
// <activity android:launchMode="singleTask" ...>
//   <intent-filter>
//     <action android:name="android.intent.action.VIEW" />
//     <category android:name="android.intent.category.DEFAULT" />
//     <category android:name="android.intent.category.BROWSABLE" />
//     <data android:scheme="arion-com.example.app" android:host="oauth" android:path="/callback" />
//   </intent-filter>
// </activity>

ARIONIdentity.login(activity, object : ArionCallback<ArionUser>() {
    override fun onSuccess(user: ArionUser) { /* signed in + installation linked */ }
    override fun onError(error: ArionException) { /* cancelled or unreachable — app keeps working */ }
})

// In Activity.onCreate() and onNewIntent():
ARIONIdentity.handleRedirect(intent)

if (ARIONIdentity.isSignedIn()) {
    val user = ARIONIdentity.currentUser()
}
ARIONIdentity.getAchievements { result -> /* Result<List<ArionAchievement>> */ }
ARIONIdentity.getPoints { result -> /* Result<ArionPointsSummary> */ }
ARIONIdentity.submitSupportTicket("Subject", "Description", "normal") { result -> /* ... */ }
ARIONIdentity.logout { /* unlinks installation and revokes tokens */ }
```

`ARIONIdentity` performs the full browser-based OAuth 2.0 Authorization Code + PKCE S256 flow: it fetches the public client id/redirect URIs from `/sdk/connect`, opens the system browser, validates `state`, exchanges the code, stores access + rotating refresh tokens in private SharedPreferences, links the current installation via `/sdk/identity/link`, refreshes tokens before expiry, and revokes/unlinks on logout. No OAuth client secret is stored in the SDK or APK.

Branding view (XML or programmatic):

```xml
<com.amiraligrr.arion.branding.ARIONBrandingView
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    app:arionBrandingVariant="full"
    app:arionBrandingTheme="auto" />
```

SDK modules: `analytics`, `records`, `our_apps`, `ads`, `remote_config`, `branding`, `error_reports` — each toggleable per application; identity login is controlled by the per-app Remote Config key `identity_login_enabled` (default enabled) and advertised through `/sdk/connect`. The SDK initializes only what the server reports as enabled and reports initialized modules back so the dashboard can verify connectivity.

Reliability features: background executor (never blocks main thread), SQLite offline event queue with retry/backoff, idempotent event ids, session lifecycle (`app_open`, `session_start`, `session_end`, `app_close`), cached remote config with safe defaults, request timeouts, payload limits, no exceptions escaping into the host app, no third-party runtime dependencies.

Details: [`docs/SDK_DOCUMENTATION.md`](docs/SDK_DOCUMENTATION.md) · [`docs/android-sdk-setup.md`](docs/android-sdk-setup.md) · [`docs/kotlin-examples.md`](docs/kotlin-examples.md) · [`docs/java-examples.md`](docs/java-examples.md).

---

## AI-first documentation

- [`docs/AI_IMPLEMENTATION.md`](docs/AI_IMPLEMENTATION.md) — exact step-by-step instructions for AI coding agents integrating ARION into an existing Android app (including Login with ARION).
- [`docs/INTEGRATION_RULES.md`](docs/INTEGRATION_RULES.md) — canonical strict integration guide & rulebook for every ARION-covered app, own-server apps, bans, branding and AppFactory-generated apps.
- **Generate AI Integration Instructions** in the dashboard (Apps → application → Generate AI instructions) produces an application-specific Markdown guide containing the App ID, public client API key, Base URL, SDK version, enabled modules, OAuth redirect URI/client id, schema-specific `ARION.record` snippets, placement routing, branding requirements, identity login snippet, security rules and a verification checklist. It never includes owner credentials or server secrets.
- **Integration verification** in the dashboard compares enabled modules against the modules reported by the latest SDK connection and shows verified vs pending modules, SDK/app versions, last seen time and connection history.

Documentation set in [`docs/`](docs/):

`UPGRADE_AUDIT.md`, `ARCHITECTURE.md`, `INTEGRATION_RULES.md`, `IDENTITY_AND_SSO.md`, `SDK_DOCUMENTATION.md`, `SECURITY.md`, `AI_IMPLEMENTATION.md`, `getting-started.md`, `android-sdk-setup.md`, `authentication.md`, `analytics.md`, `event-tracking.md`, `dynamic-records.md`, `schema-management.md`, `users-and-sessions.md`, `our-apps.md`, `internal-ads.md`, `remote-config.md`, `branding.md`, `error-codes.md`, `api-reference.md`, `kotlin-examples.md`, `java-examples.md`, `sample-android-project.md`, `troubleshooting.md`, `security-guidelines.md`, `metrics-definitions.md`, `database.md`, `deployment.md`, `backup-recovery.md`, `testing.md`, `openapi.yaml`.

---

## Getting started (local development)

### Prerequisites

- Docker + Docker Compose (for the backend stack)
- Node.js 20+ and npm (for the frontend)
- JDK 17 + Android SDK (optional, for building the Android SDK/sample)

### 1. Configure environment

```bash
cp .env.example .env
# Generate strong secrets and set them in .env:
#   ARION_APP_KEY      -> openssl rand -hex 32
#   ARION_CRON_KEY     -> openssl rand -hex 24
#   DB_PASSWORD, DB_ROOT_PASSWORD, ARION_OWNER_PASSWORD (choose your own)
# For local OTP testing only (NEVER in production):
#   ARION_SMS_PROVIDER=log
```

### 2. Start database + API + worker

```bash
docker compose up -d --build db backend worker
```

The backend entrypoint waits for MariaDB, applies migrations (001…008) and creates the single owner account from `ARION_OWNER_USERNAME` / `ARION_OWNER_PASSWORD` if no owner exists yet. Default local URLs (overridable in `.env`):

- API: `http://localhost:4310/api/v1` — health check `GET /api/v1/health`
- Site (dev): `http://localhost:4300`

### 3. Run the frontend

```bash
cd frontend
npm install
npm run dev          # Next.js dev server with /api and /uploads rewritten to the backend
```

Routes:

- `/` — public landing page + published app catalog
- `/account/register`, `/account/login`, `/account/forgot-password`, `/account/consent`
- `/portal/*` — signed-in ARION user portal (9 sections, mobile bottom navigation)
- `/login` — owner console sign-in (redirects to `/owner/`)
- `/owner/*` — owner console (all existing pages plus identities, SSO, consents, gamification, support)

Or build the static site and serve it with any static server / Apache on the same origin as the API:

```bash
npm run build:static # outputs to frontend/out/
```

### 4. CLI console

```bash
docker compose exec backend php bin/console migrate
docker compose exec backend php bin/console owner:password --password='…'
docker compose exec backend php bin/console jobs:run --job=retention
docker compose exec backend php bin/console jobs:run --job=snapshots
docker compose exec backend php bin/console backup:create
docker compose exec backend php bin/console routes
```

### 5. Run the API test suites

```bash
# Existing platform smoke/security suite
ARION_TEST_USERNAME='<owner username>' \
ARION_TEST_PASSWORD='<owner password>' \
ARION_TEST_CRON_KEY='<cron key>' \
python3 tests/smoke_api.py http://localhost:4310/api/v1 --cleanup

# Identity, OAuth/OIDC, portal, gamification and support e2e suite
# (requires ARION_ENV=development + ARION_SMS_PROVIDER=log locally)
ARION_TEST_USERNAME='<owner username>' \
ARION_TEST_PASSWORD='<owner password>' \
python3 tests/identity_oauth_test.py http://localhost:4310/api/v1

# Route ↔ OpenAPI consistency
python3 tests/verify_openapi.py
```

The identity suite exercises registration + OTP (including cooldown, wrong code, single-use tokens), login/logout, user sessions, CSRF domain separation, profile/avatar/privacy, password change/reset, OAuth PKCE failure cases, consent approve/deny/silent SSO, RS256 ID token verification against JWKS, pairwise subjects, scope-gated claims, linked SDK events, server-side achievements/points with daily limits and duplicate protection, leaderboard opt-in/out, portal overview/apps/activity, support tickets/replies/attachments/cross-user isolation, refresh rotation/reuse detection, token/consent revocation, owner identity/consent/key rotation and account deletion.

---

## Shared hosting deployment (PHP + SQL only)

ARION is designed to run on ordinary shared hosting that only provides PHP and a SQL database — no Node.js server, no Redis, no queue daemon required at runtime.

```text
<document-root>/
├── index.html, account/, portal/, owner/, …  ← static frontend export (frontend/out/)
├── .htaccess                                 ← HTTPS + OpenID discovery rewrite + API routing
├── _next/, brand/, icon.png                  ← static assets
├── api/
│   ├── index.php                             ← API front controller (same file as backend/public/index.php)
│   └── .htaccess                             ← rewrites /api/* to index.php
├── uploads/                                  ← public app/campaign/avatar images (PHP execution disabled)
└── backend/
    ├── .htaccess                             ← Require all denied
    ├── .env                                  ← environment configuration (never committed)
    ├── src/, routes/, database/, bin/
    └── storage/
        ├── backups/                          ← protected backups
        ├── logs/                             ← dev-only SMS log (never production)
        └── support/                          ← private support attachments
```

Steps:

1. Build the frontend with `npm run build:static` and upload `frontend/out/` to the document root.
2. Upload `backend/` (outside the web-exposed path or protected by its `.htaccess`), copy `backend/public/index.php` to `<docroot>/api/index.php`, `backend/public/.htaccess` to `<docroot>/api/.htaccess`, and set `ARION_UPLOAD_PATH` to `<docroot>/uploads`.
3. Create `backend/.env` from `.env.example` with the host database credentials, strong `ARION_APP_KEY`, `ARION_CRON_KEY`, `ARION_PUBLIC_URL`, `ARION_API_BASE_URL=https://<domain>/api/v1`, `ARION_COOKIE_SECURE=true`, owner bootstrap variables, and **MeliPayamak credentials** (`MELIPAYAMAK_API_KEY` + `MELIPAYAMAK_FROM`, or `MELIPAYAMAK_USERNAME`/`MELIPAYAMAK_PASSWORD`) to enable real SMS. Until SMS credentials are configured, production registration/OTP requests intentionally return `503 sms_not_configured` — no SMS is ever simulated in production.
4. Run migrations (including `007_identity_oauth.sql` and `008_ecosystem.sql`) and ensure the owner exists through `bin/console` or the one-time bootstrap step. Back up the database before upgrades.
5. Ensure the root `.htaccess` rewrites `/.well-known/openid-configuration` → `/api/v1/.well-known/openid-configuration` and denies access to `backend/.env`, `backend/storage/logs` and `backend/storage/support`.
6. Optional cron (hourly): `curl -s "https://<domain>/api/v1/cron/run?key=<ARION_CRON_KEY>" > /dev/null` to run retention, scheduled backups and leaderboard snapshots. Without cron, jobs show a warning until the first run.
7. Ensure PHP ≥ 8.3 with `pdo_mysql`, `sodium`, `mbstring`, `json`, `fileinfo`, `openssl` and `zlib`; MariaDB ≥ 10.3. `mysqldump` is used when available, with a pure-PHP SQL dump fallback.

Full guide: [`docs/deployment.md`](docs/deployment.md) · Backup/restore: [`docs/backup-recovery.md`](docs/backup-recovery.md).

---

## Dashboard & frontend experience

- **Hybrid design system (v1.2)**: the **owner/admin console** keeps the classic ARION v1.0 deep-navy/violet glass styling (restored as before). The **user-facing surfaces** — public landing, account/auth pages and the user portal — use a new aurora-glass Gen-Z skin: animated aurora background, frosted glass cards (`backdrop-filter`), vibrant violet→pink→cyan gradient buttons/headlines, pill chips, rounded icon controls, dark/light themes and pre-paint theme/language script. Both share EN/FA and RTL/LTR support.
- **Three connected surfaces**:
  - **Public landing `/`** — aurora-glass consumer overview: “One account for every app covered by ARION”, live published app catalog from `/public/apps`, compact borderless **ARION tools** rows for benefits and how-it-works, and a compact borderless account summary/CTA strip lower on the page. No developer section, code or technical endpoints; the bottom bar shows `Powered by ARION`, the exact expansion `ARION (Amiraligrr Resource & Intelligence Operations Network)`, the line `founded by Amiraligrr for everyone , everywhere` (with **Amiraligrr** bold) and the GitHub link `https://github.com/amiraligrr`. Full SEO metadata, Open Graph/Twitter image, JSON-LD, sitemap, robots and web manifest included.
  - **ARION User Portal `/portal/*`** — 9 sections: Overview · Connected apps · Activity · Achievements · Points · Leaderboard · Support · Profile & privacy · Security; desktop sidebar + mobile bottom navigation; EN/FA, RTL/LTR, dark/light/system.
  - **Owner Console `/owner/*`** — all existing pages upgraded plus **ARION Accounts**, **SSO & OAuth**, **Consents**, **Gamification** (achievements, point rules, ledger, adjustments, leaderboard, snapshots) and **Support Center**; overview includes ecosystem identity metrics; notification links point to the new routes.
- **Account flows `/account/*`** — multi-step registration with phone lookup + OTP + verification + profile + password + privacy, login with return-to-OAuth handling, forgot password with OTP, and OAuth consent screen showing exact app + scope descriptions.
- **Bilingual**: complete English (LTR) and Persian (RTL) dictionaries with per-locale typography (Inter / Vazirmatn), logical CSS properties, mirrored layout, navigation, tables, charts and number/date formatting (`fa-IR` locale). New user-facing pages provide inline EN/FA copy so the whole experience is bilingual.
- **Progressive disclosure**: essential info first, advanced configuration in focused modals/secondary panels, guided workflows, short forms, sensible defaults, helpful empty states and inline validation errors mapped from API field errors.
- **Every statistic comes from the live API** — no hardcoded production numbers; empty states appear when there is no data yet; usage metrics distinguish "no timed data yet" (`null`) from real zero.

---

## Environment variables

See [`.env.example`](.env.example) for the full template. Never commit a real `.env`, `passes.txt` or `android-sdk/local.properties`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `ARION_APP_KEY` | yes | Encryption key for stored client keys/OIDC signing keys + HMAC for IP hashing, OTP hashes and pairwise OAuth subjects (32+ random chars) |
| `ARION_ENV`, `ARION_DEBUG` | no | `production`/`development`; production disables debug and rejects the simulated SMS provider |
| `ARION_PUBLIC_URL`, `ARION_API_BASE_URL` | yes | Public site URL (used as OAuth issuer) and API base URL embedded in integration instructions and discovery |
| `ARION_SDK_VERSION` | no | Current SDK version reported to clients (default `1.0.0`) |
| `ARION_COOKIE_SECURE`, `ARION_SESSION_HOURS` | no | HTTPS-only owner session cookie, owner session lifetime |
| `ARION_USER_SESSION_HOURS` | no | ARION user session lifetime (default 720 hours; also configurable in settings) |
| `ARION_CORS_ORIGIN` | no | Comma-separated allowed browser origins (same-origin deployments need none) |
| `ARION_CRON_KEY` | shared host | Secret for `/api/v1/cron/run` |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | yes | Database connection |
| `ARION_OWNER_USERNAME`, `ARION_OWNER_PASSWORD`, `ARION_OWNER_NAME`, `ARION_OWNER_EMAIL` | bootstrap | Single owner account seed (password is stored only as Argon2id hash) |
| `ARION_UPLOAD_PATH`, `ARION_BACKUP_PATH`, `ARION_DOCS_PATH`, `ARION_SUPPORT_PATH` | no | Filesystem locations for uploads, backups, documentation, private support attachments |
| `ARION_SMS_PROVIDER` / `SMS_DRIVER` | no | `melipayamak` (default/production) or `log` (development only; rejected in production). `SMS_DRIVER` is accepted as an alias when `ARION_SMS_PROVIDER` is unset. |
| `MELIPAYAMAK_API_KEY` | production SMS | MeliPayamak console API key (preferred) |
| `MELIPAYAMAK_USERNAME`, `MELIPAYAMAK_PASSWORD` | production SMS (alternative) | MeliPayamak web-service credentials |
| `MELIPAYAMAK_FROM` | with API key | MeliPayamak sender number |
| `ARION_OAUTH_ACCESS_TTL`, `ARION_OAUTH_REFRESH_TTL_DAYS` | no | OAuth access token lifetime (seconds, default 900) and refresh token lifetime (days, default 30) |
| `ARION_MAX_BODY_KB`, `ARION_TRUST_PROXY` | no | Request body limit and proxy IP trust |

---

## Testing & verification

| Test layer | Location | Command |
| --- | --- | --- |
| Platform API smoke/security (existing 89-route behavior) | `tests/smoke_api.py` | see command above |
| Identity, OAuth/OIDC, portal, gamification & support e2e | `tests/identity_oauth_test.py` | see command above (dev log SMS provider) |
| Route ↔ OpenAPI consistency | `tests/verify_openapi.py` | `python3 tests/verify_openapi.py` |
| Frontend type-check / static export | `frontend` | `npm run typecheck && npm run build:static` |
| Android SDK unit tests (core + PKCE/identity helpers) | `android-sdk` | `./gradlew :arion-sdk:testDebugUnitTest` |
| Sample Android app compile | `android-sdk` | `./gradlew :sample-app:assembleDebug` |

Status of verification is recorded in [`docs/testing.md`](docs/testing.md). Only tests that were actually executed are marked as passing.

---

## Project status

| Area | Status |
| --- | --- |
| Original platform (89 routes): owner auth, apps, analytics, ingestion, dynamic records, schema engine, internal ads, catalog, remote config, health, logs, settings, backups, jobs, AI instructions | **Implemented & preserved** — existing smoke/security suite passes locally; upgrade is additive |
| Central ARION accounts, SMS adapter, OAuth 2.0/OIDC PKCE, consents, token rotation/reuse detection, JWKS, pairwise subjects | **Implemented** — local e2e suite (`tests/identity_oauth_test.py`) passes 125/125 checks with dev log SMS provider |
| Gamification (achievements, point rules, ledger, opt-in leaderboard, snapshots) & Central Support (tickets, messages, private attachments) | **Implemented** — covered by the identity/OAuth e2e suite and owner console pages |
| Frontend: hybrid v1.2 UI (classic admin console + aurora-glass Gen-Z user surfaces), consumer landing (no developer section), SEO, `/account/*`, `/portal/*`, `/owner/*` + 5 new owner sections | **Implemented & verified** — strict TypeScript passes, static export builds 37 HTML pages; 36-check Playwright verification passes (glass card/backdrop styling, header icon controls visible, admin classic styling without user-skin, EN/FA landing copy, footer-only branding, no developer/technical copy, SEO metadata/JSON-LD/OG assets, registration → portal, portal/owner route crawl, noindex owner routes, zero runtime errors); live production check 9/9 |
| Android SDK: existing core modules + `ARIONIdentity`, sample app browser redirect, new unit tests | **Implemented & verified** — 13/13 unit tests pass (incl. PKCE RFC vector, URL/redirect parsing, models); `arion-sdk` AAR and sample APK assemble with `launchMode=singleTask` + redirect intent-filter + identity UI; on-device Login with ARION requires real user OTP (production SMS credentials pending) |
| Documentation set + OpenAPI | **Updated & verified** — new `IDENTITY_AND_SSO.md`, `SDK_DOCUMENTATION.md`, `SECURITY.md`, `ARCHITECTURE.md`; OpenAPI 163 operations ↔ 163 routes in sync; all 29 catalog docs exist |
| Shared-host production deployment | **Upgraded & verified** — pre-upgrade backup created/downloaded; migrations `007`/`008` applied; production smoke suite **106/106**; owner login + overview/identity ecosystem panel, OIDC discovery 200, JWKS, docs, `backend/.env` + storage 403; production OTP returns `503 sms_not_configured` as intended without credentials; post-redesign live Playwright check 18/18 (landing copy EN/FA, footer-only branding, SEO/OG/sitemap/robots, owner routes) |
| Real MeliPayamak SMS delivery | **Configured in production** — owner-supplied credentials stored only in server `.env` (`provider=melipayamak`, `configured=true`); production never simulates SMS. No test SMS was sent during deployment. |
| Shared-host cron (retention, backups, leaderboard snapshots) | **Requires one-time configuration in the hosting panel** |

---

## Public website & SEO

- `/` is a minimal, consumer-facing, non-technical overview of ARION: a clean hero, covered applications from `/public/apps`, an **ARION tools** section (account benefits and the three how-it-works steps as compact rows), and a borderless account summary with calls to action placed lower on the page. The developer section, OAuth endpoints and code snippets are intentionally absent from the public page.
- Only applications owned and built by Amiraligrr are covered by ARION; this is stated plainly on the landing page.
- All published apps in `/public/apps` are listed visibly in the Applications section. The attribution text is **Powered by ARION** plus the exact expansion **ARION (Amiraligrr Resource & Intelligence Operations Network)** in the public footer bottom bar, account/portal footers, and the owner Settings → Branding preview; the public footer also shows `founded by Amiraligrr for everyone , everywhere` with bold **Amiraligrr** and the GitHub link `https://github.com/amiraligrr`.
- SEO: per-route metadata/titles, canonical URL, bilingual keywords, Open Graph + Twitter cards with `brand/arion-og.jpg` (1200×675), JSON-LD (`Organization`, `WebSite`, `SoftwareApplication`), `robots.txt`, `sitemap.xml`, web app manifest, noindex for owner/portal/consent routes, and semantic headings/landmarks.

## Design principles

1. **Powerful internally, simple to operate** — the owner sees useful information and results, not low-level configuration everywhere.
2. **One owner, no SaaS** — no owner signup, billing, tiers, tenants or marketplace; ARION end-user accounts are strictly end-user identity for the owner's apps.
3. **Three auth domains, strict isolation** — owner sessions, app client keys and ARION user sessions/OAuth tokens never cross privilege boundaries.
4. **Standards-based identity** — Authorization Code + PKCE S256 only for public clients, RS256 ID tokens with JWKS, pairwise subjects, rotating refresh tokens with reuse detection, revocable consent.
5. **AI-first integration** — deterministic SDK API, copy-paste prompts, generated per-app guides, verification checklist in the dashboard.
6. **Reliability over cleverness** — no blocking network on the main thread, idempotent ingestion, cached configuration, safe defaults, graceful degradation when ARION or Tapsell is unavailable.
7. **Tapsell stays Tapsell** — ARION never fakes rewarded videos or reward verification.
8. **Server truth** — points, achievements and leaderboard eligibility come only from server-side evaluation and stored consent/privacy; client-reported values are never trusted.
9. **Documentation matches code** — OpenAPI and guides describe real, implemented endpoints only.
10. **Privacy by design** — anonymous installation ids stay default, minimal data, hashed IPs/tokens, opt-in leaderboard, no phone exposure, configurable retention, transparent account deletion.

---

<div align="center">

**Powered by ARION**

GitHub: [github.com/amiraligrr](https://github.com/amiraligrr)

</div>
