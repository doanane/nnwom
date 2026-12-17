import io
import socket
import urllib.error

import pytest

from app.server import open_sockets, running_copy_is_old


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


@pytest.mark.parametrize("address", ["127.0.0.1", "::1"])
def test_both_forms_of_localhost_answer(address):
    port = free_port()
    sockets = open_sockets("0.0.0.0", port)
    try:
        for listener in sockets:
            listener.listen()
        if address == "::1" and len(sockets) == 1:
            pytest.skip("IPv6 is switched off on this computer")
        socket.create_connection((address, port), timeout=1).close()
    finally:
        for listener in sockets:
            listener.close()


def test_a_second_copy_cannot_take_the_port():
    port = free_port()
    first = open_sockets("0.0.0.0", port)
    try:
        first[0].listen()
        with pytest.raises(OSError):
            open_sockets("0.0.0.0", port)
    finally:
        for listener in first:
            listener.close()


def test_the_running_version_is_reported(client):
    versions = client.get("/api/version").json()
    assert versions["running"] == versions["installed"]


def test_an_old_running_copy_is_noticed(client, monkeypatch):
    monkeypatch.setattr("app.api.system.code_version", lambda: "newer")
    versions = client.get("/api/version").json()
    assert versions["running"] != versions["installed"]


@pytest.mark.parametrize(("status", "old"), [(404, True), (403, False)])
def test_old_copy_check_at_start(monkeypatch, status, old):
    def answer(*_, **__):
        raise urllib.error.HTTPError("u", status, "x", {}, io.BytesIO())

    monkeypatch.setattr("urllib.request.urlopen", answer)
    assert running_copy_is_old(8000) is old
