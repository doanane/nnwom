"""Where Nnwom's files are, both in the source folder and in the installed app.

In the installed app the program is read-only, and the church's songs are kept
in the user's own AppData folder, so updating or removing the app keeps them.
"""

import os
import sys
from pathlib import Path

INSTALLED = bool(getattr(sys, "frozen", False))


def user_home(platform: str = sys.platform, environ=os.environ) -> Path:
    """The folder where this laptop keeps one user's app files."""
    home = Path.home()
    if platform == "win32":
        return Path(environ.get("LOCALAPPDATA") or home / "AppData" / "Local") / "Nnwom"
    if platform == "darwin":
        return home / "Library" / "Application Support" / "Nnwom"
    return Path(environ.get("XDG_DATA_HOME") or home / ".local" / "share") / "Nnwom"

if INSTALLED:
    _PROGRAM = Path(sys._MEIPASS)  # set by PyInstaller
    HOME = user_home()  # logs, the window's settings and the data folder
    FRONTEND = _PROGRAM / "frontend"
    SEED = _PROGRAM / "seed"
    BACKGROUNDS = _PROGRAM / "backgrounds"
    DATA = HOME / "data"
    # A full installer carries the speech model. The usual one fetches it when it is first wanted.
    MODELS: Path | None = _PROGRAM / "models" if (_PROGRAM / "models").is_dir() else None
    CATALOG = _PROGRAM / "catalog" / "gospel.csv"
    LIBRARY = _PROGRAM / "library" / "songs.jsonl.gz"  # the songs that come with the app
    BIBLE = _PROGRAM / "library" / "bible.json.gz"  # the Bibles that come with the app
else:
    _ROOT = Path(__file__).resolve().parents[2]
    HOME = _ROOT / "data"
    FRONTEND = _ROOT / "frontend"
    SEED = _ROOT / "data" / "seed"
    BACKGROUNDS = _ROOT / "data" / "backgrounds"
    DATA = _ROOT / "data"
    MODELS = None  # kept inside the data folder
    CATALOG = _ROOT / "data" / "catalog" / "gospel.csv"
    LIBRARY = _ROOT / "data" / "library" / "songs.jsonl.gz"
    BIBLE = _ROOT / "data" / "library" / "bible.json.gz"
