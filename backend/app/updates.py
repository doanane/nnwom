"""Is there a newer Nnwom? Asks GitHub for the latest release.

Only the release list is read; nothing about the church or the laptop is sent.
The answer is kept for a few hours, so the page can ask as often as it likes.
"""

import json
import platform
import re
import sys
import time
import urllib.request
from collections.abc import Callable

from app import __version__

LATEST = "https://api.github.com/repos/doanane/nnwom/releases/latest"
KEEP_FOR = 6 * 3600
TIMEOUT = 8


def numbers(version: str) -> tuple[int, ...]:
    """"v1.18.1" -> (1, 18, 1)."""
    return tuple(int(n) for n in re.findall(r"\d+", version.split("-")[0])[:4])


def newer(latest: str, current: str) -> bool:
    return bool(numbers(latest)) and numbers(latest) > numbers(current)


def wanted_file(names: list[str], system: str = sys.platform, machine: str = "") -> str | None:
    """The release file made for this computer."""
    machine = (machine or platform.machine()).lower()
    if system == "win32":
        pick = [n for n in names if n.lower().endswith(".exe")]
    elif system == "darwin":
        arm = machine in ("arm64", "aarch64")
        pick = [n for n in names if n.lower().endswith(".dmg") and (("arm64" in n) == arm)]
    else:
        pick = [n for n in names if n.lower().endswith(".tar.gz")]
    return pick[0] if pick else None


def _get(url: str) -> bytes:
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "Nnwom update check", "Accept": "application/vnd.github+json"},
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return response.read()


class UpdateChecker:
    def __init__(
        self,
        fetch: Callable[[str], bytes] = _get,
        current: str = __version__,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._fetch = fetch
        self.current = current
        self._clock = clock
        self._answer: dict | None = None
        self._at = 0.0

    def check(self, fresh: bool = False) -> dict:
        """{"current", "latest", "newer", "notes", "page", "file", "error"}."""
        if self._answer is None or fresh or self._clock() - self._at > KEEP_FOR:
            self._answer = self._ask()
            if not self._answer.get("error"):
                self._at = self._clock()
            else:
                self._at = self._clock() - KEEP_FOR + 20  # no internet yet: try again in twenty seconds
        return self._answer

    def _ask(self) -> dict:
        base = {"current": self.current, "latest": self.current, "newer": False,
                "notes": "", "page": "", "file": "", "error": ""}
        try:
            release = json.loads(self._fetch(LATEST))
            latest = str(release["tag_name"]).lstrip("v")
        except (OSError, ValueError, KeyError, TypeError) as error:
            return {**base, "error": f"Could not check for updates ({error})."}
        assets = {a["name"]: a["browser_download_url"] for a in release.get("assets", [])
                  if isinstance(a, dict) and a.get("name") and a.get("browser_download_url")}
        name = wanted_file(list(assets))
        return {
            **base,
            "latest": latest,
            "newer": newer(latest, self.current),
            "notes": str(release.get("body") or "")[:6000],
            "page": str(release.get("html_url") or ""),
            "file": assets.get(name, "") if name else "",
        }
