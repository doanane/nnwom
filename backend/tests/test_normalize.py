import pytest

from app.library.normalize import compact, normalize, normalize_query, query_matches

# ---- required by the brief (section 7)


def test_twi_open_e():
    assert normalize("Yɛda wo ase") == "yeda wo ase"


def test_uppercase_open_o():
    assert normalize("ƆSƆRO") == "osoro"


def test_ewe_hooked_f():
    assert normalize("Mawu ƒe") == "mawu fe"


def test_woye_finds_wo_ye():
    assert query_matches("woye", "Wo yɛ Nyankopɔn")


def test_three_as_e_finds_yeda():
    assert query_matches("y3da wo ase", "Yɛda wo ase")


# ---- letter mapping


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("ɛ Ɛ", "e e"),
        ("ɔ Ɔ", "o o"),
        ("ŋ Ŋ", "n n"),
        ("ƒ Ƒ", "f f"),
        ("ʋ Ʋ", "v v"),
        ("ɖ Ɖ", "d d"),
        ("ɣ Ɣ", "g g"),
        ("Ŋkɔso", "nkoso"),
        ("Ɖe ʋɔ ɣe", "de vo ge"),
    ],
)
def test_special_letters(text, expected):
    assert normalize(text) == expected


# ---- combining marks, punctuation, whitespace


def test_tone_marks_removed():
    # ɛ with a combining acute, ɔ with a nasal tilde, precomposed é
    assert normalize("ɛ́ ɔ̃ é à") == "e o e a"


def test_decomposed_input_same_as_precomposed():
    assert normalize("é") == normalize("é") == "e"


def test_punctuation_becomes_space():
    assert normalize("Hallelujah!Amen, (x2)") == "hallelujah amen x2"


def test_apostrophe_and_dashes():
    assert normalize("M'akoma — me-ani") == "m akoma me ani"


def test_whitespace_collapsed():
    assert normalize("  Wo   yɛ\t\nkɛse  ") == "wo ye kese"


def test_empty_and_punctuation_only():
    assert normalize("") == ""
    assert normalize("...!?") == ""


def test_digits_kept():
    assert normalize("Verse 3") == "verse 3"


# ---- compact


def test_compact_joins_spacing_variants():
    assert compact("woyɛ") == compact("wo yɛ") == "woye"


# ---- queries


def test_three_as_e_only_between_letters():
    assert normalize_query("y3da") == "yeda"
    assert normalize_query("verse 3") == "verse 3"
    assert normalize_query("3 times") == "3 times"
    assert normalize_query("w3 y3 k3se") == "w3 y3 kese"


def test_three_as_e_can_be_turned_off():
    assert normalize_query("y3da", three_as_e=False) == "y3da"
    assert not query_matches("y3da wo ase", "Yɛda wo ase", three_as_e=False)


def test_query_words_in_any_spacing():
    assert query_matches("wo ye", "Woyɛ ɔsɔro")
    assert query_matches("Osoro", "ƆSƆRO NYAME")


def test_query_word_prefix():
    assert query_matches("yed wo", "Yɛda wo ase")


def test_query_words_out_of_order():
    assert query_matches("ase yeda", "Yɛda wo ase")


def test_query_no_match():
    assert not query_matches("amazing", "Yɛda wo ase")
    assert not query_matches("", "Yɛda wo ase")
    assert not query_matches("!!", "Yɛda wo ase")
