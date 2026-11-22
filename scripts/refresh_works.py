"""Refresh Douban summaries/metadata for works whose intro is empty or English."""
from __future__ import annotations

import json
import re
import sqlite3
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server.providers import douban  # noqa: E402


def is_bad(text: str) -> bool:
    text = (text or "").strip()
    return not text or (bool(re.search(r"[A-Za-z]", text)) and not re.search(r"[\u4e00-\u9fff]", text))


def main() -> None:
    conn = sqlite3.connect(str(ROOT / "data" / "afterglow.db"))
    conn.row_factory = sqlite3.Row
    rows = conn.execute("SELECT id,title,media_type,douban_id,summary FROM works WHERE douban_id IS NOT NULL").fetchall()
    targets = [r for r in rows if is_bad(r["summary"])]
    print("targets", len(targets), flush=True)
    updated = 0
    for i, row in enumerate(targets, 1):
        data = None
        for attempt in range(3):
            data = douban.subject(row["media_type"], str(row["douban_id"]))
            if data:
                break
            time.sleep(1.5 + attempt)
        if not data:
            print("MISS", row["title"], flush=True)
            continue
        conn.execute(
            """UPDATE works SET title=?, original_title=?, year=?, creator=?, creators_json=?,
               genres_json=?, countries_json=?, languages_json=?, tags_json=?, summary=?,
               cover_url=COALESCE(NULLIF(?,''), cover_url), douban_rating=?, douban_votes=?,
               runtime_minutes=COALESCE(?,runtime_minutes), episodes_count=COALESCE(?,episodes_count),
               seasons_count=COALESCE(?,seasons_count), updated_at=CURRENT_TIMESTAMP WHERE id=?""",
            (
                data.get("title") or row["title"], data.get("original_title", ""), data.get("year"),
                data.get("creator", ""), json.dumps(data.get("creators", []), ensure_ascii=False),
                json.dumps(data.get("genres", []), ensure_ascii=False),
                json.dumps(data.get("countries", []), ensure_ascii=False),
                json.dumps(data.get("languages", []), ensure_ascii=False),
                json.dumps(data.get("tags", []), ensure_ascii=False), data.get("summary", ""),
                data.get("cover_url", ""), data.get("douban_rating"), data.get("douban_votes"),
                data.get("runtime_minutes"), data.get("episodes_count"), data.get("seasons_count"),
                row["id"],
            ),
        )
        conn.commit()
        updated += 1
        print(f"OK {i}/{len(targets)} {row['title']} {len(data.get('summary',''))}字", flush=True)
        time.sleep(0.55)
    print(json.dumps({"updated": updated, "targets": len(targets)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
