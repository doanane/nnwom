"""The schedule (setlists): what is planned for one service."""

from datetime import date

from fastapi import HTTPException

from app.api import operator_router
from app.core.models import (
    ItemIn,
    ItemPatch,
    OrderIn,
    ScheduleData,
    ScheduleOpen,
    SchedulePath,
    SetlistIn,
    SetlistPatch,
)
from app.presentation.media import MediaNotFound
from app.services import ServicesDep

router = operator_router()


@router.get("/setlists")
def list_setlists(s: ServicesDep):
    return s.setlists.all()


@router.post("/setlists", status_code=201)
def create_setlist(body: SetlistIn, s: ServicesDep):
    return s.setlists.create(body.name, body.service_date)


@router.get("/setlists/today")
def todays_setlist(s: ServicesDep):
    return s.setlists.for_date(date.today())


@router.get("/setlists/{setlist_id}")
def get_setlist(setlist_id: str, s: ServicesDep):
    return s.setlists.get(setlist_id)


@router.post("/setlists/{setlist_id}/copy", status_code=201)
def copy_setlist(setlist_id: str, s: ServicesDep):
    """The same schedule for today: last Sunday's order, ready to change."""
    return s.setlists.copy(setlist_id, date.today())


@router.patch("/setlists/{setlist_id}")
def patch_setlist(setlist_id: str, body: SetlistPatch, s: ServicesDep):
    return s.setlists.rename(setlist_id, body.name, body.service_date)


@router.delete("/setlists/{setlist_id}", status_code=204)
def delete_setlist(setlist_id: str, s: ServicesDep):
    s.setlists.delete(setlist_id)


@router.post("/setlists/{setlist_id}/save")
def save_setlist(setlist_id: str, s: ServicesDep, auto: bool = False):
    """Write this schedule to a file in the app's data folder.

    `auto` is the app saving by itself (after a change, or when the window closes).
    With "Save the schedule automatically" off in Settings, that never writes anything.
    """
    if auto and not s.settings.get("auto_save_schedule"):
        return {"saved": False}
    return {**s.schedule_files.save(setlist_id), "saved": True}


@router.get("/setlists/{setlist_id}/export")
def export_setlist(setlist_id: str, s: ServicesDep):
    """The data of a schedule file, for the browser to write where the operator chooses."""
    return s.schedule_files.build(setlist_id)


@router.post("/schedule-files/import")
def import_schedule(body: ScheduleData, s: ServicesDep):
    try:
        return s.schedule_files.restore(body.data)
    except (ValueError, KeyError, TypeError) as error:
        raise HTTPException(422, "That is not a Nnwom schedule file.") from error


@router.get("/schedule-files")
def schedule_files(s: ServicesDep):
    return s.schedule_files.files()


@router.post("/schedule-files/open-path")
def open_schedule_path(body: SchedulePath, s: ServicesDep):
    try:
        return s.schedule_files.open_path(body.path)
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise HTTPException(422, "That schedule file could not be opened.") from error


@router.post("/schedule-files/open")
def open_schedule_file(body: ScheduleOpen, s: ServicesDep):
    try:
        return s.schedule_files.open(body.file)
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise HTTPException(422, "That schedule file could not be opened.") from error


@router.post("/setlists/{setlist_id}/items", status_code=201)
def add_item(setlist_id: str, body: ItemIn, s: ServicesDep):
    if body.media_id and not s.media.find(body.media_id):
        raise MediaNotFound(body.media_id)
    if body.song_id and s.songs.get(body.song_id).temporary:
        s.save_song(body.song_id)  # a setlist only holds saved songs
    return s.setlists.add_item(setlist_id, body.song_id, body.media_id, body.index)


@router.put("/setlists/{setlist_id}/order")
def reorder_items(setlist_id: str, body: OrderIn, s: ServicesDep):
    return s.setlists.reorder(setlist_id, body.item_ids)


@router.patch("/setlist-items/{item_id}")
def patch_item(item_id: str, body: ItemPatch, s: ServicesDep):
    result = None
    if body.sung is not None:
        result = s.setlists.set_sung(item_id, body.sung)
    if body.title is not None or body.note is not None:
        result = s.setlists.set_text(item_id, title=body.title, note=body.note)
    return result or s.setlists.set_text(item_id)  # nothing to change


@router.delete("/setlist-items/{item_id}")
def delete_item(item_id: str, s: ServicesDep):
    return s.setlists.remove_item(item_id)
