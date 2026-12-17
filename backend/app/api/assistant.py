"""The AI Assistant tab."""

import itertools
import time

from fastapi import HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.api import operator_router
from app.assistant import MAX_PROMPT, MODES, PROVIDERS, AssistantError
from app.library.message_templates import _bg, _slide
from app.library.songs import SongNotFound
from app.library.messages import MAX_SLIDES, build_message
from app.services import ServicesDep

router = operator_router()


class Turn(BaseModel):
    role: str = Field(max_length=12)
    content: str = Field(max_length=MAX_PROMPT)


class Ask(BaseModel):
    mode: str = Field(default="ask", max_length=20)
    prompt: str = Field(min_length=1, max_length=MAX_PROMPT)
    history: list[Turn] = Field(default_factory=list, max_length=12)


class Insert(BaseModel):
    title: str = Field(default="", max_length=200)
    slides: list[list[str]] = Field(min_length=1, max_length=MAX_SLIDES)
    into: str | None = Field(default=None, max_length=64)  # a presentation to add to


class Check(BaseModel):
    provider: str = Field(max_length=20)
    key: str = Field(max_length=400, pattern=r"^[A-Za-z0-9_.-]*$")
    model: str = Field(default="", max_length=80, pattern=r"^[A-Za-z0-9._:/-]*$")


@router.post("/assistant/check")
def check(body: Check, s: ServicesDep):
    """Whether a key works: one tiny question to the service."""
    started = time.perf_counter()
    try:
        s.assistant.check(body.provider, body.key, body.model)
    except AssistantError as error:
        return {"ok": False, "message": str(error)}
    seconds = time.perf_counter() - started
    return {"ok": True, "message": f"The key works ({seconds:.1f} s)."}


@router.get("/assistant/status")
def status(s: ServicesDep):
    s.assistant.warm()
    return {
        "ready": s.assistant.ready,
        "provider": s.assistant.provider,
        "providers": [{"id": k, "label": v["label"], "model": v["model"]} for k, v in PROVIDERS.items()],
        "modes": [{"id": key, "label": m["label"], "hint": m["hint"]} for key, m in MODES.items()],
    }


@router.post("/assistant")
def ask(body: Ask, s: ServicesDep):
    """The answer as plain text, sent as it is written so it appears at once."""
    if not s.assistant.ready:
        raise HTTPException(400, "Add your AI key first.")
    pieces = s.assistant.stream(body.mode, body.prompt, [t.model_dump() for t in body.history])
    try:  # the first piece shows up errors (a bad key) before the reply starts
        first = next(pieces, "")
    except AssistantError as error:
        raise HTTPException(502, str(error)) from error

    def body_iter():
        yield first
        try:
            yield from pieces
        except AssistantError as error:
            yield f"\n\n[{error}]"

    return StreamingResponse(
        body_iter(), media_type="text/plain; charset=utf-8", headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
    )


def _title_from(slides: list[list[str]]) -> str:
    return (slides[0][0] if slides and slides[0] else "")[:60] or "AI presentation"


@router.post("/assistant/insert", status_code=201)
def insert(body: Insert, s: ServicesDep):
    """Make the slides a presentation, or add them to the end of one."""
    slides = [[line.strip() for line in slide if line.strip()] for slide in body.slides]
    slides = [slide for slide in slides if slide]
    if not slides:
        raise HTTPException(400, "There is nothing to insert.")
    if body.into:
        try:
            is_message = s.songs.get(body.into).kind == "message"
        except SongNotFound:
            is_message = False
        if not is_message:
            raise HTTPException(404, "There is no such presentation.")
        detail = s.message_detail(body.into)
        look = detail["slides"][-1]["design"] if detail["slides"] else None
        existing = detail["slides"]
        title = detail["title"]
    else:
        look, existing, title = None, [], body.title.strip() or _title_from(slides)
    fresh = [
        {"label": slide[0][:40], "lines": slide, "design": look or _slide("", [], _bg("#0b1e4d", "#1f4ea8"))["design"]}
        for slide in slides
    ]
    combined = list(itertools.chain(existing, fresh))[:MAX_SLIDES]
    song, design = build_message(title, combined)
    if body.into:
        s.songs.update(body.into, song, "approved", design=design)
        s.refresh_if_live(body.into)
        song_id = body.into
    else:
        song_id = s.songs.create(song, design=design)
    s.hub.publish({"type": "songs"})
    return s.message_detail(song_id)
