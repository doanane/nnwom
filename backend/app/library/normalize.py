"""Text normalization for search and matching.

Lyrics are always stored and displayed exactly as written. The functions here
produce a separate, simplified form used only to compare text.
"""

import re
import unicodedata

# Ghanaian letters that are separate letters, not accented ones, so Unicode
# decomposition (NFD) leaves them untouched. We map them ourselves.
_LETTER_MAP = str.maketrans(
    {
        "ɛ": "e",
        "Ɛ": "e",
        "ɔ": "o",
        "Ɔ": "o",
        "ŋ": "n",
        "Ŋ": "n",
        "ƒ": "f",
        "Ƒ": "f",
        "ʋ": "v",
        "Ʋ": "v",
        "ɖ": "d",
        "Ɖ": "d",
        "ɣ": "g",
        "Ɣ": "g",
    }
)

# A "3" typed in place of ɛ, e.g. "y3da". Only between two letters, so real
# numbers like "3 times" or "verse 3" are left alone.
_THREE_AS_E = re.compile(r"(?<=[a-z])3(?=[a-z])")


def normalize(text: str) -> str:
    """Return a lowercase, ASCII-like form of `text` for searching.

    >>> normalize("Yɛda wo ase!")
    'yeda wo ase'
    """
    text = text.lower().translate(_LETTER_MAP)
    decomposed = unicodedata.normalize("NFD", text)
    chars = []
    for ch in decomposed:
        if unicodedata.combining(ch):
            continue  # tone marks, nasal tildes, accents
        chars.append(ch if ch.isalnum() else " ")
    return " ".join("".join(chars).split())


def compact(text: str) -> str:
    """Normalized text with all spaces removed, so "woyɛ" matches "wo yɛ"."""
    return normalize(text).replace(" ", "")


def normalize_with_positions(text: str) -> tuple[str, list[int]]:
    """Like `normalize`, plus the position in `text` of every output character.

    Used to highlight, in the original lyric, the part that matched a search.
    """
    chars: list[str] = []
    positions: list[int] = []
    for index, original in enumerate(text):
        simple = normalize(original).replace(" ", "")
        if simple:
            chars.extend(simple)
            positions.extend([index] * len(simple))
        elif not unicodedata.combining(original) and chars and chars[-1] != " ":
            chars.append(" ")
            positions.append(index)
    return "".join(chars), positions


def normalize_query(query: str, three_as_e: bool = True) -> str:
    """Normalize a search query typed by the operator.

    With `three_as_e` on, a 3 between letters is read as "e" ("y3da" -> "yeda").
    This is applied to queries only, never to stored lyrics.
    """
    text = normalize(query)
    if three_as_e:
        text = _THREE_AS_E.sub("e", text)
    return text


def query_matches(query: str, text: str, three_as_e: bool = True) -> bool:
    """True if `text` contains the query, ignoring special letters and spacing.

    Matches when every query word appears in the text (prefix match per word),
    or when the query with spaces removed appears in the text with spaces
    removed. This is the plain matching rule; ranked search builds on it.
    """
    q = normalize_query(query, three_as_e)
    if not q:
        return False
    norm = normalize(text)
    if norm.replace(" ", "").find(q.replace(" ", "")) >= 0:
        return True
    words = norm.split()
    return all(any(w.startswith(qw) for w in words) for qw in q.split())
