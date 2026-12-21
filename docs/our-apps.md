# Our Apps

**Our Apps** is the official catalog of all applications covered by ARION. It is a separate module from Internal Ads: the catalog is the permanent directory of the owner's applications (name, description, icon, category, version, release status and store links) that connected applications can retrieve through the ARION API — for example to show an "Our other apps" screen.

## Catalog fields

Every registered application is also a catalog candidate:

| Field | Notes |
| --- | --- |
| `name`, `package_name`, `app_id` | Application identity. |
| `description` | Catalog description (editable from Our Apps). |
| `icon_url` | Uploaded icon (`/uploads/icons/...`) or generated branded SVG fallback (`/api/v1/apps/{app_id}/icon`). |
| `category` | `game`, `utility`, `productivity`, `lifestyle`, `education`, `finance`, `health`, `social`, `entertainment`, `other`. |
| `current_version` | Display version. |
| `release_status` | `released`, `beta`, `coming_soon`, `hidden`. |
| `catalog_listed` | Master visibility switch. |
| `sort_order` | Ordering in the catalog (ascending). |
| `myket_url`, `bazaar_url`, `website_url` | Optional links; `myket_url` is preferred as the primary store link. |

## Visibility rules (client API)

`GET /api/v1/sdk/our-apps` (public client key, module `our_apps` required) returns applications that are:

1. `status = active` (not disabled),
2. `catalog_listed = 1`,
3. `release_status` in `released`, `beta`, `coming_soon` (not `hidden`),

ordered by `sort_order ASC, name ASC`. Each item includes `is_self` for the requesting application.

If the application's Remote Config sets `our_apps_enabled = false`, the endpoint returns `{ "items": [] }`. If the module is disabled, it returns `403 module_disabled`.

### Item shape

```json
{
  "app_id": "app_1234567890ab",
  "name": "Lucky Wheel",
  "package_name": "com.amiraligrr.luckywheel",
  "description": "Spin the wheel and win rewards",
  "category": "game",
  "icon_url": "/api/v1/apps/app_1234567890ab/icon",
  "current_version": "2.1.0",
  "release_status": "released",
  "myket_url": "https://myket.ir/app/com.amiraligrr.luckywheel",
  "bazaar_url": "https://cafebazaar.ir/app/com.amiraligrr.luckywheel",
  "website_url": null,
  "is_self": false
}
```

`icon_url` may be relative; the Android SDK resolves it against the API origin automatically.

## Owner API

- `GET /api/v1/our-apps` — all applications with catalog metadata.
- `PATCH /api/v1/our-apps/{app_id}` — update `description`, `category`, `current_version`, `myket_url`, `bazaar_url`, `website_url`, `catalog_listed`, `release_status`, `sort_order`, and optionally upload a new `icon` (base64 PNG/JPEG/WebP ≤ 512 KB). Validated and audited (`catalog.updated`).
- `PUT /api/v1/our-apps/order` with `{ "ids": ["app_…", …] }` — assigns `sort_order` 0..n-1 for the listed apps in order (`catalog.reordered`).

## Dashboard

**Our Apps** shows every application in catalog order with:

- up/down ordering controls,
- inline **Listed** toggle and **Release status** selector,
- edit modal for description, links, category, version, sort order, icon and visibility,
- store-link shortcuts,
- a live **SDK catalog preview** panel showing exactly what connected apps receive.

## Android SDK

```kotlin
ARION.apps.getAll { result ->
    result.onSuccess { apps -> /* render list, open app.primaryUrl() */ }
    result.onFailure { /* render ARION.apps.cached() when offline */ }
}
```

- Successful responses are cached in SharedPreferences; if a later request fails and a cache exists, the SDK returns the cached catalog as a success.
- `ARION.apps.cached()` returns the last cached catalog synchronously.
- `ArionApp` exposes `appId, name, packageName, description, category, iconUrl, currentVersion, releaseStatus, myketUrl, bazaarUrl, websiteUrl, isSelf` and `primaryUrl()`.
