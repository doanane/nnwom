"""The gospel catalog: forgiving typing, gospel-only results, the lyric download."""

import pytest

from app.library.catalog import Catalog, name_score
from app.listening.online import OnlineError, OnlineFinder
from tests.conftest import add_song

CSV = """title,artist,country,language
Way Maker,Sinach,Nigeria,English
My Meditations,Diana Hamilton,Ghana,English
Fill Me Up / Overflow,Tasha Cobbs Leonard,USA,English
Nara,Tim Godfrey,Nigeria,English
"""
WAY = (
    "You are here moving in our midst\nI worship You\nI worship You\n"
    "Way maker miracle worker"
)
MEDITATIONS = (
    "Words fail me when it comes to you\nTo say thank you is just not enough\n"
    "Not one more can I say\nWhat more can I do"
)
POP = "Baby you are the shape of my heart\nI am in love with the shape of you"


@pytest.fixture
def catalog(tmp_path):
    file = tmp_path / "gospel.csv"
    file.write_text(CSV, encoding="utf-8")
    return Catalog(file)


def item(title, artist, lyrics):
    return {"trackName": title, "artistName": artist, "plainLyrics": lyrics}


SONGS = [
    item("Way Maker", "Sinach", WAY),
    item("My Meditations", "Diana Hamilton", MEDITATIONS),
    item("Shape of You", "Ed Sheeran", POP),
    item("Way Maker", "A Cover Band", WAY),
]


def lrclib(url, params):
    """A pretend LRCLIB: title and singer words are looked for in the songs."""
    words = " ".join(params.values()).lower().split()
    return [
        s
        for s in SONGS
        if all(w in f"{s['trackName']} {s['artistName']}".lower() for w in words)
    ]


def finder(catalog):
    return OnlineFinder(lrclib, pause=lambda _: None, catalog=catalog, web=lambda q: [])


# ------------------------------------------------------------ the catalog


@pytest.mark.parametrize(
    "typed, title",
    [
        ("way makr", "Way Maker"),
        ("waymaker sinach", "Way Maker"),
        ("my meditation", "My Meditations"),
        ("diana hamliton", "My Meditations"),
        ("fill me up", "Fill Me Up / Overflow"),
        ("overflow", "Fill Me Up / Overflow"),
    ],
)
def test_typing_mistakes_are_forgiven(catalog, typed, title):
    assert catalog.find(typed)[0][0].title == title


def test_unrelated_words_find_nothing(catalog):
    assert catalog.find("shape of you") == []
    assert name_score("ab", "Way Maker") == 0


def test_gospel_or_not(catalog):
    assert catalog.is_gospel("Way Maker", "Anyone")  # a listed title
    assert catalog.is_gospel("Anything New", "Tasha Cobbs Leonard")  # a listed singer
    assert catalog.is_gospel("Anything New", "Tasha Cobbs")
    assert not catalog.is_gospel("Shape of You", "Ed Sheeran")
    assert not catalog.is_gospel("Nara", "Someone Else")  # one word: singer needed
    assert catalog.is_gospel("Fresh Song", "Pastor Ama", known={"pastorama"})


def test_a_title_is_found_among_heard_words(catalog):
    heard = "and we sing words fail me my meditations all day long"
    assert [e.title for e in catalog.titles_heard(heard)] == ["My Meditations"]
    assert catalog.titles_heard("hello how are you today") == []


# ------------------------------------------------------------ online results


def test_only_gospel_songs_are_returned(catalog):
    results = finder(catalog).search("shape of you")["results"]
    assert results == []


def test_a_misspelt_title_finds_the_listed_song(catalog):
    results = finder(catalog).search("way makr")["results"]
    assert results[0]["title"] == "Way Maker"
    assert results[0]["artist"] == "Sinach"  # the listed singer first
    assert results[0]["confidence"] == "strong"
    assert "name_score" not in results[0]


def test_heard_title_finds_the_song_and_its_lyrics_confirm_it(catalog):
    heard = "words fail me when it comes to you my meditations to say thank you"
    results = finder(catalog).search(heard, heard=True)["results"]
    assert results[0]["title"] == "My Meditations"
    assert results[0]["confidence"] == "strong"


def test_a_pop_song_is_not_offered_for_heard_gospel_words(catalog):
    heard = "baby you are the shape of my heart in love with the shape of you"
    assert finder(catalog).search(heard, heard=True)["results"] == []


# ------------------------------------------------------------ saved songs


def test_saved_songs_forgive_title_and_singer_mistakes(client):
    add_song(
        client,
        "Title: Way Maker\nArtist: Sinach\n\n[Verse 1]\nYou are here\nI worship You",
    )
    for typed in ("way makr", "waymaker", "sinch"):
        found = client.post(
            "/api/online/search", json={"text": typed, "source": "saved"}
        )
        assert [r["title"] for r in found.json()["results"]] == ["Way Maker"], typed


# ------------------------------------------------------------ the download


def test_the_download_saves_lyrics_and_skips_what_is_saved(
    client, app, catalog, tmp_path
):
    s = app.state.services
    s.catalog, s.online = catalog, finder(catalog)
    s.gospel._catalog, s.gospel._online, s.gospel._pause = catalog, s.online, 0
    add_song(client, "Title: Nara\n\n[Verse 1]\nOne\nTwo")  # already saved
    s.gospel.start(wait=True)
    status = s.gospel.status()
    titles = {row["title"] for row in s.songs.summaries()}
    assert {"Way Maker", "My Meditations"} <= titles
    assert status["added"] == 2 and not status["running"]
    # "Fill Me Up" has no lyrics there: it is remembered and not asked again.
    assert status["saved"] == 3 and status["message"].startswith("Finished")
    assert "Fill Me Up" in (tmp_path / "data" / "gospel_missed.json").read_text()
    s.gospel.start(wait=True)
    assert s.gospel.status()["added"] == 0 and s.gospel.status()["total"] == 0
    # The saved songs are searched at once, with no internet.
    found = client.post(
        "/api/online/search", json={"text": "worship you way", "source": "saved"}
    )
    assert found.json()["results"][0]["title"] == "Way Maker"


def test_the_download_says_when_gospel_ghana_refuses(client, app, catalog):
    import urllib.error

    from app.listening.sites import SiteFinder

    def refuse(url):
        raise urllib.error.HTTPError(url, 403, "Forbidden", {}, None)

    s = app.state.services
    s.online = finder(catalog)
    s.online._sites = SiteFinder(refuse)
    s.gospel._catalog, s.gospel._online, s.gospel._pause = catalog, s.online, 0
    s.gospel.start(wait=True)
    message = s.gospel.status()["message"]
    assert message.startswith("Finished") and "Gospel Ghana does not allow" in message


def test_the_download_stops_when_the_internet_is_gone(client, app, catalog):
    def offline(url, params):
        raise OnlineError("Could not reach the internet.")

    s = app.state.services
    s.gospel._catalog = catalog
    s.gospel._online = OnlineFinder(offline, pause=lambda _: None, catalog=catalog)
    s.gospel._pause = 0
    s.gospel.start(wait=True)
    assert "internet" in s.gospel.status()["message"]
    assert s.gospel.status()["added"] == 0


def test_the_api_reports_the_gospel_library(client):
    status = client.get("/api/gospel/status").json()
    assert status["listed"] == 0 and status["running"] is False


def test_a_clear_winner_is_a_sure_match(client, app):
    heard = "words fail me when it comes to you to say thank you is just not enough"
    for text in (
        "Title: My Meditations\nArtist: Diana Hamilton\n\n[Verse 1]\n"
        "Words fail me when it comes to you\nTo say thank you is just not enough\n"
        "Not one more can I say\nWhat more can I do",
        "Title: Other Song\n\n[Verse 1]\nSomething else entirely\nNothing alike at all",
    ):
        add_song(client, text)
    found = client.post(
        "/api/online/search", json={"text": heard, "heard": True, "source": "saved"}
    ).json()["results"]
    assert [(r["title"], r["confidence"]) for r in found] == [
        ("My Meditations", "strong")
    ]


# ------------------------------------------------------------ search by a line

CHORUS = (
    "This is a victory song, Jesus is glorified\n"
    "Emmanuel has done it again\nHe has taken the pain\nWe will sing for joy"
)
EMMANUEL = item("Emmanuel", "Gabriel Eziashi", CHORUS)


def line_finder(catalog, pages, songs=()):
    asked = []

    def web(query):
        asked.append(query)
        return pages

    def get(url, params):
        words = " ".join(params.values()).lower().split()
        every = [*SONGS, *songs]
        return [
            s
            for s in every
            if all(w in f"{s['trackName']} {s['artistName']}".lower() for w in words)
        ]

    found = OnlineFinder(get, pause=lambda _: None, catalog=catalog, web=web)
    return found, asked


def test_a_line_with_the_title_in_it_finds_the_song(tmp_path):
    file = tmp_path / "gospel.csv"
    file.write_text(
        CSV + "Emmanuel,Gabriel Eziashi,Nigeria,English\n", encoding="utf-8"
    )
    online, asked = line_finder(Catalog(file), [], [EMMANUEL])
    results = online.search("emmanuel has done it again")["results"]
    assert [r["title"] for r in results] == ["Emmanuel"]
    assert asked == []  # the list was enough; the web was not asked


def test_a_line_without_the_title_finds_the_song_through_the_web(catalog):
    pages = [
        "Emmanuel lyrics by Gabriel Eziashi - African Gospel Lyrics",
        "Emmanuel - Hillsong Worship - YouTube",
        "What Does Emmanuel Mean? - Wikipedia",
    ]
    online, asked = line_finder(catalog, pages, [EMMANUEL])
    results = online.search("he has taken the pain")["results"]
    assert [r["title"] for r in results] == ["Emmanuel"]
    assert results[0]["artist"] == "Gabriel Eziashi"
    assert "verified" not in results[0]
    assert asked == ['"he has taken the pain" lyrics']


def test_a_pop_song_with_the_line_is_not_gospel_just_for_having_it(catalog):
    online, _ = line_finder(catalog, ["Shape of You lyrics by Ed Sheeran"])
    assert online.search("the shape of my heart")["results"] == []


def test_a_web_guess_whose_lyrics_lack_the_line_is_never_offered(catalog):
    online, _ = line_finder(catalog, ["Shape of You lyrics by Ed Sheeran"])
    assert online.search("this is a victory song jesus")["results"] == []


def test_the_web_being_down_changes_nothing(catalog):
    def down(query):
        raise OnlineError("down")

    online = OnlineFinder(lrclib, pause=lambda _: None, catalog=catalog, web=down)
    assert online.search("this is a victory song jesus")["results"] == []


def test_other_kinds_of_song_only_when_asked(catalog):
    online, _ = line_finder(catalog, [])
    assert online.search("shape of you")["results"] == []
    shown = online.search("shape of you", everything=True)["results"]
    assert [r["title"] for r in shown] == ["Shape of You"]


def test_title_queries_from_web_pages():
    from app.listening.online import title_query

    assert (
        title_query("Emmanuel lyrics by Gabriel Eziashi - African Gospel Lyrics")
        == "emmanuel gabriel eziashi"
    )
    assert title_query("[LYRICS] 'Emmanuel' - Gabriel Eziashi - Naija Gospel") == (
        "emmanuel gabriel eziashi"
    )
