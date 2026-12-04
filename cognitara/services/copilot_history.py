"""
Server-persisted Copilot Chat History & Feedback Store (Offline Studio SQLite).

Security invariants:
- Every query filters strictly by (actor_role, actor_id) resolved from the signed Flask session.
- Base64 image blobs are stripped from persisted patch/attachment metadata to keep SQLite lean.
- Retention caps enforce at most 100 threads per user (oldest unpinned auto-pruned) and 80 turns per thread.
"""

from __future__ import annotations

import copy
import hashlib
import json
import re
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Tuple

from cognitara.services.copilot_schemas import (
    ALLOWED_FEEDBACK_REASONS,
    is_generic_thread_title,
    normalize_thread_title,
    sanitize_feedback_text,
)
from cognitara.services.copilot_tools import ActorContext

MAX_THREADS_PER_USER = 100
MAX_MESSAGES_PER_THREAD = 80
_THREAD_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{8,64}$")
_ALLOWED_REASONS_SET = set(ALLOWED_FEEDBACK_REASONS)
_OUTBOX_FLUSH_LOCK = threading.Lock()


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _valid_id(raw: Any) -> Optional[str]:
    s = str(raw or "").strip()
    return s if _THREAD_ID_RE.match(s) else None


def auto_title_from_prompt(prompt: str) -> str:
    return normalize_thread_title("", fallback_prompt=prompt)


def _normalize_stored_followups(raw: Any) -> List[Dict[str, str]]:
    """Normalize both legacy string[] and v2.15.0 {label, prompt}[] follow-ups cleanly (max 2)."""
    if not isinstance(raw, list):
        return []
    out: List[Dict[str, str]] = []
    seen = set()
    for item in raw:
        if isinstance(item, dict):
            lbl = str(item.get("label") or item.get("text") or item.get("prompt") or "").strip()[:84]
            prm = str(item.get("prompt") or item.get("label") or "").strip()[:180]
        else:
            lbl = str(item or "").strip()[:84]
            prm = lbl
        if not lbl:
            continue
        k = lbl.lower()
        if k in seen:
            continue
        seen.add(k)
        out.append({"label": lbl, "prompt": prm or lbl})
        if len(out) >= 2:
            break
    return out


def _strip_heavy_base64(obj: Any) -> Any:
    """Recursively strip base64 data:image URIs before storing JSON snapshots in chat history."""
    if isinstance(obj, dict):
        out: Dict[str, Any] = {}
        for k, v in obj.items():
            if (
                k in ("image_data", "images", "data_url", "preview_url")
                and isinstance(v, str)
                and v.strip().lower().startswith("data:image/")
            ):
                out[k] = ""
            elif k == "images" and isinstance(v, list):
                out[k] = []
            else:
                out[k] = _strip_heavy_base64(v)
        return out
    if isinstance(obj, list):
        return [_strip_heavy_base64(x) for x in obj]
    if isinstance(obj, str) and obj.strip().lower().startswith("data:image/") and len(obj) > 256:
        return ""
    return obj


def _table_columns_set(conn: sqlite3.Connection, table_name: str) -> set:
    try:
        rows = conn.execute(f"PRAGMA table_info({table_name})").fetchall()
        return {str(r[1]) for r in rows}
    except Exception:
        return set()


def ensure_copilot_history_tables(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS copilot_threads (
            id TEXT PRIMARY KEY,
            actor_role TEXT NOT NULL,
            actor_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            pinned INTEGER NOT NULL DEFAULT 0,
            title_locked INTEGER NOT NULL DEFAULT 0,
            working_state_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS copilot_messages (
            id TEXT PRIMARY KEY,
            thread_id TEXT NOT NULL,
            turn_index INTEGER NOT NULL,
            prompt TEXT NOT NULL,
            reply_markdown TEXT NOT NULL,
            closing_question TEXT NOT NULL DEFAULT '',
            attachments_json TEXT NOT NULL DEFAULT '[]',
            tool_trace_json TEXT NOT NULL DEFAULT '[]',
            actions_json TEXT NOT NULL DEFAULT '[]',
            patch_json TEXT NOT NULL DEFAULT '',
            input_card_json TEXT NOT NULL DEFAULT '',
            plan_card_json TEXT NOT NULL DEFAULT '',
            visual_blocks_json TEXT NOT NULL DEFAULT '[]',
            printable_card_json TEXT NOT NULL DEFAULT '',
            memory_events_json TEXT NOT NULL DEFAULT '[]',
            post_followups_json TEXT NOT NULL DEFAULT '[]',
            followups_json TEXT NOT NULL DEFAULT '[]',
            followup_mode TEXT NOT NULL DEFAULT 'cards',
            feedback TEXT NOT NULL DEFAULT '',
            feedback_reasons_json TEXT NOT NULL DEFAULT '[]',
            feedback_comment TEXT NOT NULL DEFAULT '',
            revision INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            FOREIGN KEY (thread_id) REFERENCES copilot_threads(id) ON DELETE CASCADE
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS copilot_feedback_outbox (
            source_key TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            action TEXT NOT NULL DEFAULT 'upsert',
            attempts INTEGER NOT NULL DEFAULT 0,
            last_error TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    t_cols = _table_columns_set(conn, "copilot_threads")
    if "title_locked" not in t_cols:
        conn.execute("ALTER TABLE copilot_threads ADD COLUMN title_locked INTEGER NOT NULL DEFAULT 0")
    if "working_state_json" not in t_cols:
        conn.execute("ALTER TABLE copilot_threads ADD COLUMN working_state_json TEXT NOT NULL DEFAULT '{}'")
    m_cols = _table_columns_set(conn, "copilot_messages")
    if "revision" not in m_cols:
        conn.execute("ALTER TABLE copilot_messages ADD COLUMN revision INTEGER NOT NULL DEFAULT 1")
    if "followup_mode" not in m_cols:
        conn.execute("ALTER TABLE copilot_messages ADD COLUMN followup_mode TEXT NOT NULL DEFAULT 'cards'")
    if "feedback_reasons_json" not in m_cols:
        conn.execute("ALTER TABLE copilot_messages ADD COLUMN feedback_reasons_json TEXT NOT NULL DEFAULT '[]'")
    if "feedback_comment" not in m_cols:
        conn.execute("ALTER TABLE copilot_messages ADD COLUMN feedback_comment TEXT NOT NULL DEFAULT ''")
    if "input_card_json" not in m_cols:
        conn.execute("ALTER TABLE copilot_messages ADD COLUMN input_card_json TEXT NOT NULL DEFAULT ''")
    if "plan_card_json" not in m_cols:
        conn.execute("ALTER TABLE copilot_messages ADD COLUMN plan_card_json TEXT NOT NULL DEFAULT ''")
    if "visual_blocks_json" not in m_cols:
        conn.execute("ALTER TABLE copilot_messages ADD COLUMN visual_blocks_json TEXT NOT NULL DEFAULT '[]'")
    if "printable_card_json" not in m_cols:
        conn.execute("ALTER TABLE copilot_messages ADD COLUMN printable_card_json TEXT NOT NULL DEFAULT ''")
    if "memory_events_json" not in m_cols:
        conn.execute("ALTER TABLE copilot_messages ADD COLUMN memory_events_json TEXT NOT NULL DEFAULT '[]'")
    if "post_followups_json" not in m_cols:
        conn.execute("ALTER TABLE copilot_messages ADD COLUMN post_followups_json TEXT NOT NULL DEFAULT '[]'")
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_copilot_threads_owner ON copilot_threads(actor_role, actor_id, pinned DESC, updated_at DESC)"
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_copilot_messages_thread ON copilot_messages(thread_id, turn_index ASC)"
    )
    conn.commit()


def _prune_old_threads(conn: sqlite3.Connection, actor: ActorContext) -> None:
    rows = conn.execute(
        """
        SELECT id, pinned FROM copilot_threads
        WHERE actor_role = ? AND actor_id = ?
        ORDER BY pinned DESC, updated_at DESC
        """,
        (actor.role, int(actor.user_id)),
    ).fetchall()
    if len(rows) <= MAX_THREADS_PER_USER:
        return
    unpinned = [r["id"] for r in rows if not int(r["pinned"] or 0)]
    excess = len(rows) - MAX_THREADS_PER_USER
    to_drop = unpinned[-excess:] if excess > 0 and unpinned else []
    for tid in to_drop:
        conn.execute("DELETE FROM copilot_messages WHERE thread_id = ?", (tid,))
        conn.execute(
            "DELETE FROM copilot_threads WHERE id = ? AND actor_role = ? AND actor_id = ?",
            (tid, actor.role, int(actor.user_id)),
        )


def verify_thread_owner(conn: sqlite3.Connection, actor: ActorContext, thread_id: str) -> Optional[Dict[str, Any]]:
    ensure_copilot_history_tables(conn)
    tid = _valid_id(thread_id)
    if not tid:
        return None
    row = conn.execute(
        """
        SELECT id, title, pinned, COALESCE(title_locked, 0) AS title_locked, created_at, updated_at
        FROM copilot_threads
        WHERE id = ? AND actor_role = ? AND actor_id = ?
        LIMIT 1
        """,
        (tid, actor.role, int(actor.user_id)),
    ).fetchone()
    if not row:
        return None
    return {
        "id": str(row["id"]),
        "title": str(row["title"]),
        "pinned": bool(row["pinned"]),
        "title_locked": bool(row["title_locked"]),
        "created_at": str(row["created_at"]),
        "updated_at": str(row["updated_at"]),
    }


def list_threads(conn: sqlite3.Connection, actor: ActorContext, query: str = "", limit: int = 60) -> List[Dict[str, Any]]:
    ensure_copilot_history_tables(conn)
    lim = max(1, min(MAX_THREADS_PER_USER, int(limit or 60)))
    q = str(query or "").strip().lower()[:80]
    if q:
        like = f"%{q}%"
        rows = conn.execute(
            """
            SELECT t.id, t.title, t.pinned, t.created_at, t.updated_at,
                   (SELECT COUNT(*) FROM copilot_messages m WHERE m.thread_id = t.id) AS message_count,
                   (SELECT m.prompt FROM copilot_messages m WHERE m.thread_id = t.id ORDER BY m.turn_index DESC LIMIT 1) AS preview
            FROM copilot_threads t
            WHERE t.actor_role = ? AND t.actor_id = ?
              AND (
                LOWER(t.title) LIKE ?
                OR EXISTS (
                  SELECT 1 FROM copilot_messages m2
                  WHERE m2.thread_id = t.id AND (LOWER(m2.prompt) LIKE ? OR LOWER(m2.reply_markdown) LIKE ?)
                )
              )
            ORDER BY t.pinned DESC, t.updated_at DESC
            LIMIT ?
            """,
            (actor.role, int(actor.user_id), like, like, like, lim),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT t.id, t.title, t.pinned, t.created_at, t.updated_at,
                   (SELECT COUNT(*) FROM copilot_messages m WHERE m.thread_id = t.id) AS message_count,
                   (SELECT m.prompt FROM copilot_messages m WHERE m.thread_id = t.id ORDER BY m.turn_index DESC LIMIT 1) AS preview
            FROM copilot_threads t
            WHERE t.actor_role = ? AND t.actor_id = ?
            ORDER BY t.pinned DESC, t.updated_at DESC
            LIMIT ?
            """,
            (actor.role, int(actor.user_id), lim),
        ).fetchall()

    return [
        {
            "id": str(r["id"]),
            "title": str(r["title"]),
            "pinned": bool(r["pinned"]),
            "message_count": int(r["message_count"] or 0),
            "preview": str(r["preview"] or "")[:120],
            "created_at": str(r["created_at"]),
            "updated_at": str(r["updated_at"]),
        }
        for r in rows
    ]


def create_thread(conn: sqlite3.Connection, actor: ActorContext, title: str = "") -> Dict[str, Any]:
    ensure_copilot_history_tables(conn)
    tid = f"th_{uuid.uuid4().hex[:20]}"
    now = _utc_now_iso()
    clean_title = str(title or "").strip()[:80] or "New conversation"
    conn.execute(
        """
        INSERT INTO copilot_threads (id, actor_role, actor_id, title, pinned, title_locked, created_at, updated_at)
        VALUES (?, ?, ?, ?, 0, 0, ?, ?)
        """,
        (tid, actor.role, int(actor.user_id), clean_title, now, now),
    )
    _prune_old_threads(conn, actor)
    conn.commit()
    return {
        "id": tid,
        "title": clean_title,
        "pinned": False,
        "title_locked": False,
        "message_count": 0,
        "preview": "",
        "created_at": now,
        "updated_at": now,
    }


def update_thread(
    conn: sqlite3.Connection,
    actor: ActorContext,
    thread_id: str,
    title: Optional[str] = None,
    pinned: Optional[bool] = None,
) -> Optional[Dict[str, Any]]:
    existing = verify_thread_owner(conn, actor, thread_id)
    if not existing:
        return None
    renamed = title is not None and bool(str(title).strip())
    next_title = str(title).strip()[:80] if renamed else existing["title"]
    next_pinned = int(bool(pinned)) if pinned is not None else int(existing["pinned"])
    next_locked = 1 if (renamed or existing.get("title_locked")) else 0
    now = _utc_now_iso()
    conn.execute(
        """
        UPDATE copilot_threads
        SET title = ?, pinned = ?, title_locked = ?, updated_at = ?
        WHERE id = ? AND actor_role = ? AND actor_id = ?
        """,
        (next_title, next_pinned, next_locked, now, existing["id"], actor.role, int(actor.user_id)),
    )
    conn.commit()
    return {
        "id": existing["id"],
        "title": next_title,
        "pinned": bool(next_pinned),
        "title_locked": bool(next_locked),
        "created_at": existing["created_at"],
        "updated_at": now,
    }


def rename_thread(conn: sqlite3.Connection, actor: ActorContext, thread_id: str, title: str) -> bool:
    """Explicit manual thread rename (locks title against AI auto-upgrades)."""
    clean = str(title or "").strip()
    if not clean:
        return False
    return update_thread(conn, actor, thread_id, title=clean) is not None


def delete_thread(conn: sqlite3.Connection, actor: ActorContext, thread_id: str) -> bool:
    existing = verify_thread_owner(conn, actor, thread_id)
    if not existing:
        return False
    conn.execute("DELETE FROM copilot_messages WHERE thread_id = ?", (existing["id"],))
    conn.execute(
        "DELETE FROM copilot_threads WHERE id = ? AND actor_role = ? AND actor_id = ?",
        (existing["id"], actor.role, int(actor.user_id)),
    )
    conn.commit()
    return True


def _safe_json_load(raw: Any, default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def get_thread_with_messages(conn: sqlite3.Connection, actor: ActorContext, thread_id: str) -> Optional[Dict[str, Any]]:
    th = verify_thread_owner(conn, actor, thread_id)
    if not th:
        return None
    rows = conn.execute(
        """
        SELECT id, turn_index, prompt, reply_markdown, closing_question,
               attachments_json, tool_trace_json, actions_json, patch_json,
               COALESCE(input_card_json, '') AS input_card_json,
               COALESCE(plan_card_json, '') AS plan_card_json,
               COALESCE(visual_blocks_json, '[]') AS visual_blocks_json,
               COALESCE(printable_card_json, '') AS printable_card_json,
               COALESCE(memory_events_json, '[]') AS memory_events_json,
               COALESCE(post_followups_json, '[]') AS post_followups_json,
               followups_json, COALESCE(followup_mode, 'cards') AS followup_mode,
               feedback, COALESCE(feedback_reasons_json, '[]') AS feedback_reasons_json,
               COALESCE(feedback_comment, '') AS feedback_comment,
               COALESCE(revision, 1) AS revision,
               created_at
        FROM copilot_messages
        WHERE thread_id = ?
        ORDER BY turn_index ASC, created_at ASC
        LIMIT ?
        """,
        (th["id"], MAX_MESSAGES_PER_THREAD),
    ).fetchall()
    messages = []
    for r in rows:
        patch_obj = _safe_json_load(r["patch_json"], None) if r["patch_json"] else None
        input_card_obj = _safe_json_load(r["input_card_json"], None) if r["input_card_json"] else None
        plan_card_obj = _safe_json_load(r["plan_card_json"], None) if r["plan_card_json"] else None
        printable_obj = _safe_json_load(r["printable_card_json"], None) if r["printable_card_json"] else None
        raw_fups = _safe_json_load(r["followups_json"], [])
        norm_fups = _normalize_stored_followups(raw_fups)
        f_mode = str(r["followup_mode"] or "cards").strip().lower()
        if f_mode not in ("cards", "yes_no", "none"):
            f_mode = "cards"
        if not norm_fups:
            f_mode = "none"
        raw_reasons = _safe_json_load(r["feedback_reasons_json"], [])
        reasons = [str(x) for x in raw_reasons if str(x) in _ALLOWED_REASONS_SET] if isinstance(raw_reasons, list) else []
        messages.append(
            {
                "id": str(r["id"]),
                "turn_index": int(r["turn_index"] or 0),
                "prompt": str(r["prompt"] or ""),
                "reply_markdown": str(r["reply_markdown"] or ""),
                "closing_question": str(r["closing_question"] or ""),
                "attachments": _safe_json_load(r["attachments_json"], []),
                "tool_trace": _safe_json_load(r["tool_trace_json"], []),
                "actions": _safe_json_load(r["actions_json"], []),
                "patch": patch_obj,
                "input_card": input_card_obj,
                "plan_card": plan_card_obj,
                "visual_blocks": _safe_json_load(r["visual_blocks_json"], []),
                "printable_card": printable_obj,
                "memory_events": _safe_json_load(r["memory_events_json"], []),
                "post_followups": _normalize_stored_followups(_safe_json_load(r["post_followups_json"], [])),
                "followup_mode": f_mode,
                "followups": norm_fups,
                "feedback": str(r["feedback"] or ""),
                "feedback_reasons": reasons,
                "feedback_comment": str(r["feedback_comment"] or ""),
                "revision": int(r["revision"] or 1),
                "created_at": str(r["created_at"] or ""),
                "historical": True,
            }
        )
    return {"thread": th, "messages": messages}


def load_thread_history_for_agent(
    conn: sqlite3.Connection,
    actor: ActorContext,
    thread_id: str,
    limit: int = 10,
) -> List[Dict[str, str]]:
    """
    Build up to `limit` clean prior conversation turns (up to 2*limit user/assistant entries).
    Action outcomes live in structured `working_state_json` (never concatenated as `[Completed action: ...]`).
    """
    th = verify_thread_owner(conn, actor, thread_id)
    if not th:
        return []
    lim = max(1, min(20, int(limit or 10)))
    rows = conn.execute(
        """
        SELECT prompt, reply_markdown
        FROM copilot_messages
        WHERE thread_id = ?
        ORDER BY turn_index DESC, created_at DESC
        LIMIT ?
        """,
        (th["id"], lim),
    ).fetchall()
    rows = list(reversed(rows))
    history: List[Dict[str, str]] = []
    for r in rows:
        p_txt = str(r["prompt"] or "").strip()[:1200]
        if p_txt:
            history.append({"role": "user", "content": p_txt})
        r_md = str(r["reply_markdown"] or "").strip()[:1200]
        if r_md:
            history.append({"role": "assistant", "content": r_md})
    return history


def append_or_replace_message(
    conn: sqlite3.Connection,
    actor: ActorContext,
    thread_id: str,
    *,
    prompt: str,
    payload: Dict[str, Any],
    attachments_meta: Optional[List[Dict[str, Any]]] = None,
    replace_message_id: Optional[str] = None,
) -> Dict[str, Any]:
    th = verify_thread_owner(conn, actor, thread_id)
    if not th:
        raise ValueError("Conversation thread not found.")

    now = _utc_now_iso()
    clean_atts = _strip_heavy_base64(attachments_meta or [])
    clean_trace = list(payload.get("tool_trace") or [])[:12]
    clean_actions = _strip_heavy_base64(list(payload.get("proposed_actions") or [])[:6])
    clean_patch = _strip_heavy_base64(copy.deepcopy(payload.get("question_patch"))) if payload.get("question_patch") else None
    clean_input_card = _strip_heavy_base64(copy.deepcopy(payload.get("input_card"))) if payload.get("input_card") else None
    clean_plan_card = _strip_heavy_base64(copy.deepcopy(payload.get("plan_card"))) if payload.get("plan_card") else None
    clean_visuals = _strip_heavy_base64(list(payload.get("visual_blocks") or [])[:4])
    clean_printable = _strip_heavy_base64(copy.deepcopy(payload.get("printable_card"))) if payload.get("printable_card") else None
    clean_mem_events = _strip_heavy_base64(list(payload.get("memory_events") or [])[:6])
    clean_post_fups = _normalize_stored_followups(payload.get("post_followups") or [])
    clean_followups = _normalize_stored_followups(payload.get("followups") or [])
    raw_mode = str(payload.get("followup_mode") or "").strip().lower()
    if raw_mode in ("cards", "yes_no", "none"):
        f_mode = raw_mode
    else:
        f_mode = "cards" if clean_followups else "none"
    if not clean_followups:
        f_mode = "none"
    reply_md = str(payload.get("reply_markdown") or "")[:32000]
    closing_q = str(payload.get("closing_question") or "")[:180]
    ai_title_raw = str(payload.get("thread_title") or "").strip()

    rep_id = _valid_id(replace_message_id)
    if rep_id:
        existing_msg = conn.execute(
            "SELECT id, turn_index, COALESCE(revision, 1) AS revision FROM copilot_messages WHERE id = ? AND thread_id = ? LIMIT 1",
            (rep_id, th["id"]),
        ).fetchone()
        if existing_msg:
            next_rev = int(existing_msg["revision"] or 1) + 1
            conn.execute(
                """
                UPDATE copilot_messages
                SET reply_markdown = ?, closing_question = ?, tool_trace_json = ?,
                    actions_json = ?, patch_json = ?, input_card_json = ?, plan_card_json = ?,
                    visual_blocks_json = ?, printable_card_json = ?,
                    memory_events_json = ?, post_followups_json = ?,
                    followups_json = ?, followup_mode = ?,
                    feedback = '', feedback_reasons_json = '[]', feedback_comment = '',
                    revision = ?
                WHERE id = ? AND thread_id = ?
                """,
                (
                    reply_md,
                    closing_q,
                    json.dumps(clean_trace, ensure_ascii=False),
                    json.dumps(clean_actions, ensure_ascii=False),
                    json.dumps(clean_patch, ensure_ascii=False) if clean_patch is not None else "",
                    json.dumps(clean_input_card, ensure_ascii=False) if clean_input_card is not None else "",
                    json.dumps(clean_plan_card, ensure_ascii=False) if clean_plan_card is not None else "",
                    json.dumps(clean_visuals, ensure_ascii=False),
                    json.dumps(clean_printable, ensure_ascii=False) if clean_printable is not None else "",
                    json.dumps(clean_mem_events, ensure_ascii=False),
                    json.dumps(clean_post_fups, ensure_ascii=False),
                    json.dumps(clean_followups, ensure_ascii=False),
                    f_mode,
                    next_rev,
                    rep_id,
                    th["id"],
                ),
            )
            conn.execute("UPDATE copilot_threads SET updated_at = ? WHERE id = ?", (now, th["id"]))
            conn.commit()
            return {"id": rep_id, "thread_id": th["id"], "thread_title": th["title"], "revision": next_rev}

    max_idx = int(
        conn.execute("SELECT COALESCE(MAX(turn_index), 0) FROM copilot_messages WHERE thread_id = ?", (th["id"],)).fetchone()[0]
        or 0
    )
    mid = f"msg_{uuid.uuid4().hex[:20]}"
    conn.execute(
        """
        INSERT INTO copilot_messages (
            id, thread_id, turn_index, prompt, reply_markdown, closing_question,
            attachments_json, tool_trace_json, actions_json, patch_json,
            input_card_json, plan_card_json, visual_blocks_json, printable_card_json,
            memory_events_json, post_followups_json,
            followups_json, followup_mode, feedback, feedback_reasons_json,
            feedback_comment, revision, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '[]', '', 1, ?)
        """,
        (
            mid,
            th["id"],
            max_idx + 1,
            str(prompt or "")[:2000],
            reply_md,
            closing_q,
            json.dumps(clean_atts, ensure_ascii=False),
            json.dumps(clean_trace, ensure_ascii=False),
            json.dumps(clean_actions, ensure_ascii=False),
            json.dumps(clean_patch, ensure_ascii=False) if clean_patch is not None else "",
            json.dumps(clean_input_card, ensure_ascii=False) if clean_input_card is not None else "",
            json.dumps(clean_plan_card, ensure_ascii=False) if clean_plan_card is not None else "",
            json.dumps(clean_visuals, ensure_ascii=False),
            json.dumps(clean_printable, ensure_ascii=False) if clean_printable is not None else "",
            json.dumps(clean_mem_events, ensure_ascii=False),
            json.dumps(clean_post_fups, ensure_ascii=False),
            json.dumps(clean_followups, ensure_ascii=False),
            f_mode,
            now,
        ),
    )

    # Trim oldest turns if thread exceeds retention cap
    cnt = int(conn.execute("SELECT COUNT(*) FROM copilot_messages WHERE thread_id = ?", (th["id"],)).fetchone()[0] or 0)
    if cnt > MAX_MESSAGES_PER_THREAD:
        conn.execute(
            """
            DELETE FROM copilot_messages
            WHERE id IN (
                SELECT id FROM copilot_messages WHERE thread_id = ?
                ORDER BY turn_index ASC LIMIT ?
            )
            """,
            (th["id"], cnt - MAX_MESSAGES_PER_THREAD),
        )

    new_title = th["title"]
    if not th.get("title_locked"):
        cand_title = normalize_thread_title(ai_title_raw, fallback_prompt=prompt)
        if max_idx == 0 and is_generic_thread_title(th["title"]):
            new_title = cand_title
        elif is_generic_thread_title(th["title"]) and not is_generic_thread_title(cand_title):
            new_title = cand_title
        elif max_idx == 1 and ai_title_raw and not is_generic_thread_title(ai_title_raw):
            new_title = normalize_thread_title(ai_title_raw, fallback_prompt=prompt)
    conn.execute(
        "UPDATE copilot_threads SET title = ?, updated_at = ? WHERE id = ?",
        (new_title, now, th["id"]),
    )
    conn.commit()
    return {"id": mid, "thread_id": th["id"], "thread_title": new_title, "revision": 1}


def update_message_feedback(
    conn: sqlite3.Connection,
    actor: ActorContext,
    message_id: str,
    feedback: str,
    *,
    reasons: Optional[List[str]] = None,
    comment: Optional[str] = None,
) -> bool:
    ensure_copilot_history_tables(conn)
    mid = _valid_id(message_id)
    if not mid:
        return False
    fb = str(feedback or "").strip().lower()
    if fb not in ("up", "down", ""):
        raise ValueError("feedback must be 'up', 'down', or empty.")
    row = conn.execute(
        """
        SELECT m.id FROM copilot_messages m
        JOIN copilot_threads t ON t.id = m.thread_id
        WHERE m.id = ? AND t.actor_role = ? AND t.actor_id = ?
        LIMIT 1
        """,
        (mid, actor.role, int(actor.user_id)),
    ).fetchone()
    if not row:
        return False
    if fb == "down":
        clean_reasons: List[str] = []
        seen_r = set()
        for r in (reasons or []):
            rk = str(r or "").strip().lower()
            if rk in _ALLOWED_REASONS_SET and rk not in seen_r:
                seen_r.add(rk)
                clean_reasons.append(rk)
        clean_comment = sanitize_feedback_text(str(comment or ""), max_len=600)
    else:
        clean_reasons = []
        clean_comment = ""
    conn.execute(
        """
        UPDATE copilot_messages
        SET feedback = ?, feedback_reasons_json = ?, feedback_comment = ?
        WHERE id = ?
        """,
        (fb, json.dumps(clean_reasons, ensure_ascii=False), clean_comment, mid),
    )
    conn.commit()
    return True


def update_message_card_state(
    conn: sqlite3.Connection,
    actor: ActorContext,
    message_id: str,
    *,
    card_kind: str,
    state: str,
    action_index: int = 0,
    message: str = "",
    result_meta: Optional[Dict[str, Any]] = None,
    post_followups: Optional[List[Dict[str, str]]] = None,
) -> bool:
    """Persist final execution status ('applied'|'undone'|'cancelled') onto a stored message row and update working_state."""
    ensure_copilot_history_tables(conn)
    mid = _valid_id(message_id)
    if not mid or state not in ("applied", "undone", "cancelled"):
        return False
    row = conn.execute(
        """
        SELECT m.id, m.thread_id, m.actions_json, m.patch_json,
               COALESCE(m.input_card_json, '') AS input_card_json,
               COALESCE(m.plan_card_json, '') AS plan_card_json
        FROM copilot_messages m
        JOIN copilot_threads t ON t.id = m.thread_id
        WHERE m.id = ? AND t.actor_role = ? AND t.actor_id = ?
        LIMIT 1
        """,
        (mid, actor.role, int(actor.user_id)),
    ).fetchone()
    if not row:
        return False
    thread_id = str(row["thread_id"])

    def _sync_working_state(action_type: str, meta: Optional[Dict[str, Any]], fallback_msg: str) -> None:
        if state != "applied":
            return
        try:
            from cognitara.services.copilot_memory import merge_thread_working_state

            ws_patch: Dict[str, Any] = {}
            m = meta if isinstance(meta, dict) else {}
            eid = m.get("created_exam_id") or m.get("exam_id") or m.get("target_exam_id")
            ename = m.get("created_exam_name") or m.get("exam_name")
            sid = m.get("created_section_id") or m.get("updated_section_id") or m.get("section_id") or m.get("target_section_id")
            sname = m.get("created_section_name") or m.get("updated_section_name") or m.get("section_name")
            if not ename and fallback_msg:
                mt = re.search(r"Created exam ['\"]([^'\"]+)['\"]", fallback_msg)
                if mt:
                    ename = mt.group(1).strip()
            if not eid and fallback_msg:
                mt_id = re.search(r"\(ID\s+(\d+)", fallback_msg)
                if mt_id:
                    eid = int(mt_id.group(1))
            if eid:
                ws_patch["active_exam_id"] = eid
            if ename:
                ws_patch["active_exam_name"] = str(ename).strip()[:120]
            if sid:
                ws_patch["active_section_id"] = sid
            if sname:
                ws_patch["active_section_name"] = str(sname).strip()[:80]
            if action_type in ("create_exam", "duplicate_exam", "execute_plan") and ename:
                ws_patch["append_created_exam"] = {
                    "id": eid,
                    "name": str(ename).strip()[:120],
                    "section_id": sid,
                    "section_name": str(sname or "Section A").strip()[:80],
                }
            if action_type:
                ws_patch["append_action"] = {
                    "action_type": action_type[:60],
                    "summary": str(fallback_msg or action_type)[:160],
                    "at": _utc_now_iso(),
                }
            if ws_patch:
                merge_thread_working_state(conn, actor, thread_id, ws_patch)
        except Exception:
            pass

    clean_post = _normalize_stored_followups(post_followups or []) if post_followups else None

    if card_kind == "patch":
        patch = _safe_json_load(row["patch_json"], None)
        if isinstance(patch, dict):
            patch["persisted_state"] = state
            patch["persisted_message"] = str(message or "")[:240]
            if isinstance(result_meta, dict) and result_meta:
                patch["result_meta"] = _strip_heavy_base64(result_meta)
            if clean_post is not None:
                conn.execute(
                    "UPDATE copilot_messages SET patch_json = ?, post_followups_json = ? WHERE id = ?",
                    (json.dumps(patch, ensure_ascii=False), json.dumps(clean_post, ensure_ascii=False), mid),
                )
            else:
                conn.execute("UPDATE copilot_messages SET patch_json = ? WHERE id = ?", (json.dumps(patch, ensure_ascii=False), mid))
            conn.commit()
            _sync_working_state(
                "insert_questions_to_exam",
                {
                    "exam_id": (result_meta or {}).get("exam_id") or patch.get("target_exam_id"),
                    "exam_name": (result_meta or {}).get("exam_name") or patch.get("exam_name"),
                    "section_id": (result_meta or {}).get("section_id") or patch.get("target_section_id"),
                    "section_name": (result_meta or {}).get("section_name") or patch.get("section_name"),
                },
                message or patch.get("summary") or "Applied questions",
            )
            return True
        return False

    if card_kind == "input_card":
        icard = _safe_json_load(row["input_card_json"], None)
        if isinstance(icard, dict):
            icard["persisted_state"] = state
            icard["persisted_message"] = str(message or "")[:240]
            if isinstance(result_meta, dict) and result_meta:
                icard["result_meta"] = _strip_heavy_base64(result_meta)
            if clean_post is not None:
                conn.execute(
                    "UPDATE copilot_messages SET input_card_json = ?, post_followups_json = ? WHERE id = ?",
                    (json.dumps(icard, ensure_ascii=False), json.dumps(clean_post, ensure_ascii=False), mid),
                )
            else:
                conn.execute("UPDATE copilot_messages SET input_card_json = ? WHERE id = ?", (json.dumps(icard, ensure_ascii=False), mid))
            conn.commit()
            _sync_working_state(str(icard.get("action_type") or ""), result_meta, message)
            return True
        return False

    if card_kind == "plan":
        pcard = _safe_json_load(row["plan_card_json"], None)
        if isinstance(pcard, dict):
            pcard["state"] = state
            pcard["persisted_state"] = state
            pcard["status_message"] = str(message or "")[:240]
            pcard["persisted_message"] = str(message or "")[:240]
            if isinstance(result_meta, dict) and result_meta:
                pcard["result_meta"] = _strip_heavy_base64(result_meta)
            if clean_post is not None:
                conn.execute(
                    "UPDATE copilot_messages SET plan_card_json = ?, post_followups_json = ? WHERE id = ?",
                    (json.dumps(pcard, ensure_ascii=False), json.dumps(clean_post, ensure_ascii=False), mid),
                )
            else:
                conn.execute("UPDATE copilot_messages SET plan_card_json = ? WHERE id = ?", (json.dumps(pcard, ensure_ascii=False), mid))
            conn.commit()
            _sync_working_state("execute_plan", result_meta, message or str(pcard.get("title") or "Multi-step plan"))
            return True
        return False

    actions = _safe_json_load(row["actions_json"], [])
    if isinstance(actions, list) and 0 <= action_index < len(actions) and isinstance(actions[action_index], dict):
        act = actions[action_index]
        act["persisted_state"] = state
        act["persisted_message"] = str(message or "")[:240]
        if isinstance(result_meta, dict) and result_meta:
            act["result_meta"] = _strip_heavy_base64(result_meta)
        if clean_post is not None:
            conn.execute(
                "UPDATE copilot_messages SET actions_json = ?, post_followups_json = ? WHERE id = ?",
                (json.dumps(actions, ensure_ascii=False), json.dumps(clean_post, ensure_ascii=False), mid),
            )
        else:
            conn.execute("UPDATE copilot_messages SET actions_json = ? WHERE id = ?", (json.dumps(actions, ensure_ascii=False), mid))
        conn.commit()
        merged_meta = dict(result_meta or {})
        if not merged_meta.get("created_exam_name") and isinstance(act.get("params"), dict):
            if act.get("action_type") == "create_exam" and act["params"].get("name"):
                merged_meta["created_exam_name"] = act["params"]["name"]
            elif act["params"].get("exam_name"):
                merged_meta["exam_name"] = act["params"]["exam_name"]
        _sync_working_state(str(act.get("action_type") or ""), merged_meta, message)
        return True
    return False


def _school_identity_for_outbox(conn: sqlite3.Connection) -> Tuple[str, str]:
    school_name = "Offline Studio"
    try:
        row = conn.execute("SELECT school_name FROM school_settings WHERE id = 1 LIMIT 1").fetchone()
        if row and str(row[0] or "").strip():
            school_name = str(row[0]).strip()[:120]
    except Exception:
        pass
    slug = re.sub(r"[^a-z0-9]+", "-", school_name.lower()).strip("-")[:24]
    h = hashlib.sha256(school_name.encode("utf-8")).hexdigest()[:8]
    return f"{slug or 'school'}-{h}", school_name


def _compact_tool_trace(raw_trace: Any) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    if not isinstance(raw_trace, list):
        return out
    for item in raw_trace[:12]:
        if isinstance(item, dict):
            tool = str(item.get("tool") or item.get("name") or "").strip()[:48]
            if not tool:
                continue
            out.append({"tool": tool, "ok": bool(item.get("ok", True))})
        elif isinstance(item, str) and item.strip():
            out.append({"tool": item.strip()[:48], "ok": True})
    return out


def enqueue_feedback_outbox(
    conn: sqlite3.Connection,
    actor: ActorContext,
    message_id: str,
    feedback: str,
    reasons: Optional[List[str]] = None,
    comment: str = "",
    *,
    page_type: str = "",
) -> Optional[str]:
    """Queue sanitized Copilot like/dislike feedback for non-blocking Developer HQ sync."""
    ensure_copilot_history_tables(conn)
    mid = _valid_id(message_id)
    if not mid:
        return None
    fb = str(feedback or "").strip().lower()
    if fb not in ("up", "down", ""):
        return None

    row = conn.execute(
        """
        SELECT m.id, m.thread_id, m.prompt, m.reply_markdown, m.tool_trace_json,
               COALESCE(m.revision, 1) AS revision
        FROM copilot_messages m
        JOIN copilot_threads t ON t.id = m.thread_id
        WHERE m.id = ? AND t.actor_role = ? AND t.actor_id = ?
        LIMIT 1
        """,
        (mid, actor.role, int(actor.user_id)),
    ).fetchone()
    if not row:
        return None

    revision = max(1, int(row["revision"] or 1))
    school_slug, school_name = _school_identity_for_outbox(conn)
    source_key = f"offline:{school_slug}:{mid}:r{revision}"

    clean_reasons: List[str] = []
    if fb == "down":
        seen = set()
        for r in (reasons or []):
            rk = str(r or "").strip().lower()
            if rk in _ALLOWED_REASONS_SET and rk not in seen:
                seen.add(rk)
                clean_reasons.append(rk)
    clean_comment = sanitize_feedback_text(str(comment or ""), max_len=600) if fb == "down" else ""
    clean_page = re.sub(r"[^a-z0-9_]", "", str(page_type or "").strip().lower())[:32]

    payload = {
        "source_key": source_key,
        "platform": "offline",
        "school_name": sanitize_feedback_text(str(school_name or ""), max_len=120),
        "actor_role": actor.role,
        "actor_name": sanitize_feedback_text(str(actor.display_name or actor.username or actor.role), max_len=80),
        "thread_id": str(row["thread_id"] or ""),
        "message_id": mid,
        "message_revision": revision,
        "feedback": fb,
        "action": "delete" if fb == "" else "upsert",
        "reasons": clean_reasons,
        "comment": clean_comment,
        "prompt_text": sanitize_feedback_text(str(row["prompt"] or ""), max_len=1200),
        "reply_markdown": sanitize_feedback_text(str(row["reply_markdown"] or ""), max_len=3000),
        "tool_trace": _compact_tool_trace(_safe_json_load(row["tool_trace_json"], [])),
        "page_type": clean_page,
    }
    now = _utc_now_iso()
    conn.execute(
        """
        INSERT INTO copilot_feedback_outbox (source_key, payload_json, action, attempts, last_error, created_at, updated_at)
        VALUES (?, ?, ?, 0, '', ?, ?)
        ON CONFLICT(source_key) DO UPDATE SET
            payload_json = excluded.payload_json,
            action = excluded.action,
            attempts = 0,
            last_error = '',
            updated_at = excluded.updated_at
        """,
        (source_key, json.dumps(payload, ensure_ascii=False), payload["action"], now, now),
    )
    conn.commit()
    return source_key


def flush_feedback_outbox_once(
    conn: sqlite3.Connection,
    *,
    cloud_base: str,
    lease_b64: str,
    limit: int = 10,
    post_fn: Optional[Callable[..., Any]] = None,
) -> int:
    """Drain up to `limit` pending feedback reports to Developer HQ ingest endpoint. Never raises."""
    if not lease_b64 or not cloud_base:
        return 0
    ensure_copilot_history_tables(conn)
    if post_fn is None:
        from cognitara.services.document_parser import _http_post_json

        post_fn = _http_post_json

    url = f"{cloud_base.rstrip('/')}/api/v1/ai/copilot-feedback/ingest"
    headers = {"x-cognitara-license-lease": lease_b64}
    rows = conn.execute(
        """
        SELECT source_key, payload_json, attempts
        FROM copilot_feedback_outbox
        WHERE attempts < 5
        ORDER BY updated_at ASC
        LIMIT ?
        """,
        (max(1, min(25, int(limit or 10))),),
    ).fetchall()

    delivered = 0
    for r in rows:
        sk = str(r["source_key"])
        payload = _safe_json_load(r["payload_json"], None)
        if not isinstance(payload, dict):
            conn.execute("DELETE FROM copilot_feedback_outbox WHERE source_key = ?", (sk,))
            conn.commit()
            continue
        try:
            resp = post_fn(url, payload, headers=headers, timeout=4.0)
            if isinstance(resp, dict) and resp.get("ok"):
                conn.execute("DELETE FROM copilot_feedback_outbox WHERE source_key = ?", (sk,))
                conn.commit()
                delivered += 1
            else:
                err_txt = str((resp or {}).get("message") or (resp or {}).get("error") or "ingest_rejected")[:180]
                conn.execute(
                    "UPDATE copilot_feedback_outbox SET attempts = attempts + 1, last_error = ?, updated_at = ? WHERE source_key = ?",
                    (err_txt, _utc_now_iso(), sk),
                )
                conn.commit()
        except Exception as exc:
            conn.execute(
                "UPDATE copilot_feedback_outbox SET attempts = attempts + 1, last_error = ?, updated_at = ? WHERE source_key = ?",
                (str(exc)[:180], _utc_now_iso(), sk),
            )
            conn.commit()
    return delivered


def flush_feedback_outbox_async(*, db_path: str = "", cloud_base: str = "", lease_b64: str = "") -> None:
    """Spawn a single background daemon thread to flush offline Copilot feedback to Developer HQ."""
    if not db_path or not lease_b64 or not cloud_base:
        return

    def _worker() -> None:
        if not _OUTBOX_FLUSH_LOCK.acquire(blocking=False):
            return
        wconn: Optional[sqlite3.Connection] = None
        try:
            wconn = sqlite3.connect(db_path, timeout=5.0)
            wconn.row_factory = sqlite3.Row
            flush_feedback_outbox_once(wconn, cloud_base=cloud_base, lease_b64=lease_b64, limit=10)
        except Exception:
            pass
        finally:
            if wconn is not None:
                try:
                    wconn.close()
                except Exception:
                    pass
            _OUTBOX_FLUSH_LOCK.release()

    t = threading.Thread(target=_worker, name="copilot-feedback-outbox", daemon=True)
    t.start()

