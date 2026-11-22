"""Background maintenance: persist Douban synopses and cast seed data."""
from __future__ import annotations

import json
import threading
import time
from datetime import datetime
from typing import Any

from ..db import db, json_load
from ..providers import douban, imdb

_state: dict[str, Any] = {
    "running": False, "total": 0, "done": 0, "updated": 0, "failed": 0,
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
                      SUM(CASE WHEN summary_source IS NULL OR summary_source NOT IN ('douban','imdb') THEN 1 ELSE 0 END) AS unknown,
                      SUM(CASE WHEN summary_source IS NULL OR summary_source NOT IN ('douban','imdb') THEN 1 ELSE 0 END) AS pending
               FROM works WHERE douban_id IS NOT NULL AND douban_id <> ''"""
        ).fetchone()
    data = {k: int(row[k] or 0) for k in ("total", "douban", "imdb", "unknown", "pending")}
    data["solidified"] = data["douban"] + data["imdb"]
    return data


def start(limit: int = 400, force: bool = False) -> dict[str, Any]:
    global _thread
    with _lock:
        if _state.get("running"):
            return dict(_state)
        _state.update({
            "running": True, "total": 0, "done": 0, "updated": 0,
            "failed": 0, "message": "正在准备…", "started_at": datetime.utcnow().isoformat(timespec="seconds"),
            "finished_at": None,
        })
    _thread = threading.Thread(target=_run, args=(limit, force), daemon=True)
    _thread.start()
    return status()


def _run(limit: int, force: bool) -> None:
    try:
        with db() as conn:
            where = "douban_id IS NOT NULL AND douban_id <> ''"
            if not force:
                where += " AND (summary_source IS NULL OR summary_source NOT IN ('douban','imdb'))"
            rows = conn.execute(f"SELECT id,title,original_title,year,media_type,douban_id,metadata_json FROM works WHERE {where} LIMIT ?", (limit,)).fetchall()
        with _lock:
            _state["total"] = len(rows)
            _state["message"] = f"共 {len(rows)} 条待固化"
        for row in rows:
            try:
                data = douban.subject(row["media_type"], str(row["douban_id"]))
            except Exception:
                data = None
            if not data:
                with _lock:
                    _state["failed"] += 1
                    _state["done"] += 1
                    _state["message"] = f"失败：{row['title']}（豆瓣未返回）"
                time.sleep(1.2)
                continue
            summary = (data.get("summary") or "").strip()
            if summary:
                meta = json_load(row["metadata_json"], {})
                meta.update({k: v for k, v in (data.get("metadata") or {}).items() if v})
                with db() as conn:
                    conn.execute(
                        """UPDATE works SET summary=?, summary_source='douban', summary_synced_at=?,
                           metadata_json=?, updated_at=CURRENT_TIMESTAMP WHERE id=?""",
                        (summary, datetime.utcnow().isoformat(timespec="seconds"),
                         json.dumps(meta, ensure_ascii=False), row["id"]),
                    )
                with _lock:
                    _state["updated"] += 1
                    _state["message"] = f"已固化：{row['title']}"
            else:
                imdb_data = imdb.enrich({"title": row["title"], "original_title": row["original_title"],
                                         "year": row["year"], "douban_id": row["douban_id"],
                                         "media_type": row["media_type"]}, allow_headless=False)
                if imdb_data and imdb_data.get("imdb_plot"):
                    with db() as conn:
                        conn.execute(
                            """UPDATE works SET summary=?, summary_source='imdb', summary_synced_at=?,
                               imdb_id=COALESCE(NULLIF(?,''),imdb_id), imdb_rating=COALESCE(?,imdb_rating),
                               updated_at=CURRENT_TIMESTAMP WHERE id=?""",
                            (imdb_data.get("imdb_plot"), datetime.utcnow().isoformat(timespec="seconds"),
                             imdb_data.get("imdb_id"), imdb_data.get("imdb_rating"), row["id"]),
                        )
                    with _lock:
                        _state["updated"] += 1
                        _state["message"] = f"IMDb 兜底：{row['title']}"
                else:
                    with _lock:
                        _state["failed"] += 1
                        _state["message"] = f"两边都无简介：{row['title']}"
            with _lock:
                _state["done"] += 1
            time.sleep(0.8)
    except Exception as exc:
        with _lock:
            _state["message"] = f"任务异常：{exc}"
    finally:
        with _lock:
            _state["running"] = False
            _state["finished_at"] = datetime.utcnow().isoformat(timespec="seconds")
            _state["message"] = f"完成：更新 {_state['updated']}，失败 {_state['failed']}"
