"""Themes are filed under Song, Scripture or Presentation, as in EasyWorship."""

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
