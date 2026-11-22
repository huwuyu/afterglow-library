from __future__ import annotations

import json
import sqlite3
from typing import Any, Optional

from ..db import json_load
from ..providers import douban, imdb
from . import library


def _serialize(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    d["works"] = json_load(d.pop("known_for_json", "[]"), [])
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
            return _serialize(row)
    data = douban.search_person(name)
    if not data:
        found = imdb.find_person(name)
        person_data = imdb.person(found["imdb_id"]) if found else None
        if not person_data:
            return None
        pid = "imdb:" + person_data["imdb_id"]
        conn.execute(
            """INSERT INTO people(id,name,douban_id,imdb_id,image_url,bio,source,known_for_json,updated_at)
               VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
               ON CONFLICT(id) DO UPDATE SET name=excluded.name,image_url=excluded.image_url,
               bio=excluded.bio,known_for_json=excluded.known_for_json,updated_at=CURRENT_TIMESTAMP""",
            (pid, person_data["name"], "", person_data["imdb_id"], person_data["image_url"],
             person_data["bio"], "imdb", json.dumps(person_data["works"], ensure_ascii=False)),
        )
        return get(conn, pid)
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
    return _serialize(row) if row else None


def cast_for_work(conn: sqlite3.Connection, work: dict[str, Any], lang: str = "zh") -> list[dict[str, Any]]:
    meta = work.get("metadata") or {}
    names = meta.get("actors") or []
    if not names and work.get("douban_id"):
        fresh = douban.subject(work.get("media_type", "movie"), str(work["douban_id"]), retry=False)
        if fresh:
            names = (fresh.get("metadata") or {}).get("actors") or []
            if names:
                meta.update(fresh.get("metadata") or {})
                conn.execute("UPDATE works SET metadata_json=? WHERE id=?",
                             (json.dumps(meta, ensure_ascii=False), work["id"]))
    if not names and work.get("imdb_id"):
        data = imdb.credits(str(work["imdb_id"]))
        if data:
            cast = data.get("cast") or []
            names = [c.get("name") for c in cast if c.get("name")]
            meta["actors"] = names
            meta["actors_en"] = names
            meta["actor_images"] = {c["name"]: c.get("image_url", "") for c in cast if c.get("name")}
            meta["actor_images_en"] = meta["actor_images"]
            meta["actor_ids"] = {c["name"]: c.get("imdb_id", "") for c in cast if c.get("name")}
            conn.execute("UPDATE works SET metadata_json=? WHERE id=?",
                         (json.dumps(meta, ensure_ascii=False), work["id"]))
    if lang == "en":
        localized = meta.get("actors_en") or []
        images = meta.get("actor_images_en") or {}
        if not localized:
            localized = [n for n in names if not any("\u4e00" <= ch <= "\u9fff" for ch in str(n))]
            images = meta.get("actor_images") or {}
    else:
        localized = meta.get("actors_zh") or []
        images = meta.get("actor_images_zh") or {}
        if not localized:
            localized = [n for n in names if any("\u4e00" <= ch <= "\u9fff" for ch in str(n))] or names
            images = meta.get("actor_images") or {}
    if localized:
        names = localized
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
