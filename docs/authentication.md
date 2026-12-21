# Authentication

ARION has exactly two authentication domains. They never overlap.

## 1. Owner authentication (dashboard / admin API)

- **Single owner account** stored in `owners` (one row). There is no registration endpoint, invite flow, customer login or social login.
- **Login:** `POST /api/v1/auth/login` with `{"username": "...", "password": "..."}`. `username` may also be the owner's optional email.
- **Password storage:** Argon2id via PHP `password_hash(..., PASSWORD_ARGON2ID)`, with automatic rehash on login. Policy: at least 10 characters containing letters and digits. Bootstrap credentials come only from environment variables / CLI (`php bin/console owner:create` / `owner:password`).
- **Brute-force protection:**
  - per-IP fixed-window limit on the login endpoint (`20` requests / minute),
  - failed-attempt lockout per `(login, ip_hash)` — default 5 failures in 15 minutes; configurable in Settings → Security.
- **Sessions:** 256-bit random token; only its SHA-256 hash is stored in `owner_sessions`. Cookie `arion_session` is `HttpOnly`, `SameSite=Lax`, `Secure` (enable `ARION_COOKIE_SECURE=true` behind HTTPS, default in shared hosting deployment), path `/`, expiry = `ARION_SESSION_HOURS` (default 24h, configurable 1–720h).
- **Session listing and revocation:** `GET /auth/sessions`, `DELETE /auth/sessions/{id}`. Changing the password revokes every other session.
- **CSRF protection:** every state-changing owner request (`POST`, `PUT`, `PATCH`, `DELETE`) must include `X-CSRF-Token` equal to the session's CSRF token (returned by login and `GET /auth/me`, compared with `hash_equals`). Missing/invalid → `403 csrf_invalid`.
- **Rate limiting:** owner requests are throttled per `(owner, ip_hash)` (default 600/min, configurable).

Typical frontend flow:

1. `POST /auth/login` → cookie is set, response contains `owner`, `csrf_token`, `expires_at`.
2. Keep `csrf_token` in memory; send it as `X-CSRF-Token` on writes.
3. On page reload call `GET /auth/me` (cookie) to restore owner + CSRF token.
4. `POST /auth/logout` (with CSRF) revokes the session and clears the cookie.

Errors: `401 unauthenticated`, `401 invalid_credentials`, `429 too_many_attempts`, `403 csrf_invalid`.

## 2. Public client key authentication (Android SDK)

- Each application owns one **public client key** formatted `arion_pk_` + 36 hex chars (144 bits of entropy).
- Storage: `client_key_hash` = SHA-256 for constant-time lookup; `client_key_ciphertext` = libsodium `secretbox` encrypted with a key derived from `ARION_APP_KEY` so only the owner can reveal it; `client_key_prefix` = first 22 characters for display.
- Presented to the API as `X-ARION-Key: arion_pk_…` (Bearer form also accepted). The SDK does this automatically.
- The key is **intended to be embedded in Android APKs**. It grants only application-scoped access to `/api/v1/sdk/*` for its own application.
- Application context is derived **exclusively from the key**. Request bodies never carry a trusted `app_id`; a client cannot choose or override the application.
- Disabled applications receive `403 app_disabled`. Disabled modules return `403 module_disabled` on their endpoints.
- **Rotation:** `POST /apps/{id}/regenerate-key` (owner + CSRF) replaces the hash/ciphertext immediately and records `client_key_rotated_at`. The old key stops working instantly; the dashboard shows a clear warning before confirming. Rotation is audited and creates a warning notification.
- `GET /apps/{id}/key` reveals the decrypted key to the owner and writes an `app.key_viewed` audit entry.

### What a client key can never do

- Access another application's records, events, users, config, ads or catalog targeting.
- Read owner profile, settings, logs, backups, schemas or admin analytics.
- Create/modify campaigns, schemas, configuration, applications or notifications.
- Call any endpoint outside `/api/v1/sdk/*` (admin routes require an owner session cookie).

## 3. Credential placement rules

| Credential | Server | Dashboard JS | Android APK | Git |
| --- | --- | --- | --- | --- |
| Owner password | hash only | never stored | **never** | **never** |
| Owner session cookie | hashed token | HttpOnly cookie | **never** | **never** |
| `ARION_APP_KEY` | env only | never | **never** | **never** (only placeholder in `.env.example`) |
| Database password | env only | never | **never** | **never** |
| Public client key `arion_pk_…` | encrypted + hash | shown to owner on demand | **yes** (BuildConfig/resource) | avoid committing real keys |

## 4. Other public endpoints

- `GET /health` — minimal status (no internals).
- `GET /openapi.yaml` — public API specification.
- `GET /apps/{id}/icon` — generated/uploaded icon.
- `GET /cron/run?key=<ARION_CRON_KEY>` — runs due jobs; constant-time key comparison; `403 invalid_cron_key` otherwise.

## 5. Hardening checklist for deployments

- Set `ARION_COOKIE_SECURE=true` and serve only over HTTPS.
- Use a unique 32+ character `ARION_APP_KEY` and a separate long `ARION_CRON_KEY`.
- Never enable `ARION_DEBUG` in production.
- Keep `backend/.env` outside the web root or protected by `Require all denied` (verify it returns 403).
- Review `GET /security/audit-logs` and `GET /system/api-logs` periodically.
- Rotate the public key of an app if it is leaked; rotate the owner password if compromised (revokes all other sessions).
