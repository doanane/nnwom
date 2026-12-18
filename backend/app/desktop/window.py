"""The app window, drawn by Microsoft Edge (on every Windows 10 and 11 laptop),
Google Chrome, Chromium or Brave, without tabs or an address bar."""

import os
import shutil
import subprocess
import sys
import webbrowser
from pathlib import Path

# Where each browser is installed, under the Program Files and AppData folders.
_BROWSERS = (
    r"Microsoft\Edge\Application\msedge.exe",
    r"Google\Chrome\Application\chrome.exe",
)
_ROOTS = ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA")


_MAC_BROWSERS = (
    "Google Chrome.app/Contents/MacOS/Google Chrome",
    "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "Chromium.app/Contents/MacOS/Chromium",
    "Brave Browser.app/Contents/MacOS/Brave Browser",
)
_LINUX_BROWSERS = (
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "microsoft-edge",
    "microsoft-edge-stable",
    "brave-browser",
)


def find_browser(platform: str = sys.platform) -> Path | None:
    if platform == "darwin":
        for browser in _MAC_BROWSERS:
            for root in (Path("/Applications"), Path.home() / "Applications"):
                if (path := root / browser).is_file():
                    return path
        return None
    if platform != "win32":
        for name in _LINUX_BROWSERS:
            if found := shutil.which(name):
                return Path(found)
        return None
    for browser in _BROWSERS:
        for variable in _ROOTS:
            root = os.environ.get(variable)
            if root and (path := Path(root) / browser).is_file():
                return path
    return None


def window_command(browser: Path, url: str, profile: Path) -> list[str]:
    """`profile` keeps this window's permissions apart from normal browsing."""
    return [
        str(browser),
        f"--app={url}",
        f"--user-data-dir={profile}",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--disable-background-mode",  # closing the window really closes it
        "--disable-features=Translate",
        # Videos on the projector start with sound, without an extra click.
        "--autoplay-policy=no-user-gesture-required",
        "--start-maximized",
    ]


def close_windows_command(profile: Path) -> list[str]:
    """Ends the browser started for `profile` with all its windows (the main
    window and the projector window). Other browsing is never touched: only
    processes started with this profile folder are matched."""
    folder = str(profile).replace("'", "''")
    script = (
        "Get-CimInstance Win32_Process | "
        f"Where-Object {{ $_.CommandLine -like '*--user-data-dir={folder}*' }} | "
        "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
    )
    return ["powershell", "-NoProfile", "-NonInteractive", "-Command", script]


def close_windows(profile: Path) -> None:
    """Close every window of the app, as ending EasyWorship ends its output."""
    if os.name != "nt":
        try:
            # Only processes started with this profile folder are matched.
            subprocess.run(
                ["pkill", "-f", f"--user-data-dir={profile}"], timeout=15, check=False
            )
        except (OSError, subprocess.SubprocessError):
            pass
        return
    try:
        subprocess.run(
            close_windows_command(profile),
            timeout=15,
            creationflags=0x08000000,  # no console window
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        pass  # the windows close by themselves a few seconds later


def open_window(url: str, profile: Path) -> subprocess.Popen | None:
    """Open the app window. Without Edge or Chrome, use the usual browser and
    return None."""
    browser = find_browser()
    if browser is None:
        webbrowser.open(url)
        return None
    profile.mkdir(parents=True, exist_ok=True)
    return subprocess.Popen(window_command(browser, url, profile))
