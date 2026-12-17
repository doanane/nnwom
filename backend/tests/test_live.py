import pytest

from app.main import create_app
from tests.conftest import add_song, command, open_client


@pytest.fixture
def song(client):
    # Slides: 0 V1a, 1 V1b, 2 Chorus, 3 V2, 4 Chorus
    return add_song(client)


def log(client) -> list[tuple[str, str]]:
    return [(e["event"], e["source"]) for e in client.get("/api/log").json()]


def live(client, song, index=0):
    return command(client, "goto", song_id=song["id"], slide_index=index)


def test_starts_empty(client):
    state = client.get("/api/live").json()
    assert state["song_id"] is None
    assert state["current"] is None
    assert state["mode"] == "idle"


def test_go_live_and_step(client, song):
    state = live(client, song)
    assert state["current"]["lines"] == ["Yɛda wo ase, Awurade", "Wo yɛ ɔsɔro Nyame"]
    assert state["next"]["lines"] == ["Na wo din so", "Daa daa"]
    assert (state["slide_count"], state["mode"]) == (5, "song")
    assert command(client, "next")["slide_index"] == 1
    assert command(client, "prev")["slide_index"] == 0
    assert command(client, "prev")["slide_index"] == 0  # stays at the start
    assert log(client) == [
        ("went_live", "operator"),
        ("slide_change", "operator"),
        ("slide_change", "operator"),
    ]


def test_index_is_clamped(client, song):
    state = live(client, song, 99)
    assert state["slide_index"] == 4
    assert state["next"] is None
    assert command(client, "next")["slide_index"] == 4


def test_unknown_song(client, song):
    live(client, song)
    response = client.post("/api/live", json={"action": "goto", "song_id": "nope"})
    assert response.status_code == 404
    assert client.get("/api/live").json()["song_id"] == song["id"]
    assert command(client, "next")["slide_index"] == 1


def test_black_and_clear(client, song):
    live(client, song)
    assert command(client, "black")["black"] is True
    assert command(client, "black")["black"] is False
    state = command(client, "clear", value=True)
    assert (state["clear"], state["black"]) == (True, False)
    assert command(client, "next")["clear"] is False  # a new slide is shown
    command(client, "black")
    assert command(client, "next")["black"] is False
    assert [e for e, _ in log(client)] == [
        "went_live",
        "black",
        "black",
        "clear",
        "slide_change",
        "black",
        "slide_change",
    ]


def test_choosing_the_same_slide_removes_black(client, song):
    live(client, song)
    command(client, "black")
    assert live(client, song)["black"] is False


def test_jump_to_section_by_number(client, song):
    live(client, song)
    assert command(client, "section", section=3)["slide_index"] == 3  # Verse 2
    assert command(client, "section", section=1)["slide_index"] == 0
    assert command(client, "section", section=9)["slide_index"] == 0  # no such one


def test_jump_to_section_restarts_it(client, song):
    live(client, song, 1)
    assert command(client, "section", section=1)["slide_index"] == 0


def test_chorus_goes_to_the_next_appearance(client, song):
    live(client, song)
    assert command(client, "chorus")["slide_index"] == 2
    assert command(client, "next")["slide_index"] == 3
    assert command(client, "chorus")["slide_index"] == 4
    live(client, song, 3)
    command(client, "section", section=1)
    assert command(client, "chorus")["slide_index"] == 2


def test_lines_per_slide_keeps_the_same_line(client, song):
    live(client, song, 3)
    client.patch("/api/settings", json={"lines_per_slide": 1})
    state = client.get("/api/live").json()
    assert state["current"]["lines"] == ["Mawu ƒe ŋkɔ"]


def test_editing_the_live_song(client, song):
    live(client, song, 3)
    command(client, "black")
    text = song["text"].replace("Order: V1 C V2 C", "Order: V2")
    client.put(f"/api/songs/{song['id']}", json={"text": text})
    state = client.get("/api/live").json()
    assert state["current"]["lines"] == ["Mawu ƒe ŋkɔ", "Ɖe ʋɔ ɣe"]
    assert state["black"] is True


def test_deleting_the_live_song_empties_the_screens(client, song):
    live(client, song, 2)
    client.delete(f"/api/songs/{song['id']}")
    state = client.get("/api/live").json()
    assert (state["song_id"], state["current"], state["mode"]) == (None, None, "idle")


def test_log_survives_song_deletion(client, song):
    live(client, song)
    client.delete(f"/api/songs/{song['id']}")
    entries = client.get("/api/log").json()
    assert entries[0]["event"] == "went_live"
    assert entries[0]["title"] is None


def test_log_other_day_is_empty(client, song):
    live(client, song)
    assert client.get("/api/log?day=2001-01-01").json() == []


# ---- live type mode


def type_line(client, line, draft_id=None, new_section=False) -> dict:
    response = client.post(
        "/api/live/type",
        json={"line": line, "draft_id": draft_id, "new_section": new_section},
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_live_type_shows_each_line_and_saves_a_draft(client):
    first = type_line(client, "Awurade kasa")
    draft = first["draft_id"]
    assert first["state"]["current"]["lines"] == ["Awurade kasa"]
    assert first["state"]["mode"] == "live_type"
    assert first["song"]["status"] == "draft"
    assert first["song"]["title"].startswith("Untitled, 20")
    second = type_line(client, "w'akoa retie", draft)
    assert second["state"]["current"]["lines"] == ["Awurade kasa", "w'akoa retie"]
    third = type_line(client, "Amen", draft)
    assert third["state"]["current"]["lines"] == ["Amen"]
    assert third["draft_id"] == draft
    assert len(client.get("/api/songs").json()) == 1
    assert client.get("/api/search?q=akoa retie").json()[0]["song_id"] == draft


def test_live_type_new_sections(client):
    draft = type_line(client, "one")["draft_id"]
    type_line(client, "two", draft, new_section=True)
    state = type_line(client, "[Chorus]", draft)["state"]
    assert state["current"]["lines"] == ["two"]  # a header changes nothing on screen
    result = type_line(client, "three", draft)
    assert result["state"]["current"]["section_label"] == "Chorus"
    labels = [s["label"] for s in result["song"]["sections"]]
    assert labels == ["Verse 1", "Verse 2", "Chorus"]


def test_live_type_after_approval_starts_a_new_draft(client):
    first = type_line(client, "one")
    client.put(
        f"/api/songs/{first['draft_id']}",
        json={"text": first["song"]["text"], "status": "approved"},
    )
    assert type_line(client, "two", first["draft_id"])["draft_id"] != first["draft_id"]


def test_live_type_empty_line(client):
    response = client.post("/api/live/type", json={"line": "   "})
    assert response.status_code == 422
    assert client.get("/api/songs").json() == []


# ---- recovery


@pytest.mark.parametrize("shut_down_cleanly", [True, False])
def test_restart_restores_the_same_slide(data_dir, empty_dir, shut_down_cleanly):
    first_app = create_app(data_dir, empty_dir)
    first = open_client(first_app)
    song = add_song(first)
    live(first, song, 3)
    command(first, "black")
    if shut_down_cleanly:
        first_app.state.services.db.close()
    # Otherwise the first app is simply abandoned, as in a crash.
    with open_client(create_app(data_dir, empty_dir)) as second:
        state = second.get("/api/live").json()
    assert (state["song_id"], state["slide_index"]) == (song["id"], 3)
    assert state["black"] is True
    assert state["current"]["lines"] == ["Mawu ƒe ŋkɔ", "Ɖe ʋɔ ɣe"]
