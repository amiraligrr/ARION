# Kotlin Examples

All snippets assume the SDK is initialized once in `Application.onCreate()`:

```kotlin
ARION.initialize(
    this,
    apiKey = "arion_pk_…",
    config = ARIONConfig(baseUrl = "https://<arion-host>/api/v1", debugLogging = BuildConfig.DEBUG),
)
```

## Analytics & identity

```kotlin
ARION.track("app_open") // usually automatic
ARION.screen("home", mapOf("tab" to "daily"))
ARION.track("button_click", mapOf("button" to "spin", "screen" to "home"))
ARION.track("purchase", mapOf("sku" to "pro", "value" to 49000, "currency" to "IRR"))
ARION.track("feature_used", mapOf("feature" to "daily_reward"))
ARION.track("onboarding_step", mapOf("step" to 2)) // custom events allowed

// Link your own authenticated user id (app-scoped; never used as auth proof)
ARION.identify("user-12345")

// Diagnostics
Log.d("ARION", "connected=${ARION.isConnected()} modules=${ARION.modules()}")
Log.d("ARION", "installation=${ARION.installationId()} session=${ARION.sessionId()}")
```

## Dynamic records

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
        "meta" to mapOf("source" to "daily"),
    ),
) { result ->
    result.onSuccess { id -> Log.d("ARION", "record id=$id") }
        .onFailure { error -> Log.w("ARION", "record failed: ${error.message}") }
}
```

Validation errors from the server arrive as `ArionException` with `code = "record_validation_failed"` and the server message.

## Remote Config

```kotlin
val maintenance = ARION.config.getBool("maintenance_mode", false)
val message = ARION.config.getString("maintenance_message", "We'll be back shortly.")
val interval = ARION.config.getInt("refresh_interval_seconds", 900)
val newUi = ARION.config.getBool("feature_flags.new_ui", false)
val variant = ARION.config.getString("branding.variant", "full")
val placements = ARION.config.getMap("ad_placements")
val primary = placements?.get("home_native") // "arion" | "tapsell" | "none"

ARION.config.refresh { result ->
    result.onSuccess { /* UI reads new values on next get */ }
        .onFailure { /* cached config remains active */ }
}
```

## Our Apps

```kotlin
ARION.apps.cached().forEach { app -> /* instant offline render */ }

ARION.apps.getAll { result ->
    result.onSuccess { apps ->
        apps.forEach { app ->
            Log.d("ARION", "${app.name} v${app.currentVersion} → ${app.primaryUrl()}")
        }
    }.onFailure { error -> Log.w("ARION", "catalog failed: ${error.message}") }
}
```

## Internal Ads (separate from Tapsell)

```kotlin
val routing = ARION.config.getMap("ad_placements")
if (routing?.get("home_native") == "arion") {
    ARION.ads.load("home_native") { result ->
        result.onSuccess { ads ->
            val ad = ads.firstOrNull() ?: return@onSuccess // no campaign: continue normally
            adTitle.text = ad.title
            adDescription.text = ad.description ?: ""
            // Load ad.imageUrl with your image loader (absolute URL)
            ad.recordImpression { r -> if (r.isFailure) Log.w("ARION", "impression failed") }
            adButton.setOnClickListener {
                ad.recordClick()
                ad.openUrl()?.let { url -> startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
            }
        }.onFailure { /* ARION ads unavailable; app continues */ }
    }
}
// Tapsell placements (routing == "tapsell") keep using the Tapsell SDK and its reward verification.
```

## Error reports

```kotlin
try {
    parseInvoice(payload)
} catch (t: Throwable) {
    ARION.reportError(t, mapOf("screen" to "invoices", "step" to "parse"))
    showError(t.message)
}
```

## Branding

```kotlin
val full = ARIONBrandingView(this).apply {
    variant = ARIONBrandingView.Variant.FULL
    brandingTheme = ARIONBrandingView.Theme.AUTO
    applyRemoteConfig()
}
aboutContainer.addView(full)

if (ARION.config.getBool("branding.show_compact_footer", false)) {
    footerContainer.addView(
        ARIONBrandingView(this).apply {
            variant = ARIONBrandingView.Variant.COMPACT
            brandingTheme = ARIONBrandingView.Theme.AUTO
        }
    )
}
```

## Manual flush

```kotlin
ARION.flush() // asynchronous; normal automatic flushing continues
```

## Java-friendly callbacks (Kotlin)

```kotlin
ARION.apps.getAll(object : ArionCallback<List<ArionApp>>() {
    override fun onSuccess(value: List<ArionApp>) { /* ... */ }
    override fun onError(error: ArionException) { /* ... */ }
})
```
