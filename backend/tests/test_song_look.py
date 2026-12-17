"""One song can have its own text colour, bold and alignment over its theme."""

from tests.conftest import add_song


def test_a_songs_own_look_is_kept_and_shown(client):
    song = add_song(client)
    changed = client.patch(
        f"/api/songs/{song['id']}/style",
        json={"look": {"text_color": "#FF6600", "bold": False, "align": "left", "evil": 1}},
    ).json()
    assert changed["look"] == {"text_color": "#ff6600", "bold": False, "align": "left"}
    assert changed["theme"]["text_color"] == "#ff6600" and changed["theme"]["align"] == "left"
    again = client.get(f"/api/songs/{song['id']}").json()
    assert again["theme"]["text_color"] == "#ff6600"
    other = add_song(client, "Title: Other\n\n[Verse 1]\nHello there\n")
    assert other["theme"]["text_color"] != "#ff6600"
    reset = client.patch(f"/api/songs/{song['id']}/style", json={"look": None}).json()
    assert reset["look"] == {} and reset["theme"]["text_color"] != "#ff6600"


def test_bad_look_values_are_dropped(client):
    song = add_song(client)
    look = client.patch(
        f"/api/songs/{song['id']}/style",
        json={"look": {"text_color": "red", "font": "Comic", "align": "up", "outline": 99}},
    ).json()["look"]
    assert look == {"outline": 8}


def test_a_songs_text_box_is_kept_and_checked(client):
    song = add_song(client)
    box = client.patch(
        f"/api/songs/{song['id']}/style",
        json={"look": {"text_box": {"x": 10, "y": 20, "w": 50, "h": 40}}},
    ).json()
    assert box["look"]["text_box"] == {"x": 10, "y": 20, "w": 50, "h": 40}
    assert box["theme"]["text_box"]["w"] == 50  # every screen draws the words there
    wild = client.patch(
        f"/api/songs/{song['id']}/style",
        json={"look": {"text_box": {"x": 9999, "y": -9999, "w": 0, "h": "x"}}},
    ).json()["look"]["text_box"]
    assert wild == {"x": 95, "y": -20, "w": 5, "h": 88}
