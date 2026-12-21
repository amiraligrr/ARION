# API Reference

Base path: **`/api/v1`**. Content type: JSON (`application/json`). Full machine-readable contract: [`openapi.yaml`](openapi.yaml) (also live at `GET /api/v1/openapi.yaml`).

## Conventions

- **Success envelope:** `{"data": ...}`; paginated lists add `"meta": {"page", "per_page", "total", "total_pages"}`.
- **Error envelope:** `{"error": {"code", "message", "details"}}` + `X-Request-Id`. See [`error-codes.md`](error-codes.md).
- **Pagination:** `page` (≥1, default 1), `per_page` (1–100, default 25/15/20 depending on endpoint).
- **Dates:** UTC. Query dates `YYYY-MM-DD`; stored timestamps returned as UTC strings (`YYYY-MM-DD HH:MM:SS`). Range max 366 days.
- **Rate limits:** fixed-window MySQL counters. Responses include `X-RateLimit-Limit` / `X-RateLimit-Remaining`; exceeding returns `429 rate_limited` with `Retry-After`.
- **Payload limits:** global body `ARION_MAX_BODY_KB` (default 2048 KB); `/sdk/*` body `api.max_payload_kb` (default 256 KB); event batches max `api.event_batch_size` (default 100).
- **Request ids:** `X-Request-Id` header on every response; logged with the request.

## Authentication

| Domain | Header / Cookie | Applies to |
| --- | --- | --- |
| Owner | `arion_session` HttpOnly cookie + `X-CSRF-Token` on `POST/PUT/PATCH/DELETE` | Everything except public endpoints and `/sdk/*` |
| Client app | `X-ARION-Key: arion_pk_…` (or `Authorization: Bearer …`) | `/sdk/*` only |

Public (no auth): `POST /auth/login`, `GET /health`, `GET /openapi.yaml`, `GET /apps/{id}/icon`, `GET /cron/run?key=…`.

## Endpoint groups

### Auth — owner
| Method | Path | Summary |
| --- | --- | --- |
| POST | `/auth/login` | Sign in; sets session cookie, returns owner + CSRF token |
| GET | `/auth/me` | Current owner + CSRF token |
| POST | `/auth/logout` | Revoke current session |
| POST | `/auth/change-password` | Change password; revoke other sessions |
| GET | `/auth/sessions` | List active sessions |
| DELETE | `/auth/sessions/{id}` | Revoke a session |
| PUT | `/auth/profile` | Update owner name/username/email |

### Overview & system
| Method | Path | Summary |
| --- | --- | --- |
| GET | `/dashboard/overview` | Stats, 7-day activity, app usage/ranking, recent events/API activity, ad performance, health |
| GET | `/search?q=` | Apps, schemas, campaigns |
| GET | `/notifications` | Notifications + unread count |
| POST | `/notifications/{id}/read`, `/notifications/read-all` | Mark read |
| GET | `/system/health` | Component details, request series, recent API errors, jobs, storage, last backup |
| GET | `/system/api-logs` | API logs (filters: `app_id`, `method`, `status_class=2xx|4xx|5xx`, `errors_only`, `path`) |
| GET | `/security/audit-logs` | Audit trail (`actor_type`, `action`) |
| GET | `/security/errors` | Error reports (`app_id`, `status`) |
| PATCH | `/security/errors/{id}` | Set status `open|resolved|ignored` |

### Applications
| Method | Path | Summary |
| --- | --- | --- |
| GET | `/apps` | List with summary metrics + counts (`search`, `status`, `category`) |
| POST | `/apps` | Register; returns app + `client_api_key` (201) |
| GET | `/apps/{id}` | Detail: modules, verification, connections, stats, recent events/errors, schemas, config summary |
| PATCH | `/apps/{id}` | Edit fields / icon |
| DELETE | `/apps/{id}` | Delete app + data; body `{confirm: package_name}` |
| POST | `/apps/{id}/status` | `{status: active|disabled}` |
| POST | `/apps/{id}/regenerate-key` | New public key immediately; old key invalid |
| GET | `/apps/{id}/key` | Reveal public key (audited) |
| GET / PUT | `/apps/{id}/modules` | Read / set module flags `{modules: {key: bool}}` |
| GET | `/apps/{id}/ai-instructions?format=json|markdown&download=0|1` | Generated AI integration guide |
| POST | `/apps/{id}/purge` | `{scopes: [events|sessions|users|records|errors|ads|all_data], confirm: package_name}` |

`{id}` accepts the public App ID (`app_…`) or numeric id (where documented).

### Analytics, events, users, sessions
`GET /analytics/overview` (`app_id`, `from`, `to`, `version`, `event_name`), `GET /analytics/versions?app_id=`, `GET /events`, `GET /events/{id}`, `GET /users`, `GET /users/{id}`, `GET /sessions`, `GET /sessions/{id}`.

### Dynamic data
`GET/POST /schemas`, `GET/PUT/DELETE /schemas/{id}?force=1`, `GET /schemas/{id}/docs`, `GET /schemas/{id}/stats`, `GET/POST /records`, `GET /records/export?format=csv|json`, `GET /records/stats?schema_id=`, `GET/PATCH/DELETE /records/{id}`.

Records query supports `app_id`, `schema_id`, `search`, `from`, `to`, `sort` (`created_at|updated_at|id`), `order`, `filters[field]=value`, pagination.

### Internal Ads
`GET/POST /ads/campaigns`, `GET/PATCH/DELETE /ads/campaigns/{id}`, `POST /ads/campaigns/{id}/toggle`, `GET /ads/performance`, `GET /ads/placements`.

### Our Apps
`GET /our-apps`, `PATCH /our-apps/{id}`, `PUT /our-apps/order`.

### Remote Config
`GET /config?app_id=`, `GET /config/{app_id}/history?key=&limit=`, `PUT /config/{app_id}/{key}`, `DELETE /config/{app_id}/{key}`.

### Settings & backups
`GET/PUT /settings`, `GET/POST /backups`, `GET /backups/{id}/download`, `DELETE /backups/{id}`.

### Documentation
`GET /docs`, `GET /docs/{slug}` (owner session required).

### Client SDK API (`X-ARION-Key`)
| Method | Path | Summary |
| --- | --- | --- |
| POST | `/sdk/connect` | Handshake, installation upsert, module flags, config version |
| POST | `/sdk/events` | Batch events (idempotent, per-item results) |
| POST | `/sdk/identify` | Link app-scoped external user id |
| GET | `/sdk/schemas` | Enabled schemas |
| POST | `/sdk/records` | Submit validated record |
| GET | `/sdk/our-apps` | Published catalog |
| GET | `/sdk/ads?placement=&installation_id=&session_id=&limit=` | Eligible campaigns |
| POST | `/sdk/ads/impression`, `/sdk/ads/click` | Idempotent tracking |
| GET | `/sdk/config` | Config payload with `ETag` / `304` |
| POST | `/sdk/errors` | Handled exception report (idempotent) |

## Quick examples

```bash
# Owner login (cookie jar)
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"<owner>","password":"<password>"}' \
  https://<host>/api/v1/auth/login

# Register an app (replace CSRF token from login response)
curl -b cookies.txt -H 'Content-Type: application/json' -H 'X-CSRF-Token: <csrf>' \
  -d '{"name":"My App","package_name":"com.example.myapp","category":"utility"}' \
  https://<host>/api/v1/apps

# SDK handshake
curl -H 'X-ARION-Key: arion_pk_…' -H 'Content-Type: application/json' \
  -d '{"installation_id":"<uuid>","sdk_version":"1.0.0","app_version":"1.0.0","modules":["analytics"]}' \
  https://<host>/api/v1/sdk/connect
```
