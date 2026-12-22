"""Bibles in Ghanaian and nearby languages, to download from the Beblia project on GitHub.

The list is read from the project's file tree and cut down to the languages below. If
GitHub cannot be reached, the short list kept here is shown instead, so the window
still opens and says why a download did not start.
"""

from __future__ import annotations

import json
import re
import time
import urllib.error
import urllib.request

REPO = "Beblia/Holy-Bible-XML-Format"
TREE = f"https://api.github.com/repos/{REPO}/git/trees/master?recursive=1"
RAW = f"https://raw.githubusercontent.com/{REPO}/master/"
TIMEOUT = 40
HOUR = 3600

# The language at the start of a file name, as people say it.
LANGUAGES = (
    "Twi", "Akan", "Fante", "Ewe", "Ga", "Dangme", "Dagbani", "Dagaare", "Frafra", "Kasem",
    "Kusaal", "Mampruli", "Bimoba", "Gonja", "Nzema", "Hausa", "Sissala",
)
_NAME = re.compile(rf"^({'|'.join(LANGUAGES)})(?=[A-Z0-9]|Bible)([A-Za-z0-9]*?)Bible\.xml$")

# Used when GitHub cannot be reached.
KNOWN = (
    "DagbaniBible.xml", "Ewe1913Bible.xml", "Ewe2014Bible.xml", "Ewe2020Bible.xml", "EweBible.xml",
    "Hausa2010Bible.xml", "Hausa2013Bible.xml", "HausaARBible.xml", "TwiAkuapemBible.xml",
    "TwiAsanteBible.xml", "TwiDCBible.xml", "TwiKronkronBible.xml", "TwiRevisedBible.xml",
)


# Short and full names as people (and other Bible programs) write them.
TITLES = {
    "TwiAsanteBible.xml": ("ASNA", "Twi Asante"),
    "TwiAkuapemBible.xml": ("AKNA", "Twi Akuapem"),
    "TwiKronkronBible.xml": ("TK", "Twerɛ Kronkron"),
}


class OnlineError(Exception):
    """The words for a person when a download did not work."""


def describe(file: str, size: int = 0) -> dict | None:
    """{"file", "language", "name", "short", "url", "size"} for a file of a wanted language, else None."""
    found = _NAME.match(file)
    if not found:
        return None
    language, rest = found[1], re.sub(r"(?<=[a-z])(?=[A-Z0-9])|(?<=[0-9])(?=[A-Z])", " ", found[2]).strip()
    short, name = TITLES.get(file) or (
        (language[:3] + (f"-{rest.replace(' ', '')[:4]}" if rest else "")).upper(),
        f"{language} {rest}".strip(),
    )
    return {
        "file": file,
        "language": language,
        "name": name,
        "short": short,
        "url": RAW + file,
        "size": size,
    }


def _get(url: str, headers: dict | None = None) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "Nnwom", **(headers or {})})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as answer:
            return answer.read()
    except urllib.error.HTTPError as error:
        raise OnlineError(f"GitHub answered {error.code}. Try again later.") from error
    except (urllib.error.URLError, TimeoutError, OSError) as error:
        raise OnlineError("Could not reach GitHub. Check the internet and try again.") from error


class BibleCatalog:
    def __init__(self, get=_get, clock=time.monotonic) -> None:
        self._get = get
        self._clock = clock
        self._found: tuple[float, list[dict]] | None = None

    def available(self) -> list[dict]:
        if self._found and self._clock() - self._found[0] < HOUR:
            return self._found[1]
        try:
            tree = json.loads(self._get(TREE))["tree"]
            files = {x["path"]: int(x.get("size") or 0) for x in tree if "/" not in x["path"]}
        except (OnlineError, ValueError, KeyError, TypeError):
            return [e for e in map(describe, KNOWN) if e]  # not kept: ask again next time
        found = sorted((e for e in (describe(f, n) for f, n in files.items()) if e), key=lambda e: (e["language"], e["name"]))
        self._found = (self._clock(), found)
        return found

    def details(self, file: str) -> dict:
        """What the start of the file says about the Bible, read before it is downloaded."""
        info = describe(file)
        if info is None:
            raise OnlineError("That Bible is not on the list.")
        known = next((e for e in self.available() if e["file"] == file), None)
        info["size"] = (known or {}).get("size", 0)
        try:
            head = self._get(info["url"], {"Range": "bytes=0-2999"}).decode("utf-8", errors="ignore")
        except OnlineError:
            return info
        for key, attribute in (("full_name", "translation"), ("copyright", "status"), ("site", "site")):
            found = re.search(rf'<bible[^>]*?\b{attribute}="([^"]*)"', head, re.S)
            if found:
                info[key] = re.sub(r"\s+", " ", found[1]).strip()
        return info

    def download(self, file: str) -> tuple[bytes, dict]:
        """The bytes of one wanted file, and what is known about it."""
        info = describe(file)
        if info is None:
            raise OnlineError("That Bible is not on the list.")
        return self._get(info["url"]), info
