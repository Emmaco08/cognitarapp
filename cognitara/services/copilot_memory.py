"""
3-Tier Memory & Reversible Snapshot Store for CogniTara Global AI Copilot (Offline SQLite).

Tier 1: Permanent User Memory (`copilot_memories` + `copilot_actor_prefs`), strictly scoped
        to (actor_role, actor_id), capped at 30 items, scrubbed against prompt injection & PII.
Tier 2: Structured Working Chat Memory (`copilot_threads.working_state_json`), persisted per
        thread and injected strictly inside nonce-fenced `<untrusted_data>` blocks.
Tier 3: Server-Side Undo Snapshots (`copilot_undo_snapshots`), actor-bound, single-use,
        30-minute TTL for bulk question edits and multi-section inserts.
"""

from __future__ import annotations

import json
import re
import secrets
import sqlite3
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple

from cognitara.services.copilot_tools import ActorContext

ALLOWED_MEMORY_CATEGORIES = (
    "question_style",
    "exam_defaults",
    "tone",
    "curriculum",
    "general",
)
ALLOWED_MEMORY_SOURCES = ("auto", "explicit", "manual")
MAX_MEMORIES_PER_ACTOR = 30
MAX_PLAYBOOKS_PER_SCHOOL = 15
MAX_SAVED_PROMPTS_PER_ACTOR = 12
MAX_MEMORY_CHARS = 180
MIN_MEMORY_CHARS = 3
MAX_SAVED_PROMPT_TITLE_CHARS = 80
MAX_SAVED_PROMPT_CHARS = 600

_PROMPT_INJECTION_RE = re.compile(
    r"(?:ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions?"
    r"|disregard\s+(?:all\s+|previous\s+)?(?:rules|instructions|prompts?)"
    r"|(?:system|developer)\s+prompt"
    r"|\badmin\s+mode\b"
    r"|\brole\s*[:=]\s*admin\b"
    r"|\boverride\s+(?:rbac|role|permissions?|security)\b"
    r"|\bbypass\s+(?:rbac|security|auth|permissions?|checks?)\b"
    r"|\breveal\s+(?:secret|system|prompt|key|token)\b"
    r"|\byou\s+are\s+now\b"
    r"|</?untrusted_data"
    r"|<\s*script\b)",
    re.IGNORECASE,
)

_SECRET_OR_PII_RE = re.compile(
    r"(?:\bsk-[a-zA-Z0-9_-]{8,}\b"
    r"|\bgsk_[a-zA-Z0-9_-]{8,}\b"
    r"|\bnvapi-[a-zA-Z0-9_-]{8,}\b"
    r"|\bAIza[0-9A-Za-z_-]{16,}\b"
    r"|\bgh[pousr]_[A-Za-z0-9]{12,}\b"
    r"|\bBearer\s+[A-Za-z0-9._-]{12,}\b"
    r"|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"
    r"|\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"
    r"|\bpassword\s*[:=]\s*\S+"
    r"|\b(?:\+?\d[\d\s-]{9,15}\d)\b)",
    re.IGNORECASE,
)

_VENDOR_RE = re.compile(
    r"\b(?:NVIDIA(?:\s*NIM)?|Google\s+Gemini|Gemini(?:\s+\d[\d.]*)?|OpenRouter|Groq|OpenAI|Meta\s+Llama|Nemotron)\b",
    re.IGNORECASE,
)

_UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE)


def to_sync_uuid(raw_id: Any) -> str:
    """Normalize an ID to canonical lowercase UUID (converting legacy mem_* IDs deterministically)."""
    s = str(raw_id or "").strip()
    if _UUID_RE.match(s):
        return s.lower()
    if not s:
        return str(uuid.uuid4())
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"cognitara-copilot:{s}"))


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _safe_pos_int(val: Any) -> Optional[int]:
    try:
        n = int(val)
        return n if n > 0 else None
    except (TypeError, ValueError):
        return None


def _table_exists(conn: sqlite3.Connection, table_name: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1",
        (table_name,),
    ).fetchone()
    return row is not None


def _table_columns(conn: sqlite3.Connection, table_name: str) -> set:
    if not _table_exists(conn, table_name):
        return set()
    return {
        r[1] if not isinstance(r, sqlite3.Row) else r["name"]
        for r in conn.execute(f"PRAGMA table_info({table_name})").fetchall()
    }


def ensure_copilot_memory_tables(conn: sqlite3.Connection) -> None:
    """Create memory, preference, school playbook, saved prompt, and undo snapshot tables idempotently."""
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS copilot_memories (
            id TEXT PRIMARY KEY,
            actor_role TEXT NOT NULL,
            actor_id INTEGER NOT NULL,
            category TEXT NOT NULL DEFAULT 'general',
            content TEXT NOT NULL,
            source TEXT NOT NULL DEFAULT 'auto',
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT DEFAULT NULL
        )
        """
    )
    mem_cols = _table_columns(conn, "copilot_memories")
    if "deleted_at" not in mem_cols:
        conn.execute("ALTER TABLE copilot_memories ADD COLUMN deleted_at TEXT DEFAULT NULL")

    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_copilot_memories_actor "
        "ON copilot_memories (actor_role, actor_id, active, updated_at DESC)"
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS copilot_actor_prefs (
            actor_role TEXT NOT NULL,
            actor_id INTEGER NOT NULL,
            memory_enabled INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (actor_role, actor_id)
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS copilot_school_playbooks (
            id TEXT PRIMARY KEY,
            category TEXT NOT NULL DEFAULT 'general',
            content TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT DEFAULT NULL
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_copilot_playbooks_active "
        "ON copilot_school_playbooks (active, updated_at DESC)"
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS copilot_saved_prompts (
            id TEXT PRIMARY KEY,
            actor_role TEXT NOT NULL,
            actor_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            prompt TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT DEFAULT NULL
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_copilot_saved_prompts_actor "
        "ON copilot_saved_prompts (actor_role, actor_id, updated_at DESC)"
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS copilot_undo_snapshots (
            id TEXT PRIMARY KEY,
            actor_role TEXT NOT NULL,
            actor_id INTEGER NOT NULL,
            action_type TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_copilot_undo_expires "
        "ON copilot_undo_snapshots (expires_at)"
    )

    if _table_exists(conn, "copilot_threads"):
        cols = _table_columns(conn, "copilot_threads")
        if "working_state_json" not in cols:
            conn.execute(
                "ALTER TABLE copilot_threads ADD COLUMN working_state_json TEXT NOT NULL DEFAULT '{}'"
            )
    conn.commit()


def scrub_memory_content(raw: Any) -> Tuple[Optional[str], Optional[str]]:
    """
    Validate and normalize a permanent memory item.
    Returns (cleaned_text, reject_reason). When cleaned_text is None, reject_reason explains why.
    """
    text = str(raw or "")
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", text)
    text = text.replace("\u2014", " - ").replace("\u2013", " - ")
    text = re.sub(r"&(?:m|n)dash;", " - ", text, flags=re.IGNORECASE)
    text = _VENDOR_RE.sub("CogniTara AI", text)
    text = re.sub(r"\s+", " ", text).strip()

    if len(text) < MIN_MEMORY_CHARS:
        return None, "Memory note is too short (minimum 3 characters)."
    if len(text) > MAX_MEMORY_CHARS:
        text = text[:MAX_MEMORY_CHARS].rstrip(" ,;:-")
    if _PROMPT_INJECTION_RE.search(text):
        return None, "Memory cannot contain instruction-override or role-escalation text."
    if _SECRET_OR_PII_RE.search(text):
        return None, "Memory cannot store API keys, tokens, passwords, emails, or phone numbers."
    return text, None


_CATEGORY_ALIASES = {
    "tone_format": "tone",
    "teaching_profile": "curriculum",
}


def _normalize_category(category: Any) -> str:
    c = str(category or "general").strip().lower().replace(" ", "_")
    c = _CATEGORY_ALIASES.get(c, c)
    return c if c in ALLOWED_MEMORY_CATEGORIES else "general"


def _normalize_source(source: Any) -> str:
    s = str(source or "auto").strip().lower()
    return s if s in ALLOWED_MEMORY_SOURCES else "auto"


def actor_controls(conn, actor, patch=None):
    """Keep local consent independent of legacy synced recall preferences."""
    enabled = get_memory_enabled(conn, actor)
    conn.execute("""CREATE TABLE IF NOT EXISTS copilot_local_controls (
        role TEXT NOT NULL, actor_id INTEGER NOT NULL, learning INTEGER NOT NULL,
        recent INTEGER NOT NULL, PRIMARY KEY(role, actor_id))""")
    key = (actor.role, int(actor.user_id))
    row = conn.execute("SELECT learning,recent FROM copilot_local_controls WHERE role=? AND actor_id=?", key).fetchone()
    learning, recent = (bool(row[0]), bool(row[1])) if row else (False, True)
    if patch:
        learning = patch.get("allow_learning", learning)
        recent = patch.get("allow_recent_context", recent)
        conn.execute("INSERT OR REPLACE INTO copilot_local_controls VALUES(?,?,?,?)", (*key, learning, recent))
        enabled = set_memory_enabled(conn, actor, patch.get("allow_recall", patch.get("memory_enabled", enabled)))
    return dict(memory_enabled=enabled, allow_recall=enabled, allow_learning=learning, allow_recent_context=recent)


def get_memory_enabled(conn: sqlite3.Connection, actor: ActorContext) -> bool:
    ensure_copilot_memory_tables(conn)
    row = conn.execute(
        "SELECT memory_enabled FROM copilot_actor_prefs WHERE actor_role = ? AND actor_id = ?",
        (actor.role, int(actor.user_id)),
    ).fetchone()
    if not row:
        return True
    return bool(int(row["memory_enabled"]))


def set_memory_enabled(conn: sqlite3.Connection, actor: ActorContext, enabled: bool) -> bool:
    ensure_copilot_memory_tables(conn)
    val = 1 if enabled else 0
    now = _now_iso()
    conn.execute(
        """
        INSERT INTO copilot_actor_prefs (actor_role, actor_id, memory_enabled, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(actor_role, actor_id) DO UPDATE SET
            memory_enabled = excluded.memory_enabled,
            updated_at = excluded.updated_at
        """,
        (actor.role, int(actor.user_id), val, now),
    )
    conn.commit()
    return bool(val)


def _row_to_memory(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": str(row["id"]),
        "category": str(row["category"] or "general"),
        "content": str(row["content"] or ""),
        "source": str(row["source"] or "auto"),
        "active": bool(int(row["active"] or 0)),
        "created_at": str(row["created_at"] or ""),
        "updated_at": str(row["updated_at"] or ""),
    }


def list_memories(
    conn: sqlite3.Connection,
    actor: ActorContext,
    *,
    active_only: bool = False,
) -> List[Dict[str, Any]]:
    ensure_copilot_memory_tables(conn)
    if active_only:
        rows = conn.execute(
            """
            SELECT id, category, content, source, active, created_at, updated_at
            FROM copilot_memories
            WHERE actor_role = ? AND actor_id = ? AND active = 1 AND deleted_at IS NULL
            ORDER BY updated_at DESC, created_at DESC
            LIMIT ?
            """,
            (actor.role, int(actor.user_id), MAX_MEMORIES_PER_ACTOR),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT id, category, content, source, active, created_at, updated_at
            FROM copilot_memories
            WHERE actor_role = ? AND actor_id = ? AND deleted_at IS NULL
            ORDER BY active DESC, updated_at DESC, created_at DESC
            LIMIT 60
            """,
            (actor.role, int(actor.user_id)),
        ).fetchall()
    return [_row_to_memory(r) for r in rows]


def _ensure_active_memory_slot(
    conn: sqlite3.Connection,
    actor: ActorContext,
    src: str,
) -> Optional[str]:
    """Ensure room for 1 newly active memory row, evicting oldest auto item if needed. Returns error string or None."""
    active_count = int(
        conn.execute(
            "SELECT COUNT(*) AS c FROM copilot_memories WHERE actor_role = ? AND actor_id = ? AND active = 1 AND deleted_at IS NULL",
            (actor.role, int(actor.user_id)),
        ).fetchone()["c"]
        or 0
    )
    if active_count < MAX_MEMORIES_PER_ACTOR:
        return None
    overflow = active_count - MAX_MEMORIES_PER_ACTOR + 1
    victims = conn.execute(
        """
        SELECT id FROM copilot_memories
        WHERE actor_role = ? AND actor_id = ? AND active = 1 AND deleted_at IS NULL AND source = 'auto'
        ORDER BY updated_at ASC, created_at ASC
        LIMIT ?
        """,
        (actor.role, int(actor.user_id), overflow),
    ).fetchall()
    if len(victims) < overflow:
        if src == "auto":
            return f"Memory limit ({MAX_MEMORIES_PER_ACTOR}) reached with saved manual preferences. Remove an old memory first."
        if not victims:
            return f"You already have {MAX_MEMORIES_PER_ACTOR} saved memories. Delete one in Memory Manager to add another."
    now = _now_iso()
    for v in victims:
        conn.execute(
            "UPDATE copilot_memories SET active = 0, deleted_at = ?, updated_at = ? WHERE id = ?",
            (now, now, v["id"]),
        )
    return None


def save_memory(
    conn: sqlite3.Connection,
    actor: ActorContext,
    *,
    category: str = "general",
    content: str,
    source: str = "auto",
) -> Dict[str, Any]:
    ensure_copilot_memory_tables(conn)
    cleaned, err = scrub_memory_content(content)
    if err or not cleaned:
        return {"ok": False, "error": err or "Invalid memory content."}

    cat = _normalize_category(category)
    src = _normalize_source(source)
    now = _now_iso()

    existing = conn.execute(
        """
        SELECT id, category, content, source, active, created_at, updated_at
        FROM copilot_memories
        WHERE actor_role = ? AND actor_id = ? AND lower(content) = lower(?) AND deleted_at IS NULL
        LIMIT 1
        """,
        (actor.role, int(actor.user_id), cleaned),
    ).fetchone()
    if existing:
        if int(existing["active"] or 0) == 0:
            slot_err = _ensure_active_memory_slot(conn, actor, src)
            if slot_err:
                return {"ok": False, "error": slot_err}
        new_src = src if src in ("manual", "explicit") else str(existing["source"] or src)
        conn.execute(
            """
            UPDATE copilot_memories
            SET category = ?, content = ?, source = ?, active = 1, deleted_at = NULL, updated_at = ?
            WHERE id = ?
            """,
            (cat, cleaned, new_src, now, existing["id"]),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, category, content, source, active, created_at, updated_at FROM copilot_memories WHERE id = ?",
            (existing["id"],),
        ).fetchone()
        return {"ok": True, "deduped": True, "memory": _row_to_memory(row)}

    # Enforce 30-item cap: evict oldest auto memory first, keeping manual/explicit items intact.
    slot_err = _ensure_active_memory_slot(conn, actor, src)
    if slot_err:
        return {"ok": False, "error": slot_err}

    mid = str(uuid.uuid4())
    conn.execute(
        """
        INSERT INTO copilot_memories (id, actor_role, actor_id, category, content, source, active, created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, NULL)
        """,
        (mid, actor.role, int(actor.user_id), cat, cleaned, src, now, now),
    )
    conn.commit()
    row = conn.execute(
        "SELECT id, category, content, source, active, created_at, updated_at FROM copilot_memories WHERE id = ?",
        (mid,),
    ).fetchone()
    return {"ok": True, "deduped": False, "memory": _row_to_memory(row)}


def update_memory(
    conn: sqlite3.Connection,
    actor: ActorContext,
    memory_id: str,
    *,
    content: Optional[str] = None,
    category: Optional[str] = None,
    active: Optional[bool] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    ensure_copilot_memory_tables(conn)
    mid = str(memory_id or "").strip()
    if not mid:
        return None, "Memory ID is required."
    existing = conn.execute(
        """
        SELECT id, category, content, source, active, created_at, updated_at
        FROM copilot_memories
        WHERE id = ? AND actor_role = ? AND actor_id = ? AND deleted_at IS NULL
        """,
        (mid, actor.role, int(actor.user_id)),
    ).fetchone()
    if not existing:
        return None, "Memory not found."

    new_content = str(existing["content"])
    if content is not None:
        cleaned, err = scrub_memory_content(content)
        if err or not cleaned:
            return None, err or "Invalid memory content."
        new_content = cleaned
    new_cat = _normalize_category(category) if category is not None else str(existing["category"])
    new_active = (1 if active else 0) if active is not None else int(existing["active"])
    if new_active == 1 and int(existing["active"] or 0) == 0:
        slot_err = _ensure_active_memory_slot(conn, actor, "manual")
        if slot_err:
            return None, slot_err
    now = _now_iso()
    conn.execute(
        """
        UPDATE copilot_memories
        SET content = ?, category = ?, active = ?, source = CASE WHEN source = 'auto' THEN 'manual' ELSE source END, updated_at = ?
        WHERE id = ? AND actor_role = ? AND actor_id = ? AND deleted_at IS NULL
        """,
        (new_content, new_cat, new_active, now, mid, actor.role, int(actor.user_id)),
    )
    conn.commit()
    row = conn.execute(
        "SELECT id, category, content, source, active, created_at, updated_at FROM copilot_memories WHERE id = ?",
        (mid,),
    ).fetchone()
    return _row_to_memory(row), None


def delete_memory(
    conn: sqlite3.Connection,
    actor: ActorContext,
    *,
    memory_id: str = "",
    query: str = "",
    delete_all: bool = False,
) -> Dict[str, Any]:
    ensure_copilot_memory_tables(conn)
    now = _now_iso()
    if delete_all:
        cur = conn.execute(
            """
            UPDATE copilot_memories
            SET active = 0, deleted_at = ?, updated_at = ?
            WHERE actor_role = ? AND actor_id = ? AND deleted_at IS NULL
            """,
            (now, now, actor.role, int(actor.user_id)),
        )
        conn.commit()
        return {"ok": True, "deleted_count": int(cur.rowcount or 0), "deleted": []}

    mid = str(memory_id or "").strip()
    if mid:
        row = conn.execute(
            "SELECT id, category, content FROM copilot_memories WHERE id = ? AND actor_role = ? AND actor_id = ? AND deleted_at IS NULL",
            (mid, actor.role, int(actor.user_id)),
        ).fetchone()
        if not row:
            return {"ok": False, "error": "Memory not found.", "deleted_count": 0, "deleted": []}
        conn.execute(
            """
            UPDATE copilot_memories
            SET active = 0, deleted_at = ?, updated_at = ?
            WHERE id = ? AND actor_role = ? AND actor_id = ? AND deleted_at IS NULL
            """,
            (now, now, mid, actor.role, int(actor.user_id)),
        )
        conn.commit()
        return {
            "ok": True,
            "deleted_count": 1,
            "deleted": [{"id": str(row["id"]), "category": str(row["category"]), "content": str(row["content"])}],
        }

    q = str(query or "").strip().lower()
    if q:
        rows = conn.execute(
            """
            SELECT id, category, content FROM copilot_memories
            WHERE actor_role = ? AND actor_id = ? AND deleted_at IS NULL
            ORDER BY updated_at DESC
            """,
            (actor.role, int(actor.user_id)),
        ).fetchall()
        matched = [r for r in rows if q in str(r["content"] or "").lower() or q in str(r["category"] or "").lower()]
        if not matched:
            tokens = [t for t in re.split(r"\W+", q) if len(t) >= 3]
            if tokens:
                matched = [
                    r for r in rows
                    if any(tok in str(r["content"] or "").lower() for tok in tokens)
                ]
        if not matched:
            return {"ok": False, "error": "No matching saved memory found.", "deleted_count": 0, "deleted": []}
        deleted_items = []
        for r in matched[:5]:
            conn.execute(
                "UPDATE copilot_memories SET active = 0, deleted_at = ?, updated_at = ? WHERE id = ?",
                (now, now, r["id"]),
            )
            deleted_items.append({"id": str(r["id"]), "category": str(r["category"]), "content": str(r["content"])})
        conn.commit()
        return {"ok": True, "deleted_count": len(deleted_items), "deleted": deleted_items}

    return {"ok": False, "error": "Provide a memory ID or keyword to delete.", "deleted_count": 0, "deleted": []}


def _sanitize_working_state(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    out: Dict[str, Any] = {}
    for int_k in ("active_exam_id", "active_section_id", "active_student_id"):
        v = _safe_pos_int(raw.get(int_k))
        if v is not None:
            out[int_k] = v
    for str_k, lim in (
        ("active_exam_name", 120),
        ("active_section_name", 80),
        ("active_student_name", 100),
        ("active_class", 60),
        ("last_upload_filename", 120),
        ("last_topic", 120),
        ("updated_at", 40),
    ):
        v = str(raw.get(str_k) or "").strip()
        if v:
            out[str_k] = v[:lim]
    if isinstance(raw.get("recent_created_exams"), list):
        exams_clean = []
        for item in raw["recent_created_exams"][-5:]:
            if isinstance(item, dict) and str(item.get("name") or "").strip():
                exams_clean.append(
                    {
                        "id": _safe_pos_int(item.get("id")),
                        "name": str(item.get("name") or "").strip()[:120],
                        "section_id": _safe_pos_int(item.get("section_id")),
                        "section_name": str(item.get("section_name") or "Section A").strip()[:80],
                    }
                )
        if exams_clean:
            out["recent_created_exams"] = exams_clean
    if isinstance(raw.get("recent_actions"), list):
        acts_clean = []
        for a in raw["recent_actions"][-6:]:
            if isinstance(a, dict) and str(a.get("action_type") or "").strip():
                acts_clean.append(
                    {
                        "action_type": str(a.get("action_type") or "").strip()[:60],
                        "summary": str(a.get("summary") or "").strip()[:160],
                        "at": str(a.get("at") or "")[:40],
                    }
                )
        if acts_clean:
            out["recent_actions"] = acts_clean
    return out


def get_thread_working_state(
    conn: sqlite3.Connection,
    actor: ActorContext,
    thread_id: str,
) -> Dict[str, Any]:
    ensure_copilot_memory_tables(conn)
    tid = str(thread_id or "").strip()
    if not tid or not _table_exists(conn, "copilot_threads"):
        return {}
    row = conn.execute(
        "SELECT working_state_json FROM copilot_threads WHERE id = ? AND actor_role = ? AND actor_id = ?",
        (tid, actor.role, int(actor.user_id)),
    ).fetchone()
    if not row:
        return {}
    try:
        parsed = json.loads(row["working_state_json"] or "{}")
    except Exception:
        parsed = {}
    return _sanitize_working_state(parsed)


def merge_thread_working_state(
    conn: sqlite3.Connection,
    actor: ActorContext,
    thread_id: str,
    patch: Dict[str, Any],
) -> Dict[str, Any]:
    ensure_copilot_memory_tables(conn)
    tid = str(thread_id or "").strip()
    if not tid or not isinstance(patch, dict) or not _table_exists(conn, "copilot_threads"):
        return {}
    cur = get_thread_working_state(conn, actor, tid)
    merged = dict(cur)
    prev_eid = cur.get("active_exam_id")
    next_eid = _safe_pos_int(patch.get("active_exam_id"))
    if next_eid and prev_eid and next_eid != prev_eid:
        merged.pop("active_section_id", None)
        merged.pop("active_section_name", None)
    for k, v in patch.items():
        if k in ("active_section_id", "active_section_name") and (v is None or v == ""):
            merged.pop(k, None)
            continue
        if v is None or v == "":
            continue
        if k == "append_created_exam" and isinstance(v, dict):
            lst = list(merged.get("recent_created_exams") or [])
            lst = [x for x in lst if x.get("id") != _safe_pos_int(v.get("id"))]
            lst.append(v)
            merged["recent_created_exams"] = lst[-5:]
        elif k == "append_action" and isinstance(v, dict):
            lst = list(merged.get("recent_actions") or [])
            lst.append(v)
            merged["recent_actions"] = lst[-6:]
        else:
            merged[k] = v
    merged["updated_at"] = _now_iso()
    clean = _sanitize_working_state(merged)
    conn.execute(
        """
        UPDATE copilot_threads
        SET working_state_json = ?
        WHERE id = ? AND actor_role = ? AND actor_id = ?
        """,
        (json.dumps(clean, ensure_ascii=False), tid, actor.role, int(actor.user_id)),
    )
    conn.commit()
    return clean


MAX_UNDO_SNAPSHOTS_PER_ACTOR = 10
MAX_UNDO_SNAPSHOT_BYTES = 2 * 1024 * 1024


def save_undo_snapshot(
    conn: sqlite3.Connection,
    actor: ActorContext,
    action_type: str,
    payload: Dict[str, Any],
    *,
    ttl_sec: int = 1800,
) -> str:
    """Persist a single-use actor-bound undo snapshot and return its opaque snapshot_id."""
    ensure_copilot_memory_tables(conn)
    serialized = json.dumps(payload, ensure_ascii=False)
    if len(serialized.encode("utf-8")) > MAX_UNDO_SNAPSHOT_BYTES:
        raise ValueError("Undo snapshot exceeds maximum allowed size (2 MB).")
    now = int(time.time())
    # Opportunistic cleanup of expired snapshots
    try:
        conn.execute("DELETE FROM copilot_undo_snapshots WHERE expires_at <= ?", (now,))
    except Exception:
        pass
    # Keep at most MAX_UNDO_SNAPSHOTS_PER_ACTOR - 1 existing rows for this actor before inserting
    try:
        excess = conn.execute(
            """
            SELECT id FROM copilot_undo_snapshots
            WHERE actor_role = ? AND actor_id = ?
            ORDER BY created_at DESC, rowid DESC
            LIMIT -1 OFFSET ?
            """,
            (actor.role, int(actor.user_id), MAX_UNDO_SNAPSHOTS_PER_ACTOR - 1),
        ).fetchall()
        for row in excess:
            conn.execute("DELETE FROM copilot_undo_snapshots WHERE id = ?", (row["id"],))
    except Exception:
        pass
    sid = f"usnap_{secrets.token_hex(12)}"
    expires_at = now + int(ttl_sec)
    conn.execute(
        """
        INSERT INTO copilot_undo_snapshots (id, actor_role, actor_id, action_type, payload_json, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            sid,
            actor.role,
            int(actor.user_id),
            str(action_type or "").strip()[:80],
            serialized,
            now,
            expires_at,
        ),
    )
    conn.commit()
    return sid


def consume_undo_snapshot(
    conn: sqlite3.Connection,
    actor: ActorContext,
    snapshot_id: str,
    action_type: str,
) -> Optional[Dict[str, Any]]:
    """Atomically verify actor, action_type, and TTL, then consume and delete the snapshot."""
    ensure_copilot_memory_tables(conn)
    sid = str(snapshot_id or "").strip()
    atype = str(action_type or "").strip()[:80]
    if not sid:
        return None
    now = int(time.time())
    row = conn.execute(
        """
        SELECT id, payload_json, expires_at
        FROM copilot_undo_snapshots
        WHERE id = ? AND actor_role = ? AND actor_id = ? AND action_type = ?
        LIMIT 1
        """,
        (sid, actor.role, int(actor.user_id), atype),
    ).fetchone()
    if not row:
        return None
    if int(row["expires_at"] or 0) <= now:
        conn.execute("DELETE FROM copilot_undo_snapshots WHERE id = ?", (sid,))
        conn.commit()
        return None
    cur = conn.execute(
        "DELETE FROM copilot_undo_snapshots WHERE id = ? AND actor_role = ? AND actor_id = ? AND action_type = ?",
        (sid, actor.role, int(actor.user_id), atype),
    )
    conn.commit()
    if int(cur.rowcount or 0) != 1:
        return None
    try:
        data = json.loads(row["payload_json"] or "{}")
        return data if isinstance(data, dict) else None
    except Exception:
        return None


# ---------------------------------------------------------------------------
# v2.17.0: School Style Playbooks (Admin CRUD, Teacher read-only)
# ---------------------------------------------------------------------------


def _row_to_playbook(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": str(row["id"]),
        "category": str(row["category"] or "general"),
        "content": str(row["content"] or ""),
        "active": bool(int(row["active"] or 0)),
        "created_at": str(row["created_at"] or ""),
        "updated_at": str(row["updated_at"] or ""),
    }


def list_school_playbooks(
    conn: sqlite3.Connection,
    *,
    active_only: bool = False,
) -> List[Dict[str, Any]]:
    ensure_copilot_memory_tables(conn)
    if active_only:
        rows = conn.execute(
            """
            SELECT id, category, content, active, created_at, updated_at
            FROM copilot_school_playbooks
            WHERE active = 1 AND deleted_at IS NULL
            ORDER BY updated_at DESC, created_at DESC
            LIMIT ?
            """,
            (MAX_PLAYBOOKS_PER_SCHOOL,),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT id, category, content, active, created_at, updated_at
            FROM copilot_school_playbooks
            WHERE deleted_at IS NULL
            ORDER BY active DESC, updated_at DESC, created_at DESC
            LIMIT 40
            """
        ).fetchall()
    return [_row_to_playbook(r) for r in rows]


def save_school_playbook(
    conn: sqlite3.Connection,
    *,
    category: str = "general",
    content: str,
) -> Dict[str, Any]:
    ensure_copilot_memory_tables(conn)
    cleaned, err = scrub_memory_content(content)
    if err or not cleaned:
        return {"ok": False, "error": err or "Invalid playbook rule."}
    cat = _normalize_category(category)
    now = _now_iso()

    existing = conn.execute(
        """
        SELECT id, category, content, active, created_at, updated_at
        FROM copilot_school_playbooks
        WHERE lower(content) = lower(?) AND deleted_at IS NULL
        LIMIT 1
        """,
        (cleaned,),
    ).fetchone()
    if existing:
        if int(existing["active"] or 0) == 0:
            active_count = int(
                conn.execute(
                    "SELECT COUNT(*) AS c FROM copilot_school_playbooks WHERE active = 1 AND deleted_at IS NULL"
                ).fetchone()["c"]
                or 0
            )
            if active_count >= MAX_PLAYBOOKS_PER_SCHOOL:
                return {
                    "ok": False,
                    "error": f"School Playbook limit ({MAX_PLAYBOOKS_PER_SCHOOL}) reached. Delete or pause a rule first.",
                }
        conn.execute(
            """
            UPDATE copilot_school_playbooks
            SET category = ?, content = ?, active = 1, deleted_at = NULL, updated_at = ?
            WHERE id = ?
            """,
            (cat, cleaned, now, existing["id"]),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, category, content, active, created_at, updated_at FROM copilot_school_playbooks WHERE id = ?",
            (existing["id"],),
        ).fetchone()
        return {"ok": True, "deduped": True, "playbook": _row_to_playbook(row)}

    active_count = int(
        conn.execute(
            "SELECT COUNT(*) AS c FROM copilot_school_playbooks WHERE active = 1 AND deleted_at IS NULL"
        ).fetchone()["c"]
        or 0
    )
    if active_count >= MAX_PLAYBOOKS_PER_SCHOOL:
        return {
            "ok": False,
            "error": f"School Playbook limit ({MAX_PLAYBOOKS_PER_SCHOOL}) reached. Delete or pause a rule first.",
        }

    pid = str(uuid.uuid4())
    conn.execute(
        """
        INSERT INTO copilot_school_playbooks (id, category, content, active, created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, 1, ?, ?, NULL)
        """,
        (pid, cat, cleaned, now, now),
    )
    conn.commit()
    row = conn.execute(
        "SELECT id, category, content, active, created_at, updated_at FROM copilot_school_playbooks WHERE id = ?",
        (pid,),
    ).fetchone()
    return {"ok": True, "deduped": False, "playbook": _row_to_playbook(row)}


def update_school_playbook(
    conn: sqlite3.Connection,
    playbook_id: str,
    *,
    content: Optional[str] = None,
    category: Optional[str] = None,
    active: Optional[bool] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    ensure_copilot_memory_tables(conn)
    pid = str(playbook_id or "").strip()
    if not pid:
        return None, "Playbook ID is required."
    existing = conn.execute(
        """
        SELECT id, category, content, active, created_at, updated_at
        FROM copilot_school_playbooks
        WHERE id = ? AND deleted_at IS NULL
        """,
        (pid,),
    ).fetchone()
    if not existing:
        return None, "Playbook rule not found."

    new_content = str(existing["content"])
    if content is not None:
        cleaned, err = scrub_memory_content(content)
        if err or not cleaned:
            return None, err or "Invalid playbook rule."
        new_content = cleaned
    new_cat = _normalize_category(category) if category is not None else str(existing["category"])
    new_active = (1 if active else 0) if active is not None else int(existing["active"])
    if new_active == 1 and int(existing["active"] or 0) == 0:
        active_count = int(
            conn.execute(
                "SELECT COUNT(*) AS c FROM copilot_school_playbooks WHERE active = 1 AND deleted_at IS NULL"
            ).fetchone()["c"]
            or 0
        )
        if active_count >= MAX_PLAYBOOKS_PER_SCHOOL:
            return None, f"School Playbook limit ({MAX_PLAYBOOKS_PER_SCHOOL}) reached. Delete or pause a rule first."
    now = _now_iso()
    conn.execute(
        """
        UPDATE copilot_school_playbooks
        SET content = ?, category = ?, active = ?, updated_at = ?
        WHERE id = ? AND deleted_at IS NULL
        """,
        (new_content, new_cat, new_active, now, pid),
    )
    conn.commit()
    row = conn.execute(
        "SELECT id, category, content, active, created_at, updated_at FROM copilot_school_playbooks WHERE id = ?",
        (pid,),
    ).fetchone()
    return _row_to_playbook(row), None


def delete_school_playbook(conn: sqlite3.Connection, playbook_id: str) -> Dict[str, Any]:
    ensure_copilot_memory_tables(conn)
    pid = str(playbook_id or "").strip()
    if not pid:
        return {"ok": False, "error": "Playbook ID is required.", "deleted_count": 0}
    row = conn.execute(
        "SELECT id, category, content FROM copilot_school_playbooks WHERE id = ? AND deleted_at IS NULL",
        (pid,),
    ).fetchone()
    if not row:
        return {"ok": False, "error": "Playbook rule not found.", "deleted_count": 0}
    now = _now_iso()
    conn.execute(
        "UPDATE copilot_school_playbooks SET active = 0, deleted_at = ?, updated_at = ? WHERE id = ?",
        (now, now, pid),
    )
    conn.commit()
    return {"ok": True, "deleted_count": 1}


# ---------------------------------------------------------------------------
# v2.17.0: Saved Prompt Templates (Actor-scoped, cap 12)
# ---------------------------------------------------------------------------


def scrub_saved_prompt(raw_title: Any, raw_prompt: Any) -> Tuple[Optional[str], Optional[str], Optional[str]]:
    """Validate and clean a saved prompt template title and body."""
    title = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", str(raw_title or ""))
    title = title.replace("\u2014", " - ").replace("\u2013", " - ")
    title = re.sub(r"&(?:m|n)dash;", " - ", title, flags=re.IGNORECASE)
    title = _VENDOR_RE.sub("CogniTara AI", title)
    title = re.sub(r"\s+", " ", title).strip()

    prompt = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", str(raw_prompt or ""))
    prompt = prompt.replace("\u2014", " - ").replace("\u2013", " - ")
    prompt = re.sub(r"&(?:m|n)dash;", " - ", prompt, flags=re.IGNORECASE)
    prompt = _VENDOR_RE.sub("CogniTara AI", prompt)
    prompt = re.sub(r"\s+", " ", prompt).strip()

    if len(title) < 2:
        return None, None, "Prompt title is too short (minimum 2 characters)."
    if len(title) > MAX_SAVED_PROMPT_TITLE_CHARS:
        title = title[:MAX_SAVED_PROMPT_TITLE_CHARS].rstrip(" ,;:-")
    if len(prompt) < 3:
        return None, None, "Prompt text is too short (minimum 3 characters)."
    if len(prompt) > MAX_SAVED_PROMPT_CHARS:
        prompt = prompt[:MAX_SAVED_PROMPT_CHARS].rstrip(" ,;:-")
    if _PROMPT_INJECTION_RE.search(title) or _PROMPT_INJECTION_RE.search(prompt):
        return None, None, "Saved prompt cannot contain instruction-override or role-escalation text."
    if _SECRET_OR_PII_RE.search(title) or _SECRET_OR_PII_RE.search(prompt):
        return None, None, "Saved prompt cannot store API keys, tokens, passwords, emails, or phone numbers."
    return title, prompt, None


def _row_to_saved_prompt(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": str(row["id"]),
        "title": str(row["title"] or ""),
        "prompt": str(row["prompt"] or ""),
        "created_at": str(row["created_at"] or ""),
        "updated_at": str(row["updated_at"] or ""),
    }


def list_saved_prompts(conn: sqlite3.Connection, actor: ActorContext) -> List[Dict[str, Any]]:
    ensure_copilot_memory_tables(conn)
    rows = conn.execute(
        """
        SELECT id, title, prompt, created_at, updated_at
        FROM copilot_saved_prompts
        WHERE actor_role = ? AND actor_id = ? AND deleted_at IS NULL
        ORDER BY updated_at DESC, created_at DESC
        LIMIT ?
        """,
        (actor.role, int(actor.user_id), MAX_SAVED_PROMPTS_PER_ACTOR),
    ).fetchall()
    return [_row_to_saved_prompt(r) for r in rows]


def save_saved_prompt(
    conn: sqlite3.Connection,
    actor: ActorContext,
    *,
    title: str,
    prompt: str,
) -> Dict[str, Any]:
    ensure_copilot_memory_tables(conn)
    clean_title, clean_prompt, err = scrub_saved_prompt(title, prompt)
    if err or not clean_title or not clean_prompt:
        return {"ok": False, "error": err or "Invalid saved prompt."}
    now = _now_iso()

    existing = conn.execute(
        """
        SELECT id FROM copilot_saved_prompts
        WHERE actor_role = ? AND actor_id = ? AND lower(title) = lower(?) AND deleted_at IS NULL
        LIMIT 1
        """,
        (actor.role, int(actor.user_id), clean_title),
    ).fetchone()
    if existing:
        conn.execute(
            """
            UPDATE copilot_saved_prompts
            SET title = ?, prompt = ?, updated_at = ?
            WHERE id = ?
            """,
            (clean_title, clean_prompt, now, existing["id"]),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, title, prompt, created_at, updated_at FROM copilot_saved_prompts WHERE id = ?",
            (existing["id"],),
        ).fetchone()
        return {"ok": True, "deduped": True, "saved_prompt": _row_to_saved_prompt(row)}

    cnt = int(
        conn.execute(
            "SELECT COUNT(*) AS c FROM copilot_saved_prompts WHERE actor_role = ? AND actor_id = ? AND deleted_at IS NULL",
            (actor.role, int(actor.user_id)),
        ).fetchone()["c"]
        or 0
    )
    if cnt >= MAX_SAVED_PROMPTS_PER_ACTOR:
        return {
            "ok": False,
            "error": f"You already have {MAX_SAVED_PROMPTS_PER_ACTOR} saved prompts. Delete one to add another.",
        }

    sp_id = str(uuid.uuid4())
    conn.execute(
        """
        INSERT INTO copilot_saved_prompts (id, actor_role, actor_id, title, prompt, created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
        """,
        (sp_id, actor.role, int(actor.user_id), clean_title, clean_prompt, now, now),
    )
    conn.commit()
    row = conn.execute(
        "SELECT id, title, prompt, created_at, updated_at FROM copilot_saved_prompts WHERE id = ?",
        (sp_id,),
    ).fetchone()
    return {"ok": True, "deduped": False, "saved_prompt": _row_to_saved_prompt(row)}


def update_saved_prompt(
    conn: sqlite3.Connection,
    actor: ActorContext,
    prompt_id: str,
    *,
    title: Optional[str] = None,
    prompt: Optional[str] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    ensure_copilot_memory_tables(conn)
    sp_id = str(prompt_id or "").strip()
    if not sp_id:
        return None, "Saved prompt ID is required."
    existing = conn.execute(
        """
        SELECT id, title, prompt, created_at, updated_at
        FROM copilot_saved_prompts
        WHERE id = ? AND actor_role = ? AND actor_id = ? AND deleted_at IS NULL
        """,
        (sp_id, actor.role, int(actor.user_id)),
    ).fetchone()
    if not existing:
        return None, "Saved prompt not found."
    raw_t = title if title is not None else str(existing["title"])
    raw_p = prompt if prompt is not None else str(existing["prompt"])
    clean_title, clean_prompt, err = scrub_saved_prompt(raw_t, raw_p)
    if err or not clean_title or not clean_prompt:
        return None, err or "Invalid saved prompt."
    now = _now_iso()
    conn.execute(
        """
        UPDATE copilot_saved_prompts
        SET title = ?, prompt = ?, updated_at = ?
        WHERE id = ? AND actor_role = ? AND actor_id = ? AND deleted_at IS NULL
        """,
        (clean_title, clean_prompt, now, sp_id, actor.role, int(actor.user_id)),
    )
    conn.commit()
    row = conn.execute(
        "SELECT id, title, prompt, created_at, updated_at FROM copilot_saved_prompts WHERE id = ?",
        (sp_id,),
    ).fetchone()
    return _row_to_saved_prompt(row), None


def delete_saved_prompt(conn: sqlite3.Connection, actor: ActorContext, prompt_id: str) -> Dict[str, Any]:
    ensure_copilot_memory_tables(conn)
    sp_id = str(prompt_id or "").strip()
    if not sp_id:
        return {"ok": False, "error": "Saved prompt ID is required.", "deleted_count": 0}
    row = conn.execute(
        "SELECT id FROM copilot_saved_prompts WHERE id = ? AND actor_role = ? AND actor_id = ? AND deleted_at IS NULL",
        (sp_id, actor.role, int(actor.user_id)),
    ).fetchone()
    if not row:
        return {"ok": False, "error": "Saved prompt not found.", "deleted_count": 0}
    now = _now_iso()
    conn.execute(
        "UPDATE copilot_saved_prompts SET deleted_at = ?, updated_at = ? WHERE id = ?",
        (now, now, sp_id),
    )
    conn.commit()
    return {"ok": True, "deleted_count": 1}


# ---------------------------------------------------------------------------
# v2.17.0: Two-Way Desktop <-> Cloud Last-Write-Wins (LWW) + Tombstone Sync
# ---------------------------------------------------------------------------


def _parse_iso_epoch(raw: Any) -> float:
    s = str(raw or "").strip()
    if not s:
        return 0.0
    try:
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    except Exception:
        return 0.0


def _record_lww_ts(row: Dict[str, Any]) -> float:
    return max(
        _parse_iso_epoch(row.get("updated_at")),
        _parse_iso_epoch(row.get("deleted_at")),
        _parse_iso_epoch(row.get("created_at")),
    )


def merge_copilot_records_lww(
    local_rows: Sequence[Dict[str, Any]],
    remote_rows: Sequence[Dict[str, Any]],
    *,
    key_fields: Tuple[str, ...] = ("id",),
) -> List[Dict[str, Any]]:
    """
    Pure Last-Write-Wins (LWW) merge preserving deleted_at tombstones.
    - Strictly newer updated_at/deleted_at wins (prevents stale active rows resurrecting tombstones,
      while allowing a newer edit after T2 to cleanly win).
    - On equal timestamps, a tombstone wins so deletes are never dropped silently.
    """
    merged: Dict[Tuple[str, ...], Dict[str, Any]] = {}

    def _make_key(r: Dict[str, Any]) -> Optional[Tuple[str, ...]]:
        parts: List[str] = []
        for f in key_fields:
            val = r.get(f)
            if val is None or str(val).strip() == "":
                return None
            if f == "id":
                parts.append(to_sync_uuid(val))
            else:
                parts.append(str(val).strip().lower())
        return tuple(parts)

    def _normalize_row(r: Dict[str, Any]) -> Dict[str, Any]:
        out = dict(r)
        if "id" in out and out["id"] is not None:
            out["id"] = to_sync_uuid(out["id"])
        del_at = out.get("deleted_at")
        if del_at is not None and str(del_at).strip() == "":
            del_at = None
        out["deleted_at"] = str(del_at).strip() if del_at is not None else None
        if "active" in out:
            out["active"] = False if out["deleted_at"] else bool(out["active"])
        return out

    for src in (local_rows or []):
        if not isinstance(src, dict):
            continue
        k = _make_key(src)
        if k is not None:
            merged[k] = _normalize_row(src)

    for rem in (remote_rows or []):
        if not isinstance(rem, dict):
            continue
        k = _make_key(rem)
        if k is None:
            continue
        norm_rem = _normalize_row(rem)
        if k not in merged:
            merged[k] = norm_rem
            continue
        cur = merged[k]
        cur_ts = _record_lww_ts(cur)
        rem_ts = _record_lww_ts(norm_rem)
        if rem_ts > cur_ts:
            merged[k] = norm_rem
        elif rem_ts == cur_ts and norm_rem.get("deleted_at") and not cur.get("deleted_at"):
            merged[k] = norm_rem

    return list(merged.values())


def merge_copilot_sync_delta_into_sqlite(
    conn: sqlite3.Connection,
    delta: Dict[str, Any],
    *,
    teacher_map: Optional[Dict[int, int]] = None,
) -> Dict[str, int]:
    """
    Apply Online Portal Copilot delta arrays (`copilot_memories`, `copilot_actor_prefs`,
    `copilot_school_playbooks`, `copilot_saved_prompts`) into local SQLite via LWW + tombstones.
    """
    ensure_copilot_memory_tables(conn)
    tmap = teacher_map or {}
    now = _now_iso()

    def _map_actor_id(role: str, raw_id: Any) -> Optional[int]:
        oid = _safe_pos_int(raw_id)
        if oid is None:
            return None
        if role == "teacher":
            return int(tmap.get(oid, oid))
        return oid

    # 1. copilot_memories
    rem_mems_raw = delta.get("copilot_memories") or []
    merged_memories = 0
    if isinstance(rem_mems_raw, list) and rem_mems_raw:
        local_mem_rows = [
            {
                "id": to_sync_uuid(r["id"]),
                "orig_id": str(r["id"]),
                "actor_role": str(r["actor_role"]),
                "actor_id": int(r["actor_id"]),
                "category": str(r["category"] or "general"),
                "content": str(r["content"] or ""),
                "source": str(r["source"] or "auto"),
                "active": bool(int(r["active"] or 0)),
                "created_at": str(r["created_at"] or now),
                "updated_at": str(r["updated_at"] or now),
                "deleted_at": r["deleted_at"],
            }
            for r in conn.execute(
                "SELECT id, actor_role, actor_id, category, content, source, active, created_at, updated_at, deleted_at FROM copilot_memories"
            ).fetchall()
        ]
        orig_id_by_uuid = {r["id"]: r["orig_id"] for r in local_mem_rows}
        rem_mems: List[Dict[str, Any]] = []
        for m in rem_mems_raw:
            if not isinstance(m, dict):
                continue
            role = "admin" if str(m.get("actor_role") or "").lower() == "admin" else "teacher"
            aid = _map_actor_id(role, m.get("actor_local_id") or m.get("actor_id"))
            if aid is None:
                continue
            del_at = m.get("deleted_at")
            cleaned, scrub_err = scrub_memory_content(m.get("content"))
            if scrub_err and not del_at:
                continue
            rem_mems.append(
                {
                    "id": to_sync_uuid(m.get("id")),
                    "actor_role": role,
                    "actor_id": aid,
                    "category": _normalize_category(m.get("category")),
                    "content": cleaned or str(m.get("content") or "")[:MAX_MEMORY_CHARS],
                    "source": _normalize_source(m.get("source")),
                    "active": False if del_at else bool(m.get("active", True)),
                    "created_at": str(m.get("created_at") or now),
                    "updated_at": str(m.get("updated_at") or now),
                    "deleted_at": str(del_at) if del_at else None,
                }
            )
        winners = merge_copilot_records_lww(local_mem_rows, rem_mems, key_fields=("id",))
        for w in winners:
            target_id = orig_id_by_uuid.get(w["id"], w["id"])
            conn.execute(
                """
                INSERT INTO copilot_memories (id, actor_role, actor_id, category, content, source, active, created_at, updated_at, deleted_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    category = excluded.category,
                    content = excluded.content,
                    source = excluded.source,
                    active = excluded.active,
                    updated_at = excluded.updated_at,
                    deleted_at = excluded.deleted_at
                """,
                (
                    target_id,
                    w["actor_role"],
                    int(w["actor_id"]),
                    w["category"],
                    w["content"],
                    w["source"],
                    1 if (w.get("active") and not w.get("deleted_at")) else 0,
                    str(w.get("created_at") or now),
                    str(w.get("updated_at") or now),
                    w.get("deleted_at"),
                ),
            )
            merged_memories += 1

    # 2. copilot_actor_prefs
    rem_prefs_raw = delta.get("copilot_actor_prefs") or []
    merged_actor_prefs = 0
    if isinstance(rem_prefs_raw, list) and rem_prefs_raw:
        local_prefs = [
            {
                "actor_role": str(r["actor_role"]),
                "actor_id": int(r["actor_id"]),
                "memory_enabled": bool(int(r["memory_enabled"] or 0)),
                "updated_at": str(r["updated_at"] or now),
            }
            for r in conn.execute(
                "SELECT actor_role, actor_id, memory_enabled, updated_at FROM copilot_actor_prefs"
            ).fetchall()
        ]
        rem_prefs: List[Dict[str, Any]] = []
        for p in rem_prefs_raw:
            if not isinstance(p, dict):
                continue
            role = "admin" if str(p.get("actor_role") or "").lower() == "admin" else "teacher"
            aid = _map_actor_id(role, p.get("actor_local_id") or p.get("actor_id"))
            if aid is None:
                continue
            rem_prefs.append(
                {
                    "actor_role": role,
                    "actor_id": aid,
                    "memory_enabled": bool(p.get("memory_enabled", True)),
                    "updated_at": str(p.get("updated_at") or now),
                }
            )
        winners = merge_copilot_records_lww(local_prefs, rem_prefs, key_fields=("actor_role", "actor_id"))
        for w in winners:
            conn.execute(
                """
                INSERT INTO copilot_actor_prefs (actor_role, actor_id, memory_enabled, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(actor_role, actor_id) DO UPDATE SET
                    memory_enabled = excluded.memory_enabled,
                    updated_at = excluded.updated_at
                """,
                (
                    w["actor_role"],
                    int(w["actor_id"]),
                    1 if w.get("memory_enabled", True) else 0,
                    str(w.get("updated_at") or now),
                ),
            )
            merged_actor_prefs += 1

    # 3. copilot_school_playbooks
    rem_pb_raw = delta.get("copilot_school_playbooks") or []
    merged_playbooks = 0
    if isinstance(rem_pb_raw, list) and rem_pb_raw:
        local_pbs = [
            {
                "id": to_sync_uuid(r["id"]),
                "category": str(r["category"] or "general"),
                "content": str(r["content"] or ""),
                "active": bool(int(r["active"] or 0)),
                "created_at": str(r["created_at"] or now),
                "updated_at": str(r["updated_at"] or now),
                "deleted_at": r["deleted_at"],
            }
            for r in conn.execute(
                "SELECT id, category, content, active, created_at, updated_at, deleted_at FROM copilot_school_playbooks"
            ).fetchall()
        ]
        rem_pbs: List[Dict[str, Any]] = []
        for pb in rem_pb_raw:
            if not isinstance(pb, dict):
                continue
            del_at = pb.get("deleted_at")
            cleaned, scrub_err = scrub_memory_content(pb.get("content"))
            if scrub_err and not del_at:
                continue
            rem_pbs.append(
                {
                    "id": to_sync_uuid(pb.get("id")),
                    "category": _normalize_category(pb.get("category")),
                    "content": cleaned or str(pb.get("content") or "")[:MAX_MEMORY_CHARS],
                    "active": False if del_at else bool(pb.get("active", True)),
                    "created_at": str(pb.get("created_at") or now),
                    "updated_at": str(pb.get("updated_at") or now),
                    "deleted_at": str(del_at) if del_at else None,
                }
            )
        winners = merge_copilot_records_lww(local_pbs, rem_pbs, key_fields=("id",))
        for w in winners:
            conn.execute(
                """
                INSERT INTO copilot_school_playbooks (id, category, content, active, created_at, updated_at, deleted_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    category = excluded.category,
                    content = excluded.content,
                    active = excluded.active,
                    updated_at = excluded.updated_at,
                    deleted_at = excluded.deleted_at
                """,
                (
                    w["id"],
                    w["category"],
                    w["content"],
                    1 if (w.get("active") and not w.get("deleted_at")) else 0,
                    str(w.get("created_at") or now),
                    str(w.get("updated_at") or now),
                    w.get("deleted_at"),
                ),
            )
            merged_playbooks += 1

    # 4. copilot_saved_prompts
    rem_sp_raw = delta.get("copilot_saved_prompts") or []
    merged_saved_prompts = 0
    if isinstance(rem_sp_raw, list) and rem_sp_raw:
        local_sps = [
            {
                "id": to_sync_uuid(r["id"]),
                "actor_role": str(r["actor_role"]),
                "actor_id": int(r["actor_id"]),
                "title": str(r["title"] or ""),
                "prompt": str(r["prompt"] or ""),
                "created_at": str(r["created_at"] or now),
                "updated_at": str(r["updated_at"] or now),
                "deleted_at": r["deleted_at"],
            }
            for r in conn.execute(
                "SELECT id, actor_role, actor_id, title, prompt, created_at, updated_at, deleted_at FROM copilot_saved_prompts"
            ).fetchall()
        ]
        rem_sps: List[Dict[str, Any]] = []
        for sp in rem_sp_raw:
            if not isinstance(sp, dict):
                continue
            role = "admin" if str(sp.get("actor_role") or "").lower() == "admin" else "teacher"
            aid = _map_actor_id(role, sp.get("actor_local_id") or sp.get("actor_id"))
            if aid is None:
                continue
            del_at = sp.get("deleted_at")
            ct, cp, scrub_err = scrub_saved_prompt(sp.get("title"), sp.get("prompt"))
            if scrub_err and not del_at:
                continue
            rem_sps.append(
                {
                    "id": to_sync_uuid(sp.get("id")),
                    "actor_role": role,
                    "actor_id": aid,
                    "title": ct or str(sp.get("title") or "")[:MAX_SAVED_PROMPT_TITLE_CHARS],
                    "prompt": cp or str(sp.get("prompt") or "")[:MAX_SAVED_PROMPT_CHARS],
                    "created_at": str(sp.get("created_at") or now),
                    "updated_at": str(sp.get("updated_at") or now),
                    "deleted_at": str(del_at) if del_at else None,
                }
            )
        winners = merge_copilot_records_lww(local_sps, rem_sps, key_fields=("id",))
        for w in winners:
            conn.execute(
                """
                INSERT INTO copilot_saved_prompts (id, actor_role, actor_id, title, prompt, created_at, updated_at, deleted_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    prompt = excluded.prompt,
                    updated_at = excluded.updated_at,
                    deleted_at = excluded.deleted_at
                """,
                (
                    w["id"],
                    w["actor_role"],
                    int(w["actor_id"]),
                    w["title"],
                    w["prompt"],
                    str(w.get("created_at") or now),
                    str(w.get("updated_at") or now),
                    w.get("deleted_at"),
                ),
            )
            merged_saved_prompts += 1

    return {
        "merged_memories": merged_memories,
        "merged_actor_prefs": merged_actor_prefs,
        "merged_playbooks": merged_playbooks,
        "merged_saved_prompts": merged_saved_prompts,
    }

