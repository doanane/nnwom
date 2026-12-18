"""Draw the app icon: a gold N on a dark rounded square.

Writes packaging/nnwom.ico and the small picture the pages use. Only needs
Python; run it again if the design changes.

    python packaging/make_icon.py
"""

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SIZES = (16, 24, 32, 48, 64, 128, 256)
BACK, GOLD = (20, 26, 43), (242, 184, 75)
CORNER = 0.22  # of the side
SMOOTH = 4  # samples across each pixel, for soft edges

# The letter, as shapes on a square of side 1.
LETTER = (
    ((0.26, 0.24), (0.40, 0.24), (0.40, 0.76), (0.26, 0.76)),
    ((0.60, 0.24), (0.74, 0.24), (0.74, 0.76), (0.60, 0.76)),
    ((0.26, 0.24), (0.42, 0.24), (0.74, 0.76), (0.58, 0.76)),
)


def inside(x: float, y: float, shape) -> bool:
    found = False
    for (x1, y1), (x2, y2) in zip(shape, shape[1:] + shape[:1], strict=True):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            found = not found
    return found


def in_square(x: float, y: float) -> bool:
    near_x = min(max(x, CORNER), 1 - CORNER)
    near_y = min(max(y, CORNER), 1 - CORNER)
    return (x - near_x) ** 2 + (y - near_y) ** 2 <= CORNER**2


def pixel(column: int, row: int, size: int) -> bytes:
    covered, gold = 0, 0
    for down in range(SMOOTH):
        for across in range(SMOOTH):
            x = (column + (across + 0.5) / SMOOTH) / size
            y = (row + (down + 0.5) / SMOOTH) / size
            if in_square(x, y):
                covered += 1
                gold += any(inside(x, y, shape) for shape in LETTER)
    if not covered:
        return bytes(4)
    share = gold / covered
    colour = [round(b + (g - b) * share) for b, g in zip(BACK, GOLD, strict=True)]
    return bytes([*colour, round(255 * covered / SMOOTH**2)])


def png(size: int) -> bytes:
    rows = b"".join(
        b"\0" + b"".join(pixel(column, row, size) for column in range(size))
        for row in range(size)
    )

    def chunk(kind: bytes, data: bytes) -> bytes:
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(rows, 9))
        + chunk(b"IEND", b"")
    )


def ico(images: dict[int, bytes]) -> bytes:
    """A Windows icon file holding one PNG for each size."""
    offset = 6 + 16 * len(images)
    entries, data = b"", b""
    for size, image in images.items():
        side = size % 256  # 0 means 256
        entries += struct.pack(
            "<BBBBHHII", side, side, 0, 0, 1, 32, len(image), offset + len(data)
        )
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
    big = {size: images[size] if size in images else png(size) for size in (128, 256, 512)}
    (ROOT / "packaging" / "nnwom.icns").write_bytes(icns(big))
    (ROOT / "packaging" / "nnwom-512.png").write_bytes(big[512])  # for Linux
    print("Made nnwom.ico, nnwom.icns, nnwom-512.png and frontend/shared/icon.png")


if __name__ == "__main__":
    main()
