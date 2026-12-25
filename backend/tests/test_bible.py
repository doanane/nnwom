"""Finding scripture, and putting it on the screen."""

from pathlib import Path

import pytest

from app.library.bible import Bible, slides_for
from tests.conftest import add_song  # noqa: F401  (keeps the shared fixtures loaded)

FILE = Path(__file__).resolve().parents[2] / "data" / "library" / "bible.json.gz"


@pytest.fixture(scope="module")
def bible():
    return Bible(FILE)


@pytest.fixture
def with_bible(app, client):
    app.state.services.bible = Bible(FILE, app.state.services.data_dir / "bibles")
    return client


@pytest.mark.parametrize(
    "typed, wanted, count",
    [
        ("john 3:16", "John 3:16", 1),
        ("John 3 16", "John 3:16", 1),
        ("jn 3:16-18", "John 3:16-18", 3),
        ("1 cor 13", "1 Corinthians 13", 13),
        ("1cor 13:4-7", "1 Corinthians 13:4-7", 4),
        ("psalm 23", "Psalm 23", 6),
        ("ps 23:1-3", "Psalm 23:1-3", 3),
        ("song of songs 2:1", "Song of Solomon 2:1", 1),
        ("jude 3-5", "Jude 1:3-5", 3),
        ("3 john 4", "3 John 1:4", 1),
        ("rev 22:21", "Revelation 22:21", 1),
    ],
)
def test_references_are_read_the_way_people_type_them(bible, typed, wanted, count):
    found = bible.lookup(typed)
    assert found["reference"] == wanted
    assert len(found["verses"]) == count


@pytest.mark.parametrize("typed", ["john 99", "foo 1", "ph 4:13", "john 3:99", "", "john 3-5"])
def test_places_that_do_not_exist_are_not_found(bible, typed):
    assert bible.lookup(typed) is None


def test_the_text_is_right_in_both_bibles(bible):
    assert bible.lookup("john 3:16", "kjv")["verses"][0]["text"].startswith("For God so loved the world")
    assert bible.lookup("john 3:16", "bbe")["verses"][0]["text"].startswith("For God had such love")
    assert [v["short"] for v in bible.versions()] == ["KJV", "BBE"]
    assert len(bible.books("kjv")) == 66


def test_words_are_searched(bible):
    found = bible.search("god is love")
    assert any(f["reference"] == "1 John 4:8" for f in found)
    assert bible.search("peace which passeth")[0]["reference"] == "Philippians 4:7"
    assert bible.search("   ") == []
    assert len(bible.search("the", limit=5)) == 5


def test_a_passage_is_cut_into_slides_of_whole_verses(bible):
    slides = slides_for(bible.lookup("psalm 23"))
    assert [s["label"] for s in slides] == ["Psalm 23:1-3", "Psalm 23:4", "Psalm 23:5-6"]
    assert slides[1]["lines"][-1] == "Psalm 23:4 (KJV)"
    assert slides[0]["lines"][0].startswith("\u00b9 The LORD is my shepherd")  # each verse leads with a raised number
    one = slides_for(bible.lookup("john 3:16"))
    assert one[0]["lines"][0].startswith("\u00b9\u2076 For God so loved")  # a single verse too


def test_nothing_breaks_when_there_is_no_bible(tmp_path):
    empty = Bible(tmp_path / "missing.json.gz")
    assert empty.versions() == []


def test_the_api_finds_searches_and_presents(with_bible):
    client = with_bible
    info = client.get("/api/bible").json()
    assert [v["id"] for v in info["versions"]] == ["kjv", "bbe"]
    assert info["books"][0]["name"] == "Genesis"

    assert client.get("/api/bible/passage", params={"q": "rom 8:28"}).json()["reference"] == "Romans 8:28"
    assert client.get("/api/bible/passage", params={"q": "nowhere 1"}).status_code == 404
    assert client.get("/api/bible/search", params={"q": "love one another"}).json()

    made = client.post("/api/bible/present", json={"q": "psalm 23"}).json()
    assert made["title"] == "Psalm 23 (KJV)" and made["slides"] == 3
    detail = client.get(f"/api/messages/{made['id']}").json()
    assert detail["slides"][1]["lines"][-1] == "Psalm 23:4 (KJV)"

    # Asking again refreshes the same presentation instead of piling up copies.
    again = client.post("/api/bible/present", json={"q": "psalm 23"}).json()
    assert again["id"] == made["id"]
    assert len(client.get("/api/messages").json()) == 1

    part = client.post("/api/bible/present", json={"q": "psalm 23", "first": 4, "last": 5}).json()
    assert part["title"] == "Psalm 23:4-5 (KJV)" and part["slides"] == 2
    assert client.post("/api/bible/present", json={"q": "psalm 23", "first": 50}).status_code == 422


def test_the_api_says_so_when_there_is_no_bible(client):
    assert client.get("/api/bible").json() == {"versions": [], "books": [], "aliases": {}}
    assert client.get("/api/bible/passage", params={"q": "john 3:16"}).status_code == 404


def test_the_whole_text_and_more_matches_are_served(with_bible):
    whole = with_bible.get("/api/bible/text", params={"version": "kjv"}).json()
    assert whole["short"] == "KJV" and len(whole["books"]) == 66
    assert sum(len(c) for b in whole["books"] for c in b["chapters"]) == 31102
    assert "jn" in with_bible.get("/api/bible").json()["aliases"]
    many = with_bible.get("/api/bible/search", params={"q": "lord", "limit": 120}).json()
    assert len(many) == 120


def test_a_space_before_a_comma_is_taken_out(bible):
    text = bible.lookup("1 samuel 1:12")["verses"][0]["text"]
    assert "LORD," in text and " ," not in text
