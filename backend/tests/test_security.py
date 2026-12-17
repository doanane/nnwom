import pytest
from fastapi import HTTPException

from app.core.security import PinGuard
from tests.conftest import add_song, command, open_client


@pytest.fixture
def phone(app, client):
    """A phone on the church Wi-Fi."""
    return open_client(app, "192.168.1.50", "http://192.168.1.10:8000")


def set_pin(client, pin="4821"):
    assert client.patch("/api/settings", json={"remote_pin": pin}).status_code == 200


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/operator"),
        ("get", "/api/songs"),
        ("get", "/api/settings"),
        ("post", "/api/songs"),
        ("post", "/api/live"),
        ("post", "/api/live/type"),
        ("delete", "/api/songs/x"),
        ("patch", "/api/settings"),
        ("put", "/api/media"),
        ("get", "/api/themes"),
        ("post", "/api/import"),
        ("get", "/api/network"),
    ],
)
def test_other_devices_cannot_use_operator_functions(phone, method, path):
    assert getattr(phone, method)(path).status_code == 403


def test_other_devices_are_sent_to_the_remote(phone):
    response = phone.get("/", follow_redirects=False)
    assert response.headers["location"] == "/remote"


def test_laptop_using_its_own_network_address(app, client):
    own = open_client(app, "192.168.1.10", "http://192.168.1.10:8000")
    assert own.get("/api/songs").status_code == 200


def test_foreign_host_name_is_refused(app, client):
    rebound = open_client(app, "127.0.0.1", "http://evil.example")
    assert rebound.get("/api/songs").status_code == 403


def test_other_web_sites_cannot_send_commands(client):
    response = client.post(
        "/api/live", json={"action": "next"}, headers={"Origin": "http://evil.example"}
    )
    assert response.status_code == 403
    response = client.post(
        "/api/live", json={"action": "next"}, headers={"Origin": "http://localhost"}
    )
    assert response.status_code == 200


def test_remote_needs_the_pin(client, phone):
    set_pin(client)
    song = add_song(client)
    command(client, "goto", song_id=song["id"])
    body = {"action": "next"}
    assert phone.post("/api/remote/command", json=body).status_code == 401
    wrong = phone.post("/api/remote/command", json=body, headers={"X-Pin": "0000"})
    assert wrong.status_code == 401
    assert client.get("/api/live").json()["slide_index"] == 0
    right = {"X-Pin": "4821"}
    assert phone.post("/api/remote/check", headers=right).json() == {"ok": True}
    state = phone.post("/api/remote/command", json=body, headers=right).json()
    assert (state["slide_index"], state["source"]) == (1, "remote")
    black = phone.post(
        "/api/remote/command", json={"action": "black"}, headers=right
    ).json()
    assert black["black"] is True
    assert client.get("/api/log").json()[-1]["source"] == "remote"


def test_remote_cannot_do_anything_else(client, phone):
    set_pin(client)
    response = phone.post(
        "/api/remote/command", json={"action": "goto"}, headers={"X-Pin": "4821"}
    )
    assert response.status_code == 422


def test_guessing_is_locked_out(client, phone):
    set_pin(client)
    codes = [
        phone.post("/api/remote/check", headers={"X-Pin": f"{n:04d}"}).status_code
        for n in range(6)
    ]
    assert codes == [401, 401, 401, 401, 401, 429]
    locked = phone.post("/api/remote/check", headers={"X-Pin": "4821"})
    assert locked.status_code == 429


def test_lock_ends():
    now = [0.0]
    guard = PinGuard(clock=lambda: now[0])
    for _ in range(5):
        with pytest.raises(HTTPException):
            guard.check("phone", "0000", "1234")
    now[0] = 61
    guard.check("phone", "1234", "1234")


def test_a_pin_is_created_on_first_run(client):
    pin = client.get("/api/settings").json()["remote_pin"]
    assert len(pin) == 4 and pin.isdigit()
