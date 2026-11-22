"""Background maintenance: persist Douban synopses and cast seed data."""
from __future__ import annotations

import json
import threading
import time
from datetime import datetime
from typing import Any

from ..db import db, json_load
from . import library
from .. import auth
from ..providers import douban, imdb, rt, tmdb

_state: dict[str, Any] = {
    "running": False, "cancel": False, "blocked": False, "warning": "", "total": 0, "done": 0, "updated": 0,
    "summary_updated": 0, "actors_updated": 0, "rt_updated": 0, "items": [], "failed": 0,
    "message": "尚未运行", "started_at": None, "finished_at": None,
}
_lock = threading.Lock()
_thread = None


def status() -> dict[str, Any]:
    with _lock:
        return dict(_state)


def stats() -> dict[str, Any]:
    with db() as conn:
        row = conn.execute(
            """SELECT COUNT(*) AS total,
                      SUM(CASE WHEN summary_source='douban' THEN 1 ELSE 0 END) AS douban,
                      SUM(CASE WHEN summary_source='imdb' THEN 1 ELSE 0 END) AS imdb,
                      SUM(CASE WHEN summary_zh <> '' THEN 1 ELSE 0 END) AS zh_done,
                      SUM(CASE WHEN summary_en <> '' THEN 1 ELSE 0 END) AS en_done,
                      SUM(CASE WHEN rt_rating IS NOT NULL THEN 1 ELSE 0 END) AS rt_done,
                      SUM(CASE WHEN tmdb_rating IS NOT NULL AND media_type IN ('movie','tv') THEN 1 ELSE 0 END) AS tmdb_done,
                      SUM(CASE WHEN media_type IN ('movie','tv') THEN 1 ELSE 0 END) AS tmdb_total,
                      SUM(CASE WHEN json_valid(metadata_json) AND json_array_length(COALESCE(json_extract(metadata_json,'$.actors'),'[]')) > 0 THEN 1 ELSE 0 END) AS actors_done,
                      SUM(CASE WHEN summary_source IS NULL OR summary_source NOT IN ('douban','imdb') THEN 1 ELSE 0 END) AS unknown,
                      SUM(CASE WHEN summary_zh = '' OR summary_zh IS NULL OR summary_en = '' OR summary_en IS NULL OR rt_rating IS NULL THEN 1 ELSE 0 END) AS pending
               FROM works WHERE media_type IN ('movie','tv') AND douban_id IS NOT NULL AND douban_id <> ''"""
        ).fetchone()
    data = {k: int(row[k] or 0) for k in ("total", "douban", "imdb", "zh_done", "en_done", "rt_done", "tmdb_done", "tmdb_total", "actors_done", "unknown", "pending")}
    data["zh_pending"] = max(0, data["total"] - data["zh_done"])
    data["en_pending"] = max(0, data["total"] - data["en_done"])
    data["rt_pending"] = max(0, data["total"] - data["rt_done"])
    data["tmdb_pending"] = max(0, data["tmdb_total"] - data["tmdb_done"])
    data["actors_pending"] = max(0, data["total"] - data["actors_done"])
    data["solidified"] = data["douban"] + data["imdb"]
    return data


def start(limit: int = 400, force: bool = False) -> dict[str, Any]:
    global _thread
    with _lock:
        if _state.get("running"):
            return dict(_state)
        _state.update({
            "running": True, "cancel": False, "blocked": False, "warning": "", "total": 0, "done": 0, "updated": 0,
            "summary_updated": 0, "actors_updated": 0, "rt_updated": 0, "items": [],
            "failed": 0, "message": "正在准备…", "started_at": datetime.utcnow().isoformat(timespec="seconds"),
            "finished_at": None,
        })
    _thread = threading.Thread(target=_run, args=(limit, force), daemon=True)
    _thread.start()
    return status()


def stop() -> dict[str, Any]:
    with _lock:
        _state["cancel"] = True
        if _state.get("running"):
            _state["message"] = "正在停止…"
    return status()


def _run(limit: int, force: bool) -> None:
    try:
        with db() as conn:
            raw_sources = conn.execute("SELECT value FROM settings WHERE key='persist_sources'").fetchone()
        try:
            probe_sources = set(json.loads(raw_sources[0])) if raw_sources else {"douban", "imdb", "rt"}
        except Exception:
            probe_sources = {"douban", "imdb", "rt"}
        with db() as conn:
            raw_actor_sources = conn.execute("SELECT value FROM settings WHERE key='actor_sources'").fetchone()
        try:
            actor_sources = set(json.loads(raw_actor_sources[0])) if raw_actor_sources else {"douban", "imdb"}
        except Exception:
            actor_sources = {"douban", "imdb"}
        if "actors" in probe_sources:
            probe_sources |= actor_sources
        if not probe_sources:
            with _lock:
                _state["running"] = False
                _state["blocked"] = True
                _state["message"] = "没有勾选任何固化来源，请先在评分显示与固化来源里选择"
                _state["finished_at"] = datetime.utcnow().isoformat(timespec="seconds")
            return
        if "actors" in probe_sources and not ({"douban", "imdb"} & probe_sources):
            with _lock:
                _state["running"] = False
                _state["blocked"] = True
                _state["message"] = "演员资料需要同时勾选豆瓣或 IMDb 来源"
                _state["finished_at"] = datetime.utcnow().isoformat(timespec="seconds")
            return
        douban_ready = False
        douban_warning = ""
        if "douban" in probe_sources:
            check = auth.validate(auth.cookie())
            if check.get("ok") and douban.subject("movie", "3001114", retry=False):
                douban_ready = True
            else:
                err = douban.last_error()
                if "rate_limit" in err:
                    douban_warning = "豆瓣当前 IP 被限流（subject_ip_rate_limit），先继续固化其他已选来源"
                elif not check.get("ok"):
                    douban_warning = "豆瓣登录态已失效，先继续固化其他已选来源"
                else:
                    douban_warning = "豆瓣详情接口暂不可用，先继续固化其他已选来源"
                with _lock:
                    _state["warning"] = douban_warning
                if probe_sources == {"douban"}:
                    with _lock:
                        _state["running"] = False
                        _state["blocked"] = True
                        _state["message"] = douban_warning.replace("，先继续固化其他已选来源", "；请稍后再试或换网络")
                        _state["finished_at"] = datetime.utcnow().isoformat(timespec="seconds")
                    return
        with db() as conn:
            raw_sources = conn.execute("SELECT value FROM settings WHERE key='persist_sources'").fetchone()
            try:
                sources = set(json.loads(raw_sources[0])) if raw_sources else {"douban", "imdb", "rt"}
            except Exception:
                sources = {"douban", "imdb", "rt"}
            where = "media_type IN ('movie','tv') AND douban_id IS NOT NULL AND douban_id <> ''"
            if not force:
                needs = []
                if "douban" in sources:
                    needs.append("(summary_zh IS NULL OR summary_zh='')")
                if "imdb" in sources:
                    needs.append("(summary_en IS NULL OR summary_en='')")
                if "rt" in sources:
                    needs.append("rt_rating IS NULL")
                if "tmdb" in sources:
                    needs.append("(media_type IN ('movie','tv') AND (tmdb_id IS NULL OR tmdb_rating IS NULL OR summary_zh='' OR summary_en=''))")
                if "actors" in sources:
                    actor_needs = ["(NOT json_valid(metadata_json) OR json_array_length(COALESCE(json_extract(metadata_json,'$.actors'),'[]')) = 0)"]
                    if "douban" in actor_sources:
                        actor_needs.append("json_array_length(COALESCE(json_extract(metadata_json,'$.actors_zh'),'[]')) = 0")
                    if "imdb" in actor_sources:
                        actor_needs.append("json_array_length(COALESCE(json_extract(metadata_json,'$.actors_en'),'[]')) = 0")
                    needs.append("(" + " OR ".join(actor_needs) + ")")
                where += " AND (" + " OR ".join(needs) + ")" if needs else " AND 0"
            rows = conn.execute(
                f"SELECT id,title,original_title,year,media_type,douban_id,imdb_id,metadata_json,summary_en,rt_rating FROM works WHERE {where} LIMIT ?",
                (limit,),
            ).fetchall()
        with _lock:
            _state["total"] = len(rows)
            _state["message"] = (douban_warning + "；" if douban_warning else "") + f"共 {len(rows)} 条待固化"
        for row in rows:
            with _lock:
                if _state.get("cancel"):
                    _state["message"] = "已手动停止"
                    break
            changed = False
            summary_changed = False
            rt_changed = False
            tmdb_changed = False
            actors_done = False
            tmdb_data = None
            if "tmdb" in sources and tmdb.configured() and row["media_type"] in ("movie", "tv"):
                tmdb_data = tmdb.full(row["title"], row["original_title"], row["year"], row["media_type"])
                if tmdb_data:
                    with db() as conn:
                        work = library.get_work(conn, row["id"])
                        if work:
                            merged_tmdb = library.apply_tmdb(work, tmdb_data)
                            library.update_work(conn, row["id"], merged_tmdb)
                    changed = True
                    tmdb_changed = True
                    summary_changed = bool(tmdb_data.get("summary_zh") or tmdb_data.get("summary_en"))
                    actors_done = bool((tmdb_data.get("metadata") or {}).get("actors"))
                    with _lock:
                        if summary_changed:
                            _state["summary_updated"] += 1
                        if actors_done:
                            _state["actors_updated"] += 1
                        _state["message"] = f"TMDB：{row['title']}"
            # Douban is now a fallback for metadata missing from TMDB.
            need_douban = "douban" in sources and (
                not tmdb_data or not tmdb_data.get("summary_zh") or not ((tmdb_data.get("metadata") or {}).get("actors_zh"))
            )
            data = douban.subject(row["media_type"], str(row["douban_id"])) if douban_ready and need_douban else None
            if data:
                summary = (data.get("summary") or "").strip()
                incoming_meta = data.get("metadata") or {}
                if "actors" not in sources or "douban" not in actor_sources:
                    incoming_meta = {k: v for k, v in incoming_meta.items() if k not in ("actors", "actors_zh", "actor_images", "actor_images_zh", "actor_ids", "actor_ids_zh", "characters", "characters_zh")}
                if summary or incoming_meta.get("actors"):
                    meta = json_load(row["metadata_json"], {})
                    meta.update({k: v for k, v in incoming_meta.items() if v})
                    with db() as conn:
                        if summary:
                            conn.execute(
                                """UPDATE works SET summary=?, summary_zh=?, summary_source='douban', summary_synced_at=?,
                                   metadata_json=?, updated_at=CURRENT_TIMESTAMP WHERE id=?""",
                                (summary, summary, datetime.utcnow().isoformat(timespec="seconds"),
                                 json.dumps(meta, ensure_ascii=False), row["id"]),
                            )
                        else:
                            conn.execute(
                                "UPDATE works SET metadata_json=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
                                (json.dumps(meta, ensure_ascii=False), row["id"]),
                            )
                    changed = True
                    summary_changed = bool(summary)
                    with _lock:
                        if summary:
                            _state["summary_updated"] += 1
                        if incoming_meta.get("actors"):
                            _state["actors_updated"] += 1
                            actors_done = True
                        _state["message"] = f"资料：{row['title']}"
            if "imdb" in sources and not row["summary_en"]:
                imdb_data = imdb.enrich({"title": row["title"], "original_title": row["original_title"],
                                         "year": row["year"], "douban_id": row["douban_id"],
                                         "media_type": row["media_type"]}, allow_headless=False)
                if imdb_data and imdb_data.get("imdb_plot"):
                    with db() as conn:
                        conn.execute(
                            """UPDATE works SET summary_en=?, summary=CASE WHEN summary='' THEN ? ELSE summary END,
                               summary_source=CASE WHEN summary='' THEN 'imdb' ELSE summary_source END,
                               summary_synced_at=?, imdb_id=COALESCE(NULLIF(?,''),imdb_id),
                               imdb_rating=COALESCE(?,imdb_rating), updated_at=CURRENT_TIMESTAMP WHERE id=?""",
                            (imdb_data.get("imdb_plot"), imdb_data.get("imdb_plot"),
                             datetime.utcnow().isoformat(timespec="seconds"), imdb_data.get("imdb_id"),
                             imdb_data.get("imdb_rating"), row["id"]),
                        )
                    changed = True
                    summary_changed = True
                    with _lock:
                        _state["summary_updated"] += 1
                        _state["message"] = f"IMDb 英文简介：{row['title']}"
            if "actors" in sources and "imdb" in actor_sources:
                existing_meta = json_load(row["metadata_json"], {})
                if not existing_meta.get("actors_en"):
                    imdb_id = row["imdb_id"] or ""
                    if not imdb_id and "imdb" in actor_sources:
                        found = imdb.enrich({"title": row["title"], "original_title": row["original_title"],
                                             "year": row["year"], "media_type": row["media_type"]}, allow_headless=False)
                        imdb_id = (found or {}).get("imdb_id") or ""
                    extra = imdb.credits(imdb_id) if imdb_id else None
                    if extra and extra.get("cast"):
                        meta = dict(existing_meta)
                        cast = extra["cast"]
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
                        with db() as conn:
                            conn.execute("UPDATE works SET metadata_json=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
                                         (json.dumps(meta, ensure_ascii=False), row["id"]))
                        changed = True
                        with _lock:
                            _state["actors_updated"] += 1
                            _state["message"] = f"IMDb 演员：{row['title']}"
            if "rt" in sources and not row["rt_rating"]:
                rt_data = rt.find(row["title"], row["original_title"], row["year"], row["media_type"])
                if rt_data:
                    with db() as conn:
                        conn.execute(
                            "UPDATE works SET rt_rating=?, rt_votes=?, rt_url=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
                            (rt_data.get("rt_rating"), rt_data.get("rt_votes"), rt_data.get("rt_url"), row["id"]),
                        )
                    changed = True
                    rt_changed = True
                    with _lock:
                        _state["rt_updated"] += 1
                        _state["message"] = f"烂番茄评分：{row['title']}"
            with _lock:
                _state["done"] += 1
                if changed:
                    _state["updated"] += 1
                else:
                    _state["failed"] += 1
                _state["items"].append({
                    "title": row["title"], "ok": bool(changed),
                    "summary": bool(summary_changed), "actors": bool(actors_done),
                    "rt": bool(rt_changed), "tmdb": bool(tmdb_changed),
                })
                if len(_state["items"]) > 30:
                    _state["items"] = _state["items"][-30:]
            time.sleep(1.2)
    except Exception as exc:
        with _lock:
            _state["message"] = f"任务异常：{exc}"
    finally:
        with _lock:
            _state["running"] = False
            _state["finished_at"] = datetime.utcnow().isoformat(timespec="seconds")
            suffix = f"；简介 {_state['summary_updated']} · 演员 {_state['actors_updated']} · 烂番茄 {_state['rt_updated']}"
            if _state.get("warning"):
                suffix += f"；{_state['warning']}"
            if _state.get("blocked"):
                pass
            elif _state.get("cancel"):
                _state["message"] = f"已停止：更新 {_state['updated']}，失败 {_state['failed']}{suffix}"
            elif _state["done"] < _state["total"]:
                _state["message"] = f"已结束：处理 {_state['done']}/{_state['total']}，更新 {_state['updated']}，失败 {_state['failed']}{suffix}"
            elif _state["failed"] == 0:
                _state["message"] = f"完成：更新 {_state['updated']}{suffix}"
            else:
                _state["message"] = f"结束：更新 {_state['updated']}，失败 {_state['failed']}{suffix}"
