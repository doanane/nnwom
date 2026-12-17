"""Finding songs on the internet. Used only when the operator asks.

LRCLIB (free, no account) searches titles and artists and returns lyrics.
AudD (needs the church's own token) searches by words inside the lyrics, and
recognises a short sound clip of a recording.
"""

import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from collections import Counter
from collections.abc import Callable
from typing import Any

from app.library.catalog import Catalog, Entry
from app.library.matching import STRONG, best_line, clean_title, confidence, score_match
from app.library.normalize import compact, normalize
from app.library.timing import parse_lrc

USER_AGENT = "Nnwom/0.2 (church lyrics projection app)"
LRCLIB = "https://lrclib.net/api/search"
AUDD = "https://api.audd.io/"
TIMEOUT = 12
MAX_QUERIES = 6
MAX_RESULTS = 12
MAX_LISTED = 3  # catalog songs looked up for one search
MIN_HEARD_SCORE = 50
AUDD_HEARD_WORDS = 14
WEB = "https://lite.duckduckgo.com/lite/"  # finds songs by a line of their words
WEB_AGENT = "Mozilla/5.0 (compatible; Nnwom church lyrics projection app)"
MAX_WEB_QUERIES = 5
LINE_FOUND = 60  # score_match needed to say a song contains the typed line
_RESULT = re.compile(r"<a[^>]*class=['\"]result-link['\"][^>]*>(.*?)</a>", re.S)
_BRACKETS = re.compile(r"\[.*?\]|\(.*?\)")
_GOSPELISH = ("gospel", "worship", "praise", "hymn", "christian", "church")
_NOISE = frozenset(
    "lyrics lyric download mp3 video official audio ft feat featuring by and "
    "youtube gospel music new song songs naija african hymns archive simply "
    "with live version mp4 free".split()
)

# Words too common to search for on their own.
_COMMON = frozenset(
    "a am an and are as at be but by can do for from i in is it la me my na no "
    "of oh on or our so that the there this to we will with yeah you your".split()
)


class OnlineError(Exception):
    """A service could not be used. The message is shown to the operator."""


def _open(request: urllib.request.Request) -> Any:
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        if error.code == 429:
            raise OnlineError(
                "The lyrics service is busy. Wait a minute and try again."
            ) from error
        raise OnlineError(f"The online service answered {error.code}.") from error
    except (OSError, ValueError) as error:
        raise OnlineError(
            "Could not reach the internet. Your saved songs still work."
        ) from error


def get_json(url: str, params: dict[str, str]) -> Any:
    request = urllib.request.Request(
        f"{url}?{urllib.parse.urlencode(params)}", headers={"User-Agent": USER_AGENT}
    )
    return _open(request)


def post_file(url: str, fields: dict[str, str], audio: bytes) -> Any:
    boundary = uuid.uuid4().hex
    parts = [
        f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"'
        f"\r\n\r\n{value}\r\n".encode()
        for name, value in fields.items()
    ]
    parts.append(
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
        f'filename="clip.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode()
        + audio
        + f"\r\n--{boundary}--\r\n".encode()
    )
    request = urllib.request.Request(
        url,
        data=b"".join(parts),
        headers={
            "User-Agent": USER_AGENT,
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        },
    )
    return _open(request)


def web_titles(query: str) -> list[str]:
    """Titles of the web pages found for `query` (DuckDuckGo, no account)."""
    request = urllib.request.Request(
        WEB,
        data=urllib.parse.urlencode({"q": query}).encode(),
        headers={"User-Agent": WEB_AGENT},
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            page = response.read().decode("utf-8", "replace")
    except (OSError, ValueError) as error:
        raise OnlineError("The web search could not be reached.") from error
    found = (re.sub(r"<.*?>", "", t) for t in _RESULT.findall(page))
    return [html.unescape(t).strip() for t in found][:10]


def title_query(page_title: str) -> str:
    """A song search from a web page title such as
    "Emmanuel lyrics by Gabriel Eziashi - African Gospel Lyrics"."""
    text = _BRACKETS.sub(" ", html.unescape(page_title)).split("|")[0]
    words = [w for w in normalize(text).split() if w not in _NOISE]
    return " ".join(words[:4])


def phrase_queries(text: str) -> list[str]:
    """Short searches likely to hit a song's title, from many heard words.

    Gospel songs are usually named after a line that is sung again and again, so
    phrases that repeat come first.
    """
    words = normalize(text).split()
    if not words:
        return []
    queries = [" ".join(words)] if len(words) <= 5 else []
    phrases: list[tuple[str, ...]] = []
    for size in (3, 2):
        phrases += [tuple(words[i : i + size]) for i in range(len(words) - size + 1)]
    useful = [p for p in phrases if sum(w not in _COMMON for w in p) >= 2]
    counts = Counter(useful)
    first = {p: useful.index(p) for p in counts}
    ranked = sorted(counts, key=lambda p: (-counts[p], first[p], -len(p)))
    queries += [" ".join(p) for p in ranked]
    return list(dict.fromkeys(queries))[:MAX_QUERIES]


class OnlineFinder:
    def __init__(
        self,
        get: Callable[[str, dict[str, str]], Any] = get_json,
        post: Callable[[str, dict[str, str], bytes], Any] = post_file,
        pause: Callable[[float], None] = time.sleep,
        catalog: Catalog | None = None,
        web: Callable[[str], list[str]] = web_titles,
        sites: Any = None,
    ) -> None:
        self._sites = sites  # gospel lyrics websites; None leaves them out
        self._get = get
        self._post = post
        self._web = web
        self._pause = pause
        # With a catalog, only gospel songs are kept.
        self._catalog = catalog or Catalog()
        self._cache: dict[tuple[str, str], list[dict]] = {}

    def search(
        self,
        text: str,
        heard: bool = False,
        token: str = "",
        known: frozenset[str] = frozenset(),
        everything: bool = False,
    ) -> dict:
        """Songs matching typed words, or words heard from the singing.

        `known` holds the compact names of singers whose songs are saved.
        Only gospel songs are returned, unless `everything` is set.
        """
        found: list[dict] = []
        problems: list[str] = []
        if token:
            try:
                # A short recent piece of heard singing searches best.
                words = " ".join(text.split()[-AUDD_HEARD_WORDS:]) if heard else text
                found += self._audd_lyrics(words, token)
            except OnlineError as error:
                problems.append(f"AudD: {error}")

        def gospel(songs: list[dict]) -> list[dict]:
            if not self._catalog or everything:  # "everything": any kind of song
                return songs
            return [
                s
                for s in songs
                if "name_score" in s
                or s.get("verified")
                or self._catalog.is_gospel(s["title"], s["artist"], known)
            ]

        try:
            if heard:
                found += self._listed_heard(text)
                self._try_queries(text, phrase_queries(text), found, gospel)
            else:
                found += self._listed_typed(text)
                found += self._lrclib(" ".join(text.split()))
                found += self._by_line(text, gospel(found))
                found += self._from_sites(text, problems)
                if not gospel(found) and len(normalize(text).split()) > 3:
                    # Words from inside a song: its title may be among them.
                    self._try_queries(text, phrase_queries(text), found, gospel)
                    heard = True
        except OnlineError as error:
            problems.append(str(error))
        results = self._ranked(text, gospel(found), by_name=not heard)
        if heard:
            results = [r for r in results if r["score"] >= MIN_HEARD_SCORE]
        return {"results": results[:MAX_RESULTS], "problems": problems}

    def _from_sites(self, text: str, problems: list[str]) -> list[dict]:
        """Songs read from the gospel lyrics websites."""
        if not self._sites:
            return []
        key = ("sites", text)
        if key not in self._cache:
            songs, trouble = self._sites.search(text)
            if trouble:
                problems.extend(trouble)
            else:  # a failed visit is tried again next time
                self._remember(key, songs)
            return songs
        return self._cache[key]

    def _try_queries(
        self,
        text: str,
        queries: list[str],
        found: list[dict],
        keep: Callable[[list[dict]], list[dict]],
    ) -> None:
        """Run searches one at a time until a strong match turns up."""
        for number, query in enumerate(queries):
            sure = (score_match(text, f["title"], f["lyrics"]) for f in keep(found))
            if any(score >= STRONG for score in sure):
                return
            if number:
                self._pause(0.25)  # LRCLIB asks for requests one at a time
            found += self._lrclib(query)

    def _by_line(self, text: str, so_far: list[dict]) -> list[dict]:
        """Songs holding a typed line of words.

        Only songs whose lyrics really contain the line are returned, so a wrong
        guess from the web search can never be offered. A song found on the web
        counts as gospel only if the page that named it calls itself gospel,
        worship or the like; otherwise it must pass the usual gospel check.
        """
        if len(normalize(text).split()) < 3 or any(_has_line(text, s) for s in so_far):
            return []
        found: list[dict] = []
        try:
            # Gospel songs are often named in their lines: "Emmanuel has ...".
            for number, entry in enumerate(self._catalog.titles_in(text)):
                if number:
                    self._pause(0.25)
                found += self.lookup(entry)
            found = [s for s in found if _has_line(text, s)]
            if found:
                return [{**s, "verified": True} for s in found]
            return self._web_songs(text)
        except OnlineError:
            return []  # the web search is a bonus; the rest still works

    def _web_songs(self, text: str) -> list[dict]:
        """Songs that web pages name for the line `text`, whose lyrics have it."""
        pages = self._web(f'"{text}" lyrics')
        queries: dict[str, bool] = {}
        for page in pages:
            query = title_query(page)
            gospelish = any(word in page.lower() for word in _GOSPELISH)
            if query:
                queries[query] = queries.get(query, False) or gospelish
        found: list[dict] = []
        for number, (query, gospelish) in enumerate(
            list(queries.items())[:MAX_WEB_QUERIES]
        ):
            if number:
                self._pause(0.25)
            for song in self._lrclib(query):
                if _has_line(text, song):
                    found.append({**song, "verified": gospelish})
        return [
            {k: v for k, v in s.items() if v or k != "verified"}
            for s in _without_copies(found)
        ][:3]

    def _listed_typed(self, text: str) -> list[dict]:
        """Catalog songs the typed words mean, even with spelling mistakes."""
        found: list[dict] = []
        for number, (entry, score) in enumerate(self._catalog.find(text, MAX_LISTED)):
            if number:
                self._pause(0.25)
            found += [{**s, "name_score": score} for s in self.lookup(entry)]
        return found

    def _listed_heard(self, text: str) -> list[dict]:
        """Catalog songs whose title was heard among the sung words."""
        found: list[dict] = []
        for number, entry in enumerate(self._catalog.titles_heard(text, MAX_LISTED)):
            if number:
                self._pause(0.25)
            found += self.lookup(entry)
        return found

    def timed_lyrics(self, title: str, artist: str = "") -> list[tuple[float, str]]:
        """The time of each line of a recording (LRCLIB's synced lyrics), or []."""
        wanted = compact(clean_title(title))
        singer = compact(artist)
        queries = [
            {"track_name": title, "artist_name": artist},
            {"q": f"{title} {artist}".strip()},
        ]
        for number, params in enumerate(queries):
            if number:
                self._pause(0.25)
            songs = [
                s
                for s in self._fetch(("lrclib", repr(params)), params)
                if s.get("synced") and compact(s["title"]).startswith(wanted)
            ]
            songs.sort(key=lambda s: singer not in compact(s["artist"]))
            for song in songs:
                timed = parse_lrc(song["synced"])
                if timed:
                    return timed
        return []

    def lookup(self, entry: Entry) -> list[dict]:
        """The lyrics of one catalog song, checked against its title."""
        key = ("listed", f"{entry.title}|{entry.artist}")
        if key not in self._cache:
            wanted = [compact(n) for n in entry.names]
            songs: list[dict] = []
            queries = [
                {"track_name": entry.names[0], "artist_name": entry.artist},
                {"q": f"{entry.names[0]} {entry.artist}"},
            ]
            for number, params in enumerate(queries):
                if number:
                    self._pause(0.25)
                songs = [
                    s
                    for s in self._fetch(("lrclib", repr(params)), params)
                    if any(compact(s["title"]).startswith(w) for w in wanted)
                ]
                if songs:
                    break
            # Prefer the listed singer's own recording; other singers' covers
            # are used only when that one has no lyrics.
            singer = compact(entry.artist)
            theirs = [s for s in songs if singer and singer in compact(s["artist"])]
            self._remember(key, _without_copies(theirs or songs)[:2])
        return self._cache[key]

    def recognize(self, audio: bytes, token: str) -> dict:
        """Name a recording from a short clip, then fetch its lyrics."""
        if not token:
            raise OnlineError("Add an AudD token in Settings to recognise recordings.")
        answer = self._audd_result(self._post(AUDD, {"api_token": token}, audio))
        if not answer:
            note = (
                "AudD did not recognise the sound. It knows released recordings, "
                "and rarely live singing."
            )
            return {"results": [], "problems": [note]}
        title, artist = str(answer.get("title", "")), str(answer.get("artist", ""))
        problems: list[str] = []
        found: list[dict] = []
        try:
            found = self._lrclib(f"{title} {artist}") or self._lrclib(title)
        except OnlineError as error:
            problems.append(str(error))
        wanted = compact(clean_title(title))
        found = [f for f in found if wanted in compact(f["title"])]
        found.sort(key=lambda f: compact(artist) not in compact(f["artist"]))
        if not found:
            problems.append(
                f"Recognised “{title}” by {artist}, but found no lyrics for it."
            )
        results = [
            {
                **{k: v for k, v in f.items() if k != "synced"},
                "score": 100,
                "confidence": "recording",
                "line": "",
                "highlights": [],
            }
            for f in _without_copies(found)[:3]
        ]
        return {"results": results, "problems": problems}

    # ------------------------------------------------------------ services

    def _lrclib(self, query: str) -> list[dict]:
        return self._fetch(("lrclib", repr({"q": query})), {"q": query})

    def _fetch(self, key: tuple[str, str], params: dict[str, str]) -> list[dict]:
        if key not in self._cache:
            answer = self._get(LRCLIB, params)
            if not isinstance(answer, list):
                raise OnlineError("LRCLIB sent an unexpected answer.")
            self._remember(
                key,
                [
                    song
                    for item in answer
                    if isinstance(item, dict)
                    for song in _song(
                        "LRCLIB",
                        item.get("trackName"),
                        item.get("artistName"),
                        item.get("plainLyrics") or item.get("syncedLyrics"),
                        item.get("syncedLyrics"),
                    )
                ],
            )
        return self._cache[key]

    def _audd_lyrics(self, text: str, token: str) -> list[dict]:
        key = ("audd", text)
        if key not in self._cache:
            answer = self._audd_result(
                self._get(f"{AUDD}findLyrics/", {"q": text, "api_token": token})
            )
            self._remember(
                key,
                [
                    song
                    for item in (answer or [])
                    if isinstance(item, dict)
                    for song in _song(
                        "AudD",
                        item.get("title"),
                        item.get("artist"),
                        item.get("lyrics"),
                    )
                ],
            )
        return self._cache[key]

    def _audd_result(self, answer: Any) -> Any:
        if isinstance(answer, dict) and answer.get("status") == "success":
            return answer.get("result")
        error = answer.get("error") if isinstance(answer, dict) else None
        message = error.get("error_message") if isinstance(error, dict) else None
        if "fingerprint" in str(message):
            # AudD's long answer when it cannot work with the sound.
            raise OnlineError("The sound was not clear enough to name the recording.")
        raise OnlineError(str(message or "unexpected answer.")[:300])

    def _remember(self, key: tuple[str, str], songs: list[dict]) -> None:
        if len(self._cache) >= 200:
            self._cache.clear()
        self._cache[key] = songs

    def _ranked(self, text: str, found: list[dict], by_name: bool) -> list[dict]:
        """Score, sort and remove copies of the same song.

        With `by_name`, typing words from the title and singer is a full match.
        """
        typed = set(normalize(text).split())

        def score(song: dict) -> int:
            name = normalize(f"{song['title']} {song['artist']}").split()
            if by_name and typed and typed <= set(name):
                return 100
            if by_name and "name_score" in song:
                return song["name_score"]  # the title typed with mistakes
            return score_match(text, song["title"], song["lyrics"])

        scored = [{**f, "score": score(f)} for f in found]
        wanted = compact(text)
        # Equal scores keep the service's own order: well-known songs come first.
        scored.sort(key=lambda f: (-f["score"], compact(f["title"]) != wanted))
        results = []
        for song in _without_copies(scored):
            line, highlights = best_line(text, song["lyrics"])
            song = {
                k: v
                for k, v in song.items()
                if k not in ("name_score", "verified", "synced")
            }
            results.append(
                {
                    **song,
                    "confidence": confidence(song["score"]),
                    "line": line,
                    "highlights": highlights,
                }
            )
        return results


def _has_line(text: str, song: dict) -> bool:
    """Do the song's lyrics contain the typed line (small mistakes forgiven)?"""
    return score_match(text, song["title"], song["lyrics"]) >= LINE_FOUND


def _without_copies(songs: list[dict]) -> list[dict]:
    """Keep the first of each title and singer, and of each title and words
    (the same song listed under several spellings of the singers' names)."""
    unique: dict[tuple[str, str], dict] = {}
    seen: set[tuple[str, str]] = set()
    for song in songs:
        title = compact(song["title"])
        words = compact(song["lyrics"])[:80]
        if (title, words) in seen:
            continue
        seen.add((title, words))
        unique.setdefault((title, compact(song["artist"])), song)
    return list(unique.values())


def _song(
    source: str, title: Any, artist: Any, lyrics: Any, synced: Any = None
) -> list[dict]:
    """One cleaned-up result, or nothing if it has no title or no words."""
    if not (isinstance(title, str) and title.strip()):
        return []
    if not (isinstance(lyrics, str) and lyrics.strip()):
        return []
    singer = str(artist or "").strip().removesuffix(" - Topic")
    name = clean_title(title)
    # Uploads are often titled "Singer - Song"; keep only the song.
    prefix = f"{singer} - ".lower()
    if singer and name.lower().startswith(prefix) and len(name) > len(prefix):
        name = name[len(prefix) :]
    return [
        {
            "source": source,
            "title": name[:200],
            "artist": singer[:200],
            "lyrics": lyrics.replace("\r\n", "\n").strip()[:20_000],
            "synced": synced if isinstance(synced, str) else "",
        }
    ]
