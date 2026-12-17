"""Screens read songs while the operator is changing them."""

import threading

from tests.conftest import add_song


def test_reading_while_live_typing(app, client):
    songs = app.state.services.songs
    setlists = app.state.services.setlists
    song_id, _ = songs.type_line("first")
    add_song(client)
    failures: list[BaseException] = []
    done = threading.Event()

    def write():
        try:
            for number in range(150):
                songs.type_line(f"line {number}", song_id)
        except BaseException as error:  # noqa: BLE001 - report it in the test
            failures.append(error)
        finally:
            done.set()

    def read():
        try:
            while not done.is_set():
                record = songs.get(song_id)
                assert record.song.sections[0].lines[0] == "first"
                setlists.all()
                app.state.services.search.search("line")
        except BaseException as error:  # noqa: BLE001
            failures.append(error)

    threads = [threading.Thread(target=t) for t in (write, read, read, read)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=60)
    assert failures == []
    assert len(songs.get(song_id).song.sections[0].lines) == 151
