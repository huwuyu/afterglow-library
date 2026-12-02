from __future__ import annotations

import json
import random
import re
import time
from datetime import datetime
from typing import Any, Optional

import httpx

from ..auth import headers as auth_headers

UAS = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Firefox/145.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
)
UA = UAS[0]
HEADERS = {
    "User-Agent": UA,
    "Referer": "https://m.douban.com/",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.7",
}
API = "https://m.douban.com/rexxar/api/v2"
SEARCH_HOST = {
    "movie": "https://search.douban.com/movie/subject_search",
    "book": "https://search.douban.com/book/subject_search",
    "music": "https://search.douban.com/music/subject_search",
}
SEARCH_CAT = {"movie": "1002", "book": "1001", "music": "1003"}
TYPE_LABEL = {"movie": "电影", "tv": "剧集", "music": "音乐", "book": "图书"}

_last_request = 0.0


def _throttle(min_gap: float = 1.4, jitter: float = 1.6) -> None:
    global _last_request
    gap = time.monotonic() - _last_request
    # A little jitter avoids a perfectly periodic request signature.
    wait = max(min_gap, random.uniform(min_gap, min_gap + jitter))
    if gap < wait:
        time.sleep(wait - gap)
    _last_request = time.monotonic()


def client(timeout: float = 25.0) -> httpx.Client:
    merged = dict(HEADERS)
    merged["User-Agent"] = random.choice(UAS)
    merged.update(auth_headers())
    merged["Referer"] = "https://m.douban.com/"
    return httpx.Client(headers=merged, timeout=timeout, follow_redirects=True)


_LAST_ERROR = ""
_BLOCKED_UNTIL = 0.0
_LAST_WARM = 0.0
_WARM_EVERY = 8 * 60


def last_error() -> str:
    return _LAST_ERROR


def _warmup() -> None:
    """Occasionally load the ordinary mobile homepage before API calls."""
    global _LAST_WARM
    if time.monotonic() < _BLOCKED_UNTIL or time.monotonic() - _LAST_WARM < _WARM_EVERY:
        return
    _LAST_WARM = time.monotonic()
    _throttle()
    try:
        with client() as c:
            c.headers["Referer"] = "https://www.douban.com/"
            c.get("https://movie.douban.com/")
    except Exception:
        pass


def _get_json(url: str, params: Optional[dict[str, Any]] = None,
              min_gap: float = 1.4, jitter: float = 1.6) -> Optional[dict[str, Any]]:
    global _LAST_ERROR, _BLOCKED_UNTIL
    if time.monotonic() < _BLOCKED_UNTIL:
        _LAST_ERROR = "subject_ip_rate_limit (1309)"
        return None
    _LAST_ERROR = ""
    _throttle(min_gap, jitter)
    try:
        with client() as c:
            if "/subject/" in url:
                c.headers["Referer"] = "https://movie.douban.com/"
            elif "search" in url:
                c.headers["Referer"] = "https://search.douban.com/"
            r = c.get(url, params=params)
            if r.status_code != 200:
                try:
                    payload = r.json()
                    _LAST_ERROR = str(payload.get("msg") or payload.get("localized_message") or "")
                    if payload.get("code"):
                        _LAST_ERROR = f"{_LAST_ERROR} ({payload.get('code')})"
                    if "rate_limit" in _LAST_ERROR:
                        _BLOCKED_UNTIL = time.monotonic() + 300.0
                except Exception:
                    _LAST_ERROR = f"HTTP {r.status_code}"
                return None
            return r.json()
    except Exception as exc:
        _LAST_ERROR = str(exc)
        return None


def _join_names(items: Any, limit: int = 4) -> list[str]:
    out: list[str] = []
    if isinstance(items, list):
        for item in items[:limit]:
            if isinstance(item, dict):
                name = item.get("name")
            else:
                name = item
            if name:
                out.append(str(name).strip())
    elif isinstance(items, str) and items.strip():
        out = [items.strip()]
    return out


def _first(items: Any, default: str = "") -> str:
    names = _join_names(items, 1)
    return names[0] if names else default


def _year_from_pubdate(values: Any) -> Optional[int]:
    if isinstance(values, str):
        values = [values]
    if isinstance(values, list):
        for v in values:
            m = re.search(r"(19|20)\d{2}", str(v))
            if m:
                return int(m.group(0))
    return None


def _minutes_from_durations(values: Any) -> Optional[int]:
    if isinstance(values, str):
        values = [values]
    if isinstance(values, list):
        for v in values:
            m = re.search(r"(\d+)\s*分钟", str(v))
            if m:
                return int(m.group(1))
            m = re.search(r"(\d+)\s*min", str(v), re.I)
            if m:
                return int(m.group(1))
    return None


def normalize_subject(s: dict[str, Any], fallback_type: str = "movie") -> dict[str, Any]:
    raw_type = str(s.get("type") or s.get("subtype") or fallback_type)
    if raw_type == "tv" or s.get("is_tv") is True:
        media_type = "tv"
    elif raw_type in ("movie", "book", "music"):
        media_type = raw_type
    else:
        media_type = fallback_type

    directors = s.get("directors")
    authors = s.get("author")
    singers = s.get("singer")
    if media_type in ("movie", "tv"):
        creators = _join_names(directors, 5)
        creator = " / ".join(creators[:2])
    elif media_type == "book":
        creators = _join_names(authors, 5)
        translator = _join_names(s.get("translator"), 2)
        if translator:
            creators = [*creators, *[f"译者 {t}" for t in translator]]
        creator = " / ".join(creators[:2])
    else:
        creators = _join_names(singers, 5)
        creator = " / ".join(creators[:2])

    title = str(s.get("title") or "").strip()
    original_title = str(s.get("original_title") or "").strip()
    imdb_id = str(s.get("imdb_id") or "").strip()
    if not imdb_id:
        info = str(s.get("info") or "")
        match = re.search(r"IMDb:\s*(tt\d+)", info, flags=re.IGNORECASE)
        if match:
            imdb_id = match.group(1)
    subtitle = str(s.get("card_subtitle") or "")
    subtitle_parts = [p.strip() for p in subtitle.split(" / ")] if " / " in subtitle else []
    year = s.get("year")
    try:
        year = int(year) if year else None
    except Exception:
        year = None
    if not year:
        year = _year_from_pubdate(s.get("pubdate") or s.get("release_date"))
    if not year and subtitle_parts:
        m = re.match(r"(19|20)\d{2}", subtitle_parts[0])
        if m:
            year = int(m.group(0))

    genres = [str(x) for x in (s.get("genres") or []) if x]
    if media_type in ("movie", "tv") and subtitle_parts:
        if not genres and len(subtitle_parts) >= 3:
            genres = subtitle_parts[2].split()
        if not creators and len(subtitle_parts) >= 4:
            creators = [subtitle_parts[3]]
            creator = subtitle_parts[3]
        if not s.get("countries") and len(subtitle_parts) >= 2:
            s = dict(s)
            s["countries"] = subtitle_parts[1].split()
    elif media_type in ("book", "music") and subtitle_parts and not creators:
        creators = [subtitle_parts[0]]
        creator = subtitle_parts[0]
    tag_names = []
    for t in s.get("tags") or []:
        if isinstance(t, dict) and t.get("name"):
            tag_names.append(str(t["name"]))
        elif isinstance(t, str):
            tag_names.append(t)
    tags = list(dict.fromkeys([*genres, *tag_names]))[:12]

    rating = s.get("rating") or {}
    cover = s.get("cover_url") or ((s.get("pic") or {}).get("large") if isinstance(s.get("pic"), dict) else "")
    seasons = s.get("seasons_count")
    if not seasons and media_type == "tv":
        m = re.search(r"第([一二三四五六七八九十百\d]+)季", title)
        if m:
            zh = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}
            raw = m.group(1)
            seasons = zh.get(raw) or (int(raw) if raw.isdigit() else 1)

    metadata: dict[str, Any] = {
        "publisher": s.get("publisher") or s.get("press") or [],
        "pubdate": s.get("pubdate") or s.get("release_date") or [],
        "pages": s.get("pages") or [],
        "media": s.get("media") or [],
        "version": s.get("version") or [],
        "songs": [x.get("name") for x in (s.get("songs") or []) if isinstance(x, dict) and x.get("name")][:30],
        "aka": s.get("aka") or [],
        "honors": [x.get("title") for x in (s.get("honor_infos") or []) if isinstance(x, dict) and x.get("title")],
        "directors": [str(x.get("name")) for x in (directors or []) if isinstance(x, dict) and x.get("name")],
        "writers": [str(x.get("name")) for x in (s.get("writers") or s.get("scriptwriters") or s.get("screenwriters") or []) if isinstance(x, dict) and x.get("name")],
        "actors": [str(x.get("name")) for x in (s.get("actors") or []) if isinstance(x, dict) and x.get("name")][:12],
        "actors_zh": [str(x.get("name")) for x in (s.get("actors") or []) if isinstance(x, dict) and x.get("name")][:12],
        "release_dates": s.get("pubdate") or s.get("release_date") or [],
        "durations": s.get("durations") or s.get("duration") or [],
    }

    return {
        "media_type": media_type,
        "title": title,
        "title_zh": title,
        "title_en": original_title,
        "original_title": original_title,
        "imdb_id": imdb_id,
        "year": year,
        "creator": creator,
        "creators": creators,
        "genres": genres[:10],
        "countries": [str(x) for x in (s.get("countries") or []) if x],
        "languages": [str(x) for x in (s.get("languages") or []) if x],
        "tags": tags,
        "summary": str(s.get("intro") or s.get("description") or "").strip(),
        "summary_zh": str(s.get("intro") or s.get("description") or "").strip(),
        "summary_en": "",
        "cover_url": cover,
        "douban_id": str(s.get("id") or "").strip(),
        "douban_url": str(s.get("url") or "").strip(),
        "douban_rating": rating.get("value"),
        "douban_votes": rating.get("count"),
        "runtime_minutes": _minutes_from_durations(s.get("durations")),
        "episodes_count": s.get("episodes_count") or None,
        "seasons_count": seasons,
        "metadata": metadata,
        "summary_source": "douban" if str(s.get("intro") or "").strip() else "",
        "type_label": TYPE_LABEL.get(media_type, media_type),
    }


def subject(media_type: str, douban_id: str, retry: bool = True) -> Optional[dict[str, Any]]:
    _warmup()
    if media_type == "tv":
        media_type = "movie"
    # Rate limiting is temporary: back off and retry before giving up.
    data = None
    for attempt in range(3 if retry else 1):
        data = _get_json(f"{API}/{media_type}/{douban_id}")
        if data and data.get("title"):
            break
        if "rate_limit" not in (last_error() or ""):
            break
        if retry and attempt < 2:
            time.sleep(8.0 * (attempt + 1))
    if not data or not data.get("title"):
        return None
    return normalize_subject(data, media_type)


def search(q: str, media_type: str, limit: int = 12) -> list[dict[str, Any]]:
    q = q.strip()
    if not q:
        return []
    lookup_type = "movie" if media_type == "tv" else media_type
    data = _get_json(f"{API}/search", {"q": q, "type": lookup_type, "count": max(limit, 10)})
    items = []
    if data:
        for item in (data.get("subjects") or {}).get("items") or []:
            target = item.get("target") or {}
            if not target.get("id"):
                continue
            if lookup_type == "movie" and target.get("type") not in ("movie", "tv", None):
                continue
            items.append(_normalize_search_target(target, media_type))
    if not items:
        items = _search_html(q, media_type, limit)
    if media_type == "tv":
        items = [x for x in items if x.get("media_type") == "tv"]
    else:
        items = [x for x in items if x.get("media_type") == media_type]
    return items[:limit]


def quick_search(q: str, media_type: str = "movie", limit: int = 8, timeout: float = 4.0) -> list[dict[str, Any]]:
    """Low-latency search for linking (no throttle / no HTML fallback).

    Used where a slow lookup would block a click, e.g. attaching a Douban id to
    a season opened from TMDB. Returns [] instead of waiting when Douban is
    unavailable.
    """
    q = (q or "").strip()
    if not q:
        return []
    lookup_type = "movie" if media_type == "tv" else media_type
    try:
        with client(timeout) as c:
            r = c.get(f"{API}/search", params={"q": q, "type": lookup_type, "count": max(limit, 5)})
            if r.status_code != 200:
                return []
            data = r.json()
    except Exception:
        return []
    items: list[dict[str, Any]] = []
    for item in (data.get("subjects") or {}).get("items") or []:
        target = item.get("target") or {}
        if target.get("id"):
            items.append(_normalize_search_target(target, media_type))
    return items[:limit]


def _normalize_search_target(t: dict[str, Any], media_type: str) -> dict[str, Any]:
    raw_type = str(t.get("type") or media_type)
    actual = "tv" if raw_type == "tv" else (raw_type if raw_type in ("movie", "book", "music") else media_type)
    rating = t.get("rating") or {}
    subtitle = str(t.get("card_subtitle") or "")
    creator = subtitle.split(" / ")[0] if " / " in subtitle else ""
    genres: list[str] = []
    if " / " in subtitle:
        parts = subtitle.split(" / ")
        if len(parts) >= 3:
            genres = parts[2].split()
    return {
        "media_type": actual,
        "title": str(t.get("title") or "").strip(),
        "original_title": "",
        "year": int(t["year"]) if str(t.get("year") or "").isdigit() else None,
        "creator": creator,
        "creators": [creator] if creator else [],
        "genres": genres[:8],
        "countries": [x.strip() for x in subtitle.split(" / ")[0].split()] if " / " in subtitle else [],
        "languages": [],
        "tags": genres[:8],
        "summary": str(t.get("abstract") or "").strip(),
        "cover_url": str(t.get("cover_url") or "").strip(),
        "douban_id": str(t.get("id") or "").strip(),
        "douban_url": str(t.get("url") or "").strip(),
        "douban_rating": rating.get("value"),
        "douban_votes": rating.get("count"),
        "runtime_minutes": None,
        "episodes_count": None,
        "seasons_count": None,
        "metadata": {},
        "type_label": TYPE_LABEL.get(actual, actual),
    }


def _search_html(q: str, media_type: str, limit: int) -> list[dict[str, Any]]:
    """Fallback used when the JSON search asks for a login; same public results."""
    lookup_type = "movie" if media_type == "tv" else media_type
    host = SEARCH_HOST.get(lookup_type)
    if not host:
        return []
    _throttle(1.4)
    try:
        with client() as c:
            r = c.get(host, params={"search_text": q, "cat": SEARCH_CAT[lookup_type]})
            if r.status_code != 200:
                return []
            text = r.text
    except Exception:
        return []
    marker = "window.__DATA__"
    i = text.find(marker)
    if i < 0:
        return []
    j = text.find("=", i) + 1
    try:
        data, _ = json.JSONDecoder().raw_decode(text[j:].lstrip())
    except Exception:
        return []
    out: list[dict[str, Any]] = []
    for it in data.get("items", []):
        if not it.get("id"):
            continue
        abstract = str(it.get("abstract") or "")
        title_full = str(it.get("title") or "")
        title = title_full.split(" / ")[0].strip()
        parts = abstract.split(" / ")
        creator = parts[0] if parts else ""
        year = None
        for p in parts:
            m = re.search(r"(19|20)\d{2}", p)
            if m:
                year = int(m.group(0))
                break
        out.append({
            "media_type": "tv" if media_type == "tv" else lookup_type,
            "title": title,
            "original_title": "",
            "year": year,
            "creator": creator,
            "creators": [creator] if creator else [],
            "genres": [p for p in parts[3:] if p and not p.isdigit()][:6],
            "countries": [],
            "languages": [],
            "tags": [],
            "summary": "",
            "cover_url": it.get("cover_url") or "",
            "douban_id": str(it.get("id")),
            "douban_url": it.get("url") or "",
            "douban_rating": (it.get("rating") or {}).get("value"),
            "douban_votes": (it.get("rating") or {}).get("count"),
            "runtime_minutes": None,
            "episodes_count": None,
            "seasons_count": None,
            "metadata": {},
            "type_label": TYPE_LABEL.get(lookup_type, lookup_type),
        })
    return out[:limit]


def interests(
    user_id: str, media_type: str, status: str, start: int = 0, count: int = 100,
    min_gap: float = 1.4, jitter: float = 1.6,
) -> tuple[int, list[dict[str, Any]]]:
    lookup_type = "movie" if media_type in ("movie", "tv") else media_type
    data = _get_json(
        f"{API}/user/{user_id}/interests",
        {"type": lookup_type, "status": status, "start": start, "count": count},
        min_gap=min_gap, jitter=jitter,
    )
    if not data:
        return 0, []
    total = int(data.get("total") or 0)
    result: list[dict[str, Any]] = []
    for item in data.get("interests") or []:
        subject_data = item.get("subject") or {}
        if not subject_data.get("id"):
            continue
        work = normalize_subject(subject_data, lookup_type)
        rating = (item.get("rating") or {}).get("value")
        entry_status = item.get("status") or status
        if entry_status == "do":
            entry_status = "doing"
        if entry_status in ("mark", "wish"):
            entry_status = "wish"
        if entry_status not in ("done", "wish", "doing", "dropped"):
            entry_status = "wish" if status in ("mark", "wish") else status
        if entry_status not in ("done", "wish", "doing", "dropped"):
            entry_status = "wish"
        created = item.get("create_time")
        work["entry"] = {
            "status": entry_status,
            "rating": float(rating) if rating else None,
            "review": str(item.get("comment") or "").strip(),
            "favorite": bool(float(rating or 0) >= 5),
            "progress": 0,
            "finished_at": created if entry_status == "done" else None,
            "started_at": created if entry_status == "doing" else None,
        }
        result.append(work)
    return total, result


def collection_items(collection: str, start: int = 0, count: int = 50) -> list[dict[str, Any]]:
    data = _get_json(
        f"{API}/subject_collection/{collection}/items", {"start": start, "count": count}
    )
    if not data:
        return []
    out = []
    fallback = "movie" if collection.startswith(("movie", "tv")) else (
        "book" if collection.startswith("book") else "music"
    )
    for item in data.get("subject_collection_items") or []:
        if not item.get("id"):
            continue
        media_type = "tv" if item.get("type") == "tv" else (
            item.get("type") if item.get("type") in ("movie", "book", "music") else fallback
        )
        out.append(normalize_subject(item, media_type))
    return out


def search_person(name: str) -> Optional[dict[str, Any]]:
    """Resolve a cast name to a Douban personage and their related works."""
    name = (name or "").strip()
    if not name:
        return None
    data = _get_json(f"{API}/search", {"q": name, "type": "celebrity", "count": 12})
    if not data:
        return None
    items = (data.get("subjects") or {}).get("items") or []
    person = None
    works: list[dict[str, Any]] = []
    for item in items:
        target = item.get("target") or {}
        subtype = target.get("subtype")
        if subtype == "person" and person is None and str(target.get("title") or "").strip() == name:
            person = target
            continue
        if target.get("target_type") in ("movie", "tv", "book") or target.get("type") in ("movie", "tv", "book"):
            try:
                w = _normalize_search_target(target, "movie")
                if w.get("media_type") in ("movie", "tv", "book"):
                    works.append(w)
            except Exception:
                pass
    if not person:
        return None
    extra = person.get("extra") or {}
    info = extra.get("info") or []
    imdb_id = ""
    for pair in info:
        if isinstance(pair, list) and len(pair) >= 2 and "IMDb" in str(pair[0]):
            imdb_id = str(pair[1]).strip()
    cover = (person.get("cover") or {}).get("large") or {}
    bio = str(extra.get("short_info") or "").strip()
    person_id = str(person.get("id") or "")
    if person_id:
        page_bio = personage_bio(person_id)
        if page_bio:
            bio = page_bio
        try:
            pdata = _get_json(f"{API}/personage/{person_id}")
            cid = str((pdata or {}).get("celebrity_id") or "")
            if cid:
                wd = _get_json(f"{API}/celebrity/{cid}/works", {"start": 0, "count": 20})
                works = []
                for item in (wd or {}).get("works", []):
                    work_data = item.get("work") or {}
                    if not work_data.get("id"):
                        continue
                    try:
                        works.append(normalize_subject(work_data, "movie"))
                    except Exception:
                        pass
        except Exception:
            pass
    return {
        "douban_id": person_id,
        "name": str(person.get("title") or name),
        "latin_name": str(person.get("latin_title") or ""),
        "imdb_id": imdb_id,
        "image_url": str(cover.get("url") or ""),
        "bio": bio,
        "works": works[:20],
        "url": str(person.get("url") or ""),
    }


def personage_bio(douban_id: str) -> str:
    _throttle(1.4)
    try:
        with client() as c:
            r = c.get(f"https://www.douban.com/personage/{douban_id}/")
            if r.status_code != 200:
                return ""
            m = re.search(r'<meta[^>]+property="og:description"[^>]+content="([^"]*)"', r.text)
            if m:
                return m.group(1).replace("&quot;", '"').replace("&amp;", "&").strip()
    except Exception:
        pass
    return ""


def person_thumbnail(name: str) -> Optional[dict[str, Any]]:
    """One lightweight search: id, photo, short info. No filmography call."""
    name = (name or "").strip()
    if not name:
        return None
    data = _get_json(f"{API}/search", {"q": name, "type": "celebrity", "count": 4})
    if not data:
        return None
    for item in (data.get("subjects") or {}).get("items", []):
        target = item.get("target") or {}
        if target.get("subtype") != "person":
            continue
        if str(target.get("title") or "").strip() != name:
            continue
        extra = target.get("extra") or {}
        info = extra.get("info") or []
        imdb_id = ""
        for pair in info:
            if isinstance(pair, list) and len(pair) >= 2 and "IMDb" in str(pair[0]):
                imdb_id = str(pair[1]).strip()
        cover = (target.get("cover") or {}).get("large") or {}
        return {
            "douban_id": str(target.get("id") or ""),
            "name": name,
            "image_url": str(cover.get("url") or ""),
            "bio": str(extra.get("short_info") or "").strip(),
            "imdb_id": imdb_id,
        }
    return None


def tv_episodes(douban_id: str) -> list[dict[str, Any]]:
    """Read the episode list for a Douban TV subject when available."""
    if not douban_id:
        return []
    data = _get_json(f"{API}/tv/{douban_id}/episodes", {"start": 0, "count": 100})
    if not data:
        return []
    raw = data.get("episodes") or data.get("items") or data.get("data") or []
    if not isinstance(raw, list):
        return []
    out: list[dict[str, Any]] = []
    for idx, item in enumerate(raw, 1):
        if not isinstance(item, dict):
            continue
        raw_ep = item.get("episode") or item.get("episode_number") or item.get("ep") or idx
        m = re.search(r"\d+", str(raw_ep))
        ep_no = int(m.group(0)) if m else idx
        season = item.get("season") or item.get("season_number") or 1
        try:
            season = int(season)
        except Exception:
            season = 1
        actors = item.get("actors") or item.get("cast") or []
        cast = []
        for a in actors:
            if isinstance(a, dict) and a.get("name"):
                cast.append(str(a["name"]))
            elif isinstance(a, str):
                cast.append(a)
        cover = item.get("cover_url") or item.get("cover") or ""
        if isinstance(cover, dict):
            cover = (cover.get("large") or {}).get("url") or cover.get("url") or ""
        out.append({
            "season": season,
            "episode": ep_no,
            "title": str(item.get("title") or item.get("name") or f"第{ep_no}集"),
            "summary": str(item.get("intro") or item.get("summary") or item.get("description") or ""),
            "air_date": str(item.get("airdate") or item.get("air_date") or item.get("pubdate") or ""),
            "cover_url": str(cover or ""),
            "cast": cast[:20],
            "douban_id": str(item.get("id") or ""),
        })
    return sorted(out, key=lambda x: (x["season"], x["episode"]))
