"""The gospel catalog: titles and singers of gospel songs that come with the app.

It holds no lyrics. It is used to
  * forgive typing mistakes in a title or a singer's name,
  * keep songs that are not gospel out of online results,
  * notice a song's title among words heard from the singing.
"""

import csv
from dataclasses import dataclass
from pathlib import Path

from rapidfuzz import fuzz

from app.library.matching import clean_title
from app.library.normalize import compact, normalize

FOUND = 80  # name_score needed to count as the song the person meant
MIN_TITLE_HEARD = 8
LOOKUP_TITLE_HEARD = 12  # titles this long are looked up whatever their words
_COMMON = frozenset(
    "a am an and are as at be but by can do for from god i in is it lord me my "
    "no of oh on or our so that the there this to we will with yeah you your".split()
)


@dataclass(frozen=True)
class Entry:
    title: str  # as listed; a medley is "One / Two"
    artist: str
    language: str

    @property
    def names(self) -> list[str]:
        return [p.strip() for p in self.title.split(" / ") if p.strip()]


def name_score(query: str, title: str, artist: str = "") -> int:
    """0 to 100: how well typed words name this song, mistakes forgiven.

    The words may come from the title, the singer, or both.
    """
    words = normalize(query).split()
    joined = "".join(words)
    if len(joined) < 3:
        return 0
    names = [p.strip() for p in title.split(" / ") if p.strip()] or [title]
    best = max(fuzz.ratio(joined, compact(name)) for name in names)
    # Words run together, such as "waymakersinach".
    both = compact(title), compact(artist)
    best = max(
        best,
        fuzz.ratio(joined, both[0] + both[1]),
        fuzz.ratio(joined, both[1] + both[0]),
    )
    tokens = set(normalize(f"{title} {artist}").split())
    found = []
    for word in words:
        if word in tokens:
            found.append(100)
        elif len(word) >= 4:
            found.append(max((fuzz.ratio(word, t) for t in tokens), default=0))
        else:
            return round(best)  # a short word must be right exactly
    if min(found) >= 80:
        # Typing only "love" should not rank a long title like an exact one.
        extra = max(0, len(normalize(names[0]).split()) - len(words))
        best = max(best, sum(found) / len(found) - min(15, 3 * extra))
    return round(best)


class Catalog:
    def __init__(self, path: Path | None = None) -> None:
        self.entries: list[Entry] = []
        if path and path.is_file():
            with path.open(encoding="utf-8", newline="") as file:
                for row in csv.DictReader(file):
                    if row.get("title"):
                        self.entries.append(
                            Entry(row["title"], row["artist"], row.get("language", ""))
                        )
        self._artists = {compact(e.artist) for e in self.entries if e.artist}
        self._titles = {compact(n) for e in self.entries for n in e.names}
        self._by_title = {compact(n): e for e in self.entries for n in e.names}

    def __bool__(self) -> bool:
        return bool(self.entries)

    def find(self, query: str, limit: int = 3) -> list[tuple[Entry, int]]:
        """The listed songs that the typed words most likely mean."""
        scored = [(e, name_score(query, e.title, e.artist)) for e in self.entries]
        scored = [(e, s) for e, s in scored if s >= FOUND]
        scored.sort(key=lambda item: (-item[1], len(item[0].title)))
        return scored[:limit]

    def is_gospel(self, title: str, artist: str, known: set[str] = frozenset()) -> bool:
        """Is this online song by a gospel singer, or a listed gospel title?

        `known` holds more singers: those whose songs the church has saved.
        """
        singer = compact(artist.removesuffix(" - Topic"))
        for other in self._artists | known:
            if singer and len(other) >= 5 and (other in singer or singer in other):
                return True
        name = compact(clean_title(title))
        # A title shared with other kinds of songs ("Home") needs the singer too.
        return name in self._titles and len(normalize(title).split()) >= 2

    def titles_in(self, text: str, limit: int = 4) -> list[Entry]:
        """Listed songs whose whole title is among the typed words of a line."""
        typed = normalize(text).split()
        words = set(typed)
        found = []
        for entry in self.entries:
            for name in entry.names:
                title = normalize(name).split()
                if len("".join(title)) >= 5 and set(title) <= words:
                    found.append((len(title), len(entry.title), entry))
                    break
        found.sort(key=lambda item: (-item[0], item[1]))
        return [entry for _, _, entry in found[:limit]]

    def titles_heard(self, text: str, limit: int = 3) -> list[Entry]:
        """Listed songs whose title seems to be in words heard from singing."""
        heard = compact(text)
        if len(heard) < MIN_TITLE_HEARD:
            return []
        found: dict[str, tuple[Entry, float]] = {}
        for key, entry in self._by_title.items():
            words = [w for w in normalize(entry.title).split() if w not in _COMMON]
            # A short title is a common phrase unless it has two uncommon words.
            if len(key) < MIN_TITLE_HEARD:
                continue
            if len(key) < LOOKUP_TITLE_HEARD and len(words) < 2:
                continue
            if key in heard:
                score = 100.0
            elif len(key) >= LOOKUP_TITLE_HEARD:
                score = fuzz.partial_ratio(key, heard, score_cutoff=85)
            else:
                continue
            if score and (entry.title not in found or score > found[entry.title][1]):
                found[entry.title] = (entry, score)
        ranked = sorted(found.values(), key=lambda i: (-i[1], -len(i[0].title)))
        return [entry for entry, _ in ranked[:limit]]
