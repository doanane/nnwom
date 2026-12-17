from app.main import create_app
from tests.conftest import TWI_SONG, add_song, open_client


def test_create_and_read_back_exactly(client):
    song = add_song(client)
    assert song["title"] == "Yɛda wo ase"
    assert song["languages"] == ["twi", "english"]
    assert song["status"] == "approved"
    assert song["text"] == TWI_SONG
    assert client.get(f"/api/songs/{song['id']}").json() == song
    assert [s["section_label"] for s in song["slides"]] == [
        "Verse 1",
        "Verse 1",
        "Chorus",
        "Verse 2",
        "Chorus",
    ]


def test_every_line_is_stored_on_its_own(app, client):
    add_song(client)
    rows = app.state.services.db.query("SELECT id, text, text_normalized FROM lines")
    assert len({row["id"] for row in rows}) == 8
    stored = {row["text"]: row["text_normalized"] for row in rows}
    assert stored["Wo yɛ ɔsɔro Nyame"] == "wo ye osoro nyame"


def test_update(client):
    song = add_song(client, status="draft")
    text = "Title: New name\n\n[Chorus]\nAyeyi\n"
    response = client.put(
        f"/api/songs/{song['id']}", json={"text": text, "status": "approved"}
    )
    assert response.json()["text"] == text
    assert response.json()["status"] == "approved"
    assert len(client.get("/api/songs").json()) == 1


def test_delete(client):
    song = add_song(client)
    assert client.delete(f"/api/songs/{song['id']}").status_code == 204
    assert client.get(f"/api/songs/{song['id']}").status_code == 404
    assert client.delete(f"/api/songs/{song['id']}").status_code == 404
    assert client.get("/api/songs").json() == []
    assert client.get("/api/search?q=yeda").json() == []


def test_missing_title_gives_a_clear_message(client):
    response = client.post("/api/songs", json={"text": "just words"})
    assert response.status_code == 422
    assert "Title" in response.json()["detail"]


def test_unknown_order_codes_are_reported(client):
    song = add_song(client, "Title: X\nOrder: V1 Z9\n\n[Verse 1]\na\n")
    assert song["unknown_order"] == ["Z9"]


def test_sections_left_out_of_the_order_stay_reachable(client):
    song = add_song(client, "Title: X\nOrder: C\n\n[Verse 1]\na\n\n[Chorus]\nb\n")
    assert [(s["section_label"], s["in_order"]) for s in song["slides"]] == [
        ("Chorus", True),
        ("Verse 1", False),
    ]


def test_list_and_filter_by_status(client):
    add_song(client)
    add_song(client, "Title: Draft one\n\nline\n", status="draft")
    assert len(client.get("/api/songs").json()) == 2
    drafts = client.get("/api/songs?status=draft").json()
    assert [(d["title"], d["first_line"]) for d in drafts] == [("Draft one", "line")]


def test_seed_hymns(seeded):
    assert [s["title"] for s in seeded.get("/api/songs").json()] == [
        "Amazing Grace",
        "Blessed Assurance",
        "What a Friend We Have in Jesus",
    ]


def test_seed_files_import_once_and_stay_deleted(data_dir, hymn_dir):
    with open_client(create_app(data_dir, hymn_dir)) as first:
        song_id = first.get("/api/songs").json()[0]["id"]
        first.delete(f"/api/songs/{song_id}")
    with open_client(create_app(data_dir, hymn_dir)) as second:
        assert len(second.get("/api/songs").json()) == 2


def test_new_and_broken_seed_files(data_dir, empty_dir):
    (empty_dir / "bad.txt").write_text("no title here", encoding="utf-8")
    (empty_dir / "ansi.txt").write_bytes(b"Title: X\n\ncaf\xe9\n")
    app = create_app(data_dir, empty_dir)
    messages = " | ".join(app.state.services.messages)
    assert "bad.txt" in messages and "UTF-8" in messages
    app.state.services.db.close()
    # Notepad adds a byte-order mark; a fixed file is picked up next start.
    (empty_dir / "bad.txt").write_text("Title: Fixed\n\nɛyɛ\n", encoding="utf-8-sig")
    with open_client(create_app(data_dir, empty_dir)) as client:
        assert [s["title"] for s in client.get("/api/songs").json()] == ["Fixed"]
