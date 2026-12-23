"""Bibles spoken aloud, found on the computer, and kept without loading them all."""

import gzip
import json
from pathlib import Path

import pytest

from app.library.bible import Bible
from app.library.bible_find import Finder, find
from app.library.spoken import spoken_reference
from tests.test_bible_more import ewb

FILE = Path(__file__).resolve().parents[2] / "data" / "library" / "bible.json.gz"


@pytest.mark.parametrize(
    ("said", "q"),
    [
        ("let us read Exodus chapter 5 verse 2", "Exodus 5:2"),
        ("Genesis chapter one verse one", "Genesis 1:1"),
        ("first John three sixteen", "1 John 3:16"),
        ("1 John 3:16", "1 John 3:16"),
        ("second corinthians five seventeen", "2 Corinthians 5:17"),
        ("Psalm twenty three verse four", "Psalms 23:4"),
        ("turn to Romans eight twenty eight to thirty", "Romans 8:28-30"),
        ("John 3:16-18", "John 3:16-18"),
        ("Jude verse 5", "Jude 1:5"),
        ("song of solomon 2 4", "Song of Solomon 2:4"),
        ("Psalm chapter one hundred and nineteen verse 105", "Psalms 119:105"),
        ("john 3 16 and then romans 12 1", "Romans 12:1"),
        ("Romans 316", "Romans 3:16"),  # speech engines often run the numbers together
        ("Luke 111", "Luke 1:11"),
        ("John 316 to 18", "John 3:16-18"),
        ("Jude 5", "Jude 1:5"),
        ("turn to galations chapter five verse one", "Galatians 5:1"),  # said badly
        ("phillipians four thirteen", "Philippians 4:13"),
    ],
)
def test_a_place_is_found_in_speech(said, q):
    assert spoken_reference(said)["q"] == q


@pytest.mark.parametrize("said", ["", "there is 3 of us", "the number 3 is", "galations", "I am 16 years old", "chapter 5 verse 2", "good morning church"])
def test_ordinary_talk_is_not_a_place(said):
    assert spoken_reference(said) is None


def test_the_api_shows_only_real_places(client_with_bible):
    ask = lambda text: client_with_bible.post("/api/bible/spoken", json={"text": text}).json()
    got = ask("please open John chapter three verse sixteen")
    assert got["found"] and got["q"] == "John 3:16" and got["first"] == 16
    assert ask("John chapter 40 verse 2")["found"] is False  # there is no such chapter
    assert ask("amen")["found"] is False


def test_the_last_place_spoken_wins(client_with_bible):
    got = client_with_bible.post("/api/bible/spoken", json={"text": "Genesis 1 1 and also Exodus 5 2"}).json()
    assert got["q"] == "Exodus 5:2"


@pytest.fixture
def client_with_bible(app, client):
    app.state.services.bible = Bible(FILE, app.state.services.data_dir / "bibles")
    return client


def small(name, short):
    return ewb({"Genesis": [[f"In the beginning {n}" for n in range(15)], [f"Thus the heavens {n}" for n in range(10)]]}, name, short)


def test_many_bibles_load_only_when_opened(tmp_path):
    bible = Bible(FILE, tmp_path / "bibles")
    book = lambda text: [{"name": "Genesis", "chapters": [[text]]}]
    for n in range(6):
        bible.add(f"Bible {n}", book(f"verse {n}"), short=f"B{n}")
    assert len(bible.versions()) == 8
    assert len(bible._texts) <= 2 + 3  # the two that come with the app, and a few opened
    fresh = Bible(FILE, tmp_path / "bibles")  # a restart reads only the small summaries
    assert len(fresh.versions()) == 8
    assert not [i for i in fresh._texts if i not in ("kjv", "bbe")]
    assert fresh.text("b4")["books"][0]["chapters"][0][0] == "verse 4"
    assert fresh.versions()[2]["short"] == "B0"  # the added ones follow, by name


def test_an_older_bible_file_gets_its_summary(tmp_path):
    folder = tmp_path / "bibles"
    folder.mkdir()
    old = {"id": "old1", "short": "OLD1", "name": "Old", "books": [{"name": "John", "chapters": [["a", "b"]]}]}
    with gzip.open(folder / "old1.json.gz", "wt", encoding="utf-8") as f:
        json.dump(old, f)
    bible = Bible(None, folder)
    assert bible.versions()[0]["verses"] == 2
    assert (folder / "old1.meta.json").is_file()
    bible.remove("old1")
    assert not list(folder.iterdir())


def test_a_folder_of_ewb_files_is_found_and_added(tmp_path):
    a, b = tmp_path / "Downloads" / "x" / "Bibles", tmp_path / "Downloads" / "node_modules" / "no"
    a.mkdir(parents=True)
    b.mkdir(parents=True)
    (a / "one.ewb").write_bytes(small("One", "ONE"))
    (a / "._one.ewb").write_bytes(b"junk")
    (a / "old.ewb").write_bytes(b"EasyWorship Bible Text\x1a....")
    (b / "hidden.ewb").write_bytes(small("Hidden", "HID"))
    assert [p.name for p in find([tmp_path / "Downloads"])] == ["old.ewb", "one.ewb"]

    bible = Bible(None, tmp_path / "bibles")
    added = []
    finder = Finder(bible, lambda: added.append(1))
    finder.start([tmp_path / "Downloads"], wait=True)
    status = finder.status()
    assert (status["added"], status["old"], status["running"]) == (1, 1, False)
    assert [v["file"] for v in bible.versions()] == ["one.ewb"] and added == [1]
    finder.start([tmp_path / "Downloads"], wait=True)  # a second look adds nothing twice
    assert len(bible.versions()) == 1 and finder.status()["added"] == 0


def test_importing_the_same_file_twice_keeps_one(client_with_bible):
    client = client_with_bible
    raw = small("Same", "SAME")
    first = client.put("/api/bible/import?name=same.ewb", content=raw)
    second = client.put("/api/bible/import?name=same.ewb", content=raw)
    assert first.status_code == 201 and second.status_code == 200
    assert second.json()["id"] == first.json()["id"]
    assert len([v for v in client.get("/api/bible").json()["versions"] if v["file"] == "same.ewb"]) == 1


def test_a_twi_bible_downloaded_earlier_gets_its_new_name(tmp_path):
    folder = tmp_path / "bibles"
    folder.mkdir()
    old = {"id": "twikron", "short": "TWI-KRON", "name": "Twi Kronkron", "file": "TwiKronkronBible.xml", "books": [{"name": "John", "chapters": [["a"] * 30]}]}
    with gzip.open(folder / "twikron.json.gz", "wt", encoding="utf-8") as f:
        json.dump(old, f)
    bible = Bible(None, folder)
    assert (bible.versions()[0]["short"], bible.versions()[0]["name"]) == ("TK", "Twerɛ Kronkron")
    assert bible.text("twikron")["short"] == "TK"
    assert Bible(None, folder).versions()[0]["short"] == "TK"  # still so after the summary is saved


def test_a_chapter_alone_is_verse_one_and_says_so():
    got = spoken_reference("Psalm 23")
    assert (got["q"], got["implied"]) == ("Psalms 23:1", True)
    assert spoken_reference("Psalm 23 verse 4")["implied"] is False


def test_the_api_offers_lines_that_are_quoted(client_with_bible):
    said = "so the lord is my shepherd i shall not want"
    got = client_with_bible.post("/api/bible/spoken", json={"text": said}).json()
    assert got["found"] is False and got["matches"][0]["q"] == "Psalms 23:1"
    assert client_with_bible.post("/api/bible/spoken", json={"text": "good morning church let us pray together"}).json()["matches"] == []
    placed = client_with_bible.post("/api/bible/spoken", json={"text": "Romans 316"}).json()
    assert placed["found"] and placed["q"] == "Romans 3:16" and placed["text"]


def test_a_note_kept_as_rtf_is_read_as_words():
    from app.library.bible_import import plain_text

    rtf = r"{\rtf1\ansi {\fonttbl\f0 Courier;} {\colortbl;\red0\green0\blue0;} \f0\b Lockman\'92s Foundation\par Used by permission}"
    assert " ".join(plain_text(rtf).split()) == "Lockman\u2019s Foundation Used by permission"
    assert plain_text("Public domain") == "Public domain"


def test_asking_first_is_the_usual(client):
    assert client.get("/api/settings").json()["scripture_confirm"] is True
    assert client.patch("/api/settings", json={"scripture_confirm": False}).status_code == 200


def test_badly_said_books_still_resolve():
    from app.library.spoken import spoken_reference

    said = {
        "dutronomy 6 4": "Deuteronomy 6:4", "revelashun 21 4": "Revelation 21:4", "filipians 4 13": "Philippians 4:13",
        "jeremaya 29 11": "Jeremiah 29:11", "malakai 3 10": "Malachi 3:10", "habakuk 2 4": "Habakkuk 2:4",
    }
    for text, place in said.items():
        assert spoken_reference(text)["q"] == place
    for talk in ("the number 3 is", "we are talking about it", "please remember the sermon"):
        assert spoken_reference(talk) is None


def test_verses_opening_in_capitals_become_sentences():
    from app.library.bible_case import tidy

    books = [{"name": "Matthew", "chapters": [["THE BOOK of the genealogy of Jesus Christ, the Son of David.", "Then the Lord said to Moses and God spoke.", "NOW GOD said so."]]}]
    assert tidy(books) is True
    assert books[0]["chapters"][0] == [
        "The book of the genealogy of Jesus Christ, the Son of David.",
        "Then the Lord said to Moses and God spoke.",
        "Now God said so.",
    ]


def test_openings_that_start_with_a_single_letter_are_tidied_too():
    from app.library.bible_case import tidy

    books = [{"name": "X", "chapters": [["A LONG time after that, the Lord spoke.", "O LORD, rebuke me not.", "JOSHUA SON of Nun sent two men."]]}]
    tidy(books)
    first, second, third = books[0]["chapters"][0]
    assert first.startswith("A long time") and second.startswith("O ") and not second[2:6].isupper() and third.startswith("Joshua")


@pytest.mark.parametrize("said", ["Jeremiah 17 and verse 10", "Jeremiah 17 and the verse 10", "Jeremiah chapter 17 and verse 10", "Jeremiah seventeen verse ten", "Jeremiah 17 in verse 10"])
def test_a_chapter_and_verse_said_with_link_words(said):
    from app.library.spoken import spoken_reference

    assert spoken_reference(said)["q"] == "Jeremiah 17:10"
