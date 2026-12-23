"""Find a Bible place in spoken words: "Exodus chapter 5 verse 2", "first John three sixteen".

The words come from speech recognition, so numbers may be digits ("5") or words ("five"),
and the place may be wrapped in other talk. The last complete place in the words wins."""

import difflib
import re

from app.library.bible import ALIASES, _squash
from app.library.bible_import import BOOKS

ONES = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
    "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
    "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
}
TENS = {"twenty": 20, "thirty": 30, "forty": 40, "fourty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}
ORDINALS = {"first": 1, "second": 2, "third": 3, "1st": 1, "2nd": 2, "3rd": 3}
CHAPTER = {"chapter", "chapters", "ch"}
VERSE = {"verse", "verses", "vs", "v", "vers"}
JOIN = {"to", "through", "thru", "until", "till", "and"}
SKIP = {"the", "book", "of", "in", "saint", "st", "a", "at", "from", "see", "turn", "read"}
# Chapters in each book, to tell "John 316" (John 3:16) from a chapter number.
CHAPTERS = [
    50, 40, 27, 36, 34, 24, 21, 4, 31, 24, 22, 25, 29, 36, 10, 13, 10, 42, 150, 31, 12, 8, 66, 52, 5, 48, 12, 14,
    3, 9, 1, 4, 7, 3, 3, 3, 2, 14, 4, 28, 16, 24, 21, 28, 16, 16, 13, 6, 6, 4, 4, 5, 3, 6, 4, 3, 1, 13, 5, 5, 3, 5, 1, 1, 1, 22,
]
ONE_CHAPTER = {"Obadiah", "Philemon", "2 John", "3 John", "Jude"}

# What a person says for a book. Short forms of two letters are left out: "is", "am" and "ex"
# are too common in sentences to mean Isaiah, Amos or Exodus.
_NAMES = {_squash(name): name for name in BOOKS}
_NAMES.update({alias: name for alias, name in ALIASES.items() if len(alias) >= 4 and alias != "song"})
_NAMES.update(
    {
        "psalms": "Psalms", "psalm": "Psalms", "mathew": "Matthew", "matthews": "Matthew",
        "songofsongs": "Song of Solomon", "canticles": "Song of Solomon",
        "revelationofjohn": "Revelation", "revelationofjesuschrist": "Revelation", "revelations": "Revelation",
        "firstcorinthians": "1 Corinthians", "secondcorinthians": "2 Corinthians",
        "hebrew": "Hebrews", "philippian": "Philippians", "thessalonian": "1 Thessalonians",
    }
)

LINKS = {"and", "the", "at", "in", "of", "a", "then", "to", "from"}  # said between a chapter and "verse"

Item = tuple[str, object]  # ("n", 5) or ("w", "exodus")


def _tokens(text: str) -> list[str]:
    text = text.lower().replace("\u2019", "").replace("'", "")
    text = re.sub(r"(?<=\d)\s*[-\u2013\u2014]\s*(?=\d)", " to ", text)  # "5-7" is "5 to 7"
    return re.findall(r"[a-z]+|\d+", text)


def _number(words: list[str], i: int) -> tuple[int, int] | None:
    """A number starting at words[i], as (value, the index after it)."""
    w = words[i]
    if w.isdigit():
        return int(w), i + 1
    if w in ONES and ONES[w] >= 1:
        n, j = ONES[w], i + 1
        if n < 10 and j < len(words) and words[j] == "hundred":
            n, j = n * 100, j + 1
            if j < len(words) and words[j] == "and":
                j += 1
            if j < len(words):
                more = _number(words, j)
                if more and more[0] < 100:
                    return n + more[0], more[1]
            return n, j
        return n, j
    if w in TENS:
        n, j = TENS[w], i + 1
        if j < len(words) and words[j] in ONES and 1 <= ONES[words[j]] <= 9:
            return n + ONES[words[j]], j + 1
        return n, j
    return None


def _items(text: str) -> list[Item]:
    words = _tokens(text)
    out: list[Item] = []
    i = 0
    while i < len(words):
        w = words[i]
        if w in ORDINALS:
            out.append(("o", ORDINALS[w]))
            i += 1
            continue
        found = _number(words, i)
        if found:
            out.append(("n", found[0]))
            i = found[1]
        else:
            out.append(("w", w))
            i += 1
    return out


_FILLER = SKIP | CHAPTER | VERSE | JOIN | set(ONES) | set(TENS) | {"then", "that", "there", "their", "these", "those", "hundred"}
_SQUASHED = sorted({k for k in _NAMES if len(k) >= 5 and not k[0].isdigit()})
_NUMBERED = sorted({k for k in _NAMES if k[0].isdigit() and len(k) >= 6})


def sound(word: str) -> str:
    """How a word sounds, roughly: letters that sound alike are one, vowels after the first go."""
    w = word.lower()
    for a, b in (("tion", "sn"), ("sion", "sn"), ("shun", "sn"), ("ph", "f"), ("ck", "k"), ("sch", "sk"), ("ch", "k"), ("kn", "n"), ("wr", "r"), ("gh", ""), ("th", "t"), ("sh", "s"), ("x", "ks"), ("q", "k"), ("z", "s"), ("v", "f"), ("w", "u")):
        w = w.replace(a, b)
    w = "".join("s" if c == "c" and (i + 1 < len(w) and w[i + 1] in "eiy") else "k" if c == "c" else c for i, c in enumerate(w))
    w = "".join(c for c in w if c != "h" or False)
    keep = w[:1] + "".join(c for c in w[1:] if c not in "aeiouy")
    return "".join(c for i, c in enumerate(keep) if i == 0 or c != keep[i - 1])


def _score(word: str, name: str) -> float:
    """How near a said word is to a book name: spelling and sound together, 0 to 1."""
    spelt = difflib.SequenceMatcher(None, word, name).ratio()
    heard = difflib.SequenceMatcher(None, sound(word), sound(name)).ratio()
    return max(spelt, 0.5 * spelt + 0.5 * heard if spelt >= 0.6 else 0)


def _fuzzy(word: str, numbered: str = "") -> str | None:
    """A book said badly ("galations", "philipians", "ephesions"): the nearest name, or None."""
    if len(word) < 5 or word in _FILLER:
        return None
    pool = [k[1:] for k in _NUMBERED if k[0] == numbered] if numbered else _SQUASHED
    best, top = None, 0.0
    for name in pool:
        got = _score(word, name)
        if got > top:
            best, top = name, got
    return (numbered + best) if best and top >= 0.8 else None


def _book_at(items: list[Item], i: int) -> tuple[str, int, bool] | None:
    """The book named at items[i], as (name, the index after it, whether it was a near miss)."""
    numbered = items[i][0] in ("n", "o") and items[i][1] in (1, 2, 3)
    start = i + 1 if numbered else i
    prefix = str(items[i][1]) if numbered else ""
    # up to three words: "song of solomon", "first corinthians"
    for length in (3, 2, 1):
        parts = items[start : start + length]
        if len(parts) < length or any(kind != "w" for kind, _ in parts):
            continue
        key = "".join(str(v) for _, v in parts)
        name = _NAMES.get(prefix + key)
        if name and (name[0] == prefix if numbered else name[0] not in "123"):
            return name, start + length, False
    if start < len(items) and items[start][0] == "w":
        near = _fuzzy(str(items[start][1]), prefix)
        name = _NAMES.get(near) if near else None
        if name:
            return name, start + 1, True
    return None


def _number_item(items: list[Item], i: int) -> tuple[int, int] | None:
    if i < len(items) and items[i][0] in ("n", "o"):
        return int(items[i][1]), i + 1  # type: ignore[arg-type]
    return None


def _skip(items: list[Item], i: int, words: set[str]) -> int:
    while i < len(items) and items[i][0] == "w" and items[i][1] in words:
        i += 1
    return i


def spoken_reference(text: str) -> dict | None:
    """The last place named in `text`, or None.

    Returns {"book", "chapter", "first", "last", "q", "implied"}. With a chapter and no verse
    ("Psalm 23") the place is verse 1 and `implied` is True. "John 316" is John 3:16."""
    items = _items(text)
    names = list(BOOKS)
    found: dict | None = None
    i = 0
    while i < len(items):
        book = _book_at(items, i)
        if not book:
            i += 1
            continue
        name, j, near = book
        limit = CHAPTERS[names.index(name)]
        before = j
        j = _skip(items, j, SKIP | CHAPTER)
        told = any(items[x][0] == "w" and items[x][1] in CHAPTER for x in range(before, j))  # "chapter" was said
        chapter = _number_item(items, j)
        verse_word = j < len(items) and items[j][0] == "w" and items[j][1] in VERSE
        if name in ONE_CHAPTER and (verse_word or not chapter):
            chapter_n, k = 1, j
        elif chapter:
            chapter_n, k = chapter
        else:
            i += 1
            continue
        glued = None
        if name in ONE_CHAPTER and chapter and not verse_word and chapter_n > 1:
            chapter_n, glued = 1, chapter_n  # "Jude 5" is verse 5 of the only chapter
        follows = k < len(items) and (items[k][0] in ("n", "o") or (items[k][0] == "w" and items[k][1] in VERSE))
        if glued is None and chapter_n > limit and not follows:
            digits = str(chapter_n)  # "316" is chapter 3, verse 16
            for cut in (len(digits) - 2, len(digits) - 1):
                if cut >= 1 and 1 <= int(digits[:cut]) <= limit and int(digits[cut:]) >= 1:
                    chapter_n, glued = int(digits[:cut]), int(digits[cut:])
                    break
        if not 1 <= chapter_n <= limit:
            i += 1
            continue
        implied = False
        if glued is not None:
            first_n = glued
        else:
            # "Jeremiah 17 and verse 10", "Jeremiah 17 and the verse 10": a link word may come before "verse".
            ahead = k
            while ahead < len(items) and items[ahead][0] == "w" and items[ahead][1] in LINKS:
                ahead += 1
            if ahead < len(items) and items[ahead][0] == "w" and items[ahead][1] in VERSE:
                k = ahead
            k = _skip(items, k, VERSE | {"colon", "dot", "point", "comma"})
            first = _number_item(items, k)
            if first and 1 <= first[0] <= 176:
                first_n, k = first
            else:
                first_n, implied = 1, True
                if near and not told:
                    i += 1  # a badly said book needs its verse too, or ordinary talk would match
                    continue
        last_n = first_n
        m = k
        if not implied and m < len(items) and items[m][0] == "w" and items[m][1] in JOIN:
            m = _skip(items, m + 1, VERSE)
            more = _number_item(items, m)
            if more and more[0] > first_n:
                last_n, k = more
        found = {
            "book": name,
            "chapter": chapter_n,
            "first": first_n,
            "last": last_n,
            "implied": implied,
            "q": f"{name} {chapter_n}:{first_n}" + (f"-{last_n}" if last_n > first_n else ""),
        }
        i = max(i + 1, k)
    return found
