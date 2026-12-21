#!/usr/bin/env python3
"""Verify that every implemented API route is documented in docs/openapi.yaml and vice versa."""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ROUTES = ROOT / "backend" / "routes" / "api.php"
OPENAPI = ROOT / "docs" / "openapi.yaml"


def implemented_routes():
    text = ROUTES.read_text(encoding="utf-8")
    routes = set()
    for m in re.finditer(r"\$router->(get|post|put|patch|delete)\('([^']+)'", text):
        routes.add((m.group(1).upper(), m.group(2)))
    return routes


def documented_operations():
    try:
        import yaml  # type: ignore
    except ImportError:
        print("PyYAML is required: pip install pyyaml", file=sys.stderr)
        sys.exit(2)
    spec = yaml.safe_load(OPENAPI.read_text(encoding="utf-8"))
    base = ""
    servers = spec.get("servers") or []
    if servers:
        base = servers[0].get("url", "").removeprefix("/api/v1").rstrip("/")
    ops = set()
    errors = []
    for path, item in (spec.get("paths") or {}).items():
        if not isinstance(item, dict):
            errors.append(f"path {path} is not an object")
            continue
        for method, op in item.items():
            if method.lower() not in ("get", "post", "put", "patch", "delete"):
                continue
            if not isinstance(op, dict) or "responses" not in op or "operationId" not in op:
                errors.append(f"{method.upper()} {path} missing operationId/responses")
            ops.add((method.upper(), path))
    return ops, errors


def main():
    impl = implemented_routes()
    documented, errors = documented_operations()
    missing_docs = sorted(impl - documented)
    missing_impl = sorted(documented - impl)
    # Missing markdown files referenced by the documentation catalog
    docs_service = (ROOT / "backend" / "src" / "Services" / "DocsService.php").read_text(encoding="utf-8")
    files = re.findall(r"'file' => '([^']+)'", docs_service)
    missing_files = [f for f in files if not (ROOT / "docs" / f).exists()]

    print(f"implemented routes: {len(impl)}")
    print(f"documented operations: {len(documented)}")
    if missing_docs:
        print("Undocumented implemented routes:")
        for m, p in missing_docs:
            print(f"  - {m} {p}")
    if missing_impl:
        print("Documented operations without a route:")
        for m, p in missing_impl:
            print(f"  - {m} {p}")
    for e in errors:
        print("OpenAPI issue:", e)
    if missing_files:
        print("Missing documentation files:", ", ".join(missing_files))
    else:
        print(f"All {len(files)} catalog documentation files exist.")
    if missing_docs or missing_impl or errors or missing_files:
        sys.exit(1)
    print("OpenAPI and routes are in sync.")


if __name__ == "__main__":
    main()
