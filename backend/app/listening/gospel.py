"""Fill the library with the lyrics of the catalog's gospel songs.

The lyrics come from the free LRCLIB service, one song at a time, and are saved
on this laptop. After that, searching by a line of a song and listening work
with no internet, over every song that was found. Songs can be stopped and
resumed: those already saved, or already tried without luck, are skipped.
"""

import json
import threading
import time
from pathlib import Path

from app.library.catalog import Catalog
from app.library.matching import song_from_lyrics
from app.library.normalize import compact
from app.library.songs import SongStore
from app.library.timing import TimingStore, parse_lrc
from app.listening.online import OnlineError, OnlineFinder
from app.presentation.hub import Hub

PAUSE = 0.3  # LRCLIB asks for requests one at a time
GIVE_UP_AFTER = 3  # failures in a row, such as no internet
MIN_LINES = 4  # fewer than this is not a whole song


class GospelDownload:
    def __init__(
        self,
        catalog: Catalog,
        online: OnlineFinder,
        songs: SongStore,
        hub: Hub,
        data_dir: Path,
        timing: TimingStore | None = None,
        pause: float = PAUSE,
    ) -> None:
        self._timing = timing
        self._catalog = catalog
        self._online = online
        self._songs = songs
        self._hub = hub
        self._missed_file = data_dir / "gospel_missed.json"
        self._pause = pause
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._state = {"done": 0, "total": 0, "added": 0, "message": ""}

    def status(self) -> dict:
        have = self._have()
        listed = len(self._catalog.entries)
        saved = sum(1 for e in self._catalog.entries if self._is_saved(e, have))
        return {
            **self._state,
            "running": self.running,
            "listed": listed,
            "saved": saved,
        }

    @property
    def running(self) -> bool:
        return bool(self._thread and self._thread.is_alive())

    def start(self, wait: bool = False) -> None:
        if self.running or not self._catalog:
            return
        self._stop.clear()
        self._state = {"done": 0, "total": 0, "added": 0, "message": ""}
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()
        if wait:
            self._thread.join()

    def stop(self) -> None:
        self._stop.set()

    # ------------------------------------------------------------------

    def _have(self) -> set[str]:
        return {compact(row["title"]) for row in self._songs.summaries()}

    @staticmethod
    def _is_saved(entry, have: set[str]) -> bool:
        return any(compact(name) in have for name in entry.names)

    def _missed(self) -> set[str]:
        try:
            return set(json.loads(self._missed_file.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            return set()

    def _run(self) -> None:
        have, missed = self._have(), self._missed()
        todo = [
            e
            for e in self._catalog.entries
            if not self._is_saved(e, have) and f"{e.title}|{e.artist}" not in missed
        ]
        self._state["total"] = len(todo)
        failures = 0
        for entry in todo:
            if self._stop.is_set():
                self._state["message"] = "Stopped. Start again to carry on."
                break
            try:
                found = self._online.lookup(entry)
            except OnlineError as error:
                failures += 1
                if failures >= GIVE_UP_AFTER:
                    self._state["message"] = str(error)
                    break
                continue
            failures = 0
            self._state["done"] += 1
            if not found or not self._save(entry, found[0]):
                missed.add(f"{entry.title}|{entry.artist}")
            else:
                self._state["added"] += 1
                if self._state["added"] % 20 == 0:
                    self._hub.publish({"type": "songs"})
            if self._state["done"] % 25 == 0:
                self._remember(missed)
            time.sleep(self._pause)
        else:
            self._state["message"] = "Finished."
        self._remember(missed)
        self._hub.publish({"type": "songs"})

    def _save(self, entry, found: dict) -> bool:
        lyrics = found["lyrics"]
        if sum(1 for line in lyrics.splitlines() if line.strip()) < MIN_LINES:
            return False
        song = song_from_lyrics(
            found["title"], entry.artist, lyrics, "Gospel library (LRCLIB)"
        )
        if not song.sections or self._songs.find_copy(song):
            return False
        song_id = self._songs.create(song)
        timed = parse_lrc(found.get("synced") or "")
        if timed and self._timing:
            self._timing.save(song_id, timed, "LRCLIB")
        return True

    def _remember(self, missed: set[str]) -> None:
        try:
            self._missed_file.write_text(json.dumps(sorted(missed)), encoding="utf-8")
        except OSError:
            pass
