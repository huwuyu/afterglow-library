"""Verify that Lightpanda can read an IMDb page through the app's provider."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server.providers import imdb  # noqa: E402

if __name__ == "__main__":
    imdb_id = sys.argv[1] if len(sys.argv) > 1 else "tt1375666"
    print("lightpanda:", imdb.headless_available())
    data = imdb.headless_title(imdb_id)
    if not data:
        raise SystemExit("Lightpanda could not read the page")
    print(json.dumps({
        k: data.get(k)
        for k in ("imdb_id", "imdb_title", "imdb_year", "imdb_rating", "imdb_votes", "imdb_source")
    }, ensure_ascii=False, indent=2))
