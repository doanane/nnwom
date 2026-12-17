"""Song search: FTS5 finds candidates, then they are ranked here.

Ranking, best first:
  0. exact title
  1. title prefix
  2. first line of the song, or of a chorus
  3. any other line (or title) containing all the query words
  4. fuzzy matches for typos (rapidfuzz score 80 or above)

Two FTS5 indexes are used. `search_words` holds normalized text for word-prefix
queries. `search_compact` holds the text without spaces, indexed by trigrams, so
that "woye" finds "Wo yɛ" and "wo ye" finds "Woyɛ" anywhere in a line.
"""

import bisect
import re
import threading
import unicodedata
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass

from rapidfuzz import fuzz, process
from rapidfuzz.distance import LCSseq

from app.core.db import Database
from app.library.normalize import (
    compact,
    normalize,
    normalize_query,
    normalize_with_positions,
)
from app.library.parser import Song

CANDIDATES = 50
FUZZY_CUTOFF = 80
FUZZY_WHEN_FEWER_THAN = 5
MIN_FUZZY_LENGTH = 4
MIN_TRIGRAM_LENGTH = 3

EXACT_TITLE, TITLE_PREFIX, FIRST_LINE, ANY_LINE, FUZZY = range(5)
MATCH_NAMES = ("title", "title_prefix", "first_line", "line", "fuzzy")


@dataclass(frozen=True)
class Doc:
    """One searchable piece of text: a song title or a lyric line."""

    rowid: int
    song_id: str
    is_title: bool
    priority: bool  # title, first line of the song, or first line of a chorus
    text: str
    words: tuple[str, ...]
    compact: str
    section_label: str


@dataclass
class _SongInfo:
    title: str
    artist: str | None
    status: str
    credit: str | None
    first_line: str


class SearchEngine:
    def __init__(self, db: Database) -> None:
        self._db = db
        self._lock = threading.RLock()
        self._docs: dict[int, Doc] = {}
        self._songs: dict[str, _SongInfo] = {}
        self._song_docs: dict[str, list[int]] = {}
        self._by_length: tuple[list[int], list[str], list[Doc]] | None = None
        self._load()

    # ------------------------------------------------------------ indexing

    def write_index(self, song_id: str, song: Song, line_ids: list[list[str]]) -> None:
        """Store a song in the FTS tables. Call inside the saving transaction,
        then call `refresh` after it commits."""
        self.delete_index(song_id)
        self._add_doc(song_id, None, song.title, priority=True)
        first = True
        for section, ids in zip(song.sections, line_ids, strict=True):
            for position, (text, line_id) in enumerate(
                zip(section.lines, ids, strict=True)
            ):
                chorus_start = section.type == "chorus" and position == 0
                self._add_doc(song_id, line_id, text, first or chorus_start)
                first = False

    def _add_doc(
        self, song_id: str, line_id: str | None, text: str, priority: bool
    ) -> None:
        rowid = self._db.execute(
            "INSERT INTO search_docs (song_id, line_id, priority) VALUES (?, ?, ?)",
            [song_id, line_id, int(priority)],
        )
        self._db.execute(
            "INSERT INTO search_words (rowid, text) VALUES (?, ?)",
            [rowid, normalize(text)],
        )
        self._db.execute(
            "INSERT INTO search_compact (rowid, text) VALUES (?, ?)",
            [rowid, compact(text)],
        )

    def delete_index(self, song_id: str) -> None:
        for table in ("search_words", "search_compact"):
            self._db.execute(
                f"DELETE FROM {table} WHERE rowid IN "
                "(SELECT rowid FROM search_docs WHERE song_id = ?)",
                [song_id],
            )
        self._db.execute("DELETE FROM search_docs WHERE song_id = ?", [song_id])

    def refresh(self, song_id: str) -> None:
        """Re-read one song into memory after it was added, changed or deleted."""
        with self._lock:
            for rowid in self._song_docs.pop(song_id, []):
                self._docs.pop(rowid, None)
            self._songs.pop(song_id, None)
            self._load(song_id)
            self._by_length = None

    def _load(self, song_id: str | None = None) -> None:
        where, params = ("WHERE d.song_id = ?", [song_id]) if song_id else ("", [])
        rows = self._db.query(
            f"""
            SELECT d.rowid AS rowid, d.song_id, d.line_id, d.priority,
                   s.title, s.artist, s.status, s.credit, l.text, c.label
            FROM search_docs d
            JOIN songs s ON s.id = d.song_id
            LEFT JOIN lines l ON l.id = d.line_id
            LEFT JOIN sections c ON c.id = l.section_id
            {where}
            ORDER BY d.rowid
            """,
            params,
        )
        for row in rows:
            is_title = row["line_id"] is None
            text = row["title"] if is_title else row["text"]
            words = normalize(text)
            doc = Doc(
                rowid=row["rowid"],
                song_id=row["song_id"],
                is_title=is_title,
                priority=bool(row["priority"]),
                text=text,
                words=tuple(words.split()),
                compact=words.replace(" ", ""),
                section_label=row["label"] or "",
            )
            self._docs[doc.rowid] = doc
            self._song_docs.setdefault(doc.song_id, []).append(doc.rowid)
            info = self._songs.get(doc.song_id)
            if info is None:
                info = _SongInfo(
                    row["title"], row["artist"], row["status"], row["credit"], ""
                )
                self._songs[doc.song_id] = info
            if not is_title and not info.first_line:
                info.first_line = text

    # ------------------------------------------------------------ searching

    def search(
        self, query: str, three_as_e: bool = True, limit: int = 30
    ) -> list[dict]:
        words = normalize_query(query, three_as_e).split()
        if not words:
            return []
        joined = "".join(words)
        with self._lock:
            best: dict[str, tuple[tuple, Doc]] = {}
            for doc in self._candidates(words, joined):
                key = self._exact_key(doc, words, joined)
                if key is not None:
                    self._keep_best(best, doc, key)
            if len(best) < FUZZY_WHEN_FEWER_THAN and len(joined) >= MIN_FUZZY_LENGTH:
                for doc, score in self._fuzzy(joined):
                    ratio = fuzz.ratio(joined, doc.compact)
                    key = (FUZZY, -score, not doc.is_title, -ratio)
                    self._keep_best(best, doc, key)
            ranked = sorted(
                best.values(),
                key=lambda item: (item[0], self._songs[item[1].song_id].title.lower()),
            )
            return [
                self._result(key, doc, words, joined) for key, doc in ranked[:limit]
            ]

    def candidates_for_heard(self, text: str, limit: int = 8) -> list[str]:
        """Songs that might contain words heard from singing. Heard text is long
        and partly wrong, so short pieces of it are searched one by one."""
        words = normalize(text).split()[-30:]  # the newest words, for speed
        pieces = {
            " ".join(words[i : i + 3]) for i in range(0, max(len(words) - 2, 1), 2)
        }
        pieces.add(" ".join(words[-3:]))
        votes: Counter[str] = Counter()
        for piece in sorted(pieces):
            if len(piece.replace(" ", "")) < 5:
                continue
            for result in self.search(piece, limit=5):
                votes[result["song_id"]] += 1 if result["match"] == "fuzzy" else 3
        return [song_id for song_id, _ in votes.most_common(limit)]

    def _keep_best(
        self, best: dict[str, tuple[tuple, Doc]], doc: Doc, key: tuple
    ) -> None:
        current = best.get(doc.song_id)
        if current is None or key < current[0]:
            best[doc.song_id] = (key, doc)

    def _candidates(self, words: list[str], joined: str) -> Iterable[Doc]:
        rowids: set[int] = set()

        # Titles that start with the query (includes exact titles).
        rows = self._db.query(
            """
            SELECT d.rowid AS rowid FROM songs s
            JOIN search_docs d ON d.song_id = s.id AND d.line_id IS NULL
            WHERE s.title_compact >= ? AND s.title_compact < ?
            ORDER BY s.title_compact LIMIT ?
            """,
            [joined, joined + chr(0x10FFFF), CANDIDATES],
        )
        rowids.update(row["rowid"] for row in rows)

        word_query = " ".join(f'"{word}"*' for word in words)
        searches = [("search_words", word_query)]
        if len(joined) >= MIN_TRIGRAM_LENGTH:
            searches.append(("search_compact", f'"{joined}"'))
        # Sorting by relevance is only worth its cost for longer queries.
        order = "ORDER BY rank" if len(joined) >= MIN_FUZZY_LENGTH else ""
        for table, match in searches:
            # Titles and first lines first, so they are never crowded out.
            rows = self._db.query(
                f"""
                SELECT d.rowid AS rowid FROM {table} f
                JOIN search_docs d ON d.rowid = f.rowid
                WHERE {table} MATCH ? AND d.priority = 1 LIMIT ?
                """,
                [match, CANDIDATES],
            )
            rowids.update(row["rowid"] for row in rows)
            rows = self._db.query(
                f"SELECT rowid FROM {table} WHERE {table} MATCH ? {order} LIMIT ?",
                [match, CANDIDATES],
            )
            rowids.update(row["rowid"] for row in rows)
        return [self._docs[rowid] for rowid in rowids if rowid in self._docs]

    def _exact_key(self, doc: Doc, words: list[str], joined: str) -> tuple | None:
        """Sort key for a doc that truly contains the query, else None."""
        word_match = all(any(w.startswith(q) for w in doc.words) for q in words)
        position = doc.compact.find(joined)
        if not word_match and position < 0:
            return None
        # Does the match begin at the start of a word (not in the middle)?
        aligned = word_match or position in _word_starts(doc.words)
        if doc.is_title and doc.compact == joined:
            tier = EXACT_TITLE
        elif doc.is_title and position == 0:
            tier = TITLE_PREFIX
        elif doc.priority and not doc.is_title and aligned:
            tier = FIRST_LINE
        else:
            tier = ANY_LINE
        closeness = fuzz.ratio(joined, doc.compact)
        return (tier, not aligned, not doc.is_title, -closeness)

    def _fuzzy(self, joined: str) -> Iterable[tuple[Doc, float]]:
        if self._by_length is None:
            docs = sorted(self._docs.values(), key=lambda d: len(d.compact))
            self._by_length = (
                [len(d.compact) for d in docs],
                [d.compact for d in docs],
                docs,
            )
        lengths, texts, docs = self._by_length
        # A line much shorter than the query would score high by accident.
        start = bisect.bisect_left(lengths, int(len(joined) * 0.8))
        # A fast first pass. A line can only score 80 if it shares this many
        # letters, in order, with the query, so nothing real is thrown away.
        likely = process.extract(
            joined,
            texts[start:],
            scorer=LCSseq.similarity,
            score_cutoff=int(len(joined) * 0.64),
            limit=None,
        )
        matches = process.extract(
            joined,
            {start + index: text for text, _, index in likely},
            scorer=fuzz.partial_ratio,
            score_cutoff=FUZZY_CUTOFF,
            limit=CANDIDATES * 4,
        )
        return [(docs[index], score) for _, score, index in matches]

    def _result(self, key: tuple, doc: Doc, words: list[str], joined: str) -> dict:
        info = self._songs[doc.song_id]
        tier = FUZZY if key[0] == FUZZY else key[0]
        return {
            "song_id": doc.song_id,
            "title": info.title,
            "artist": info.artist,
            "credit": info.credit,
            "status": info.status,
            "first_line": info.first_line,
            "match": MATCH_NAMES[tier],
            "line": doc.text,
            "in_title": doc.is_title,
            "section_label": doc.section_label,
            "highlights": highlight(doc.text, words, joined, fuzzy=tier == FUZZY),
        }


def _word_starts(words: tuple[str, ...]) -> set[int]:
    starts, total = set(), 0
    for word in words:
        starts.add(total)
        total += len(word)
    return starts


def highlight(
    text: str, words: list[str], joined: str, fuzzy: bool = False
) -> list[list[int]]:
    """Return [start, end] ranges of `text` that explain why it matched."""
    spaced, positions = normalize_with_positions(text)
    solid = [(c, p) for c, p in zip(spaced, positions, strict=True) if c != " "]
    solid_text = "".join(c for c, _ in solid)

    def span(first: int, last: int, where: list[int]) -> list[int]:
        end = where[last] + 1
        while end < len(text) and unicodedata.combining(text[end]):
            end += 1
        return [where[first], end]

    solid_positions = [p for _, p in solid]
    start = solid_text.find(joined)
    if start >= 0:
        return [span(start, start + len(joined) - 1, solid_positions)]
    if fuzzy:
        found = fuzz.partial_ratio_alignment(joined, solid_text)
        if found and found.dest_end > found.dest_start:
            return [span(found.dest_start, found.dest_end - 1, solid_positions)]
        return []
    ranges = []
    for word in words:
        match = re.search(rf"(?<!\S){re.escape(word)}", spaced)
        if match:
            ranges.append(span(match.start(), match.end() - 1, positions))
    return _merge(ranges)


def _merge(ranges: list[list[int]]) -> list[list[int]]:
    merged: list[list[int]] = []
    for start, end in sorted(ranges):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return merged
