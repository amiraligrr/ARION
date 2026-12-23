# ARION Android SDK Documentation

Official Kotlin SDK for Android with Java interop. **Zero third-party runtime dependencies** (uses `HttpURLConnection`, `org.json`, SQLite, SharedPreferences and standard Android `Intent`/`Uri` APIs), `minSdk 24`.

Module coordinates (built locally / private Maven): `com.amiraligrr.arion:arion-sdk:1.0.0`.

## 1. Setup

`settings.gradle.kts` / `app/build.gradle.kts`:

```kotlin
// Include from source or publish to Maven Local: ./gradlew :arion-sdk:publishToMavenLocal
dependencies {
    implementation("com.amiraligrr.arion:arion-sdk:1.0.0")
}
```

`AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
```

Initialize once in `Application.onCreate()` with the **public client API key** (`arion_pk_…`) and base URL (`https://<host>/api/v1`):

```kotlin
class MyApp : Application() {
    override fun onCreate() {
        super.onCreate()
        ARION.initialize(
            context = this,
            apiKey = "arion_pk_…",
            config = ARIONConfig(
                baseUrl = "https://arion.amiraligrr.ir/api/v1",
                debugLogging = BuildConfig.DEBUG,
            ),
        )
    }
}
```

`ARION.initialize` never throws and never blocks the main thread. If ARION is unreachable the host app keeps working normally; events are queued offline.

### ARIONConfig

| Property | Default | Purpose |
| --- | --- | --- |
| `baseUrl` | build default | API base URL, e.g. `https://host/api/v1` |
| `debugLogging` | `false` | Log SDK diagnostics under tag `ARION` (never logs keys/user content in release behavior) |
| `autoTrackSessions` | `true` | Automatically emit session lifecycle events |
| `autoTrackAppOpen` | `true` | Emit `app_open`/`app_close` |
| `flushIntervalSeconds` | `30` | Background event flush interval (10–3600) |
| `maxQueueSize` | `500` | Offline SQLite queue cap |
| `maxBatchSize` | `50` | Events per upload request |
| `connectTimeoutMs` | `10000` | HTTP connect timeout |
| `requestTimeoutMs` | `15000` | HTTP read timeout |

## 2. Core API (`ARION`)

| Method | Description |
| --- | --- |
| `ARION.initialize(context, apiKey[, config])` | Initialize once (safe no-op on repeated calls). |
| `ARION.track(name, properties?)` | Queue a custom/standard event (`lower_snake_case`, ≤64 chars, properties ≤8 KB JSON). |
| `ARION.screen(name, properties?)` | Convenience `screen_view` event. |
| `ARION.identify(userId)` | Attribute the installation to the app's own user id (not proof of auth). |
| `ARION.record(schema, data, callback?)` | Submit a server-validated dynamic record; callbacks delivered on main thread. |
| `ARION.flush()` | Request immediate background upload. |
| `ARION.reportError(throwable, context?)` | Report handled exception (fire-and-forget). |
| `ARION.apps.cached()` / `ARION.apps.getAll(callback)` | Our Apps catalog with offline cache. |
| `ARION.config.get*(key, default)` / `refresh()` | Cached Remote Config with dot-path access and ETag refresh. |
| `ARION.ads.load(placement, callback)` | Load up to 3 eligible internal campaigns; Tapsell placement routing is independent. |
| `ARION.isInitialized()` / `ARION.isConnected()` / `ARION.installationId()` / `ARION.sessionId()` / `ARION.modules()` | Diagnostics. |

Kotlin callbacks use `(Result<T>) -> Unit`; Java callbacks use `ArionCallback<T>` (`onSuccess(T)`, `onError(ArionException)`). All callbacks are posted to the Android main thread.

### Optional callbacks / Java interop

```java
ARION.record("wheel_spin", data, new ArionCallback<Long>() {
    @Override public void onSuccess(Long id) { }
    @Override public void onError(ArionException error) { }
});
ARION.getAds().load("home_native", new ArionCallback<List<ArionAd>>() {
    @Override public void onSuccess(List<ArionAd> ads) { /* render or ignore */ }
    @Override public void onError(ArionException error) { /* continue normally */ }
});
```

## 3. Login with ARION (`ARIONIdentity` / `ARION.identity`)

`ARIONIdentity` implements the full OAuth 2.0 Authorization Code + **PKCE S256** public-client flow. No OAuth client secret is present in the SDK or APK.

### Manifest & redirect registration

The default redirect URI registered for an application is:

```text
arion-<lowercase packageName>://oauth/callback
```

Example for `com.amiraligrr.arion.sample`:

```xml
<activity
    android:name=".MainActivity"
    android:launchMode="singleTask"
    android:exported="true">
    <!-- launcher intent-filter … -->

    <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data
            android:scheme="arion-com.amiraligrr.arion.sample"
            android:host="oauth"
            android:path="/callback" />
    </intent-filter>
</activity>
```

Forward the redirect intent from both entry points:

```kotlin
override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    ARIONIdentity.handleRedirect(intent)
    // …
}

override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    ARIONIdentity.handleRedirect(intent)
}
```

### Start login

```kotlin
ARIONIdentity.login(this, object : ArionCallback<ArionUser>() {
    override fun onSuccess(user: ArionUser) {
        // Signed in and this installation is linked to the ARION account.
    }
    override fun onError(error: ArionException) {
        // User cancelled, browser missing, app disabled, or network error.
    }
})
```

Kotlin lambda versions are also available:

```kotlin
ARIONIdentity.login(activity) { result ->
    result.onSuccess { user -> /* ... */ }
        .onFailure { error -> /* ... */ }
}
```

Request additional allowed scopes (must be allowed for the app in `/owner/sso`):

```kotlin
ARIONIdentity.login(activity, listOf("openid", "profile", "profile:city", "phone"), callback)
```

Default scopes are `openid profile` (intersected with what `/sdk/connect` reports as allowed for the app).

What happens internally:

1. The SDK ensures `/sdk/connect` has been performed and reads the public OAuth configuration (`client_id`, `redirect_uris`, `allowed_scopes`, `issuer`) from the connect response (cached in SharedPreferences as well).
2. Generates a 64-char URL-safe PKCE `code_verifier`, `code_challenge = BASE64URL(SHA256(verifier))` (tested against the RFC 7636 vector), random `state` and `nonce`.
3. Opens the system browser (`Intent.ACTION_VIEW` + `CATEGORY_BROWSABLE`) at `/oauth/authorize` with `response_type=code`, `client_id`, exact `redirect_uri`, `scope`, `state`, `nonce`, `code_challenge`, `code_challenge_method=S256`.
4. On `handleRedirect(intent)`:
   - validates the redirect URI exactly matches the pending request (scheme, host, path),
   - validates `state` in constant time,
   - handles `error`/`error_description` (e.g. `access_denied`),
   - exchanges the authorization code with `code_verifier` via form-encoded `POST /oauth/token`,
   - stores access token, rotating refresh token, expiry timestamp, optional id_token in private SharedPreferences,
   - calls `GET /oauth/userinfo` with the bearer token,
   - links the installation via `POST /sdk/identity/link` (client key + bearer; sets `installations.arion_user_id` and `user_app_connections`),
   - persists the merged user profile and delivers `ArionUser` on the main thread.

Nothing is sent to the host app until link completes successfully. Failures clear the partial session so the app never appears signed in without a linked installation.

### Session & user helpers

| Method | Description |
| --- | --- |
| `ARIONIdentity.isSignedIn(): Boolean` | True when an access or refresh token is stored. |
| `ARIONIdentity.currentUser(): ArionUser?` | Cached last profile (no network). |
| `ARIONIdentity.refresh(callback)` | Forces refresh token rotation, reloads `/oauth/userinfo`, updates cached user. |
| `ARIONIdentity.logout()` / `logout(callback)` | Best-effort unlink installation, revoke refresh and access tokens, clear stored credentials. |

### User model (`ArionUser`)

| Property | Description |
| --- | --- |
| `subject` | Pairwise `sub` for this app (stable per user+client; never phone) |
| `userId` | Public ARION account id (`usr_…`) from link response |
| `username` | `preferred_username` if `profile` scope granted |
| `displayName`, `firstName`, `lastName` | From `name`/`given_name`/`family_name` (profile) |
| `pictureUrl` | Avatar URL (profile) |
| `city` | From `profile:city` scope |
| `phoneNumber`, `phoneVerified` | Only when `phone` scope was granted |
| `claims` | Full userinfo claim map returned by ARION |

### Achievements, points, leaderboard & support

All calls use the stored access token (auto-refreshing with the rotating refresh token on expiry or 401). They fail with code `not_signed_in` when no valid session exists.

```kotlin
ARIONIdentity.getAchievements { result ->
    result.onSuccess { list: List<ArionAchievement> -> /* id, code, name, points, unlocked, progressCurrent/Target, appId/appName */ }
}

ARIONIdentity.getPoints { result ->
    result.onSuccess { summary: ArionPointsSummary -> /* balance, lifetimeEarned, history */ }
}

ARIONIdentity.getLeaderboard("global") { result ->
    result.onSuccess { entries: List<ArionLeaderboardEntry> -> /* rank, displayName, points */ }
}

ARIONIdentity.getSupportTickets { result ->
    result.onSuccess { tickets: List<ArionSupportTicket> -> /* ... */ }
}

ARIONIdentity.submitSupportTicket("Sync issue", "My project did not sync after reinstall.", "normal") { result ->
    result.onSuccess { ticket: ArionSupportTicket -> /* ticketNo, status */ }
}
```

Java callback overloads exist for each function (e.g. `ARIONIdentity.getPoints(new ArionCallback<ArionPointsSummary>() { … })`).

Points and achievements are evaluated **only by the server** from ingested events on the linked installation; the SDK never sends point values or unlock flags.

### Cloud sync, showcase, support threads & app id

The SDK also exposes the local-first cloud synchronization API and full support-thread helpers added for connected apps:

```kotlin
// Push pending changes and pull server changes since a per-user revision.
// payload: {"since": revision, "changes": [{"collection", "item_id", "data", "deleted", "updated_at"}]}
ARIONIdentity.syncCloud(payloadJson) { result: Result<String> ->
    // result is the JSON `data` object: { revision, applied, items, conflicts }
}

// Showcase up to 5 unlocked achievements on the ARION profile.
ARIONIdentity.setFeaturedAchievements(listOf(12, 15)) { result -> /* List<ArionAchievement> */ }

// Leaderboards with optional application scope ("global" | "weekly" | "monthly").
ARIONIdentity.getLeaderboard("weekly", "app_…") { result -> /* List<ArionLeaderboardEntry> */ }

// Support: create tickets (with optional attachments), list, open a thread, and reply.
ARIONIdentity.submitSupportTicket("Subject", "Description", "normal", listOf(
    ArionSupportAttachmentInput("screen.png", base64Data),
)) { result -> /* ArionSupportTicket */ }
ARIONIdentity.getSupportTicket(ticketId) { result -> /* ArionSupportTicketDetail */ }
ARIONIdentity.replySupportTicket(ticketId, "More details") { result -> /* ArionSupportTicketDetail */ }

// App ID reported by /sdk/connect (useful for app-scoped leaderboards).
val appId = ARION.appId()
```

`cloud_sync` is a per-application module (enabled by default for registered apps) and syncs only for signed-in ARION users. Conflicts are resolved last-write-wins using each item's `updated_at` timestamp; rejected changes are returned in `conflicts` so the device converges without duplicate records. Support attachments accept PNG, JPEG, WebP, PDF and plain text up to 2 MB each (max 3 per message).

### Identity error codes

| Code | Meaning |
| --- | --- |
| `identity_unavailable` | `/sdk/connect` failed or is unreachable |
| `identity_disabled` | `identity_login_enabled` is false or OAuth client inactive |
| `identity_invalid_config` | App has no usable redirect URI |
| `invalid_scope` | Requested scopes not allowed or `openid` missing |
| `login_in_progress` | Another login request is pending |
| `activity_unavailable` / `browser_unavailable` | Cannot launch browser |
| `invalid_state` | Redirect state did not match the pending request |
| `access_denied` | User denied consent or cancelled |
| `invalid_grant` | Code/refresh token expired, reused or revoked (session cleared) |
| `not_signed_in` | No valid token after refresh attempt (session cleared) |
| `not_initialized` | `ARION.initialize` not called |
| `invalid_response` | Malformed ARION response |

## 3.5 Apps with their own backend / sub-admin panel

If the app already has its own server, admin panel or sub-admin, keep those logs and auth — and **also record the ARION-required logs**. The canonical strict rulebook is [`INTEGRATION_RULES.md`](INTEGRATION_RULES.md).

- Daily app opens: the standard `app_open` event. The SDK sends it automatically from `ARIONConfig.autoTrackAppOpen` (default `true`) and `autoTrackSessions` (sessions / play time). Do not disable these and do not emit duplicate manual `app_open` events in SDK apps.
- Own-server/web launches without the SDK: `POST /api/v1/sdk/app-open` with `X-ARION-Key` and JSON `{ "installation_id": "stable-id", "event_id": "idempotency-key", "occurred_at": "2026-01-01T12:00:00Z", "platform": "android", "app_version": "2.0.0", "properties": { "source": "own-server" } }`. `installation_id` is 6–80 chars `[A-Za-z0-9._:-]`; retries must reuse the same `event_id` so opens never double-count. Batches use `POST /api/v1/sdk/events` with `events: [{ id, name, timestamp, properties }]`.
- Sessions/play time (`session_start`/`session_end`), screens/actions (`screen_view`, `feature_used`/custom events) and validated records (`ARION.record` / `POST /api/v1/sdk/records`, e.g. `app_action`) are also required.
- **Login with ARION** must also be supported in addition to own auth: OAuth 2.0 Authorization Code + PKCE S256 (`/oauth/authorize`, `/oauth/token`, `/oauth/userinfo`, `/oauth/jwks`), verify RS256 `id_token` signature/`kid`/`iss`/`aud`/`exp`/`nonce`, and link the installation (`POST /api/v1/sdk/identity/link` with the access token + `X-ARION-Key`) so events and records attribute to the ARION account. Never collect ARION passwords and never embed a client secret in a public app.
- **Bans:** ARION bans apply to all ARION-covered apps. Handle `403 account_banned` (details `{ban:{reason,permanent,banned_until,banned_at}, ban_token, support:true}`) by stopping access, showing reason/expiry/support path, and never bypassing revocation. Timed bans lift automatically.

## 3.6 AppFactory-generated apps and strict ecosystem rules

- **Only** the public client key (`arion_pk_…`), App ID and public OAuth client_id are embedded. Owner credentials, cookies/CSRF, admin tokens, DB secrets and OAuth client secrets never appear in app source/resources/BuildConfig/logs/APK/exports.
- Keep `AppFactoryApp` (`ARION.initialize` once with `autoTrackAppOpen = true`, `autoTrackSessions = true`), `MainActivity` (AppIntro, theme persistence, `ARIONIdentity.handleRedirect` in `onCreate`/`onNewIntent`), exact manifest intent-filter `arion-<package>://oauth/callback` + `singleTask`.
- Keep `ArionAccountCard` (Login with ARION, avatar/name/points, admin badge + owner link only for `isAdmin`, portal link, logout, official `ARIONBrandingView` with full expansion), `ArionSupportCard`, `ArionMaintenanceNotice`, required `ArionAdSlot("home_native")` on the home surface, `ArionCloudSync`, `ArionBrand` and Lucky Glass / Aurora Violet-Cyan theme files.
- Track screens/actions (`ARION.screen`/`ARION.track`) and record key actions as `app_action` records (`action` required indexed ≤64, `target` optional ≤120, `metadata` optional JSON) inside `runCatching`.
- Branding app UI/footer attribution is **only** exact `Powered by ARION` plus `ARION (Amiraligrr Resource & Intelligence Operations Network)`; no other founder/company/made-by/made-with/AppFactory extra lines.
- App works offline and without an ARION account; Remote Config/Ads/Sync failures are silent/non-blocking; Tapsell placements remain Tapsell-only.
- AppFactory auto-registers/reuses one ARION app per package, ensures OAuth redirect URI, required modules (`analytics, records, remote_config, branding, error_reports, cloud_sync`), `app_action` schema, injects only the public key into BuildConfig, and exports `ARION_INTEGRATION.md` + `metadata.json` without keys/secrets.

## 4. Branding (`ARIONBrandingView`)

```xml
<com.amiraligrr.arion.branding.ARIONBrandingView
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    app:arionBrandingVariant="full"
    app:arionBrandingTheme="auto" />
```

Variants: `FULL`, `COMPACT`, `LOGO`; themes: `AUTO`, `DARK`, `LIGHT`. Exact mandatory wording is provided by `ArionBranding`:

```text
Powered by ARION
ARION (Amiraligrr Resource & Intelligence Operations Network)
```

The attribution and the expanded acronym are exact and mandatory — never translate, shorten or rewrite them. App UI/footer must contain only `Powered by ARION` and `ARION (Amiraligrr Resource & Intelligence Operations Network)` as attribution (no other founder/company/made-by/AppFactory lines). Keep the `FULL` variant reachable in About/Settings; it includes the full expansion.

## 5. Reliability & privacy

- Background single-thread executor with main-thread callback delivery; no network on main thread, no exceptions escape into host app.
- SQLite offline event queue with exponential backoff, batch limits and idempotent event ids; duplicate retries are ignored by the server.
- Remote Config cached with ETag (`304`) and safe defaults; catalog cached offline.
- Only the public client key and public OAuth client id are present in the app; no admin/owner secrets or OAuth client secret.
- Tokens are stored in app-private SharedPreferences; logout/unlink/revoke clears them.
- Logout revokes refresh token family and access token at ARION; local tokens cleared regardless of network result.
- All identity operations are safe to call even when ARION is unreachable; failures are returned through callbacks and never crash the host app.

## 6. Unit tests

```bash
cd android-sdk
ANDROID_HOME=<android-sdk> ./gradlew :arion-sdk:testDebugUnitTest :arion-sdk:assembleDebug :sample-app:assembleDebug
```

`ArionCoreTest` covers event/placement validation, property limits, backoff, config resolution, model parsing, exact branding wording, error parsing, PKCE RFC 7636 vector & base64url, authorization URL/redirect parsing (including rejection of mismatched schemes and access_denied), OAuth config round-trip, and identity model parsing (userinfo, achievements, points, support ticket). 13 test cases pass in the upgrade tree.
