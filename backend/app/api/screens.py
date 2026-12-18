"""The pages themselves, and the live-update connection every screen holds."""

import asyncio
import json

from fastapi import APIRouter, Depends, Request
from fastapi.responses import FileResponse, RedirectResponse
from starlette.websockets import WebSocket, WebSocketDisconnect

from app import paths
from app.core.security import is_this_computer, require_operator

router = APIRouter()


def page(name: str) -> FileResponse:
    return FileResponse(paths.FRONTEND / name / "index.html")


@router.get("/")
def home(request: Request):
    return RedirectResponse("/operator" if is_this_computer(request) else "/remote")


@router.get("/operator", dependencies=[Depends(require_operator)])
def operator_page():
    # Built from the ui/ folder (React, TypeScript and Tailwind).
    return FileResponse(paths.FRONTEND / "app" / "operator.html")


@router.get("/operator-classic", dependencies=[Depends(require_operator)])
def operator_classic_page():
    # The earlier operator screen, kept for one release in case the new one misbehaves.
    return page("operator")


@router.get("/display")
def display_page():
    return FileResponse(paths.FRONTEND / "app" / "display.html")


@router.get("/stage")
def stage_page():
    return FileResponse(paths.FRONTEND / "app" / "stage.html")


@router.get("/remote")
def remote_page():
    # Built from the ui/ folder (React, TypeScript and Tailwind).
    return FileResponse(paths.FRONTEND / "app" / "remote.html")


@router.websocket("/ws")
async def live_updates(socket: WebSocket):
    s = socket.app.state.services
    await socket.accept()
    if socket.query_params.get("role") == "operator":
        s.operator_leaving.clear()
    queue = s.hub.connect(
        local=is_this_computer(socket),
        operator=socket.query_params.get("role") == "operator",
    )

    async def send_queued():
        while True:
            await socket.send_json(await queue.get())

    sender = asyncio.create_task(send_queued())
    try:
        while True:
            try:
                message = json.loads(await socket.receive_text())
                kind = message.get("type")
            except (ValueError, AttributeError, KeyError):
                continue
            if kind == "get_state":
                s.hub.send(queue, s.screen_settings())
                s.hub.send(queue, s.live.snapshot())
            elif kind == "ping":
                s.hub.send(queue, {"type": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        s.hub.disconnect(queue)
        sender.cancel()
        await asyncio.gather(sender, return_exceptions=True)
