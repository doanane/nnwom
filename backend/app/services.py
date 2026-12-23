"""The app's parts, built once at start-up and shared by every route."""

import logging
import threading
from dataclasses import asdict
from pathlib import Path
from typing import Annotated

from fastapi import Depends, Request

from app.core.db import Database
from app.core.security import PinGuard
from app.core.settings import Settings
from app.core.version import code_version
from app.library.catalog import Catalog
from app.library.messages import BLANK, apply_design
from app.library.parser import build_slides, export_song, resolve_order
from app.library.search import SearchEngine
from app.library.bible import Bible
from app.library.bible_find import Finder
from app.library.bible_online import BibleCatalog
from app.library.bundled import import_library
from app.library.songs import SongStore, import_seed_files
from app.library.timing import TimingStore
from app.listening.gospel import GospelDownload
from app.listening.online import OnlineFinder
from app.listening.sites import SiteFinder
from app.assistant import Assistant
from app.listening.fingerprint import FingerprintStore
from app.listening.whisper import Whisper
from app.presentation.hub import Hub
from app.presentation.live import LiveController
from app.presentation.media import MediaStore
from app.presentation.schedule_files import ScheduleFiles
from app.presentation.setlists import SetlistStore
from app.presentation.themes import ThemeStore
from app.updates import UpdateChecker


class Services:
    def __init__(
        self,
        data_dir: Path,
        seed_dir: Path,
        models_dir: Path | None = None,
        catalog_file: Path | None = None,
        backgrounds_dir: Path | None = None,
        library_file: Path | None = None,
        bible_file: Path | None = None,
    ) -> None:
        self.data_dir = data_dir
        self.db = Database(data_dir / "nnwom.db")
        self.settings = Settings(self.db)
        self.search = SearchEngine(self.db)
        self.songs = SongStore(self.db, self.search)
        self.setlists = SetlistStore(self.db)
        self.media = MediaStore(self.db, data_dir / "uploads" / "media")
        if backgrounds_dir is not None:
            self.media.import_backgrounds(backgrounds_dir, self.settings)
        self.schedule_files = ScheduleFiles(
            data_dir / "schedules", self.setlists, self.songs, self.media
        )
        self.follow = {"on": False, "paused": False, "text": ""}  # shown on phones
        self.quit_requested = threading.Event()  # "Exit" in the app
        # The main window said it is closing (it may only be reloading: it
        # connects again within a second, which clears this).
        self.operator_leaving = threading.Event()
        self.themes = ThemeStore(
            self.db, self.settings, self.media, data_dir / "uploads"
        )
        self.messages = import_seed_files(self.songs, self.settings, seed_dir)
        self.hub = Hub()
        self.live = LiveController(
            self.db,
            self.songs,
            self.settings,
            self.hub,
            self.themes_for_song,
            self.media.public,
        )
        self.pin_guard = PinGuard()
        self.timing = TimingStore(self.db)
        self.fingerprints = FingerprintStore(self.db)
        self.assistant = Assistant(self.settings.get, put_setting=self.settings.set)
        self.catalog = Catalog(catalog_file)
        # The lyrics websites are read only in the real app, never in tests.
        sites = SiteFinder() if catalog_file else None
        self.online = OnlineFinder(catalog=self.catalog, sites=sites)
        self.gospel = GospelDownload(
            self.catalog, self.online, self.songs, self.hub, data_dir, self.timing
        )
        self.whisper = Whisper(data_dir / "models", bundled=models_dir)
        self.version = code_version()  # of the code this copy is running
        # Asked only in the real app, never in tests.
        self.updates = UpdateChecker() if catalog_file else None
        # The songs that come with the app are added in the background, so the
        # window opens at once even on the first start.
        self._library_file = library_file
        self.bible = Bible(bible_file, data_dir / "bibles")
        self.settings.set("scripture_listen", False)  # the microphone is never left on from last time
        self.bible_catalog = BibleCatalog()
        self.bible_finder = Finder(self.bible, lambda: self.hub.publish({"type": "bibles"}))
        if catalog_file and not self.settings.get("bibles_looked"):
            # The first time, look for Bibles the church already has (EasyWorship's, for one).
            threading.Thread(target=self._look_for_bibles, daemon=True).start()
        threading.Thread(target=self._add_bundled_songs, daemon=True).start()

    def _look_for_bibles(self) -> None:
        try:
            self.bible_finder.start(wait=True)
            self.settings.set("bibles_looked", True)
        except Exception:  # a bonus; never stop the app for it
            logging.getLogger(__name__).exception("Could not look for Bibles")

    def _add_bundled_songs(self) -> None:
        publish = lambda: self.hub.publish({"type": "songs"})
        try:
            if import_library(self.songs, self.settings, self._library_file, publish):
                publish()
        except Exception:  # the songs are a bonus; never stop the app for them
            logging.getLogger(__name__).exception("Could not add the bundled songs")

    def screen_settings(self) -> dict:
        logo = self.media.find(self.settings.get("logo_media"))
        return {
            "type": "settings",
            **self.settings.for_screens(),
            "logo_url": logo["url"] if logo else None,
        }

    def song_detail(self, song_id: str) -> dict:
        record = self.songs.get(song_id)
        song = record.song
        order, unknown = resolve_order(song)
        lines = record.lines_per_slide or self.settings.get("lines_per_slide")
        slides = build_slides(song, lines, include_unused=True)
        apply_design(slides, record.design, self.media.public)
        return {
            "kind": record.kind,
            "id": record.id,
            "status": record.status,
            "temporary": record.temporary,
            "title": song.title,
            "artist": song.artist,
            "languages": song.languages,
            "credit": song.credit,
            "default_order": song.order,
            "unknown_order": unknown,
            "sections": [asdict(section) for section in song.sections],
            "slides": [
                {
                    **asdict(slide),
                    "in_order": not order or slide.section_index in order,
                }
                for slide in slides
            ],
            "text": export_song(song),
            "theme_id": record.theme_id,
            "theme": self.themes_for_song(record.theme_id, record.look),
            "look": record.look,
            "lines_per_slide": record.lines_per_slide,
            "lines_used": lines,
            "text_size": record.text_size,
            "updated_at": record.updated_at,
        }

    def themes_for_song(self, theme_id: str | None, look: dict | None = None) -> dict:
        """The song's theme with the song's own choices (colour, bold...) on top."""
        return {**self.themes.resolve(theme_id), **(look or {})}

    def message_detail(self, song_id: str) -> dict:
        """A message as the editor wants it: each slide's label, words and look."""
        record = self.songs.get(song_id)
        looks = record.design.get("slides", [])
        return {
            "id": record.id,
            "title": record.song.title,
            "updated_at": record.updated_at,
            "theme": self.themes_for_song(record.theme_id, record.look),
            "slides": [
                {
                    "label": section.label,
                    "lines": [line for line in section.lines if line != BLANK],
                    "design": looks[number] if number < len(looks) else {},
                }
                for number, section in enumerate(record.song.sections)
            ],
        }

    def save_song(self, song_id: str) -> None:
        """Keep a song that was found online and so far only shown."""
        if self.songs.get(song_id).temporary:
            self.songs.save(song_id)
            self.refresh_if_live(song_id)
            self.hub.publish({"type": "songs"})

    def refresh_if_live(self, song_id: str) -> None:
        if self.live.state.song_id == song_id:
            self.live.refresh()


def services(request: Request) -> Services:
    return request.app.state.services


ServicesDep = Annotated[Services, Depends(services)]
