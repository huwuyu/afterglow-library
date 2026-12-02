from __future__ import annotations

import json
import os
import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterable, Iterator, Optional

APP_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = APP_ROOT / "data"
DB_PATH = Path(os.environ.get("AFTERGLOW_DB", DATA_DIR / "afterglow.db"))
SEED_PATH = APP_ROOT / "server" / "data" / "seed.json"
COVER_DIR = APP_ROOT / "server" / "static" / "covers"
IMAGE_CACHE_DIR = APP_ROOT / "server" / "static" / "cache"

SCHEMA = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS series (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    title_zh TEXT DEFAULT '',
    title_en TEXT DEFAULT '',
    original_title TEXT DEFAULT '',
    media_type TEXT NOT NULL DEFAULT 'movie',
    kind TEXT NOT NULL DEFAULT 'franchise',
    overview TEXT DEFAULT '',
    cover_url TEXT DEFAULT '',
    douban_id TEXT,
    imdb_id TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS works (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_type TEXT NOT NULL CHECK (media_type IN ('movie','tv','music','book')),
    title TEXT NOT NULL,
    title_zh TEXT DEFAULT '',
    title_en TEXT DEFAULT '',
    original_title TEXT DEFAULT '',
    year INTEGER,
    creator TEXT DEFAULT '',
    creators_json TEXT DEFAULT '[]',
    genres_json TEXT DEFAULT '[]',
    countries_json TEXT DEFAULT '[]',
    languages_json TEXT DEFAULT '[]',
    tags_json TEXT DEFAULT '[]',
    summary TEXT DEFAULT '',
    summary_zh TEXT DEFAULT '',
    summary_en TEXT DEFAULT '',
    cover_url TEXT DEFAULT '',
    douban_id TEXT,
    douban_url TEXT DEFAULT '',
    douban_rating REAL,
    douban_votes INTEGER,
    imdb_id TEXT,
    imdb_rating REAL,
    imdb_votes INTEGER,
    tmdb_id TEXT,
    tmdb_rating REAL,
    tmdb_votes INTEGER,
    tmdb_url TEXT DEFAULT '',
    runtime_minutes INTEGER,
    episodes_count INTEGER,
    seasons_count INTEGER,
    season_number INTEGER,
    series_id INTEGER REFERENCES series(id) ON DELETE SET NULL,
    series_order INTEGER,
    source TEXT DEFAULT 'douban',
    summary_source TEXT,
    summary_synced_at TEXT,
    metadata_json TEXT DEFAULT '{}',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_works_douban ON works(douban_id) WHERE douban_id IS NOT NULL AND douban_id <> '';
CREATE INDEX IF NOT EXISTS idx_works_imdb ON works(imdb_id);
CREATE INDEX IF NOT EXISTS idx_works_type ON works(media_type);

CREATE TABLE IF NOT EXISTS entries (
    work_id INTEGER PRIMARY KEY REFERENCES works(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('','done','wish','doing','dropped','browsed')),
    rating REAL,
    review TEXT DEFAULT '',
    favorite INTEGER DEFAULT 0,
    progress REAL DEFAULT 0,
    started_at TEXT,
    finished_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    remote_snapshot_json TEXT,
    remote_synced_at TEXT
);

CREATE TABLE IF NOT EXISTS episodes (
    work_id INTEGER NOT NULL,
    season INTEGER DEFAULT 1,
    episode INTEGER NOT NULL,
    title TEXT DEFAULT '',
    summary TEXT DEFAULT '',
    air_date TEXT DEFAULT '',
    cover_url TEXT DEFAULT '',
    cast_json TEXT DEFAULT '[]',
    douban_id TEXT DEFAULT '',
    PRIMARY KEY (work_id, season, episode)
);


CREATE TABLE IF NOT EXISTS work_sources (
    work_id INTEGER NOT NULL,
    source TEXT NOT NULL,
    source_id TEXT,
    url TEXT DEFAULT '',
    status TEXT DEFAULT 'ok',
    synced_at TEXT,
    error_message TEXT DEFAULT '',
    payload_json TEXT DEFAULT '{}',
    PRIMARY KEY (work_id, source)
);

CREATE TABLE IF NOT EXISTS work_summaries (
    work_id INTEGER NOT NULL,
    source TEXT NOT NULL,
    lang TEXT NOT NULL,
    text TEXT DEFAULT '',
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (work_id, source, lang)
);

CREATE TABLE IF NOT EXISTS work_ratings (
    work_id INTEGER NOT NULL,
    source TEXT NOT NULL,
    score REAL,
    scale REAL DEFAULT 10,
    votes INTEGER,
    url TEXT DEFAULT '',
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (work_id, source)
);

CREATE TABLE IF NOT EXISTS work_credits (
    work_id INTEGER NOT NULL,
    person_id TEXT DEFAULT '',
    role TEXT NOT NULL DEFAULT 'cast',
    source TEXT NOT NULL,
    lang TEXT DEFAULT '',
    name TEXT NOT NULL,
    character TEXT DEFAULT '',
    ord INTEGER DEFAULT 0,
    image_url TEXT DEFAULT '',
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_work_credits_work ON work_credits(work_id, role, source, lang);
CREATE UNIQUE INDEX IF NOT EXISTS idx_work_credits_unique ON work_credits(work_id, role, source, lang, name, character);

CREATE TABLE IF NOT EXISTS work_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    work_id INTEGER NOT NULL,
    source TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'poster',
    lang TEXT DEFAULT '',
    url TEXT NOT NULL,
    width INTEGER,
    height INTEGER,
    is_primary INTEGER DEFAULT 0,
    ord INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(work_id, source, kind, lang, url)
);

CREATE INDEX IF NOT EXISTS idx_work_images_work ON work_images(work_id, kind, lang);

CREATE TABLE IF NOT EXISTS episode_credits (
    work_id INTEGER NOT NULL,
    source TEXT NOT NULL,
    season INTEGER NOT NULL DEFAULT 1,
    episode INTEGER NOT NULL,
    person_id TEXT DEFAULT '',
    role TEXT NOT NULL DEFAULT 'cast',
    lang TEXT DEFAULT '',
    name TEXT NOT NULL,
    character TEXT DEFAULT '',
    ord INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    douban_id TEXT,
    imdb_id TEXT,
    image_url TEXT DEFAULT '',
    bio TEXT DEFAULT '',
    source TEXT DEFAULT 'douban',
    known_for_json TEXT DEFAULT '[]',
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data_json TEXT NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS candidates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_type TEXT NOT NULL,
    title TEXT NOT NULL,
    year INTEGER,
    creator TEXT DEFAULT '',
    douban_id TEXT,
    imdb_id TEXT,
    cover_url TEXT DEFAULT '',
    douban_rating REAL,
    imdb_rating REAL,
    genres_json TEXT DEFAULT '[]',
    countries_json TEXT DEFAULT '[]',
    tags_json TEXT DEFAULT '[]',
    summary TEXT DEFAULT '',
    payload_json TEXT DEFAULT '{}',
    used INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rec_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    candidate_id INTEGER REFERENCES candidates(id) ON DELETE SET NULL,
    media_type TEXT,
    title TEXT,
    score REAL,
    reason TEXT,
    batch INTEGER DEFAULT 1,
    action TEXT DEFAULT 'shown',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS import_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    user_id TEXT,
    imported INTEGER DEFAULT 0,
    skipped INTEGER DEFAULT 0,
    failed INTEGER DEFAULT 0,
    detail_json TEXT DEFAULT '{}',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
);
"""


def connect() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def db() -> Iterator[sqlite3.Connection]:
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(seed: bool = True) -> None:
    COVER_DIR.mkdir(parents=True, exist_ok=True)
    IMAGE_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    with db() as conn:
        conn.executescript(SCHEMA)
        _migrate(conn)
        _migrate_rating_scale(conn)
        _migrate_favorite_10(conn)
        _migrate_source_actors(conn)
        _migrate_source_tmdb(conn)
        _migrate_actor_sources_tmdb(conn)
        _migrate_remove_rt(conn)
        _migrate_actor_languages(conn)
        _migrate_titles(conn)
        _migrate_source_tables(conn)
        _migrate_entry_status_browsed(conn)
        _migrate_cover_ids(conn)
        _migrate_summaries(conn)
        _migrate_drop_rt_columns(conn)
        count = conn.execute("SELECT COUNT(*) FROM works").fetchone()[0]
    if seed and count == 0 and SEED_PATH.exists():
        load_seed()
    with db() as conn:
        baseline_snapshots(conn)


def _migrate(conn: sqlite3.Connection) -> None:
    cols = {row["name"] for row in conn.execute("PRAGMA table_info(entries)").fetchall()}
    if "remote_snapshot_json" not in cols:
        conn.execute("ALTER TABLE entries ADD COLUMN remote_snapshot_json TEXT")
    if "remote_synced_at" not in cols:
        conn.execute("ALTER TABLE entries ADD COLUMN remote_synced_at TEXT")
    wcols = {row["name"] for row in conn.execute("PRAGMA table_info(works)").fetchall()}
    if "summary_source" not in wcols:
        conn.execute("ALTER TABLE works ADD COLUMN summary_source TEXT")
    if "summary_synced_at" not in wcols:
        conn.execute("ALTER TABLE works ADD COLUMN summary_synced_at TEXT")
    for name, sqltype in (
        ("summary_zh", "TEXT DEFAULT ''"), ("summary_en", "TEXT DEFAULT ''"),
        ("tmdb_id", "TEXT"), ("tmdb_rating", "REAL"), ("tmdb_votes", "INTEGER"), ("tmdb_url", "TEXT DEFAULT ''"),
        ("title_zh", "TEXT DEFAULT ''"), ("title_en", "TEXT DEFAULT ''"),
        ("cover_image_id", "INTEGER"), ("season_number", "INTEGER"),
    ):
        if name not in wcols:
            conn.execute(f"ALTER TABLE works ADD COLUMN {name} {sqltype}")
    ecols = {row["name"] for row in conn.execute("PRAGMA table_info(episodes)").fetchall()}
    for name, sqltype in (
        ("source", "TEXT DEFAULT 'douban'"), ("title_zh", "TEXT DEFAULT ''"), ("title_en", "TEXT DEFAULT ''"),
        ("summary_zh", "TEXT DEFAULT ''"), ("summary_en", "TEXT DEFAULT ''"), ("still_url", "TEXT DEFAULT ''"),
        ("tmdb_id", "TEXT"),
    ):
        if name not in ecols:
            conn.execute(f"ALTER TABLE episodes ADD COLUMN {name} {sqltype}")
    pcols = {row["name"] for row in conn.execute("PRAGMA table_info(people)").fetchall()}
    for name, sqltype in (
        ("tmdb_id", "TEXT"), ("name_zh", "TEXT DEFAULT ''"), ("name_en", "TEXT DEFAULT ''"),
        ("bio_zh", "TEXT DEFAULT ''"), ("bio_en", "TEXT DEFAULT ''"),
    ):
        if name not in pcols:
            conn.execute(f"ALTER TABLE people ADD COLUMN {name} {sqltype}")


def _migrate_rating_scale(conn: sqlite3.Connection) -> None:
    """Move existing 0-5 ratings (and snapshots) to the 10-point scale once."""
    row = conn.execute("SELECT value FROM settings WHERE key='rating_scale'").fetchone()
    if row and row[0] == "10":
        return
    entries = conn.execute("SELECT work_id,rating,remote_snapshot_json FROM entries").fetchall()
    for entry in entries:
        if entry["rating"] is not None:
            conn.execute("UPDATE entries SET rating=? WHERE work_id=?", (float(entry["rating"]) * 2, entry["work_id"]))
        if entry["remote_snapshot_json"]:
            try:
                snap = json.loads(entry["remote_snapshot_json"])
                if snap.get("rating") is not None:
                    snap["rating"] = float(snap["rating"]) * 2
                conn.execute("UPDATE entries SET remote_snapshot_json=? WHERE work_id=?",
                             (json.dumps(snap, ensure_ascii=False), entry["work_id"]))
            except Exception:
                pass
    conn.execute("INSERT INTO settings(key,value) VALUES('rating_scale','10') "
                 "ON CONFLICT(key) DO UPDATE SET value='10'")


def _migrate_favorite_10(conn: sqlite3.Connection) -> None:
    """A 10/10 rating is a favorite; apply it once to existing entries."""
    row = conn.execute("SELECT value FROM settings WHERE key='favorite_10'").fetchone()
    if row and row[0] == "1":
        return
    conn.execute("UPDATE entries SET favorite=1 WHERE rating>=10 AND favorite=0")
    conn.execute("INSERT INTO settings(key,value) VALUES('favorite_10','1') "
                 "ON CONFLICT(key) DO UPDATE SET value='1'")


def _migrate_source_actors(conn: sqlite3.Connection) -> None:
    marker = conn.execute("SELECT value FROM settings WHERE key='source_actors'").fetchone()
    if marker and marker[0] == "1":
        return
    row = conn.execute("SELECT value FROM settings WHERE key='persist_sources'").fetchone()
    if row:
        try:
            sources = json.loads(row[0])
            if isinstance(sources, list) and "actors" not in sources:
                sources.append("actors")
                conn.execute("UPDATE settings SET value=? WHERE key='persist_sources'",
                             (json.dumps(sources, ensure_ascii=False),))
        except Exception:
            pass
    conn.execute("INSERT INTO settings(key,value) VALUES('source_actors','1') "
                 "ON CONFLICT(key) DO UPDATE SET value='1'")


def _migrate_source_tmdb(conn: sqlite3.Connection) -> None:
    marker = conn.execute("SELECT value FROM settings WHERE key='source_tmdb'").fetchone()
    if marker and marker[0] == "1":
        return
    for key in ("rating_sources", "persist_sources"):
        row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        if row:
            try:
                sources = json.loads(row[0])
                if isinstance(sources, list) and "tmdb" not in sources:
                    sources.insert(0, "tmdb")
                    conn.execute("UPDATE settings SET value=? WHERE key=?", (json.dumps(sources, ensure_ascii=False), key))
            except Exception:
                pass
    conn.execute("INSERT INTO settings(key,value) VALUES('source_tmdb','1') ON CONFLICT(key) DO UPDATE SET value='1'")


def _migrate_actor_sources_tmdb(conn: sqlite3.Connection) -> None:
    marker = conn.execute("SELECT value FROM settings WHERE key='actor_source_tmdb'").fetchone()
    if marker and marker[0] == "1":
        return
    row = conn.execute("SELECT value FROM settings WHERE key='actor_sources'").fetchone()
    if row:
        try:
            sources = [s for s in json.loads(row[0]) if s != "imdb"]
            if "tmdb" not in sources:
                sources.insert(0, "tmdb")
            conn.execute("UPDATE settings SET value=? WHERE key='actor_sources'",
                         (json.dumps(sources, ensure_ascii=False),))
        except Exception:
            pass
    conn.execute("INSERT INTO settings(key,value) VALUES('actor_source_tmdb','1') "
                 "ON CONFLICT(key) DO UPDATE SET value='1'")


def _migrate_remove_rt(conn: sqlite3.Connection) -> None:
    marker = conn.execute("SELECT value FROM settings WHERE key='source_rt_removed'").fetchone()
    if marker and marker[0] == "1":
        return
    for key in ("rating_sources", "persist_sources"):
        row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        if row:
            try:
                sources = [s for s in json.loads(row[0]) if s != "rt"]
                conn.execute("UPDATE settings SET value=? WHERE key=?",
                             (json.dumps(sources, ensure_ascii=False), key))
            except Exception:
                pass
    conn.execute("INSERT INTO settings(key,value) VALUES('source_rt_removed','1') "
                 "ON CONFLICT(key) DO UPDATE SET value='1'")


def _migrate_actor_languages(conn: sqlite3.Connection) -> None:
    rows = conn.execute("SELECT id,metadata_json FROM works").fetchall()
    for row in rows:
        try:
            meta = json.loads(row["metadata_json"] or "{}")
        except Exception:
            continue
        actors = meta.get("actors") or []
        if not actors or meta.get("actors_zh") or meta.get("actors_en"):
            continue
        has_zh = any(re.search(r"[\u4e00-\u9fff]", str(n)) for n in actors)
        suffix = "zh" if has_zh else "en"
        meta[f"actors_{suffix}"] = actors
        if meta.get("actor_images"):
            meta[f"actor_images_{suffix}"] = meta["actor_images"]
        conn.execute("UPDATE works SET metadata_json=? WHERE id=?",
                     (json.dumps(meta, ensure_ascii=False), row["id"]))



def _migrate_source_tables(conn: sqlite3.Connection) -> None:
    marker = conn.execute("SELECT value FROM settings WHERE key='source_tables_v2'").fetchone()
    if marker and marker[0] == "1":
        return
    for row in conn.execute("SELECT * FROM works").fetchall():
        w = dict(row)
        wid = w["id"]
        if w.get("tmdb_id"):
            conn.execute("INSERT OR IGNORE INTO work_sources(work_id,source,source_id,url,status,synced_at) VALUES(?,?,?,?,?,?)",
                         (wid, "tmdb", str(w["tmdb_id"]), w.get("tmdb_url", ""), "ok", w.get("updated_at")))
        if w.get("douban_id"):
            conn.execute("INSERT OR IGNORE INTO work_sources(work_id,source,source_id,url,status,synced_at) VALUES(?,?,?,?,?,?)",
                         (wid, "douban", str(w["douban_id"]), w.get("douban_url", ""), "ok", w.get("updated_at")))
        if w.get("imdb_id"):
            conn.execute("INSERT OR IGNORE INTO work_sources(work_id,source,source_id,url,status,synced_at) VALUES(?,?,?,?,?,?)",
                         (wid, "imdb", str(w["imdb_id"]), f"https://www.imdb.com/title/{w['imdb_id']}/", "ok", w.get("updated_at")))
        if w.get("summary_zh"):
            src = "tmdb" if w.get("summary_source") == "tmdb" else ("douban" if w.get("douban_id") else ("imdb" if w.get("imdb_id") else "legacy"))
            conn.execute("INSERT OR IGNORE INTO work_summaries(work_id,source,lang,text,updated_at) VALUES(?,?,?,?,?)",
                         (wid, src, "zh", w["summary_zh"], w.get("updated_at")))
        if w.get("summary_en"):
            src = "tmdb" if w.get("summary_source") == "tmdb" else ("imdb" if w.get("imdb_id") else "legacy")
            conn.execute("INSERT OR IGNORE INTO work_summaries(work_id,source,lang,text,updated_at) VALUES(?,?,?,?,?)",
                         (wid, src, "en", w["summary_en"], w.get("updated_at")))
        for src, score, votes, scale, url in (
            ("tmdb", w.get("tmdb_rating"), w.get("tmdb_votes"), 10, w.get("tmdb_url", "")),
            ("douban", w.get("douban_rating"), w.get("douban_votes"), 10, w.get("douban_url", "")),
            ("imdb", w.get("imdb_rating"), w.get("imdb_votes"), 10, f"https://www.imdb.com/title/{w['imdb_id']}/" if w.get("imdb_id") else ""),
        ):
            if score is not None:
                conn.execute("INSERT OR IGNORE INTO work_ratings(work_id,source,score,scale,votes,url) VALUES(?,?,?,?,?,?)",
                             (wid, src, float(score), scale, votes, url))
        try:
            meta = json.loads(w.get("metadata_json") or "{}")
        except Exception:
            meta = {}
        for person, source, lang in (
            *[(x, "douban", "zh") for x in (meta.get("actors_zh") or [])],
            *[(x, "tmdb" if w.get("tmdb_id") else "imdb", "en") for x in (meta.get("actors_en") or [])],
        ):
            if person:
                image = (meta.get("actor_images_zh") if lang == "zh" else meta.get("actor_images_en")) or {}
                conn.execute("INSERT OR IGNORE INTO work_credits(work_id,role,source,lang,name,image_url) VALUES(?,?,?,?,?,?)",
                             (wid, "cast", source, lang, str(person), image.get(person, "")))
        for role, key in (("director", "directors"), ("writer", "writers")):
            for person in meta.get(key) or []:
                conn.execute("INSERT OR IGNORE INTO work_credits(work_id,role,source,lang,name) VALUES(?,?,?,?,?)",
                             (wid, role, "tmdb" if w.get("tmdb_id") else "douban", "zh" if any("\u4e00" <= ch <= "\u9fff" for ch in str(person)) else "en", str(person)))
        if w.get("cover_url"):
            conn.execute("INSERT OR IGNORE INTO work_images(work_id,source,kind,lang,url,is_primary) VALUES(?,?,?,?,?,1)",
                         (wid, "douban" if w.get("douban_id") else "legacy", "poster", "zh", w["cover_url"]))
    # Migrate existing episode language fields.
    conn.execute("UPDATE episodes SET source='douban' WHERE source IS NULL OR source=''")
    conn.execute("UPDATE episodes SET title_zh=title WHERE title_zh='' AND title<>''")
    conn.execute("UPDATE episodes SET summary_zh=summary WHERE summary_zh='' AND summary<>''")
    conn.execute("UPDATE people SET name_zh=name WHERE name_zh='' AND name GLOB '*[^ -~]*'")
    conn.execute("UPDATE people SET name_en=name WHERE name_en='' AND name_zh=''")
    conn.execute("UPDATE people SET bio_zh=bio WHERE bio_zh='' AND bio GLOB '*[^ -~]*'")
    conn.execute("UPDATE people SET bio_en=bio WHERE bio_en='' AND bio_zh=''")
    conn.execute("INSERT INTO settings(key,value) VALUES('source_tables_v2','1') "
                 "ON CONFLICT(key) DO UPDATE SET value='1'")

def _migrate_drop_rt_columns(conn: sqlite3.Connection) -> None:
    marker = conn.execute("SELECT value FROM settings WHERE key='source_rt_dropped'").fetchone()
    if marker and marker[0] == "1":
        return
    conn.execute("DELETE FROM work_ratings WHERE source='rt'")
    conn.execute("DELETE FROM work_sources WHERE source='rt'")
    for key in ("rating_sources", "persist_sources"):
        row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        if row:
            try:
                sources = [s for s in json.loads(row[0]) if s != "rt"]
                conn.execute("UPDATE settings SET value=? WHERE key=?",
                             (json.dumps(sources, ensure_ascii=False), key))
            except Exception:
                pass
    cols = {row["name"] for row in conn.execute("PRAGMA table_info(works)").fetchall()}
    for name in ("rt_rating", "rt_votes", "rt_url"):
        if name in cols:
            conn.execute(f"ALTER TABLE works DROP COLUMN {name}")
    conn.execute("INSERT INTO settings(key,value) VALUES('source_rt_dropped','1') "
                 "ON CONFLICT(key) DO UPDATE SET value='1'")


def _migrate_titles(conn: sqlite3.Connection) -> None:
    rows = conn.execute("SELECT id,title,title_zh,title_en,original_title FROM works").fetchall()
    for row in rows:
        title = row["title"] or ""
        if not row["title_zh"] and title:
            conn.execute("UPDATE works SET title_zh=? WHERE id=?", (title, row["id"]))
        if not row["title_en"]:
            en = row["original_title"] or title
            if en:
                conn.execute("UPDATE works SET title_en=? WHERE id=?", (en, row["id"]))


def _migrate_entry_status_browsed(conn: sqlite3.Connection) -> None:
    """Rename the old `viewed` preview status to `browsed` (仅浏览)."""
    sql = conn.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='entries'").fetchone()
    if not sql or "browsed" in (sql[0] or ""):
        return
    conn.execute("DROP TABLE IF EXISTS entries_new")
    conn.execute("""CREATE TABLE entries_new (
      work_id INTEGER PRIMARY KEY REFERENCES works(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('','done','wish','doing','dropped','browsed')),
      rating REAL, review TEXT DEFAULT '', favorite INTEGER DEFAULT 0, progress REAL DEFAULT 0,
      started_at TEXT, finished_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP, remote_snapshot_json TEXT, remote_synced_at TEXT
    )""")
    conn.execute("""INSERT OR REPLACE INTO entries_new
      SELECT work_id,
             CASE WHEN status='viewed' THEN 'browsed' ELSE status END,
             rating,review,favorite,progress,started_at,finished_at,created_at,updated_at,
             remote_snapshot_json,remote_synced_at FROM entries""")
    conn.execute("DROP TABLE entries")
    conn.execute("ALTER TABLE entries_new RENAME TO entries")


def _migrate_cover_ids(conn: sqlite3.Connection) -> None:
    """Point works at the selected poster row instead of keeping an unrelated URL."""
    for work in conn.execute("SELECT id,cover_url,cover_image_id FROM works").fetchall():
        if not work["cover_url"] and not work["cover_image_id"]:
            continue
        row = conn.execute(
            "SELECT id FROM work_images WHERE work_id=? AND kind='poster' AND lang='zh' ORDER BY is_primary DESC,id DESC LIMIT 1",
            (work["id"],),
        ).fetchone()
        if not row and work["cover_url"]:
            cur = conn.execute(
                "INSERT INTO work_images(work_id,source,kind,lang,url,is_primary) VALUES(?,?,?,?,?,1)",
                (work["id"], "legacy", "poster", "zh", work["cover_url"]),
            )
            conn.execute("UPDATE works SET cover_image_id=? WHERE id=?", (cur.lastrowid, work["id"]))
        elif row:
            conn.execute("UPDATE works SET cover_image_id=? WHERE id=?", (row["id"], work["id"]))


def _migrate_summaries(conn: sqlite3.Connection) -> None:
    rows = conn.execute("SELECT id,summary,summary_source,summary_zh,summary_en FROM works").fetchall()
    for row in rows:
        summary = row["summary"] or ""
        if not summary:
            continue
        has_zh = bool(re.search(r"[\u4e00-\u9fff]", summary))
        source = row["summary_source"] or ""
        if source == "douban" or (not source and has_zh):
            if not row["summary_zh"]:
                conn.execute("UPDATE works SET summary_zh=? WHERE id=?", (summary, row["id"]))
        elif source == "imdb" or (not source and not has_zh):
            if not row["summary_en"]:
                conn.execute("UPDATE works SET summary_en=? WHERE id=?", (summary, row["id"]))


def baseline_snapshots(conn: sqlite3.Connection) -> None:
    """Treat the current local entry as the baseline on first upgrade.

    Existing installations were imported from Douban; without this, the first
    sync would report every item as a conflict. New works still get a snapshot
    only when imported or successfully pushed.
    """
    rows = conn.execute("SELECT * FROM entries WHERE remote_snapshot_json IS NULL").fetchall()
    for row in rows:
        state = {
            "status": row["status"], "rating": row["rating"],
            "review": row["review"] or "",
        }
        conn.execute(
            "UPDATE entries SET remote_snapshot_json=?, remote_synced_at=COALESCE(remote_synced_at, CURRENT_TIMESTAMP) WHERE work_id=?",
            (json.dumps(state, ensure_ascii=False), row["work_id"]),
        )


def load_seed() -> None:
    payload = json.loads(SEED_PATH.read_text("utf-8"))
    with db() as conn:
        series_ids: dict[str, int] = {}
        for s in payload.get("series", []):
            cur = conn.execute(
                """INSERT OR IGNORE INTO series
                (slug,title,original_title,media_type,kind,overview,cover_url,douban_id,imdb_id)
                VALUES (?,?,?,?,?,?,?,?,?)""",
                (
                    s["slug"], s["title"], s.get("original_title", ""), s.get("media_type", "movie"),
                    s.get("kind", "franchise"), s.get("overview", ""), s.get("cover_url", ""),
                    s.get("douban_id"), s.get("imdb_id"),
                ),
            )
            if cur.lastrowid:
                series_ids[s["slug"]] = cur.lastrowid
            else:
                row = conn.execute("SELECT id FROM series WHERE slug=?", (s["slug"],)).fetchone()
                if row:
                    series_ids[s["slug"]] = row[0]

        work_ids: dict[str, int] = {}
        for w in payload.get("works", []):
            series_id = series_ids.get(w.get("series_slug", "")) if w.get("series_slug") else None
            cur = conn.execute(
                """INSERT OR IGNORE INTO works
                (media_type,title,original_title,year,creator,creators_json,genres_json,countries_json,
                 languages_json,tags_json,summary,cover_url,douban_id,douban_url,douban_rating,douban_votes,
                 imdb_id,imdb_rating,imdb_votes,runtime_minutes,episodes_count,seasons_count,series_id,
                 series_order,source,metadata_json)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    w["media_type"], w["title"], w.get("original_title", ""), w.get("year"),
                    w.get("creator", ""), json.dumps(w.get("creators", []), ensure_ascii=False),
                    json.dumps(w.get("genres", []), ensure_ascii=False),
                    json.dumps(w.get("countries", []), ensure_ascii=False),
                    json.dumps(w.get("languages", []), ensure_ascii=False),
                    json.dumps(w.get("tags", []), ensure_ascii=False), w.get("summary", ""),
                    w.get("cover_url", ""), w.get("douban_id"), w.get("douban_url", ""),
                    w.get("douban_rating"), w.get("douban_votes"), w.get("imdb_id"),
                    w.get("imdb_rating"), w.get("imdb_votes"), w.get("runtime_minutes"),
                    w.get("episodes_count"), w.get("seasons_count"), series_id,
                    w.get("series_order"), w.get("source", "douban"),
                    json.dumps(w.get("metadata", {}), ensure_ascii=False),
                ),
            )
            if cur.lastrowid:
                work_ids[w.get("key") or w.get("douban_id") or w["title"]] = cur.lastrowid
            else:
                row = conn.execute("SELECT id FROM works WHERE douban_id=?", (w.get("douban_id"),)).fetchone()
                if row:
                    work_ids[w.get("key") or w.get("douban_id") or w["title"]] = row[0]
            entry = w.get("entry")
            if entry:
                wid = work_ids.get(w.get("key") or w.get("douban_id") or w["title"])
                if wid:
                    seed_rating = entry.get("rating")
                    if seed_rating is not None:
                        seed_rating = float(seed_rating) * 2
                    conn.execute(
                        """INSERT OR IGNORE INTO entries
                        (work_id,status,rating,review,favorite,progress,started_at,finished_at)
                        VALUES (?,?,?,?,?,?,?,?)""",
                        (
                            wid, entry.get("status", "wish"), seed_rating, entry.get("review", ""),
                            1 if entry.get("favorite") else 0, entry.get("progress", 0),
                            entry.get("started_at"), entry.get("finished_at"),
                        ),
                    )
        for c in payload.get("candidates", []):
            conn.execute(
                """INSERT INTO candidates
                (media_type,title,year,creator,douban_id,imdb_id,cover_url,douban_rating,imdb_rating,
                 genres_json,countries_json,tags_json,summary,payload_json,used)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)""",
                (
                    c["media_type"], c["title"], c.get("year"), c.get("creator", ""),
                    c.get("douban_id"), c.get("imdb_id"), c.get("cover_url", ""),
                    c.get("douban_rating"), c.get("imdb_rating"),
                    json.dumps(c.get("genres", []), ensure_ascii=False),
                    json.dumps(c.get("countries", []), ensure_ascii=False),
                    json.dumps(c.get("tags", []), ensure_ascii=False),
                    c.get("summary", ""), json.dumps(c, ensure_ascii=False),
                ),
            )
        conn.execute("INSERT OR IGNORE INTO settings(key,value) VALUES ('display_name','拾光的主人')")


def rows(conn: sqlite3.Connection, sql: str, params: Iterable[Any] = ()) -> list[sqlite3.Row]:
    return conn.execute(sql, tuple(params)).fetchall()


def json_load(value: Optional[str], fallback: Any) -> Any:
    if not value:
        return fallback
    try:
        return json.loads(value)
    except Exception:
        return fallback


def work_from_row(row: sqlite3.Row, with_entry: bool = True) -> dict[str, Any]:
    d = dict(row)
    for key, target in (
        ("creators_json", "creators"), ("genres_json", "genres"), ("countries_json", "countries"),
        ("languages_json", "languages"), ("tags_json", "tags"), ("metadata_json", "metadata"),
    ):
        d[target] = json_load(d.pop(key, None), [] if target != "metadata" else {})
    if with_entry:
        status = d.pop("entry_status", None)
        d["entry"] = None
        if status is not None:
            d["entry"] = {
                "status": status,
                "rating": d.pop("entry_rating", None),
                "review": d.pop("entry_review", "") or "",
                "favorite": bool(d.pop("entry_favorite", 0)),
                "progress": d.pop("entry_progress", 0) or 0,
                "started_at": d.pop("entry_started_at", None),
                "finished_at": d.pop("entry_finished_at", None),
                "created_at": d.pop("entry_created_at", None),
                "updated_at": d.pop("entry_updated_at", None),
                "remote_synced_at": d.pop("entry_remote_synced_at", None),
                "remote_snapshot": d.pop("entry_remote_snapshot", None),
            }
    for k in ("entry_rating", "entry_review", "entry_favorite", "entry_progress",
              "entry_started_at", "entry_finished_at", "entry_created_at", "entry_updated_at",
              "entry_remote_synced_at", "entry_remote_snapshot"):
        d.pop(k, None)
    return d
