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

### Identity, OTP & OAuth

| Code | HTTP | Meaning / fix |
| --- | --- | --- |
| `sms_not_configured` | 503 | SMS provider credentials are missing (or dev log provider requested in production). Owner must configure `MELIPAYAMAK_API_KEY` + `MELIPAYAMAK_FROM` (or username/password) in server `.env`. Production never simulates SMS. |
| `otp_cooldown` | 429 | Resend cooldown active for this phone+purpose (`details.retry_after` seconds). |
| `otp_rate_limited` | 429 | Too many OTP requests for this phone or IP in the last hour. |
| `invalid_code` | 422 | Wrong/expired/used verification code (`details.attempts_remaining` on wrong code). |
| `too_many_attempts` | 429 | Too many wrong OTP or login attempts; wait before retrying (`details.retry_after_minutes` for login lockout). |
| `verification_required` | 422 | Registration/reset verification token missing, expired or already used; request a new code. |
| `account_exists` | 409 | Phone number already registered; sign in instead. |
| `account_inactive` | 403 | User account is suspended or pending deletion. Contact support. |
| `invalid_credentials` | 401 | Wrong owner or ARION user login credentials (generic for unknown phone/password). |
| `registration_disabled` | 403 | Owner disabled new ARION account registration (`identity.allow_registration`). |
| `unauthenticated` | 401 | Missing/expired owner or user session cookie. |
| `csrf_invalid` | 403 | Missing/mismatched `X-CSRF-Token` for the current domain session. |
| `username_taken` | 409 | Username already used (profile update). |
| `user_not_found` | 404 | Unknown ARION account public id. |
| `invalid_token` | 401 | OAuth bearer access token missing, invalid, expired, revoked or consent no longer covers scopes. |
| `token_audience_mismatch` | 403 | OAuth access token was issued for a different application than the `X-ARION-Key` calling `/sdk/identity/*`. |
| `invalid_client` | 401 | OAuth client_id unknown or disabled (OAuth standard error). |
| `invalid_grant` | 400 | Authorization code/refresh token invalid, expired, already used, PKCE mismatch or consent revoked; refresh token reuse revokes the token family. |
| `invalid_scope` | 400/redirect | Scope unknown, not allowed for client, or `openid` missing. |
| `invalid_request` | 400/redirect | Missing required OAuth parameter (e.g. PKCE challenge/response type) or unknown redirect URI (returned directly for untrusted redirect). |
| `unsupported_response_type` | redirect/400 | Only `response_type=code` is supported. |
| `unsupported_grant_type` | 400 | Only `authorization_code` and `refresh_token` grants are supported. |
| `access_denied` | redirect | User denied consent or cancelled Login with ARION. |
| `oidc_unavailable` | 503 | OIDC signing key could not be decrypted/loaded; check `ARION_APP_KEY`. |
| `achievement_exists` / `point_rule_exists` | 409 | Duplicate achievement/point-rule code in the same scope. |
| `achievement_not_found` / `point_rule_not_found` | 404 | Unknown achievement/point-rule id. |
| `ticket_not_found` / `attachment_not_found` | 404 | Unknown or unauthorized support ticket/attachment. |
| `ticket_closed` | 409 | User attempted to reply to a closed support ticket; create a new ticket. |
| `session_not_found` / `connection_not_found` / `consent_not_found` | 404 | Unknown user session, app connection or consent record. |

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
- **Dashboard**: displays `error.message`, maps `details.fields` to inline field errors, and on 401 redirects owner routes to `/login/`; user portal/account routes handle 401 by redirecting to `/account/login/?return=…` without touching owner auth.
- When reporting a problem, include the `X-Request-Id` header value.
