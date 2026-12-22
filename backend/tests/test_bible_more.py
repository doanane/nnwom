"""More Bibles: reading a file, downloading from the list, importing, and the phone."""

import json
from pathlib import Path

import pytest

from app.library.bible import Bible
from app.library.bible_import import BOOKS, BibleFileError, parse_bible
from app.library.bible_online import KNOWN, BibleCatalog, OnlineError, describe
from tests.conftest import open_client

FILE = Path(__file__).resolve().parents[2] / "data" / "library" / "bible.json.gz"
PIN = {"X-Pin": "4821"}


def beblia(name="Test Twi") -> bytes:
    """A Bible in the Beblia layout: Genesis 1 with 12 verses and John 3 with 16."""
    def book(number, chapter, count, words):
        verses = "".join(f'<verse number="{n}">{words} {n}</verse>' for n in range(1, count + 1))
        return f'<book number="{number}"><chapter number="{chapter}">{verses}</chapter></book>'
    return (
        f'<?xml version="1.0" encoding="UTF-8"?><bible translation="{name}"><testament name="Old">'
        + book(1, 1, 12, "Onyankopɔn bɔɔ ɔsoro")
        + '</testament><testament name="New">'
        + book(43, 3, 16, "Onyankopɔn dɔ wiase")
        + "</testament></bible>"
    ).encode("utf-8")


def test_the_book_names_match_the_bible_that_comes_with_the_app():
    assert list(BOOKS) == [b["name"] for b in Bible(FILE).books("kjv")] or list(BOOKS) == [
        b["name"] for b in Bible(FILE)._version("kjv")["books"]
    ]


def test_a_beblia_file_keeps_ghanaian_letters_and_finds_books_by_number():
    got = parse_bible(beblia(), "TwiAsanteBible.xml")
    assert got["name"] == "Test Twi"
    assert [b["name"] for b in got["books"]] == ["Genesis", "John"]
    assert got["books"][1]["chapters"][2][15] == "Onyankopɔn dɔ wiase 16"


def test_a_zefania_file_is_read():
    verses = "".join(f'<VERS vnumber="{n}">Word {n}</VERS>' for n in range(1, 26))
    xml = f'<XMLBIBLE biblename="Mine"><BIBLEBOOK bnumber="43"><CHAPTER cnumber="1">{verses}</CHAPTER></BIBLEBOOK></XMLBIBLE>'
    got = parse_bible(xml.encode(), "x.xml")
    assert got["name"] == "Mine" and got["books"][0]["name"] == "John"
    assert len(got["books"][0]["chapters"][0]) == 25


def test_json_and_plain_lines_are_read():
    verses = [f"Verse {n}" for n in range(1, 30)]
    as_json = json.dumps([{"name": "Genesis", "chapters": [verses]}]).encode()
    assert parse_bible(as_json, "a.json")["books"][0]["chapters"][0][3] == "Verse 4"
    lines = "\n".join(f"Gen 1:{n} Words of verse {n}" for n in range(1, 30)).encode()
    got = parse_bible(lines, "My Bible.txt")
    assert got["name"] == "My Bible" and got["books"][0]["name"] == "Genesis"
    assert got["books"][0]["chapters"][0][28] == "Words of verse 29"


@pytest.mark.parametrize("raw", [b"", b"just some words", b"<bible></bible>", b"<a><b></a>", b"[1,2]"])
def test_files_that_are_not_bibles_say_so(raw):
    with pytest.raises(BibleFileError):
        parse_bible(raw, "x")


def test_xml_that_defines_entities_is_refused():
    bomb = b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><bible>&a;</bible>'
    with pytest.raises(BibleFileError):
        parse_bible(bomb, "x")


def test_an_added_bible_can_be_used_like_the_others(tmp_path):
    bible = Bible(FILE, tmp_path / "bibles")
    parsed = parse_bible(beblia(), "TwiAsanteBible.xml")
    added = bible.add(parsed["name"], parsed["books"], short="twi-asan", language="Twi")
    assert added["short"] == "TWI-ASAN" and added["builtin"] is False
    assert [v["short"] for v in bible.versions()] == ["KJV", "BBE", "TWI-ASAN"]
    found = bible.lookup("john 3:16", added["id"])
    assert found["short"] == "TWI-ASAN" and found["verses"][0]["text"] == "Onyankopɔn dɔ wiase 16"
    assert bible.search("dɔ wiase", added["id"])[0]["reference"].startswith("John 3:")
    assert bible.lookup("exodus 1", added["id"]) is None  # only the books the file has
    again = Bible(FILE, tmp_path / "bibles")  # kept in a file, so it is there next time
    assert [v["short"] for v in again.versions()][-1] == "TWI-ASAN"
    assert bible.add("Other", parsed["books"], short="twi-asan")["id"] != added["id"]


def test_only_added_bibles_can_be_removed(tmp_path):
    bible = Bible(FILE, tmp_path / "bibles")
    added = bible.add("Mine", parse_bible(beblia(), "x")["books"])
    bible.remove(added["id"])
    assert [v["short"] for v in bible.versions()] == ["KJV", "BBE"]
    with pytest.raises(LookupError):
        bible.remove("kjv")


def test_file_names_of_the_list_become_clear_names():
    assert describe("TwiAsanteBible.xml")["name"] == "Twi Asante"
    assert describe("Ewe2014Bible.xml")["name"] == "Ewe 2014"
    kronkron = describe("TwiKronkronBible.xml")
    assert (kronkron["short"], kronkron["name"]) == ("TK", "Twerɛ Kronkron")
    assert describe("DagbaniBible.xml")["language"] == "Dagbani"
    assert describe("DagbaniBible.xml")["url"].endswith("/master/DagbaniBible.xml")
    for other in ("GaelicABGBible.xml", "GarhwaliBible.xml", "FrenchBible.xml", "../TwiBible.xml", "Twi.xml"):
        assert describe(other) is None


def test_the_list_keeps_wanted_languages_and_survives_no_internet():
    tree = {"tree": [{"path": n} for n in ("TwiAsanteBible.xml", "FrenchBible.xml", "EweBible.xml", "x/TwiBible.xml", "README.md")]}
    found = BibleCatalog(get=lambda url, headers=None: json.dumps(tree).encode()).available()
    assert [e["file"] for e in found] == ["EweBible.xml", "TwiAsanteBible.xml"]

    def offline(url, headers=None):
        raise OnlineError("Could not reach GitHub.")

    assert [e["file"] for e in BibleCatalog(get=offline).available()] == list(KNOWN)
    with pytest.raises(OnlineError):
        BibleCatalog(get=offline).download("FrenchBible.xml")


@pytest.fixture
def online(app, client):
    services = app.state.services
    services.bible = Bible(FILE, services.data_dir / "bibles")
    tree = {"tree": [{"path": "TwiAsanteBible.xml"}, {"path": "EweBible.xml"}]}
    services.bible_catalog = BibleCatalog(
        get=lambda url, headers=None: json.dumps(tree).encode() if "api.github.com" in url else beblia()
    )
    return client


def test_a_listed_bible_is_downloaded_and_then_marked_installed(online):
    listed = online.get("/api/bible/available").json()
    assert [(e["name"], e["installed"]) for e in listed] == [("Ewe", False), ("Twi Asante", False)]
    made = online.post("/api/bible/install", json={"file": "TwiAsanteBible.xml"})
    assert made.status_code == 201 and made.json()["name"] == "Twi Asante"
    assert [v["short"] for v in online.get("/api/bible").json()["versions"]] == ["KJV", "BBE", "ASNA"]
    assert online.get("/api/bible/available").json()[1]["installed"] is True
    passage = online.get("/api/bible/passage", params={"q": "john 3:16", "version": made.json()["id"]}).json()
    assert passage["verses"][0]["text"] == "Onyankopɔn dɔ wiase 16"
    assert online.post("/api/bible/install", json={"file": "../../etc/passwd"}).status_code == 502


def test_a_bible_from_the_church_own_files_can_be_imported_and_removed(online):
    done = online.put("/api/bible/import", params={"name": "Our Bible.xml"}, content=beblia("Our Bible"))
    assert done.status_code == 201 and done.json()["name"] == "Our Bible"
    assert online.put("/api/bible/import", params={"name": "x.txt"}, content=b"nothing here").status_code == 422
    assert online.delete(f"/api/bible/versions/{done.json()['id']}").status_code == 204
    assert online.delete("/api/bible/versions/kjv").status_code == 404
    assert len(online.get("/api/bible").json()["versions"]) == 2


def test_the_phone_shows_a_verse(app, online):
    online.patch("/api/settings", json={"remote_pin": "4821"})
    phone = open_client(app, "192.168.1.50", "http://192.168.1.10:8000")
    assert [v["short"] for v in phone.get("/api/remote/bible", headers=PIN).json()] == ["KJV", "BBE"]
    shown = phone.post("/api/remote/bible", json={"q": "john 3:16"}, headers=PIN)
    assert shown.status_code == 200
    assert online.get("/api/live").json()["title"] == "John 3:16 (KJV)"
    assert phone.post("/api/remote/bible", json={"q": "nothing"}, headers=PIN).status_code == 404
    assert phone.post("/api/remote/bible", json={"q": "john 3:16"}).status_code in (401, 403)


def test_new_passages_use_the_scripture_theme(online):
    themes = online.get("/api/themes").json()
    other = next(t for t in themes if not t["is_default"])
    assert online.post(f"/api/themes/{other['id']}/scripture").json()["is_scripture"] is True
    made = online.post("/api/bible/present", json={"q": "john 3:16"}).json()
    assert online.get(f"/api/songs/{made['id']}").json()["theme"]["id"] == other["id"]
    again = online.post(f"/api/themes/{other['id']}/scripture").json()  # pressed again: undone
    assert again["is_scripture"] is False
    plain = online.post("/api/bible/present", json={"q": "john 3:17"}).json()
    assert online.get(f"/api/songs/{plain['id']}").json()["theme"]["is_default"] is True


def test_details_are_read_before_downloading_and_kept_after(online, app):
    head = '<bible translation="Asante Twi Nkwa Asem" status="Copyright Biblica 2020" site="https://example.org">'
    calls = []

    def fake(url, headers=None):
        calls.append(headers)
        if "api.github.com" in url:
            return json.dumps({"tree": [{"path": "TwiAsanteBible.xml", "size": 4968863}]}).encode()
        return (head + "<x/>").encode() if headers else beblia("Asante Twi Nkwa Asem")

    app.state.services.bible_catalog = BibleCatalog(get=fake)
    seen = online.get("/api/bible/details", params={"file": "TwiAsanteBible.xml"}).json()
    assert seen["short"] == "ASNA" and seen["size"] == 4968863
    assert seen["full_name"] == "Asante Twi Nkwa Asem" and seen["copyright"] == "Copyright Biblica 2020"
    assert online.get("/api/bible/details", params={"file": "Nope.xml"}).status_code == 502
    made = online.post("/api/bible/install", json={"file": "TwiAsanteBible.xml"}).json()
    assert made["short"] == "ASNA" and made["full"] == "Asante Twi Nkwa Asem" and made["new"] is True
    listed = online.get("/api/bible/available").json()[0]
    assert listed["installed"] is True and listed["id"] == made["id"]


def ewb(books: dict[str, list[list[str]]], name="Test Bible", short="TST") -> bytes:
    """A tiny EasyWorship Bible file, made the way the real ones are."""
    import sqlite3
    import struct
    import zlib

    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE header (rowid INTEGER PRIMARY KEY AUTOINCREMENT, id, key, name, abbrev_name, lang_code, plugin_version, format_version, copyright, license)")
    db.execute("CREATE TABLE books (rowid INTEGER PRIMARY KEY AUTOINCREMENT, name, abbrev_name, alt_name, book_info, verse_info)")
    db.execute("CREATE TABLE streams (rowid INTEGER PRIMARY KEY AUTOINCREMENT, stream)")
    db.execute("INSERT INTO header VALUES (1, 1, 0, ?, ?, 'EN', 1, 1, 'Used by permission', NULL)", [name, short])
    for title, chapters in books.items():
        verses = [v for chapter in chapters for v in chapter]
        text, starts = "", []
        for v in verses:
            starts.append(len(text))
            text += v + " "
        info = bytes([len(chapters), *map(len, chapters)]) if len(chapters) > 1 else bytes([0])
        entries = struct.pack("<II", starts[1], 0x22040404)
        for i in range(len(verses) - 1):
            nxt = starts[i + 2] if i + 2 < len(starts) else len(text)
            entries += struct.pack("<II", (starts[i + 1] << 10) | (nxt - starts[i + 1]), 0x22040408 + 4 * i)
        db.execute("INSERT INTO books (name, abbrev_name, book_info, verse_info) VALUES (?, ?, ?, ?)", [title, title[:2], info, entries])
        db.execute("INSERT INTO streams (stream) VALUES (?)", [zlib.compress(b"\x00\x11" + text.encode("utf-8"))])
    return db.serialize()


def test_an_easyworship_bible_file_is_read():
    gen = [[f"Genesis one verse {n} of word ɛɔ" for n in range(1, 12)], [f"Second chapter verse {n}" for n in range(1, 8)]]
    jude = [[f"Jude verse {n} is here" for n in range(1, 26)]]
    got = parse_bible(ewb({"Genesis": gen, "Jude": jude}, "My Version", "MYV"), "MYV.ewb")
    assert (got["name"], got["short"], got["copyright"]) == ("My Version", "MYV", "Used by permission")
    assert [b["name"] for b in got["books"]] == ["Genesis", "Jude"]
    assert got["books"][0]["chapters"][0][10] == "Genesis one verse 11 of word ɛɔ"
    assert got["books"][0]["chapters"][1][0] == "Second chapter verse 1"
    assert len(got["books"][1]["chapters"]) == 1 and got["books"][1]["chapters"][0][24] == "Jude verse 25 is here"


def test_old_easyworship_files_and_junk_are_refused_kindly():
    with pytest.raises(BibleFileError, match="old EasyWorship"):
        parse_bible(b"EasyWorship Bible Text\x1a\x02" + b"\0" * 100, "niv.ewb")
    with pytest.raises(BibleFileError):
        parse_bible(b"SQLite format 3\x00" + b"junk" * 50, "x.ewb")
