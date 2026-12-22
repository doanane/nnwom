"""Themes: how lyrics look on the projector."""

import json
from pathlib import Path

from app.core.db import Database
from app.core.models import ThemeData
from app.core.settings import Settings
from app.presentation.media import MediaStore


class ThemeNotFound(LookupError):
    pass


class ThemeInUse(ValueError):
    pass


def _gradient(top: str, bottom: str, **extra) -> ThemeData:
    return ThemeData(background_color=top, background_color2=bottom, **extra)


STARTER_THEMES: dict[str, ThemeData] = {
    "Royal Blue": _gradient("#0b1e4d", "#1f4ea8"),
    "Purple Worship": _gradient("#1d0733", "#6b2a8f"),
    "Sunset": _gradient("#3d0f08", "#b4501a"),
    "Forest": _gradient("#041c13", "#1d6b45"),
    "White Paper": _gradient("#ffffff", "#e8e8e8", text_color="#141414", shadow=False),
    "Gold": ThemeData(text_color="#ffd36b", font="Georgia"),
    "Bold Bottom": _gradient(
        "#101010", "#303030", position="bottom", uppercase=True, outline=3
    ),
}


class ThemeStore:
    def __init__(
        self, db: Database, settings: Settings, media: MediaStore, uploads: Path
    ) -> None:
        self._db = db
        self._settings = settings
        self._media = media
        if not db.query_one("SELECT 1 FROM themes"):
            self._first_themes(uploads)

    def _first_themes(self, uploads: Path) -> None:
        """Create the starter themes. "Classic" keeps the look chosen before
        themes existed (colours, text size and background picture)."""
        get = self._settings.get
        classic = ThemeData(
            background_color=get("background_color"),
            background_color2=get("background_color"),
            text_color=get("text_color"),
            text_size=max(20, min(get("font_max"), 300)),
        )
        name = get("background_image")
        picture = uploads / name if name else None
        if picture and picture.is_file():
            copy = self._media.new_upload()
            copy.write_bytes(picture.read_bytes())
            item = self._media.add(copy, "My background")
            classic = classic.model_copy(
                update={"background_type": "image", "media_id": item["id"]}
            )
        with self._db.transaction():
            default = self.create("Classic", classic)["id"]
            for title, data in STARTER_THEMES.items():
                self.create(title, data)
            self._settings.set("default_theme", default)

    def default_id(self) -> str:
        return self._settings.get("default_theme")

    def all(self) -> list[dict]:
        rows = self._db.query("SELECT * FROM themes ORDER BY created_at, rowid")
        return [self._view(row) for row in rows]

    def scripture_id(self) -> str:
        return self._settings.get("scripture_theme")

    def presentation_id(self) -> str:
        return self._settings.get("presentation_theme")

    def _make_kind(self, theme_id: str, kind: str) -> None:
        """File a theme under Song, Scripture or Presentation."""
        row = self._db.query_one("SELECT * FROM themes WHERE id = ?", [theme_id])
        data = ThemeData.model_validate(json.loads(row["data"]))
        if data.kind != kind:
            self._db.update("themes", theme_id, data=data.model_copy(update={"kind": kind}).model_dump_json())

    def set_scripture(self, theme_id: str | None) -> None:
        """The theme for Bible passages. None goes back to the default theme."""
        if theme_id:
            self.get(theme_id)
            self._make_kind(theme_id, "scripture")
        self._settings.set("scripture_theme", theme_id or "")

    def set_presentation(self, theme_id: str | None) -> None:
        """The theme new presentations use. None goes back to the default theme."""
        if theme_id:
            self.get(theme_id)
            self._make_kind(theme_id, "presentation")
        self._settings.set("presentation_theme", theme_id or "")

    def get(self, theme_id: str) -> dict:
        row = self._db.query_one("SELECT * FROM themes WHERE id = ?", [theme_id])
        if row is None:
            raise ThemeNotFound(theme_id)
        return self._view(row)

    def resolve(self, theme_id: str | None) -> dict:
        """The theme to draw with: the one asked for, else the default."""
        for wanted in (theme_id, self.default_id()):
            if wanted:
                try:
                    return self.get(wanted)
                except ThemeNotFound:
                    pass
        return {"id": "", "name": "Plain", **ThemeData().model_dump(), "media": None}

    def create(self, name: str, data: ThemeData) -> dict:
        theme_id = self._db.insert("themes", name=name, data=data.model_dump_json())
        return self.get(theme_id)

    def update(self, theme_id: str, name: str, data: ThemeData) -> dict:
        self.get(theme_id)
        self._db.update("themes", theme_id, name=name, data=data.model_dump_json())
        return self.get(theme_id)

    def set_default(self, theme_id: str) -> None:
        """The theme of its own list that is used when nothing else is chosen."""
        found = self.get(theme_id)
        if found["kind"] == "scripture":
            self.set_scripture(theme_id)
        elif found["kind"] == "presentation":
            self.set_presentation(theme_id)
        else:
            self._settings.set("default_theme", theme_id)

    def delete(self, theme_id: str) -> None:
        self.get(theme_id)
        if theme_id == self.default_id():
            raise ThemeInUse("Make another theme the default before deleting this one.")
        if theme_id == self.scripture_id():
            self._settings.set("scripture_theme", "")
        if theme_id == self.presentation_id():
            self._settings.set("presentation_theme", "")
        with self._db.transaction():
            self._db.execute(
                "UPDATE songs SET theme_id = NULL WHERE theme_id = ?", [theme_id]
            )
            self._db.execute("DELETE FROM themes WHERE id = ?", [theme_id])

    def _view(self, row) -> dict:
        data = ThemeData.model_validate(json.loads(row["data"])).model_dump()
        item = self._media.find(data["media_id"])
        if data["background_type"] != "color" and (
            item is None or item["kind"] != data["background_type"]
        ):
            data["background_type"] = "color"  # the picture or video is gone
        media = None
        if item and data["background_type"] != "color":
            media = {"url": item["url"], "kind": item["kind"], "name": item["name"]}
        return {
            "id": row["id"],
            "name": row["name"],
            **data,
            "media": media,
            "is_default": row["id"] == self.default_id(),
            "is_scripture": row["id"] == self.scripture_id(),
            "is_presentation": row["id"] == self.presentation_id(),
            "updated_at": row["updated_at"],
        }
