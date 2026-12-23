# Branding

## Mandatory attribution

Every Android application connected to ARION must include the following exact wording. **Do not translate, shorten or rewrite it.**

```text
Powered by ARION
ARION (Amiraligrr Resource & Intelligence Operations Network)
```

The expanded acronym **`ARION (Amiraligrr Resource & Intelligence Operations Network)`** must be displayed alongside the attribution (full branding view, intro, footer/About).

- It must always remain reachable in the application's **About / information / Settings** screen.
- A compact footer on the main screen is optional and controlled per application.
- ARION branding must be visually elegant and subtle — never force a large branding banner on every screen.
- No other attribution lines or creator/founder taglines are displayed in connected apps.

## Visual identity

- Deep navy `#060917` / `#0a0f24`, near-black `#050817`, panel navy `#101632`.
- Violet `#8b5cf6`, electric purple `#a855f7`, indigo `#6366f1`, soft blue sky `#38bdf8`.
- Success `#34d399`, warning `#fbbf24`, danger `#f87171`.
- Typography: Inter (Latin), Vazirmatn (Persian); rounded surfaces, subtle violet glows, controlled gradients, Lucide-style line icons.
- Official assets: `branding/source/` (logo, banner, dashboard reference), `branding/exports/` (resized PNGs), `branding/BRANDING.md`.

## Android component — `ARIONBrandingView`

Package: `com.amiraligrr.arion.branding.ARIONBrandingView` (in `arion-sdk`).

| Variant | Content | Use |
| --- | --- | --- |
| `full` (`Variant.FULL`) | Logo mark + “Powered by ARION” + ARION wordmark + full acronym expansion | About / information / Settings screen (required, always reachable) |
| `compact` (`Variant.COMPACT`) | Small logo + “Powered by ARION” + full acronym expansion | Optional footer on main screen |
| `logo` (`Variant.LOGO`) | Logo mark only | Compact placements; pair with attribution in About |

| Theme | Behavior |
| --- | --- |
| `auto` (`Theme.AUTO`) | Follows system night mode (`UI_MODE_NIGHT_MASK`). |
| `dark` (`Theme.DARK`) | Dark palette (light text on navy-tinted rounded panel). |
| `light` (`Theme.LIGHT`) | Light palette (dark text on white rounded panel). |

### XML usage

```xml
<com.amiraligrr.arion.branding.ARIONBrandingView
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    app:arionBrandingVariant="full"
    app:arionBrandingTheme="auto" />
```

Attributes: `arionBrandingVariant` = `full | compact | logo`; `arionBrandingTheme` = `auto | dark | light`.

### Programmatic usage

```kotlin
val branding = ARIONBrandingView(this).apply {
    variant = ARIONBrandingView.Variant.FULL
    brandingTheme = ARIONBrandingView.Theme.AUTO
    applyRemoteConfig() // applies branding.variant / branding.theme from cached Remote Config when available
}
aboutContainer.addView(branding)
```

Public properties/methods: `variant`, `brandingTheme`, `applyRemoteConfig()` (also works via `ARIONBrandingView(context)` constructor and `findViewById`).

### Exact text constants

`ArionBranding` exposes compile-time constants used by the view (and asserted by SDK unit tests):

```kotlin
ArionBranding.POWERED_BY       // "Powered by ARION"
ArionBranding.COMPACT_LINE     // "Powered by ARION"
ArionBranding.FULL_ATTRIBUTION // "Powered by ARION"
ArionBranding.FULL_NAME        // "Amiraligrr Resource & Intelligence Operations Network"
ArionBranding.EXPANDED         // "ARION (Amiraligrr Resource & Intelligence Operations Network)"
```

The same string is defined in `res/values/strings.xml` (`arion_powered_by`).

## Remote Config `branding` key

```json
{
  "variant": "full",
  "show_on_about": true,
  "show_compact_footer": false,
  "theme": "auto"
}
```

- `variant`: `full | compact | logo | none`. `none` hides ARION-branded components but does not remove the owner's obligation to show the attribution in About.
- `show_on_about`: expected to remain `true`; the attribution must stay reachable.
- `show_compact_footer`: if true the host app may include the compact footer on its main screen.
- `theme`: `auto | dark | light`.

Defaults for new applications come from **Settings → Branding**. The Android SDK caching rules in [`remote-config.md`](remote-config.md) apply.

## Repository & dashboard branding

- Dashboard sidebar shows the ARION logo/wordmark and a creator card with `Powered by ARION`; the login screen includes the official banner; footer contains `Powered by ARION`.
- Project tagline: **Powered by ARION**.
- GitHub: https://github.com/amiraligrr

## Checklist for host applications

- [ ] `Powered by ARION` and `ARION (Amiraligrr Resource & Intelligence Operations Network)` visible on the app loading intro.
- [ ] Full `ARIONBrandingView` on About / Settings screen with exact wording and expansion.
- [ ] Theme variant suits the screen (auto is recommended).
- [ ] Optional compact footer only if `branding.show_compact_footer` is true.
- [ ] Attribution text not translated, abbreviated, capitalized differently, or split with altered punctuation/spacing.
- [ ] Branding uses logo mark asset, violet accent palette and clean spacing.
