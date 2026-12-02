from __future__ import annotations

import hashlib
import json
import sqlite3
from datetime import datetime
from typing import Any, Optional
from urllib.parse import quote

from .. import auth
from ..db import json_load, work_from_row
from ..providers import douban, imdb

WORK_SELECT = """
SELECT w.*,
       e.status AS entry_status, e.rating AS entry_rating, e.review AS entry_review,
       e.favorite AS entry_favorite, e.progress AS entry_progress,
       e.started_at AS entry_started_at, e.finished_at AS entry_finished_at,
       e.created_at AS entry_created_at, e.updated_at AS entry_updated_at,
       e.remote_synced_at AS entry_remote_synced_at,
       e.remote_snapshot_json AS entry_remote_snapshot
FROM works w
LEFT JOIN entries e ON e.work_id = w.id
"""


def image_url(url: str) -> str:
    if not url:
        return ""
    if url.startswith("/static/") or url.startswith("/api/"):
        return url
    return "/api/image?url=" + quote(url, safe="")


def media_label(media_type: str) -> str:
    return {"movie": "电影", "tv": "剧集", "music": "音乐", "book": "图书"}.get(media_type, media_type)


def status_label(media_type: str, status: str) -> str:
    if status == "browsed":
        return "仅浏览"
    if not status:
        return "未标记"
    if status == "done":
        return {"movie": "已看", "tv": "已看", "music": "已听", "book": "已读"}.get(media_type, "已完成")
    if status == "wish":
        return {"movie": "想看", "tv": "想看", "music": "想听", "book": "想读"}.get(media_type, "想做")
    if status == "doing":
        return "进行中"
    return "搁置"


def list_works(conn: sqlite3.Connection, media_type: str = "", status: str = "", q: str = "",
               series_id: int = 0, limit: int = 300) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if media_type and media_type != "all":
        clauses.append("w.media_type = ?")
        params.append(media_type)
    if status and status != "all":
        if status == "inlibrary":
            clauses.append("e.status IS NOT NULL")
        else:
            clauses.append("e.status = ?")
            params.append(status)
    else:
        clauses.append("e.status IS NOT NULL")
    if q:
        clauses.append("(w.title LIKE ? OR w.original_title LIKE ? OR w.creator LIKE ?)")
        like = f"%{q}%"
        params.extend([like, like, like])
    if series_id:
        clauses.append("w.series_id = ?")
        params.append(series_id)
    sql = WORK_SELECT + (" WHERE " + " AND ".join(clauses) if clauses else "")
    if series_id:
        sql += " ORDER BY COALESCE(w.series_order, 999), COALESCE(w.year, 0), w.id LIMIT ?"
    else:
        sql += " ORDER BY COALESCE(w.year, 0) DESC, w.id DESC LIMIT ?"
    params.append(limit)
    return [serialize(work_from_row(r)) for r in conn.execute(sql, params).fetchall()]


def get_work(conn: sqlite3.Connection, work_id: int) -> Optional[dict[str, Any]]:
    row = conn.execute(WORK_SELECT + " WHERE w.id = ?", (work_id,)).fetchone()
    if not row:
        return None
    work = serialize(work_from_row(row))
    if work.get("series_id"):
        sib = conn.execute(
            WORK_SELECT + " WHERE w.series_id = ? ORDER BY COALESCE(w.series_order, 999), w.year",
            (work["series_id"],),
        ).fetchall()
        work["series_works"] = [serialize(work_from_row(r)) for r in sib]
        sr = conn.execute("SELECT * FROM series WHERE id = ?", (work["series_id"],)).fetchone()
        work["series"] = dict(sr) if sr else None
    else:
        work["series_works"] = []
        work["series"] = None
    return work


def serialize(work: dict[str, Any]) -> dict[str, Any]:
    work["cover_url"] = image_url(work.get("cover_url", ""))
    work["type_label"] = media_label(work.get("media_type", ""))
    entry = work.get("entry")
    if entry:
        entry["status_label"] = status_label(work.get("media_type", ""), entry.get("status", ""))
    return work


def no_fixed_cast(work: dict[str, Any]) -> bool:
    meta = work.get("metadata") or {}
    return bool(meta.get("no_fixed_cast") or meta.get("anthology"))


def find_existing(conn: sqlite3.Connection, douban_id: str = "", imdb_id: str = "",
                  title: str = "", year: Optional[int] = None, tmdb_id: str = "") -> Optional[int]:
    if douban_id:
        row = conn.execute("SELECT id FROM works WHERE douban_id = ?", (douban_id,)).fetchone()
        if row:
            return row[0]
    if imdb_id:
        row = conn.execute("SELECT id FROM works WHERE imdb_id = ? ORDER BY id LIMIT 1", (imdb_id,)).fetchone()
        if row:
            return row[0]
    if tmdb_id:
        row = conn.execute("SELECT id FROM works WHERE tmdb_id = ? ORDER BY id LIMIT 1", (tmdb_id,)).fetchone()
        if row:
            return row[0]
    if title:
        if year:
            row = conn.execute("SELECT id FROM works WHERE title = ? AND year = ?", (title, year)).fetchone()
        else:
            row = conn.execute("SELECT id FROM works WHERE title = ?", (title,)).fetchone()
        if row:
            return row[0]
    return None




def get_posters(conn: sqlite3.Connection, work_id: int) -> dict[str, str]:
    rows = conn.execute(
        """SELECT url,lang,source,is_primary FROM work_images
           WHERE work_id=? AND kind='poster' ORDER BY is_primary DESC, id DESC""",
        (work_id,),
    ).fetchall()
    out: dict[str, str] = {}
    for row in rows:
        lang = (row["lang"] or "").split("-")[0] or "neutral"
        if lang not in out:
            out[lang] = image_url(row["url"])
    return out


def add_poster(conn: sqlite3.Connection, work_id: int, source: str, lang: str,
               url: str, primary: bool = False) -> None:
    if not url:
        return
    conn.execute(
        """INSERT OR IGNORE INTO work_images(work_id,source,kind,lang,url,is_primary)
           VALUES(?,?,'poster',?,?,?)""",
        (work_id, source, lang, url, 1 if primary else 0),
    )


def work_sources(conn: sqlite3.Connection, work_id: int) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM work_sources WHERE work_id=? ORDER BY source", (work_id,)).fetchall()
    return [dict(r) for r in rows]


def source_bundle(conn: sqlite3.Connection, work_id: int, source: str, lang: str = "") -> dict[str, Any]:
    src = conn.execute("SELECT * FROM work_sources WHERE work_id=? AND source=?", (work_id, source)).fetchone()
    summaries = conn.execute("SELECT lang,text,updated_at FROM work_summaries WHERE work_id=? AND source=? ORDER BY lang", (work_id, source)).fetchall()
    ratings = conn.execute("SELECT * FROM work_ratings WHERE work_id=? AND source=?", (work_id, source)).fetchall()
    credits = conn.execute(
        """SELECT person_id,role,lang,name,character,ord,image_url FROM work_credits
           WHERE work_id=? AND source=? AND (?='' OR lang=?) ORDER BY role, ord""",
        (work_id, source, lang, lang),
    ).fetchall()
    images = conn.execute(
        "SELECT kind,lang,url,width,height,is_primary FROM work_images WHERE work_id=? AND source=? ORDER BY kind,is_primary DESC,id DESC",
        (work_id, source),
    ).fetchall()
    return {
        "source": dict(src) if src else {"work_id": work_id, "source": source, "status": "missing"},
        "summaries": [dict(r) for r in summaries],
        "ratings": [dict(r) for r in ratings],
        "credits": [dict(r) for r in credits],
        "images": [{**dict(r), "url": image_url(r["url"])} for r in images],
    }


def save_source(conn: sqlite3.Connection, work_id: int, source: str, source_id: str = "",
                url: str = "", status: str = "ok", payload: Optional[dict[str, Any]] = None) -> None:
    conn.execute(
        """INSERT INTO work_sources(work_id,source,source_id,url,status,synced_at,payload_json)
           VALUES(?,?,?,?,?,CURRENT_TIMESTAMP,?)
           ON CONFLICT(work_id,source) DO UPDATE SET source_id=excluded.source_id,url=excluded.url,
           status=excluded.status,synced_at=CURRENT_TIMESTAMP,payload_json=excluded.payload_json""",
        (work_id, source, source_id, url, status, json.dumps(payload or {}, ensure_ascii=False)),
    )


def save_summary(conn: sqlite3.Connection, work_id: int, source: str, lang: str, text: str) -> None:
    if text:
        conn.execute(
            """INSERT INTO work_summaries(work_id,source,lang,text,updated_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)
               ON CONFLICT(work_id,source,lang) DO UPDATE SET text=excluded.text,updated_at=CURRENT_TIMESTAMP""",
            (work_id, source, lang, text),
        )


def save_rating(conn: sqlite3.Connection, work_id: int, source: str, score: Any,
                votes: Any = None, scale: float = 10, url: str = "") -> None:
    if score is None:
        return
    conn.execute(
        """INSERT INTO work_ratings(work_id,source,score,scale,votes,url,updated_at)
           VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP)
           ON CONFLICT(work_id,source) DO UPDATE SET score=excluded.score,scale=excluded.scale,
           votes=excluded.votes,url=excluded.url,updated_at=CURRENT_TIMESTAMP""",
        (work_id, source, float(score), scale, votes, url),
    )


def save_credits(conn: sqlite3.Connection, work_id: int, source: str, lang: str,
                 cast: list[dict[str, Any]], directors: list[str], writers: list[str]) -> None:
    conn.execute("DELETE FROM work_credits WHERE work_id=? AND source=? AND lang=?", (work_id, source, lang))
    for idx, person in enumerate(cast):
        name = str(person.get("name") or "").strip()
        if not name:
            continue
        conn.execute(
            """INSERT OR IGNORE INTO work_credits(work_id,person_id,role,source,lang,name,character,ord,image_url)
               VALUES(?,?,?,?,?,?,?,?,?)""",
            (work_id, person.get("id") or person.get("imdb_id") or "", "cast", source, lang, name,
             person.get("character") or person.get("characters") or "", idx, person.get("image_url") or ""),
        )
    for role, people in (("director", directors), ("writer", writers)):
        for idx, name in enumerate(people or []):
            conn.execute(
                """INSERT OR IGNORE INTO work_credits(work_id,role,source,lang,name,ord) VALUES(?,?,?,?,?,?)""",
                (work_id, role, source, lang, str(name), idx),
            )

def apply_tmdb(work: dict[str, Any], data: dict[str, Any], keep_douban: bool = False) -> dict[str, Any]:
    """Merge TMDB data.

    `keep_douban=True` keeps Douban's title, year and poster (the work's identity)
    while still taking TMDB's synopsis, cast, crew, episodes and TMDB rating.
    """
    protected = {"title", "title_zh", "year", "cover_url"} if keep_douban else set()
    out = dict(work)
    for key in ("title", "title_zh", "title_en", "original_title", "year", "creator", "creators", "genres", "countries",
                "languages", "summary", "summary_zh", "summary_en", "cover_url", "tmdb_id",
                "tmdb_rating", "tmdb_votes", "tmdb_url", "runtime_minutes", "episodes_count",
                "seasons_count", "imdb_id", "summary_source"):
        value = data.get(key)
        if value in (None, "", []):
            continue
        if key in protected and out.get(key) not in (None, "", []):
            continue
        out[key] = value
    if data.get("metadata"):
        meta = dict(out.get("metadata") or {})
        meta.update({k: v for k, v in data["metadata"].items() if v not in (None, "", [])})
        out["metadata"] = meta
    return out


def apply_imdb(conn: sqlite3.Connection, work_id: int, work: dict[str, Any]) -> dict[str, Any]:
    data = imdb.enrich(work)
    if not data:
        return {"ok": False, "message": "没有找到匹配的 IMDb 条目"}
    if data:
        conn.execute(
            """UPDATE works SET imdb_id=?, imdb_rating=?, imdb_votes=?,
               runtime_minutes=COALESCE(runtime_minutes, ?),
               summary_en=CASE WHEN summary_en='' THEN ? ELSE summary_en END,
               summary=CASE WHEN summary='' THEN ? ELSE summary END,
               summary_source=CASE WHEN summary='' THEN 'imdb' ELSE summary_source END,
               cover_url=CASE WHEN cover_url='' THEN ? ELSE cover_url END,
               updated_at=? WHERE id=?""",
            (
                data.get("imdb_id"), data.get("imdb_rating"), data.get("imdb_votes"),
                data.get("imdb_runtime_minutes"), data.get("imdb_plot") or "",
                data.get("imdb_plot") or "", data.get("imdb_cover") or "",
                datetime.utcnow().isoformat(timespec="seconds"), work_id,
            ),
        )
    if data and data.get("imdb_id"):
        extra = imdb.credits(str(data["imdb_id"]))
        if extra:
            meta = dict(work.get("metadata") or {})
            cast = extra.get("cast") or []
            if cast:
                names = [c["name"] for c in cast if c.get("name")]
                images = {c["name"]: c.get("image_url", "") for c in cast if c.get("name")}
                ids = {c["name"]: c.get("imdb_id", "") for c in cast if c.get("name")}
                chars = {c["name"]: " / ".join(c.get("characters") or []) for c in cast if c.get("name")}
                meta["actors_en"] = names
                meta["actor_images_en"] = images
                meta["actor_ids_en"] = ids
                meta["characters_en"] = chars
                if not meta.get("actors"):
                    meta["actors"] = names
                    meta["actor_images"] = images
                    meta["actor_ids"] = ids
                    meta["characters"] = chars
            for key in ("directors", "writers", "release_dates", "aka"):
                if extra.get(key) and not meta.get(key):
                    meta[key] = extra[key]
            conn.execute("UPDATE works SET metadata_json=? WHERE id=?",
                         (json.dumps(meta, ensure_ascii=False), work_id))
            conn.execute(
                """UPDATE works SET countries_json=CASE WHEN countries_json='[]' THEN ? ELSE countries_json END,
                   languages_json=CASE WHEN languages_json='[]' THEN ? ELSE languages_json END
                   WHERE id=?""",
                (json.dumps(extra.get("countries") or [], ensure_ascii=False),
                 json.dumps(extra.get("languages") or [], ensure_ascii=False), work_id),
            )
    return {"ok": True, "data": data}


def insert_work(conn: sqlite3.Connection, w: dict[str, Any], entry: Optional[dict[str, Any]] = None) -> int:
    cur = conn.execute(
        """INSERT INTO works
        (media_type,title,title_zh,title_en,original_title,year,creator,creators_json,genres_json,countries_json,
         languages_json,tags_json,summary,summary_zh,summary_en,cover_url,
         douban_id,douban_url,douban_rating,douban_votes,imdb_id,imdb_rating,imdb_votes,
         tmdb_id,tmdb_rating,tmdb_votes,tmdb_url,runtime_minutes,episodes_count,seasons_count,series_id,series_order,source,
         summary_source,metadata_json)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (
            w.get("media_type", "movie"), w.get("title", ""), w.get("title_zh", ""), w.get("title_en", ""), w.get("original_title", ""),
            w.get("year"), w.get("creator", ""),
            json.dumps(w.get("creators", []), ensure_ascii=False),
            json.dumps(w.get("genres", []), ensure_ascii=False),
            json.dumps(w.get("countries", []), ensure_ascii=False),
            json.dumps(w.get("languages", []), ensure_ascii=False),
            json.dumps(w.get("tags", []), ensure_ascii=False),
            w.get("summary", ""), w.get("summary_zh", ""), w.get("summary_en", ""),
            w.get("cover_url", ""),
            w.get("douban_id") or None, w.get("douban_url", ""), w.get("douban_rating"), w.get("douban_votes"),
            w.get("imdb_id") or None, w.get("imdb_rating"), w.get("imdb_votes"),
            w.get("tmdb_id") or None, w.get("tmdb_rating"), w.get("tmdb_votes"), w.get("tmdb_url", ""),
            w.get("runtime_minutes"), w.get("episodes_count"), w.get("seasons_count"),
            w.get("series_id"), w.get("series_order"), w.get("source", "douban"),
            w.get("summary_source") or ("douban" if w.get("summary") else None),
            json.dumps(w.get("metadata", {}), ensure_ascii=False),
        ),
    )
    work_id = int(cur.lastrowid)
    if entry:
        upsert_entry(conn, work_id, entry)
    return work_id


def update_work(conn: sqlite3.Connection, work_id: int, w: dict[str, Any]) -> None:
    conn.execute(
        """UPDATE works SET title=COALESCE(NULLIF(?,''),title),
           title_zh=COALESCE(NULLIF(?,''),title_zh),
           title_en=COALESCE(NULLIF(?,''),title_en),
           original_title=COALESCE(NULLIF(?,''),original_title),
           year=COALESCE(?,year), creator=COALESCE(NULLIF(?,''),creator),
           creators_json=?, genres_json=?, countries_json=?, languages_json=?, tags_json=?,
           summary=COALESCE(NULLIF(?,''),summary),
           summary_zh=COALESCE(NULLIF(?,''),summary_zh),
           summary_en=COALESCE(NULLIF(?,''),summary_en),
           summary_source=COALESCE(NULLIF(?,''),summary_source),
           cover_url=COALESCE(NULLIF(?,''),cover_url),
           douban_id=COALESCE(NULLIF(?,''),douban_id), douban_url=COALESCE(NULLIF(?,''),douban_url),
           douban_rating=COALESCE(?,douban_rating), douban_votes=COALESCE(?,douban_votes),
           imdb_id=COALESCE(NULLIF(?,''),imdb_id), imdb_rating=COALESCE(?,imdb_rating),
           imdb_votes=COALESCE(?,imdb_votes),
           tmdb_id=COALESCE(NULLIF(?,''),tmdb_id), tmdb_rating=COALESCE(?,tmdb_rating),
           tmdb_votes=COALESCE(?,tmdb_votes), tmdb_url=COALESCE(NULLIF(?,''),tmdb_url),
           runtime_minutes=COALESCE(?,runtime_minutes),
           episodes_count=COALESCE(?,episodes_count), seasons_count=COALESCE(?,seasons_count),
           updated_at=? WHERE id=?""",
        (
            w.get("title", ""), w.get("title_zh", ""), w.get("title_en", ""), w.get("original_title", ""), w.get("year"), w.get("creator", ""),
            json.dumps(w.get("creators", []), ensure_ascii=False),
            json.dumps(w.get("genres", []), ensure_ascii=False),
            json.dumps(w.get("countries", []), ensure_ascii=False),
            json.dumps(w.get("languages", []), ensure_ascii=False),
            json.dumps(w.get("tags", []), ensure_ascii=False),
            w.get("summary", ""), w.get("summary_zh", ""), w.get("summary_en", ""),
            w.get("summary_source", ""),
            w.get("cover_url", ""), w.get("douban_id", ""),
            w.get("douban_url", ""), w.get("douban_rating"), w.get("douban_votes"),
            w.get("imdb_id", ""), w.get("imdb_rating"), w.get("imdb_votes"),
            w.get("tmdb_id", ""), w.get("tmdb_rating"), w.get("tmdb_votes"), w.get("tmdb_url", ""),
            w.get("runtime_minutes"), w.get("episodes_count"), w.get("seasons_count"),
            datetime.utcnow().isoformat(timespec="seconds"), work_id,
        ),
    )
    if w.get("metadata"):
        conn.execute("UPDATE works SET metadata_json=? WHERE id=?",
                     (json.dumps(w.get("metadata", {}), ensure_ascii=False), work_id))


def season_number(conn: sqlite3.Connection, work: dict[str, Any]) -> int:
    """Return the explicit season number, or a 1-based rank within a matching series."""
    if work.get("season_number"):
        return int(work["season_number"])
    if work.get("media_type") != "tv" or not work.get("series_id") or not work.get("tmdb_id"):
        return 0
    rows = conn.execute(
        "SELECT id FROM works WHERE series_id=? AND tmdb_id=? ORDER BY series_order,id",
        (work["series_id"], work["tmdb_id"]),
    ).fetchall()
    if len(rows) < 2:
        return 0
    for index, row in enumerate(rows, 1):
        if row["id"] == work["id"]:
            return index
    return 0


def replace_episodes(conn: sqlite3.Connection, work_id: int, episodes: list[dict[str, Any]]) -> None:
    conn.execute("DELETE FROM episodes WHERE work_id=?", (work_id,))
    for ep in episodes:
        conn.execute(
            """INSERT OR REPLACE INTO episodes
               (work_id,season,episode,title,title_zh,title_en,summary,summary_zh,summary_en,
                air_date,cover_url,cast_json,douban_id,source,tmdb_id)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (work_id, ep.get("season") or 1, ep.get("episode") or 1, ep.get("title", ""),
             ep.get("title_zh", ""), ep.get("title_en", ""), ep.get("summary", ""),
             ep.get("summary_zh", ""), ep.get("summary_en", ""), ep.get("air_date", ""),
             ep.get("cover_url", ""), json.dumps(ep.get("cast", []), ensure_ascii=False),
             ep.get("douban_id", ""), ep.get("source", "tmdb"), ep.get("tmdb_id", "")),
        )


def get_episodes(conn: sqlite3.Connection, work_id: int) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM episodes WHERE work_id=? ORDER BY season,episode", (work_id,)).fetchall()
    out = []
    for row in rows:
        d = dict(row)
        d["cast"] = json_load(d.pop("cast_json", "[]"), [])
        d["cover_url"] = image_url(d.get("cover_url", ""))
        out.append(d)
    return out


def douban_entry_to_local(entry: Optional[dict[str, Any]]) -> dict[str, Any]:
    """Douban stars are 1-5; the local UI and model use 10-point ratings."""
    out = dict(entry or {})
    if out.get("rating") is not None:
        out["rating"] = float(out["rating"]) * 2
    return out


def entry_state(entry: Optional[dict[str, Any]]) -> dict[str, Any]:
    if not entry:
        return {"status": "", "rating": None, "review": ""}
    return {
        "status": entry.get("status") or "",
        "rating": entry.get("rating"),
        "review": entry.get("review") or "",
    }


def set_remote_snapshot(conn: sqlite3.Connection, work_id: int, state: dict[str, Any]) -> None:
    conn.execute(
        "UPDATE entries SET remote_snapshot_json=?, remote_synced_at=? WHERE work_id=?",
        (json.dumps(state, ensure_ascii=False), datetime.utcnow().isoformat(timespec="seconds"), work_id),
    )


def upsert_entry(conn: sqlite3.Connection, work_id: int, entry: dict[str, Any]) -> None:
    status = entry.get("status")
    if status is None:
        status = "wish"
    if status and status not in ("done", "wish", "doing", "dropped", "browsed"):
        status = "wish"
    now = datetime.utcnow().isoformat(timespec="seconds")
    existing = conn.execute("SELECT * FROM entries WHERE work_id=?", (work_id,)).fetchone()
    if existing:
        rating = entry.get("rating", existing["rating"])
        review = entry.get("review", existing["review"])
        favorite = int(bool(entry.get("favorite", existing["favorite"])))
        if rating is not None and float(rating) >= 10:
            favorite = 1
        progress = entry.get("progress", existing["progress"])
        started = entry.get("started_at", existing["started_at"])
        finished = entry.get("finished_at", existing["finished_at"])
        if status == "done" and not finished:
            finished = now
        if status == "doing" and not started:
            started = now
        conn.execute(
            """UPDATE entries SET status=?,rating=?,review=?,favorite=?,progress=?,started_at=?,
               finished_at=?,updated_at=? WHERE work_id=?""",
            (status, rating, review or "", favorite, progress or 0, started, finished, now, work_id),
        )
    else:
        finished = entry.get("finished_at")
        started = entry.get("started_at")
        if status == "done" and not finished:
            finished = now
        if status == "doing" and not started:
            started = now
        insert_rating = entry.get("rating")
        conn.execute(
            """INSERT INTO entries(work_id,status,rating,review,favorite,progress,started_at,finished_at,updated_at)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (work_id, status, insert_rating, entry.get("review", "") or "",
             1 if entry.get("favorite") or (insert_rating is not None and float(insert_rating) >= 10) else 0,
             entry.get("progress") or 0, started, finished, now),
        )


def delete_entry(conn: sqlite3.Connection, work_id: int) -> None:
    conn.execute("DELETE FROM entries WHERE work_id=?", (work_id,))


def stats(conn: sqlite3.Connection) -> dict[str, Any]:
    rows = conn.execute(WORK_SELECT + " WHERE e.status IS NOT NULL AND e.status <> 'browsed'").fetchall()
    works = [work_from_row(r) for r in rows]
    by_type: dict[str, dict[str, Any]] = {}
    status_counts = {"done": 0, "wish": 0, "doing": 0, "dropped": 0}
    ratings = []
    genres: dict[str, int] = {}
    creators: dict[str, int] = {}
    for w in works:
        e = w["entry"]
        t = w["media_type"]
        rec = by_type.setdefault(t, {"total": 0, "done": 0, "wish": 0, "doing": 0, "dropped": 0, "rating": 0.0, "rated": 0})
        rec["total"] += 1
        rec[e["status"]] = rec.get(e["status"], 0) + 1
        status_counts[e["status"]] = status_counts.get(e["status"], 0) + 1
        if e.get("rating"):
            rec["rated"] += 1
            rec["rating"] += float(e["rating"])
            ratings.append(float(e["rating"]))
        for g in w.get("genres", [])[:6]:
            genres[g] = genres.get(g, 0) + 1
        for c in (w.get("creators") or [w.get("creator", "")]):
            if c:
                creators[c] = creators.get(c, 0) + 1
    for rec in by_type.values():
        rec["rating"] = round(rec["rating"] / rec["rated"], 2) if rec["rated"] else 0
    return {
        "total": len(works),
        "status": status_counts,
        "rated": len(ratings),
        "avg_rating": round(sum(ratings) / len(ratings), 2) if ratings else 0,
        "favorites": sum(1 for w in works if w["entry"].get("favorite")),
        "reviews": sum(1 for w in works if (w["entry"].get("review") or "").strip()),
        "by_type": by_type,
        "top_genres": sorted(genres.items(), key=lambda x: x[1], reverse=True)[:8],
        "top_creators": sorted(creators.items(), key=lambda x: x[1], reverse=True)[:6],
    }


def settings(conn: sqlite3.Connection) -> dict[str, str]:
    rows = conn.execute("SELECT key,value FROM settings").fetchall()
    data = {r["key"]: r["value"] for r in rows}
    data.setdefault("display_name", "拾光的主人")
    data.setdefault("douban_user_id", "")
    data.setdefault("persona_note", "")
    data.setdefault("poster_scale", "standard")
    data.setdefault("person_poster_scale", "compact")
    data.setdefault("rating_sources", '["tmdb","douban","imdb"]')
    data.setdefault("persist_sources", '["tmdb","douban","imdb","actors"]')
    data.setdefault("actor_sources", '["tmdb","douban"]')
    data.setdefault("show_ratings", "1")
    data.setdefault("show_reviews", "1")
    data.setdefault("hover_delay", "1")
    data.setdefault("content_language", "zh")
    data.setdefault("sync_douban", "1")
    return data
