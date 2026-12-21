# Backup & Recovery

## How backups work

- **Manual:** Settings → Backup → **Create backup now**, or `POST /api/v1/backups` (owner + CSRF), or CLI `php bin/console backup:create`.
- **Scheduled:** enable in Settings → Backup (`backup.enabled=true`), set UTC time (`backup.time`, default `02:30`) and `backup.keep` (default 14). The worker (`php bin/console jobs:work`) or the hourly cron endpoint `/api/v1/cron/run?key=…` creates at most one scheduled backup per UTC day once the configured time has passed.
- **Mechanism:** `mysqldump --host=… --port=… --user=… --single-transaction --quick --routines --triggers --no-tablespaces --default-character-set=utf8mb4 <db> | gzip -c > <filename>.sql.gz`. Password is passed through `MYSQL_PWD` env to the subprocess (not in the command line). On hosts without `mysqldump` or when `proc_open` is blocked, the service falls back to a pure-PHP SQL dump (SHOW CREATE TABLE + batched INSERTs) gzipped with zlib.
- **Storage:** `ARION_BACKUP_PATH` (Docker: `/var/backups/arion`; shared hosting: `<docroot>/backend/storage/backups`, inside the denied `backend/` directory). File names `arion-YYYYMMDD-HHMMSS-<random>.sql.gz`.
- **Records:** each run inserts a `backups` row (`running` → `completed`/`failed`, size, message, trigger, creator) and updates `job_runs` (`backup`). Only one backup may run at a time (`409 backup_running`).
- **Retention:** after a successful backup, older completed backups beyond `backup.keep` are pruned (files and rows deleted). Failed rows/files are cleaned up.
- **Audit & notifications:** `backup.completed`, `backup.failed`, `backup.downloaded`, `backup.deleted` audit entries; owner notification per `notifications.on_backup`.
- **Download/delete:** `GET /api/v1/backups/{id}/download` streams the gzip through the authenticated owner session; `DELETE /api/v1/backups/{id}` removes file + row (not while running).
- **What is NOT in the dump:** `backend/.env` (secrets) and uploaded images in `ARION_UPLOAD_PATH` (icons/campaign images). Back up the uploads directory separately with the hosting file manager/rsync if you want a complete restore (uploads are re-generatable or re-uploadable).

## Restore procedure

1. **Prepare:** put the site in maintenance or stop writes (e.g., disable SDK apps or pause the worker) to avoid split data. Note the dump is gzip-compressed SQL.
2. **Decompress & verify:**
   ```bash
   gzip -t arion-YYYYMMDD-HHMMSS-xxxx.sql.gz
   gzip -dc arion-YYYYMMDD-HHMMSS-xxxx.sql.gz | head -n 20
   ```
3. **Restore into an empty or existing database** (point-in-time restore replaces current tables; existing tables are dropped/recreated by the dump):
   ```bash
   # Full restore (drop + recreate tables from the dump)
   gzip -dc backup.sql.gz | mysql --host=<host> --user=<user> -p <database>
   ```
   On shared hosting use phpMyAdmin → Import (select the `.sql.gz` or gunzip first if the panel only accepts `.sql`) or run via SSH/CLI if available. Ensure the DB user has DROP/CREATE/INSERT privileges.
4. **Server configuration:** ensure `backend/.env` still exists (it is not in the dump) with the same `ARION_APP_KEY`. **Important:** client keys are encrypted with `ARION_APP_KEY`; if the key changed, existing stored keys cannot be decrypted and must be regenerated per app.
5. **Re-apply files if needed:** restore the matching code version (migrations table `schema_migrations` comes from the dump, so do not run newer migrations against an older dump — deploy the matching code version first, or run `php bin/console migrate` after restoring if you intentionally upgrade).
6. **Uploads:** restore `uploads/` from your file backup if icons/campaign images are missing.
7. **Verify:** `GET /api/v1/health` operational; owner login works (sessions from the dump may still be valid until their expiry); dashboard shows expected apps/events/records; SDK connect works; System Health jobs show recent runs (trigger cron once).
8. **Resume:** re-enable worker/cron/apps.

## Disaster recovery (new server / new host)

1. Provision PHP 8.3+ + MariaDB + docroot as in [`deployment.md`](deployment.md). Deploy the repository code (backend + static frontend).
2. Create the database and user; create `backend/.env` with the **original `ARION_APP_KEY`** (otherwise app client keys need regeneration) and DB credentials. Generate a new `ARION_CRON_KEY` if desired.
3. Restore the latest verified backup into the database (procedure above). The `owners` row is included, so the existing owner login continues to work.
4. Upload docs (`backend/docs`) and optionally `uploads/`.
5. Configure cron `/api/v1/cron/run?key=…` hourly; verify health, login, an SDK connection and backup creation.
6. Rotate the owner password / keys if the old server was compromised.

## Backup best practices

- Copy backups off the server periodically (download via dashboard) — on-host backups do not protect against host loss.
- Test a restore into a scratch database at least occasionally; an untested backup is not a backup.
- Keep `ARION_APP_KEY` and `.env` in a secure password manager, separate from backups.
- Monitor `job_runs` / System Health → Background jobs and the last backup timestamp; resolve failed backups (`backup_failed` message contains the mysqldump error tail).
- Tune `backup.keep` and retention to fit hosting disk quotas (the dashboard shows backup storage usage).
