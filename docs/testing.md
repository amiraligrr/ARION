# Testing

Only tests that were actually executed are listed as passing here. Re-run commands after changes.

## 1. Backend API end-to-end suite

File: `tests/smoke_api.py` (Python standard library only).

```bash
ARION_TEST_USERNAME='<owner>' \
ARION_TEST_PASSWORD='<owner password>' \
ARION_TEST_CRON_KEY='<cron key>' \
python3 tests/smoke_api.py http://localhost:4310/api/v1 --cleanup
```

Credentials are read from arguments or `ARION_TEST_*` environment variables — never hardcoded in the repository. `--cleanup` deletes the test apps/campaign created during the run.

Coverage (100+ assertions):

- **Auth & CSRF:** owner login, `/auth/me`, missing-CSRF rejection (`403 csrf_invalid`), wrong password (`401 invalid_credentials`).
- **Overview:** stats + health + 7-day activity.
- **Applications:** registration (App ID + `arion_pk_` key), duplicate package rejection, detail with 7 modules + default config, update, key reveal, module update, generated SVG icon, status enable/disable, role boundaries, delete with confirmation.
- **SDK connect & verification:** connect payload, dashboard verification (connected + verified modules), disabled app rejection (`403 app_disabled`), old key rejection after regeneration (`401 invalid_api_key`).
- **Events:** batch ingestion, per-item invalidation, custom events, idempotent duplicate resend, installation/session aggregates, session duration computation, events log filters.
- **Identity:** identify linking and user detail (sessions, recent events, identity links, active days, totals).
- **Remote Config:** default keys, ETag `304`, admin update + version increment, type validation, history, custom keys, SDK payload reflects updates.
- **Schemas & Records:** schema creation with all field types, duplicate schema conflict, generated docs, SDK schema listing, accepted record, validation failures (range/enum/unknown fields), unknown schema `404`, admin list, indexed + JSON field filters, search, CSV/JSON export, stats, record update re-index, compatible schema update, added optional field, record delete (via cleanup).
- **Analytics:** metrics accuracy (events, active users, sessions, app opens, durations, new installations), event breakdown, feature usage extraction, version distribution, app comparison, event focus filter, versions list.
- **Our Apps:** catalog update, SDK catalog with `is_self`.
- **Internal Ads:** campaign creation with placement caps, SDK eligibility, empty for unknown placement, idempotent impression, session cap enforcement, idempotent click, campaign stats/CTR, performance series, placements routing + Tapsell note, invalid caps rejection.
- **Error reports:** reporting, idempotency, admin listing, resolve status.
- **AI instructions:** public key/base URL/module names/mandatory branding wording/schema snippets present; markdown format.
- **Cross-app isolation:** app B cannot use app A's schema (`404 schema_not_found`), separate config, separate catalog behavior, separate users; client key rejected on owner API (`401 unauthenticated`); unauthenticated owner request rejected.
- **Platform ops:** settings read/update/validation, system health components, API logs, audit logs, manual backup creation + gzip download + delete, cron endpoint (with key) / invalid key rejection, app purge/delete with cleanup, settings restoration.

**Recorded results (executed):**

- Local Docker stack (PHP 8.3.38, MariaDB 10.11): **106 checks passed, 0 failed**.
- Shared-host production deployment (PHP 8.5.13, MariaDB 10.3.39) over HTTPS with `--cleanup`: **106 checks passed, 0 failed**; test apps and campaign deleted and settings restored afterwards.

## 2. Route ↔ OpenAPI consistency

File: `tests/verify_openapi.py`.

```bash
python3 tests/verify_openapi.py
```

- Loads `backend/routes/api.php` via PHP inside the backend container (`php bin/console routes`) or parses the route table, and compares every `METHOD /path` with `docs/openapi.yaml` paths under `servers[0].url`.
- Fails with a non-zero exit code if any implemented route is undocumented or any documented operation lacks a route.
- **Recorded result:** 89 implemented routes, 89 documented operations, **in sync**; all 25 catalog documentation files present; OpenAPI YAML parsed successfully (PyYAML).

## 3. Frontend checks

```bash
cd frontend
npm run typecheck          # tsc --noEmit (strict TypeScript)
npm run build:static       # ARION_STATIC_EXPORT=true next build (static export, 19 routes)
```

- Static export produces `out/` with `/`, `/login/`, `/apps/`, `/apps/new/`, `/apps/detail/`, `/analytics/`, `/users/`, `/dynamic-data/`, `/ads/`, `/our-apps/`, `/remote-config/`, `/api-sdk/`, `/security/`, `/docs/`, `/settings/`, `/system/` and `404.html`.
- Browser smoke (Playwright + Chromium) run twice: once against the local static export gateway with seeded test data in Persian (RTL) and English (LTR), and once against the live HTTPS deployment (login, crawl of all 13+ routes, docs page rendering). Only expected pre-login `GET /auth/me` 401 appeared; no runtime errors, no failed API calls after login.
- Translation completeness check: every literal `t("…")` key used in `src/` exists in both `en` and `fa` dictionaries (866 literal keys at verification time; plus dynamic keys for categories/config variants/statuses).

## 4. Android SDK checks

```bash
cd android-sdk
./gradlew :arion-sdk:testDebugUnitTest :arion-sdk:assembleDebug :sample-app:assembleDebug
```

**Recorded results:**

- `:arion-sdk:testDebugUnitTest` — 9 tests, 0 failures, 0 errors: event/placement name validation, property conversion + 8 KB limit, exponential backoff cap, config dot-path resolution, catalog payload parsing + relative URL resolution, exact mandatory branding wording, error envelope parsing, ISO UTC timestamps.
- `:arion-sdk:assembleDebug` — produces `arion-sdk-debug.aar` (with resources: `attrs.xml`, strings, vector mark, logo PNG).
- `:sample-app:assembleDebug` — produces `sample-app-debug.apk` integrating every module and branding variants.
- Toolchain: Gradle 8.13, AGP 8.13.0, Kotlin 2.2.10, JDK 17, compileSdk/targetSdk 36, minSdk 24.

## 5. Manual / integration verification checklist

- [x] Owner login in the browser on the live deployment (Playwright, HTTPS, Persian RTL UI).
- [x] API health endpoint operational; database connected (PHP 8.5.13 / MariaDB 10.3.39).
- [x] `backend/.env` is not publicly readable (HTTP 403).
- [x] Generated AI instructions contain only the public client key and mandatory branding.
- [x] Live API smoke test with cleanup: 106 checks passed, 0 failed.
- [x] SDK compile + 9 unit tests + sample APK assembly (Gradle 8.13 / AGP 8.13.0 / Kotlin 2.2.10).
- [x] Static dashboard build + route crawl in both languages (local and live).
- [x] Documentation page on the live deployment renders `AI_IMPLEMENTATION.md` from `GET /api/v1/docs/ai-implementation`; `/api/v1/openapi.yaml` returns 200.
- [x] **On-device SDK session against production (executed)** — see section 6 below.
- [x] Sample app registered in production as `ARION Sample` (`com.amiraligrr.arion.sample`, catalog-hidden) with a hidden `wheel_spin` schema and an internal `home_native` campaign, exercised on an Android 15 (API 35) emulator.

## 6. On-device verification (executed)

The sample APK was rebuilt with the public client key of the production `ARION Sample` application (key passed via Gradle property at build time, never committed) and installed on an Android 15 emulator (`adb` device `127.0.0.1:6555`).

| Check | Observed result |
| --- | --- |
| SDK initialization & handshake | `POST /sdk/connect` → 200; dashboard shows **Connected**, SDK `1.0.0`, app `v1.0.0`; **7/7 modules verified** (`analytics, records, our_apps, ads, remote_config, branding, error_reports`), pending 0. |
| App UI | `ARION Sample App` launched; `initialized=true`, installation UUID `47d89aea-…`, session id present, branding **FULL**, **COMPACT** and **LOGO** components rendered with the exact mandatory attribution. |
| Automatic session events | `session_start`, `app_open` on launch; `session_end`, `app_close` on backgrounding (2 sessions / 10 events total after two launches). |
| Custom events | Tapping “Track screen_view (home)” and “Track custom event” produced `screen_view` and `button_click` events with properties in the dashboard Events log. |
| Identify | `user-12345` linked; Users & Sessions shows the installation with 2 sessions, 10 events, active days 1. |
| Dynamic record | `ARION.record("wheel_spin", …)` → `POST /sdk/records` 201; record displayed in Record Explorer, automatically linked to `user-12345`, with `reward_value=12.5`, `is_bonus=true`. |
| Error report | `ARION.reportError(...)` → `POST /sdk/errors` 201; `Sample handled exception` appeared in Error Reports (then marked resolved). |
| Remote Config | After handshake `GET /sdk/config` returned config; subsequent refresh returned **304 Not Modified** (ETag); cached values readable offline; config refresh/cached read buttons worked. |
| Our Apps | “Load Our Apps catalog” → `GET /sdk/our-apps` 200; cached catalog available offline. |
| Internal Ads | “Load internal ad (home_native)” → `GET /sdk/ads` 200; dialog rendered title/description; impression and click recorded; campaign stats show **impressions 1, clicks 1, CTR 100%**. |
| Tapsell separation | No Tapsell code involved; only the `arion`-routed `home_native` placement was requested. |

After verification the error report was marked resolved; the `ARION Sample` application (with its real SDK data) remains registered so the production dashboard shows live, genuine data on first login.

## 7. Performance notes

- Backend analytics queries use composite date indexes, pagination and capped exports; event ingestion batches inside transactions; DB access uses prepared statements.
- Dashboard uses static export + lightweight client bundle; charts render client-side from API JSON; no server-side rendering runtime required on shared hosting.
- Rate limiter uses primary-key upserts (no full table scans); retention/cron cleans rate limits, expired sessions and old logs.
