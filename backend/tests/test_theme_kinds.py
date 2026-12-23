"""Themes are filed under Song, Scripture or Presentation, as in EasyWorship."""

from tests.test_bible_listen import client_with_bible  # noqa: F401,E402

DATA = {"font": "Noto Sans", "kind": "song"}


def make(client, name, kind):
    return client.post("/api/themes", json={"name": name, "data": {**DATA, "kind": kind}}).json()


def test_old_themes_are_song_themes_and_kinds_are_kept(client):
    assert {t["kind"] for t in client.get("/api/themes").json()} == {"song"}
    one = make(client, "Verse look", "scripture")
    assert one["kind"] == "scripture"
    assert client.get("/api/themes").json()[-1]["updated_at"]


def test_the_default_of_each_list_is_its_own(client):
    scripture, show = make(client, "Verse look", "scripture"), make(client, "Talk look", "presentation")
    song_default = next(t for t in client.get("/api/themes").json() if t["is_default"])["id"]
    assert client.post(f"/api/themes/{scripture['id']}/default").json()["is_scripture"] is True
    assert client.post(f"/api/themes/{show['id']}/default").json()["is_presentation"] is True
    after = {t["id"]: t for t in client.get("/api/themes").json()}
    assert after[song_default]["is_default"] is True  # the song default did not move
    assert after[scripture["id"]]["is_default"] is False


def test_a_new_presentation_uses_the_presentation_theme(client):
    show = make(client, "Talk look", "presentation")
    client.post(f"/api/themes/{show['id']}/default")
    made = client.post("/api/messages", json={"template_id": client.get("/api/message-templates").json()[0]["id"], "title": "Sunday"}).json()
    assert client.get(f"/api/songs/{made['id']}").json()["theme"]["id"] == show["id"]
    client.delete(f"/api/themes/{show['id']}")
    assert client.get("/api/settings").json().get("presentation_theme", "") == ""


def test_choosing_a_scripture_theme_files_it_under_scripture(client):
    plain = make(client, "Plain look", "song")
    got = client.post(f"/api/themes/{plain['id']}/scripture").json()
    assert got["kind"] == "scripture" and got["is_scripture"] is True


def test_a_theme_remembers_where_its_words_sit(client):
    box = {"x": 10, "y": 8, "w": 80, "h": 60}
    made = client.post("/api/themes", json={"name": "Verse box", "data": {**DATA, "kind": "scripture", "text_box": box}}).json()
    assert made["text_box"] == box
    assert client.get("/api/themes").json()[0]["text_box"] is None  # the usual place
    bad = client.post("/api/themes", json={"name": "Off", "data": {**DATA, "text_box": {"x": 10, "y": 8, "w": 2, "h": 60}}})
    assert bad.status_code == 422


def test_the_microphone_is_not_left_on_from_last_time(app, data_dir, empty_dir):
    from app.main import create_app

    app.state.services.settings.set("scripture_listen", True)
    again = create_app(data_dir, empty_dir)  # the app is opened again
    assert again.state.services.settings.get("scripture_listen") is False


def test_presentation_detail_carries_its_own_theme(client_with_bible):
    client = client_with_bible
    """The editor draws a Bible passage with the theme it was made with, not the default one."""
    made = client.post("/api/themes", json={"name": "Blue", "data": {**DATA, "kind": "scripture", "background_color": "#123456"}}).json()
    client.post(f"/api/themes/{made['id']}/default")
    client.post("/api/bible/present", json={"q": "John 3:16", "version": "kjv"})
    first = client.get("/api/messages").json()[0]
    detail = client.get(f"/api/messages/{first['id']}").json()
    assert detail["theme"]["background_color"] == "#123456"
