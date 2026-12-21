# Android SDK Setup

The official ARION Android SDK is written in Kotlin, lives in `android-sdk/arion-sdk`, requires **minSdk 24 / compileSdk 36**, and has **no third-party runtime dependencies** (uses `HttpURLConnection`, `org.json`, SQLite and SharedPreferences).

## Add the dependency

Publish the SDK to Maven Local (or your private repository):

```bash
cd android-sdk
./gradlew :arion-sdk:publishToMavenLocal
```

Then in the host app:

```kotlin
// settings.gradle.kts (pluginManagement + dependencyResolutionManagement repositories)
mavenLocal()
```

```kotlin
// app/build.gradle.kts
dependencies {
    implementation("com.amiraligrr.arion:arion-sdk:1.0.0")
}
```

Alternatively include the module directly from this repository:

```kotlin
// settings.gradle.kts
include(":arion-sdk")
project(":arion-sdk").projectDir = file("../arion/android-sdk/arion-sdk")
```

The library manifest merges `INTERNET` and `ACCESS_NETWORK_STATE` permissions automatically.

## Initialize

Call once from `Application.onCreate()`:

```kotlin
ARION.initialize(
    context = this,
    apiKey = "arion_pk_…", // public client key from the dashboard
    config = ARIONConfig(
        baseUrl = "https://<arion-host>/api/v1", // defaults to BuildConfig.ARION_DEFAULT_BASE_URL
        debugLogging = BuildConfig.DEBUG,
    ),
)
```

`ARIONConfig` options: `baseUrl`, `debugLogging`, `autoTrackSessions` (default true), `autoTrackAppOpen` (default true), `flushIntervalSeconds` (30), `maxQueueSize` (500), `maxBatchSize` (50), `connectTimeoutMs` (10000), `requestTimeoutMs` (15000).

Initialization never blocks the main thread and never throws. If the key is malformed, the SDK stays silent instead of crashing.

## Modules

Each module is initialized automatically according to the flags returned by `POST /sdk/connect`:

| Module | API |
| --- | --- |
| `analytics` | `ARION.track(name, properties)`, `ARION.screen(name)`, `ARION.identify(userId)`, `ARION.flush()` |
| `records` | `ARION.record(schema, data, callback?)` |
| `our_apps` | `ARION.apps.getAll(callback)`, `ARION.apps.cached()` |
| `ads` | `ARION.ads.load(placement, callback)`, `ad.recordImpression()`, `ad.recordClick()`, `ad.openUrl()` |
| `remote_config` | `ARION.config.getBool/getInt/getLong/getDouble/getString/getMap/get(key)`, `ARION.config.refresh(callback?)` |
| `branding` | `ARIONBrandingView` (FULL / COMPACT / LOGO, AUTO / DARK / LIGHT, `applyRemoteConfig()`) |
| `error_reports` | `ARION.reportError(throwable, context?)` |

Status helpers: `ARION.isInitialized()`, `ARION.isConnected()`, `ARION.installationId()`, `ARION.sessionId()`, `ARION.modules()`.

## Sessions and automatic events

When analytics is enabled and `autoTrackSessions` is true, the SDK:

1. Generates a persistent anonymous installation UUID stored in private SharedPreferences.
2. Starts a session (`session_start`, `app_open`) on initialization.
3. Registers `ActivityLifecycleCallbacks`: returning to the foreground starts a new session; leaving all activities queues `session_end` (with `duration_ms`) and `app_close` and triggers a flush.
4. Sends `session_id` with every event and includes it in `/sdk/events`.

## Offline queue and retry

- Events are appended to a private SQLite queue (`arion_sdk.db`, table `event_queue`) with unique client-generated UUIDs.
- Queue is trimmed to `maxQueueSize` (newest kept).
- Flush runs: 1.5 s after the first queued event, every `flushIntervalSeconds`, on backgrounding, when connectivity returns (`ConnectivityManager.NetworkCallback`), and when `ARION.flush()` is called.
- Each request posts up to `maxBatchSize` events (hard cap 100) to `POST /sdk/events`.
- Server-side idempotency `(application_id, event_uid)` guarantees retries never double-count.
- Network errors / HTTP 5xx / HTTP 429: events are rescheduled with exponential backoff (`2s × 2^attempts`, capped at 15 minutes, honoring `Retry-After`).
- HTTP 401/403/404: the batch is dropped to bound the queue (invalid key, disabled app/module).
- Every SDK entry point is wrapped defensively; storage or network failures never propagate into the host application.

## Remote Config caching

- On successful `GET /sdk/config`, the configuration JSON is stored in SharedPreferences together with its `ETag`.
- Reads are synchronous and offline-safe; getters accept a default used when a key is absent.
- Dot paths such as `feature_flags.new_ui`, `branding.variant`, `ad_placements.home_native` resolve nested JSON.
- `refresh()` sends `If-None-Match` and handles `304 Not Modified`.
- If the server is unreachable the last valid config remains active; before the first fetch, getters return safe defaults supplied by the caller.

## Threading and callbacks

- All network and SQLite work runs on a single daemon `ScheduledExecutorService` thread (`arion-sdk`).
- Public callbacks (`apps.getAll`, `ads.load`, `config.refresh`, `record`, `ad.recordImpression/Click`) are delivered on the **main thread**.
- `track`, `identify`, `flush` are fire-and-forget and return immediately.

## SDK API summary (Kotlin)

```kotlin
ARION.initialize(context, apiKey, ARIONConfig(baseUrl = "…", debugLogging = BuildConfig.DEBUG))
ARION.track("feature_used", mapOf("feature" to "wheel"))
ARION.screen("home", mapOf("tab" to "daily"))
ARION.identify("user-12345")
ARION.record("wheel_spin", mapOf("user_id" to "user-12345", "wheel_id" to 7, "reward" to "gem")) { result -> }
ARION.config.getBool("maintenance_mode", false)
ARION.config.refresh { result -> }
ARION.apps.getAll { result -> }
ARION.ads.load("home_native") { result -> }
ARION.reportError(throwable, mapOf("screen" to "home"))
ARION.flush()
```

## Java interop

The main `ARION` methods are `@JvmStatic`; modules are exposed as `ARION.getApps()`, `ARION.getConfig()`, `ARION.getAds()`. Async Java callbacks use the abstract class `ArionCallback<T>`:

```java
ARION.initialize(this, "arion_pk_…", new ARIONConfig("https://<arion-host>/api/v1", false));
ARION.track("screen_view", Collections.singletonMap("screen", "home"));
ARION.identify("user-12345");
boolean maintenance = ARION.getConfig().getBool("maintenance_mode", false);
ARION.getApps().getAll(new ArionCallback<List<ArionApp>>() {
    @Override public void onSuccess(List<ArionApp> apps) { }
    @Override public void onError(ArionException error) { }
});
```

## ProGuard / R8

The library ships `consumer-rules.pro` keeping the public entry points, data models and branding view constructors. No additional host-app rules are required.

## Building and testing the SDK

```bash
cd android-sdk
./gradlew :arion-sdk:testDebugUnitTest   # JVM unit tests
./gradlew :arion-sdk:assembleDebug       # builds the AAR
./gradlew :sample-app:assembleDebug      # builds the sample APK
```

On networks where `dl.google.com` is blocked, `settings.gradle.kts` lists Aliyun mirrors before Google Maven.
