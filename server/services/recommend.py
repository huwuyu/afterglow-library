from __future__ import annotations

import json
import math
import os
import sqlite3
from collections import Counter, defaultdict
from datetime import datetime
from typing import Any, Optional

from ..db import json_load, work_from_row
from .library import WORK_SELECT, image_url, insert_work, media_label, serialize

TOKEN_WEIGHTS = {"genre": 3.2, "tag": 1.8, "country": 1.1, "creator": 2.2, "decade": 0.7, "type": 0.5}
TYPE_QUOTA = {"movie": 3, "tv": 1, "music": 2, "book": 2}
TYPE_FALLBACK = {"movie": 3, "tv": 2, "music": 2, "book": 2}
ALLOW_MUSIC = os.environ.get("AFTERGLOW_MUSIC", "0") == "1"


def _tokens(genres: list[str], tags: list[str], countries: list[str], creators: list[str],
            year: Optional[int], media_type: str) -> dict[str, float]:
    out: dict[str, float] = defaultdict(float)
    for g in genres[:8]:
        if g:
            out["g:" + g] += TOKEN_WEIGHTS["genre"]
    for t in tags[:10]:
        if t and ("g:" + t) not in out:
            out["t:" + t] += TOKEN_WEIGHTS["tag"]
    for c in countries[:3]:
        if c:
            out["c:" + c] += TOKEN_WEIGHTS["country"]
    for cr in creators[:3]:
        if cr:
            out["p:" + cr] += TOKEN_WEIGHTS["creator"]
    if year:
        out["d:" + str((int(year) // 10) * 10)] += TOKEN_WEIGHTS["decade"]
    out["m:" + media_type] += TOKEN_WEIGHTS["type"]
    return out


def _work_tokens(w: dict[str, Any]) -> dict[str, float]:
    return _tokens(w.get("genres", []), w.get("tags", []), w.get("countries", []),
                   w.get("creators", []), w.get("year"), w.get("media_type", "movie"))


def _candidate_tokens(c: dict[str, Any]) -> dict[str, float]:
    return _tokens(c.get("genres", []), c.get("tags", []), c.get("countries", []),
                   [c.get("creator", "")], c.get("year"), c.get("media_type", "movie"))


def _cosine(a: dict[str, float], b: dict[str, float]) -> float:
    if not a or not b:
        return 0.0
    dot = sum(v * b.get(k, 0.0) for k, v in a.items())
    na = math.sqrt(sum(v * v for v in a.values()))
    nb = math.sqrt(sum(v * v for v in b.values()))
    return dot / (na * nb) if na and nb else 0.0


def _quality(c: dict[str, Any]) -> float:
    douban = c.get("douban_rating") or 0
    imdb = c.get("imdb_rating") or 0
    score = 0.0
    if douban:
        score += max(0.0, min(1.0, (float(douban) - 6.5) / 3.2)) * 0.68
    if imdb:
        score += max(0.0, min(1.0, (float(imdb) - 6.0) / 3.2)) * 0.32
    return score


def _reason(c: dict[str, Any], best: Optional[dict[str, Any]], shared: list[str],
            has_media: bool = True) -> str:
    if not has_media:
        return f"你的{media_label(c.get('media_type', ''))}区还空着；这是一个进入它的入口，不是热榜的顺手推荐。"
    if not best:
        return "从你尚未触及的高分作品里，挑一个可能打开新方向的入口。"
    title = best.get("title", "")
    label = media_label(c.get("media_type", ""))
    if shared:
        extra = next((g for g in c.get("genres", []) if g not in shared), "")
        bridge = f"「{shared[0]}」" + (f"与「{extra}」" if extra else "")
        return f"你为《{title}》停留过；这部{label}也带着{bridge}的底色，却把镜头推向了另一侧。"
    return f"它和你收藏的《{title}》站在同一条审美延长线上，却走向了另一个方向。"


def _shared_tokens(a: dict[str, Any], b: dict[str, Any]) -> list[str]:
    out = []
    for g in a.get("genres", []):
        if g in b.get("genres", []):
            out.append(g)
    if not out:
        for t in a.get("tags", []):
            if t in b.get("tags", []):
                out.append(t)
    if not out:
        for c in a.get("countries", []):
            if c in b.get("countries", []):
                out.append(c)
    return out


def _candidate_payload(row: sqlite3.Row) -> dict[str, Any]:
    payload = json_load(row["payload_json"], {})
    if payload:
        payload = dict(payload)
    payload.update({
        "media_type": row["media_type"], "title": row["title"], "year": row["year"],
        "creator": row["creator"], "douban_id": row["douban_id"], "imdb_id": row["imdb_id"],
        "cover_url": row["cover_url"], "douban_rating": row["douban_rating"],
        "imdb_rating": row["imdb_rating"], "genres": json_load(row["genres_json"], []),
        "countries": json_load(row["countries_json"], []), "tags": json_load(row["tags_json"], []),
        "summary": row["summary"],
    })
    payload["cover_url"] = image_url(payload.get("cover_url") or "")
    payload["type_label"] = media_label(payload["media_type"])
    return payload


def recommendations(conn: sqlite3.Connection, limit: int = 10, refresh: bool = False) -> list[dict[str, Any]]:
    """Deterministic, local, zero-token recommendations.

    Scores each candidate against a TF-style taste vector built from the
    library. Quotas keep the discovery shelf from becoming all films.
    """
    rows = conn.execute(WORK_SELECT + " WHERE e.status IS NOT NULL AND e.status <> 'browsed'").fetchall()
    library = [work_from_row(r) for r in rows]
    if not library:
        return []

    owned_douban = {str(w.get("douban_id")) for w in library if w.get("douban_id")}
    owned_titles = {(str(w.get("title", "")).strip(), w.get("year")) for w in library}
    owned_imdb = {str(w.get("imdb_id")) for w in library if w.get("imdb_id")}
    has_media = {t: any(w["media_type"] == t for w in library) for t in ("movie", "tv", "music", "book")}
    profile = defaultdict(float)
    for w in library:
        e = w.get("entry") or {}
        rating = e.get("rating")
        weight = (float(rating) / 10.0) if rating else (0.45 if e.get("status") == "done" else 0.22)
        tokens = _work_tokens(w)
        for k, v in tokens.items():
            profile[k] += v * max(weight, 0.1)

    def build_candidates(rows):
        out = []
        for row in rows:
            c = _candidate_payload(row)
            if c["media_type"] == "music" and not ALLOW_MUSIC:
                continue
            # Never recommend something already on the shelf.
            if str(c.get("douban_id") or "") in owned_douban:
                continue
            if str(c.get("imdb_id") or "") in owned_imdb:
                continue
            if (str(c.get("title", "")).strip(), c.get("year")) in owned_titles:
                continue
            # Do not pad the shelf with weak TV just because the weekly chart has it.
            if c["media_type"] == "tv" and (c.get("douban_rating") or 0) < 8.0:
                continue
            sim = _cosine(profile, _candidate_tokens(c))
            quality = _quality(c)
            # Novelty: reward media types and countries the shelf has less of.
            media_balance = 1.0 - min(1.0, sum(1 for w in library if w["media_type"] == c["media_type"]) / max(len(library), 1))
            score = sim * 0.72 + quality * 0.22 + media_balance * 0.06
            best = max(library, key=lambda w: _cosine(_work_tokens(w), _candidate_tokens(c)))
            shared = _shared_tokens(best, c)
            # The raw cosine is a useful ranking signal but a poor percentage: map
            # it onto a human-readable match score instead of showing 25%.
            match = min(93.0, 60.0 + sim * 72.0 + quality * 9.0 + media_balance * 3.0)
            out.append((score, c, best, shared, row["id"], match))
        return out

    required = ("movie", "tv", "book") + (("music",) if ALLOW_MUSIC else ())
    cand_rows = conn.execute("SELECT * FROM candidates WHERE used = 0").fetchall()
    candidates = build_candidates(cand_rows)
    thin = any(sum(1 for c in candidates if c[1]["media_type"] == t) < 1 for t in required)
    if thin or len(candidates) < limit * 3:
        conn.execute("UPDATE candidates SET used = 0")
        candidates = build_candidates(conn.execute("SELECT * FROM candidates").fetchall())
    candidates.sort(key=lambda x: x[0], reverse=True)

    # Editorial shelf: two of each medium first, so a film-heavy library does
    # not crowd books and music out of an eight-item batch. Fill the rest by score.
    types = ("movie", "tv", "book") + (("music",) if ALLOW_MUSIC else ())
    by_type = {t: [x for x in candidates if x[1]["media_type"] == t] for t in types}
    selected: list[tuple] = []
    used_ids: set[int] = set()
    desired = {t: 2 for t in by_type}
    while len(selected) < limit:
        progressed = False
        for t in types:
            if len([s for s in selected if s[1]["media_type"] == t]) >= desired[t]:
                continue
            for item in by_type[t]:
                if item[4] in used_ids:
                    continue
                selected.append(item)
                used_ids.add(item[4])
                progressed = True
                break
            if len(selected) >= limit:
                break
        if not progressed:
            break
    for item in candidates:
        if len(selected) >= limit:
            break
        if item[4] not in used_ids:
            selected.append(item)
            used_ids.add(item[4])
    selected.sort(key=lambda x: x[0], reverse=True)

    out = []
    batch = int(datetime.utcnow().timestamp())
    raw_values = [x[0] for x in selected]
    lo, hi = (min(raw_values), max(raw_values)) if raw_values else (0.0, 1.0)
    for rank, (score, c, best, shared, cand_id, _old_match) in enumerate(selected, 1):
        match = 68.0 if hi <= lo else 68.0 + (score - lo) / (hi - lo) * 24.0
        reason = _reason(c, best, shared, has_media.get(c["media_type"], False))
        conn.execute(
            """INSERT INTO rec_history(candidate_id,media_type,title,score,reason,batch,action)
               VALUES (?,?,?,?,?,?, 'shown')""",
            (cand_id, c["media_type"], c["title"], round(match, 1), reason, batch),
        )
        conn.execute("UPDATE candidates SET used = 1 WHERE id = ?", (cand_id,))
        out.append({
            "candidate_id": cand_id,
            "rank": rank,
            "score": round(match, 1),
            "reason": reason,
            "shared": shared[:3],
            "work": c,
        })
    return out


def save_recommendation(conn: sqlite3.Connection, candidate_id: int, status: str,
                        rating: Optional[float], review: str) -> Optional[int]:
    row = conn.execute("SELECT * FROM candidates WHERE id=?", (candidate_id,)).fetchone()
    if not row:
        return None
    payload = _candidate_payload(row)
    payload.pop("type_label", None)
    work_id = insert_work(conn, payload, {
        "status": status, "rating": rating, "review": review, "favorite": False,
        "progress": 0,
    })
    conn.execute("UPDATE candidates SET used = 1 WHERE id=?", (candidate_id,))
    conn.execute("UPDATE rec_history SET action='saved' WHERE candidate_id=?", (candidate_id,))
    return work_id
