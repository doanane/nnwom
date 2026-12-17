"""When each line of a song is sung, so slides can change on time.

Synced lyrics (LRC, from LRCLIB) give the time of every line of a recording.
They are kept as they came, and matched to the slides each time they are asked
for, so editing a song or changing its lines per slide needs no new timing.
"""

import json
import re

from rapidfuzz import fuzz

from app.core.db import Database
from app.library.normalize import normalize

_STAMP = re.compile(r"\[(\d+):(\d+(?:\.\d+)?)\]")
LOOK_AHEAD = 24  # lines searched forward for the start of a slide
SAME_LINE = 78  # fuzz.ratio at which two lines are the same line
MIN_MATCHED = 0.6  # share of slides that must be found, else it is another song


def parse_lrc(text: str) -> list[tuple[float, str]]:
    """[(seconds, words)] in time order from "[01:23.45] words" lines."""
    lines: list[tuple[float, str]] = []
    for raw in text.splitlines():
        words = _STAMP.sub("", raw).strip()
        if not words:
            continue
        for minutes, seconds in _STAMP.findall(raw):
            lines.append((int(minutes) * 60 + float(seconds), words))
    return sorted(lines, key=lambda line: line[0])


def align(
    timed: list[tuple[float, str]],
    slides: list[list[str]],
    per_slide: bool = False,
) -> list[float | None]:
    """The time each slide starts, or None where its first line is not found.

    Slides are in the order they are sung. Each is looked for after the lines
    the slide before it used up, so a chorus sung again is found again. With
    `per_slide` the timed lines are the first lines of slides (as taught by the
    operator), one for each slide, so only one line is used up.
    """
    keys = [normalize(words) for _, words in timed]
    starts: list[float | None] = []
    at = 0
    for lines in slides:
        first = normalize(lines[0]) if lines else ""
        found = None
        for index in range(at, min(len(keys), at + LOOK_AHEAD)):
            if first and fuzz.ratio(first, keys[index]) >= SAME_LINE:
                found = index
                break
        used = 1 if per_slide else len(lines)
        if found is None:
            starts.append(None)
            if not per_slide:  # a slide missing from taught times used no line
                at += used
        else:
            starts.append(timed[found][0])
            at = found + used
    return starts


def matches(starts: list[float | None], per_slide: bool = False) -> bool:
    """Do the timed lines belong to this song? (Taught times never include the
    first slide, which starts with the music.)"""
    if per_slide:
        # Taught times may cover only the slides the operator went through.
        return any(s is not None for s in starts[1:] or starts)
    return (
        bool(starts) and sum(s is not None for s in starts) / len(starts) >= MIN_MATCHED
    )


class TimingStore:
    """Line times and the tempo chosen for each song."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def get(self, song_id: str) -> dict:
        row = self._db.query_one(
            "SELECT lines, source, tempo, delay, per_line FROM song_timing "
            "WHERE song_id = ?",
            [song_id],
        )
        if row is None:
            return {
                "lines": [],
                "source": None,
                "tempo": 1.0,
                "delay": 0.0,
                "per_line": 0.0,
            }
        lines = [(float(t), str(w)) for t, w in json.loads(row["lines"])]
        return {
            "lines": lines,
            "source": row["source"] if lines else None,
            "tempo": row["tempo"],
            "delay": row["delay"],
            "per_line": row["per_line"],
        }

    def save(self, song_id: str, lines: list[tuple[float, str]], source: str) -> None:
        self._db.execute(
            "INSERT INTO song_timing (song_id, lines, source) VALUES (?, ?, ?) "
            "ON CONFLICT (song_id) DO UPDATE SET lines = excluded.lines, "
            "source = excluded.source",
            [song_id, json.dumps(lines), source],
        )

    def adjust(self, song_id: str, **values: float) -> None:
        """Keep what the operator set: `tempo`, `delay` or `per_line`."""
        self._db.execute(
            "INSERT INTO song_timing (song_id, lines, source) VALUES (?, '[]', 'none') "
            "ON CONFLICT (song_id) DO NOTHING",
            [song_id],
        )
        for name in ("tempo", "delay", "per_line"):
            if name in values:
                self._db.execute(
                    f"UPDATE song_timing SET {name} = ? WHERE song_id = ?",
                    [values[name], song_id],
                )

    def reset(self, song_id: str) -> None:
        """Forget everything about this song's timing."""
        self._db.execute("DELETE FROM song_timing WHERE song_id = ?", [song_id])


_TAG = re.compile(r"^\[(ar|ti|al|by|id|length|offset|re|ve|au):(.*)\]\s*$", re.I)
VERSE_GAP = 4.0  # seconds of quiet that start a new verse


def lrc_to_text(name: str, text: str) -> str:
    """A song file from an .lrc file (as downloaded from lyrics websites):
    its title and singer, and its lines, a new verse after each long quiet."""
    info: dict[str, str] = {}
    for raw in text.splitlines():
        tag = _TAG.match(raw.strip())
        if tag:
            info[tag.group(1).lower()] = tag.group(2).strip()
    lines = parse_lrc(text)
    title = info.get("ti") or re.sub(r"\.lrc$", "", name, flags=re.I)
    out = [f"Title: {title}"]
    if info.get("ar"):
        out.append(f"Artist: {info['ar']}")
    out.append("")
    last = None
    for seconds, words in lines:
        if last is not None and seconds - last >= VERSE_GAP:
            out.append("")
        out.append(words)
        last = seconds
    return "\n".join(out)
