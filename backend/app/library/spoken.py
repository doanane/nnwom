"""Find a Bible place in spoken words: "Exodus chapter 5 verse 2", "first John three sixteen".

The words come from speech recognition, so numbers may be digits ("5") or words ("five"),
and the place may be wrapped in other talk. The last complete place in the words wins."""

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


def _book_at(items: list[Item], i: int) -> tuple[str, int] | None:
    """The book named at items[i], as (name, the index after it)."""
    numbered = items[i][0] in ("n", "o") and items[i][1] in (1, 2, 3)
    start = i + 1 if numbered else i
    # up to three words: "song of solomon", "first corinthians"
    for length in (3, 2, 1):
        parts = items[start : start + length]
        if len(parts) < length or any(kind != "w" for kind, _ in parts):
            continue
        key = "".join(str(v) for _, v in parts)
        if numbered:
            name = _NAMES.get(f"{items[i][1]}{key}")
            if name and name[0] == str(items[i][1]):
                return name, start + length
        else:
            name = _NAMES.get(key)
            if name and name[0] not in "123":
                return name, start + length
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
    """The last complete place in `text`, or None.

    Returns {"book", "chapter", "first", "last", "q"}. A chapter alone ("Psalm 23") is not
    complete: speech that stops there is waiting for a verse."""
    items = _items(text)
    found: dict | None = None
    i = 0
    while i < len(items):
        book = _book_at(items, i)
        if not book:
            i += 1
            continue
        name, j = book
        j = _skip(items, j, SKIP | CHAPTER)
        chapter = _number_item(items, j)
        verse_word = j < len(items) and items[j][0] == "w" and items[j][1] in VERSE
        if name in ONE_CHAPTER and (verse_word or not chapter):
            chapter_n, k = 1, j
        elif chapter:
            chapter_n, k = chapter
        else:
            i += 1
            continue
        k = _skip(items, k, VERSE | {"colon", "dot", "point", "comma"})
        first = _number_item(items, k)
        if not first or not (1 <= chapter_n <= 150) or not (1 <= first[0] <= 176):
            i = max(i + 1, k)
            continue
        first_n, k = first
        last_n = first_n
        m = k
        if m < len(items) and items[m][0] == "w" and items[m][1] in JOIN:
            m = _skip(items, m + 1, VERSE)
            more = _number_item(items, m)
            if more and more[0] > first_n:
                last_n, k = more
        found = {
            "book": name,
            "chapter": chapter_n,
            "first": first_n,
            "last": last_n,
            "q": f"{name} {chapter_n}:{first_n}" + (f"-{last_n}" if last_n > first_n else ""),
        }
        i = max(i + 1, k)
    return found
