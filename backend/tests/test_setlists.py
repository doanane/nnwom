from datetime import date

from tests.conftest import add_song


def new_setlist(client, day: str = "2026-11-29") -> dict:
    response = client.post("/api/setlists", json={"name": "S", "service_date": day})
    assert response.status_code == 201
    return response.json()


def test_todays_setlist(client):
    assert client.get("/api/setlists/today").json() is None
    created = new_setlist(client, date.today().isoformat())
    assert client.get("/api/setlists/today").json()["id"] == created["id"]


def test_add_reorder_mark_and_remove(client):
    one = add_song(client, "Title: One\n\na\n")
    two = add_song(client, "Title: Two\n\nb\n")
    url = f"/api/setlists/{new_setlist(client)['id']}"
    for song in (one, two, one):  # a song may appear twice
        result = client.post(f"{url}/items", json={"song_id": song["id"]}).json()
    assert [i["title"] for i in result["items"]] == ["One", "Two", "One"]
    ids = [i["id"] for i in result["items"]]
    result = client.put(f"{url}/order", json={"item_ids": [ids[1], ids[0]]}).json()
    assert [i["id"] for i in result["items"]] == [ids[1], ids[0], ids[2]]
    result = client.patch(f"/api/setlist-items/{ids[1]}", json={"sung": True}).json()
    assert [i["sung"] for i in result["items"]] == [True, False, False]
    result = client.delete(f"/api/setlist-items/{ids[0]}").json()
    assert len(result["items"]) == 2


def test_deleting_a_song_removes_it_from_setlists(client):
    song = add_song(client)
    url = f"/api/setlists/{new_setlist(client)['id']}"
    client.post(f"{url}/items", json={"song_id": song["id"]})
    client.delete(f"/api/songs/{song['id']}")
    assert client.get(url).json()["items"] == []


def test_rename_delete_and_missing(client):
    url = f"/api/setlists/{new_setlist(client)['id']}"
    assert client.patch(url, json={"name": "T"}).json()["name"] == "T"
    assert client.post(f"{url}/items", json={"song_id": "no"}).status_code == 404
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404
    assert client.get("/api/setlists").json() == []
