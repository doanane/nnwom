"""Pictures and videos in the schedule and on the live screen."""

import time

import pytest

from app.core.db import _MIGRATIONS, Database
from app.main import create_app
from tests.conftest import add_song, command, open_client
from tests.test_look import MP4, upload


def new_setlist(client) -> str:
    body = {"name": "S", "service_date": "2026-11-29"}
    return f"/api/setlists/{client.post('/api/setlists', json=body).json()['id']}"


def add(client, url: str, **item) -> dict:
    response = client.post(f"{url}/items", json=item)
    assert response.status_code == 201, response.text
    return response.json()


def video(client) -> dict:
    return upload(client, MP4, "welcome.mp4")


def show(client, media_id: str) -> dict:
    return command(client, "media", media_id=media_id)


# ---------------------------------------------------------------- schedule


def test_schedule_holds_songs_and_media_in_any_order(client):
    song = add_song(client, "Title: One\n\na\n")
    picture, clip = upload(client), video(client)
    url = new_setlist(client)
    add(client, url, song_id=song["id"])
    add(client, url, media_id=clip["id"])
    result = add(client, url, media_id=picture["id"], index=1)
    items = result["items"]
    assert [i["kind"] for i in items] == ["song", "image", "video"]
    assert [i["title"] for i in items] == ["One", "picture.png", "welcome.mp4"]
    assert items[0]["url"] is None
    assert items[2]["url"] == clip["url"]
    result = add(client, url, song_id=song["id"], index=0)
    assert [i["kind"] for i in result["items"]][:2] == ["song", "song"]
    result = add(client, url, song_id=song["id"], index=99)  # past the end
    assert len(result["items"]) == 5


@pytest.mark.parametrize(
    "item", [{}, {"song_id": "a", "media_id": "b"}, {"media_id": "a", "index": -1}]
)
def test_an_item_is_one_song_or_one_media(client, item):
    url = new_setlist(client)
    assert client.post(f"{url}/items", json=item).status_code == 422


def test_unknown_media_is_refused(client):
    url = new_setlist(client)
    assert client.post(f"{url}/items", json={"media_id": "no"}).status_code == 404


def test_deleting_media_removes_it_from_the_schedule(client):
    clip = video(client)
    url = new_setlist(client)
    add(client, url, media_id=clip["id"])
    client.delete(f"/api/media/{clip['id']}")
    assert client.get(url).json()["items"] == []


def test_an_older_schedule_is_kept(data_dir, empty_dir, monkeypatch):
    monkeypatch.setattr("app.core.db._MIGRATIONS", _MIGRATIONS[:3])
    old = Database(data_dir / "nnwom.db")
    song = old.insert(
        "songs",
        title="Kept",
        title_normalized="kept",
        title_compact="kept",
        status="approved",
    )
    setlist = old.insert("setlists", name="S", service_date="2026-11-29")
    item = old.insert(
        "setlist_items", setlist_id=setlist, song_id=song, position=0, sung=1
    )
    old.close()
    monkeypatch.setattr("app.core.db._MIGRATIONS", _MIGRATIONS)
    with open_client(create_app(data_dir, empty_dir)) as client:
        items = client.get(f"/api/setlists/{setlist}").json()["items"]
        assert [(i["id"], i["title"], i["sung"]) for i in items] == [
            (item, "Kept", True)
        ]


# ---------------------------------------------------------------- live


def test_showing_media_replaces_the_words(client):
    song = add_song(client)
    command(client, "goto", song_id=song["id"], slide_index=1)
    command(client, "black")
    clip = video(client)
    state = show(client, clip["id"])
    assert state["media"]["url"] == clip["url"]
    assert state["media"]["kind"] == "video"
    assert state["media"]["paused"] is False
    assert state["media"]["muted"] is False
    assert "path" not in state["media"]
    assert state["black"] is False
    assert (state["song_id"], state["slide_index"]) == (song["id"], 1)


def test_next_and_previous_wait_while_media_is_up(client):
    song = add_song(client)
    command(client, "goto", song_id=song["id"], slide_index=1)
    show(client, upload(client)["id"])
    for action in ("next", "prev"):
        state = command(client, action)
        assert state["media"] and state["slide_index"] == 1


@pytest.mark.parametrize(
    "action, extra",
    [("goto", {"slide_index": 0}), ("chorus", {}), ("media_off", {})],
)
def test_choosing_words_takes_the_media_off(client, action, extra):
    song = add_song(client)
    command(client, "goto", song_id=song["id"], slide_index=0)
    show(client, upload(client)["id"])
    if action == "goto":
        extra["song_id"] = song["id"]
    assert command(client, action, **extra)["media"] is None


def test_media_without_any_song(client):
    state = show(client, upload(client)["id"])
    assert state["song_id"] is None and state["media"]["kind"] == "image"
    assert command(client, "media_off")["media"] is None


def test_black_clear_and_logo_keep_the_media(client):
    show(client, video(client)["id"])
    for action in ("black", "black", "clear", "clear", "logo", "logo"):
        assert command(client, action)["media"] is not None


def test_play_pause_restart_sound_and_repeat(client):
    show(client, video(client)["id"])
    time.sleep(0.05)
    paused = command(client, "media_play")["media"]
    assert paused["paused"] is True and paused["at"] >= 0.04
    time.sleep(0.05)
    assert client.get("/api/live").json()["media"]["at"] == paused["at"]
    playing = command(client, "media_play")["media"]
    assert playing["paused"] is False and playing["at"] >= paused["at"]
    assert command(client, "media_mute")["media"]["muted"] is True
    assert command(client, "media_mute", value=True)["media"]["muted"] is True
    assert command(client, "media_loop")["media"]["loop"] is True
    again = command(client, "media_restart")["media"]
    assert again["at"] < paused["at"] and again["paused"] is False
    assert again["muted"] is True and again["loop"] is True


def test_controls_do_nothing_without_media(client):
    assert command(client, "media_play")["media"] is None


def test_unknown_media_cannot_be_shown(client):
    response = client.post("/api/live", json={"action": "media", "media_id": "no"})
    assert response.status_code == 404
    assert client.post("/api/live", json={"action": "media"}).status_code == 422


def test_editing_the_live_song_leaves_the_media_up(client):
    song = add_song(client)
    command(client, "goto", song_id=song["id"], slide_index=2)
    show(client, upload(client)["id"])
    client.patch("/api/settings", json={"lines_per_slide": 1})
    assert client.get("/api/live").json()["media"] is not None


@pytest.mark.parametrize("with_song", [True, False])
def test_deleting_media_on_screen_takes_it_off(client, with_song):
    if with_song:
        command(client, "goto", song_id=add_song(client)["id"], slide_index=0)
    picture = upload(client)
    show(client, picture["id"])
    client.delete(f"/api/media/{picture['id']}")
    assert client.get("/api/live").json()["media"] is None


def test_media_comes_back_paused_after_a_restart(data_dir, empty_dir):
    with open_client(create_app(data_dir, empty_dir)) as client:
        clip = video(client)
        show(client, clip["id"])
        command(client, "media_loop")
    with open_client(create_app(data_dir, empty_dir)) as client:
        media = client.get("/api/live").json()["media"]
        assert media["id"] == clip["id"]
        assert media["paused"] is True and media["loop"] is True


def test_importing_a_known_song_reports_which_it_is(client):
    files = {"files": [{"name": "a.txt", "text": "Title: A\n\nline\n"}]}
    first = client.post("/api/import", json=files).json()["added"][0]["id"]
    assert client.post("/api/import", json=files).json()["skipped"][0]["id"] == first
