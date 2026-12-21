<div align="center">

<img src="branding/exports/arion-logo-256.png" alt="ARION logo" width="140" />

# ARION

### Amiraligrr Resource & Infrastructure Operations Network

**founded by Amiraligrr , for everyone , everywhere**

A private, single-owner infrastructure platform that powers every Android application built by Amiraligrr.

[![Owner](https://img.shields.io/badge/owner-Amiraligrr-8b5cf6?style=flat-square)](https://github.com/amiraligrr)
[![Platform](https://img.shields.io/badge/platform-private%20infrastructure-6366f1?style=flat-square)](#ownership-model)
[![Backend](https://img.shields.io/badge/backend-PHP%208.3%2B%20%C2%B7%20MariaDB-38bdf8?style=flat-square)](#architecture)
[![Dashboard](https://img.shields.io/badge/dashboard-Next.js%20%C2%B7%20TypeScript-a855f7?style=flat-square)](#architecture)
[![SDK](https://img.shields.io/badge/SDK-Kotlin%20%C2%B7%20Android-34d399?style=flat-square)](#android-sdk)

</div>

---

## What is ARION?

ARION replaces the need to build a separate backend, database, admin panel, analytics pipeline, remote configuration system and cross-promotion network for every Android application. The owner registers an application once inside ARION and the platform provisions everything the application needs:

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
- **Official Android SDK** in Kotlin with Java interop
- **AI-first documentation** and per-application generated integration instructions

> **ARION is not a SaaS platform.** It has exactly one owner: **Amiraligrr**. There is no public registration, no external developer accounts, no customer accounts, no subscription plans, no billing, no tenant management and no third-party marketplace. All applications registered in ARION belong to the same owner and are isolated clients of the central infrastructure.

---

## Ownership model

| Principle | Implementation |
| --- | --- |
| One platform owner | A single owner account row; `POST /auth/login` is the only way in |
| No public signup | There is no registration endpoint, no invite flow, no onboarding for third parties |
| No billing / plans | No subscription, payment, or tier code exists anywhere in the codebase |
| All apps belong to the owner | Applications are clients of the infrastructure, never tenants or customers |
| Two authentication domains | 1) Owner session (`arion_session` HttpOnly cookie + CSRF) 2) Public client key (`X-ARION-Key`, app-scoped) |
| Secrets never in APKs | Admin credentials and server secrets never appear in generated instructions or SDK code |

Owner credentials are provisioned once through environment variables / the CLI (`bin/console install`) and stored as an **Argon2id** hash. No credentials, database names, server addresses or personal information are stored in this repository.

---

## Platform branding

Every connected Android application must display the official attribution. This wording is exact and mandatory — it must not be translated, shortened or replaced:

```text
Powered by ARION
(Amiraligrr Resource & Infrastructure Operations Network)

founded by Amiraligrr , for everyone , everywhere
```

- **Full branding component** (`ARIONBrandingView` — variant `FULL`): logo + both attribution lines. Required in the application's About / information screen.
- **Compact component** (`COMPACT`): compact attribution block with founding line, ideal for an opt-in main-screen footer.
- **Logo-only component** (`LOGO`): ARION mark only.
- **Dark / light variants** (`theme = auto | dark | light`).
- Presentation is configurable per application through Remote Config (`branding` key) and never forced as a large banner on every screen.

See [`branding/BRANDING.md`](branding/BRANDING.md) for the complete visual identity, palette and asset list.

---

## Architecture

```
┌──────────────────────────────┐         ┌───────────────────────────────────────┐
│  Android applications        │         │  ARION dashboard (Next.js + TS)       │
│  Kotlin / Java + ARION SDK   │         │  EN / FA · LTR / RTL · dark / light   │
│  ┌────────────────────────┐  │         │  Overview · Apps · Analytics · Users  │
│  │ core · analytics       │  │         │  Dynamic Data · Ads · Our Apps        │
│  │ records · our apps     │  │         │  Remote Config · API & SDK · Security │
│  │ ads · remote config    │  │         │  Docs · Settings · System Health      │
│  │ branding               │  │         └───────────────┬───────────────────────┘
│  └───────────┬────────────┘  │                         │ same-origin HTTPS
└──────────────┼───────────────┘                         │
               │ X-ARION-Key (public client key)         │ HttpOnly session + CSRF
               ▼                                         ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                        ARION REST API  /api/v1/*                             │
│  PHP 8.3+ · zero external runtime dependencies · PSR-4 modular architecture  │
│                                                                              │
│  Public client endpoints        Owner endpoints (auth + CSRF + audit)         │
│  /sdk/connect                   /auth/*            /apps/*                    │
│  /sdk/events  /sdk/identify     /dashboard/overview /analytics/* /events/*   │
│  /sdk/records /sdk/schemas      /users/* /sessions/* /schemas/* /records/*   │
│  /sdk/config  /sdk/our-apps     /ads/* /our-apps/* /config/*                 │
│  /sdk/ads/*   /sdk/errors       /security/* /system/* /settings /backups     │
│  /sdk/* report                  /docs/* /search /notifications               │
│  /health  /openapi.yaml  /cron/run (secret key)                              │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │ PDO (prepared statements only)
                                ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                MariaDB 10.3+ / MySQL 8+ centralized database                 │
│  Logical app_id isolation · JSON records + validated index table             │
│  Versioned SQL migrations · indexes designed for date-based analytics        │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Technology stack

| Layer | Technology |
| --- | --- |
| Dashboard | Next.js (App Router) · React · TypeScript · Tailwind CSS v4 · Recharts · Lucide icons · react-markdown |
| Dashboard delivery | Server mode for local development; **static export** (`out/`) for PHP + SQL shared hosting — talks to the API on the same origin |
| Backend | PHP 8.3+ (tested on PHP 8.3 and 8.5) · modular MVC-style architecture · no framework or Composer runtime dependency needed |
| Database | MariaDB 10.3+ / MySQL 8+ (tested on MariaDB 10.3.39 and MariaDB 10.11) · PDO with native prepared statements |
| Android SDK | Kotlin · Gradle · zero third-party runtime dependencies (uses `HttpURLConnection`, `org.json`, SQLite, SharedPreferences) |
| Documentation | OpenAPI 3 YAML · Markdown guides · `docs/AI_IMPLEMENTATION.md` · generated per-application AI instructions |
| Local development | Docker Compose (MariaDB + PHP/Apache + worker) · environment variables · migrations |
| Shared hosting | PHP-only deployment layout with `.htaccess` protections, static dashboard, optional cron endpoint |

---

## Repository layout

```text
arion/
├── README.md                  ← you are here
├── LICENSE                    ← proprietary, owner-only
├── .env.example               ← every environment variable (no real secrets)
├── docker-compose.yml         ← local MariaDB + backend + worker
├── docker/php/                ← backend container image + entrypoint
├── backend/
│   ├── public/                ← web root (front controller, .htaccess, uploads)
│   ├── routes/api.php         ← single source of truth for every API route
│   ├── src/
│   │   ├── Core/              ← Router, Request, Response, Database, Validator, Crypto, RateLimiter, Migrator…
│   │   ├── Http/              ← base controller
│   │   ├── Middleware/        ← (see Core/Middleware.php) owner auth + CSRF, client key auth, throttles
│   │   ├── Controllers/       ← Auth, App, Analytics, Schema, Record, Ads, Catalog, Config, Sdk, Dashboard, Health
│   │   └── Services/          ← AppService, AnalyticsService, IngestService, SchemaService, RecordService,
│   │                            AdService, CatalogService, RemoteConfigService, HealthService, BackupService,
│   │                            JobService, IntegrationDocService, AuditService, NotificationService, DocsService…
│   ├── database/migrations/   ← versioned SQL migrations (001…006)
│   ├── bin/console            ← CLI: migrate, install, owner:*, jobs:*, backup:create, routes
│   └── .htaccess              ← denies web access to source/config/storage
├── frontend/                  ← Next.js dashboard (static-export compatible)
├── android-sdk/               ← Kotlin SDK library + sample application
├── branding/                  ← official logo, banner, dashboard reference, exports, BRANDING.md
├── docs/                      ← OpenAPI + AI-first documentation set
├── tests/                     ← automated API smoke/security test suite
└── scripts/                   ← deployment, backup/restore and test helpers
```

---

## Feature modules

### 1. Applications
Register an Android app once with name, package name, description, category, icon, current version, Myket URL, Bazaar URL and optional website. ARION automatically provisions:

- unique App ID (`app_` + 12 hex chars)
- 144-bit public client key (`arion_pk_…`) stored only as a SHA-256 lookup hash plus a Sodium-encrypted copy (revealable by the owner, never by clients)
- default Remote Config (maintenance mode, branding, feature flags, ad placement routing, refresh interval…)
- all infrastructure modules, enabled by default and individually toggleable
- AI integration instructions generated from the real application configuration

Actions: edit, enable/disable, regenerate public key (with explicit warning; old keys stop working immediately), reveal key, configure modules, view analytics, open records, purge selected data, delete application.

### 2. Analytics & event collection
- Standard events: `app_open`, `app_close`, `session_start`, `session_end`, `screen_view`, `button_click`, `ad_view`, `ad_click`, `purchase`, `feature_used` — plus any custom `lower_snake_case` event name.
- Batch ingestion (up to the configured limit, default 100 events per request) with **per-event idempotency** via `(application_id, event_uid)`. Retries never double-count.
- Accurate aggregations: distinct installations for active users, unique session ids for sessions, unique installation records for new installations, distinct calendar days for active days, idempotent impressions/clicks.
- Metrics: DAU average, MAU (rolling 30 days), active users, new installations, sessions, average session duration, app opens, event counts, D1/D7/D30 calendar-day retention, event breakdown, feature usage, version distribution, daily trends, application comparison, cohort table.
- Filters: application, date range (max 366 days), event type (event focus), app version.

Exact metric definitions live in [`docs/metrics-definitions.md`](docs/metrics-definitions.md).

### 3. Users & sessions
- Anonymous installation identity generated by the SDK (UUID), privacy-conscious and app-scoped.
- Optional `ARION.identify(userId)` links the application's own authenticated user identifier to the installation; a client-supplied user id is **attribution only, never proof of authentication**.
- Users are **isolated per application** — profiles are never shared across applications.
- Explorer shows installation id, linked external user id, first/last seen, session count, active days, total events, app version, identity link history, recent events, session history and session event timelines with pagination, search, filtering and sorting.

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

### 6. Our Apps
The official catalog of all Amiraligrr applications: name, description, icon, category, version, release status (`released`, `beta`, `coming_soon`, `hidden`), catalog visibility, sort order, Myket/Bazaar/website links. Managed from **Our Apps** and served to SDK clients via `GET /api/v1/sdk/our-apps` (only active, listed, non-hidden apps).

### 7. Remote Configuration
Feature flags, maintenance mode, messages, branding presentation, ad placement routing, numeric/text/JSON values — versioned, validated, with full change history (who/when/previous → new). Each change increments the application's `config_version`; SDK responses carry an `ETag` (`If-None-Match` → `304`). SDKs cache the last valid configuration and fall back to safe defaults when offline.

### 8. Error reports
SDK error reports with idempotent `error_uid`, stack trace, context JSON and application/SDK versions. Dashboard lists them with filters; statuses `open`, `resolved`, `ignored`; throttled owner notifications.

### 9. System monitoring, security & logs
- **System health** page with human-friendly statuses: Operational / Warning / Error / Unavailable across backend, database, API, event ingestion, SDK connections, storage and background jobs — technical metrics behind expandable details.
- API request logs (method, path, status, latency, actor, error code, request id), audit logs for every administrative/security action, error reports.
- **Backups**: `mysqldump | gzip` to a protected directory, manual creation + download + delete + retention pruning, optional daily schedule via worker/cron. Every backup is recorded in the database and audited.
- **Background jobs**: retention cleanup (events, sessions, records, errors, logs, ads stats, sessions, rate limits), scheduled backups, status tracking in `job_runs`.

---

## Security model

| Control | Implementation |
| --- | --- |
| Owner password hashing | `password_hash(..., PASSWORD_ARGON2ID)` with automatic rehash |
| Login throttling | Progressive lockout: configurable failed attempts per username+IP hash within a window; IP rate limit on login endpoint |
| Sessions | 256-bit random token, only SHA-256 stored; `HttpOnly`, `SameSite=Lax`, `Secure` configurable; expiry; revocation; session list |
| CSRF | Every state-changing owner request requires `X-CSRF-Token` matching the server-side session token (constant-time comparison) |
| Client credentials | Public key hashed (SHA-256) for lookup; encrypted at rest (libsodium secretbox); regenerable; no admin privilege |
| Authorization boundaries | Owner routes require valid session; `/sdk/*` routes derive the application exclusively from the key — **client-supplied `app_id` is never trusted** |
| App isolation | Every query is scoped by the authenticated application or an owner-selected app id; cross-app schema/record/config access is rejected |
| SQL injection | 100% PDO prepared statements; sort/filter identifiers use strict allow-lists; no arbitrary SQL endpoint |
| Input validation | Central validator + per-domain validation + dynamic record validation engine; unknown fields rejected |
| XSS | JSON API, no HTML rendering of user content; security headers; generated SVG icons escape all user text; no SVG uploads accepted |
| Uploads | PNG/JPEG/WebP only, verified via `finfo` + `getimagesize`, max 512 KB and 4096×4096, randomized file names, PHP execution disabled in uploads directory |
| Rate limiting | MySQL fixed-window limiter shared across workers — per client app+IP, per owner session+IP, per IP on login, plus login attempt tracking |
| Payload limits | Global body limit (default 2 MB); SDK body limit (default 256 KB, configurable); event batch limit; properties ≤ 8 KB; JSON record fields ≤ 16 KB |
| Encryption | libsodium secretbox for stored public keys; HMAC-SHA256 for IP hashing (privacy-preserving logs) |
| Audit trail | Owner, application and system actions recorded in `audit_logs` with metadata and IP hash |
| Safe errors | Uniform JSON error envelope with codes, no stack traces or SQL details; request id for correlation |
| Data minimization | Anonymous installation ids; optional app-scoped external id; no emails, phone numbers or contacts collected by the SDK |
| Data deletion | Authenticated app purge by scope (`events`, `sessions`, `users`, `records`, `errors`, `ads`, `all_data`) with typed package-name confirmation; full app deletion; retention job |
| Secrets | `.env` files and `passes.txt` are git-ignored; `.env.example` contains placeholders only; backend directory denied by Apache |

---

## API overview

Base path: **`/api/v1`** — JSON request/response. Full contract: [`docs/openapi.yaml`](docs/openapi.yaml) (also served at `GET /api/v1/openapi.yaml`).

Success envelope: `{"data": ...}` (with `meta` for paginated lists).
Error envelope: `{"error": {"code": "...", "message": "...", "details": {...}}}` plus `X-Request-Id`.

### Public client API (`X-ARION-Key: arion_pk_…`)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/sdk/connect` | Initialize SDK, report versions/modules, receive enabled modules + config version |
| POST | `/sdk/events` | Batch analytics events (idempotent) |
| POST | `/sdk/identify` | Link app-scoped external user id to an installation |
| GET | `/sdk/schemas` | List published record schemas |
| POST | `/sdk/records` | Submit a schema-validated dynamic record |
| GET | `/sdk/our-apps` | Official catalog of the owner's applications |
| GET | `/sdk/ads` | Eligible internal campaigns for a placement |
| POST | `/sdk/ads/impression` | Idempotent impression tracking |
| POST | `/sdk/ads/click` | Idempotent click tracking |
| GET | `/sdk/config` | Remote configuration (versioned, ETag) |
| POST | `/sdk/errors` | Report a handled exception (idempotent) |

### Owner API (`arion_session` cookie + `X-CSRF-Token` on writes)

| Group | Endpoints |
| --- | --- |
| Auth | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `POST /auth/change-password`, `GET /auth/sessions`, `DELETE /auth/sessions/{id}`, `PUT /auth/profile` |
| Dashboard | `GET /dashboard/overview`, `GET /search`, `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all` |
| Applications | `GET/POST /apps`, `GET/PATCH/DELETE /apps/{id}`, `POST /apps/{id}/status`, `POST /apps/{id}/regenerate-key`, `GET /apps/{id}/key`, `GET/PUT /apps/{id}/modules`, `GET /apps/{id}/ai-instructions`, `POST /apps/{id}/purge` |
| Analytics | `GET /analytics/overview`, `GET /analytics/versions`, `GET /events`, `GET /events/{id}`, `GET /users`, `GET /users/{id}`, `GET /sessions`, `GET /sessions/{id}` |
| Dynamic data | `GET/POST /schemas`, `GET/PUT/DELETE /schemas/{id}`, `GET /schemas/{id}/docs`, `GET /schemas/{id}/stats`, `GET/POST /records`, `GET /records/export`, `GET /records/stats`, `GET/PATCH/DELETE /records/{id}` |
| Internal Ads | `GET/POST /ads/campaigns`, `GET/PATCH/DELETE /ads/campaigns/{id}`, `POST /ads/campaigns/{id}/toggle`, `GET /ads/performance`, `GET /ads/placements` |
| Our Apps | `GET /our-apps`, `PUT /our-apps/order`, `PATCH /our-apps/{id}` |
| Remote Config | `GET /config`, `GET /config/{app_id}/history`, `PUT /config/{app_id}/{key}`, `DELETE /config/{app_id}/{key}` |
| System & security | `GET /system/health`, `GET /system/api-logs`, `GET /security/audit-logs`, `GET /security/errors`, `PATCH /security/errors/{id}`, `GET/PUT /settings`, `GET/POST /backups`, `GET /backups/{id}/download`, `DELETE /backups/{id}`, `GET /docs`, `GET /docs/{slug}` |
| Public | `POST /auth/login`, `GET /health`, `GET /openapi.yaml`, `GET /apps/{id}/icon`, `GET /cron/run?key=…` |

Error codes are documented in [`docs/error-codes.md`](docs/error-codes.md).

---

## Database design

Centralized MariaDB/MySQL database with logical isolation by `application_id`. Migrations run sequentially from `backend/database/migrations/` and are tracked in `schema_migrations`.

| Domain | Tables |
| --- | --- |
| Owner & platform | `owners`, `owner_sessions`, `login_attempts`, `settings`, `notifications`, `rate_limits`, `schema_migrations` |
| Applications | `applications`, `application_modules`, `application_versions` |
| Analytics | `installations`, `identity_links`, `sessions`, `events` |
| Dynamic data | `record_schemas`, `dynamic_records`, `dynamic_record_indexes` |
| Internal ads | `campaigns`, `campaign_sources`, `campaign_placements`, `ad_impressions`, `ad_clicks` |
| Remote config | `remote_configs`, `remote_config_history` |
| Operations | `sdk_connections`, `error_reports`, `api_logs`, `audit_logs`, `job_runs`, `backups` |

Key design points:

- Surrogate numeric ids internally; public opaque ids (`app_id`) at API boundaries.
- Unique constraints enforce idempotency: `(application_id, event_uid)`, `(application_id, session_uid)`, `(application_id, impression_uid)`, `(application_id, click_uid)`, `(application_id, error_uid)`, `(application_id, installation_uid)`, `(application_id, config_key)`, `(application_id, schema name)`.
- Date-range analytics indexes: `events(application_id, occurred_at)`, `events(application_id, name, occurred_at)`, `events(occurred_at)`, `sessions(application_id, started_at)`, `installations(application_id, first_seen_at)`, `ad_impressions(campaign_id, shown_at)`.
- Dynamic records: JSON payload plus a normalized `dynamic_record_indexes` table (`string_value`, `number_value`, `bool_value`, `date_value`) so optional indexed fields get real B-tree indexes without dynamic DDL.
- Foreign keys cascade on app deletion and schema deletion; installation links use `SET NULL` where event history should survive installation removal.
- Full ER overview and indexing rationale: [`docs/database.md`](docs/database.md).

---

## Android SDK

Official Kotlin SDK living in [`android-sdk/`](android-sdk/). Designed for AI coding agents: one dependency, one `initialize` call, safe no-op behaviour when ARION is unreachable.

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

Branding view (XML or programmatic):

```xml
<com.amiraligrr.arion.branding.ARIONBrandingView
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    app:arionBrandingVariant="full"
    app:arionBrandingTheme="auto" />
```

SDK modules: `analytics`, `records`, `our_apps`, `ads`, `remote_config`, `branding`, `error_reports` — each toggleable per application; the SDK initializes only what the server reports as enabled and reports the initialized modules back so the dashboard can verify connectivity.

Reliability features: background executor (never blocks main thread), SQLite offline event queue with retry/backoff, idempotent event ids, session lifecycle (`app_open`, `session_start`, `session_end`, `app_close`), cached remote config with safe defaults, request timeouts, payload limits, no exceptions escaping into the host app, no third-party runtime dependencies.

Details: [`docs/android-sdk-setup.md`](docs/android-sdk-setup.md) · [`docs/kotlin-examples.md`](docs/kotlin-examples.md) · [`docs/java-examples.md`](docs/java-examples.md).

---

## AI-first documentation

- [`docs/AI_IMPLEMENTATION.md`](docs/AI_IMPLEMENTATION.md) — exact step-by-step instructions for AI coding agents integrating ARION into an existing Android app.
- **Generate AI Integration Instructions** in the dashboard (Apps → application → Generate AI instructions) produces an application-specific Markdown guide containing the App ID, public client API key, Base URL, SDK version, enabled modules, schema-specific `ARION.record` snippets, placement routing, branding requirements, security rules and a verification checklist. It never includes owner credentials or server secrets.
- **Integration verification** in the dashboard compares enabled modules against the modules reported by the latest SDK connection and shows verified vs pending modules, SDK/app versions, last seen time and connection history.

Documentation set in [`docs/`](docs/):

`AI_IMPLEMENTATION.md`, `getting-started.md`, `android-sdk-setup.md`, `authentication.md`, `analytics.md`, `event-tracking.md`, `dynamic-records.md`, `schema-management.md`, `users-and-sessions.md`, `our-apps.md`, `internal-ads.md`, `remote-config.md`, `branding.md`, `error-codes.md`, `api-reference.md`, `kotlin-examples.md`, `java-examples.md`, `sample-android-project.md`, `troubleshooting.md`, `security-guidelines.md`, `metrics-definitions.md`, `database.md`, `deployment.md`, `backup-recovery.md`, `testing.md`, `openapi.yaml`.

---

## Getting started (local development)

### Prerequisites

- Docker + Docker Compose (for the backend stack)
- Node.js 20+ and npm (for the dashboard)
- JDK 17 + Android SDK (optional, for building the Android SDK/sample)

### 1. Configure environment

```bash
cp .env.example .env
# Generate strong secrets and set them in .env:
#   ARION_APP_KEY      -> openssl rand -hex 32
#   ARION_CRON_KEY     -> openssl rand -hex 24
#   DB_PASSWORD, DB_ROOT_PASSWORD, ARION_OWNER_PASSWORD (choose your own)
```

### 2. Start database + API + worker

```bash
docker compose up -d --build db backend worker
```

The backend entrypoint waits for MariaDB, applies migrations and creates the single owner account from `ARION_OWNER_USERNAME` / `ARION_OWNER_PASSWORD` if no owner exists yet. Default local URLs (overridable in `.env`):

- API: `http://localhost:4310/api/v1` — health check `GET /api/v1/health`
- Dashboard (dev): `http://localhost:4300`

### 3. Run the dashboard

```bash
cd frontend
npm install
npm run dev          # Next.js dev server with /api and /uploads rewritten to the backend
```

Or build the static dashboard and serve it with any static server / Apache on the same origin as the API:

```bash
npm run build:static # outputs to frontend/out/
```

### 4. CLI console

```bash
docker compose exec backend php bin/console migrate
docker compose exec backend php bin/console owner:password --password='…'
docker compose exec backend php bin/console jobs:run --job=retention
docker compose exec backend php bin/console backup:create
docker compose exec backend php bin/console routes
```

### 5. Run the API test suite

```bash
ARION_TEST_USERNAME='<owner username>' \
ARION_TEST_PASSWORD='<owner password>' \
ARION_TEST_CRON_KEY='<cron key>' \
python3 tests/smoke_api.py http://localhost:4310/api/v1 --cleanup
```

The suite exercises login, CSRF, provisioning, key rotation, SDK connect/events/identify/config/records/catalog/ads/errors, analytics accuracy, session aggregation, search/filter/export, cross-application isolation, admin/client auth boundaries, settings, health, logs, backups and deletion.

---

## Shared hosting deployment (PHP + SQL only)

ARION is designed to run on ordinary shared hosting that only provides PHP and a SQL database — no Node.js server, no Redis, no queue daemon required at runtime.

```text
<document-root>/
├── index.html, apps/, analytics/, …   ← static dashboard export (frontend/out/)
├── _next/, brand/, icon.png           ← static assets
├── api/
│   ├── index.php                      ← API front controller (same file as backend/public/index.php)
│   └── .htaccess                      ← rewrites /api/* to index.php
├── uploads/                           ← public app/campaign images (PHP execution disabled)
└── backend/
    ├── .htaccess                      ← Require all denied
    ├── .env                           ← environment configuration (never committed)
    ├── src/, routes/, database/, bin/
    └── storage/backups/               ← protected backups
```

Steps:

1. Build the dashboard with `npm run build:static` and upload `frontend/out/` to the document root.
2. Upload `backend/` (outside the web-exposed path or protected by its `.htaccess`), copy `backend/public/index.php` to `<docroot>/api/index.php`, `backend/public/.htaccess` to `<docroot>/api/.htaccess`, and set `ARION_UPLOAD_PATH` to `<docroot>/uploads`.
3. Create `backend/.env` from `.env.example` with the host database credentials, strong `ARION_APP_KEY`, `ARION_CRON_KEY`, `ARION_PUBLIC_URL`, `ARION_API_BASE_URL=https://<domain>/api/v1`, `ARION_COOKIE_SECURE=true`, and owner bootstrap variables.
4. Run migrations and create the owner through a temporary one-time deployment script (deleted immediately after use) that requires `backend/src/bootstrap.php` and calls `Migrator::migrate()` + `AuthService::createOwner(...)`, or via CLI if available.
5. Optional cron (hourly): `curl -s "https://<domain>/api/v1/cron/run?key=<ARION_CRON_KEY>" > /dev/null` to run retention and scheduled backups. Without cron, jobs show a warning until the first run.
6. Ensure PHP ≥ 8.3 with `pdo_mysql`, `sodium`, `mbstring`, `json`, `fileinfo` and `zlib`; MariaDB ≥ 10.3. `mysqldump` is used when available, with a pure-PHP SQL dump fallback.

Full guide: [`docs/deployment.md`](docs/deployment.md) · Backup/restore: [`docs/backup-recovery.md`](docs/backup-recovery.md).

---

## Dashboard experience

- **Premium dark control-center design**: deep navy surfaces, violet/electric-purple accents, subtle glass panels, controlled glows, rounded geometry, Lucide icons, Recharts visualisations. Light theme included.
- **12-section sidebar**: Overview · Applications · Analytics · Users & Sessions · Dynamic Data · Internal Ads · Our Apps · Remote Config · API & SDK · Security & Logs · Documentation · Settings — collapsible on desktop, drawer on mobile, with active-state gradients and a creator attribution card.
- **Top bar**: global search, command palette (`Ctrl/⌘ + K`), notifications dropdown, language selector (English / فارسی), theme selector (dark / light / system), single owner profile menu.
- **Bilingual**: complete English (LTR) and Persian (RTL) dictionaries with per-locale typography (Inter / Vazirmatn), logical CSS properties, mirrored layout, navigation, tables, charts and number/date formatting (`fa-IR` locale). Persian is a first-class layout direction, not a text alignment toggle.
- **Progressive disclosure**: essential info first, advanced configuration in focused modals/secondary panels, guided new-application workflow, short forms, sensible defaults, helpful empty states and inline validation errors mapped from API field errors.
- **Every statistic comes from the live API** — no hardcoded production numbers; empty states appear when there is no data yet.

---

## Environment variables

See [`.env.example`](.env.example) for the full template. Never commit a real `.env`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `ARION_APP_KEY` | yes | Encryption key for stored client keys + HMAC for IP hashing (32+ random chars) |
| `ARION_ENV`, `ARION_DEBUG` | no | `production`/`development`; never enable debug in production |
| `ARION_PUBLIC_URL`, `ARION_API_BASE_URL` | yes | Public dashboard URL and API base URL embedded in integration instructions |
| `ARION_SDK_VERSION` | no | Current SDK version reported to clients (default `1.0.0`) |
| `ARION_COOKIE_SECURE`, `ARION_SESSION_HOURS` | no | HTTPS-only session cookie, session lifetime |
| `ARION_CORS_ORIGIN` | no | Comma-separated allowed browser origins (same-origin deployments need none) |
| `ARION_CRON_KEY` | shared host | Secret for `/api/v1/cron/run` |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | yes | Database connection |
| `ARION_OWNER_USERNAME`, `ARION_OWNER_PASSWORD`, `ARION_OWNER_NAME`, `ARION_OWNER_EMAIL` | bootstrap | Single owner account seed (password is stored only as Argon2id hash) |
| `ARION_UPLOAD_PATH`, `ARION_BACKUP_PATH`, `ARION_DOCS_PATH` | no | Filesystem locations for uploads, backups, documentation |
| `ARION_MAX_BODY_KB`, `ARION_TRUST_PROXY` | no | Request body limit and proxy IP trust |

---

## Testing & verification

| Test layer | Location | Command |
| --- | --- | --- |
| Backend API end-to-end (auth, CRUD, ingestion, analytics, isolation, ads, config, records, backups, purge) | `tests/smoke_api.py` | see command above |
| Route ↔ OpenAPI consistency | `tests/verify_openapi.py` | compares registered API routes with documented paths |
| Frontend production build / type-check | `frontend` | `npm run typecheck && npm run build:static` |
| Android SDK unit tests | `android-sdk` | `./gradlew :arion-sdk:testDebugUnitTest` |
| Sample Android app compile | `android-sdk` | `./gradlew :sample-app:assembleDebug` |

Status of verification is recorded in [`docs/testing.md`](docs/testing.md). Only tests that were actually executed are marked as passing.

---

## Project status

| Area | Status |
| --- | --- |
| Backend core, migrations, auth, apps, analytics, ingestion, dynamic records, schema engine, internal ads, catalog, remote config, system health, logs, settings, backups, jobs, AI instruction generation | **Implemented & verified** — 106/106 API checks pass locally (PHP 8.3.38 / MariaDB 10.11) and on the shared-host deployment (PHP 8.5.13 / MariaDB 10.3.39) |
| Dashboard (Next.js static-exportable, EN/FA, RTL, dark/light, all sections) | **Implemented & verified** — strict TypeScript passes, static export builds, Playwright crawl passes in Persian and English locally and live |
| Android SDK (Kotlin) + sample app | **Implemented & verified** — 9/9 unit tests pass, `arion-sdk` AAR and sample APK assemble with Gradle 8.13 / AGP 8.13.0 / Kotlin 2.2.10 |
| Documentation set + OpenAPI + `AI_IMPLEMENTATION.md` | **Implemented** — 25 guides + OpenAPI (89 operations ↔ 89 routes verified in sync); served in the dashboard Docs section |
| Shared-host deployment | **Deployed & verified** to the owner's PHP + MariaDB shared host (static dashboard + `/api/v1` PHP backend, `.env` protected returning 403, HTTPS enforced, cron endpoint available) |
| On-device SDK verification | **Verified on Android 15 (API 35) emulator** against production: `ARION Sample` app connected, 7/7 modules verified, events/sessions/identify, dynamic record, error report, Remote Config 304 refresh + cache, Our Apps catalog, internal ad impression + click (CTR 100%), and all three branding variants rendered with exact wording |

---

## Design principles

1. **Powerful internally, simple to operate** — the owner sees useful information and results, not low-level configuration everywhere.
2. **One owner, no SaaS** — no signup, billing, tiers, tenants or marketplace.
3. **Two auth domains, strict isolation** — owner sessions never leave the server; client keys can only ever touch their own application's data.
4. **AI-first integration** — deterministic SDK API, copy-paste prompts, generated per-app guides, verification checklist in the dashboard.
5. **Reliability over cleverness** — no blocking network on the main thread, idempotent ingestion, cached configuration, safe defaults, graceful degradation when ARION or Tapsell is unavailable.
6. **Tapsell stays Tapsell** — ARION never fakes rewarded videos or reward verification.
7. **Documentation matches code** — OpenAPI and guides describe real, implemented endpoints only.
8. **Privacy by design** — anonymous installation ids, minimal data, hashed IPs, configurable retention, owner-triggered deletion.

---

<div align="center">

**Powered by ARION**  
**(Amiraligrr Resource & Infrastructure Operations Network)**

*founded by Amiraligrr , for everyone , everywhere*

GitHub: [github.com/amiraligrr](https://github.com/amiraligrr)

</div>
