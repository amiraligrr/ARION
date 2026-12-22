package com.amiraligrr.arion.internal

import com.amiraligrr.arion.ARIONConfig
import com.amiraligrr.arion.ArionSdk

import android.util.Log
import com.amiraligrr.arion.internal.ArionErrorParser
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

internal object ArionLogger {
    @Volatile
    var debug: Boolean = false

    fun d(message: String) {
        if (debug) runCatching { Log.d(ArionSdk.LOG_TAG, message) }
    }

    fun w(message: String) {
        runCatching { if (debug) Log.w(ArionSdk.LOG_TAG, message) }
    }

    fun e(message: String, throwable: Throwable? = null) {
        runCatching { if (debug) Log.e(ArionSdk.LOG_TAG, message, throwable) }
    }
}

internal data class HttpResult(
    val code: Int,
    val body: String?,
    val etag: String? = null,
    val retryAfterSeconds: Long? = null,
    val error: String? = null,
) {
    val isSuccess: Boolean get() = code in 200..299
    val isNetworkError: Boolean get() = code <= 0
    val parsedError: ArionErrorParser.Parsed get() = ArionErrorParser.parse(body)
}

internal class ArionHttp(
    private val baseUrl: String,
    private val apiKey: String,
    private val config: ARIONConfig,
) {
    private val root: String = baseUrl.trimEnd('/')

    fun get(path: String, query: Map<String, String?> = emptyMap(), extraHeaders: Map<String, String> = emptyMap()): HttpResult {
        val q = query.filterValues { it != null }.entries.joinToString("&") { (k, v) ->
            "${URLEncoder.encode(k, "UTF-8")}=${URLEncoder.encode(v ?: "", "UTF-8")}"
        }
        val url = root + path + if (q.isNotEmpty()) "?$q" else ""
        return request("GET", url, null, extraHeaders)
    }

    fun post(path: String, body: String, extraHeaders: Map<String, String> = emptyMap()): HttpResult {
        return request("POST", root + path, body, extraHeaders)
    }

    fun put(path: String, body: String, extraHeaders: Map<String, String> = emptyMap()): HttpResult {
        return request("PUT", root + path, body, extraHeaders)
    }

    /** POST an application/x-www-form-urlencoded body (used by the OAuth token/revocation endpoints). */
    fun postForm(path: String, fields: Map<String, String>, extraHeaders: Map<String, String> = emptyMap()): HttpResult {
        val encoded = fields.entries.joinToString("&") { (k, v) ->
            "${URLEncoder.encode(k, "UTF-8")}=${URLEncoder.encode(v, "UTF-8")}"
        }
        return request("POST", root + path, encoded, extraHeaders, "application/x-www-form-urlencoded; charset=utf-8")
    }

    private fun request(method: String, url: String, body: String?, extraHeaders: Map<String, String>, contentType: String = "application/json; charset=utf-8"): HttpResult {
        var connection: HttpURLConnection? = null
        return try {
            connection = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = config.connectTimeoutMs
                readTimeout = config.requestTimeoutMs
                instanceFollowRedirects = false
                setRequestProperty("Accept", "application/json")
                setRequestProperty("X-ARION-Key", apiKey)
                setRequestProperty("X-ARION-SDK-Version", ArionSdk.VERSION)
                setRequestProperty("User-Agent", "ARION-Android-SDK/${ArionSdk.VERSION} (Android ${android.os.Build.VERSION.RELEASE})")
                extraHeaders.forEach { (k, v) ->
                    setRequestProperty(k, v)
                    // Some shared-host proxies strip the standard Authorization header; mirror it for ARION.
                    if (k.equals("Authorization", ignoreCase = true)) {
                        setRequestProperty("X-ARION-Authorization", v)
                    }
                }
                if (body != null) {
                    doOutput = true
                    setRequestProperty("Content-Type", contentType)
                }
            }
            if (body != null) {
                connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val responseBody = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
            val retryAfter = connection.getHeaderField("Retry-After")?.trim()?.toLongOrNull()
            HttpResult(
                code = code,
                body = responseBody,
                etag = connection.getHeaderField("ETag"),
                retryAfterSeconds = retryAfter,
            )
        } catch (t: Throwable) {
            ArionLogger.w("Network request failed: ${t.javaClass.simpleName}")
            HttpResult(code = 0, body = null, error = t.message ?: "Network unavailable")
        } finally {
            runCatching { connection?.disconnect() }
        }
    }
}
