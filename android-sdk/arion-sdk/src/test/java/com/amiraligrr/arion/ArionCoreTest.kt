package com.amiraligrr.arion

import com.amiraligrr.arion.branding.ArionBranding
import com.amiraligrr.arion.internal.ArionBackoff
import com.amiraligrr.arion.internal.ArionConfigResolver
import com.amiraligrr.arion.internal.ArionErrorParser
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
        assertEquals("(Amiraligrr Resource & Infrastructure Operations Network)", ArionBranding.NETWORK_NAME)
        assertEquals("founded by Amiraligrr , for everyone , everywhere", ArionBranding.FOUNDING_LINE)
        assertEquals("Powered by ARION (Amiraligrr Resource & Infrastructure Operations Network)", ArionBranding.COMPACT_LINE)
        assertEquals(
            "Powered by ARION\n(Amiraligrr Resource & Infrastructure Operations Network)\n\nfounded by Amiraligrr , for everyone , everywhere",
            ArionBranding.FULL_ATTRIBUTION,
        )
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
    fun timestampsAreIsoUtc() {
        val iso = ArionTime.iso(0L)
        assertEquals("1970-01-01T00:00:00.000Z", iso)
    }
}
