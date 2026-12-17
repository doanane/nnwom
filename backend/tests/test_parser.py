import pytest

from app.library.parser import (
    ParseError,
    Section,
    Song,
    build_slides,
    export_song,
    parse_song,
    resolve_order,
)

AMAZING_GRACE = """\
Title: Amazing Grace
Artist: John Newton
Language: english
Order: V1 V2 V3

[Verse 1]
Amazing grace, how sweet the sound
That saved a wretch like me
I once was lost, but now am found
Was blind, but now I see

[Verse 2]
'Twas grace that taught my heart to fear
And grace my fears relieved

[Verse 3]
Through many dangers, toils and snares
I have already come
"""

MIXED = """\
Title: Yɛda wo ase
Language: twi, english
Credit: Traditional
Order: V1 C V2 C B C

[Verse 1]
Yɛda wo ase, Awurade
Wo yɛ ɔsɔro Nyame

[Chorus]
Hallelujah, Hallelujah
Ɔsɔro Nyame, yɛda wo ase
We thank you, Lord

[Verse 2]
Mawu ƒe ŋkɔ
Ɖe ʋɔ ɣe

[Bridge]
Wo ara ne Nyame
"""


# ---- headers


def test_headers():
    song = parse_song(AMAZING_GRACE)
    assert song.title == "Amazing Grace"
    assert song.artist == "John Newton"
    assert song.languages == ["english"]
    assert song.order == "V1 V2 V3"
    assert song.credit is None


def test_title_only():
    song = parse_song("Title: Test\n\nline one\n")
    assert song.title == "Test"
    assert song.artist is None
    assert song.languages == []
    assert song.order is None


def test_header_keys_case_insensitive_and_languages_list():
    song = parse_song("TITLE: X\nlanguages: Twi, English ,  ga\n\nhello\n")
    assert song.title == "X"
    assert song.languages == ["twi", "english", "ga"]


def test_missing_title_raises():
    with pytest.raises(ParseError):
        parse_song("Artist: Someone\n\n[Verse]\nline\n")
    with pytest.raises(ParseError):
        parse_song("Title:   \n\nline\n")
    with pytest.raises(ParseError):
        parse_song("")


def test_leading_blank_lines_and_bom_ok():
    song = parse_song("﻿\n\nTitle: X\n\nline\n")
    assert song.title == "X"


# ---- sections


def test_sections_with_headers():
    song = parse_song(MIXED)
    assert [(s.type, s.label) for s in song.sections] == [
        ("verse", "Verse 1"),
        ("chorus", "Chorus"),
        ("verse", "Verse 2"),
        ("bridge", "Bridge"),
    ]
    assert song.sections[1].lines == [
        "Hallelujah, Hallelujah",
        "Ɔsɔro Nyame, yɛda wo ase",
        "We thank you, Lord",
    ]


def test_lyrics_kept_exactly_as_written():
    song = parse_song(MIXED)
    assert song.sections[2].lines == ["Mawu ƒe ŋkɔ", "Ɖe ʋɔ ɣe"]


@pytest.mark.parametrize(
    ("header", "type_", "label", "number"),
    [
        ("[verse 1]", "verse", "Verse 1", 1),
        ("[VERSE2]", "verse", "Verse 2", 2),
        ("[ Chorus ]", "chorus", "Chorus", None),
        ("[Chorus 2]", "chorus", "Chorus 2", 2),
        ("[Pre-chorus]", "pre-chorus", "Pre-chorus", None),
        ("[pre chorus]", "pre-chorus", "Pre-chorus", None),
        ("[Prechorus 1]", "pre-chorus", "Pre-chorus 1", 1),
        ("[Bridge]", "bridge", "Bridge", None),
        ("[vamp]", "vamp", "Vamp", None),
        ("[Tag]", "tag", "Tag", None),
        ("[Intro]", "intro", "Intro", None),
        ("[Ending]", "ending", "Ending", None),
        ("[Response]", "other", "Response", None),
    ],
)
def test_section_header_variants(header, type_, label, number):
    song = parse_song(f"Title: X\n\n{header}\nline\n")
    section = song.sections[0]
    assert (section.type, section.label, section.number) == (type_, label, number)


def test_no_headers_blank_lines_make_verses():
    song = parse_song("Title: X\n\na\nb\n\n\nc\n\nd\ne\n")
    assert [(s.label, s.lines) for s in song.sections] == [
        ("Verse 1", ["a", "b"]),
        ("Verse 2", ["c"]),
        ("Verse 3", ["d", "e"]),
    ]


def test_headers_and_body_without_blank_line():
    song = parse_song("Title: X\n[Chorus]\nla la\n")
    assert song.sections[0].label == "Chorus"
    assert song.sections[0].lines == ["la la"]


def test_blank_lines_inside_headed_section_ignored():
    song = parse_song("Title: X\n\n[Verse 1]\na\n\nb\n\n[Chorus]\nc\n")
    assert song.sections[0].lines == ["a", "b"]


def test_lines_before_first_header_become_verse():
    song = parse_song("Title: X\n\nintro line\n\n[Chorus]\nc\n")
    assert [(s.label, s.lines) for s in song.sections] == [
        ("Verse", ["intro line"]),
        ("Chorus", ["c"]),
    ]


def test_whitespace_trimmed_and_crlf():
    song = parse_song("Title: X  \r\n\r\n[Verse 1]\r\n   a   \r\n")
    assert song.title == "X"
    assert song.sections[0].lines == ["a"]


def test_empty_section_kept():
    song = parse_song("Title: X\n\n[Intro]\n\n[Verse 1]\na\n")
    assert song.sections[0].label == "Intro"
    assert song.sections[0].lines == []


# ---- round trip


@pytest.mark.parametrize("text", [AMAZING_GRACE, MIXED])
def test_round_trip_canonical_text(text):
    assert export_song(parse_song(text)) == text


def test_round_trip_song_object():
    song = Song(
        title="T",
        artist="A",
        languages=["ga", "english"],
        credit="c",
        order="C V1",
        sections=[
            Section("verse", "Verse 1", ["one", "two"], 1),
            Section("chorus", "Chorus", ["ɛ ɔ ŋ"]),
            Section("other", "Response", ["amen"]),
        ],
    )
    assert parse_song(export_song(song)) == song


def test_export_is_stable_for_messy_input():
    messy = "\n title: X\nlanguage: Twi\n\na\nb\n\n[chorus]\n c \n"
    once = export_song(parse_song(messy))
    assert export_song(parse_song(once)) == once
    assert once == "Title: X\nLanguage: twi\n\n[Verse]\na\nb\n\n[Chorus]\nc\n"


def test_export_headerless_song_adds_verse_headers():
    text = "Title: X\n\na\n\nb\n"
    assert export_song(parse_song(text)) == (
        "Title: X\n\n[Verse 1]\na\n\n[Verse 2]\nb\n"
    )


# ---- order


def test_resolve_order_with_repeats():
    song = parse_song(MIXED)
    assert resolve_order(song) == ([0, 1, 2, 1, 3, 1], [])


def test_resolve_order_unknown_tokens():
    song = parse_song(MIXED)
    song.order = "V1 X9 C V7"
    assert resolve_order(song) == ([0, 1], ["X9", "V7"])


def test_resolve_order_codes_and_labels():
    text = (
        "Title: X\nOrder: I PC VP T E Response verse1 pre-chorus\n\n"
        "[Verse]\na\n[Intro]\nb\n[Pre-chorus]\nc\n[Vamp]\nd\n"
        "[Tag]\ne\n[Ending]\nf\n[Response]\ng\n"
    )
    assert resolve_order(parse_song(text)) == ([1, 2, 3, 4, 5, 6, 0, 2], [])


def test_resolve_order_numbered_choruses():
    text = "Title: X\nOrder: C2 C1 C\n\n[Chorus 1]\na\n[Chorus 2]\nb\n"
    assert resolve_order(parse_song(text))[0] == [1, 0, 0]


def test_no_order_uses_written_order():
    song = parse_song(AMAZING_GRACE)
    song.order = None
    assert resolve_order(song) == ([0, 1, 2], [])


# ---- slides


def test_slides_two_lines_default():
    song = parse_song(AMAZING_GRACE)
    slides = build_slides(song)
    assert [s.lines for s in slides] == [
        ["Amazing grace, how sweet the sound", "That saved a wretch like me"],
        ["I once was lost, but now am found", "Was blind, but now I see"],
        ["'Twas grace that taught my heart to fear", "And grace my fears relieved"],
        ["Through many dangers, toils and snares", "I have already come"],
    ]
    assert [s.index for s in slides] == [0, 1, 2, 3]
    assert [s.section_label for s in slides] == [
        "Verse 1",
        "Verse 1",
        "Verse 2",
        "Verse 3",
    ]
    assert [s.first_line for s in slides] == [0, 2, 0, 0]


def test_slide_never_spans_sections():
    song = parse_song(MIXED)
    slides = build_slides(song, use_order=False)
    # Chorus has 3 lines -> 2 + 1
    assert [(s.section_label, len(s.lines)) for s in slides] == [
        ("Verse 1", 2),
        ("Chorus", 2),
        ("Chorus", 1),
        ("Verse 2", 2),
        ("Bridge", 1),
    ]


def test_slides_follow_order():
    song = parse_song(MIXED)
    labels = [s.section_label for s in build_slides(song, lines_per_slide=4)]
    assert labels == ["Verse 1", "Chorus", "Verse 2", "Chorus", "Bridge", "Chorus"]


def test_order_that_resolves_to_nothing_falls_back():
    song = parse_song(MIXED)
    song.order = "Z9"
    assert len(build_slides(song, lines_per_slide=4)) == 4


@pytest.mark.parametrize("n", [1, 2, 3, 4, 5])
def test_lines_per_slide_range(n):
    song = parse_song(AMAZING_GRACE)
    slides = build_slides(song, lines_per_slide=n)
    assert all(1 <= len(s.lines) <= n for s in slides)
    assert sum(len(s.lines) for s in slides) == 8


@pytest.mark.parametrize("n", [0, 6])
def test_lines_per_slide_out_of_range(n):
    with pytest.raises(ValueError):
        build_slides(parse_song(AMAZING_GRACE), lines_per_slide=n)


def test_empty_section_has_no_slides():
    song = parse_song("Title: X\n\n[Intro]\n\n[Verse 1]\na\n")
    slides = build_slides(song)
    assert len(slides) == 1
    assert slides[0].section_index == 1
