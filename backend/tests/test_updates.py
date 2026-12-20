"""Finding out that a newer Nnwom exists."""

import json

from app.updates import UpdateChecker, newer, wanted_file

FILES = [
    "Nnwom-Setup-1.19.0.exe",
    "Nnwom-1.19.0-macos-arm64.dmg",
    "Nnwom-1.19.0-macos-x64.dmg",
    "Nnwom-1.19.0-linux-x64.tar.gz",
]


def release(tag="v1.19.0", body="New things"):
    return json.dumps({
        "tag_name": tag, "body": body, "html_url": "https://example.test/r",
        "assets": [{"name": n, "browser_download_url": f"https://example.test/{n}"} for n in FILES],
    }).encode()


def test_versions_compare_by_number_not_text():
    assert newer("1.18.10", "1.18.9")
    assert newer("v1.19.0", "1.18.1")
    assert not newer("1.18.1", "1.18.1")
    assert not newer("1.17.0", "1.18.1")
    assert not newer("nightly", "1.18.1")


def test_the_file_for_this_computer():
    assert wanted_file(FILES, "win32") == "Nnwom-Setup-1.19.0.exe"
    assert wanted_file(FILES, "darwin", "arm64") == "Nnwom-1.19.0-macos-arm64.dmg"
    assert wanted_file(FILES, "darwin", "x86_64") == "Nnwom-1.19.0-macos-x64.dmg"
    assert wanted_file(FILES, "linux") == "Nnwom-1.19.0-linux-x64.tar.gz"
    assert wanted_file([], "win32") is None


def test_a_newer_release_is_reported_and_kept():
    asked = []
    checker = UpdateChecker(lambda url: asked.append(url) or release(), "1.18.1")
    answer = checker.check()
    assert answer["newer"] and answer["latest"] == "1.19.0" and answer["notes"] == "New things"
    checker.check()
    assert len(asked) == 1  # kept, not asked again
    checker.check(fresh=True)
    assert len(asked) == 2


def test_no_internet_is_not_an_update_and_not_a_crash():
    def broken(url):
        raise OSError("offline")

    answer = UpdateChecker(broken, "1.18.1").check()
    assert not answer["newer"] and "offline" in answer["error"]


def _with_release(app, client):
    app.state.services.updates = UpdateChecker(lambda url: release(), "1.18.1")
    return client


def test_the_box_shows_once_until_skipped_or_postponed(app, client):
    _with_release(app, client)
    assert client.get("/api/update").json()["show"] is True
    client.post("/api/update/later")
    offer = client.get("/api/update").json()
    assert offer["newer"] and not offer["show"]  # asked again tomorrow
    assert client.get("/api/update?asked=true").json()["show"]  # unless the church asks
    app.state.services.settings.set("update_remind", 0)
    client.post("/api/update/skip")
    assert not client.get("/api/update").json()["show"]
    assert client.get("/api/update?asked=true").json()["show"]


def test_no_update_checks_when_turned_off(app, client):
    _with_release(app, client)
    client.patch("/api/settings", json={"check_updates": False})
    assert not client.get("/api/update").json()["show"]


def test_tests_never_reach_github(client):
    offer = client.get("/api/update").json()
    assert not offer["newer"] and not offer["show"]
