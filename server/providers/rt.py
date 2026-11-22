"""Small Rotten Tomatoes reader for Tomatometer data."""
from __future__ import annotations

import re
from typing import Any, Optional
from urllib.parse import quote

import httpx

UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
)


def _slug(title: str) -> str:
    value = (title or "").lower().replace("&", " and ")
    value = re.sub(r"[^a-z0-9]+", "_", value).strip("_")
    return value


def _fetch(path: str) -> Optional[str]:
    try:
        with httpx.Client(headers={"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"}, timeout=20, follow_redirects=True) as c:
            r = c.get("https://www.rottentomatoes.com" + path)
            if r.status_code == 200 and len(r.text) > 20000:
                return r.text
    except Exception:
        pass
    return None


def find(title: str, original_title: str = "", year: Optional[int] = None,
         media_type: str = "movie") -> Optional[dict[str, Any]]:
    names = [n for n in (original_title, title) if n]
    for name in names:
        base = _slug(name)
        if not base:
            continue
        candidates = [base]
        if year:
            candidates.append(f"{base}_{year}")
        for slug in candidates:
            path = f"/{'tv' if media_type == 'tv' else 'm'}/{slug}"
            html = _fetch(path)
            if not html:
                continue
            title_match = re.search(r"<title>(.*?)</title>", html, re.S)
            page_title = re.sub(r"\s+", " ", title_match.group(1) if title_match else "").strip()
            # Confirm this is the work and not a random RT landing page.
            needle = re.sub(r"[^a-z0-9]+", " ", name.lower()).strip()
            hay = re.sub(r"[^a-z0-9]+", " ", page_title.lower())
            if needle and needle not in hay:
                continue
            m = re.search(r'"ratingValue"\s*:\s*"(\d+)"', html)
            if not m:
                continue
            count = re.search(r'"ratingCount"\s*:\s*(\d+)', html)
            return {
                "rt_rating": float(m.group(1)),
                "rt_votes": int(count.group(1)) if count else None,
                "rt_url": "https://www.rottentomatoes.com" + path,
                "rt_title": page_title.replace(" | Rotten Tomatoes", ""),
            }
    return None
