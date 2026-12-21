package com.amiraligrr.arion.sample

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.amiraligrr.arion.ARION
import com.amiraligrr.arion.ARIONIdentity
import com.amiraligrr.arion.ArionAd
import com.amiraligrr.arion.ArionCallback
import com.amiraligrr.arion.ArionException
import com.amiraligrr.arion.ArionUser
import com.amiraligrr.arion.branding.ARIONBrandingView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Minimal sample activity demonstrating every ARION module.
 * Replace `arion.sampleApiKey` in gradle.properties (or pass -Parion.sampleApiKey=...) with a real public client key.
 */
class MainActivity : Activity() {
    private lateinit var statusView: TextView
    private lateinit var logView: TextView
    private lateinit var brandingFull: ARIONBrandingView
    private val logLines = ArrayDeque<String>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ARIONIdentity.handleRedirect(intent)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(Color.parseColor("#060917"))
        }

        root.addView(title("ARION Sample App"))
        root.addView(body("Powered by ARION (Amiraligrr Resource & Infrastructure Operations Network)").apply {
            setTextColor(Color.parseColor("#C4B5FD"))
            setPadding(0, dp(4), 0, dp(14))
        })

        statusView = body("").apply { setTextColor(Color.parseColor("#A6AEE0")) }
        root.addView(statusView)

        root.addView(sectionLabel("Analytics & identity"))
        root.addView(button("Track screen_view (home)") { ARION.screen("home", mapOf("source" to "sample")) })
        root.addView(button("Track custom event (button_click)") { ARION.track("button_click", mapOf("button" to "sample_action")) })
        root.addView(button("Identify user-12345") { ARION.identify("user-12345") })
        root.addView(button("Report handled exception") { ARION.reportError(IllegalStateException("Sample handled exception"), mapOf("screen" to "sample")) })
        root.addView(button("Flush queued events") { ARION.flush(); appendLog("flush() requested") })

        root.addView(sectionLabel("Login with ARION"))
        root.addView(button("Sign in with ARION") {
            ARIONIdentity.login(this, object : ArionCallback<ArionUser>() {
                override fun onSuccess(user: ArionUser) {
                    appendLog("signed in: ${user.displayName ?: user.username ?: user.subject} (subject=${user.subject.take(14)}…)")
                }

                override fun onError(error: ArionException) {
                    appendLog("login error: ${error.code ?: "error"} — ${error.message}")
                }
            })
        })
        root.addView(button("Show signed-in user") {
            val user = ARIONIdentity.currentUser()
            if (ARIONIdentity.isSignedIn() && user != null) {
                appendLog("user=${user.displayName ?: user.username ?: "—"} userId=${user.userId ?: "—"} phoneVerified=${user.phoneVerified}")
            } else {
                appendLog("not signed in with ARION")
            }
        })
        root.addView(button("Load achievements") {
            ARIONIdentity.getAchievements { result ->
                result.onSuccess { list ->
                    val unlocked = list.count { it.unlocked }
                    appendLog("achievements: $unlocked/${list.size} unlocked — ${list.take(3).joinToString(", ") { it.name }}")
                }.onFailure { appendLog("achievements failed: ${it.message}") }
            }
        })
        root.addView(button("Load points") {
            ARIONIdentity.getPoints { result ->
                result.onSuccess { points -> appendLog("points balance=${points.balance} earned=${points.lifetimeEarned}") }
                    .onFailure { appendLog("points failed: ${it.message}") }
            }
        })
        root.addView(button("Submit sample support ticket") {
            ARIONIdentity.submitSupportTicket("Sample app ticket", "Submitted from the ARION Sample app.", "normal") { result ->
                result.onSuccess { ticket -> appendLog("ticket ${ticket.ticketNo} (${ticket.status}) created id=${ticket.id}") }
                    .onFailure { appendLog("ticket failed: ${it.message}") }
            }
        })
        root.addView(button("Sign out of ARION") {
            ARIONIdentity.logout { result ->
                appendLog(if (result.isSuccess) "signed out + installation unlinked" else "logout failed: ${result.exceptionOrNull()?.message}")
            }
        })

        root.addView(sectionLabel("Dynamic records"))
        root.addView(button("Record wheel_spin") {
            ARION.record(
                "wheel_spin",
                mapOf(
                    "user_id" to "user-12345",
                    "wheel_id" to 7,
                    "reward" to "gem",
                    "reward_value" to 12.5,
                    "is_bonus" to true,
                ),
            ) { result ->
                appendLog(result.fold({ "record accepted id=$it" }, { "record failed: ${it.message}" }))
            }
        })

        root.addView(sectionLabel("Remote config"))
        root.addView(button("Refresh remote config") {
            ARION.config.refresh { result ->
                appendLog(if (result.isSuccess) "config refreshed: maintenance=${ARION.config.getBool("maintenance_mode", false)}" else "config refresh failed: ${result.exceptionOrNull()?.message}")
            }
        })
        root.addView(button("Read cached config") {
            appendLog(
                "maintenance_mode=${ARION.config.getBool("maintenance_mode", false)}, " +
                    "refresh=${ARION.config.getInt("refresh_interval_seconds", 900)}s, " +
                    "branding.variant=${ARION.config.getString("branding.variant", "full")}, " +
                    "home_native=${ARION.config.getString("ad_placements.home_native", "tapsell")}"
            )
        })

        root.addView(sectionLabel("Our Apps & internal ads"))
        root.addView(button("Load Our Apps catalog") {
            ARION.apps.getAll { result ->
                result.onSuccess { apps ->
                    val names = apps.joinToString(", ") { "${it.name} v${it.currentVersion ?: "?"}" }
                    appendLog("catalog (${apps.size}): $names")
                }.onFailure { appendLog("catalog failed: ${it.message}") }
            }
        })
        root.addView(button("Load internal ad (home_native)") {
            ARION.ads.load("home_native") { result ->
                result.onSuccess { ads ->
                    if (ads.isEmpty()) {
                        appendLog("ads: no eligible campaign — continue normally")
                    } else {
                        ads.firstOrNull()?.let { showAd(it) }
                    }
                }.onFailure { appendLog("ads unavailable: ${it.message} — continue normally") }
            }
        })

        root.addView(sectionLabel("Log"))
        logView = body("—").apply {
            setTextColor(Color.parseColor("#8A92BD"))
            typeface = Typeface.MONOSPACE
            setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 11f)
            setPadding(dp(12), dp(10), dp(12), dp(10))
            setBackgroundColor(Color.parseColor("#101632"))
        }
        root.addView(logView)

        root.addView(sectionLabel("Branding components"))
        brandingFull = ARIONBrandingView(this).apply {
            variant = ARIONBrandingView.Variant.FULL
            brandingTheme = ARIONBrandingView.Theme.DARK
            applyRemoteConfig()
        }
        root.addView(brandingFull)
        root.addView(ARIONBrandingView(this).apply {
            variant = ARIONBrandingView.Variant.COMPACT
            brandingTheme = ARIONBrandingView.Theme.DARK
            setPadding(0, dp(14), 0, 0)
        })
        root.addView(ARIONBrandingView(this).apply {
            variant = ARIONBrandingView.Variant.LOGO
            brandingTheme = ARIONBrandingView.Theme.DARK
            setPadding(0, dp(14), 0, 0)
        })

        val scroll = ScrollView(this).apply { addView(root) }
        setContentView(scroll)
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (!ARIONIdentity.handleRedirect(intent)) {
            appendLog("unhandled intent: ${intent.data ?: intent.action}")
        }
    }

    private fun refreshStatus() {
        statusView.text = buildString {
            append("initialized=${ARION.isInitialized()} · connected=${ARION.isConnected()}\n")
            append("installation=${ARION.installationId()}\n")
            append("session=${ARION.sessionId() ?: "—"}\n")
            append("baseUrl=${BuildConfig.ARION_BASE_URL}\n")
            append("modules=${ARION.modules().filterValues { it }.keys.joinToString(",")}\n")
            val current = ARIONIdentity.currentUser()
            append("identity=${if (ARIONIdentity.isSignedIn() && current != null) (current.displayName ?: current.username ?: current.subject) else "signed out"}")
        }
    }

    private fun showAd(ad: ArionAd) {
        appendLog("ad loaded: ${ad.title} (campaign ${ad.campaignId})")
        ad.recordImpression { result -> appendLog(if (result.isSuccess) "impression recorded" else "impression failed: ${result.exceptionOrNull()?.message}") }
        val dialog = android.app.AlertDialog.Builder(this)
            .setTitle(ad.title)
            .setMessage(ad.description ?: ad.openUrl() ?: "ARION internal ad")
            .setPositiveButton("Open") { _, _ ->
                ad.recordClick { result -> appendLog(if (result.isSuccess) "click recorded" else "click failed: ${result.exceptionOrNull()?.message}") }
                ad.openUrl()?.let { url -> runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } }
            }
            .setNegativeButton("Close", null)
            .create()
        dialog.show()
        brandingFull.applyRemoteConfig()
    }

    private fun appendLog(line: String) {
        val time = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
        logLines.addFirst("[$time] $line")
        while (logLines.size > 12) logLines.removeLast()
        logView.text = logLines.joinToString("\n")
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun title(text: String) = TextView(this).apply {
        this.text = text
        setTextColor(Color.WHITE)
        setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 22f)
        typeface = Typeface.DEFAULT_BOLD
    }

    private fun body(text: String) = TextView(this).apply {
        this.text = text
        setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 13f)
        setLineSpacing(0f, 1.25f)
    }

    private fun sectionLabel(text: String) = TextView(this).apply {
        this.text = text.uppercase(Locale.US)
        setTextColor(Color.parseColor("#8A92BD"))
        setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 10f)
        typeface = Typeface.DEFAULT_BOLD
        setPadding(0, dp(18), 0, dp(6))
    }

    private fun button(label: String, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        setOnClickListener { onClick() }
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(6)
        }
    }
}

@Suppress("unused")
private fun View.unused() = Unit
