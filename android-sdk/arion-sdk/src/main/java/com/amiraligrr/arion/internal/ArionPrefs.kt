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

    var appId: String?
        get() = sp.getString(KEY_APP_ID, null)
        set(value) = sp.edit().putString(KEY_APP_ID, value).apply()

    // ── ARION Identity (OAuth 2.0 public client) ──
    var oauthConfigJson: String?
        get() = sp.getString(KEY_OAUTH_CONFIG, null)
        set(value) = sp.edit().putString(KEY_OAUTH_CONFIG, value).apply()

    var oauthAccessToken: String?
        get() = sp.getString(KEY_OAUTH_ACCESS, null)
        set(value) = sp.edit().putString(KEY_OAUTH_ACCESS, value).apply()

    var oauthRefreshToken: String?
        get() = sp.getString(KEY_OAUTH_REFRESH, null)
        set(value) = sp.edit().putString(KEY_OAUTH_REFRESH, value).apply()

    var oauthAccessExpiresAtMs: Long
        get() = sp.getLong(KEY_OAUTH_EXPIRES, 0L)
        set(value) = sp.edit().putLong(KEY_OAUTH_EXPIRES, value).apply()

    var oauthIdToken: String?
        get() = sp.getString(KEY_OAUTH_ID_TOKEN, null)
        set(value) = sp.edit().putString(KEY_OAUTH_ID_TOKEN, value).apply()

    var oauthUserJson: String?
        get() = sp.getString(KEY_OAUTH_USER, null)
        set(value) = sp.edit().putString(KEY_OAUTH_USER, value).apply()

    /** Serialized pending PKCE login so the redirect can still complete after process recreation. */
    var oauthPendingJson: String?
        get() = sp.getString(KEY_OAUTH_PENDING, null)
        set(value) = sp.edit().putString(KEY_OAUTH_PENDING, value).apply()

    fun clearOAuthPending() {
        sp.edit().remove(KEY_OAUTH_PENDING).apply()
    }

    fun clearOAuthSession() {
        sp.edit()
            .remove(KEY_OAUTH_ACCESS)
            .remove(KEY_OAUTH_REFRESH)
            .remove(KEY_OAUTH_EXPIRES)
            .remove(KEY_OAUTH_ID_TOKEN)
            .remove(KEY_OAUTH_USER)
            .remove(KEY_OAUTH_PENDING)
            .apply()
    }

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
        const val KEY_APP_ID = "app_id"
        const val KEY_OAUTH_CONFIG = "oauth_config_json"
        const val KEY_OAUTH_ACCESS = "oauth_access_token"
        const val KEY_OAUTH_REFRESH = "oauth_refresh_token"
        const val KEY_OAUTH_EXPIRES = "oauth_expires_at_ms"
        const val KEY_OAUTH_ID_TOKEN = "oauth_id_token"
        const val KEY_OAUTH_USER = "oauth_user_json"
        const val KEY_OAUTH_PENDING = "oauth_pending_auth"
    }
}
