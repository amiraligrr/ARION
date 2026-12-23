# Analytics

ARION aggregates analytics from raw events, sessions and installations stored in MariaDB/MySQL. All timestamps are stored and bucketed in **UTC**. Every number in the dashboard comes from live SQL aggregations over these tables — there is no sample data.

## Data flow

1. SDK queues events offline (SQLite) and posts batches to `POST /api/v1/sdk/events` (max 100 events/batch, default limit 100).
   Apps that have their own backend/admin panel can also send a single standard `app_open` event via `POST /api/v1/sdk/app-open` (idempotent by `event_id`) in addition to their own server logs. Daily app opens are counted from these `app_open` events.
2. The server resolves the application from the client key, validates each event, upserts the installation and session, and inserts events with `INSERT` guarded by the unique key `(application_id, event_uid)`.
3. Retries with the same event UUID are counted as duplicates and skipped.
4. Session metrics are maintained on `sessions`:
   - `started_at` = earliest event time in the session;
   - `ended_at` = latest `session_end` event time;
   - `duration_seconds = ended_at - started_at` (never negative);
   - `events_count` = accepted events attached to the session.
5. Installation aggregates (`total_events`, `active_days`, `session_count`, `first_seen_at`, `last_seen_at`, latest `app_version`) are updated in the same ingestion flow. `active_days` is recalculated as `COUNT(DISTINCT DATE(occurred_at))` over the installation's events, so offline/out-of-order delivery cannot double count days.

## Standard events

`app_open`, `app_close`, `session_start`, `session_end`, `screen_view`, `button_click`, `ad_view`, `ad_click`, `purchase`, `feature_used` — plus any custom `lower_snake_case` event name (2–64 chars).

The SDK records `session_start`, `app_open`, `session_end` and `app_close` automatically. `feature_used` events may include `properties.feature` (or `feature_name`), which powers the Feature usage panel.

## Metrics (see [`metrics-definitions.md`](metrics-definitions.md) for exact semantics)

- **Active users** — distinct installations with at least one event in the selected range.
- **DAU average** — mean of daily distinct active installations across the selected days.
- **MAU** — distinct installations with events in the rolling 30 days ending at the range end date.
- **New installations** — installations whose `first_seen_at` falls in the range.
- **Sessions** — session rows with `started_at` in the range.
- **Average session duration** — mean `duration_seconds` of sessions with non-null duration in the range.
- **App opens** — count of `app_open` events in the range.
- **Events total** — count of all events in the range.
- **Retention D1/D7/D30** — share of new installations (eligible cohort) that recorded at least one event on calendar day N after installation (UTC). Cohorts near the end of the range without enough elapsed days are excluded from that rate.
- **Deltas** — percentage change vs the immediately preceding range of equal length.

## Dashboard views

- **Overview → Global activity**: 7/30/90 day trend of events and active users (all applications).
- **Analytics**:
  - Filters: application, date range (presets 7/30/90 or custom, max 366 days), app version, event type.
  - Metric cards with deltas, trend chart (events, active users, sessions), retention cards, feature usage, event breakdown chart + table, version distribution, application comparison table, cohort retention table, events log with search/pagination and event detail modal (decoded properties).
  - Event type filter adds an **Event focus** block (count, unique users, daily series) and restricts the breakdown to that event without altering the other core metrics.
  - Version filter applies to event counts, active users, app opens, sessions (session `app_version`), new installations (matched against `first_app_version` or current `app_version` for retention cohorts), breakdowns and the events log.
- **Application detail → Analytics** tab shows 7-day metrics, trend, event breakdown and version distribution for that app.

## Retention method

For each new installation `i` with `cohort_date = DATE(first_seen_at)`:

- Eligible for D`N` if `cohort_date <= to_date - N days`.
- Retained if at least one event exists with `occurred_at >= cohort_date + N days` and `< cohort_date + (N+1) days` (calendar day N after install, UTC).
- Rate = retained / eligible × 100 (shown as `—` when no eligible users exist yet).

## Notes and limits

- Date ranges longer than 366 days are rejected (`422 validation_error`).
- Global queries (no app filter) use dedicated indexes on `occurred_at`, `started_at` and `first_seen_at`.
- Cohort tables show the most recent up to 30 cohort days inside the range.
- Analytics never loads full event histories into memory; list endpoints are paginated (max 100 per page) and exports are streamed/capped server-side.
- Data older than the configured retention windows is removed by the retention job.

## API endpoints

`GET /api/v1/analytics/overview`, `GET /api/v1/analytics/versions`, `GET /api/v1/events`, `GET /api/v1/events/{id}`, `GET /api/v1/users`, `GET /api/v1/users/{id}`, `GET /api/v1/sessions`, `GET /api/v1/sessions/{id}` — all owner-authenticated.
