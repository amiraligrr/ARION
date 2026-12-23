package com.amiraligrr.arion

import android.app.Activity
import android.content.Intent
import android.net.Uri
import com.amiraligrr.arion.internal.ArionConfigResolver
import com.amiraligrr.arion.internal.ArionHttp
import com.amiraligrr.arion.internal.ArionLogger
import com.amiraligrr.arion.internal.ArionOAuthConfig
import com.amiraligrr.arion.internal.ArionPkce
import com.amiraligrr.arion.internal.ArionRuntime
import com.amiraligrr.arion.internal.HttpResult
import org.json.JSONArray
import org.json.JSONObject
import java.lang.ref.WeakReference
import java.security.MessageDigest
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Login with ARION — OAuth 2.0 Authorization Code + PKCE S256 for public Android clients.
 *
 * Flow:
 *  1. `ARIONIdentity.login(activity, callback)` opens the system browser (no client secret exists in the APK).
 *  2. Register an intent-filter for your default redirect scheme `arion-<packageName>://oauth/callback` on the host Activity
 *     with `android:launchMode="singleTask"`.
 *  3. Forward the redirect intent in `onCreate()` and `onNewIntent()` with `ARIONIdentity.handleRedirect(intent)`.
 *
 * Tokens are stored in private SharedPreferences. The access token is refreshed automatically using the rotating
 * refresh token; on logout the installation is unlinked and tokens are revoked.
 */
object ARIONIdentity {
    private data class PendingAuth(
        val callback: ((Result<ArionUser>) -> Unit)?,
        val verifier: String,
        val state: String,
        val nonce: String,
        val redirectUri: String,
        val clientId: String,
        val createdAtMs: Long = System.currentTimeMillis(),
    )

    /** Listener notified when a browser redirect completes sign-in (including after process recreation). */
    fun interface AuthListener {
        fun onAuthStateChanged(user: ArionUser?)
    }

    /** Optional custom browser launcher (for example an in-app WebView). Return true when the URL was handled. */
    fun interface BrowserLauncher {
        fun launch(activity: Activity, url: String): Boolean
    }

    private data class TokenBundle(
        val accessToken: String,
        val refreshToken: String?,
        val expiresIn: Long,
        val idToken: String?,
    )

    private const val PENDING_TTL_MS = 15 * 60 * 1000L
    private val authListeners = CopyOnWriteArrayList<AuthListener>()

    @JvmStatic
    fun addAuthListener(listener: AuthListener) {
        if (!authListeners.contains(listener)) authListeners.add(listener)
    }

    @JvmStatic
    fun removeAuthListener(listener: AuthListener) {
        authListeners.remove(listener)
    }

    private fun notifyAuthListeners(runtime: ArionRuntime, user: ArionUser?) {
        runtime.postMain {
            for (listener in authListeners) {
                runCatching { listener.onAuthStateChanged(user) }
            }
        }
    }

    @Volatile
    private var pendingAuth: PendingAuth? = null

    // ───────────────────────────── Login ─────────────────────────────

    @JvmStatic
    fun login(activity: Activity, callback: ArionCallback<ArionUser>) {
        startLogin(activity, null, { result -> callback.complete(result) })
    }

    @JvmStatic
    fun login(activity: Activity, callback: (Result<ArionUser>) -> Unit) {
        startLogin(activity, null, callback)
    }

    @JvmStatic
    fun login(activity: Activity, scopes: List<String>, callback: ArionCallback<ArionUser>) {
        startLogin(activity, scopes, { result -> callback.complete(result) })
    }

    @JvmStatic
    fun login(activity: Activity, scopes: List<String>, callback: (Result<ArionUser>) -> Unit) {
        startLogin(activity, scopes, callback)
    }

    /** Starts Login with ARION using a custom browser launcher (e.g. an in-app WebView) instead of the system browser. */
    @JvmStatic
    fun loginWithLauncher(activity: Activity, launcher: BrowserLauncher, callback: ArionCallback<ArionUser>) {
        startLogin(activity, null, { result -> callback.complete(result) }, launcher)
    }

    @JvmStatic
    fun loginWithLauncher(activity: Activity, launcher: BrowserLauncher, callback: (Result<ArionUser>) -> Unit) {
        startLogin(activity, null, callback, launcher)
    }

    /** Cancels an in-progress login and notifies the pending callback with a cancellation error. */
    @JvmStatic
    @JvmOverloads
    fun cancelLogin(message: String = "Login was cancelled.") {
        val runtime = ARION.runtime
        val pending = pendingAuth
        pendingAuth = null
        clearStoredPending(runtime)
        if (pending != null) {
            runtime.postMain { pending.callback?.invoke(Result.failure(ArionException(message, "cancelled"))) }
        }
    }

    /** Starts Login with ARION using the default scopes `openid profile` (intersected with the app's allowed scopes). */
    private fun startLogin(
        activity: Activity,
        scopes: List<String>?,
        callback: (Result<ArionUser>) -> Unit,
        launcher: BrowserLauncher? = null,
    ) {
        val runtime = ARION.runtime
        val existing = pendingAuth
        if (existing != null) {
            val age = System.currentTimeMillis() - existing.createdAtMs
            if (age in 0..PENDING_TTL_MS) {
                runtime.postMain { callback(Result.failure(ArionException("A login request is already in progress.", "login_in_progress"))) }
                return
            }
            pendingAuth = null
            clearStoredPending(runtime)
        }
        val activityRef = WeakReference(activity)
        runtime.runAsync<PreparedLogin>({ result ->
            result.fold(
                onSuccess = { prepared -> launchBrowser(runtime, activityRef, prepared, callback, launcher) },
                onFailure = { error -> callback(Result.failure(error as? ArionException ?: ArionException(error.message ?: "Login unavailable", null, error))) },
            )
        }) {
            prepareLogin(runtime, scopes, callback)
        }
    }

    private data class PreparedLogin(val url: String, val pending: PendingAuth)

    private fun prepareLogin(runtime: ArionRuntime, scopes: List<String>?, callback: (Result<ArionUser>) -> Unit): Result<PreparedLogin> {
        if (!runtime.ensureConnectedBlocking()) {
            return Result.failure(ArionException("Login with ARION is not available right now. Check the connection and try again.", "identity_unavailable"))
        }
        val config = runtime.oauthConfigValue
            ?: return Result.failure(ArionException("Login with ARION is not configured for this application.", "identity_unavailable"))
        if (!config.enabled || config.clientId.isBlank()) {
            return Result.failure(ArionException("Login with ARION is disabled for this application.", "identity_disabled"))
        }
        val redirectUri = config.redirectUris.firstOrNull { it.startsWith("arion-") } ?: config.redirectUris.firstOrNull()
            ?: return Result.failure(ArionException("No OAuth redirect URI is configured for this application.", "identity_invalid_config"))
        val allowed = if (config.allowedScopes.isEmpty()) listOf("openid") else config.allowedScopes
        val requested = (scopes ?: defaultScopes(allowed)).map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if ("openid" !in allowed || "openid" !in requested) {
            return Result.failure(ArionException("The openid scope is required for Login with ARION.", "invalid_scope"))
        }
        if (requested.any { it !in allowed }) {
            return Result.failure(ArionException("One or more requested scopes are not allowed for this application.", "invalid_scope"))
        }
        val verifier = ArionPkce.newVerifier()
        val challenge = ArionPkce.codeChallenge(verifier)
        val state = ArionPkce.newState()
        val nonce = ArionPkce.newNonce()
        val url = ArionPkce.buildAuthorizationUrl(
            baseUrl = runtime.apiBaseUrl,
            clientId = config.clientId,
            redirectUri = redirectUri,
            scope = requested.joinToString(" "),
            state = state,
            nonce = nonce,
            codeChallenge = challenge,
        )
        val pending = PendingAuth(callback, verifier, state, nonce, redirectUri, config.clientId)
        return Result.success(PreparedLogin(url, pending))
    }

    private fun defaultScopes(allowed: List<String>): List<String> {
        val list = ArrayList<String>()
        list.add("openid")
        if ("profile" in allowed) list.add("profile")
        return list
    }

    private fun encodePending(pending: PendingAuth): String = JSONObject()
        .put("verifier", pending.verifier)
        .put("state", pending.state)
        .put("nonce", pending.nonce)
        .put("redirect_uri", pending.redirectUri)
        .put("client_id", pending.clientId)
        .put("created_at_ms", pending.createdAtMs)
        .toString()

    private fun decodePending(raw: String?): PendingAuth? {
        if (raw.isNullOrBlank()) return null
        val obj = runCatching { JSONObject(raw) }.getOrNull() ?: return null
        val createdAt = obj.optLong("created_at_ms", 0L)
        if (createdAt <= 0L || System.currentTimeMillis() - createdAt > PENDING_TTL_MS) return null
        val verifier = obj.optString("verifier", "")
        val state = obj.optString("state", "")
        val redirectUri = obj.optString("redirect_uri", "")
        if (verifier.isBlank() || state.isBlank() || redirectUri.isBlank()) return null
        return PendingAuth(
            callback = null,
            verifier = verifier,
            state = state,
            nonce = obj.optString("nonce", ""),
            redirectUri = redirectUri,
            clientId = obj.optString("client_id", ""),
            createdAtMs = createdAt,
        )
    }

    private fun persistPending(runtime: ArionRuntime, pending: PendingAuth) {
        runtime.oauthStore?.oauthPendingJson = encodePending(pending)
    }

    private fun clearStoredPending(runtime: ArionRuntime) {
        runtime.oauthStore?.clearOAuthPending()
    }

    private fun launchBrowser(
        runtime: ArionRuntime,
        activityRef: WeakReference<Activity>,
        prepared: PreparedLogin,
        callback: (Result<ArionUser>) -> Unit,
        launcher: BrowserLauncher? = null,
    ) {
        val activity = activityRef.get()
        if (activity == null || activity.isFinishing) {
            callback(Result.failure(ArionException("The host activity is no longer available.", "activity_unavailable")))
            return
        }
        pendingAuth = prepared.pending
        persistPending(runtime, prepared.pending)
        if (launcher != null) {
            val handled = runCatching { launcher.launch(activity, prepared.url) }.getOrDefault(false)
            if (handled) return
        }
        try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(prepared.url)).apply {
                addCategory(Intent.CATEGORY_BROWSABLE)
            }
            activity.startActivity(intent)
        } catch (t: Throwable) {
            pendingAuth = null
            clearStoredPending(runtime)
            ArionLogger.w("Unable to open browser for Login with ARION: ${t.javaClass.simpleName}")
            callback(Result.failure(ArionException("No browser is available to complete Login with ARION.", "browser_unavailable", t)))
        }
    }

    // ───────────────────────────── Redirect handling ─────────────────────────────

    /**
     * Handle the OAuth redirect intent. Call from the host Activity's `onCreate()` and `onNewIntent()`.
     * @return true when the intent belonged to a pending Login with ARION request and was consumed.
     */
    @JvmStatic
    fun handleRedirect(intent: Intent?): Boolean {
        val runtime = ARION.runtime
        val pending = pendingAuth
            ?: decodePending(runtime.oauthStore?.oauthPendingJson).also { restored ->
                if (restored == null) clearStoredPending(runtime)
            }
            ?: return false
        val uri = intent?.data ?: return false
        val parsed = ArionPkce.parseRedirect(uri.toString(), pending.redirectUri) ?: return false
        pendingAuth = null
        clearStoredPending(runtime)
        val stateOk = parsed.state != null && MessageDigest.isEqual(pending.state.toByteArray(Charsets.UTF_8), (parsed.state ?: "").toByteArray(Charsets.UTF_8))
        if (!stateOk) {
            runtime.postMain { pending.callback?.invoke(Result.failure(ArionException("The login response state did not match. Please try again.", "invalid_state"))) }
            return true
        }
        if (!parsed.error.isNullOrBlank()) {
            val message = if (parsed.error == "access_denied") "Login was cancelled." else (parsed.errorDescription ?: parsed.error)
            runtime.postMain { pending.callback?.invoke(Result.failure(ArionException(message, parsed.error))) }
            return true
        }
        val code = parsed.code
        if (code.isNullOrBlank()) {
            runtime.postMain { pending.callback?.invoke(Result.failure(ArionException("The login response did not include an authorization code.", "invalid_response"))) }
            return true
        }
        runtime.runAsync<ArionUser>({ result ->
            pending.callback?.invoke(result)
            result.onSuccess { user -> notifyAuthListeners(runtime, user) }
        }) {
            exchangeAndLink(runtime, pending, code)
        }
        return true
    }

    private fun exchangeAndLink(runtime: ArionRuntime, pending: PendingAuth, code: String): Result<ArionUser> {
        val http = runtime.httpClient ?: return Result.failure(ArionException("ARION is not initialized.", "not_initialized"))
        val config = runtime.oauthConfigValue ?: return Result.failure(ArionException("Login with ARION is not configured.", "identity_unavailable"))
        val tokenRes = http.postForm(
            "/oauth/token",
            linkedMapOf(
                "grant_type" to "authorization_code",
                "code" to code,
                "redirect_uri" to pending.redirectUri,
                "client_id" to pending.clientId.ifBlank { config.clientId },
                "code_verifier" to pending.verifier,
            ),
        )
        if (!tokenRes.isSuccess) {
            runtime.clearOAuthSession()
            return Result.failure(httpFailure(tokenRes, "Token exchange failed"))
        }
        val tokens = parseTokenBundle(tokenRes.body)
            ?: run {
                runtime.clearOAuthSession()
                return Result.failure(ArionException("ARION returned an invalid token response.", "invalid_response"))
            }
        runtime.persistOAuthTokens(tokens.accessToken, tokens.refreshToken, tokens.expiresIn, tokens.idToken, null)
        return try {
            val userInfoRes = http.get("/oauth/userinfo", emptyMap(), mapOf("Authorization" to "Bearer ${tokens.accessToken}"))
            if (!userInfoRes.isSuccess) {
                runtime.clearOAuthSession()
                return Result.failure(httpFailure(userInfoRes, "Unable to load ARION profile"))
            }
            val infoJson = JSONObject(userInfoRes.body ?: "{}")
            var user = ArionUser.fromJson(infoJson)
            val linkRes = http.post(
                "/sdk/identity/link",
                JSONObject().put("installation_id", runtime.installationId).toString(),
                mapOf("Authorization" to "Bearer ${tokens.accessToken}"),
            )
            if (!linkRes.isSuccess) {
                runtime.clearOAuthSession()
                return Result.failure(httpFailure(linkRes, "Unable to link this installation"))
            }
            val data = runCatching { JSONObject(linkRes.body ?: "{}").optJSONObject("data") }.getOrNull()
            user = user.mergedWithLink(data?.optJSONObject("user")).withAbsolutePictureUrl(runtime.apiOrigin)
            if (user.subject.isBlank()) {
                runtime.clearOAuthSession()
                return Result.failure(ArionException("ARION returned an invalid profile response.", "invalid_response"))
            }
            runtime.oauthStore?.oauthUserJson = user.toJson().toString()
            Result.success(user)
        } catch (t: Throwable) {
            runtime.clearOAuthSession()
            Result.failure(t as? ArionException ?: ArionException(t.message ?: "Login failed", null, t))
        }
    }

    // ───────────────────────────── Session helpers ─────────────────────────────

    @JvmStatic
    fun isSignedIn(): Boolean {
        val p = ARION.runtime.oauthStore ?: return false
        return !p.oauthAccessToken.isNullOrBlank() || !p.oauthRefreshToken.isNullOrBlank()
    }

    /** Cached signed-in user from the last successful login/userinfo call (no network request). */
    @JvmStatic
    fun currentUser(): ArionUser? {
        val raw = ARION.runtime.oauthStore?.oauthUserJson ?: return null
        return runCatching { parseStoredUser(JSONObject(raw)).withAbsolutePictureUrl(ARION.runtime.apiOrigin) }.getOrNull()
    }

    @JvmStatic
    fun refresh(callback: ArionCallback<ArionUser>) {
        refresh { result -> callback.complete(result) }
    }

    @JvmStatic
    fun refresh(callback: (Result<ArionUser>) -> Unit) {
        val runtime = ARION.runtime
        runtime.runAsync<ArionUser>(callback) {
            val http = runtime.httpClient ?: return@runAsync Result.failure(ArionException("ARION is not initialized.", "not_initialized"))
            val access = resolveAccessToken(runtime, true)
                ?: return@runAsync Result.failure(ArionException("Your ARION session has expired. Please sign in again.", "not_signed_in"))
            val res = http.get("/oauth/userinfo", emptyMap(), mapOf("Authorization" to "Bearer $access"))
            if (!res.isSuccess) {
                if (res.code == 401) runtime.clearOAuthSession()
                return@runAsync Result.failure(httpFailure(res, "Unable to refresh ARION profile"))
            }
            val stored = currentUser()
            val fresh = ArionUser.fromJson(JSONObject(res.body ?: "{}"))
            val merged = fresh.copy(
                userId = fresh.userId ?: stored?.userId,
                pictureUrl = fresh.pictureUrl ?: stored?.pictureUrl,
                phoneNumber = fresh.phoneNumber ?: stored?.phoneNumber,
                phoneVerified = fresh.phoneVerified || (stored?.phoneVerified == true),
                role = if (fresh.claims.containsKey("role") || fresh.claims.containsKey("is_admin")) {
                    fresh.role
                } else {
                    stored?.role ?: fresh.role
                },
                isAdmin = if (fresh.claims.containsKey("role") || fresh.claims.containsKey("is_admin")) {
                    fresh.isAdmin
                } else {
                    stored?.isAdmin ?: fresh.isAdmin
                },
            ).withAbsolutePictureUrl(runtime.apiOrigin)
            if (merged.subject.isBlank()) return@runAsync Result.failure(ArionException("ARION returned an invalid profile response.", "invalid_response"))
            runtime.oauthStore?.oauthUserJson = merged.toJson().toString()
            Result.success(merged)
        }
    }

    // ───────────────────────────── Achievements, points, leaderboard, support ─────────────────────────────

    @JvmStatic
    fun getAchievements(callback: ArionCallback<List<ArionAchievement>>) {
        getAchievements { result -> callback.complete(result) }
    }

    @JvmStatic
    fun getAchievements(callback: (Result<List<ArionAchievement>>) -> Unit) {
        val runtime = ARION.runtime
        runAuthorized(
            runtime,
            callback,
            { http, token -> http.get("/me/achievements", emptyMap(), mapOf("Authorization" to "Bearer $token")) },
            { root -> parseAchievementList(root) },
        )
    }

    @JvmStatic
    fun getPoints(callback: ArionCallback<ArionPointsSummary>) {
        getPoints { result -> callback.complete(result) }
    }

    @JvmStatic
    fun getPoints(callback: (Result<ArionPointsSummary>) -> Unit) {
        val runtime = ARION.runtime
        runAuthorized(
            runtime,
            callback,
            { http, token -> http.get("/me/points", mapOf("history_limit" to "50"), mapOf("Authorization" to "Bearer $token")) },
            { root -> ArionPointsSummary.fromJson(root.optJSONObject("data") ?: JSONObject()) },
        )
    }

    @JvmStatic
    fun getLeaderboard(period: String, callback: ArionCallback<List<ArionLeaderboardEntry>>) {
        getLeaderboard(period, null, callback)
    }

    @JvmStatic
    fun getLeaderboard(period: String, callback: (Result<List<ArionLeaderboardEntry>>) -> Unit) {
        getLeaderboard(period, null, callback)
    }

    @JvmStatic
    fun getLeaderboard(period: String, appId: String?, callback: ArionCallback<List<ArionLeaderboardEntry>>) {
        getLeaderboard(period, appId) { result -> callback.complete(result) }
    }

    @JvmStatic
    fun getLeaderboard(period: String, appId: String?, callback: (Result<List<ArionLeaderboardEntry>>) -> Unit) {
        val runtime = ARION.runtime
        runAuthorized(
            runtime,
            callback,
            { http, token ->
                val query = linkedMapOf<String, String?>("period" to period, "limit" to "50")
                if (!appId.isNullOrBlank()) query["app_id"] = appId
                http.get("/me/leaderboard", query, mapOf("Authorization" to "Bearer $token"))
            },
            { root ->
                val data = root.optJSONObject("data") ?: JSONObject()
                val items = data.optJSONArray("items") ?: JSONArray()
                val list = ArrayList<ArionLeaderboardEntry>(items.length())
                for (i in 0 until items.length()) items.optJSONObject(i)?.let { list.add(ArionLeaderboardEntry.fromJson(it)) }
                list
            },
        )
    }

    /** Replace the achievements shown on the user's ARION profile (max 5, unlocked only). */
    @JvmStatic
    fun setFeaturedAchievements(achievementIds: List<Int>, callback: ArionCallback<List<ArionAchievement>>) {
        setFeaturedAchievements(achievementIds) { result -> callback.complete(result) }
    }

    @JvmStatic
    fun setFeaturedAchievements(achievementIds: List<Int>, callback: (Result<List<ArionAchievement>>) -> Unit) {
        val runtime = ARION.runtime
        val ids = JSONArray()
        achievementIds.forEach { ids.put(it) }
        val body = JSONObject().put("achievement_ids", ids).toString()
        runAuthorized(
            runtime,
            callback,
            { http, token -> http.put("/me/achievements/featured", body, mapOf("Authorization" to "Bearer $token")) },
            { root -> parseAchievementList(root) },
        )
    }

    /**
     * App-scoped cloud sync: send pending changes and pull server changes since a revision.
     * [payloadJson] is `{ "since": n, "changes": [...] }`; the callback receives the `data` JSON object as a string.
     */
    @JvmStatic
    fun syncCloud(payloadJson: String, callback: ArionCallback<String>) {
        syncCloud(payloadJson) { result -> callback.complete(result) }
    }

    @JvmStatic
    fun syncCloud(payloadJson: String, callback: (Result<String>) -> Unit) {
        val runtime = ARION.runtime
        runAuthorized(
            runtime,
            callback,
            { http, token -> http.post("/sdk/sync", payloadJson, mapOf("Authorization" to "Bearer $token")) },
            { root -> (root.optJSONObject("data") ?: JSONObject()).toString() },
        )
    }

    @JvmStatic
    fun getSupportTickets(callback: ArionCallback<List<ArionSupportTicket>>) {
        getSupportTickets { result -> callback.complete(result) }
    }

    @JvmStatic
    fun getSupportTickets(callback: (Result<List<ArionSupportTicket>>) -> Unit) {
        val runtime = ARION.runtime
        runAuthorized(
            runtime,
            callback,
            { http, token -> http.get("/me/support/tickets", mapOf("per_page" to "25"), mapOf("Authorization" to "Bearer $token")) },
            { root ->
                val data = root.optJSONArray("data") ?: JSONArray()
                val list = ArrayList<ArionSupportTicket>(data.length())
                for (i in 0 until data.length()) data.optJSONObject(i)?.let { list.add(ArionSupportTicket.fromJson(it)) }
                list
            },
        )
    }

    @JvmStatic
    fun submitSupportTicket(subject: String, description: String, callback: ArionCallback<ArionSupportTicket>) {
        submitSupportTicket(subject, description, "normal") { result -> callback.complete(result) }
    }

    @JvmStatic
    fun submitSupportTicket(subject: String, description: String, callback: (Result<ArionSupportTicket>) -> Unit) {
        submitSupportTicket(subject, description, "normal") { result -> callback(result) }
    }

    @JvmStatic
    fun submitSupportTicket(subject: String, description: String, priority: String, callback: ArionCallback<ArionSupportTicket>) {
        submitSupportTicket(subject, description, priority) { result -> callback.complete(result) }
    }

    @JvmStatic
    fun submitSupportTicket(subject: String, description: String, priority: String, callback: (Result<ArionSupportTicket>) -> Unit) {
        submitSupportTicket(subject, description, priority, emptyList(), callback)
    }

    @JvmStatic
    fun submitSupportTicket(subject: String, description: String, priority: String, attachments: List<ArionSupportAttachmentInput>, callback: ArionCallback<ArionSupportTicket>) {
        submitSupportTicket(subject, description, priority, attachments) { result -> callback.complete(result) }
    }

    @JvmStatic
    fun submitSupportTicket(subject: String, description: String, priority: String, attachments: List<ArionSupportAttachmentInput>, callback: (Result<ArionSupportTicket>) -> Unit) {
        val runtime = ARION.runtime
        val payload = JSONObject().put("subject", subject).put("description", description).put("priority", priority)
        if (attachments.isNotEmpty()) {
            val arr = JSONArray()
            attachments.forEach { a ->
                arr.put(JSONObject().put("filename", a.filename).put("data_base64", a.dataBase64))
            }
            payload.put("attachments", arr)
        }
        val body = payload.toString()
        runAuthorized(
            runtime,
            callback,
            { http, token -> http.post("/me/support/tickets", body, mapOf("Authorization" to "Bearer $token")) },
            { root -> ArionSupportTicket.fromJson(root.optJSONObject("data") ?: JSONObject()) },
        )
    }

    @JvmStatic
    fun getSupportTicket(ticketId: Int, callback: ArionCallback<ArionSupportTicketDetail>) {
        getSupportTicket(ticketId) { result -> callback.complete(result) }
    }

    @JvmStatic
    fun getSupportTicket(ticketId: Int, callback: (Result<ArionSupportTicketDetail>) -> Unit) {
        val runtime = ARION.runtime
        runAuthorized(
            runtime,
            callback,
            { http, token -> http.get("/me/support/tickets/$ticketId", emptyMap(), mapOf("Authorization" to "Bearer $token")) },
            { root -> ArionSupportTicketDetail.fromJson(root.optJSONObject("data") ?: JSONObject()) },
        )
    }

    @JvmStatic
    fun replySupportTicket(ticketId: Int, body: String, callback: ArionCallback<ArionSupportTicketDetail>) {
        replySupportTicket(ticketId, body, emptyList(), callback)
    }

    @JvmStatic
    fun replySupportTicket(ticketId: Int, body: String, callback: (Result<ArionSupportTicketDetail>) -> Unit) {
        replySupportTicket(ticketId, body, emptyList(), callback)
    }

    @JvmStatic
    fun replySupportTicket(ticketId: Int, body: String, attachments: List<ArionSupportAttachmentInput>, callback: ArionCallback<ArionSupportTicketDetail>) {
        replySupportTicket(ticketId, body, attachments) { result -> callback.complete(result) }
    }

    @JvmStatic
    fun replySupportTicket(ticketId: Int, body: String, attachments: List<ArionSupportAttachmentInput>, callback: (Result<ArionSupportTicketDetail>) -> Unit) {
        val runtime = ARION.runtime
        val payload = JSONObject().put("body", body)
        if (attachments.isNotEmpty()) {
            val arr = JSONArray()
            attachments.forEach { a ->
                arr.put(JSONObject().put("filename", a.filename).put("data_base64", a.dataBase64))
            }
            payload.put("attachments", arr)
        }
        val bodyJson = payload.toString()
        runAuthorized(
            runtime,
            callback,
            { http, token -> http.post("/me/support/tickets/$ticketId/messages", bodyJson, mapOf("Authorization" to "Bearer $token")) },
            { root -> ArionSupportTicketDetail.fromJson(root.optJSONObject("data") ?: JSONObject()) },
        )
    }

    private fun parseAchievementList(root: JSONObject): List<ArionAchievement> {
        val data = root.optJSONObject("data") ?: JSONObject()
        val items = data.optJSONArray("items") ?: JSONArray()
        val list = ArrayList<ArionAchievement>(items.length())
        for (i in 0 until items.length()) items.optJSONObject(i)?.let { list.add(ArionAchievement.fromJson(it)) }
        return list
    }

    // ───────────────────────────── Logout ─────────────────────────────

    @JvmStatic
    fun logout() {
        logoutInternal(null)
    }

    @JvmStatic
    fun logout(callback: ArionCallback<Unit>) {
        logoutInternal { result -> callback.complete(result) }
    }

    @JvmStatic
    fun logout(callback: (Result<Unit>) -> Unit) {
        logoutInternal(callback)
    }

    private fun logoutInternal(callback: ((Result<Unit>) -> Unit)?) {
        val runtime = ARION.runtime
        runtime.runAsync<Unit>({ result ->
            if (result.isSuccess) notifyAuthListeners(runtime, null)
            callback?.invoke(result)
        }) { performLogout(runtime) }
    }

    private fun performLogout(runtime: ArionRuntime): Result<Unit> {
        val http = runtime.httpClient
        val prefs = runtime.oauthStore
        val config = runtime.oauthConfigValue
        val access = prefs?.oauthAccessToken
        val refresh = prefs?.oauthRefreshToken
        if (http != null && !access.isNullOrBlank()) {
            runCatching {
                http.post(
                    "/sdk/identity/unlink",
                    JSONObject().put("installation_id", runtime.installationId).toString(),
                    mapOf("Authorization" to "Bearer $access"),
                )
            }
        }
        if (http != null && config != null && config.clientId.isNotBlank()) {
            runCatching {
                if (!refresh.isNullOrBlank()) {
                    http.postForm("/oauth/revoke", linkedMapOf("token" to refresh, "client_id" to config.clientId))
                }
                if (!access.isNullOrBlank()) {
                    http.postForm("/oauth/revoke", linkedMapOf("token" to access, "client_id" to config.clientId))
                }
            }
        }
        pendingAuth = null
        runtime.clearOAuthSession()
        return Result.success(Unit)
    }

    // ───────────────────────────── Internal helpers ─────────────────────────────

    private fun <T> runAuthorized(
        runtime: ArionRuntime,
        callback: ((Result<T>) -> Unit)?,
        request: (ArionHttp, String) -> HttpResult,
        parse: (JSONObject) -> T,
    ) {
        runtime.runAsync<T>(callback) {
            val http = runtime.httpClient ?: return@runAsync Result.failure(ArionException("ARION is not initialized.", "not_initialized"))
            val token = resolveAccessToken(runtime, false)
                ?: return@runAsync Result.failure(ArionException("Sign in with ARION is required.", "not_signed_in"))
            var res = request(http, token)
            if (res.code == 401) {
                val refreshed = resolveAccessToken(runtime, true)
                if (refreshed != null) res = request(http, refreshed)
            }
            if (!res.isSuccess) {
                if (res.code == 401) runtime.clearOAuthSession()
                return@runAsync Result.failure(httpFailure(res, "ARION request failed"))
            }
            runCatching {
                val root = JSONObject(res.body ?: "{}")
                parse(root)
            }.fold(
                onSuccess = { Result.success(it) },
                onFailure = { Result.failure(ArionException("ARION returned an invalid response.", "invalid_response", it)) },
            )
        }
    }

    /** Must be called on the SDK executor thread. Refreshes the access token when expired/forced. */
    private fun resolveAccessToken(runtime: ArionRuntime, forceRefresh: Boolean): String? {
        val prefs = runtime.oauthStore ?: return null
        val access = prefs.oauthAccessToken
        val expiresAt = prefs.oauthAccessExpiresAtMs
        if (!forceRefresh && !access.isNullOrBlank() && System.currentTimeMillis() < expiresAt - 30_000L) {
            return access
        }
        val refresh = prefs.oauthRefreshToken
        if (refresh.isNullOrBlank()) return null
        val config = runtime.oauthConfigValue ?: return null
        val http = runtime.httpClient ?: return null
        val res = http.postForm(
            "/oauth/token",
            linkedMapOf(
                "grant_type" to "refresh_token",
                "refresh_token" to refresh,
                "client_id" to config.clientId,
            ),
        )
        if (!res.isSuccess) {
            if (res.code == 400 || res.code == 401) runtime.clearOAuthSession()
            return null
        }
        val bundle = parseTokenBundle(res.body) ?: return null
        runtime.persistOAuthTokens(
            accessToken = bundle.accessToken,
            refreshToken = bundle.refreshToken ?: refresh,
            expiresInSeconds = bundle.expiresIn,
            idToken = bundle.idToken ?: prefs.oauthIdToken,
            userJson = null,
        )
        return bundle.accessToken
    }

    private fun parseTokenBundle(body: String?): TokenBundle? {
        return runCatching {
            val obj = JSONObject(body ?: return null)
            val access = obj.optString("access_token", "").ifBlank { return null }
            val refresh = obj.optString("refresh_token", "").ifBlank { null }
            val expires = obj.optLong("expires_in", 900L).let { if (it <= 0L) 900L else it }
            val idToken = obj.optString("id_token", "").ifBlank { null }
            TokenBundle(access, refresh, expires, idToken)
        }.getOrNull()
    }

    private fun httpFailure(res: HttpResult, fallback: String): ArionException {
        val body = res.body
        if (!body.isNullOrBlank()) {
            val parsed = runCatching {
                val obj = JSONObject(body)
                val errField = obj.opt("error")
                val code = when (errField) {
                    is String -> errField
                    is JSONObject -> errField.optString("code", "")
                    else -> ""
                }
                val description = obj.optString("error_description", "")
                    .ifBlank { obj.optString("message", "") }
                    .ifBlank { if (errField is JSONObject) errField.optString("message", "") else "" }
                Pair(code.ifBlank { null }, description.ifBlank { null })
            }.getOrNull()
            if (parsed != null && (parsed.first != null || parsed.second != null)) {
                return ArionException(parsed.second ?: parsed.first ?: fallback, parsed.first)
            }
        }
        val fallbackErr = res.parsedError
        return ArionException(fallbackErr.message ?: "$fallback (${res.code})", fallbackErr.code)
    }

    @Suppress("UNCHECKED_CAST")
    private fun parseStoredUser(json: JSONObject): ArionUser {
        val claimsObj = json.optJSONObject("claims")
        val claims = if (claimsObj != null) {
            (ArionConfigResolver.jsonToKotlin(claimsObj) as? Map<String, Any?>) ?: emptyMap()
        } else emptyMap()
        val roleRaw = json.optString("role", "").trim().lowercase()
        val role = roleRaw.ifBlank { if (json.optBoolean("is_admin", false)) "admin" else "user" }
        return ArionUser(
            subject = json.optString("subject", ""),
            userId = json.optString("user_id", "").ifBlank { null },
            username = json.optString("username", "").ifBlank { null },
            displayName = json.optString("display_name", "").ifBlank { null },
            firstName = json.optString("first_name", "").ifBlank { null },
            lastName = json.optString("last_name", "").ifBlank { null },
            pictureUrl = json.optString("picture_url", "").ifBlank { null },
            city = json.optString("city", "").ifBlank { null },
            phoneNumber = json.optString("phone_number", "").ifBlank { null },
            phoneVerified = json.optBoolean("phone_verified", false),
            role = role,
            isAdmin = if (json.has("is_admin")) json.optBoolean("is_admin", false) else role == "admin",
            claims = claims,
        )
    }
}
