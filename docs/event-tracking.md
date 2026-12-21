# Event Tracking

## Endpoint

`POST /api/v1/sdk/events` — authenticated with the public client key (`X-ARION-Key`).

```http
POST /api/v1/sdk/events HTTP/1.1
Content-Type: application/json
X-ARION-Key: arion_pk_…

{
  "installation_id": "d94a0f53-3a71-4d9e-9d4a-8a0e1f7c2b11",
  "session_id": "b0e7b3a1-6ad2-4f7b-9d5f-2f2a4c9e1d33",
  "app_version": "2.1.0",
  "sdk_version": "1.0.0",
  "platform": "android",
  "events": [
    {
      "id": "c9f2a4e1-8e0c-4f8e-9f7b-7d5c1a2b3c4d",
      "name": "screen_view",
      "timestamp": "2026-12-21T10:15:30.123Z",
      "session_id": "b0e7b3a1-6ad2-4f7b-9d5f-2f2a4c9e1d33",
      "properties": { "screen": "home" }
    }
  ]
}
```

## Requirements

| Field | Rules |
| --- | --- |
| `installation_id` | Required. 6–80 chars of letters, numbers, `. : _ -`. The SDK generates a persistent UUID. |
| `session_id` (top-level or per event) | Optional. Same format. Per-event value overrides top-level. |
| `events` | Required non-empty array; max = `api.event_batch_size` setting (default 100, hard max 500). Entire request body ≤ `api.max_payload_kb` (default 256 KB). |
| `events[].id` | Required unique client id (6–80 chars). Idempotency key; a UUID is recommended. Duplicate ids within one batch are rejected; ids already stored for this application are counted as `duplicates`. |
| `events[].name` | `^[a-z][a-z0-9_]{1,63}$`. Standard or custom. |
| `events[].timestamp` | ISO-8601 string or epoch seconds/milliseconds. Accepted range: 400 days in the past to 5 minutes in the future. Missing/invalid timestamps reject only that event. |
| `events[].properties` | Optional JSON object (not a list) serialized ≤ 8 KB. |

Top-level `app_version`, `sdk_version`, `platform` are stored on every event in the batch (max 40/32/20 chars).

## Standard events

| Event | Typical properties |
| --- | --- |
| `app_open` | — (automatic) |
| `app_close` | `session_duration_ms` (automatic) |
| `session_start` | — (automatic) |
| `session_end` | `duration_ms` (automatic) |
| `screen_view` | `screen` |
| `button_click` | `button`, `screen` |
| `ad_view` | `placement`, `campaign_id` (internal) / Tapsell fields as appropriate |
| `ad_click` | `placement`, `campaign_id` |
| `purchase` | `sku`, `value`, `currency` |
| `feature_used` | `feature` (used by Feature usage analytics) |
| custom | anything JSON-serializable ≤ 8 KB, e.g. `onboarding_step` |

## Response

HTTP 200 always for structurally valid requests; per-event problems are reported individually:

```json
{
  "data": {
    "received": 5,
    "accepted": 4,
    "duplicates": 0,
    "rejected_count": 1,
    "rejected": [{ "index": 1, "id": "…", "error": "Event name must be lowercase letters, numbers and underscores (2-64 chars)." }]
  }
}
```

Structural problems return `422 validation_error` (e.g. missing `installation_id`, empty `events`, too many events, invalid top-level types). `403 module_disabled` when `analytics` is disabled for the application.

## Idempotency and retries

- Unique key `(application_id, event_uid)` makes ingestion idempotent.
- The SDK keeps the same event id for every retry; resending a batch returns `accepted: 0, duplicates: N` and never double-counts users, sessions or events.
- Session rows are keyed by `(application_id, session_uid)`; late-arriving `session_end` updates the existing session's end time and duration.
- SDK retry policy: network error / 5xx / 429 → exponential backoff (`2s × 2^attempts`, cap 15 min, respects `Retry-After`); 401/403/404 → drop batch.

## Offline queue (SDK)

- Stored in SQLite table `event_queue` with `event_id UNIQUE`, payload JSON, attempts and `next_attempt_at`.
- Bounded by `maxQueueSize` (default 500 newest events).
- Delivered when connectivity returns, every `flushIntervalSeconds` (default 30s), 1.5s after events are queued, when the app backgrounds, or on `ARION.flush()`.

## Best practices

- Track meaningful user actions, not keystrokes or sensitive data.
- Keep properties small and consistent; do not send personal identifiers in properties — use `ARION.identify(userId)` instead (app-scoped, privacy-conscious attribution).
- Do not block UI on tracking; the SDK is asynchronous and never throws.
