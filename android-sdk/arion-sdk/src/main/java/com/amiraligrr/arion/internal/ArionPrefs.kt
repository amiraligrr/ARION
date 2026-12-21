package com.amiraligrr.arion.internal

import android.content.Context
import android.content.SharedPreferences
import java.util.UUID

/** Persistent, private SDK state (installation id, session, cached config and catalog). */
internal class ArionPrefs(context: Context) {
    private val sp: SharedPreferences =
        context.applicationContext.getSharedPreferences("com.amiraligrr.arion.prefs", Context.MODE_PRIVATE)

    val installationId: String
        get() {
            val existing = sp.getString(KEY_INSTALLATION, null)
            if (!existing.isNullOrBlank()) return existing
            val generated = UUID.randomUUID().toString()
            sp.edit().putString(KEY_INSTALLATION, generated).apply()
            return generated
        }

    var sessionId: String?
        get() = sp.getString(KEY_SESSION_ID, null)
        set(value) = sp.edit().putString(KEY_SESSION_ID, value).apply()

    var sessionStartMs: Long
        get() = sp.getLong(KEY_SESSION_START, 0L)
        set(value) = sp.edit().putLong(KEY_SESSION_START, value).apply()

    var externalUserId: String?
        get() = sp.getString(KEY_EXTERNAL_USER, null)
        set(value) = sp.edit().putString(KEY_EXTERNAL_USER, value).apply()

    var identifySynced: Boolean
        get() = sp.getBoolean(KEY_IDENTIFY_SYNCED, false)
        set(value) = sp.edit().putBoolean(KEY_IDENTIFY_SYNCED, value).apply()

    var configJson: String?
        get() = sp.getString(KEY_CONFIG_JSON, null)
        set(value) = sp.edit().putString(KEY_CONFIG_JSON, value).apply()

    var configEtag: String?
        get() = sp.getString(KEY_CONFIG_ETAG, null)
        set(value) = sp.edit().putString(KEY_CONFIG_ETAG, value).apply()

    var appsCacheJson: String?
        get() = sp.getString(KEY_APPS_CACHE, null)
        set(value) = sp.edit().putString(KEY_APPS_CACHE, value).apply()

    var lastConnectAt: Long
        get() = sp.getLong(KEY_LAST_CONNECT, 0L)
        set(value) = sp.edit().putLong(KEY_LAST_CONNECT, value).apply()

    private companion object {
        const val KEY_INSTALLATION = "installation_id"
        const val KEY_SESSION_ID = "session_id"
        const val KEY_SESSION_START = "session_start_ms"
        const val KEY_EXTERNAL_USER = "external_user_id"
        const val KEY_IDENTIFY_SYNCED = "identify_synced"
        const val KEY_CONFIG_JSON = "config_json"
        const val KEY_CONFIG_ETAG = "config_etag"
        const val KEY_APPS_CACHE = "apps_cache_json"
        const val KEY_LAST_CONNECT = "last_connect_at"
    }
}
