package com.amiraligrr.arion

import com.amiraligrr.arion.branding.ArionBranding
import com.amiraligrr.arion.internal.ArionBackoff
import com.amiraligrr.arion.internal.ArionConfigResolver
import com.amiraligrr.arion.internal.ArionErrorParser
import com.amiraligrr.arion.internal.ArionOAuthConfig
import com.amiraligrr.arion.internal.ArionPkce
import com.amiraligrr.arion.internal.ArionTime
import com.amiraligrr.arion.internal.ArionValidators
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ArionCoreTest {

    @Test
    fun eventNamesFollowTheServerContract() {
        assertTrue(ArionValidators.isValidEventName("app_open"))
        assertTrue(ArionValidators.isValidEventName("screen_view"))
        assertTrue(ArionValidators.isValidEventName("custom_event_1"))
        assertFalse(ArionValidators.isValidEventName("Bad Event"))
        assertFalse(ArionValidators.isValidEventName("a"))
        assertFalse(ArionValidators.isValidEventName("UPPERCASE"))
        assertFalse(ArionValidators.isValidEventName("event-with-dash"))
    }

    @Test
    fun placementNamesAreValidated() {
        assertTrue(ArionValidators.isValidPlacement("home_native"))
        assertTrue(ArionValidators.isValidPlacement("rewarded_video"))
        assertFalse(ArionValidators.isValidPlacement("Home Native"))
        assertFalse(ArionValidators.isValidPlacement("x"))
    }

    @Test
    fun propertiesAreConvertedAndLimitedTo8Kb() {
        val json = ArionValidators.toJsonObject(
            mapOf(
                "screen" to "home",
                "count" to 3,
                "enabled" to true,
                "nested" to mapOf("a" to listOf(1, 2, 3)),
                "nothing" to null,
            )
        )
        assertEquals("home", json.getString("screen"))
        assertEquals(3, json.getInt("count"))
        assertTrue(json.getBoolean("enabled"))
        assertEquals(2, json.getJSONObject("nested").getJSONArray("a").getInt(1))
        assertTrue(json.isNull("nothing"))
        assertTrue(ArionValidators.withinPropertyLimit(json))
        val huge = ArionValidators.toJsonObject(mapOf("blob" to "x".repeat(9000)))
        assertFalse(ArionValidators.withinPropertyLimit(huge))
    }

    @Test
    fun backoffGrowsExponentiallyAndIsCapped() {
        assertEquals(4_000L, ArionBackoff.delayMillis(1))
        assertEquals(8_000L, ArionBackoff.delayMillis(2))
        assertEquals(ArionBackoff.MAX_DELAY_MS, ArionBackoff.delayMillis(12))
        assertEquals(ArionBackoff.MAX_DELAY_MS, ArionBackoff.delayMillis(100))
    }

    @Test
    fun configResolverSupportsDirectAndDottedKeys() {
        val json = JSONObject(
            """
            {
              "maintenance_mode": true,
              "refresh_interval_seconds": 900,
              "branding": {"variant": "full", "theme": "auto", "show_on_about": true},
              "feature_flags": {"new_ui": true, "rollout": 25, "nested": {"deep": "value"}},
              "ad_placements": {"home_native": "arion", "rewarded": "tapsell"}
            }
            """.trimIndent()
        )
        assertEquals(true, ArionConfigResolver.resolve(json, "maintenance_mode"))
        assertEquals(900, ArionConfigResolver.resolve(json, "refresh_interval_seconds"))
        assertEquals("full", ArionConfigResolver.resolve(json, "branding.variant"))
        assertEquals(true, ArionConfigResolver.resolve(json, "branding.show_on_about"))
        assertEquals(true, ArionConfigResolver.resolve(json, "feature_flags.new_ui"))
        assertEquals("value", ArionConfigResolver.resolve(json, "feature_flags.nested.deep"))
        assertEquals("arion", ArionConfigResolver.resolve(json, "ad_placements.home_native"))
        assertNull(ArionConfigResolver.resolve(json, "feature_flags.missing"))
        assertNull(ArionConfigResolver.resolve(json, "missing.path.deep"))
        assertNull(ArionConfigResolver.resolve(null, "maintenance_mode"))
    }

    @Test
    fun appModelParsesCatalogPayloadAndResolvesRelativeUrls() {
        val json = JSONObject(
            """
            {
              "app_id": "app_1234567890ab",
              "name": "Lucky Wheel",
              "package_name": "com.amiraligrr.luckywheel",
              "description": "Spin and win",
              "category": "game",
              "icon_url": "/api/v1/apps/app_1234567890ab/icon",
              "current_version": "2.1.0",
              "release_status": "released",
              "myket_url": "https://myket.ir/app/com.amiraligrr.luckywheel",
              "bazaar_url": null,
              "website_url": "https://example.com",
              "is_self": true
            }
            """.trimIndent()
        )
        val app = ArionApp.fromJson(json, "https://arion.example")
        assertEquals("app_1234567890ab", app.appId)
        assertEquals("Lucky Wheel", app.name)
        assertEquals("https://arion.example/api/v1/apps/app_1234567890ab/icon", app.iconUrl)
        assertEquals("https://myket.ir/app/com.amiraligrr.luckywheel", app.primaryUrl())
        assertEquals("https://example.com", app.websiteUrl)
        assertNull(app.bazaarUrl)
        assertTrue(app.isSelf)
        assertEquals("https://cdn.example/x.png", ArionApp.resolveUrl("https://cdn.example/x.png", "https://arion.example"))
        assertNull(ArionApp.resolveUrl("", "https://arion.example"))
    }

    @Test
    fun mandatoryBrandingWordingIsExact() {
        assertEquals("Powered by ARION", ArionBranding.POWERED_BY)
        assertEquals("Powered by ARION", ArionBranding.COMPACT_LINE)
        assertEquals("Powered by ARION", ArionBranding.FULL_ATTRIBUTION)
        assertEquals("Amiraligrr Resource & Intelligence Operations Network", ArionBranding.FULL_NAME)
        assertEquals("ARION (Amiraligrr Resource & Intelligence Operations Network)", ArionBranding.EXPANDED)
    }

    @Test
    fun userRoleAndAdminFlagAreParsedAndSerialized() {
        val profile = ArionUser.fromJson(
            JSONObject(
                """
                {
                  "sub": "pairwise_123",
                  "preferred_username": "amir",
                  "name": "Amir",
                  "role": "admin",
                  "is_admin": true
                }
                """.trimIndent()
            )
        )
        assertTrue(profile.isAdmin)
        assertEquals("admin", profile.role)
        val stored = profile.toJson()
        assertEquals("admin", stored.getString("role"))
        assertTrue(stored.getBoolean("is_admin"))
        val standard = ArionUser.fromJson(JSONObject("""{"sub":"x","role":"user","is_admin":false}"""))
        assertFalse(standard.isAdmin)
        assertEquals("user", standard.role)
        val legacy = ArionUser.fromJson(JSONObject("""{"sub":"x"}"""))
        assertFalse(legacy.isAdmin)
        val linked = legacy.mergedWithLink(JSONObject("""{"role":"admin","is_admin":true}"""))
        assertTrue(linked.isAdmin)
        assertEquals("admin", linked.role)
    }

    @Test
    fun errorEnvelopeParsingExtractsCodeAndMessage() {
        val parsed = ArionErrorParser.parse("""{"error":{"code":"module_disabled","message":"The ads module is disabled"}}""")
        assertEquals("module_disabled", parsed.code)
        assertEquals("The ads module is disabled", parsed.message)
        assertNull(ArionErrorParser.parse("not json").code)
        assertNull(ArionErrorParser.parse(null).message)
    }

    @Test
    fun pkceMatchesRfc7636VectorAndUsesUnpaddedBase64Url() {
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", ArionPkce.codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
        assertEquals("aGVsbG8", ArionPkce.base64Url("hello".toByteArray()))
        assertEquals("Zg", ArionPkce.base64Url("f".toByteArray()))
        assertEquals("Zg", ArionPkce.base64Url(byteArrayOf('f'.code.toByte())))
        assertEquals("AA", ArionPkce.base64Url(byteArrayOf(0)))
        assertEquals("-_8", ArionPkce.base64Url(byteArrayOf(0xFB.toByte(), 0xFF.toByte())))
        val verifier = ArionPkce.newVerifier()
        assertTrue(verifier.length in 43..128)
        assertTrue(verifier.all { it.isLetterOrDigit() || it in "-._~" })
        assertEquals(32, ArionPkce.newState().length)
        assertEquals(32, ArionPkce.newNonce().length)
    }

    @Test
    fun authorizationUrlAndRedirectParsingFollowOAuthContract() {
        val url = ArionPkce.buildAuthorizationUrl(
            baseUrl = "https://arion.example/api/v1",
            clientId = "arion_app_app_123",
            redirectUri = "arion-com.example.app://oauth/callback",
            scope = "openid profile",
            state = "state123",
            nonce = "nonce456",
            codeChallenge = "challenge789",
        )
        assertTrue(url.startsWith("https://arion.example/api/v1/oauth/authorize?"))
        assertTrue(url.contains("response_type=code"))
        assertTrue(url.contains("code_challenge_method=S256"))
        assertTrue(url.contains("code_challenge=challenge789"))
        assertTrue(url.contains("scope=openid%20profile"))
        assertTrue(url.contains("redirect_uri=arion-com.example.app%3A%2F%2Foauth%2Fcallback"))
        val query = ArionPkce.parseQuery(url.substringAfter("?"))
        assertEquals("code", query["response_type"])
        assertEquals("arion_app_app_123", query["client_id"])
        assertEquals("arion-com.example.app://oauth/callback", query["redirect_uri"])
        assertEquals("S256", query["code_challenge_method"])

        val redirect = ArionPkce.parseRedirect(
            "arion-com.example.app://oauth/callback?code=ar_ac_abc&state=state123",
            "arion-com.example.app://oauth/callback",
        )
        assertEquals("ar_ac_abc", redirect?.code)
        assertEquals("state123", redirect?.state)
        assertNull(ArionPkce.parseRedirect("arion-com.evil://oauth/callback?code=x", "arion-com.example.app://oauth/callback"))
        assertNull(ArionPkce.parseRedirect("https://arion.example/api/v1/oauth/authorize?code=x", "arion-com.example.app://oauth/callback"))
        val denied = ArionPkce.parseRedirect(
            "arion-com.example.app://oauth/callback?error=access_denied&error_description=User%20denied&state=state123",
            "arion-com.example.app://oauth/callback",
        )
        assertEquals("access_denied", denied?.error)
        assertEquals("User denied", denied?.errorDescription)
        assertNull(denied?.code)
    }

    @Test
    fun oauthConfigRoundTripsFromConnectPayload() {
        val json = JSONObject(
            """
            {
              "enabled": true,
              "client_id": "arion_app_app_123",
              "redirect_uris": ["arion-com.example.app://oauth/callback"],
              "allowed_scopes": ["openid", "profile", "profile:city", "phone"],
              "issuer": "https://arion.example"
            }
            """.trimIndent()
        )
        val config = ArionOAuthConfig.fromJson(json)
        assertEquals(true, config?.enabled)
        assertEquals("arion_app_app_123", config?.clientId)
        assertEquals(listOf("arion-com.example.app://oauth/callback"), config?.redirectUris)
        assertEquals(listOf("openid", "profile", "profile:city", "phone"), config?.allowedScopes)
        val roundTrip = ArionOAuthConfig.fromJson(config?.toJson())
        assertEquals(config, roundTrip)
        assertNull(ArionOAuthConfig.fromJson(null))
    }

    @Test
    fun identityModelsParseUserInfoAchievementsPointsAndTicket() {
        val user = ArionUser.fromJson(
            JSONObject(
                """
                {
                  "sub": "sub_abc123",
                  "name": "Sara Testi",
                  "given_name": "Sara",
                  "family_name": "Testi",
                  "preferred_username": "sara_test",
                  "picture": "https://arion.example/uploads/a.png",
                  "city": "Shiraz",
                  "phone_number": "+989121234567",
                  "phone_number_verified": true
                }
                """.trimIndent()
            )
        )
        assertEquals("sub_abc123", user.subject)
        assertEquals("Sara Testi", user.displayName)
        assertEquals("sara_test", user.username)
        assertEquals("Shiraz", user.city)
        assertEquals("+989121234567", user.phoneNumber)
        assertTrue(user.phoneVerified)
        val linkedUser = user.mergedWithLink(JSONObject("""{"user_id":"usr_1","avatar_url":"/uploads/b.png"}"""))
        assertEquals("usr_1", linkedUser.userId)
        // The link response uses a relative avatar path; it must not overwrite the absolute OIDC picture.
        assertEquals("https://arion.example/uploads/a.png", linkedUser.pictureUrl)
        assertEquals(
            "https://arion.example/api/v1/users/usr_1/avatar",
            linkedUser.copy(pictureUrl = "/api/v1/users/usr_1/avatar").withAbsolutePictureUrl("https://arion.example").pictureUrl,
        )
        val userWithoutPicture = ArionUser.fromJson(JSONObject("""{"sub":"sub_nopic","name":"No Pic"}"""))
        val linkedNoPic = userWithoutPicture.mergedWithLink(JSONObject("""{"user_id":"usr_2","avatar_url":"/uploads/b.png"}"""))
        assertEquals("/uploads/b.png", linkedNoPic.pictureUrl)
        assertEquals("https://arion.example/uploads/b.png", linkedNoPic.withAbsolutePictureUrl("https://arion.example").pictureUrl)

        val achievement = ArionAchievement.fromJson(
            JSONObject("""{"id":7,"code":"first","name":"First","description":"D","icon":"trophy","points":50,"scope":"application","app_id":"app_1","app_name":"Demo","unlocked":true,"unlocked_at":"2026-12-22 10:00:00","progress":{"current":1,"target":1}}""")
        )
        assertEquals(7, achievement.id)
        assertTrue(achievement.unlocked)
        assertEquals(1, achievement.progressCurrent)
        assertEquals(1, achievement.progressTarget)

        val summary = ArionPointsSummary.fromJson(
            JSONObject("""{"balance":95,"lifetime_earned":95,"history":[{"id":1,"points":5,"reason":"Open reward","source_type":"rule","app_id":"app_1","app_name":"Demo","created_at":"2026-12-22 10:01:00"}]}""")
        )
        assertEquals(95, summary.balance)
        assertEquals(95, summary.lifetimeEarned)
        assertEquals(1, summary.history.size)
        assertEquals("rule", summary.history[0].sourceType)

        val ticket = ArionSupportTicket.fromJson(
            JSONObject("""{"id":3,"ticket_no":"TK-123456","subject":"Help","status":"open","priority":"high","created_at":"2026-12-22 10:02:00","messages":[{"id":1}]}""")
        )
        assertEquals("TK-123456", ticket.ticketNo)
        assertEquals(1, ticket.messagesCount)
    }

    @Test
    fun timestampsAreIsoUtc() {
        val iso = ArionTime.iso(0L)
        assertEquals("1970-01-01T00:00:00.000Z", iso)
    }
}
