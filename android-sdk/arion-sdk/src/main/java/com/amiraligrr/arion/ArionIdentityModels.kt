package com.amiraligrr.arion

import com.amiraligrr.arion.internal.ArionConfigResolver
import org.json.JSONArray
import org.json.JSONObject

/** Signed-in ARION end-user returned by `ARIONIdentity` after Login with ARION. */
data class ArionUser(
    /** Pairwise, app-specific subject from OpenID Connect `userinfo` (never the raw phone number). */
    val subject: String,
    /** Public opaque ARION account id (`usr_…`) when the installation was linked. */
    val userId: String?,
    val username: String?,
    val displayName: String?,
    val firstName: String?,
    val lastName: String?,
    val pictureUrl: String?,
    val city: String?,
    val phoneNumber: String?,
    val phoneVerified: Boolean,
    /** ARION account role: `user` or `admin`. */
    val role: String = "user",
    /** True when this ARION account is an administrator. */
    val isAdmin: Boolean = false,
    val claims: Map<String, Any?>,
) {
    internal fun toJson(): JSONObject {
        val obj = JSONObject()
            .put("subject", subject)
            .put("user_id", userId ?: JSONObject.NULL)
            .put("username", username ?: JSONObject.NULL)
            .put("display_name", displayName ?: JSONObject.NULL)
            .put("first_name", firstName ?: JSONObject.NULL)
            .put("last_name", lastName ?: JSONObject.NULL)
            .put("picture_url", pictureUrl ?: JSONObject.NULL)
            .put("city", city ?: JSONObject.NULL)
            .put("phone_number", phoneNumber ?: JSONObject.NULL)
            .put("phone_verified", phoneVerified)
            .put("role", role)
            .put("is_admin", isAdmin)
        val c = JSONObject()
        claims.forEach { (k, v) -> c.put(k, JSONObject.wrap(v) ?: JSONObject.NULL) }
        obj.put("claims", c)
        return obj
    }

    internal fun mergedWithLink(linkUser: JSONObject?): ArionUser {
        if (linkUser == null) return this
        val linkRole = linkUser.optString("role", "").trim().lowercase()
        val resolvedRole = when {
            linkUser.has("is_admin") -> if (linkUser.optBoolean("is_admin", isAdmin)) "admin" else "user"
            linkRole.isNotBlank() -> linkRole
            else -> role
        }
        val resolvedAdmin = if (linkUser.has("is_admin")) {
            linkUser.optBoolean("is_admin", isAdmin)
        } else if (linkRole.isNotBlank()) {
            linkRole == "admin"
        } else {
            isAdmin
        }
        val linkPicture = linkUser.optString("avatar_url", "")
            .ifBlank { linkUser.optString("picture", "") }
            .ifBlank { linkUser.optString("picture_url", "") }
        val currentPicture = pictureUrl?.trim().orEmpty()
        val resolvedPicture = when {
            isAbsoluteHttpUrl(linkPicture) -> linkPicture
            isAbsoluteHttpUrl(currentPicture) -> currentPicture
            linkPicture.isNotBlank() -> linkPicture
            currentPicture.isNotBlank() -> currentPicture
            else -> null
        }
        return copy(
            userId = linkUser.optString("user_id", "").ifBlank { userId },
            username = linkUser.optString("username", "").ifBlank { username },
            displayName = linkUser.optString("display_name", "").ifBlank { linkUser.optString("full_name", "").ifBlank { displayName } },
            firstName = linkUser.optString("first_name", "").ifBlank { firstName },
            lastName = linkUser.optString("last_name", "").ifBlank { lastName },
            pictureUrl = resolvedPicture,
            city = linkUser.optString("city", "").ifBlank { city },
            phoneNumber = linkUser.optString("phone", "").ifBlank { phoneNumber },
            phoneVerified = if (linkUser.has("phone_verified")) linkUser.optBoolean("phone_verified", phoneVerified) else phoneVerified,
            role = resolvedRole.ifBlank { "user" },
            isAdmin = resolvedAdmin,
        )
    }

    /** Resolve relative ARION avatar paths (e.g. /uploads/... or /api/v1/users/.../avatar) to an absolute URL. */
    internal fun withAbsolutePictureUrl(origin: String): ArionUser {
        val raw = pictureUrl?.trim().orEmpty()
        if (raw.isEmpty()) return if (pictureUrl == null) this else copy(pictureUrl = null)
        val resolved = when {
            isAbsoluteHttpUrl(raw) -> raw
            raw.startsWith("//") -> "https:$raw"
            raw.startsWith("/") -> origin.trimEnd('/') + raw
            else -> raw
        }
        return if (resolved == pictureUrl) this else copy(pictureUrl = resolved)
    }


    internal companion object {
        private fun isAbsoluteHttpUrl(value: String): Boolean {
            val trimmed = value.trim()
            return trimmed.startsWith("http://", ignoreCase = true) || trimmed.startsWith("https://", ignoreCase = true)
        }

        fun fromJson(json: JSONObject): ArionUser {
            val claimsMap = runCatching { ArionConfigResolver.jsonToKotlin(json) as? Map<String, Any?> }.getOrNull() ?: emptyMap()
            val roleRaw = json.optString("role", "").trim().lowercase()
            val resolvedRole = roleRaw.ifBlank { if (json.optBoolean("is_admin", false)) "admin" else "user" }
            val resolvedAdmin = if (json.has("is_admin")) json.optBoolean("is_admin", false) else resolvedRole == "admin"
            return ArionUser(
                subject = json.optString("sub", ""),
                userId = json.optString("user_id", "").ifBlank { null },
                username = json.optString("preferred_username", json.optString("username", "")).ifBlank { null },
                displayName = json.optString("name", json.optString("display_name", "")).ifBlank { null },
                firstName = json.optString("given_name", json.optString("first_name", "")).ifBlank { null },
                lastName = json.optString("family_name", json.optString("last_name", "")).ifBlank { null },
                pictureUrl = json.optString("picture", json.optString("avatar_url", "")).ifBlank { null },
                city = json.optString("city", "").ifBlank { null },
                phoneNumber = json.optString("phone_number", json.optString("phone", "")).ifBlank { null },
                phoneVerified = json.optBoolean("phone_number_verified", json.optBoolean("phone_verified", false)),
                role = resolvedRole,
                isAdmin = resolvedAdmin,
                claims = claimsMap,
            )
        }
    }
}

/** An achievement definition with progress for the signed-in ARION user. */
data class ArionAchievement(
    val id: Int,
    val code: String,
    val name: String,
    val description: String,
    val icon: String?,
    val points: Int,
    val scope: String?,
    val appId: String?,
    val appName: String?,
    val unlocked: Boolean,
    val unlockedAt: String?,
    val progressCurrent: Int,
    val progressTarget: Int,
    val featured: Boolean = false,
    val featuredPosition: Int? = null,
) {
    internal companion object {
        fun fromJson(json: JSONObject): ArionAchievement {
            val progress = json.optJSONObject("progress")
            return ArionAchievement(
                id = json.optInt("id", 0),
                code = json.optString("code", ""),
                name = json.optString("name", ""),
                description = json.optString("description", ""),
                icon = json.optString("icon", "").ifBlank { null },
                points = json.optInt("points", 0),
                scope = json.optString("scope", "").ifBlank { null },
                appId = json.optString("app_id", "").ifBlank { null },
                appName = json.optString("app_name", "").ifBlank { null },
                unlocked = json.optBoolean("unlocked", false),
                unlockedAt = json.optString("unlocked_at", "").ifBlank { null },
                progressCurrent = progress?.optInt("current", 0) ?: json.optInt("progress_current", 0),
                progressTarget = progress?.optInt("target", 1) ?: json.optInt("progress_target", 1),
                featured = json.optBoolean("featured", false),
                featuredPosition = if (json.has("featured_position") && !json.isNull("featured_position")) json.optInt("featured_position", 0) else null,
            )
        }
    }
}

data class ArionPointEntry(
    val id: Int,
    val points: Int,
    val reason: String,
    val sourceType: String,
    val appId: String?,
    val appName: String?,
    val createdAt: String?,
) {
    internal companion object {
        fun fromJson(json: JSONObject): ArionPointEntry = ArionPointEntry(
            id = json.optInt("id", 0),
            points = json.optInt("points", 0),
            reason = json.optString("reason", ""),
            sourceType = json.optString("source_type", ""),
            appId = json.optString("app_id", "").ifBlank { null },
            appName = json.optString("app_name", "").ifBlank { null },
            createdAt = json.optString("created_at", "").ifBlank { null },
        )
    }
}

/** Server-side points summary (`/me/points`). Points are always calculated and stored on the server. */
data class ArionPointsSummary(
    val balance: Int,
    val lifetimeEarned: Int,
    val history: List<ArionPointEntry>,
) {
    internal companion object {
        fun fromJson(json: JSONObject): ArionPointsSummary {
            val arr = json.optJSONArray("history") ?: JSONArray()
            val list = ArrayList<ArionPointEntry>(arr.length())
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { list.add(ArionPointEntry.fromJson(it)) }
            }
            return ArionPointsSummary(
                balance = json.optInt("balance", 0),
                lifetimeEarned = json.optInt("lifetime_earned", 0),
                history = list,
            )
        }
    }
}

data class ArionSupportTicket(
    val id: Int,
    val ticketNo: String,
    val subject: String,
    val status: String,
    val priority: String,
    val createdAt: String?,
    val messagesCount: Int,
) {
    internal companion object {
        fun fromJson(json: JSONObject): ArionSupportTicket {
            val messages = json.optJSONArray("messages")
            return ArionSupportTicket(
                id = json.optInt("id", 0),
                ticketNo = json.optString("ticket_no", ""),
                subject = json.optString("subject", ""),
                status = json.optString("status", "open"),
                priority = json.optString("priority", "normal"),
                createdAt = json.optString("created_at", "").ifBlank { null },
                messagesCount = messages?.length() ?: json.optInt("messages_count", 0),
            )
        }
    }
}

/** An attachment uploaded with a support ticket or reply. */
data class ArionSupportAttachmentInput(
    val filename: String,
    val dataBase64: String,
)

/** A file attached to a support message. */
data class ArionSupportAttachment(
    val id: Int,
    val originalName: String,
    val mime: String,
    val sizeBytes: Int,
    val isImage: Boolean,
    val url: String?,
    val createdAt: String?,
) {
    internal companion object {
        fun fromJson(json: JSONObject): ArionSupportAttachment = ArionSupportAttachment(
            id = json.optInt("id", 0),
            originalName = json.optString("original_name", ""),
            mime = json.optString("mime", ""),
            sizeBytes = json.optInt("size_bytes", 0),
            isImage = json.optBoolean("is_image", false),
            url = json.optString("url", "").ifBlank { null },
            createdAt = json.optString("created_at", "").ifBlank { null },
        )
    }
}

/** A message inside a support ticket thread. */
data class ArionSupportMessage(
    val id: Int,
    val senderType: String,
    val senderName: String,
    val body: String?,
    val createdAt: String?,
    val attachments: List<ArionSupportAttachment>,
) {
    internal companion object {
        fun fromJson(json: JSONObject): ArionSupportMessage {
            val arr = json.optJSONArray("attachments") ?: JSONArray()
            val list = ArrayList<ArionSupportAttachment>(arr.length())
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { list.add(ArionSupportAttachment.fromJson(it)) }
            }
            return ArionSupportMessage(
                id = json.optInt("id", 0),
                senderType = json.optString("sender_type", "user"),
                senderName = json.optString("sender_name", ""),
                body = json.optString("body", "").ifBlank { null },
                createdAt = json.optString("created_at", "").ifBlank { null },
                attachments = list,
            )
        }
    }
}

/** Full support ticket thread returned by `getSupportTicket` / `replySupportTicket`. */
data class ArionSupportTicketDetail(
    val id: Int,
    val ticketNo: String,
    val subject: String,
    val description: String?,
    val status: String,
    val priority: String,
    val createdAt: String?,
    val updatedAt: String?,
    val closedAt: String?,
    val messages: List<ArionSupportMessage>,
) {
    internal companion object {
        fun fromJson(json: JSONObject): ArionSupportTicketDetail {
            val arr = json.optJSONArray("messages") ?: JSONArray()
            val list = ArrayList<ArionSupportMessage>(arr.length())
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { list.add(ArionSupportMessage.fromJson(it)) }
            }
            return ArionSupportTicketDetail(
                id = json.optInt("id", 0),
                ticketNo = json.optString("ticket_no", ""),
                subject = json.optString("subject", ""),
                description = json.optString("description", "").ifBlank { null },
                status = json.optString("status", "open"),
                priority = json.optString("priority", "normal"),
                createdAt = json.optString("created_at", "").ifBlank { null },
                updatedAt = json.optString("updated_at", "").ifBlank { null },
                closedAt = json.optString("closed_at", "").ifBlank { null },
                messages = list,
            )
        }
    }
}

data class ArionLeaderboardEntry(
    val rank: Int,
    val userId: String,
    val displayName: String,
    val username: String?,
    val avatarUrl: String?,
    val points: Int,
) {
    internal companion object {
        fun fromJson(json: JSONObject): ArionLeaderboardEntry = ArionLeaderboardEntry(
            rank = json.optInt("rank", 0),
            userId = json.optString("user_id", ""),
            displayName = json.optString("display_name", ""),
            username = json.optString("username", "").ifBlank { null },
            avatarUrl = json.optString("avatar_url", "").ifBlank { null },
            points = json.optInt("points", 0),
        )
    }
}
