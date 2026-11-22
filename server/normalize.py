"""One-off, code-driven normalization for library rows.

This keeps the rules out of manual edits:
- infer an explicit season number for TV works that share one TMDB series
- prefer the Chinese poster already stored for the work
"""
from __future__ import annotations

import re
from collections import defaultdict
from typing import Any

from .db import db
from .providers import tmdb
from .services import library


def _season_from_title(title: str, seasons: list[dict[str, Any]]) -> int:
    for season in seasons:
        name = str(season.get("name") or "").strip()
        if name and name in title:
            return int(season.get("season_number") or 0)
    m = re.search(r"第\s*([0-9一二三四五六七八九十]+)\s*季", title)
    if m:
        value = m.group(1)
        if value.isdigit():
            return int(value)
        digits = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}
        return digits.get(value, 0)
    m = re.search(r"Season\s*(\d+)", title, flags=re.IGNORECASE)
    return int(m.group(1)) if m else 0


def assign_seasons(conn) -> int:
    rows = conn.execute(
        "SELECT id,title,tmdb_id,year FROM works WHERE media_type='tv' AND tmdb_id IS NOT NULL AND season_number IS NULL"
    ).fetchall()
    groups: dict[str, list[Any]] = defaultdict(list)
    for row in rows:
        groups[str(row["tmdb_id"])].append(row)
    changed = 0
    for tmdb_id, items in groups.items():
        if len(items) < 2:
            continue
        series = tmdb.details(int(tmdb_id), "tv", "zh-CN") or {}
        seasons = list(series.get("seasons") or [])
        for item in items:
            n = _season_from_title(item["title"] or "", seasons)
            if not n:
                same_year = [s for s in seasons if str(s.get("air_date") or "").startswith(str(item["year"] or ""))]
                if len(same_year) == 1:
                    n = int(same_year[0].get("season_number") or 0)
            if n:
                conn.execute("UPDATE works SET season_number=? WHERE id=?", (n, item["id"]))
                changed += 1
    return changed


def repair_covers(conn) -> int:
    changed = 0
    for row in conn.execute("SELECT id FROM works").fetchall():
        image = conn.execute(
            """SELECT id,url FROM work_images WHERE work_id=? AND kind='poster' AND lang='zh'
               ORDER BY CASE source WHEN 'douban' THEN 0 WHEN 'legacy' THEN 1 ELSE 2 END, id DESC LIMIT 1""",
            (row["id"],),
        ).fetchone()
        if image:
            conn.execute("UPDATE works SET cover_url=?,cover_image_id=? WHERE id=?",
                         (library.image_url(image["url"]), image["id"], row["id"]))
            changed += 1
    return changed


def run() -> dict[str, int]:
    with db() as conn:
        seasons = assign_seasons(conn)
        covers = repair_covers(conn)
    return {"seasons": seasons, "covers": covers}


if __name__ == "__main__":
    print(run())
