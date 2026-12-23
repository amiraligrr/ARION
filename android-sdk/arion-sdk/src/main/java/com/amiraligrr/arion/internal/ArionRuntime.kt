package com.amiraligrr.arion.internal

import com.amiraligrr.arion.ARIONConfig
import com.amiraligrr.arion.ArionAd
import com.amiraligrr.arion.ArionApp
import com.amiraligrr.arion.ArionException
import com.amiraligrr.arion.ArionModule
import com.amiraligrr.arion.ArionSdk

import android.app.Activity
import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import com.amiraligrr.arion.internal.ArionBackoff
import com.amiraligrr.arion.internal.ArionConfigResolver
import com.amiraligrr.arion.internal.ArionHttp
import com.amiraligrr.arion.internal.ArionLogger
import com.amiraligrr.arion.internal.ArionPrefs
import com.amiraligrr.arion.internal.ArionTime
import com.amiraligrr.arion.internal.ArionValidators
import com.amiraligrr.arion.internal.EventQueue
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Internal SDK runtime. Owns the executor, offline queue, HTTP client, module state and sessions.
 * Every public entry point is wrapped defensively so an ARION failure can never crash the host app.
 */
internal class ArionRuntime {
    private var appContext: Context? = null
    private var config: ARIONConfig = ARIONConfig()
    private var prefs: ArionPrefs? = null
    private var http: ArionHttp? = null
    private var queue: EventQueue? = null
    private var executor: ScheduledExecutorService? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val configJson = AtomicReference<JSONObject?>(null)
    private val oauthRef = AtomicReference<ArionOAuthConfig?>(null)
    private val moduleFlags = ConcurrentHashMap<String, Boolean>()
    private val flushing = AtomicBoolean(false)
    private val flushSoonScheduled = AtomicBoolean(false)
    private val connectRetryScheduled = AtomicBoolean(false)
    private var configRefreshFuture: ScheduledFuture<*>? = null

    @Volatile
    var initialized: Boolean = false
        private set

    @Volatile
    var connected: Boolean = false
        private set

    private var validKey = false
    private var startedActivities = 0
    private var firstActivityStartSeen = false
    private var lifecycleRegistered = false
    private var networkCallbackRegistered = false
    private var connectAttempts = 0

    val installationId: String get() = prefs?.installationId ?: "uninitialized"
    val sessionId: String? get() = prefs?.sessionId
    val appId: String? get() = prefs?.appId
    val apiOrigin: String get() = config.baseUrl.trimEnd('/').removeSuffix("/api/v1")

    // ───────────────────────────── Initialization ─────────────────────────────

    @Synchronized
    fun initialize(context: Context, apiKey: String, cfg: ARIONConfig) {
        if (initialized) {
            ArionLogger.w("ARION.initialize() called more than once; ignoring")
            return
        }
        val app = context.applicationContext
        appContext = app
        config = cfg
        ArionLogger.debug = cfg.debugLogging
        prefs = ArionPrefs(app)
        queue = EventQueue(app)
        val key = apiKey.trim()
        validKey = key.startsWith("arion_pk_") && key.length > 12
        http = ArionHttp(cfg.baseUrl, key, cfg)
        ArionModule.values().forEach { moduleFlags[it.key] = true }
        loadCachedConfig()
        loadCachedOAuthConfig()
        executor = Executors.newSingleThreadScheduledExecutor { runnable ->
            Thread(runnable, "arion-sdk").apply { isDaemon = true }
        }
        initialized = true
        if (!validKey) {
            ArionLogger.w("ARION public client key is missing or malformed; SDK stays silent until a valid key is provided")
            return
        }
        if (cfg.autoTrackSessions) registerLifecycle(app)
        registerNetworkCallback(app)
        startSession()
        val interval = cfg.flushIntervalSeconds.coerceIn(10, 3600).toLong()
        executor?.scheduleWithFixedDelay({ safeFlush() }, interval, interval, TimeUnit.SECONDS)
        submit { connectNow() }
    }

    private fun loadCachedConfig() {
        val cached = prefs?.configJson ?: return
        runCatching { configJson.set(JSONObject(cached)) }
    }

    private fun loadCachedOAuthConfig() {
        val cached = prefs?.oauthConfigJson ?: return
        runCatching { oauthRef.set(ArionOAuthConfig.fromJson(JSONObject(cached))) }
    }

    private fun registerLifecycle(app: Context) {
        val application = app as? Application ?: return
        if (lifecycleRegistered) return
        lifecycleRegistered = true
        runCatching {
            application.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
                override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
                override fun onActivityStarted(activity: Activity) {
                    if (!initialized || !validKey) return
                    startedActivities++
                    if (!firstActivityStartSeen) {
                        firstActivityStartSeen = true
                    } else if (startedActivities == 1 && prefs?.sessionId == null) {
                        startSession()
                    }
                }

                override fun onActivityResumed(activity: Activity) {}
                override fun onActivityPaused(activity: Activity) {}
                override fun onActivityStopped(activity: Activity) {
                    if (!initialized) return
                    startedActivities = (startedActivities - 1).coerceAtLeast(0)
                    if (startedActivities == 0) {
                        endSession()
                        submit { flushNow() }
                    }
                }

                override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
                override fun onActivityDestroyed(activity: Activity) {}
            })
        }
    }

    private fun registerNetworkCallback(app: Context) {
        if (networkCallbackRegistered) return
        runCatching {
            val cm = app.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
            val request = NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build()
            cm.registerNetworkCallback(request, object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    if (!initialized || !validKey) return
                    submit {
                        if (!connected) connectNow()
                        flushNow()
                    }
                }
            })
            networkCallbackRegistered = true
        }
    }

    // ───────────────────────────── Sessions ─────────────────────────────

    private fun startSession() {
        val p = prefs ?: return
        if (!moduleEnabled(ArionModule.ANALYTICS)) return
        val id = p.sessionId ?: UUID.randomUUID().toString()
        p.sessionId = id
        p.sessionStartMs = System.currentTimeMillis()
        if (config.autoTrackSessions) trackInternal("session_start", null, id)
        if (config.autoTrackAppOpen) trackInternal("app_open", null, id)
    }

    private fun endSession() {
        val p = prefs ?: return
        val id = p.sessionId ?: return
        val duration = (System.currentTimeMillis() - p.sessionStartMs).coerceAtLeast(0L)
        if (config.autoTrackSessions) trackInternal("session_end", mapOf("duration_ms" to duration), id)
        if (config.autoTrackAppOpen) trackInternal("app_close", mapOf("session_duration_ms" to duration), id)
        p.sessionId = null
    }

    // ───────────────────────────── Events & identity ─────────────────────────────

    fun track(name: String, properties: Map<String, Any?>?) {
        if (!initialized) return
        trackInternal(name, properties, prefs?.sessionId)
    }

    private fun trackInternal(name: String, properties: Map<String, Any?>?, sessionUid: String?) {
        runCatching {
            if (!moduleEnabled(ArionModule.ANALYTICS)) return
            if (!ArionValidators.isValidEventName(name)) {
                ArionLogger.w("Ignoring invalid event name: $name")
                return
            }
            val eventId = UUID.randomUUID().toString()
            val event = JSONObject()
            event.put("id", eventId)
            event.put("name", name)
            event.put("timestamp", ArionTime.iso())
            if (sessionUid != null) event.put("session_id", sessionUid)
            if (properties != null && properties.isNotEmpty()) {
                val json = ArionValidators.toJsonObject(properties)
                if (ArionValidators.withinPropertyLimit(json)) {
                    event.put("properties", json)
                } else {
                    ArionLogger.w("Event properties exceed ${ArionValidators.MAX_PROPERTIES_BYTES} bytes; dropped properties for $name")
                }
            }
            val q = queue ?: return
            if (q.enqueue(eventId, event.toString())) {
                q.trim(config.maxQueueSize.coerceAtLeast(1))
            }
            scheduleFlushSoon()
        }.onFailure { ArionLogger.e("track failed", it) }
    }

    fun identify(userId: String) {
        if (!initialized) return
        runCatching {
            val cleaned = userId.trim()
            if (cleaned.isEmpty() || cleaned.length > 128) {
                ArionLogger.w("Ignoring invalid user id")
                return
            }
            val p = prefs ?: return
            p.externalUserId = cleaned
            p.identifySynced = false
            scheduleFlushSoon()
        }.onFailure { ArionLogger.e("identify failed", it) }
    }

    private fun syncIdentifyIfNeeded(): Boolean {
        val p = prefs ?: return true
        val userId = p.externalUserId ?: return true
        if (p.identifySynced) return true
        if (!moduleEnabled(ArionModule.ANALYTICS)) return false
        val body = JSONObject()
            .put("installation_id", p.installationId)
            .put("user_id", userId)
        val res = http?.post("/sdk/identify", body.toString()) ?: return false
        return if (res.isSuccess) {
            p.identifySynced = true
            true
        } else {
            ArionLogger.w("identify sync failed (${res.code})")
            if (res.code == 401 || res.code == 403) {
                p.identifySynced = true // key disabled or invalid: do not retry forever
                true
            } else {
                false
            }
        }
    }

    // ───────────────────────────── Queue flushing ─────────────────────────────

    fun flushAsync() {
        if (!initialized) return
        submit { flushNow() }
    }

    private fun scheduleFlushSoon() {
        if (!initialized) return
        if (!flushSoonScheduled.compareAndSet(false, true)) return
        runCatching {
            executor?.schedule({
                flushSoonScheduled.set(false)
                safeFlush()
            }, 1_500L, TimeUnit.MILLISECONDS)
        }
    }

    private fun safeFlush() {
        runCatching { flushNow() }.onFailure { ArionLogger.e("flush failed", it) }
    }

    private fun flushNow() {
        if (!initialized || !validKey) return
        if (!flushing.compareAndSet(false, true)) return
        try {
            if (moduleEnabled(ArionModule.ANALYTICS)) {
                syncIdentifyIfNeeded()
                flushEventsNow()
            }
            if (moduleEnabled(ArionModule.RECORDS)) {
                flushRecordsNow()
            }
        } catch (t: Throwable) {
            ArionLogger.e("flush error", t)
        } finally {
            flushing.set(false)
        }
    }

    private fun flushEventsNow() {
        val q = queue ?: return
        val p = prefs ?: return
        val h = http ?: return
        val batchLimit = config.maxBatchSize.coerceIn(1, 100)
        var iterations = 0
        while (iterations < 10) {
            val batch = q.peekBatch(batchLimit, System.currentTimeMillis())
            if (batch.isEmpty()) break
            iterations++
            val eventsArray = JSONArray()
            batch.forEach { queued ->
                runCatching { eventsArray.put(JSONObject(queued.payload)) }
            }
            if (eventsArray.length() == 0) {
                q.remove(batch.map { it.id })
                continue
            }
            val body = JSONObject()
                .put("installation_id", p.installationId)
                .put("app_version", deviceInfo().appVersion)
                .put("sdk_version", ArionSdk.VERSION)
                .put("platform", "android")
                .put("events", eventsArray)
            val sid = p.sessionId
            if (sid != null) body.put("session_id", sid)
            val res = h.post("/sdk/events", body.toString())
            when {
                res.isSuccess -> {
                    // Server accepted valid events and reports per-item rejections; either way the batch is settled.
                    q.remove(batch.map { it.id })
                    if (batch.size < batchLimit) break
                }
                res.code == 401 || res.code == 403 || res.code == 404 -> {
                    ArionLogger.w("Events rejected by server (${res.code}); dropping batch of ${batch.size}")
                    q.remove(batch.map { it.id })
                    break
                }
                else -> {
                    q.markFailed(batch, System.currentTimeMillis(), res.retryAfterSeconds)
                    break
                }
            }
        }
    }

    private fun flushRecordsNow() {
        val q = queue ?: return
        val h = http ?: return
        var iterations = 0
        while (iterations < 8) {
            val batch = q.peekRecordBatch(20, System.currentTimeMillis())
            if (batch.isEmpty()) break
            iterations++
            var retryLater = false
            for (item in batch) {
                val res = h.post("/sdk/records", item.payload)
                when {
                    res.isSuccess -> q.removeRecords(listOf(item.id))
                    res.code in 400..499 && res.code != 408 && res.code != 429 -> {
                        ArionLogger.w("Record ${item.recordUid} (${item.schemaName}) rejected (${res.code}); dropping")
                        q.removeRecords(listOf(item.id))
                    }
                    else -> {
                        q.markRecordsFailed(listOf(item), System.currentTimeMillis(), res.retryAfterSeconds)
                        retryLater = true
                        break
                    }
                }
            }
            if (retryLater || batch.size < 20) break
        }
    }

    // ───────────────────────────── Connect & modules ─────────────────────────────

    private fun reportedModules(): JSONArray {
        val arr = JSONArray()
        ArionModule.values().forEach { if (moduleEnabled(it)) arr.put(it.key) }
        return arr
    }

    private fun connectNow() {
        if (!initialized || !validKey) return
        connectRetryScheduled.set(false)
        val p = prefs ?: return
        val h = http ?: return
        runCatching {
            val info = deviceInfo()
            val body = JSONObject()
                .put("installation_id", p.installationId)
                .put("sdk_version", ArionSdk.VERSION)
                .put("app_version", info.appVersion)
                .put("platform", "android")
                .put("os_version", info.osVersion)
                .put("device_model", info.deviceModel)
                .put("locale", info.locale)
                .put("modules", reportedModules())
            val res = h.post("/sdk/connect", body.toString())
            if (res.isSuccess) {
                connected = true
                connectAttempts = 0
                p.lastConnectAt = System.currentTimeMillis()
                val data = runCatching { JSONObject(res.body ?: "{}").optJSONObject("data") }.getOrNull()
                data?.optJSONObject("app")?.optString("app_id", "")?.takeIf { it.isNotBlank() }?.let { p.appId = it }
                data?.optJSONObject("modules")?.let { modules ->
                    ArionModule.values().forEach { module ->
                        if (modules.has(module.key)) {
                            moduleFlags[module.key] = modules.optBoolean(module.key, true)
                        }
                    }
                }
                ArionOAuthConfig.fromJson(data?.optJSONObject("oauth"))?.let { oauth ->
                    oauthRef.set(oauth)
                    p.oauthConfigJson = oauth.toJson().toString()
                }
                if (data?.optJSONObject("sdk")?.optBoolean("update_required", false) == true) {
                    ArionLogger.w("ARION server reports that this SDK version is below the minimum supported version")
                }
                // Pull the latest config right after a successful handshake.
                if (moduleEnabled(ArionModule.REMOTE_CONFIG)) {
                    doRefreshConfig()
                }
                scheduleFlushSoon()
            } else {
                connected = false
                connectAttempts++
                if (res.code == 401 || res.code == 403) {
                    ArionLogger.w("ARION connection refused (${res.code}); check the public client key and application status")
                }
                val delay = maxOf(2_000L, ArionBackoff.delayMillis(connectAttempts))
                if (connectRetryScheduled.compareAndSet(false, true)) {
                    executor?.schedule({ connectNow() }, delay, TimeUnit.MILLISECONDS)
                }
            }
        }.onFailure { ArionLogger.e("connect error", it) }
    }

    fun moduleEnabled(module: ArionModule): Boolean = moduleFlags[module.key] ?: true

    fun moduleFlagsSnapshot(): Map<String, Boolean> = ArionModule.values().associate { it.key to moduleEnabled(it) }

    // ───────────────────────────── Remote config ─────────────────────────────

    private fun doRefreshConfig(): Result<Unit> {
        if (!moduleEnabled(ArionModule.REMOTE_CONFIG)) {
            return Result.failure(ArionException("The remote_config module is disabled for this application", "module_disabled"))
        }
        val p = prefs ?: return Result.failure(ArionException("SDK is not initialized"))
        val h = http ?: return Result.failure(ArionException("SDK is not initialized"))
        val headers = p.configEtag?.let { mapOf("If-None-Match" to it) } ?: emptyMap()
        val res = h.get("/sdk/config", emptyMap(), headers)
        return when {
            res.code == 304 -> Result.success(Unit)
            res.isSuccess -> runCatching {
                val root = JSONObject(res.body ?: "{}").optJSONObject("data") ?: JSONObject()
                val cfg = root.optJSONObject("config") ?: JSONObject()
                configJson.set(cfg)
                p.configJson = cfg.toString()
                res.etag?.let { p.configEtag = it }
            }.fold(onSuccess = { Result.success(Unit) }, onFailure = { Result.failure(ArionException("Invalid config response", "invalid_response", it)) })
            else -> Result.failure(ArionException(res.parsedError.message ?: "Config request failed (${res.code})", res.parsedError.code))
        }
    }

    fun refreshConfig(callback: ((Result<Unit>) -> Unit)?) {
        if (!initialized) {
            deliver(callback, Result.failure(ArionException("SDK is not initialized")))
            return
        }
        submit {
            val result = runCatching { doRefreshConfig() }.getOrElse { Result.failure(ArionException(it.message ?: "Config refresh failed", null, it)) }
            deliver(callback, result)
        }
    }

    fun configValue(key: String): Any? = ArionConfigResolver.resolve(configJson.get(), key)

    // ───────────────────────────── Dynamic records ─────────────────────────────

    fun record(schema: String, data: Map<String, Any?>, callback: ((Result<Long>) -> Unit)?) {
        if (!initialized) {
            deliver(callback, Result.failure(ArionException("SDK is not initialized")))
            return
        }
        if (!moduleEnabled(ArionModule.RECORDS)) {
            deliver(callback, Result.failure(ArionException("The records module is disabled for this application", "module_disabled")))
            return
        }
        if (!ArionValidators.isValidEventName(schema)) {
            deliver(callback, Result.failure(ArionException("Invalid schema name", "validation_error")))
            return
        }
        submit {
            val result = runCatching {
                val p = prefs ?: throw ArionException("SDK is not initialized")
                val h = http ?: throw ArionException("SDK is not initialized")
                val body = JSONObject()
                    .put("schema", schema)
                    .put("installation_id", p.installationId)
                    .put("data", ArionValidators.toJsonObject(data))
                val res = h.post("/sdk/records", body.toString())
                when {
                    res.isSuccess -> {
                        runCatching { JSONObject(res.body ?: "{}").optJSONObject("data")?.optLong("id", -1L) ?: -1L }.getOrDefault(-1L)
                    }
                    res.code in 400..499 && res.code != 408 && res.code != 429 -> {
                        val parsed = res.parsedError
                        throw ArionException(parsed.message ?: "Record request failed (${res.code})", parsed.code)
                    }
                    else -> {
                        // Offline or transient failure: persist first, then retry with the shared flush loop.
                        val q = queue
                        if (q != null) {
                            q.enqueueRecord(UUID.randomUUID().toString(), schema, body.toString())
                            q.trimRecords(config.maxQueueSize.coerceAtLeast(1))
                        }
                        scheduleFlushSoon()
                        -1L
                    }
                }
            }
            deliver(callback, result)
        }
    }

    // ───────────────────────────── Our Apps ─────────────────────────────

    fun cachedApps(): List<ArionApp> {
        val raw = prefs?.appsCacheJson ?: return emptyList()
        return parseApps(raw)
    }

    private fun parseApps(raw: String): List<ArionApp> {
        val list = ArrayList<ArionApp>()
        runCatching {
            val root = JSONObject(raw)
            val arr = root.optJSONArray("items") ?: JSONArray()
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { list.add(ArionApp.fromJson(it, apiOrigin)) }
            }
        }
        return list
    }

    fun fetchApps(callback: ((Result<List<ArionApp>>) -> Unit)?) {
        if (!initialized) {
            deliver(callback, Result.failure(ArionException("SDK is not initialized")))
            return
        }
        if (!moduleEnabled(ArionModule.OUR_APPS)) {
            deliver(callback, Result.failure(ArionException("The our_apps module is disabled for this application", "module_disabled")))
            return
        }
        submit {
            val result = runCatching {
                val h = http ?: throw ArionException("SDK is not initialized")
                val res = h.get("/sdk/our-apps")
                if (res.isSuccess) {
                    val root = runCatching { JSONObject(res.body ?: "{}") }.getOrNull()
                    val arr = root?.optJSONObject("data")?.optJSONArray("items") ?: JSONArray()
                    val items = ArrayList<ArionApp>()
                    for (i in 0 until arr.length()) {
                        arr.optJSONObject(i)?.let { items.add(ArionApp.fromJson(it, apiOrigin)) }
                    }
                    prefs?.appsCacheJson = JSONObject().put("items", arr).toString()
                    items
                } else {
                    val cached = cachedApps()
                    if (cached.isNotEmpty()) {
                        cached
                    } else {
                        val parsed = res.parsedError
                        throw ArionException(parsed.message ?: "Catalog request failed (${res.code})", parsed.code)
                    }
                }
            }
            deliver(callback, result)
        }
    }

    // ───────────────────────────── Internal ads ─────────────────────────────

    fun loadAds(placement: String, callback: ((Result<List<ArionAd>>) -> Unit)?) {
        if (!initialized) {
            deliver(callback, Result.failure(ArionException("SDK is not initialized")))
            return
        }
        if (!moduleEnabled(ArionModule.ADS)) {
            deliver(callback, Result.failure(ArionException("The ads module is disabled for this application", "module_disabled")))
            return
        }
        if (!ArionValidators.isValidPlacement(placement)) {
            deliver(callback, Result.failure(ArionException("Invalid placement key", "validation_error")))
            return
        }
        submit {
            val result = runCatching {
                val p = prefs ?: throw ArionException("SDK is not initialized")
                val h = http ?: throw ArionException("SDK is not initialized")
                val res = h.get(
                    "/sdk/ads",
                    mapOf(
                        "placement" to placement,
                        "installation_id" to p.installationId,
                        "session_id" to p.sessionId,
                        "limit" to "3",
                    ),
                )
                if (!res.isSuccess) {
                    val parsed = res.parsedError
                    throw ArionException(parsed.message ?: "Ads request failed (${res.code})", parsed.code)
                }
                val root = JSONObject(res.body ?: "{}").optJSONObject("data")
                val arr = root?.optJSONArray("campaigns") ?: JSONArray()
                val ads = ArrayList<ArionAd>()
                for (i in 0 until arr.length()) {
                    arr.optJSONObject(i)?.let { json -> ArionAd.fromJson(json, apiOrigin, this)?.let { ad -> ads.add(ad) } }
                }
                ads
            }
            deliver(callback, result)
        }
    }

    fun trackImpression(ad: ArionAd, callback: ((Result<Int>) -> Unit)?) {
        if (!initialized) {
            deliver(callback, Result.failure(ArionException("SDK is not initialized")))
            return
        }
        submit {
            val result = runCatching {
                val p = prefs ?: throw ArionException("SDK is not initialized")
                val h = http ?: throw ArionException("SDK is not initialized")
                val body = JSONObject()
                    .put("campaign_id", ad.campaignId)
                    .put("placement", ad.placement)
                    .put("impression_id", ad.impressionUid)
                    .put("installation_id", p.installationId)
                    .put("session_id", p.sessionId)
                val res = h.post("/sdk/ads/impression", body.toString())
                if (res.isSuccess) {
                    runCatching { JSONObject(res.body ?: "{}").optJSONObject("data")?.optInt("id", 0) ?: 0 }.getOrDefault(0)
                } else {
                    val parsed = res.parsedError
                    throw ArionException(parsed.message ?: "Impression request failed (${res.code})", parsed.code)
                }
            }
            deliver(callback, result)
        }
    }

    fun trackClick(ad: ArionAd, callback: ((Result<Int>) -> Unit)?) {
        if (!initialized) {
            deliver(callback, Result.failure(ArionException("SDK is not initialized")))
            return
        }
        submit {
            val result = runCatching {
                val p = prefs ?: throw ArionException("SDK is not initialized")
                val h = http ?: throw ArionException("SDK is not initialized")
                val body = JSONObject()
                    .put("campaign_id", ad.campaignId)
                    .put("placement", ad.placement)
                    .put("click_id", ad.clickUid)
                    .put("impression_id", ad.impressionUid)
                    .put("installation_id", p.installationId)
                val res = h.post("/sdk/ads/click", body.toString())
                if (res.isSuccess) {
                    runCatching { JSONObject(res.body ?: "{}").optJSONObject("data")?.optInt("id", 0) ?: 0 }.getOrDefault(0)
                } else {
                    val parsed = res.parsedError
                    throw ArionException(parsed.message ?: "Click request failed (${res.code})", parsed.code)
                }
            }
            deliver(callback, result)
        }
    }

    // ───────────────────────────── Error reports ─────────────────────────────

    fun reportError(throwable: Throwable, context: Map<String, Any?>?) {
        if (!initialized || !validKey) return
        if (!moduleEnabled(ArionModule.ERROR_REPORTS)) return
        submit {
            runCatching {
                val p = prefs ?: return@runCatching
                val h = http ?: return@runCatching
                val message = (throwable.message?.takeIf { it.isNotBlank() } ?: throwable.javaClass.name).take(450)
                val stack = runCatching { throwable.stackTraceToString() }.getOrDefault("").take(19_000)
                val body = JSONObject()
                    .put("message", message)
                    .put("stack_trace", stack)
                    .put("occurred_at", ArionTime.iso())
                    .put("error_uid", UUID.randomUUID().toString())
                    .put("installation_id", p.installationId)
                    .put("app_version", deviceInfo().appVersion)
                    .put("sdk_version", ArionSdk.VERSION)
                if (context != null && context.isNotEmpty()) body.put("context", ArionValidators.toJsonObject(context))
                h.post("/sdk/errors", body.toString())
            }.onFailure { ArionLogger.w("Error report failed: ${it.javaClass.simpleName}") }
        }
    }

    // ───────────────────────────── Internal helpers ─────────────────────────────

    internal data class DeviceInfo(val appVersion: String, val osVersion: String, val deviceModel: String, val locale: String)

    // ───────────────────────────── Identity helper access (internal SDK use) ─────────────────────────────

    val oauthConfigValue: ArionOAuthConfig? get() = oauthRef.get()
    val oauthStore: ArionPrefs? get() = prefs
    val httpClient: ArionHttp? get() = http
    val apiBaseUrl: String get() = config.baseUrl.trimEnd('/')

    /** Synchronously refresh /sdk/connect if needed. Call only from the SDK executor thread. */
    internal fun ensureConnectedBlocking(): Boolean {
        if (!initialized || !validKey) return false
        if (oauthRef.get()?.let { it.enabled && it.clientId.isNotBlank() } == true) return true
        connectNow()
        return oauthRef.get()?.let { it.enabled && it.clientId.isNotBlank() } == true
    }

    internal fun <T> runAsync(callback: ((Result<T>) -> Unit)?, work: () -> Result<T>) {
        if (!initialized) {
            deliver(callback, Result.failure(ArionException("ARION is not initialized")))
            return
        }
        submit {
            val result = runCatching { work() }.getOrElse { t ->
                Result.failure(t as? ArionException ?: ArionException(t.message ?: "ARION request failed", null, t))
            }
            deliver(callback, result)
        }
    }

    internal fun postMain(block: () -> Unit) {
        mainHandler.post { runCatching(block) }
    }

    internal fun <T> deliverResult(callback: ((Result<T>) -> Unit)?, result: Result<T>) {
        deliver(callback, result)
    }

    internal fun persistOAuthTokens(
        accessToken: String?,
        refreshToken: String?,
        expiresInSeconds: Long,
        idToken: String?,
        userJson: String?,
    ) {
        val p = prefs ?: return
        p.oauthAccessToken = accessToken
        p.oauthRefreshToken = refreshToken
        p.oauthAccessExpiresAtMs = if (accessToken == null) 0L else System.currentTimeMillis() + expiresInSeconds * 1000L
        p.oauthIdToken = idToken
        if (userJson != null) p.oauthUserJson = userJson
    }

    internal fun clearOAuthSession() {
        prefs?.clearOAuthSession()
    }

    private fun deviceInfo(): DeviceInfo {
        val ctx = appContext
        var version = "0"
        if (ctx != null) {
            runCatching {
                @Suppress("DEPRECATION")
                version = ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "0"
            }
        }
        return DeviceInfo(
            appVersion = version,
            osVersion = Build.VERSION.RELEASE ?: "unknown",
            deviceModel = Build.MODEL ?: "unknown",
            locale = Locale.getDefault().toLanguageTag(),
        )
    }

    private fun submit(task: () -> Unit) {
        if (!initialized) return
        runCatching { executor?.execute { runCatching { task() }.onFailure { ArionLogger.e("task failed", it) } } }
    }

    private fun <T> deliver(callback: ((Result<T>) -> Unit)?, result: Result<T>) {
        if (callback == null) return
        mainHandler.post { runCatching { callback(result) } }
    }
}
