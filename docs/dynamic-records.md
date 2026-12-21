# Dynamic Records

The Dynamic Data engine lets every application store structured custom records in one centralized table without creating a new database table per app or per record type. Records are validated against a per-application schema, isolated by `application_id`, optionally indexed, and browsable/exportable from the dashboard.

## Data model

- `record_schemas` — named schema per application (`UNIQUE(application_id, name)`), JSON field definitions, schema `version`, optional `retention_days`, `enabled` flag.
- `dynamic_records` — validated JSON `data`, `schema_id`, `schema_name`, optional installation link and `external_user_id`, timestamps (`DATETIME(3)`).
- `dynamic_record_indexes` — one row per indexed field value (`string_value`, `number_value`, `bool_value`, `date_value`) with B-tree indexes for exact filtering without dynamic DDL.

## Client endpoint

`POST /api/v1/sdk/records` (`X-ARION-Key`)

```json
{
  "schema": "wheel_spin",
  "installation_id": "d94a0f53-3a71-4d9e-9d4a-8a0e1f7c2b11",
  "data": {
    "user_id": "user-12345",
    "wheel_id": 7,
    "reward": "gem",
    "reward_value": 12.5
  }
}
```

Response `201`:

```json
{ "data": { "id": 42, "schema": "wheel_spin", "created_at": "2026-12-21 10:15:30.123" } }
```

Behavior:

- Module `records` must be enabled (`403 module_disabled` otherwise); schema must exist for **this application** and be enabled (`404 schema_not_found` / `403 schema_disabled`).
- Unknown field names are rejected. Missing required fields, wrong types, out-of-range numbers, invalid dates/datetimes, invalid enums and the wrong JSON types are rejected with `422 record_validation_failed` and `error.details.fields = {field: [messages]}`.
- Defaults declared in the schema are applied server-side when a field is absent/null.
- `installation_id` (optional) is linked to the installation; if the SDK previously called `/sdk/identify`, the record automatically stores the installation's `external_user_id`. A client-supplied `external_user_id` is accepted only as attribution when no installation is linked and is never treated as authentication.
- SDK: `ARION.record("wheel_spin", mapOf(...)) { result -> ... }`. Lists available schemas: `GET /api/v1/sdk/schemas`.

Example schema `wheel_spin`:

| Field | Type | Rules |
| --- | --- | --- |
| `user_id` | string | required, max_length 64, indexed |
| `wheel_id` | integer | required, 1–100, indexed |
| `reward` | enum | required, values: `coins`, `gem`, `none` |
| `reward_value` | decimal | optional, default 0, 0–1,000,000 |
| `is_bonus` | boolean | optional, default false |
| `played_on` | date | optional |
| `meta` | json | optional |

## Record Explorer (owner API)

`GET /api/v1/records` supports:

| Parameter | Description |
| --- | --- |
| `app_id` | Public App ID (recommended); validated against known apps. |
| `schema_id` | Schema id; required to use `filters`. Validated to belong to the app when both given. |
| `search` | Matches `external_user_id`, installation uid, serialized data, or exact record id (max 80 chars, wildcard-escaped). |
| `from`, `to` | UTC dates on `created_at` (inclusive). |
| `sort` | Allow-list: `created_at` (default), `updated_at`, `id`. |
| `order` | `desc` (default) or `asc`. |
| `page`, `per_page` | Pagination (`per_page` max 100). |
| `filters[field]=value` | Exact field filters. Field must exist in the selected schema. Indexed fields use `dynamic_record_indexes` (string/enum, numeric, boolean, date/datetime normalized to UTC); non-indexed fields use `JSON_UNQUOTE(JSON_EXTRACT(...))`. |

Other owner endpoints:

- `POST /records` — create a record manually (`application_id`, `schema_id`, `data`).
- `GET /records/{id}` — decoded record with installation/user info.
- `PATCH /records/{id}` — validate new data, replace JSON, rebuild index rows.
- `DELETE /records/{id}` — delete record (indexes cascade).
- `GET /records/stats?schema_id=` (or `/schemas/{id}/stats`) — total, today, unique external users, last record time, 7-day counts.
- `GET /records/export?format=csv|json&...` — same filters as the explorer; streamed, up to `limit` rows (default 10,000, max 50,000). CSV has UTF-8 BOM and neutralizes formula-injection prefixes (`= + - @`).

No endpoint accepts raw SQL. Identifiers (sort columns, filter fields) are validated against allow-lists/schema definitions; values are bound parameters.

## Retention

- Each schema may define `retention_days` (1–3650). When null, the platform default `retention.records_days` (Settings, default 730 days) applies.
- The retention job deletes records older than the cutoff; index rows cascade.

## Export format

CSV columns: `id, app_id, schema, installation_uid, external_user_id, data (JSON), created_at`.
JSON export is an array of record objects with decoded `data`.
