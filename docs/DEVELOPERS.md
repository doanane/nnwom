# Developing Nnwom

## Folders

```
nnwom/
  backend/                 Python (FastAPI)
    app/
      main.py              puts the web app together
      services.py          the parts, shared by every route
      paths.py             where files are, from source or installed
      server.py            sockets and the web server
      __main__.py          start from source: python -m app
      api/                 web routes, one file for each topic
      core/                database, settings, request shapes, access rules
      library/             songs: parsing, storing, search, matching
      presentation/        live screen, schedule, themes, media
      listening/           online search, offline listening (Whisper)
      desktop/             the installed app: window, start and stop
    tests/                 automated tests
    scripts/               benchmark, copy songs into the app
    requirements*.txt
  frontend/                plain HTML, CSS and JavaScript (no build step)
    operator/
      app.js               starts the operator screen
      core/                shared helpers, drag and drop, menus, keys
      panels/              Schedule, Preview, Live
      library/             Songs, Online and Listen, Media, Themes
      dialogs/             settings, editor, live typing
      styles/              one style sheet for each area
    display/ stage/ remote/   the other screens
    shared/                drawing slides, icons, the live connection
    fonts/
  packaging/               icon, PyInstaller recipe, installer, build script
  data/                    your songs when run from source; seed hymns
  docs/
```

The frontend is served at `/static/...`. The backend never depends on how the
screens look, and the screens only talk to it through `/api` and `/ws`.
`app/presentation/live.py` is the one place that changes what is on screen: every
change goes through `set_live`.

## Run from source

Double-click `start.bat` (macOS or Linux: `sh start.sh`). Options: `--port 8010`,
`--no-browser`, `--host 127.0.0.1`, `--data-dir PATH`. For offline listening,
run `install-listening.bat` once.

## Test

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\python.exe backend\scripts\benchmark.py   # search, 5,000 songs
```

## Build the Setup file

1. Install [Inno Setup 6](https://jrsoftware.org/isdl.php).
2. `.\.venv\Scripts\python.exe -m pip install -r backend\requirements-build.txt`
3. Run `install-listening.bat` once, so the speech model is on this computer.
4. Double-click **`build-app.bat`**.

The result is `release\Nnwom-Setup-<version>.exe`. The version number is in
`backend/app/__init__.py`. The build puts in only the program, the public-domain
hymns listed in `packaging/build.py` and the speech model, never this computer's data.

Noto Sans is bundled under the SIL Open Font License (`frontend/fonts/OFL.txt`).
