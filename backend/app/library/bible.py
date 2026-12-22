"""The Bibles that come with Nnwom, and how to find a verse in them.

Two public-domain translations come with the app: the King James Version and the
Bible in Basic English. More can be downloaded or imported; each is kept as one file
in the data folder. Ask for a passage the way people say it ("john 3:16", "1 cor 13",
"ps 23:1-3") or search for words in it.
"""

from __future__ import annotations

import gzip
import json
import os
import re
import threading

from app.library.bible_import import BOOKS
from dataclasses import dataclass
from pathlib import Path

# What people type for a book, besides its full name or the start of it.
ALIASES = {
    "gn": "Genesis", "ex": "Exodus", "exo": "Exodus", "lv": "Leviticus", "nm": "Numbers",
    "dt": "Deuteronomy", "jos": "Joshua", "jdg": "Judges", "jg": "Judges", "rt": "Ruth",
    "1sa": "1 Samuel", "2sa": "2 Samuel", "1ki": "1 Kings", "2ki": "2 Kings",
    "1ch": "1 Chronicles", "2ch": "2 Chronicles", "ne": "Nehemiah", "est": "Esther",
    "ps": "Psalms", "psalm": "Psalms", "psa": "Psalms", "pss": "Psalms", "pr": "Proverbs",
    "prv": "Proverbs", "ecc": "Ecclesiastes", "eccl": "Ecclesiastes", "qoh": "Ecclesiastes",
    "song": "Song of Solomon", "songofsongs": "Song of Solomon", "sos": "Song of Solomon",
    "ss": "Song of Solomon", "is": "Isaiah", "isa": "Isaiah", "jer": "Jeremiah",
    "lam": "Lamentations", "eze": "Ezekiel", "ezk": "Ezekiel", "dn": "Daniel",
    "ho": "Hosea", "jl": "Joel", "am": "Amos", "ob": "Obadiah", "jon": "Jonah",
    "mic": "Micah", "na": "Nahum", "hab": "Habakkuk", "zep": "Zephaniah", "hag": "Haggai",
    "zec": "Zechariah", "mal": "Malachi", "mt": "Matthew", "mat": "Matthew", "mk": "Mark",
    "mr": "Mark", "lk": "Luke", "jn": "John", "joh": "John", "ac": "Acts", "ro": "Romans",
    "rom": "Romans", "1co": "1 Corinthians", "2co": "2 Corinthians", "gal": "Galatians",
    "eph": "Ephesians", "php": "Philippians", "phil": "Philippians", "col": "Colossians",
    "1th": "1 Thessalonians", "2th": "2 Thessalonians", "1ti": "1 Timothy", "2ti": "2 Timothy",
    "tit": "Titus", "phm": "Philemon", "philem": "Philemon", "heb": "Hebrews", "jas": "James",
    "jm": "James", "1pe": "1 Peter", "2pe": "2 Peter", "1jn": "1 John", "2jn": "2 John",
    "3jn": "3 John", "1jo": "1 John", "2jo": "2 John", "3jo": "3 John", "jud": "Jude",
    "rev": "Revelation", "revelations": "Revelation", "rv": "Revelation",
}

_REFERENCE = re.compile(
    r"""^\s*(?P<book>[1-3]?\s*[a-z][a-z .]*?)\s*
        (?:(?P<chapter>\d{1,3})
           (?:\s*[:.,\s]\s*(?P<first>\d{1,3}))?
           (?:\s*[-\u2013\u2014]\s*(?P<last>\d{1,3}))?
        )?\s*$""",
    re.VERBOSE,
)


def _squash(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


# The 39 books of the Old Testament, so a Bible can say which testaments it has.
OLD = frozenset(list(BOOKS)[:39])


def book_index(text: str, names: list[str]) -> int | None:
    """Which of `names` a typed book means: its name, a short form, or the start of one name."""
    squashed = _squash(text)
    if not squashed:
        return None
    for at, name in enumerate(names):
        if _squash(name) == squashed:
            return at
    alias = ALIASES.get(squashed)
    if alias in names:
        return names.index(alias)
    # "rom", "revel", "1 cor": the start of exactly one book
    starts = [at for at, name in enumerate(names) if _squash(name).startswith(squashed)]
    if len(starts) == 1 and len(squashed) >= 2:
        return starts[0]
    return None


@dataclass(frozen=True)
class Reference:
    book: int  # position in the Bible, 0 is Genesis
    chapter: int  # counted from 1
    first: int | None  # None: the whole chapter
    last: int | None


class Bible:
    def __init__(self, path: Path | None, folder: Path | None = None) -> None:
        self._path = path  # the Bibles that come with the app
        self._folder = folder  # the ones added later, a file each
        self._lock = threading.Lock()
        self._versions: list[dict] | None = None
        self._lower: dict[str, list[tuple[int, int, int, str]]] = {}

    # ------------------------------------------------------------ loading

    def _load(self) -> list[dict]:
        with self._lock:
            if self._versions is None:
                versions: list[dict] = []
                if self._path and self._path.is_file():
                    with gzip.open(self._path, "rt", encoding="utf-8") as f:
                        versions = json.load(f)["versions"]
                    for version in versions:  # the Basic English text marks notes with *
                        version["builtin"] = True
                        for book in version["books"]:
                            book["chapters"] = [[v.replace("*", "").strip() for v in c] for c in book["chapters"]]
                if self._folder and self._folder.is_dir():
                    for file in sorted(self._folder.glob("*.json.gz")):
                        try:
                            with gzip.open(file, "rt", encoding="utf-8") as f:
                                added = json.load(f)
                            if added["id"] not in {v["id"] for v in versions} and added["books"]:
                                versions.append(added)
                        except (OSError, ValueError, KeyError):
                            continue  # a damaged file must not hide the other Bibles
                self._versions = versions
            return self._versions

    def versions(self) -> list[dict]:
        return [
            {
                "id": v["id"],
                "short": v["short"],
                "name": v["name"],
                "language": v.get("language", ""),
                "builtin": bool(v.get("builtin")),
                "full": v.get("full", v["name"]),
                "copyright": v.get("copyright", "Public domain" if v.get("builtin") else ""),
                "site": v.get("site", ""),
                "file": v.get("file", ""),
                "books": len(v["books"]),
                "verses": sum(len(c) for b in v["books"] for c in b["chapters"]),
                "old": any(b["name"] in OLD for b in v["books"]),
                "new": any(b["name"] not in OLD for b in v["books"]),
            }
            for v in self._load()
        ]

    def _version(self, ident: str) -> dict:
        found = {v["id"]: v for v in self._load()}
        if ident in found:
            return found[ident]
        if found:
            return next(iter(found.values()))
        raise LookupError("There is no Bible in this copy of Nnwom.")

    # ------------------------------------------------------ add and remove

    def add(self, name: str, books: list[dict], short: str = "", language: str = "", info: dict | None = None) -> dict:
        """Keep a new Bible (from `parse_bible`). Returns its entry in `versions()`."""
        if self._folder is None:
            raise LookupError("This copy of Nnwom cannot keep more Bibles.")
        name = name.strip()[:80] or "My Bible"
        short = re.sub(r"[^\w-]", "", (short or name).upper())[:10] or "BIBLE"
        taken = {v["id"] for v in self._load()}
        base = re.sub(r"[^a-z0-9]", "", short.lower()) or "bible"
        ident, number = base, 2
        while ident in taken:
            ident, number = f"{base}{number}", number + 1
        details = {k: str(v)[:300] for k, v in (info or {}).items() if k in ("copyright", "site", "file", "full") and v}
        version = {"id": ident, "short": short, "name": name, "language": language, **details, "books": books}
        self._folder.mkdir(parents=True, exist_ok=True)
        target = self._folder / f"{ident}.json.gz"
        part = target.with_suffix(".part")
        with gzip.open(part, "wt", encoding="utf-8") as f:
            json.dump(version, f, ensure_ascii=False, separators=(",", ":"))
        os.replace(part, target)
        with self._lock:
            self._versions = None
        return next(v for v in self.versions() if v["id"] == ident)

    def remove(self, ident: str) -> None:
        """Delete a Bible that was added. The two that come with the app stay."""
        found = next((v for v in self._load() if v["id"] == ident), None)
        if found is None or found.get("builtin") or self._folder is None:
            raise LookupError("That Bible cannot be removed.")
        (self._folder / f"{ident}.json.gz").unlink(missing_ok=True)
        with self._lock:
            self._versions = None
            self._lower.pop(ident, None)

    def text(self, version: str) -> dict:
        data = self._version(version)
        return {
            "id": data["id"],
            "short": data["short"],
            "books": [{"name": b["name"], "chapters": b["chapters"]} for b in data["books"]],
        }

    def books(self, version: str) -> list[dict]:
        """Every book with the number of verses in each chapter, for the pickers."""
        return [
            {"name": b["name"], "verses": [len(c) for c in b["chapters"]]}
            for b in self._version(version)["books"]
        ]

    # ---------------------------------------------------------- references

    def parse(self, text: str, version: str = "kjv") -> Reference | None:
        """"john 3:16-18" and the like. None when it is not a reference to a real place."""
        found = _REFERENCE.match(text.strip().lower())
        if not found:
            return None
        data = self._version(version)
        # "1 john 3 16": a number in front of the book belongs to the book name
        book = book_index(found["book"], [b["name"] for b in data["books"]])
        if book is None:
            return None
        chapters = data["books"][book]["chapters"]
        chapter = int(found["chapter"]) if found["chapter"] else 1
        first = int(found["first"]) if found["first"] else None
        last = int(found["last"]) if found["last"] else None
        if len(chapters) == 1 and found["chapter"] and first is None:
            first, chapter = chapter, 1  # "jude 5" and "jude 3-5" mean verses
        elif last and first is None:
            return None  # "john 3-5" would be chapters
        if not 1 <= chapter <= len(chapters):
            return None
        if first is None:
            return Reference(book, chapter, None, None)
        count = len(chapters[chapter - 1])
        if first < 1 or first > count:
            return None
        return Reference(book, chapter, first, min(max(last or first, first), count))

    # ------------------------------------------------------------ passages

    def passage(self, ref: Reference, version: str = "kjv") -> dict:
        data = self._version(version)
        book = data["books"][ref.book]
        verses = book["chapters"][ref.chapter - 1]
        first, last = ref.first or 1, ref.last or len(verses)
        return {
            "version": data["id"],
            "short": data["short"],
            "book": book["name"],
            "chapter": ref.chapter,
            "reference": label(book["name"], ref.chapter, ref.first, ref.last),
            "verses": [{"n": n, "text": verses[n - 1]} for n in range(first, last + 1)],
            "chapters": len(book["chapters"]),
        }

    def lookup(self, text: str, version: str = "kjv") -> dict | None:
        ref = self.parse(text, version)
        return self.passage(ref, version) if ref else None

    # -------------------------------------------------------------- search

    def search(self, text: str, version: str = "kjv", limit: int = 40) -> list[dict]:
        """Verses that have every word typed (the last word may be unfinished)."""
        words = re.findall(r"[\w'\u2019]+", text.lower())
        if not words:
            return []
        data = self._version(version)
        rows = self._lower.get(data["id"])
        if rows is None:
            rows = [
                (b, c + 1, v + 1, t.lower())
                for b, book in enumerate(data["books"])
                for c, chapter in enumerate(book["chapters"])
                for v, t in enumerate(chapter)
            ]
            self._lower[data["id"]] = rows
        whole, tail = words[:-1], words[-1]
        found = []
        for b, c, v, lowered in rows:
            if tail in lowered and all(re.search(rf"\b{re.escape(w)}\b", lowered) for w in whole):
                found.append((b, c, v))
                if len(found) >= limit:
                    break
        return [
            {
                "reference": label(data["books"][b]["name"], c, v, v),
                "text": data["books"][b]["chapters"][c - 1][v - 1],
            }
            for b, c, v in found
        ]


def label(book: str, chapter: int, first: int | None, last: int | None) -> str:
    book = "Psalm" if book == "Psalms" else book  # people say Psalm 23
    if first is None:
        return f"{book} {chapter}"
    if last is None or last == first:
        return f"{book} {chapter}:{first}"
    return f"{book} {chapter}:{first}-{last}"


def slides_for(passage: dict, most: int = 260) -> list[dict]:
    """A passage cut into slides that read well on a screen: whole verses, a few to a slide.

    Each slide is {"label", "lines"}: the verse words, then the reference."""
    groups: list[list[dict]] = []
    size = 0
    for verse in passage["verses"]:
        length = len(verse["text"])
        if groups and size + length > most:
            groups.append([])
            size = 0
        if not groups:
            groups.append([])
        groups[-1].append(verse)
        size += length
    slides = []
    for group in groups:
        many = len(group) > 1
        first, last = group[0]["n"], group[-1]["n"]
        name = label(passage["book"], passage["chapter"], first, last)
        words = [f"{v['n']} {v['text']}" if many else v["text"] for v in group]
        slides.append({"label": name, "lines": [*words, f"{name} ({passage['short']})"]})
    return slides
