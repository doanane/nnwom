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

from app.library.bible_case import close_up, tidy
from app.library.bible_import import BOOKS, plain_text
from app.library.bible_online import TITLES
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


def _retitle(v: dict) -> dict:
    """Bibles downloaded earlier take the names the list gives them now (TWI-KRON is TK)."""
    named = TITLES.get(v.get("file", ""))
    if named and (v.get("short"), v.get("name")) != named:
        v["short"], v["name"] = named
    return v


def _summary(v: dict) -> dict:
    """What the lists need to know about a Bible, without its text."""
    return {
        "id": v["id"],
        "short": v["short"],
        "name": v["name"],
        "language": v.get("language", ""),
        "builtin": bool(v.get("builtin")),
        "full": v.get("full", v["name"]),
        "copyright": " ".join(plain_text(v.get("copyright", "Public domain" if v.get("builtin") else "")).split()),
        "site": v.get("site", ""),
        "file": v.get("file", ""),
        "books": len(v["books"]),
        "verses": sum(len(c) for b in v["books"] for c in b["chapters"]),
        "old": any(b["name"] in OLD for b in v["books"]),
        "new": any(b["name"] not in OLD for b in v["books"]),
    }


def _ordered(versions: list[dict]) -> list[dict]:
    """The two that come with the app first, then the others by their short name."""
    return [v for v in versions if v["builtin"]] + sorted(
        (v for v in versions if not v["builtin"]), key=lambda v: v["short"].lower()
    )


# Words too common to say which verse is meant, and Bible words nearly as common.
STOP = frozenset(
    "the and for that with you your his her him she they them their our not but are was were has have had "
    "this from will shall who what which when then there these those all out into upon about also than".split()
)
COMMON = frozenset("lord god said unto people came come man men went him thee thou thy ye jesus christ".split())

KEPT = 3  # Bibles added later are read from disk when needed; this many stay in memory


class Bible:
    """The Bibles that come with the app, and any number added later.

    Each added Bible is one file with a small summary beside it, so listing fifty Bibles reads
    fifty small files; a Bible's text is read only when it is opened."""

    def __init__(self, path: Path | None, folder: Path | None = None) -> None:
        self._path = path  # the Bibles that come with the app
        self._folder = folder  # the ones added later, a file each
        self._lock = threading.RLock()
        self._index: list[dict] | None = None  # summaries, in order
        self._texts: dict[str, dict] = {}  # opened Bibles, the latest last
        self._lower: dict[str, list[tuple[int, int, int, str]]] = {}
        self._words: dict[str, dict[str, list[int]]] = {}

    # ------------------------------------------------------------ loading

    def _builtin(self) -> list[dict]:
        versions: list[dict] = []
        if self._path and self._path.is_file():
            with gzip.open(self._path, "rt", encoding="utf-8") as f:
                versions = json.load(f)["versions"]
            for version in versions:  # the Basic English text marks notes with *
                version["builtin"] = True
                close_up(version["books"])
                for book in version["books"]:
                    book["chapters"] = [[v.replace("*", "").strip() for v in c] for c in book["chapters"]]
        return versions

    def _read(self, ident: str) -> dict | None:
        """One added Bible's whole text, or None when its file cannot be read."""
        if not self._folder:
            return None
        try:
            with gzip.open(self._folder / f"{ident}.json.gz", "rt", encoding="utf-8") as f:
                data = json.load(f)
            close_up(data["books"])
            tidy(data["books"])  # openings printed in capitals are made ordinary sentences
            return _retitle(data) if data["books"] else None
        except (OSError, ValueError, KeyError):
            return None  # a damaged file must not hide the other Bibles

    def _build_index(self) -> list[dict]:
        found: list[dict] = []
        for version in self._builtin():
            self._texts[version["id"]] = version  # these two stay in memory
            found.append(_summary(version))
        if self._folder and self._folder.is_dir():
            taken = {v["id"] for v in found}
            for file in sorted(self._folder.glob("*.json.gz")):
                ident = file.name[: -len(".json.gz")]
                if ident in taken:
                    continue
                side = self._folder / f"{ident}.meta.json"
                summary = None
                try:
                    summary = json.loads(side.read_text(encoding="utf-8"))
                    if summary["id"] != ident or summary["verses"] < 1:
                        summary = None
                except (OSError, ValueError, KeyError):
                    summary = None
                if summary is None:  # added by an older version: read it once and keep a summary
                    data = self._read(ident)
                    if data is None:
                        continue
                    summary = _summary(data)
                    self._remember(ident, data)
                    self._write_summary(summary)
                found.append(_retitle(summary))
        return _ordered(found)

    def _write_summary(self, summary: dict) -> None:
        try:
            (self._folder / f"{summary['id']}.meta.json").write_text(  # type: ignore[operator]
                json.dumps(summary, ensure_ascii=False), encoding="utf-8"
            )
        except OSError:
            pass  # it is rebuilt next time

    def _remember(self, ident: str, data: dict) -> None:
        self._texts.pop(ident, None)
        self._texts[ident] = data
        opened = [i for i, d in self._texts.items() if not d.get("builtin")]
        for old in opened[:-KEPT]:
            self._texts.pop(old, None)
            self._lower.pop(old, None)
            self._words.pop(old, None)

    def _summaries(self) -> list[dict]:
        with self._lock:
            if self._index is None:
                self._index = self._build_index()
            return self._index

    def versions(self) -> list[dict]:
        return list(self._summaries())

    def _version(self, ident: str) -> dict:
        with self._lock:
            known = {v["id"] for v in self._summaries()}
            if ident not in known:
                if not known:
                    raise LookupError("There is no Bible in this copy of Nnwom.")
                ident = self._summaries()[0]["id"]
            if ident in self._texts:
                data = self._texts[ident]
                if not data.get("builtin"):
                    self._remember(ident, data)  # used just now
                return data
            data = self._read(ident)
            if data is None:
                raise LookupError("That Bible could not be read.")
            self._remember(ident, data)
            return data

    # ------------------------------------------------------ add and remove

    def add(self, name: str, books: list[dict], short: str = "", language: str = "", info: dict | None = None) -> dict:
        """Keep a new Bible (from `parse_bible`). Returns its entry in `versions()`."""
        if self._folder is None:
            raise LookupError("This copy of Nnwom cannot keep more Bibles.")
        name = name.strip()[:80] or "My Bible"
        close_up(books)
        tidy(books)
        short = re.sub(r"[^\w-]", "", (short or name).upper())[:10] or "BIBLE"
        with self._lock:
            taken = {v["id"] for v in self._summaries()}
            base = re.sub(r"[^a-z0-9]", "", short.lower()) or "bible"
            ident, number = base, 2
            while ident in taken:
                ident, number = f"{base}{number}", number + 1
            details = {k: str(v)[:300] for k, v in (info or {}).items() if k in ("copyright", "site", "file", "full") and v}
            version = {"id": ident, "short": short, "name": name, "language": language, **details, "books": books}
            self._folder.mkdir(parents=True, exist_ok=True)
            target = self._folder / f"{ident}.json.gz"
            part = target.with_suffix(".part")
            with gzip.open(part, "wt", encoding="utf-8", compresslevel=3) as f:
                json.dump(version, f, ensure_ascii=False, separators=(",", ":"))
            os.replace(part, target)
            summary = _summary(version)
            self._write_summary(summary)
            self._index = _ordered([*self._summaries(), summary])
            self._remember(ident, version)
            return summary

    def remove(self, ident: str) -> None:
        """Delete a Bible that was added. The two that come with the app stay."""
        with self._lock:
            found = next((v for v in self._summaries() if v["id"] == ident), None)
            if found is None or found.get("builtin") or self._folder is None:
                raise LookupError("That Bible cannot be removed.")
            (self._folder / f"{ident}.json.gz").unlink(missing_ok=True)
            (self._folder / f"{ident}.meta.json").unlink(missing_ok=True)
            self._index = [v for v in self._summaries() if v["id"] != ident]
            self._texts.pop(ident, None)
            self._lower.pop(ident, None)
            self._words.pop(ident, None)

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

    def _rows(self, data: dict) -> list[tuple[int, int, int, str]]:
        rows = self._lower.get(data["id"])
        if rows is None:
            rows = [
                (b, c + 1, v + 1, t.lower())
                for b, book in enumerate(data["books"])
                for c, chapter in enumerate(book["chapters"])
                for v, t in enumerate(chapter)
            ]
            self._lower[data["id"]] = rows
        return rows

    def quote(self, text: str, version: str = "kjv", limit: int = 5) -> list[dict]:
        """Verses a speaker seems to be quoting: most of the words said are in the verse."""
        data = self._version(version)
        rows = self._rows(data)
        index = self._words.get(data["id"])
        if index is None:
            index = {}
            for at, row in enumerate(rows):
                for word in set(re.findall(r"[\w'\u2019]+", row[3])):
                    index.setdefault(word, []).append(at)
            self._words[data["id"]] = index
        said = re.findall(r"[\w'\u2019]+", text.lower())[-16:]
        query = {w: (0.4 if w in COMMON else 1.0) for w in said if len(w) >= 3 and w not in STOP}
        total = sum(query.values())
        if total < 2.0:
            return []
        score: dict[int, float] = {}
        for word, weight in query.items():
            for at in index.get(word, ()):
                score[at] = score.get(at, 0.0) + weight
        runs = [" ".join(said[i : i + 3]) for i in range(len(said) - 2)]  # three words in a row
        best = []
        for at, got in score.items():
            if got < 2.0 or got / total < 0.6:
                continue
            plain = " ".join(re.findall(r"[\w'\u2019]+", rows[at][3]))
            weight = got + (2.0 if any(run in plain for run in runs) else 0.0)
            if weight >= 3.5:
                best.append((-weight, at))
        best = [at for _, at in sorted(best)[:limit]]
        out = []
        for at in best:
            b, c, v, _ = rows[at]
            book = data["books"][b]["name"]
            out.append({
                "reference": label(book, c, v, v),
                "q": f"{book} {c}:{v}",
                "first": v,
                "last": v,
                "text": data["books"][b]["chapters"][c - 1][v - 1],
            })
        return out

    def search(self, text: str, version: str = "kjv", limit: int = 40) -> list[dict]:
        """Verses that have every word typed (the last word may be unfinished)."""
        words = re.findall(r"[\w'\u2019]+", text.lower())
        if not words:
            return []
        data = self._version(version)
        rows = self._rows(data)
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


_RAISED = str.maketrans("0123456789", "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079")


def raised(number: int) -> str:
    """A verse number set high, as in a printed Bible: 12 becomes \u00b9\u00b2."""
    return str(number).translate(_RAISED)


def slides_for(passage: dict, most: int = 260) -> list[dict]:
    """A passage cut into slides that read well on a screen: whole verses, a few to a slide.

    Each slide is {"label", "lines"}: the verse words, each led by its raised number, then the reference."""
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
        first, last = group[0]["n"], group[-1]["n"]
        name = label(passage["book"], passage["chapter"], first, last)
        words = [f"{raised(v['n'])} {v['text']}" for v in group]
        slides.append({"label": name, "lines": [*words, f"{name} ({passage['short']})"]})
    return slides
