"""Make data/library/bible.json.gz, the Bibles that come with Nnwom.

    python packaging/make_bible.py

Both are in the public domain: the King James Version and the Bible in Basic
English. The text comes from github.com/thiagobodruk/bible (json/en_kjv.json and
json/en_bbe.json). Run it only when the Bibles need to change.
"""

import gzip
import json
import urllib.request
from pathlib import Path

SOURCE = "https://raw.githubusercontent.com/thiagobodruk/bible/master/json/{}.json"
VERSIONS = (
    ("kjv", "KJV", "King James Version", "en_kjv"),
    ("bbe", "BBE", "Bible in Basic English", "en_bbe"),
)
OUT = Path(__file__).resolve().parent.parent / "data" / "library" / "bible.json.gz"


def fetch(name: str) -> list[dict]:
    with urllib.request.urlopen(SOURCE.format(name), timeout=60) as reply:
        return json.loads(reply.read().decode("utf-8-sig"))


def main() -> None:
    versions = []
    for ident, short, title, name in VERSIONS:
        books = fetch(name)
        if len(books) != 66:
            raise SystemExit(f"{title}: expected 66 books, got {len(books)}")
        verses = sum(len(c) for b in books for c in b["chapters"])
        print(f"{title}: {len(books)} books, {verses} verses")
        versions.append(
            {
                "id": ident,
                "short": short,
                "name": title,
                "books": [
                    {"name": b["name"], "chapters": [[v.strip() for v in c] for c in b["chapters"]]}
                    for b in books
                ],
            }
        )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUT, "wt", encoding="utf-8", compresslevel=9) as out:
        json.dump({"versions": versions}, out, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
