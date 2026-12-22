"""Saving a schedule to a file in the data folder, and opening it again."""

import threading
import time

from tests.conftest import TWI_SONG, add_song

DAY = "2026-12-06"


def make_schedule(client, songs):
    made = client.post(
        "/api/setlists", json={"name": "Sunday service", "service_date": DAY}
    ).json()
    for song in songs:
        client.post(f"/api/setlists/{made['id']}/items", json={"song_id": song["id"]})
    return made


def test_saving_writes_a_file_in_the_data_folder(client, data_dir):
    made = make_schedule(client, [add_song(client)])
    saved = client.post(f"/api/setlists/{made['id']}/save").json()
    assert saved["file"] == f"Sunday service - {DAY}.nnwom"
    assert saved["items"] == 1
    assert (data_dir / "schedules" / saved["file"]).is_file()
    assert saved["path"].endswith(saved["file"])


def test_saved_schedules_are_listed_newest_first(client):
    first = make_schedule(client, [add_song(client)])
    client.post(f"/api/setlists/{first['id']}/save")
    other = client.post(
        "/api/setlists", json={"name": "Midweek", "service_date": "2026-12-09"}
    ).json()
    time.sleep(0.05)
    client.post(f"/api/setlists/{other['id']}/save")
    files = client.get("/api/schedule-files").json()
    assert [f["name"] for f in files] == ["Midweek", "Sunday service"]
    assert files[1]["items"] == 1


def test_saving_again_replaces_the_file(client):
    made = make_schedule(client, [add_song(client)])
    client.post(f"/api/setlists/{made['id']}/save")
    client.post(
        f"/api/setlists/{made['id']}/items",
        json={"song_id": add_song(client, TWI_SONG.replace("Yɛda", "Mada"))["id"]},
    )
    client.post(f"/api/setlists/{made['id']}/save")
    files = client.get("/api/schedule-files").json()
    assert len(files) == 1 and files[0]["items"] == 2


def test_a_deleted_schedule_comes_back_from_its_file(client):
    song = add_song(client)
    made = make_schedule(client, [song])
    name = client.post(f"/api/setlists/{made['id']}/save").json()["file"]
    client.delete(f"/api/setlists/{made['id']}")
    opened = client.post("/api/schedule-files/open", json={"file": name}).json()
    assert opened["skipped"] == []
    assert opened["setlist"]["name"] == "Sunday service"
    assert [i["song_id"] for i in opened["setlist"]["items"]] == [song["id"]]


def test_a_song_that_was_deleted_is_found_again_by_its_title(client):
    song = add_song(client)
    made = make_schedule(client, [song])
    name = client.post(f"/api/setlists/{made['id']}/save").json()["file"]
    client.delete(f"/api/songs/{song['id']}")
    again = add_song(client)  # the same song, with a new id
    opened = client.post("/api/schedule-files/open", json={"file": name}).json()
    assert [i["song_id"] for i in opened["setlist"]["items"]] == [again["id"]]


def test_missing_songs_are_listed_not_dropped_silently(client):
    song = add_song(client)
    made = make_schedule(client, [song])
    name = client.post(f"/api/setlists/{made['id']}/save").json()["file"]
    client.delete(f"/api/songs/{song['id']}")
    opened = client.post("/api/schedule-files/open", json={"file": name}).json()
    assert opened["skipped"] == ["Yɛda wo ase"]
    assert opened["setlist"]["items"] == []


def test_only_files_in_the_schedule_folder_can_be_opened(client, data_dir):
    (data_dir / "secret.json").write_text("{}", "utf-8")
    for name in ("../secret.json", "..\\secret.json", "nothing.json", "x"):
        response = client.post("/api/schedule-files/open", json={"file": name})
        assert response.status_code == 422


def test_a_file_that_is_not_a_schedule_is_ignored(client, data_dir):
    folder = data_dir / "schedules"
    folder.mkdir(parents=True)
    (folder / "notes.json").write_text('{"hello": 1}', "utf-8")
    (folder / "broken.json").write_text("not json", "utf-8")
    assert client.get("/api/schedule-files").json() == []


def test_quit_ends_the_app(client, app):
    assert not app.state.services.quit_requested.is_set()
    assert client.post("/api/system/quit").json() == {"ok": True}
    assert app.state.services.quit_requested.is_set()


def test_the_launcher_stops_when_asked_to_quit(tmp_path):
    from app.desktop import launcher

    class Window:
        terminated = False

        def poll(self):
            return None  # still open

        def terminate(self):
            Window.terminated = True

    def open_window(url, profile):
        threading.Timer(1.5, lambda: _quit(url)).start()
        return Window()

    def _quit(url):
        import urllib.request

        url = url.replace("//nnwom", "//localhost")  # only the app window knows "nnwom"
        request = urllib.request.Request(
            url.replace("/operator", "/api/system/quit"),
            method="POST",
            headers={"Origin": url.split("/operator")[0]},
        )
        urllib.request.urlopen(request, timeout=5)

    started = time.monotonic()
    result = launcher.run(
        data_dir=tmp_path / "data",
        home=tmp_path,
        window=open_window,
        claim=lambda: True,
    )
    assert result == 0 and Window.terminated
    assert time.monotonic() - started < 20


def test_a_schedule_is_a_nnwom_file_that_can_be_exported_and_imported(client, tmp_path):
    song = add_song(client, TWI_SONG)
    made = client.post("/api/setlists", json={"name": "Easter", "service_date": DAY}).json()
    client.post(f"/api/setlists/{made['id']}/items", json={"song_id": song["id"]})
    data = client.get(f"/api/setlists/{made['id']}/export").json()
    assert data["name"] == "Easter" and len(data["items"]) == 1
    copy = client.post("/api/schedule-files/import", json={"data": data}).json()
    assert copy["setlist"]["id"] != made["id"] and len(copy["setlist"]["items"]) == 1
    assert client.post("/api/schedule-files/import", json={"data": {"hello": 1}}).status_code == 422
    # a file anywhere on the laptop, as when it is double-clicked
    file = tmp_path / "Easter.nnwom"
    file.write_text(__import__("json").dumps(data), "utf-8")
    opened = client.post("/api/schedule-files/open-path", json={"path": str(file)})
    assert opened.status_code == 200 and len(opened.json()["setlist"]["items"]) == 1
    (tmp_path / "notes.txt").write_text("x", "utf-8")
    assert client.post("/api/schedule-files/open-path", json={"path": str(tmp_path / "notes.txt")}).status_code == 422
    assert client.post("/api/schedule-files/open-path", json={"path": str(tmp_path / "missing.nnwom")}).status_code == 422


def test_automatic_saving_follows_the_setting(client, data_dir):
    made = make_schedule(client, [add_song(client)])
    url = f"/api/setlists/{made['id']}/save?auto=true"
    folder = data_dir / "schedules"

    assert client.get("/api/settings").json()["auto_save_schedule"] is True
    assert client.post(url).json()["saved"] is True
    assert len(list(folder.glob("*.nnwom"))) == 1

    for file in folder.glob("*.nnwom"):
        file.unlink()
    assert client.patch("/api/settings", json={"auto_save_schedule": False}).status_code == 200
    assert client.post(url).json() == {"saved": False}
    assert not list(folder.glob("*.nnwom"))  # off means nothing is written by itself

    # Pressing Save is the operator's own choice, so it still works.
    assert client.post(f"/api/setlists/{made['id']}/save").json()["saved"] is True
    assert len(list(folder.glob("*.nnwom"))) == 1


def test_a_schedule_can_be_used_again_today(client):
    songs = [add_song(client), add_song(client, "Title: Second\n\n[Verse 1]\nOne\nTwo")]
    old = make_schedule(client, songs)
    items = client.get(f"/api/setlists/{old['id']}").json()["items"]
    client.patch(f"/api/setlist-items/{items[0]['id']}", json={"note": "Slow start", "sung": True})
    copy = client.post(f"/api/setlists/{old['id']}/copy").json()
    assert copy["id"] != old["id"] and copy["name"] == "Sunday service"
    assert copy["service_date"] != DAY
    assert [i["song_id"] for i in copy["items"]] == [i["song_id"] for i in items]
    assert copy["items"][0]["note"] == "Slow start"
    assert not any(i["sung"] for i in copy["items"])
    # The old one is left as it was.
    assert client.get(f"/api/setlists/{old['id']}").json()["items"][0]["sung"]
