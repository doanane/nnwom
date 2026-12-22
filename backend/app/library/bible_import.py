"""Read a Bible file into the shape Nnwom keeps: a list of books, each a list of chapters,
each a list of verse texts.

Understood: the XML used by Beblia and Zefania (many languages), a JSON list of books
with chapters, and plain text with one verse to a line ("John 3:16 For God so loved...").
"""

from __future__ import annotations

import json
import re
import sqlite3
import struct
import xml.etree.ElementTree as ET
import zlib

MAX_BYTES = 40 * 1024 * 1024

# The books in the order every Bible file numbers them.
BOOKS = (
    "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth",
    "1 Samuel", "2 Samuel", "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra",
    "Nehemiah", "Esther", "Job", "Psalms", "Proverbs", "Ecclesiastes", "Song of Solomon",
    "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos",
    "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah",
    "Malachi", "Matthew", "Mark", "Luke", "John", "Acts", "Romans", "1 Corinthians",
    "2 Corinthians", "Galatians", "Ephesians", "Philippians", "Colossians",
    "1 Thessalonians", "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus", "Philemon",
    "Hebrews", "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude",
    "Revelation",
)

_BOOK_TAGS = {"book", "biblebook"}
_VERSE_TAGS = {"verse", "vers"}
_LINE = re.compile(r"^\s*((?:[1-3]\s*)?[A-Za-z][A-Za-z .]*?)\s*(\d{1,3})\s*[:.]\s*(\d{1,3})\s*[-\s\t.:)]*\s*(\S.*)$")


class BibleFileError(ValueError):
    """The file cannot be read as a Bible. The words are for the person who chose it."""


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", plain_text(text)).strip()


def plain_text(text: str) -> str:
    """The words of a note kept as RTF (some Bible files do this), or the text itself."""
    if not text.lstrip().startswith("{\\rtf"):
        return text
    out, depth, skip_from = [], 0, None
    i = 0
    while i < len(text):
        c = text[i]
        if c == "{":
            depth += 1
            if re.match(r"\{\\(\*|fonttbl|colortbl|stylesheet|info)", text[i:i + 14]) and skip_from is None:
                skip_from = depth
        elif c == "}":
            if skip_from == depth:
                skip_from = None
            depth -= 1
        elif c == "\\":
            m = re.match(r"\\(?:'([0-9a-fA-F]{2})|([a-zA-Z]+)-?\d* ?|(.))", text[i:])
            i += len(m.group(0)) if m else 1
            if m and skip_from is None:
                if m.group(1):
                    out.append(bytes.fromhex(m.group(1)).decode("cp1252", "replace"))
                elif m.group(2) in ("par", "line"):
                    out.append(" ")
                elif m.group(3) in ("{", "}", "\\"):
                    out.append(m.group(3))
            continue
        elif skip_from is None and c not in "\r\n":
            out.append(c)
        i += 1
    return "".join(out)


def _number(value) -> int | None:
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return None


def _decode(raw: bytes) -> str:
    for coding in ("utf-8-sig", "utf-16"):
        try:
            return raw.decode(coding)
        except UnicodeError:
            continue
    return raw.decode("cp1252", errors="replace")


def _tag(element: ET.Element) -> str:
    return element.tag.rsplit("}", 1)[-1].lower()


def _put(store: dict[int, dict[int, dict[int, str]]], book: int, chapter: int, verse: int, text: str) -> None:
    if 1 <= book <= len(BOOKS) and chapter >= 1 and verse >= 1 and text:
        store.setdefault(book, {}).setdefault(chapter, {})[verse] = text


def _from_xml(text: str) -> tuple[str, dict, dict]:
    if re.search(r"<!ENTITY", text, re.I):
        raise BibleFileError("This XML file uses a feature Nnwom does not open.")
    try:
        root = ET.fromstring(text)
    except ET.ParseError as error:
        raise BibleFileError("This file is not a readable XML Bible.") from error
    name = _clean(root.get("translation") or root.get("biblename") or root.get("name") or "")
    if not name:
        for tag in ("title", "identifier"):
            found = next((e for e in root.iter() if _tag(e) == tag and (e.text or "").strip()), None)
            if found is not None:
                name = _clean(found.text or "")
                break
    store: dict[int, dict[int, dict[int, str]]] = {}
    position = 0
    for book in (e for e in root.iter() if _tag(e) in _BOOK_TAGS):
        position += 1
        number = _number(book.get("number") or book.get("bnumber")) or position
        chapters = [e for e in book if _tag(e) in ("chapter",)]
        for at, chapter in enumerate(chapters, 1):
            chapter_number = _number(chapter.get("number") or chapter.get("cnumber")) or at
            for turn, verse in enumerate((e for e in chapter if _tag(e) in _VERSE_TAGS), 1):
                verse_number = _number(verse.get("number") or verse.get("vnumber")) or turn
                _put(store, number, chapter_number, verse_number, _clean("".join(verse.itertext())))
    meta = {"full": name[:120], "copyright": _clean(root.get("status") or "")[:300], "site": _clean(root.get("site") or "")[:200]}
    return name, store, meta


def _from_json(text: str) -> tuple[str, dict, dict]:
    try:
        data = json.loads(text)
    except json.JSONDecodeError as error:
        raise BibleFileError("This file is not readable JSON.") from error
    name = ""
    if isinstance(data, dict):
        name = _clean(str(data.get("name") or data.get("translation") or ""))
        data = data.get("books", [])
    if not isinstance(data, list):
        raise BibleFileError("This JSON file does not list the books of a Bible.")
    store: dict[int, dict[int, dict[int, str]]] = {}
    for position, book in enumerate(data, 1):
        chapters = book.get("chapters") if isinstance(book, dict) else None
        for chapter_number, verses in enumerate(chapters or [], 1):
            for verse_number, verse in enumerate(verses if isinstance(verses, list) else [], 1):
                _put(store, position, chapter_number, verse_number, _clean(str(verse)))
    return name, store, {}


def _from_lines(text: str) -> tuple[str, dict, dict]:
    from app.library.bible import book_index  # here, because the Bible module uses this one

    store: dict[int, dict[int, dict[int, str]]] = {}
    for line in text.splitlines():
        found = _LINE.match(line)
        if not found:
            continue
        book = book_index(found[1], list(BOOKS))
        if book is not None:
            _put(store, book + 1, int(found[2]), int(found[3]), _clean(found[4]))
    return "", store, {}


def _unmangle(text: str) -> str:
    """Some files hold UTF-8 that was read as Windows-1252 once too often ("â€œ" for a quote)."""
    if text.isascii():
        return text
    try:
        fixed = text.encode("cp1252").decode("utf-8")
    except (UnicodeError, ValueError):
        return text
    return fixed if len(fixed) < len(text) else text


def _from_ewb(raw: bytes) -> tuple[str, dict, dict]:
    """An EasyWorship Bible file: a small database with a zipped text for each book.

    Each verse has an 8-byte entry whose second number holds, shifted by 10 bits, where
    the next verse starts in the book's text."""
    try:
        db = sqlite3.connect(":memory:")
        db.deserialize(raw)
        head = db.execute("SELECT name, abbrev_name, lang_code, copyright, license FROM header").fetchone()
        books = db.execute("SELECT b.name, b.book_info, b.verse_info, s.stream FROM books b JOIN streams s ON s.rowid = b.rowid ORDER BY b.rowid").fetchall()
    except (sqlite3.Error, ValueError) as error:
        raise BibleFileError("This is not a Bible file Nnwom can read.") from error
    from app.library.bible import book_index  # here, because the Bible module uses this one

    store: dict[int, dict[int, dict[int, str]]] = {}
    for position, (name, info, entries, stream) in enumerate(books):
        found = book_index(name, list(BOOKS))
        number = position + 1 if len(books) == len(BOOKS) else (found + 1 if found is not None else 0)
        if not 1 <= number <= len(BOOKS):
            continue
        try:
            text = _unmangle(zlib.decompress(stream)[2:].decode("utf-8", errors="replace"))
            count_all = len(entries) // 8
            starts = [0] + [struct.unpack_from("<I", entries, 8 + 8 * i)[0] >> 10 for i in range(count_all - 1)]
        except (zlib.error, struct.error) as error:
            raise BibleFileError("This Bible file is damaged.") from error
        starts.append(len(text))
        verse = 0
        # A book of one chapter has no list of chapters: all its verses are in chapter 1.
        for chapter, count in enumerate(list(info[1:]) or [count_all], 1):
            for v in range(1, count + 1):
                if verse + 1 >= len(starts):
                    break
                words = _clean(re.sub(r"[\[\]]", "", text[starts[verse]:starts[verse + 1]]))
                _put(store, number, chapter, v, words)
                verse += 1
    name, short, language, copyright, license_ = head
    meta = {
        "full": name, "short": short, "language": language,
        "copyright": _clean(copyright or license_ or "")[:300], "site": "",
    }
    return name, store, meta


def parse_bible(raw: bytes, filename: str = "") -> dict:
    """{"name", "books": [{"name", "chapters": [[verse, ...], ...]}]} from the bytes of a file."""
    if not raw.strip():
        raise BibleFileError("That file is empty.")
    if len(raw) > MAX_BYTES:
        raise BibleFileError("That file is too large for a Bible.")
    if raw.startswith(b"EasyWorship Bible Text"):
        raise BibleFileError("This Bible file is in an older format that Nnwom cannot read. A newer download of the same Bible usually works.")
    if raw.startswith(b"SQLite format 3\x00"):
        name, store, meta = _from_ewb(raw)
        return _finish(name, store, meta, filename)
    text = _decode(raw).lstrip("\ufeff")
    start = text.lstrip()[:1]
    if start == "<":
        name, store, meta = _from_xml(text)
    elif start in ("[", "{"):
        name, store, meta = _from_json(text)
    else:
        name, store, meta = _from_lines(text)
    return _finish(name, store, meta, filename)


def _finish(name: str, store: dict, meta: dict, filename: str) -> dict:
    books = []
    for number in sorted(store):
        chapters = store[number]
        books.append(
            {
                "name": BOOKS[number - 1],
                "chapters": [
                    [chapters.get(c, {}).get(v, "") for v in range(1, max(chapters.get(c, {0: ""})) + 1)]
                    for c in range(1, max(chapters) + 1)
                ],
            }
        )
    verses = sum(len(c) for b in books for c in b["chapters"])
    if not books or verses < 20:
        raise BibleFileError("No Bible verses were found. Nnwom opens Beblia and Zefania XML, JSON, and text with one verse on each line.")
    stem = re.sub(r"\.[A-Za-z0-9]+$", "", filename.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]).strip()
    return {"name": name or stem or "My Bible", "books": books, **meta}
