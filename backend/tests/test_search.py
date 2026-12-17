import pytest

from tests.conftest import add_song


def song(title: str, *sections: tuple[str, list[str]]) -> str:
    body = "".join(
        f"\n[{label}]\n" + "".join(f"{line}\n" for line in lines)
        for label, lines in sections
    )
    return f"Title: {title}\n{body}"


def search(client, query: str) -> list[dict]:
    response = client.get("/api/search", params={"q": query})
    assert response.status_code == 200, response.text
    return response.json()


def titles(results: list[dict]) -> list[str]:
    return [result["title"] for result in results]


def marked(result: dict) -> list[str]:
    return [result["line"][start:end] for start, end in result["highlights"]]


@pytest.fixture
def ranked(client):
    """One song for each ranking tier of the query "holy spirit"."""
    for text in (
        song("Zeta typo", ("Verse 1", ["x", "holy spirut come down"])),
        song("Delta any line", ("Verse 1", ["a", "come holy spirit now"])),
        song("Gamma chorus", ("Verse 1", ["b"]), ("Chorus", ["Holy Spirit fall"])),
        song("Holy Spirit Rain", ("Verse 1", ["c"])),
        song("Holy Spirit", ("Verse 1", ["d"])),
    ):
        add_song(client, text)
    return client


def test_ranking_order(ranked):
    results = search(ranked, "holy spirit")
    assert titles(results) == [
        "Holy Spirit",
        "Holy Spirit Rain",
        "Gamma chorus",
        "Delta any line",
        "Zeta typo",
    ]
    assert [r["match"] for r in results] == [
        "title",
        "title_prefix",
        "first_line",
        "line",
        "fuzzy",
    ]


def test_result_shows_the_matched_line_highlighted(ranked):
    results = {r["title"]: r for r in search(ranked, "holy spirit")}
    chorus = results["Gamma chorus"]
    assert chorus["line"] == "Holy Spirit fall"
    assert chorus["section_label"] == "Chorus"
    assert marked(chorus) == ["Holy Spirit"]
    assert marked(results["Delta any line"]) == ["holy spirit"]
    assert marked(results["Zeta typo"])[0].startswith("holy spir")


def test_woye_finds_wo_ye(client):
    add_song(client)
    [result] = search(client, "woye")
    assert result["line"] == "Wo yɛ ɔsɔro Nyame"
    assert marked(result) == ["Wo yɛ"]


def test_spaced_query_finds_joined_word_mid_line(client):
    add_song(client, song("J", ("Verse 1", ["a", "Onyame woyɛ kɛse"])))
    [result] = search(client, "wo ye kese")
    assert marked(result) == ["woyɛ kɛse"]


def test_three_as_e_setting(client):
    add_song(client)
    [result] = search(client, "y3da wo ase")
    assert result["title"] == "Yɛda wo ase"
    assert result["match"] == "title"
    client.patch("/api/settings", json={"three_as_e": False})
    assert [r["match"] for r in search(client, "y3da wo ase")] in (
        [],
        ["fuzzy"],
        ["name"],
    )
    assert search(client, "y3d") == []


def test_chorus_line_without_special_letters(client):
    add_song(client)
    [result] = search(client, "osoro nyame yeda")
    assert result["line"] == "Ɔsɔro Nyame, yɛda wo ase"
    assert result["section_label"] == "Chorus"
    assert marked(result) == ["Ɔsɔro Nyame, yɛda"]


def test_ewe_letters(client):
    add_song(client)
    assert marked(search(client, "mawu fe nko")[0]) == ["Mawu ƒe ŋkɔ"]
    assert marked(search(client, "de vo ge")[0]) == ["Ɖe ʋɔ ɣe"]


def test_words_in_any_order_are_each_highlighted(client):
    add_song(client, song("N", ("Verse 1", ["a", "Wo yɛ ɔsɔro Nyame"])))
    [result] = search(client, "nyame wo")
    assert marked(result) == ["Wo", "Nyame"]


def test_tone_marks_highlight_whole_letter(client):
    add_song(client, song("T", ("Verse 1", ["Mɛ́da n'ase"])))
    assert marked(search(client, "meda")[0]) == ["Mɛ́da"]


@pytest.mark.parametrize(
    ("query", "title"),
    [
        ("amzing grace", "Amazing Grace"),
        ("blesed assurence", "Blessed Assurance"),
        ("foretaste of glory", "Blessed Assurance"),
        ("trials and temtations", "What a Friend We Have in Jesus"),
        ("ten thousand yeras", "Amazing Grace"),
        ("mystory", "Blessed Assurance"),
        ("friend we have", "What a Friend We Have in Jesus"),
        ("a wretch like", "Amazing Grace"),
    ],
)
def test_seeded_queries(seeded, query, title):
    assert search(seeded, query)[0]["title"] == title


def test_one_result_per_song(seeded):
    results = search(seeded, "the")
    assert len(titles(results)) == len(set(titles(results)))


@pytest.mark.parametrize("query", ["a", "wo", "ɛ", "gr"])
def test_very_short_queries(seeded, query):
    search(seeded, query)


@pytest.mark.parametrize(
    "query",
    ['"', "a*", "NEAR(a b)", "AND OR NOT", "'; DROP TABLE songs;--", "^:-()", "   "],
)
def test_query_syntax_is_harmless(seeded, query):
    search(seeded, query)
    assert len(seeded.get("/api/songs").json()) == 3


def test_nothing_found(seeded):
    assert search(seeded, "zzzzqqqq") == []
    assert search(seeded, "") == []


def test_index_follows_edits(client):
    created = add_song(client)
    client.put(
        f"/api/songs/{created['id']}",
        json={"text": "Title: Ayeyi\n\nfoforo\n", "status": "approved"},
    )
    assert search(client, "hallelujah") == []
    assert titles(search(client, "foforo")) == ["Ayeyi"]


def test_title_match_not_crowded_out(client):
    for number in range(60):
        add_song(client, song(f"Song {number}", ("Verse 1", ["x", "yesu yesu"])))
    add_song(client, song("Yesu", ("Verse 1", ["y"])))
    assert search(client, "yesu")[0]["title"] == "Yesu"


def test_songs_can_be_listed_by_when_they_were_added(client):
    from tests.conftest import add_song

    old = add_song(client, "Title: Old song\n\n[Verse 1]\nOld words here\n")
    new = add_song(client, "Title: New song\n\n[Verse 1]\nNew words here\n")
    db = client.app.state.services.db
    db.execute("UPDATE songs SET created_at = ? WHERE id = ?", ["2020-01-01T00:00:00.000Z", old["id"]])
    everything = client.get("/api/songs").json()
    assert {s["id"] for s in everything} == {old["id"], new["id"]} and "created_at" in everything[0]
    recent = client.get("/api/songs", params={"since": "2024-01-01T00:00:00.000Z"}).json()
    assert [s["id"] for s in recent] == [new["id"]]
    assert client.get("/api/songs", params={"since": "2024-01-01"}).status_code == 200
    assert client.get("/api/songs", params={"since": "yesterday"}).status_code == 422
