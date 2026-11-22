"""Backfill IMDb ratings for imported films and TV shows, locally.

GraphQL first; no Lightpanda unless --headless is passed. Safe to re-run.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server.db import db, init_db, json_load  # noqa: E402
from server.providers import imdb  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=80)
    ap.add_argument("--headless", action="store_true")
    ap.add_argument("--media", choices=["movie", "tv", "all"], default="all")
    args = ap.parse_args()
    init_db(seed=False)
    done = 0
    with db() as conn:
        media_filter = "media_type IN ('movie','tv')" if args.media == "all" else "media_type = ?"
        params = [args.limit] if args.media == "all" else [args.media, args.limit]
        rows = conn.execute(
            f"""SELECT id,title,original_title,year,media_type,imdb_id,imdb_rating
               FROM works WHERE {media_filter} AND (imdb_rating IS NULL OR imdb_id IS NULL)
               ORDER BY COALESCE(year,0) DESC LIMIT ?""",
            params,
        ).fetchall()
        for row in rows:
            work = dict(row)
            t = time.time()
            try:
                data = imdb.enrich(work, allow_headless=args.headless)
            except Exception as exc:
                print("ERR", work["title"], exc, flush=True)
                continue
            if not data:
                print("MISS", work["title"], flush=True)
                continue
            conn.execute(
                """UPDATE works SET imdb_id=?, imdb_rating=?, imdb_votes=?,
                   runtime_minutes=COALESCE(runtime_minutes, ?),
                   summary=CASE WHEN summary='' THEN ? ELSE summary END
                   WHERE id=?""",
                (data.get("imdb_id"), data.get("imdb_rating"), data.get("imdb_votes"),
                 data.get("imdb_runtime_minutes"), data.get("imdb_plot") or "", work["id"]),
            )
            conn.commit()
            done += 1
            print("OK", work["title"], "->", data.get("imdb_id"), data.get("imdb_rating"), f"{time.time()-t:.1f}s", flush=True)
            time.sleep(0.15)
    print(json.dumps({"updated": done, "requested": len(rows)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
