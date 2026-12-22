#!/usr/bin/env python3
"""Deploy ARION to the Amiraligrr shared host (PHP + SQL only) via FTPS.

The script reads deployment credentials from passes.txt (git-ignored) at runtime.
No secrets are stored in this file or printed to output.

Usage:
  python3 scripts/deploy_shared.py [--skip-build] [--skip-frontend] [--skip-install]
"""
from __future__ import annotations

import argparse
import ftplib
import http.cookiejar
import io
import json
import os
import re
import secrets
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PASSES = ROOT / "passes.txt"


def parse_passes():
    txt = PASSES.read_text(encoding="utf-8")
    domain_m = re.search(r"sub domain:\s*(\S+)", txt)
    db_part = txt.split("db:")[1].split("ftp:")[0]
    ftp_part = txt.split("ftp:")[1]
    owner_part = ftp_part.split("user:", 1)[1] if "user:" in ftp_part else ""
    db_user = re.search(r"User:\s*(\S+)", db_part).group(1)
    db_name = re.search(r"Database:\s*(\S+)", db_part).group(1)
    db_pass = re.search(r"pass:\s*(\S+)", db_part).group(1)
    ftp_user = re.search(r"([\w.+-]+@[\w.-]+)", ftp_part).group(1)
    ftp_pass = re.search(r"pass:\s*(\S+)", ftp_part).group(1)
    owner_user = re.search(r"user:\s*(\S+)", "user:" + owner_part).group(1)
    owner_pass = re.search(r"pass:\s*(\S+)", "user:" + owner_part).group(1)
    return {
        "domain": domain_m.group(1) if domain_m else "arion.amiraligrr.ir",
        "db_user": db_user,
        "db_name": db_name,
        "db_pass": db_pass,
        "ftp_user": ftp_user,
        "ftp_pass": ftp_pass,
        "owner_user": owner_user,
        "owner_pass": owner_pass,
    }


class Ftp:
    def __init__(self, host: str, user: str, password: str):
        self.host, self.user, self.password = host, user, password
        self.ftp: ftplib.FTP_TLS | None = None
        self.connect()

    def connect(self):
        ctx = ssl._create_unverified_context()
        ftp = ftplib.FTP_TLS(context=ctx)
        ftp.connect(self.host, 21, timeout=40)
        ftp.auth()
        ftp.login(self.user, self.password)
        ftp.prot_p()
        ftp.set_pasv(True)
        self.ftp = ftp

    def ensure_dir(self, path: str):
        parts = [p for p in path.strip("/").split("/") if p]
        cur = ""
        for part in parts:
            cur += "/" + part
            try:
                self.ftp.mkd(cur)
            except ftplib.error_perm:
                pass

    def upload_bytes(self, data: bytes, remote: str, retries: int = 3):
        remote = "/" + remote.lstrip("/")
        last_err = None
        for attempt in range(retries):
            try:
                if self.ftp is None:
                    self.connect()
                self.ftp.storbinary(f"STOR {remote}", io.BytesIO(data), blocksize=65536)
                return
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                try:
                    if self.ftp:
                        self.ftp.close()
                except Exception:  # noqa: BLE001
                    pass
                self.ftp = None
                time.sleep(1.2 * (attempt + 1))
        raise RuntimeError(f"FTP upload failed for {remote}: {last_err}")

    def upload_file(self, local: Path, remote: str):
        self.ensure_dir("/".join(remote.split("/")[:-1]))
        self.upload_bytes(local.read_bytes(), remote)

    def retr(self, remote: str) -> bytes | None:
        remote = "/" + remote.lstrip("/")
        for attempt in range(2):
            try:
                if self.ftp is None:
                    self.connect()
                buf = io.BytesIO()
                self.ftp.retrbinary(f"RETR {remote}", buf.write)
                return buf.getvalue()
            except ftplib.error_perm:
                return None
            except Exception:  # noqa: BLE001
                self.ftp = None
                time.sleep(1)
        return None

    def delete(self, remote: str):
        try:
            if self.ftp:
                self.ftp.delete("/" + remote.lstrip("/"))
        except Exception:  # noqa: BLE001
            pass


ROOT_HTACCESS = """DirectoryIndex index.html
ErrorDocument 404 /404.html

<IfModule mod_rewrite.c>
    RewriteEngine On
    RewriteCond %{HTTPS} !=on
    RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
    # Legacy owner dashboard paths → /owner/*
    RewriteRule ^(apps|analytics|users|dynamic-data|ads|our-apps|remote-config|api-sdk|security|docs|settings|system)(/.*)?$ /owner/$1$2 [R=301,L,QSA]
    # OpenID Connect discovery at the site root (issuer = ARION_PUBLIC_URL)
    RewriteRule ^\\.well-known/openid-configuration$ /api/v1/.well-known/openid-configuration [L,QSA]
</IfModule>

<IfModule mod_headers.c>
    Header always set X-Content-Type-Options "nosniff"
    Header always set X-Frame-Options "SAMEORIGIN"
    Header always set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>

<IfModule mod_authz_core.c>
    <FilesMatch "^\\.[^.]">
        Require all denied
    </FilesMatch>
</IfModule>
"""


def run(cmd, cwd=None):
    print("$", " ".join(cmd))
    subprocess.run(cmd, cwd=cwd, check=True)


def build_frontend():
    env = dict(os.environ, ARION_STATIC_EXPORT="true")
    run(["npx", "next", "build"], cwd=str(ROOT / "frontend"))
    # (env is set through os.environ for the subprocess)
    return


def http_json(url: str, opener=None, method="GET", body=None, timeout=40):
    headers = {"Accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    op = opener or urllib.request.build_opener()
    try:
        resp = op.open(req, timeout=timeout)
        return resp.status, json.loads(resp.read().decode() or "null")
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode(errors="replace")
        try:
            return exc.code, json.loads(raw)
        except Exception:  # noqa: BLE001
            return exc.code, {"raw": raw[:300]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-build", action="store_true")
    parser.add_argument("--skip-frontend", action="store_true")
    parser.add_argument("--skip-install", action="store_true")
    parser.add_argument("--docroot", default=os.environ.get("ARION_DOCROOT", ""), help="Absolute document root on the server (auto-detected when omitted)")
    args = parser.parse_args()

    creds = parse_passes()
    domain = creds["domain"]
    base_url = f"https://{domain}"
    docroot = args.docroot.rstrip("/")

    if not args.skip_build and not args.skip_frontend:
        print("== Building static dashboard ==")
        env = dict(os.environ, ARION_STATIC_EXPORT="true")
        print("$ npx next build (ARION_STATIC_EXPORT=true)")
        subprocess.run(["npx", "next", "build"], cwd=str(ROOT / "frontend"), env=env, check=True)
    out_dir = ROOT / "frontend" / "out"
    if not (out_dir / "index.html").exists():
        raise SystemExit("frontend/out is missing; build the dashboard first.")

    print(f"== Connecting to FTP {domain} ==")
    ftp = Ftp(domain, creds["ftp_user"], creds["ftp_pass"])

    # Preserve existing secrets on redeploy.
    existing_env_raw = ftp.retr("backend/.env")
    old_env = {}
    if existing_env_raw:
        for line in existing_env_raw.decode("utf-8", errors="ignore").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                old_env[k.strip()] = v.strip()
    app_key = old_env.get("ARION_APP_KEY") or secrets.token_hex(32)
    cron_key = old_env.get("ARION_CRON_KEY") or secrets.token_hex(24)

    # Optional local git-ignored .env can supply credentials via environment or file; never printed.
    local_env = {}
    local_env_path = ROOT / ".env"
    if local_env_path.is_file():
        for line in local_env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                local_env[k.strip()] = v.strip()
    sms_values = {}
    for sms_key in ("MELIPAYAMAK_API_KEY", "MELIPAYAMAK_FROM", "MELIPAYAMAK_USERNAME", "MELIPAYAMAK_PASSWORD", "MELIPAYAMAK_BODY_ID"):
        value = os.environ.get(sms_key) or local_env.get(sms_key) or old_env.get(sms_key) or ""
        value = value.strip()
        if value:
            sms_values[sms_key] = value

    if not docroot:
        # Reuse paths from an existing deployment, otherwise discover the absolute docroot with a one-time probe.
        old_upload = old_env.get("ARION_UPLOAD_PATH", "")
        old_backup = old_env.get("ARION_BACKUP_PATH", "")
        if old_upload.endswith("/uploads") and old_backup.endswith("/backend/storage/backups"):
            docroot = old_upload[: -len("/uploads")]
        else:
            probe_name = f"_arion_probe_{secrets.token_hex(4)}.php"
            ftp.upload_bytes(b"<?php header('Content-Type: text/plain'); echo __DIR__;", probe_name)
            try:
                with urllib.request.urlopen(f"{base_url}/{probe_name}", timeout=30) as resp:
                    docroot = resp.read().decode("utf-8", errors="ignore").strip().rstrip("/")
            finally:
                ftp.delete(probe_name)
        if not docroot.startswith("/"):
            raise SystemExit("Unable to detect docroot; pass --docroot or set ARION_DOCROOT.")

    env_lines = [
        f"ARION_APP_KEY={app_key}",
        "ARION_ENV=production",
        "ARION_DEBUG=false",
        f"ARION_PUBLIC_URL={base_url}",
        f"ARION_API_BASE_URL={base_url}/api/v1",
        "ARION_SDK_VERSION=1.0.0",
        "ARION_COOKIE_SECURE=true",
        "ARION_SESSION_HOURS=24",
        "ARION_CORS_ORIGIN=",
        f"ARION_CRON_KEY={cron_key}",
        "DB_HOST=localhost",
        "DB_PORT=3306",
        f"DB_NAME={creds['db_name']}",
        f"DB_USER={creds['db_user']}",
        f"DB_PASSWORD={creds['db_pass']}",
        f"ARION_OWNER_USERNAME={creds['owner_user']}",
        f"ARION_OWNER_PASSWORD={creds['owner_pass']}",
        "ARION_OWNER_NAME=Amiraligrr",
        "ARION_OWNER_EMAIL=",
        f"ARION_UPLOAD_PATH={docroot}/uploads",
        f"ARION_BACKUP_PATH={docroot}/backend/storage/backups",
        "ARION_DOCS_PATH=docs",
        f"ARION_SUPPORT_PATH={docroot}/backend/storage/support",
        "ARION_USER_SESSION_HOURS=" + old_env.get("ARION_USER_SESSION_HOURS", "720"),
        "ARION_OAUTH_ACCESS_TTL=" + old_env.get("ARION_OAUTH_ACCESS_TTL", "900"),
        "ARION_OAUTH_REFRESH_TTL_DAYS=" + old_env.get("ARION_OAUTH_REFRESH_TTL_DAYS", "30"),
        "ARION_SMS_PROVIDER=melipayamak",
        "SMS_DRIVER=melipayamak",
        "ARION_MAX_BODY_KB=" + old_env.get("ARION_MAX_BODY_KB", "2048"),
        "ARION_TRUST_PROXY=" + old_env.get("ARION_TRUST_PROXY", "false"),
    ]
    # Real MeliPayamak credentials come from runtime environment / remote old env and are never printed.
    for sms_key, sms_val in sms_values.items():
        env_lines.append(f"{sms_key}={sms_val}")

    print("== Uploading backend ==")
    ftp.ensure_dir("/backend/storage/backups")
    ftp.ensure_dir("/backend/storage/support")
    ftp.ensure_dir("/uploads")
    backend_root = ROOT / "backend"
    backend_files = []
    for base in ["src", "routes", "database", "bin"]:
        for path in sorted((backend_root / base).rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts:
                backend_files.append(path)
    for extra in [".htaccess", "composer.json"]:
        p = backend_root / extra
        if p.exists():
            backend_files.append(p)
    for path in backend_files:
        rel = path.relative_to(backend_root).as_posix()
        ftp.upload_file(path, f"backend/{rel}")
    print(f"   uploaded {len(backend_files)} backend files")

    # Docs (if present)
    docs_dir = ROOT / "docs"
    doc_count = 0
    if docs_dir.exists():
        for path in sorted(docs_dir.iterdir()):
            if path.is_file() and path.suffix in (".md", ".yaml", ".yml"):
                ftp.upload_file(path, f"backend/docs/{path.name}")
                doc_count += 1
    print(f"   uploaded {doc_count} documentation files")

    ftp.upload_bytes(("\n".join(env_lines) + "\n").encode(), "backend/.env")
    ftp.upload_bytes(b"", "backend/storage/backups/.gitkeep")
    ftp.upload_bytes(b"", "backend/storage/support/.gitkeep")
    ftp.upload_bytes(b"", "uploads/.gitkeep")

    print("== Uploading API front controller ==")
    ftp.upload_file(backend_root / "public" / "index.php", "api/index.php")
    ftp.upload_file(backend_root / "public" / ".htaccess", "api/.htaccess")
    ftp.upload_file(backend_root / "public" / "uploads" / ".htaccess", "uploads/.htaccess")
    ftp.upload_bytes(ROOT_HTACCESS.encode(), ".htaccess")

    if not args.skip_frontend:
        print("== Uploading static dashboard ==")
        count = 0
        for path in sorted(out_dir.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(out_dir).as_posix()
            if rel.startswith(".") or rel.endswith(".map"):
                continue
            ftp.upload_file(path, rel)
            count += 1
        print(f"   uploaded {count} frontend files")

    if not args.skip_install:
        print("== Running migrations and owner bootstrap ==")
        token = secrets.token_hex(12)
        setup_name = f"_arion_setup_{secrets.token_hex(4)}.php"
        setup_php = f"""<?php
if ((($_GET['key'] ?? '') !== '{token}')) {{ http_response_code(404); exit; }}
require __DIR__ . '/backend/src/bootstrap.php';
header('Content-Type: application/json');
try {{
    $ran = \\Arion\\Core\\Migrator::migrate();
    $owner = 'exists';
    if (\\Arion\\Services\\AuthService::ownerCount() === 0) {{
        \\Arion\\Services\\AuthService::createOwner(
            (string) \\Arion\\Core\\Env::get('ARION_OWNER_USERNAME', 'owner'),
            (string) \\Arion\\Core\\Env::get('ARION_OWNER_NAME', 'Amiraligrr'),
            (string) \\Arion\\Core\\Env::get('ARION_OWNER_PASSWORD', ''),
            \\Arion\\Core\\Env::get('ARION_OWNER_EMAIL') ?: null
        );
        $owner = 'created';
    }}
    $backupDir = (string) \\Arion\\Core\\Env::get('ARION_BACKUP_PATH', '');
    $uploadDir = (string) \\Arion\\Core\\Env::get('ARION_UPLOAD_PATH', '');
    $supportDir = (string) \\Arion\\Core\\Env::get('ARION_SUPPORT_PATH', '');
    @mkdir($backupDir, 0770, true);
    @mkdir($uploadDir, 0775, true);
    @mkdir($supportDir, 0770, true);
    @file_put_contents($backupDir . '/.gitkeep', '');
    @file_put_contents($supportDir . '/.gitkeep', '');
    $sms = ['provider' => \\Arion\\Services\\SmsService::provider(), 'configured' => \\Arion\\Services\\SmsService::isConfigured()];
    echo json_encode(['ok' => true, 'migrations' => $ran, 'owner' => $owner, 'backup_writable' => is_writable($backupDir), 'upload_writable' => is_writable($uploadDir), 'support_writable' => $supportDir === '' || is_writable($supportDir), 'sms' => $sms]);
}} catch (Throwable $e) {{
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => $e->getMessage()]);
}}
"""
        ftp.upload_bytes(setup_php.encode(), setup_name)
        try:
            status, result = http_json(f"{base_url}/{setup_name}?key={token}")
            print("   setup response:", status, json.dumps(result)[:400])
            if not result.get("ok"):
                raise SystemExit("Remote setup failed")
        finally:
            ftp.delete(setup_name)

        # Trigger the scheduled jobs endpoint once.
        status, result = http_json(f"{base_url}/api/v1/cron/run?key={cron_key}")
        print("   cron response:", status, json.dumps(result)[:200])

    print("== Verifying deployment ==")
    # Health
    status, health = http_json(f"{base_url}/api/v1/health")
    print("   health:", status, json.dumps(health)[:200])
    # Public pages
    for path in ["/", "/login/", "/owner/", "/account/login/", "/portal/", "/api/v1/openapi.yaml", "/.well-known/openid-configuration"]:
        try:
            req = urllib.request.Request(base_url + path, headers={"User-Agent": "arion-deploy-check"})
            resp = urllib.request.urlopen(req, timeout=30)
            print(f"   GET {path} -> {resp.status} ({len(resp.read())} bytes)")
        except urllib.error.HTTPError as exc:
            print(f"   GET {path} -> {exc.code}")

    # Login + dashboard check
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    status, login = http_json(f"{base_url}/api/v1/auth/login", opener, "POST", {"username": creds["owner_user"], "password": creds["owner_pass"]})
    print("   login:", status, "ok" if status == 200 else json.dumps(login)[:200])
    if status == 200:
        csrf = login["data"]["csrf_token"]
        status, overview = http_json(f"{base_url}/api/v1/dashboard/overview", opener)
        print("   overview:", status, "apps=", overview.get("data", {}).get("stats", {}).get("total_apps"))
        # Security probe: backend .env must not be publicly readable.
        try:
            urllib.request.urlopen(f"{base_url}/backend/.env", timeout=20)
            print("   WARNING: backend/.env is publicly readable!")
        except urllib.error.HTTPError as exc:
            print(f"   backend/.env protection: HTTP {exc.code} (good)")

    print("Deployment finished.")


if __name__ == "__main__":
    main()
