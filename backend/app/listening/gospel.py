"""Fill the library with the lyrics of gospel songs.

First the songs of Gospel Ghana (ghospel.org, with many Twi songs), which is
quick; then the catalog's songs, from the free LRCLIB service. One song at a time, saved on
this laptop. After that, searching by a line of a song and listening work with
no internet, over every song that was found. Songs can be stopped and resumed:
those already saved, or already tried without luck, are skipped.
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
        self._state = {"done": 0, "total": 0, "added": 0, "message": "", "step": ""}

    def status(self) -> dict:
        have = self._have()
        listed = len(self._catalog.entries)
        saved = sum(1 for e in self._catalog.entries if self._is_saved(e, have))
        return {
            **self._state,
            "running": self.running,
            "listed": listed,
            "saved": saved,
            "missed": sum(1 for m in self._missed() if not m.startswith("ghospel|")),
        }

    @property
    def running(self) -> bool:
        return bool(self._thread and self._thread.is_alive())

    def start(self, wait: bool = False) -> None:
        if self.running or not self._catalog:
            return
        self._stop.clear()
        self._state = {"done": 0, "total": 0, "added": 0, "message": "", "step": ""}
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

    def _ghospel_todo(self, have: set[str], missed: set[str]) -> list[dict]:
        """Songs of Gospel Ghana that this laptop does not have yet."""
        sites = getattr(self._online, "_sites", None)
        if not sites or not hasattr(sites, "ghospel_titles"):
            return []
        try:
            titles = sites.ghospel_titles()
        except (OSError, ValueError):
            return []  # no internet: the first step says so
        return [
            item
            for item in titles
            if compact(item["t"]) not in have and f"ghospel|{item['u']}" not in missed
        ]

    def _run(self) -> None:
        have, missed = self._have(), self._missed()
        todo = [
            e
            for e in self._catalog.entries
            if not self._is_saved(e, have) and f"{e.title}|{e.artist}" not in missed
        ]
        more = self._ghospel_todo(have, missed)
        self._state["total"] = len(todo) + len(more)
        ended = self._run_ghospel(more, missed) or self._run_catalog(todo, missed)
        if not ended:
            added = self._state["added"]
            sites = getattr(self._online, "_sites", None)
            refused = bool(sites and getattr(sites, "ghospel_blocked", lambda: False)())
            self._state["message"] = (
                "Finished. "
                + (f"{added} songs added." if added else "Nothing new to add.")
                + (" Gospel Ghana does not allow Nnwom to read its songs right now, so those were skipped." if refused else "")
            )
        self._remember(missed)
        self._hub.publish({"type": "songs"})

    def _tick(self, missed: set[str], found: bool) -> None:
        self._state["done"] += 1
        if found:
            self._state["added"] += 1
            if self._state["added"] % 20 == 0:
                self._hub.publish({"type": "songs"})
        if self._state["done"] % 25 == 0:
            self._remember(missed)
        time.sleep(self._pause)

    def _stopped(self) -> bool:
        if self._stop.is_set():
            self._state["message"] = "Stopped. Start again to carry on."
        return self._stop.is_set()

    def _run_catalog(self, todo: list, missed: set[str]) -> bool:
        """Songs of the catalog, from LRCLIB. True if it ended early."""
        failures = 0
        self._state["step"] = "Catalog songs"
        for entry in todo:
            if self._stopped():
                return True
            try:
                found = self._online.lookup(entry)
            except OnlineError as error:
                failures += 1
                if failures >= GIVE_UP_AFTER:
                    self._state["message"] = str(error)
                    return True
                continue
            failures = 0
            saved = bool(found) and self._save(entry, found[0])
            if not saved:
                missed.add(f"{entry.title}|{entry.artist}")
            self._tick(missed, saved)
        return False

    def _run_ghospel(self, items: list[dict], missed: set[str]) -> bool:
        """Songs of Gospel Ghana. True if it ended early."""
        failures = 0
        self._state["step"] = "Gospel Ghana songs"
        sites = getattr(self._online, "_sites", None)
        for item in items:
            if self._stopped():
                return True
            try:
                found = sites.ghospel_song(item)
            except (OSError, ValueError) as error:
                failures += 1
                if failures >= GIVE_UP_AFTER:
                    self._state["message"] = f"Gospel Ghana: {error}"
                    return True
                continue
            failures = 0
            saved = bool(found) and self._save_site(found)
            if not saved:
                missed.add(f"ghospel|{item['u']}")
            self._tick(missed, saved)
        return False

    def _save_site(self, found: dict) -> bool:
        lyrics = found["lyrics"]
        if sum(1 for line in lyrics.splitlines() if line.strip()) < MIN_LINES:
            return False
        song = song_from_lyrics(
            found["title"], found.get("artist") or "", lyrics, "Gospel Ghana (ghospel.org)"
        )
        if not song.sections or self._songs.find_copy(song):
            return False
        self._songs.create(song)
        return True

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
