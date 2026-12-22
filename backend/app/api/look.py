"""Themes, and the pictures and videos used on the screens."""

import mimetypes

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse

from app.api import operator_router
from app.core.models import ThemeIn
from app.presentation.media import MAX_BYTES
from app.services import ServicesDep

mimetypes.add_type("video/mp4", ".mp4")
mimetypes.add_type("video/webm", ".webm")
mimetypes.add_type("image/webp", ".webp")

router = operator_router()
public = APIRouter()  # screens on any device need the backgrounds


def _themes_changed(s) -> None:
    s.live.refresh()  # screens redraw with the new look
    s.hub.publish({"type": "themes"})


@router.get("/themes")
def list_themes(s: ServicesDep):
    return s.themes.all()


@router.post("/themes", status_code=201)
def create_theme(body: ThemeIn, s: ServicesDep):
    theme = s.themes.create(body.name, body.data)
    s.hub.publish({"type": "themes"})
    return theme


@router.put("/themes/{theme_id}")
def update_theme(theme_id: str, body: ThemeIn, s: ServicesDep):
    theme = s.themes.update(theme_id, body.name, body.data)
    _themes_changed(s)
    return theme


@router.post("/themes/{theme_id}/default")
def default_theme(theme_id: str, s: ServicesDep):
    s.themes.set_default(theme_id)
    _themes_changed(s)
    return s.themes.get(theme_id)


@router.post("/themes/{theme_id}/scripture")
def scripture_theme(theme_id: str, s: ServicesDep):
    """Use this theme for Bible passages. Pressing it again on the same theme undoes it."""
    s.themes.set_scripture(None if s.themes.scripture_id() == theme_id else theme_id)
    _themes_changed(s)
    return s.themes.get(theme_id)


@router.delete("/themes/{theme_id}", status_code=204)
def delete_theme(theme_id: str, s: ServicesDep):
    s.themes.delete(theme_id)
    _themes_changed(s)


@router.get("/media")
def list_media(s: ServicesDep):
    return s.media.all()


@router.put("/media", status_code=201)
async def upload_media(name: str, request: Request, s: ServicesDep):
    upload = s.media.new_upload()
    size = 0
    try:
        # Written piece by piece: videos are too large to hold in memory.
        with upload.open("wb") as file:
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_BYTES:
                    raise HTTPException(413, "The file is larger than 1 GB.")
                file.write(chunk)
        item = s.media.add(upload, name)
    finally:
        upload.unlink(missing_ok=True)
    s.hub.publish({"type": "media"})
    return item


@router.delete("/media/{media_id}", status_code=204)
def delete_media(media_id: str, s: ServicesDep):
    s.media.delete(media_id)
    if s.settings.get("logo_media") == media_id:
        s.settings.set("logo_media", "")
        s.hub.publish(s.screen_settings())
    s.hub.publish({"type": "media"})
    _themes_changed(s)


@public.get("/media/{media_id}")
def media_file(media_id: str, s: ServicesDep):
    item = s.media.find(media_id)
    if item is None:
        raise HTTPException(404, "That picture or video no longer exists.")
    # A new upload gets a new id, so browsers may keep this copy.
    return FileResponse(
        item["path"], headers={"Cache-Control": "max-age=31536000, immutable"}
    )
