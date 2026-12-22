"""Messages: presentations for a sermon, built from templates."""

import json

from fastapi import HTTPException

from app.api import operator_router
from app.core.models import MessageIn, MessageNew, MessageImport
from app.library.message_templates import template_list, template_slides
from app.library.messages import MAX_SLIDES, build_message
from app.presentation.themes import ThemeNotFound
from app.services import ServicesDep

router = operator_router()

FILE_KIND = "nnwom-message"


@router.get("/messages")
def list_messages(s: ServicesDep):
    return s.songs.messages()


@router.get("/message-templates")
def templates():
    return template_list()


@router.post("/messages", status_code=201)
def create_message(body: MessageNew, s: ServicesDep):
    slides = template_slides(body.template_id)
    if slides is None:
        raise HTTPException(404, "There is no such template.")
    song, design = build_message(body.title or "New presentation", slides)
    song_id = s.songs.create(song, design=design)
    theme = s.themes.presentation_id()
    if theme:
        try:
            s.themes.get(theme)
            s.songs.set_style(song_id, {"theme_id": theme})
        except ThemeNotFound:
            pass
    s.hub.publish({"type": "songs"})
    return s.message_detail(song_id)


@router.get("/messages/{song_id}")
def get_message(song_id: str, s: ServicesDep):
    _require_message(s, song_id)
    return s.message_detail(song_id)


@router.put("/messages/{song_id}")
def save_message(song_id: str, body: MessageIn, s: ServicesDep):
    _require_message(s, song_id)
    song, design = build_message(body.title, [slide.model_dump() for slide in body.slides])
    s.songs.update(song_id, song, "approved", design=design)
    s.refresh_if_live(song_id)
    s.hub.publish({"type": "songs"})
    return s.message_detail(song_id)


@router.get("/messages/{song_id}/export")
def export_message(song_id: str, s: ServicesDep):
    """The message as a file that can be kept or opened on another laptop."""
    _require_message(s, song_id)
    detail = s.message_detail(song_id)
    return {"kind": FILE_KIND, "version": 1, "title": detail["title"], "slides": detail["slides"]}


@router.post("/messages/import", status_code=201)
def import_message(body: MessageImport, s: ServicesDep):
    try:
        data = json.loads(body.text)
        if data.get("kind") != FILE_KIND or not isinstance(data.get("slides"), list):
            raise ValueError
        slides = [x for x in data["slides"][:MAX_SLIDES] if isinstance(x, dict)]
        if not slides:
            raise ValueError
    except (ValueError, AttributeError) as error:
        raise HTTPException(422, "That is not a Nnwom presentation file.") from error
    song, design = build_message(str(data.get("title") or "Imported presentation"), slides)
    song_id = s.songs.create(song, design=design)
    s.hub.publish({"type": "songs"})
    return s.message_detail(song_id)


def _require_message(s, song_id: str) -> None:
    if s.songs.get(song_id).kind != "message":
        raise HTTPException(404, "That is not a presentation.")
