import pytest


def test_defaults(client):
    settings = client.get("/api/settings").json()
    assert settings["lines_per_slide"] == 2
    assert settings["three_as_e"] is True
    assert settings["listen_engine"] == "auto"
    assert settings["church_name"] == ""
    assert settings["logo_url"] is None


@pytest.mark.parametrize(
    "change",
    [
        {"lines_per_slide": 0},
        {"lines_per_slide": 6},
        {"remote_pin": "12"},
        {"remote_pin": "abcd"},
        {"listen_engine": "magic"},
        {"logo_media": "no-such-picture"},
        {"background_color": "#ffffff"},  # now part of a theme
        {"unknown": 1},
    ],
)
def test_bad_values_refused(client, change):
    assert client.patch("/api/settings", json=change).status_code == 422


def test_chosen_microphone_is_remembered(client):
    assert client.get("/api/listen/engines").json()["mic"] == ""
    name = "Microphone Array (Intel)"
    client.patch("/api/settings", json={"listen_mic": name})
    assert client.get("/api/listen/engines").json()["mic"] == name


def test_qr_code(client, monkeypatch):
    monkeypatch.setattr("app.api.system.local_addresses", lambda: ["192.168.1.10"])
    assert client.get("/api/network").json()["remote_urls"] == [
        "http://192.168.1.10:80/remote"
    ]
    response = client.get("/api/qr.svg")
    assert response.headers["content-type"].startswith("image/svg+xml")
    assert response.text.startswith("<svg xmlns=")


def test_qr_code_without_a_network(client, monkeypatch):
    monkeypatch.setattr("app.api.system.local_addresses", lambda: [])
    assert client.get("/api/qr.svg").status_code == 404


def test_automatic_slide_settings(client):
    assert client.get("/api/settings").json()["follow_mode"] == "time"
    ok = {"follow_mode": "both", "follow_seconds": 4}
    assert client.patch("/api/settings", json=ok).status_code == 200
    assert client.get("/api/settings").json()["follow_seconds"] == 4
    for bad in ({"follow_mode": "fast"}, {"follow_seconds": 99}):
        assert client.patch("/api/settings", json=bad).status_code == 422


def test_five_lines_to_a_slide(client):
    assert client.patch("/api/settings", json={"lines_per_slide": 5}).status_code == 200
