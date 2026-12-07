"""Compose every transparent PNG in images/sin-fondo onto a hot-pink background
so any leftover background/fringe pixels are easy to spot during review."""
import tempfile
from pathlib import Path

from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
SRC = REPO_ROOT / "images" / "sin-fondo"
PREVIEW_DIR = Path(tempfile.gettempdir()) / "sin-fondo-preview"
PREVIEW_DIR.mkdir(exist_ok=True)


def main():
    count = 0
    for png in sorted(SRC.rglob("*.png")):
        img = Image.open(png).convert("RGBA")
        bg = Image.new("RGBA", img.size, (235, 90, 180, 255))
        composed = Image.alpha_composite(bg, img)
        out_name = f"{png.parent.name}__{png.stem}.jpg"
        composed.convert("RGB").save(PREVIEW_DIR / out_name, quality=90)
        count += 1
    print(f"done {count} -> {PREVIEW_DIR}")


if __name__ == "__main__":
    main()
