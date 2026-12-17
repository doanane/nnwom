"""SQLite connection, schema and migrations.

One connection is shared by the whole app and guarded by a lock. The database
runs in WAL mode with synchronous=FULL, so a change that has been committed
survives a power cut.
"""

import sqlite3
import threading
import uuid
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

_TIMESTAMPS = "created_at TEXT NOT NULL, updated_at TEXT NOT NULL"

# Each entry upgrades the database by one version. Never edit an entry that has
# been released; add a new one.
_MIGRATIONS = [
    f"""
    CREATE TABLE songs (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        title_normalized TEXT NOT NULL,
        title_compact TEXT NOT NULL,
        artist TEXT,
        languages TEXT NOT NULL DEFAULT '[]',
        credit TEXT,
        status TEXT NOT NULL CHECK (status IN ('draft', 'approved')),
        default_order TEXT,
        {_TIMESTAMPS}
    );
    CREATE INDEX songs_title_compact ON songs (title_compact);

    CREATE TABLE sections (
        id TEXT PRIMARY KEY,
        song_id TEXT NOT NULL REFERENCES songs (id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        label TEXT NOT NULL,
        position INTEGER NOT NULL,
        {_TIMESTAMPS}
    );
    CREATE INDEX sections_song ON sections (song_id, position);

    CREATE TABLE lines (
        id TEXT PRIMARY KEY,
        section_id TEXT NOT NULL REFERENCES sections (id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        text TEXT NOT NULL,
        text_normalized TEXT NOT NULL,
        {_TIMESTAMPS}
    );
    CREATE INDEX lines_section ON lines (section_id, position);

    CREATE TABLE setlists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        service_date TEXT NOT NULL,
        {_TIMESTAMPS}
    );

    CREATE TABLE setlist_items (
        id TEXT PRIMARY KEY,
        setlist_id TEXT NOT NULL REFERENCES setlists (id) ON DELETE CASCADE,
        song_id TEXT NOT NULL REFERENCES songs (id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        sung INTEGER NOT NULL DEFAULT 0,
        {_TIMESTAMPS}
    );
    CREATE INDEX setlist_items_list ON setlist_items (setlist_id, position);

    CREATE TABLE live_state (
        id TEXT PRIMARY KEY,
        song_id TEXT,
        slide_index INTEGER NOT NULL DEFAULT 0,
        black INTEGER NOT NULL DEFAULT 0,
        clear INTEGER NOT NULL DEFAULT 0,
        mode TEXT NOT NULL DEFAULT 'idle',
        {_TIMESTAMPS}
    );

    -- No foreign key: the log must survive when a song is deleted.
    CREATE TABLE service_log (
        id TEXT PRIMARY KEY,
        song_id TEXT,
        event TEXT NOT NULL,
        source TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        {_TIMESTAMPS}
    );
    CREATE INDEX service_log_time ON service_log (timestamp);

    CREATE TABLE settings (
        id TEXT PRIMARY KEY,
        key TEXT NOT NULL UNIQUE,
        value TEXT NOT NULL,
        {_TIMESTAMPS}
    );

    -- Search index. search_docs maps an FTS rowid back to a title or a line.
    CREATE TABLE search_docs (
        rowid INTEGER PRIMARY KEY,
        song_id TEXT NOT NULL REFERENCES songs (id) ON DELETE CASCADE,
        line_id TEXT,
        priority INTEGER NOT NULL
    );
    CREATE INDEX search_docs_song ON search_docs (song_id);
    CREATE VIRTUAL TABLE search_words USING fts5(
        text, tokenize = 'unicode61', prefix = '1 2 3'
    );
    CREATE VIRTUAL TABLE search_compact USING fts5(text, tokenize = 'trigram');
    """,
    # A temporary song was shown from an online search but not saved.
    "ALTER TABLE songs ADD COLUMN temporary INTEGER NOT NULL DEFAULT 0;",
    # Themes, backgrounds, per-song style, Logo and Countdown.
    f"""
    CREATE TABLE themes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        data TEXT NOT NULL,
        {_TIMESTAMPS}
    );
    CREATE TABLE media (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
        filename TEXT NOT NULL,
        size INTEGER NOT NULL,
        {_TIMESTAMPS}
    );
    ALTER TABLE songs ADD COLUMN theme_id TEXT;
    ALTER TABLE songs ADD COLUMN lines_per_slide INTEGER;
    ALTER TABLE songs ADD COLUMN text_size INTEGER;
    ALTER TABLE live_state ADD COLUMN logo INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE live_state ADD COLUMN countdown_end TEXT;
    ALTER TABLE live_state ADD COLUMN countdown_label TEXT NOT NULL DEFAULT '';
    """,
    # A schedule item is a song, or a picture or video. Either can be live.
    f"""
    CREATE TABLE schedule_new (
        id TEXT PRIMARY KEY,
        setlist_id TEXT NOT NULL REFERENCES setlists (id) ON DELETE CASCADE,
        song_id TEXT REFERENCES songs (id) ON DELETE CASCADE,
        media_id TEXT REFERENCES media (id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        sung INTEGER NOT NULL DEFAULT 0,
        {_TIMESTAMPS},
        CHECK ((song_id IS NULL) != (media_id IS NULL))
    );
    INSERT INTO schedule_new
        (id, setlist_id, song_id, position, sung, created_at, updated_at)
    SELECT id, setlist_id, song_id, position, sung, created_at, updated_at
    FROM setlist_items;
    DROP TABLE setlist_items;
    ALTER TABLE schedule_new RENAME TO setlist_items;
    CREATE INDEX setlist_items_list ON setlist_items (setlist_id, position);
    ALTER TABLE live_state ADD COLUMN media TEXT;
    """,
    # When each line of a song is sung, and the tempo chosen for it.
    """
    CREATE TABLE song_timing (
        song_id TEXT PRIMARY KEY REFERENCES songs (id) ON DELETE CASCADE,
        lines TEXT NOT NULL,
        source TEXT NOT NULL,
        tempo REAL NOT NULL DEFAULT 1.0
    );
    """,
    # Set by the operator: slides move `delay` seconds later; `per_line` seconds
    # a line when there is no real timing (0: worked out from the words).
    """
    ALTER TABLE song_timing ADD COLUMN delay REAL NOT NULL DEFAULT 0;
    ALTER TABLE song_timing ADD COLUMN per_line REAL NOT NULL DEFAULT 0;
    """,
    # A title and a note that belong to one place in the schedule, and message
    # notes (a "message" is a presentation made for a sermon; `design` holds
    # each slide's background, colours and shapes).
    """
    ALTER TABLE setlist_items ADD COLUMN title TEXT;
    ALTER TABLE setlist_items ADD COLUMN note TEXT;
    ALTER TABLE songs ADD COLUMN kind TEXT NOT NULL DEFAULT 'song';
    ALTER TABLE songs ADD COLUMN design TEXT;
    """,
    # How one song's words look (colour, bold, alignment...), over its theme.
    """
    ALTER TABLE songs ADD COLUMN look TEXT;
    """,
    # What a song's own recording sounds like, so Listen can name the song from
    # a few seconds of it (see listening/fingerprint.py).
    """
    CREATE TABLE fingerprints (
        hash INTEGER NOT NULL,
        song_id TEXT NOT NULL REFERENCES songs (id) ON DELETE CASCADE,
        t INTEGER NOT NULL
    );
    CREATE INDEX fingerprints_hash ON fingerprints (hash);
    CREATE INDEX fingerprints_song ON fingerprints (song_id);
    CREATE TABLE song_recordings (
        song_id TEXT PRIMARY KEY REFERENCES songs (id) ON DELETE CASCADE,
        hashes INTEGER NOT NULL,
        seconds REAL NOT NULL
    );
    """,
]


def new_id() -> str:
    return str(uuid.uuid4())


def now_iso() -> str:
    """Current UTC time, e.g. 2026-11-29T09:15:02.123Z. Sorts as text."""
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class Database:
    def __init__(self, path: Path | str) -> None:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        self._lock = threading.RLock()
        self._depth = 0
        self._conn = sqlite3.connect(
            path, check_same_thread=False, isolation_level=None, timeout=10
        )
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode = WAL")
        self._conn.execute("PRAGMA synchronous = FULL")
        self._conn.execute("PRAGMA foreign_keys = ON")
        self._migrate()

    def _migrate(self) -> None:
        version = self._conn.execute("PRAGMA user_version").fetchone()[0]
        if 0 < version < len(_MIGRATIONS):
            self._back_up(f"before-update-from-{version}")
        for number, script in enumerate(_MIGRATIONS[version:], start=version + 1):
            self._conn.executescript(
                f"BEGIN;\n{script}\nPRAGMA user_version = {number};\nCOMMIT;"
            )

    def _back_up(self, name: str) -> None:
        """Copy the database into the backups folder beside it."""
        folder = self.path.parent / "backups"
        folder.mkdir(exist_ok=True)
        stamp = datetime.now().strftime("%Y-%m-%d-%H%M%S")
        copy = sqlite3.connect(folder / f"{name}-{stamp}.db")
        try:
            self._conn.backup(copy)
        finally:
            copy.close()

    @contextmanager
    def transaction(self) -> Iterator[None]:
        """All changes inside the block are saved together, or not at all.

        Blocks may be nested; only the outermost one commits.
        """
        with self._lock:
            if self._depth == 0:
                self._conn.execute("BEGIN IMMEDIATE")
            self._depth += 1
            try:
                yield
            except BaseException:
                self._depth -= 1
                if self._depth == 0:
                    self._conn.execute("ROLLBACK")
                raise
            self._depth -= 1
            if self._depth == 0:
                self._conn.execute("COMMIT")

    @contextmanager
    def consistent_read(self) -> Iterator[None]:
        """No changes happen between the queries made inside the block."""
        with self._lock:
            yield

    def execute(self, sql: str, params: Sequence[Any] = ()) -> int:
        """Run a statement. Return the rowid of the last inserted row."""
        with self._lock:
            return self._conn.execute(sql, params).lastrowid or 0

    def execute_many(self, sql: str, rows: Sequence[Sequence[Any]]) -> None:
        with self._lock:
            self._conn.executemany(sql, rows)

    def query(self, sql: str, params: Sequence[Any] = ()) -> list[sqlite3.Row]:
        with self._lock:
            return self._conn.execute(sql, params).fetchall()

    def query_one(self, sql: str, params: Sequence[Any] = ()) -> sqlite3.Row | None:
        with self._lock:
            return self._conn.execute(sql, params).fetchone()

    def insert(self, table: str, **values: Any) -> str:
        """Insert a row with a new UUID and timestamps. Return the id."""
        row_id = values.pop("id", None) or new_id()
        stamp = now_iso()
        values = {"id": row_id, **values, "created_at": stamp, "updated_at": stamp}
        columns = ", ".join(values)
        marks = ", ".join("?" for _ in values)
        self.execute(
            f"INSERT INTO {table} ({columns}) VALUES ({marks})", list(values.values())
        )
        return row_id

    def update(self, table: str, row_id: str, **values: Any) -> None:
        values["updated_at"] = now_iso()
        assignments = ", ".join(f"{column} = ?" for column in values)
        self.execute(
            f"UPDATE {table} SET {assignments} WHERE id = ?",
            [*values.values(), row_id],
        )

    def close(self) -> None:
        with self._lock:
            self._conn.close()
