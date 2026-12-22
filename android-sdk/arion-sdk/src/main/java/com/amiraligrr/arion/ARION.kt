package com.amiraligrr.arion

import com.amiraligrr.arion.internal.ArionLogger
import com.amiraligrr.arion.internal.ArionRuntime
import kotlin.math.roundToInt

/** Remote configuration access. Reads the cached last-valid configuration instantly and never throws. */
class ArionConfigStore internal constructor(private val runtime: ArionRuntime) {
    /** Raw value lookup supporting dot paths such as `feature_flags.new_ui`. */
    @JvmOverloads
    fun get(key: String, default: Any? = null): Any? {
        return runCatching { runtime.configValue(key) ?: default }.getOrDefault(default)
    }

    @JvmOverloads
    fun getString(key: String, default: String = ""): String {
        val value = get(key)
        return when (value) {
            is String -> value
            is Number, is Boolean -> value.toString()
            else -> default
        }
    }

    @JvmOverloads
    fun getBool(key: String, default: Boolean = false): Boolean {
        return when (val value = get(key)) {
            is Boolean -> value
            is String -> when (value.lowercase()) {
                "true", "1", "yes" -> true
                "false", "0", "no" -> false
                else -> default
            }
            else -> default
        }
    }

    @JvmOverloads
    fun getInt(key: String, default: Int = 0): Int {
        return when (val value = get(key)) {
            is Number -> value.toInt()
            is String -> value.toIntOrNull() ?: default
            else -> default
        }
    }

    @JvmOverloads
    fun getLong(key: String, default: Long = 0L): Long {
        return when (val value = get(key)) {
            is Number -> value.toLong()
            is String -> value.toLongOrNull() ?: default
            else -> default
        }
    }

    @JvmOverloads
    fun getDouble(key: String, default: Double = 0.0): Double {
        return when (val value = get(key)) {
            is Number -> value.toDouble()
            is String -> value.toDoubleOrNull() ?: default
            else -> default
        }
    }

    /** Returns a map for JSON objects such as `branding`, `ad_placements` or `feature_flags`. */
    @Suppress("UNCHECKED_CAST")
    fun getMap(key: String): Map<String, Any?>? {
        return get(key) as? Map<String, Any?>
    }

    /** Fetch the latest configuration from ARION. On failure the cached configuration stays active. */
    fun refresh() = runtime.refreshConfig(null)

    fun refresh(callback: (Result<Unit>) -> Unit) = runtime.refreshConfig(callback)

    fun refresh(callback: ArionCallback<Unit>) = runtime.refreshConfig { callback.complete(it) }

    /** Current banner/maintenance message with a safe default. */
    fun maintenanceMessage(): String = getString("maintenance_message", "We'll be back shortly.")

    fun isMaintenanceMode(): Boolean = getBool("maintenance_mode", false)

    companion object {
        /** Safe defaults used when no configuration has been cached yet. */
        const val DEFAULT_REFRESH_INTERVAL_SECONDS = 900
    }
}

/** Our Apps catalog access. */
class ArionApps internal constructor(private val runtime: ArionRuntime) {
    /** Last successfully fetched catalog, available offline. */
    fun cached(): List<ArionApp> = runCatching { runtime.cachedApps() }.getOrDefault(emptyList())

    fun getAll(callback: (Result<List<ArionApp>>) -> Unit) = runtime.fetchApps(callback)

    fun getAll(callback: ArionCallback<List<ArionApp>>) = runtime.fetchApps { callback.complete(it) }
}

/** Internal ads access. Tapsell remains a separate, independent SDK. */
class ArionAds internal constructor(private val runtime: ArionRuntime) {
    /**
     * Load up to 3 eligible internal campaigns for a placement.
     * If ARION is unavailable, disabled or has no campaign, the callback receives a failure or an empty list —
     * the host application must continue normally.
     */
    fun load(placement: String, callback: (Result<List<ArionAd>>) -> Unit) = runtime.loadAds(placement, callback)

    fun load(placement: String, callback: ArionCallback<List<ArionAd>>) = runtime.loadAds(placement) { callback.complete(it) }
}

/** Official ARION Android SDK entry point. */
object ARION {
    internal val runtime: ArionRuntime = ArionRuntime()

    @JvmStatic
    val apps: ArionApps = ArionApps(runtime)

    @JvmStatic
    val config: ArionConfigStore = ArionConfigStore(runtime)

    @JvmStatic
    val ads: ArionAds = ArionAds(runtime)

    /** Login with ARION (OAuth 2.0 Authorization Code + PKCE) entry point. */
    @JvmStatic
    val identity: ARIONIdentity get() = ARIONIdentity

    /**
     * Initialize ARION once from `Application.onCreate()`. Never throws and never blocks the main thread.
     * @param apiKey the application's public client API key (`arion_pk_…`). Never pass admin credentials.
     */
    @JvmStatic
    fun initialize(context: android.content.Context, apiKey: String) {
        initialize(context, apiKey, ARIONConfig())
    }

    @JvmStatic
    fun initialize(context: android.content.Context, apiKey: String, config: ARIONConfig) {
        runCatching { runtime.initialize(context.applicationContext, apiKey, config) }
            .onFailure { ArionLogger.e("initialize failed", it) }
    }

    /** Track a standard or custom event with optional properties. */
    @JvmStatic
    fun track(name: String) = track(name, null)

    @JvmStatic
    fun track(name: String, properties: Map<String, Any?>?) {
        runCatching { runtime.track(name, properties) }.onFailure { ArionLogger.e("track failed", it) }
    }

    /** Convenience helper for `screen_view` events. */
    @JvmStatic
    fun screen(screenName: String, properties: Map<String, Any?>? = null) {
        val props = LinkedHashMap<String, Any?>()
        properties?.let { props.putAll(it) }
        props["screen"] = screenName
        track("screen_view", props)
    }

    /** Associate your own authenticated user id with this installation (app-scoped). */
    @JvmStatic
    fun identify(userId: String) {
        runCatching { runtime.identify(userId) }.onFailure { ArionLogger.e("identify failed", it) }
    }

    /** Submit a schema-validated dynamic record. Callback (optional) is delivered on the main thread. */
    @JvmStatic
    fun record(schema: String, data: Map<String, Any?>) {
        runCatching { runtime.record(schema, data, null) }.onFailure { ArionLogger.e("record failed", it) }
    }

    @JvmStatic
    fun record(schema: String, data: Map<String, Any?>, callback: (Result<Long>) -> Unit) {
        runCatching { runtime.record(schema, data, callback) }.onFailure {
            callback(Result.failure(ArionException(it.message ?: "Record failed", null, it)))
        }
    }

    @JvmStatic
    fun record(schema: String, data: Map<String, Any?>, callback: ArionCallback<Long>) {
        record(schema, data) { result -> callback.complete(result) }
    }

    /** Request an immediate background upload of queued events (safe to call anytime). */
    @JvmStatic
    fun flush() {
        runCatching { runtime.flushAsync() }
    }

    /** Report a handled exception. Fire-and-forget; failures are swallowed. */
    @JvmStatic
    fun reportError(throwable: Throwable) = reportError(throwable, null)

    @JvmStatic
    fun reportError(throwable: Throwable, context: Map<String, Any?>?) {
        runCatching { runtime.reportError(throwable, context) }.onFailure { ArionLogger.e("reportError failed", it) }
    }

    @JvmStatic
    fun isInitialized(): Boolean = runtime.initialized

    @JvmStatic
    fun isConnected(): Boolean = runtime.connected

    /** Anonymous installation identifier generated on first launch. */
    @JvmStatic
    fun installationId(): String = runtime.installationId

    /** App ID (`app_…`) reported by ARION on the last successful connection, when known. */
    @JvmStatic
    fun appId(): String? = runtime.appId

    @JvmStatic
    fun sessionId(): String? = runtime.sessionId

    /** Current module enablement as reported by ARION. */
    @JvmStatic
    fun modules(): Map<String, Boolean> = runtime.moduleFlagsSnapshot()
}
