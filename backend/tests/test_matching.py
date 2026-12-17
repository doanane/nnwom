"""Made-up lyrics only: nothing here comes from a real song."""

from app.library.matching import best_line, clean_title, score_match, song_from_lyrics

LYRICS = """\
Morning river singing to the hills
Bright lantern burning in my window
You carry water to the garden

Yɛda wo ase, Awurade
Wo yɛ kɛse"""


def test_exact_words():
    assert score_match("bright lantern burning", "River", LYRICS) == 100
    assert score_match("yeda wo ase", "River", LYRICS) == 100


def test_typed_with_a_mistake_is_still_found():
    assert score_match("brigt lantern", "River", LYRICS) >= 80


def test_heard_words_with_errors_still_score():
    heard = "um morning river singing to the hills bright lantern learning in my"
    assert score_match(heard, "Another", LYRICS) >= 45


def test_unrelated_words_score_low():
    heard = "purple elephants never travel by bicycle on thursday evenings"
    assert score_match(heard, "River", LYRICS) < 20
    assert score_match("zq", "River", LYRICS) == 0


def test_heard_title_counts():
    heard = "we are singing golden harvest all together now friends"
    assert score_match(heard, "Golden Harvest", "different words") >= 80


def test_best_line_is_highlighted():
    line, ranges = best_line("lantern burning", LYRICS)
    assert line == "Bright lantern burning in my window"
    assert [line[a:b] for a, b in ranges] == ["lantern burning"]
    assert best_line("zzzz", LYRICS) == ("Morning river singing to the hills", [])


def test_clean_title():
    assert clean_title("SINGER | MY SONG - OFFICIAL VIDEO | SINGER") == "SINGER"
    assert clean_title("My Song (Official Music Video)") == "My Song"
    assert clean_title("My Song [Lyric Video]") == "My Song"
    assert clean_title("Video Killed It") == "Video Killed It"


def test_blank_lines_make_verses():
    song = song_from_lyrics("  My   Song ", " A ", LYRICS)
    assert (song.title, song.artist) == ("My Song", "A")
    assert [(s.label, len(s.lines)) for s in song.sections] == [
        ("Verse 1", 3),
        ("Verse 2", 2),
    ]
    assert song.sections[1].lines[1] == "Wo yɛ kɛse"


def test_headings_in_many_styles():
    lyrics = "[Verse 1]\na\n\nCHORUS:\nb\n\nc\n(Bridge)\nd\nOutro\ne"
    song = song_from_lyrics("T", "", lyrics)
    assert [(s.label, s.lines) for s in song.sections] == [
        ("Verse 1", ["a"]),
        ("Chorus", ["b"]),
        ("Verse 1", ["c"]),
        ("Bridge", ["d"]),
        ("Ending", ["e"]),
    ]


def test_timestamps_and_stray_brackets():
    song = song_from_lyrics("T", None, "[00:12.50] hello\n[x2]\nworld\n[Verse]\n\n")
    assert [s.lines for s in song.sections] == [["hello", "(x2)", "world"]]
