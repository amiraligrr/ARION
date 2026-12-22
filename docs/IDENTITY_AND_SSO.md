# Identity & Login with ARION

ARION provides central end-user accounts and an OAuth 2.0 / OpenID Connect provider for the Android apps covered by ARION. End-user accounts are **not** owner/admin accounts — they can never access `/api/v1/auth/*` or any owner console endpoint.

## 1. Authentication domains

| Domain | Credential | Used by | Routes |
| --- | --- | --- | --- |
| Owner | `arion_session` HttpOnly cookie + `X-CSRF-Token` | Amiraligrr (single owner) | `/auth/*`, `/dashboard/*`, `/apps/*`, `/identity/*`, `/achievements*`, `/support/*`, etc. |
| App client | `X-ARION-Key: arion_pk_…` | Android apps / SDK core | `/sdk/connect`, `/sdk/events`, `/sdk/identity/link`, `/sdk/identity/unlink`, … |
| ARION end-user | `arion_user_session` HttpOnly cookie + `X-CSRF-Token`, or `Authorization: Bearer ar_at_…` | Web portal / connected Android apps | `/account/*`, `/me/*`, `/oauth/consent` |

Privileges never mix:

- Owner endpoints use `Middleware::owner()` and ignore/reject user cookies and OAuth bearers.
- User endpoints use `Middleware::user()` (cookie + CSRF) or `Middleware::userOrBearer()` (session **or** access token bound to the same application). A bearer token issued to app A is rejected by `/sdk/identity/link` for app B (`token_audience_mismatch`).
- Client-key endpoints derive the application exclusively from the key; `app_id` in request bodies is never trusted.
- The frontend `api()` client keeps separate CSRF tokens per domain (`setCsrfToken` for owner, `setUserCsrfToken` for ARION users) and selects the token by endpoint path. A 401 on a user endpoint dispatches a user-specific event, never the owner login redirect.

## 2. Central accounts

Table `arion_users`:

| Field | Notes |
| --- | --- |
| `public_id` | Opaque API id `usr_` + 16 hex chars |
| `phone` | Unique, normalized to E.164 (`+98…`) |
| `phone_verified_at` | Set when OTP verification succeeds |
| `username` | Unique lowercase `^[a-z][a-z0-9_]{2,29}$`, reserved names blocked |
| `first_name`, `last_name`, `display_name` | Display name defaults to `first_name last_name` |
| `avatar_path` | Optional uploaded image under `uploads/avatars/` |
| `city` | Optional profile field |
| `gender` | Required at registration; only `female` or `male` |
| `password_hash` | Argon2id (`PASSWORD_ARGON2ID`) |
| `status` | `active`, `suspended`, `pending_deletion` |
| `privacy` | JSON: `leaderboard_opt_in` (default false), `public_profile` (default true) |
| `points_balance` | Denormalized ledger balance updated atomically with ledger rows |
| `deletion_requested_at` | Set by self-service deletion request; purged by retention job after grace period |

### Registration

1. `POST /api/v1/account/lookup` `{phone}` → `{phone, exists}` (rate-limited per IP and phone).
2. `POST /api/v1/account/otp/request` `{phone, purpose:"register"}` → sends 6-digit code. Response includes `sent`, `phone`, `expires_in`, `resend_after`; in development with `ARION_SMS_PROVIDER=log` it also returns `debug_code` (never in production).
3. `POST /api/v1/account/otp/verify` `{phone, purpose:"register", code}` → `{verification_token}` (single-use, hashed at rest).
4. `POST /api/v1/account/register` with `phone`, `verification_token`, `first_name`, `last_name`, `username`, `password`, required `gender` (`female` or `male`), optional `city`, `avatar`, `privacy`. On success a `arion_user_session` cookie is set and the response contains `user`, `csrf_token`, `expires_at`, `session_id`.

`POST /api/v1/account/otp/request` with `purpose:"reset"` + `POST /api/v1/account/password/reset` implements forgot-password. Password reset revokes all user sessions and all OAuth tokens for the account.

### OTP & SMS

- Codes are 6 digits, stored as HMAC-SHA256 (`ARION_APP_KEY`) with phone/purpose context, never plaintext.
- Limits from settings (`identity.*`): TTL (default 5 min), resend cooldown (60 s), max per hour per phone (5), max per hour per IP (`3 × max_per_hour`), max wrong attempts (5).
- Expired/consumed codes are cleaned by the retention job.
- Provider selection via `ARION_SMS_PROVIDER` (or `SMS_DRIVER` alias):
  - `melipayamak` (default, intended for production): requires `MELIPAYAMAK_API_KEY` + `MELIPAYAMAK_FROM`, or `MELIPAYAMAK_USERNAME` + `MELIPAYAMAK_PASSWORD` (`MELIPAYAMAK_FROM` used when given). The adapter calls MeliPayamak's console/web-service SMS endpoints over HTTPS.
  - `log` (development/testing only): writes the OTP to `backend/storage/logs/sms.log` and returns `debug_code` from the API (plus `autofill: true|false`). If `ARION_ENV=production`, the log provider is treated as not configured and rejected.

### Debug auto-fill (development log provider)

In non-production environments using the `log` SMS provider, the returned `debug_code` is auto-filled on the registration and password-recovery forms when `identity.otp_debug_autofill` is enabled (default `true`). The owner can turn this on/off from the Delivery mode panel in `/owner/identities` or via `PUT /api/v1/settings` with `{"identity":{"otp_debug_autofill":false}}`. When disabled, `debug_code` is still returned and shown as a badge, but the input is left empty for manual entry. This path never exists in production (`debug_code` is never returned there).

In non-production environments where the SMS provider is not configured at all, OTP registration automatically falls back to on-screen verification (`delivery: "onscreen"`); production never performs this automatic fallback and requires the explicit owner toggle below.

### On-screen verification mode (owner-controlled fallback)

When MeliPayamak SMS delivery is unavailable (for example while a service-line pattern awaits approval), the owner can switch `identity.otp_delivery_mode` to `onscreen` in `/owner/identities` (Delivery mode panel) or via `PUT /api/v1/settings` with `{"identity":{"otp_delivery_mode":"onscreen"}}`.

In `onscreen` mode:

- OTP requests generate and store the normal hashed code plus a temporary `phone_verifications.onscreen_code` (cleared on verification/expiry) and **do not call the SMS provider**.
- `POST /account/otp/request` returns `delivery: "onscreen"`, `onscreen_code` and `autofill: true`; the registration page auto-fills the code and shows an on-screen notice so registration completes without SMS.
- Password recovery is disabled: both `POST /account/otp/request` (`purpose: "reset"`) and `POST /account/password/reset` return `403 password_reset_disabled` with a clear message.
- `GET /api/v1/identity/otp-preview` (owner) returns `mode`, `sms_configured`, `debug_mode`, `debug_autofill`, `auto_fallback` and `items` — active on-screen codes with phone, purpose, attempts and expiry — so the owner can monitor verification while the mode is on. The admin panel warns when the SMS provider is not connected and shows the debug auto-fill toggle when the log provider is active.
- The owner can switch back to `sms` at any time from the same toggle. When MeliPayamak is delivering (e.g. after service-line pattern approval with `MELIPAYAMAK_BODY_ID`), turn on-screen mode off to restore real SMS and password recovery.

### Service-line patterns & unsubscribe suffix

- Shared service lines (`5000…`/`50004…`) require an approved **service-line pattern** (BodyID) for delivery. Configure `MELIPAYAMAK_BODY_ID` (e.g. the approved ARION OTP pattern) and the backend sends via `BaseServiceNumber` with `{0}` replaced by the generated code.
- Free-text fallback messages append the mandatory opt-out suffix `لغو11` at the end of the text (if not already present), as required by MeliPayamak docs.
- If a pattern is pending approval, keep on-screen mode enabled so registrations still work; switch to SMS after approval.

- **Production never simulates SMS.** With no real credentials configured, OTP requests return `503 sms_not_configured`. Provide credentials in the server `.env` to enable real delivery; no code change is required.

### Sessions

- Cookie `arion_user_session`: random 256-bit token, stored only as SHA-256, `HttpOnly`, `SameSite=Lax`, `Secure` when `ARION_COOKIE_SECURE=true` or HTTPS, configurable lifetime (`identity.user_session_hours`, default 720 h).
- `GET /account/sessions` lists active sessions with device description, timestamps and `is_current`.
- `DELETE /account/sessions/{id}` revokes one session; revoking the current session clears the cookie.
- Changing password keeps the current session and revokes other sessions.
- Owner can revoke all sessions or all OAuth tokens for any account from `/owner/identities`.

## 3. Login with ARION — OAuth 2.0 / OpenID Connect

Discovery document:

- `GET https://<public-url>/.well-known/openid-configuration` (rewritten at the web root)
- `GET https://<public-url>/api/v1/.well-known/openid-configuration`

The issuer is `ARION_PUBLIC_URL`. Endpoints:

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/v1/oauth/authorize` | GET | Authorization Code endpoint (PKCE S256 required) |
| `/api/v1/oauth/consent-info` | GET | App/scope/user info for the consent UI (user session required) |
| `/api/v1/oauth/consent` | POST | Approve/deny consent (user session + CSRF) |
| `/api/v1/oauth/token` | POST | `authorization_code` and `refresh_token` grants (form or JSON, public client: `client_id`) |
| `/api/v1/oauth/userinfo` | GET | Scoped claims for a bearer access token |
| `/api/v1/oauth/jwks` | GET | Public RS256 signing keys (`kid`) |
| `/api/v1/oauth/revoke` | POST | Revoke an access token or a refresh token family |
| `/api/v1/oauth/logout` | GET | OIDC logout; supports registered `post_logout_redirect_uri` + `state` |

### Clients

- Every application registered in ARION gets one OAuth public client: `client_id = arion_app_<app_id>` (backfilled by migration 007 for existing apps; created automatically on app registration).
- Default redirect URI: `arion-<lowercase package name>://oauth/callback`.
- Default allowed scopes: `openid profile profile:city phone`.
- Public clients have **no secret**. `token_endpoint_auth_methods_supported = ["none"]`. Apps must use PKCE; no client secret is stored in APKs, SDK, or backend.
- Owner can edit redirect URIs (1–10 exact safe URIs; `javascript:`, `data:`, `vbscript:`, `file:` rejected) and allowed scopes on `/owner/sso` (`PUT /api/v1/identity/clients/{app_id}`).

### Scopes & claims

| Scope | Claims |
| --- | --- |
| `openid` (required) | `sub`, `iss`, `aud`, `exp`, `iat`, `auth_time`, optional `nonce`; `id_token` (RS256) |
| `profile` | `name`, `given_name`, `family_name`, `preferred_username`, `picture`, `updated_at` |
| `profile:city` | `city` (only if set on profile) |
| `phone` | `phone_number`, `phone_number_verified` |

`sub` is **pairwise per client**: `sub_` + first 32 hex chars of `HMAC-SHA256(ARION_APP_KEY, user.public_id + "|" + client_id)`. The same user has a different `sub` in every app.

### Authorization Code + PKCE flow

1. App generates `code_verifier` (43–128 unreserved chars), `code_challenge = BASE64URL(SHA256(ASCII(verifier)))`, random `state` and `nonce`.
2. App opens the system browser at `authorization_endpoint?response_type=code&client_id=…&redirect_uri=…&scope=…&state=…&nonce=…&code_challenge=…&code_challenge_method=S256`.
3. ARION validates:
   - response type `code` only (implicit/other rejected with `unsupported_response_type`),
   - exact registered `redirect_uri` (errors for unknown redirect URI are returned directly, never redirected),
   - allowed scopes and `openid` present,
   - `code_challenge` present and method exactly `S256`.
   Errors that occur after a valid `redirect_uri` is known are redirected with `error`, `error_description` and `state`.
4. If the user is not signed in, ARION redirects to the site `/account/login/?return=/api/v1/oauth/authorize?…`; after sign-in the browser resumes `/api/v1/oauth/authorize`.
5. If no active consent covers all requested scopes, ARION redirects to `/account/consent/?…`. The consent page displays the app, user, exact scopes and whether any were previously granted.
6. On **Approve**: ARION upserts `user_consents` (scopes merged with previously granted active scopes), creates/updates `user_app_connections`, records audit log and issues a single-use authorization code (`ar_ac_…`, 5-minute expiry, stored as SHA-256 including `redirect_uri`, scopes, nonce, challenge and `auth_time`), then redirects to `redirect_uri?code=…&state=…`.
7. On **Deny**: redirects with `error=access_denied&state=…`; no code is issued.
8. App exchanges the code at `/oauth/token` with `grant_type=authorization_code`, `code`, `redirect_uri`, `client_id`, `code_verifier` (form-encoded). ARION verifies client id, active client/app, code hash, single use, expiry, exact redirect URI and PKCE challenge (`S256(verifier)`), plus active consent still covering the scopes.
9. Response includes `access_token` (`ar_at_…`, default 900 s), `token_type: Bearer`, `expires_in`, `refresh_token` (`ar_rt_…`, default 30 days), `scope`, and `id_token` when `openid` is granted.
10. The app calls `/oauth/userinfo` with `Authorization: Bearer <access_token>` to get claims, then calls `POST /api/v1/sdk/identity/link` with its `X-ARION-Key` and bearer to set `installations.arion_user_id` for analytics/gamification attribution.

`ARION_OAUTH_ACCESS_TTL` (seconds, clamped 120–3600) and `ARION_OAUTH_REFRESH_TTL_DAYS` (days, clamped 1–365) configure lifetimes.

### ID token

- Header: `{"alg":"RS256","typ":"JWT","kid":"k_…"}`. Payload: claims above + `iss` (public URL), `aud` (client_id), `iat`, `exp`, `auth_time`, optional `nonce`.
- Keys live in `oauth_signing_keys`: private key encrypted with libsodium secretbox (`Crypto::encrypt`), public key PEM stored for JWKS (RSA 2048).
- Owner can rotate keys at `/owner/sso` (`POST /api/v1/identity/keys/rotate`): current active key becomes `retired`, a new key becomes active; JWKS serves both active and retired keys so existing tokens stay verifiable.
- Apps should verify signature against JWKS `kid`, check `iss`, `aud`, `exp`, and `nonce` (the SDK's `ARIONIdentity` validates state/nonce in the browser flow and treats tokens from the token endpoint as trusted channel; native apps may additionally verify `id_token` against JWKS).

### Refresh token rotation & reuse detection

- Each authorization code grant creates a refresh token family (`family_id` UUID).
- `POST /oauth/token` with `grant_type=refresh_token` requires `refresh_token` + `client_id`. The presented token is atomically marked rotated+revoked and a new token pair is issued in the same family; scopes are intersected with current consent and allowed scopes.
- Presenting a token whose `rotated_at` or `revoked_at` is set triggers **reuse detection**: the transaction returns a reuse marker, then a separate committed transaction revokes all refresh tokens in the family and all active access tokens for that user + client, logs `oauth.refresh_reuse_detected`, and returns `invalid_grant`. (Revocation is committed before the error is thrown.)
- Access tokens are checked on each use for revocation, expiry, active client/app, active user and current consent coverage. Revoking consent or disconnecting an app therefore invalidates access immediately, even before expiry.

### Consent & revocation

- `user_consents` record `(user_id, application_id, client_db_id, scopes, granted_at, revoked_at)`. Active consent must exist and cover the requested/issued scopes for authorization, token exchange, refresh, access-token use and userinfo.
- Portal disconnect: `POST /api/v1/account/apps/{app_id}/disconnect` revokes active consent, marks connection disconnected, revokes all access tokens and refresh tokens for that user + app.
- Owner revoke consent (`DELETE /api/v1/identity/consents/{id}`) does the same and audits.
- Revocation endpoint:
  - revoking an access token marks it revoked;
  - revoking a refresh token revokes the whole family and active access tokens for that user + client;
  - unknown tokens still return `200 {}` for token-hint privacy.
- OIDC logout `GET /api/v1/oauth/logout?client_id=…&post_logout_redirect_uri=…&state=…` checks exact registered redirect URI before redirecting (otherwise goes to the public home). It revokes the current user session and clears the cookie.

### Error responses

OAuth endpoints return standard OAuth errors at the token/userinfo/revoke endpoints (`invalid_request`, `invalid_client`, `invalid_grant`, `invalid_scope`, `unsupported_grant_type`, `invalid_token`) and redirect with `error`, `error_description`, `state` for authorization errors (`invalid_request`, `invalid_scope`, `unsupported_response_type`, `access_denied`). Token endpoint responses include `Cache-Control: no-store`.

## 4. Owner identity console

- `/owner/identities` — overview stats (accounts, DAU, MAU, linked installations, tokens, achievements, points, tickets), active-user 7-day chart, account list/search/status filter, account detail modal (profile, connected apps, achievements, tickets, sessions), suspend/activate, revoke sessions, revoke tokens, permanent delete with exact username confirmation, recent identity auth events.
- `/owner/sso` — OIDC discovery endpoints with copy, OAuth client list with redirect URI/scope editor, signing key list and rotation.
- `/owner/consents` — consent records with active/revoked filter, search, revoke action and effect explanation.
- Settings groups `identity` (`allow_registration`, `otp_ttl_minutes`, `otp_resend_seconds`, `otp_max_per_hour`, `otp_max_attempts`, `user_session_hours`, `deletion_grace_days`, `password_min_length`) and `gamification` (`leaderboard_enabled`, `require_opt_in`, `snapshot_hour_utc`) are exposed via `GET/PUT /api/v1/settings`.

## 5. Account deletion

- User requests deletion from `/portal/security` (password required): `POST /api/v1/account/delete-request` sets status `pending_deletion`, `deletion_requested_at`, revokes all sessions, clears cookie; safe re-authentication is blocked by status check.
- The retention job calls `IdentityService::purgeExpiredDeletions()` after the configured grace period (`identity.deletion_grace_days`, default 14), permanently deleting the account, sessions, tokens, consents, connections, achievements, points, support tickets/attachments and avatar files.
- Owner can permanently delete immediately from the account detail modal with typed username confirmation.
- Installations linked to the user are kept for anonymous analytics (`arion_user_id` becomes NULL via `ON DELETE SET NULL`); the app-scoped external id history is unaffected.
