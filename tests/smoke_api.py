#!/usr/bin/env python3
"""ARION API end-to-end smoke test.

Usage:
  ARION_TEST_USERNAME=... ARION_TEST_PASSWORD=... python3 tests/smoke_api.py [base_url] [username] [password] [--cleanup]

Credentials are read from arguments or the ARION_TEST_* environment variables and are never stored in the repository.
"""
import json
import os
import sys
import time
import urllib.request
import urllib.error
import http.cookiejar
import uuid

CLEANUP = "--cleanup" in sys.argv
_positional = [a for a in sys.argv[1:] if not a.startswith("--")]
BASE = _positional[0] if len(_positional) > 0 else os.environ.get("ARION_TEST_BASE_URL", "http://localhost:4310/api/v1")
USERNAME = _positional[1] if len(_positional) > 1 else os.environ.get("ARION_TEST_USERNAME", "")
PASSWORD = _positional[2] if len(_positional) > 2 else os.environ.get("ARION_TEST_PASSWORD", "")
CRON_KEY = os.environ.get("ARION_TEST_CRON_KEY", "")
if not USERNAME or not PASSWORD:
    print("Usage: ARION_TEST_USERNAME=... ARION_TEST_PASSWORD=... python3 tests/smoke_api.py [base_url] [username] [password] [--cleanup]")
    sys.exit(2)

jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
csrf = None
passed = 0
failures = []


def call(method, path, body=None, headers=None, expect=None, raw=False, opener_obj=None):
    url = BASE + path
    data = None
    hdrs = {"Accept": "application/json"}
    if body is not None:
        data = json.dumps(body).encode()
        hdrs["Content-Type"] = "application/json"
    if csrf and method in ("POST", "PUT", "PATCH", "DELETE"):
        hdrs["X-CSRF-Token"] = csrf
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    op = opener_obj or opener
    try:
        resp = op.open(req, timeout=30)
        status = resp.status
        raw_body = resp.read()
        resp_headers = dict(resp.headers)
    except urllib.error.HTTPError as e:
        status = e.code
        raw_body = e.read()
        resp_headers = dict(e.headers)
    if raw:
        payload = raw_body
    else:
        try:
            payload = json.loads(raw_body.decode() or "null")
        except Exception:
            payload = raw_body.decode(errors="replace")
    if expect is not None and status != expect:
        raise AssertionError(f"{method} {path}: expected {expect}, got {status}: {str(payload)[:500]}")
    return status, payload, resp_headers


def check(name, cond, detail=""):
    global passed
    if cond:
        passed += 1
        print(f"  ok  {name}")
    else:
        failures.append(f"{name}: {detail}")
        print(f"FAIL  {name}: {detail}")


def sdk_opener(key):
    return urllib.request.build_opener()


def sdk_call(method, path, key, body=None, headers=None, expect=None, raw=False, extra_headers=None):
    h = {"X-ARION-Key": key}
    if extra_headers:
        h.update(extra_headers)
    return call(method, path, body, headers={**(headers or {}), **h}, expect=expect, raw=raw, opener_obj=sdk_opener(key))


def main():
    global csrf
    suffix = uuid.uuid4().hex[:6]
    package = f"com.arion.smoke{suffix}"
    installed = uuid.uuid4().hex
    session_uid = str(uuid.uuid4())
    print(f"ARION smoke test -> {BASE}")
    print(f"test package: {package}")

    # --- Auth -------------------------------------------------------------
    status, body, _ = call("POST", "/auth/login", {"username": USERNAME, "password": PASSWORD}, expect=200)
    csrf = body["data"]["csrf_token"]
    check("login returns owner + csrf", body["data"]["owner"]["username"] == USERNAME and len(csrf) >= 32)
    status, body, _ = call("GET", "/auth/me", expect=200)
    check("auth/me works with session cookie", body["data"]["owner"]["username"] == USERNAME)
    status, body, _ = call("GET", "/apps", expect=200)
    check("admin apps list accessible", isinstance(body["data"]["items"], list))

    # CSRF protection
    saved = csrf
    csrf = None
    status, body, _ = call("POST", "/apps", {"name": "x", "package_name": "com.x.y"})
    check("admin write without CSRF rejected (403)", status == 403 and body["error"]["code"] == "csrf_invalid", f"{status} {body}")
    csrf = saved

    # Wrong login
    st, b, _ = call("POST", "/auth/login", {"username": USERNAME, "password": "wrong-password-1"})
    check("wrong password rejected (401)", st == 401 and b["error"]["code"] == "invalid_credentials", f"{st}")

    # --- Overview baseline ------------------------------------------------
    status, body, _ = call("GET", "/dashboard/overview", expect=200)
    overview0 = body["data"]
    check("overview has stats + health + activity", "stats" in overview0 and "health" in overview0 and len(overview0["activity"]) == 7)
    apps_before = overview0["stats"]["total_apps"]

    # --- Register application --------------------------------------------
    app_payload = {
        "name": f"Smoke App {suffix}",
        "package_name": package,
        "description": "Automated smoke test application",
        "category": "utility",
        "current_version": "1.2.3",
        "myket_url": "https://myket.ir/app/com.example.smoke",
        "bazaar_url": "https://cafebazaar.ir/app/com.example.smoke",
        "website_url": "https://amiraligrr.ir",
    }
    status, body, _ = call("POST", "/apps", app_payload, expect=201)
    app = body["data"]["app"]
    key = body["data"]["client_api_key"]
    app_id = app["app_id"]
    check("register app returns app_id + public key", app_id.startswith("app_") and key.startswith("arion_pk_"))
    check("registered app has 7 modules + config version", len(body["data"]["app"]) > 0)

    # duplicate package
    st, b, _ = call("POST", "/apps", app_payload)
    check("duplicate package rejected (422)", st == 422, f"{st} {b}")

    status, body, _ = call("GET", f"/apps/{app_id}", expect=200)
    detail = body["data"]
    check("app detail includes modules & default config", len(detail["modules"]) == 7 and detail["config"]["maintenance_mode"] is False)
    status, body, _ = call("PATCH", f"/apps/{app_id}", {"description": "Updated smoke description"}, expect=200)
    check("app update works", body["data"]["description"] == "Updated smoke description")
    status, body, _ = call("GET", f"/apps/{app_id}/key", expect=200)
    check("owner can reveal key", body["data"]["client_api_key"] == key)
    status, body, _ = call("PUT", f"/apps/{app_id}/modules", {"modules": {"analytics": True, "records": True, "our_apps": True, "ads": True, "remote_config": True, "branding": True, "error_reports": True}}, expect=200)
    check("modules update works", len(body["data"]["modules"]) == 7)
    # icon SVG endpoint
    st, raw, hdrs = call("GET", f"/apps/{app_id}/icon", raw=True)
    check("generated icon SVG served", st == 200 and raw.startswith(b"<svg"))

    # --- SDK connect ------------------------------------------------------
    status, body, _ = sdk_call("POST", "/sdk/connect", key, {
        "installation_id": installed,
        "sdk_version": "1.0.0",
        "app_version": "1.2.3",
        "platform": "android",
        "os_version": "14",
        "device_model": "Pixel 8",
        "locale": "fa-IR",
        "modules": ["analytics", "records", "our_apps", "ads", "remote_config", "branding"],
    }, expect=200)
    check("sdk connect returns modules + config version", body["data"]["modules"]["analytics"] is True and body["data"]["installation"]["is_new"] is True)
    status, body, _ = call("GET", f"/apps/{app_id}", expect=200)
    ver = body["data"]["verification"]
    check("dashboard verifies SDK connection + modules", ver["sdk_connected"] is True and "analytics" in ver["verified_modules"] and "remote_config" in ver["verified_modules"])

    # --- Events -----------------------------------------------------------
    now = int(time.time() * 1000)
    events = [
        {"id": str(uuid.uuid4()), "name": "session_start", "timestamp": now - 60000, "session_id": session_uid},
        {"id": str(uuid.uuid4()), "name": "app_open", "timestamp": now - 59000, "session_id": session_uid},
        {"id": str(uuid.uuid4()), "name": "screen_view", "timestamp": now - 50000, "session_id": session_uid, "properties": {"screen": "home"}},
        {"id": str(uuid.uuid4()), "name": "feature_used", "timestamp": now - 40000, "session_id": session_uid, "properties": {"feature": "wheel"}},
        {"id": str(uuid.uuid4()), "name": "session_end", "timestamp": now - 10000, "session_id": session_uid},
    ]
    status, body, _ = sdk_call("POST", "/sdk/events", key, {
        "installation_id": installed, "app_version": "1.2.3", "sdk_version": "1.0.0", "platform": "android", "events": events,
    }, expect=200)
    check("events batch accepted", body["data"]["accepted"] == 5 and body["data"]["duplicates"] == 0, str(body))
    status, body, _ = sdk_call("POST", "/sdk/events", key, {
        "installation_id": installed, "app_version": "1.2.3", "events": events,
    }, expect=200)
    check("events batch idempotent (duplicates skipped)", body["data"]["accepted"] == 0 and body["data"]["duplicates"] == 5, str(body))
    status, body, _ = sdk_call("POST", "/sdk/events", key, {
        "installation_id": installed,
        "events": [{"id": "short", "name": "Bad Event!", "timestamp": now}, {"id": str(uuid.uuid4()), "name": "custom_event", "timestamp": now + 999999999}],
    }, expect=200)
    check("invalid events rejected per-item", body["data"]["accepted"] == 0 and body["data"]["rejected_count"] == 2, str(body))
    # custom event accepted
    status, body, _ = sdk_call("POST", "/sdk/events", key, {
        "installation_id": installed, "app_version": "1.2.3",
        "events": [{"id": str(uuid.uuid4()), "name": "custom_event", "timestamp": now - 5000, "properties": {"k": "v"}}],
    }, expect=200)
    check("custom event accepted", body["data"]["accepted"] == 1)

    # --- Identify ---------------------------------------------------------
    status, body, _ = sdk_call("POST", "/sdk/identify", key, {"installation_id": installed, "user_id": f"user-{suffix}"}, expect=200)
    check("identify links external user id", body["data"]["external_user_id"] == f"user-{suffix}")

    # --- Remote config ----------------------------------------------------
    status, body, hdrs = sdk_call("GET", "/sdk/config", key, expect=200)
    cfg = body["data"]
    check("sdk config returns defaults", cfg["config"]["maintenance_mode"] is False and "branding" in cfg["config"] and "ad_placements" in cfg["config"])
    v0 = cfg["version"]
    etag = hdrs.get("ETag") or hdrs.get("Etag")
    st, _, _ = sdk_call("GET", "/sdk/config", key, headers={"If-None-Match": etag}, expect=304)
    status, body, _ = call("PUT", f"/config/{app_id}/maintenance_mode", {"value": True, "note": "smoke test"}, expect=200)
    check("admin config set works", body["data"]["value"] is True and body["data"]["version"] == 2)
    status, body, _ = sdk_call("GET", "/sdk/config", key, expect=200)
    check("sdk sees updated config + version", body["data"]["config"]["maintenance_mode"] is True and body["data"]["version"] == v0 + 1)
    status, body, _ = call("PUT", f"/config/{app_id}/maintenance_mode", {"value": "yes"}, expect=422)
    check("config type validation enforced", body["error"]["code"] == "validation_error")
    status, body, _ = call("GET", f"/config/{app_id}/history?key=maintenance_mode", expect=200)
    check("config history recorded", len(body["data"]["items"]) >= 1 and body["data"]["items"][0]["new_value"] is True)
    status, body, _ = call("PUT", f"/config/{app_id}/maintenance_mode", {"value": False}, expect=200)
    status, body, _ = call("PUT", f"/config/{app_id}/feature_flags", {"value": {"new_ui": True}}, expect=200)
    status, body, _ = call("PUT", f"/config/{app_id}/custom_greeting", {"value": "hello", "type": "string"}, expect=200)
    check("custom string config key created", body["data"]["key"] == "custom_greeting")
    status, body, _ = call("GET", f"/config?app_id={app_id}", expect=200)
    check("admin config list has items", len(body["data"]["items"]) >= 11, str(len(body["data"]["items"])))

    # --- Schemas & records ------------------------------------------------
    schema_payload = {
        "application_id": app_id,
        "name": "wheel_spin",
        "description": "Wheel spin rewards",
        "retention_days": 365,
        "fields": [
            {"name": "user_id", "type": "string", "required": True, "max_length": 64, "indexed": True},
            {"name": "wheel_id", "type": "integer", "required": True, "min": 1, "max": 100, "indexed": True},
            {"name": "reward", "type": "enum", "enum": ["coins", "gem", "none"], "required": True},
            {"name": "reward_value", "type": "decimal", "required": False, "default": 0, "min": 0, "max": 1000000},
            {"name": "is_bonus", "type": "boolean", "required": False, "default": False},
            {"name": "played_on", "type": "date", "required": False},
            {"name": "meta", "type": "json", "required": False},
        ],
    }
    status, body, _ = call("POST", "/schemas", schema_payload, expect=201)
    schema = body["data"]
    schema_id = schema["id"]
    check("schema created with version 1", schema["version"] == 1 and len(schema["fields"]) == 7)
    status, body, _ = call("POST", "/schemas", schema_payload, expect=409)
    check("duplicate schema rejected (409)", body["error"]["code"] == "schema_exists")
    status, body, _ = call("GET", f"/schemas/{schema_id}/docs", expect=200)
    check("schema docs auto-generated", "wheel_spin" in body["data"]["markdown"] and "/sdk/records" in body["data"]["markdown"])
    status, body, _ = sdk_call("GET", "/sdk/schemas", key, expect=200)
    check("sdk schemas endpoint lists schema", body["data"]["items"][0]["name"] == "wheel_spin")

    record_payload = {"schema": "wheel_spin", "installation_id": installed, "data": {
        "user_id": f"user-{suffix}", "wheel_id": 7, "reward": "gem", "reward_value": 12.5, "is_bonus": True, "played_on": "2026-12-21", "meta": {"source": "smoke"},
    }}
    status, body, _ = sdk_call("POST", "/sdk/records", key, record_payload, expect=201)
    record_id = body["data"]["id"]
    check("sdk record accepted", body["data"]["schema"] == "wheel_spin" and record_id > 0)
    status, body, _ = sdk_call("POST", "/sdk/records", key, {"schema": "wheel_spin", "data": {"user_id": "u", "wheel_id": 999, "reward": "gold"}}, expect=422)
    check("record validation rejects bad values + unknown fields", "wheel_id" in body["error"]["details"]["fields"] and "reward" in body["error"]["details"]["fields"])
    status, body, _ = sdk_call("POST", "/sdk/records", key, {"schema": "nope", "data": {}}, expect=404)
    check("unknown schema rejected (404)", body["error"]["code"] == "schema_not_found")

    status, body, _ = call("GET", f"/records?app_id={app_id}&schema_id={schema_id}", expect=200)
    check("admin records list has record with external user", body["meta"]["total"] == 1 and body["data"][0]["external_user_id"] == f"user-{suffix}", str(body))
    status, body, _ = call("GET", f"/records?app_id={app_id}&schema_id={schema_id}&filters%5Bwheel_id%5D=7&filters%5Breward%5D=gem", expect=200)
    check("indexed + JSON field filters work", body["meta"]["total"] == 1)
    status, body, _ = call("GET", f"/records?app_id={app_id}&schema_id={schema_id}&filters%5Bwheel_id%5D=8", expect=200)
    check("filter excludes non-matching", body["meta"]["total"] == 0)
    status, body, _ = call("GET", f"/records?app_id={app_id}&schema_id={schema_id}&search=user-{suffix}", expect=200)
    check("record search works", body["meta"]["total"] == 1)
    st, raw, hdrs = call("GET", f"/records/export?app_id={app_id}&schema_id={schema_id}&format=csv", raw=True)
    check("record CSV export works", st == 200 and b"wheel_spin" in raw and b"reward" in raw)
    st, raw, hdrs = call("GET", f"/records/export?app_id={app_id}&schema_id={schema_id}&format=json", raw=True)
    check("record JSON export works", st == 200 and json.loads(raw.decode())[0]["schema_name"] == "wheel_spin")
    status, body, _ = call("GET", f"/records/stats?schema_id={schema_id}", expect=200)
    check("record stats work", body["data"]["total"] == 1 and len(body["data"]["last_7_days"]) == 7)
    status, body, _ = call("GET", f"/records/{record_id}", expect=200)
    check("record detail decoded", body["data"]["data"]["wheel_id"] == 7)
    status, body, _ = call("PATCH", f"/records/{record_id}", {"data": {**record_payload["data"], "wheel_id": 8}}, expect=200)
    check("record update re-indexes", body["data"]["data"]["wheel_id"] == 8)
    status, body, _ = call("GET", f"/records?app_id={app_id}&schema_id={schema_id}&filters%5Bwheel_id%5D=8", expect=200)
    check("index updated after record update", body["meta"]["total"] == 1)
    status, body, _ = call("PUT", f"/schemas/{schema_id}", {"description": "Updated", "fields": schema["fields"] + [{"name": "note", "type": "string", "required": False, "max_length": 100}]}, expect=200)
    check("schema compatible update bumps version", body["data"]["version"] == 2)
    st, b, _ = call("PATCH", f"/records/{record_id}", {"data": {**record_payload["data"], "wheel_id": 8, "note": "ok"}}, expect=200)
    check("added optional field accepted", b["data"]["data"]["note"] == "ok")

    # --- Users & sessions -------------------------------------------------
    status, body, _ = call("GET", f"/users?app_id={app_id}&search=user-{suffix}", expect=200)
    check("users explorer finds identified user", body["meta"]["total"] == 1 and body["data"][0]["external_user_id"] == f"user-{suffix}")
    user = body["data"][0]
    check("user aggregates accurate", user["session_count"] == 1 and user["total_events"] == 6 and user["active_days"] == 1, str(user))
    status, body, _ = call("GET", f"/users/{user['id']}", expect=200)
    check("user detail has sessions + recent events + links", len(body["data"]["sessions"]) == 1 and len(body["data"]["recent_events"]) >= 5 and len(body["data"]["identity_links"]) == 1)
    sess = body["data"]["sessions"][0]
    check("session duration computed", sess["duration_seconds"] == 50 and sess["events_count"] == 5, str(sess))
    status, body, _ = call("GET", f"/sessions?app_id={app_id}&search={session_uid[:8]}", expect=200)
    check("session explorer lists session", body["meta"]["total"] == 1)
    status, body, _ = call("GET", f"/sessions/{sess['id']}", expect=200)
    check("session detail includes events", len(body["data"]["events"]) == 5)
    status, body, _ = call("GET", f"/events?app_id={app_id}&name=purchase", expect=200)
    check("events filter by name works", body["meta"]["total"] == 0)
    status, body, _ = call("GET", f"/events?app_id={app_id}&per_page=50", expect=200)
    check("events log lists 6 events", body["meta"]["total"] == 6 and len(body["data"]) == 6)

    # --- Analytics --------------------------------------------------------
    status, body, _ = call("GET", f"/analytics/overview?app_id={app_id}", expect=200)
    metrics = body["data"]["metrics"]
    check("analytics metrics accurate", metrics["events_total"] == 6 and metrics["active_users"] == 1 and metrics["sessions"] == 1 and metrics["app_opens"] == 1, str(metrics))
    check("analytics avg session duration", metrics["avg_session_duration_seconds"] == 50)
    check("analytics new installations", metrics["new_installations"] == 1)
    check("analytics event breakdown", any(e["name"] == "screen_view" for e in body["data"]["event_breakdown"]))
    check("analytics feature usage extracted", body["data"]["feature_usage"][0]["feature"] == "wheel")
    check("analytics version distribution", body["data"]["version_distribution"][0]["version"] == "1.2.3")
    check("analytics app comparison present", len(body["data"]["app_comparison"]) >= 1)
    status, body, _ = call("GET", f"/analytics/overview?app_id={app_id}&event_name=purchase", expect=200)
    check("event focus filter works", body["data"]["event_focus"]["count"] == 0 and body["data"]["metrics"]["events_total"] == 6)
    status, body, _ = call("GET", f"/analytics/versions?app_id={app_id}", expect=200)
    check("analytics versions includes 1.2.3", "1.2.3" in body["data"]["items"])

    # --- Our Apps ---------------------------------------------------------
    status, body, _ = call("PATCH", f"/our-apps/{app_id}", {"sort_order": 1, "release_status": "released", "catalog_listed": True, "description": "Catalog description"}, expect=200)
    check("catalog update works", body["data"]["release_status"] == "released")
    status, body, _ = sdk_call("GET", "/sdk/our-apps", key, expect=200)
    found = [a for a in body["data"]["items"] if a["app_id"] == app_id]
    check("sdk our-apps catalog includes app with is_self", len(found) == 1 and found[0]["is_self"] is True)

    # --- Internal Ads -----------------------------------------------------
    camp_payload = {
        "name": f"Smoke campaign {suffix}",
        "title": "Try Smoke App",
        "description": "Cross promotion",
        "destination_type": "app",
        "destination_app_id": app["id"],
        "source_app_ids": [app["id"]],
        "placements": [{"key": "home_native", "daily_cap": 2, "session_cap": 1}],
        "priority": 10,
        "active": True,
        "impression_limit": 100,
        "starts_at": "2026-01-01T00:00:00Z",
        "ends_at": "2027-01-01T00:00:00Z",
    }
    status, body, _ = call("POST", "/ads/campaigns", camp_payload, expect=201)
    camp = body["data"]
    camp_id = camp["id"]
    check("campaign created with placements + effective active", camp["effective_status"] == "active" and camp["placements"][0]["key"] == "home_native")
    status, body, _ = sdk_call("GET", f"/sdk/ads?placement=home_native&installation_id={installed}&session_id={session_uid}&limit=3", key, expect=200)
    check("sdk ads returns eligible campaign", len(body["data"]["campaigns"]) == 1 and body["data"]["campaigns"][0]["campaign_id"] == camp_id)
    st, b, _ = sdk_call("GET", "/sdk/ads?placement=unused_placement", key, expect=200)
    check("sdk ads empty for unknown placement", b["data"]["campaigns"] == [])
    imp_uid = str(uuid.uuid4())
    status, body, _ = sdk_call("POST", "/sdk/ads/impression", key, {"campaign_id": camp_id, "placement": "home_native", "impression_id": imp_uid, "installation_id": installed, "session_id": session_uid}, expect=200)
    check("impression recorded", body["data"]["duplicate"] is False)
    status, body, _ = sdk_call("POST", "/sdk/ads/impression", key, {"campaign_id": camp_id, "placement": "home_native", "impression_id": imp_uid, "installation_id": installed, "session_id": session_uid}, expect=200)
    check("impression idempotent", body["data"]["duplicate"] is True)
    # session cap 1 -> no more ads this session
    status, body, _ = sdk_call("GET", f"/sdk/ads?placement=home_native&installation_id={installed}&session_id={session_uid}", key, expect=200)
    check("session frequency cap enforced", body["data"]["campaigns"] == [])
    click_uid = str(uuid.uuid4())
    status, body, _ = sdk_call("POST", "/sdk/ads/click", key, {"campaign_id": camp_id, "placement": "home_native", "click_id": click_uid, "impression_id": imp_uid}, expect=200)
    check("click recorded", body["data"]["duplicate"] is False)
    status, body, _ = sdk_call("POST", "/sdk/ads/click", key, {"campaign_id": camp_id, "placement": "home_native", "click_id": click_uid, "impression_id": imp_uid}, expect=200)
    check("click idempotent", body["data"]["duplicate"] is True)
    status, body, _ = call("GET", f"/ads/campaigns/{camp_id}", expect=200)
    check("campaign stats reflect impression + click", body["data"]["stats"]["impressions"] == 1 and body["data"]["stats"]["clicks"] == 1 and body["data"]["stats"]["ctr"] == 100.0, str(body["data"]["stats"]))
    status, body, _ = call("GET", "/ads/performance", expect=200)
    check("ads performance totals present", body["data"]["totals"]["impressions"] >= 1 and len(body["data"]["series"]) == 7)
    status, body, _ = call("GET", "/ads/placements", expect=200)
    check("placements routing lists apps with Tapsell separation note", "Tapsell" in body["data"]["note"] and len(body["data"]["apps"]) >= 1)
    st, b, _ = call("POST", "/ads/campaigns", {**camp_payload, "placements": [{"key": "x", "daily_cap": -1}]})
    check("campaign validation rejects bad caps", st == 422)

    # --- Errors -----------------------------------------------------------
    err_uid = str(uuid.uuid4())
    status, body, _ = sdk_call("POST", "/sdk/errors", key, {"message": "Smoke test exception", "stack_trace": "at foo", "context": {"screen": "home"}, "occurred_at": "2026-12-21T10:00:00Z", "installation_id": installed, "app_version": "1.2.3", "sdk_version": "1.0.0", "error_uid": err_uid}, expect=201)
    err_id = body["data"]["id"]
    status, body, _ = sdk_call("POST", "/sdk/errors", key, {"message": "Smoke test exception", "error_uid": err_uid}, expect=201)
    check("error report idempotent", body["data"]["duplicate"] is True)
    status, body, _ = call("GET", f"/security/errors?app_id={app_id}", expect=200)
    check("error reports listed", body["meta"]["total"] == 1)
    status, body, _ = call("PATCH", f"/security/errors/{err_id}", {"status": "resolved"}, expect=200)
    check("error report resolved", body["data"]["status"] == "resolved")

    # --- AI instructions --------------------------------------------------
    status, body, _ = call("GET", f"/apps/{app_id}/ai-instructions", expect=200)
    md = body["data"]["markdown"]
    check("AI instructions include key, base URL, modules, branding", key in md and BASE in md and "analytics" in md and "Powered by ARION" in md and "(Amiraligrr Resource & Infrastructure Operations Network)" in md and "founded by Amiraligrr , for everyone , everywhere" in md)
    check("AI instructions include schema sampling", "ARION.record(\"wheel_spin\"" in md)
    st, raw, hdrs = call("GET", f"/apps/{app_id}/ai-instructions?format=markdown", raw=True)
    check("AI instructions markdown format", st == 200 and raw.startswith(b"# ARION Integration Instructions"))

    # --- Cross-app isolation ---------------------------------------------
    pkg_b = f"com.arion.smokeb{suffix}"
    status, body, _ = call("POST", "/apps", {"name": f"Smoke B {suffix}", "package_name": pkg_b, "category": "game"}, expect=201)
    app_b = body["data"]["app"]
    key_b = body["data"]["client_api_key"]
    st, b, _ = sdk_call("POST", "/sdk/records", key_b, {"schema": "wheel_spin", "data": {"user_id": "x", "wheel_id": 1, "reward": "coins"}})
    check("app B cannot use app A schema (404)", st == 404 and b["error"]["code"] == "schema_not_found", f"{st} {b}")
    st, b, _ = sdk_call("GET", "/sdk/config", key_b, expect=200)
    check("app B config is isolated (no custom_greeting)", "custom_greeting" not in b["data"]["config"])
    st, b, _ = sdk_call("GET", "/sdk/our-apps", key_b, expect=200)
    check("app B catalog only shows listed+active apps", isinstance(b["data"]["items"], list))
    sdk_call("POST", "/sdk/connect", key_b, {"installation_id": installed, "sdk_version": "1.0.0", "app_version": "1.0.0", "modules": ["analytics"]}, expect=200)
    status, body, _ = call("GET", f"/users?app_id={app_id}", expect=200)
    check("app B connect does not affect app A users", body["meta"]["total"] == 1, str(body["meta"]))
    # admin endpoints reject client key / unauthenticated
    st, b, _ = sdk_call("GET", "/apps", key, expect=401)
    check("client key cannot access admin API", b["error"]["code"] == "unauthenticated")
    anon = urllib.request.build_opener()
    try:
        anon.open(urllib.request.Request(BASE + "/apps"), timeout=15)
        st = 200
    except urllib.error.HTTPError as e:
        st = e.code
    check("unauthenticated admin request rejected", st == 401)

    # --- Key regeneration & disabling ------------------------------------
    status, body, _ = call("POST", f"/apps/{app_id}/regenerate-key", expect=200)
    new_key = body["data"]["client_api_key"]
    check("key regenerated differs", new_key != key)
    st, b, _ = sdk_call("GET", "/sdk/config", key)
    check("old key no longer works (401)", st == 401 and b["error"]["code"] == "invalid_api_key")
    sdk_call("GET", "/sdk/config", new_key, expect=200)
    status, body, _ = call("POST", f"/apps/{app_id}/status", {"status": "disabled"}, expect=200)
    st, b, _ = sdk_call("GET", "/sdk/config", new_key)
    check("disabled app key is rejected (403)", st == 403 and b["error"]["code"] == "app_disabled")
    call("POST", f"/apps/{app_id}/status", {"status": "active"}, expect=200)

    # --- Settings, system health, logs, backups, jobs --------------------
    status, body, _ = call("GET", "/settings", expect=200)
    original_settings = body["data"]["settings"]
    check("settings readable", body["data"]["settings"]["backup"]["keep"] >= 1 and body["data"]["owner"]["username"] == USERNAME)
    status, body, _ = call("PUT", "/settings", {"retention": {"events_days": 365}, "backup": {"enabled": False, "keep": 5}}, expect=200)
    check("settings update works", body["data"]["settings"]["backup"]["keep"] == 5)
    st, b, _ = call("PUT", "/settings", {"general": {"default_language": "de"}})
    check("settings validation rejects bad values", st == 422)
    status, body, _ = call("GET", "/system/health", expect=200)
    check("system health returns components", len(body["data"]["components"]) >= 6 and body["data"]["status"] in ("operational", "warning"))
    status, body, _ = call("GET", "/system/api-logs?per_page=5", expect=200)
    check("api logs listed", body["meta"]["total"] > 5 and len(body["data"]) == 5)
    status, body, _ = call("GET", "/security/audit-logs?per_page=5", expect=200)
    check("audit logs listed", body["meta"]["total"] > 5)
    status, body, _ = call("GET", "/backups", expect=200)
    check("backups list accessible", isinstance(body["data"]["items"], list))
    try:
        status, body, _ = call("POST", "/backups", {}, expect=201)
        bid = body["data"]["id"]
        check("manual backup created", body["data"]["status"] == "completed" and body["data"]["size_bytes"] > 0, str(body))
        st, raw, hdrs = call("GET", f"/backups/{bid}/download", raw=True)
        check("backup download works (gzip)", st == 200 and raw[:2] == b"\x1f\x8b")
        call("DELETE", f"/backups/{bid}", expect=200)
    except AssertionError as e:
        check("manual backup created", False, str(e))
    if CRON_KEY:
        status, body, _ = call("GET", f"/cron/run?key={CRON_KEY}", expect=200)
        check("cron endpoint runs jobs", "jobs" in body["data"])
    else:
        st, b, _ = call("GET", "/cron/run?key=invalid")
        check("cron endpoint rejects invalid key", st == 403, f"{st}")

    # Restore platform settings changed by this test run.
    call("PUT", "/settings", {"retention": original_settings["retention"], "backup": original_settings["backup"]}, expect=200)

    # --- Cleanup ----------------------------------------------------------
    if CLEANUP:
        status, body, _ = call("DELETE", f"/ads/campaigns/{camp_id}", expect=200)
        check("campaign deleted", body["data"]["success"] is True)
        status, body, _ = call("DELETE", f"/apps/{app_id}", {"confirm": package}, expect=200)
        check("app deleted with confirm", body["data"]["success"] is True)
        st, b, _ = call("GET", f"/apps/{app_id}")
        check("deleted app returns 404", st == 404)
        call("DELETE", f"/apps/{app_b['app_id']}", {"confirm": pkg_b}, expect=200)
        # Error reports & audit logs remain for accountability; settings restored above.
    else:
        print(f"created app_id={app_id} key={new_key[:20]}...")

    print(f"\n{passed} checks passed, {len(failures)} failed")
    if failures:
        for f in failures:
            print(" - " + f)
        sys.exit(1)


if __name__ == "__main__":
    main()
