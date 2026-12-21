# Database Design

ARION uses one centralized MariaDB 10.3+ / MySQL 8+ database. All application-specific data is logically isolated by `application_id`; there is no database-per-app and no single unstructured JSON dump table.

- Charset/collation: `utf8mb4` / `utf8mb4_unicode_ci`, InnoDB.
- All timestamps stored in UTC (`DATETIME`/`DATETIME(3)`); DB session timezone `+00:00`.
- Migrations live in `backend/database/migrations/*.sql`, applied in filename order by `Arion\Core\Migrator` and tracked in `schema_migrations` (migration name, batch, applied_at).

## Entity overview

```text
owners 1───* owner_sessions                     login_attempts (standalone audit of attempts)
applications 1───* application_modules
applications 1───* application_versions
applications 1───* remote_configs 1───* remote_config_history
applications 1───* record_schemas 1───* dynamic_records 1───* dynamic_record_indexes
applications 1───* installations 1───* sessions 1───* events
installations 1───* identity_links
applications 1───* campaigns? (campaign_sources *──1 applications, destination_app_id nullable)
campaigns 1───* campaign_placements
campaigns 1───* ad_impressions 1───* ad_clicks
applications 1───* sdk_connections, error_reports
owners/applications ───* api_logs, audit_logs (no FK; logs survive deletions)
settings, notifications, rate_limits, job_runs, backups, schema_migrations
```

## Tables

### Authentication & platform
| Table | Key columns / indexes | Notes |
| --- | --- | --- |
| `owners` | `UNIQUE(username)`, `UNIQUE(email)` (email nullable) | Single owner row enforced by application logic; Argon2id hash. |
| `owner_sessions` | `UNIQUE(token_hash)`, index `(owner_id, expires_at)` | CSRF token, IP hash, UA, expiry, revocation. |
| `login_attempts` | index `(email, ip_hash, attempted_at)` | Failed/success attempts for lockout. |
| `settings` | PK `setting_key`, JSON `value` | Grouped settings merged over defaults in code. |
| `notifications` | index `(read_at, created_at)` | Owner notifications with severity/link. |
| `rate_limits` | PK `bucket_key` | Fixed-window counters (window_start, hits). |
| `schema_migrations` | `UNIQUE(migration)` | Migration history. |

### Applications
| Table | Key columns / indexes | Notes |
| --- | --- | --- |
| `applications` | `UNIQUE(app_id)`, `UNIQUE(package_name)`, `UNIQUE(client_key_hash)`, indexes `(status)`, `(catalog_listed, sort_order)` | Client key ciphertext never serialized to clients. Config version, SDK version, connection timestamps, catalog fields. |
| `application_modules` | `UNIQUE(application_id, module_key)` | 7 modules; enabled flag + optional settings JSON. |
| `application_versions` | `UNIQUE(application_id, version)` | Version tracking with `installations_count` and last seen. |

### Analytics
| Table | Key columns / indexes | Notes |
| --- | --- | --- |
| `installations` | `UNIQUE(application_id, installation_uid)`, indexes `(application_id, last_seen_at)`, `(application_id, external_user_id)`, `(application_id, first_seen_at)`, `(first_seen_at)` | Aggregates: session_count, active_days, total_events; device info. |
| `identity_links` | `UNIQUE(installation_id, external_user_id)`, index `(application_id, external_user_id)` | History of identify calls. |
| `sessions` | `UNIQUE(application_id, session_uid)`, indexes `(application_id, started_at)`, `(installation_id, started_at)`, `(started_at)` | Duration, events_count, versions. |
| `events` | `UNIQUE(application_id, event_uid)`, indexes `(application_id, occurred_at)`, `(application_id, name, occurred_at)`, `(installation_id, occurred_at)`, `(occurred_at)`, `(session_id)` | Idempotent event storage; properties JSON ≤ 8 KB enforced in app layer. |

### Dynamic data
| Table | Key columns / indexes | Notes |
| --- | --- | --- |
| `record_schemas` | `UNIQUE(application_id, name)` | Fields JSON (validated definitions), retention_days, version, enabled. |
| `dynamic_records` | indexes `(application_id, schema_id, created_at)`, `(application_id, schema_id, updated_at)`, `(installation_id, created_at)`, `(application_id, external_user_id, created_at)` | JSON data + denormalized schema_name. |
| `dynamic_record_indexes` | indexes `(application_id, schema_id, field_name, string_value)`, numeric, date equivalents; `(record_id)` | Normalized optional field indexes; cascade with record. |

### Internal ads
| Table | Key columns / indexes | Notes |
| --- | --- | --- |
| `campaigns` | index `(active, starts_at, ends_at)`, FK `destination_app_id → applications ON DELETE SET NULL` | Schedule, priority, impression_limit, image path. |
| `campaign_sources` | PK `(campaign_id, application_id)` | Which apps can display the campaign. |
| `campaign_placements` | `UNIQUE(campaign_id, placement_key)` | Optional daily/session caps per user. |
| `ad_impressions` | `UNIQUE(application_id, impression_uid)`, indexes `(campaign_id, shown_at)`, `(application_id, shown_at)`, `(campaign_id, placement_key, installation_uid, shown_at)` | Idempotent impressions, clicked_at, click_count. |
| `ad_clicks` | `UNIQUE(application_id, click_uid)`, indexes `(campaign_id, clicked_at)`, `(impression_id)` | Idempotent clicks linked to impressions. |

### Remote config & operations
| Table | Key columns / indexes | Notes |
| --- | --- | --- |
| `remote_configs` | `UNIQUE(application_id, config_key)` | Typed JSON value, description, per-key version. |
| `remote_config_history` | index `(application_id, config_key, changed_at)` | Before/after values, action, actor. |
| `sdk_connections` | `UNIQUE(application_id, installation_uid)`, index `(application_id, last_seen_at)` | Latest SDK/app version, device info, reported modules JSON. |
| `error_reports` | `UNIQUE(application_id, error_uid)`, index `(application_id, status, received_at)` | Message, stack trace, context JSON, occurrence/received times, status. |
| `api_logs` | indexes `(created_at)`, `(application_id, created_at)`, `(status_code, created_at)` | Request metadata + latency + error code; never bodies/secrets. |
| `audit_logs` | indexes `(created_at)`, `(action, created_at)` | Actor, action, entity, metadata JSON, IP hash. |
| `job_runs` | PK `job_name` | Last run status/message/duration for `retention`, `backup`. |
| `backups` | index `(created_at)` | Filename, size, status, trigger, message. |

## Idempotency & isolation invariants

- Unique keys ensure retries cannot double count: events, sessions, impressions, clicks, error reports, installations, config keys, schemas per app.
- Foreign keys use `ON DELETE CASCADE` from `applications` so deleting an app removes modules, versions, configs/history, schemas/records/indexes, installations/sessions/events, campaigns targeting via source cascade, impressions/clicks, connections, errors. `sessions.installation_id` / `events.session_id` survival rules use `SET NULL` where needed for partial purges.
- Every owner/client query builder requires `application_id` from trusted context.
- No arbitrary SQL endpoint exists; dynamic record filters only reference validated schema field names and bind values.

## Efficiency

- Analytics queries aggregate in SQL with range predicates on date-leading composite indexes; lists are paginated; exports stream/cap rows; event histories are never loaded wholesale into PHP memory.
- Retention job deletes old rows by indexed time columns in batches (simple DELETE statements) and cleans expired sessions, rate limits and login attempts.
- Connection: PDO with native prepares, exceptions, UTC session timezone, deadlock retry in `Database::transaction`.

## Backup relationship

`mysqldump --single-transaction --quick --routines --triggers --no-tablespaces` produces a consistent logical dump (gzip). All schema objects above are included; `.env` and filesystem uploads are **not** in the SQL dump (back up `uploads/` separately if needed). See [`backup-recovery.md`](backup-recovery.md).
