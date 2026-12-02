from __future__ import annotations

from . import config  # noqa: F401 - loads afterglow/.env
from . import tmdb_auth

import hashlib
import json
import os
import re
import sqlite3
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse

import httpx
from fastapi import Body, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import auth
from .db import APP_ROOT, DB_PATH, IMAGE_CACHE_DIR, db, init_db, json_load, work_from_row
from .models import EntryPatch, ImportRequest, RecommendationSave, SettingPatch, SyncResolve, WorkCreate
from .providers import douban, douban_write, imdb, tmdb
from .services import douban_sync, library, maintenance, people, persona, recommend

APP_NAME = "拾光 Afterglow"
VERSION = "1.0.0"

app = FastAPI(title=APP_NAME, version=VERSION)
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"http://(127\.0\.0\.1|localhost)(:\d+)?$",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/static", StaticFiles(directory=str(APP_ROOT / "server" / "static")), name="static")


class DoubanAuthIn(BaseModel):
    cookie: str = Field(min_length=1, max_length=12000)
    user_id: Optional[str] = None


class TmdbAuthIn(BaseModel):
    value: str = Field(min_length=1, max_length=4096)
    kind: Optional[str] = None


class ImportOut(BaseModel):
    ok: bool
    imported: int
    updated: int
    skipped: int
    failed: int
    by_type: dict[str, int]
    message: str = ""


@app.on_event("startup")
def startup() -> None:
    init_db(seed=True)
    with db() as conn:
        refresh_profile(conn)


def refresh_profile(conn: sqlite3.Connection) -> dict[str, Any]:
    st = library.settings(conn)
    profile = persona.build_profile(conn, st.get("persona_note", ""))
    conn.execute(
        "INSERT INTO profile(id,data_json,updated_at) VALUES (1,?,?) "
        "ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json, updated_at=excluded.updated_at",
        (json.dumps(profile, ensure_ascii=False), datetime.utcnow().isoformat(timespec="seconds")),
    )
    return profile


def series_payload(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM series ORDER BY media_type, title").fetchall()
    out = []
    season_cache: dict[str, Any] = {}
    for row in rows:
        s = dict(row)
        works = library.list_works(conn, series_id=row["id"], limit=100)
        if not works:
            continue
        s["works"] = works
        s["count"] = len(works)
        s["done_count"] = sum(1 for w in works if (w.get("entry") or {}).get("status") == "done")
        s["type_label"] = library.media_label(row["media_type"])
        s["cover_url"] = works[0].get("cover_url") or library.image_url(row["cover_url"] or "")
        out.append(s)
    return out


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "ok": True, "name": APP_NAME, "version": VERSION,
        "db": str(DB_PATH), "seeded": DB_PATH.exists(),
        "lightpanda": imdb.headless_available(),
        "imdb": "GraphQL + Lightpanda fallback",
        "douban": "rexxar JSON + HTML search fallback",
        "now": datetime.utcnow().isoformat(timespec="seconds") + "Z",
    }


@app.get("/api/bootstrap")
def bootstrap() -> dict[str, Any]:
    with db() as conn:
        works = library.list_works(conn)
        stats = library.stats(conn)
        st = library.settings(conn)
        profile = refresh_profile(conn)
        series = series_payload(conn)
        return {
            "app": {"name": APP_NAME, "version": VERSION},
            "works": works,
            "series": series,
            "stats": stats,
            "profile": profile,
            "settings": st,
            "auth": auth.status(),
            "capabilities": {
                "lightpanda": imdb.headless_available(),
                "douban_login": bool(auth.cookie()),
            },
        }


@app.get("/api/stats")
def get_stats() -> dict[str, Any]:
    with db() as conn:
        return library.stats(conn)


@app.get("/api/works")
def get_works(media_type: str = "", status: str = "", q: str = "", limit: int = 300) -> dict[str, Any]:
    with db() as conn:
        return {"works": library.list_works(conn, media_type, status, q, limit=min(limit, 500))}


@app.get("/api/works/{work_id}")
def get_work(work_id: int, enrich: int = 0) -> dict[str, Any]:
    with db() as conn:
        work = library.get_work(conn, work_id)
        if not work:
            raise HTTPException(404, "作品不存在")
        if enrich and work["media_type"] in ("movie", "tv") and not work.get("imdb_rating"):
            library.apply_imdb(conn, work_id, work)
            conn.commit()
            work = library.get_work(conn, work_id)
        return {"work": work}


@app.post("/api/works")
def create_work(body: WorkCreate) -> dict[str, Any]:
    with db() as conn:
        data: dict[str, Any] = {
            "media_type": body.media_type,
            "title": body.title or "",
            "year": body.year,
            "creator": body.creator or "",
            "creators": [body.creator] if body.creator else [],
            "genres": body.genres,
            "tags": body.genres,
            "summary": body.summary or "",
            "cover_url": body.cover_url or "",
            "douban_id": body.douban_id or "",
            "imdb_id": body.imdb_id or "",
        }
        douban_ok = False
        if body.douban_id:
            fetched = douban.subject(body.media_type, body.douban_id)
            if fetched:
                data.update({k: v for k, v in fetched.items() if v not in (None, "", [])})
                douban_ok = True
        if not data.get("title"):
            raise HTTPException(400, "需要标题或豆瓣 ID")
        existing = library.find_existing(
            conn, data.get("douban_id", ""), data.get("imdb_id", ""), data["title"], data.get("year")
        )
        if existing:
            work_id = existing
            library.update_work(conn, work_id, data)
        else:
            work_id = library.insert_work(conn, data)
        if body.enrich and data["media_type"] in ("movie", "tv"):
            work = library.get_work(conn, work_id) or data
            library.apply_imdb(conn, work_id, work)
        library.upsert_entry(conn, work_id, {
            "status": body.status, "rating": body.rating, "review": body.review, "favorite": False,
        })
        sync_result = None
        created = library.get_work(conn, work_id)
        if body.sync_remote and auth.cookie() and created and created.get("douban_id") and body.status != "dropped":
            sync_result = douban_write.set_interest(
                created.get("media_type", body.media_type), str(created["douban_id"]),
                body.status, body.rating, body.review,
            )
            if sync_result.get("ok"):
                library.set_remote_snapshot(conn, work_id, library.entry_state(created.get("entry")))
        refresh_profile(conn)
        work = library.get_work(conn, work_id)
        return {"ok": True, "work": work, "douban": douban_ok, "sync": sync_result}


@app.patch("/api/works/{work_id}/entry")
def patch_entry(work_id: int, body: EntryPatch) -> dict[str, Any]:
    with db() as conn:
        work = library.get_work(conn, work_id)
        if not work:
            raise HTTPException(404, "作品不存在")
        current = work.get("entry") or {"status": "wish", "rating": None, "review": "", "favorite": False, "progress": 0}
        fields = body.model_fields_set
        incoming = dict(current)
        for field in fields:
            incoming[field] = getattr(body, field)
        if incoming.get("status") not in ("", "done", "wish", "doing", "dropped", "browsed"):
            raise HTTPException(400, "状态不正确")
        library.upsert_entry(conn, work_id, incoming)
        sync_result = None
        if body.sync_remote and auth.cookie() and work.get("douban_id") and incoming.get("status") != "dropped":
            sync_result = douban_write.set_interest(
                work.get("media_type", "movie"), str(work["douban_id"]),
                incoming.get("status", "wish"), incoming.get("rating"), incoming.get("review") or "",
            )
            if sync_result.get("ok"):
                library.set_remote_snapshot(conn, work_id, library.entry_state(incoming))
        refresh_profile(conn)
        return {"ok": True, "work": library.get_work(conn, work_id), "sync": sync_result}


@app.delete("/api/works/{work_id}/entry")
def remove_entry(work_id: int) -> dict[str, Any]:
    with db() as conn:
        library.delete_entry(conn, work_id)
        refresh_profile(conn)
        return {"ok": True, "work": library.get_work(conn, work_id)}


@app.post("/api/works/{work_id}/enrich")
def enrich_work(work_id: int) -> dict[str, Any]:
    with db() as conn:
        work = library.get_work(conn, work_id)
        if not work:
            raise HTTPException(404, "作品不存在")
        result = library.apply_imdb(conn, work_id, work)
        refresh_profile(conn)
        return {"ok": bool(result.get("ok")), "message": result.get("message", "IMDb 信息已补全"), "work": library.get_work(conn, work_id)}




def _remote_seasons(conn: sqlite3.Connection, series_id: int) -> list[dict[str, Any]]:
    row = conn.execute("SELECT * FROM series WHERE id=?", (series_id,)).fetchone()
    if not row or row["media_type"] != "tv":
        return []
    works = library.list_works(conn, series_id=series_id, limit=100)
    tmdb_id = next((str(w["tmdb_id"]) for w in works if w.get("tmdb_id")), "")
    if not tmdb_id:
        return []
    owned = {int(w.get("season_number") or w.get("series_order") or 0) for w in works}
    details = tmdb.details(int(tmdb_id), "tv", "zh-CN") or {}
    out = []
    for season in (details.get("seasons") or []):
        n = int(season.get("season_number") or 0)
        if n <= 0 or n in owned or not season.get("episode_count"):
            continue
        poster = season.get("poster_path")
        out.append({
            "season_number": n, "title": _season_title(row['title'], n),
            "year": (season.get("air_date") or "")[:4],
            "episodes_count": season.get("episode_count"),
            "cover_url": library.image_url(tmdb.IMAGE + poster) if poster else "",
        })
    return out


@app.get("/api/series")
def get_series() -> dict[str, Any]:
    with db() as conn:
        return {"series": series_payload(conn)}


@app.get("/api/series/{series_id}/seasons")
def get_series_seasons(series_id: int) -> dict[str, Any]:
    with db() as conn:
        return {"seasons": _remote_seasons(conn, series_id)}


SEASON_CN = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}


def _cn_number(n: int) -> str:
    digits = "零一二三四五六七八九"
    if n <= 0:
        return str(n)
    if n < 10:
        return digits[n]
    if n < 20:
        return "十" + (digits[n % 10] if n % 10 else "")
    if n < 100:
        return digits[n // 10] + "十" + (digits[n % 10] if n % 10 else "")
    return str(n)


def _season_title(base: str, number: int) -> str:
    return f"{base} 第{_cn_number(number)}季"


def _season_marker(title: str) -> int:
    m = re.search(r"第\s*([0-9一二三四五六七八九十]+)\s*季", title or "")
    if not m:
        return 0
    raw = m.group(1)
    return int(raw) if raw.isdigit() else SEASON_CN.get(raw, 0)


def _douban_season_id(show_title: str, season_number: int, year: Any = None) -> str:
    """按「剧名 + 第 N 季」在豆瓣找这一季的条目，把季号和年份都对上才采用。"""
    if not show_title:
        return ""
    try:
        items = douban.quick_search(f"{show_title} 第{season_number}季", "tv", 8)
    except Exception:
        return ""
    for item in items:
        if _season_marker(item.get("title") or "") != season_number:
            continue
        item_year = item.get("year")
        if year and item_year and str(item_year) != str(year):
            continue
        return str(item.get("douban_id") or "")
    return ""


def _link_season_douban(conn: sqlite3.Connection, work: dict[str, Any], show_title: str, season_number: int) -> None:
    """展开的季只有 TMDB 数据时，补一个豆瓣条目，避免「同步到豆瓣」被误判为未连接。"""
    if work.get("douban_id"):
        return
    did = _douban_season_id(show_title, season_number, work.get("year"))
    if not did:
        return
    used = conn.execute("SELECT id FROM works WHERE douban_id=? AND id<>?", (did, work["id"])).fetchone()
    if used:
        return
    conn.execute("UPDATE works SET douban_id=?, updated_at=? WHERE id=?",
                 (did, datetime.utcnow().isoformat(timespec="seconds"), work["id"]))


def _season_cast_meta(tmdb_id: Any, season_number: int, limit: int = 12) -> dict[str, Any]:
    """按季取演员。同一部剧换季常换人，不能直接沿用整部剧的阵容。"""
    payload = tmdb._get(f"/tv/{int(tmdb_id)}/season/{int(season_number)}/aggregate_credits",
                        {"language": "zh-CN"}) or {}
    names: list[str] = []
    images: dict[str, str] = {}
    characters: dict[str, str] = {}
    for person in payload.get("cast") or []:
        name = str(person.get("name") or "").strip()
        if not name or name in characters:
            continue
        names.append(name)
        if person.get("profile_path"):
            images[name] = tmdb.IMAGE + person["profile_path"]
        roles = [str(role.get("character")) for role in (person.get("roles") or []) if role.get("character")]
        if roles:
            characters[name] = " / ".join(dict.fromkeys(roles))
        if len(names) >= limit:
            break
    if not names:
        return {}
    return {
        "actors": names, "actors_zh": names, "actors_en": names,
        "actor_images": images, "actor_images_zh": images,
        "characters": characters, "characters_zh": characters,
        "cast_source": "tmdb-season",
    }


def _repair_season_cast(conn: sqlite3.Connection, work: dict[str, Any], season_number: int) -> None:
    """早期展开的季沿用了整部剧的演员；按季重新拉一次，幂等。"""
    if work.get("douban_id") or not work.get("tmdb_id"):
        return
    meta = dict(work.get("metadata") or {})
    if meta.get("cast_source") == "tmdb-season":
        return
    fresh = _season_cast_meta(work["tmdb_id"], season_number)
    if not fresh:
        return
    meta.update(fresh)
    conn.execute("UPDATE works SET metadata_json=?, updated_at=? WHERE id=?",
                 (json.dumps(meta, ensure_ascii=False), datetime.utcnow().isoformat(timespec="seconds"), work["id"]))


@app.post("/api/series/{series_id}/seasons/{season_number}/open")
def open_remote_season(series_id: int, season_number: int) -> dict[str, Any]:
    """把还没入库的一季展开成普通作品详情：用 TMDB 建一条 browsed 记录，
    这样详情页的分集、评分和批注都能照常工作，主图书馆仍然看不到它。"""
    if season_number <= 0:
        raise HTTPException(400, "季数不正确")
    with db() as conn:
        row = conn.execute("SELECT * FROM series WHERE id=?", (series_id,)).fetchone()
        if not row:
            raise HTTPException(404, "系列不存在")
        if row["media_type"] != "tv":
            raise HTTPException(400, "只有季播剧集可以这样展开")
        works = library.list_works(conn, series_id=series_id, limit=100)
        # 直接查 works：从图书馆移除过的季没有 entry，仍然是同一部作品，不能重复创建。
        existing_row = conn.execute(
            "SELECT id FROM works WHERE series_id=? AND season_number=? ORDER BY id LIMIT 1",
            (series_id, season_number)).fetchone()
        if existing_row:
            existing_id = int(existing_row["id"])
            if not conn.execute("SELECT 1 FROM entries WHERE work_id=?", (existing_id,)).fetchone():
                library.upsert_entry(conn, existing_id, {"status": "browsed", "rating": None, "review": "", "favorite": False})
            existing = library.get_work(conn, existing_id) or {}
            _repair_season_cast(conn, existing, season_number)
            return {"ok": True, "created": False, "work_id": existing_id,
                    "work": library.get_work(conn, existing_id)}
        parent = next((w for w in works if w.get("tmdb_id")), None)
        if not parent:
            raise HTTPException(400, "这一季缺少 TMDB 资料，暂时无法展开")
        data, episodes = _season_tmdb_data(parent, season_number)
        if not data:
            raise HTTPException(404, f"TMDB 上没有第 {season_number} 季")
        title = _season_title(row['title'], season_number)
        data.update({"media_type": "tv", "title": title, "title_zh": title, "source": "tmdb"})
        meta = dict(parent.get("metadata") or {})  # 主创等公共资料沿用整部剧的
        meta.update({k: v for k, v in (data.get("metadata") or {}).items() if v not in (None, "", [])})
        season_cast = _season_cast_meta(parent["tmdb_id"], season_number)
        if season_cast:
            meta.update(season_cast)  # 演员按季覆盖：换季会换人
        meta["details_checked_at"] = datetime.utcnow().isoformat(timespec="seconds")
        data["metadata"] = meta
        work_id = library.insert_work(conn, data, entry={"status": "browsed", "rating": None, "review": "", "favorite": False})
        order = max([int(w.get("series_order") or 0) for w in works] + [0]) + 1
        conn.execute("UPDATE works SET series_id=?, season_number=?, series_order=? WHERE id=?",
                     (series_id, season_number, order, work_id))
        if episodes:
            library.replace_episodes(conn, work_id, episodes)
        created_work = library.get_work(conn, work_id) or {}
        _link_season_douban(conn, created_work, row["title"], season_number)
        refresh_profile(conn)
        return {"ok": True, "created": True, "work_id": work_id, "work": library.get_work(conn, work_id)}


@app.get("/api/search")
def search(q: str = Query(min_length=1), media_type: str = "movie", limit: int = 12) -> dict[str, Any]:
    items = douban.search(q, media_type, min(limit, 20))
    with db() as conn:
        for item in items:
            existing = library.find_existing(conn, item.get("douban_id", ""), item.get("imdb_id", ""),
                                             item.get("title", ""), item.get("year"))
            item["in_library"] = bool(existing)
            item["library_id"] = existing
            item["cover_url"] = library.image_url(item.get("cover_url", ""))
            item["type_label"] = library.media_label(item.get("media_type", ""))
    return {"results": items, "source": "douban", "query": q}


@app.get("/api/profile")
def get_profile() -> dict[str, Any]:
    with db() as conn:
        return {"profile": refresh_profile(conn)}


@app.get("/api/recommendations")
def get_recommendations(limit: int = 10, refresh: int = 0) -> dict[str, Any]:
    with db() as conn:
        recs = recommend.recommendations(conn, min(limit, 12), bool(refresh))
        refresh_profile(conn)
        profile_row = conn.execute("SELECT data_json FROM profile WHERE id=1").fetchone()
        profile = json.loads(profile_row[0]) if profile_row else {}
        return {"recommendations": recs, "profile": profile}


@app.post("/api/recommendations/{candidate_id}/save")
def save_recommendation(candidate_id: int, body: RecommendationSave) -> dict[str, Any]:
    with db() as conn:
        row = conn.execute("SELECT * FROM candidates WHERE id=?", (candidate_id,)).fetchone()
        if not row:
            raise HTTPException(404, "推荐不存在或已过期")
        existing = library.find_existing(conn, row["douban_id"] or "", row["imdb_id"] or "", row["title"], row["year"])
        if existing:
            library.upsert_entry(conn, existing, {
                "status": body.status, "rating": body.rating, "review": body.review,
            })
            conn.execute("UPDATE candidates SET used=1 WHERE id=?", (candidate_id,))
            work_id = existing
        else:
            work_id = recommend.save_recommendation(conn, candidate_id, body.status, body.rating, body.review)
        sync_result = None
        saved = library.get_work(conn, work_id) if work_id else None
        if body.sync_remote and auth.cookie() and saved and saved.get("douban_id") and body.status != "dropped":
            sync_result = douban_write.set_interest(
                saved.get("media_type", "movie"), str(saved["douban_id"]),
                body.status, body.rating, body.review,
            )
            if sync_result.get("ok"):
                library.set_remote_snapshot(conn, work_id, library.entry_state(saved.get("entry")))
        refresh_profile(conn)
        return {"ok": True, "work": saved, "sync": sync_result}


@app.get("/api/auth/douban/status")
def douban_status() -> dict[str, Any]:
    return auth.status()


@app.post("/api/auth/douban")
def douban_login(body: DoubanAuthIn) -> dict[str, Any]:
    result = auth.validate(body.cookie)
    if not result.get("ok"):
        return JSONResponse(status_code=400, content={"ok": False, "message": result.get("message", "验证失败")})
    user_id = body.user_id or result.get("user_id", "")
    auth.save(body.cookie, user_id, result.get("user_name", ""))
    with db() as conn:
        conn.execute("INSERT INTO settings(key,value) VALUES('douban_user_id',?) "
                     "ON CONFLICT(key) DO UPDATE SET value=excluded.value", (user_id,))
    return {"ok": True, "message": "豆瓣凭证已保存", "auth": auth.status()}


@app.delete("/api/auth/douban")
def douban_logout() -> dict[str, Any]:
    auth.clear()
    return {"ok": True, "auth": auth.status()}


@app.post("/api/import/douban")
def import_douban(body: ImportRequest) -> dict[str, Any]:
    st = auth.status()
    user_id = body.user_id or st.get("user_id") or ""
    if not user_id:
        raise HTTPException(400, "请填写豆瓣用户 ID，或先设置豆瓣凭证")
    if not st.get("logged_in"):
        # Public collections can still be read; the UI tells the user that login
        # is needed for private / complete data.
        pass
    counters = {"imported": 0, "updated": 0, "skipped": 0, "failed": 0}
    by_type: dict[str, int] = {}
    with db() as conn:
        for media_type in body.types:
            if media_type not in ("movie", "tv", "music", "book"):
                continue
            statuses = ["done", "mark", "doing"]
            seen_subjects: set[str] = set()
            type_count = 0
            for status in statuses:
                start = 0
                total = None
                while type_count < body.max_items:
                    page_size = min(50, body.max_items - type_count)
                    try:
                        page_total, items = douban.interests(user_id, media_type, status, start, page_size)
                    except Exception:
                        counters["failed"] += 1
                        break
                    if total is None:
                        total = page_total
                    if not items:
                        break
                    for w in items:
                        if w.get("media_type") == "movie" and media_type == "tv":
                            continue
                        if media_type == "movie" and w.get("media_type") == "tv":
                            continue
                        key = f"{w.get('media_type')}:{w.get('douban_id')}"
                        if key in seen_subjects:
                            continue
                        seen_subjects.add(key)
                        if type_count >= body.max_items:
                            break
                        try:
                            existing = library.find_existing(conn, w.get("douban_id", ""), "", w.get("title", ""), w.get("year"))
                            local_entry = library.douban_entry_to_local(w.get("entry"))
                            if existing:
                                library.update_work(conn, existing, w)
                                work_id = existing
                                counters["updated"] += 1
                            else:
                                work_id = library.insert_work(conn, w, local_entry)
                                counters["imported"] += 1
                            if work_id and w.get("entry"):
                                library.set_remote_snapshot(conn, work_id, library.entry_state(local_entry))
                            type_count += 1
                            by_type[w.get("media_type", "")] = by_type.get(w.get("media_type", ""), 0) + 1
                        except Exception:
                            counters["failed"] += 1
                    start += len(items)
                    if total is not None and start >= total:
                        break
                    if not items:
                        break
        rebuild_tv_series(conn)
        rebuild_movie_series(conn)
        refresh_profile(conn)
        conn.execute(
            "INSERT INTO import_runs(source,user_id,imported,skipped,failed,detail_json) VALUES ('douban',?,?,?,?,?)",
            (user_id, counters["imported"], counters["skipped"], counters["failed"],
             json.dumps({"updated": counters["updated"], "by_type": by_type}, ensure_ascii=False)),
        )
    return {"ok": True, **counters, "by_type": by_type,
            "message": f"已导入 {counters['imported']} 部，更新 {counters['updated']} 部"}


def rebuild_tv_series(conn: sqlite3.Connection) -> None:
    """Group imported TV seasons by their show title, so the Series shelf works
    for a real Douban library without hand-maintained links."""
    rows = conn.execute("SELECT id,title,series_id FROM works WHERE media_type='tv'").fetchall()
    groups: dict[str, list[sqlite3.Row]] = {}
    for row in rows:
        base = re.sub(r"\s*第[一二三四五六七八九十百\d]+季.*$", "", row["title"]).strip()
        if base and base != row["title"]:
            groups.setdefault(base, []).append(row)
    for base, seasons in groups.items():
        if len(seasons) < 2:
            continue
        slug = "tv-" + hashlib.sha1(base.encode("utf-8")).hexdigest()[:10]
        conn.execute(
            "INSERT OR IGNORE INTO series(slug,title,media_type,kind,overview) VALUES (?,?,?,?,?)",
            (slug, base, "tv", "show", f"{base} 的季播收藏。"),
        )
        sid = conn.execute("SELECT id FROM series WHERE slug=?", (slug,)).fetchone()[0]
        zh = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}
        def season_no(r: sqlite3.Row) -> int:
            m = re.search(r"第([一二三四五六七八九十百\d]+)季", r["title"])
            if not m:
                return 999
            raw = m.group(1)
            return zh.get(raw) or (int(raw) if raw.isdigit() else 999)
        for i, row in enumerate(sorted(seasons, key=season_no), 1):
            conn.execute("UPDATE works SET series_id=?, series_order=? WHERE id=?", (sid, i, row["id"]))


MOVIE_SERIES = [
    {"slug": "lotr", "title": "指环王三部曲", "prefix": "指环王",
     "overview": "从夏尔到末日火山，一部关于友谊、诱惑与微小者承担大命运的史诗。"},
    {"slug": "dune", "title": "沙丘", "prefix": "沙丘",
     "overview": "厄拉科斯的沙、香料与预言。维伦纽瓦把太空歌剧拍成了缓慢而庄严的宿命。"},
    {"slug": "wandering-earth", "title": "流浪地球", "prefix": "流浪地球",
     "overview": "带着地球去流浪。中国科幻的两次行星级远行。"},
    {"slug": "godfather", "title": "教父三部曲", "prefix": "教父",
     "overview": "科波拉用三部电影写尽一个家族的崛起、繁荣与孤独。"},
]


def rebuild_movie_series(conn: sqlite3.Connection) -> None:
    """Group a few well-known film franchises that share a title prefix."""
    for spec in MOVIE_SERIES:
        rows = conn.execute(
            "SELECT id,title,year,cover_url FROM works WHERE media_type='movie' "
            "AND title LIKE ? AND series_id IS NULL ORDER BY COALESCE(year,0), id",
            (spec["prefix"] + "%",),
        ).fetchall()
        if len(rows) < 2:
            continue
        conn.execute(
            "INSERT OR IGNORE INTO series(slug,title,media_type,kind,overview,cover_url) VALUES (?,?,?,?,?,?)",
            (spec["slug"], spec["title"], "movie", "franchise", spec["overview"], rows[0]["cover_url"] or ""),
        )
        sid = conn.execute("SELECT id FROM series WHERE slug=?", (spec["slug"],)).fetchone()[0]
        for i, row in enumerate(rows, 1):
            conn.execute("UPDATE works SET series_id=?, series_order=? WHERE id=?", (sid, i, row["id"]))


@app.get("/api/preview")
def preview(media_type: str, douban_id: str = "", title: str = "", year: int = 0,
            enrich: int = 1) -> dict[str, Any]:
    data = None
    if tmdb.configured() and media_type in ("movie", "tv"):
        tmdb_data = tmdb.full(title, title, year or None, media_type, "")
        if tmdb_data:
            data = library.apply_tmdb({"media_type": media_type, "title": title, "year": year or None,
                                       "genres": [], "countries": [], "tags": [], "summary": "",
                                       "cover_url": "", "douban_id": douban_id, "metadata": {}}, tmdb_data)
    if not data:
        data = douban.subject(media_type, douban_id, retry=False) if douban_id else None
    if not data:
        if not title:
            raise HTTPException(404, "无法读取条目")
        data = {"media_type": media_type, "title": title, "year": year or None,
                "genres": [], "countries": [], "tags": [], "summary": "",
                "cover_url": "", "douban_id": douban_id, "metadata": {}}
    if enrich and media_type in ("movie", "tv"):
        imdb_data = imdb.enrich(data, allow_headless=True)
        if imdb_data:
            data["imdb_id"] = imdb_data.get("imdb_id")
            data["imdb_rating"] = imdb_data.get("imdb_rating")
            data["imdb_votes"] = imdb_data.get("imdb_votes")
            data["runtime_minutes"] = data.get("runtime_minutes") or imdb_data.get("imdb_runtime_minutes")
            if not data.get("cover_url"):
                data["cover_url"] = data.get("cover_url") or ""
    data["cover_url"] = library.image_url(data.get("cover_url", ""))
    data["type_label"] = library.media_label(data.get("media_type", media_type))
    with db() as conn:
        existing = library.find_existing(conn, data.get("douban_id", ""), data.get("imdb_id", ""),
                                         data.get("title", ""), data.get("year"))
        data["library_id"] = existing
        data["in_library"] = bool(existing)
        data["entry"] = (library.get_work(conn, existing) or {}).get("entry") if existing else None
    return {"work": data, "persisted": False}




def _year(value: str) -> Optional[int]:
    m = re.search(r"(19|20)\d{2}", value or "")
    return int(m.group(0)) if m else None


def _season_tmdb_data(work: dict[str, Any], season_no: int) -> tuple[Optional[dict[str, Any]], list[dict[str, Any]]]:
    tmdb_id = int(work["tmdb_id"])
    zh = tmdb.details(tmdb_id, "tv", "zh-CN") or {}
    en = zh
    sz = tmdb.season_details(tmdb_id, season_no, "zh-CN") or {}
    se = sz
    if not zh or not sz:
        return None, []
    zh_name = zh.get("name") or work.get("title", "")
    en_name = en.get("name") or zh.get("original_name") or zh_name
    current_title = work.get("title") or ""
    title_zh = current_title if ("篇" in current_title or "第" in current_title) else f"{zh_name} 第{season_no}季"
    title_en = ""
    poster = sz.get("poster_path") or zh.get("poster_path")
    cover = (tmdb.IMAGE + poster) if poster else (work.get("cover_url") or "")
    episodes = []
    for e in sz.get("episodes") or []:
        ee = next((x for x in (se.get("episodes") or []) if x.get("episode_number") == e.get("episode_number")), {})
        still = e.get("still_path")
        episodes.append({
            "season": season_no, "episode": e.get("episode_number") or 0,
            "title": e.get("name") or "", "title_zh": e.get("name") or "",
            "title_en": ee.get("name") or e.get("name") or "",
            "summary": e.get("overview") or "", "summary_zh": e.get("overview") or "",
            "summary_en": ee.get("overview") or "", "air_date": e.get("air_date") or "",
            "cover_url": (tmdb.IMAGE + still) if still else "",
            "source": "tmdb", "tmdb_id": str(e.get("id") or ""),
        })
    data = {
        "tmdb_id": str(tmdb_id),
        "tmdb_rating": sz.get("vote_average") if sz.get("vote_average") else zh.get("vote_average"),
        "tmdb_votes": sz.get("vote_count") if sz.get("vote_count") else zh.get("vote_count"),
        "tmdb_url": f"https://www.themoviedb.org/tv/{tmdb_id}/season/{season_no}",
        "title": title_zh, "title_zh": title_zh, "title_en": title_en,
        "original_title": en_name, "year": _year(sz.get("air_date") or zh.get("first_air_date") or ""),
        "summary_zh": sz.get("overview") or zh.get("overview") or "",
        "summary_en": "",
        "summary": sz.get("overview") or zh.get("overview") or "",
        "cover_url": cover, "season_poster": cover, "runtime_minutes": None,
        "episodes_count": len(episodes), "seasons_count": 1,
        "metadata": {
            "genres": [g.get("name") for g in (zh.get("genres") or []) if g.get("name")],
            "countries": [c.get("name") for c in (zh.get("production_countries") or []) if c.get("name")],
            "languages": [l.get("name") for l in (zh.get("spoken_languages") or []) if l.get("name")],
            "creators": [c.get("name") for c in (zh.get("created_by") or []) if c.get("name")],
            "release_dates": [sz.get("air_date")] if sz.get("air_date") else [],
        },
    }
    return data, episodes

@app.post("/api/works/{work_id}/refresh")
def refresh_work(work_id: int, persist: int = 1) -> dict[str, Any]:
    with db() as conn:
        work = library.get_work(conn, work_id)
        if not work:
            raise HTTPException(404, "作品不存在")
        if work.get("media_type") == "book":
            return {"ok": False, "persisted": False, "changed": False,
                    "message": "图书直接使用豆瓣数据，不做缓存", "work": work}
        st = library.settings(conn)
        try:
            sources = set(json.loads(st.get("persist_sources") or '["tmdb","douban","imdb"]'))
        except Exception:
            sources = {"tmdb", "douban", "imdb"}
        if not sources:
            raise HTTPException(400, "没有启用任何缓存来源")
        warnings: list[str] = []
        original_cover = work.get("cover_url", "")
        season_no = library.season_number(conn, work) if "tmdb" in sources else 0
        season_episodes: list[dict[str, Any]] = []
        if season_no and work.get("tmdb_id") and work.get("media_type") == "tv":
            tmdb_data, season_episodes = _season_tmdb_data(work, season_no)
        else:
            tmdb_data = None
            if "tmdb" in sources and tmdb.configured() and work.get("media_type") in ("movie", "tv"):
                # 已有 TMDB ID 就直接取；没有就只在没有豆瓣条目时按标题搜，
                # 避免「罗马 第二季」这种标题被搜成《马可波罗传》
                if work.get("tmdb_id"):
                    tmdb_data = tmdb.by_id(int(work["tmdb_id"]), work.get("media_type", "movie"))
                elif not work.get("douban_id"):
                    tmdb_data = tmdb.full(work.get("title", ""), work.get("original_title", ""),
                                          work.get("year"), work.get("media_type", "movie"),
                                          str(work.get("imdb_id") or ""))
                elif work.get("imdb_id"):
                    found = tmdb.find_by_imdb(str(work["imdb_id"]), work.get("media_type", "movie"))
                    if found:
                        tmdb_data = tmdb.by_id(int(found["id"]), work.get("media_type", "movie"))
        merged = library.apply_tmdb(work, tmdb_data, keep_douban=bool(work.get("douban_id"))) if tmdb_data else dict(work)
        if original_cover and not season_no:
            merged["cover_url"] = original_cover
        if tmdb_data and tmdb_data.get("tmdb_id"):
            poster_map = ({"zh": tmdb_data.get("season_poster", "")} if season_no
                          else tmdb.posters(int(tmdb_data["tmdb_id"]), work.get("media_type", "movie")))
            for lang, url in poster_map.items():
                if url:
                    library.add_poster(conn, work_id, "tmdb", "zh" if lang == "zh" else ("en" if lang == "en" else ""), url)
            if season_no and not work.get("douban_id"):
                merged["cover_url"] = poster_map.get("zh") or ""
            elif not merged.get("cover_url"):
                merged["cover_url"] = poster_map.get("zh") or poster_map.get("neutral") or ""
            library.save_source(conn, work_id, "tmdb", str(tmdb_data.get("tmdb_id") or ""), tmdb_data.get("tmdb_url", ""), "ok", tmdb_data)
            library.save_summary(conn, work_id, "tmdb", "zh", tmdb_data.get("summary_zh", ""))
            library.save_summary(conn, work_id, "tmdb", "en", tmdb_data.get("summary_en", ""))
            library.save_rating(conn, work_id, "tmdb", tmdb_data.get("tmdb_rating"), tmdb_data.get("tmdb_votes"), 10, tmdb_data.get("tmdb_url", ""))
            tmeta = tmdb_data.get("metadata") or {}
            tcast = [{"name": n, "image_url": (tmeta.get("actor_images") or {}).get(n, ""),
                      "character": (tmeta.get("characters") or {}).get(n, "")} for n in (tmeta.get("actors") or [])]
            library.save_credits(conn, work_id, "tmdb", "en", tcast, tmeta.get("directors") or [], tmeta.get("writers") or [])
            library.save_credits(conn, work_id, "tmdb", "zh", tcast, tmeta.get("directors") or [], tmeta.get("writers") or [])
            if season_episodes:
                library.replace_episodes(conn, work_id, season_episodes)
        changed = bool(tmdb_data)
        current_meta = merged.get("metadata") or {}
        need_douban = bool(
            work.get("douban_id") and "douban" in sources and (
                not merged.get("summary_zh") or not merged.get("douban_rating")
                or not (current_meta.get("actors") or [])
            )
        )
        fresh = douban.subject(
            work.get("media_type", "movie"), str(work.get("douban_id") or ""),
            retry=False,
        ) if need_douban else None
        if fresh:
            changed = True
            merged["douban_rating"] = fresh.get("douban_rating", merged.get("douban_rating"))
            merged["douban_votes"] = fresh.get("douban_votes", merged.get("douban_votes"))
            if not tmdb_data:
                for key in ("title", "original_title", "year", "creator", "creators", "genres", "countries",
                            "languages", "tags", "summary", "cover_url", "douban_rating", "douban_votes",
                            "runtime_minutes", "episodes_count", "seasons_count", "metadata"):
                    if fresh.get(key) not in (None, "", []):
                        merged[key] = fresh[key]
                if fresh.get("summary"):
                    merged["summary"] = fresh["summary"]
                    merged["summary_zh"] = fresh["summary"]
                    merged["summary_source"] = "douban"
            else:
                meta = dict(merged.get("metadata") or {})
                fresh_meta = fresh.get("metadata") or {}
                for key, value in fresh_meta.items():
                    if key in ("actors", "actors_zh", "actor_images", "actor_images_zh", "actor_ids", "actor_ids_zh", "characters", "characters_zh"):
                        if not meta.get(key) and value:
                            meta[key] = value
                    elif not meta.get(key) and value:
                        meta[key] = value
                merged["metadata"] = meta
                if not merged.get("summary_zh") and fresh.get("summary"):
                    merged["summary_zh"] = fresh["summary"]
                    merged["summary"] = merged.get("summary_en") or fresh["summary"]
        if fresh:
            library.save_source(conn, work_id, "douban", str(work.get("douban_id") or ""), fresh.get("douban_url", ""), "ok", fresh)
            library.save_summary(conn, work_id, "douban", "zh", fresh.get("summary", ""))
            library.save_rating(conn, work_id, "douban", fresh.get("douban_rating"), fresh.get("douban_votes"), 10, fresh.get("douban_url", ""))
            fmeta = fresh.get("metadata") or {}
            fcast = [{"name": n, "image_url": (fmeta.get("actor_images") or {}).get(n, ""),
                      "character": (fmeta.get("characters") or {}).get(n, "")} for n in (fmeta.get("actors") or [])]
            library.save_credits(conn, work_id, "douban", "zh", fcast, fmeta.get("directors") or [], fmeta.get("writers") or [])
        if work.get("media_type") in ("movie", "tv") and "imdb" in sources:
            imdb_data = imdb.enrich(merged, allow_headless=True)
            if imdb_data:
                merged["imdb_id"] = imdb_data.get("imdb_id") or merged.get("imdb_id")
                merged["imdb_rating"] = imdb_data.get("imdb_rating") or merged.get("imdb_rating")
                library.save_source(conn, work_id, "imdb", str(merged.get("imdb_id") or ""),
                                    f"https://www.imdb.com/title/{merged.get('imdb_id')}/" if merged.get("imdb_id") else "", "ok", imdb_data)
                library.save_rating(conn, work_id, "imdb", imdb_data.get("imdb_rating"), imdb_data.get("imdb_votes"), 10,
                                    f"https://www.imdb.com/title/{merged.get('imdb_id')}/" if merged.get("imdb_id") else "")
                merged["imdb_votes"] = imdb_data.get("imdb_votes") or merged.get("imdb_votes")
                changed = True
        if not changed:
            return {"ok": False, "persisted": False, "changed": False,
                    "message": "；".join(warnings) or "没有拿到新的资料", "work": work}
        if work.get("media_type") == "tv" and work.get("douban_id") and not season_episodes and not library.get_episodes(conn, work_id):
            episodes = douban.tv_episodes(str(work["douban_id"]))
            if episodes:
                library.replace_episodes(conn, work_id, episodes)
        if persist:
            now_check = datetime.utcnow().isoformat(timespec="seconds")
            meta = dict(merged.get("metadata") or {})
            meta["details_checked_at"] = now_check
            merged["metadata"] = meta
            library.update_work(conn, work_id, merged)
            if merged.get("imdb_rating"):
                conn.execute(
                    "UPDATE works SET imdb_id=?, imdb_rating=?, imdb_votes=? WHERE id=?",
                    (merged.get("imdb_id"), merged.get("imdb_rating"), merged.get("imdb_votes"), work_id),
                )
            refresh_profile(conn)
            return {"ok": True, "persisted": True, "changed": True, "warnings": warnings,
                    "work": library.get_work(conn, work_id)}
        merged["cover_url"] = library.image_url(merged.get("cover_url", ""))
        merged["type_label"] = library.media_label(merged.get("media_type", ""))
        return {"ok": True, "persisted": False, "changed": True, "warnings": warnings, "work": merged}


@app.post("/api/sync/douban")
def sync_douban(include_music: int = 0, max_items: int = 500) -> dict[str, Any]:
    st = auth.status()
    if not st.get("logged_in"):
        raise HTTPException(401, "请先连接豆瓣")
    user_id = st.get("user_id") or ""
    with db() as conn:
        result = douban_sync.sync(conn, user_id, include_music=bool(include_music), max_items=min(max_items, 1000))
        refresh_profile(conn)
        return {"ok": True, **result}


@app.post("/api/sync/douban/resolve")
def resolve_sync(body: SyncResolve) -> dict[str, Any]:
    if body.choice not in ("local", "remote", "merge", "restore", "remove"):
        raise HTTPException(400, "choice 必须是 local / remote / merge / restore / remove")
    with db() as conn:
        result = douban_sync.resolve(conn, body.work_id, body.choice)
        refresh_profile(conn)
        return result



@app.get("/api/works/{work_id}/episodes")
def work_episodes(work_id: int) -> dict[str, Any]:
    with db() as conn:
        work = library.get_work(conn, work_id)
        if not work:
            raise HTTPException(404, "作品不存在")
        episodes = library.get_episodes(conn, work_id)
        if not episodes and work.get("media_type") == "tv" and work.get("douban_id"):
            episodes = douban.tv_episodes(str(work["douban_id"]))
            if episodes:
                library.replace_episodes(conn, work_id, episodes)
                episodes = library.get_episodes(conn, work_id)
        return {"episodes": episodes}

@app.get("/api/data-audit")
def data_audit() -> dict[str, Any]:
    with db() as conn:
        works = conn.execute(
            "SELECT w.id,w.title,w.media_type,w.year,w.tmdb_id,w.tmdb_rating,w.summary_zh,w.douban_id,w.metadata_json,w.season_number "
            "FROM works w JOIN entries e ON e.work_id=w.id "
            "WHERE w.media_type IN ('movie','tv') AND e.status NOT IN ('browsed','') ORDER BY w.id"
        ).fetchall()
        items: list[dict[str, Any]] = []
        for w in works:
            if not w["tmdb_id"]:
                items.append({"type": "missing_tmdb", "work_id": w["id"], "title": w["title"], "detail": "没有 TMDB ID"})
            if not w["summary_zh"]:
                items.append({"type": "missing_summary", "work_id": w["id"], "title": w["title"], "detail": "没有中文简介"})
            if not w["tmdb_rating"]:
                items.append({"type": "missing_rating", "work_id": w["id"], "title": w["title"], "detail": "没有 TMDB 评分"})
            try:
                actors = json.loads(w["metadata_json"] or "{}").get("actors") or []
            except Exception:
                actors = []
            if not actors:
                try:
                    meta = json.loads(w["metadata_json"] or "{}")
                except Exception:
                    meta = {}
                if not (meta.get("no_fixed_cast") or meta.get("anthology")):
                    items.append({"type": "missing_actors", "work_id": w["id"], "title": w["title"], "detail": "没有演员资料"})
        groups = conn.execute(
            "SELECT tmdb_id,COUNT(*) n,GROUP_CONCAT(title,' / ') titles,"
            "COUNT(DISTINCT COALESCE(season_number, -id)) seasons "
            "FROM works WHERE tmdb_id IS NOT NULL AND tmdb_id<>'' AND media_type='tv' "
            "GROUP BY tmdb_id HAVING n>1"
        ).fetchall()
        for g in groups:
            if g["seasons"] == g["n"]:
                continue
            items.append({"type": "duplicate_tmdb", "work_id": 0, "title": g["titles"], "detail": f"同一 TMDB 剧集有 {g['n']} 条，但有季号重复"})
        counts = {t: sum(1 for x in items if x["type"] == t) for t in ("missing_tmdb", "missing_summary", "missing_rating", "missing_actors", "duplicate_tmdb")}
        return {"counts": counts, "items": items[:80], "total": len(items)}


@app.get("/api/works/{work_id}/sources")
def work_source_list(work_id: int) -> dict[str, Any]:
    with db() as conn:
        if not library.get_work(conn, work_id):
            raise HTTPException(404, "作品不存在")
        return {"sources": library.work_sources(conn, work_id)}


@app.get("/api/works/{work_id}/source/{source}")
def work_source_bundle(work_id: int, source: str, lang: str = "") -> dict[str, Any]:
    with db() as conn:
        if not library.get_work(conn, work_id):
            raise HTTPException(404, "作品不存在")
        return library.source_bundle(conn, work_id, source, "en" if lang == "en" else ("zh" if lang == "zh" else ""))


@app.get("/api/works/{work_id}/posters")
def work_posters(work_id: int) -> dict[str, Any]:
    with db() as conn:
        work = library.get_work(conn, work_id)
        if not work:
            raise HTTPException(404, "作品不存在")
        return {"posters": library.get_posters(conn, work_id)}


@app.get("/api/works/{work_id}/cast")
def work_cast(work_id: int, lang: str = "zh") -> dict[str, Any]:
    with db() as conn:
        work = library.get_work(conn, work_id)
        if not work:
            raise HTTPException(404, "作品不存在")
        return {"cast": people.cast_for_work(conn, work, "en" if lang == "en" else "zh")}


@app.get("/api/people/resolve")
def person_resolve(name: str) -> dict[str, Any]:
    with db() as conn:
        person = people.resolve_by_name(conn, name)
        if not person:
            raise HTTPException(404, "没有找到这位演员的豆瓣资料")
        return {"person": person}


@app.get("/api/people/{person_id}")
def person_get(person_id: str) -> dict[str, Any]:
    with db() as conn:
        person = people.get(conn, person_id)
        if not person:
            raise HTTPException(404, "演员不存在")
        return {"person": person}



@app.post("/api/works/refresh-summaries")
def refresh_summaries(limit: int = 400, force: int = 0) -> dict[str, Any]:
    return maintenance.start(min(max(limit, 1), 1000), bool(force))


@app.post("/api/works/refresh-summaries/stop")
def stop_summaries() -> dict[str, Any]:
    return maintenance.stop()


@app.get("/api/works/refresh-summaries/status")
def refresh_summaries_status() -> dict[str, Any]:
    return maintenance.status()


@app.get("/api/summary-stats")
def summary_stats() -> dict[str, Any]:
    return maintenance.stats()



@app.get("/api/tmdb/status")
def tmdb_status() -> dict[str, Any]:
    return tmdb_auth.status()


@app.post("/api/tmdb/auth")
def tmdb_auth_save(body: TmdbAuthIn) -> dict[str, Any]:
    value = body.value.strip()
    if not value:
        raise HTTPException(400, "请输入 TMDB Read Access Token 或 API Key")
    kind = body.kind or ("read_token" if value.startswith("eyJ") else "api_key")
    probe = tmdb.validate(value, kind)
    if not probe.get("ok"):
        raise HTTPException(400, "TMDB 凭证无效或接口不可达")
    if kind == "read_token":
        tmdb_auth.save(read_token=value)
    else:
        tmdb_auth.save(api_key=value)
    return {"ok": True, **tmdb_auth.status()}


@app.delete("/api/tmdb/auth")
def tmdb_auth_clear() -> dict[str, Any]:
    tmdb_auth.clear()
    return {"ok": True, **tmdb_auth.status()}


@app.get("/api/settings")
def get_settings() -> dict[str, Any]:
    with db() as conn:
        return {"settings": library.settings(conn)}


@app.patch("/api/settings")
def patch_settings(body: SettingPatch) -> dict[str, Any]:
    with db() as conn:
        for key, value in body.model_dump(exclude_none=True).items():
            conn.execute("INSERT INTO settings(key,value) VALUES(?,?) "
                         "ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, str(value)))
        if body.persona_note is not None:
            refresh_profile(conn)
        return {"ok": True, "settings": library.settings(conn)}


@app.get("/api/export")
def export_json() -> Response:
    with db() as conn:
        works = library.list_works(conn, limit=1000)
        series = series_payload(conn)
        payload = {
            "exported_at": datetime.utcnow().isoformat(timespec="seconds") + "Z",
            "app": APP_NAME, "version": VERSION,
            "works": works, "series": series,
        }
    return Response(
        content=json.dumps(payload, ensure_ascii=False, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="afterglow-export.json"'},
    )


@app.get("/api/image")
def proxy_image(url: str) -> Response:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    allowed = (
        host in ("douban.com", "www.douban.com", "m.douban.com", "movie.douban.com",
                 "book.douban.com", "music.douban.com", "img1.doubanio.com", "img2.doubanio.com",
                 "img3.doubanio.com", "img9.doubanio.com", "qnmob3.doubanio.com")
        or host.endswith(".douban.com") or host.endswith(".doubanio.com")
        or host in ("imdb.com", "www.imdb.com", "m.media-amazon.com")
        or host.endswith(".media-amazon.com")
        or host in ("image.tmdb.org", "www.themoviedb.org")
        or host.endswith(".tmdb.org")
    )
    if parsed.scheme not in ("http", "https") or not allowed:
        raise HTTPException(403, "不允许的图片域名")
    IMAGE_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    key = hashlib.sha256(url.encode("utf-8")).hexdigest()
    path = IMAGE_CACHE_DIR / key
    if path.exists():
        data = path.read_bytes()
        media_type = "image/jpeg"
        if data[:4] == b"\x89PNG":
            media_type = "image/png"
        elif data[:4] == b"RIFF":
            media_type = "image/webp"
        return Response(data, media_type=media_type, headers={"Cache-Control": "public, max-age=86400"})
    try:
        with httpx.Client(headers={"User-Agent": douban.UA, "Referer": "https://movie.douban.com/"}, timeout=25) as c:
            r = c.get(url)
            if r.status_code != 200 or len(r.content) > 12 * 1024 * 1024:
                raise HTTPException(404, "图片获取失败")
            path.write_bytes(r.content)
            return Response(r.content, media_type=r.headers.get("content-type", "image/jpeg"),
                            headers={"Cache-Control": "public, max-age=86400"})
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(502, f"图片代理失败：{exc}")


@app.get("/")
def index() -> dict[str, Any]:
    return {"app": APP_NAME, "docs": "/docs", "health": "/api/health"}
