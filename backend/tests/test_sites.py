"""Gospel lyrics websites: read, checked against the search, and never fatal."""

import json

from app.listening.online import OnlineFinder
from app.listening.sites import SiteFinder, page_text, split_name

POSTS = json.dumps(
    [
        {
            "link": "https://gospelvie.net/yes-sir/",
            "title": {"rendered": "Yes Sir &#8211; Team Eternity Ghana ft Aduberks"},
            "content": {"rendered": "<p>Ah yeyeye<br />Ah yeyeye</p><p>Yes sir, yes sir</p>"},
        },
        {
            "link": "https://gospelvie.net/other/",
            "title": {"rendered": "Deliver Me | Donald Lawrence"},
            "content": {"rendered": "<p>He leads me beside still waters</p>"},
        },
    ]
)
RESULTS = (
    '<h2 class="post-title"><a href="https://africangospellyrics.com/2023/emmanuel/" '
    'title="Emmanuel lyrics by Gabriel Eziashi and&nbsp;Henrisoul">Emmanuel</a></h2>'
)
PAGE = (
    "<h1>African Gospel Lyrics</h1>"
    '<div class="post-content"><p>Emmanuel has done it again<br>Emmanuel has done it again</p>'
    '<div class="sharedaddy">Share this</div>'
)


def site(pages: dict[str, str]):
    def fetch(url: str) -> str:
        for start, answer in pages.items():
            if url.startswith(start):
                if isinstance(answer, Exception):
                    raise answer
                return answer
        if "/wp-json/" in url or url.endswith("/search-index.json"):
            return "[]"  # a site with nothing for this search
        raise OSError("not found")

    return SiteFinder(fetch=fetch, pause=lambda s: None)


def test_headings_split_into_song_and_singer():
    assert split_name("Emmanuel lyrics by Gabriel Eziashi") == ("Emmanuel", "Gabriel Eziashi")
    assert split_name("Yes Sir – Team Eternity") == ("Yes Sir", "Team Eternity")
    assert split_name("Deliver Me | Donald Lawrence") == ("Deliver Me", "Donald Lawrence")


def test_page_text_keeps_line_breaks_and_drops_markup():
    assert page_text("<p>One<br />Two</p><script>x()</script><p>Three</p>") == "One\nTwo\n\nThree"


def test_only_pages_that_match_the_search_are_kept():
    songs, problems = site({"https://gospelvie.net": POSTS, "https://africangospellyrics.com": "<p>"}).search(
        "yes sir team eternity"
    )
    assert [s["title"] for s in songs] == ["Yes Sir"]
    assert songs[0]["artist"].startswith("Team Eternity")
    assert "Ah yeyeye\nAh yeyeye" in songs[0]["lyrics"]
    assert songs[0]["page"] == "https://gospelvie.net/yes-sir/"
    assert problems == []


def test_a_line_of_the_song_finds_it():
    finder = site(
        {
            "https://gospelvie.net": "[]",
            "https://africangospellyrics.com/?s": RESULTS,
            "https://africangospellyrics.com/2023": PAGE,
        }
    )
    songs, _ = finder.search("emmanuel has done it again")
    assert [s["title"] for s in songs] == ["Emmanuel"]
    assert "Share this" not in songs[0]["lyrics"]
    assert songs[0]["source"] == "African Gospel Lyrics"
    assert songs[0]["artist"].startswith("Gabriel Eziashi")


def test_a_site_that_is_down_does_not_stop_the_other():
    finder = site({"https://gospelvie.net": OSError("429"), "https://africangospellyrics.com/?s": RESULTS,
                   "https://africangospellyrics.com/2023": PAGE})
    songs, problems = finder.search("emmanuel has done it again")
    assert len(songs) == 1
    assert problems and problems[0].startswith("GospelVie")


def test_the_finder_shows_them_with_their_source():
    online = OnlineFinder(
        get=lambda url, params: [],
        pause=lambda s: None,
        web=lambda q: [],
        sites=site({"https://gospelvie.net": POSTS, "https://africangospellyrics.com": "<p>"}),
    )
    answer = online.search("yes sir team eternity")
    assert [r["title"] for r in answer["results"]] == ["Yes Sir"]
    assert answer["results"][0]["source"] == "GospelVie"
    assert answer["results"][0]["score"] == 100


LONG_LYRICS = "<p>" + "<br>".join(f"Line {n} of the song" for n in range(12)) + "</p>"
NEWS = "<p>" + "This is a long news paragraph about an awards night. " * 20 + "</p>"


def posts(*items):
    return json.dumps(
        [{"link": link, "title": {"rendered": title}, "content": {"rendered": body}}
         for link, title, body in items]
    )


def test_the_other_wordpress_sites_are_read_too():
    finder = site({
        "https://africangospellyrics.com": "<p>",
        "https://gospellyricsng.com": posts(("https://gospellyricsng.com/a/", "Thank You – Joe Mettle", LONG_LYRICS)),
        "https://notjustok.com": posts(("https://notjustok.com/lyrics/b/", "Thank You Lyrics by Joe Mettle",
                                        "<p>Intro text</p><p>Joe Mettle - Thank You Lyrics</p>" + LONG_LYRICS)),
    })
    songs, problems = finder.search("thank you joe mettle")
    assert {s["source"] for s in songs} == {"Gospel Lyrics NG", "NotJustOk"}
    assert not any("Intro text" in s["lyrics"] for s in songs)
    assert problems == []


def test_news_and_download_posts_are_not_lyrics():
    finder = site({"https://tooxclusive.com": posts(
        ("https://tooxclusive.com/news/x/", "Thank You Joe Mettle wins", NEWS))})
    assert finder.search("thank you joe mettle")[0] == []


def test_a_search_with_a_misspelt_singer_falls_back_to_the_longest_word():
    asked = []

    def fetch(url: str) -> str:
        asked.append(url)
        if "search=onwanwani+diana" in url:
            return "[]"
        if "gospellyricsng.com" in url and "search=onwanwani" in url:
            return posts(("https://gospellyricsng.com/o/", "Onwanwani – Diana Hamilton", LONG_LYRICS))
        return "[]" if "/wp-json/" in url or url.endswith(".json") else "<p>"

    songs, _ = SiteFinder(fetch=fetch, pause=lambda s: None).search("onwanwani diana")
    assert [s["title"] for s in songs] == ["Onwanwani"]
    assert any("search=onwanwani&" in u for u in asked)


GHOSPEL_INDEX = json.dumps([
    {"t": "Yebeto Ebenezer", "u": "/2016/07/04/yebeto-ebenezer/", "c": "Akan Gospel Songs"},
    {"t": "Ancient Words", "u": "/2014/08/17/ancient-words-2/", "c": "English Gospel Songs"},
])
GHOSPEL_PAGE = (
    "<h1>Yεbεto Ebenezer lyrics</h1><section class=\"lyrics\"><div class=\"verse\">"
    "<p class=\"lines\">Yεbεto Ebenezer\n(We shall sing Ebenezer)\nNyame N’adom ara akwa\n"
    "(Only by the grace of God)</p></div><div class=\"verse\">"
    "<p class=\"lines\">Kae ade a Onyame ayε ama wo\n(Remember what the Lord has done)\n"
    "Na fa ndaase ma No\n(And give thanks to Him)</p></div></section>"
)


def test_gospel_ghana_finds_a_twi_title_and_drops_the_english_lines():
    finder = site({
        "https://africangospellyrics.com": "<p>",
        "https://ghospel.org/search-index.json": GHOSPEL_INDEX,
        "https://ghospel.org/2016": GHOSPEL_PAGE,
    })
    songs, problems = finder.search("yebeto ebenezer")
    assert [s["source"] for s in songs] == ["Gospel Ghana"]
    song = songs[0]
    assert song["title"] == "Yebeto Ebenezer"
    assert song["lyrics"] == (
        "Yɛbɛto Ebenezer\nNyame N’adom ara akwa\n\nKae ade a Onyame ayɛ ama wo\nNa fa ndaase ma No"
    )
    assert problems == []


def test_gospel_ghana_stays_quiet_for_other_titles():
    finder = site({"https://ghospel.org/search-index.json": GHOSPEL_INDEX})
    assert finder.search("way maker")[0] == []



def test_a_site_that_refuses_us_is_left_alone_without_an_error():
    import urllib.error

    asked = []

    def refuse(url):
        asked.append(url)
        raise urllib.error.HTTPError(url, 403, "Forbidden", {}, None)

    finder = SiteFinder(refuse)
    assert finder.ghospel_titles() == []
    assert finder.ghospel_titles() == []
    assert len(asked) == 1  # not asked again for a while
