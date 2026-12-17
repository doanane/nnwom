from tests.conftest import add_song, command


def test_state_on_request(client):
    with client.websocket_connect("/ws") as socket:
        socket.send_json({"type": "get_state"})
        settings, state = socket.receive_json(), socket.receive_json()
    assert settings["type"] == "settings"
    assert "remote_pin" not in settings
    assert state["type"] == "state"


def test_every_screen_hears_changes(client):
    song = add_song(client)
    with (
        client.websocket_connect("/ws") as display,
        client.websocket_connect("/ws") as stage,
    ):
        for socket in (display, stage):
            socket.send_json({"type": "ping"})
            assert socket.receive_json() == {"type": "pong"}
        command(client, "goto", song_id=song["id"], slide_index=2)
        for socket in (display, stage):
            state = socket.receive_json()
            assert state["slide_index"] == 2
            assert state["current"]["lines"][0] == "Hallelujah, Hallelujah"
        client.patch("/api/settings", json={"font_min": 40})
        assert display.receive_json()["font_min"] == 40


def test_bad_messages_are_ignored(client):
    with client.websocket_connect("/ws") as socket:
        for text in ("not json", "[1]", "5", "{}"):
            socket.send_text(text)
        socket.send_json({"type": "ping"})
        assert socket.receive_json() == {"type": "pong"}
