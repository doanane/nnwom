"""Several songs in one .nnwomsongs file, sent to another church."""

import json

from tests.conftest import add_song


def test_a_pack_holds_the_chosen_songs_and_opens_on_another_laptop(client, tmp_path):
    first = add_song(client)
    pack = client.post("/api/songs/pack", json={"ids": [first["id"], first["id"], "nope"]})
    assert pack.status_code == 200
    data = pack.json()
    assert data["kind"] == "nnwom-songs" and len(data["songs"]) == 1  # no repeats, no missing
    file = tmp_path / "Sunday songs.nnwomsongs"
    file.write_text(json.dumps(data), "utf-8")
    client.delete(f"/api/songs/{first['id']}")
    opened = client.post("/api/songs/pack/open-path", json={"path": str(file)})
    assert opened.status_code == 200 and len(opened.json()["added"]) == 1
    again = client.post("/api/songs/pack/open-path", json={"path": str(file)}).json()
    assert again["added"] == [] and again["skipped"][0]["reason"] == "Already in your songs."


def test_a_pack_with_nothing_or_a_wrong_file_is_refused(client, tmp_path):
    assert client.post("/api/songs/pack", json={"ids": ["nope"]}).status_code == 404
    other = tmp_path / "x.nnwomsongs"
    other.write_text('{"kind": "something else"}', "utf-8")
    assert client.post("/api/songs/pack/open-path", json={"path": str(other)}).status_code == 422
    txt = tmp_path / "x.txt"
    txt.write_text("hi", "utf-8")
    assert client.post("/api/songs/pack/open-path", json={"path": str(txt)}).status_code == 422
