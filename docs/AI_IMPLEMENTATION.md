# ARION — AI Implementation Guide

> Audience: AI coding agents (OpenCode, Cursor, Claude Code, Copilot, etc.) integrating ARION into an existing Android application.
> Read this entire file before editing code. Follow every step in order.

## 0. What you need from the owner

Ask for (or read from the ARION dashboard → **API & SDK** / generated instructions):

| Item | Example | Notes |
| --- | --- | --- |
| **Public client API key** | `arion_pk_…` | Safe to embed in the APK. **Never** ask for or use owner/admin credentials. |
| **ARION Base URL** | `https://<arion-host>/api/v1` | Already the SDK default; pass explicitly in `ARIONConfig` when different. |
| **App ID** | `app_…` | For verification only; the SDK does not require it. |
| **Enabled modules** | `analytics, records, remote_config, branding, …` | Only integrate modules enabled for this app. |
| **Record schemas** (if `records` enabled) | `wheel_spin`, fields… | The dashboard generates exact field lists; do not invent field names. |
| **Branding settings** (if `branding` enabled) | variant, theme | Full attribution must always be reachable in About/Settings. |

If the owner can open the dashboard, the fastest path is **Applications → app → AI integration instructions → Download .md**. That generated file reflects the live configuration. This guide is the generic version.

> Read [`docs/INTEGRATION_RULES.md`](INTEGRATION_RULES.md) for the full canonical rulebook. This guide is the step-by-step implementation companion.
>
> **Security & ecosystem rules (non-negotiable)**
> - Only ever embed the public client key. Owner sessions, owner cookies/CSRF tokens, admin tokens, database credentials, OAuth client secrets and `.env` values must never appear in an Android project, its resources, logs, exports or version control.
> - Never call `/api/v1/apps`, `/api/v1/config`, `/api/v1/schemas`, `/api/v1/records` or any non-`/sdk/*` admin endpoint from the app.
> - Never implement public owner registration, subscriptions, billing or customer tenants — ARION has one private owner; ARION end-user accounts are separate.
> - Tapsell remains an independent SDK. Never fake a Tapsell rewarded video or reward confirmation. Placements routed to `tapsell` are handled only by Tapsell; placements routed to `arion` use `ARION.ads.load(...)`.
> - Keep `autoTrackAppOpen = true` and `autoTrackSessions = true`. Apps with their own server/backend/sub-admin must keep their own logs **and** mirror daily `app_open` to ARION (`/sdk/app-open` or SDK) and support Login with ARION.
> - Branding must be exactly `Powered by ARION` (via `ARIONBrandingView`) together with the exact expansion `ARION (Amiraligrr Resource & Intelligence Operations Network)`. App UI/footer must not add any other founder/company/made-by/made-with/AppFactory attribution lines.
> - Banned ARION accounts are blocked across **all** ARION-covered apps (`403 account_banned` with reason/expiry/support info); never bypass. Timed bans lift automatically.

## 1. Inspect the host project

1. Find the app module (`app/build.gradle.kts` or `app/build.gradle`) and `AndroidManifest.xml`.
2. Note the Gradle DSL (Kotlin or Groovy), `minSdk` (ARION SDK requires **24+**), Kotlin version and whether an `Application` subclass already exists.
3. Identify the About / Settings screen where branding must be placed and the main navigation entry points for analytics.

## 2. Add the ARION SDK

The SDK is published locally from `arion-sdk/` (`./gradlew :arion-sdk:publishToMavenLocal`) as `com.amiraligrr.arion:arion-sdk:1.0.0`.

**Option A — Maven Local (recommended):**

```kotlin
// settings.gradle.kts
pluginManagement { repositories { mavenLocal(); google(); mavenCentral() } }
dependencyResolutionManagement { repositories { mavenLocal(); google(); mavenCentral() } }
```

```kotlin
// app/build.gradle.kts
dependencies {
    implementation("com.amiraligrr.arion:arion-sdk:1.0.0")
}
```

**Option B — include the module from this repository:**

```kotlin
// settings.gradle.kts
include(":arion-sdk")
project(":arion-sdk").projectDir = file("../arion/android-sdk/arion-sdk")
```

```kotlin
// app/build.gradle.kts
dependencies { implementation(project(":arion-sdk")) }
```

The SDK declares `INTERNET` and `ACCESS_NETWORK_STATE` in its own manifest (merged automatically). It has **zero third-party runtime dependencies**.

## 3. Initialize once in `Application.onCreate()`

Create or edit the app's `Application` class and register it in the manifest (`android:name=".MyApp"`):

```kotlin
import android.app.Application
import com.amiraligrr.arion.ARION
import com.amiraligrr.arion.ARIONConfig

class MyApp : Application() {
    override fun onCreate() {
        super.onCreate()
        ARION.initialize(
            context = this,
            apiKey = "arion_pk_…", // PUBLIC client key only
            config = ARIONConfig(
                baseUrl = "https://<arion-host>/api/v1",
                debugLogging = BuildConfig.DEBUG,
            ),
        )
    }
}
```

`ARION.initialize` is non-blocking, never throws, and is safe when the device is offline or the key is invalid. Do **not** call it from an Activity or more than once.

## 4. Integrate each enabled module

### 4.1 `analytics` — events, sessions, users

Sessions and app lifecycle events (`session_start`, `session_end`, `app_open`, `app_close`) are tracked automatically.

```kotlin
ARION.track("screen_view", mapOf("screen" to "home"))
ARION.track("button_click", mapOf("button" to "play", "screen" to "home"))
ARION.track("feature_used", mapOf("feature" to "daily_reward"))
ARION.track("purchase", mapOf("sku" to "pro", "value" to 49000, "currency" to "IRR"))
ARION.identify("your-authenticated-user-id") // call after your own login; app-scoped only
ARION.flush() // optional: request immediate upload; uploads also happen automatically
```

- Event names must be `lower_snake_case` (2–64 chars, start with a letter). Standard events: `app_open`, `app_close`, `session_start`, `session_end`, `screen_view`, `button_click`, `ad_view`, `ad_click`, `purchase`, `feature_used`. Custom names are allowed.
- Properties must be a map of primitives/collections; serialized size ≤ 8 KB. Oversized properties are dropped — the event is still sent.
- Offline: events are queued in SQLite, retried with exponential backoff (2s → 15min cap), trimmed to 500 by default, and delivered in batches of ≤ 50. Failures never crash the app.
- **Apps with their own backend / sub-admin panel:** keep your own server logs and auth, **and additionally** mirror the ARION-required logs. Daily app opens must be recorded in ARION as `app_open` events; the Android SDK does this automatically (`autoTrackAppOpen = true`, `autoTrackSessions = true` — do not disable them). Web/own-server apps must call `POST /api/v1/sdk/app-open` with `X-ARION-Key`, a stable `installation_id` (6–80 chars `[A-Za-z0-9._:-]`) and an idempotent `event_id` (reuse on retries) for every open, or `POST /api/v1/sdk/events` for batches, so ARION Analytics counts daily app opens and active users. Sessions/play time (`session_start`/`session_end`), screen views (`screen_view`/`ARION.screen`), key actions (`feature_used`/custom) and validated records (`ARION.record` / `/sdk/records`, e.g. `app_action`) are also required. These apps must also support **Login with ARION** (OAuth 2.0 Authorization Code + PKCE S256, verify RS256 `id_token` against `/oauth/jwks` with exact `iss`/`aud`/`exp`/`nonce`, link the installation with `/sdk/identity/link` using the access bearer + `X-ARION-Key`) in addition to their own auth, and enforce ARION bans (`403 account_banned`). Never duplicate manual `app_open` events in SDK apps.

### 4.2 `records` — dynamic records

Use the exact schema name and fields from the generated instructions / dashboard schema docs:

```kotlin
ARION.record(
    "wheel_spin",
    mapOf(
        "user_id" to "user-12345",
        "wheel_id" to 7,
        "reward" to "gem",
        "reward_value" to 12.5,
        "is_bonus" to true,
        "played_on" to "2026-12-21",
    ),
) { result ->
    result.onSuccess { id -> /* stored as record id */ }
    result.onFailure { error -> /* show fallback or retry later; never crash */ }
}
```

Field rules (enforced server-side): unknown fields are rejected, required fields must be present, enums/date/datetime/numbers/booleans must match their types. `installation_id` is attached automatically so records link to the anonymous installation / identified user. Never invent schemas that the owner has not published.

### 4.3 `remote_config` — flags, maintenance, settings

```kotlin
val maintenance = ARION.config.getBool("maintenance_mode", false)
val message = ARION.config.getString("maintenance_message", "We'll be back shortly.")
val refresh = ARION.config.getInt("refresh_interval_seconds", 900)
val newUi = ARION.config.getBool("feature_flags.new_ui", false)   // nested dot paths supported
val variant = ARION.config.getString("branding.variant", "full")
ARION.config.refresh { result -> /* updated or cached config remains active */ }
```

- Cached config is loaded synchronously from disk and works offline. Refresh uses `ETag`/`If-None-Match`.
- If `maintenance_mode` is true, show a maintenance notice/screen with `maintenance_message`; keep any existing safe behaviour.
- When the app stores user data and `ARIONIdentity.isSignedIn()` is true, optional app-scoped cloud sync can use `ARIONIdentity.syncCloud(payloadJson)` with `{"since": n, "changes":[{"collection","item_id","data","deleted","updated_at"}]}` (ms `updated_at`, ≤100 changes, ≤64 KB/item, ≤5000 items/user). Conflicts are returned; never block local storage.
- Signed-in apps should expose support ticket submission (`ARIONIdentity.submitSupportTicket`) and links to the ARION portal (`/portal/`); only accounts with `isAdmin`/`role == "admin"` get the owner console link (`/owner/`).

> **Bans are global across all ARION-covered apps.** Owner bans set `403 account_banned` on login/API/OAuth with `{ban:{reason,permanent,banned_until,banned_at}, ban_token, support:true}`; timed bans lift automatically. ARION web flows show a dedicated ban page (banned from all apps, reason, permanent/timed expiry, support appeal form). Apps must stop using the banned account, display the ban reason/expiry/support path and never bypass revocation.

### 4.4 `our_apps` — official catalog

```kotlin
ARION.apps.getAll { result ->
    result.onSuccess { apps -> /* apps: List<ArionApp> with name, description, iconUrl, version, store links */ }
    result.onFailure { /* render ARION.apps.cached() if available */ }
}
```

`ArionApp.iconUrl` is already resolved to an absolute URL. `primaryUrl()` returns Myket → Bazaar → website.

### 4.5 `ads` — internal cross-promotion (separate from Tapsell)

Read placement routing from `ad_placements` (`Map<String, String>`): provider is `tapsell`, `arion` or `none`.

```kotlin
val routing = ARION.config.getMap("ad_placements")
val placement = "home_native" // must be routed to "arion" for internal ads
if (routing?.get(placement) == "arion") {
    ARION.ads.load(placement) { result ->
        result.onSuccess { ads ->
            ads.firstOrNull()?.let { ad ->
                // Render ad.title, ad.description, ad.imageUrl, destination
                ad.recordImpression()          // once when visible
                // On tap:
                ad.recordClick()
                ad.openUrl()?.let { url -> /* open browser / store intent */ }
            }
        }
        result.onFailure { /* ARION ads unavailable — continue normally */ }
    }
}
```

- If ARION ads are unavailable, disabled (`ads_enabled=false`) or empty, the host app must continue without blocking any feature or reward.
- Frequency caps (daily per user, per session) and impression limits are enforced server-side; pass no extra parameters for that.
- Tapsell placements (`home_banner`, `rewarded`, `interstitial` by default) must keep using the Tapsell SDK and official reward verification. Do not route Tapsell rewards through ARION.

### 4.6 `branding` — mandatory attribution

Every connected app must include the exact text:

```text
Powered by ARION
ARION (Amiraligrr Resource & Intelligence Operations Network)
```

Use the provided `ARIONBrandingView`. Add the full variant to the About / information screen (always reachable). Optionally add the compact variant as a main-screen footer only when `branding.show_compact_footer` is true.

```xml
<com.amiraligrr.arion.branding.ARIONBrandingView
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    app:arionBrandingVariant="full"
    app:arionBrandingTheme="auto" />
```

```kotlin
val branding = ARIONBrandingView(this).apply {
    variant = ARIONBrandingView.Variant.FULL
    brandingTheme = ARIONBrandingView.Theme.AUTO
    applyRemoteConfig()
}
aboutContainer.addView(branding)
```

Do not translate, shorten or rewrite the attribution or the expansion. Do not place a large banner on every screen. App UI/footer attribution must contain **only** `Powered by ARION` plus `ARION (Amiraligrr Resource & Intelligence Operations Network)`: remove any other founder/company/made-by/made-with/AppFactory lines.

Branding must remain reachable in About/Settings as the `FULL` variant even if Remote Config changes other variants/footers.

### 4.7 `error_reports` — handled exceptions

```kotlin
try { riskyOperation() } catch (t: Throwable) {
    ARION.reportError(t, mapOf("screen" to "checkout"))
    // handle the error for the user as usual
}
```

Reports are asynchronous and idempotent (`error_uid`). Never report secrets or personal data in the context map.

### 4.8 Login with ARION (`ARIONIdentity`) — available for every connected app

> Newer SDK builds also include `ARIONIdentity.syncCloud(...)` (app-scoped cloud sync, `cloud_sync` module), `setFeaturedAchievements(...)` (profile showcase), support thread helpers (`getSupportTicket`, `replySupportTicket`, attachments on `submitSupportTicket`) and `getLeaderboard(period, appId)`. Signed-in `ArionUser` exposes `role` (`user|admin`) and `isAdmin`; admin only unlocks an in-app badge/console link and never grants owner API access. See [`docs/SDK_DOCUMENTATION.md`](SDK_DOCUMENTATION.md) §3 and [`docs/INTEGRATION_RULES.md`](INTEGRATION_RULES.md).

ARION provides a central user account (phone + OTP) and OAuth 2.0 Authorization Code + PKCE S256 login. Never build your own ARION phone/password form or embed an OAuth client secret. Login is enabled by the per-app Remote Config key `identity_login_enabled` (default true) and advertised through `/sdk/connect` (`oauth` block).

1. Add the redirect intent filter to the Activity that should receive the browser redirect. Set `android:launchMode="singleTask"` on that Activity. The default redirect scheme is `arion-<lowercase packageName>`:

```xml
<activity android:name=".MainActivity" android:launchMode="singleTask" android:exported="true">
    <!-- existing launcher intent-filter -->

    <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data
            android:scheme="arion-com.example.app"
            android:host="oauth"
            android:path="/callback" />
    </intent-filter>
</activity>
```

2. Start the login from a user action (the SDK opens the system browser; PKCE verifier/challenge, state and nonce are generated internally):

```kotlin
ARIONIdentity.login(activity, object : ArionCallback<ArionUser>() {
    override fun onSuccess(user: ArionUser) {
        // Signed in and this installation is linked to the ARION account.
        // Use user.userId / user.subject / user.displayName / user.username (only granted fields are present).
    }

    override fun onError(error: ArionException) {
        // e.g. access_denied (cancelled), identity_unavailable (offline), invalid_grant.
        // Keep the app usable; show a message or a retry button.
    }
})
```

3. Forward the redirect intent from both `onCreate()` and `onNewIntent()`:

```kotlin
override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    ARIONIdentity.handleRedirect(intent)
    // setContentView(...)
}

override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    ARIONIdentity.handleRedirect(intent)
}
```

4. Session helpers and ecosystem APIs (all callbacks run on the main thread, failures never crash the app):

```kotlin
if (ARIONIdentity.isSignedIn()) {
    val user = ARIONIdentity.currentUser()
    // user?.displayName, user?.userId, user?.username, user?.city, user?.phoneNumber
}
ARIONIdentity.refresh { /* rotates refresh token and reloads userinfo */ }
ARIONIdentity.getAchievements { result -> /* Result<List<ArionAchievement>> */ }
ARIONIdentity.getPoints { result -> /* Result<ArionPointsSummary> */ }
ARIONIdentity.getLeaderboard("global") { result -> /* Result<List<ArionLeaderboardEntry>> */ }
ARIONIdentity.submitSupportTicket("Subject", "Description", "normal") { result -> /* Result<ArionSupportTicket> */ }
ARIONIdentity.logout { /* unlinks installation, revokes tokens, clears private storage */ }
```

What the SDK does for you:

- fetches public OAuth config (`client_id`, redirect URIs, scopes, issuer) from `/sdk/connect`; no client secret exists in public Android clients;
- opens `/oauth/authorize` with `response_type=code`, `scope` (default `openid profile`, or additional allowed scopes passed via `login(activity, listOf("openid","profile","profile:city","phone"), callback)`), `state`, `nonce`, `code_challenge`, `code_challenge_method=S256`;
- validates redirect URI and state, exchanges the code with `code_verifier` at `/oauth/token`, stores access + rotating refresh tokens + expiry in private SharedPreferences;
- calls `/oauth/userinfo` with the bearer token, then `/sdk/identity/link` (public client key + bearer) so the installation is attributed to the ARION user for server-side events/gamification;
- refreshes automatically on expiry or HTTP 401; on logout calls `/sdk/identity/unlink` and `/oauth/revoke` (refresh token family + access token) and clears local tokens.

Rules:

- Never display or collect the user's ARION phone/password inside the app; use the browser login flow.
- Never send points/balances/achievement unlock flags from the app; ARION rewards only server-evaluated events on linked installations.
- Phone number is only returned when the user grants the `phone` scope; request it only when the app truly needs it. `sub` is pairwise per app — do not expect the same `sub` across apps.
- Use the generated redirect scheme from `/sdk/connect` (`oauth.redirect_uris`); do not invent arbitrary redirect URIs. Owner can edit allowed redirect URIs/scopes at `/owner/sso`.
- If `ARIONIdentity.login` fails with `identity_disabled` or `identity_unavailable`, hide or disable the login action gracefully instead of blocking the app.
- If an ARION account is banned (`403 account_banned`), stop using cached tokens/privileged state, display the reason/expiry/support path and keep the ban page/support appeal accessible.
- Signed-in users can open the ARION portal (`/portal/`), submit support tickets in-app, and load `/me/achievements` + `/me/points`; admin accounts (`isAdmin`) get an extra link to `/owner/`.
- Never build a custom ARION phone/password/OTP form inside the app; all ARION sign-in happens on ARION's own browser pages through PKCE.


## 4.9 Strict integration rulebook & AppFactory contract

Read [`INTEGRATION_RULES.md`](INTEGRATION_RULES.md) for the complete canonical rulebook. Minimum acceptance gates:

1. **Secrets:** only `arion_pk_…` + public OAuth `client_id` in the app; no owner/admin/DB/OAuth-secret values anywhere.
2. **Daily opens:** SDK auto `app_open`/`app_close`/`session_start`/`session_end` enabled (never disabled or duplicated); own-server/web opens additionally mirrored to `/sdk/app-open` with stable `installation_id` + idempotent `event_id`.
3. **Records:** key actions recorded as validated records (`app_action` for AppFactory apps: `action` required ≤64, `target` optional ≤120, `metadata` optional JSON); never crash/block UI on failure.
4. **Identity:** Login with ARION OAuth Authorization Code + PKCE S256 only, exact redirect `arion-<package>://oauth/callback`, `singleTask`, `handleRedirect` in `onCreate`/`onNewIntent`, `/sdk/identity/link` after login, rotating refresh tokens, logout unlink/revoke. Never a custom ARION password form or client secret.
5. **Own-server apps:** keep own logs/auth **plus** daily `app_open`, sessions, events, records, Login with ARION + linking, and ban enforcement.
6. **Bans:** `403 account_banned` blocks the account across all ARION-covered apps; show reason, permanent/timed expiry and support appeal path; timed bans lift automatically.
7. **Branding:** exact `Powered by ARION` + `ARION (Amiraligrr Resource & Intelligence Operations Network)` via `ARIONBrandingView` in About/Settings and intro/footer; app UI/footer contains no other founder/company/made-by/AppFactory lines.
8. **Remote config & offline:** safe defaults, cached offline, maintenance notice, ARION ads only for `arion` placements, Tapsell untouched, app works in airplane mode and without an ARION account.
9. **AppFactory-generated apps:** preserve `AppFactoryApp`, `MainActivity` redirect/intro/theme, `ArionAccountCard` (login/avatar/points/role/portal/admin links/logout/branding), `ArionSupportCard`, `ArionMaintenanceNotice`, required `ArionAdSlot("home_native")` on the home surface, `ArionCloudSync`, Lucky Glass / Aurora Violet-Cyan theme, package/applicationId and exact manifest scheme. AppFactory auto-registers the app, ensures OAuth redirect, required modules (`analytics, records, ads, remote_config, branding, error_reports, cloud_sync`) and `app_action` schema, injects only the public key into BuildConfig and exports `ARION_INTEGRATION.md` + `metadata.json` (no secrets/keys).
10. **Single owner / no SaaS:** no public owner signup, subscriptions, billing, plans, or tenants.

## 5. Java interop

```java
ARION.initialize(this, "arion_pk_…", new ARIONConfig("https://<arion-host>/api/v1", BuildConfig.DEBUG));
ARION.track("screen_view", Collections.singletonMap("screen", "home"));
ARION.identify("user-12345");
boolean maintenance = ARION.getConfig().getBool("maintenance_mode", false);
ARION.getAds().load("home_native", new ArionCallback<List<ArionAd>>() {
    @Override public void onSuccess(List<ArionAd> ads) { /* render */ }
    @Override public void onError(ArionException error) { /* continue normally */ }
});
ARIONIdentity.login(this, new ArionCallback<ArionUser>() {
    @Override public void onSuccess(ArionUser user) { /* signed in + linked */ }
    @Override public void onError(ArionException error) { /* continue normally */ }
});
// In Activity.onCreate / onNewIntent:
ARIONIdentity.handleRedirect(intent);
```

## 6. Reliability rules for the agent

1. Never block the UI thread with ARION (all SDK calls are asynchronous/fire-and-forget).
2. Wrap optional ARION features so a failure degrades gracefully — the host app must work offline and without ARION.
3. Do not catch and rethrow inside SDK callbacks; log with the `ARION` tag only in debug builds.
4. Keep the public key in `BuildConfig`/resources; never log it.
5. Respect Remote Config keys that exist; use safe defaults when they are absent.
6. If the app is RTL/Persian, keep the branding component LTR as designed (it contains fixed Latin attribution).
7. For Login with ARION, always forward the redirect intent to `ARIONIdentity.handleRedirect(intent)` and keep the custom scheme registered in the manifest exactly matching `oauth.redirect_uris` from `/sdk/connect`.

## 7. Verification checklist

- [ ] Dependency resolves and `assembleDebug` succeeds.
- [ ] `ARION.initialize(...)` called exactly once in `Application.onCreate()`.
- [ ] App launches with airplane mode enabled and does not crash or block.
- [ ] Dashboard → Applications → app shows **Connected**, the SDK version and **all enabled modules verified** within a minute of launching.
- [ ] `app_open` / `session_start` / `screen_view` events appear in Analytics → Events log.
- [ ] The installation appears in Users & Sessions (and `identify` links the external user id if used).
- [ ] One `ARION.record(...)` test record appears in Dynamic Data → Record Explorer and the API returns HTTP 201.
- [ ] Changing a value in Remote Config is received after refresh (and the last cached value is used offline).
- [ ] `ARION.ads.load` returns a campaign for an `arion`-routed placement, or fails gracefully; Tapsell placements are untouched.
- [ ] About / Settings screen shows the exact mandatory ARION attribution.
- [ ] Login with ARION opens the browser with PKCE S256, returns via `arion-<packageName>://oauth/callback`, and `ARIONIdentity.handleRedirect(intent)` completes sign-in and links the installation.
- [ ] Signed-in profile exposes avatar/name/role; admin accounts show the owner console link; portal + support ticket flows work; logout unlinks and revokes tokens.
- [ ] App UI shows exact `Powered by ARION` attribution and `ARION (Amiraligrr Resource & Intelligence Operations Network)` expansion (no extra founder/made-by/AppFactory lines).
- [ ] Own-server apps mirror daily `app_open` idempotently and handle `403 account_banned` by blocking access with reason/expiry/support path.
- [ ] `ARIONIdentity.getAchievements` / `getPoints` return server data after sign-in, and `logout` unlinks + revokes tokens.
- [ ] `grep`/search confirms no owner/admin secret or OAuth client secret exists anywhere in the app or repo.

## 8. When something fails

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Dashboard shows “never connected” | Wrong key/base URL, no internet, or `initialize` not called | Check Logcat tag `ARION` with `debugLogging=true`; verify key in dashboard. |
| HTTP 401 `invalid_api_key` | Old/rotated key or typo | Copy the current public key from the dashboard. |
| HTTP 403 `app_disabled` | App disabled in dashboard | Owner must enable the app. |
| HTTP 403 `module_disabled` | Module disabled for this app | Remove/disable that integration or ask owner to enable the module. |
| HTTP 422 `record_validation_failed` | Field mismatch | Compare against the schema fields table in generated instructions. |
| `10.0.2.2` connection refused on emulator | Local backend not reachable | Use `http://10.0.2.2:<port>/api/v1` for emulator-to-host; cleartext traffic must be allowed for local dev only. |
| Login returns to browser/app but nothing happens | Redirect intent not forwarded or intent-filter missing/wrong scheme | Add `launchMode=singleTask` + intent-filter for the exact redirect URI and call `ARIONIdentity.handleRedirect(intent)` in `onCreate`/`onNewIntent`. |
| `identity_unavailable` | `/sdk/connect` failed or `identity_login_enabled` disabled | Check connectivity, app status and Remote Config key; retry after ARION connects. |
| Browser shows `503 sms_not_configured` during sign-up | MeliPayamak credentials not configured on server | Owner must set `MELIPAYAMAK_API_KEY`/`MELIPAYAMAK_FROM` (or username/password) in server `.env`; production never simulates SMS. |
