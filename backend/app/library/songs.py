"""Saving and loading songs, and importing the seed files."""

import json
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from app.core.db import Database
from app.core.settings import Settings
from app.library.messages import clean_box
from app.library.normalize import compact, normalize
from app.library.parser import (
    ParseError,
    Section,
    Song,
    parse_section_header,
    parse_song,
    section_from_label,
)
from app.library.search import SearchEngine


class SongNotFound(LookupError):
    pass


@dataclass
class SongRecord:
    id: str
    status: str
    song: Song
    created_at: str
    updated_at: str
    temporary: bool = False
    theme_id: str | None = None
    lines_per_slide: int | None = None  # None: use the usual setting
    text_size: int | None = None  # None: use the theme's size
    kind: str = "song"  # "message": a presentation made for a sermon
    design: dict = field(default_factory=dict)  # a message's slide looks
    look: dict = field(default_factory=dict)  # this song's own colour, bold...


LOOK_FONTS = (
    "Noto Sans", "Arial", "Calibri", "Georgia", "Times New Roman",
    "Trebuchet MS", "Verdana", "Impact", "Tahoma",
)


def clean_look(raw) -> dict:
    """The few things one song may change about its theme. Anything else is dropped."""
    raw = raw if isinstance(raw, dict) else {}
    out: dict = {}
    color = raw.get("text_color")
    if isinstance(color, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", color):
        out["text_color"] = color.lower()
    for key in ("bold", "italic", "uppercase", "shadow"):
        if isinstance(raw.get(key), bool):
            out[key] = raw[key]
    if raw.get("align") in ("left", "center", "right"):
        out["align"] = raw["align"]
    if raw.get("position") in ("top", "middle", "bottom"):
        out["position"] = raw["position"]
    if raw.get("font") in LOOK_FONTS:
        out["font"] = raw["font"]
    if (box := clean_box(raw.get("text_box"))) is not None:
        out["text_box"] = box  # where the words sit on the slide, in percent
    outline = raw.get("outline")
    if isinstance(outline, int) and not isinstance(outline, bool):
        out["outline"] = max(0, min(8, outline))
    return out


class SongStore:
    def __init__(self, db: Database, search: SearchEngine) -> None:
        self._db = db
        self._search = search

    # ------------------------------------------------------------ reading

    def get(self, song_id: str) -> SongRecord:
        with self._db.consistent_read():
            row = self._db.query_one("SELECT * FROM songs WHERE id = ?", [song_id])
            if row is None:
                raise SongNotFound(song_id)
            section_rows = self._db.query(
                "SELECT * FROM sections WHERE song_id = ? ORDER BY position", [song_id]
            )
            line_rows = self._db.query(
                """
                SELECT l.section_id, l.text FROM lines l
                JOIN sections s ON s.id = l.section_id
                WHERE s.song_id = ? ORDER BY s.position, l.position
                """,
                [song_id],
            )
        by_id = {
            item["id"]: section_from_label(item["type"], item["label"])
            for item in section_rows
        }
        for line in line_rows:
            by_id[line["section_id"]].lines.append(line["text"])
        song = Song(
            title=row["title"],
            artist=row["artist"],
            languages=json.loads(row["languages"]),
            credit=row["credit"],
            order=row["default_order"],
            sections=list(by_id.values()),
        )
        return SongRecord(
            row["id"],
            row["status"],
            song,
            row["created_at"],
            row["updated_at"],
            bool(row["temporary"]),
            row["theme_id"],
            row["lines_per_slide"],
            row["text_size"],
            row["kind"],
            json.loads(row["design"] or "{}"),
            json.loads(row["look"] or "{}"),
        )

    def summaries(self, status: str | None = None, since: str | None = None) -> list[dict]:
        """The saved songs by title; with `since` only those added after it, newest first."""
        where, params = "WHERE s.temporary = 0 AND s.kind = 'song'", []
        if status:
            where, params = f"{where} AND s.status = ?", [status]
        if since:
            where, params = f"{where} AND s.created_at >= ?", [*params, since]
        order = "s.created_at DESC" if since else "s.title_compact, s.created_at"
        rows = self._db.query(
            f"""
            SELECT s.id, s.title, s.artist, s.credit, s.status, s.updated_at, s.created_at,
                   (SELECT l.text FROM lines l
                    JOIN sections c ON c.id = l.section_id
                    WHERE c.song_id = s.id
                    ORDER BY c.position, l.position LIMIT 1) AS first_line
            FROM songs s {where}
            ORDER BY {order}
            """,
            params,
        )
        return [dict(row) for row in rows]

    def messages(self) -> list[dict]:
        """The sermon presentations, newest first."""
        rows = self._db.query(
            """
            SELECT s.id, s.title, s.updated_at,
                   (SELECT COUNT(*) FROM sections c WHERE c.song_id = s.id) AS slides
            FROM songs s WHERE s.kind = 'message' ORDER BY s.updated_at DESC
            """
        )
        return [dict(row) for row in rows]

    def title_exists(self, title: str) -> bool:
        row = self._db.query_one(
            "SELECT 1 FROM songs WHERE title_compact = ? AND temporary = 0 AND kind = 'song'",
            [compact(title)],
        )
        return row is not None

    def find_copy(self, song: Song) -> str | None:
        """The id of a song with the same title and the same words, if any.
        A saved copy is preferred over a temporary one."""
        rows = self._db.query(
            """
            SELECT id FROM songs WHERE title_compact = ? AND kind = 'song'
            ORDER BY temporary, created_at
            """,
            [compact(song.title)],
        )
        words = _all_words(song)
        for row in rows:
            if _all_words(self.get(row["id"]).song) == words:
                return row["id"]
        return None

    # ------------------------------------------------------------ writing

    def create(
        self,
        song: Song,
        status: str = "approved",
        temporary: bool = False,
        design: dict | None = None,
    ) -> str:
        """Add a song. A temporary one can be shown, but is not in the library.
        With a `design` it is a message (sermon notes), which is never searched
        as a song."""
        message = design is not None
        with self._db.transaction():
            extra = (
                {"kind": "message", "design": json.dumps(design), "lines_per_slide": 5}
                if message
                else {}
            )
            song_id = self._db.insert(
                "songs", **self._columns(song, status), temporary=int(temporary), **extra
            )
            self._write_body(song_id, song, searchable=not (temporary or message))
        self._search.refresh(song_id)
        return song_id

    def save(self, song_id: str) -> None:
        """Keep a temporary song in the library."""
        record = self.get(song_id)
        if record.temporary:
            self.update(song_id, record.song, record.status)

    def update(
        self, song_id: str, song: Song, status: str, design: dict | None = None
    ) -> None:
        with self._db.transaction():
            self._require(song_id)
            message = self._db.query_one(
                "SELECT kind FROM songs WHERE id = ?", [song_id]
            )["kind"] == "message"
            extra = {"design": json.dumps(design)} if design is not None else {}
            # Saving changes to a song always keeps it in the library.
            self._db.update(
                "songs", song_id, **self._columns(song, status), temporary=0, **extra
            )
            self._db.execute("DELETE FROM sections WHERE song_id = ?", [song_id])
            self._write_body(song_id, song, searchable=not message)
        self._search.refresh(song_id)

    def set_style(self, song_id: str, changes: dict) -> None:
        """Theme, lines per slide and text size chosen for one song."""
        self._require(song_id)
        if "look" in changes:
            changes["look"] = json.dumps(clean_look(changes["look"]))
        if changes:
            self._db.update("songs", song_id, **changes)

    def delete(self, song_id: str) -> None:
        with self._db.transaction():
            self._require(song_id)
            self._search.delete_index(song_id)
            self._db.execute("DELETE FROM songs WHERE id = ?", [song_id])
        self._search.refresh(song_id)

    def type_line(
        self, text: str, draft_id: str | None = None, new_section: bool = False
    ) -> tuple[str, bool]:
        """Add a live-typed line to a draft song, creating the draft if needed.

        A line like "[Chorus]" starts a new section instead of being a lyric.
        Returns (song id, whether a lyric line was added).
        """
        text = unicodedata.normalize("NFC", text).strip()
        if not text:
            raise ParseError("Type some words first.")
        header = parse_section_header(text)
        with self._db.transaction():
            try:
                record = self.get(draft_id) if draft_id else None
            except SongNotFound:
                record = None
            if record is None or record.status != "draft":
                title = f"Untitled, {datetime.now():%Y-%m-%d %H:%M}"
                song = Song(title=title)
                song_id = self._db.insert("songs", **self._columns(song, "draft"))
            else:
                song, song_id = record.song, record.id
            if header:
                self._start_section(song, header)
            else:
                last = song.sections[-1] if song.sections else None
                if last is None or (new_section and last.lines):
                    number = len(song.sections) + 1
                    last = Section("verse", f"Verse {number}", [], number)
                    self._start_section(song, last)
                last.lines.append(text)
            self._db.update("songs", song_id)
            self._db.execute("DELETE FROM sections WHERE song_id = ?", [song_id])
            self._write_body(song_id, song)
        self._search.refresh(song_id)
        return song_id, header is None

    def _start_section(self, song: Song, section: Section) -> None:
        # A section that never received a line is replaced, not kept.
        if song.sections and not song.sections[-1].lines:
            song.sections.pop()
        song.sections.append(section)

    def _require(self, song_id: str) -> None:
        if not self._db.query_one("SELECT 1 FROM songs WHERE id = ?", [song_id]):
            raise SongNotFound(song_id)

    def _columns(self, song: Song, status: str) -> dict:
        return {
            "title": song.title,
            "title_normalized": normalize(song.title),
            "title_compact": compact(song.title),
            "artist": song.artist,
            "languages": json.dumps(song.languages, ensure_ascii=False),
            "credit": song.credit,
            "status": status,
            "default_order": song.order,
        }

    def _write_body(self, song_id: str, song: Song, searchable: bool = True) -> None:
        line_ids: list[list[str]] = []
        for position, section in enumerate(song.sections):
            section_id = self._db.insert(
                "sections",
                song_id=song_id,
                type=section.type,
                label=section.label,
                position=position,
            )
            line_ids.append(
                [
                    self._db.insert(
                        "lines",
                        section_id=section_id,
                        position=number,
                        text=text,
                        text_normalized=normalize(text),
                    )
                    for number, text in enumerate(section.lines)
                ]
            )
        if searchable:
            self._search.write_index(song_id, song, line_ids)


def _all_words(song: Song) -> str:
    return compact(" ".join(line for s in song.sections for line in s.lines))


def import_seed_files(
    store: SongStore, settings: Settings, seed_dir: Path
) -> list[str]:
    """Add any new .txt file in `seed_dir` to the library. Return messages.

    A file is imported once. Songs deleted later do not come back.
    """
    messages: list[str] = []
    done = set(settings.get("seeded_files"))
    for path in sorted(seed_dir.glob("*.txt")):
        if path.name in done:
            continue
        try:
            song = parse_song(path.read_text(encoding="utf-8-sig"))
        except UnicodeDecodeError:
            messages.append(f"Skipped {path.name}: save it with UTF-8 encoding.")
            continue
        except (ParseError, OSError) as error:
            messages.append(f"Skipped {path.name}: {error}")
            continue
        if store.title_exists(song.title):
            messages.append(
                f"Skipped {path.name}: “{song.title}” is already in the library."
            )
        else:
            store.create(song)
            messages.append(f"Added song: {song.title}")
        done.add(path.name)
        settings.set("seeded_files", sorted(done))
    return messages
