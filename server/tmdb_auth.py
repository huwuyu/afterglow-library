"""Local TMDB credential store, kept out of the database and git."""
from __future__ import annotations

import json
import os
import stat
from pathlib import Path
from typing import Any

from . import config  # noqa: F401 - loads .env
from .db import APP_ROOT

SECRET_PATH = Path(os.environ.get("AFTERGLOW_TMDB_SECRETS", APP_ROOT / ".secrets" / "tmdb.json"))


def load() -> dict[str, str]:
    if not SECRET_PATH.exists():
        return {}
    try:
        data = json.loads(SECRET_PATH.read_text("utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save(api_key: str = "", read_token: str = "") -> None:
    SECRET_PATH.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(SECRET_PATH.parent, 0o700)
    except OSError:
        pass
    payload = {"api_key": api_key.strip(), "read_token": read_token.strip()}
    SECRET_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), "utf-8")
    try:
        os.chmod(SECRET_PATH, stat.S_IRUSR | stat.S_IWUSR)
    except OSError:
        pass


def clear() -> None:
    if SECRET_PATH.exists():
        SECRET_PATH.unlink()


def credentials() -> tuple[str, str]:
    """Return (v3 api key, v4 read token), preferring the local settings file."""
    data = load()
    key = str(data.get("api_key") or "").strip()
    token = str(data.get("read_token") or "").strip()
    env_key = os.environ.get("TMDB_API_KEY", "").strip()
    env_token = os.environ.get("TMDB_READ_TOKEN", "").strip()
    if not key and not token:
        key, token = env_key, env_token
    # A v4 token is sometimes pasted into the API-key variable.
    if key.startswith("eyJ") and not token:
        token, key = key, ""
    return key, token


def status() -> dict[str, Any]:
    key, token = credentials()
    value = token or key
    return {
        "configured": bool(value),
        "mode": "read_token" if token else ("api_key" if key else ""),
        "masked": (value[:6] + "…" + value[-4:]) if len(value) > 12 else ("已保存" if value else ""),
        "source": "settings" if load() else ("env" if value else ""),
    }
