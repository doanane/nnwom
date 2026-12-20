"""The songs that come with the app.

data/library/songs.jsonl.gz holds a few hundred gospel songs. A laptop gets them
the first time it starts (and again only when a newer app brings a longer list):
songs the church already has are skipped, and a song deleted later stays deleted.
"""

import gzip
import json
from collections.abc import Callable
from pathlib import Path

from app.core.settings import Settings
from app.library.parser import Section, Song
from app.library.songs import SongStore

VERSION = 1  # raise it when songs.jsonl.gz is replaced with a longer list


def read_songs(path: Path):
    with gzip.open(path, "rt", encoding="utf-8") as file:
        for line in file:
            line = line.strip()
            if not line:
                continue
            try:
                raw = json.loads(line)
                yield Song(
                    title=raw["title"],
                    artist=raw.get("artist"),
                    languages=raw.get("languages") or [],
                    credit=raw.get("credit"),
                    order=raw.get("order"),
                    sections=[
                        Section(type=kind, label=label, lines=list(lines))
                        for kind, label, lines in raw["sections"]
                    ],
                )
            except (ValueError, KeyError, TypeError):
                continue


def import_library(
    store: SongStore,
    settings: Settings,
    path: Path | None,
    progress: Callable[[], None] | None = None,
) -> int:
    """Add the bundled songs once. Returns how many were added."""
    if path is None or not path.is_file() or settings.get("library_version") >= VERSION:
        return 0
    added = 0
    try:
        for song in read_songs(path):
            if store.title_exists(song.title) or not song.sections:
                continue
            store.create(song)
            added += 1
            if progress and added % 100 == 0:
                progress()
    except (OSError, EOFError):
        return added  # a broken file: try again next start
    settings.set("library_version", VERSION)
    return added
