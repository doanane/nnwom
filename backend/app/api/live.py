"""What is on the screens now, live typing and the service log."""

from datetime import UTC, date, datetime, time, timedelta

from fastapi import HTTPException

from app.api import operator_router
from app.core.models import Highlight, LiveCommand, TypedLine
from app.presentation.live import SHOW
from app.services import ServicesDep

router = operator_router()


@router.get("/live")
def get_live(s: ServicesDep):
    return s.live.snapshot()


@router.post("/live/highlight", status_code=204)
def highlight_word(body: Highlight, s: ServicesDep):
    """Tell the screens which word is being sung. It is not kept: the next
    slide, or a screen that comes back, starts with no word marked."""
    s.hub.publish({"type": "highlight", **body.model_dump()})


@router.post("/live")
def change_live(body: LiveCommand, s: ServicesDep):
    live, source = s.live, "operator"
    match body.action:
        case "goto":
            if body.song_id is None:
                raise HTTPException(422, "goto needs a song_id.")
            # Choosing a slide always shows it, even if it was blacked out.
            return live.set_live(body.song_id, body.slide_index, source, **SHOW)
        case "next":
            return live.step(1, source)
        case "prev":
            return live.step(-1, source)
        case "section":
            if body.section is None:
                raise HTTPException(422, "section needs a section number.")
            return live.jump_to_section(body.section, source)
        case "chorus":
            return live.jump_to_chorus(source)
        case "black":
            return live.toggle_black(source, body.value)
        case "clear":
            return live.toggle_clear(source, body.value)
        case "logo":
            return live.toggle_logo(source, body.value)
        case "countdown":
            seconds = None if body.value is False else body.seconds
            return live.countdown(seconds, body.label, source)
        case "media":
            if body.media_id is None:
                raise HTTPException(422, "media needs a media_id.")
            return live.show_media(body.media_id, source)
        case "media_off":
            return live.hide_media(source)
        case "media_play" | "media_restart" | "media_mute" | "media_loop":
            control = body.action.removeprefix("media_")
            return live.control_media(control, source, body.value)


@router.post("/live/type")
def type_line(body: TypedLine, s: ServicesDep):
    song_id, state = s.live.type_line(
        body.line, body.draft_id, body.new_section, "operator"
    )
    s.hub.publish({"type": "songs"})
    return {"draft_id": song_id, "song": s.song_detail(song_id), "state": state}


@router.get("/log")
def service_log(s: ServicesDep, day: date | None = None):
    """Log entries for one day (laptop's local time), oldest first."""
    day = day or date.today()

    def stamp(local_day: date) -> str:
        """Midnight at the start of `local_day`, written like stored timestamps."""
        midnight = datetime.combine(local_day, time()).astimezone()
        return midnight.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z")

    rows = s.db.query(
        """
        SELECT g.id, g.song_id, g.event, g.source, g.timestamp, s.title
        FROM service_log g LEFT JOIN songs s ON s.id = g.song_id
        WHERE g.timestamp >= ? AND g.timestamp < ?
        ORDER BY g.timestamp, g.rowid
        """,
        [stamp(day), stamp(day + timedelta(days=1))],
    )
    return [dict(row) for row in rows]
