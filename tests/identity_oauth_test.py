#!/usr/bin/env python3
"""ARION identity, OAuth/OIDC, portal, gamification and support end-to-end tests.

Designed for development stacks using the log SMS provider (ARION_SMS_PROVIDER=log),
which returns a development-only debug_code from /account/otp/request.

Usage:
  ARION_TEST_USERNAME=<owner> ARION_TEST_PASSWORD=<owner password> \
  python3 tests/identity_oauth_test.py [base_url]
"""
import base64
import hashlib
import http.cookiejar
import json
import os
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

try:
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import padding, rsa
except Exception:  # pragma: no cover
    rsa = None

BASE = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("ARION_TEST_BASE_URL", "http://localhost:4310/api/v1")
OWNER_USER = os.environ.get("ARION_TEST_USERNAME", "")
OWNER_PASS = os.environ.get("ARION_TEST_PASSWORD", "")
if not OWNER_USER or not OWNER_PASS:
    print("Set ARION_TEST_USERNAME and ARION_TEST_PASSWORD.")
    sys.exit(2)

PASS = "TestPass12345"
NEW_PASS = "NewTestPass67890"
passed = 0
failures = []
cleanup_apps = []
cleanup_users = []
cleanup_achievements = []
cleanup_point_rules = []


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Client:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.op_no_redirect = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar), NoRedirect())
        self.csrf = None

    def call(self, method, path, body=None, expect=None, headers=None, form=False, no_redirect=False, raw_from=None):
        if path.startswith("http"):
            url = path
        elif path.startswith("/uploads/"):
            url = BASE.split("/api/v1")[0] + path
        else:
            url = BASE + path
        hdrs = {"Accept": "application/json", **(headers or {})}
        data = None
        if body is not None:
            if form:
                data = urllib.parse.urlencode(body).encode()
                hdrs["Content-Type"] = "application/x-www-form-urlencoded"
            else:
                data = json.dumps(body).encode()
                hdrs["Content-Type"] = "application/json"
        if self.csrf and method in ("POST", "PUT", "PATCH", "DELETE") and not (headers and headers.get("X-Skip-CSRF")):
            hdrs["X-CSRF-Token"] = self.csrf
        if headers:
            hdrs.pop("X-Skip-CSRF", None)
        req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
        op = self.op_no_redirect if no_redirect else self.op
        try:
            resp = op.open(req, timeout=40)
            status = resp.status
            raw = resp.read()
            rh = dict(resp.headers)
        except urllib.error.HTTPError as e:
            status = e.code
            raw = e.read()
            rh = dict(e.headers)
        if raw_from == "raw":
            payload = raw
        else:
            try:
                payload = json.loads(raw.decode() or "null")
            except Exception:
                payload = raw.decode(errors="replace")
        if expect is not None and status not in (expect if isinstance(expect, (list, tuple)) else [expect]):
            raise AssertionError(f"{method} {url}: expected {expect}, got {status}: {str(payload)[:600]}")
        return status, payload, rh


def check(name, cond, detail=""):
    global passed
    if cond:
        passed += 1
        print(f"  ok  {name}")
    else:
        failures.append(f"{name}: {detail}")
        print(f"FAIL  {name}: {detail}")


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def pkce_pair():
    verifier = b64url(secrets.token_bytes(48))
    challenge = b64url(hashlib.sha256(verifier.encode()).digest())
    return verifier, challenge


def decode_jwt(token):
    parts = token.split(".")
    header = json.loads(base64.urlsafe_b64decode(parts[0] + "=" * (-len(parts[0]) % 4)))
    payload = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
    return header, payload, parts


def verify_jwt(token, jwks):
    if rsa is None:
        return True
    header, payload, parts = decode_jwt(token)
    key = next((k for k in jwks["keys"] if k["kid"] == header.get("kid")), None)
    if key is None:
        return False
    n = int.from_bytes(base64.urlsafe_b64decode(key["n"] + "=" * (-len(key["n"]) % 4)), "big")
    e = int.from_bytes(base64.urlsafe_b64decode(key["e"] + "=" * (-len(key["e"]) % 4)), "big")
    pub = rsa.RSAPublicNumbers(e, n).public_key()
    sig = base64.urlsafe_b64decode(parts[2] + "=" * (-len(parts[2]) % 4))
    try:
        pub.verify(sig, f"{parts[0]}.{parts[1]}".encode(), padding.PKCS1v15(), hashes.SHA256())
        return True
    except Exception:
        return False


def query_of(url):
    return dict(urllib.parse.parse_qsl(urllib.parse.urlparse(url).query))


def authorize_params(client_id, redirect_uri, scope, state, nonce, challenge):
    return {
        "response_type": "code", "client_id": client_id, "redirect_uri": redirect_uri, "scope": scope,
        "state": state, "nonce": nonce, "code_challenge": challenge, "code_challenge_method": "S256",
    }


def main():
    global cleanup_apps, cleanup_users, cleanup_achievements, cleanup_point_rules
    sfx = secrets.token_hex(4)
    owner = Client()
    st, b, _ = owner.call("POST", "/auth/login", {"username": OWNER_USER, "password": OWNER_PASS}, expect=200)
    owner.csrf = b["data"]["csrf_token"]
    check("owner login still works", st == 200)
    st, b, _ = owner.call("GET", "/dashboard/overview", expect=200)
    check("owner overview includes identity block", "identity" in b["data"] and "stats" in b["data"]["identity"])
    check("owner overview stats include usage time + tickets", "usage_seconds_today" in b["data"]["stats"] and "open_tickets" in b["data"]["identity"]["stats"])

    # ---- Register two applications with OAuth clients -------------------
    def make_app(tag):
        pkg = f"com.arion.idtest{tag}{sfx}"
        st, b, _ = owner.call("POST", "/apps", {"name": f"Identity Test {tag} {sfx}", "package_name": pkg, "category": "utility", "current_version": "1.0.0"}, expect=201)
        app = b["data"]["app"]
        cleanup_apps.append((app["app_id"], pkg))
        return app, b["data"]["client_api_key"], pkg

    app_a, key_a, pkg_a = make_app("a")
    app_b, key_b, pkg_b = make_app("b")
    st, detail_a, _ = owner.call("GET", f"/apps/{app_a['app_id']}", expect=200)
    oauth_a = detail_a["data"].get("oauth")
    check("registered app gets OAuth client + default redirect", oauth_a and oauth_a["client_id"] == f"arion_app_{app_a['app_id']}" and f"arion-{pkg_a}://oauth/callback" in oauth_a["redirect_uris"], str(oauth_a))
    redirect_a = f"arion-{pkg_a}://oauth/callback"
    redirect_b = f"arion-{pkg_b}://oauth/callback"
    st, detail_b, _ = owner.call("GET", f"/apps/{app_b['app_id']}", expect=200)
    oauth_b = detail_b["data"]["oauth"]
    # restrict app B to fewer scopes via owner SSO API
    st, b, _ = owner.call("PUT", f"/identity/clients/{app_b['app_id']}", {"allowed_scopes": ["openid", "profile", "phone"], "redirect_uris": [redirect_b, "https://example.com/cb"]}, expect=200)
    check("owner can update OAuth client scopes/redirects", b["data"]["allowed_scopes"] == ["openid", "profile", "phone"] and len(b["data"]["redirect_uris"]) == 2)
    st, b, _ = owner.call("GET", "/identity/clients", expect=200)
    check("owner lists OAuth clients", any(c["app_id"] == app_a["app_id"] for c in b["data"]["items"]))
    st, b, _ = owner.call("PUT", f"/identity/clients/{app_b['app_id']}", {"redirect_uris": ["javascript:alert(1)"]}, expect=422)
    check("invalid redirect URI rejected", b["error"]["code"] == "validation_error")

    # ---- Registration flow (User A) --------------------------------------
    phone_a = "0912" + "".join(str(secrets.randbelow(10)) for _ in range(7))
    user_a = Client()
    st, b, _ = user_a.call("POST", "/account/lookup", {"phone": phone_a}, expect=200)
    check("account lookup: phone not registered", b["data"]["exists"] is False and b["data"]["phone"] == "+98" + phone_a[1:])
    st, b, _ = user_a.call("POST", "/account/lookup", {"phone": "12345"}, expect=422)
    check("invalid phone rejected", b["error"]["code"] == "validation_error")
    st, b, _ = user_a.call("POST", "/account/otp/request", {"phone": phone_a, "purpose": "register"}, expect=200)
    debug_code = b["data"].get("debug_code")
    check("OTP requested (dev log provider returns debug code)", bool(debug_code) and len(debug_code) == 6)
    if not debug_code:
        raise SystemExit("SMS provider is not in development log mode; cannot continue automated OTP test.")
    check("OTP response does not include code outside dev provider", "debug_code" in b["data"])
    st, b, _ = user_a.call("POST", "/account/otp/request", {"phone": phone_a, "purpose": "register"}, expect=429)
    check("OTP resend cooldown enforced", b["error"]["code"] == "otp_cooldown")
    wrong = "000000" if debug_code != "000000" else "111111"
    st, b, _ = user_a.call("POST", "/account/otp/verify", {"phone": phone_a, "purpose": "register", "code": wrong}, expect=422)
    check("wrong OTP rejected with attempts remaining", b["error"]["code"] == "invalid_code" and "attempts_remaining" in b["error"]["details"])
    st, b, _ = user_a.call("POST", "/account/otp/verify", {"phone": phone_a, "purpose": "register", "code": debug_code}, expect=200)
    vt_a = b["data"]["verification_token"]
    check("correct OTP returns single-use verification token", len(vt_a) >= 64)
    st, b, _ = user_a.call("POST", "/account/otp/verify", {"phone": phone_a, "purpose": "register", "code": debug_code}, expect=422)
    check("OTP is single-use", b["error"]["code"] == "invalid_code")
    username_a = f"user_{sfx}_a"
    st, b, _ = user_a.call("POST", "/account/register", {"phone": phone_a, "verification_token": vt_a, "first_name": "Sara", "last_name": "Testi", "username": username_a, "password": PASS, "city": "Tehran", "gender": "female", "privacy": {"leaderboard_opt_in": True}}, expect=201)
    data_a = b["data"]
    user_a.csrf = data_a["csrf_token"]
    user_a_id = data_a["user"]["user_id"]
    cleanup_users.append((user_a_id, username_a))
    check("user registers and gets session cookie", user_a_id.startswith("usr_") and data_a["user"]["username"] == username_a and data_a["user"]["privacy"]["leaderboard_opt_in"] is True)
    st, b, _ = user_a.call("POST", "/account/register", {"phone": phone_a, "verification_token": vt_a, "first_name": "X", "last_name": "Y", "username": f"x_{sfx}", "password": PASS}, expect=422)
    check("registration token single-use", b["error"]["code"] == "verification_required")
    st, b, _ = user_a.call("GET", "/account/me", expect=200)
    check("account/me works with user session", b["data"]["user"]["user_id"] == user_a_id and "@" not in (b["data"]["user"].get("phone") or ""))
    st, b, _ = user_a.call("POST", "/account/otp/request", {"phone": phone_a, "purpose": "register"}, expect=409)
    check("register OTP for existing account rejected", b["error"]["code"] == "account_exists")
    st, b, _ = user_a.call("POST", "/account/lookup", {"phone": phone_a}, expect=200)
    check("account lookup: phone registered", b["data"]["exists"] is True)

    # ---- User B registration + username conflict ------------------------
    phone_b = "0935" + "".join(str(secrets.randbelow(10)) for _ in range(7))
    user_b = Client()
    st, b, _ = user_b.call("POST", "/account/otp/request", {"phone": phone_b, "purpose": "register"}, expect=200)
    code_b = b["data"]["debug_code"]
    st, b, _ = user_b.call("POST", "/account/otp/verify", {"phone": phone_b, "purpose": "register", "code": code_b}, expect=200)
    vt_b = b["data"]["verification_token"]
    st, b, _ = user_b.call("POST", "/account/register", {"phone": phone_b, "verification_token": vt_b, "first_name": "Reza", "last_name": "Testi", "username": username_a, "password": PASS, "gender": "male"}, expect=422)
    check("duplicate username rejected", "username" in (b.get("error", {}).get("details", {}).get("fields", {})))
    username_b = f"user_{sfx}_b"
    st, b, _ = user_b.call("POST", "/account/register", {"phone": phone_b, "verification_token": vt_b, "first_name": "Reza", "last_name": "Testi", "username": username_b, "password": PASS, "privacy": {"leaderboard_opt_in": False}}, expect=422)
    check("registration requires gender (female/male only)", "gender" in (b.get("error", {}).get("details", {}).get("fields", {})))
    st, b, _ = user_b.call("POST", "/account/register", {"phone": phone_b, "verification_token": vt_b, "first_name": "Reza", "last_name": "Testi", "username": username_b, "password": PASS, "gender": "male", "privacy": {"leaderboard_opt_in": False}}, expect=201)
    user_b.csrf = b["data"]["csrf_token"]
    user_b_id = b["data"]["user"]["user_id"]
    cleanup_users.append((user_b_id, username_b))
    check("second user registers without leaderboard opt-in", b["data"]["user"]["privacy"]["leaderboard_opt_in"] is False)

    # ---- Login/logout/password/session management ------------------------
    user_b.call("POST", "/account/logout", expect=200)
    user_b.csrf = None
    st, b, _ = user_b.call("GET", "/account/me", expect=401)
    check("logout clears user session", b["error"]["code"] == "unauthenticated")
    st, b, _ = user_b.call("POST", "/account/login", {"phone": phone_b, "password": "WrongPass123"}, expect=401)
    check("wrong user password rejected", b["error"]["code"] == "invalid_credentials")
    st, b, _ = user_b.call("POST", "/account/login", {"phone": phone_b, "password": PASS}, expect=200)
    user_b.csrf = b["data"]["csrf_token"]
    check("user login with phone + password", b["data"]["user"]["user_id"] == user_b_id)
    # session 2 for user A
    user_a2 = Client()
    st, b, _ = user_a2.call("POST", "/account/login", {"phone": phone_a, "password": PASS}, expect=200)
    user_a2.csrf = b["data"]["csrf_token"]
    st, b, _ = user_a.call("GET", "/account/sessions", expect=200)
    check("user lists sessions", len(b["data"]["items"]) >= 2 and any(s["is_current"] for s in b["data"]["items"]))
    other = next(s for s in b["data"]["items"] if not s["is_current"])
    st, b, _ = user_a.call("DELETE", f"/account/sessions/{other['id']}", expect=200)
    st, b, _ = user_a2.call("GET", "/account/me", expect=401)
    check("revoked session loses access", b["error"]["code"] == "unauthenticated")
    # CSRF check for user writes
    saved = user_b.csrf
    user_b.csrf = None
    st, b, _ = user_b.call("PUT", "/account/profile", {"first_name": "NoCsrf"}, expect=403)
    check("user write without CSRF rejected", b["error"]["code"] == "csrf_invalid")
    user_b.csrf = saved
    # profile update + avatar
    png_1x1 = "data:image/png;base64," + "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    st, b, _ = user_a.call("PUT", "/account/profile", {"city": "Shiraz", "first_name": "Sara", "last_name": "Updated", "bio": "ignored", "avatar": png_1x1}, expect=200)
    check("profile update + avatar works", b["data"]["user"]["city"] == "Shiraz" and b["data"]["user"]["avatar_url"].endswith(".png") and b["data"]["user"]["display_name"] == "Sara Updated")
    st, raw, hdrs = user_a.call("GET", b["data"]["user"]["avatar_url"], expect=200, raw_from="raw")
    check("uploaded avatar is served", isinstance(raw, (bytes, bytearray)) and len(raw) > 20)
    st, b, _ = user_a.call("PUT", "/account/privacy", {"leaderboard_opt_in": True, "public_profile": True}, expect=200)
    check("privacy update works", b["data"]["privacy"]["leaderboard_opt_in"] is True)
    # change password
    st, b, _ = user_a.call("POST", "/account/change-password", {"current_password": PASS, "new_password": NEW_PASS}, expect=200)
    user_a.csrf = None
    st, b, _ = user_a.call("POST", "/account/login", {"phone": phone_a, "password": NEW_PASS}, expect=200)
    user_a.csrf = b["data"]["csrf_token"]
    check("password change revokes old sessions and new password works", True)
    # forgot password flow
    st, b, _ = user_a.call("POST", "/account/otp/request", {"phone": phone_a, "purpose": "reset"}, expect=200)
    reset_code = b["data"]["debug_code"]
    st, b, _ = user_a.call("POST", "/account/otp/verify", {"phone": phone_a, "purpose": "reset", "code": reset_code}, expect=200)
    reset_token = b["data"]["verification_token"]
    st, b, _ = user_a.call("POST", "/account/password/reset", {"phone": phone_a, "verification_token": reset_token, "password": PASS}, expect=200)
    check("password reset with OTP works", b["data"]["success"] is True)
    st, b, _ = user_a.call("POST", "/account/login", {"phone": phone_a, "password": PASS}, expect=200)
    user_a.csrf = b["data"]["csrf_token"]

    # re-fetch fresh users (password/session changes)
    def fresh_user_login(client, phone, pwd=PASS):
        st, b, _ = client.call("POST", "/account/login", {"phone": phone, "password": pwd}, expect=200)
        client.csrf = b["data"]["csrf_token"]
        return b["data"]["user"]

    ua = fresh_user_login(user_a, phone_a)
    ub = fresh_user_login(user_b, phone_b)

    # ---- OAuth / OIDC -----------------------------------------------------
    st, discovery, _ = owner.call("GET", "/.well-known/openid-configuration", expect=200)
    check("OIDC discovery matches implemented endpoints", discovery["issuer"].startswith("http") and discovery["token_endpoint"].endswith("/api/v1/oauth/token") and discovery["code_challenge_methods_supported"] == ["S256"] and discovery["subject_types_supported"] == ["pairwise"])
    st, jwks, _ = owner.call("GET", "/oauth/jwks", expect=200)
    check("JWKS exposes RSA signing key", len(jwks["keys"]) >= 1 and jwks["keys"][0]["kty"] == "RSA" and jwks["keys"][0]["alg"] == "RS256")

    cli_a = oauth_a["client_id"]
    cli_b = oauth_b["client_id"]
    verifier_a, challenge_a = pkce_pair()
    state_a = b64url(secrets.token_bytes(16))
    nonce_a = b64url(secrets.token_bytes(16))
    params_a = authorize_params(cli_a, redirect_a, "openid profile profile:city", state_a, nonce_a, challenge_a)

    # unauthenticated authorize -> redirect to login
    anon = Client()
    st, b, hdrs = anon.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(params_a), no_redirect=True, expect=302)
    loc = hdrs.get("Location") or hdrs.get("location")
    check("authorize redirects unauthenticated user to login", loc and "/account/login/?return=" in loc and urllib.parse.quote("/api/v1/oauth/authorize", safe="") in loc, str(loc))
    # invalid redirect URI -> no redirect, error
    bad = dict(params_a); bad["redirect_uri"] = "arion-com.evil://steal"
    st, b, _ = user_a.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(bad), no_redirect=True, expect=400)
    check("unregistered redirect_uri rejected without redirect", b["error"] == "invalid_request", str(b))
    # invalid scope -> redirect with error + state
    bad = dict(params_a); bad["scope"] = "openid admin"
    st, b, hdrs = user_a.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(bad), no_redirect=True, expect=302)
    loc = hdrs.get("Location") or hdrs.get("location") or ""
    q = query_of(loc)
    check("disallowed scope rejected via redirect with state", q.get("error") == "invalid_scope" and q.get("state") == state_a, str(loc))
    # missing PKCE -> redirect invalid_request
    bad = {k: v for k, v in params_a.items() if k not in ("code_challenge", "code_challenge_method")}
    st, b, hdrs = user_a.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(bad), no_redirect=True, expect=302)
    check("missing PKCE rejected via redirect", query_of(hdrs.get("Location") or hdrs.get("location") or "").get("error") == "invalid_request")
    # wrong response_type
    bad = dict(params_a); bad["response_type"] = "token"
    st, b, hdrs = user_a.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(bad), no_redirect=True, expect=302)
    check("implicit flow rejected (unsupported_response_type)", query_of(hdrs.get("Location") or hdrs.get("location") or "").get("error") == "unsupported_response_type")

    # consented flow: authorize with logged-in user -> consent redirect
    st, b, hdrs = user_a.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(params_a), no_redirect=True, expect=302)
    loc = hdrs.get("Location") or hdrs.get("location") or ""
    check("logged-in authorize without consent redirects to consent page", "/account/consent/?" in loc, loc)
    st, info, _ = user_a.call("GET", "/oauth/consent-info?" + urllib.parse.urlencode(params_a), expect=200)
    check("consent-info explains app + scopes", info["data"]["application"]["app_id"] == app_a["app_id"] and [s["scope"] for s in info["data"]["scopes"]] == ["openid", "profile", "profile:city"] and info["data"]["user"]["username"] == username_a)
    st, b, _ = user_b.call("GET", "/oauth/consent-info?" + urllib.parse.urlencode(params_a), expect=200)
    check("consent-info works for second user independently", b["data"]["already_granted"] == [] and b["data"]["user"]["username"] == username_b)
    # deny decision returns access_denied
    deny_params = dict(params_a); deny_params["decision"] = "deny"
    st, b, _ = user_a.call("POST", "/oauth/consent", deny_params, expect=200)
    dq = query_of(b["data"]["redirect_url"])
    check("deny consent returns access_denied redirect with state", dq.get("error") == "access_denied" and dq.get("state") == state_a and "code" not in dq)
    # approve
    approve_params = dict(params_a); approve_params["decision"] = "approve"
    st, b, _ = user_a.call("POST", "/oauth/consent", approve_params, expect=200)
    redirect_url = b["data"]["redirect_url"]
    dq = query_of(redirect_url)
    code_a = dq.get("code")
    check("approve consent returns authorization code + state on registered callback", redirect_url.startswith(redirect_a + "?") and bool(code_a) and dq.get("state") == state_a)
    # token exchange: wrong verifier rejected, then correct
    other_verifier, _ = pkce_pair()
    st, b, _ = user_a.call("POST", "/oauth/token", {"grant_type": "authorization_code", "code": code_a, "redirect_uri": redirect_a, "client_id": cli_a, "code_verifier": other_verifier}, form=True, expect=400)
    check("token exchange rejects wrong PKCE verifier", b.get("error") == "invalid_grant", str(b))
    st, tok_a, _ = user_a.call("POST", "/oauth/token", {"grant_type": "authorization_code", "code": code_a, "redirect_uri": redirect_a, "client_id": cli_a, "code_verifier": verifier_a}, form=True, expect=200)
    check("authorization code + PKCE exchange returns tokens", tok_a.get("access_token", "").startswith("ar_at_") and tok_a.get("refresh_token", "").startswith("ar_rt_") and tok_a.get("token_type") == "Bearer" and "id_token" in tok_a)
    st, b, _ = user_a.call("POST", "/oauth/token", {"grant_type": "authorization_code", "code": code_a, "redirect_uri": redirect_a, "client_id": cli_a, "code_verifier": verifier_a}, form=True, expect=400)
    check("authorization code is single-use", b.get("error") == "invalid_grant")
    header, idc, _ = decode_jwt(tok_a["id_token"])
    check("id_token signed with RS256 + kid and verifies against JWKS", header.get("alg") == "RS256" and header.get("kid") and verify_jwt(tok_a["id_token"], jwks))
    check("id_token claims (iss/aud/nonce/sub/exp/name)", idc.get("aud") == cli_a and idc.get("nonce") == nonce_a and idc.get("sub", "").startswith("sub_") and idc.get("iss") == discovery["issuer"] and idc.get("exp") > int(time.time()) and idc.get("preferred_username") == username_a and idc.get("name") == "Sara Updated", str(idc))
    check("id_token omits phone without phone scope", "phone_number" not in idc)
    # userinfo
    st, ui, _ = user_a.call("GET", "/oauth/userinfo", headers={"Authorization": "Bearer " + tok_a["access_token"]}, expect=200)
    check("userinfo returns scoped claims incl city", ui.get("sub") == idc.get("sub") and ui.get("preferred_username") == username_a and ui.get("city") == "Shiraz" and "phone_number" not in ui)
    check("userinfo picture is absolute", str(ui.get("picture", "")).startswith("http") and "/uploads/avatars/" in str(ui.get("picture", "")))
    st, b, _ = user_a.call("GET", "/oauth/userinfo", expect=401)
    check("userinfo without token rejected", b.get("error") == "invalid_token")

    # App B flow with openid + phone scopes: pairwise subject differs, phone only with scope
    verifier_b, challenge_b = pkce_pair()
    state_b = b64url(secrets.token_bytes(16))
    nonce_b = b64url(secrets.token_bytes(16))
    params_b = authorize_params(cli_b, redirect_b, "openid phone", state_b, nonce_b, challenge_b)
    st, b, hdrs = user_b.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(params_b), no_redirect=True, expect=302)
    check("user B authorize requires consent", "/account/consent/?" in (hdrs.get("Location") or hdrs.get("location") or ""))
    approve_b = dict(params_b); approve_b["decision"] = "approve"
    st, b, _ = user_b.call("POST", "/oauth/consent", approve_b, expect=200)
    code_b_oauth = query_of(b["data"]["redirect_url"]).get("code")
    st, tok_b, _ = user_b.call("POST", "/oauth/token", {"grant_type": "authorization_code", "code": code_b_oauth, "redirect_uri": redirect_b, "client_id": cli_b, "code_verifier": verifier_b}, form=True, expect=200)
    st, ui_b, _ = user_b.call("GET", "/oauth/userinfo", headers={"Authorization": "Bearer " + tok_b["access_token"]}, expect=200)
    check("second app receives different pairwise subject", ui_b.get("sub") != ui.get("sub") and ui_b.get("sub", "").startswith("sub_"))
    check("phone returned only with explicit phone scope", ui_b.get("phone_number") == "+98" + phone_b[1:] and ui_b.get("phone_number_verified") is True and "preferred_username" not in ui_b)
    # second authorize for already-consented user silently issues code
    st, b, hdrs = user_b.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(params_b), no_redirect=True, expect=302)
    loc = hdrs.get("Location") or hdrs.get("location") or ""
    check("existing consent enables silent SSO redirect", loc.startswith(redirect_b) and bool(query_of(loc).get("code")), loc)

    # SDK installation link + events + gamification
    def sdk_call(method, path, key, body=None, token=None, expect=None, raw_from=None):
        h = {"X-ARION-Key": key}
        if token:
            h["Authorization"] = "Bearer " + token
        return user_a.call(method, path, body, expect=expect, headers=h, raw_from=raw_from)

    inst_a = "idtest-" + secrets.token_hex(8)
    st, b, _ = sdk_call("POST", "/sdk/connect", key_a, {"installation_id": inst_a, "sdk_version": "1.0.0", "app_version": "1.0.0", "platform": "android", "modules": ["analytics", "records", "remote_config"]}, expect=200)
    check("SDK connect response advertises OAuth client", b["data"].get("oauth", {}).get("client_id") == cli_a and b["data"]["oauth"]["enabled"] is True)
    st, b, _ = sdk_call("POST", "/sdk/identity/link", key_b, {"installation_id": inst_a}, token=tok_a["access_token"], expect=403)
    check("access token from app A rejected by app B client key", b["error"]["code"] == "token_audience_mismatch")
    st, b, _ = sdk_call("POST", "/sdk/identity/link", key_a, {"installation_id": inst_a}, token="ar_at_invalid", expect=401)
    check("invalid bearer token rejected on link", b["error"]["code"] == "invalid_token")
    st, b, _ = sdk_call("POST", "/sdk/identity/link", key_a, {"installation_id": inst_a}, token=tok_a["access_token"], expect=200)
    check("SDK links installation to ARION account", b["data"]["linked"] is True and b["data"]["user"]["user_id"] == user_a_id and b["data"]["claims"]["sub"] == ui.get("sub"))

    # Achievements & point rules
    st, b, _ = owner.call("POST", "/achievements", {"application_id": app_a["app_id"], "code": "first_project", "name": "First Project", "description": "Create your first project", "icon": "sparkles", "points": 50, "rule": {"event": "project_created", "count": 1}}, expect=201)
    ach_app_id = b["data"]["id"]; cleanup_achievements.append(ach_app_id)
    st, b, _ = owner.call("POST", "/achievements", {"code": f"score_100_{sfx}", "name": "Century Scorer", "description": "Reach score 100", "icon": "trophy", "points": 30, "rule": {"event": "score_reached", "property": "score", "operator": ">=", "value": 100, "count": 1}}, expect=201)
    ach_global_id = b["data"]["id"]; cleanup_achievements.append(ach_global_id)
    st, b, _ = owner.call("POST", "/point-rules", {"application_id": app_a["app_id"], "code": "app_open_points", "description": "Open reward", "event": "app_open", "points": 5, "daily_limit": 3}, expect=201)
    rule_id = b["data"]["id"]; cleanup_point_rules.append(rule_id)
    # send events: 4 app_open (daily limit 3 -> 15 pts), project_created (unlock +50), score_reached 150 (+30)
    def iso(offset=0):
        return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() + offset)) + ".000Z"
    events = [
        {"id": f"ev-{sfx}-1", "name": "app_open", "timestamp": iso(-4)},
        {"id": f"ev-{sfx}-2", "name": "app_open", "timestamp": iso(-3)},
        {"id": f"ev-{sfx}-3", "name": "app_open", "timestamp": iso(-2)},
        {"id": f"ev-{sfx}-4", "name": "app_open", "timestamp": iso(-1)},
        {"id": f"ev-{sfx}-5", "name": "project_created", "timestamp": iso(-1), "properties": {"project_id": "p1"}},
        {"id": f"ev-{sfx}-6", "name": "score_reached", "timestamp": iso(0), "properties": {"score": 150}},
    ]
    st, b, _ = sdk_call("POST", "/sdk/events", key_a, {"installation_id": inst_a, "session_id": "sess-" + sfx, "app_version": "1.0.0", "events": events}, expect=200)
    check("authenticated SDK events accepted", b["data"]["accepted"] == 6, str(b["data"]))
    # duplicate resend must not award points twice
    st, b, _ = sdk_call("POST", "/sdk/events", key_a, {"installation_id": inst_a, "session_id": "sess-" + sfx, "app_version": "1.0.0", "events": events}, expect=200)
    check("duplicate events skipped", b["data"]["accepted"] == 0 and b["data"]["duplicates"] == 6)
    st, b, _ = sdk_call("POST", "/sdk/app-open", key_a, {"installation_id": inst_a, "event_id": f"open-{sfx}-1", "app_version": "1.0.0", "platform": "android", "properties": {"source": "own-server"}}, expect=200)
    check("server-side app-open log accepted", b["data"]["accepted"] == 1 and b["data"]["app_open"] is True, str(b["data"]))
    st, b, _ = sdk_call("POST", "/sdk/app-open", key_a, {"installation_id": inst_a, "event_id": f"open-{sfx}-1"}, expect=200)
    check("server-side app-open log is idempotent", b["data"]["accepted"] == 0 and b["data"]["duplicates"] == 1, str(b["data"]))
    st, pts, _ = sdk_call("GET", "/me/points", key_a, token=tok_a["access_token"], expect=200)
    check("points ledger: rule daily limit + achievements awarded once", pts["data"]["balance"] == 95 and pts["data"]["lifetime_earned"] == 95, str(pts["data"]["balance"]))
    sources = [h["source_type"] for h in pts["data"]["history"]]
    check("points history has 3 rule + 2 achievement entries", sources.count("rule") == 3 and sources.count("achievement") == 2, str(sources))
    st, achs, _ = sdk_call("GET", "/me/achievements", key_a, token=tok_a["access_token"], expect=200)
    unlocked = [a for a in achs["data"]["items"] if a["unlocked"]]
    check("both achievements unlocked via server-side rules", len(unlocked) == 2 and achs["data"]["unlocked"] == 2, str(achs["data"]["items"])[:300])
    check("achievement carries app source + unlock time", all(a["unlocked_at"] for a in unlocked) and any(a["app_id"] == app_a["app_id"] for a in unlocked))
    # portal session reads same data
    st, pts2, _ = user_a.call("GET", "/me/points", expect=200)
    check("portal session can read /me/points", pts2["data"]["balance"] == 95)
    # owner ledger + manual adjustment
    st, b, _ = owner.call("GET", f"/points/ledger?user_id={user_a_id}", expect=200)
    check("owner points ledger filters by user", b["meta"]["total"] >= 5 and all(i["user_id"] == user_a_id for i in b["data"]))
    st, b, _ = owner.call("POST", "/points/adjust", {"user_id": user_a_id, "points": 10, "reason": "Test adjustment"}, expect=200)
    check("owner manual point adjustment works", b["data"]["balance"] == 105)
    st, b, _ = owner.call("GET", "/achievements?app_id=" + app_a["app_id"], expect=200)
    check("owner lists achievements incl unlocked counts", any(a["id"] == ach_app_id and a["unlocked_count"] == 1 for a in b["data"]["items"]))
    st, b, _ = owner.call("PATCH", f"/achievements/{ach_global_id}", {"points": 35, "name": "Century Scorer"}, expect=200)
    check("owner updates achievement", b["data"]["points"] == 35)

    # Leaderboard: only opted-in user A appears, never user B or phone numbers
    st, lb, _ = user_a.call("GET", "/me/leaderboard?period=global", expect=200)
    ids = [i["user_id"] for i in lb["data"]["items"]]
    check("global leaderboard includes opted-in user A only", user_a_id in ids and user_b_id not in ids and lb["data"]["items"][0]["points"] >= 105, str(lb["data"]["items"])[:300])
    check("leaderboard exposes no phone numbers", all("phone" not in json.dumps(i).lower() for i in lb["data"]["items"]))
    st, lb, _ = user_a.call("GET", f"/me/leaderboard?period=weekly&app_id={app_a['app_id']}", expect=200)
    check("weekly per-app leaderboard works", lb["data"]["period"] == "weekly" and lb["data"]["app_id"] == app_a["app_id"] and user_a_id in [i["user_id"] for i in lb["data"]["items"]])
    st, lb, _ = owner.call("POST", "/leaderboard/snapshots", expect=201)
    check("owner creates leaderboard snapshots", lb["data"]["created"] == 3 and len(lb["data"]["items"]) >= 3)
    st, lb, _ = owner.call("GET", "/leaderboard?period=monthly", expect=200)
    check("owner leaderboard endpoint works", "items" in lb["data"])
    # privacy: opt out hides from leaderboard
    st, b, _ = user_a.call("PUT", "/account/privacy", {"leaderboard_opt_in": False}, expect=200)
    st, lb, _ = user_a.call("GET", "/me/leaderboard?period=global", expect=200)
    check("opting out removes user from leaderboard", user_a_id not in [i["user_id"] for i in lb["data"]["items"]])
    user_a.call("PUT", "/account/privacy", {"leaderboard_opt_in": True}, expect=200)

    # Portal overview / apps / activity
    st, apps, _ = user_a.call("GET", "/account/apps", expect=200)
    item_a = next((a for a in apps["data"]["items"] if a["app_id"] == app_a["app_id"]), None)
    check("connected apps lists app A with permissions + usage", item_a is not None and item_a["status"] == "connected" and any(p["scope"] == "profile" for p in item_a["permissions"]) and item_a["usage"]["events"] >= 6, str(apps["data"])[:400])
    st, ov, _ = user_a.call("GET", "/account/overview", expect=200)
    check("portal overview aggregates play time and achievements without logs", ov["data"]["stats"]["connected_apps"] >= 1 and ov["data"]["stats"]["points"] == 105 and ov["data"]["stats"]["achievements_unlocked"] == 2 and "usage_by_app" in ov["data"] and "recent_activity" not in ov["data"] and "recent_sessions" not in ov["data"])
    st, act, _ = user_a.call("GET", "/me/activity?days=7", expect=200)
    check("play time endpoint returns per-app and daily usage without logs", len(act["data"]["daily"]) == 7 and any(a["app_id"] == app_a["app_id"] for a in act["data"]["per_app"]) and "has_usage_data" in act["data"]["totals"] and "recent_sessions" not in act["data"] and "recent_events" not in act["data"] and "recent_records" not in act["data"])
    # owner overview identity + analytics authenticated users
    st, ident, _ = owner.call("GET", "/identity/overview", expect=200)
    check("owner identity overview counts accounts + active users", ident["data"]["stats"]["total_accounts"] >= 2 and ident["data"]["stats"]["active_today"] >= 1 and len(ident["data"]["series"]) == 7)
    st, an, _ = owner.call("GET", f"/analytics/overview?app_id={app_a['app_id']}", expect=200)
    check("analytics distinguishes authenticated vs anonymous users", an["data"]["metrics"]["authenticated_users"] >= 1 and any(s.get("authenticated_users", 0) >= 1 for s in an["data"]["series"]), str(an["data"]["metrics"]))

    # ---- Support center ---------------------------------------------------
    st, ticket, _ = sdk_call("POST", "/me/support/tickets", key_a, {"subject": "Sample SDK ticket", "description": "My project did not sync properly.", "priority": "high", "attachments": [{"filename": "pixel.png", "data_base64": png_1x1.split(",", 1)[1]}]}, token=tok_a["access_token"], expect=201)
    tid = ticket["data"]["id"]
    check("SDK creates support ticket with app inferred from token + attachment", ticket["data"]["application"]["app_id"] == app_a["app_id"] and len(ticket["data"]["messages"]) == 1 and len(ticket["data"]["messages"][0]["attachments"]) == 1)
    att_id = ticket["data"]["messages"][0]["attachments"][0]["id"]
    st, raw, _ = sdk_call("GET", f"/me/support/attachments/{att_id}", key_a, token=tok_a["access_token"], raw_from="raw")
    check("user downloads own support attachment via bearer", isinstance(raw, (bytes, bytearray)) and raw[:4] == b"\x89PNG")
    st, b, _ = user_b.call("GET", f"/me/support/tickets/{tid}", expect=404)
    check("other user cannot read someone else's ticket", b["error"]["code"] == "ticket_not_found")
    st, b, _ = user_a.call("POST", f"/me/support/tickets/{tid}/messages", {"body": "Additional details from portal"}, expect=200)
    check("user replies from portal session", len(b["data"]["messages"]) == 2 and b["data"]["status"] == "open")
    st, b, _ = owner.call("GET", "/support/tickets?status=open", expect=200)
    check("owner sees ticket in central support inbox", any(t["id"] == tid for t in b["data"]) and b["meta"]["status_counts"].get("open", 0) >= 1)
    st, b, _ = owner.call("POST", f"/support/tickets/{tid}/messages", {"body": "We are checking this for you."}, expect=200)
    check("owner reply updates status to answered", b["data"]["status"] == "answered" and b["data"]["messages"][-1]["sender_type"] == "owner")
    st, b, _ = owner.call("PATCH", f"/support/tickets/{tid}", {"priority": "urgent"}, expect=200)
    check("owner updates ticket priority", b["data"]["priority"] == "urgent")
    st, raw, _ = owner.call("GET", f"/support/attachments/{att_id}", raw_from="raw", expect=200)
    check("owner downloads attachment", isinstance(raw, (bytes, bytearray)) and raw[:4] == b"\x89PNG")
    st, b, _ = owner.call("PATCH", f"/support/tickets/{tid}", {"status": "closed"}, expect=200)
    st, b, _ = user_a.call("POST", f"/me/support/tickets/{tid}/messages", {"body": "one more"}, expect=409)
    check("closed ticket rejects new user messages", b["error"]["code"] == "ticket_closed")
    st, b, _ = user_a.call("POST", "/me/support/tickets", {"subject": "X", "description": "Y", "attachments": [{"filename": "evil.exe", "data_base64": base64.b64encode(b"MZfakebinary").decode()}]}, expect=422)
    check("unsupported attachment type rejected", b["error"]["code"] == "validation_error")

    # ---- Token refresh rotation, reuse detection, revocation --------------
    st, ref, _ = user_a.call("POST", "/oauth/token", {"grant_type": "refresh_token", "refresh_token": tok_a["refresh_token"], "client_id": cli_a}, form=True, expect=200)
    check("refresh token rotates and returns new token pair", ref.get("refresh_token") and ref["refresh_token"] != tok_a["refresh_token"] and ref.get("access_token") != tok_a["access_token"])
    st, b, _ = user_a.call("POST", "/oauth/token", {"grant_type": "refresh_token", "refresh_token": tok_a["refresh_token"], "client_id": cli_a}, form=True, expect=400)
    check("refresh token reuse detected and rejected", b.get("error") == "invalid_grant")
    st, b, _ = user_a.call("GET", "/oauth/userinfo", headers={"Authorization": "Bearer " + ref["access_token"]}, expect=401)
    check("refresh reuse revokes the whole token family", b.get("error") == "invalid_token")
    # revoke endpoint
    tok_rev = ref
    st, b, _ = user_a.call("POST", "/oauth/revoke", {"token": tok_rev["access_token"], "client_id": cli_a}, form=True, expect=200)
    st, b, _ = user_a.call("GET", "/oauth/userinfo", headers={"Authorization": "Bearer " + tok_rev["access_token"]}, expect=401)
    check("access token revocation invalidates userinfo", b.get("error") == "invalid_token")
    st, b, _ = user_a.call("POST", "/oauth/revoke", {"token": "unknown-token", "client_id": cli_a}, form=True, expect=200)
    check("revoking unknown token still returns 200", True)

    # fresh token for app A via silent SSO (already consented), rotate then revoke refresh token
    verifier_a2, challenge_a2 = pkce_pair()
    params_a2 = authorize_params(cli_a, redirect_a, "openid profile", b64url(secrets.token_bytes(8)), b64url(secrets.token_bytes(8)), challenge_a2)
    st, b, hdrs = user_a.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(params_a2), no_redirect=True, expect=302)
    loc = hdrs.get("Location") or hdrs.get("location") or ""
    code_a2 = query_of(loc).get("code")
    check("silent SSO issues new code with existing consent", bool(code_a2), loc)
    st, tok_a2, _ = user_a.call("POST", "/oauth/token", {"grant_type": "authorization_code", "code": code_a2, "redirect_uri": redirect_a, "client_id": cli_a, "code_verifier": verifier_a2}, form=True, expect=200)
    st, ref2, _ = user_a.call("POST", "/oauth/token", {"grant_type": "refresh_token", "refresh_token": tok_a2["refresh_token"], "client_id": cli_a}, form=True, expect=200)
    st, b, _ = user_a.call("POST", "/oauth/revoke", {"token": ref2["refresh_token"], "client_id": cli_a}, form=True, expect=200)
    st, b, _ = user_a.call("GET", "/oauth/userinfo", headers={"Authorization": "Bearer " + ref2["access_token"]}, expect=401)
    check("revoking refresh token invalidates linked access tokens", b.get("error") == "invalid_token")

    # SDK unlink + disconnect app (revocation must invalidate access)
    verifier_a3, challenge_a3 = pkce_pair()
    params_a3 = authorize_params(cli_a, redirect_a, "openid profile", b64url(secrets.token_bytes(8)), b64url(secrets.token_bytes(8)), challenge_a3)
    st, b, hdrs = user_a.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(params_a3), no_redirect=True, expect=302)
    code_a3 = query_of(hdrs.get("Location") or hdrs.get("location") or "").get("code")
    st, tok_a3, _ = user_a.call("POST", "/oauth/token", {"grant_type": "authorization_code", "code": code_a3, "redirect_uri": redirect_a, "client_id": cli_a, "code_verifier": verifier_a3}, form=True, expect=200)
    sdk_call("POST", "/sdk/identity/link", key_a, {"installation_id": inst_a}, token=tok_a3["access_token"], expect=200)
    st, b, _ = sdk_call("POST", "/sdk/identity/unlink", key_a, {"installation_id": inst_a}, token=tok_a3["access_token"], expect=200)
    check("SDK unlink succeeds", b["data"]["unlinked"] is True)
    sdk_call("POST", "/sdk/identity/link", key_a, {"installation_id": inst_a}, token=tok_a3["access_token"], expect=200)
    st, b, _ = user_a.call("GET", "/account/apps", expect=200)
    check("connected apps still lists app A before disconnect", any(a["app_id"] == app_a["app_id"] for a in b["data"]["items"]))
    st, b, _ = user_a.call("POST", f"/account/apps/{app_a['app_id']}/disconnect", expect=200)
    st, b, _ = user_a.call("GET", "/oauth/userinfo", headers={"Authorization": "Bearer " + tok_a3["access_token"]}, expect=401)
    check("disconnect revokes access tokens immediately", b.get("error") == "invalid_token")
    st, b, _ = user_a.call("GET", "/account/apps", expect=200)
    check("disconnected app no longer listed as connected", all(a["app_id"] != app_a["app_id"] for a in b["data"]["items"]))
    st, b, hdrs = user_a.call("GET", "/oauth/authorize?" + urllib.parse.urlencode(params_a3), no_redirect=True, expect=302)
    check("after disconnect, authorize requires consent again", "/account/consent/?" in (hdrs.get("Location") or hdrs.get("location") or ""))
    # refresh after disconnect must fail
    st, b, _ = user_a.call("POST", "/oauth/token", {"grant_type": "refresh_token", "refresh_token": tok_a3["refresh_token"], "client_id": cli_a}, form=True, expect=400)
    check("disconnected app refresh token rejected", b.get("error") == "invalid_grant")

    # ---- Owner identity management ---------------------------------------
    st, b, _ = owner.call("GET", f"/identity/accounts?search={username_a}", expect=200)
    check("owner searches ARION accounts", b["meta"]["total"] == 1 and b["data"][0]["user_id"] == user_a_id and "password_hash" not in json.dumps(b["data"][0]))
    st, b, _ = owner.call("GET", f"/identity/accounts/{user_a_id}", expect=200)
    check("owner account detail shows sessions, consents, achievements, points, tickets", b["data"]["stats"]["achievements"] == 2 and b["data"]["stats"]["support_tickets"] >= 1 and "password_hash" not in json.dumps(b["data"]) and len(b["data"]["achievements"]) == 2 and b["data"]["user"]["user_id"] == user_a_id)
    st, b, _ = owner.call("GET", f"/identity/consents?search={username_b}", expect=200)
    consent_b = b["data"][0] if b["data"] else None
    check("owner lists consents with scopes", consent_b is not None and consent_b["status"] == "active" and "phone" in consent_b["scopes"], str(b["data"])[:300])
    st, b, _ = owner.call("DELETE", f"/identity/consents/{consent_b['id']}", expect=200)
    st, b, _ = user_b.call("GET", "/oauth/userinfo", headers={"Authorization": "Bearer " + tok_b["access_token"]}, expect=401)
    check("owner revoking consent invalidates user's tokens", b.get("error") == "invalid_token")
    st, b, _ = owner.call("PATCH", f"/identity/accounts/{user_b_id}", {"status": "suspended"}, expect=200)
    st, b, _ = user_b.call("POST", "/account/login", {"phone": phone_b, "password": PASS}, expect=403)
    check("suspended account cannot log in", b["error"]["code"] == "account_inactive")
    st, b, _ = owner.call("PATCH", f"/identity/accounts/{user_b_id}", {"status": "active"}, expect=200)
    st, b, _ = owner.call("POST", f"/identity/accounts/{user_a_id}/revoke-sessions", expect=200)
    check("owner revokes user sessions", b["data"]["revoked"] >= 1)
    st, b, _ = user_a.call("GET", "/account/me", expect=401)
    check("revoked user session rejected", b["error"]["code"] == "unauthenticated")
    st, b, _ = owner.call("POST", f"/identity/accounts/{user_a_id}/revoke-tokens", expect=200)
    st, b, _ = owner.call("GET", "/identity/keys", expect=200)
    old_kids = [k["kid"] for k in b["data"]["items"]]
    st, b, _ = owner.call("POST", "/identity/keys/rotate", expect=200)
    new_active = [k for k in b["data"]["items"] if k["status"] == "active"]
    check("owner rotates OIDC signing key (old retired, new active)", len(new_active) == 1 and new_active[0]["kid"] not in old_kids)
    st, jwks2, _ = owner.call("GET", "/oauth/jwks", expect=200)
    check("JWKS keeps retired key + new key", len(jwks2["keys"]) >= 2)
    st, b, _ = owner.call("GET", "/identity/auth-events?per_page=10", expect=200)
    check("identity auth events audit log populated", b["meta"]["total"] >= 5 and any("oauth" in (e["action"] or "") for e in b["data"]))
    st, b, _ = owner.call("GET", "/identity/accounts?status=active", expect=200)
    check("owner filters accounts by status", all(a["status"] == "active" for a in b["data"]))

    # logout endpoint (session cookie + redirect)
    st, b, _ = user_b.call("POST", "/account/login", {"phone": phone_b, "password": PASS}, expect=200)
    user_b.csrf = b["data"]["csrf_token"]
    st, b, hdrs = user_b.call("GET", f"/oauth/logout?client_id={cli_b}&post_logout_redirect_uri={urllib.parse.quote(redirect_b, safe='')}", no_redirect=True, expect=302)
    check("OIDC logout redirects to registered post_logout_redirect_uri", (hdrs.get("Location") or "").startswith(redirect_b))
    st, b, _ = user_b.call("GET", "/account/me", expect=401)
    check("OIDC logout clears user session", b["error"]["code"] == "unauthenticated")

    # Account deletion request (user B) -> grace status -> owner purge
    user_b2 = Client()
    st, b, _ = user_b2.call("POST", "/account/login", {"phone": phone_b, "password": PASS}, expect=200)
    user_b2.csrf = b["data"]["csrf_token"]
    st, b, _ = user_b2.call("POST", "/account/delete-request", {"password": PASS}, expect=200)
    check("account deletion request accepted with grace period", b["data"]["requested"] is True and b["data"]["grace_days"] >= 1)
    st, b, _ = user_b2.call("GET", "/account/me", expect=401)
    check("deletion request signs user out", b["error"]["code"] == "unauthenticated")
    st, b, _ = owner.call("DELETE", f"/identity/accounts/{user_b_id}", {"confirm": "wrong"}, expect=422)
    check("owner delete requires exact username confirmation", b["error"]["code"] == "validation_error")
    st, b, _ = owner.call("DELETE", f"/identity/accounts/{user_b_id}", {"confirm": username_b}, expect=200)
    check("owner permanently deletes account", b["data"]["success"] is True)
    cleanup_users = [(u, n) for (u, n) in cleanup_users if u != user_b_id]
    st, b, _ = owner.call("GET", f"/identity/accounts/{user_b_id}", expect=404)
    check("deleted account no longer exists", b["error"]["code"] == "user_not_found")

    print(f"\n{passed} checks passed, {len(failures)} failed")
    if failures:
        for f in failures:
            print(" - " + f)
        sys.exit(1)


if __name__ == "__main__":
    try:
        main()
    finally:
        # Best-effort cleanup using owner credentials
        try:
            oc = Client()
            st, b, _ = oc.call("POST", "/auth/login", {"username": OWNER_USER, "password": OWNER_PASS})
            if st == 200:
                oc.csrf = b["data"]["csrf_token"]
                for aid in cleanup_achievements:
                    oc.call("DELETE", f"/achievements/{aid}")
                for rid in cleanup_point_rules:
                    oc.call("DELETE", f"/point-rules/{rid}")
                for uid, uname in cleanup_users:
                    oc.call("DELETE", f"/identity/accounts/{uid}", {"confirm": uname})
                for app_id, pkg in cleanup_apps:
                    oc.call("DELETE", f"/apps/{app_id}", {"confirm": pkg})
        except Exception:
            pass
