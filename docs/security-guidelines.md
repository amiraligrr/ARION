# Security Guidelines

ARION is a private single-owner platform. Security boundaries are enforced server-side; UI hiding is never used as a control.

## 1. Ownership & access boundaries

- **One owner account.** No public registration, external developer accounts, tenants or account switching. Owner creation only via bootstrap env/CLI; a second owner is rejected (`owner_exists`).
- **Two authentication domains:**
  - Owner: `arion_session` HttpOnly cookie + per-session CSRF token (`X-CSRF-Token`) on every write. Session tokens are random 256-bit values stored only as SHA-256 hashes. Configurable lifetime with expiry and revocation.
  - Client application: `X-ARION-Key` public client key. The server resolves the application solely from this key; client-supplied `app_id` values are never trusted.
- **Strict authorization matrix:** owner routes require an owner session; `/sdk/*` routes require a client key; public routes are limited to login, health, OpenAPI spec, generated app icons and the cron endpoint (secret key). A client key cannot access any owner route, and there is no route that accepts either credential interchangeably.
- **Never embed owner credentials or server secrets in Android apps.** Only `arion_pk_…` public keys belong in APKs. Generated AI instructions contain the public key only.

## 2. Application isolation

- Every application-owned row carries `application_id` and every query is scoped by the authenticated application (client API) or the owner-selected application (admin API).
- Cross-application access is impossible by design:
  - schemas are looked up by `(application_id, name)`;
  - records, events, users, sessions, config and ads are filtered by `application_id` derived from the client key;
  - campaigns are joined through `campaign_sources` and `campaign_placements` for the authenticated app and placement;
  - user identities and installations are never shared across applications (same external user id in two apps = two unrelated records).
- Foreign keys cascade on app/schema deletion; installation references use `ON DELETE SET NULL` where history must survive.

## 3. Secrets & cryptography

- Owner passwords: **Argon2id** (`PASSWORD_ARGON2ID`), automatic rehash, password policy (≥10 chars with letters and digits). Strong unique passwords are recommended.
- Session tokens: 256-bit random, SHA-256 stored, `HttpOnly; SameSite=Lax; Secure` cookie (enable `ARION_COOKIE_SECURE=true` over HTTPS).
- CSRF: per-session random token compared with `hash_equals` on all owner writes. Missing/incorrect → `403 csrf_invalid`.
- Public client keys: `arion_pk_` + 144 bits random. Lookup uses SHA-256 hash; recoverable copy is encrypted at rest with **libsodium secretbox** using a key derived from `ARION_APP_KEY`. Reveal/regenerate actions are audited.
- IP addresses are never stored raw: logs, sessions and login attempts store `HMAC-SHA256(ip, ARION_APP_KEY)`.
- Secrets live only in `.env`/host environment, never in git. `.env`, `passes.txt`, backups and runtime files are git-ignored; backend source/config is denied by `.htaccess` and uploads cannot execute PHP.
- `ARION_APP_KEY` rotation invalidates existing encrypted keys (owner must regenerate each app key) and session cookies remain valid hashes; rotate both secrets if compromise is suspected.

## 4. Input validation & injection protection

- All SQL uses PDO prepared statements (`ATTR_EMULATE_PREPARES=false`). Sort/filter identifiers come from strict allow-lists; dynamic record filter field names must exist in the schema definition; no endpoint accepts raw SQL.
- Central `Validator` plus per-domain validation; unknown fields rejected in dynamic records; strict JSON types; request body size limits (global 2 MB default, SDK 256 KB default); event property ≤ 8 KB; JSON record field ≤ 16 KB; event batches bounded; file uploads verified by `finfo` + `getimagesize`, restricted to PNG/JPEG/WebP, 512 KB, 4096×4096, randomized filenames, SVG uploads rejected.
- XSS: API returns JSON only; dashboard renders text through React escaping; Markdown docs/instructions rendered without raw HTML; generated icon SVG escapes user text; security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).
- Rate limiting (MySQL fixed-window, shared across workers): per client app + IP (default 120/min), per owner + IP (600/min), per IP on login (20/min) plus failed-attempt lockout. Payload/body limits return `413`.
- Safe error messages: uniform envelope with stable codes, no SQL/stack traces; unexpected errors return only a request reference logged server-side.

## 5. Privacy & data minimization

- SDK collects: anonymous installation UUID, app/sdk versions, platform/OS/device model/locale, events and explicitly provided properties, optional app-owned external user id (via `identify`), records, handled errors. No emails, phone numbers, contacts, location or advertising IDs.
- A client-supplied user id is attribution only; it is never treated as proof of authentication.
- Retention policies (Settings → Data retention) control automatic deletion of events/sessions, dynamic records (schema override supported), error reports, API logs, audit logs and ad stats. The retention job runs hourly via worker/cron.
- Owner-triggered deletion: `POST /apps/{id}/purge` with scopes `events`, `sessions`, `users`, `records`, `errors`, `ads`, `all_data` and typed package-name confirmation; full app deletion via `DELETE /apps/{id}` with the same confirmation. Both are audited.
- Backups are stored in a non-public directory, downloadable only through the authenticated owner endpoint, and exclude `.env` (database dump only). Settings → Backup can disable/delete backups.

## 6. Audit & monitoring

- `audit_logs` records actor type/id, action, entity, metadata, IP hash, timestamp for authentication, app lifecycle, key reveal/rotation, schema/record/config/campaign/catalog/settings changes, backup operations, data purges/deletions, SDK first connections.
- `api_logs` records method, path, status, latency, request id, error code, actor app/owner and IP hash — never request bodies or secrets.
- System Health surfaces component statuses (Operational / Warning / Error / Unavailable), API error rate, ingestion, SDK connections, storage and background jobs. Owner notifications alert on new apps, first SDK connection, key rotation, new error reports and backup results (throttled).

## 7. Operational hardening checklist

- [ ] HTTPS only; `ARION_COOKIE_SECURE=true`; root `.htaccess` redirects HTTP→HTTPS.
- [ ] Strong unique `ARION_APP_KEY`, `ARION_CRON_KEY`, DB credentials, owner password — stored only in server env; `.env.example` kept as placeholders.
- [ ] `ARION_DEBUG=false` in production.
- [ ] `backend/.env` returns 403/404 (verify with a browser/curl).
- [ ] Uploads directory executes no PHP; `.htaccess` present.
- [ ] Hourly cron/worker active; backups enabled with sensible retention and tested restore.
- [ ] Review audit logs and API error logs periodically; resolve error reports.
- [ ] Rotate an app's public key immediately if exposed; change owner password if compromised; purge or delete compromised app data as needed.

## 8. Incident response quick actions

1. **Public key leaked:** Applications → app → Regenerate key → publish app update. Old key fails instantly with `401 invalid_api_key`. Review API logs/audit logs for misuse (`GET /apps/{id}/key` is audited).
2. **Owner credentials suspected compromised:** change password from Security & Logs (revokes all other sessions), review active sessions and revoke any unknown ones, inspect audit/API logs.
3. **Malicious data/spam from a client:** disable the application (`status=disabled` blocks all SDK requests), inspect events/records/users, purge the affected scopes, rotate key.
4. **Server secret leaked:** rotate `ARION_APP_KEY` (then regenerate all app keys), DB password, cron key, owner password; redeploy `.env`.


## Identity & ecosystem upgrade (v1.0)

- Follow [`SECURITY.md`](SECURITY.md) for the three authentication domains, OAuth/OIDC hardening (PKCE S256 only, exact redirect/scope/audience validation, RS256 JWKS, pairwise subjects, rotating refresh tokens with reuse detection, revocable consent), OTP/MeliPayamak rules (production `503 sms_not_configured`, never simulated SMS), gamification server-side evaluation, private support attachments, account deletion lifecycle and deployment hardening.
- New frontend surfaces (`/`, `/account/*`, `/portal/*`, `/owner/*`) keep owner and user credentials strictly separate; never reuse the owner CSRF token for `/account/*`, `/me/*` or `/oauth/consent`.
