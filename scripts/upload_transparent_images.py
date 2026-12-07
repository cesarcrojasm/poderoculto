"""One-off maintenance script: upload the transparent-background PNGs in
images/sin-fondo/{dijes,piedras,bolas} to Supabase Storage, update the
matching dijes / tipos_piedra / bolas_metal row's imagen_url, and clean up
the old Storage object.

Usage:
    python scripts/upload_transparent_images.py --dry-run
    python scripts/upload_transparent_images.py

Run with the dedicated rembg venv or the project venv (no rembg import here).
Requires frontend/.env.local with VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY,
plus the SUPABASE_ADMIN_EMAIL / SUPABASE_ADMIN_PASSWORD env vars set to an
admin account (no defaults are hardcoded here on purpose).
"""
import argparse
import json
import mimetypes
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
IMAGES_DIR = REPO_ROOT / "images" / "sin-fondo"
ENV_LOCAL = REPO_ROOT / "frontend" / ".env.local"

TABLES = {
    "dijes": "dijes",
    "piedras": "tipos_piedra",
    "bolas": "bolas_metal",
}


def load_env_local():
    values = {}
    for line in ENV_LOCAL.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        values[key.strip()] = value.strip()
    return values


def ascii_object_name(filename):
    """Supabase Storage rejects non-ASCII keys (InvalidKey). Strip accents/ñ
    for the remote object name while keeping the local file name untouched."""
    normalized = unicodedata.normalize("NFKD", filename)
    stripped = normalized.encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^A-Za-z0-9._-]", "-", stripped)


def request_json(url, method="GET", headers=None, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    with urllib.request.urlopen(req) as resp:
        raw = resp.read()
        return resp.status, (json.loads(raw) if raw else None)


def request_raw(url, method="GET", headers=None, body=None):
    req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


def storage_path_from_url(url):
    match = re.search(r"/storage/v1/object/public/productos/([^?#]+)", url)
    return urllib.parse.unquote(match.group(1)) if match else None


def load_manifest(folder: str) -> dict:
    """Load the {row_id: {nombre, file, old_url}} manifest written by
    remove_backgrounds.py for this folder. Matching by explicit row id (not
    by guessing it from the filename) avoids ambiguity with non-UUID ids
    such as "cruz" or "cuarzo-rosa" from the original sample catalog."""
    manifest_file = IMAGES_DIR / folder / "manifest.json"
    if not manifest_file.exists():
        return {}
    return json.loads(manifest_file.read_text(encoding="utf-8"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    env = load_env_local()
    supabase_url = env["VITE_SUPABASE_URL"]
    anon_key = env["VITE_SUPABASE_ANON_KEY"]
    admin_email = os.environ.get("SUPABASE_ADMIN_EMAIL")
    admin_password = os.environ.get("SUPABASE_ADMIN_PASSWORD")
    if not admin_email or not admin_password:
        print(
            "Set SUPABASE_ADMIN_EMAIL and SUPABASE_ADMIN_PASSWORD env vars "
            "to an admin account before running this script.",
            file=sys.stderr,
        )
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

    total_matched = 0
    total_uploaded = 0
    total_failed = 0

    for folder, table in TABLES.items():
        status, rows = request_json(
            f"{supabase_url}/rest/v1/{table}?select=id,nombre,imagen_url",
            headers=auth_headers,
        )
        if status != 200:
            print(f"Failed to load {table}: {status} {rows}", file=sys.stderr)
            continue

        manifest = load_manifest(folder)
        print(f"\n== {table}: {len(rows)} rows, {len(manifest)} manifest entries ==")
        for row in rows:
            entry = manifest.get(str(row["id"]))
            if not entry:
                print(f"  SKIP (no transparent file found): {row['nombre']}")
                continue
            local_path = IMAGES_DIR / folder / entry["file"]
            if not local_path.exists():
                print(f"  SKIP (manifest file missing on disk): {row['nombre']} -> {entry['file']}")
                continue
            total_matched += 1
            print(f"  match: {row['nombre']!r:35s} -> {local_path.name}")

            if args.dry_run:
                continue

            safe_name = ascii_object_name(local_path.name)
            new_object_path = f"personalizacion/{folder}/{row['id']}/{safe_name}"
            upload_url = f"{supabase_url}/storage/v1/object/productos/{urllib.parse.quote(new_object_path)}"
            content_type = mimetypes.guess_type(local_path.name)[0] or "image/png"
            try:
                status, upload_body = request_raw(
                    upload_url,
                    method="POST",
                    headers={**auth_headers, "Content-Type": content_type, "x-upsert": "true"},
                    body=local_path.read_bytes(),
                )
                if status not in (200, 201):
                    raise RuntimeError(f"upload status {status}: {upload_body[:300]!r}")

                new_public_url = f"{supabase_url}/storage/v1/object/public/productos/{new_object_path}"
                status, body = request_json(
                    f"{supabase_url}/rest/v1/{table}?id=eq.{urllib.parse.quote(str(row['id']))}",
                    method="PATCH",
                    headers={**auth_headers, "Content-Type": "application/json", "Prefer": "return=minimal"},
                    body={"imagen_url": new_public_url},
                )
                if status not in (200, 204):
                    raise RuntimeError(f"db update status {status} {body}")

                old_path = storage_path_from_url(row.get("imagen_url") or "")
                if old_path and old_path != new_object_path:
                    request_raw(
                        f"{supabase_url}/storage/v1/object/productos",
                        method="DELETE",
                        headers={**auth_headers, "Content-Type": "application/json"},
                        body=json.dumps({"prefixes": [old_path]}).encode("utf-8"),
                    )

                print(f"    OK -> {new_public_url}")
                total_uploaded += 1
            except Exception as exc:  # noqa: BLE001
                print(f"    FAILED: {exc}", file=sys.stderr)
                total_failed += 1

    print(f"\nMatched {total_matched} rows to local transparent files.")
    if args.dry_run:
        print("Dry run only; no uploads or DB updates performed.")
    else:
        print(f"Uploaded {total_uploaded} succeeded, {total_failed} failed.")


if __name__ == "__main__":
    main()
