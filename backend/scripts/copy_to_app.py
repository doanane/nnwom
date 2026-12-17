"""Copy the songs, pictures and settings in this folder into the installed app.

For the laptop where Nnwom was first run from the source folder. Close Nnwom
(both the app and any black window) first, then double-click
copy-my-songs-to-app.bat. Whatever the app already had is kept in its backups
folder.
"""

import os
import shutil
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[2] / "data"
PORTS = range(8000, 8020)


def installed_data() -> Path:
    return Path(os.environ["LOCALAPPDATA"]) / "Nnwom" / "data"


def copy_database(source: Path, target: Path) -> None:
    """A complete copy, including changes not yet moved out of the WAL file."""
    target.parent.mkdir(parents=True, exist_ok=True)
    old = sqlite3.connect(source)
    new = sqlite3.connect(target)
    try:
        old.backup(new)
    finally:
        old.close()
        new.close()


def song_count(database: Path) -> int:
    connection = sqlite3.connect(database)
    try:
        return connection.execute(
            "SELECT COUNT(*) FROM songs WHERE temporary = 0"
        ).fetchone()[0]
    finally:
        connection.close()


def copy_data(source: Path, target: Path) -> int:
    """Copy `source` into `target`; return how many songs arrived."""
    database = target / "nnwom.db"
    if database.is_file():
        stamp = datetime.now().strftime("%Y-%m-%d-%H%M%S")
        copy_database(database, target / "backups" / f"replaced-{stamp}.db")
        for old in (database, *target.glob("nnwom.db-*")):
            old.unlink()
    copy_database(source / "nnwom.db", database)
    if (source / "uploads").is_dir():
        shutil.copytree(source / "uploads", target / "uploads", dirs_exist_ok=True)
    return song_count(database)


def nnwom_is_running() -> bool:
    import json
    import urllib.request

    for port in PORTS:
        try:
            url = f"http://127.0.0.1:{port}/api/version"
            with urllib.request.urlopen(url, timeout=0.5) as response:
                if "running" in json.load(response):
                    return True
        except (OSError, ValueError):
            continue
    return False


def main() -> None:
    if not (SOURCE / "nnwom.db").is_file():
        sys.exit(f"There are no songs to copy in {SOURCE}")
    if nnwom_is_running():
        sys.exit("Nnwom is running. Close it, then run this again.")
    target = installed_data()
    print(f"Copy {song_count(SOURCE / 'nnwom.db')} songs")
    print(f"  from {SOURCE}")
    print(f"  to   {target}")
    if (target / "nnwom.db").is_file():
        print(f"The app already has {song_count(target / 'nnwom.db')} songs there.")
        print("They will be replaced (a copy is kept in its backups folder).")
    if input("Type yes to continue: ").strip().lower() != "yes":
        sys.exit("Nothing was changed.")
    print(f"Done. The app now has {copy_data(SOURCE, target)} songs.")


if __name__ == "__main__":
    main()
