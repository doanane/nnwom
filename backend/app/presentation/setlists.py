"""Setlists (the Schedule): songs, pictures and videos for one service, in order."""

from datetime import date

from app.core.db import Database


class SetlistNotFound(LookupError):
    pass


class SetlistStore:
    def __init__(self, db: Database) -> None:
        self._db = db

    def all(self) -> list[dict]:
        rows = self._db.query(
            """
            SELECT id, name, service_date FROM setlists
            ORDER BY service_date DESC, created_at DESC
            """
        )
        return [dict(row) for row in rows]

    def for_date(self, day: date) -> dict | None:
        row = self._db.query_one(
            """
            SELECT id FROM setlists WHERE service_date = ?
            ORDER BY created_at DESC LIMIT 1
            """,
            [day.isoformat()],
        )
        return self.get(row["id"]) if row else None

    def get(self, setlist_id: str) -> dict:
        with self._db.consistent_read():
            row = self._db.query_one(
                "SELECT id, name, service_date FROM setlists WHERE id = ?",
                [setlist_id],
            )
            if row is None:
                raise SetlistNotFound(setlist_id)
            items = self._db.query(
                """
                SELECT i.id, i.song_id, i.media_id, i.position, i.sung, s.status,
                    COALESCE(NULLIF(i.title, ''), s.title, m.name) AS title,
                    i.note, s.kind AS song_kind,
                    COALESCE(m.kind, 'song') AS kind
                FROM setlist_items i
                LEFT JOIN songs s ON s.id = i.song_id
                LEFT JOIN media m ON m.id = i.media_id
                WHERE i.setlist_id = ? ORDER BY i.position, i.created_at
                """,
                [setlist_id],
            )
        return {**dict(row), "items": [_item(item) for item in items]}

    def create(self, name: str, service_date: date) -> dict:
        setlist_id = self._db.insert(
            "setlists", name=name, service_date=service_date.isoformat()
        )
        return self.get(setlist_id)

    def copy(self, setlist_id: str, day: date) -> dict:
        """The same songs, pictures and notes again, for another day. Nothing is marked as sung."""
        source = self.get(setlist_id)
        made = self.create(source["name"], day)
        for item in source["items"]:
            added = self.add_item(made["id"], item["song_id"], item["media_id"])
            if item["note"]:
                self.set_text(added["items"][-1]["id"], note=item["note"])
        return self.get(made["id"])

    def rename(
        self, setlist_id: str, name: str | None, service_date: date | None
    ) -> dict:
        self.get(setlist_id)
        changes = {}
        if name:
            changes["name"] = name
        if service_date:
            changes["service_date"] = service_date.isoformat()
        if changes:
            self._db.update("setlists", setlist_id, **changes)
        return self.get(setlist_id)

    def delete(self, setlist_id: str) -> None:
        self.get(setlist_id)
        self._db.execute("DELETE FROM setlists WHERE id = ?", [setlist_id])

    def add_item(
        self,
        setlist_id: str,
        song_id: str | None = None,
        media_id: str | None = None,
        index: int | None = None,
    ) -> dict:
        """Add a song or media at `index`, or at the end."""
        with self._db.transaction():
            order = [item["id"] for item in self.get(setlist_id)["items"]]
            row = self._db.query_one(
                """
                SELECT COALESCE(MAX(position) + 1, 0) AS next
                FROM setlist_items WHERE setlist_id = ?
                """,
                [setlist_id],
            )
            item_id = self._db.insert(
                "setlist_items",
                setlist_id=setlist_id,
                song_id=song_id,
                media_id=media_id,
                position=row["next"],
                sung=0,
            )
            if index is not None and index < len(order):
                order.insert(index, item_id)
                self.reorder(setlist_id, order)
        return self.get(setlist_id)

    def set_sung(self, item_id: str, sung: bool) -> dict:
        setlist_id = self._setlist_of(item_id)
        self._db.update("setlist_items", item_id, sung=int(sung))
        return self.get(setlist_id)

    def set_text(self, item_id: str, **changes: str | None) -> dict:
        """Change the title or note shown for one place in the schedule. An empty
        title goes back to the song's own title."""
        setlist_id = self._setlist_of(item_id)
        values = {k: (v.strip() or None) for k, v in changes.items() if v is not None}
        if values:
            self._db.update("setlist_items", item_id, **values)
        return self.get(setlist_id)

    def remove_item(self, item_id: str) -> dict:
        setlist_id = self._setlist_of(item_id)
        self._db.execute("DELETE FROM setlist_items WHERE id = ?", [item_id])
        return self.get(setlist_id)

    def reorder(self, setlist_id: str, item_ids: list[str]) -> dict:
        """Put the items in the given order. Items not listed go to the end."""
        with self._db.transaction():
            current = [item["id"] for item in self.get(setlist_id)["items"]]
            wanted = [i for i in dict.fromkeys(item_ids) if i in current]
            wanted += [i for i in current if i not in wanted]
            for position, item_id in enumerate(wanted):
                self._db.update("setlist_items", item_id, position=position)
        return self.get(setlist_id)

    def _setlist_of(self, item_id: str) -> str:
        row = self._db.query_one(
            "SELECT setlist_id FROM setlist_items WHERE id = ?", [item_id]
        )
        if row is None:
            raise SetlistNotFound(item_id)
        return row["setlist_id"]


def _item(row) -> dict:
    media_id = row["media_id"]
    return {
        **dict(row),
        "sung": bool(row["sung"]),
        "url": f"/media/{media_id}" if media_id else None,
    }
