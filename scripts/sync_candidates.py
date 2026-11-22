"""Refresh only the recommendation candidate pool from server/data/seed.json."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server.db import db  # noqa: E402


def main() -> None:
    payload = json.loads((ROOT / "server" / "data" / "seed.json").read_text("utf-8"))
    candidates = payload.get("candidates", [])
    with db() as conn:
        conn.execute("DELETE FROM rec_history")
        conn.execute("DELETE FROM candidates")
        for c in candidates:
            conn.execute(
                """INSERT INTO candidates
                (media_type,title,year,creator,douban_id,imdb_id,cover_url,douban_rating,imdb_rating,
                 genres_json,countries_json,tags_json,summary,payload_json,used)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)""",
                (
                    c["media_type"], c["title"], c.get("year"), c.get("creator", ""),
                    c.get("douban_id"), c.get("imdb_id"), c.get("cover_url", ""),
                    c.get("douban_rating"), c.get("imdb_rating"),
                    json.dumps(c.get("genres", []), ensure_ascii=False),
                    json.dumps(c.get("countries", []), ensure_ascii=False),
                    json.dumps(c.get("tags", []), ensure_ascii=False),
                    c.get("summary", ""), json.dumps(c, ensure_ascii=False),
                ),
            )
        print(f"synced {len(candidates)} candidates")


if __name__ == "__main__":
    main()
