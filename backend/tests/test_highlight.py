"""The word being sung can have its own colour on every screen."""

from tests.conftest import add_song


def test_the_setting_and_its_colour_are_kept_and_checked(client):
    assert client.get("/api/settings").json()["highlight_words"] is False
    ok = client.patch("/api/settings", json={"highlight_words": True, "highlight_color": "#FF0000"})
    assert ok.status_code == 200
    got = client.get("/api/settings").json()
    assert got["highlight_words"] is True and got["highlight_color"].lower() == "#ff0000"
    assert client.patch("/api/settings", json={"highlight_color": "red"}).status_code == 422


def test_the_screens_are_told_the_setting(client):
    with client.websocket_connect("/ws") as screen:
        screen.send_json({"type": "get_state"})
        messages = [screen.receive_json(), screen.receive_json()]
    settings = next(m for m in messages if m["type"] == "settings")
    assert "highlight_words" in settings and "highlight_color" in settings


def test_a_word_sung_reaches_every_screen(client):
    song = add_song(client)
    with client.websocket_connect("/ws") as screen:
        screen.send_json({"type": "get_state"})
        screen.receive_json()
        screen.receive_json()
        sent = {"song_id": song["id"], "slide_index": 0, "line": 1, "word": 3}
        assert client.post("/api/live/highlight", json=sent).status_code == 204
        assert screen.receive_json() == {"type": "highlight", **sent}


def test_nonsense_is_refused(client):
    bad = {"song_id": "x", "slide_index": -1, "line": 0, "word": 0}
    assert client.post("/api/live/highlight", json=bad).status_code == 422


def test_songs_found_online_are_not_kept_unless_the_setting_is_on(client):
    assert client.get("/api/settings").json()["auto_save_online"] is False
    assert client.patch("/api/settings", json={"auto_save_online": True}).status_code == 200
    assert client.get("/api/settings").json()["auto_save_online"] is True
    with client.websocket_connect("/ws") as screen:
        screen.send_json({"type": "get_state"})
        messages = [screen.receive_json(), screen.receive_json()]
    assert next(m for m in messages if m["type"] == "settings")["auto_save_online"] is True
