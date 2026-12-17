"""Themes, backgrounds, per-song style and importing text files."""

import pytest

from app.core.db import _MIGRATIONS, Database
from app.core.settings import Settings
from app.main import create_app
from tests.conftest import add_song, command, open_client

PNG = b"\x89PNG\r\n\x1a\n" + b"p" * 60
MP4 = b"\x00\x00\x00\x18ftypmp42" + bytes(range(256)) * 20


def themes(client) -> dict[str, dict]:
    return {t["name"]: t for t in client.get("/api/themes").json()}


def upload(client, data=PNG, name="picture.png") -> dict:
    response = client.put("/api/media", params={"name": name}, content=data)
    assert response.status_code == 201, response.text
    return response.json()


def body(theme: dict, **changes) -> dict:
    return {"name": theme["name"], "data": {**theme, **changes}}


def test_starter_themes(client):
    found = themes(client)
    assert {"Classic", "Royal Blue", "White Paper", "Gold"} <= set(found)
    assert found["Classic"]["is_default"] is True
    assert found["Classic"]["background_color"] == "#000000"
    assert len(found) == 8


def test_starter_themes_are_made_once(data_dir, empty_dir):
    for _ in range(2):
        with open_client(create_app(data_dir, empty_dir)) as client:
            assert len(themes(client)) == 8


def test_the_look_chosen_earlier_becomes_classic(data_dir, empty_dir, monkeypatch):
    monkeypatch.setattr("app.core.db._MIGRATIONS", _MIGRATIONS[:2])
    old = Database(data_dir / "nnwom.db")
    settings = Settings(old)
    settings.set("background_color", "#102040")
    settings.set("text_color", "#ffeeaa")
    settings.set("font_max", 80)
    settings.set("background_image", "background.png")
    (data_dir / "uploads").mkdir()
    (data_dir / "uploads" / "background.png").write_bytes(PNG)
    old.close()
    monkeypatch.setattr("app.core.db._MIGRATIONS", _MIGRATIONS)
    with open_client(create_app(data_dir, empty_dir)) as client:
        classic = themes(client)["Classic"]
        assert classic["text_color"] == "#ffeeaa"
        assert classic["text_size"] == 80
        assert classic["background_type"] == "image"
        assert client.get(classic["media"]["url"]).content == PNG


def test_create_change_and_choose_a_theme(client):
    made = client.post(
        "/api/themes", json={"name": "Mine", "data": {"text_color": "#00ff00"}}
    ).json()
    changed = client.put(
        f"/api/themes/{made['id']}", json=body(made, text_size=130)
    ).json()
    assert changed["text_size"] == 130
    client.post(f"/api/themes/{made['id']}/default")
    assert themes(client)["Mine"]["is_default"] is True
    assert client.get("/api/live").json()["theme"]["name"] == "Mine"


@pytest.mark.parametrize(
    "data",
    [{"text_color": "green"}, {"text_size": 5}, {"font": "Comic"}, {"dim": 99}],
)
def test_bad_theme_refused(client, data):
    response = client.post("/api/themes", json={"name": "x", "data": data})
    assert response.status_code == 422


def test_default_theme_cannot_be_deleted(client):
    default = themes(client)["Classic"]
    assert client.delete(f"/api/themes/{default['id']}").status_code == 422


def test_song_theme_and_deleting_it(client):
    song = add_song(client)
    blue = themes(client)["Royal Blue"]
    styled = client.patch(
        f"/api/songs/{song['id']}/style", json={"theme_id": blue["id"]}
    ).json()
    assert styled["theme"]["name"] == "Royal Blue"
    command(client, "goto", song_id=song["id"])
    assert client.get("/api/live").json()["theme"]["name"] == "Royal Blue"
    assert client.delete(f"/api/themes/{blue['id']}").status_code == 204
    state = client.get("/api/live").json()
    assert state["theme"]["name"] == "Classic"
    assert client.get(f"/api/songs/{song['id']}").json()["theme_id"] is None


def test_lines_and_size_for_one_song(client):
    song = add_song(client)
    command(client, "goto", song_id=song["id"], slide_index=3)
    styled = client.patch(
        f"/api/songs/{song['id']}/style",
        json={"lines_per_slide": 1, "text_size": 140},
    ).json()
    assert styled["lines_used"] == 1
    assert all(len(s["lines"]) == 1 for s in styled["slides"])
    state = client.get("/api/live").json()
    assert state["text_size"] == 140
    assert state["current"]["lines"] == ["Mawu ƒe ŋkɔ"]  # same line as before
    # The usual setting no longer applies to this song, until reset.
    client.patch("/api/settings", json={"lines_per_slide": 4})
    assert client.get(f"/api/songs/{song['id']}").json()["lines_used"] == 1
    reset = client.patch(
        f"/api/songs/{song['id']}/style",
        json={"lines_per_slide": None, "text_size": None},
    ).json()
    assert (reset["lines_used"], reset["text_size"]) == (4, None)


def test_editing_words_keeps_the_style(client):
    song = add_song(client)
    client.patch(f"/api/songs/{song['id']}/style", json={"text_size": 70})
    client.put(f"/api/songs/{song['id']}", json={"text": "Title: X\n\na\n"})
    assert client.get(f"/api/songs/{song['id']}").json()["text_size"] == 70


@pytest.mark.parametrize(
    "style",
    [{"lines_per_slide": 9}, {"text_size": 1}, {"title": "x"}, {"theme_id": "none"}],
)
def test_bad_style_refused(client, style):
    song = add_song(client)
    response = client.patch(f"/api/songs/{song['id']}/style", json=style)
    assert response.status_code in (404, 422)


# ---- pictures and videos


def test_video_background(client):
    video = upload(client, MP4, "worship loop.mp4")
    assert (video["kind"], video["name"]) == ("video", "worship loop.mp4")
    classic = themes(client)["Classic"]
    changed = client.put(
        f"/api/themes/{classic['id']}",
        json=body(classic, background_type="video", media_id=video["id"]),
    ).json()
    assert changed["media"]["kind"] == "video"
    state = client.get("/api/live").json()
    assert state["theme"]["media"]["url"] == video["url"]
    # Video players ask for pieces of the file.
    part = client.get(video["url"], headers={"Range": "bytes=10-19"})
    assert (part.status_code, part.content) == (206, MP4[10:20])
    assert part.headers["content-type"] == "video/mp4"
    client.delete(f"/api/media/{video['id']}")
    after = themes(client)["Classic"]
    assert (after["background_type"], after["media"]) == ("color", None)


def test_wrong_kind_of_media_falls_back_to_colour(client):
    picture = upload(client)
    made = client.post(
        "/api/themes",
        json={
            "name": "x",
            "data": {"background_type": "video", "media_id": picture["id"]},
        },
    ).json()
    assert made["background_type"] == "color"


def test_only_pictures_and_videos(client, app):
    response = client.put(
        "/api/media", params={"name": "evil.mp4"}, content=b"<script>x</script>"
    )
    assert response.status_code == 422
    assert client.get("/api/media").json() == []
    assert list(app.state.services.media.folder.iterdir()) == []


def test_file_names_cannot_escape_the_folder(client, app):
    item = upload(client, PNG, "..\\..\\evil.png")
    [stored] = app.state.services.media.folder.iterdir()
    assert stored.name == f"{item['id']}.png"


def test_logo_picture(client):
    picture = upload(client)
    saved = client.patch("/api/settings", json={"logo_media": picture["id"]}).json()
    assert saved["logo_url"] == picture["url"]
    client.delete(f"/api/media/{picture['id']}")
    assert client.get("/api/settings").json()["logo_url"] is None


def test_other_devices_can_fetch_backgrounds_but_not_manage_them(app, client):
    item = upload(client)
    phone = open_client(app, "192.168.1.50", "http://192.168.1.10:8000")
    assert phone.get(item["url"]).content == PNG
    assert phone.get("/api/media").status_code == 403
    assert phone.delete(f"/api/media/{item['id']}").status_code == 403


# ---- logo and countdown


def log(client) -> list[str]:
    return [entry["event"] for entry in client.get("/api/log").json()]


def test_logo(client):
    song = add_song(client)
    command(client, "goto", song_id=song["id"])
    command(client, "black")
    state = command(client, "logo")
    assert (state["logo"], state["black"]) == (True, False)
    assert command(client, "logo")["logo"] is False
    command(client, "logo")
    assert command(client, "next")["logo"] is False  # a new slide is shown
    command(client, "logo")
    assert command(client, "goto", song_id=song["id"], slide_index=1)["logo"] is False
    assert log(client).count("logo") == 5  # including the one a chosen slide ends


def test_logo_with_nothing_live(client):
    assert command(client, "logo")["logo"] is True


def test_countdown(client):
    state = command(client, "countdown", seconds=300, label="Service starts in")
    assert state["countdown_label"] == "Service starts in"
    assert state["countdown_end"] > state["updated_at"][:19]
    assert command(client, "countdown", value=False)["countdown_end"] is None
    command(client, "countdown", seconds=60)
    assert command(client, "countdown")["countdown_end"] is None
    assert log(client) == ["countdown", "countdown"]


def test_choosing_a_song_ends_the_countdown(client):
    song = add_song(client)
    command(client, "countdown", seconds=60)
    state = command(client, "goto", song_id=song["id"])
    assert state["countdown_end"] is None


@pytest.mark.parametrize("seconds", [0, 100_000])
def test_silly_countdown_refused(client, seconds):
    response = client.post(
        "/api/live", json={"action": "countdown", "seconds": seconds}
    )
    assert response.status_code == 422


@pytest.mark.parametrize("what", ["logo", "countdown"])
def test_restart_restores_logo_and_countdown(data_dir, empty_dir, what):
    first = open_client(create_app(data_dir, empty_dir))
    before = command(first, what, seconds=600)
    with open_client(create_app(data_dir, empty_dir)) as second:
        after = second.get("/api/live").json()
    for key in ("logo", "countdown_end", "countdown_label"):
        assert after[key] == before[key]


def test_theme_change_reaches_the_screens(client):
    classic = themes(client)["Classic"]
    with client.websocket_connect("/ws") as socket:
        socket.send_json({"type": "ping"})
        socket.receive_json()
        client.put(
            f"/api/themes/{classic['id']}", json=body(classic, text_color="#ff0000")
        )
        state = socket.receive_json()
    assert state["theme"]["text_color"] == "#ff0000"


# ---- importing text files


def importing(client, *files: tuple[str, str]) -> dict:
    response = client.post(
        "/api/import", json={"files": [{"name": n, "text": t} for n, t in files]}
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_import_a_plain_file_uses_its_name(client):
    result = importing(
        client, ("Yesu ye_odo.txt", "﻿line one\nline two\n\nCHORUS:\nla la\n")
    )
    assert [a["title"] for a in result["added"]] == ["Yesu ye odo"]
    song = client.get(f"/api/songs/{result['added'][0]['id']}").json()
    assert [(s["label"], s["lines"]) for s in song["sections"]] == [
        ("Verse 1", ["line one", "line two"]),
        ("Chorus", ["la la"]),
    ]
    assert client.get("/api/search?q=line two").json()[0]["title"] == "Yesu ye odo"


def test_import_keeps_the_details_written_in_the_file(client):
    text = (
        "Title: My Hymn\nArtist: Ama\nCredit: Public domain\nOrder: C V1\n\n"
        "[Verse 1]\na\n\n[Chorus]\nb\n"
    )
    result = importing(client, ("x.txt", text))
    [song] = client.get("/api/songs").json()
    assert (song["title"], song["artist"], song["credit"]) == (
        "My Hymn",
        "Ama",
        "Public domain",
    )
    detail = client.get(f"/api/songs/{result['added'][0]['id']}").json()
    assert detail["text"] == text


def test_import_with_artist_but_no_title(client):
    result = importing(client, ("Grace.txt", "Artist: Kofi\n\nwords\n"))
    assert result["added"][0]["title"] == "Grace"
    assert client.get("/api/songs").json()[0]["artist"] == "Kofi"


def test_import_reports_what_it_skipped(client):
    importing(client, ("a.txt", "same words\n"))
    result = importing(
        client,
        ("a.txt", "same words\n"),
        ("empty.txt", "   \n"),
        ("b.txt", "other words\n"),
    )
    assert [a["title"] for a in result["added"]] == ["b"]
    assert [(s["name"], s["reason"]) for s in result["skipped"]] == [
        ("a.txt", "Already in your songs."),
        ("empty.txt", "The file has no lyrics."),
    ]


def test_library_list_has_author_and_copyright(client):
    importing(client, ("x.txt", "Title: T\nArtist: A\nCredit: C\n\nw\n"))
    [row] = client.get("/api/search?q=w").json() or client.get("/api/songs").json()
    assert (row["artist"], row["credit"]) == ("A", "C")
