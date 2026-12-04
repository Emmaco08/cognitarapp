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
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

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
MAX_MEMORY_CHARS = 180
MIN_MEMORY_CHARS = 3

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


def ensure_copilot_memory_tables(conn: sqlite3.Connection) -> None:
    """Create memory, preference, and undo snapshot tables idempotently."""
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
            updated_at TEXT NOT NULL
        )
        """
    )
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
        cols = {
            r[1] if not isinstance(r, sqlite3.Row) else r["name"]
            for r in conn.execute("PRAGMA table_info(copilot_threads)").fetchall()
        }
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
            WHERE actor_role = ? AND actor_id = ? AND active = 1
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
            WHERE actor_role = ? AND actor_id = ?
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
            "SELECT COUNT(*) AS c FROM copilot_memories WHERE actor_role = ? AND actor_id = ? AND active = 1",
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
        WHERE actor_role = ? AND actor_id = ? AND active = 1 AND source = 'auto'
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
    for v in victims:
        conn.execute("DELETE FROM copilot_memories WHERE id = ?", (v["id"],))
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
        WHERE actor_role = ? AND actor_id = ? AND lower(content) = lower(?)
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
            SET category = ?, content = ?, source = ?, active = 1, updated_at = ?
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

    mid = f"mem_{secrets.token_hex(8)}"
    conn.execute(
        """
        INSERT INTO copilot_memories (id, actor_role, actor_id, category, content, source, active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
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
        WHERE id = ? AND actor_role = ? AND actor_id = ?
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
        WHERE id = ? AND actor_role = ? AND actor_id = ?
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
    if delete_all:
        cur = conn.execute(
            "DELETE FROM copilot_memories WHERE actor_role = ? AND actor_id = ?",
            (actor.role, int(actor.user_id)),
        )
        conn.commit()
        return {"ok": True, "deleted_count": int(cur.rowcount or 0), "deleted": []}

    mid = str(memory_id or "").strip()
    if mid:
        row = conn.execute(
            "SELECT id, category, content FROM copilot_memories WHERE id = ? AND actor_role = ? AND actor_id = ?",
            (mid, actor.role, int(actor.user_id)),
        ).fetchone()
        if not row:
            return {"ok": False, "error": "Memory not found.", "deleted_count": 0, "deleted": []}
        conn.execute(
            "DELETE FROM copilot_memories WHERE id = ? AND actor_role = ? AND actor_id = ?",
            (mid, actor.role, int(actor.user_id)),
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
            WHERE actor_role = ? AND actor_id = ?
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
            conn.execute("DELETE FROM copilot_memories WHERE id = ?", (r["id"],))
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
    for k, v in patch.items():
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
