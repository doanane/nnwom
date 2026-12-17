"""Where Nnwom's files are, both in the source folder and in the installed app.

In the installed app the program is read-only, and the church's songs are kept
in the user's own AppData folder, so updating or removing the app keeps them.
"""

import os
import sys
from pathlib import Path

INSTALLED = bool(getattr(sys, "frozen", False))

if INSTALLED:
    _PROGRAM = Path(sys._MEIPASS)  # set by PyInstaller
    _LOCAL = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    HOME = _LOCAL / "Nnwom"  # logs, the window's settings and the data folder
    FRONTEND = _PROGRAM / "frontend"
    SEED = _PROGRAM / "seed"
    BACKGROUNDS = _PROGRAM / "backgrounds"
    DATA = HOME / "data"
    MODELS: Path | None = _PROGRAM / "models"  # the speech model comes with it
    CATALOG = _PROGRAM / "catalog" / "gospel.csv"
else:
    _ROOT = Path(__file__).resolve().parents[2]
    HOME = _ROOT / "data"
    FRONTEND = _ROOT / "frontend"
    SEED = _ROOT / "data" / "seed"
    BACKGROUNDS = _ROOT / "data" / "backgrounds"
    DATA = _ROOT / "data"
    MODELS = None  # kept inside the data folder
    CATALOG = _ROOT / "data" / "catalog" / "gospel.csv"
