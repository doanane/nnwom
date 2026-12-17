"""The pictures and videos that come with Nnwom."""

from pathlib import Path

from app.core.db import Database
from app.core.settings import Settings
from app.presentation.media import MediaStore

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 20


def test_built_in_backgrounds_are_added_once_and_not_brought_back(tmp_path: Path):
    folder = tmp_path / "bg"
    folder.mkdir()
    (folder / "worship-still-01.jpg").write_bytes(JPEG)
    (folder / "notes.txt").write_text("not a picture")
    db = Database(tmp_path / "t.db")
    settings = Settings(db)
    store = MediaStore(db, tmp_path / "media")
    assert store.import_backgrounds(folder, settings) == 1
    assert [m["name"] for m in store.all()] == ["Worship Still 01"]
    store.delete(store.all()[0]["id"])
    assert store.import_backgrounds(folder, settings) == 0
    assert store.all() == []
    assert store.import_backgrounds(tmp_path / "missing", settings) == 0
