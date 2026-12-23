# ARION Architecture

## 1. Overview

ARION is a single-owner platform and connected end-user ecosystem for the Android apps covered by ARION. It combines:

1. **Public website + published app catalog** (`/`) for visitors.
2. **ARION end-user accounts & user portal** (`/account/*`, `/portal/*`) with phone + OTP identity, OAuth 2.0/OIDC “Login with ARION”, connected apps, activity, achievements, points, leaderboard, support, profile/privacy and security.
3. **Owner console** (`/login`, `/owner/*`) for Amiraligrr only — applications, analytics, dynamic data, internal ads, catalog, remote config, API/SDK docs, identity accounts, SSO/OAuth, consents, gamification, support, security/logs, docs, settings and system health.
4. **REST API** (`/api/v1/*`) in PHP 8.3+ with zero Composer runtime dependencies, MariaDB 10.3+ compatibility and versioned SQL migrations (001…008).
5. **Android SDK** (Kotlin, zero third-party runtime dependencies) with analytics/records/remote config/ads/catalog/branding/errors plus `ARIONIdentity` PKCE login, token refresh, userinfo, achievements/points/support and installation linking.

## 2. Component diagram

```
Visitors / End users                    Android apps (Kotlin/Java)                 Owner (Amiraligrr)
      │                                        │                                         │
      ▼                                        ▼                                         ▼
Next.js static export (same origin)     ARION Android SDK                         /login → /owner/*
 / · /account/* · /portal/*             X-ARION-Key (public)                      arion_session cookie + CSRF
 i18n EN/FA · hybrid UI                    PKCE browser flow
 arion_user_session cookie + CSRF        ARIONIdentity (ARION / userinfo / link)
      │                                        │                                         │
      └──────────────────────────┬─────────────┴─────────────────────────────────────────┘
                                 ▼
                  /api/v1/*  PHP front controller (public/index.php)
                  ├─ Middleware::owner()       (owner session + CSRF)
                  ├─ Middleware::user()        (user session + CSRF)
                  ├─ Middleware::userOrBearer()(user session OR OAuth bearer)
                  ├─ Middleware::client()      (X-ARION-Key → application)
                  ├─ Middleware::loginThrottle()
                  ├─ RateLimiter / Env / Settings / Database (PDO)
                  ▼
             Controllers ──► Services ──► MariaDB 10.3+
             AccountController       IdentityService (users, OTP, sessions, privacy, admin)
             OAuthController         OAuthService (clients, codes, tokens, JWKS, consent, discovery)
             MeController            GamificationService (rules, ledger, achievements, leaderboard)
             SdkController           SupportService (tickets, messages, private attachments)
             IdentityAdminController PortalService (overview, connected apps, activity)
             GamificationAdminController SmsService (MeliPayamak / dev log)
             SupportAdminController  App/Analytics/Ingest/Schema/Record/Ad/Catalog/Config/Backup/Job/Docs…
                                 │
                                 ▼
             Storage: uploads (public), backups (private), support attachments (private), logs (dev SMS only)
```

## 3. Backend architecture

- **Front controller** `backend/public/index.php` loads PSR-4 autoloader/bootstrap, routes via `backend/routes/api.php` (163 routes), emits JSON/redirect/file responses with security headers and request id.
- **Core** (`backend/src/Core`): `Router`, `Request` (owner/user/oauth context), `Response` (JSON/data/paginated/file/text/redirect), `Database` (PDO prepared statements + transactions), `Validator`, `Env`, `Settings` (DB settings groups with defaults), `RateLimiter`, `Crypto` (libsodium secretbox, HMAC), `Migrator`, `ApiException`.
- **Middleware** (`Core/Middleware.php`): owner auth + CSRF, user session + CSRF, userOrBearer, client key resolution, login throttling. Request carries `$owner`, `$user`, `$userSession`, `$oauth`, `$oauthClient`.
- **Services**:
  - Existing platform services: `AppService`, `AnalyticsService`, `IngestService`, `SchemaService`, `RecordService`, `AdService`, `CatalogService`, `RemoteConfigService`, `ErrorService` (inside controllers), `BackupService`, `JobService`, `HealthService`, `AuditService`, `NotificationService`, `IntegrationDocService`, `DocsService`.
  - Identity/ecosystem services (upgrade):
    - `IdentityService` — phone normalization, OTP creation/verify, registration, login/lockout, sessions, profile/avatar, privacy, password change/reset, deletion request + purge, admin listing/detail/status, overview metrics.
    - `OAuthService` — clients, authorize validation, consent, code issue/exchange, token issue (access/refresh/id_token), refresh rotation + reuse detection, bearer authentication, userinfo claims, pairwise sub, revocation, logout redirect validation, JWKS/signing key management, discovery.
    - `SmsService` — MeliPayamak adapter + restricted dev log provider; production never simulates SMS.
    - `GamificationService` — achievement/point-rule validation & CRUD, server-side event evaluation, ledger, points summary, manual adjustment, leaderboard with opt-in & snapshots.
    - `SupportService` — ticket/message/attachment validation/storage/access for user/bearer/owner flows.
    - `PortalService` — user overview aggregation, connected apps, activity with explicit availability semantics, public app catalog, disconnect.
- **Migrations** `backend/database/migrations/001…008` run sequentially, tracked in `schema_migrations`. 007 adds identity/OAuth tables + `installations.arion_user_id` + `audit_logs.actor_type` extension + backfills OAuth clients. 008 adds achievements/point rules/ledger/snapshots/support tables. Both are additive, MariaDB 10.3 compatible.
- **Jobs** (`worker` container or `/api/v1/cron/run?key=…`): retention cleanup (including expired verifications/OAuth codes/tokens, stale user login attempts, expired deletion purges), scheduled backups, daily leaderboard snapshots.
- **Docs** served by `DocsService` from `ARION_DOCS_PATH`; OpenAPI served at `/api/v1/openapi.yaml`; per-app AI instructions generated by `IntegrationDocService` (now includes ARION Identity integration).

## 4. OAuth/OIDC & identity data flow

```
App (SDK)            Browser                     ARION frontend/API                  DB
   │ login()             │                                │                          │
   │──open auth URL─────►│ /api/v1/oauth/authorize        │                          │
   │                     │───────────────────────────────►│ validate client/PKCE     │
   │                     │◄──redirect /account/login or /account/consent             │
   │                     │ user signs in + approves       │ POST /oauth/consent      │
   │                     │───────────────────────────────►│ upsert consent/connection│
   │                     │◄──redirect app://callback?code&state                     │
   │◄─handleRedirect─────│                                │                          │
   │ POST /oauth/token (code + verifier) ───────────────►│ verify PKCE/consent      │
   │◄─ access, refresh, id_token ────────────────────────│ issue hashed tokens      │
   │ GET /oauth/userinfo (Bearer) ──────────────────────►│ scoped claims (pairwise) │
   │ POST /sdk/identity/link (X-ARION-Key + Bearer) ────►│ link installations       │
   │                     │                                │                          │
   │ POST /sdk/events (X-ARION-Key) ────────────────────►│ ingest + gamification    │
   │◄─ 200 accepted ─────────────────────────────────────│ rules evaluation         │
```

Event ingestion evaluates achievement/point rules only for installations with `arion_user_id`, inside a try/catch so gamification failures never break event acceptance. Duplicate event ids are rejected before evaluation and ledger idempotency keys prevent double awards.

## 5. Frontend architecture (Next.js App Router, static export)

- **Hybrid design system v1.2** (`frontend/src/app/globals.css`): the base tokens/components preserve the classic ARION v1.0 deep-navy/violet glass admin console; a scoped `.user-skin` layer (public landing, account pages, user portal) overrides tokens and components with an aurora-glass Gen-Z look — animated aurora background, frosted glass panels with `backdrop-filter`, gradient buttons/headlines, pill chips/inputs/controls and dark/light palettes. Pre-paint theme/language script in `layout.tsx` sets `data-theme`, `lang`, `dir` before hydration.
- **Providers**: `I18nProvider` (EN/FA dictionaries + RTL/LTR, `arion_lang`), `ThemeProvider` (dark/light/system, `arion_theme`), `ToastProvider`, owner `AuthProvider` (`/auth/me`, owner CSRF, `arion:unauthorized`).
- **API client** (`src/lib/api.ts`): same-origin `/api/v1`, JSON envelope parsing, `ApiError` with field errors, dual CSRF tokens by domain path, separate unauthorized events for owner vs user domains, `downloadFile`, `copyText`, `readFileAsDataUrl`.
- **Routes**:
  - `/` public landing (consumer-focused and minimal: hero, `/public/apps` catalog, compact ARION tools rows for benefits and steps, compact borderless lower account summary/CTAs; `Powered by ARION`, the expanded acronym `ARION (Amiraligrr Resource & Intelligence Operations Network)`, the `founded by Amiraligrr for everyone , everywhere` line with bold Amiraligrr and the GitHub link `https://github.com/amiraligrr` in the footer bottom bar, and no developer section or technical endpoints). Metadata, Open Graph/Twitter cards, JSON-LD, robots.txt, sitemap.xml and web manifest provide SEO.
  - `/login` owner sign-in → `/owner/`.
  - `/account/login`, `/account/register` (step-by-step phone → OTP → name → required gender → account), `/account/forgot-password`, `/account/consent` (OAuth consent).
  - `/portal/*` (layout `PortalShell` with session bootstrap, desktop sidebar, mobile bottom nav, 9 pages: overview, apps, activity, achievements, points, leaderboard, support, settings, security).
  - `/owner/*` (existing pages moved: overview, apps, apps/new, apps/detail, analytics, users, dynamic-data, ads, our-apps, remote-config, api-sdk, security, docs, settings, system + new identities, sso, consents, gamification, support). Each page renders inside `AppShell` (sidebar groups: control/identity/ecosystem/platform, topbar notifications/theme/lang/command palette/profile), all links updated to `/owner/*`.
- **Bilingual**: full dictionary for original console; new public/account/portal pages use inline EN/FA helpers so the entire surface is bilingual without bloating typed dictionaries. Nickname is always written in Latin script (`Amiraligrr`), never transliterated in Persian. RTL logical properties used throughout.
- **Static export** (`next build` with `ARION_STATIC_EXPORT=true`) → `frontend/out/`, served by nginx static (local) or Apache shared hosting with SPA fallback rewriting in root `.htaccess`.

## 6. Deployment topology

```
Shared host document root
├─ index.html, account/, portal/, owner/, login/, _next/, brand/, icon.png   (frontend/out)
├─ .htaccess                        HTTPS + OpenID discovery rewrite + SPA/API rules
├─ api/index.php + api/.htaccess    backend front controller + routing
├─ uploads/                         public images (PHP disabled)
└─ backend/                         protected by .htaccess (deny all)
   ├─ .env                          runtime config (never committed)
   ├─ src/, routes/, database/, bin/
   └─ storage/{backups,logs,support} private data
```

Local development: Docker Compose with MariaDB 10.11, PHP 8.3 Apache backend, background worker, and a static nginx preview gateway proxying `/api` and `/uploads`. Production runs on shared hosting PHP 8.5 + MariaDB 10.3 with static frontend assets.

## 7. Key design decisions

- **Additive upgrade**: all 89 original API routes and their contracts remain intact; new tables/migrations are additive and backfill defaults for existing apps.
- **Server truth**: points/achievements/leaderboard eligibility derive only from server-side evaluation and stored consent/privacy.
- **Public clients only**: no OAuth secret can leak because none exists; PKCE S256, exact redirect matching, pairwise subjects and rotating refresh tokens provide the protection.
- **Separate auth domains**: owner, app client and end-user credentials are isolated at middleware, request context, frontend token storage and cookie level.
- **No phone exposure**: phone appears only in userinfo when explicit `phone` scope granted, in owned user-facing account screens, and in owner-only admin views.
- **Production SMS honesty**: missing credentials produce an explicit 503 instead of simulated success; dev log provider is fenced by `ARION_ENV`.
- **Zero runtime dependencies**: PHP backend, Kotlin SDK and minimal Docker stack keep shared-hosting compatibility and auditability high.
