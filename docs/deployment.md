# Deployment

Two supported layouts: **Docker Compose** (local/staging/VPS) and **shared hosting** (PHP + SQL only, static dashboard). Never commit real `.env` files or credentials.

## A. Docker Compose

Services (`docker-compose.yml`):

| Service | Image | Purpose |
| --- | --- | --- |
| `db` | `mariadb:10.11` | Database with named volume `arion_db`; host port `${ARION_DB_PORT:-4311}` → 3306. |
| `backend` | built from `docker/php` (`php:8.3-apache` + `pdo_mysql` + `default-mysql-client`) | Serves `/api/v1` from `/var/www/html/public`; entrypoint waits for DB, runs `bin/console migrate` + `install`. Host port `${ARION_BACKEND_PORT:-4310}` → 80. |
| `worker` | same backend image | Runs `php bin/console jobs:work` (retention hourly, scheduled backups when due). |

Volumes: `backend/` bind-mounted, `docs/` read-only at `/var/www/docs`, named volumes for uploads and backups.

```bash
cp .env.example .env    # set ARION_APP_KEY, ARION_CRON_KEY, DB passwords, owner credentials
docker compose up -d --build db backend worker
docker compose logs -f backend
curl http://localhost:4310/api/v1/health
```

Notes:

- `ARION_ENV_FILE=/var/www/html/.env`, `ARION_DOCS_PATH=/var/www/docs`, `ARION_UPLOAD_PATH=/var/www/html/public/uploads`, `ARION_BACKUP_PATH=/var/backups/arion` are set by compose.
- Behind TLS (reverse proxy), set `ARION_COOKIE_SECURE=true`, `ARION_PUBLIC_URL=https://…`, `ARION_API_BASE_URL=https://…/api/v1`, `ARION_CORS_ORIGIN` if the dashboard is on another origin.
- Dashboard: for production build the static export (`cd frontend && npm run build:static`) and serve `frontend/out` with nginx; `docker/nginx-static.conf` shows the local static+proxy config (`/api/` and `/uploads/` → `backend:80`, everything else static with `try_files`). For development `npm run dev` on port 4300 proxies to `http://localhost:4310`.

## B. Shared hosting (PHP + SQL only)

No Node/PHP-FPM daemon or queue is required at runtime: the dashboard is a static export and the API is plain PHP.

### Target layout

```text
<docroot>/
├── index.html, 404.html, apps/, analytics/, …   ← frontend/out/* (static export)
├── _next/, brand/, icon.png                     ← static assets
├── .htaccess                                    ← HTTPS redirect, security headers, dotfile deny
├── api/
│   ├── index.php                                ← copy of backend/public/index.php
│   └── .htaccess                                ← rewrites /api/* → index.php
├── uploads/                                     ← icons & campaign images (.htaccess disables PHP)
└── backend/
    ├── .htaccess                                ← Require all denied
    ├── .env                                     ← production environment (server-only)
    ├── src/, routes/, database/, bin/
    ├── docs/                                    ← documentation markdown + openapi.yaml
    └── storage/backups/                         ← protected backup files
```

### Steps

1. Build static dashboard: `cd frontend && ARION_STATIC_EXPORT=true npx next build` (outputs `frontend/out`).
2. Upload `frontend/out/*` to the docroot; upload `backend/*` to `<docroot>/backend`; copy `backend/public/index.php` → `<docroot>/api/index.php`, `backend/public/.htaccess` → `<docroot>/api/.htaccess`, `backend/public/uploads/.htaccess` → `<docroot>/uploads/.htaccess`.
3. Create `<docroot>/backend/.env` (see variables below). Recommended values:
   - `ARION_ENV=production`, `ARION_DEBUG=false`
   - `ARION_COOKIE_SECURE=true` (HTTPS only; root `.htaccess` forces HTTPS)
   - `ARION_PUBLIC_URL=https://<domain>`, `ARION_API_BASE_URL=https://<domain>/api/v1`
   - `ARION_APP_KEY=<openssl rand -hex 32>`, `ARION_CRON_KEY=<openssl rand -hex 24>`
   - `DB_HOST=localhost`, DB name/user/password
   - `ARION_OWNER_USERNAME`, `ARION_OWNER_PASSWORD` (strong), `ARION_OWNER_NAME`
   - `ARION_UPLOAD_PATH=<docroot>/uploads`, `ARION_BACKUP_PATH=<docroot>/backend/storage/backups`, `ARION_DOCS_PATH=docs` (relative to `backend/`)
   - `ARION_MAX_BODY_KB=2048`
4. Run migrations + seed the single owner. On hosts without SSH, temporarily upload a token-protected script in the docroot that requires `backend/src/bootstrap.php` and calls `Arion\Core\Migrator::migrate()` and (if `AuthService::ownerCount() === 0`) `AuthService::createOwner(...)`, request it once over HTTPS, then **delete it immediately**. Delete it even if the request fails. (The bundled `scripts/deploy_shared.py` automates FTPS upload, this one-time install step, cron trigger and verification; it reads credentials from ignored local file `passes.txt`.)
5. Cron (hourly recommended): call `https://<domain>/api/v1/cron/run?key=<ARION_CRON_KEY>` from the hosting panel. Without it, retention/scheduled backups only run when triggered manually (`php bin/console jobs:run` if CLI available) and System Health shows a warning.
6. Verify: `GET /api/v1/health` → operational; dashboard login works over HTTPS; `GET /backend/.env` → 403; upload an icon; create a test app, connect SDK, delete test app.

### Requirements

- PHP ≥ 8.3 (8.3/8.5 tested) with `pdo_mysql`, `sodium`, `mbstring`, `json`, `fileinfo`, `zlib`; `proc_open`/`exec` + `mysqldump` for native backups (a pure-PHP SQL dump fallback is used when `mysqldump` is unavailable).
- MariaDB ≥ 10.3 or MySQL ≥ 8.0.
- Apache/LiteSpeed with `.htaccess` (`mod_rewrite`, `mod_headers`).
- No Composer dependencies required at runtime (bundled PSR-4 autoloader in `backend/src/bootstrap.php`).

### Updating a deployment

1. Rebuild static dashboard if frontend changed.
2. Upload changed backend files (preserve `backend/.env` and `backend/storage/backups`). If new migrations exist, run `php bin/console migrate` (or the one-time web installer again). `scripts/deploy_shared.py --skip-install` uploads code/frontend and preserves `ARION_APP_KEY` and `ARION_CRON_KEY` on redeploy; running without `--skip-install` also applies pending migrations idempotently.
3. Re-check `/api/v1/health`, dashboard overview and a real SDK connection.

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `ARION_APP_KEY` | yes | ≥16 chars env secret; derives encryption key (secretbox) and IP hash HMAC. |
| `ARION_ENV`, `ARION_DEBUG` | no | `production`/`development`; debug never in production. |
| `ARION_PUBLIC_URL`, `ARION_API_BASE_URL` | yes | Used in generated integration instructions and settings display. |
| `ARION_SDK_VERSION` | no | Current SDK version reported to clients (default `1.0.0`). |
| `ARION_COOKIE_SECURE`, `ARION_SESSION_HOURS` | no | Secure cookie flag; default session lifetime hours. |
| `ARION_CORS_ORIGIN` | no | Comma-separated allowed origins when dashboard/API are on different origins. |
| `ARION_CRON_KEY` | shared host | Secret for `/api/v1/cron/run`. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | yes | Database connection (plus `DB_ROOT_PASSWORD` for the local compose DB). |
| `ARION_OWNER_USERNAME`, `ARION_OWNER_PASSWORD`, `ARION_OWNER_NAME`, `ARION_OWNER_EMAIL` | bootstrap | Single owner seed for `bin/console install` (password stored only as hash). |
| `ARION_UPLOAD_PATH`, `ARION_BACKUP_PATH`, `ARION_DOCS_PATH` | no | Filesystem paths; relative docs path resolves from backend root. |
| `ARION_MAX_BODY_KB`, `ARION_TRUST_PROXY` | no | Global payload cap (default 2048), trust `X-Forwarded-For` when behind a trusted proxy. |
| `ARION_ENV_FILE` | no | Override `.env` location (Docker uses `/var/www/html/.env`). |


## Identity / ecosystem upgrade deployment notes

- Run migrations `007_identity_oauth.sql` and `008_ecosystem.sql` (automatic via `backend/bin/console migrate` or the deploy script's one-time setup call). They are additive and safe for existing apps/data; back up the database first.
- `.env` additions:
  - `ARION_USER_SESSION_HOURS=720`
  - `ARION_SUPPORT_PATH=<docroot>/backend/storage/support` (create directory writable by PHP; keep inside protected `backend/` so it is not web-accessible)
  - `ARION_OAUTH_ACCESS_TTL=900`, `ARION_OAUTH_REFRESH_TTL_DAYS=30`
  - `ARION_SMS_PROVIDER=melipayamak` plus real `MELIPAYAMAK_API_KEY` + `MELIPAYAMAK_FROM` (or `MELIPAYAMAK_USERNAME`/`MELIPAYAMAK_PASSWORD`). Until credentials are present, production OTP endpoints return `503 sms_not_configured`; never set `log` in production.
- Root `.htaccess` must rewrite `/.well-known/openid-configuration` to `/api/v1/.well-known/openid-configuration` (handled by `scripts/deploy_shared.py` `ROOT_HTACCESS`) and redirect legacy owner dashboard paths to `/owner/*`.
- Ensure `backend/storage/support` and `backend/storage/logs` are blocked by `backend/.htaccess` (deny all); verify `https://<domain>/backend/.env` and `/backend/storage/support/.gitkeep` return 403.
- Frontend static export now includes `/` (public landing), `/account/*`, `/portal/*`, `/owner/*` and `/login/`. Old bookmarks under `/apps/`, `/analytics/`, etc. are redirected to `/owner/*` by root `.htaccess`.
- Configure hosting cron (hourly) for `/api/v1/cron/run?key=<ARION_CRON_KEY>` to run retention (including expired OTP/OAuth/deletion purges), scheduled backups and leaderboard snapshots.
- No new PHP extensions are required beyond existing requirements plus `openssl` (for RSA OIDC signing keys/JWKS; already used in typical PHP builds) and existing `fileinfo` (support attachment MIME validation). Ensure `openssl` extension is enabled (it was present on the shared host).
- If `openssl` RSA key generation is unavailable, OIDC signing/JWKS will return errors; check PHP `openssl` extension before enabling Login with ARION.
