package com.amiraligrr.arion.internal

import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom

/** Public OAuth client configuration advertised by `/sdk/connect` (no client secret exists for public Android clients). */
internal data class ArionOAuthConfig(
    val enabled: Boolean,
    val clientId: String,
    val redirectUris: List<String>,
    val allowedScopes: List<String>,
    val issuer: String,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("enabled", enabled)
        .put("client_id", clientId)
        .put("redirect_uris", JSONArray(redirectUris))
        .put("allowed_scopes", JSONArray(allowedScopes))
        .put("issuer", issuer)

    companion object {
        fun fromJson(json: JSONObject?): ArionOAuthConfig? {
            if (json == null) return null
            val uris = json.optJSONArray("redirect_uris")
            val scopes = json.optJSONArray("allowed_scopes")
            return ArionOAuthConfig(
                enabled = json.optBoolean("enabled", false),
                clientId = json.optString("client_id", ""),
                redirectUris = buildList {
                    if (uris != null) for (i in 0 until uris.length()) {
                        val v = uris.optString(i, "")
                        if (v.isNotBlank()) add(v)
                    }
                },
                allowedScopes = buildList {
                    if (scopes != null) for (i in 0 until scopes.length()) {
                        val v = scopes.optString(i, "")
                        if (v.isNotBlank()) add(v)
                    }
                },
                issuer = json.optString("issuer", ""),
            )
        }
    }
}

/** Pure PKCE (RFC 7636), state/nonce and redirect parsing helpers shared by the SDK and JVM unit tests. */
internal object ArionPkce {
    private const val UNRESERVED = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
    private val secureRandom = SecureRandom()

    private const val B64_URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

    /** Pure Kotlin unpadded base64url (keeps minSdk 24 support without java.util.Base64). */
    fun base64Url(bytes: ByteArray): String {
        val sb = StringBuilder((bytes.size * 8 + 5) / 6)
        var i = 0
        while (i + 3 <= bytes.size) {
            val b0 = bytes[i].toInt() and 0xFF
            val b1 = bytes[i + 1].toInt() and 0xFF
            val b2 = bytes[i + 2].toInt() and 0xFF
            sb.append(B64_URL[b0 ushr 2])
            sb.append(B64_URL[((b0 and 0x03) shl 4) or (b1 ushr 4)])
            sb.append(B64_URL[((b1 and 0x0F) shl 2) or (b2 ushr 6)])
            sb.append(B64_URL[b2 and 0x3F])
            i += 3
        }
        val rem = bytes.size - i
        if (rem == 1) {
            val b0 = bytes[i].toInt() and 0xFF
            sb.append(B64_URL[b0 ushr 2])
            sb.append(B64_URL[(b0 and 0x03) shl 4])
        } else if (rem == 2) {
            val b0 = bytes[i].toInt() and 0xFF
            val b1 = bytes[i + 1].toInt() and 0xFF
            sb.append(B64_URL[b0 ushr 2])
            sb.append(B64_URL[((b0 and 0x03) shl 4) or (b1 ushr 4)])
            sb.append(B64_URL[(b1 and 0x0F) shl 2])
        }
        return sb.toString()
    }

    fun sha256(input: String): ByteArray =
        MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))

    /** S256 code challenge: BASE64URL(SHA256(ASCII(verifier))). */
    fun codeChallenge(verifier: String): String = base64Url(sha256(verifier))

    fun randomToken(length: Int = 64): String {
        val sb = StringBuilder(length)
        repeat(length) { sb.append(UNRESERVED[secureRandom.nextInt(UNRESERVED.length)]) }
        return sb.toString()
    }

    fun newVerifier(): String = randomToken(64)
    fun newState(): String = randomToken(32)
    fun newNonce(): String = randomToken(32)

    private fun encode(value: String): String =
        URLEncoder.encode(value, "UTF-8").replace("+", "%20")

    fun buildAuthorizationUrl(
        baseUrl: String,
        clientId: String,
        redirectUri: String,
        scope: String,
        state: String,
        nonce: String,
        codeChallenge: String,
    ): String {
        val params = linkedMapOf(
            "response_type" to "code",
            "client_id" to clientId,
            "redirect_uri" to redirectUri,
            "scope" to scope,
            "state" to state,
            "nonce" to nonce,
            "code_challenge" to codeChallenge,
            "code_challenge_method" to "S256",
        )
        val query = params.entries.joinToString("&") { (k, v) -> "${encode(k)}=${encode(v)}" }
        return baseUrl.trimEnd('/') + "/oauth/authorize?" + query
    }

    data class RedirectData(
        val code: String?,
        val state: String?,
        val error: String?,
        val errorDescription: String?,
    )

    /**
     * Parse an OAuth redirect URI without requiring Android framework classes.
     * Returns null if the URI does not exactly match the expected redirect URI (scheme, host and path).
     */
    fun parseRedirect(uriString: String?, expectedRedirectUri: String): RedirectData? {
        if (uriString.isNullOrBlank()) return null
        return runCatching {
            val actual = URI(uriString)
            val expected = URI(expectedRedirectUri)
            val schemeOk = actual.scheme.equals(expected.scheme, ignoreCase = true)
            val authorityOk = (actual.rawAuthority ?: "").equals(expected.rawAuthority ?: "", ignoreCase = true)
            val pathOk = (actual.rawPath ?: "").trimEnd('/') == (expected.rawPath ?: "").trimEnd('/')
            if (!schemeOk || !authorityOk || !pathOk) return null
            val params = parseQuery(actual.rawQuery)
            RedirectData(
                code = params["code"],
                state = params["state"],
                error = params["error"],
                errorDescription = params["error_description"],
            )
        }.getOrNull()
    }

    fun parseQuery(rawQuery: String?): Map<String, String> {
        if (rawQuery.isNullOrBlank()) return emptyMap()
        val out = LinkedHashMap<String, String>()
        rawQuery.split('&').forEach { pair ->
            if (pair.isEmpty()) return@forEach
            val idx = pair.indexOf('=')
            val key = if (idx >= 0) pair.substring(0, idx) else pair
            val value = if (idx >= 0) pair.substring(idx + 1) else ""
            out[URLDecoder.decode(key, "UTF-8")] = URLDecoder.decode(value, "UTF-8")
        }
        return out
    }
}
