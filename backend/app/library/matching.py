"""How well do some typed or heard words match a song's lyrics?

Also turns plain lyrics from an online service into a Song. No network here.
"""

import re
from pathlib import PurePath

from rapidfuzz import fuzz

from app.library.normalize import compact, normalize_query
from app.library.parser import (
    ParseError,
    Section,
    Song,
    parse_section_header,
    parse_song,
    read_headers,
)
from app.library.search import highlight

STRONG, POSSIBLE = 75, 45
WINDOW = 3  # heard words compared at a time
MIN_TITLE_HEARD = 12  # letters in a title that proves a song when it is heard
MIN_WINDOWS_FOUND = 2  # one shared phrase is not enough to name a song
# Words that appear in nearly every song; a phrase of them proves nothing.
_COMMON = frozenset(
    "a am an and are as at be but by can do for from god i in is it lord me my "
    "no of oh on or our so that the there this to we will with yeah you your".split()
)

# "(Chorus)", "Chorus:", "Verse 2" and so on, written on a line of their own.
_HEADING = re.compile(
    r"^[\[(]?\s*(verse|chorus|refrain|pre-?\s?chorus|bridge|vamp|tag|intro|outro|"
    r"ending)\s*(\d*)\s*[\])]?\s*:?$",
    re.I,
)
_TIMESTAMP = re.compile(r"^(\[\d+:\d+(\.\d+)?\]\s*)+")
# Only in brackets, or after "official" and the like: "Video" can be a real word.
_VIDEO_WORDS = re.compile(
    r"\s*[(\[]\s*(?:official\s+)?(?:music\s+|lyrics?\s+)?(?:video|audio)\s*[)\]]"
    r"|\s*\b(?:official\s+(?:music\s+|lyrics?\s+)?|lyrics?\s+)(?:video|audio)\b",
    re.I,
)


def confidence(score: int) -> str:
    if score >= STRONG:
        return "strong"
    return "possible" if score >= POSSIBLE else "weak"


def score_match(query: str, title: str, lyrics: str) -> int:
    """0 to 100: how much of `query` is found in the song.

    Long queries (heard singing) are compared three words at a time, so that
    some wrongly heard words do not hide an otherwise clear match.
    """
    words = normalize_query(query).split()
    joined = "".join(words)
    if len(joined) < 3:
        return 0
    song, name = compact(lyrics), compact(title)
    if len(words) <= WINDOW + 1:
        if joined in song or joined in name:
            return 100
        # A text much shorter than the query would score high by accident.
        texts = [t for t in (song, name) if len(t) >= 0.8 * len(joined)]
        best = max((fuzz.partial_ratio(joined, t) for t in texts), default=0)
        return round(best) if best >= 80 else 0
    pieces = [words[i : i + WINDOW] for i in range(len(words) - WINDOW + 1)]
    # A phrase made only of everyday words could match any song.
    pieces = [p for p in pieces if sum(w not in _COMMON for w in p) >= 2]
    windows = ["".join(p) for p in pieces]
    if not windows:
        return 0
    found = sum(
        1
        for window in windows
        if window in song
        or window in name
        or (len(window) >= 8 and fuzz.partial_ratio(window, song) >= 87)
    )
    score = round(100 * found / len(windows))
    if found < MIN_WINDOWS_FOUND:
        score = min(score, POSSIBLE - 5)  # too little evidence to trust
    # A long title heard whole. Short ones ("Thank You") are common phrases.
    if len(name) >= MIN_TITLE_HEARD and name in joined:
        score = max(score, 80)
    return score


def best_line(query: str, lyrics: str) -> tuple[str, list[list[int]]]:
    """The lyric line that best explains a match, with the part to highlight."""
    words = [w for w in normalize_query(query).split() if len(w) > 1]
    joined = "".join(words)
    lines = [line.strip() for line in lyrics.splitlines() if line.strip()]
    if not words or not lines:
        return (lines[0] if lines else ""), []

    def rank(line: str) -> tuple[int, float]:
        text = compact(line)
        shared = sum(len(w) for w in words if w in text)
        return shared, fuzz.partial_ratio(joined, text) if text else 0

    line = max(lines, key=rank)
    shared, closeness = rank(line)
    if not shared and closeness < 80:
        return lines[0], []
    return line, highlight(line, words, joined)


def clean_title(title: str) -> str:
    """Remove "Official Video" and similar from titles of uploaded songs."""
    cleaned = _VIDEO_WORDS.sub("", title)
    parts = [p.strip(" -–") for p in cleaned.split("|")]
    return " ".join(next((p for p in parts if p), title).split())


def song_from_lyrics(
    title: str, artist: str | None, lyrics: str, credit: str | None = None
) -> Song:
    """Split plain lyrics into sections. Blank lines separate verses."""
    sections: list[Section] = []
    current: Section | None = None
    verses = 0
    for raw in lyrics.splitlines():
        line = _TIMESTAMP.sub("", raw.strip()).strip()
        heading = _HEADING.match(line)
        if heading:
            name = heading.group(1).lower()
            name = {"refrain": "chorus", "outro": "ending"}.get(name, name)
            current = parse_section_header(f"[{name} {heading.group(2)}]".strip())
            sections.append(current)
        elif not line:
            if current and current.lines:
                current = None
        else:
            if parse_section_header(line):  # keep "[x2]" as words, not a section
                line = f"({line.strip('[] ')})"
            if current is None:
                verses += 1
                current = Section("verse", f"Verse {verses}", [], verses)
                sections.append(current)
            current.lines.append(line)
    return Song(
        title=" ".join(title.split()) or "Untitled",
        artist=" ".join(artist.split()) if artist else None,
        credit=credit,
        sections=[s for s in sections if s.lines],
    )


def song_from_file(name: str, text: str) -> Song:
    """A song from a .txt file. Without a "Title:" line, the file name is used.

    Headings may be written [Chorus] or simply "Chorus:".
    """
    text = text.lstrip("\ufeff")
    if not re.search(r"^\s*title\s*:\s*\S", text[:2000], re.I | re.M):
        stem = " ".join(PurePath(name).stem.replace("_", " ").split())
        text = f"Title: {stem or 'Untitled'}\n{text.lstrip()}"
    details, body = read_headers(text)
    if any(parse_section_header(line) for line in body):
        song = parse_song(text)
    else:
        song = song_from_lyrics(details.title, details.artist, "\n".join(body))
        song.languages, song.credit = details.languages, details.credit
        song.order = details.order
    if not any(section.lines for section in song.sections):
        raise ParseError("The file has no lyrics.")
    return song
