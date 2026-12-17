"""Searching the library by title, author, copyright or words."""

import pytest

from tests.conftest import add_song


def song(title, artist, line, credit=""):
    extra = f"Credit: {credit}\n" if credit else ""
    head = f"Title: {title}\nArtist: {artist}\n{extra}"
    return f"{head}\n[Verse 1]\n{line}\nSecond line here"


@pytest.fixture
def library(client):
    for number in range(40):  # more than the old limit of 30
        add_song(
            client,
            song(f"Chinwo Song {number}", "Mercy Chinwo", f"Praise number {number}"),
        )
    add_song(
        client, song("Mercy", "Moses Bliss", "Show me mercy today", "Public Domain")
    )
    add_song(
        client,
        song("Obinasom", "Mercy Chinwo", "Jesus pardon me", "Found online (LRCLIB)"),
    )
    add_song(client, song("Igwe", "Judikay", "Chukwu neme mma"))
    return client


def find(client, q, field="any"):
    response = client.get("/api/search", params={"q": q, "field": field, "limit": 400})
    assert response.status_code == 200, response.text
    return response.json()


def test_every_song_by_a_singer_is_listed(library):
    found = find(library, "mercy chinwo")
    assert len([r for r in found if r["artist"] == "Mercy Chinwo"]) == 41


def test_a_misspelt_singer_still_finds_them_all(library):
    for typed in ("mercy chiwo", "mercy chinwoo", "mercy chin", "chinwo"):
        found = find(library, typed)
        assert len([r for r in found if r["artist"] == "Mercy Chinwo"]) == 41, typed


def test_a_title_typed_in_full_comes_first(library):
    assert find(library, "mercy")[0]["title"] == "Mercy"


@pytest.mark.parametrize(
    "field, typed, titles",
    [
        ("title", "obinasm", {"Obinasom"}),
        ("title", "mercy chinwo", set()),  # that is a singer, not a title
        ("author", "judikai", {"Igwe"}),
        ("author", "bliss", {"Mercy"}),
        ("copyright", "public domain", {"Mercy"}),
        ("copyright", "lrclib", {"Obinasom"}),
        ("words", "jesus pardon", {"Obinasom"}),
        ("words", "obinasom", set()),  # only in the title
    ],
)
def test_one_field_only(library, field, typed, titles):
    assert {r["title"] for r in find(library, typed, field)} == titles


def test_unknown_field_is_refused(library):
    assert (
        library.get("/api/search", params={"q": "x", "field": "nope"}).status_code
        == 422
    )
