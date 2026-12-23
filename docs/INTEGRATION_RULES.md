# ARION Integration Guide & Strict Rulebook

This is the canonical integration rulebook for **every application covered by
ARION** — whether built by AppFactory, maintained directly, or backed by its own
server/admin panel. Generated per-app instructions
(`GET /api/v1/apps/{id}/ai-instructions`) are a subset of these rules and must
be read together with this document.

## 1. Identity of an application

| Field | Meaning |
| --- | --- |
| App ID | `app_…` opaque ARION application identifier (one per package). |
| Package name | Android `applicationId` / package, unique per app. |
| Public client API key | `arion_pk_…` safe to embed in the APK; app-scoped only. |
| Base URL | `https://<arion-host>/api/v1` (SDK `ARIONConfig.baseUrl`). |
| OAuth client | Public client `arion_app_<app_id>`; no client secret exists. |
| Default redirect URI | `arion-<lowercase packageName>://oauth/callback`. |
| Allowed scopes | `openid` (required), `profile`, `profile:city`, `phone`. |
| Record schemas | Validated schemas published in dashboard (e.g. `app_action`). |

### Non-negotiable security rules

1. **Only the public client key may be embedded in an app.** Owner sessions,
   owner password, owner cookies/CSRF tokens, OAuth client secrets, DB
   credentials, `.env` values and admin tokens must never be in source,
   resources, BuildConfig, logs, APKs, exported metadata, or generated docs.
2. **Three auth domains never mix:** owner (`arion_session` + CSRF),
   app client (`X-ARION-Key`, `/sdk/*` only), end-user (`arion_user_session` +
   CSRF or OAuth bearer). Apps call only `/sdk/*` and OAuth endpoints (plus
   public endpoints explicitly intended for them).
3. **No public owner signup, no SaaS, no billing, no multi-tenancy.** One owner.
4. **Public OAuth clients use Authorization Code + PKCE S256 only.** No implicit
   flow, no client secret, no custom ARION phone/password form inside apps.
5. **Never translate/shorten/rewrite `Powered by ARION`.** Full branding
   (`ARIONBrandingView` `FULL`) must always be reachable in About/Settings and
   must show the exact expanded acronym **`ARION (Amiraligrr Resource & Intelligence Operations Network)`**.
   App UI must not add any other founder/company/made-by/made-with attribution lines.

## 2. SDK setup and initialization (Android)

- Use official SDK `com.amiraligrr.arion:arion-sdk` (currently `1.0.0`) or the
  bundled `app/libs/arion-sdk.aar`; keep `minSdk >= 24`.
- Permissions: `INTERNET`, `ACCESS_NETWORK_STATE`.
- Initialize **once** in `Application.onCreate()`:

```kotlin
ARION.initialize(
    context = this,
    apiKey = "arion_pk_…",
    config = ARIONConfig(
        baseUrl = "https://<arion-host>/api/v1",
        debugLogging = BuildConfig.DEBUG,
        autoTrackSessions = true,
        autoTrackAppOpen = true,
    ),
)
```

`ARION.initialize` never throws and never blocks. The app must launch and work
offline and without an ARION account.

## 3. Mandatory analytics, daily app opens and sessions

- The SDK automatically records `app_open`, `app_close`, `session_start`,
  `session_end` (play time) and `screen_view` helpers. **Do not disable
  `autoTrackAppOpen` or `autoTrackSessions` and do not emit duplicate manual
  `app_open` events in SDK apps.**
- Track meaningful actions:

```kotlin
ARION.screen("home")
ARION.track("feature_used", mapOf("feature" to "add_item"))
ARION.track("button_click", mapOf("button" to "save", "screen" to "editor"))
```

- Standard events: `app_open`, `app_close`, `session_start`, `session_end`,
  `screen_view`, `button_click`, `ad_view`, `ad_click`, `purchase`,
  `feature_used`; custom names `lower_snake_case`, ≤64 chars, properties ≤8 KB.
- Events queue offline in SQLite and retry idempotently by event UUID.
- **Apps with their own server, admin panel or sub-admin panel:** keep your own
  logs, **and additionally** send ARION-required logs:
  - Daily app opens: `POST /api/v1/sdk/app-open` (idempotent by `event_id`) or
    `POST /api/v1/sdk/events` for batches. ARION Analytics counts daily app
    opens/active users from `app_open` events.
  - Sessions/play time, screen views and key actions as events.
  - Key action history as validated records.
  - Login with ARION support and installation linking (section 5).
- AppFactory-generated apps get these automatically; do not remove them.

`POST /sdk/app-open` example:

```http
POST https://<arion-host>/api/v1/sdk/app-open
X-ARION-Key: arion_pk_…
Content-Type: application/json

{
  "installation_id": "stable-installation-id",
  "event_id": "appopen-2026-12-23-unique-key",
  "occurred_at": "2026-12-23T12:00:00Z",
  "platform": "android",
  "app_version": "2.0.0",
  "properties": {"source": "own-server"}
}
```

- `installation_id` 6–80 chars `[A-Za-z0-9._:-]`; stable per install/user.
- `event_id` 6–80 chars; retries must reuse it so opens never double-count.
- `properties` must be an object (not a list).

## 4. Dynamic records and app action history

- Use only published schema names/fields. Unknown fields or wrong types fail
  with `422 record_validation_failed`.
- AppFactory plans provision `app_action`:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `action` | string | yes | indexed, ≤64 chars, e.g. `item_created` |
| `target` | string | no | ≤120 chars |
| `metadata` | json | no | small structured context |

```kotlin
runCatching {
    ARION.record(
        "app_action",
        mapOf(
            "action" to "item_created",
            "target" to itemId,
            "metadata" to mapOf("source" to "editor"),
        ),
    )
}
```

- Record key user actions (create/save/delete/complete/purchase/support etc).
- SDK attaches `installation_id` automatically. Never block/crash UI if ARION
  is offline or rejects a record; queue/retry is handled by the SDK.
- Do not put secrets, phone numbers, passwords, tokens, or full personal data
  in record data/metadata.

## 5. Login with ARION (required for every app, including own-server apps)

ARION provides central end-user accounts (phone + OTP) and OAuth 2.0 / OIDC
provider. Apps must use the browser flow — never collect ARION phone/password.

### Manifest

```xml
<activity android:name=".MainActivity" android:launchMode="singleTask" android:exported="true">
    <!-- launcher intent-filter -->
    <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data
            android:scheme="arion-<lowercase.packageName>"
            android:host="oauth"
            android:path="/callback" />
    </intent-filter>
</activity>
```

### SDK flow

```kotlin
// onCreate and onNewIntent
ARIONIdentity.handleRedirect(intent)

// From a user action
ARIONIdentity.login(activity) { result ->
    result.onSuccess { user -> /* linked to installation already */ }
        .onFailure { error -> /* show message; keep app usable offline */ }
}

if (ARIONIdentity.isSignedIn()) {
    val user = ARIONIdentity.currentUser() // displayName, username, pictureUrl, role, isAdmin, claims
}
ARIONIdentity.logout { /* unlink + revoke tokens */ }
```

SDK behavior: generates PKCE verifier/challenge S256 + state + nonce; opens
`/oauth/authorize` with exact redirect URI; validates redirect/state; exchanges
code at `/oauth/token` (public client, no secret); stores rotating refresh
tokens; calls `/oauth/userinfo`; links installation with
`POST /sdk/identity/link`; refreshes on expiry/401; logout unlinks and revokes.

### Own-server / own-auth apps

In addition to your own auth, implement (or use a vetted OAuth/OIDC library):

1. `/oauth/authorize` Authorization Code + PKCE S256 (exact registered redirect).
2. `POST /oauth/token` token exchange/refresh (public `client_id`, no secret).
3. Verify `id_token` RS256 against `/oauth/jwks` (`kid`), verify `iss`, `aud`,
   `exp`, `nonce`; never trust unverified claims.
4. `GET /oauth/userinfo` with bearer; `POST /sdk/identity/link` with
   `X-ARION-Key` + bearer + `{installation_id}`.
5. Store tokens securely; rotate refresh tokens; on reuse/revocation clear
   session and force re-login. Support `POST /oauth/revoke` on logout.
6. `sub` is pairwise per app (never phone). Request `phone` only if needed.

### Account roles, portal, admin links, support, cloud sync

- Signed-in `ArionUser` includes `role` (`user|admin`) and `isAdmin`; admin role
  only unlocks an in-app badge/console link (`/owner/`). It does **not** grant
  owner API access from the app.
- Portal URL: `https://<arion-host>/portal/`; admin console:
  `https://<arion-host>/owner/`; support: `https://<arion-host>/portal/support/`.
- Support tickets: `ARIONIdentity.submitSupportTicket(...)`, `getSupportTickets`,
  `getSupportTicket`, `replySupportTicket`; attachments PNG/JPEG/WebP/PDF/txt
  ≤2 MB each, max 3/message.
- Cloud sync (optional, app-scoped, signed-in only):
  `ARIONIdentity.syncCloud(payloadJson)` with
  `{"since": n, "changes": [{"collection","item_id","data","deleted","updated_at"}]}`
  (ms `updated_at`, ≤100 changes, ≤64 KB/item, ≤5000 items/user; last-write-wins
  with conflicts returned). Never block local storage on sync failure.
- AppFactory apps include `ArionAccountCard`, `ArionSupportCard`, and
  `ArionCloudSync` helpers for these surfaces.
- Banned accounts: ARION login/API/OAuth returns `403 account_banned` with
  `{ban:{reason,permanent,banned_until,banned_at}, ban_token, support:true}`.
  ARION web surfaces show a dedicated ban page (banned from all apps, reason,
  permanent/timed expiry, support appeal form); timed bans lift automatically.
  Apps must stop using banned accounts, display the ban/support path and never
  bypass revocation. Bans apply across all ARION-covered apps.

## 6. Remote config, ads, Our Apps, errors

- Remote config: read keys with safe defaults; cached offline; refresh with
  ETag. Important keys: `maintenance_mode`, `maintenance_message`,
  `feature_flags.*`, `branding.*`, `ads_enabled`, `our_apps_enabled`,
  `ad_placements`, `min_sdk_version`, `error_reporting_enabled`,
  `identity_login_enabled`, `refresh_interval_seconds`.
- Maintenance mode: show `maintenance_message`; keep app safe and evaluable.
- Internal ads (`ARION.ads.load(placement)`) only for placements routed to
  `arion`; record impression/click; failure/empty must never block the app.
  Every app must support the `home_native` placement (`ArionAdSlot("home_native")`
  or equivalent SDK call) so the ARION house promotion can appear across all
  apps. Tapsell placements remain Tapsell-only; never fake rewarded verification.
- Our Apps catalog: `ARION.apps.getAll` with `ARION.apps.cached()` offline.
- Error reports: `ARION.reportError(throwable, mapOf("screen" to "..."))`; no
  secrets/personal data in context.

## 7. Branding

- Exact mandatory strings: `Powered by ARION` (via `ARIONBrandingView`) and the
  exact acronym expansion `ARION (Amiraligrr Resource & Intelligence Operations Network)`.
- Full variant in About/Settings (always reachable), and the expansion on app
  intro/footer as well. Compact footer optional per Remote Config. Never
  rewrite/translate either string.
- Only `Powered by ARION` + the exact acronym expansion in app UI/footer; no
  extra attribution/founder/made-by lines.
- ARION surfaces (public site, user portal) follow the shared theme; connected
  apps generated by AppFactory use Lucky Glass / Aurora Violet-Cyan theme.

## 8. AppFactory-managed apps

- AppFactory registers/reuses one ARION app per `packageName`, ensures OAuth
  redirect URI, keeps required modules enabled (`analytics`, `records`, `ads`,
  `remote_config`, `branding`, `error_reports`, `cloud_sync`) and ensures the
  `app_action` schema. It also attaches new apps to the ARION house ad campaign
  when present.
- BuildConfig injected: `ARION_API_KEY`, `ARION_APP_ID`, `ARION_BASE_URL`,
  `ARION_REDIRECT_URI`, `ARION_OAUTH_CLIENT_ID`. Package/applicationId and
  manifest scheme are enforced by the build pipeline.
- Template components that must remain reachable: `AppFactoryApp`,
  `MainActivity` (intro/theme/redirect), `ArionAccountCard`, `ArionSupportCard`,
  `ArionMaintenanceNotice`, required `ArionAdSlot("home_native")` on the home
  surface, `ArionCloudSync`.
- After testing is complete and before real users arrive, the owner can click
  **Reset test data** on the app card/details in ARION owner console. This uses
  `POST /api/v1/apps/{id}/purge` with `scopes: ["test_data"]` and `confirm:
  "<package_name>"`, clearing events, sessions, installations/users, SDK
  connections, records, errors, ad stats, cloud sync, OAuth tokens/consents/
  connections, versions and app-earned achievements/points while keeping the
  app, keys, modules, config, schemas and definitions.
- Exported app folders include `ARION_INTEGRATION.md` and `metadata.json` with
  ARION connection metadata only (no key/secrets).

## 9. Verification checklist

- [ ] `ARION.initialize(...)` once in `Application.onCreate`; app works offline.
- [ ] Dashboard shows **Connected**, SDK version and verified modules.
- [ ] `app_open`, `session_start`, `screen_view` and key events ingested.
- [ ] Own-server apps mirror daily `app_open` via `/sdk/app-open` with stable
      `installation_id` and idempotent `event_id`.
- [ ] Key actions recorded (`app_action` or app schema) and visible in ARION.
- [ ] Login with ARION opens browser with PKCE S256, returns to exact redirect
      URI, links installation, refreshes/rotates tokens, logout unlinks/revokes.
- [ ] Banned account / `account_banned` path blocks access and shows support.
- [ ] Remote config maintenance/flags work with cached offline defaults.
- [ ] `home_native` ARION ads render on the home surface (or fail silently);
      Tapsell untouched.
- [ ] Exact `Powered by ARION` and `ARION (Amiraligrr Resource & Intelligence Operations Network)`
      visible in About/Settings/intro; no extra attribution.
- [ ] No owner/admin secret, cookie, CSRF token, or OAuth client secret in app,
      source, logs, APK, or generated docs.
