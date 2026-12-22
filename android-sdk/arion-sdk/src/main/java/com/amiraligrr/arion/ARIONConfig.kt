package com.amiraligrr.arion

import com.amiraligrr.arion.internal.ArionBackoff
import com.amiraligrr.arion.internal.ArionTime

/**
 * Configuration for [ARION.initialize].
 *
 * @param baseUrl ARION API base URL, e.g. `https://your-arion-host/api/v1`.
 * @param debugLogging Log SDK diagnostics under the `ARION` logcat tag. Never logs API keys or user content in release mode.
 */
data class ARIONConfig @JvmOverloads constructor(
    val baseUrl: String = BuildConfig.ARION_DEFAULT_BASE_URL,
    val debugLogging: Boolean = false,
    val autoTrackSessions: Boolean = true,
    val autoTrackAppOpen: Boolean = true,
    val flushIntervalSeconds: Int = 30,
    val maxQueueSize: Int = 500,
    val maxBatchSize: Int = 50,
    val connectTimeoutMs: Int = 10_000,
    val requestTimeoutMs: Int = 15_000,
)

/** Java-friendly alias so Java callers can use `new ARIONConfig(baseUrl, debugLogging)`. */
typealias ArionConfig = ARIONConfig

/** Error surfaced to optional SDK callbacks. SDK failures never crash the host application. */
class ArionException @JvmOverloads constructor(
    message: String,
    val code: String? = null,
    cause: Throwable? = null,
) : Exception(message, cause)

/**
 * Java-friendly async callback base class. Kotlin callers can use the lambda overloads instead.
 */
abstract class ArionCallback<T> {
    open fun onSuccess(value: T) {}
    open fun onError(error: ArionException) {}

    internal fun complete(result: Result<T>) {
        result.onSuccess { onSuccess(it) }.onFailure { error ->
            onError(error as? ArionException ?: ArionException(error.message ?: "ARION request failed", null, error))
        }
    }
}

/** ARION SDK modules. Core connectivity is always active; every module can be disabled per application. */
enum class ArionModule(val key: String) {
    ANALYTICS("analytics"),
    RECORDS("records"),
    OUR_APPS("our_apps"),
    ADS("ads"),
    REMOTE_CONFIG("remote_config"),
    BRANDING("branding"),
    ERROR_REPORTS("error_reports"),
    CLOUD_SYNC("cloud_sync"),
}

/** SDK version reported to the backend. */
object ArionSdk {
    const val VERSION: String = BuildConfig.ARION_SDK_VERSION
    const val LOG_TAG: String = "ARION"

    /** Backoff applied between failed retries (exposed for diagnostics/tests). */
    fun retryDelayMillis(attempts: Int): Long = ArionBackoff.delayMillis(attempts)

    /** Current UTC timestamp in ISO-8601 format. */
    fun nowIso(): String = ArionTime.iso()
}
