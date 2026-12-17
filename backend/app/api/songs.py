"""Songs: the library, searching it, importing files and each song's style."""

import json
from pathlib import Path
from typing import Annotated, Literal

from fastapi import HTTPException, Query

from app.api import operator_router
from app.core.models import (
    ImportIn,
    SchedulePath,
    SongPackIn,
    SongIn,
    SongStyle,
    Status,
    TimingAdjust,
    TimingTaps,
)
from app.library.catalog import FOUND, name_score
from app.library.matching import song_from_file
from app.library.normalize import compact, normalize
from app.library.parser import ParseError, export_song, parse_song
from app.library.songs import SongNotFound
from app.library.timing import lrc_to_text
from app.library.timing import align, matches
from app.listening.online import OnlineError
from app.services import Services, ServicesDep

Field = Literal["any", "title", "author", "copyright", "words"]
MAX_RESULTS = 500

router = operator_router()


@router.get("/songs")
def list_songs(
    s: ServicesDep,
    status: Status | None = None,
    since: Annotated[str | None, Query(pattern=r"^\d{4}-\d\d-\d\d(T[\d:.]+Z?)?$")] = None,
):
    """The saved songs. `since` (a date or time) lists only those added after it."""
    return s.songs.summaries(status, since)


@router.post("/songs", status_code=201)
def create_song(body: SongIn, s: ServicesDep):
    song_id = s.songs.create(parse_song(body.text), body.status)
    s.hub.publish({"type": "songs"})
    return s.song_detail(song_id)


@router.get("/songs/{song_id}")
def get_song(song_id: str, s: ServicesDep):
    return s.song_detail(song_id)


@router.put("/songs/{song_id}")
def update_song(song_id: str, body: SongIn, s: ServicesDep):
    s.songs.update(song_id, parse_song(body.text), body.status)
    s.refresh_if_live(song_id)
    s.hub.publish({"type": "songs"})
    return s.song_detail(song_id)


@router.delete("/songs/{song_id}", status_code=204)
def delete_song(song_id: str, s: ServicesDep):
    s.songs.delete(song_id)
    s.live.song_deleted(song_id)
    s.hub.publish({"type": "songs"})


def _name_score(query: str, row: dict, field: Field) -> int:
    """0 to 100: how well the typed words name this song's title, singer or
    copyright. Starting a word, or a spelling mistake or two, still counts."""
    typed = normalize(query).split()
    joined = "".join(typed)
    title, artist, credit = row["title"], row["artist"] or "", row["credit"] or ""
    first, second = {
        "title": (title, ""),
        "author": (artist, ""),
        "copyright": (credit, ""),
    }.get(field, (title, artist))
    words = normalize(f"{first} {second}").split()
    if all(any(w.startswith(t) for w in words) for t in typed):
        return 100
    if joined in compact(f"{first} {second}"):
        return 95
    return name_score(query, first, second)


def _by_name(s: Services, query: str, field: Field) -> list[dict]:
    scored = [(_name_score(query, row, field), row) for row in s.songs.summaries()]
    scored = [(score, row) for score, row in scored if score >= FOUND]
    scored.sort(key=lambda item: (-item[0], item[1]["title"].lower()))
    return [
        {
            "song_id": row["id"],
            "title": row["title"],
            "artist": row["artist"],
            "credit": row["credit"],
            "status": row["status"],
            "first_line": row["first_line"] or "",
            "match": "name",
            "line": "",
            "in_title": True,
            "section_label": "",
            "highlights": [],
        }
        for _, row in scored
    ]


@router.get("/search")
def search(s: ServicesDep, q: str = "", limit: int = 30, field: Field = "any"):
    """Songs matching `q` in any field, or only in the one chosen.

    "Any field" looks at titles, singers, copyright and the words of the song.
    """
    query, limit = q[:200], max(1, min(limit, MAX_RESULTS))
    if not normalize(query):
        return []
    three = s.settings.get("three_as_e")
    if field in ("title", "author", "copyright"):
        return _by_name(s, query, field)[:limit]
    found = s.search.search(query, three, limit)
    if field == "words":
        return [r for r in found if not r["in_title"]]
    names = _by_name(s, query, "any")
    # A title that is typed outright comes first, then songs named by singer.
    exact = [r for r in found if r["match"] in ("title", "title_prefix")]
    taken: set[str] = set()
    merged = []
    for row in [*exact, *names, *found]:
        if row["song_id"] not in taken:
            taken.add(row["song_id"])
            merged.append(row)
    return merged[:limit]


def _starts(
    s: Services, song_id: str, timed: list, per_slide: bool = False
) -> tuple[list, list | None]:
    """The slides of a song, and when each starts (None where not known)."""
    slides = s.song_detail(song_id)["slides"]
    if not timed:
        return slides, None
    played = [i for i, slide in enumerate(slides) if slide["in_order"]]
    found = align(timed, [slides[i]["lines"] for i in played], per_slide)
    if not matches(found, per_slide):
        return slides, None  # these lines are another song's
    starts: list[float | None] = [None] * len(slides)
    for index, start in zip(played, found, strict=True):
        starts[index] = start
    return slides, starts


def _timing(s: Services, song_id: str) -> dict:
    stored = s.timing.get(song_id)
    slides, starts = _starts(
        s, song_id, stored["lines"], per_slide=stored["source"] == "taught"
    )
    return {
        "source": stored["source"] if starts else None,
        "starts": starts,
        "tempo": stored["tempo"],
        "delay": stored["delay"],
        "per_line": stored["per_line"],
        "slides": [
            {
                "lines": slide["lines"],
                "in_order": slide["in_order"],
                "section_index": slide["section_index"],
            }
            for slide in slides
        ],
    }


@router.get("/songs/{song_id}/timing")
def song_timing(song_id: str, s: ServicesDep):
    """When each slide starts, if the song's timing is known, and its tempo."""
    return _timing(s, song_id)


@router.post("/songs/{song_id}/timing/fetch")
def fetch_song_timing(song_id: str, s: ServicesDep):
    """Look up the time of every line of this song online (free, LRCLIB)."""
    song = s.songs.get(song_id).song
    problem = None
    try:
        timed = s.online.timed_lyrics(song.title, song.artist or "")
        if _starts(s, song_id, timed)[1]:
            s.timing.save(song_id, timed, "LRCLIB")
        elif not timed:
            problem = "No timing was found for this song."
        else:
            problem = "The timing found is for a different version of the song."
    except OnlineError as error:
        problem = str(error)
    return {**_timing(s, song_id), "problem": problem}


@router.patch("/songs/{song_id}/timing")
def set_song_timing(song_id: str, body: TimingAdjust, s: ServicesDep):
    """Keep the tempo, delay or time for each line the operator chose."""
    s.songs.get(song_id)  # 404 for a song that is not there
    s.timing.adjust(song_id, **body.model_dump(exclude_none=True))
    return _timing(s, song_id)


@router.post("/songs/{song_id}/timing/taught")
def teach_song_timing(song_id: str, body: TimingTaps, s: ServicesDep):
    """Keep the times the operator showed by pressing Next while the song was sung."""
    s.songs.get(song_id)
    taps = [(tap.time, tap.text) for tap in sorted(body.taps, key=lambda t: t.time)]
    found = _starts(s, song_id, taps, per_slide=True)[1] or []
    # Each taught moment should be the start of one of the song's slides.
    if sum(start is not None for start in found) < max(1, round(0.6 * len(taps))):
        raise HTTPException(422, "Those moments do not match this song's slides.")
    s.timing.save(song_id, taps, "taught")
    return _timing(s, song_id)


@router.delete("/songs/{song_id}/timing", status_code=204)
def reset_song_timing(song_id: str, s: ServicesDep):
    """Forget the timing of this song. The recording's is looked up again."""
    s.songs.get(song_id)
    s.timing.reset(song_id)


@router.post("/songs/{song_id}/save")
def save_song(song_id: str, s: ServicesDep):
    s.save_song(song_id)
    return s.song_detail(song_id)


@router.patch("/songs/{song_id}/style")
def style_song(song_id: str, body: SongStyle, s: ServicesDep):
    changes = body.model_dump(exclude_unset=True)
    if changes.get("theme_id"):
        s.themes.get(changes["theme_id"])
    s.songs.set_style(song_id, changes)
    s.refresh_if_live(song_id)
    return s.song_detail(song_id)


PACK_KIND = "nnwom-songs"
PACK_LIMIT = 20_000_000  # bytes


def _add_songs(files: list[tuple[str, str]], s: Services) -> dict:
    added: list[dict] = []
    skipped: list[dict] = []
    for name, raw in files:
        try:
            text = lrc_to_text(name, raw) if name.lower().endswith(".lrc") else raw
            song = song_from_file(name, text)
        except ParseError as error:
            skipped.append({"name": name, "reason": str(error)})
            continue
        existing = s.songs.find_copy(song)
        if existing and not s.songs.get(existing).temporary:
            # The id lets a file dropped on the schedule still be added to it.
            reason = "Already in your songs."
            skipped.append({"name": name, "reason": reason, "id": existing})
            continue
        if existing:
            s.songs.save(existing)
        song_id = existing or s.songs.create(song)
        added.append({"id": song_id, "title": song.title})
    if added:
        s.hub.publish({"type": "songs"})
    return {"added": added, "skipped": skipped}


@router.post("/import")
def import_files(body: ImportIn, s: ServicesDep):
    """Add songs from .txt files chosen on the laptop."""
    return _add_songs([(file.name, file.text) for file in body.files], s)


@router.post("/songs/pack")
def pack_songs(body: SongPackIn, s: ServicesDep):
    """Several saved songs in one file, to send to another church."""
    songs = []
    for song_id in dict.fromkeys(body.ids):
        try:
            record = s.songs.get(song_id)
        except SongNotFound:
            continue
        if record.kind == "song":
            songs.append({"name": f"{record.song.title}.txt", "text": export_song(record.song)})
    if not songs:
        raise HTTPException(404, "There are no songs to share.")
    return {"kind": PACK_KIND, "version": 1, "songs": songs}


@router.post("/songs/pack/open-path")
def open_song_pack(body: SchedulePath, s: ServicesDep):
    """Add the songs of a .nnwomsongs file that was double-clicked in Windows."""
    file = Path(body.path)
    try:
        if file.suffix.lower() != ".nnwomsongs" or not file.is_file():
            raise FileNotFoundError(body.path)
        if file.stat().st_size > PACK_LIMIT:
            raise ValueError("too large")
        data = json.loads(file.read_text("utf-8-sig"))
        if data.get("kind") != PACK_KIND:
            raise ValueError("not a song file")
        files = [(str(i["name"]), str(i["text"])) for i in data["songs"][:500]]
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        raise HTTPException(422, "That song file could not be opened.") from error
    return _add_songs(files, s)
