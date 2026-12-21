# Internal Ads

ARION's Internal Ads is a **private** cross-promotion network for promoting the owner's own applications and products inside each other. It is not a public advertising marketplace and it is **separate from Tapsell**.

## Tapsell separation (mandatory)

| Concern | Owner |
| --- | --- |
| Tapsell banner | Tapsell SDK |
| Tapsell rewarded video | Tapsell SDK |
| Tapsell reward verification | Official Tapsell mechanisms |
| Internal cross-promotion (ARION campaigns) | ARION |
| Our Apps catalog | ARION |

- Placement routing lives in Remote Config key `ad_placements`, a JSON object mapping placement keys to providers: `tapsell`, `arion` or `none`. Default: `home_banner → tapsell`, `home_native → arion`, `rewarded → tapsell`, `interstitial → tapsell`.
- Placements routed to `tapsell` must be requested only from the Tapsell SDK. **ARION never fakes a rewarded video or reward confirmation** and does not provide any reward-callback API.
- ARION's `/sdk/ads` only returns active ARION campaigns whose placements match the requested placement key. The owner configures routing in Remote Config; the dashboard **Internal Ads** page displays the routing table per app.

## Campaign model

| Field | Rules |
| --- | --- |
| `name` | Internal campaign name (2–120). |
| `title`, `description` | Display copy (title ≤ 160, description ≤ 2000). |
| `image` | Optional base64 PNG/JPEG/WebP data URL ≤ 512 KB (stored under `/uploads/ads/`). |
| `destination_type` | `app` (one of the owner's applications) or `url` (http/https ≤ 500 chars). |
| `destination_app_id` | Required for `app`; the client response includes destination app info and primary store URL. |
| `source_app_ids` | Non-empty list of application ids (numeric ids in API; resolved from dashboard) that may display the campaign. |
| `placements[]` | 1–10 unique placement keys (`^[a-z][a-z0-9_]{1,63}$`), each with optional `daily_cap` (per user, 1–1000) and `session_cap` (per session, 1–1000). |
| `starts_at`, `ends_at` | Optional UTC datetimes; end must be after start. |
| `priority` | 0–1000 (higher first, then newest id). |
| `active` | Pause/activate switch. |
| `impression_limit` | Optional total impression cap for the campaign. |

Effective status shown in the dashboard: `active`, `paused`, `scheduled` (before start), `ended` (after end), `exhausted` (total impression limit reached).

## Eligibility for a client request

`GET /api/v1/sdk/ads?placement=<key>&installation_id=<uid>&session_id=<uid>&limit=<1..5>` (module `ads` required, `ads_enabled` config must not be false):

1. Campaign `active = 1` and within start/end window.
2. Campaign targets the authenticated application (`campaign_sources`) and has the requested placement (`campaign_placements`).
3. Total impressions < `impression_limit` when set.
4. Per-user daily cap: impressions for `(campaign, placement, installation_id)` since UTC midnight < `daily_cap_per_user`.
5. Per-session cap: impressions for `(campaign, placement, session_id)` < `session_cap_per_user`.
6. Ordered by `priority DESC, id DESC`, limited to `limit` (default 3).

If no campaign qualifies the response is `{"campaigns": []}`. If ARION ads are unavailable/disabled, the SDK callback receives an error or empty list and the host app **must continue normally** without blocking any feature or reward.

### Client campaign payload

```json
{
  "campaign_id": 12,
  "placement": "home_native",
  "title": "Try Lucky Wheel",
  "description": "Spin and win!",
  "image_url": "/uploads/ads/campaign_ab12cd34ef56.png",
  "priority": 10,
  "destination": {
    "type": "app",
    "url": null,
    "primary_url": "https://myket.ir/app/com.amiraligrr.luckywheel",
    "app": { "app_id": "app_…", "name": "Lucky Wheel", "package_name": "…", "icon_url": "…", "current_version": "2.1.0", "myket_url": "…", "bazaar_url": "…", "website_url": null, "release_status": "released" }
  }
}
```

## Tracking

- `POST /api/v1/sdk/ads/impression` — `{campaign_id, placement, impression_id, installation_id?, session_id?}`. `impression_id` is a client UUID; unique per `(application_id, impression_uid)` → duplicate requests return `{id, duplicate: true}`. The campaign must target the authenticated app and placement.
- `POST /api/v1/sdk/ads/click` — `{campaign_id, placement, click_id, impression_id?, installation_id?}`. Idempotent via `(application_id, click_uid)`. When `impression_id` matches a recorded impression, the impression is marked clicked and `click_count` increments.
- SDK: `ad.recordImpression()` and `ad.recordClick()` reuse the same generated UUIDs for safe retries.

## Admin API

- `GET /api/v1/ads/campaigns?app_id=&status=` — list with sources, placements, destination, live stats (`impressions`, `clicks`, `ctr`, `reach`) and effective status.
- `POST /api/v1/ads/campaigns` — create (validation errors as `422`).
- `GET /api/v1/ads/campaigns/{id}?from=&to=` — detail + daily series + placement stats.
- `PATCH /api/v1/ads/campaigns/{id}` — partial update of fields, destination, sources, placements, image.
- `POST /api/v1/ads/campaigns/{id}/toggle` — `{active: true|false}`.
- `DELETE /api/v1/ads/campaigns/{id}` — deletes campaign, targeting, placements, impressions and clicks (cascades).
- `GET /api/v1/ads/performance?from=&to=&app_id=` (default 7 days) — totals (impressions, clicks, CTR, reach, active/total campaigns), daily series, placement breakdown, campaign table.
- `GET /api/v1/ads/placements` — per-app placement routing + Tapsell separation note.

All owner endpoints require the owner session (+ CSRF on writes) and are audited (`campaign.created/updated/activated/paused/deleted`).

## Dashboard

**Internal Ads** shows performance stat cards, a 14-day impressions/clicks chart, placement breakdown, the Tapsell/ARION routing panel, and campaign cards with image/title/status, destination, sources, placement caps, progress towards impression limit, stats and actions (performance modal with series + placement stats, edit modal, pause/activate, delete with confirmation).
