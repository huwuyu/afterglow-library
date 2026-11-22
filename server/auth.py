"""Local-only Douban credential store.

Douban has no public personal access token for third-party apps. The practical
token is the browser cookie of a logged-in session. We never ask for a password:
the cookie is kept in a 0600 file outside the repository, is sent only to
douban.com, and can be revoked from the app at any time.
"""
from __future__ import annotations

import json
import os
import re
import stat
from pathlib import Path
from typing import Any, Optional

import httpx

from .db import APP_ROOT

SECRET_DIR = APP_ROOT / ".secrets"
SECRET_PATH = Path(os.environ.get("AFTERGLOW_SECRETS", SECRET_DIR / "douban.json"))
UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Firefox/145.0"
)


def _ensure_dir() -> None:
    SECRET_DIR.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(SECRET_DIR, 0o700)
    except OSError:
        pass


def load() -> dict[str, Any]:
    if not SECRET_PATH.exists():
        return {}
    try:
        data = json.loads(SECRET_PATH.read_text("utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save(cookie: str, user_id: str = "", user_name: str = "") -> None:
    _ensure_dir()
    data = {
        "cookie": normalize_cookie(cookie),
        "user_id": user_id,
        "user_name": user_name,
    }
    SECRET_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), "utf-8")
    try:
        os.chmod(SECRET_PATH, stat.S_IRUSR | stat.S_IWUSR)
    except OSError:
        pass


def clear() -> None:
    if SECRET_PATH.exists():
        SECRET_PATH.unlink()


def cookie() -> str:
    return str(load().get("cookie") or "")


def normalize_cookie(raw: str) -> str:
    """Accept a Cookie header, a `name=value` list, or `name:value` tokens."""
    text = (raw or "").strip()
    if not text:
        return ""
    # Accept a full "Cookie: ..." request header (and pasted headers around it).
    m = re.search(r"(?i)cookie\s*:\s*([^\n\r]+)", text)
    if m:
        text = m.group(1).strip()
    text = text.replace("\n", ";").replace("\r", ";")
    if ";" not in text and "=" not in text and ":" in text:
        name, value = text.split(":", 1)
        return f"{name.strip()}={value.strip()}"
    parts: list[str] = []
    for chunk in text.split(";"):
        chunk = chunk.strip()
        if not chunk:
            continue
        if "=" not in chunk and ":" in chunk:
            name, value = chunk.split(":", 1)
            chunk = f"{name.strip()}={value.strip()}"
        parts.append(chunk)
    return "; ".join(dict.fromkeys(parts))


def cookie_names(raw: str) -> list[str]:
    out = []
    for part in normalize_cookie(raw).split(";"):
        if "=" in part:
            out.append(part.split("=", 1)[0].strip())
    return out


def headers() -> dict[str, str]:
    value = cookie()
    base = {
        "User-Agent": UA,
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.7",
    }
    if value:
        base["Cookie"] = value
    return base


def validate(raw_cookie: str) -> dict[str, Any]:
    """Check the cookie against the signed-in Douban profile.

    Douban's `/mine/` route often redirects through `sec.douban.com` even for a
    valid session; the public profile URL is the reliable check. We parse the
    numeric uid from `dbcl2` and request that profile directly.
    """
    normalized = normalize_cookie(raw_cookie)
    if not normalized:
        return {"ok": False, "message": "请粘贴豆瓣 Cookie 或 token"}
    headers = {
        "User-Agent": UA,
        "Cookie": normalized,
        "Referer": "https://www.douban.com/",
        "Accept": "text/html,application/xhtml+xml",
    }
    uid_m = re.search(r'dbcl2="?(\d+):', normalized)
    uid = uid_m.group(1) if uid_m else ""
    urls = []
    if uid:
        urls.append(f"https://www.douban.com/people/{uid}/")
    urls.append("https://www.douban.com/mine/")
    text = ""
    final = ""
    status = 0
    try:
        with httpx.Client(headers=headers, timeout=20, follow_redirects=True) as c:
            for url in urls:
                r = c.get(url)
                text = r.text or ""
                final = str(r.url)
                status = r.status_code
                if r.status_code == 200 and "sec.douban.com" not in final:
                    break
    except Exception as exc:
        return {"ok": False, "message": f"无法连接豆瓣：{exc}"}
    if "accounts.douban.com" in final or "sec.douban.com" in final or (
        "登录" in text[:5000] and "我的豆瓣" not in text
    ):
        return {"ok": False, "message": "Cookie 已失效，或没有登录态；请重新从浏览器复制"}
    m = re.search(r"douban\.com/people/([^/?#]+)/?", final)
    user_id = m.group(1) if m else uid
    name = ""
    for pattern in (
        r'<title>\s*([^<|]+?)\s*</title>',
        r'<h1[^>]*>\s*([^<]+?)\s*</h1>',
        r'class="user-name">\s*([^<]+?)\s*<',
    ):
        mm = re.search(pattern, text, re.S)
        if mm:
            candidate = re.sub(r"\s+", " ", mm.group(1)).strip()
            if candidate and "豆瓣" not in candidate and candidate.lower() not in ("登录",):
                name = candidate
                break
    names = cookie_names(normalized)
    if not user_id and "dbcl2" not in names and "ck" not in names:
        return {"ok": False, "message": "未发现有效的登录 Cookie（需要 dbcl2 或 ck）"}
    if status != 200 or (user_id and user_id not in text and "我的豆瓣" not in text):
        return {"ok": False, "message": "Cookie 已失效，或没有登录态；请重新从浏览器复制"}
    return {
        "ok": True,
        "user_id": user_id,
        "user_name": name or (f"豆瓣用户 {user_id}" if user_id else "已登录"),
        "message": "豆瓣凭证有效",
    }


def status() -> dict[str, Any]:
    data = load()
    value = str(data.get("cookie") or "")
    logged_in = bool(value)
    return {
        "logged_in": logged_in,
        "user_id": data.get("user_id", ""),
        "user_name": data.get("user_name", ""),
        "cookie_names": cookie_names(value),
        "masked": (value[:18] + "…" + value[-8:]) if len(value) > 30 else ("已保存" if value else ""),
        "storage": "本地 .secrets/douban.json（权限 600）",
    }
