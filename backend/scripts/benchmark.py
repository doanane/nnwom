r"""Time searches in a library of 5,000 made-up songs.

.venv\Scripts\python.exe backend\scripts\benchmark.py
"""

import random
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.core.db import Database  # noqa: E402
from app.core.settings import Settings  # noqa: E402
from app.library.parser import Section, Song  # noqa: E402
from app.library.search import SearchEngine  # noqa: E402
from app.library.songs import SongStore  # noqa: E402
from app.presentation.hub import Hub  # noqa: E402
from app.presentation.live import LiveController  # noqa: E402

SONGS = 5000
WORDS = (
    "yɛda wo ase awurade nyame ɔsɔro kɛse ayeyi nkwa din tumi adom me yesu "
    "kristo honhom kronkron da biara mawu ƒe ŋkɔ praise lord glory holy king "
    "grace mercy love heart sing forever worship name saviour jesus hallelujah "
    "amen the of and my is in you we our come all great wonderful faithful"
).split()


def made_up_song(rng: random.Random, number: int) -> Song:
    def line() -> str:
        words = rng.choices(WORDS, k=rng.randint(3, 8))
        return " ".join(words).capitalize()

    sections = [
        Section("verse", "Verse 1", [line() for _ in range(6)], 1),
        Section("chorus", "Chorus", [line() for _ in range(4)]),
        Section("verse", "Verse 2", [line() for _ in range(6)], 2),
        Section("bridge", "Bridge", [line() for _ in range(4)]),
    ]
    return Song(title=f"{line()} {number}", sections=sections)


def main() -> None:
    rng = random.Random(1)
    with tempfile.TemporaryDirectory() as folder:
        db = Database(Path(folder) / "bench.db")
        search = SearchEngine(db)
        songs = SongStore(db, search)
        print(f"Adding {SONGS} songs ({SONGS * 20} lines)...")
        db.execute("PRAGMA synchronous = OFF")  # only to build the library faster
        ids = [songs.create(made_up_song(rng, n)) for n in range(SONGS)]
        db.execute("PRAGMA synchronous = FULL")

        started = time.perf_counter()
        search = SearchEngine(db)
        seconds = time.perf_counter() - started
        print(f"Loading the search index at start-up: {seconds:.2f} s")

        queries = [
            "y",
            "wo",
            "yed",
            "yeda",
            "yeda wo ase",
            "woye",
            "the lord",
            "osoro nyame",
            "hallelujah amen",
            "praize the lrod",
            "wunderful faithfull",
            "kristo honhom kronkron",
            "zzzzqqqq",
            "no such words here at all",
            "a very long line that somebody pasted into the search box by mistake",
        ]
        search.search("warm up the fuzzy cache zz")
        worst = 0.0
        for query in queries:
            times = []
            for _ in range(5):
                started = time.perf_counter()
                found = search.search(query)
                times.append((time.perf_counter() - started) * 1000)
            typical = sorted(times)[len(times) // 2]
            worst = max(worst, typical)
            print(f"  {typical:7.1f} ms  {len(found):3d} results  {query!r}")
        print(f"Slowest search: {worst:.1f} ms (target: under 100 ms)")

        settings = Settings(db)
        live = LiveController(db, SongStore(db, search), settings, Hub())
        live.set_live(ids[0], 0, "operator")
        started = time.perf_counter()
        for number in range(100):
            live.step(1 if number % 2 == 0 else -1, "operator")
        average = (time.perf_counter() - started) * 10
        print(f"Slide change (saved to disk): {average:.1f} ms")

        song = songs.get(ids[0])
        started = time.perf_counter()
        songs.update(ids[0], song.song, song.status)
        search.search("praize the lrod")
        print(
            f"Save a song, then search: {(time.perf_counter() - started) * 1000:.1f} ms"
        )
        db.close()


if __name__ == "__main__":
    main()
