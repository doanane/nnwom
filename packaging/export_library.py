"""Write the songs of a Nnwom database into data/library/songs.jsonl.gz.

That file ships with the app, and a new laptop gets those songs the first time
it starts. Usage:  python packaging/export_library.py <path to nnwom.db>

Presentations (sermon slides) and songs made only for one service (temporary)
are left out.
"""

import gzip
import json
import sqlite3
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "data" / "library" / "songs.jsonl.gz"


def export(db_path: Path, out: Path = OUT) -> int:
    db = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    songs = db.execute(
        "SELECT * FROM songs WHERE kind = 'song' AND temporary = 0 AND status = 'approved' "
        "ORDER BY title_compact, created_at"
    ).fetchall()
    out.parent.mkdir(parents=True, exist_ok=True)
    seen: set[str] = set()
    count = 0
    with gzip.open(out, "wt", encoding="utf-8", compresslevel=9) as file:
        for song in songs:
            sections = []
            for sec in db.execute(
                "SELECT * FROM sections WHERE song_id = ? ORDER BY position", [song["id"]]
            ):
                lines = [
                    r["text"]
                    for r in db.execute(
                        "SELECT text FROM lines WHERE section_id = ? ORDER BY position",
                        [sec["id"]],
                    )
                ]
                sections.append([sec["type"], sec["label"], lines])
            words = "|".join(l for _, _, ls in sections for l in ls)
            key = f"{song['title_compact']}|{words}"
            if not words or key in seen:
                continue
            seen.add(key)
            file.write(
                json.dumps(
                    {
                        "title": song["title"],
                        "artist": song["artist"],
                        "languages": json.loads(song["languages"] or "[]"),
                        "credit": song["credit"],
                        "order": song["default_order"],
                        "sections": sections,
                    },
                    ensure_ascii=False,
                    separators=(",", ":"),
                )
                + "\n"
            )
            count += 1
    return count


if __name__ == "__main__":
    print(export(Path(sys.argv[1])), "songs written to", OUT)
