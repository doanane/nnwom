"""Every asset is local, and every screen and its files can be loaded."""

import posixpath
import re
import struct

import pytest

from app.paths import FRONTEND as STATIC

FILES = [p for p in STATIC.rglob("*") if p.suffix in {".html", ".js", ".css"}]
REFERENCE = re.compile(r"""["'(](/static/[^"')?]+)""")


@pytest.mark.parametrize("path", ["/operator", "/display", "/stage", "/remote"])
def test_pages_load(client, path):
    response = client.get(path)
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]


@pytest.mark.parametrize("file", FILES, ids=lambda p: p.relative_to(STATIC).as_posix())
def test_nothing_comes_from_the_internet(file):
    text = file.read_text(encoding="utf-8")
    assert not re.search(r"""(src|href)\s*=\s*["']https?://""", text)
    assert not re.search(r"""(url\(|import[^;]*?from\s*)["']?https?://""", text)


def test_every_referenced_file_exists_with_the_right_type(client):
    found = set()
    for file in FILES:
        text = file.read_text(encoding="utf-8")
        found.update(REFERENCE.findall(text))
        folder = f"/static/{file.parent.relative_to(STATIC).as_posix()}"
        for name in re.findall(r'''from "(\.{1,2}/[^"]+)"''', text):
            found.add(posixpath.normpath(f"{folder}/{name}"))
    assert len(found) > 15
    for url in found:
        response = client.get(url)
        assert response.status_code == 200, url
        if url.endswith(".js"):
            assert response.headers["content-type"].startswith("text/javascript"), url


def characters_in(font: bytes) -> set[int]:
    """The characters a TrueType font can draw (cmap formats 4 and 12)."""
    tables = struct.unpack_from(">H", font, 4)[0]
    for number in range(tables):
        tag, _, offset, _ = struct.unpack_from(">4sIII", font, 12 + 16 * number)
        if tag == b"cmap":
            break
    found: set[int] = set()
    for number in range(struct.unpack_from(">H", font, offset + 2)[0]):
        start = offset + struct.unpack_from(">I", font, offset + 8 + 8 * number)[0]
        kind = struct.unpack_from(">H", font, start)[0]
        if kind == 4:
            half = struct.unpack_from(">H", font, start + 6)[0]
            ends = start + 14
            for segment in range(0, half, 2):
                last = struct.unpack_from(">H", font, ends + segment)[0]
                first = struct.unpack_from(">H", font, ends + half + 2 + segment)[0]
                if last != 0xFFFF:
                    found.update(range(first, last + 1))
        elif kind == 12:
            for group in range(struct.unpack_from(">I", font, start + 12)[0]):
                first, last = struct.unpack_from(">II", font, start + 16 + 12 * group)
                found.update(range(first, last + 1))
    return found


@pytest.mark.parametrize("name", ["NotoSans-Regular.ttf", "NotoSans-Bold.ttf"])
def test_font_draws_ghanaian_letters(name):
    available = characters_in((STATIC / "fonts" / name).read_bytes())
    needed = "ɛɔŋƒʋɖɣƐƆŊƑƲƉƔ" + "́̀̃"
    missing = [c for c in needed if ord(c) not in available]
    assert missing == []
