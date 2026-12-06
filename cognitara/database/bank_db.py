"""
Dedicated local SQLite mirror (`cognitara_bank.db`) for standardized exam question banks
(JAMB UTME today, extensible to WAEC WASSCE, NECO SSCE, JUPEB, BECE).

Kept separate from `exam.db` so school backups/vault snapshots remain compact and fast
while teachers & students enjoy 100% offline access to 33,000+ standardized questions.
"""
from __future__ import annotations

import logging
import os
import sqlite3
import threading
from typing import Optional

from cognitara.config import resolve_data_dir

logger = logging.getLogger("cognitara.bank_db")

_INIT_LOCK = threading.Lock()
_INITIALIZED_PATHS: set[str] = set()


def resolve_bank_db_path() -> str:
    """Resolve the authoritative writable path for `cognitara_bank.db`."""
    env_path = os.environ.get("COGNITARA_BANK_DB_PATH", "").strip()
    if env_path:
        path = os.path.abspath(env_path)
        parent = os.path.dirname(path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        return path
    return os.path.abspath(os.path.join(resolve_data_dir(), "cognitara_bank.db"))


def resolve_bank_media_dir() -> str:
    """Resolve writable local cache directory for standardized question diagram images."""
    media_dir = os.path.abspath(os.path.join(resolve_data_dir(), "static", "uploads", "bank_media"))
    os.makedirs(media_dir, exist_ok=True)
    return media_dir


def get_bank_connection(db_path: Optional[str] = None) -> sqlite3.Connection:
    """Open a WAL-mode SQLite connection to `cognitara_bank.db` and ensure schema exists."""
    target = os.path.abspath(db_path) if db_path else resolve_bank_db_path()
    parent = os.path.dirname(target)
    if parent:
        os.makedirs(parent, exist_ok=True)

    conn = sqlite3.connect(target, timeout=30.0)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute("PRAGMA temp_store=MEMORY;")
    except sqlite3.Error:
        pass

    if target not in _INITIALIZED_PATHS:
        with _INIT_LOCK:
            if target not in _INITIALIZED_PATHS:
                init_bank_schema(conn)
                _INITIALIZED_PATHS.add(target)
    return conn


def init_bank_schema(conn: sqlite3.Connection) -> None:
    """Create all standardized bank tables & indexes idempotently in SQLite."""
    cur = conn.cursor()
    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS std_exam_bodies (
            id INTEGER PRIMARY KEY,
            code TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            subtitle TEXT NOT NULL DEFAULT '',
            logo_url TEXT NOT NULL DEFAULT '',
            subjects_per_candidate INTEGER NOT NULL DEFAULT 4,
            total_minutes INTEGER NOT NULL DEFAULT 120,
            score_scale INTEGER NOT NULL DEFAULT 400,
            per_subject_scale INTEGER NOT NULL DEFAULT 100,
            max_options INTEGER NOT NULL DEFAULT 4,
            rules_json TEXT NOT NULL DEFAULT '{}',
            is_active INTEGER NOT NULL DEFAULT 1,
            sort_order INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS std_subjects (
            id INTEGER PRIMARY KEY,
            code TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS std_exam_subjects (
            exam_body_id INTEGER NOT NULL,
            subject_id INTEGER NOT NULL,
            compulsory INTEGER NOT NULL DEFAULT 0,
            question_count INTEGER NOT NULL DEFAULT 40,
            default_minutes INTEGER DEFAULT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (exam_body_id, subject_id)
        );

        CREATE TABLE IF NOT EXISTS std_blueprints (
            id INTEGER PRIMARY KEY,
            exam_body_id INTEGER NOT NULL,
            subject_id INTEGER DEFAULT NULL,
            total INTEGER NOT NULL DEFAULT 40,
            sections_json TEXT NOT NULL DEFAULT '[]',
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_std_blueprints_lookup
            ON std_blueprints (exam_body_id, subject_id);

        CREATE TABLE IF NOT EXISTS std_topics (
            id INTEGER PRIMARY KEY,
            subject_id INTEGER NOT NULL,
            parent_id INTEGER DEFAULT NULL,
            name TEXT NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_std_topics_subject
            ON std_topics (subject_id, sort_order, name);

        CREATE TABLE IF NOT EXISTS std_passages (
            id TEXT PRIMARY KEY,
            exam_body_id INTEGER NOT NULL,
            subject_id INTEGER NOT NULL,
            year INTEGER DEFAULT NULL,
            title TEXT NOT NULL DEFAULT '',
            body TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_std_passages_lookup
            ON std_passages (exam_body_id, subject_id, year);

        CREATE TABLE IF NOT EXISTS std_questions (
            id TEXT PRIMARY KEY,
            exam_body_id INTEGER NOT NULL,
            subject_id INTEGER NOT NULL,
            year INTEGER NOT NULL,
            number INTEGER DEFAULT NULL,
            topic_id INTEGER DEFAULT NULL,
            passage_id TEXT DEFAULT NULL,
            section TEXT DEFAULT NULL,
            body TEXT NOT NULL,
            options_json TEXT NOT NULL DEFAULT '{}',
            answer TEXT NOT NULL,
            explanation TEXT NOT NULL DEFAULT '',
            difficulty TEXT NOT NULL DEFAULT 'medium',
            image_path TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'published',
            deleted_at TEXT DEFAULT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_std_questions_pick
            ON std_questions (exam_body_id, subject_id, status, deleted_at, year);
        CREATE INDEX IF NOT EXISTS idx_std_questions_section
            ON std_questions (exam_body_id, subject_id, section, status, deleted_at);
        CREATE INDEX IF NOT EXISTS idx_std_questions_topic
            ON std_questions (exam_body_id, subject_id, topic_id, status, deleted_at);
        CREATE INDEX IF NOT EXISTS idx_std_questions_passage
            ON std_questions (passage_id);
        CREATE INDEX IF NOT EXISTS idx_std_questions_updated
            ON std_questions (updated_at);

        CREATE TABLE IF NOT EXISTS std_bank_sync_state (
            source_key TEXT PRIMARY KEY,
            last_question_watermark TEXT DEFAULT '',
            last_passage_watermark TEXT DEFAULT '',
            last_checked_at TEXT DEFAULT '',
            last_synced_at TEXT DEFAULT '',
            total_questions INTEGER NOT NULL DEFAULT 0,
            last_delta_count INTEGER NOT NULL DEFAULT 0,
            media_base_url TEXT NOT NULL DEFAULT 'https://cdn.solutiontee.com',
            last_error TEXT NOT NULL DEFAULT ''
        );
        """
    )
    conn.commit()
