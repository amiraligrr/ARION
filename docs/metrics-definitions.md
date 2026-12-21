# Metric Definitions

All analytics are computed in SQL over `events`, `sessions` and `installations`, bucketed by **UTC** calendar days. Date ranges use `from` 00:00:00 UTC inclusive and `to` + 1 day exclusive. The maximum range is 366 days. "Previous period" is the immediately preceding range of equal length.

## Core metrics

| Metric | API field | Definition |
| --- | --- | --- |
| Active users | `metrics.active_users` | `COUNT(DISTINCT installation_id)` from events in range (app/version filters applied). |
| DAU average | `metrics.dau_avg` | Mean of daily `COUNT(DISTINCT installation_id)` across each day in the range (days with no events count as 0). |
| MAU | `metrics.mau` | `COUNT(DISTINCT installation_id)` with ≥1 event in the rolling 30 days ending on `to` (inclusive). |
| New installations | `metrics.new_installations` | Installation rows with `first_seen_at` in range (version filter matches `first_app_version`). |
| Sessions | `metrics.sessions` | Session rows with `started_at` in range (unique `session_uid` per installation enforced). |
| Average session duration | `metrics.avg_session_duration_seconds` | `AVG(duration_seconds)` over sessions started in range with non-null duration (ended sessions). Displayed formatted; `0` when none. |
| Total session duration | `metrics.total_session_duration_seconds` | Sum of `duration_seconds` for sessions started in range. |
| App opens | `metrics.app_opens` | Count of events with `name = 'app_open'` in range. |
| Events total | `metrics.events_total` | Count of all events in range. |
| D1 / D7 / D30 retention | `metrics.retention.d1/d7/d30` | See retention below. `null` when no eligible cohort users. |
| Deltas | `deltas.*` | `(current - previous) / previous × 100`, rounded to 1 decimal. `0` if both 0; `null` if previous is 0 and current > 0. |

Version filter (`version`): events matched by `events.app_version`; sessions by `sessions.app_version`; new installations by `installations.first_app_version`; retention cohorts by installations where `first_app_version = version OR app_version = version` (outcome events are not version-filtered). `events_total`, `active_users`, `app_opens` therefore reflect only the selected version; `sessions`/`new_installations` reflect rows tagged with that version.

## Retention

- Cohort: installations grouped by `DATE(first_seen_at)` (UTC) within the range.
- For `N ∈ {1, 7, 30}`:
  - **Eligible**: users whose cohort date `<= to_date − N days`.
  - **Retained**: eligible user has at least one event with `occurred_at` in `[cohort_date + N days, cohort_date + (N+1) days)` — i.e. active on calendar day N after install.
  - **Rate**: retained / eligible × 100, rounded to 1 decimal; `null` if eligible = 0.
- `retention.cohorts[]` returns one row per cohort date (most recent up to 30 days in range) with `users`, `d1`, `d7`, `d30`. `retention.cohort` shows the aggregate range and total new users.

## Breakdowns

- **Event breakdown** — grouped by `events.name`: `count`, `unique_users = COUNT(DISTINCT installation_id)`, top 50 by count. With `event_name` filter it contains only that event; `event_focus` adds count, unique users and a daily series for that event.
- **Event focus** — for a selected event type: occurrences in range, unique users, daily series (count, unique_users).
- **Feature usage** — from `name = 'feature_used'` events: feature = `properties.feature` (or `feature_name`, else `unspecified`), `count`, `unique_users`, top 20.
- **Version distribution** — events grouped by `COALESCE(app_version,'unknown')`: events and distinct users, top 20.
- **Application comparison** — for every application (independent of the app filter): events, active users, sessions and new installations in range, sorted by events desc.
- **Trend series** — per UTC day: events, active_users, app_opens, sessions, avg_session_duration_seconds, new_installations (zero-filled days).

## Ads metrics

| Metric | Definition |
| --- | --- |
| Impressions | Count of `ad_impressions` rows in range (`shown_at`), optionally filtered by `application_id`; idempotent per `(application_id, impression_uid)`. |
| Clicks | Count of `ad_clicks` rows in range (`clicked_at`), idempotent per `(application_id, click_uid)`. |
| CTR | `clicks / impressions × 100`, rounded 2 decimals (0 when impressions = 0). |
| Reach | `COUNT(DISTINCT installation_uid)` over impressions in range (unique installations; null installation ids ignored). |
| Active campaigns | Campaigns currently effective `active` (active flag, within window, limit not reached). |
| Campaign effective status | `paused` if active flag false; `scheduled` before `starts_at`; `ended` after `ends_at`; `exhausted` if total impressions ≥ `impression_limit`; otherwise `active`. |
| Per-placement stats | Impressions/clicks/CTR/reach grouped by `placement_key`. |
| Daily series | Per UTC day: impressions, clicks (zero-filled). |

## System metrics (health)

| Metric | Definition |
| --- | --- |
| API availability (overview) | Percentage of `api_logs` rows in the last 24 hours with `status_code < 500`; 100% when no requests. |
| API status component | Error rate = 5xx / total × 100 over 24h: `operational` < 3%, `warning` < 10%, `error` ≥ 10%. |
| Latency avg / max / p95 | Computed from `api_logs.duration_ms` in the last 24h; p95 = value at offset `floor(total × 0.95)` ordered ascending. |
| Request volume | `api_logs` count per day over the last 7 days (all `/api/v1` requests). |
| Status breakdown | Counts of 2xx, 3xx, 4xx, 5xx in last 24h. |
| Event ingestion | Events `received_at` in 1h / 24h / 7d; status operational if apps exist and events arrived in 24h (or no apps), warning otherwise. |
| SDK connections | Distinct applications with `sdk_connections.last_seen_at` in 24h/7d; operational when ≥1 in 7 days or no apps, else warning. |
| Storage | Database size (`information_schema` data+index), uploads directory size, backups directory size, disk free/total from server; warning ≥85% used, error ≥95%. |
| Background jobs | Last run status/message/duration from `job_runs` for `retention` and `backup`; warning if never run, error if last run failed. |
| Overall health | `error` if any component is error/unavailable; `warning` if any warning; else `operational`. |

## User aggregates

- **Session count** — number of session rows for the installation.
- **Active days** — number of distinct UTC calendar dates with ≥1 event for the installation (recalculated on ingestion).
- **Total events** — accepted event count for the installation (duplicates never counted).
- **Last seen** — latest connect/event activity timestamp on the installation.

## Recent events / API activity (overview)

- Recent events: latest 8 events ordered by `occurred_at DESC, id DESC` with app name/icon and installation identifiers.
- Recent API activity: latest 10 `api_logs` rows ordered by id desc with method, path, status, latency, actor app name.
