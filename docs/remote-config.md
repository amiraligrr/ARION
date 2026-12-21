# Remote Configuration

Remote Config lets the owner change application behaviour without publishing a new APK. Values are typed, validated, versioned, audited, cached by the SDK and delivered with ETag support.

## Data model

- `remote_configs` — one row per `(application_id, config_key)` with JSON `value`, `value_type` (`boolean`, `integer`, `number`, `string`, `json`), optional `description`, per-key `version`, `updated_at`.
- `remote_config_history` — every change (`created`, `updated`, `deleted`) with previous/new value and type, key version, `changed_by`, `changed_at`.
- `applications.config_version` increments on every change and is returned to SDKs as the global config version.

## Default keys (seeded for every new application)

| Key | Type | Default | Purpose |
| --- | --- | --- | --- |
| `maintenance_mode` | boolean | `false` | App shows maintenance screen when true. |
| `maintenance_message` | string | `We'll be back shortly.` | Maintenance message. |
| `branding` | json | `{variant:"full", show_on_about:true, show_compact_footer:false, theme:"auto"}` | Branding presentation. `variant`: `full`, `compact`, `logo`, `none`; `theme`: `auto`, `dark`, `light`. Unknown keys rejected. |
| `feature_flags` | json | `{}` | Boolean/JSON feature flags read with dot paths (`feature_flags.new_ui`). Must be a JSON object. |
| `ads_enabled` | boolean | `true` | Master switch for ARION internal ads. |
| `our_apps_enabled` | boolean | `true` | Master switch for Our Apps catalog responses. |
| `ad_placements` | json | `{home_banner:"tapsell", home_native:"arion", rewarded:"tapsell", interstitial:"tapsell"}` | Placement → provider (`tapsell`, `arion`, `none`). |
| `min_sdk_version` | string | `1.0.0` | Minimum supported SDK version (semver); connect response flags `sdk.update_required`. |
| `refresh_interval_seconds` | integer | `900` | Suggested SDK refresh interval (30–86400). |
| `error_reporting_enabled` | boolean | `true` | Allow SDK error reports. |

Custom keys can be added from the dashboard (type chosen at creation: boolean, integer, number, string, json).

## Validation

- Key format: `^[a-z][a-z0-9_]{1,79}$`.
- Value must match the key/declared type (`boolean` must be JSON boolean, `integer` whole number, etc.); violations return `422 validation_error`.
- Known keys enforce their expected type even if another type is sent, and apply key-specific rules:
  - `branding`: only `variant`, `theme`, `show_on_about`, `show_compact_footer`; allowed values enforced.
  - `ad_placements`: object mapping placement keys to `arion | tapsell | none`.
  - `feature_flags`: JSON object.
  - `refresh_interval_seconds`: 30–86400.
  - `min_sdk_version`: `x.y.z`.
  - `maintenance_message`: string ≤ 500 chars.
- Defaults for new apps come from Settings → Branding (`default_variant`, `theme`, `show_on_about`, `show_compact_footer`).

## Delivery to SDKs

`GET /api/v1/sdk/config` (`X-ARION-Key`, module `remote_config` required)

```json
{
  "data": {
    "version": 7,
    "updated_at": "2026-12-21 10:00:00",
    "config": {
      "maintenance_mode": false,
      "maintenance_message": "We'll be back shortly.",
      "branding": { "variant": "full", "show_on_about": true, "show_compact_footer": false, "theme": "auto" },
      "feature_flags": { "new_ui": true },
      "ads_enabled": true,
      "our_apps_enabled": true,
      "ad_placements": { "home_banner": "tapsell", "home_native": "arion", "rewarded": "tapsell", "interstitial": "tapsell" },
      "min_sdk_version": "1.0.0",
      "refresh_interval_seconds": 900,
      "error_reporting_enabled": true
    }
  }
}
```

- Response carries `ETag: "<sha1(app_id:version)>"` and `Cache-Control: private, max-age=60`. Send `If-None-Match` to receive `304 Not Modified`.
- JSON objects are encoded as objects (empty config → `{}`), never arrays.

### SDK caching and safe defaults

- On success the SDK stores the config JSON + ETag in private SharedPreferences.
- On next launch the cached config loads synchronously before any network call.
- `ARION.config.getBool/getInt/getLong/getDouble/getString/getMap(key, default)` return the developer-provided default when a key is missing; getters never throw.
- Dot paths resolve nested objects: `feature_flags.new_ui`, `branding.variant`, `ad_placements.home_native`.
- After a successful `/sdk/connect` the SDK refreshes config once; `ARION.config.refresh { result -> }` triggers on demand; periodic refresh uses `flushIntervalSeconds` for flushing and the app may schedule config refresh using `refresh_interval_seconds`.

## Admin API

- `GET /api/v1/config?app_id=` — app info, `version`, `items[]` (key, value, type, description, per-key version, updated_at, is_default_key) and `history[]` (latest 20).
- `GET /api/v1/config/{app_id}/history?key=&limit=` — history, up to 300 rows.
- `PUT /api/v1/config/{app_id}/{key}` — body `{ "value": ..., "type"?: "...", "description"?: "...", "note"?: "..." }`. Creates or updates, increments key version and app config version, records history, audits `config.created`/`config.updated`.
- `DELETE /api/v1/config/{app_id}/{key}` — deletes the key (SDK falls back to built-in/default), records history, increments config version, audits `config.deleted`.

## Dashboard

**Remote Config** (application selector) provides:

- config version, refresh interval, last update summary;
- maintenance-mode quick toggle card;
- list of all keys with type, default/custom badge, version, description, value preview, updated time, Edit and Delete actions;
- specialized editors for `branding` (variant/theme/toggles + exact attribution preview), `ad_placements` (provider selectors) and `feature_flags` (key/value editor with JSON values); generic typed editors for other keys;
- **Add config key** dialog with type selector and validation;
- change history timeline with key filter, before/after values, actor and version;
- **SDK response preview** showing the exact `/sdk/config` payload and endpoint copy button.
