# Sample Android Project

The repository includes a complete sample application in `android-sdk/sample-app` that demonstrates every ARION module using the compiled SDK.

## Structure

```text
android-sdk/
├── arion-sdk/                 # library module (com.amiraligrr.arion)
├── sample-app/                # sample app (com.amiraligrr.arion.sample)
│   ├── build.gradle.kts
│   └── src/main/
│       ├── AndroidManifest.xml
│       └── java/com/amiraligrr/arion/sample/
│           ├── SampleApp.kt   # ARION.initialize(...)
│           └── MainActivity.kt
├── build.gradle.kts
├── settings.gradle.kts
└── gradle.properties          # arion.defaultBaseUrl, optional arion.sampleBaseUrl
```

`SampleApp` initializes ARION once with `BuildConfig.ARION_API_KEY` and `BuildConfig.ARION_BASE_URL`. `MainActivity` builds a dark debug UI programmatically (no XML layouts, no AppCompat dependency) with buttons for each module and a live log panel.

## Configure

Provide a real public client key for an application registered in ARION. Either create a key for the sample app in the dashboard or reuse an existing app's key (public client keys are app-scoped; the sample uses generic features).

```properties
# android-sdk/gradle.properties (do not commit real keys)
arion.sampleApiKey=arion_pk_your_public_key
# Optional override (defaults to arion.defaultBaseUrl):
# arion.sampleBaseUrl=https://<arion-host>/api/v1
```

Or pass on the command line:

```bash
./gradlew :sample-app:assembleDebug -Parion.sampleApiKey=arion_pk_… -Parion.sampleBaseUrl=http://10.0.2.2:4310/api/v1
```

For a local Docker backend from an Android emulator, use `http://10.0.2.2:4310/api/v1` (cleartext is enabled in the sample manifest for local development; production uses HTTPS).

## Build & install

```bash
cd android-sdk
./gradlew :arion-sdk:testDebugUnitTest     # 9 JVM unit tests
./gradlew :arion-sdk:assembleDebug         # AAR: arion-sdk/build/outputs/aar/
./gradlew :sample-app:assembleDebug        # APK: sample-app/build/outputs/apk/debug/
adb install -r sample-app/build/outputs/apk/debug/sample-app-debug.apk
```

Gradle 8.13, Android Gradle Plugin 8.13.0, Kotlin 2.2.10, compileSdk/targetSdk 36, minSdk 24, JDK 17. `settings.gradle.kts` lists Aliyun Maven mirrors before Google Maven so builds work on networks where `dl.google.com` is unreachable.

## What the sample demonstrates

| Button / section | SDK call | Expected result |
| --- | --- | --- |
| Status header (on resume) | `ARION.isInitialized()`, `isConnected()`, `installationId()`, `sessionId()`, `modules()` | Shows connection state and active modules |
| Track `screen_view` | `ARION.screen("home", mapOf("source" to "sample"))` | Event visible in Analytics → Events |
| Track custom event | `ARION.track("button_click", …)` | Event visible in Events log |
| Identify user | `ARION.identify("user-12345")` | Users & Sessions shows linked user |
| Report handled exception | `ARION.reportError(IllegalStateException(…), …)` | Security & Logs → Error Reports |
| Flush queued events | `ARION.flush()` | Queued events uploaded immediately |
| Record `wheel_spin` | `ARION.record("wheel_spin", …) { result -> }` | Record appears in Dynamic Data (schema must exist) |
| Refresh remote config | `ARION.config.refresh { … }` | Logs maintenance mode; Remote Config version/ETag updated |
| Read cached config | `ARION.config.getBool/getInt/getString` | Prints cached values immediately (works offline) |
| Load Our Apps | `ARION.apps.getAll { … }` | Logs catalog apps/versions (or cached fallback) |
| Load internal ad | `ARION.ads.load("home_native") { … }` | Shows dialog with ad; records impression; click records click and opens URL; empty/failure logs “continue normally” |
| Branding components | `ARIONBrandingView` FULL/DARK, COMPACT, LOGO | Renders the mandatory attribution block in all variants |

The first launch automatically queues `session_start` and `app_open` and calls `/sdk/connect`. When the activity backgrounds, `session_end` and `app_close` are queued and flushed.

## Verification walkthrough

1. Register an app in the ARION dashboard; copy its public key and ensure modules `analytics`, `records`, `remote_config`, `our_apps`, `ads`, `branding`, `error_reports` are enabled.
2. Create a `wheel_spin` schema (Dynamic Data → Schemas) with fields matching the sample call: `user_id` (string, required), `wheel_id` (integer, required), `reward` (enum: coins, gem, none), `reward_value` (decimal), `is_bonus` (boolean).
3. (Optional) Create an Internal Ads campaign for placement `home_native` with the app as both source and destination; ensure Remote Config `ad_placements.home_native = "arion"`.
4. Build and launch the sample with the key; check the dashboard **Applications → app → Overview**: connection status Connected, SDK `1.0.0`, all enabled modules verified.
5. Press buttons and confirm each dashboard section updates as listed above.
6. Turn on airplane mode, press a few buttons (they still succeed into the local queue), then disable airplane mode and press **Flush queued events**; events appear without duplicates.

## Notes

- The sample manifest enables cleartext traffic only to simplify local emulator testing; production apps should use HTTPS only.
- The sample APK is built with the debug signing config; it is for development verification, not distribution.
