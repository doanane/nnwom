"""The Bible: find a passage, search the words, make slides of it, and add more Bibles."""

import json
import re

from fastapi import HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from app.api import operator_router
from app.library.bible import ALIASES, label, slides_for
from app.library.bible_import import BibleFileError, MAX_BYTES, parse_bible
from app.library.bible_online import OnlineError
from app.library.spoken import spoken_reference
from app.library.messages import build_message
from app.presentation.themes import ThemeNotFound
from app.services import Services, ServicesDep

router = operator_router()


class Present(BaseModel):
    q: str = Field(min_length=1, max_length=80)
    version: str = Field(default="kjv", max_length=40)
    first: int | None = Field(default=None, ge=1, le=200)  # a part of the passage shown
    last: int | None = Field(default=None, ge=1, le=200)


class Spoken(BaseModel):
    text: str = Field(max_length=2000)
    version: str = Field(default="kjv", max_length=40)


class Install(BaseModel):
    file: str = Field(min_length=1, max_length=80)


def _bible(s: Services):
    """The Bible, or a plain error when this copy has none."""
    if not s.bible.versions():
        raise HTTPException(404, "There is no Bible in this copy of Nnwom.")
    return s.bible


def present_passage(s: Services, q: str, version: str, first: int | None = None, last: int | None = None) -> dict:
    """Make (or refresh) a presentation of a passage, ready to show or schedule.

    A new one takes the theme chosen for scripture, so passages look like each other."""
    bible = _bible(s)
    found = bible.lookup(q, version)
    if not found:
        raise HTTPException(404, "That is not a place in the Bible. Try John 3:16.")
    if first:
        found["verses"] = [v for v in found["verses"] if first <= v["n"] <= (last or first)]
        if not found["verses"]:
            raise HTTPException(422, "Those verses are not in this passage.")
        found["reference"] = label(found["book"], found["chapter"], found["verses"][0]["n"], found["verses"][-1]["n"])
    title = f"{found['reference']} ({found['short']})"
    slides = [{"label": x["label"], "lines": x["lines"], "design": {}} for x in slides_for(found)]
    song, design = build_message(title, slides)
    same = next((m for m in s.songs.messages() if m["title"] == title), None)
    if same:
        s.songs.update(same["id"], song, "approved", design=design)
        song_id = same["id"]
        s.refresh_if_live(song_id)
    else:
        song_id = s.songs.create(song, design=design)
        theme = s.themes.scripture_id()
        if theme:
            try:
                s.themes.get(theme)
                s.songs.set_style(song_id, {"theme_id": theme})
            except ThemeNotFound:
                pass
    s.hub.publish({"type": "songs"})
    return {"id": song_id, "title": title, "slides": len(slides)}


@router.get("/bible")
def bible_books(s: ServicesDep, version: str = "kjv"):
    """The translations, and the books of the chosen one with their verse counts."""
    versions = s.bible.versions()
    if not versions:
        return {"versions": [], "books": [], "aliases": {}}
    return {"versions": versions, "books": s.bible.books(version), "aliases": ALIASES}


@router.get("/bible/passage")
def passage(s: ServicesDep, q: str, version: str = "kjv"):
    found = _bible(s).lookup(q, version)
    if not found:
        raise HTTPException(404, "That is not a place in the Bible. Try John 3:16.")
    return found


@router.get("/bible/text")
def whole_text(s: ServicesDep, version: str = "kjv"):
    """Every verse of one Bible, for the scrolling list in the Bible tab."""
    return _bible(s).text(version)


@router.get("/bible/search")
def search(s: ServicesDep, q: str, version: str = "kjv", limit: int = Query(default=40, ge=1, le=300)):
    return _bible(s).search(q, version, limit)


@router.post("/bible/present")
def present(body: Present, s: ServicesDep):
    return present_passage(s, body.q, body.version, body.first, body.last)


@router.post("/bible/spoken")
def spoken(body: Spoken, s: ServicesDep):
    """The Bible place a speaker named in `text`, if any: "Exodus chapter 5 verse 2"."""
    if not s.bible.versions():
        return {"found": False, "matches": []}
    said = spoken_reference(body.text)
    found = s.bible.lookup(said["q"], body.version) if said else None
    numbers = [v["n"] for v in found["verses"] if said["first"] <= v["n"] <= said["last"]] if found else []
    if not numbers:
        # No place named: a quoted line of scripture may still be recognised.
        return {"found": False, "matches": [{**m, "version": body.version} for m in s.bible.quote(body.text, body.version)]}
    first, last = numbers[0], numbers[-1]
    return {
        "found": True,
        "implied": said["implied"],
        "book": found["book"],
        "chapter": found["chapter"],
        "text": " ".join(v["text"] for v in found["verses"] if first <= v["n"] <= last)[:400],
        "matches": [],
        "q": f"{found['book']} {found['chapter']}:{first}" + (f"-{last}" if last > first else ""),
        "reference": label(found["book"], found["chapter"], first, last),
        "version": body.version,
        "first": first,
        "last": last,
    }


# ------------------------------------------------------------- more Bibles


@router.get("/bible/find")
def find_status(s: ServicesDep):
    """How the search for Bible files on this computer is going."""
    return s.bible_finder.status()


@router.post("/bible/find", status_code=202)
def find_start(s: ServicesDep):
    """Look through this computer for Bible files and add them, in the background."""
    s.bible_finder.start()
    return s.bible_finder.status()


@router.get("/bible/available")
def available(s: ServicesDep):
    """Bibles to download, each marked with whether it is already here."""
    have = {v["file"]: v["id"] for v in s.bible.versions() if v["file"]}
    try:
        found = s.bible_catalog.available()
    except OnlineError as error:
        raise HTTPException(502, str(error)) from error
    return [{**e, "installed": e["file"] in have, "id": have.get(e["file"])} for e in found]


@router.get("/bible/details")
def details(file: str, s: ServicesDep):
    """What a listed Bible says about itself, to read before downloading it."""
    try:
        return s.bible_catalog.details(file)
    except OnlineError as error:
        raise HTTPException(502, str(error)) from error


def _keep(s: Services, parsed: dict, short: str, language: str = "", file: str = "") -> dict:
    info = {"copyright": parsed.get("copyright"), "site": parsed.get("site"), "full": parsed.get("full", parsed["name"]), "file": file}
    added = s.bible.add(parsed["name"], parsed["books"], short=short, language=language, info=info)
    s.hub.publish({"type": "bibles"})
    return added


@router.post("/bible/install", status_code=201)
def install(body: Install, s: ServicesDep):
    """Download one of the listed Bibles and keep it."""
    try:
        raw, info = s.bible_catalog.download(body.file)
        parsed = parse_bible(raw, body.file)
    except OnlineError as error:
        raise HTTPException(502, str(error)) from error
    except BibleFileError as error:
        raise HTTPException(422, str(error)) from error
    parsed["name"], parsed["full"] = info["name"], parsed["name"]
    return _keep(s, parsed, info["short"], info["language"], body.file)


@router.put("/bible/import", status_code=201)
async def import_file(name: str, request: Request, s: ServicesDep, short: str = ""):
    """Keep a Bible the church has on its own computer."""
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > MAX_BYTES:
            raise HTTPException(413, "That file is too large for a Bible.")
    try:
        parsed = parse_bible(bytes(raw), name)
    except BibleFileError as error:
        raise HTTPException(422, str(error)) from error
    stem = re.sub(r"Bible$", "", re.sub(r"\.[A-Za-z0-9]+$", "", name.replace("\\", "/").rsplit("/", 1)[-1]), flags=re.I)
    name = name.replace("\\", "/").rsplit("/", 1)[-1]
    same = next((v for v in s.bible.versions() if v["file"].lower() == name.lower()), None)
    if same:
        return Response(json.dumps(same), status_code=200, media_type="application/json")  # already here
    return _keep(s, parsed, short or parsed.get("short") or stem or parsed["name"], parsed.get("language", ""), name)


@router.delete("/bible/versions/{version}", status_code=204)
def remove(version: str, s: ServicesDep):
    try:
        s.bible.remove(version)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    s.hub.publish({"type": "bibles"})
