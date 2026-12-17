import pytest

from app.core.db import Database

TABLES = (
    "songs",
    "sections",
    "lines",
    "setlists",
    "setlist_items",
    "live_state",
    "service_log",
    "settings",
    "themes",
    "media",
)


def test_durable_wal_mode(tmp_path):
    db = Database(tmp_path / "a.db")
    assert db.query_one("PRAGMA journal_mode")[0] == "wal"
    assert db.query_one("PRAGMA synchronous")[0] == 2  # FULL
    assert db.query_one("PRAGMA foreign_keys")[0] == 1


@pytest.mark.parametrize("table", TABLES)
def test_every_table_has_id_and_timestamps(tmp_path, table):
    db = Database(tmp_path / "a.db")
    columns = {row["name"] for row in db.query(f"PRAGMA table_info({table})")}
    assert {"id", "created_at", "updated_at"} <= columns


def test_reopening_keeps_data(tmp_path):
    db = Database(tmp_path / "a.db")
    db.insert("setlists", name="Sunday", service_date="2026-11-29")
    db.close()
    again = Database(tmp_path / "a.db")
    assert again.query_one("SELECT name FROM setlists")["name"] == "Sunday"


def test_nested_transaction_rolls_back_together(tmp_path):
    db = Database(tmp_path / "a.db")
    with pytest.raises(RuntimeError), db.transaction():
        db.insert("setlists", name="a", service_date="2026-11-29")
        with db.transaction():
            db.insert("setlists", name="b", service_date="2026-11-29")
        raise RuntimeError("power cut")
    assert db.query("SELECT * FROM setlists") == []
    db.insert("setlists", name="c", service_date="2026-11-29")
    assert len(db.query("SELECT * FROM setlists")) == 1
