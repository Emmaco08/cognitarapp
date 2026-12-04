"""
Server-persisted Copilot Chat History & Feedback Store (Offline Studio SQLite).

Security invariants:
- Every query filters strictly by (actor_role, actor_id) resolved from the signed Flask session.
- Base64 image blobs are stripped from persisted patch/attachment metadata to keep SQLite lean.
- Retention caps enforce at most 100 threads per user (oldest unpinned auto-pruned) and 80 turns per thread.
"""

from __future__ import annotations

import copy
import json
import re
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from cognitara.services.copilot_tools import ActorContext

MAX_THREADS_PER_USER = 100
MAX_MESSAGES_PER_THREAD = 80
_THREAD_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{8,64}$")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _valid_id(raw: Any) -> Optional[str]:
    s = str(raw or "").strip()
    return s if _THREAD_ID_RE.match(s) else None


def auto_title_from_prompt(prompt: str) -> str:
    clean = re.sub(r"\s+", " ", str(prompt or "")).strip()
    clean = re.sub(r"^[?!.,;:\-\s]+|[?!.,;:\-\s]+$", "", clean)
    if not clean:
        return "New conversation"
    words = clean.split(" ")
    title = " ".join(words[:7])
    if len(title) > 58:
        title = title[:55].rstrip() + "..."
    elif len(words) > 7:
        title = title + "..."
    return title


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


def ensure_copilot_history_tables(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS copilot_threads (
            id TEXT PRIMARY KEY,
            actor_role TEXT NOT NULL,
            actor_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            pinned INTEGER NOT NULL DEFAULT 0,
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
            followups_json TEXT NOT NULL DEFAULT '[]',
            feedback TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            FOREIGN KEY (thread_id) REFERENCES copilot_threads(id) ON DELETE CASCADE
        )
        """
    )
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
        SELECT id, title, pinned, created_at, updated_at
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
        INSERT INTO copilot_threads (id, actor_role, actor_id, title, pinned, created_at, updated_at)
        VALUES (?, ?, ?, ?, 0, ?, ?)
        """,
        (tid, actor.role, int(actor.user_id), clean_title, now, now),
    )
    _prune_old_threads(conn, actor)
    conn.commit()
    return {
        "id": tid,
        "title": clean_title,
        "pinned": False,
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
    next_title = str(title).strip()[:80] if title is not None and str(title).strip() else existing["title"]
    next_pinned = int(bool(pinned)) if pinned is not None else int(existing["pinned"])
    now = _utc_now_iso()
    conn.execute(
        """
        UPDATE copilot_threads
        SET title = ?, pinned = ?, updated_at = ?
        WHERE id = ? AND actor_role = ? AND actor_id = ?
        """,
        (next_title, next_pinned, now, existing["id"], actor.role, int(actor.user_id)),
    )
    conn.commit()
    return {
        "id": existing["id"],
        "title": next_title,
        "pinned": bool(next_pinned),
        "created_at": existing["created_at"],
        "updated_at": now,
    }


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
               followups_json, feedback, created_at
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
                "followups": _safe_json_load(r["followups_json"], []),
                "feedback": str(r["feedback"] or ""),
                "created_at": str(r["created_at"] or ""),
                "historical": True,
            }
        )
    return {"thread": th, "messages": messages}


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
    clean_actions = _strip_heavy_base64(list(payload.get("proposed_actions") or [])[:4])
    clean_patch = _strip_heavy_base64(copy.deepcopy(payload.get("question_patch"))) if payload.get("question_patch") else None
    clean_followups = [str(x).strip()[:90] for x in (payload.get("followups") or []) if str(x).strip()][:3]
    reply_md = str(payload.get("reply_markdown") or "")[:32000]
    closing_q = str(payload.get("closing_question") or "")[:180]

    rep_id = _valid_id(replace_message_id)
    if rep_id:
        existing_msg = conn.execute(
            "SELECT id, turn_index FROM copilot_messages WHERE id = ? AND thread_id = ? LIMIT 1",
            (rep_id, th["id"]),
        ).fetchone()
        if existing_msg:
            conn.execute(
                """
                UPDATE copilot_messages
                SET reply_markdown = ?, closing_question = ?, tool_trace_json = ?,
                    actions_json = ?, patch_json = ?, followups_json = ?, feedback = ''
                WHERE id = ? AND thread_id = ?
                """,
                (
                    reply_md,
                    closing_q,
                    json.dumps(clean_trace, ensure_ascii=False),
                    json.dumps(clean_actions, ensure_ascii=False),
                    json.dumps(clean_patch, ensure_ascii=False) if clean_patch is not None else "",
                    json.dumps(clean_followups, ensure_ascii=False),
                    rep_id,
                    th["id"],
                ),
            )
            conn.execute("UPDATE copilot_threads SET updated_at = ? WHERE id = ?", (now, th["id"]))
            conn.commit()
            return {"id": rep_id, "thread_id": th["id"], "thread_title": th["title"]}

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
            followups_json, feedback, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)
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
            json.dumps(clean_followups, ensure_ascii=False),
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
    if max_idx == 0 and th["title"] in ("New conversation", ""):
        new_title = auto_title_from_prompt(prompt)
    conn.execute(
        "UPDATE copilot_threads SET title = ?, updated_at = ? WHERE id = ?",
        (new_title, now, th["id"]),
    )
    conn.commit()
    return {"id": mid, "thread_id": th["id"], "thread_title": new_title}


def update_message_feedback(conn: sqlite3.Connection, actor: ActorContext, message_id: str, feedback: str) -> bool:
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
    conn.execute("UPDATE copilot_messages SET feedback = ? WHERE id = ?", (fb, mid))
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
) -> bool:
    """Persist final execution status ('applied'|'undone'|'cancelled') onto a stored message row."""
    ensure_copilot_history_tables(conn)
    mid = _valid_id(message_id)
    if not mid or state not in ("applied", "undone", "cancelled"):
        return False
    row = conn.execute(
        """
        SELECT m.id, m.actions_json, m.patch_json FROM copilot_messages m
        JOIN copilot_threads t ON t.id = m.thread_id
        WHERE m.id = ? AND t.actor_role = ? AND t.actor_id = ?
        LIMIT 1
        """,
        (mid, actor.role, int(actor.user_id)),
    ).fetchone()
    if not row:
        return False
    if card_kind == "patch":
        patch = _safe_json_load(row["patch_json"], None)
        if isinstance(patch, dict):
            patch["persisted_state"] = state
            patch["persisted_message"] = str(message or "")[:240]
            conn.execute("UPDATE copilot_messages SET patch_json = ? WHERE id = ?", (json.dumps(patch, ensure_ascii=False), mid))
            conn.commit()
            return True
        return False
    actions = _safe_json_load(row["actions_json"], [])
    if isinstance(actions, list) and 0 <= action_index < len(actions) and isinstance(actions[action_index], dict):
        actions[action_index]["persisted_state"] = state
        actions[action_index]["persisted_message"] = str(message or "")[:240]
        conn.execute("UPDATE copilot_messages SET actions_json = ? WHERE id = ?", (json.dumps(actions, ensure_ascii=False), mid))
        conn.commit()
        return True
    return False
