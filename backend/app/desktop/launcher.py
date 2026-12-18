"""Start the installed app.

The server runs inside this program, the screens open in an app window, and the
program ends by itself a little after the last window on the laptop is closed.
Starting it a second time just opens another window.
"""

import argparse
import ctypes
import logging
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
from collections.abc import Callable
from pathlib import Path

from app import paths
from app.desktop.window import close_windows, open_window
from app.main import create_app
from app.server import is_listening, make_server, open_sockets

MUTEX = "NnwomApp"  # the installer also looks for this name
PORTS = range(8000, 8020)
_ALREADY_EXISTS = 183

# Seconds without any screen before the app ends.
AFTER_WINDOW_CLOSED = 10
WINDOW_STILL_OPEN = 120  # e.g. another browser window took over
ONLY_PROJECTOR_LEFT = 3  # the main window is gone but the projector window is open

log = logging.getLogger("nnwom")


class QuitRule:
    """Decides when to end, from a look at the app once a second.

    Looks are counted rather than time measured, so a laptop waking from sleep
    does not end the app before its window has reconnected.
    """

    def __init__(self) -> None:
        self.quiet = 0

    def should_quit(
        self, screens: int, window_closed: bool, operators: int | None = None
    ) -> bool:
        if screens and operators == 0:
            # Closing the main window closes the projector window too.
            self.quiet += 1
            return self.quiet >= ONLY_PROJECTOR_LEFT
        if screens:
            self.quiet = 0
            return False
        self.quiet += 1
        limit = AFTER_WINDOW_CLOSED if window_closed else WINDOW_STILL_OPEN
        return self.quiet >= limit


def tell(message: str) -> None:
    """Show a Windows message box: the installed app has no console."""
    log.info("message: %s", message)
    if sys.platform == "win32":
        ctypes.windll.user32.MessageBoxW(None, message, "Nnwom", 0x40)
        return
    print(message)
    try:
        if sys.platform == "darwin":
            text = message.replace("\\", "\\\\").replace('"', '\\"')
            subprocess.run(
                ["osascript", "-e", f'display dialog "{text}" with title "Nnwom" buttons {{"OK"}}'],
                timeout=120,
                check=False,
            )
        elif shutil.which("zenity"):
            subprocess.run(["zenity", "--info", "--title=Nnwom", f"--text={message}"], timeout=120, check=False)
        elif shutil.which("kdialog"):
            subprocess.run(["kdialog", "--title", "Nnwom", "--msgbox", message], timeout=120, check=False)
    except (OSError, subprocess.SubprocessError):
        pass


_lock_file = None  # kept open for as long as the app runs


def _claim_single_instance() -> bool:
    """False if Nnwom is already running for this user."""
    global _lock_file
    if sys.platform == "win32":
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.CreateMutexW(None, False, MUTEX)  # Windows frees it when we end
        return ctypes.get_last_error() != _ALREADY_EXISTS
    import fcntl

    paths.HOME.mkdir(parents=True, exist_ok=True)
    handle = open(paths.HOME / "nnwom.lock", "w")  # noqa: SIM115
    try:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        handle.close()
        return False
    _lock_file = handle  # the system frees the lock when we end
    return True


def _free_port() -> tuple[int, list] | None:
    for port in PORTS:
        if is_listening(port):
            continue
        try:
            return port, open_sockets("0.0.0.0", port)
        except OSError:
            continue
    return None


def _address(port: int, open_file: str | None) -> str:
    """The operator screen, which opens a schedule file when given one."""
    url = f"http://localhost:{port}/operator"
    if open_file:
        url += "?open=" + urllib.parse.quote(open_file, safe="")
    return url


def _join_running_app(
    port_file: Path, profile: Path, window: Callable, open_file: str | None = None
) -> int:
    """Open another window onto the copy that is already running."""
    for _ in range(150):  # it may still be starting
        try:
            port = int(port_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            port = None
        if port and is_listening(port):
            window(_address(port, open_file), profile)
            return 0
        time.sleep(0.2)
    tell("Nnwom is already starting. Please wait a moment, then try again.")
    return 1


def run(
    data_dir: Path | None = None,
    home: Path | None = None,
    window: Callable = open_window,
    claim: Callable[[], bool] = _claim_single_instance,
    open_file: str | None = None,
) -> int:
    home = home or paths.HOME
    home.mkdir(parents=True, exist_ok=True)
    port_file, profile = home / "port.txt", home / "window"
    if not claim():
        return _join_running_app(port_file, profile, window, open_file)
    port_file.unlink(missing_ok=True)

    found = _free_port()
    if found is None:
        tell("Nnwom could not start: no network port is free. Restart the laptop.")
        return 1
    port, sockets = found

    app = create_app(data_dir)
    for message in app.state.services.messages:
        log.info(message)
    server = make_server(app, "0.0.0.0", port)
    thread = threading.Thread(target=server.run, args=(sockets,), daemon=True)
    thread.start()
    while not server.started:
        if not thread.is_alive():
            tell(f"Nnwom could not start. Details are in {home / 'nnwom.log'}")
            return 1
        time.sleep(0.05)
    port_file.write_text(str(port), encoding="utf-8")
    log.info("running on port %s", port)

    process = window(_address(port, open_file), profile)
    rule = QuitRule()
    while thread.is_alive():
        time.sleep(1)
        closed = process is not None and process.poll() is not None
        if app.state.services.quit_requested.is_set():  # File > Exit
            break
        if rule.should_quit(
            app.state.services.hub.local_screens,
            closed,
            # A main window that said it is closing counts as gone at once.
            0
            if app.state.services.operator_leaving.is_set()
            else app.state.services.hub.operator_screens,
        ):
            break
    if process is not None and process.poll() is None:
        process.terminate()  # Exit closes the window too
    if process is not None:
        close_windows(profile)  # and the projector window with it
    server.should_exit = True
    thread.join(timeout=10)
    port_file.unlink(missing_ok=True)
    log.info("stopped")
    return 0


def _log_to(file: Path) -> None:
    """The installed app has no console, so everything goes to a log file."""
    file.parent.mkdir(parents=True, exist_ok=True)
    if file.is_file() and file.stat().st_size > 1_000_000:
        file.replace(file.with_suffix(".old.log"))
    stream = file.open("a", encoding="utf-8", buffering=1)
    sys.stdout = sys.stderr = stream
    logging.basicConfig(
        stream=stream,
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="Nnwom")
    parser.add_argument("--data-dir", type=Path, help="where songs are saved")
    parser.add_argument(
        "--no-window", action="store_true", help="start without opening a window"
    )
    parser.add_argument(
        "schedule", nargs="?", help="a .nnwom schedule or .nnwomsongs song file to open (double-clicked)"
    )
    args = parser.parse_args(arguments)
    _log_to(paths.HOME / "nnwom.log")
    try:
        if args.no_window:
            return run(args.data_dir, window=lambda url, profile: None)
        return run(args.data_dir, open_file=args.schedule)
    except Exception as error:
        log.exception("could not start")
        tell(f"Nnwom had a problem and must close:\n{error}")
        return 1
