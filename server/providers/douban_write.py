"""Authenticated Douban write wrapper.

This is the only module that writes to Douban. Routes and UI call this wrapper;
they never speak to douban.com directly.
"""
from __future__ import annotations

import json
import re
from typing import Any, Optional

import httpx

from ..auth import cookie as auth_cookie
from .douban import UA

DOMAIN = {"movie": "movie.douban.com", "tv": "movie.douban.com",
          "book": "book.douban.com", "music": "music.douban.com"}
INTEREST = {"done": "collect", "wish": "wish", "doing": "do"}


def to_stars(rating: Optional[float]) -> Optional[int]:
    """Map a 10-point local rating (0.5 step) to Douban's 1-5 stars."""
    if rating is None or float(rating) <= 0:
        return None
    return max(1, min(5, int((float(rating) + 1.0) // 2)))


def _ck() -> str:
    raw = auth_cookie()
    for part in raw.split(";"):
        part = part.strip()
        if part.startswith("ck="):
            return part[3:].strip().strip('"')
    return ""


def _headers(media_type: str, douban_id: str) -> dict[str, str]:
    domain = DOMAIN.get(media_type, "movie.douban.com")
    return {
        "User-Agent": UA,
        "Cookie": auth_cookie(),
        "Referer": f"https://{domain}/subject/{douban_id}/",
        "Origin": f"https://{domain}",
        "X-Requested-With": "XMLHttpRequest",
        "Accept": "application/json, text/plain, */*",
    }


def set_interest(media_type: str, douban_id: str, status: str, rating: Optional[float],
                 review: str) -> dict[str, Any]:
    """Create/update a Douban interest, including rating and short comment."""
    if not douban_id:
        return {"ok": False, "message": "缺少豆瓣 ID，无法同步"}
    if status == "dropped":
        return {"ok": False, "message": "豆瓣没有「搁置」状态，未同步"}
    interest = INTEREST.get(status)
    if not interest:
        return {"ok": False, "message": f"未知状态：{status}"}
    ck = _ck()
    if not ck:
        return {"ok": False, "message": "Cookie 中没有 ck，无法写入豆瓣；请重新复制登录 Cookie"}
    comment = (review or "").strip()
    warning = ""
    if len(comment) > 350:
        comment = comment[:350]
        warning = "豆瓣短评最多 350 字，已同步前 350 字；完整长文仍保存在本地。"
    data: dict[str, str] = {"interest": interest, "ck": ck}
    stars = to_stars(rating)
    if stars:
        data["rating"] = str(stars)
    if comment:
        data["comment"] = comment
    domain = DOMAIN.get(media_type, "movie.douban.com")
    url = f"https://{domain}/j/subject/{douban_id}/interest"
    try:
        with httpx.Client(headers=_headers(media_type, douban_id), timeout=25, follow_redirects=False) as c:
            r = c.post(url, data=data)
    except Exception as exc:
        return {"ok": False, "message": f"豆瓣写入失败：{exc}"}
    if r.status_code != 200:
        return {"ok": False, "message": f"豆瓣写入失败 HTTP {r.status_code}"}
    try:
        payload = r.json()
    except Exception:
        payload = {}
    if payload.get("r") != 0:
        return {"ok": False, "message": "豆瓣拒绝写入（可能登录态已过期或频率过高）"}
    return {"ok": True, "message": "已同步到豆瓣", "warning": warning, "comment": comment}


def read_interest(media_type: str, douban_id: str) -> Optional[dict[str, Any]]:
    """Read the authenticated interest form without changing it."""
    domain = DOMAIN.get(media_type, "movie.douban.com")
    url = f"https://{domain}/j/subject/{douban_id}/interest"
    try:
        with httpx.Client(headers=_headers(media_type, douban_id), timeout=20, follow_redirects=True) as c:
            r = c.get(url)
        if r.status_code != 200:
            return None
        try:
            html = r.json().get("html") or ""
        except Exception:
            html = r.text
        if not html:
            return None
        checked_value = ""
        for tag in re.findall(r"<input[^>]*>", html):
            if 'name="interest"' in tag and "checked" in tag:
                value = re.search(r'value="(wish|collect|do)"', tag)
                if value:
                    checked_value = value.group(1)
                    break
        rating = re.search(r'id="n_rating"[^>]*value="(\d+)"', html)
        comment = re.search(r'<textarea[^>]*name="comment"[^>]*>(.*?)</textarea>', html, re.S)
        status = {"collect": "done", "wish": "wish", "do": "doing"}.get(checked_value, "")
        return {
            "status": status,
            "rating": float(rating.group(1)) if rating else None,
            "review": (comment.group(1) if comment else "").strip(),
        }
    except Exception:
        return None
