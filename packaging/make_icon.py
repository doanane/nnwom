"""Make the app icon from the logo picture.

Writes packaging/nnwom.ico, nnwom.icns, nnwom-512.png and the small pictures the pages
use. Needs Pillow (pip install pillow); the app itself does not. Run it again if the
logo (site/public/media/app-logo.png) changes.

    python packaging/make_icon.py
"""

import io
import struct
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
LOGO = ROOT / "site" / "public" / "media" / "app-logo.png"
SIZES = (16, 24, 32, 48, 64, 128, 256)
CORNER = 0.22  # of the side


def square(size: int) -> Image.Image:
    """The logo cut to a square with rounded corners, `size` pixels wide."""
    logo = Image.open(LOGO).convert("RGBA")
    side = min(logo.size)
    left, top = (logo.width - side) // 2, (logo.height - side) // 2
    picture = logo.crop((left, top, left + side, top + side)).resize((size, size), Image.LANCZOS)
    scale = 4  # the corners are drawn big, then shrunk, so their edges are smooth
    mask = Image.new("L", (size * scale, size * scale), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, size * scale - 1, size * scale - 1), radius=int(CORNER * size * scale), fill=255
    )
    picture.putalpha(mask.resize((size, size), Image.LANCZOS))
    return picture


def png(size: int) -> bytes:
    data = io.BytesIO()
    square(size).save(data, "PNG", optimize=True)
    return data.getvalue()


def ico(images: dict[int, bytes]) -> bytes:
    """A Windows icon file holding one PNG for each size."""
    offset = 6 + 16 * len(images)
    entries, data = b"", b""
    for size, image in images.items():
        side = size % 256  # 0 means 256
        entries += struct.pack("<BBBBHHII", side, side, 0, 0, 1, 32, len(image), offset + len(data))
        data += image
    return struct.pack("<HHH", 0, 1, len(images)) + entries + data


def icns(images: dict[int, bytes]) -> bytes:
    """A macOS icon file holding one PNG for each size."""
    kinds = {128: b"ic07", 256: b"ic08", 512: b"ic09"}
    body = b"".join(
        kinds[size] + struct.pack(">I", 8 + len(image)) + image
        for size, image in images.items()
        if size in kinds
    )
    return b"icns" + struct.pack(">I", 8 + len(body)) + body


def main() -> None:
    images = {size: png(size) for size in SIZES}
    (ROOT / "packaging" / "nnwom.ico").write_bytes(ico(images))
    (ROOT / "frontend" / "shared" / "icon.png").write_bytes(images[128])
    (ROOT / "site" / "public" / "favicon.png").write_bytes(images[64])
    big = {size: images[size] if size in images else png(size) for size in (128, 256, 512)}
    (ROOT / "packaging" / "nnwom.icns").write_bytes(icns(big))
    (ROOT / "packaging" / "nnwom-512.png").write_bytes(big[512])  # for Linux
    print("Made nnwom.ico, nnwom.icns, nnwom-512.png, frontend/shared/icon.png and favicon.png")


if __name__ == "__main__":
    main()
