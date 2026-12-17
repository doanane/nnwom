"""The phone remote: slides to jump to, the schedule, search and automatic slides."""

import asyncio

import pytest

from tests.conftest import TWI_SONG, add_song, command, open_client

PIN = {"X-Pin": "4821"}
LONG_SONG = """Title: Amazing Grace
Artist: John Newton

[Verse 1]
Amazing grace, how sweet the sound
That saved a wretch like me

[Verse 2]
I once was lost, but now am found
Was blind, but now I see

[Chorus]
Hallelujah, hallelujah
"""


@pytest.fixture
def phone(app, client):
    client.patch("/api/settings", json={"remote_pin": "4821"})
    return open_client(app, "192.168.1.50", "http://192.168.1.10:8000")


def test_every_slide_of_the_song_on_screen(client, phone):
    song = add_song(client, LONG_SONG)
    command(client, "goto", song_id=song["id"])
    got = phone.get("/api/remote/slides", headers=PIN).json()
    assert got["song_id"] == song["id"]
    assert [s["index"] for s in got["slides"]] == [0, 1, 2]
    assert got["slides"][0]["lines"][0] == "Amazing grace, how sweet the sound"
    assert got["slides"][2]["section_label"].startswith("Chorus")


def test_no_slides_when_nothing_is_on_screen(client, phone):
    got = phone.get("/api/remote/slides", headers=PIN).json()
    assert got["slides"] == [] and got["song_id"] is None


def test_jump_to_any_slide(client, phone):
    song = add_song(client, LONG_SONG)
    command(client, "goto", song_id=song["id"])
    state = phone.post(
        "/api/remote/command", json={"action": "goto", "slide_index": 2}, headers=PIN
    ).json()
    assert (state["slide_index"], state["source"]) == (2, "remote")


def test_black_clear_and_logo_from_the_phone(client, phone):
    song = add_song(client, LONG_SONG)
    command(client, "goto", song_id=song["id"])
    for action, key in (("black", "black"), ("clear", "clear"), ("logo", "logo")):
        state = phone.post(
            "/api/remote/command", json={"action": action}, headers=PIN
        ).json()
        assert state[key] is True


def test_the_schedule_is_listed_and_an_item_can_be_shown(client, phone):
    song = add_song(client, LONG_SONG)
    other = add_song(client, TWI_SONG)
    made = client.post(
        "/api/setlists", json={"name": "Sunday", "service_date": _today()}
    ).json()
    for item in (song, other):
        client.post(f"/api/setlists/{made['id']}/items", json={"song_id": item["id"]})
    got = phone.get("/api/remote/schedule", headers=PIN).json()
    assert got["name"] == "Sunday"
    assert [i["title"] for i in got["items"]] == ["Amazing Grace", "Yɛda wo ase"]
    state = phone.post(
        "/api/remote/command",
        json={"action": "item", "item_id": got["items"][1]["id"]},
        headers=PIN,
    ).json()
    assert state["song_id"] == other["id"] and state["slide_index"] == 0
    missing = phone.post(
        "/api/remote/command", json={"action": "item", "item_id": "nope"}, headers=PIN
    )
    assert missing.status_code == 404


def test_an_empty_schedule(phone):
    got = phone.get("/api/remote/schedule", headers=PIN).json()
    assert got["items"] == [] and got["id"] is None


def test_search_and_show_a_song(client, phone):
    song = add_song(client, LONG_SONG)
    add_song(client, TWI_SONG)
    found = phone.get("/api/remote/search?q=amazng", headers=PIN).json()
    assert [r["title"] for r in found] == ["Amazing Grace"]
    state = phone.post(
        "/api/remote/command",
        json={"action": "song", "song_id": song["id"]},
        headers=PIN,
    ).json()
    assert state["song_id"] == song["id"]
    assert phone.get("/api/remote/search?q=", headers=PIN).json() == []


def test_automatic_slides_are_started_from_the_phone(app, phone):
    hub = app.state.services.hub
    seen = []

    async def listen():
        hub.bind(asyncio.get_running_loop())
        queue = hub.connect(local=True)
        phone.post("/api/remote/command", json={"action": "auto"}, headers=PIN)
        seen.append(await asyncio.wait_for(queue.get(), 2))

    asyncio.run(listen())
    assert seen[0] == {"type": "remote_auto", "action": "auto"}


def test_the_laptop_reports_what_automatic_slides_are_doing(client, app, phone):
    body = {"on": True, "paused": False, "text": "Next in 5s"}
    assert client.put("/api/follow", json=body).status_code == 200
    got = phone.get("/api/remote/slides", headers=PIN).json()
    assert got["follow"] == body


def test_the_phone_needs_the_pin_for_everything(client, phone):
    for path in ("slides", "schedule", "search?q=a"):
        assert phone.get(f"/api/remote/{path}").status_code == 401
    wrong = phone.get("/api/remote/slides", headers={"X-Pin": "0000"})
    assert wrong.status_code == 401


def test_the_phone_cannot_quit_or_save(phone):
    assert phone.post("/api/system/quit").status_code == 403
    assert phone.put("/api/follow", json={"on": True}).status_code == 403


def _today() -> str:
    from datetime import date

    return date.today().isoformat()
