"""Find Bible files a church already has on this computer and add them.

EasyWorship keeps Bibles as `.ewb` files. Nnwom looks in the usual places (EasyWorship's own
folders, then Downloads, Documents and Desktop) so that nobody has to hunt for them."""

import logging
import os
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path

from app.library.bible import Bible
from app.library.bible_import import MAX_BYTES, BibleFileError, parse_bible

log = logging.getLogger(__name__)

EXTENSIONS = {".ewb"}
DEPTH = 5  # folders below each place that are looked into
LOOK_FOR = 12.0  # seconds spent looking, at most
MOST = 300  # files taken at most
LEAVE = {"node_modules", ".git", "site-packages", "appdata", "windows", "program files", "program files (x86)", "$recycle.bin", "__pycache__", ".venv", "venv"}


def places(home: Path | None = None) -> list[Path]:
    """Where Bibles usually are, most likely first."""
    home = home or Path.home()
    public = Path(os.environ.get("PUBLIC", "C:/Users/Public"))
    found = [
        public / "Documents" / "Softouch",
        home / "Documents" / "Softouch",
        home / "Documents" / "EasyWorship",
        home / "Documents",
        home / "Downloads",
        home / "Desktop",
        home / "OneDrive" / "Documents",
        home / "OneDrive" / "Desktop",
    ]
    return [p for p in found if p.is_dir()]


def _walk(root: Path, depth: int, stop: Callable[[], bool]) -> Iterator[Path]:
    if depth < 0 or stop():
        return
    try:
        entries = sorted(os.scandir(root), key=lambda e: e.name.lower())
    except OSError:
        return
    folders = []
    for entry in entries:
        try:
            if entry.is_file() and Path(entry.name).suffix.lower() in EXTENSIONS and not entry.name.startswith("._"):
                yield Path(entry.path)
            elif entry.is_dir(follow_symlinks=False) and entry.name.lower() not in LEAVE and not entry.name.startswith("."):
                folders.append(Path(entry.path))
        except OSError:
            continue
    for folder in folders:
        yield from _walk(folder, depth - 1, stop)


def find(roots: list[Path], seconds: float = LOOK_FOR) -> list[Path]:
    """Bible files below `roots`, each file once."""
    until = time.monotonic() + seconds
    seen: set[str] = set()
    found: list[Path] = []
    for root in roots:
        for path in _walk(root, DEPTH, lambda: time.monotonic() > until or len(found) >= MOST):
            key = path.name.lower()
            if key in seen:
                continue
            seen.add(key)
            found.append(path)
    return found


class Finder:
    """Looks for Bible files and adds them, one step at a time, so the window can show progress."""

    def __init__(self, bible: Bible, on_added: Callable[[], None] = lambda: None) -> None:
        self._bible = bible
        self._on_added = on_added
        self._lock = threading.Lock()
        self._state = {"running": False, "found": 0, "done": 0, "added": 0, "old": 0, "failed": 0, "message": ""}

    def status(self) -> dict:
        with self._lock:
            return dict(self._state)

    def _set(self, **changes) -> None:
        with self._lock:
            self._state.update(changes)

    def start(self, roots: list[Path] | None = None, wait: bool = False) -> bool:
        """Begin looking. False when it is already looking."""
        with self._lock:
            if self._state["running"]:
                return False
            self._state.update(running=True, found=0, done=0, added=0, old=0, failed=0, message="Looking for Bibles…")
        work = threading.Thread(target=self._run, args=(roots,), daemon=True)
        work.start()
        if wait:
            work.join()
        return True

    def _run(self, roots: list[Path] | None) -> None:
        try:
            have = {v["file"].lower() for v in self._bible.versions() if v["file"]}
            paths = [p for p in find(roots if roots is not None else places()) if p.name.lower() not in have]
            self._set(found=len(paths), message=f"Adding {len(paths)} Bibles…" if paths else "")
            for path in paths:
                self._one(path)
                self._set(done=self._state["done"] + 1)
            added = self._state["added"]
            self._set(message=f"Added {added} {'Bible' if added == 1 else 'Bibles'}." if added else "No new Bibles were found.")
        except Exception:  # a bonus: never stop the app for it
            log.exception("Looking for Bibles failed")
            self._set(message="Could not look for Bibles.")
        finally:
            self._set(running=False)

    def _one(self, path: Path) -> None:
        try:
            if path.stat().st_size > MAX_BYTES:
                self._set(failed=self._state["failed"] + 1)
                return
            parsed = parse_bible(path.read_bytes(), path.name)
            info = {"copyright": parsed.get("copyright"), "site": parsed.get("site"), "full": parsed.get("full", parsed["name"]), "file": path.name}
            short = parsed.get("short") or path.stem
            total = sum(len(c) for book in parsed["books"] for c in book["chapters"])
            if any(v["short"].upper() == short.upper() and (v["verses"] == total or v["builtin"]) for v in self._bible.versions()):
                return  # the same Bible is already here (KJV comes with Nnwom)
            self._bible.add(parsed["name"], parsed["books"], short=short, language=parsed.get("language", ""), info=info)
            self._set(added=self._state["added"] + 1)
            self._on_added()
        except BibleFileError as error:
            key = "old" if "old EasyWorship" in str(error) else "failed"
            self._set(**{key: self._state[key] + 1})
        except OSError:
            self._set(failed=self._state["failed"] + 1)
