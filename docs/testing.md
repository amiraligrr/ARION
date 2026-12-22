# Testing & Verification

Only tests that were actually executed are listed as passing here. Re-run commands after changes.

## Current upgrade verification summary (executed in this workspace)

| Suite | Command | Result |
| --- | --- | --- |
| Platform API smoke/security | `python3 tests/smoke_api.py http://localhost:4310/api/v1 <owner> <password> --cleanup` | **106 checks passed, 0 failed** (local PHP 8.3.38 / MariaDB 10.11) |
| Identity / OAuth / gamification / support e2e | `python3 tests/identity_oauth_test.py http://localhost:4310/api/v1` (local `ARION_ENV=development`, `ARION_SMS_PROVIDER=log`) | **125 checks passed, 0 failed** |
| Route ↔ OpenAPI sync | `python3 tests/verify_openapi.py` | **163 implemented routes ↔ 163 documented operations**, all **29** docs catalog files present, in sync |
| Frontend typecheck | `cd frontend && npx tsc --noEmit` | passed (no errors) |
| Frontend static export | `cd frontend && npm run build:static` | **37 static HTML pages generated** + `robots.txt`, `sitemap.xml`, `manifest.webmanifest`, `brand/arion-og.jpg` |
| Browser UI crawl before visual redesign (Playwright) | landing EN/FA, registration OTP, 9 portal pages, ticket flow, privacy switches, consent screen, 18 owner routes | **44 checks passed, 0 failed** |
| Browser verification after Signal / Editorial redesign (Playwright) | landing copy EN/FA + RTL, no developer/technical copy, no Persian nickname transliteration, official branding exactly once in footer, SEO meta/OG/JSON-LD, robots/sitemap/manifest/OG assets, registration → portal, portal routes, owner login/routes, noindex metadata, cleanup | **34 checks passed, 0 failed**; zero uncaught errors / unexpected console errors; screenshots reviewed for dark/light/FA/mobile/owner |
| Browser verification after hybrid v1.2 (glass user skin + classic admin) | glass backdrop-filter cards, gradient buttons, visible header icon controls, light/dark palette, admin has no `.user-skin` and keeps gradient nav/banner, landing EN/FA, footer-only branding, SEO, registration → portal → owner crawl | **36 checks passed, 0 failed**; screenshots reviewed for landing EN dark/light, FA, mobile, register glass, admin login/overview |
| Production deploy with MeliPayamak | `scripts/deploy_shared.py` with SMS credentials passed via runtime env only (never committed/printed) | setup response `sms: {provider: melipayamak, configured: true}`; production `.env` returns 403; no test SMS sent |
| Live production verification (hybrid UI) | Playwright landing/SEO/admin checks | **9/9 passed** — live glass user skin + backdrop blur, visible icons, SEO metadata, classic admin console styling (no user-skin, gradient nav), owner overview renders, zero page errors |
| Android SDK unit tests | `cd android-sdk && ANDROID_HOME=... ./gradlew :arion-sdk:testDebugUnitTest` | **13 tests, 0 failures, 0 errors** |
| Android SDK + sample build | `./gradlew :arion-sdk:assembleDebug :sample-app:assembleDebug` | BUILD SUCCESSFUL (AAR + sample APK) |
| Docs | All 4 new guides written; `AI_IMPLEMENTATION.md`, authentication/users/security/error codes/deployment/testing/README updated | files exist, OpenAPI check passes |
| Production deploy | Backup `id=2` (28,876 bytes gzip) downloaded to `/tmp/opencode/arion_backup_pre_upgrade.gz`; `scripts/deploy_shared.py` uploaded backend/docs/static site, ran migrations 007+008, preserved keys | setup response ok (`backup_writable/upload_writable/support_writable=true`), cron 200 |
| Production verification | Post-deploy API+Playwright checks | **106/106 production smoke checks passed**; discovery/JWKS 200; owner login 200; overview apps=1, identity accounts=0, oauth_clients=1; docs 29 incl. new 4; `503 sms_not_configured` for OTP; `.env`/support/logs 403; live owner routes (identities/sso/consents/gamification/support/docs/apps) render; legacy `/apps/` redirects to `/owner/apps/` (then owner login when signed out); no uncaught page errors |
| Post-redesign production verification | Live Playwright landing/SEO/owner checks after deploying Signal/Editorial frontend | **18/18 checks passed** — consumer landing EN/FA, no developer/technical section, no Persian nickname transliteration, official attribution exactly once (footer), SEO metadata/JSON-LD/OG image/robots/sitemap/manifest 200, owner noindex, owner routes render, zero page errors |

## 1. Platform API smoke/security suite

File: `tests/smoke_api.py` (Python standard library only).

```bash
ARION_TEST_USERNAME='<owner>' \
ARION_TEST_PASSWORD='<owner password>' \
ARION_TEST_CRON_KEY='<cron key>' \
python3 tests/smoke_api.py http://localhost:4310/api/v1 --cleanup
```

Credentials are read from arguments or `ARION_TEST_*` environment variables — never hardcoded in the repository. `--cleanup` deletes the test apps/campaign created during the run.

Coverage (106 assertions): owner auth/CSRF, overview, application registration/update/key rotation/status/modules/IaC, SDK connect/verification, events/batching/idempotency/sessions, identify, remote config/ETag/validation/history, schemas/records/validation/filters/export/stats/update, analytics metrics/focus/compare/versions, Our Apps, internal ads eligibility/caps/idempotency/CTR/placements, error reports, AI instructions (including branding), cross-app isolation, admin/client boundaries, platform ops/settings/health/logs/backups/cron/purge/delete.

**Recorded result (post-upgrade):** Local Docker stack: **106 checks passed, 0 failed**. Shared-host production (PHP 8.5.13 / MariaDB 10.3.39) after upgrade + migrations 007/008: **106 checks passed, 0 failed** (`--cleanup`; test app/campaign deleted, 404 after delete).

## 2. Identity, OAuth/OIDC, portal, gamification & support e2e

File: `tests/identity_oauth_test.py`.

```bash
# Requirements: ARION_ENV=development and ARION_SMS_PROVIDER=log locally.
# Production intentionally returns 503 sms_not_configured, so this suite is dev-only.
ARION_TEST_USERNAME='<owner>' \
ARION_TEST_PASSWORD='<owner password>' \
python3 tests/identity_oauth_test.py http://localhost:4310/api/v1
```

Coverage (125 assertions):

- owner login regression + overview identity/usage stats blocks;
- app registration provisions OAuth client + default redirect URI; owner client scope/redirect update + invalid redirect rejection; client listing;
- account lookup, invalid phone validation, OTP request (dev debug code), resend cooldown (`429 otp_cooldown`), wrong OTP attempts remaining, correct OTP single-use verification token, registration cookie/session/privacy, token single-use, duplicate username rejection, `account_exists` for existing phone;
- missing-CSRF user write rejected (`403 csrf_invalid`), profile update + avatar upload/serving, privacy updates, password change revoking other sessions, OTP password reset flow;
- logout + login with phone/password, wrong password rejection, session list/revoke, revoked session rejected;
- OIDC discovery fields, JWKS RSA key, unauthenticated authorize → login redirect with return, unregistered redirect URI rejected without redirect, disallowed scope/missing PKCE/implicit flow redirect errors with state, logged-in authorize → consent redirect, consent-info app/scopes/user, deny returns `access_denied`, approve returns code + state;
- PKCE wrong verifier rejected, valid authorization_code exchange returns `ar_at_`/`ar_rt_`/`id_token`, code single-use, RS256 signature verified against JWKS with `kid`, ID token claims (`iss/aud/nonce/sub/exp/preferred_username/name`), phone omitted without `phone` scope, userinfo scoped claims + absolute picture, missing token 401;
- second app pairwise `sub` differs, phone returned only with explicit `phone` scope, silent SSO with existing consent issues new code;
- SDK `/sdk/connect` advertises OAuth client; access token from app A rejected by app B client key (`token_audience_mismatch`); invalid bearer rejected; `/sdk/identity/link` links installation and returns claims/user;
- owner creates achievements (app-scoped & global property rule) and point rule (daily limit); SDK events award rule points (daily limit enforced 4th open not awarded), duplicate event resend awards nothing; both achievements unlock once with timestamps/app attribution; points balance 95, ledger sources; portal session reads same points; owner ledger filter + manual adjustment (+10 → 105); achievements list `unlocked_count`; update achievement;
- global leaderboard includes opted-in user only, no phone numbers; weekly per-app leaderboard; owner snapshots created (3 periods); owner leaderboard; opt-out removes user immediately; re-opt-in;
- portal connected apps (permissions/usage) + overview aggregation + activity endpoint (daily/per-app/sessions/events/availability flag); owner identity overview + active users; analytics authenticated vs anonymous split;
- support: OAuth-bearer ticket creation with app inferred + PNG attachment, user attachment download via bearer, cross-user ticket access 404, portal reply reopens, owner inbox sees ticket + status counts, owner reply sets answered, priority update, owner attachment download, close rejects new user reply (`409 ticket_closed`), unsupported attachment type rejected (422);
- refresh token rotation returns new pair; reusing old refresh token detected and rejects, and revokes the whole family incl. new access token; access token revocation invalidates userinfo; unknown token revoke 200; silent SSO new code → refresh; revoking refresh invalidates linked access; SDK unlink; disconnect revokes access immediately + removes connected app + forces consent again + rejects refresh;
- owner account search/detail (no password_hash exposure), consents list + owner revoke invalidates tokens, suspend blocks login, activate, owner revoke sessions, owner revoke tokens, signing key rotation (old retired in JWKS, new active), auth events audit log, status filter;
- OIDC logout with registered post-logout redirect + clears session; deletion request with grace days + sign-out; owner delete requires exact typed username; permanent delete removes account (404 afterwards).

**Recorded result:** Local Docker stack: **125 checks passed, 0 failed**.

## 3. Route ↔ OpenAPI consistency

```bash
python3 tests/verify_openapi.py
```

- Loads `backend/routes/api.php`, compares every `METHOD /path` with `docs/openapi.yaml` operations under `/api/v1`; also checks every `DocsService` catalog file exists.
- **Recorded result:** 163 implemented routes, 163 documented operations, **in sync**; all 29 catalog documentation files present.

## 4. Frontend checks

```bash
cd frontend
npx tsc --noEmit
npm run build:static
```

- Static export generated 37 HTML pages (including `/`, `/login/`, `/account/{register,login,forgot-password,consent}/`, 9 `/portal/*` routes, 18 `/owner/*` routes, 404) plus SEO assets (`robots.txt`, `sitemap.xml`, `manifest.webmanifest`, `brand/arion-og.jpg`).
- Visual system: hybrid v1.2 — owner/admin console keeps classic ARION v1.0 deep-navy/violet glass styling (gradient welcome banner, violet active nav, classic panels/buttons). User-facing surfaces (landing, account/auth, portal) use `.user-skin`: animated aurora background, frosted glass cards with `backdrop-filter`, gradient primary buttons/headlines, pill chips/inputs and dark/light palettes. Public landing remains consumer-facing only (no developer section, no OAuth/PKCE/code/endpoint copy), states that only apps owned and built by Amiraligrr are covered by ARION, and shows official attribution once in the footer. SEO includes per-route metadata, canonical, Open Graph/Twitter cards, JSON-LD, sitemap, robots, manifest and noindex owner/portal routes.
- Playwright Chromium verification (local static gateway `http://localhost:4300` proxying API, 34 checks passed after redesign / 44 before):
  - landing renders EN + FA RTL, hero, exact branding and catalog section;
  - user registration via UI: phone lookup → OTP (dev code shown) → verify → profile + leaderboard opt-in → creates account, lands on portal overview, cookie/session works;
  - all 9 portal pages render, mobile bottom nav has 9 destinations, portal overview greeting shows real name, mobile bottom nav positioned within viewport;
  - support ticket created via UI, detail opens with `?ticket=ID`, reply appears, ticket closed/user cleaned up afterwards;
  - privacy switches rendered, profile form renders;
  - owner login redirects to `/owner/`; all 18 owner routes render (existing 13 moved pages + identities, sso, consents, gamification, support) with no 404 text and no uncaught page errors;
  - OAuth consent page reached via `/api/v1/oauth/authorize` with PKCE test app shows app name, scopes (`openid`, `profile`) and Allow/Deny buttons; test app cleaned up via delete API;
  - screenshots saved in `/tmp/opencode/` (landing EN, mobile landing, portal overview, portal mobile, consent, owner identities, owner gamification).
- **Recorded result:** 44 browser checks passed, 0 failed. Console contained only expected pre-login 401 resource responses (`/auth/me` on public pages, `/account/me` on login page); no uncaught exceptions.
- Note: existing i18n dictionary completeness remains valid; new public/account/portal pages use inline EN/FA copy.

## 5. Android SDK checks

```bash
cd android-sdk
ANDROID_HOME=<android-sdk> ./gradlew :arion-sdk:testDebugUnitTest :arion-sdk:assembleDebug :sample-app:assembleDebug
```

**Recorded results:**

- `:arion-sdk:testDebugUnitTest` — **13 tests, 0 failures, 0 errors**:
  - previous 9 coverage (event/placement validation, property conversion + 8 KB limit, exponential backoff cap, config dot-path resolution, catalog payload parsing + relative URL resolution, exact mandatory branding wording, error envelope parsing, ISO UTC timestamps);
  - new 4: PKCE RFC 7636 test vector (`dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk` → `E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM`), pure-Kotlin base64url without padding, verifier/state/nonce shape; authorization URL builder (parameters/encoding/PKCE S256) + redirect parser (valid code/state, exact scheme rejection, error=access_denied); OAuth config JSON round-trip from `/sdk/connect`; identity model parsing (`ArionUser` userinfo/merge, `ArionAchievement` progress, `ArionPointsSummary`, `ArionSupportTicket`).
- `:arion-sdk:assembleDebug` — `arion-sdk-debug.aar` built.
- `:sample-app:assembleDebug` — `sample-app-debug.apk` built with manifest `launchMode=singleTask`, redirect intent-filter `arion-com.amiraligrr.arion.sample://oauth/callback`, and UI buttons for Login with ARION, current user, achievements, points, sample ticket, logout; `onCreate`/`onNewIntent` forward intents to `ARIONIdentity.handleRedirect`.
- Toolchain: Gradle 8.13, AGP 8.13.0, Kotlin 2.2.10, JDK 17, compileSdk/targetSdk 36, minSdk 24.

## 6. Manual / integration verification checklist

Pre-upgrade items (already executed and preserved): owner login, API health, backend `.env` 403, AI instructions public-key-only, SDK unit tests + sample APK, static dashboard crawl, docs rendering, on-device emulator run against production (sample app 7/7 modules, events/sessions/identify, dynamic record, error report, remote config 304, catalog, internal ad impression/click, branding variants).

Upgrade items:

- [x] Local identity e2e suite 125/125 with dev log SMS provider.
- [x] Local platform smoke suite 106/106 after upgrade (existing 89 routes preserved).
- [x] OpenAPI sync check 163/163 + all docs catalog files present.
- [x] Frontend typecheck + static export + 44-check Playwright crawl (EN/FA, desktop/mobile, account/portal/consent/owner).
- [x] Android SDK 13/13 unit tests + AAR + sample APK with ARIONIdentity.
- [ ] Production MeliPayamak SMS delivery — blocked on owner-supplied credentials; production OTP expected to return `503 sms_not_configured` until configured (no simulated SMS).
- [ ] Production shared-host cron — needs one-time hosting panel setup for `/api/v1/cron/run?key=…`.

## 7. On-device verification (pre-upgrade baseline, executed earlier)

The 1.0.0 sample APK was built with the production `ARION Sample` public client key and installed on an Android 15 (API 35) emulator: `POST /sdk/connect` 200, 7/7 modules verified, `session_start`/`app_open`/`session_end`/`app_close`, custom events, identify `user-12345`, `wheel_spin` record 201, error report, remote config ETag 304, catalog, internal ad impression/click (CTR 100%), branding FULL/COMPACT/LOGO exact wording. After verification the error report was marked resolved; the `ARION Sample` app remains registered. The new `ARIONIdentity` login flow is covered by local OAuth e2e + SDK unit tests and is ready for on-device production verification after deploy (requires a real user OTP; production returns `503 sms_not_configured` until MeliPayamak credentials are supplied).
