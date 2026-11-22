from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Optional
from urllib.parse import quote

import httpx

from ..db import APP_ROOT

UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Firefox/145.0"
)
GRAPHQL = "https://api.graphql.imdb.com/"
SUGGEST = "https://v2.sg.media-imdb.com/suggestion/x/{query}.json"
HEADERS = {
    "content-type": "application/json",
    "x-imdb-client-name": "imdb-web-next",
    "x-imdb-user-country": "US",
    "x-imdb-user-language": "en-US",
    "User-Agent": UA,
    "Accept-Language": "en-US,en;q=0.9",
}

QUERY = """
query Title($id: ID!) {
  title(id: $id) {
    id
    titleText { text }
    originalTitleText { text }
    releaseYear { year }
    titleType { id text }
    ratingsSummary { aggregateRating voteCount }
    plot { plotText { plainText } }
    genres { genres { text } }
    runtime { seconds }
    primaryImage { url }
    episodes { episodes { total } }
    series { series { id titleText { text } } episodeNumber { seasonNumber episodeNumber } }
  }
}
"""


def _client() -> httpx.Client:
    return httpx.Client(headers={"User-Agent": UA}, timeout=25, follow_redirects=True)


def search_suggestions(query: str) -> list[dict[str, Any]]:
    q = (query or "").strip()
    if not q:
        return []
    try:
        with _client() as c:
            r = c.get(SUGGEST.format(query=quote(q)))
            if r.status_code != 200:
                return []
            return r.json().get("d", []) or []
    except Exception:
        return []


def _norm_name(value: str) -> str:
    value = re.sub(r"\s*第[一二三四五六七八九十百\d]+季.*$", "", value or "")
    return re.sub(r"[^0-9a-z\u4e00-\u9fff]+", "", value.lower())


def find_id(title: str, original_title: str = "", year: Optional[int] = None,
            media_type: str = "movie") -> Optional[str]:
    """Match an IMDb suggestion only when the name and year actually agree.

    Douban's Chinese title for a TV season rarely appears in IMDb's suggestion
    payload. Returning a weak guess is worse than no match: it would attach the
    wrong poster/rating to a real work, so require a name match here and let the
    detail page's explicit `补全 IMDb` button handle edge cases.
    """
    candidates: list[dict[str, Any]] = []
    queries = []
    for q in (original_title, title):
        if q and q not in queries:
            queries.append(q)
        base = re.sub(r"\s*第[一二三四五六七八九十百\d]+季.*$", "", q or "").strip()
        if base and base not in queries:
            queries.append(base)
    for q in queries:
        for item in search_suggestions(q):
            if str(item.get("id", "")).startswith("tt") and item not in candidates:
                candidates.append(item)
    wanted = ("tvSeries", "tvMiniSeries", "tvMovie") if media_type == "tv" else ("movie", "tvMovie", "short")
    scored: list[tuple[int, str]] = []
    for item in candidates:
        qid = str(item.get("qid") or "")
        iid = str(item.get("id") or "")
        iy = item.get("y")
        label = _norm_name(str(item.get("l") or ""))
        name_match = False
        for qq in queries:
            nq = _norm_name(qq)
            if nq and nq == label:
                name_match = True
                break
            if nq and len(nq) >= 4 and (nq in label or label in nq):
                name_match = True
                break
        if not name_match:
            continue
        score = 6
        if qid in wanted or (media_type == "tv" and qid.startswith("tv")):
            score += 4
        elif qid == "movie":
            score += 1
        if year and iy:
            if int(iy) == int(year):
                score += 5
            elif abs(int(iy) - int(year)) <= 1:
                score += 2
            else:
                score -= 2
        scored.append((score, iid))
    if not scored:
        return None
    scored.sort(key=lambda x: x[0], reverse=True)
    best_score, best_id = scored[0]
    return best_id if best_score >= 8 else None


def by_id(imdb_id: str) -> Optional[dict[str, Any]]:
    if not imdb_id.startswith("tt"):
        return None
    try:
        with _client() as c:
            r = c.post(GRAPHQL, headers=HEADERS, json={"query": QUERY, "variables": {"id": imdb_id}})
            if r.status_code == 200:
                data = (r.json().get("data") or {}).get("title")
                if data:
                    return _normalize_graphql(data)
    except Exception:
        pass
    return headless_title(imdb_id)


def _normalize_graphql(t: dict[str, Any]) -> dict[str, Any]:
    runtime = t.get("runtime") or {}
    seconds = runtime.get("seconds")
    episodes = ((t.get("episodes") or {}).get("episodes") or {}).get("total")
    return {
        "imdb_id": t.get("id"),
        "imdb_title": ((t.get("titleText") or {}).get("text") or ""),
        "imdb_original_title": ((t.get("originalTitleText") or {}).get("text") or ""),
        "imdb_year": ((t.get("releaseYear") or {}).get("year")),
        "imdb_type": (t.get("titleType") or {}).get("id"),
        "imdb_rating": (t.get("ratingsSummary") or {}).get("aggregateRating"),
        "imdb_votes": (t.get("ratingsSummary") or {}).get("voteCount"),
        "imdb_plot": (((t.get("plot") or {}).get("plotText") or {}).get("plainText") or ""),
        "imdb_genres": [g.get("text") for g in ((t.get("genres") or {}).get("genres") or []) if g.get("text")],
        "imdb_runtime_minutes": round(seconds / 60) if seconds else None,
        "imdb_cover": (t.get("primaryImage") or {}).get("url"),
        "imdb_episodes": episodes,
        "imdb_parent_series": (((t.get("series") or {}).get("series") or {}).get("titleText") or {}).get("text"),
        "imdb_source": "graphql",
    }


def _find_binary() -> Optional[str]:
    env = os.environ.get("LIGHTPANDA_BIN", "").strip()
    if env and Path(env).exists():
        return env
    for candidate in (
        APP_ROOT / ".tools" / "lightpanda",
        APP_ROOT.parent / ".tools" / "lightpanda",
        Path.home() / ".local" / "bin" / "lightpanda",
    ):
        if candidate.exists() and os.access(str(candidate), os.X_OK):
            return str(candidate)
    found = shutil.which("lightpanda")
    return found


def headless_available() -> bool:
    return bool(_find_binary())


def headless_title(imdb_id: str) -> Optional[dict[str, Any]]:
    """Fallback for pages whose GraphQL response is blocked.

    Uses Lightpanda, a non-Chromium headless browser, and reads the page's
    JSON-LD. No screenshots, no LLM, one process per cold lookup.
    """
    if os.environ.get("IMDB_HEADLESS", "1") == "0":
        return None
    binary = _find_binary()
    if not binary:
        return None
    home = APP_ROOT / ".tools" / "home"
    cache = APP_ROOT / ".tools" / "cache"
    home.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ)
    env["HOME"] = str(home)
    env["XDG_CACHE_HOME"] = str(cache)
    url = f"https://www.imdb.com/title/{imdb_id}/"
    cmd = [
        binary, "fetch", "--dump", "html", "--wait-until", "networkidle",
        "--wait-ms", "20000", "--dump-max-bytes", "500000", url,
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90, env=env)
    except Exception:
        return None
    if proc.returncode != 0 or not proc.stdout:
        return None
    return parse_jsonld(proc.stdout)


def parse_jsonld(html: str) -> Optional[dict[str, Any]]:
    for match in re.finditer(r'<script[^>]+type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S):
        try:
            data = json.loads(match.group(1))
        except Exception:
            continue
        if not isinstance(data, dict):
            continue
        if data.get("@type") not in ("Movie", "TVSeries", "TVEpisode", "VideoObject"):
            continue
        rating = data.get("aggregateRating") or {}
        duration = str(data.get("duration") or "")
        minutes = None
        m = re.search(r"PT(?:(\d+)H)?(?:(\d+)M)?", duration)
        if m:
            minutes = int(m.group(1) or 0) * 60 + int(m.group(2) or 0)
        cover = data.get("image")
        if isinstance(cover, list):
            cover = cover[0] if cover else None
        return {
            "imdb_id": (data.get("url") or "").rstrip("/").split("/")[-1],
            "imdb_title": data.get("name") or "",
            "imdb_original_title": data.get("alternateName") or "",
            "imdb_year": (data.get("datePublished") or "")[:4] or None,
            "imdb_type": "tvSeries" if data.get("@type") == "TVSeries" else "movie",
            "imdb_rating": rating.get("ratingValue"),
            "imdb_votes": rating.get("ratingCount"),
            "imdb_plot": data.get("description") or "",
            "imdb_genres": data.get("genre") if isinstance(data.get("genre"), list) else ([data["genre"]] if data.get("genre") else []),
            "imdb_runtime_minutes": minutes,
            "imdb_cover": cover,
            "imdb_episodes": None,
            "imdb_parent_series": None,
            "imdb_source": "lightpanda",
        }
    return None


def enrich(work: dict[str, Any], allow_headless: bool = True) -> Optional[dict[str, Any]]:
    imdb_id = work.get("imdb_id") or ""
    if not imdb_id:
        imdb_id = find_id(
            work.get("title", ""), work.get("original_title", ""),
            work.get("year"), work.get("media_type", "movie"),
        )
    if not imdb_id:
        return None
    data = by_id(imdb_id)
    if not data and allow_headless:
        data = headless_title(imdb_id)
    if not data:
        return None
    data["imdb_id"] = data.get("imdb_id") or imdb_id
    return data


CREDITS_QUERY = """
query Credits($id: ID!) {
  title(id: $id) {
    id
    credits(first: 100) {
      edges {
        node {
          name { id nameText { text } primaryImage { url } }
          ... on Cast { characters { name } }
          ... on Crew { category { id text } }
        }
      }
    }
    countriesOfOrigin { countries { text } }
    spokenLanguages { spokenLanguages { text } }
    releaseDate { day month year }
    akas(first: 12) { edges { node { text } } }
  }
}
"""

PERSON_QUERY = """
query Person($id: ID!) {
  name(id: $id) {
    id
    nameText { text }
    bio { text { plainText } }
    primaryImage { url }
    knownFor(first: 12) {
      edges {
        node {
          title {
            id
            titleText { text }
            releaseYear { year }
            titleType { id }
            primaryImage { url }
            ratingsSummary { aggregateRating voteCount }
          }
        }
      }
    }
  }
}
"""


def _graphql(query: str, variables: dict[str, Any]) -> Optional[dict[str, Any]]:
    try:
        with _client() as c:
            r = c.post(GRAPHQL, headers=HEADERS, json={"query": query, "variables": variables})
            if r.status_code == 200:
                return r.json().get("data") or {}
    except Exception:
        pass
    return None


def credits(imdb_id: str) -> Optional[dict[str, Any]]:
    data = _graphql(CREDITS_QUERY, {"id": imdb_id}) or {}
    title = data.get("title") or {}
    if not title:
        return None
    cast, directors, writers = [], [], []
    for edge in ((title.get("credits") or {}).get("edges") or []):
        node = edge.get("node") or {}
        name = node.get("name") or {}
        label = ((name.get("nameText") or {}).get("text") or "").strip()
        if not label:
            continue
        image = ((name.get("primaryImage") or {}).get("url") or "")
        category = ((node.get("category") or {}).get("id") or "")
        if category in ("director", "writer"):
            (directors if category == "director" else writers).append(label)
            continue
        if category:
            continue
        chars = [c.get("name") for c in (node.get("characters") or []) if c.get("name")]
        cast.append({"name": label, "imdb_id": name.get("id") or "", "image_url": image, "characters": chars})
    release = title.get("releaseDate") or {}
    release_date = ""
    if release.get("year"):
        release_date = "-".join(str(x).zfill(2) for x in (release.get("year"), release.get("month") or 1, release.get("day") or 1))
    return {
        "cast": cast[:24],
        "directors": list(dict.fromkeys(directors)),
        "writers": list(dict.fromkeys(writers)),
        "countries": [x.get("text") for x in ((title.get("countriesOfOrigin") or {}).get("countries") or []) if x.get("text")],
        "languages": [x.get("text") for x in ((title.get("spokenLanguages") or {}).get("spokenLanguages") or []) if x.get("text")],
        "release_dates": [release_date] if release_date else [],
        "aka": [((e.get("node") or {}).get("text") or "") for e in ((title.get("akas") or {}).get("edges") or [])],
    }


def find_person(name: str) -> Optional[dict[str, Any]]:
    target = _norm_name(name)
    if not target:
        return None
    for item in search_suggestions(name):
        if str(item.get("id", "")).startswith("nm") and _norm_name(str(item.get("l") or "")) == target:
            return {"imdb_id": item["id"], "name": item.get("l") or name}
    return None


def person(imdb_id: str) -> Optional[dict[str, Any]]:
    data = _graphql(PERSON_QUERY, {"id": imdb_id}) or {}
    name = data.get("name") or {}
    if not name:
        return None
    works = []
    for edge in ((name.get("knownFor") or {}).get("edges") or []):
        title = (edge.get("node") or {}).get("title") or {}
        if not title.get("id"):
            continue
        kind = ((title.get("titleType") or {}).get("id") or "movie")
        works.append({
            "media_type": "tv" if kind.startswith("tv") else "movie",
            "title": ((title.get("titleText") or {}).get("text") or ""),
            "year": (title.get("releaseYear") or {}).get("year"),
            "cover_url": (title.get("primaryImage") or {}).get("url") or "",
            "imdb_id": title.get("id"),
            "douban_id": None,
            "douban_rating": None,
            "imdb_rating": (title.get("ratingsSummary") or {}).get("aggregateRating"),
            "summary": "",
        })
    return {
        "imdb_id": name.get("id") or imdb_id,
        "name": ((name.get("nameText") or {}).get("text") or ""),
        "bio": (((name.get("bio") or {}).get("text") or {}).get("plainText") or ""),
        "image_url": (name.get("primaryImage") or {}).get("url") or "",
        "works": works,
    }
