"""Verses that open in capitals ("THE BOOK of the genealogy…") are written as ordinary sentences.

Some Bibles print the first words of a chapter or paragraph in capitals. On the screen that looks
like shouting, so those words become "The book of the genealogy…". A word keeps its capital where
the same Bible capitalises it in the middle of a sentence far more often than not: God, Lord, Jesus."""

import re

OPENING = re.compile(r"^([^A-Za-z]*)((?=[AIO]\W+[A-Z]{2}|[A-Z]{2})(?:(?:[A-Z]{2,}|[AIO])\b[^A-Za-z]*)+)(?=[a-z]|\s|$)")
WORD = re.compile(r"[A-Za-z]+")
SPACE_BEFORE = re.compile(r"\s+([,.;:!?])")


def _counts(books: list[dict]) -> tuple[dict[str, int], dict[str, int]]:
    """How often each word is capitalised in the middle of a sentence, and how often it is not."""
    capital: dict[str, int] = {}
    small: dict[str, int] = {}
    for book in books:
        for chapter in book["chapters"]:
            for verse in chapter:
                previous = ""
                for match in WORD.finditer(verse):
                    word = match.group()
                    start = verse[: match.start()].rstrip()
                    if start and start[-1] not in ".?!:":
                        if word[0].isupper() and word[1:].islower():
                            capital[word.lower()] = capital.get(word.lower(), 0) + 1
                        elif word.islower():
                            small[word] = small.get(word, 0) + 1
                    previous = word
    return capital, small


def _sentence(run: str, capital: dict[str, int], small: dict[str, int]) -> str:
    out = []
    at = 0
    first = True
    for match in WORD.finditer(run):
        out.append(run[at : match.start()])
        word = match.group().lower()
        after_stop = not first and run[:match.start()].rstrip()[-1:] in ".?!"
        if first or after_stop or word in ("i", "o") or capital.get(word, 0) > small.get(word, 0):
            word = word.capitalize()
        out.append(word)
        at = match.end()
        first = False
    out.append(run[at:])
    return "".join(out)


def close_up(books: list[dict]) -> None:
    """Take the stray space out of "the LORD , that" (small capitals leave one before the comma)."""
    for book in books:
        for chapter in book["chapters"]:
            for number, verse in enumerate(chapter):
                if " " in verse and SPACE_BEFORE.search(verse):
                    chapter[number] = SPACE_BEFORE.sub(r"\1", verse)


def tidy(books: list[dict]) -> bool:
    """Rewrite verses that start in capitals, in place. True when anything changed."""
    wanted = any(OPENING.match(verse) for book in books for chapter in book["chapters"] for verse in chapter)
    if not wanted:
        return False
    capital, small = _counts(books)
    changed = False
    for book in books:
        for chapter in book["chapters"]:
            for number, verse in enumerate(chapter):
                found = OPENING.match(verse)
                if not found:
                    continue
                run = found.group(2)
                chapter[number] = found.group(1) + _sentence(run, capital, small) + verse[found.end():]
                changed = True
    return changed
