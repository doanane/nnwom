# Project brief: Nnwom (working name)

Nnwom means "songs" in Twi. The name can change later.

## 1. What we are building

A lyrics projection app for churches anywhere in the world, made in Ghana. It helps the media team get the right song lyrics on screen fast, including during spontaneous worship when the worship leader starts a song that was not planned.

The long-term goal is an app that listens to the worship leader and follows the lyrics automatically. **We are not building that yet.** Phase 1 is a fast, reliable, offline lyrics system that a media team can use on a real Sunday with no AI at all. The AI features come later and will plug into what we build now.

## 2. Context: who uses it and where

- Users are volunteer church media operators, often students, under pressure during a live service.
- Worship is often spontaneous. Leaders start songs that are not on the setlist, repeat choruses many times, and jump back to earlier verses.
- Lyrics are in Twi, Fante, Ga, Ewe and English, often mixed in one song. They contain special letters: ɛ, ɔ, ŋ, and in Ewe also ƒ, ʋ, ɖ, ɣ. Spelling and word spacing vary a lot (for example "woyɛ" and "wo yɛ").
- People usually remember a song by a chorus line, not by its title.
- Hardware is often an older Windows laptop with 4 GB of RAM, connected to a projector over HDMI as a second screen.
- Internet is unreliable and power cuts happen. The app must work fully offline and recover from a sudden shutdown.
- Some churches livestream with OBS and want lyrics as an overlay.

## 3. Scope

### Phase 1 (build now)
- Song library: add, edit and delete songs; paste lyrics in a simple text format.
- Fast search across titles and every lyric line, tolerant of missing special letters, spacing differences and typos.
- Setlists for each service.
- Live presentation: operator screen, projector display, stage display, phone remote, OBS overlay.
- Live type mode: for songs not in the library, the operator types lines that appear on screen immediately and are saved as a draft song.
- Service log: record which songs went live and when.
- Full offline operation and recovery after a power cut.

### Later phases (do NOT build now, but do not block them)
- **Phase 2, follow along:** take audio from the mixer, transcribe the worship leader, match the words to lines in the current song and advance slides automatically. The operator can always override.
- **Phase 3, song recognition and shared library:** recognise which song is being sung and suggest it to the operator; sync a shared song library to the cloud (AWS) with reviewers who approve new songs; import from OpenLyrics XML and EasyWorship.

## 4. Tech stack (fixed)

- Python 3.11+
- FastAPI + Uvicorn, with WebSockets for live updates
- SQLite (built in), WAL mode, FTS5 for search
- rapidfuzz for fuzzy matching
- segno for QR codes (offline)
- Frontend: plain HTML, CSS and JavaScript (ES modules), served by FastAPI. No build step, no Node, no frontend framework.
- Fonts: bundle Noto Sans locally in `static/fonts/`. It must render ɛ ɔ ŋ ƒ ʋ ɖ ɣ correctly. No Google Fonts or other CDN.
- Dev: pytest, httpx (for FastAPI's TestClient), ruff

Ask me before adding any dependency not on this list.

## 5. Project structure

```
nnwom/
  app/
    main.py        FastAPI app, routes, WebSocket endpoint
    db.py          SQLite connection, schema, migrations
    models.py      Pydantic models
    normalize.py   Text normalization for search (see section 7)
    parser.py      Lyrics text -> sections -> lines -> slides
    search.py      FTS5 candidates + rapidfuzz ranking
    live.py        Live state, persistence, broadcasting
  static/
    operator/      Operator screen
    display/       Projector output and OBS overlay
    stage/         Stage display for singers
    remote/        Phone remote
    fonts/
  data/
    seed/          Seed songs as .txt files
  tests/
  PROJECT_BRIEF.md
  README.md
```

The SQLite database file lives in `data/` and is gitignored.

## 6. Data model

Every table uses UUID primary keys and has `created_at` and `updated_at` timestamps, so cloud sync is easy later.

- **songs:** id, title, artist (optional), languages (list, for example `["twi", "english"]`), credit/source (optional), status (`draft` or `approved`), default_order (optional, for example `V1 C V2 C B C`)
- **sections:** id, song_id, type (`verse`, `chorus`, `pre-chorus`, `bridge`, `vamp`, `tag`, `intro`, `ending`, `other`), label (for example "Verse 1"), position
- **lines:** id, section_id, position, text, text_normalized. Every line is stored and addressable on its own because Phase 2 will match audio to individual lines.
- **setlists:** id, name, service_date
- **setlist_items:** id, setlist_id, song_id, position, sung (bool)
- **live_state:** a single row holding the current song_id, slide_index, black (bool), clear (bool), mode, and updated_at
- **service_log:** id, song_id (nullable for live-typed lines), event (`went_live`, `slide_change`, `black`, `clear`), source (`operator`, `remote`, later `auto`), timestamp

Slides are not stored. They are generated from lines, 2 lines per slide by default, configurable from 1 to 4.

## 7. Text normalization (critical)

Lyrics are always stored and displayed exactly as written. Normalized text is used only for search and matching.

`normalize(text)` must:

1. Lowercase.
2. Map letters: ɛ→e, ɔ→o, ŋ→n, ƒ→f, ʋ→v, ɖ→d, ɣ→g (uppercase forms too). These are separate letters, not accents, so standard "remove diacritics" functions do NOT handle them. SQLite's `remove_diacritics` does not either. Do this mapping yourself.
3. Apply Unicode NFD and remove all combining marks (tone marks, nasal tildes, accents).
4. Replace punctuation with spaces and collapse whitespace.

Also produce a no-space version (`normalize(text).replace(" ", "")`) so that "woyɛ" and "wo yɛ" match each other.

Optional, behind a setting that is on by default: in search queries only, treat the digit 3 between letters as "e", because many people type 3 for ɛ when texting.

Required tests, at minimum:
- `normalize("Yɛda wo ase") == "yeda wo ase"`
- `normalize("ƆSƆRO") == "osoro"`
- `normalize("Mawu ƒe") == "mawu fe"`
- Searching "woye" finds a line containing "Wo yɛ"
- Searching "y3da wo ase" finds "Yɛda wo ase" when the option is on

## 8. Lyrics text format

Songs are pasted or saved as plain text:

```
Title: Amazing Grace
Artist: John Newton
Language: english
Order: V1 V2 V3

[Verse 1]
Amazing grace, how sweet the sound
That saved a wretch like me

[Chorus]
...
```

- Header lines (`Title:`, `Artist:`, `Language:`, `Order:`) are optional except Title.
- Section headers in square brackets, case-insensitive, with an optional number: Verse, Chorus, Pre-chorus, Bridge, Vamp, Tag, Intro, Ending.
- If there are no section headers, blank lines separate sections, and each becomes "Verse n".
- The parser must round-trip: parse, then export, gives the same text.

## 9. Search behaviour

- Searches titles, first lines and every lyric line.
- Results update as the user types (debounce about 80 ms).
- Ranking, best first: exact title match, title prefix, first line or chorus first line, any line containing all query words, then fuzzy matches (rapidfuzz score of 80 or above) for typos.
- Each result shows the line that matched, highlighted, so the operator can see why it matched.
- Implementation: FTS5 over normalized text for candidates (prefix queries), re-rank the top 50 with rapidfuzz. If FTS5 returns fewer than 5 results, also run a rapidfuzz scan over normalized titles and lines.
- Target: results in under 100 ms with 5,000 songs on a 4 GB RAM laptop.

## 10. Screens and controls

### Operator screen (`/operator`)
Three columns:
- **Left:** search box, results, and today's setlist (add from search, drag to reorder, mark as sung).
- **Middle:** preview of the selected song as slide cards grouped by section. Clicking a card sends it live.
- **Right:** live view showing the current slide large, the next slide small, and Black and Clear buttons.

Above the song editor and live type box: one-click buttons for ɛ ɔ Ɛ Ɔ ŋ, plus Alt+E for ɛ and Alt+O for ɔ.

Keyboard shortcuts (slide keys work only when focus is not in a text field):

| Key | Action |
|---|---|
| Ctrl+K or / | Focus search |
| Up / Down (in results) | Move selection |
| Enter (in results) | Send selected song live from its first slide |
| Shift+Enter (in results) | Preview only |
| Esc (in search) | Leave search, return to live control |
| Right, Down, Space, PageDown | Next slide |
| Left, Up, PageUp | Previous slide |
| 1 to 9 | Jump to section n |
| C | Jump to chorus |
| B | Toggle black screen |
| X | Clear text, keep background |
| L | Open live type mode |

PageUp and PageDown must work because presentation clickers send those keys.

### Live type mode
The operator types a line and presses Enter, and it appears on the display immediately. Every typed line is saved into a new draft song titled "Untitled, [date and time]". After the service, the operator can rename it, add section headers and approve it.

### Projector display (`/display`)
- Fullscreen, centred, large bold text, white on black by default.
- Text auto-fits the longest line within safe margins, between a minimum and maximum font size set in settings.
- Background colour or image set in settings.
- `/display?mode=overlay&transparent=1`: lower-third style with a transparent background, for use as an OBS Browser Source.

### Stage display (`/stage`)
Current slide, next slide and a clock, readable from a distance by the singers.

### Phone remote (`/remote`)
Large Next, Previous and Black buttons, usable with one thumb. Protected by a 4-digit PIN set on the operator screen, so random phones on the church Wi-Fi cannot change slides. The operator screen shows the remote URL and a QR code for the laptop's local IP address.

## 11. Live state and resilience

- The server holds the single source of truth for live state.
- Every live change goes through one function: `set_live(song_id, slide_index, source)`, where source is `operator`, `remote` or, later, `auto`. Phase 2 will call this same function, so do not bypass it.
- Every change is written to the `live_state` table and the `service_log`, then broadcast over WebSocket to every connected screen.
- Clients reconnect automatically with backoff and request the current state on connect.
- After a crash or power cut, restarting the app restores the same song and slide.

## 12. Non-functional requirements

- Works with no internet. Every asset is local.
- Windows 10/11 first; should also run on macOS and Linux.
- Starts with one command. The README explains Windows setup step by step for a non-programmer, including how to open the display fullscreen on the projector screen.
- Slide changes appear on the display in under 100 ms on the same laptop.
- Local network only. No logins, analytics or telemetry in Phase 1.

## 13. Milestones

Build one milestone at a time. At the end of each, run all tests, tell me exactly how to run and test it myself, then stop and wait for me.

1. **Text engine.** `normalize.py` and `parser.py` with full tests. No database, no UI.
2. **Library and search.** Database schema, song CRUD API, search API, seed data, tests for search ranking.
3. **Live core.** `live.py`, WebSocket, `/display` and `/stage`, and a minimal operator page that can send a song live and change slides with the keyboard.
4. **Operator screen.** Full three-column operator UI, setlists, shortcuts, special-letter buttons, live type mode.
5. **Resilience and polish.** State restore after restart, phone remote with PIN and QR code, OBS overlay mode, local fonts, service log, settings, README.

**Final acceptance test (a rehearsal with the real media team):** with the internet off, run a 10-song setlist; find 2 unplanned songs by typing part of a chorus line without special letters; type 1 song that is not in the library using live type mode; pull the laptop's power mid-song, restart, and confirm the display comes back on the same slide.

## 14. Rules for working with me

- Build Phase 1 only. Do not add AI, audio, cloud or login features.
- Do not download or scrape lyrics from the internet. Seed the library with these public-domain hymns: Amazing Grace, Blessed Assurance, What a Friend We Have in Jesus. I will add Ghanaian songs myself in `data/seed/`.
- Ask before adding dependencies outside section 4.
- Keep code simple and readable: type hints, small functions, ruff formatting, comments only where the logic is not obvious.
- If anything in this brief is unclear or seems wrong, ask me instead of guessing.
- When we make a decision that changes this brief, add it to the decisions log below.

## Decisions log

Milestone 1 (2026-11-29). Proposed during the build; still to be confirmed by the project owner.

1. **Round-trip means a standard (canonical) form.** `export(parse(text)) == text` holds for text already in the standard layout: headers in the order Title, Artist, Language, Credit, Order; one blank line before each `[Section]`; labels written as `Verse 1`, `Chorus`, `Pre-chorus`. Messy input (for example `[chorus]`, extra blank lines, or no section headers) is tidied into that layout on the first export, and stays the same after that. `parse(export(song)) == song` always holds.
2. **`Credit:` header added**, because the data model has a credit/source field.
3. **`Language:` takes a comma-separated list** (`twi, english`), stored in lowercase. `Languages:` also works.
4. **Unknown section names** such as `[Response]` become type `other`, with the label kept exactly as written.
5. **Blank lines inside a section that has a header are ignored.** If a song uses headers, any lyrics before the first header become an unnumbered "Verse". Blank lines only split sections in songs that have no headers at all.
6. **Codes for `Order:`:** V, C, PC, B, VP (Vamp), T, I, E, each with an optional number (`V1`, `C2`). A section's full label without spaces (`Verse1`, `Response`) also works. `C` matches "Chorus" or "Chorus 1", and `V1` matches an unnumbered "Verse". Unknown codes are skipped and reported.
7. **Slides follow `Order:` by default**, including repeats (V1 C V2 C gives the chorus twice). Without an Order, sections play in the order written. A slide never spans two sections.
8. **On parse, lyrics are trimmed of extra spaces at each end and converted to Unicode NFC.** NFC looks the same on screen, but it makes text stored on different machines consistent. Letters are never changed.
9. **The "3 as ɛ" rule only applies between two letters**, as the brief says. So `y3da` becomes `yeda`, but a 3 at the end of a word (`wo y3`) is left as it is.

Milestones 2 to 5 (2026-11-29).

*Agreed with the project owner:*

10. **Milestones 2 to 5 were built in one pass**, instead of stopping after each.
11. **`websockets` added as a dependency**, because Uvicorn needs it for WebSockets.

*Proposed during the build; still to be confirmed by the project owner:*

12. **Access:** songs, settings and the operator screen work only on the laptop itself. Other devices may open `/display`, `/stage` and `/remote`. Slide changes from a phone need the PIN. A random PIN is created on first run; five wrong tries lock that device for 60 seconds.
13. **Showing a different slide turns Black and Clear off.** The stage screen keeps showing words while the projector is black.
14. **Section keys:** 1 to 9 number sections as written. A section key (or C) restarts the section if it is showing; otherwise it goes to its next appearance, so Next follows on naturally.
15. **Sections left out of `Order:` are added after the ordered slides**, so spontaneous worship can reach them.
16. **Enter in search also leaves the search box**, so slide keys work at once. Shift+Enter stays in the box.
17. **Live type:** Enter on an empty line starts a new verse; a typed `[Chorus]` (or other heading) starts that section. One draft is used until "Start another song", or until a different song is on screen when the panel is reopened.
18. **`set_live` has optional extras** (`black`, `clear`, `mode`) so Black and Clear also go through it. Turning Black or Clear on or off is logged as `black` or `clear`.
19. **Text sizes** are screen pixels. If a line cannot fit at the smallest size, it wraps, and shrinks further only if needed, so no words are cut off.
20. **Search index tables** (`search_docs` and the two FTS5 tables) are rebuildable and use integer row ids, not UUIDs. A second FTS5 table with the trigram tokenizer handles spacing differences. A `settings` table was added.
21. **Fuzzy search** first discards lines that cannot possibly score 80, to stay under 100 ms. It runs for queries of 4 or more letters.
22. **Extra files** beside the planned structure: `songs.py`, `setlists.py`, `settings.py`, `security.py`, `network.py`, `__main__.py`, `static/shared/`, `start.bat`, `start.sh`, `scripts/benchmark.py`.
23. **Seed files** are imported once each. A file whose title is already in the library is skipped.
24. **The server also listens on `::1`**, because Windows may otherwise take two seconds to connect to `localhost`.

Online finding and listening (2026-11-29).

*Requested by the project owner. These change sections 3, 12 and 14:*

25. **Find online and Listen are now part of the app**, although the brief placed audio and recognition in later phases and ruled out downloading lyrics. Both run only when the operator asks. Everything else still works offline.

*Proposed during the build; still to be confirmed by the project owner:*

26. **Sources:** LRCLIB (free; searches titles and artists, returns lyrics) and optionally AudD with the church's own token (searches inside lyrics, recognises recordings). Lyrics come from their APIs; web pages are not scraped. AudD's lyrics search is not in its public documentation, so it may stop working or need AudD to enable it.
27. **Listening** uses the browser's speech recognition (English; needs internet) and, with a token, a 12-second clip for AudD. No new Python dependency.
28. **Nothing goes on screen without the operator choosing it.**
29. **Shown but unsaved songs** are kept hidden (column `songs.temporary`), so the screen, restart recovery and service log work for them. Saving, editing or adding to a setlist makes them part of the library.
30. **Copyright** permission for online lyrics is the church's responsibility; the song's credit records that it was found online.

Presentation-software round (2026-11-29).

*Requested or chosen by the project owner. These change sections 4, 6 and 10:*

31. **The operator screen follows EasyWorship's structure:** Schedule, Preview and Live on top; Songs, Online & Listen, Media and Themes underneath. It replaces the three columns in section 10. A click previews; double-click, Go Live or Enter sends to Live.
32. **Offline listening with Whisper added** (`faster-whisper`, optional, listed in `requirements-listen.txt`, installed by `install-listening.bat`). The `base` model is stored in `data/models/`.
33. **Logo screen and Countdown added.** Bible verses and alert messages were not chosen.
34. **Themes, picture and video backgrounds, per-song style, and importing .txt files added.**

*Proposed during the build; still to be confirmed by the project owner:*

35. **New tables `themes` and `media`; new columns** `songs.theme_id`, `songs.lines_per_slide`, `songs.text_size`, `live_state.logo`, `countdown_end`, `countdown_label`. New log events `logo` and `countdown`.
36. **Text sizes are relative to a 1080-pixel-high screen**, so every screen and monitor looks alike. Colours, text size and background moved from Settings into themes; the earlier look became the "Classic" theme.
37. **A size set for one song wraps long lines** to keep that size; otherwise text auto-fits without wrapping, as before.
38. **Showing a slide ends the Logo screen and the Countdown**, as it ends Black and Clear.
39. **Whisper is used when installed**, otherwise Chrome's speech engine. Its language is English unless set to "let it guess"; it has no Twi, Ga or Ewe mode.
40. **Operator screen redesigned** (user request: more professional, less text, no emoji). One set of hand-drawn line icons in `static/shared/icons.js` replaces all emoji and symbol characters. Pictures, videos and thumbnails stay (user's choice). Minor actions moved into options menus and tooltips.
41. **The schedule holds pictures and videos as well as songs,** and songs, media, themes, online results and files from Windows can be dragged to Schedule, Preview and Live.
42. **Pictures and videos can be shown on the screen** with sound, play/pause, restart and repeat. Next and Previous do nothing while one is up. The OBS overlay never shows them. After a restart a video comes back paused.
43. **Database version 4:** `setlist_items.song_id` is now optional and `media_id` was added; new column `live_state.media`.
44. **Nnwom is now a Windows desktop app** (user request). PyInstaller packs it with Python; Inno Setup makes `Nnwom-Setup.exe` (both approved by the user). Offline listening is included. It installs for one user without an administrator password.
45. **The app window is Microsoft Edge or Chrome in app mode**, so no new runtime library was needed. The app ends by itself shortly after the last screen on the computer is closed.
46. **In the installed app, songs are kept in `%LOCALAPPDATA%\Nnwom\data`,** apart from the program. The installer never contains this laptop's data.
47. **Code reorganised** (user request) into `backend/` (routes in `api/`, then `core/`, `library/`, `presentation/`, `listening/`, `desktop/`), `frontend/`, `packaging/` and `docs/`.
48. **A copy of the database is saved before an update changes it.**
49. **The installer is not code-signed,** so Windows shows a warning the first time. A signing certificate costs money; ask before adding one.
50. **The microphone is chosen in the Listen panel** and remembered by name. Silence is reported and never sent for recognition.
51. **Operator screen follows EasyWorship's layout** (user request, with screenshots of EasyWorship and ProPresenter): menu bar, toolbar of large coloured buttons with words, Schedule with small slide pictures, numbered slide lists, Preview and Live Output screens, and a library with a side list. Flat greys and one blue; no rounded cards, glows or section colours. `View > Preview panel` hides Preview. Icons are drawn for Nnwom, not copied.
52. **AudD is used only on request** (user request: it must not spend their account every day). An `Ask AudD` button sends one request; searching and listening are otherwise free.
53. **Saved songs are searched first, in typed and heard searches,** so both give results without internet.
54. **Fifteen public-domain hymns and spirituals are built in** (user asked for default songs from their song list). Copyrighted lyrics are not collected in bulk or put in the setup file; churches add those themselves.
55. **Wrong songs from Listen are prevented by evidence rules** (user: a wrong song makes people stop trusting it). A song is named only when at least two three-word phrases of the singing are in its lyrics; a title heard counts only if it has 12 letters or more; one song far ahead of all others is a sure match even when some words were misheard. Doubtful results are shown as "Possible" and never opened.
56. **A gospel catalog of 1,284 titles and 188 singers is bundled** (`data/catalog/gospel.csv`, made from the user's spreadsheet; no lyrics). It forgives spelling mistakes in titles and singers, and limits online results to gospel (a listed title of two words or more, or a listed or saved singer).
57. **Settings > Gospel library downloads the catalog's lyrics from LRCLIB** on request, one song at a time, in the background, so that search by a line and Listen work offline across the whole list. About 92% of a sample of 40 were found. Songs not found are remembered and not asked again. The user must hold the church's licence to show them (stated in the dialog).
58. **A typed line of a song finds the song online** (user: operators often know only a line). LRCLIB cannot search lyrics, so the line is searched on DuckDuckGo's lite page; page titles give candidate songs; each is fetched from LRCLIB and kept only if its lyrics contain the line. Catalog titles inside the line are tried first. A song found this way skips the gospel check only if the page that named it says gospel, worship, praise, hymn, christian or church. Results are otherwise gospel only; a **Show other songs** button searches without that limit (web search of titles alone was tried and let pop songs through, so it was removed).
59. **The Songs search covers singers and has a field menu** (user: a search for a singer showed 5 of many saved songs). The old index held titles and lyric lines only, so singers were never searched. `/api/search?field=any|title|author|copyright|words` now also matches title, singer and copyright with spelling mistakes forgiven (typed words that start a word, or a close spelling). Up to 400 results are returned.
60. **Follow the singing moves slides automatically** (user request; manual control always kept). A toolbar button and the `A` key listen with the Listen engines for up to ten minutes at a time, restarting itself. A slide counts as done when at least 60% of its words were heard and 75% of its last words match; the next slide counts as begun when 75% of its first words are heard and they are not words the current slide also has (so repeated lines do not skip ahead). The matching rules are in `followmatch.js`, tested with Node. Any change of slide by hand restarts the counting from there. It does nothing during black, logo, countdown, hidden words, media or live typing, and starting Listen turns it off (one microphone).
61. **Follow shows what it hears and can move by time** (user tried it and saw nothing move, with no way to tell why). A line under the Live screen shows the heard words, the share of the slide sung and the microphone level, and explains silence (earphones). A start-up bug that discarded the first words heard was fixed. `follow_seconds` (Settings) adds a timer of seconds per line as a backup; the words still move a slide sooner. Pauses on black, logo, countdown, hidden words, media and live typing.
62. **Automatic slides are timed by default, from the lines and words** (user: like Spotify's lyrics; a default that suits most songs, adjustable). A line takes 1 s plus 0.5 s a word (at least 2.2 s), +0.2 s after a comma, +0.4 s after a full stop, +1 s at the end of a verse; a slide is never under 3 s. The speed is changed with - and + (50% to 200%, remembered, `follow_speed`) or a fixed `follow_seconds` a line. `follow_mode` chooses time (default, no microphone), words, or both; with both, the timing learns the pace of the song from slides the singing finished. Up to five lines can be put on a slide. The rules are in `followmatch.js`, tested with Node.
63. **Automatic slides run on a clock fed by the recording's real line times** (user compared them with Spotify and found the word-count timer drifting and hard to correct). LRCLIB's synced lyrics (LRC) are fetched once per song (also by the gospel download), kept in `song_timing` as given, and matched to the current slides by their first lines on every request (`/api/songs/{id}/timing`), so editing or changing lines per slide needs no new timing; lines of another version are refused. On the page a clock (position, anchor, tempo) shows the slide it says, jumping forward to catch up and never back. A slide changed by hand re-anchors the clock and teaches the tempo (half way to the pace shown); Sync re-anchors without moving; Pause stops it; black, logo, countdown or hidden words freeze it. The tempo is kept per song, replacing the earlier global speed setting. Without timing, durations are estimated from the words as in item 62. Microphone modes still move a slide heard finished.
64. **The header buttons are -5s and +5s, not a tempo percentage** (user: wants to decide what to do when it is not in line). Each moves the clock 5 s; the clock never moves a slide back, so -5s only delays the next ones. The tempo is still learned from the operator's presses and kept per song, but has no control.
65. **Automatic slides err on the side of staying** (user: slides moved while a line was still being sung; wants it precise and the seconds adjustable). Estimates are longer (1.2 s a line + 0.6 s a word, at least 3 s a line, 4 s a slide); slides no longer appear 0.3 s early; the pace learned from presses ignores presses far off (outside 0.7-1.4 times) and stays within 0.8-1.25. The Timing panel sets, for each song and kept (`delay`, `per_line` in `song_timing`): a delay in seconds for every slide after the first (a recording is rarely sung as made) and the seconds for each line when there is no real timing. Teach it records the operator's Next presses as the song's own times (source `taught`, matched to slides by their first lines, so they survive changing lines per slide; a partly taught song is accepted, the rest estimated). With a microphone (`both`), a slide is not left until at least 60% of its words were heard and its last words matched, unless 5 s overdue or nothing is being heard. Reset removes the song's timing row.
66. **The phone remote shows every slide, the schedule, a search and Auto controls** (user asked for a PowerPoint-like strip to jump to any slide, the schedule, and more). Four tabs; the strip is the left column of Slides. New PIN-protected endpoints: `/api/remote/slides`, `/schedule`, `/search` and more actions in `/command` (goto, song, item, clear, logo, auto*). The automatic slides run in the laptop's page, so phone commands reach it as a `remote_auto` message through the hub and it reports its state back with `PUT /api/follow` (a `follow` message), at most once a second.
67. **Panels can be resized and drawn in four sizes** (user: why can't the sections be minimised or maximised; EasyWorship's Large/Medium/Small/Ledger menus). Draggable grips between Schedule, Preview and Live (shares of the width, remembered), double-click folds a panel, a header button maximises it, View > Reset layout; each list has a size menu.
68. **Schedules are saved as files and the operator is asked before losing changes** (user, with EasyWorship's "The current Schedule is not saved" box). Schedules were already kept in the database as edited, so Save adds a file in `<data>/schedules` (`POST /api/setlists/{id}/save`) that File > Open schedule turns back into a schedule (songs found again by id, else title). The question (Yes/No/Cancel) appears on File > Exit, on the window's close button (only the browser's own "Leave site?" can be shown while the window closes; if the operator stays, ours follows) and before a schedule is replaced. Exit calls `POST /api/system/quit`, which makes the launcher close the window and stop.
69. **Gospel lyrics websites are searched too** (user's Team Eternity "Yes Sir" was not found; sent a list of sites). Tested which answer a program: GospelVie (WordPress search API) and African Gospel Lyrics (search page) do, with one request at a time; Lyricsify, Genius, Musixmatch and Letras answer 403, life1025 is a radio site and damnlyrics has no search. Nnwom does not get round those blocks. `listening/sites.py` (`SiteFinder`) is added to typed searches only in the real app, results need the typed words in the title and singer or the typed line in the lyrics. For the blocked sites, Import now accepts `.lrc` files (`lrc_to_text`).
70. **Schedule right-click menu and Messages** (user sent EasyWorship's schedule menu and editor and asked for sermon-summary slides with templates, shapes, prayer points, picture/video backgrounds and importing). A schedule item can have its own title and note (`setlist_items.title`, `.note`; PATCH `/setlist-items/{id}`), and a right-click menu. A **message** is a song row with `kind='message'` and a `design` (per section: background, text look, shapes), so the schedule, Preview, Live, phone and projector work unchanged; it is left out of song searches, lists and duplicate checks (`SongStore.messages()`, `library/messages.py`, `library/message_templates.py`, `/api/messages`). Each slide carries `decor`, merged into the theme by `withDecor` in `slideview.js`, which also draws the shapes as SVG in percentages of the screen. An empty slide holds one invisible line (`BLANK`) so it still exists. Export/import is a JSON file; picture and video backgrounds are not inside it (media ids differ between laptops). Not done: importing PowerPoint files, and shapes on the phone. (Free text boxes were added next: `decor.texts`, and `decor.text_box` moves the slide's own words; the user asked for EasyWorship's drag-the-text behaviour. In the interface, "messages" are called "presentations".)


71. **Schedules are `.nnwom` files, welcome tour** (user: testing on a church laptop; EasyWorship's Confirm and Save dialogs). Save As uses the browser's `showSaveFilePicker` (type `.nnwom`); the installer registers `.nnwom` for the current user and the launcher accepts a file path (`/operator?open=`). The window X always shows the browser's own Leave app box (cannot be replaced); `pagehide` autosaves a copy by sendBeacon. `dialogs/tour.js`: 8-card 3D carousel, first run only (`nnwom-tour-done`), Help > Quick tour.

72. **Built-in backgrounds and song packs** (user supplied 21 videos/pictures; asked to bundle them, and to share many songs in one file). Files live in `data/backgrounds/` (`worship-motion-NN.mp4`, `worship-still-NN.jpg`), copied into the installer (`prepared/backgrounds`, spec datas) and added once to the media library by `MediaStore.import_backgrounds` (`seeded_media` setting; tests pass no folder). Song packs: `POST /songs/pack` returns `{kind:'nnwom-songs', songs:[{name,text}]}`; `.nnwomsongs` import goes through the same `/import` path in the frontend, or `POST /songs/pack/open-path` when double-clicked (installer registers the extension). Library table now supports Ctrl/Shift multi-select.

73. **Double-click adds to schedule; song editor with look** (user, with EasyWorship's Song Editor/Inspector). `songs.look` JSON (text_color, bold, italic, uppercase, shadow, align, position, font, outline) is cleaned by `clean_look` and laid over the theme by `Services.themes_for_song`, so Preview, Live, phone and stage all show it; `PATCH /songs/{id}/style {look}`. The editor (`dialogs/editor.js`) draws a client-side preview from the typed words with SlideView; Info boxes edit the Title/Artist/Credit header lines of the text.

74. **Closing the main window closes the projector window** (user). The Edge popup shares the app window's browser process, so the launcher saw a live "screen" and waited up to 2 minutes. The operator page now connects with `/ws?role=operator`; `Hub.operator_screens` counts them, and `QuitRule` ends the app 5 s after the last main window while only a projector window remains. The display page also closes itself 12 s after losing the server.

75. **Move and resize a song's words** (user, EasyWorship's text box). `look.text_box` {x,y,w,h in percent, cleaned by `clean_box`} joins the song look; `slideview.layout` uses `decor.text_box ?? theme.text_box`, so every screen shows it. In the editor `#ed-canvas` wraps the SlideView (`#ed-slide`) so the box handles are not clipped; `drag()` updates `look.text_box` in place (keeps the pointer-captured element stable). One box for the whole song.

76. **Double-click in the Online window** saves the result (if it is not saved) and adds it to the schedule, instead of showing it live (`finder.js addToSchedule`).

77. **Tried and reverted: showing "nnwom" instead of localhost.** `http://nnwom` is not a secure context, so the microphone and the Save As picker stopped working (and Edge showed an "unsupported flag" bar). The app opens `http://localhost:PORT` again. Only the 403 message no longer mentions localhost.
79. **Eleven lyrics sites, asked together** (user: Diana Hamilton's "Onwanwani" was found by Google on many sites but not by Nnwom). Probed ~100 candidate sites; only WordPress sites that answer `/wp-json/wp/v2/posts?search=` to a program and hold real lyrics were kept (`WORDPRESS` in `listening/sites.py`); LyricFind, Lyrics.com and Lyrics On Demand return empty pages or 404. Sites mixing news and downloads keep only posts that look like lyrics. If the full words find nothing, the longest word is tried alone; the result is still checked against all typed words. "Onwanwani" by Diana Hamilton is on none of these sites; the fallback is Import.
80. **Spotify-style syncing** (user pasted how Spotify times lyrics: timed lyric files from Musixmatch, a playback clock, a person tapping each line). Nnwom already did the same with LRCLIB's `.lrc` timing and the Auto clock; the missing part was the tapping tool. Added `dialogs/syncsong.js`: choose an audio file, play it in an `<audio>` element, Space marks the current slide at `audio.currentTime`, Backspace undoes, arrows skip 3 s; Save posts the times to the existing `/timing/taught` endpoint (source `taught`). Opened from a song's right-click menu or the Auto timing panel ("From a recording…"). Not built: ISRC matching (no ISRC in the data) and automatic alignment of an audio file (Whisper does not understand Twi).
81. **Shazam-style recognition for the church's own recordings** (user: Listen never named a song played from a laptop or phone, and said "Edge speech + offline" even online). Causes: Listen is speech recognition (Edge's online English engine, Whisper as backup) — it hears words, not songs, and cannot understand Twi or music; "Edge speech + offline" is the label for online Edge speech with Whisper as backup, not a fault. Real fingerprinting needs the recording of each song, which Nnwom does not have (it holds lyrics), so `listening/fingerprint.py` fingerprints recordings the church gives (11,025 Hz mono, 1024-sample Hann frames hopping 512, peaks that are the loudest in 25 bins x 15 frames and within 25 dB of the loudest nearby, each peak paired with the next 4 peaks 2-96 frames later, 22-bit hashes in SQLite tables `fingerprints` and `song_recordings`). A clip is named when at least 9 hashes agree on one moment and that is twice as many as any other song. The browser decodes any audio file to a WAV (`toWav`), so no ffmpeg is needed. Listen sends 5-second pieces to `POST /api/listen/fingerprint` while it listens. Tested on synthetic plucked-note music (quiet, noisy, clips starting between slices) and end to end with a fake microphone; not tested with a real room, speaker or live band.
82. **Word highlight, Live toggle, projector closes with the app** (user, with EasyWorship screenshots). (a) Setting `highlight_words` + `highlight_color` (screen settings). Auto's tick (`follow.js sendHighlight`) shares the slide's time among its words by length (+2 after , . ; : ! ?) and posts `POST /api/live/highlight` {song_id, slide_index, line, word}; the hub relays `{type: highlight}` to displays, which colour one `.w.sung` span (`SlideView.highlight`). Not stored; resent every 0.7 s because a redrawn screen forgets it; a message for another slide is ignored. Word by word, not phrase by phrase; not timed from the recording's words. (b) The Live button toggles: it asks the projector window on a `BroadcastChannel('nnwom-projector')` whether it is open (pong within 250 ms), and either sends `close` or opens it; it stays pressed while the window is open. (c) The projector window did not close when the main app did: the display's 12-second wait was restarted by every failed reconnect (the retry gap is at most 5 s), so it never ended. Fixed there, and the launcher now also ends every process started with the app's own `--user-data-dir` (`close_windows`, PowerShell) when it exits.
83. **AI Assistant tab** (first named Nyansa; user asked for English; then asked for Gemini/Anthropic/others and a key test) (user: a tab beside Presentations where the media team asks ChatGPT without signing in, with modes and one-click insert). `app/assistant.py` (modes, system prompts, OpenAI chat-completions streaming over urllib, injectable opener), `api/assistant.py` (`GET /assistant/status`, `POST /assistant` streams text, `POST /assistant/insert` makes or extends a presentation), settings `ai_provider` / `ai_key` / `ai_model`, `PROVIDERS` (openai, gemini native streaming, anthropic, groq, openrouter), `POST /assistant/check` tests a key before it is saved, `frontend/operator/library/assistant.js`. Needs the church's own key (no key is shipped). Not React: the app is plain ES modules. Also: the "All presentations" button now reloads the list (it is the only category). Not tested against the real OpenAI.
