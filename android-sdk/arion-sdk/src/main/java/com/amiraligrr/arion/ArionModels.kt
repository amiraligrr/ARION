package com.amiraligrr.arion

import com.amiraligrr.arion.internal.ArionRuntime
import org.json.JSONObject
import java.util.UUID

/** An application from the official Our Apps catalog. */
data class ArionApp(
    val appId: String,
    val name: String,
    val packageName: String,
    val description: String?,
    val category: String?,
    val iconUrl: String?,
    val currentVersion: String?,
    val releaseStatus: String?,
    val myketUrl: String?,
    val bazaarUrl: String?,
    val websiteUrl: String?,
    val isSelf: Boolean,
) {
    /** Best store/website link for opening the application. */
    fun primaryUrl(): String? = myketUrl ?: bazaarUrl ?: websiteUrl

    internal companion object {
        fun fromJson(json: JSONObject, origin: String): ArionApp = ArionApp(
            appId = json.optString("app_id", ""),
            name = json.optString("name", ""),
            packageName = json.optString("package_name", ""),
            description = json.optString("description", "").ifBlank { null },
            category = json.optString("category", "").ifBlank { null },
            iconUrl = resolveUrl(json.optString("icon_url", ""), origin),
            currentVersion = json.optString("current_version", "").ifBlank { null },
            releaseStatus = json.optString("release_status", "").ifBlank { null },
            myketUrl = json.optString("myket_url", "").ifBlank { null },
            bazaarUrl = json.optString("bazaar_url", "").ifBlank { null },
            websiteUrl = json.optString("website_url", "").ifBlank { null },
            isSelf = json.optBoolean("is_self", false),
        )

        fun resolveUrl(value: String?, origin: String): String? {
            if (value.isNullOrBlank()) return null
            return when {
                value.startsWith("http://") || value.startsWith("https://") -> value
                value.startsWith("/") -> origin.trimEnd('/') + value
                else -> origin.trimEnd('/') + "/" + value
            }
        }
    }
}

/** An eligible ARION internal ad campaign returned for a placement. */
class ArionAd internal constructor(
    val campaignId: Int,
    val placement: String,
    val title: String,
    val description: String?,
    val imageUrl: String?,
    val priority: Int,
    val destinationType: String,
    val destinationUrl: String?,
    val destinationPrimaryUrl: String?,
    val destinationApp: ArionApp?,
    internal val runtime: ArionRuntime,
    internal val impressionUid: String = UUID.randomUUID().toString(),
    internal val clickUid: String = UUID.randomUUID().toString(),
) {
    /** Record a single idempotent impression. Call once when the ad becomes visible. */
    @JvmOverloads
    fun recordImpression(callback: ((Result<Int>) -> Unit)? = null) = runtime.trackImpression(this, callback)

    fun recordImpression(callback: ArionCallback<Int>) = runtime.trackImpression(this) { callback.complete(it) }

    /** Record a single idempotent click. Call when the user taps the ad. */
    @JvmOverloads
    fun recordClick(callback: ((Result<Int>) -> Unit)? = null) = runtime.trackClick(this, callback)

    fun recordClick(callback: ArionCallback<Int>) = runtime.trackClick(this) { callback.complete(it) }

    /** URL to open after a click (app store / website). */
    fun openUrl(): String? = destinationPrimaryUrl ?: destinationUrl ?: destinationApp?.primaryUrl()

    internal companion object {
        fun fromJson(json: JSONObject, origin: String, runtime: ArionRuntime): ArionAd? {
            val campaignId = json.optInt("campaign_id", -1)
            if (campaignId <= 0) return null
            val destination = json.optJSONObject("destination")
            val appJson = destination?.optJSONObject("app")
            return ArionAd(
                campaignId = campaignId,
                placement = json.optString("placement", ""),
                title = json.optString("title", ""),
                description = json.optString("description", "").ifBlank { null },
                imageUrl = ArionApp.resolveUrl(json.optString("image_url", ""), origin),
                priority = json.optInt("priority", 0),
                destinationType = destination?.optString("type", "url") ?: "url",
                destinationUrl = destination?.optString("url", "")?.ifBlank { null },
                destinationPrimaryUrl = destination?.optString("primary_url", "")?.ifBlank { null },
                destinationApp = appJson?.let { ArionApp.fromJson(it, origin) },
                runtime = runtime,
            )
        }
    }
}
