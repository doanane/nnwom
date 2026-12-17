"""Online search, with pretend services. No test touches the internet."""

import io
import urllib.error

import pytest

from app.core.db import _MIGRATIONS, Database
from app.listening import online
from app.listening.online import OnlineError, OnlineFinder, phrase_queries
from tests.conftest import add_song, command

LYRICS = "Golden harvest in the valley\nGather all your people\n\nSing a new morning"
ITEM = {"trackName": "Golden Harvest", "artistName": "Ama", "plainLyrics": LYRICS}


class Services:
    """Pretend LRCLIB and AudD, remembering what was asked."""

    def __init__(self, lrclib=None, audd=None, recognised=None):
        self.lrclib = lrclib if lrclib is not None else {"golden harvest": [ITEM]}
        self.audd, self.recognised = audd, recognised
        self.asked: list[str] = []

    def get(self, url, params):
        if "audd" in url:
            return self.audd
        self.asked.append(params["q"])
        return self.lrclib.get(params["q"].lower(), [])

    def post(self, url, fields, audio):
        return self.recognised

    def finder(self) -> OnlineFinder:
        return OnlineFinder(self.get, self.post, pause=lambda _: None)


def test_typed_title_and_singer():
    services = Services({"golden harvest ama": [ITEM]})
    [result] = services.finder().search("golden harvest ama")["results"]
    assert (result["title"], result["source"]) == ("Golden Harvest", "LRCLIB")
    assert result["confidence"] == "strong"


def test_results_without_words_and_copies_are_dropped():
    copy = {**ITEM, "trackName": "Golden Harvest (Official Video)"}
    empty = {**ITEM, "trackName": "Silent", "plainLyrics": None}
    services = Services({"golden": [ITEM, copy, empty, "junk"]})
    results = services.finder().search("golden")["results"]
    assert [r["title"] for r in results] == ["Golden Harvest"]


def test_equal_matches_keep_the_service_order():
    known = {**ITEM, "trackName": "A Very Well Known Long Title"}
    obscure = {**ITEM, "trackName": "Odd", "artistName": "Other"}
    services = Services({"gather all your": [known, obscure]})
    results = services.finder().search("gather all your")["results"]
    assert [r["title"] for r in results] == ["A Very Well Known Long Title", "Odd"]


def test_uploaded_names_are_tidied_and_merged():
    upload = {**ITEM, "trackName": "Ama - Golden Harvest", "artistName": "Ama - Topic"}
    recognised = {
        "status": "success",
        "result": {"title": "Golden Harvest", "artist": "Ama"},
    }
    services = Services({"golden harvest ama": [upload, ITEM]}, recognised=recognised)
    [result] = services.finder().recognize(b"", "t")["results"]
    assert (result["title"], result["artist"]) == ("Golden Harvest", "Ama")


def test_heard_words_find_a_song_through_its_title():
    heard = "oh golden harvest in the valley golden harvest gather all your people"
    services = Services()
    results = services.finder().search(heard, heard=True)["results"]
    assert results[0]["title"] == "Golden Harvest"
    assert results[0]["confidence"] == "strong"
    assert services.asked[0] == "golden harvest"  # the repeated phrase first
    assert len(services.asked) == 1  # stops at a strong match


def test_heard_words_drop_unrelated_songs():
    other = {**ITEM, "trackName": "Purple Sky", "plainLyrics": "nothing alike here"}
    services = Services({"purple elephants": [other]})
    answer = services.finder().search("purple elephants", heard=True)
    assert answer["results"] == []


def test_typed_words_from_inside_the_song():
    services = Services()
    answer = services.finder().search("golden harvest in the valley gather")
    assert answer["results"][0]["title"] == "Golden Harvest"


def test_phrase_queries():
    assert phrase_queries("") == []
    assert phrase_queries("the and of") == ["the and of"]
    queries = phrase_queries("way maker you are way maker here working way maker")
    assert queries[0] == "way maker"
    assert len(queries) <= 6


def test_audd_token_searches_inside_lyrics():
    audd = {
        "status": "success",
        "result": [{"title": "Golden Harvest", "artist": "Ama", "lyrics": LYRICS}],
    }
    finder = Services({}, audd=audd).finder()
    [result] = finder.search("gather all your people", token="t")["results"]
    assert result["source"] == "AudD"


def test_audd_gets_only_the_newest_heard_words():
    asked = []

    def get(url, params):
        if "audd" in url:
            asked.append(params["q"])
            return {"status": "success", "result": []}
        return []

    heard = " ".join(f"w{n}" for n in range(40))
    OnlineFinder(get, pause=lambda _: None).search(heard, heard=True, token="t")
    assert asked == [" ".join(f"w{n}" for n in range(26, 40))]


def test_audd_refusal_is_reported_and_lrclib_still_used():
    audd = {"status": "error", "error": {"error_message": "wrong token"}}
    answer = Services(audd=audd).finder().search("golden harvest", token="bad")
    assert answer["problems"] == ["AudD: wrong token"]
    assert answer["results"]


def test_unclear_sound_is_explained_briefly():
    refusal = {
        "status": "error",
        "error": {
            "error_message": "Recognition failed: there's been a problem with "
            "creating an audio fingerprint. Keep in mind that you should send only "
            "audio files."
        },
    }
    finder = Services(recognised=refusal).finder()
    with pytest.raises(OnlineError, match="^The sound was not clear enough"):
        finder.recognize(b"", "t")


def test_recognise_a_recording():
    recognised = {
        "status": "success",
        "result": {"title": "Golden Harvest", "artist": "Ama"},
    }
    services = Services({"golden harvest ama": [ITEM]}, recognised=recognised)
    [result] = services.finder().recognize(b"RIFF", "t")["results"]
    assert result["confidence"] == "recording"
    assert result["lyrics"] == LYRICS


def test_recognised_but_no_lyrics():
    recognised = {"status": "success", "result": {"title": "Rare", "artist": "Kofi"}}
    answer = Services({}, recognised=recognised).finder().recognize(b"", "t")
    assert answer["results"] == []
    assert "Rare" in answer["problems"][0]


def test_nothing_recognised_and_no_token():
    services = Services(recognised={"status": "success", "result": None})
    answer = services.finder().recognize(b"", "t")
    assert answer["results"] == []
    assert "did not recognise" in answer["problems"][0]
    with pytest.raises(OnlineError):
        services.finder().recognize(b"", "")


@pytest.mark.parametrize(
    "failure",
    [
        urllib.error.URLError("offline"),
        TimeoutError(),
        urllib.error.HTTPError("u", 429, "busy", {}, io.BytesIO()),
        urllib.error.HTTPError("u", 500, "broken", {}, io.BytesIO()),
    ],
)
def test_network_trouble_is_explained(monkeypatch, failure):
    def fail(*_, **__):
        raise failure

    monkeypatch.setattr(online.urllib.request, "urlopen", fail)
    answer = OnlineFinder(pause=lambda _: None).search("golden harvest")
    assert answer["results"] == []
    assert len(answer["problems"]) == 1
    assert "u" != answer["problems"][0]


# ---- through the app


@pytest.fixture
def services(app):
    pretend = Services()
    app.state.services.online = pretend.finder()
    return pretend


def use(client, **choice) -> dict:
    body = {"title": "Golden Harvest", "artist": "Ama", "lyrics": LYRICS, **choice}
    response = client.post("/api/online/use", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def library(client) -> list[str]:
    return [s["title"] for s in client.get("/api/songs").json()]


def test_show_without_saving(client, services):
    song = use(client, show=True)
    assert song["temporary"] is True
    state = client.get("/api/live").json()
    assert state["temporary"] is True
    assert state["current"]["lines"][0] == "Golden harvest in the valley"
    assert library(client) == []
    assert client.get("/api/search?q=golden").json() == []
    command(client, "next")


def test_save_the_song_that_was_shown(client, services):
    song = use(client, show=True)
    command(client, "next")
    saved = client.post(f"/api/songs/{song['id']}/save").json()
    assert saved["temporary"] is False
    assert library(client) == ["Golden Harvest"]
    assert client.get("/api/search?q=gather all").json()[0]["song_id"] == song["id"]
    state = client.get("/api/live").json()
    assert (state["temporary"], state["slide_index"]) == (False, 1)


def test_saving_twice_makes_one_song(client, services):
    first = use(client, show=True)
    second = use(client, save=True)
    third = use(client, save=True, show=True)
    assert first["id"] == second["id"] == third["id"]
    assert library(client) == ["Golden Harvest"]
    assert third["credit"] == "Found online"


def test_a_different_version_is_a_separate_song(client, services):
    use(client, save=True)
    use(client, save=True, lyrics="Other words entirely")
    assert len(library(client)) == 2


def test_adding_to_a_setlist_saves_the_song(client, services):
    song = use(client)
    setlist = client.post(
        "/api/setlists", json={"name": "S", "service_date": "2026-11-29"}
    ).json()
    client.post(f"/api/setlists/{setlist['id']}/items", json={"song_id": song["id"]})
    assert library(client) == ["Golden Harvest"]


def test_editing_a_temporary_song_saves_it(client, services):
    song = use(client)
    client.put(f"/api/songs/{song['id']}", json={"text": song["text"]})
    assert library(client) == ["Golden Harvest"]


def test_empty_lyrics_refused(client, services):
    response = client.post("/api/online/use", json={"title": "x", "lyrics": "\n\n"})
    assert response.status_code == 422


def test_heard_words_also_search_saved_songs(client, services):
    saved = add_song(client)
    answer = client.post(
        "/api/online/search",
        json={"text": "um yeda wo ase awurade wo ye osoro nyame", "heard": True},
    ).json()
    first = answer["results"][0]
    assert (first["source"], first["song_id"]) == ("Your songs", saved["id"])


def test_free_searches_do_not_use_audd(client, app):
    used = []

    def get(url, params):
        used.append("audd" in url)
        return {"status": "success", "result": []} if "audd" in url else []

    app.state.services.online = OnlineFinder(get, pause=lambda _: None)
    client.patch("/api/settings", json={"audd_token": "t"})
    body = {"text": "golden harvest valley", "heard": True, "paid": False}
    client.post("/api/online/search", json=body)
    assert used and not any(used)
    client.post("/api/online/search", json={**body, "paid": True})
    assert any(used)


def test_nothing_goes_to_audd_unless_asked(client, app):
    used = []

    def get(url, params):
        used.append("audd" in url)
        return {"status": "success", "result": []} if "audd" in url else []

    app.state.services.online = OnlineFinder(get, pause=lambda _: None)
    client.patch("/api/settings", json={"audd_token": "t"})
    answer = client.post("/api/online/search", json={"text": "golden harvest"})
    assert answer.json()["audd"] is True
    client.post("/api/online/search", json={"text": "yeda wo ase", "heard": True})
    assert used and not any(used)


@pytest.mark.parametrize(
    "typed",
    ["Aseda", "aseda ama", "yeda wo ase", "um yeda wo ase awurade wo ye osoro"],
)
def test_typed_search_finds_saved_songs_without_internet(client, app, typed):
    def get(url, params):
        raise AssertionError("saved songs must not need the internet")

    app.state.services.online = OnlineFinder(get)
    saved = add_song(
        client,
        "Title: Aseda\nArtist: Ama\n\nYɛda wo ase Awurade\nWo ye ɔsoro Nyame",
    )
    answer = client.post(
        "/api/online/search", json={"text": typed, "source": "saved"}
    ).json()
    assert [r["song_id"] for r in answer["results"]] == [saved["id"]]
    assert answer["problems"] == []


def test_online_source_leaves_saved_songs_out(client, services):
    add_song(client, "Title: Golden Harvest\n\nA different song of our own")
    answer = client.post(
        "/api/online/search", json={"text": "golden harvest", "source": "online"}
    ).json()
    assert all(r["source"] != "Your songs" for r in answer["results"])


def test_recognise_route(client, services):
    assert client.post("/api/listen/recognize", content=b"junk").status_code == 422
    clip = b"RIFF\x00\x00\x00\x00WAVEfmt "
    response = client.post("/api/listen/recognize", content=clip)
    assert response.status_code == 502
    assert "token" in response.json()["detail"]


def test_token_is_never_sent_to_other_screens(client):
    client.patch("/api/settings", json={"audd_token": "secret123"})
    with client.websocket_connect("/ws") as socket:
        socket.send_json({"type": "get_state"})
        assert "secret123" not in socket.receive_text()
    assert client.patch("/api/settings", json={"audd_token": ""}).json()[
        "audd_token"
    ] == ("")


def test_old_database_is_upgraded_and_keeps_songs(tmp_path, monkeypatch):
    monkeypatch.setattr("app.core.db._MIGRATIONS", _MIGRATIONS[:1])
    old = Database(tmp_path / "a.db")
    old.insert(
        "songs",
        title="Kept",
        title_normalized="kept",
        title_compact="kept",
        status="approved",
    )
    old.close()
    monkeypatch.setattr("app.core.db._MIGRATIONS", _MIGRATIONS)
    new = Database(tmp_path / "a.db")
    row = new.query_one("SELECT title, temporary FROM songs")
    assert (row["title"], row["temporary"]) == ("Kept", 0)


def test_one_shared_phrase_does_not_name_a_song():
    from app.library.matching import score_match

    other = "Verse\nI will praise you all my days\nYour mercy is new every morning"
    heard = "way maker miracle worker promise keeper light in the darkness"
    assert score_match(heard, "Another Song", other) < 50
    assert score_match("oh oh yeah yeah oh oh", "Any", other) == 0
    real = "Way maker, miracle worker, promise keeper\nLight in the darkness, my God"
    assert score_match(heard, "Way Maker", real) >= 75
