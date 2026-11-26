from __future__ import annotations

import json
import sqlite3
from typing import Any, Optional

from ..db import json_load
from ..providers import douban, imdb, tmdb
from . import library


def _local_works(conn: sqlite3.Connection, name: str) -> list[dict[str, Any]]:
    out = []
    for w in conn.execute(
        "SELECT id,title,media_type,year,cover_url,douban_id,imdb_id,tmdb_id,summary,genres_json,metadata_json FROM works"
    ).fetchall():
        meta = json_load(w["metadata_json"], {})
        cast = set((meta.get("actors_zh") or []) + (meta.get("actors") or []))
        if name not in cast:
            continue
        out.append({
            "media_type": w["media_type"], "title": w["title"], "year": w["year"],
            "cover_url": library.image_url(w["cover_url"] or ""),
            "douban_id": w["douban_id"], "imdb_id": w["imdb_id"], "tmdb_id": w["tmdb_id"],
            "work_id": w["id"], "summary": w["summary"] or "",
            "genres": json_load(w["genres_json"], []),
        })
    return out


def _serialize(row: sqlite3.Row, conn: sqlite3.Connection) -> dict[str, Any]:
    d = dict(row)
    works = json_load(d.pop("known_for_json", "[]"), [])
    # A TMDB filmography often omits Chinese dramas. The local library is the
    # authority for works the user actually owns. Dedupe by title/year because
    # TMDB entries have no work_id while local entries do.
    local = _local_works(conn, d.get("name") or "")
    local_keys = {(str(w.get("title") or "").strip(), w.get("year")) for w in local}
    works = [w for w in works if (str(w.get("title") or "").strip(), w.get("year")) not in local_keys]
    works = local + works
    for item in works:
        if not item.get("work_id"):
            item["work_id"] = library.find_existing(
                conn, str(item.get("douban_id") or ""), str(item.get("imdb_id") or ""),
                str(item.get("title") or ""), item.get("year"),
                str(item.get("tmdb_id") or ""),
            )
    d["works"] = works
    d["image_url"] = library.image_url(d.get("image_url", ""))
    return d


def ensure_basic(conn: sqlite3.Connection, name: str) -> Optional[sqlite3.Row]:
    row = conn.execute("SELECT * FROM people WHERE name=? ORDER BY updated_at DESC LIMIT 1", (name,)).fetchone()
    if row:
        return row
    data = douban.person_thumbnail(name)
    if not data:
        return None
    pid = "db:" + (data.get("douban_id") or name)
    conn.execute(
        """INSERT INTO people(id,name,douban_id,imdb_id,image_url,bio,source,known_for_json,updated_at)
           VALUES (?,?,?,?,?,?,?, '[]', CURRENT_TIMESTAMP)
           ON CONFLICT(id) DO UPDATE SET image_url=COALESCE(NULLIF(excluded.image_url,''),people.image_url),
           bio=COALESCE(NULLIF(excluded.bio,''),people.bio), updated_at=CURRENT_TIMESTAMP""",
        (pid, data.get("name") or name, data.get("douban_id"), data.get("imdb_id"),
         data.get("image_url", ""), data.get("bio", ""), "douban"),
    )
    return conn.execute("SELECT * FROM people WHERE id=?", (pid,)).fetchone()


def resolve_by_name(conn: sqlite3.Connection, name: str) -> Optional[dict[str, Any]]:
    name = (name or "").strip()
    if not name:
        return None
    row = conn.execute("SELECT * FROM people WHERE name=? ORDER BY updated_at DESC LIMIT 1", (name,)).fetchone()
    if row:
        works = json_load(row["known_for_json"], [])
        if works:
            return _serialize(row, conn)
    found = tmdb.find_person(name)
    person_data = tmdb.person(found["id"]) if found and found.get("id") else None
    if person_data:
        pid = "tmdb:" + str(person_data["tmdb_id"])
        conn.execute(
            """INSERT INTO people(id,name,tmdb_id,image_url,bio,source,known_for_json,updated_at)
               VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
               ON CONFLICT(id) DO UPDATE SET name=excluded.name,image_url=excluded.image_url,
               bio=excluded.bio,known_for_json=excluded.known_for_json,updated_at=CURRENT_TIMESTAMP""",
            (pid, person_data["name"], str(person_data["tmdb_id"]), person_data["image_url"],
             person_data["bio"], "tmdb", json.dumps(person_data["works"], ensure_ascii=False)),
        )
        return get(conn, pid)
    data = douban.search_person(name)
    if not data:
        return None
    works = []
    for w in data.get("works", []):
        item = dict(w)
        existing = library.find_existing(conn, item.get("douban_id", ""), item.get("imdb_id", ""),
                                         item.get("title", ""), item.get("year"))
        item["work_id"] = existing
        item["cover_url"] = library.image_url(item.get("cover_url", ""))
        works.append(item)
    pid = "db:" + data.get("douban_id", name)
    conn.execute(
        """INSERT INTO people(id,name,douban_id,imdb_id,image_url,bio,source,known_for_json,updated_at)
           VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name,image_url=excluded.image_url,
           bio=excluded.bio,known_for_json=excluded.known_for_json,updated_at=CURRENT_TIMESTAMP""",
        (pid, data.get("name") or name, data.get("douban_id"), data.get("imdb_id"),
         data.get("image_url", ""), data.get("bio", ""), "douban",
         json.dumps(works, ensure_ascii=False)),
    )
    return get(conn, pid)


def get(conn: sqlite3.Connection, person_id: str) -> Optional[dict[str, Any]]:
    row = conn.execute("SELECT * FROM people WHERE id=?", (person_id,)).fetchone()
    return _serialize(row, conn) if row else None


def cast_for_work(conn: sqlite3.Connection, work: dict[str, Any], lang: str = "zh") -> list[dict[str, Any]]:
    meta = work.get("metadata") or {}
    if meta.get("no_fixed_cast") or meta.get("anthology"):
        return []
    names = meta.get("actors") or []
    if not names and work.get("douban_id"):
        fresh = douban.subject(work.get("media_type", "movie"), str(work["douban_id"]), retry=False)
        if fresh:
            names = (fresh.get("metadata") or {}).get("actors") or []
            if names:
                meta.update(fresh.get("metadata") or {})
                conn.execute("UPDATE works SET metadata_json=? WHERE id=?",
                             (json.dumps(meta, ensure_ascii=False), work["id"]))
    if lang == "en":
        images = meta.get("actor_images_en") or meta.get("actor_images") or {}
        names = meta.get("actors_en") or names
    else:
        images = meta.get("actor_images_zh") or meta.get("actor_images") or {}
        names = meta.get("actors_zh") or names
    out = []
    for name in names[:8]:
        image = images.get(name, "") or (meta.get("actor_images") or {}).get(name, "")
        if image:
            row = conn.execute("SELECT id,image_url FROM people WHERE name=? ORDER BY updated_at DESC LIMIT 1", (name,)).fetchone()
            out.append({"name": name, "person_id": row["id"] if row else None,
                        "image_url": library.image_url(image)})
            continue
        row = ensure_basic(conn, name)
        out.append({
            "name": name,
            "person_id": row["id"] if row else None,
            "image_url": library.image_url(row["image_url"] or "") if row else "",
        })
    return out
