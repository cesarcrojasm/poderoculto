"""One-off maintenance script: replace the uploaded charm (dije) photos in
Supabase Storage with white-background versions, without touching the
originals in images/otros dijes.

Usage:
    python scripts/replace_charm_images.py --dry-run   # show the plan only
    python scripts/replace_charm_images.py              # perform the upload + DB update

Requires SUPABASE_URL / SUPABASE_ANON_KEY (or frontend/.env.local for local
one-off use) plus SUPABASE_ADMIN_EMAIL / SUPABASE_ADMIN_PASSWORD env vars set
to an admin account (no defaults are hardcoded here on purpose).
"""
import argparse
import json
import mimetypes
import os
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
WHITENED_DIR = REPO_ROOT / "images" / "otros dijes fondo blanco"
ENV_LOCAL = REPO_ROOT / "frontend" / ".env.local"


def load_env_local():
    values = {}
    if ENV_LOCAL.exists():
        for line in ENV_LOCAL.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            values[key.strip()] = value.strip()
    return values


def request_json(url, method="GET", headers=None, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    with urllib.request.urlopen(req) as resp:
        raw = resp.read()
        return resp.status, (json.loads(raw) if raw else None)


def request_raw(url, method="GET", headers=None, body=None):
    req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    with urllib.request.urlopen(req) as resp:
        return resp.status, resp.read()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    env = load_env_local()
    supabase_url = os.environ.get("SUPABASE_URL") or env.get("VITE_SUPABASE_URL")
    anon_key = os.environ.get("SUPABASE_ANON_KEY") or env.get("VITE_SUPABASE_ANON_KEY")
    admin_email = os.environ.get("SUPABASE_ADMIN_EMAIL")
    admin_password = os.environ.get("SUPABASE_ADMIN_PASSWORD")

    if not supabase_url or not anon_key:
        print("Missing SUPABASE_URL / SUPABASE_ANON_KEY (and no frontend/.env.local found).", file=sys.stderr)
        sys.exit(1)

    if not admin_email or not admin_password:
        print(
            "Set SUPABASE_ADMIN_EMAIL and SUPABASE_ADMIN_PASSWORD env vars "
            "to an admin account before running this script.",
            file=sys.stderr,
        )
        sys.exit(1)

    if not WHITENED_DIR.exists():
        print(f"Whitened images directory not found: {WHITENED_DIR}", file=sys.stderr)
        sys.exit(1)

    status, auth = request_json(
        f"{supabase_url}/auth/v1/token?grant_type=password",
        method="POST",
        headers={"apikey": anon_key, "Content-Type": "application/json"},
        body={"email": admin_email, "password": admin_password},
    )
    if status != 200 or not auth.get("access_token"):
        print(f"Auth failed: {status} {auth}", file=sys.stderr)
        sys.exit(1)
    access_token = auth["access_token"]
    auth_headers = {"apikey": anon_key, "Authorization": f"Bearer {access_token}"}

    status, rows = request_json(
        f"{supabase_url}/rest/v1/dijes?select=id,nombre,imagen_url,disponible",
        headers=auth_headers,
    )
    if status != 200:
        print(f"Failed to load dijes: {status} {rows}", file=sys.stderr)
        sys.exit(1)

    def filename_from_url(url):
        return urllib.parse.unquote(url.rsplit("/", 1)[-1])

    def storage_path_from_url(url):
        match = re.search(r"/storage/v1/object/public/productos/([^?#]+)", url)
        return urllib.parse.unquote(match.group(1)) if match else None

    whitened_by_suffix = {}
    for path in WHITENED_DIR.glob("*.jpg"):
        whitened_by_suffix[path.stem] = path

    # The admin panel sanitizes the uploaded filename with `.replace(/[^\w.-]/g, '-')`,
    # turning "WhatsApp Image 2026-11-30 at 10.18.02 PM (3).jpeg" into
    # "WhatsApp-Image-2026-11-30-at-10.18.02-PM--3-.jpeg" (date/time dashes survive,
    # spaces and parens become extra dashes). Reverse that with a targeted regex
    # instead of a blind dash-to-space replace, which would also break the date.
    SANITIZED_NAME_RE = re.compile(
        r"^WhatsApp-Image-(\d{4}-\d{2}-\d{2})-at-(\d{2}\.\d{2}\.\d{2})-(AM|PM)(?:--(\d+)-)?$"
    )

    def find_whitened(original_filename):
        stem = original_filename.rsplit(".", 1)[0]
        stem = re.sub(r"^[0-9a-fA-F-]{36}-", "", stem)
        match = SANITIZED_NAME_RE.match(stem)
        if not match:
            return None
        date, time, meridiem, number = match.groups()
        original_stem = f"WhatsApp Image {date} at {time} {meridiem}"
        if number:
            original_stem += f" ({number})"
        return whitened_by_suffix.get(original_stem)

    plan = []
    for row in rows:
        url = row.get("imagen_url")
        if not url:
            continue
        original_name = filename_from_url(url)
        whitened_path = find_whitened(original_name)
        old_storage_path = storage_path_from_url(url)
        plan.append({
            "id": row["id"],
            "nombre": row["nombre"],
            "old_url": url,
            "old_storage_path": old_storage_path,
            "whitened_path": whitened_path,
        })

    missing = [item for item in plan if item["whitened_path"] is None]
    matched = [item for item in plan if item["whitened_path"] is not None]

    print(f"Matched {len(matched)} / {len(plan)} dijes rows to a whitened image.")
    for item in matched:
        print(f"  - {item['nombre']!r:35s} -> {item['whitened_path'].name}")
    if missing:
        print("Unmatched rows (left untouched):")
        for item in missing:
            print(f"  - {item['nombre']!r:35s} (url: {item['old_url']})")

    if args.dry_run:
        print("\nDry run only; no uploads or DB updates performed.")
        return

    bucket_headers_base = {"apikey": anon_key, "Authorization": f"Bearer {access_token}"}
    successes = 0
    failures = 0
    for item in matched:
        whitened_path = item["whitened_path"]
        new_object_path = f"personalizacion/dijes/{item['id']}/{whitened_path.name}"
        content = whitened_path.read_bytes()
        content_type = mimetypes.guess_type(whitened_path.name)[0] or "image/jpeg"
        upload_url = f"{supabase_url}/storage/v1/object/productos/{urllib.parse.quote(new_object_path)}"
        try:
            status, _ = request_raw(
                upload_url,
                method="POST",
                headers={**bucket_headers_base, "Content-Type": content_type, "x-upsert": "true"},
                body=content,
            )
            if status not in (200, 201):
                raise RuntimeError(f"upload status {status}")

            new_public_url = f"{supabase_url}/storage/v1/object/public/productos/{new_object_path}"
            status, body = request_json(
                f"{supabase_url}/rest/v1/dijes?id=eq.{urllib.parse.quote(str(item['id']))}",
                method="PATCH",
                headers={**bucket_headers_base, "Content-Type": "application/json", "Prefer": "return=minimal"},
                body={"imagen_url": new_public_url},
            )
            if status not in (200, 204):
                raise RuntimeError(f"db update status {status} {body}")

            if item["old_storage_path"]:
                request_raw(
                    f"{supabase_url}/storage/v1/object/productos",
                    method="DELETE",
                    headers={**bucket_headers_base, "Content-Type": "application/json"},
                    body=json.dumps({"prefixes": [item["old_storage_path"]]}).encode("utf-8"),
                )

            print(f"OK: {item['nombre']} -> {new_public_url}")
            successes += 1
        except Exception as exc:  # noqa: BLE001 - surface any failure per-row and continue
            print(f"FAILED: {item['nombre']}: {exc}", file=sys.stderr)
            failures += 1

    print(f"\nDone. {successes} succeeded, {failures} failed.")


if __name__ == "__main__":
    main()
