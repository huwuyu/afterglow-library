from __future__ import annotations

import json
import sqlite3
from datetime import datetime
from typing import Any, Optional

from .. import auth
from ..db import json_load, work_from_row
from .library import WORK_SELECT
from ..providers import douban, douban_write
from . import library


def _state(e: Optional[dict[str, Any]]) -> dict[str, Any]:
    if not e:
        return {"status": "wish", "rating": None, "review": ""}
    return {
        "status": e.get("status") or "wish",
        "rating": e.get("rating"),
        "review": (e.get("review") or "").strip(),
    }


def _review_equal(a: str, b: str) -> bool:
    a = (a or "").strip()
    b = (b or "").strip()
    if a == b:
        return True
    # Douban only stores the first 350 characters of an interest comment.
    if len(a) >= 350 and b.startswith(a[:350]):
        return True
    if len(b) >= 350 and a.startswith(b[:350]):
        return True
    return False


def _remote_state(e: Optional[dict[str, Any]]) -> dict[str, Any]:
    state = _state(e)
    if state.get("rating") is not None:
        state["rating"] = float(state["rating"]) * 2
    return state


def _rating_equal(a: Any, b: Any) -> bool:
    if a is None or b is None:
        return (a or None) == (b or None)
    return douban_write.to_stars(a) == douban_write.to_stars(b)


def _same(a: dict[str, Any], b: dict[str, Any]) -> bool:
    return (
        a.get("status") == b.get("status")
        and _rating_equal(a.get("rating"), b.get("rating"))
        and _review_equal(a.get("review") or "", b.get("review") or "")
    )


def fetch_remote(user_id: str, max_items: int = 500, include_music: bool = False) -> tuple[list[dict[str, Any]], list[str], bool]:
    """Read every marked work through the authenticated wrapper, page by page.

    The third value tells whether the read looks complete; only then is it safe
    to treat local-only entries as deleted on Douban.
    """
    errors: list[str] = []
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    expected_total = 0
    raw_count = 0
    media_types = ["movie", "book"] + (["music"] if include_music else [])
    for media_type in media_types:
        count = 0
        for status in ("done", "mark", "doing"):
            start = 0
            total: Optional[int] = None
            while count < max_items:
                try:
                    page_total, items = douban.interests(
                        user_id, media_type, status, start, min(50, max_items - count),
                        min_gap=1.0, jitter=0.4,
                    )
                except Exception as exc:
                    errors.append(f"{media_type}/{status}: {exc}")
                    break
                if total is None:
                    total = page_total
                    expected_total += page_total
                if not items:
                    break
                raw_count += len(items)
                for w in items:
                    if not w.get("douban_id") or w["douban_id"] in seen:
                        continue
                    seen.add(w["douban_id"])
                    out.append(w)
                    count += 1
                    if count >= max_items:
                        break
                start += len(items)
                if total is not None and start >= total:
                    break
    # 同一部作品可能同时出现在两个状态里，因此用原始条数对账，而不是去重后的数量。
    complete = (not errors) and count < max_items and raw_count >= expected_total
    return out, errors, complete


def push_entry(conn: sqlite3.Connection, work: dict[str, Any], entry: dict[str, Any]) -> dict[str, Any]:
    did = work.get("douban_id") or ""
    if not did:
        return {"ok": False, "message": "缺少豆瓣 ID"}
    if (entry.get("status") or "") in ("", "browsed"):
        return {"ok": False, "message": "这部作品只在本地浏览过，不参与豆瓣同步"}
    result = douban_write.set_interest(work.get("media_type", "movie"), did, entry.get("status", "wish"),
                                       entry.get("rating"), entry.get("review") or "")
    if result.get("ok"):
        library.set_remote_snapshot(conn, work["id"], _state(entry))
    return result


def sync(conn: sqlite3.Connection, user_id: str, include_music: bool = False, max_items: int = 500) -> dict[str, Any]:
    remote, errors, complete = fetch_remote(user_id, max_items=max_items, include_music=include_music)
    local_rows = conn.execute(WORK_SELECT + " WHERE w.douban_id IS NOT NULL").fetchall()
    local_by_douban: dict[str, dict[str, Any]] = {}
    for row in local_rows:
        w = work_from_row(row)
        if w.get("douban_id"):
            local_by_douban[str(w["douban_id"])] = w

    added = 0
    pulled = 0
    pushed = 0
    unchanged = 0
    conflicts: list[dict[str, Any]] = []
    pending: list[dict[str, Any]] = []
    for rw in remote:
        did = str(rw.get("douban_id") or "")
        if not did:
            continue
        remote_state = _remote_state(rw.get("entry"))
        local = local_by_douban.get(did)
        if local and (local.get("entry") or {}).get("status") in ("", "browsed", "dropped"):
            # 本地「浏览过」或「搁置」的条目在豆瓣没有对应状态，不参与同步
            continue
        if not local:
            # 老数据可能没有豆瓣 ID；先用标题 / 年份认领同一条作品，别再建一份
            existing_id = library.find_existing(
                conn, did, str(rw.get("imdb_id") or ""), str(rw.get("title") or ""), rw.get("year"),
            )
            if existing_id:
                conn.execute(
                    """UPDATE works SET douban_id=?,
                       douban_url=COALESCE(NULLIF(?,''),douban_url),
                       douban_rating=COALESCE(douban_rating,?),
                       douban_votes=COALESCE(douban_votes,?),
                       updated_at=? WHERE id=?""",
                    (did, str(rw.get("douban_url") or ""), rw.get("douban_rating"), rw.get("douban_votes"),
                     datetime.utcnow().isoformat(timespec="seconds"), existing_id),
                )
                if not conn.execute("SELECT 1 FROM entries WHERE work_id=?", (existing_id,)).fetchone():
                    library.upsert_entry(conn, existing_id, remote_state)
                    library.set_remote_snapshot(conn, existing_id, remote_state)
                added += 1
                continue
            remote_work = dict(rw)
            remote_entry = _remote_state(rw.get("entry"))
            remote_work["entry"] = remote_entry
            work_id = library.insert_work(conn, remote_work, remote_entry)
            library.set_remote_snapshot(conn, work_id, remote_state)
            added += 1
            continue
        if not local.get("entry"):
            library.upsert_entry(conn, local["id"], remote_state)
            library.set_remote_snapshot(conn, local["id"], remote_state)
            added += 1
            continue
        local_state = _state(local.get("entry"))
        snapshot_raw = (local.get("entry") or {}).get("remote_snapshot")
        snapshot = json_load(snapshot_raw, None) if isinstance(snapshot_raw, str) else snapshot_raw
        if not isinstance(snapshot, dict):
            snapshot = local_state
            library.set_remote_snapshot(conn, local["id"], local_state)
        snapshot = _state(snapshot)
        if _same(remote_state, local_state):
            library.set_remote_snapshot(conn, local["id"], local_state)
            unchanged += 1
            continue
        remote_changed = not _same(remote_state, snapshot)
        local_changed = not _same(local_state, snapshot)
        if remote_changed and not local_changed:
            library.upsert_entry(conn, local["id"], remote_state)
            library.set_remote_snapshot(conn, local["id"], remote_state)
            pulled += 1
            continue
        if local_changed and not remote_changed:
            result = push_entry(conn, local, local_state)
            if result.get("ok"):
                pushed += 1
            else:
                pending.append({"work_id": local["id"], "title": local["title"], "message": result.get("message")})
            continue
        if remote_changed and local_changed:
            if _same(remote_state, local_state):
                library.set_remote_snapshot(conn, local["id"], remote_state)
                unchanged += 1
                continue
            conflicts.append({
                "work_id": local["id"],
                "title": local["title"],
                "media_type": local["media_type"],
                "douban_id": did,
                "local": local_state,
                "remote": remote_state,
                "base": snapshot,
            })
    # 豆瓣上不再存在的条目（删除或标成「抛弃」）。只有读取完整时才敢判断，
    # 且只认曾经成功同步过、有远端快照的作品，避免把本地独有的条目误判成删除。
    removed: list[dict[str, Any]] = []
    if complete:
        allowed = {"movie", "tv", "book"} | ({"music"} if include_music else set())
        remote_ids = {str(rw.get("douban_id") or "") for rw in remote}
        for did, local in local_by_douban.items():
            if did in remote_ids:
                continue
            entry = local.get("entry")
            if not entry or entry.get("status") in ("", "browsed") or local.get("media_type") not in allowed:
                continue
            snapshot_raw = entry.get("remote_snapshot")
            snapshot = json_load(snapshot_raw, None) if isinstance(snapshot_raw, str) else snapshot_raw
            if not isinstance(snapshot, dict):
                continue
            removed.append({
                "work_id": local["id"],
                "title": local["title"],
                "media_type": local["media_type"],
                "douban_id": did,
                "local": _state(entry),
                "base": _state(snapshot),
            })
    conn.execute(
        "INSERT INTO settings(key,value) VALUES('douban_last_sync',?) "
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (datetime.utcnow().isoformat(timespec="seconds"),),
    )
    return {
        "added": added,
        "pulled": pulled,
        "pushed": pushed,
        "unchanged": unchanged,
        "pending": pending,
        "conflicts": conflicts,
        "removed": removed,
        "complete": complete,
        "errors": errors,
        "remote_count": len(remote),
    }


def resolve(conn: sqlite3.Connection, work_id: int, choice: str) -> dict[str, Any]:
    work = library.get_work(conn, work_id)
    if not work or not work.get("douban_id"):
        return {"ok": False, "message": "作品不在豆瓣收藏中"}
    if choice == "remove":
        library.delete_entry(conn, work_id)
        return {"ok": True, "message": "已从本地移除", "work": library.get_work(conn, work_id)}
    if choice == "restore":
        pushed = push_entry(conn, work, _state(work.get("entry")))
        if not pushed.get("ok"):
            return {"ok": False, "message": pushed.get("message", "豆瓣写入失败"), "work": work}
        return {"ok": True, "message": "已保留本地并重新推回豆瓣", "work": library.get_work(conn, work_id)}
    remote = douban_write.read_interest(work["media_type"], work["douban_id"])
    if not remote:
        return {"ok": False, "message": "无法读取豆瓣当前状态"}
    remote = _remote_state(remote)
    local = _state(work.get("entry"))
    if choice == "remote":
        library.upsert_entry(conn, work_id, remote)
        library.set_remote_snapshot(conn, work_id, remote)
        return {"ok": True, "message": "已采用豆瓣版本", "work": library.get_work(conn, work_id)}
    if choice == "merge":
        merged = {
            "status": local.get("status") or remote.get("status"),
            "rating": local.get("rating") if local.get("rating") is not None else remote.get("rating"),
            "review": local.get("review") or remote.get("review") or "",
        }
    else:
        merged = local
    library.upsert_entry(conn, work_id, merged)
    pushed = push_entry(conn, work, merged)
    if not pushed.get("ok"):
        return {"ok": False, "message": pushed.get("message", "豆瓣写入失败"), "work": library.get_work(conn, work_id)}
    return {"ok": True, "message": "已保留本地并同步到豆瓣", "work": library.get_work(conn, work_id), "warning": pushed.get("warning", "")}
