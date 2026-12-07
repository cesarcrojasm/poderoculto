"""One-off maintenance script: fetch the uploaded photos for dijes, tipos_piedra
and bolas_metal from Supabase, remove their backgrounds with rembg, trim/resize,
and save the results locally for review (no network writes).

Usage:
    python scripts/remove_backgrounds.py

Requires frontend/.env.local with VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
Run with the dedicated rembg venv: .venv-rembg\\Scripts\\python.exe
"""
import argparse
import json
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image
from rembg import remove

REPO_ROOT = Path(__file__).resolve().parent.parent
ENV_LOCAL = REPO_ROOT / "frontend" / ".env.local"
OUT_DIR = REPO_ROOT / "images" / "sin-fondo"
MAX_SIDE = 800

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


def fetch_json(url, headers):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read())


def fetch_bytes(url):
    # Some previously-uploaded object paths contain literal spaces/parentheses;
    # urllib requires those to be percent-encoded before opening the request.
    parsed = urllib.parse.urlsplit(url)
    safe_path = urllib.parse.quote(parsed.path, safe="/%")
    encoded_url = urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, safe_path, parsed.query, parsed.fragment))
    with urllib.request.urlopen(encoded_url) as resp:
        return resp.read()


def trim_and_resize(image: Image.Image, max_side: int) -> Image.Image:
    bbox = image.getbbox()
    if bbox:
        image = image.crop(bbox)
    width, height = image.size
    scale = min(1.0, max_side / max(width, height)) if max(width, height) > max_side else 1.0
    if scale < 1.0:
        image = image.resize((max(1, round(width * scale)), max(1, round(height * scale))), Image.LANCZOS)
    return image


def safe_slug(value: str) -> str:
    return "".join(ch if ch.isalnum() else "-" for ch in value).strip("-").lower() or "item"


def manifest_path(folder: str) -> Path:
    return OUT_DIR / folder / "manifest.json"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", choices=sorted(TABLES), help="process a single folder/table")
    args = parser.parse_args()

    env = load_env_local()
    supabase_url = env["VITE_SUPABASE_URL"]
    anon_key = env["VITE_SUPABASE_ANON_KEY"]
    headers = {"apikey": anon_key, "Authorization": f"Bearer {anon_key}"}

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    tables = {args.only: TABLES[args.only]} if args.only else TABLES

    total = 0
    for folder, table in tables.items():
        rows = fetch_json(f"{supabase_url}/rest/v1/{table}?select=id,nombre,imagen_url", headers)
        target_dir = OUT_DIR / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        manifest = {}
        print(f"\n== {table}: {len(rows)} rows ==")
        for row in rows:
            url = row.get("imagen_url")
            if not url:
                print(f"  skip (no imagen_url): {row['nombre']}")
                continue
            try:
                original_bytes = fetch_bytes(url)
                removed_bytes = remove(original_bytes)
                image = Image.open(__import__("io").BytesIO(removed_bytes)).convert("RGBA")
                image = trim_and_resize(image, MAX_SIDE)
                out_name = f"{safe_slug(row['nombre'])}-{safe_slug(str(row['id']))}.png"
                image.save(target_dir / out_name)
                manifest[str(row["id"])] = {"nombre": row["nombre"], "file": out_name, "old_url": url}
                print(f"  OK  {row['nombre']!r:35s} -> {out_name} ({image.size[0]}x{image.size[1]})")
                total += 1
            except Exception as exc:  # noqa: BLE001
                print(f"  FAIL {row['nombre']!r}: {exc}")
        manifest_path(folder).write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\nDone. {total} images processed into {OUT_DIR}")


if __name__ == "__main__":
    main()
