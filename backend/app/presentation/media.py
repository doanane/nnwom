"""Pictures and videos used as backgrounds and as the logo."""

import os
import shutil
from pathlib import Path

from app.core.db import Database, new_id

MAX_BYTES = 1024 * 1024 * 1024  # 1 GB


class MediaNotFound(LookupError):
    pass


class UnsupportedMedia(ValueError):
    pass


def sniff(start: bytes) -> tuple[str, str] | None:
    """(kind, extension) from the first bytes of a file. Names can lie."""
    if start.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image", "png"
    if start.startswith(b"\xff\xd8\xff"):
        return "image", "jpg"
    if start[:4] == b"RIFF" and start[8:12] == b"WEBP":
        return "image", "webp"
    if start[:6] in (b"GIF87a", b"GIF89a"):
        return "image", "gif"
    if start[4:8] == b"ftyp":
        return "video", "mp4"
    if start.startswith(b"\x1a\x45\xdf\xa3"):
        return "video", "webm"
    return None


class MediaStore:
    def __init__(self, db: Database, folder: Path) -> None:
        self._db = db
        self.folder = folder
        folder.mkdir(parents=True, exist_ok=True)

    def all(self) -> list[dict]:
        rows = self._db.query(
            "SELECT id, name, kind, size FROM media ORDER BY created_at, rowid"
        )
        return [{**dict(row), "url": f"/media/{row['id']}"} for row in rows]

    def find(self, media_id: str | None) -> dict | None:
        """The stored picture or video, or None if it is gone."""
        if not media_id:
            return None
        row = self._db.query_one("SELECT * FROM media WHERE id = ?", [media_id])
        if row is None or not (self.folder / row["filename"]).is_file():
            return None
        return {
            "id": row["id"],
            "name": row["name"],
            "kind": row["kind"],
            "size": row["size"],
            "url": f"/media/{row['id']}",
            "path": self.folder / row["filename"],
        }

    def public(self, media_id: str | None) -> dict | None:
        """Like `find`, without the place on disk. Safe to send to a screen."""
        item = self.find(media_id)
        return item and {k: v for k, v in item.items() if k != "path"}

    def new_upload(self) -> Path:
        """Where to write an upload before `add` checks it."""
        return self.folder / f"{new_id()}.upload"

    def add(self, upload: Path, name: str) -> dict:
        """Keep an uploaded file. Deletes it and raises if it is not usable."""
        with upload.open("rb") as file:
            found = sniff(file.read(16))
        if found is None:
            upload.unlink(missing_ok=True)
            raise UnsupportedMedia(
                "Use a picture (JPG, PNG, WebP, GIF) or a video (MP4 or WebM)."
            )
        kind, extension = found
        media_id = new_id()
        filename = f"{media_id}.{extension}"
        size = upload.stat().st_size
        os.replace(upload, self.folder / filename)
        self._db.insert(
            "media",
            id=media_id,
            name=name[:200] or filename,
            kind=kind,
            filename=filename,
            size=size,
        )
        item = self.public(media_id)
        assert item
        return item

    def delete(self, media_id: str) -> None:
        row = self._db.query_one("SELECT * FROM media WHERE id = ?", [media_id])
        if row is None:
            raise MediaNotFound(media_id)
        self._db.execute("DELETE FROM media WHERE id = ?", [media_id])
        try:
            (self.folder / row["filename"]).unlink(missing_ok=True)
        except PermissionError:
            pass  # Windows: a screen is still playing it; the entry is gone

    def import_backgrounds(self, folder: Path, settings) -> int:
        """Add the pictures and videos that come with Nnwom, once each.

        "worship-motion-01.mp4" is shown as "Worship Motion 01". One that was
        deleted later does not come back.
        """
        done = set(settings.get("seeded_media"))
        added = 0
        for path in sorted(folder.glob("*")) if folder.is_dir() else []:
            if path.name in done or not path.is_file():
                continue
            upload = self.new_upload()
            try:
                shutil.copyfile(path, upload)
                self.add(upload, path.stem.replace("-", " ").title())
                added += 1
            except (UnsupportedMedia, OSError):
                upload.unlink(missing_ok=True)
            done.add(path.name)
            settings.set("seeded_media", sorted(done))
        return added
