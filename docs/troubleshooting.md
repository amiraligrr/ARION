# Troubleshooting

## Dashboard & login

| Symptom | Cause | Fix |
| --- | --- | --- |
| Login says “Invalid username or password” | Wrong credentials or owner not seeded | Verify `ARION_OWNER_USERNAME`/`ARION_OWNER_PASSWORD`; run `php bin/console install` (Docker entrypoint does this automatically). |
| `429 too_many_attempts` | Failed-login lockout (default 5 failures / 15 min per username+IP) | Wait for the window, or clear `login_attempts` server-side / adjust Settings → Security. |
| Login succeeds but requests return `401 unauthenticated` | Cookies blocked or `Secure` cookie over HTTP | Serve over HTTPS (`ARION_COOKIE_SECURE=true` requires HTTPS; root `.htaccess` forces HTTPS on shared hosting). Check reverse proxy passes cookies. |
| Writes fail with `403 csrf_invalid` | Missing `X-CSRF-Token` | The dashboard sends it automatically after login/`auth/me`. Custom API clients must include it. |
| Dashboard redirects to `/login/` repeatedly | Session expired/revoked or cookie not stored | Sign in again; check system clock and `ARION_SESSION_HOURS`. |
| API returns HTML/404 on `/api/v1/...` | Rewrite `.htaccess` not applied | Ensure Apache `mod_rewrite` + `AllowOverride` allows the `.htaccess`; `api/index.php` and `api/.htaccess` must both exist. |
| Docs page shows 404 | Docs not uploaded or `ARION_DOCS_PATH` wrong | Upload `docs/*.md` + `openapi.yaml` to `backend/docs` and set `ARION_DOCS_PATH=docs` (relative to backend root). |

## Hosting & deployment

| Symptom | Cause | Fix |
| --- | --- | --- |
| `500` on any API call, blank page | PHP fatal (missing extension, bad `.env`) | Check host error log; verify PHP ≥ 8.3 with `pdo_mysql`, `sodium`, `mbstring`, `json`, `fileinfo`, `zlib`; set `ARION_DEBUG=true` briefly on a non-public staging environment only. |
| `503 database_unavailable` | Wrong DB env or DB unreachable | Verify `DB_HOST=localhost`, name/user/password; check MariaDB is running. |
| `backend/.env` accessible | Web server ignores `.htaccess` | Host must run Apache/LiteSpeed with `.htaccess`; otherwise move `backend/` outside the document root and adjust bootstrap path. |
| Uploads fail `storage_unavailable` | Upload directory not writable | `chmod` directory or point `ARION_UPLOAD_PATH` to a writable path under the docroot; ensure Apache can write. |
| Backup fails `backup_failed` | `mysqldump` missing / blocked / wrong credentials | Test `mysqldump` via SSH/panel or rely on the built-in PHP fallback (used automatically when `mysqldump` is unavailable). Ensure `ARION_BACKUP_PATH` is writable and outside public HTTP access. |
| “Worker has not run yet” warning | No background worker/cron | Docker: run the `worker` service. Shared hosting: add an hourly cron hitting `/api/v1/cron/run?key=<ARION_CRON_KEY>`. |
| Scheduled backup not running | `backup.enabled=false` or worker/cron inactive | Enable in Settings → Backup; verify the job shows a recent run in System Health. |
| Static dashboard works locally, fails on host | Wrong base path or missing `_next` assets | Upload all of `frontend/out` including `_next/` at the docroot root; don't upload `out` inside a subfolder unless serving from there. |
| Mixed content / API calls go to wrong origin | Dashboard always calls same-origin `/api/v1` | Keep the dashboard and API on the same domain (as in the shared hosting layout) or configure a reverse proxy. |

## Android SDK

| Symptom | Cause | Fix |
| --- | --- | --- |
| App never appears connected | Key rejected, wrong Base URL, no network, or SDK not initialized | Enable `debugLogging = true`, filter Logcat by `ARION`, confirm `ARION.initialize` runs in `Application.onCreate()`, verify base URL ends with `/api/v1`. |
| `401 invalid_api_key` | Key rotated/disabled or extra whitespace | Copy current public key from dashboard API & SDK page. |
| `403 app_disabled` | App disabled in dashboard | Enable it. |
| `403 module_disabled` | Module turned off for the app | Enable module or remove integration; SDK returns failure to callbacks. |
| `404 schema_not_found` on `ARION.record` | Schema doesn't exist for this app / disabled | Create/enable schema in Dynamic Data → Schemas with the exact name. |
| `422 record_validation_failed` | Data does not match schema | Compare field types/required/enum/limits via dashboard API docs or generated instructions. |
| Config never changes | Cached response (`304`) or refresh not called after dashboard edit | Call `ARION.config.refresh`, ensure key belongs to that app, verify value in dashboard SDK preview. |
| Events missing | Analytics module disabled, offline queue not flushed, invalid event names | Check `ARION.modules()`, call `ARION.flush()`, use `lower_snake_case` names, inspect `ARION.isConnected()`. |
| Emulator cannot reach local backend | `localhost` on emulator is the emulator itself | Use `http://10.0.2.2:4310/api/v1` and allow cleartext for local testing only. |
| Gradle fails resolving AGP/SDK | `dl.google.com` blocked | Keep Aliyun mirror repositories in `settings.gradle.kts` (already configured); ensure Android SDK platform 36 + build-tools installed. |
| Gradle wrapper download blocked | Network | Use a local Gradle 8.13 distribution or mirror; cached wrapper dist may already exist under `~/.gradle`. |
| Ads always empty | Placement not routed to `arion`, no active campaign, caps reached, or module/config disabled | Check `ad_placements` in Remote Config, campaign targeting/source app/placement/date window/impression limit, and frequency caps. |
| App crashes? | SDK is defensive by design; any observed crash should be investigated in host code | Every SDK call is wrapped; callbacks are posted to main thread. Report with Logcat `ARION` output and dashboard request id. |

## Analytics & data

| Symptom | Cause | Fix |
| --- | --- | --- |
| Numbers look lower than expected | Offline events not yet uploaded, date range UTC boundaries, duplicates skipped by design | Check Events log for received times; understand metrics definitions (UTC days, distinct installations). |
| Retention shows `—` | No eligible cohort yet for D1/D7/D30 | Wait for calendar days to pass after installations; retention requires events on exact day N. |
| Records filter returns nothing | Wrong schema selected or field value type mismatch | Select the schema first; indexed numeric filters require numeric values; boolean filters use `true/false/1/0`. |
| CSV opens with odd characters in Excel | UTF-8 BOM is written intentionally | Fine for Excel; use UTF-8 import if needed. |
| Schema update rejected `409 schema_incompatible` | Removing/retyping a field while records exist | Keep old fields; add optional fields instead, or force-delete schema (destructive). |
| Old data still visible after changing retention | Retention job runs hourly (worker/cron) | Trigger `jobs:run --job=retention` or wait for cron. |

## Documentation & AI instructions

- If generated AI instructions mention a module you didn't expect, check **Applications → Modules** — the document reflects live configuration at generation time; regenerate after changes.
- If the Docs page shows an error, verify files exist in `docs/` (local) or `backend/docs/` (shared hosting). OpenAPI spec: `/api/v1/openapi.yaml`.
