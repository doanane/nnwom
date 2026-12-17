"""Line timing: reading synced lyrics, matching them to slides, the endpoints."""

import pytest

from app.library.timing import align, matches, parse_lrc
from app.listening.online import OnlineFinder
from tests.conftest import add_song

LRC = """[ar: Someone]
[00:12.50] Amazing grace, how sweet the sound
[00:17.00] That saved a wretch like me
[00:22.25] I once was lost, but now am found
[00:27.00] Was blind, but now I see
[00:33.00] 'Twas grace that taught my heart to fear
[00:38.00] And grace my fears relieved
[00:44.00] How precious did that grace appear
[00:49.00] The hour I first believed
[01:00.00]
"""
TIMED = parse_lrc(LRC)
SONG = """Title: Amazing Grace
Artist: John Newton

[Verse 1]
Amazing grace, how sweet the sound
That saved a wretch like me
I once was lost, but now am found
Was blind, but now I see

[Verse 2]
'Twas grace that taught my heart to fear
And grace my fears relieved
How precious did that grace appear
The hour I first believed
"""


def test_reading_synced_lyrics():
    assert TIMED[0] == (12.5, "Amazing grace, how sweet the sound")
    assert TIMED[2][0] == 22.25
    assert len(TIMED) == 8  # tags and empty lines are left out
    both = parse_lrc("[00:05.00][01:05.00] Chorus line")
    assert both == [(5.0, "Chorus line"), (65.0, "Chorus line")]


def test_slides_are_matched_to_their_first_line():
    slides = [
        ["Amazing grace, how sweet the sound", "That saved a wretch like me"],
        ["I once was lost, but now am found", "Was blind, but now I see"],
        ["'Twas grace that taught my heart to fear", "And grace my fears relieved"],
    ]
    assert align(TIMED, slides) == [12.5, 22.25, 33.0]


def test_a_repeated_chorus_is_found_each_time():
    chorus = [(10.0, "Sing it again"), (14.0, "Sing it loud")]
    verse = [(20.0, "Something else"), (24.0, "Another line")]
    timed = chorus + verse + [(30.0, "Sing it again"), (34.0, "Sing it loud")]
    slides = [
        ["Sing it again", "Sing it loud"],
        ["Something else", "Another line"],
        ["Sing it again", "Sing it loud"],
    ]
    assert align(timed, slides) == [10.0, 20.0, 30.0]


def test_another_song_does_not_match():
    slides = [["Totally different words here"], ["Nothing in common at all"]]
    assert not matches(align(TIMED, slides))


@pytest.fixture
def song(client):
    return add_song(client, SONG)


def test_no_timing_yet(client, song):
    answer = client.get(f"/api/songs/{song['id']}/timing").json()
    assert answer["source"] is None and answer["starts"] is None
    assert answer["tempo"] == 1.0
    assert [s["lines"][0] for s in answer["slides"]][0].startswith("Amazing")


def test_timing_is_fetched_matched_and_kept(client, app, song):
    def get(url, params):
        return [
            {
                "trackName": "Amazing Grace",
                "artistName": "John Newton",
                "plainLyrics": "x",
                "syncedLyrics": LRC,
            }
        ]

    app.state.services.online = OnlineFinder(get, pause=lambda _: None)
    answer = client.post(f"/api/songs/{song['id']}/timing/fetch").json()
    assert answer["problem"] is None and answer["source"] == "LRCLIB"
    assert answer["starts"] == [12.5, 22.25, 33.0, 44.0]
    # Kept: the next request needs no internet.
    again = client.get(f"/api/songs/{song['id']}/timing").json()
    assert again["starts"] == answer["starts"]
    # Changing the lines on a slide changes the slides, and the times follow.
    client.patch(f"/api/songs/{song['id']}/style", json={"lines_per_slide": 4})
    assert client.get(f"/api/songs/{song['id']}/timing").json()["starts"] == [
        12.5,
        33.0,
    ]


def test_timing_for_another_version_is_refused(client, app, song):
    def get(url, params):
        other = "[00:01.00] Words of a quite different song\n[00:05.00] Nothing alike"
        return [
            {
                "trackName": "Amazing Grace",
                "artistName": "X",
                "plainLyrics": "x",
                "syncedLyrics": other,
            }
        ]

    app.state.services.online = OnlineFinder(get, pause=lambda _: None)
    answer = client.post(f"/api/songs/{song['id']}/timing/fetch").json()
    assert answer["source"] is None and "different version" in answer["problem"]


def test_no_timing_online(client, app, song):
    app.state.services.online = OnlineFinder(lambda u, p: [], pause=lambda _: None)
    answer = client.post(f"/api/songs/{song['id']}/timing/fetch").json()
    assert answer["problem"] == "No timing was found for this song."


def test_tempo_is_kept_for_each_song(client, song):
    other = add_song(client, SONG.replace("Amazing Grace", "Another Grace"))
    assert (
        client.patch(
            f"/api/songs/{song['id']}/timing", json={"tempo": 1.15}
        ).status_code
        == 200
    )
    assert client.get(f"/api/songs/{song['id']}/timing").json()["tempo"] == 1.15
    assert client.get(f"/api/songs/{other['id']}/timing").json()["tempo"] == 1.0
    for bad in (0.1, 5):
        assert (
            client.patch(
                f"/api/songs/{song['id']}/timing", json={"tempo": bad}
            ).status_code
            == 422
        )


def test_deleting_a_song_removes_its_timing(client, app, song):
    app.state.services.timing.save(song["id"], TIMED, "LRCLIB")
    client.delete(f"/api/songs/{song['id']}")
    assert app.state.services.db.query("SELECT * FROM song_timing") == []


def test_timing_of_an_unknown_song(client):
    assert client.get("/api/songs/nope/timing").status_code == 404
    assert client.patch("/api/songs/nope/timing", json={"tempo": 1}).status_code == 404


# ---- what the operator sets, and teaching a song's timing


def test_delay_and_time_for_each_line_are_kept_for_each_song(client, song):
    other = add_song(client, SONG.replace("Amazing Grace", "Another Grace"))
    url = f"/api/songs/{song['id']}/timing"
    answer = client.patch(url, json={"delay": 1.5, "per_line": 5}).json()
    assert (answer["delay"], answer["per_line"], answer["tempo"]) == (1.5, 5, 1.0)
    client.patch(url, json={"delay": -2})  # one value changes, the others stay
    again = client.get(url).json()
    assert (again["delay"], again["per_line"]) == (-2, 5)
    fresh = client.get(f"/api/songs/{other['id']}/timing").json()
    assert (fresh["delay"], fresh["per_line"]) == (0, 0)
    for bad in ({"delay": 99}, {"per_line": -1}, {"per_line": 60}):
        assert client.patch(url, json=bad).status_code == 422


def test_reset_forgets_everything_about_a_songs_timing(client, app, song):
    app.state.services.timing.save(song["id"], TIMED, "LRCLIB")
    url = f"/api/songs/{song['id']}/timing"
    client.patch(url, json={"delay": 3, "tempo": 1.2})
    assert client.delete(url).status_code == 204
    answer = client.get(url).json()
    assert answer["source"] is None and answer["delay"] == 0 and answer["tempo"] == 1.0


def test_taught_times_are_kept_and_matched_to_slides(client, song):
    url = f"/api/songs/{song['id']}/timing/taught"
    taps = [
        {"time": 9.5, "text": "I once was lost, but now am found"},
        {"time": 21.0, "text": "'Twas grace that taught my heart to fear"},
        {"time": 33.5, "text": "How precious did that grace appear"},
    ]
    answer = client.post(url, json={"taps": taps}).json()
    assert answer["source"] == "taught"
    assert answer["starts"] == [None, 9.5, 21.0, 33.5]
    # They stay when the lines per slide change.
    client.patch(f"/api/songs/{song['id']}/style", json={"lines_per_slide": 4})
    assert client.get(f"/api/songs/{song['id']}/timing").json()["starts"] == [
        None,
        21.0,
    ]


def test_taught_times_for_other_words_are_refused(client, song):
    taps = [{"time": 5, "text": "Words that are not in the song"}]
    response = client.post(
        f"/api/songs/{song['id']}/timing/taught", json={"taps": taps}
    )
    assert response.status_code == 422


def test_only_part_of_a_song_can_be_taught(client, song):
    taps = [{"time": 9.5, "text": "I once was lost, but now am found"}]
    answer = client.post(f"/api/songs/{song['id']}/timing/taught", json={"taps": taps})
    assert answer.status_code == 200
    assert answer.json()["starts"] == [None, 9.5, None, None]


def test_an_lrc_file_becomes_a_song_file():
    from app.library.timing import lrc_to_text

    lrc = (
        "[id: d3nxkgs5]\n[ar: Team Eternity Ghana]\n[ti: Yes Sir (feat. ADUBERKS)]\n[length: 07:04]\n\n"
        "[00:17.46]Ah yeyeye\n[00:18.54]Ah yeyeye\n[00:30.00]Yes sir\n"
    )
    assert lrc_to_text("x.lrc", lrc) == (
        "Title: Yes Sir (feat. ADUBERKS)\nArtist: Team Eternity Ghana\n\n"
        "Ah yeyeye\nAh yeyeye\n\nYes sir"
    )
    assert lrc_to_text("Grace.lrc", "[00:01.00]Amazing grace").startswith("Title: Grace\n")


def test_an_lrc_file_can_be_imported(client):
    lrc = "[ar: Team Eternity Ghana]\n[ti: Yes Sir]\n[00:17.46]Ah yeyeye\n[00:18.54]Ah yeyeye\n[00:30.00]Yes sir, yes sir\n"
    answer = client.post("/api/import", json={"files": [{"name": "Yes Sir.lrc", "text": lrc}]}).json()
    assert [a["title"] for a in answer["added"]] == ["Yes Sir"]
