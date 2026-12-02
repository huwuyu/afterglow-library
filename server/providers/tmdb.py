"""TMDB is the primary metadata source; ratings stay independent."""
from __future__ import annotations

import re
from typing import Any, Optional

import httpx

from .. import tmdb_auth

API = "https://api.themoviedb.org/3"
IMAGE = "https://image.tmdb.org/t/p/w500"
IMAGE_LARGE = "https://image.tmdb.org/t/p/w780"


def configured() -> bool:
    return bool(any(tmdb_auth.credentials()))


def _get(path: str, params: Optional[dict[str, Any]] = None) -> Optional[dict[str, Any]]:
    key, token = tmdb_auth.credentials()
    if not key and not token:
        return None
    headers = {"Accept": "application/json", "User-Agent": "Afterglow/1.0"}
    query = dict(params or {})
    if token:
        headers["Authorization"] = f"Bearer {token}"
    else:
        query["api_key"] = key
    try:
        with httpx.Client(headers=headers, timeout=25, follow_redirects=True) as c:
            r = c.get(API + path, params=query)
            if r.status_code == 200:
                return r.json()
    except Exception:
        pass
    return None


def validate(value: str, kind: str = "api_key") -> dict[str, Any]:
    """Small authenticated probe used by the settings screen."""
    headers = {"Accept": "application/json", "User-Agent": "Afterglow/1.0"}
    params: dict[str, Any] = {"language": "zh-CN"}
    if kind == "read_token" or value.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {value}"
    else:
        params["api_key"] = value
    try:
        with httpx.Client(headers=headers, timeout=20, follow_redirects=True) as c:
            r = c.get(API + "/configuration", params=params)
            return {"ok": r.status_code == 200, "status": r.status_code}
    except Exception as exc:
        return {"ok": False, "status": 0, "message": str(exc)}


def _norm(value: str) -> str:
    return re.sub(r"[^0-9a-z\u4e00-\u9fff]+", "", (value or "").lower())


def _year(value: str) -> Optional[int]:
    m = re.search(r"(19|20)\d{2}", value or "")
    return int(m.group(0)) if m else None


def _title_queries(title: str, original_title: str = "") -> list[str]:
    queries: list[str] = []
    for base in (title, original_title):
        base = (base or "").strip()
        if not base:
            continue
        candidates = [base]
        for pattern in (r"\s*第[一二三四五六七八九十0-9]+季$", r"\s*Season\s*\d+$",
                        r"\s*第[一二三四五六七八九十0-9]+部$", r"\s*第[一二三四五六七八九十0-9]+集$"):
            cleaned = re.sub(pattern, "", base, flags=re.IGNORECASE).strip()
            if cleaned and cleaned != base:
                candidates.append(cleaned)
        for q in candidates:
            if q not in queries:
                queries.append(q)
    return queries


def search(title: str, original_title: str = "", year: Optional[int] = None,
           media_type: str = "movie") -> Optional[dict[str, Any]]:
    kind = "tv" if media_type == "tv" else "movie"
    queries = _title_queries(title, original_title)
    best: Optional[tuple[int, dict[str, Any]]] = None
    for q in queries:
        data = _get(f"/search/{kind}", {"query": q, "language": "zh-CN", "include_adult": "false"})
        for item in (data or {}).get("results", []):
            label = item.get("title") or item.get("name") or ""
            original = item.get("original_title") or item.get("original_name") or ""
            item_year = _year(item.get("release_date") or item.get("first_air_date") or "")
            score = 0
            for candidate in (title, original_title):
                if candidate and _norm(candidate) in (_norm(label), _norm(original)):
                    score = max(score, 10)
                elif candidate and len(_norm(candidate)) >= 4 and (
                    _norm(candidate) in _norm(label) or _norm(label) in _norm(candidate)
                ):
                    score = max(score, 5)
            if not score and year and item_year == year:
                score = 1
            if not score:
                continue
            if year and item_year:
                score += 4 if year == item_year else -3 if abs(year - item_year) > 1 else 1
            score += min(3, int((item.get("popularity") or 0) / 100))
            if best is None or score > best[0]:
                best = (score, item)
    return best[1] if best else None


def _names(items: Any) -> list[str]:
    out = []
    for item in items or []:
        name = item.get("name") if isinstance(item, dict) else item
        if name:
            out.append(str(name))
    return out


def details(tmdb_id: int, media_type: str, lang: str = "zh-CN") -> Optional[dict[str, Any]]:
    kind = "tv" if media_type == "tv" else "movie"
    return _get(f"/{kind}/{tmdb_id}", {
        "language": lang,
        "append_to_response": "credits,alternative_titles,external_ids",
    })


def season_details(tmdb_id: int, season_number: int, lang: str = "zh-CN") -> Optional[dict[str, Any]]:
    return _get(f"/tv/{int(tmdb_id)}/season/{int(season_number)}", {"language": lang})


def find_by_imdb(imdb_id: str, media_type: str = "movie") -> Optional[dict[str, Any]]:
    if not imdb_id:
        return None
    kind = "tv" if media_type == "tv" else "movie"
    data = _get(f"/find/{imdb_id}", {"external_source": "imdb_id", "language": "zh-CN"})
    results = (data or {}).get(f"{kind}_results") or []
    return results[0] if results else None


def full(title: str, original_title: str = "", year: Optional[int] = None,
         media_type: str = "movie", imdb_id: str = "") -> Optional[dict[str, Any]]:
    if media_type not in ("movie", "tv"):
        return None
    found = search(title, original_title, year, media_type)
    if not found and imdb_id:
        found = find_by_imdb(imdb_id, media_type)
    if not found:
        return None
    zh = details(int(found["id"]), media_type, "zh-CN") or found
    return _pack(zh, media_type, title, original_title, year)


def by_id(tmdb_id: Any, media_type: str = "movie", lang: str = "zh-CN") -> Optional[dict[str, Any]]:
    """Load a TMDB id directly. Used when the work already has a verified id,
    so we never have to search by title (which can match the wrong show)."""
    if not tmdb_id or media_type not in ("movie", "tv"):
        return None
    zh = details(int(tmdb_id), media_type, lang)
    return _pack(zh, media_type) if zh else None


def _pack(zh: dict[str, Any], media_type: str, title: str = "",
          original_title: str = "", year: Optional[int] = None) -> dict[str, Any]:
    en = zh
    tmdb_id = zh.get("id") or 0
    cast = (zh.get("credits") or {}).get("cast") or []
    crew = (zh.get("credits") or {}).get("crew") or []
    directors = [c.get("name") for c in crew if c.get("job") == "Director" and c.get("name")]
    writers = [c.get("name") for c in crew if c.get("job") in ("Writer", "Screenplay") and c.get("name")]
    countries = [c.get("name") for c in (zh.get("production_countries") or []) if c.get("name")]
    languages = [c.get("name") for c in (zh.get("spoken_languages") or []) if c.get("name")]
    alt = zh.get("alternative_titles") or {}
    akas = [x.get("title") for x in (alt.get("titles") or alt.get("results") or []) if x.get("title")]
    date = zh.get("release_date") or zh.get("first_air_date") or en.get("release_date") or en.get("first_air_date") or ""
    poster = zh.get("poster_path") or en.get("poster_path") or ""
    actors = [c.get("name") for c in cast if c.get("name")]
    actor_images = {
        c.get("name"): (IMAGE + c["profile_path"]) for c in cast
        if c.get("name") and c.get("profile_path")
    }
    characters = {
        c.get("name"): c.get("character") for c in cast
        if c.get("name") and c.get("character")
    }
    meta = {
        "tmdb_id": tmdb_id,
        "directors": directors,
        "writers": writers,
        "actors": actors,
        "actors_zh": [n for n in actors if re.search(r"[\u4e00-\u9fff]", n)] or actors,
        "actor_images": actor_images,
        "characters": characters,
        "release_dates": [date] if date else [],
        "aka": akas,
        "tmdb_url": f"https://www.themoviedb.org/{'tv' if media_type == 'tv' else 'movie'}/{tmdb_id}",
    }
    return {
        "media_type": "tv" if media_type == "tv" else "movie",
        "tmdb_id": tmdb_id,
        "title": zh.get("title") or zh.get("name") or title,
        "title_zh": zh.get("title") or zh.get("name") or title,
        "title_en": "",
        "original_title": zh.get("original_title") or zh.get("original_name") or original_title,
        "year": _year(date) or year,
        "creator": " / ".join(directors[:2]),
        "creators": directors,
        "genres": _names(zh.get("genres") or en.get("genres")),
        "countries": countries,
        "languages": [x for x in languages if x],
        "tags": [],
        "summary": zh.get("overview") or "",
        "summary_zh": zh.get("overview") or "",
        "summary_en": "",
        "cover_url": IMAGE + poster if poster else "",
        "tmdb_rating": zh.get("vote_average"),
        "tmdb_votes": zh.get("vote_count"),
        "tmdb_url": meta["tmdb_url"],
        "runtime_minutes": zh.get("runtime") or ((zh.get("episode_run_time") or [None])[0]),
        "episodes_count": zh.get("number_of_episodes"),
        "seasons_count": zh.get("number_of_seasons"),
        "imdb_id": ((zh.get("external_ids") or {}).get("imdb_id") or ""),
        "metadata": meta,
        "summary_source": "tmdb" if (zh.get("overview") or en.get("overview")) else "",
        "type_label": "剧集" if media_type == "tv" else "电影",
        "tmdb_source": "api",
    }


def posters(tmdb_id: int, media_type: str = "movie") -> dict[str, str]:
    kind = "tv" if media_type == "tv" else "movie"
    data = _get(f"/{kind}/{tmdb_id}/images", {"include_image_language": "zh,en,null"})
    out: dict[str, str] = {}
    for item in (data or {}).get("posters", []):
        if not item.get("file_path"):
            continue
        lang = item.get("iso_639_1") or "neutral"
        if lang == "en":
            continue
        url = IMAGE_LARGE + item["file_path"]
        if lang not in out or (item.get("vote_average") or 0) > (item.get("_score") or 0):
            out[lang] = url
            item["_score"] = item.get("vote_average") or 0
    return out


def find_person(name: str) -> Optional[dict[str, Any]]:
    data = _get("/search/person", {"query": name, "language": "zh-CN", "include_adult": "false"})
    target = _norm(name)
    for item in (data or {}).get("results", []):
        if _norm(item.get("name") or "") == target:
            return item
    return None


def person(tmdb_id: int, lang: str = "zh-CN") -> Optional[dict[str, Any]]:
    data = _get(f"/person/{tmdb_id}", {"language": lang, "append_to_response": "combined_credits,external_ids"})
    if not data:
        return None
    works = []
    for item in ((data.get("combined_credits") or {}).get("cast") or [])[:20]:
        works.append({
            "media_type": "tv" if item.get("media_type") == "tv" else "movie",
            "title": item.get("title") or item.get("name") or "",
            "year": _year(item.get("release_date") or item.get("first_air_date") or ""),
            "cover_url": IMAGE + item["poster_path"] if item.get("poster_path") else "",
            "imdb_id": None,
            "douban_id": None,
            "douban_rating": None,
            "imdb_rating": None,
            "tmdb_id": item.get("id"),
            "summary": item.get("overview") or "",
        })
    return {
        "tmdb_id": data.get("id"),
        "name": data.get("name") or "",
        "bio": data.get("biography") or "",
        "image_url": IMAGE + data["profile_path"] if data.get("profile_path") else "",
        "works": works,
    }
