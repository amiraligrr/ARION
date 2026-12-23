# ARION Branding System

Official visual identity for **ARION — Amiraligrr Resource & Intelligence Operations Network**.

## Mandatory attribution

Every Android application connected to ARION must include the following exact text. Never translate, shorten, rewrite or replace it.

```text
Powered by ARION
ARION (Amiraligrr Resource & Intelligence Operations Network)
```

Availability:

- Full branding component (`ARIONBrandingView` variant `FULL`): logo + `Powered by ARION` + ARION wordmark + `Amiraligrr Resource & Intelligence Operations Network` expansion. Use on About / Settings / App information screens.
- Compact branding component (`COMPACT`): compact `Powered by ARION` + full expansion attribution. Suitable for footers.
- Logo-only component (`LOGO`): ARION mark only. Pair it with `Powered by ARION` in the About screen.
- Dark and light variants (`app:arionBrandingTheme="dark|light|auto"`).
- Optional compact footer on a main screen is opt-in per application via Remote Config (`branding.show_compact_footer`).
- The attribution must always remain reachable in the application's About / information section (`branding.show_on_about`).

## Visual language

| Token | Value | Usage |
| --- | --- | --- |
| Deep navy | `#060917` / `#0a0f24` | App background gradients |
| Near-black | `#050817` | Code surfaces, depth |
| Panel navy | `#101632` | Cards, sidebar |
| Violet | `#8b5cf6` | Primary brand accent |
| Electric purple | `#a855f7` | Gradient highlight |
| Indigo | `#6366f1` | Secondary accent |
| Soft blue | `#38bdf8` | Highlights, info states |
| Success | `#34d399` | Operational states |
| Warning | `#fbbf24` | Warnings |
| Danger | `#f87171` | Errors |

- Typography: Inter (Latin) and Vazirmatn (Persian), with tabular numerals for metrics.
- Style: premium enterprise infrastructure control center — deep navy glass surfaces, subtle violet glows, rounded cards, controlled gradients, Lucide icons.
- Avoid heavy glass effects, excessive glow, noisy borders and decorative clutter.

## Brand assets

| File | Purpose |
| --- | --- |
| `source/arion-logo.png` | Official ARION orbit logo (reference) |
| `source/arion-banner.png` | Official "Powered by ARION" banner (reference) |
| `source/dashboard-reference.png` | Dashboard design reference |
| `exports/arion-logo-512.png`, `arion-logo-256.png`, `arion-logo-128.png` | Web / Android logo exports |
| `exports/arion-banner-1600.png` | Web banner export |
| `frontend/public/brand/` | Dashboard static assets |
| `android-sdk/arion-sdk/src/main/res/drawable-nodpi/arion_logo.png` | SDK logo asset |
| `android-sdk/arion-sdk/src/main/res/drawable/arion_mark.xml` | Vector mark used by branding components |

## Product identity

- Product name: **ARION**
- Expanded acronym: **Amiraligrr Resource & Intelligence Operations Network**
- Attribution: **Powered by ARION**
- Creator / owner: **Amiraligrr** — https://github.com/amiraligrr

ARION is a private infrastructure platform owned and operated exclusively by Amiraligrr. All registered applications belong to the same owner.
