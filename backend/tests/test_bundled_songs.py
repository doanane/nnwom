"""The songs that come with the app are added once, and only once."""

import gzip
import json

from app.core.db import Database
from app.core.settings import Settings
from app.library.bundled import VERSION, import_library
from app.library.parser import Section, Song
from app.library.search import SearchEngine
from app.library.songs import SongStore
from app import paths


def _store(tmp_path):
    db = Database(tmp_path / "t.db")
    return SongStore(db, SearchEngine(db)), Settings(db)


def _file(tmp_path, titles):
    path = tmp_path / "songs.jsonl.gz"
    with gzip.open(path, "wt", encoding="utf-8") as f:
        for title in titles:
            row = {
                "title": title, "artist": "X", "languages": [], "credit": "Test",
                "order": None, "sections": [["verse", "Verse 1", [f"{title} one", "two"]]],
            }
            f.write(json.dumps(row) + "\n")
        f.write("not a song\n")
    return path


def test_added_once_and_skipping_what_the_church_has(tmp_path):
    store, settings = _store(tmp_path)
    store.create(Song("Way Maker", sections=[Section("verse", "Verse 1", ["a", "b"])]))
    path = _file(tmp_path, ["Way Maker", "Nara", "Overflow"])
    assert import_library(store, settings, path) == 2
    assert settings.get("library_version") == VERSION
    assert import_library(store, settings, path) == 0  # never twice


def test_missing_file_changes_nothing(tmp_path):
    store, settings = _store(tmp_path)
    assert import_library(store, settings, tmp_path / "none.gz") == 0
    assert import_library(store, settings, None) == 0
    assert settings.get("library_version") == 0


def test_the_shipped_list_is_readable():
    from app.library.bundled import read_songs

    songs = list(read_songs(paths.LIBRARY))
    assert len(songs) > 500
    assert all(s.sections and s.title for s in songs)
