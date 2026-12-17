"""Lyrics from gospel lyrics websites that can be read by a program.

Sites that run WordPress answer a search at /wp-json/wp/v2/posts; ten of them are
listed in WORDPRESS below, and African Gospel Lyrics answers through its search
page. They are asked at the same time, each page read like a person would read
it. Sites that refuse programs (Lyricsify, Genius, Musixmatch, Letras, LyricFind
answer "403" or an empty page) are not used; a song from them can be brought in
with Import (an .lrc or .txt file).
"""

from __future__ import annotations

import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

from app.library.matching import score_match
from app.library.normalize import normalize

TIMEOUT = 12
AGENT = "Mozilla/5.0 (compatible; Nnwom church lyrics projection app)"
MAX_PAGES = 3  # pages read from one site for one search
LINE_FOUND = 60
_NOISE = frozenset("lyrics lyric song songs by ft feat featuring and the".split())

AFRICAN = "https://africangospellyrics.com/"
# (name, address, only_lyrics, artist_first): WordPress sites; artist_first when
# their titles read "Singer – Song". Those that mix lyrics with news
# or downloads keep only the posts that look like lyrics.
WORDPRESS = (
    ("GospelVie", "https://gospelvie.net", False, False),
    ("Gospel Lyrics NG", "https://gospellyricsng.com", False, False),
    ("Gospel Songs NG", "https://gospelsongs.com.ng", True, True),
    ("NotJustOk", "https://notjustok.com", True, False),
    ("TooXclusive", "https://tooxclusive.com", True, True),
    ("Ghana Gospel Songs", "https://www.ghanagospelsongs.com", True, True),
    ("Ghana Motion", "https://www.ghanamotion.com", True, True),
    ("Ghana Songs", "https://www.ghanasongs.com", True, True),
    ("PraiseZion", "https://praisezion.com", True, True),
    ("Gospel Minds", "https://gospelminds.com", True, True),
)
MIN_LYRIC_LINES = 8
_MAX_WORKERS = 6
_TRAILING_LYRICS = re.compile(r"\s*\blyrics\s*$", re.I)
_LYRIC_HEAD = re.compile(r"\blyrics\b", re.I)
_LYRIC_END = re.compile(
    r"^(related|share|you may also|download|watch|stream|listen|follow|also read|"
    r"tags?:|source:|credits?:)",
    re.I,
)

_TITLE_LINK = re.compile(
    r'<h2[^>]*class="post-title"[^>]*>\s*<a href="([^"]+)"[^>]*?title="([^"]*)"', re.S
)
_SCRIPTS = re.compile(r"<(script|style)\b.*?</\1>", re.S | re.I)
_BREAKS = re.compile(r"<br\s*/?>\s*|</div>\s*|</li>\s*", re.I)
_PARAGRAPHS = re.compile(r"</p>", re.I)  # a blank line: the next verse
_TAGS = re.compile(r"<[^>]+>")
_ENDS = ("sharedaddy", "robots-nocontent")  # where the share buttons start


def fetch_text(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return response.read().decode("utf-8", "replace")


def page_text(markup: str) -> str:
    """The words of an HTML fragment, one line per line break."""
    markup = _SCRIPTS.sub("", markup)
    markup = _PARAGRAPHS.sub("\n\n", _BREAKS.sub("\n", markup))
    text = html.unescape(_TAGS.sub("", markup)).replace("\xa0", " ")
    lines = [line.strip() for line in text.replace("\r", "").split("\n")]
    out: list[str] = []
    for line in lines:
        if line or (out and out[-1]):
            out.append(line)
    return "\n".join(out).strip()


def split_name(heading: str) -> tuple[str, str]:
    """(song, singer) from "Song | Singer", "Song – Singer" or "Song lyrics by Singer"."""
    heading = html.unescape(heading).replace("\xa0", " ").strip()
    match = re.split(r"\s+lyrics\s+by\s+", heading, maxsplit=1, flags=re.I)
    if len(match) == 2:
        return match[0].strip(), match[1].strip()
    for mark in (" | ", " – ", " — ", " - "):
        if mark in heading:
            song, singer = heading.split(mark, 1)
            return song.strip(), singer.strip()
    return heading, ""


def _wanted(text: str) -> set[str]:
    return {w for w in normalize(text).split() if w not in _NOISE}


def _relevant(text: str, title: str, artist: str, lyrics: str) -> bool:
    """Is this page the song asked for? Its title and singer hold the typed
    words, or its lyrics hold the typed line."""
    words = _wanted(text)
    if words and words <= set(normalize(f"{title} {artist}").split()):
        return True
    return len(words) >= 3 and score_match(text, title, lyrics) >= LINE_FOUND


class SiteFinder:
    def __init__(
        self,
        fetch: Callable[[str], str] = fetch_text,
        pause: Callable[[float], None] = time.sleep,
    ) -> None:
        self._fetch = fetch
        self._pause = pause

    def search(self, text: str) -> tuple[list[dict], list[str]]:
        """Songs from the sites and what went wrong on the way.

        The sites search for every typed word, so a name that one of them spells
        differently finds nothing. Then the longest word is tried alone, and the
        songs found are still checked against everything that was typed.
        """
        found, problems = self._ask(text, text)
        word = _longest_word(text)
        if not found and word and word != text.strip().lower():
            found, more = self._ask(text, word)
            problems += [p for p in more if p not in problems]
        return _without_repeats(found), problems

    def _ask(self, text: str, query: str) -> tuple[list[dict], list[str]]:
        """Ask every site for `query` at once; keep the songs that fit `text`."""
        readers = [
            (name, lambda n=name, a=address, o=only, f=first: self._wordpress(n, a, query, o, f))
            for name, address, only, first in WORDPRESS
        ]
        readers.append(("African Gospel Lyrics", lambda: self._african(query)))
        found: list[dict] = []
        problems: list[str] = []
        with ThreadPoolExecutor(max_workers=_MAX_WORKERS) as pool:
            running = [(name, pool.submit(read)) for name, read in readers]
            for name, future in running:
                try:
                    found += [
                        song
                        for song in future.result()
                        if _relevant(text, song["title"], song["artist"], song["lyrics"])
                    ]
                except (OSError, ValueError, KeyError, TypeError) as error:
                    problems.append(f"{name}: {error}")
        return found, problems

    # ------------------------------------------------------------ the sites

    def _song(
        self, source: str, heading: str, body: str, link: str, artist_first: bool = False
    ) -> dict:
        title, artist = split_name(heading)
        if artist_first and artist:
            title, artist = artist, title
        title, artist = (_tidy(title), _tidy(artist))
        return {
            "source": source,
            "title": title[:200],
            "artist": artist[:200],
            "lyrics": body[:20_000],
            "synced": "",
            "page": link,
            "verified": True,  # these sites list gospel songs only
        }

    def _wordpress(
        self, name: str, address: str, text: str, only_lyrics: bool, artist_first: bool = False
    ) -> list[dict]:
        query = urllib.parse.urlencode(
            {"search": text, "per_page": MAX_PAGES, "_fields": "link,title,content"}
        )
        posts = json.loads(self._fetch(f"{address}/wp-json/wp/v2/posts?{query}"))
        found = []
        for post in posts if isinstance(posts, list) else []:
            heading = page_text(post["title"]["rendered"])
            body = page_text(post["content"]["rendered"])
            if only_lyrics:
                if not (_LYRIC_HEAD.search(heading) or _LYRIC_HEAD.search(post["link"])):
                    if not _looks_like_lyrics(body):
                        continue
                body = _only_the_words(body)
                if not _looks_like_lyrics(body):
                    continue
            if heading and body:
                found.append(self._song(name, heading, body, post["link"], artist_first))
        return found

    def _african(self, text: str) -> list[dict]:
        query = urllib.parse.urlencode({"s": text})
        listed = dict(_TITLE_LINK.findall(self._fetch(f"{AFRICAN}?{query}")))
        found = []
        for number, (link, heading) in enumerate(list(listed.items())[:MAX_PAGES]):
            if number:
                self._pause(0.5)  # the site slows down quick visitors
            page = self._fetch(link)
            body = re.search(r'<div class="post-content">(.*)', page, re.S)
            if not body:
                continue
            block = body.group(1)
            for end in _ENDS:
                if end in block:
                    block = block.split(end, 1)[0].rsplit("<", 1)[0]
            lyrics = page_text(block)
            if lyrics:
                found.append(
                    self._song("African Gospel Lyrics", heading, lyrics, link)
                )
        return found


def _longest_word(text: str) -> str:
    words = [w for w in normalize(text).split() if w not in _NOISE]
    longest = max(words, key=len, default="")
    return longest if len(words) > 1 and len(longest) >= 4 else ""


def _without_repeats(songs: list[dict]) -> list[dict]:
    seen: set[str] = set()
    kept = []
    for song in songs:
        if song["page"] not in seen:
            seen.add(song["page"])
            kept.append(song)
    return kept


def _looks_like_lyrics(body: str) -> bool:
    """Many short lines, as a song has; a news item or download note is long."""
    lines = [line for line in body.split("\n") if line.strip()]
    return len(lines) >= MIN_LYRIC_LINES and sum(map(len, lines)) / len(lines) < 70


def _only_the_words(body: str) -> str:
    """Drop the introduction before a "... Lyrics" line and the notes after the song."""
    lines = body.split("\n")
    heads = [n for n, l in enumerate(lines[:15]) if _LYRIC_HEAD.search(l) and len(l) < 90]
    if heads:
        lines = lines[heads[-1] + 1 :]
    while lines and (len(lines[0]) > 90 or not lines[0].strip()):
        lines = lines[1:]  # a paragraph of introduction is not a line of song
    for number, line in enumerate(lines):
        if number > 4 and _LYRIC_END.match(line.strip()):
            lines = lines[:number]
            break
    return "\n".join(lines).strip()


_QUOTES = " \"'“”‘’�"


def _tidy(name: str) -> str:
    """A heading part without its quotes, broken characters and "Lyrics"."""
    name = name.strip(_QUOTES)
    return _TRAILING_LYRICS.sub("", name).strip(_QUOTES)
