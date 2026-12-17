"""Live state: what is on the screens right now.

The server holds the only copy of the truth. Every change goes through
`LiveController.set_live`, which saves it, logs it and tells every screen.
Phase 2 (follow along) should call that same method with source "auto".
"""

import json
import threading
from collections.abc import Callable
from dataclasses import asdict, dataclass, replace
from datetime import UTC, datetime, timedelta
from typing import Any

from app.core.db import Database, now_iso
from app.core.settings import Settings
from app.library.messages import apply_design
from app.library.parser import Slide, build_slides
from app.library.songs import SongNotFound, SongRecord, SongStore
from app.presentation.hub import Hub
from app.presentation.media import MediaNotFound

# live_state holds exactly one row.
LIVE_ROW_ID = "00000000-0000-0000-0000-000000000001"

IDLE, SONG, LIVE_TYPE = "idle", "song", "live_type"


# ---------------------------------------------------------------- live state


@dataclass(frozen=True)
class MediaCue:
    """The picture or video on screen, and where a video has got to."""

    id: str
    paused: bool = False
    position: float = 0.0  # seconds played at the moment in `since`
    since: str = ""  # UTC time of the last play, pause or restart
    muted: bool = False
    loop: bool = False

    def at(self, now: datetime) -> float:
        """Seconds into the video now."""
        if self.paused or not self.since:
            return self.position
        played = (now - datetime.fromisoformat(self.since)).total_seconds()
        return self.position + max(0.0, played)


def _stamp(moment: datetime) -> str:
    return moment.isoformat(timespec="milliseconds")


@dataclass(frozen=True)
class LiveState:
    song_id: str | None = None
    slide_index: int = 0
    black: bool = False
    clear: bool = False
    mode: str = IDLE
    logo: bool = False
    countdown_end: str | None = None  # UTC time the countdown reaches zero
    countdown_label: str = ""
    media: MediaCue | None = None  # shown instead of the words


NO_COUNTDOWN: tuple[str | None, str] = (None, "")
# What "show this slide" switches off.
SHOW: dict = {
    "black": False,
    "clear": False,
    "logo": False,
    "countdown": NO_COUNTDOWN,
    "media": False,
}


class LiveController:
    def __init__(
        self,
        db: Database,
        songs: SongStore,
        settings: Settings,
        hub: Hub,
        theme_for: Callable[..., dict] = lambda *_: {},
        media_for: Callable[[str], dict | None] = lambda _: None,
    ) -> None:
        self._theme_for = theme_for
        self._media_for = media_for
        self._db = db
        self._songs = songs
        self._settings = settings
        self._hub = hub
        self._lock = threading.RLock()
        self._source = "operator"
        self._updated_at = now_iso()
        self._record: SongRecord | None = None
        self._slides: list[Slide] = []
        self.state = self._restore()

    def _restore(self) -> LiveState:
        """Load the state saved before the last shutdown or power cut."""
        row = self._db.query_one("SELECT * FROM live_state WHERE id = ?", [LIVE_ROW_ID])
        if row is None:
            self._db.insert("live_state", id=LIVE_ROW_ID)
            return LiveState()
        self._updated_at = row["updated_at"]
        self._load_song(row["song_id"], missing_ok=True)
        screens = {
            "black": bool(row["black"]),
            "logo": bool(row["logo"]),
            "countdown_end": row["countdown_end"],
            "countdown_label": row["countdown_label"],
            "media": self._restore_media(row["media"]),
        }
        if self._record is None:
            return LiveState(**screens)
        return LiveState(
            **screens,
            song_id=row["song_id"],
            slide_index=self._clamp(row["slide_index"]),
            clear=bool(row["clear"]),
            mode=row["mode"],
        )

    def _restore_media(self, saved: str | None) -> MediaCue | None:
        """A video comes back paused: no surprise sound after a restart."""
        if not saved:
            return None
        cue = MediaCue(**json.loads(saved))
        if self._media_for(cue.id) is None:
            return None
        return replace(cue, paused=True)

    # ------------------------------------------------------------ the gate

    def set_live(
        self,
        song_id: str | None,
        slide_index: int,
        source: str,
        *,
        black: bool | None = None,
        clear: bool | None = None,
        mode: str | None = None,
        logo: bool | None = None,
        countdown: tuple[str | None, str] | None = None,
        media: MediaCue | bool | None = None,
    ) -> dict:
        """The one way to change what is live.

        Showing a different slide turns Black, Clear, Logo, the countdown and
        any picture or video off, unless the arguments say otherwise.
        `countdown` is (end time, label); `media` False takes the media off.
        Raises SongNotFound or MediaNotFound.
        """
        with self._lock:
            old = self.state
            previous_song, previous_slides = self._record, self._slides
            self._load_song(song_id)
            try:
                index = self._clamp(slide_index)
                moved = song_id != old.song_id or index != old.slide_index
                if mode is None:
                    if song_id == old.song_id:
                        mode = old.mode
                    else:
                        mode = SONG if song_id else IDLE
                if countdown is None:
                    countdown = (
                        NO_COUNTDOWN
                        if moved
                        else (old.countdown_end, old.countdown_label)
                    )
                if media is None:
                    media = False if moved else old.media
                elif media and self._media_for(media.id) is None:
                    raise MediaNotFound(media.id)
                new = LiveState(
                    media=media or None,
                    logo=logo if logo is not None else old.logo and not moved,
                    countdown_end=countdown[0],
                    countdown_label=countdown[1],
                    song_id=song_id,
                    slide_index=index,
                    black=black if black is not None else old.black and not moved,
                    clear=clear if clear is not None else old.clear and not moved,
                    mode=mode,
                )
                if new != old:
                    asked = {"black": black, "clear": clear, "logo": logo}
                    self._save(new, self._events(old, new, asked), source)
            except Exception:
                self._record, self._slides = previous_song, previous_slides
                raise
            self.state = new
            self._source = source
            payload = self._payload()
            self._hub.publish(payload)
            return payload

    def _events(
        self, old: LiveState, new: LiveState, asked: dict[str, bool | None]
    ) -> list[str]:
        events = []
        if new.song_id != old.song_id:
            events.append("went_live" if new.song_id else "clear")
        elif new.slide_index != old.slide_index:
            events.append("slide_change")
        for name, value in asked.items():
            if value is not None and getattr(new, name) != getattr(old, name):
                events.append(name)
        if new.countdown_end and new.countdown_end != old.countdown_end:
            events.append("countdown")
        return events

    def _save(self, state: LiveState, events: list[str], source: str) -> None:
        stamp = now_iso()
        with self._db.transaction():
            self._db.update(
                "live_state",
                LIVE_ROW_ID,
                song_id=state.song_id,
                slide_index=state.slide_index,
                black=int(state.black),
                clear=int(state.clear),
                mode=state.mode,
                logo=int(state.logo),
                countdown_end=state.countdown_end,
                countdown_label=state.countdown_label,
                media=json.dumps(asdict(state.media)) if state.media else None,
            )
            for event in events:
                self._db.insert(
                    "service_log",
                    song_id=state.song_id,
                    event=event,
                    source=source,
                    timestamp=stamp,
                )
        self._updated_at = stamp

    # ------------------------------------------------------------ commands

    def step(self, delta: int, source: str) -> dict:
        """Next or previous slide. Does nothing while media is on screen."""
        with self._lock:
            state = self.state
            if state.song_id is None or state.media:
                return self.snapshot()
            return self.set_live(state.song_id, state.slide_index + delta, source)

    def toggle_black(self, source: str, value: bool | None = None) -> dict:
        with self._lock:
            state = self.state
            black = not state.black if value is None else value
            return self.set_live(
                state.song_id,
                state.slide_index,
                source,
                black=black,
                clear=state.clear,
            )

    def toggle_clear(self, source: str, value: bool | None = None) -> dict:
        with self._lock:
            state = self.state
            clear = not state.clear if value is None else value
            return self.set_live(
                state.song_id,
                state.slide_index,
                source,
                black=state.black,
                clear=clear,
            )

    def toggle_logo(self, source: str, value: bool | None = None) -> dict:
        """Show the church logo instead of the words."""
        with self._lock:
            state = self.state
            logo = not state.logo if value is None else value
            return self.set_live(
                state.song_id,
                state.slide_index,
                source,
                logo=logo,
                black=False if logo else state.black,
                clear=state.clear,
                countdown=NO_COUNTDOWN if logo else None,
            )

    def countdown(self, seconds: int | None, label: str, source: str) -> dict:
        """Count down on the screens, or stop counting if `seconds` is None."""
        with self._lock:
            state = self.state
            if seconds is None:
                countdown = NO_COUNTDOWN
            else:
                end = datetime.now(UTC) + timedelta(seconds=seconds)
                countdown = (end.isoformat(timespec="milliseconds"), label)
            starting = seconds is not None
            return self.set_live(
                state.song_id,
                state.slide_index,
                source,
                countdown=countdown,
                black=False if starting else state.black,
                logo=False if starting else state.logo,
                clear=state.clear,
            )

    # ------------------------------------------------------------ media

    def show_media(self, media_id: str, source: str) -> dict:
        """Put a picture or video on screen, from its start, with sound."""
        with self._lock:
            cue = MediaCue(id=media_id, since=_stamp(datetime.now(UTC)))
            state = self.state
            changes = SHOW | {"media": cue}
            return self.set_live(state.song_id, state.slide_index, source, **changes)

    def hide_media(self, source: str) -> dict:
        """Take the media off and show the words again."""
        with self._lock:
            return self._with_media(False, source)

    def control_media(
        self, control: str, source: str, value: bool | None = None
    ) -> dict:
        """`control` is "play", "restart", "mute" or "loop". A missing value
        switches play, mute or loop the other way."""
        with self._lock:
            cue = self.state.media
            if cue is None:
                return self.snapshot()
            now = datetime.now(UTC)
            position, paused = cue.at(now), cue.paused
            changes = {}
            if control == "play":
                paused = not paused if value is None else not value
            elif control == "restart":
                position, paused = 0.0, False
            elif control == "mute":
                changes["muted"] = not cue.muted if value is None else value
            elif control == "loop":
                changes["loop"] = not cue.loop if value is None else value
            cue = replace(
                cue,
                position=round(position, 3),
                paused=paused,
                since=_stamp(now),
                **changes,
            )
            return self._with_media(cue, source)

    def _with_media(self, media: MediaCue | bool, source: str) -> dict:
        """Change the media and leave the rest of the screen as it is."""
        state = self.state
        return self.set_live(
            state.song_id,
            state.slide_index,
            source,
            black=state.black,
            clear=state.clear,
            media=media,
        )

    # ------------------------------------------------------------ jumping

    def jump_to_section(self, number: int, source: str) -> dict:
        """Jump to section `number` (1 = the first section as written)."""
        with self._lock:
            return self._jump(lambda slide: slide.section_index == number - 1, source)

    def jump_to_chorus(self, source: str) -> dict:
        with self._lock:
            return self._jump(lambda slide: slide.section_type == "chorus", source)

    def _jump(self, wanted, source: str) -> dict:
        """Go to the start of a wanted section.

        If it is already showing, restart it. Otherwise go to its next
        appearance after the current slide, so that Next then follows on
        naturally; if there is none, its first appearance.
        """
        state, slides = self.state, self._slides
        if not slides:
            return self.snapshot()
        index = state.slide_index
        if wanted(slides[index]):
            while slides[index].first_line > 0:
                index -= 1
        else:
            starts = [s.index for s in slides if s.first_line == 0 and wanted(s)]
            if not starts:
                return self.snapshot()
            index = next((i for i in starts if i > index), starts[0])
        return self.set_live(state.song_id, index, source, **SHOW)

    def type_line(
        self, text: str, draft_id: str | None, new_section: bool, source: str
    ) -> tuple[str, dict]:
        """Save a live-typed line to a draft song and show it at once."""
        with self._lock:
            song_id, added = self._songs.type_line(text, draft_id, new_section)
            if not added:
                # A section header: nothing new to show yet.
                if song_id == self.state.song_id:
                    return song_id, self.refresh(source)
                return song_id, self.snapshot()
            record = self._songs.get(song_id)
            last = len(record.song.sections) - 1
            # The newest slide of the newest section holds the line just typed.
            newest = [s for s in self._build(record) if s.section_index == last][-1]
            state = self.set_live(song_id, newest.index, source, mode=LIVE_TYPE, **SHOW)
            return song_id, state

    def refresh(self, source: str = "operator") -> dict:
        """Re-read the live song after it was edited or settings changed,
        staying on the same lyric line where possible."""
        with self._lock:
            state = self.state
            gone = state.media and self._media_for(state.media.id) is None
            media = False if gone else state.media or False
            if state.song_id is None:
                if gone:
                    return self.set_live(
                        None, 0, source, black=state.black, media=False
                    )
                payload = self.snapshot()
                self._hub.publish(payload)  # the theme or logo may have changed
                return payload
            old = self._slides[state.slide_index] if self._slides else None
            try:
                slides = self._build(self._songs.get(state.song_id))
            except SongNotFound:
                return self.set_live(
                    None, 0, source, black=state.black, clear=False, media=media
                )
            return self.set_live(
                state.song_id,
                _same_place(old, state.slide_index, slides),
                source,
                black=state.black,
                clear=state.clear,
                media=media,
            )

    def song_deleted(self, song_id: str) -> None:
        with self._lock:
            if self.state.song_id == song_id:
                self.refresh()

    # ------------------------------------------------------------ helpers

    def _media_payload(self, cue: MediaCue | None) -> dict | None:
        item = self._media_for(cue.id) if cue else None
        if item is None:
            return None
        return {
            **item,
            "paused": cue.paused,
            "muted": cue.muted,
            "loop": cue.loop,
            "at": round(cue.at(datetime.now(UTC)), 3),
            "cue": cue.since,  # changes when a screen should check its place
        }

    def _build(self, record: SongRecord) -> list[Slide]:
        lines = record.lines_per_slide or self._settings.get("lines_per_slide")
        slides = build_slides(record.song, lines, include_unused=True)
        return apply_design(slides, record.design, self._media_for)

    def _load_song(self, song_id: str | None, missing_ok: bool = False) -> None:
        record = None
        if song_id is not None:
            try:
                record = self._songs.get(song_id)
            except SongNotFound:
                if not missing_ok:
                    raise
        self._record = record
        self._slides = self._build(record) if record else []

    def _clamp(self, index: int) -> int:
        return max(0, min(index, len(self._slides) - 1))

    def snapshot(self) -> dict:
        with self._lock:
            return self._payload()

    def _payload(self) -> dict[str, Any]:
        state, record, slides = self.state, self._record, self._slides

        def slide_at(index: int) -> dict | None:
            return asdict(slides[index]) if 0 <= index < len(slides) else None

        return {
            "type": "state",
            **asdict(state),
            "title": record.song.title if record else None,
            "status": record.status if record else None,
            "temporary": record.temporary if record else False,
            "artist": record.song.artist if record else None,
            "credit": record.song.credit if record else None,
            "text_size": record.text_size if record else None,
            "theme": self._theme_for(
                record.theme_id if record else None, record.look if record else None
            ),
            "song_updated_at": record.updated_at if record else None,
            "media": self._media_payload(state.media),
            "slide_count": len(slides),
            "current": slide_at(state.slide_index),
            "next": slide_at(state.slide_index + 1),
            "source": self._source,
            "updated_at": self._updated_at,
        }


def _same_place(old: Slide | None, index: int, slides: list[Slide]) -> int:
    """The slide in the rebuilt list that shows what `old` was showing."""
    if old is None or not old.lines:
        return index
    line = old.lines[0]
    matches = [
        s.index
        for s in slides
        if s.section_label == old.section_label and line in s.lines
    ]
    if not matches:
        return index
    return min(matches, key=lambda i: abs(i - index))
