# Schema Management

Schemas define the structure and validation rules for an application's dynamic records. Manage them in **Dynamic Data → Schemas** or through the owner API (`/api/v1/schemas`). Creating a schema automatically generates its API documentation (`GET /api/v1/schemas/{id}/docs` and the **API docs** button).

## Schema naming

- Record name: `^[a-z][a-z0-9_]{0,63}$` (lowercase snake case, max 64 chars).
- Unique per application (`409 schema_exists`). Different applications can reuse the same name with independent definitions.
- Up to 40 fields per schema; up to 10 indexed fields.

## Field definition

Each field in `fields[]` supports:

| Property | Applies to | Rules |
| --- | --- | --- |
| `name` | all | `^[a-z][a-z0-9_]{0,63}$`, unique within the schema. |
| `type` | all | `string`, `integer`, `decimal`, `boolean`, `date`, `datetime`, `json`, `enum`. |
| `required` | all | boolean, default `false`. Missing required fields reject the record. |
| `default` | all | Optional value; validated with the same rules as incoming data. Applied when the field is missing/null. |
| `max_length` | string | 1–5000, default 1000. Values longer are rejected. |
| `min_length` | string | 0..`max_length`. |
| `min`, `max` | integer, decimal | Numeric bounds; integer bounds must be integers; `min ≤ max`. |
| `enum` | enum | Required non-empty list (1–50) of unique strings, each ≤ 100 chars. |
| `indexed` | scalar types | Boolean. Not allowed on `json`; builds rows in `dynamic_record_indexes` for fast exact filtering. |
| `description` | all | Optional, ≤ 255 chars, shown in docs and dashboard. |

### Type semantics

- **string** — JSON string, no null bytes, length checked in Unicode characters.
- **integer** — JSON integer only (floats/strings rejected).
- **decimal** — finite JSON number (integer or float), stored as decimal.
- **boolean** — JSON `true`/`false`.
- **date** — string `YYYY-MM-DD` (valid calendar date).
- **datetime** — ISO-8601 string; normalized to UTC `YYYY-MM-DDTHH:MM:SSZ`; year range 1970–2200.
- **json** — any non-null JSON value, serialized ≤ 16 KB.
- **enum** — string matching one of the allowed values.

Unknown field options in the definition or unknown fields in a record are rejected.

## Create / update API

`POST /api/v1/schemas`

```json
{
  "application_id": "app_1234567890ab",
  "name": "wheel_spin",
  "description": "Wheel spin rewards",
  "retention_days": 365,
  "fields": [
    { "name": "user_id", "type": "string", "required": true, "max_length": 64, "indexed": true },
    { "name": "wheel_id", "type": "integer", "required": true, "min": 1, "max": 100, "indexed": true },
    { "name": "reward", "type": "enum", "enum": ["coins", "gem", "none"], "required": true },
    { "name": "reward_value", "type": "decimal", "default": 0, "min": 0, "max": 1000000 }
  ]
}
```

`PUT /api/v1/schemas/{id}` accepts `name`? No — the record name is immutable. Accepted fields: `description`, `retention_days` (1–3650 or null), `enabled` (boolean), `fields`.

### Compatibility rules while records exist

- Every existing field must remain with the **same type**; removing or retyping returns `409 schema_incompatible`.
- Added fields must be optional (`required: false`) or provide a `default`.
- Changing `fields` increments the schema `version` (returned to SDKs in `/sdk/schemas`).
- When the schema has zero records, any valid field definition change is allowed.

### Delete

`DELETE /api/v1/schemas/{id}`

- Without records: deletes immediately.
- With records: `409 schema_has_records` with `details.records_count` unless `?force=1` is supplied. Forced deletion removes the schema and all of its records (and cascades index rows). The dashboard presents a confirmation dialog.

## Auto-generated documentation

`GET /api/v1/schemas/{id}/docs` returns:

- `markdown` — title, application, schema version, retention, endpoint, field table (type/required/constraints/indexed), HTTP request example, `ARION.record(...)` Kotlin snippet, response example and error behavior.
- `example` — `{ "schema": "...", "data": { ... } }` built from field defaults/sample values.

Documentation always reflects the current field definitions. The same markdown is available in the dashboard **API docs** modal with copy support.

## SDK discovery

`GET /api/v1/sdk/schemas` (client key) lists enabled schemas with `name`, `description`, `fields`, `version`, `retention_days` so an AI agent or SDK can generate correct `ARION.record` calls. Disabled schemas are omitted and reject ingestion with `403 schema_disabled`.

## Best practices

- Mark fields you filter by as `indexed` (e.g. `user_id`, `wheel_id`); keep indexed fields bounded (max 10).
- Prefer enums over free-form strings for categories.
- Set `required` + `default` deliberately: defaults make offline/older clients resilient.
- Keep `retention_days` aligned with the business need; deletion is permanent.
- Introduce new optional fields rather than renaming/removing fields so existing records remain valid.
