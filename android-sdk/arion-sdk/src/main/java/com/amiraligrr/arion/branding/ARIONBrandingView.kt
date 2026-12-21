package com.amiraligrr.arion.branding

import android.content.Context
import android.content.res.Configuration
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.AttributeSet
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.amiraligrr.arion.ARION
import com.amiraligrr.arion.R
import kotlin.math.roundToInt

/**
 * Official, reusable ARION branding component for Android applications.
 *
 * Variants: FULL (logo + full attribution + founding line), COMPACT (compact footer), LOGO (mark only).
 * Themes: AUTO (follows system dark mode), DARK, LIGHT.
 *
 * XML usage:
 * ```xml
 * <com.amiraligrr.arion.branding.ARIONBrandingView
 *     android:layout_width="match_parent"
 *     android:layout_height="wrap_content"
 *     app:arionBrandingVariant="full"
 *     app:arionBrandingTheme="auto" />
 * ```
 *
 * The full attribution headline ("Powered by ARION (Amiraligrr Resource & Infrastructure Operations Network)")
 * and the founding line ("founded by Amiraligrr , for everyone , everywhere") must remain reachable in the
 * host application's About / information screen.
 */
class ARIONBrandingView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0,
) : LinearLayout(context, attrs, defStyleAttr) {

    enum class Variant { FULL, COMPACT, LOGO }
    enum class Theme { AUTO, DARK, LIGHT }

    var variant: Variant = Variant.FULL
        set(value) {
            if (field != value) {
                field = value
                rebuild()
            }
        }

    var brandingTheme: Theme = Theme.AUTO
        set(value) {
            if (field != value) {
                field = value
                rebuild()
            }
        }

    init {
        orientation = VERTICAL
        if (attrs != null) {
            val ta = context.obtainStyledAttributes(attrs, R.styleable.ARIONBrandingView)
            try {
                variant = when (ta.getInt(R.styleable.ARIONBrandingView_arionBrandingVariant, 0)) {
                    1 -> Variant.COMPACT
                    2 -> Variant.LOGO
                    else -> Variant.FULL
                }
                brandingTheme = when (ta.getInt(R.styleable.ARIONBrandingView_arionBrandingTheme, 0)) {
                    1 -> Theme.DARK
                    2 -> Theme.LIGHT
                    else -> Theme.AUTO
                }
            } finally {
                ta.recycle()
            }
        }
        rebuild()
    }

    /** Apply defaults configured in Remote Config (`branding.variant` and `branding.theme`) when available. */
    fun applyRemoteConfig() {
        if (!ARION.isInitialized()) return
        runCatching {
            when (ARION.config.getString("branding.variant", "").lowercase()) {
                "full" -> variant = Variant.FULL
                "compact" -> variant = Variant.COMPACT
                "logo" -> variant = Variant.LOGO
            }
            when (ARION.config.getString("branding.theme", "").lowercase()) {
                "dark" -> brandingTheme = Theme.DARK
                "light" -> brandingTheme = Theme.LIGHT
                "auto" -> brandingTheme = Theme.AUTO
            }
        }
    }

    private fun isDark(): Boolean = when (brandingTheme) {
        Theme.DARK -> true
        Theme.LIGHT -> false
        Theme.AUTO -> (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).roundToInt()

    private fun textView(sizeSp: Float, color: Int, bold: Boolean = false, italic: Boolean = false): TextView {
        return TextView(context).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
            setTextColor(color)
            typeface = Typeface.create(Typeface.DEFAULT, when {
                bold && italic -> Typeface.BOLD_ITALIC
                bold -> Typeface.BOLD
                italic -> Typeface.ITALIC
                else -> Typeface.NORMAL
            })
            setLineSpacing(0f, 1.18f)
        }
    }

    private fun logoView(sizeDp: Int): ImageView {
        return ImageView(context).apply {
            setImageResource(R.drawable.arion_mark)
            contentDescription = context.getString(R.string.arion_logo_desc)
            layoutParams = LayoutParams(dp(sizeDp), dp(sizeDp))
            adjustViewBounds = true
        }
    }

    private fun roundedBackground(fill: Int, stroke: Int): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(16).toFloat()
            setColor(fill)
            setStroke(dp(1), stroke)
        }
    }

    private fun rebuild() {
        removeAllViews()
        val dark = isDark()
        val fg = if (dark) 0xFFEEF0FF.toInt() else 0xFF15182F.toInt()
        val muted = if (dark) 0xFFA6AEE0.toInt() else 0xFF4E5678.toInt()
        val faint = if (dark) 0xFF8A92BD.toInt() else 0xFF6B7398.toInt()
        val accent = if (dark) 0xFFC4B5FD.toInt() else 0xFF6D28D9.toInt()
        val panelFill = if (dark) 0xCC111735.toInt() else 0xFFFFFFFF.toInt()
        val panelStroke = if (dark) 0x338B5CF6 else 0x337C3AED
        contentDescription = ArionBranding.FULL_ATTRIBUTION

        when (variant) {
            Variant.LOGO -> {
                addView(logoView(44))
            }

            Variant.COMPACT -> {
                val row = LinearLayout(context).apply {
                    orientation = HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    layoutParams = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT)
                }
                row.addView(logoView(22))
                val col = LinearLayout(context).apply {
                    orientation = VERTICAL
                    setPadding(dp(8), 0, 0, 0)
                }
                val line1 = textView(11f, fg, bold = true).apply {
                    text = ArionBranding.COMPACT_LINE
                    contentDescription = ArionBranding.COMPACT_LINE
                }
                val line2 = textView(10f, faint, italic = true).apply {
                    text = ArionBranding.FOUNDING_LINE
                    setPadding(0, dp(2), 0, 0)
                }
                col.addView(line1)
                col.addView(line2)
                row.addView(col)
                addView(row)
            }

            Variant.FULL -> {
                val container = LinearLayout(context).apply {
                    orientation = HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    setPadding(dp(14), dp(12), dp(14), dp(12))
                    background = roundedBackground(panelFill, panelStroke)
                    layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)
                }
                container.addView(logoView(42))
                val col = LinearLayout(context).apply {
                    orientation = VERTICAL
                    setPadding(dp(12), 0, 0, 0)
                    layoutParams = LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f)
                }
                val poweredBy = textView(11f, accent, bold = true).apply {
                    text = ArionBranding.POWERED_BY
                    letterSpacing = 0.08f
                }
                val wordmark = textView(20f, fg, bold = true).apply {
                    text = "ARION"
                    letterSpacing = 0.12f
                    setPadding(0, dp(1), 0, dp(2))
                }
                val network = textView(12f, muted).apply {
                    text = ArionBranding.NETWORK_NAME
                }
                val founding = textView(11f, faint, italic = true).apply {
                    text = ArionBranding.FOUNDING_LINE
                    setPadding(0, dp(6), 0, 0)
                }
                col.addView(poweredBy)
                col.addView(wordmark)
                col.addView(network)
                col.addView(founding)
                container.addView(col)
                addView(container)
            }
        }
    }
}
