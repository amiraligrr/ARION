# ARION Security

This document describes the security model, trust boundaries, implemented controls and operational requirements of ARION after the identity/ecosystem upgrade.

## 1. Trust boundaries & authentication domains

ARION enforces three strictly separate credential domains:

| Domain | Credential | Scope | CSRF |
| --- | --- | --- | --- |
| **Owner** | `arion_session` HttpOnly cookie (`owners`, `owner_sessions`) | `/api/v1/auth/*`, `/dashboard/*`, `/apps/*`, `/analytics/*`, `/identity/*`, `/achievements*`, `/point-rules*`, `/points/*`, `/leaderboard*`, `/support/*`, `/security/*`, `/system/*`, `/settings`, `/backups*`, `/docs*` | Required on every state-changing request (`X-CSRF-Token` matched to owner session) |
| **App client** | Public key `X-ARION-Key: arion_pk_…` | `/api/v1/sdk/*` only | Not applicable (no cookies/browser session) |
| **ARION end-user** | `arion_user_session` HttpOnly cookie **or** OAuth bearer `ar_at_…` | `/api/v1/account/*` (session), `/api/v1/me/*` (session or bearer), `/api/v1/oauth/consent` (session) | Required for session-authenticated state-changing requests, using the **user** CSRF token (never the owner token) |

Guarantees:

- Owner middleware only accepts a valid owner session + CSRF; user cookies/tokens never authorize owner routes.
- User middleware only accepts the user session cookie (+ CSRF on writes) or an active OAuth bearer token bound to an active client/app/user/consent; owner cookies/tokens never authorize user routes.
- Client middleware derives `application_id` exclusively from the SHA-256 lookup hash of the key; client-supplied app ids are ignored or validated against the key's app.
- Access tokens are audience-bound. `/sdk/identity/link` and `/sdk/identity/unlink` require both the app's `X-ARION-Key` and an access token issued to the same application; otherwise `403 token_audience_mismatch`.
- Frontend `src/lib/api.ts` stores separate owner/user CSRF tokens, selects by path (`/account/*`, `/me/*`, `/oauth/consent` use the user token), and never dispatches the owner unauthorized redirect for user-domain 401 responses.

## 2. Password & credential storage

- Owner and end-user passwords: `PASSWORD_ARGON2ID` with `password_needs_rehash` upgrading. Passwords never logged or stored in plaintext.
- Session tokens (owner and user): 256-bit random, stored only as SHA-256, transmitted in `HttpOnly`, `SameSite=Lax` cookies; `Secure` enforced when configured (`ARION_COOKIE_SECURE=true`) or HTTPS detected.
- Public client keys: stored as SHA-256 lookup hash plus libsodium secretbox ciphertext (`ARION_APP_KEY`); reveal/rotate only by authenticated owner; rotation invalidates old key immediately.
- OAuth authorization codes, access tokens and refresh tokens: only SHA-256 hashes stored; plain values returned once. Prefixes `ar_ac_`, `ar_at_`, `ar_rt_` aid recognition/revocation hygiene but are not secrets by themselves.
- OAuth signing private keys: RSA-2048 generated with OpenSSL; PEM encrypted at rest with libsodium secretbox; public keys stored for JWKS. Never exposed by any API. API responses only include public JWK fields (`kty`, `use`, `alg`, `kid`, `n`, `e`).
- MeliPayamak credentials live only in server `.env`, never in database, API responses, logs, repo or Android apps.

## 3. OTP & phone verification

- Phone numbers normalized to E.164; invalid numbers rejected with `422 validation_error`.
- 6-digit codes generated with `random_int` (CSPRNG), stored as HMAC-SHA256(`ARION_APP_KEY`, phone|purpose|code). Codes are single-use, expire (default 5 min), have max wrong attempts (default 5) and resend cooldown (default 60 s).
- Per-phone hourly limit and per-IP hourly limit (`3×` phone limit) enforced from `phone_verifications`. Additional endpoint-level IP rate limits (`RateLimiter`) protect OTP/login/lookup/register/reset.
- Verification tokens are random 256-bit values; only their hash is stored; consumed atomically in registration/reset; a second use fails with `422 verification_required`.
- Registration for an existing phone returns `409 account_exists`; login uses generic `401 invalid_credentials` for both unknown phone and wrong password.
- SMS provider `log` is allowed **only** when `ARION_ENV != production`. In production without MeliPayamak credentials, OTP requests return `503 sms_not_configured` — no simulated SMS path exists in production. `SmsService::isConfigured` and `devCodeEnabled` both check production status.
- `debug_code` is only added to OTP API responses when `SmsService::devCodeEnabled()` (log provider and non-production). The `autofill` flag reflects `identity.otp_debug_autofill` in that mode; frontend forms only prefill from `debug_code` when `autofill` is true. Production responses never include `debug_code`; auto-fill there can only come from the owner-enabled on-screen mode (`onscreen_code`). Non-production environments without a configured SMS provider auto-fall back to on-screen verification; production requires the explicit owner toggle.

## 4. OAuth 2.0 / OpenID Connect hardening

| Control | Implementation |
| --- | --- |
| Grant types | Only `authorization_code` and `refresh_token`. Implicit and password grants rejected (`unsupported_grant_type`). |
| PKCE | Base64url 43–128 char verifier required; `code_challenge_method` must be exactly `S256`; challenge verified with constant-time `hash_equals` against `BASE64URL(SHA256(verifier))`. Plain/missing challenge rejected. |
| Public clients | No client secret for Android clients; token/revoke endpoints authenticate the public client by `client_id` and enforce code/refresh token binding to that `client_db_id`. No `client_secret` field exists in schema or SDK. |
| Redirect URI | Exact string matching against registered URIs for the client. Redirect validation errors before a trusted redirect URI is known return JSON error directly (no redirect). Owner-configured URIs are allow-listed to safe URI schemes (max 10, max 500 chars, no whitespace/fragment, rejects `javascript`, `data`, `vbscript`, `file`). Post-logout redirect also exact-matched. |
| Scopes | Requested scopes must be known, allowed for the client, contain `openid`, and be covered by active user consent. Refresh narrows scopes by intersection with current consent and allowed scopes. |
| State / nonce | State echoed on authorize redirect and validated by SDK in constant time; nonce included in ID token; authorization code bound to redirect URI, scopes, nonce, challenge, auth_time and 5-minute expiry. |
| Authorization codes | Single-use (`consumed_at` updated transactionally with `FOR UPDATE`), hashed at rest; replay returns `invalid_grant`. |
| ID tokens | RS256 with `kid`, verified against public JWKS; `iss`, `aud=client_id`, `exp`, `iat`, `auth_time`, optional `nonce`. Keys rotate with old key kept retired in JWKS. |
| Pairwise subject | `sub_` + HMAC-SHA256(`ARION_APP_KEY`, `user.public_id|client_id`) truncated to 32 hex chars. Same user has distinct `sub` per app, preventing cross-app correlation. |
| Audience | Access tokens bound to one client/application; bearer token from app A is refused by app B's link endpoint and other app-scoped operations; frontend/SDK never send admin credentials. |
| Refresh rotation | One-time use; presenting a rotated/revoked refresh token revokes the entire family and all active access tokens for that user+client in a committed transaction before returning `invalid_grant`. |
| Consent | Every token exchange/refresh/use checks active `user_consents` covering the token's scopes. Revoking consent (portal disconnect or owner action) marks consent revoked, connection disconnected and revokes all access/refresh tokens immediately. |
| Token revocation | `POST /oauth/revoke` with `client_id` + token; revokes access token or refresh family + access tokens. Unknown token returns 200. |
| Logout | `/oauth/logout` revokes current user session, clears cookie, redirects only to exact registered post-logout URI (or home). |
| Cache | Token/consent JWKS responses set `Cache-Control: no-store` where sensitive; discovery/JWKS public cache 300 s; API client fetches use `cache: no-store`. |
| Errors | OAuth errors use standard fields; no internal details/SQL/stack traces. |

Strict validation of code/refresh ownership and expiry uses transactions with `FOR UPDATE` to reduce race/replay risk.

## 5. Gamification integrity

- Points/achievements are **only** awarded server-side during event ingestion (`IngestService` → `GamificationService::processEvents`) for installations linked to an active ARION user. Client payloads cannot contain points/balances/achievement flags accepted by any endpoint.
- Event idempotency `(application_id, event_uid)` and ledger `idempotency_key` unique constraints prevent replay double-awards. Point rules have optional daily limits evaluated in UTC.
- Achievement unlocks are unique per `(user_id, achievement_id)`; progress computed from stored events with server-side property comparisons (numeric comparisons cast decimal; strings escaped for `contains`).
- Leaderboards expose only active, opted-in accounts with positive points; phone numbers are never selected or returned. `public_profile=false` hides usernames even from leaderboard rows. Opting out hides the user immediately.
- Manual adjustments require owner auth + CSRF, a non-zero bounded integer (±1,000,000) and a reason; every change is a ledger row and audit log entry (`points.adjusted`).

## 6. Support attachments & uploads

- App/campaign/avatar images: PNG/JPEG/WebP validated by `finfo` + `getimagesize`, max 512 KB, max 4096×4096, randomized names, uploaded under public `uploads/` with PHP execution disabled by `.htaccess`; avatar SVG endpoint escapes user text and is served with `image/svg+xml`.
- Support attachments: accepted as base64 JSON, max 3 per message, max 2 MB each; real MIME detected with `finfo`; allow-list PNG/JPEG/WebP/PDF/plain text; images checked by `getimagesize` and max 6000×6000; stored under `ARION_SUPPORT_PATH` (outside public web root, default `backend/storage/support`, protected by backend `.htaccess`), randomized filenames with `tickets/<id>/<date>/<random>.<ext>`.
- Download endpoints enforce owner auth (`/api/v1/support/attachments/{id}`) or user ownership (`/api/v1/me/support/attachments/{id}`); path traversal is rejected; `Cache-Control: private, no-store`.
- Closed tickets reject user replies (`409 ticket_closed`); other users get `404 ticket_not_found` (no existence leak). Attachment rows/files are cleaned on user deletion/account purge.
- `ARION_SUPPORT_PATH` must be writable by PHP and unreachable over HTTP; deploy script uploads `.htaccess` protections for backend storage.

## 7. Rate limiting & abuse resistance

- MySQL fixed-window `rate_limits` shared across workers: SDK client app+IP, owner session+IP, login IP, account lookup/OTP/verify/register/login/reset IP buckets.
- OTP request limits: cooldown per phone+purpose, hourly per phone, hourly per IP; verify attempts per code.
- Owner and user login lockouts tracked in `login_attempts` keyed by username/phone + IP hash with configurable window and max attempts; successful login recorded; old attempts pruned by retention.
- Payload limits: global body limit (`ARION_MAX_BODY_KB`, default 2 MB); SDK smaller limit; event batch/property limits; attachment size limits; JSON field limits.

## 8. Input validation & injection/XSS

- 100% PDO prepared statements with native prepares; no string interpolation of user values. Sort/filter keys allow-listed. MariaDB 10.3 compatible SQL only.
- Central `Validator` plus domain validators; unknown fields rejected where schemas defined; redirect URIs/URLs scheme-checked; rule/operator/event names regex-validated.
- JSON API responses with `JSON_UNESCAPED_UNICODE|SLASHES`; errors never include HTML; generated SVG for fallback icons/avatars escapes text with `htmlspecialchars(ENT_QUOTES|ENT_XML1)`; no SVG uploads.
- Security headers from front controller; CORS disabled by default/same-origin; backend directory `.htaccess` denies direct access including `.env`, storage, source; root `.htaccess` forces HTTPS and rewrites discovery/API.

## 9. Privacy & data lifecycle

- Anonymous installation analytics continue unchanged. Central accounts link optionally via `installations.arion_user_id`; per-app isolation preserved for legacy external ids.
- Collected account data is minimal: phone, username, first/last name, required gender (`female`/`male`), optional city/avatar, password hash, privacy preferences, points/ledger, connected apps/consents, support tickets, sessions/OAuth tokens.
- Userinfo returns only claims allowed by granted scopes; phone requires explicit `phone` scope.
- Leaderboard only opted-in active users with points; response fields limited to rank, public id, display name, username (if public profile), avatar URL, points.
- IP addresses are HMAC-hashed (`ip_hash`) in logs/rate limits; raw IP not stored by app code.
- Self-service deletion sets `pending_deletion`, revokes sessions/cookie, blocks sign-in; retention job purges after configured grace period (`identity.deletion_grace_days`, default 14) deleting user row with cascades + support attachment files + avatar file. Owner immediate delete requires exact username confirmation.
- Retention job cleans expired phone verifications, expired/consumed OAuth codes, expired/revoked access/refresh tokens, stale user login attempts, old events/sessions/records/logs/ads stats and notifications.

## 10. Secrets & deployment hygiene

- `.env`, `passes.txt`, `android-sdk/local.properties` are git-ignored; `.env.example` contains placeholders only. Never print or commit secrets.
- Deploy scripts read credentials from `passes.txt` at runtime without logging them; preserve generated `ARION_APP_KEY`/`ARION_CRON_KEY` across redeploys.
- Production requirements:
  - `ARION_ENV=production`, `ARION_DEBUG=false` (or unset).
  - `ARION_APP_KEY` ≥32 random bytes (used for encryption, IP hash, OTP hash, pairwise sub HMAC). Changing it invalidates encrypted keys/ciphertexts and OTP hashes.
  - `ARION_COOKIE_SECURE=true` behind HTTPS.
  - `ARION_SMS_PROVIDER=melipayamak` with real MeliPayamak credentials. Do **not** set `log` in production.
  - `.env` and `backend/storage/*` denied over HTTP (verify `/backend/.env` returns 403).
  - Root `.htaccess` rewrites `/.well-known/openid-configuration` to `/api/v1/.well-known/openid-configuration`.
  - Configure hosting cron for `/api/v1/cron/run?key=<ARION_CRON_KEY>` (retention, scheduled backups, leaderboard snapshots).
  - Back up the database before running migrations and before upgrades.

## 11. Reporting & incident response

- Rotate `ARION_APP_KEY`, owner password, MeliPayamak credentials and OAuth signing keys if compromise is suspected.
- Revoke user sessions/tokens and app keys from the owner console; disable the application if its client key leaks.
- Review `audit_logs`, `api_logs`, `identity/auth-events`; check `oauth.refresh_reuse_detected` entries.
- For production issues contact the repository owner via GitHub (`amiraligrr/ARION`); do not open public issues containing live secrets or user data.
