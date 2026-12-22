"""The Bible: find a passage, search the words, and make slides of it."""

from fastapi import HTTPException
from pydantic import BaseModel, Field

from app.api import operator_router
from app.library.bible import label, slides_for
from app.library.messages import build_message
from app.services import ServicesDep

router = operator_router()


class Present(BaseModel):
    q: str = Field(min_length=1, max_length=80)
    version: str = Field(default="kjv", max_length=10)
    first: int | None = Field(default=None, ge=1, le=200)  # a part of the passage shown
    last: int | None = Field(default=None, ge=1, le=200)


def _bible(s, version: str):
    """The Bible, or a plain error when this copy has none."""
    if not s.bible.versions():
        raise HTTPException(404, "There is no Bible in this copy of Nnwom.")
    return s.bible


@router.get("/bible")
def bible_books(s: ServicesDep, version: str = "kjv"):
    """The translations, and the books of the chosen one with their verse counts."""
    versions = s.bible.versions()
    if not versions:
        return {"versions": [], "books": []}
    return {"versions": versions, "books": s.bible.books(version)}


@router.get("/bible/passage")
def passage(s: ServicesDep, q: str, version: str = "kjv"):
    found = _bible(s, version).lookup(q, version)
    if not found:
        raise HTTPException(404, "That is not a place in the Bible. Try John 3:16.")
    return found


@router.get("/bible/search")
def search(s: ServicesDep, q: str, version: str = "kjv"):
    return _bible(s, version).search(q, version)


@router.post("/bible/present")
def present(body: Present, s: ServicesDep):
    """Make (or refresh) a presentation of a passage, ready to show or schedule.

    It takes the church's usual theme, so scripture looks like everything else."""
    bible = _bible(s, body.version)
    found = bible.lookup(body.q, body.version)
    if not found:
        raise HTTPException(404, "That is not a place in the Bible. Try John 3:16.")
    if body.first:
        last = body.last or body.first
        found["verses"] = [v for v in found["verses"] if body.first <= v["n"] <= last]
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
    s.hub.publish({"type": "songs"})
    return {"id": song_id, "title": title, "slides": len(slides)}
