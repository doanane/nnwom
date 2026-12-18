"""The desktop app: its window, when it ends, and keeping a copy before updates."""

import json
import threading
import time
import urllib.request
from pathlib import Path

import pytest

from app.core.db import _MIGRATIONS, Database
from app.desktop import launcher
from app.desktop.window import window_command
from app.presentation.hub import Hub
from tests.conftest import open_client


@pytest.fixture(autouse=True)
def no_real_windows_are_closed(monkeypatch):
    monkeypatch.setattr(launcher, "close_windows", lambda profile: None)


def test_closing_the_app_closes_only_the_windows_of_its_own_profile():
    from pathlib import Path

    from app.desktop.window import close_windows_command

    script = close_windows_command(Path(r"C:\Users\a b\Nnwom's\window"))[-1]
    assert "--user-data-dir=C:\\Users\\a b\\Nnwom''s\\window" in script
    assert "Stop-Process" in script


def test_the_window_has_no_browser_around_it():
    parts = window_command(
        Path("msedge.exe"), "http://localhost:8000/operator", Path("p")
    )
    assert "--app=http://localhost:8000/operator" in parts
    assert "--user-data-dir=p" in parts
    assert "--disable-background-mode" in parts


@pytest.mark.parametrize(
    "closed, seconds",
    [(True, launcher.AFTER_WINDOW_CLOSED), (False, launcher.WINDOW_STILL_OPEN)],
)
def test_it_ends_a_while_after_the_last_screen(closed, seconds):
    rule = launcher.QuitRule()
    answers = [rule.should_quit(0, closed) for _ in range(seconds)]
    assert answers == [False] * (seconds - 1) + [True]


def test_a_screen_coming_back_starts_the_count_again():
    rule = launcher.QuitRule()
    for _ in range(launcher.AFTER_WINDOW_CLOSED - 1):
        rule.should_quit(0, True)
    assert rule.should_quit(1, True) is False
    assert rule.should_quit(0, True) is False


def test_only_screens_on_the_laptop_are_counted():
    hub = Hub()
    laptop, phone = hub.connect(local=True), hub.connect()
    assert hub.local_screens == 1
    hub.disconnect(laptop)
    hub.disconnect(phone)
    assert hub.local_screens == 0


def test_the_projector_on_the_laptop_counts_but_a_phone_does_not(app):
    hub = app.state.services.hub

    def screens_with(client, url: str) -> int:
        with client.websocket_connect(url) as socket:
            socket.send_json({"type": "ping"})
            socket.receive_json()
            return hub.local_screens

    with open_client(app) as laptop:
        assert screens_with(laptop, "ws://localhost/ws") == 1
        phone = open_client(app, "192.168.1.9", "http://192.168.1.5")
        assert screens_with(phone, "ws://192.168.1.5/ws") == 0


class ClosedWindow:
    def poll(self):
        return 0


def test_the_app_starts_opens_a_window_and_ends(tmp_path, monkeypatch):
    monkeypatch.setattr(launcher, "AFTER_WINDOW_CLOSED", 3)
    opened, versions, second = [], [], []

    def window(url, profile):
        opened.append(url)
        if len(opened) == 1:
            threading.Thread(target=visit, args=(url,)).start()
        return ClosedWindow()

    def visit(url):
        # Only the app window knows the name "nnwom"; Python uses the plain address.
        version = url.replace("//nnwom", "//localhost").replace("/operator", "/api/version")
        with urllib.request.urlopen(version, timeout=5) as response:
            versions.append(json.load(response))
        # Starting Nnwom again only opens another window onto this copy.
        second.append(launcher.run(home=tmp_path, window=window, claim=lambda: False))

    started = time.monotonic()
    result = launcher.run(
        data_dir=tmp_path / "data", home=tmp_path, window=window, claim=lambda: True
    )
    assert result == 0 and time.monotonic() - started < 30
    assert opened[0] == opened[1] and second == [0]
    assert versions[0]["running"] == versions[0]["installed"]
    assert not (tmp_path / "port.txt").exists()
    assert (tmp_path / "data" / "nnwom.db").is_file()


def test_a_copy_is_kept_before_the_database_is_updated(tmp_path, monkeypatch):
    monkeypatch.setattr("app.core.db._MIGRATIONS", _MIGRATIONS[:3])
    old = Database(tmp_path / "nnwom.db")
    old.insert("setlists", name="Kept", service_date="2026-11-29")
    old.close()
    assert not (tmp_path / "backups").exists()  # nothing to keep when new
    monkeypatch.setattr("app.core.db._MIGRATIONS", _MIGRATIONS)
    Database(tmp_path / "nnwom.db").close()
    Database(tmp_path / "nnwom.db").close()  # up to date: no second copy
    copies = list((tmp_path / "backups").glob("before-update-from-3-*.db"))
    assert len(copies) == 1
    monkeypatch.setattr("app.core.db._MIGRATIONS", _MIGRATIONS[:3])
    kept = Database(copies[0])
    assert kept.query_one("SELECT name FROM setlists")["name"] == "Kept"


def test_a_double_clicked_schedule_file_is_handed_to_the_screen():
    url = launcher._address(8000, r"C:\Church\Sunday & Co.nnwom")
    assert url.startswith("http://localhost:8000/operator?open=")
    assert "%26" in url and "&" not in url.split("open=")[1]
    assert launcher._address(8000, None) == "http://localhost:8000/operator"


def test_closing_the_main_window_ends_the_app_even_if_the_projector_window_is_open():
    rule = launcher.QuitRule()
    answers = [rule.should_quit(1, False, operators=0) for _ in range(launcher.ONLY_PROJECTOR_LEFT)]
    assert answers == [False] * (launcher.ONLY_PROJECTOR_LEFT - 1) + [True]


def test_the_main_window_coming_back_keeps_the_app_open():
    rule = launcher.QuitRule()
    for _ in range(launcher.ONLY_PROJECTOR_LEFT - 1):
        rule.should_quit(1, False, operators=0)
    assert rule.should_quit(2, False, operators=1) is False
    assert rule.should_quit(1, False, operators=0) is False


def test_the_hub_counts_main_windows_apart_from_projector_windows():
    from app.presentation.hub import Hub

    hub = Hub()
    main = hub.connect(local=True, operator=True)
    projector = hub.connect(local=True)
    phone = hub.connect(operator=True)  # a phone cannot claim to be the main window
    assert (hub.local_screens, hub.operator_screens) == (2, 1)
    hub.disconnect(main)
    assert hub.operator_screens == 0 and hub.local_screens == 1
    hub.disconnect(projector), hub.disconnect(phone)


def test_a_main_window_that_says_it_is_closing_counts_as_gone_until_one_connects(app):
    services = app.state.services
    with open_client(app) as client:
        assert client.post("/api/system/leaving").status_code == 204
        assert services.operator_leaving.is_set()
        with client.websocket_connect("/ws?role=operator"):  # a reload comes back
            assert not services.operator_leaving.is_set()


def test_each_system_keeps_the_church_files_in_its_own_place(tmp_path):
    from app.paths import user_home

    assert user_home("win32", {"LOCALAPPDATA": str(tmp_path)}) == tmp_path / "Nnwom"
    assert user_home("darwin", {}).parts[-3:] == ("Library", "Application Support", "Nnwom")
    assert user_home("linux", {"XDG_DATA_HOME": str(tmp_path)}) == tmp_path / "Nnwom"
    assert user_home("linux", {}).parts[-3:] == (".local", "share", "Nnwom")


def test_a_chromium_browser_is_found_on_linux(monkeypatch, tmp_path):
    from app.desktop import window

    monkeypatch.setattr(
        window.shutil, "which", lambda name: "/usr/bin/chromium" if name == "chromium" else None
    )
    assert window.find_browser("linux") == Path("/usr/bin/chromium")
    monkeypatch.setattr(window.shutil, "which", lambda name: None)
    assert window.find_browser("linux") is None
