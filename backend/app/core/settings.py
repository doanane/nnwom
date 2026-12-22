"""App settings, stored in the database."""

import json
import secrets
from typing import Any

from app.core.db import Database

DEFAULTS: dict[str, Any] = {
    "lines_per_slide": 2,
    "three_as_e": True,
    "font_min": 32,
    "same_size": True,  # one text size on every slide; long lines wrap
    "auto_save_schedule": True,  # the schedule is copied to a file by itself after each change
    "auto_save_online": False,  # a song found online is kept at once, not only when Save is pressed
    "highlight_words": False,  # on Auto, the word being sung has its own colour
    "highlight_color": "#ffd400",
    "default_theme": "",
    "scripture_theme": "",  # the theme new Bible passages use; "" is the default theme
    "presentation_theme": "",  # the theme new presentations use; "" is the default theme
    "logo_media": "",
    "church_name": "",
    "remote_pin": "",
    "ai_provider": "gemini",  # which AI service the assistant tab uses
    "ai_key": "",  # the church's key for that service
    "ai_model_found": "",  # the Google model that answered last (not shown)
    "ai_model": "",  # "" is the service's cheap default
    "audd_token": "",  # the church's own AudD account, for recognition
    "listen_engine": "auto",  # auto, whisper or browser
    "whisper_language": "en",  # en, or auto to let the model guess
    "follow_mode": "time",  # automatic slides: time, words or both
    "follow_seconds": 0,  # seconds a line; 0 works it out from the words
    "listen_mic": "",  # a microphone's name; "" is the one Windows uses
    "seeded_files": [],  # seed files already imported
    "seeded_media": [],  # built-in backgrounds already added
    "library_version": 0,  # the bundled song list already added
    "scripture_confirm": True,  # a place that is heard waits to be accepted before it is shown
    "scripture_listen": False,  # a place spoken aloud ("John 3:16") is shown by itself
    "bibles_looked": False,  # the computer has been searched once for Bible files
    "check_updates": True,  # look for a newer Nnwom when it starts
    "update_skipped": "",  # a version the church chose to skip
    "update_remind": 0,  # not before this time (seconds), after "Remind me later"
    # Used before themes existed; read once to build the "Classic" theme.
    "font_max": 110,
    "background_color": "#000000",
    "text_color": "#ffffff",
    "background_image": "",
}

_HIDDEN = frozenset(
    {"ai_model_found", "library_version", "update_skipped", "update_remind", "seeded_files", "seeded_media", "bibles_looked", "font_max", "background_color", "text_color", "background_image"}
)

# Settings every screen may see. Anything else (the PIN) stays on the laptop.
DISPLAY_KEYS = (
    "lines_per_slide",
    "font_min",
    "same_size",
    "church_name",
    "auto_save_online",
    "auto_save_schedule",
    "highlight_words",
    "highlight_color",
    "scripture_listen",
    "scripture_confirm",
)


class Settings:
    def __init__(self, db: Database) -> None:
        self._db = db
        if not self.get("remote_pin"):
            self.set("remote_pin", f"{secrets.randbelow(10_000):04d}")

    def get(self, key: str) -> Any:
        row = self._db.query_one("SELECT value FROM settings WHERE key = ?", [key])
        return json.loads(row["value"]) if row else DEFAULTS[key]

    def set(self, key: str, value: Any) -> None:
        if key not in DEFAULTS:
            raise KeyError(key)
        encoded = json.dumps(value)
        with self._db.transaction():
            row = self._db.query_one("SELECT id FROM settings WHERE key = ?", [key])
            if row:
                self._db.update("settings", row["id"], value=encoded)
            else:
                self._db.insert("settings", key=key, value=encoded)

    def editable(self) -> dict[str, Any]:
        """Everything shown on the operator's settings screen."""
        return {key: self.get(key) for key in DEFAULTS if key not in _HIDDEN}

    def for_screens(self) -> dict[str, Any]:
        return {key: self.get(key) for key in DISPLAY_KEYS}
