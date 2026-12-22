"""The phone remote, protected by the PIN: the slides of the song on screen, the
schedule, a song search, and the controls (slides, screens and automatic slides)."""

from datetime import date

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field

from app.api.bible import present_passage
from app.api.songs import search as library_search
from app.core.models import RemoteCommand
from app.core.security import check_same_origin
from app.presentation.live import SHOW
from app.services import Services, ServicesDep

router = APIRouter(prefix="/api/remote", dependencies=[Depends(check_same_origin)])
SEARCH_LIMIT = 15


def require_pin(
    request: Request,
    s: ServicesDep,
    x_pin: str = Header(default=""),
) -> None:
    client = request.client.host if request.client else ""
    s.pin_guard.check(client, x_pin, s.settings.get("remote_pin"))


@router.post("/check", dependencies=[Depends(require_pin)])
def remote_check():
    return {"ok": True}


@router.get("/slides", dependencies=[Depends(require_pin)])
def remote_slides(s: ServicesDep):
    """Every slide of the song on screen, to jump to any of them."""
    state = s.live.state
    slides = []
    if state.song_id and not state.media:
        detail = s.song_detail(state.song_id)
        slides = [
            {
                "index": slide["index"],
                "section_label": slide["section_label"],
                "lines": slide["lines"],
                "in_order": slide["in_order"],
            }
            for slide in detail["slides"]
        ]
    return {"song_id": state.song_id, "slides": slides, "follow": s.follow}


@router.get("/schedule", dependencies=[Depends(require_pin)])
def remote_schedule(s: ServicesDep):
    """Today's schedule, or else the latest one."""
    found = s.setlists.for_date(date.today())
    if found is None and (everything := s.setlists.all()):
        found = s.setlists.get(everything[0]["id"])
    if found is None:
        return {"id": None, "name": "", "service_date": "", "items": []}
    return {
        "id": found["id"],
        "name": found["name"],
        "service_date": found["service_date"],
        "items": [
            {
                "id": item["id"],
                "title": item["title"],
                "kind": item["kind"],
                "song_id": item["song_id"],
                "media_id": item["media_id"],
                "sung": item["sung"],
            }
            for item in found["items"]
        ],
    }


@router.get("/search", dependencies=[Depends(require_pin)])
def remote_search(s: ServicesDep, q: str = ""):
    found = library_search(s, q[:100], SEARCH_LIMIT, "any")
    return [
        {"song_id": r["song_id"], "title": r["title"], "artist": r["artist"]}
        for r in found
    ]


class BibleShow(BaseModel):
    q: str = Field(min_length=1, max_length=80)
    version: str = Field(default="kjv", max_length=40)


@router.get("/bible", dependencies=[Depends(require_pin)])
def remote_bibles(s: ServicesDep):
    """The Bibles on the laptop, to choose from on the phone."""
    return [{"id": v["id"], "short": v["short"], "name": v["name"]} for v in s.bible.versions()]


@router.post("/bible", dependencies=[Depends(require_pin)])
def remote_bible(body: BibleShow, s: ServicesDep):
    """Put a verse on the screen: "john 3:16" typed on the phone."""
    made = present_passage(s, body.q, body.version)
    s.live.set_live(made["id"], 0, "remote", **SHOW)
    return made


@router.post("/command", dependencies=[Depends(require_pin)])
def remote_command(body: RemoteCommand, s: ServicesDep):
    live, source = s.live, "remote"
    match body.action:
        case "black":
            return live.toggle_black(source)
        case "clear":
            return live.toggle_clear(source)
        case "logo":
            return live.toggle_logo(source)
        case "next" | "prev":
            return live.step(1 if body.action == "next" else -1, source)
        case "goto":
            if not live.state.song_id or live.state.media:
                raise HTTPException(422, "No song is on screen.")
            return live.set_live(live.state.song_id, body.slide_index, source, **SHOW)
        case "song":
            if not body.song_id:
                raise HTTPException(422, "Choose a song.")
            s.songs.get(body.song_id)  # 404 for a song that is not there
            return live.set_live(body.song_id, 0, source, **SHOW)
        case "item":
            return _show_item(s, body.item_id)
        case _:  # auto, auto_pause, auto_back, auto_forward, auto_sync
            # The laptop's screen runs the automatic slides; it is told here.
            s.hub.publish({"type": "remote_auto", "action": body.action})
            return live.snapshot()


def _show_item(s: Services, item_id: str | None) -> dict:
    """Show a song or a picture or video from the schedule."""
    row = s.db.query_one(
        "SELECT song_id, media_id FROM setlist_items WHERE id = ?", [item_id]
    )
    if row is None:
        raise HTTPException(404, "That item is not in the schedule.")
    if row["song_id"]:
        return s.live.set_live(row["song_id"], 0, "remote", **SHOW)
    return s.live.show_media(row["media_id"], "remote")
