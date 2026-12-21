# Getting Started

ARION is a private, single-owner infrastructure platform. This guide brings a complete instance online and connects the first Android application.

## 1. Run locally with Docker

Prerequisites: Docker + Docker Compose, Node.js 20+ (dashboard), optionally JDK 17 + Android SDK.

```bash
cp .env.example .env
# Edit .env:
#   ARION_APP_KEY      -> openssl rand -hex 32
#   ARION_CRON_KEY     -> openssl rand -hex 24
#   DB_PASSWORD / DB_ROOT_PASSWORD
#   ARION_OWNER_USERNAME / ARION_OWNER_PASSWORD (choose your own strong credentials)
docker compose up -d --build db backend worker
```

The backend entrypoint waits for MariaDB, runs all SQL migrations and creates the owner account if none exists. Local defaults (from `.env`):

- API: `http://localhost:4310/api/v1` (health: `/api/v1/health`)
- MySQL/MariaDB: `localhost:4311`

Run the dashboard in development:

```bash
cd frontend
npm install
npm run dev   # http://localhost:4300, proxies /api and /uploads to the backend
```

Or build the static export used in production:

```bash
npm run build:static   # writes frontend/out
```

## 2. Sign in as the owner

Open the dashboard, sign in with the owner username/password configured in `.env`. ARION supports exactly one owner account and has no public registration.

- The session is stored in an HttpOnly `arion_session` cookie.
- State-changing requests require the `X-CSRF-Token` header; the dashboard handles this automatically.

## 3. Register the first application

1. Open **Applications → Register application**.
2. Fill identity (name, package name, category, icon, version), optional store links, and choose modules.
3. ARION provisions:
   - a unique App ID (`app_…`),
   - a public client key (`arion_pk_…`),
   - all module rows (enabled by default),
   - default Remote Config (maintenance mode, branding, feature flags, ad placement routing, refresh interval…),
   - default catalog metadata.
4. Copy the public client key and open the application → **Integration** or **API & SDK → Generate AI integration instructions**.

The public client key is safe inside an APK. It can only access `/api/v1/sdk/*` endpoints for its own application. Admin credentials must never leave the server.

## 4. Connect the Android app

```kotlin
ARION.initialize(
    context = this,
    apiKey = "arion_pk_…",
    config = ARIONConfig(baseUrl = "https://<your-arion-host>/api/v1"),
)
```

First launch calls `POST /api/v1/sdk/connect`. The application detail page shows **Connected**, the SDK version, and which enabled modules the SDK reported. The SDK then sends queued events, pulls Remote Config, and exposes Our Apps and internal ads.

## 5. Verify the pipeline

1. Track an event: `ARION.track("screen_view", mapOf("screen" to "home"))`.
2. Dashboard → **Analytics** shows it in Events log and metrics.
3. **Users & Sessions** shows the anonymous installation; call `ARION.identify("user-123")` to link an app-scoped user id.
4. Create a schema in **Dynamic Data → Schemas** (e.g. `wheel_spin`) and submit via `ARION.record("wheel_spin", mapOf(...))`; inspect it in **Record Explorer**.
5. Create a campaign in **Internal Ads** targeting the app and placement `home_native`; call `ARION.ads.load("home_native")`.

## 6. Provision more apps

Repeat registration for every Android application. All apps share the same ARION backend, database and SDK while remaining logically isolated by `application_id` at every layer.

## Where to go next

- [`android-sdk-setup.md`](android-sdk-setup.md) — SDK details, offline queue, Java interop
- [`AI_IMPLEMENTATION.md`](AI_IMPLEMENTATION.md) — instructions for AI coding agents
- [`deployment.md`](deployment.md) — shared hosting (PHP + SQL) deployment
- [`security-guidelines.md`](security-guidelines.md) — security model
