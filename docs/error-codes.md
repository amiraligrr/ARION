# Error Codes

Every error response has the same JSON shape and an `X-Request-Id` header for correlation:

```json
{
  "error": {
    "code": "validation_error",
    "message": "The given data was invalid.",
    "details": { "fields": { "name": ["This field is required."] } }
  }
}
```

`details` is always an object (empty `{}` when there is nothing extra). Stack traces, SQL errors and credentials are never returned.

## HTTP status overview

| HTTP | Meaning |
| --- | --- |
| 200 / 201 / 204 | Success / created / no content |
| 304 | Config or icon not modified (ETag) |
| 400 | Malformed request |
| 401 | Missing/invalid authentication |
| 403 | Authenticated but not allowed (CSRF, disabled app/module, cron key) |
| 404 | Resource or endpoint not found |
| 405 | HTTP method not allowed (`Allow` header set) |
| 409 | Conflict (duplicate, incompatible schema, running backup, etc.) |
| 413 | Payload too large |
| 422 | Validation error |
| 429 | Rate limited (`Retry-After` + details) |
| 500 | Unexpected server error (reference request id) |
| 503 | Service/database temporarily unavailable |

## Codes by domain

### Validation & request

| Code | HTTP | Meaning / fix |
| --- | --- | --- |
| `validation_error` | 422 | Field validation failed; see `details.fields`. |
| `record_validation_failed` | 422 | Dynamic record does not match its schema; `details.fields` maps field names to messages, including `Unknown field.` and `This field is required.` |
| `invalid_json` | 400 | Body is not a JSON object. |
| `payload_too_large` | 413 | Body exceeds global limit (`ARION_MAX_BODY_KB`, default 2048 KB) or SDK limit (`api.max_payload_kb`, default 256 KB). |
| `rate_limited` | 429 | Too many requests; `details.retry_after` seconds. |
| `not_found` | 404 | Unknown endpoint. |

### Authentication & authorization

| Code | HTTP | Meaning / fix |
| --- | --- | --- |
| `unauthenticated` | 401 | Owner session cookie missing/expired/revoked. Sign in again. |
| `invalid_credentials` | 401 | Wrong owner username/password. |
| `too_many_attempts` | 429 | Failed-login lockout active; wait for the window (`details.retry_after_minutes`). |
| `csrf_invalid` | 403 | Missing/mismatched `X-CSRF-Token` on an owner write request. |
| `missing_api_key` | 401 | `/sdk/*` request without `X-ARION-Key` or Bearer token. |
| `invalid_api_key` | 401 | Key unknown or rotated. Copy the current public key from the dashboard. |
| `app_disabled` | 403 | Application status is `disabled`; owner must enable it. |
| `module_disabled` | 403 | The requested module is disabled for this application. |
| `schema_disabled` | 403 | Record schema exists but `enabled = false`. |
| `invalid_cron_key` | 403 | Wrong/missing `key` on `/cron/run`. |

### Resources

| Code | HTTP | Meaning |
| --- | --- | --- |
| `app_not_found` | 404 | Unknown application id/App ID. |
| `schema_not_found` | 404 | Unknown schema or schema does not belong to this application. |
| `record_not_found` | 404 | Unknown dynamic record. |
| `campaign_not_found` | 404 | Unknown campaign or campaign not available for this app/placement. |
| `event_not_found` | 404 | Unknown event id. |
| `user_not_found` | 404 | Unknown installation id. |
| `session_not_found` | 404 | Unknown session id. |
| `error_not_found` | 404 | Unknown error report id. |
| `doc_not_found` | 404 | Unknown docs slug / missing documentation file. |
| `openapi_not_found` | 404 | OpenAPI specification file missing on server. |
| `backup_not_found` | 404 | Unknown backup record. |
| `backup_file_missing` | 404 | Backup record exists but file is missing on disk. |
| `backup_not_ready` | 404 | Backup is not in `completed` status. |

### Conflicts & domain rules

| Code | HTTP | Meaning |
| --- | --- | --- |
| `conflict` | 409 | Generic conflict. |
| `owner_exists` | 409 | Owner account already exists (exactly one allowed). |
| `schema_exists` | 409 | Schema with that name already exists for the application. |
| `schema_incompatible` | 409 | Attempt to remove/retype a field while records exist or add a required field without default. |
| `schema_has_records` | 409 | Deleting a schema with records requires `?force=1` (`details.records_count`). |
| `backup_running` | 409 | Another backup is currently running; cannot start/delete concurrently. |
| `email_taken` / `username_taken` | 409 | Profile update conflict. |

### Backup & server

| Code | HTTP | Meaning |
| --- | --- | --- |
| `backup_failed` | 500 | `mysqldump` failed or produced an empty file. Row is marked `failed` with message; check `mysqldump` availability and DB env. |
| `backup_storage_unavailable` | 503 | Backup directory is not writable. |
| `storage_unavailable` | 503 | Upload directory not writable or image could not be stored. |
| `key_decrypt_failed` | 503 | Stored client key cannot be decrypted with current `ARION_APP_KEY`; regenerate the key. |
| `database_unavailable` | 503 | Database connection failed. |
| `service_unavailable` | 503 | Service temporarily unavailable. |
| `server_error` | 500 | Unexpected error; correlates with server logs via the reference/request id. |

## Client handling guidance

- **Android SDK**: failures are converted to `ArionException(message, code)` / `Result.failure`; SDK never crashes the host app. 401/403 on event batches drop the batch; network/5xx/429 retry with backoff.
- **Dashboard**: displays `error.message`, maps `details.fields` to inline field errors, and on 401 redirects to login.
- When reporting a problem, include the `X-Request-Id` header value.
