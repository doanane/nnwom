"""Schedules saved as files in the app's data folder, and opened again.

A schedule is always kept in the database as it is changed. Saving also writes
it to a file (.nnwom, which is plain JSON), so it can be kept, copied to another
laptop, or brought back (File > Open Schedule) after being deleted.
"""

import json
import re
from datetime import date
from pathlib import Path

from app.library.normalize import compact
from app.library.songs import SongNotFound, SongStore
from app.presentation.media import MediaStore
from app.presentation.setlists import SetlistStore

FORMAT = 1
EXTENSION = ".nnwom"
EXTENSIONS = (".nnwom", ".json")  # .json: files saved by older versions


def _file_name(name: str, day: str) -> str:
    safe = re.sub(r"[^\w\- ]+", "", name).strip()
    return f"{safe or 'Schedule'} - {day}{EXTENSION}"


class ScheduleFiles:
    def __init__(
        self,
        folder: Path,
        setlists: SetlistStore,
        songs: SongStore,
        media: MediaStore,
    ) -> None:
        self.folder = folder
        self._setlists = setlists
        self._songs = songs
        self._media = media

    def build(self, setlist_id: str) -> dict:
        """The schedule as the data kept in a file."""
        setlist = self._setlists.get(setlist_id)
        return {
            "format": FORMAT,
            "name": setlist["name"],
            "service_date": setlist["service_date"],
            "items": [
                {
                    "kind": item["kind"],
                    "title": item["title"],
                    "song_id": item["song_id"],
                    "media_id": item["media_id"],
                    "sung": item["sung"],
                }
                for item in setlist["items"]
            ],
        }

    def save(self, setlist_id: str) -> dict:
        """Write a schedule to its file (the same name and day: the same file)."""
        data = self.build(setlist_id)
        setlist = {"name": data["name"], "service_date": data["service_date"]}
        self.folder.mkdir(parents=True, exist_ok=True)
        path = self.folder / _file_name(setlist["name"], setlist["service_date"])
        path.write_text(json.dumps(data, indent=2, ensure_ascii=False), "utf-8")
        return {"file": path.name, "path": str(path), "items": len(data["items"])}

    def files(self) -> list[dict]:
        """The saved schedules, newest first."""
        found = []
        paths = (
            [p for p in self.folder.iterdir() if p.suffix.lower() in EXTENSIONS]
            if self.folder.is_dir()
            else []
        )
        for path in paths:
            try:
                data = json.loads(path.read_text("utf-8"))
                found.append(
                    {
                        "file": path.name,
                        "name": str(data["name"]),
                        "service_date": str(data["service_date"]),
                        "items": len(data["items"]),
                        "saved": path.stat().st_mtime,
                    }
                )
            except (OSError, ValueError, KeyError, TypeError):
                continue  # not one of ours
        return sorted(found, key=lambda f: -f["saved"])

    def open(self, file: str) -> dict:
        """Make a new schedule from a saved file. Songs and media are found again
        by their id, or else by their name; those missing are listed."""
        if Path(file).name != file:
            raise FileNotFoundError(file)
        return self.restore(json.loads((self.folder / file).read_text("utf-8")))

    def open_path(self, path: str) -> dict:
        """Open a schedule file from anywhere on this laptop (double-clicked in
        Windows, or chosen with Browse)."""
        file = Path(path)
        if file.suffix.lower() not in EXTENSIONS or not file.is_file():
            raise FileNotFoundError(path)
        if file.stat().st_size > 5_000_000:
            raise ValueError("too large")
        return self.restore(json.loads(file.read_text("utf-8")))

    def restore(self, data: dict) -> dict:
        """Make a new schedule from the data of a file."""
        if not isinstance(data, dict) or not isinstance(data.get("items"), list):
            raise ValueError("not a schedule")
        made = self._setlists.create(
            str(data["name"]), date.fromisoformat(str(data["service_date"]))
        )
        by_title = {compact(row["title"]): row["id"] for row in self._songs.summaries()}
        by_name = {compact(m["name"]): m["id"] for m in self._media.all()}
        skipped = []
        for item in data["items"]:
            song_id, media_id = item.get("song_id"), item.get("media_id")
            if song_id:
                song_id = self._existing_song(song_id) or by_title.get(
                    compact(item.get("title") or "")
                )
            if media_id:
                media_id = (
                    media_id
                    if self._media.find(media_id)
                    else by_name.get(compact(item.get("title") or ""))
                )
            if not (song_id or media_id):
                skipped.append(item.get("title") or "an item")
                continue
            self._setlists.add_item(made["id"], song_id, media_id)
        return {"setlist": self._setlists.get(made["id"]), "skipped": skipped}

    def _existing_song(self, song_id: str) -> str | None:
        try:
            return None if self._songs.get(song_id).temporary else song_id
        except SongNotFound:
            return None
