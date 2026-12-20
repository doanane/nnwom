"""Settings, the program's version and the laptop's network addresses."""

import time

import segno
from fastapi import HTTPException, Request
from fastapi.responses import Response

from app.api import operator_router
from app import __version__
from app.core.models import FollowStatus, SettingsPatch
from app.core.network import local_addresses
from app.core.version import code_version
from app.services import ServicesDep

router = operator_router()


@router.get("/settings")
def get_settings(s: ServicesDep):
    return {**s.settings.editable(), **s.screen_settings()}


@router.patch("/settings")
def patch_settings(body: SettingsPatch, s: ServicesDep):
    changes = body.model_dump(exclude_none=True)
    logo = changes.get("logo_media")
    if logo and (s.media.find(logo) or {}).get("kind") != "image":
        raise HTTPException(422, "The logo must be a picture from the Media tab.")
    with s.db.transaction():
        for key, value in changes.items():
            s.settings.set(key, value)
    s.hub.publish(s.screen_settings())
    s.live.refresh()  # lines per slide or the logo may have changed
    return get_settings(s)


LATER = 24 * 3600  # "Remind me later" asks again tomorrow


def _offer(s, fresh: bool = False, asked: bool = False) -> dict:
    """What the update box shows. `show` is true only for a version the church
    has not skipped and has not asked to be reminded about yet."""
    if s.updates is None:
        return {"current": __version__, "latest": __version__, "newer": False, "show": False,
                "notes": "", "page": "", "file": "", "error": ""}
    answer = s.updates.check(fresh)
    show = (
        answer["newer"]
        and answer["latest"] != s.settings.get("update_skipped")
        and time.time() >= s.settings.get("update_remind")
        and (asked or s.settings.get("check_updates"))
    )
    return {**answer, "show": bool(show)}


@router.get("/update")
def update(s: ServicesDep, fresh: bool = False, asked: bool = False):
    """`asked`: the church pressed "Check for updates", so skipped versions show too."""
    offer = _offer(s, fresh, asked)
    if asked and offer["newer"]:
        offer["show"] = True
    return offer


@router.post("/update/skip")
def update_skip(s: ServicesDep):
    if s.updates:
        s.settings.set("update_skipped", s.updates.check()["latest"])
    return {"ok": True}


@router.post("/update/later")
def update_later(s: ServicesDep):
    s.settings.set("update_remind", time.time() + LATER)
    return {"ok": True}


@router.get("/version")
def version(s: ServicesDep):
    return {"running": s.version, "installed": code_version()}


@router.get("/network")
def network(request: Request):
    port = request.url.port or 80
    addresses = local_addresses()
    return {
        "remote_urls": [f"http://{ip}:{port}/remote" for ip in addresses],
        "stage_urls": [f"http://{ip}:{port}/stage" for ip in addresses],
    }


@router.get("/qr.svg")
def qr_code(request: Request, address: int = 0):
    urls = network(request)["remote_urls"]
    if not 0 <= address < len(urls):
        raise HTTPException(404, "This laptop is not connected to a network.")
    code = segno.make(urls[address], micro=False)
    svg = code.svg_inline(scale=6, border=3, light="#ffffff", dark="#000000")
    svg = svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1)
    return Response(svg, media_type="image/svg+xml")


@router.post("/system/quit")
def quit_app(s: ServicesDep):
    """End Nnwom (File > Exit). The window is closed by the launcher."""
    s.quit_requested.set()
    return {"ok": True}


@router.post("/system/leaving", status_code=204)
def operator_leaving(s: ServicesDep):
    """The main window is closing: the launcher need not wait for its connection
    to be noticed as lost."""
    s.operator_leaving.set()


@router.put("/follow")
def set_follow_status(body: FollowStatus, s: ServicesDep):
    """The laptop tells the phones what its automatic slides are doing."""
    status = body.model_dump()
    if status != s.follow:
        s.follow = status
        s.hub.publish({"type": "follow", **status})
    return status
