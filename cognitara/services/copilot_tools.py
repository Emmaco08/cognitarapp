"""
CogniTara Global Agentic Copilot - Offline Studio SQLite Read Tools & Confirmed Write Executors.

Enforces strict server-side RBAC:
  - Admin: full read and confirmed write access across regular school tables.
  - Teacher: exams where exam.teacher_id == teacher_id OR (exam.teacher_id IS NULL AND exam.class IN assigned_classes);
    students/results/analytics strictly scoped to assigned classes or students who attempted accessible exams.
  - Students/guests: never permitted.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import statistics
import time
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Sequence, Set

from werkzeug.security import generate_password_hash

from cognitara.services.ai_question_copilot import resolve_stored_answer_letter

CopilotForbiddenError = PermissionError

_EPHEMERAL_UNDO_SECRET = secrets.token_bytes(32)
_UNDO_TTL_SECONDS = 1800


def _get_undo_hmac_secret() -> bytes:
    try:
        from flask import current_app
        sk = current_app.config.get("SECRET_KEY")
        if sk:
            return sk if isinstance(sk, (bytes, bytearray)) else str(sk).encode("utf-8")
    except Exception:
        pass
    env_sk = os.environ.get("SECRET_KEY") or os.environ.get("ADMIN_API_KEY") or ""
    if env_sk:
        return env_sk.encode("utf-8")
    return _EPHEMERAL_UNDO_SECRET


def _sign_insert_undo_payload(
    actor: "ActorContext",
    exam_id: int,
    inserted_ids: List[int],
    created_exam_id: Optional[int],
    created_section_id: Optional[int],
    created_section_ids: Optional[List[int]] = None,
    created_group_id: Optional[int] = None,
) -> Dict[str, Any]:
    exp = int(time.time()) + _UNDO_TTL_SECONDS
    ids_csv = ",".join(str(int(x)) for x in inserted_ids)
    csec_ids = [int(x) for x in (created_section_ids or []) if int(x) > 0]
    csec_csv = ",".join(str(x) for x in csec_ids)
    cg_part = f"|g:{int(created_group_id)}" if created_group_id else ""
    msg = (
        f"local|{actor.role}|{int(actor.user_id)}|insert_questions_to_exam|{int(exam_id)}|"
        f"{int(created_exam_id or 0)}|{ids_csv}|{csec_csv}{cg_part}|{exp}"
        if csec_ids
        else f"local|{actor.role}|{int(actor.user_id)}|insert_questions_to_exam|{int(exam_id)}|{int(created_exam_id or 0)}|{ids_csv}{cg_part}|{exp}"
    )
    sig = hmac.new(_get_undo_hmac_secret(), msg.encode("utf-8"), hashlib.sha256).hexdigest()
    return {
        "exam_id": int(exam_id),
        "inserted_ids": [int(x) for x in inserted_ids],
        "created_exam_id": int(created_exam_id) if created_exam_id else None,
        "created_section_id": int(created_section_id) if created_section_id else None,
        "created_section_ids": csec_ids,
        "created_group_id": int(created_group_id) if created_group_id else None,
        "undo_exp": exp,
        "undo_sig": sig,
    }


def _verify_insert_undo_payload(
    actor: "ActorContext",
    exam_id: int,
    inserted_ids: List[int],
    created_exam_id: Optional[int],
    up: Dict[str, Any],
    created_section_ids: Optional[List[int]] = None,
    created_group_id: Optional[int] = None,
) -> None:
    raw_sig = str(up.get("undo_sig") or "").strip()
    raw_exp = up.get("undo_exp")
    if not raw_sig or raw_exp is None or isinstance(raw_exp, bool):
        raise CopilotForbiddenError("Invalid or missing undo signature.")
    try:
        exp = int(raw_exp)
    except (TypeError, ValueError):
        raise CopilotForbiddenError("Invalid undo expiration.")
    if exp < int(time.time()):
        raise CopilotForbiddenError("This undo token has expired.")
    ids_csv = ",".join(str(int(x)) for x in inserted_ids)
    csec_ids = [int(x) for x in (created_section_ids or []) if int(x) > 0]
    csec_csv = ",".join(str(x) for x in csec_ids)
    cg_part = f"|g:{int(created_group_id)}" if created_group_id else ""
    msg = (
        f"local|{actor.role}|{int(actor.user_id)}|insert_questions_to_exam|{int(exam_id)}|"
        f"{int(created_exam_id or 0)}|{ids_csv}|{csec_csv}{cg_part}|{exp}"
        if csec_ids
        else f"local|{actor.role}|{int(actor.user_id)}|insert_questions_to_exam|{int(exam_id)}|{int(created_exam_id or 0)}|{ids_csv}{cg_part}|{exp}"
    )
    expected = hmac.new(_get_undo_hmac_secret(), msg.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(raw_sig, expected):
        raise CopilotForbiddenError("Invalid or tampered undo token.")

_SAFE_HREF_RE = re.compile(r"^/(?![/\\])[^\x00-\x1f\x7f]*$")


def safe_relative_href(raw: Any) -> Optional[str]:
    s = str(raw or "").strip()
    if not s or not _SAFE_HREF_RE.match(s):
        return None
    return s


def _parse_bool(val: Any, default: bool = False) -> bool:
    if val is None:
        return default
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return val != 0
    s = str(val).strip().lower()
    if s in ("true", "1", "yes", "on"):
        return True
    if s in ("false", "0", "no", "off", ""):
        return False
    return default


def _require_int(val: Any, label: str = "id") -> int:
    try:
        if isinstance(val, bool):
            raise ValueError()
        out = int(val)
    except (TypeError, ValueError):
        raise ValueError(f"Invalid or missing {label}.")
    return out


@dataclass(frozen=True)
class ActorContext:
    role: str  # "admin" or "teacher"
    user_id: int
    username: str
    display_name: str = ""


from cognitara.services.copilot_schemas import READ_TOOL_SCHEMAS, WRITE_ACTION_SCHEMAS
from cognitara.services.copilot_tools_v2 import (
    execute_plan_action as _execute_plan_v2_impl,
    execute_v2_write_action as _execute_v2_write_action,
    run_v2_read_tool as _run_v2_read_tool,
    sign_copilot_undo_payload as _sign_v2_undo_impl,
    validate_staged_action_params as _validate_staged_v2_impl,
    validate_staged_plan as _validate_staged_plan_v2_impl,
    verify_copilot_undo_payload as _verify_v2_undo_impl,
)


def _sign_copilot_undo_payload(actor: "ActorContext", action_type: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    return _sign_v2_undo_impl(_get_undo_hmac_secret(), actor, action_type, payload)


def _verify_copilot_undo_payload(actor: "ActorContext", action_type: str, undo_payload: Dict[str, Any]) -> None:
    _verify_v2_undo_impl(_get_undo_hmac_secret(), actor, action_type, undo_payload)


READ_TOOL_META: Dict[str, Dict[str, Any]] = {
    name: {
        "roles": tuple(meta["roles"]),
        "label": meta["label"],
        "description": meta["description"],
    }
    for name, meta in READ_TOOL_SCHEMAS.items()
}

WRITE_ACTION_META: Dict[str, Dict[str, Any]] = {
    name: {
        "roles": tuple(meta["roles"]),
        "reversible": bool(meta["reversible"]),
        "cautionary": bool(meta.get("cautionary", False)),
    }
    for name, meta in WRITE_ACTION_SCHEMAS.items()
}


def _table_exists(conn: sqlite3.Connection, table_name: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
        (table_name,),
    ).fetchone()
    return row is not None


def _table_columns(conn: sqlite3.Connection, table_name: str) -> Set[str]:
    if not _table_exists(conn, table_name):
        return set()
    return {str(r[1]) for r in conn.execute(f"PRAGMA table_info({table_name})").fetchall()}


def _write_audit(conn: sqlite3.Connection, actor: ActorContext, action: str) -> None:
    if not _table_exists(conn, "audit_logs"):
        return
    try:
        conn.execute(
            "INSERT INTO audit_logs (user_role, username, action) VALUES (?, ?, ?)",
            (actor.role, actor.username, f"[Copilot] {action}"[:240]),
        )
    except Exception:
        pass


def _parse_class_csv(raw: Any) -> List[str]:
    text = str(raw or "").strip()
    if not text:
        return []
    if text.startswith("["):
        try:
            arr = json.loads(text)
            if isinstance(arr, list):
                return [str(x).strip() for x in arr if str(x).strip()]
        except Exception:
            pass
    return [part.strip() for part in text.split(",") if part.strip()]


def get_teacher_assigned_classes(conn: sqlite3.Connection, teacher_id: int) -> List[str]:
    """Return deduplicated list of classes assigned to a teacher."""
    seen: List[str] = []
    seen_low: Set[str] = set()

    def _add(val: str) -> None:
        clean = val.strip()
        if clean and clean.lower() not in seen_low:
            seen_low.add(clean.lower())
            seen.append(clean)

    cols = _table_columns(conn, "teachers")
    if cols:
        select_cols = [c for c in ("class", "teaching_classes", "class_teacher_of") if c in cols]
        if select_cols:
            row = conn.execute(
                f"SELECT {', '.join(select_cols)} FROM teachers WHERE id = ?",
                (teacher_id,),
            ).fetchone()
            if row:
                d = dict(row)
                for col in select_cols:
                    for item in _parse_class_csv(d.get(col)):
                        _add(item)

    if _table_exists(conn, "teacher_class_assignments"):
        tca_cols = _table_columns(conn, "teacher_class_assignments")
        if "teacher_id" in tca_cols and "class_name" in tca_cols:
            rows = conn.execute(
                "SELECT class_name FROM teacher_class_assignments WHERE teacher_id = ?",
                (teacher_id,),
            ).fetchall()
            for r in rows:
                _add(str(r[0] or ""))

    return seen


def can_actor_access_exam(
    conn: sqlite3.Connection,
    actor: ActorContext,
    exam_row: Dict[str, Any],
    *,
    min_role: str = "editor",
) -> bool:
    """
    Centralized RBAC policy (v2.21.0):
      - Admin: always True.
      - Teacher: resolved via `teacher_exam_access` (owner, co_teacher, editor).
        Unassigned exams (`teacher_id IS NULL`) return False for teachers.
      - `min_role` enforces collaborator tier boundaries (`editor` < `co_teacher` < `owner`).
    """
    if actor.role == "admin":
        return True
    if actor.role != "teacher":
        return False
    from cognitara.security.permissions import has_exam_role, teacher_exam_access

    eid = exam_row.get("id")
    if eid is not None:
        try:
            role_found = teacher_exam_access(conn, int(actor.user_id), int(eid))
            return has_exam_role(role_found, min_role)
        except Exception:
            pass
    tid = exam_row.get("teacher_id")
    if tid is not None:
        try:
            if int(tid) == int(actor.user_id):
                return has_exam_role("owner", min_role)
        except Exception:
            return False
    return False


def _get_accessible_exams(
    conn: sqlite3.Connection,
    actor: ActorContext,
    *,
    min_role: str = "editor",
) -> List[Dict[str, Any]]:
    rows = conn.execute("SELECT * FROM exams ORDER BY id DESC").fetchall()
    out: List[Dict[str, Any]] = []
    for r in rows:
        d = dict(r)
        if can_actor_access_exam(conn, actor, d, min_role=min_role):
            out.append(d)
    return out


def _resolve_exam_for_actor(
    conn: sqlite3.Connection,
    actor: ActorContext,
    exam_id: Any = None,
    exam_name: Any = None,
    *,
    min_role: str = "editor",
) -> Dict[str, Any]:
    if exam_id is not None and str(exam_id).strip() != "":
        try:
            eid = int(exam_id)
        except Exception:
            raise ValueError("Invalid exam_id.")
        row = conn.execute("SELECT * FROM exams WHERE id = ?", (eid,)).fetchone()
        if not row:
            raise ValueError(f"Exam #{eid} was not found.")
        d = dict(row)
        if not can_actor_access_exam(conn, actor, d, min_role=min_role):
            if actor.role == "teacher" and can_actor_access_exam(conn, actor, d, min_role="editor"):
                raise PermissionError(
                    f"This action requires '{min_role}' or primary owner access on '{d.get('name') or f'Exam #{eid}'}'."
                )
            raise PermissionError("You do not have permission to access this exam.")
        return d

    query = str(exam_name or "").strip().lower()
    accessible = _get_accessible_exams(conn, actor, min_role=min_role)
    if not accessible:
        if actor.role == "teacher" and min_role != "editor" and query:
            editor_accessible = _get_accessible_exams(conn, actor, min_role="editor")
            if any(query in str(e.get("name") or "").lower() for e in editor_accessible):
                raise PermissionError(f"This action requires '{min_role}' or primary owner access on that exam.")
        raise ValueError("No accessible exams found.")
    if not query:
        return accessible[0]

    exact = [e for e in accessible if str(e.get("name") or "").strip().lower() == query]
    if exact:
        return exact[0]
    partial = [
        e for e in accessible
        if query in str(e.get("name") or "").lower()
        or query in f"{e.get('class', '')} {e.get('name', '')} {e.get('subject_tag', '')}".lower()
    ]
    if partial:
        return partial[0]

    # Check if an inaccessible or lower-privilege exam matches to give a clean permission denial instead of silent miss
    if actor.role == "teacher":
        other = conn.execute(
            "SELECT * FROM exams WHERE LOWER(name) LIKE ? LIMIT 1",
            (f"%{query}%",),
        ).fetchone()
        if other and not can_actor_access_exam(conn, actor, dict(other), min_role=min_role):
            raise PermissionError("You do not have permission to access that exam.")
    raise ValueError(f"No accessible exam matching '{exam_name}' was found.")


def _get_accessible_students(conn: sqlite3.Connection, actor: ActorContext) -> List[Dict[str, Any]]:
    rows = [dict(r) for r in conn.execute("SELECT * FROM students ORDER BY class ASC, full_name ASC, username ASC").fetchall()]
    if actor.role == "admin":
        return rows
    assigned = {c.lower() for c in get_teacher_assigned_classes(conn, actor.user_id)}
    accessible_exam_ids = [int(e["id"]) for e in _get_accessible_exams(conn, actor)]
    attempted_sids: Set[int] = set()
    if accessible_exam_ids and _table_exists(conn, "scores"):
        marks = ",".join("?" for _ in accessible_exam_ids)
        for sr in conn.execute(f"SELECT DISTINCT student_id FROM scores WHERE exam_id IN ({marks})", accessible_exam_ids).fetchall():
            if sr[0] is not None:
                attempted_sids.add(int(sr[0]))
    out: List[Dict[str, Any]] = []
    for s in rows:
        cls_low = str(s.get("class") or "").strip().lower()
        if (cls_low and cls_low in assigned) or int(s["id"]) in attempted_sids:
            out.append(s)
    return out


# ---------------------------------------------------------------------------
# Read Tools
# ---------------------------------------------------------------------------

def run_read_tool(
    conn: sqlite3.Connection,
    actor: ActorContext,
    tool_name: str,
    args: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Execute a role-validated read-only database tool against SQLite."""
    meta = READ_TOOL_META.get(tool_name)
    if not meta:
        raise ValueError(f"Unknown read tool: {tool_name}")
    if actor.role not in meta["roles"]:
        from cognitara.security.permissions import get_teacher_ce_grants
        from cognitara.services.copilot_schemas import ce_grants_allow_tool

        ce_allowed = False
        if actor.role == "teacher":
            grants = get_teacher_ce_grants(conn, int(actor.user_id))
            ce_allowed = ce_grants_allow_tool(grants, tool_name, is_write=False)
        if not ce_allowed:
            raise PermissionError(f"Tool '{tool_name}' requires admin access.")

    params = args or {}

    if tool_name == "get_school_overview":
        return _tool_school_overview(conn, actor)
    if tool_name == "list_exams":
        return _tool_list_exams(conn, actor, params)
    if tool_name == "get_exam_results_summary":
        return _tool_exam_results_summary(conn, actor, params)
    if tool_name == "get_exam_item_difficulty":
        return _tool_exam_item_difficulty(conn, actor, params)
    if tool_name == "get_exam_questions":
        return _tool_exam_questions(conn, actor, params)
    if tool_name == "search_students":
        return _tool_search_students(conn, actor, params)
    if tool_name == "get_student_performance":
        return _tool_student_performance(conn, actor, params)
    if tool_name == "get_class_analytics":
        return _tool_class_analytics(conn, actor, params)
    if tool_name == "compare_classes":
        return _tool_compare_classes(conn, actor)
    if tool_name == "list_pending_students":
        return _tool_list_pending_students(conn, params)
    if tool_name == "list_teachers":
        return _tool_list_teachers(conn)
    if tool_name == "get_warning_logs":
        return _tool_warning_logs(conn, actor, params)
    if tool_name == "get_audit_logs":
        return _tool_audit_logs(conn, params)
    if tool_name == "get_live_attempts":
        return _tool_live_attempts(conn, actor, params)

    v2_res = _run_v2_read_tool(conn, actor, tool_name, params, _v2_helpers())
    if v2_res is not None:
        return v2_res

    raise ValueError(f"Unhandled read tool: {tool_name}")


def _v2_helpers() -> Dict[str, Any]:
    return {
        "table_exists": _table_exists,
        "table_columns": _table_columns,
        "write_audit": _write_audit,
        "get_accessible_exams": _get_accessible_exams,
        "get_accessible_students": _get_accessible_students,
        "resolve_exam_for_actor": _resolve_exam_for_actor,
        "get_teacher_assigned_classes": get_teacher_assigned_classes,
        "parse_bool": _parse_bool,
        "require_int": _require_int,
        "safe_relative_href": safe_relative_href,
        "get_undo_hmac_secret": _get_undo_hmac_secret,
    }


def validate_staged_action_params(
    conn: sqlite3.Connection,
    actor: ActorContext,
    action_type: str,
    params: Optional[Dict[str, Any]] = None,
    *,
    working_state: Optional[Dict[str, Any]] = None,
    memories: Optional[List[Dict[str, Any]]] = None,
) -> tuple[Dict[str, Any], List[str]]:
    return _validate_staged_v2_impl(
        conn,
        actor,
        action_type,
        params or {},
        _v2_helpers(),
        working_state=working_state,
        memories=memories,
    )


def validate_staged_plan(
    conn: sqlite3.Connection,
    actor: ActorContext,
    plan_spec: Optional[Dict[str, Any]] = None,
    *,
    working_state: Optional[Dict[str, Any]] = None,
    memories: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    return _validate_staged_plan_v2_impl(
        conn,
        actor,
        plan_spec or {},
        _v2_helpers(),
        working_state=working_state,
        memories=memories,
    )


def _tool_school_overview(conn: sqlite3.Connection, actor: ActorContext) -> Dict[str, Any]:
    exams = _get_accessible_exams(conn, actor)
    exam_ids = [int(e["id"]) for e in exams]
    students = _get_accessible_students(conn, actor)

    active_exams = sum(1 for e in exams if int(e.get("active") or 0) == 1 and int(e.get("deactivated") or 0) == 0)
    deactivated_exams = sum(1 for e in exams if int(e.get("deactivated") or 0) == 1)

    completed_attempts = 0
    in_progress = 0
    avg_score = 0.0
    if exam_ids and _table_exists(conn, "scores"):
        marks = ",".join("?" for _ in exam_ids)
        row = conn.execute(
            f"""
            SELECT
                SUM(CASE WHEN submitted = 1 THEN 1 ELSE 0 END) AS comp,
                SUM(CASE WHEN submitted = 0 AND status = 'in_progress' THEN 1 ELSE 0 END) AS live,
                AVG(CASE WHEN submitted = 1 THEN percentage END) AS avg_pct
            FROM scores WHERE exam_id IN ({marks})
            """,
            exam_ids,
        ).fetchone()
        if row:
            completed_attempts = int(row["comp"] or 0)
            in_progress = int(row["live"] or 0)
            avg_score = round(float(row["avg_pct"] or 0.0), 1)

    warnings_count = 0
    if exam_ids and _table_exists(conn, "warning_logs"):
        marks = ",".join("?" for _ in exam_ids)
        warnings_count = int(
            conn.execute(f"SELECT COUNT(*) FROM warning_logs WHERE exam_id IN ({marks})", exam_ids).fetchone()[0] or 0
        )

    approved_cnt = sum(1 for s in students if str(s.get("status") or "approved") == "approved")
    out: Dict[str, Any] = {
        "scope": "school" if actor.role == "admin" else "teacher",
        "school_wide_access": actor.role == "admin",
        "total_exams": len(exams),
        "active_exams": active_exams,
        "inactive_exams": max(0, len(exams) - active_exams - deactivated_exams),
        "deactivated_exams": deactivated_exams,
        "approved_students": approved_cnt,
        "students_in_scope": approved_cnt,
        "completed_attempts": completed_attempts,
        "live_in_progress_attempts": in_progress,
        "average_score_pct": avg_score,
        "warnings_logged": warnings_count,
    }
    if actor.role == "admin":
        pending_count = 0
        if _table_exists(conn, "pending_registrations"):
            pending_count = int(
                conn.execute("SELECT COUNT(*) FROM pending_registrations WHERE status = 'pending'").fetchone()[0] or 0
            )
        teachers_count = int(conn.execute("SELECT COUNT(*) FROM teachers").fetchone()[0] or 0) if _table_exists(conn, "teachers") else 0
        out["pending_student_approvals"] = pending_count
        out["total_teachers"] = teachers_count
    else:
        out["assigned_classes"] = get_teacher_assigned_classes(conn, actor.user_id)
        out["note"] = "Scoped strictly to this teacher's assigned classes and exams. School-wide counts across all classes require School Administrator access."
    return out


def _tool_list_exams(conn: sqlite3.Connection, actor: ActorContext, params: Dict[str, Any]) -> Dict[str, Any]:
    cls_filter = str(params.get("class_name") or "").strip().lower()
    query = str(params.get("query") or "").strip().lower()
    active_only = _parse_bool(params.get("active_only"), False)
    inactive_only = _parse_bool(params.get("inactive_only"), False)
    has_secs = _table_exists(conn, "exam_sections")

    exams = _get_accessible_exams(conn, actor)
    results: List[Dict[str, Any]] = []
    for e in exams:
        if cls_filter and str(e.get("class") or "").strip().lower() != cls_filter:
            continue
        is_act = int(e.get("active") or 0) == 1 and int(e.get("deactivated") or 0) == 0
        is_deact = int(e.get("deactivated") or 0) == 1
        if active_only and not is_act:
            continue
        if inactive_only and (is_act or is_deact):
            continue
        if query and query not in f"{e.get('name', '')} {e.get('class', '')} {e.get('subject_tag', '')}".lower():
            continue

        eid = int(e["id"])
        q_cnt = int(conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ?", (eid,)).fetchone()[0] or 0)
        att_row = conn.execute(
            "SELECT COUNT(*) AS cnt, AVG(percentage) AS avg_pct FROM scores WHERE exam_id = ? AND submitted = 1",
            (eid,),
        ).fetchone()
        secs = []
        if has_secs:
            srows = conn.execute(
                "SELECT id, section_name FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC",
                (eid,),
            ).fetchall()
            secs = [{"id": int(s["id"]), "name": str(s["section_name"] or "Section A")} for s in srows]
        results.append({
            "id": eid,
            "name": str(e.get("name") or ""),
            "class": str(e.get("class") or ""),
            "subject_tag": str(e.get("subject_tag") or "General"),
            "duration": int(e.get("duration") or 30),
            "active": bool(int(e.get("active") or 0)),
            "deactivated": is_deact,
            "results_released": bool(int(e.get("results_released") if e.get("results_released") is not None else 1)),
            "calculator_type": str(e.get("calculator_type") or "none"),
            "max_warnings": int(e.get("max_warnings") or 5),
            "question_count": q_cnt,
            "completed_attempts": int(att_row["cnt"] or 0) if att_row else 0,
            "avg_score_pct": round(float(att_row["avg_pct"] or 0.0), 1) if att_row and att_row["avg_pct"] is not None else None,
            "sections": secs,
        })
        if len(results) >= 30:
            break
    return {"exams": results, "total_matched": len(results)}


def _tool_exam_results_summary(conn: sqlite3.Connection, actor: ActorContext, params: Dict[str, Any]) -> Dict[str, Any]:
    exam = _resolve_exam_for_actor(conn, actor, params.get("exam_id"), params.get("exam_name"), min_role="co_teacher")
    eid = int(exam["id"])
    rows = conn.execute(
        """
        SELECT sc.id, sc.student_id, sc.score, sc.total, sc.percentage, sc.warnings_count,
               st.full_name, st.username, st.class AS student_class
        FROM scores sc
        LEFT JOIN students st ON st.id = sc.student_id
        WHERE sc.exam_id = ? AND sc.submitted = 1
        ORDER BY sc.percentage DESC, sc.score DESC
        """,
        (eid,),
    ).fetchall()
    pcts = [float(r["percentage"] or 0.0) for r in rows]
    passed = sum(1 for p in pcts if p >= 50.0)
    grade_dist = {"A (75+)": 0, "B (65-74)": 0, "C (55-64)": 0, "D (45-54)": 0, "F (<45)": 0}
    for p in pcts:
        if p >= 75:
            grade_dist["A (75+)"] += 1
        elif p >= 65:
            grade_dist["B (65-74)"] += 1
        elif p >= 55:
            grade_dist["C (55-64)"] += 1
        elif p >= 45:
            grade_dist["D (45-54)"] += 1
        else:
            grade_dist["F (<45)"] += 1

    def _fmt(r: sqlite3.Row) -> Dict[str, Any]:
        return {
            "student_id": r["student_id"],
            "name": str(r["full_name"] or r["username"] or f"Student #{r['student_id']}"),
            "class": str(r["student_class"] or ""),
            "score": int(r["score"] or 0),
            "total": int(r["total"] or 0),
            "percentage": round(float(r["percentage"] or 0.0), 1),
            "warnings": int(r["warnings_count"] or 0),
        }

    return {
        "exam_id": eid,
        "exam_name": str(exam.get("name") or ""),
        "class": str(exam.get("class") or ""),
        "completed_attempts": len(rows),
        "average_pct": round(sum(pcts) / len(pcts), 1) if pcts else 0.0,
        "median_pct": round(statistics.median(pcts), 1) if pcts else 0.0,
        "highest_pct": round(max(pcts), 1) if pcts else 0.0,
        "lowest_pct": round(min(pcts), 1) if pcts else 0.0,
        "pass_rate_pct": round((passed / len(pcts)) * 100.0, 1) if pcts else 0.0,
        "grade_distribution": grade_dist,
        "top_students": [_fmt(r) for r in rows[:5]],
        "struggling_students": [_fmt(r) for r in list(reversed(rows[-5:]))] if rows else [],
    }


def _tool_exam_item_difficulty(conn: sqlite3.Connection, actor: ActorContext, params: Dict[str, Any]) -> Dict[str, Any]:
    exam = _resolve_exam_for_actor(conn, actor, params.get("exam_id"), params.get("exam_name"), min_role="co_teacher")
    eid = int(exam["id"])
    order = str(params.get("order") or "hardest").strip().lower()

    q_rows = conn.execute(
        """
        SELECT id, section_id, question, option1, option2, option3, option4, answer, display_order
        FROM questions
        WHERE exam_id = ?
        ORDER BY COALESCE(section_id, 0) ASC, display_order ASC, id ASC
        """,
        (eid,),
    ).fetchall()

    completed_attempts = int(
        conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ? AND submitted = 1", (eid,)).fetchone()[0] or 0
    )

    resp_by_q: Dict[int, List[Dict[str, Any]]] = {}
    if _table_exists(conn, "exam_question_responses"):
        for rr in conn.execute(
            """
            SELECT question_id, user_answer, is_correct, time_spent
            FROM exam_question_responses
            WHERE exam_id = ?
            """,
            (eid,),
        ).fetchall():
            qid = int(rr["question_id"])
            resp_by_q.setdefault(qid, []).append(dict(rr))

    items: List[Dict[str, Any]] = []
    for idx, q in enumerate(q_rows, start=1):
        qid = int(q["id"])
        resps = resp_by_q.get(qid, [])
        attempts = len(resps)
        if attempts == 0:
            continue
        correct_cnt = sum(1 for r in resps if int(r.get("is_correct") or 0) == 1)
        wrong_cnt = attempts - correct_cnt
        acc_pct = round((correct_cnt / attempts) * 100.0, 1)
        wrong_pct = round((wrong_cnt / attempts) * 100.0, 1)

        wrong_counts: Dict[str, int] = {}
        for r in resps:
            if int(r.get("is_correct") or 0) == 0:
                ans = str(r.get("user_answer") or "").strip() or "(Blank)"
                wrong_counts[ans] = wrong_counts.get(ans, 0) + 1
        top_wrong = max(wrong_counts.items(), key=lambda kv: kv[1])[0] if wrong_counts else None

        times = [float(r["time_spent"]) for r in resps if r.get("time_spent") is not None and float(r["time_spent"]) > 0]
        avg_time = round(sum(times) / len(times), 1) if times else None

        o1, o2, o3, o4 = str(q["option1"] or ""), str(q["option2"] or ""), str(q["option3"] or ""), str(q["option4"] or "")
        items.append({
            "question_index": idx,
            "question_id": qid,
            "section_id": q["section_id"],
            "question_text": str(q["question"] or "")[:240],
            "correct_answer_letter": resolve_stored_answer_letter(str(q["answer"] or ""), o1, o2, o3, o4),
            "correct_answer_text": str(q["answer"] or ""),
            "attempts": attempts,
            "correct_count": correct_cnt,
            "wrong_count": wrong_cnt,
            "accuracy_pct": acc_pct,
            "wrong_pct": wrong_pct,
            "most_common_wrong_option": top_wrong,
            "avg_time_sec": avg_time,
        })

    if order == "easiest":
        items.sort(key=lambda x: (-x["accuracy_pct"], -x["attempts"], x["question_index"]))
    else:
        items.sort(key=lambda x: (x["accuracy_pct"], -x["attempts"], x["question_index"]))

    result: Dict[str, Any] = {
        "exam_id": eid,
        "exam_name": str(exam.get("name") or ""),
        "class": str(exam.get("class") or ""),
        "completed_attempts": completed_attempts,
        "analyzed_questions": len(items),
        "items": items[:30],
    }
    if not items:
        result["item_data_unavailable_reason"] = (
            "No per-question student responses are recorded for this exam yet."
            if completed_attempts == 0
            else "Summary scores exist, but per-question response logs were not captured for this exam."
        )
    return result


def _tool_exam_questions(conn: sqlite3.Connection, actor: ActorContext, params: Dict[str, Any]) -> Dict[str, Any]:
    exam = _resolve_exam_for_actor(conn, actor, params.get("exam_id"), params.get("exam_name"))
    eid = int(exam["id"])
    sec_id = params.get("section_id")
    limit = max(1, min(30, int(params.get("limit") or 30)))

    if sec_id is not None and str(sec_id).strip() != "":
        rows = conn.execute(
            """
            SELECT id, section_id, question, option1, option2, option3, option4, answer, explanation, image
            FROM questions
            WHERE exam_id = ? AND section_id = ?
            ORDER BY display_order ASC, id ASC
            LIMIT ?
            """,
            (eid, int(sec_id), limit),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT id, section_id, question, option1, option2, option3, option4, answer, explanation, image
            FROM questions
            WHERE exam_id = ?
            ORDER BY COALESCE(section_id, 0) ASC, display_order ASC, id ASC
            LIMIT ?
            """,
            (eid, limit),
        ).fetchall()

    out = []
    for idx, r in enumerate(rows, start=1):
        o1, o2, o3, o4 = str(r["option1"] or ""), str(r["option2"] or ""), str(r["option3"] or ""), str(r["option4"] or "")
        out.append({
            "index": idx,
            "id": int(r["id"]),
            "section_id": r["section_id"],
            "question": str(r["question"] or "")[:280],
            "A": o1[:120],
            "B": o2[:120],
            "C": o3[:120],
            "D": o4[:120],
            "answer": resolve_stored_answer_letter(str(r["answer"] or ""), o1, o2, o3, o4),
            "explanation": str(r["explanation"] or "")[:180],
            "has_image": bool(r["image"]),
        })
    return {"exam_id": eid, "exam_name": str(exam.get("name") or ""), "questions": out}


def _tool_search_students(conn: sqlite3.Connection, actor: ActorContext, params: Dict[str, Any]) -> Dict[str, Any]:
    q = str(params.get("query") or "").strip().lower()
    cls_filter = str(params.get("class_name") or "").strip().lower()
    status_filter = str(params.get("status") or "").strip().lower()

    students = _get_accessible_students(conn, actor)
    accessible_eids = [int(e["id"]) for e in _get_accessible_exams(conn, actor)] if actor.role == "teacher" else None
    matched = []
    for s in students:
        if cls_filter and str(s.get("class") or "").strip().lower() != cls_filter:
            continue
        if status_filter and str(s.get("status") or "approved").strip().lower() != status_filter:
            continue
        hay = f"{s.get('full_name', '')} {s.get('username', '')} {s.get('class', '')}".lower()
        if q and q not in hay:
            continue
        sid = int(s["id"])
        if accessible_eids is not None:
            if not accessible_eids:
                sc = None
            else:
                ph = ",".join("?" for _ in accessible_eids)
                sc = conn.execute(
                    f"SELECT COUNT(*) AS cnt, AVG(percentage) AS avg_pct FROM scores WHERE student_id = ? AND submitted = 1 AND exam_id IN ({ph})",
                    (sid, *accessible_eids),
                ).fetchone()
        else:
            sc = conn.execute(
                "SELECT COUNT(*) AS cnt, AVG(percentage) AS avg_pct FROM scores WHERE student_id = ? AND submitted = 1",
                (sid,),
            ).fetchone()
        matched.append({
            "id": sid,
            "full_name": str(s.get("full_name") or s.get("username") or ""),
            "username": str(s.get("username") or ""),
            "class": str(s.get("class") or ""),
            "specialisation": str(s.get("specialisation") or "General"),
            "status": str(s.get("status") or "approved"),
            "exams_taken": int(sc["cnt"] or 0) if sc else 0,
            "average_pct": round(float(sc["avg_pct"] or 0.0), 1) if sc and sc["avg_pct"] is not None else None,
        })
        if len(matched) >= 30:
            break
    return {"students": matched, "count": len(matched)}


def _tool_student_performance(conn: sqlite3.Connection, actor: ActorContext, params: Dict[str, Any]) -> Dict[str, Any]:
    accessible = _get_accessible_students(conn, actor)
    sid = params.get("student_id")
    sname = str(params.get("student_name") or "").strip().lower()

    target: Optional[Dict[str, Any]] = None
    if sid is not None and str(sid).strip() != "":
        sid_int = _require_int(sid, "student_id")
        for s in accessible:
            if int(s["id"]) == sid_int:
                target = s
                break
        if not target:
            exists = conn.execute("SELECT id FROM students WHERE id = ?", (sid_int,)).fetchone()
            if exists and actor.role == "teacher":
                raise PermissionError("You do not have permission to view this student.")
            raise ValueError(f"Student #{sid_int} not found.")
    elif sname:
        for s in accessible:
            if sname in f"{s.get('full_name', '')} {s.get('username', '')}".lower():
                target = s
                break
        if not target:
            raise ValueError(f"No accessible student matching '{params.get('student_name')}' was found.")
    else:
        raise ValueError("Provide student_id or student_name.")

    tid = int(target["id"])
    exam_ids = [int(e["id"]) for e in _get_accessible_exams(conn, actor, min_role="co_teacher")]
    exam_id_set = set(exam_ids)
    rows = conn.execute(
        """
        SELECT sc.exam_id, sc.score, sc.total, sc.percentage, sc.warnings_count, sc.end_time,
               e.name AS exam_name, e.subject_tag
        FROM scores sc
        LEFT JOIN exams e ON e.id = sc.exam_id
        WHERE sc.student_id = ? AND sc.submitted = 1
        ORDER BY sc.id DESC
        """,
        (tid,),
    ).fetchall()
    history = []
    for r in rows:
        if actor.role == "teacher" and int(r["exam_id"]) not in exam_id_set:
            continue
        history.append({
            "exam_id": int(r["exam_id"]),
            "exam_name": str(r["exam_name"] or f"Exam #{r['exam_id']}"),
            "subject": str(r["subject_tag"] or "General"),
            "score": int(r["score"] or 0),
            "total": int(r["total"] or 0),
            "percentage": round(float(r["percentage"] or 0.0), 1),
            "warnings": int(r["warnings_count"] or 0),
        })
    pcts = [h["percentage"] for h in history]
    cls_name = str(target.get("class") or "")
    if actor.role == "teacher":
        if exam_ids:
            ph = ",".join("?" for _ in exam_ids)
            class_avg_row = conn.execute(
                f"""
                SELECT AVG(sc.percentage) AS avg_pct
                FROM scores sc
                JOIN students st ON st.id = sc.student_id
                WHERE sc.submitted = 1 AND st.class = ? AND sc.exam_id IN ({ph})
                """,
                (cls_name, *exam_ids),
            ).fetchone()
        else:
            class_avg_row = None
    else:
        class_avg_row = conn.execute(
            """
            SELECT AVG(sc.percentage) AS avg_pct
            FROM scores sc
            JOIN students st ON st.id = sc.student_id
            WHERE sc.submitted = 1 AND st.class = ?
            """,
            (cls_name,),
        ).fetchone()
    actor_form_cls = ""
    if actor.role == "teacher" and _table_exists(conn, "teachers") and "class_teacher_of" in _table_columns(conn, "teachers"):
        t_row = conn.execute("SELECT class_teacher_of FROM teachers WHERE id = ?", (actor.user_id,)).fetchone()
        if t_row:
            actor_form_cls = str(t_row["class_teacher_of"] or "").strip()
    can_promote = actor.role == "admin" or (
        bool(actor_form_cls) and actor_form_cls.lower() == cls_name.strip().lower()
    )
    return {
        "student_id": tid,
        "full_name": str(target.get("full_name") or target.get("username") or ""),
        "username": str(target.get("username") or ""),
        "class": cls_name,
        "exams_taken": len(history),
        "average_pct": round(sum(pcts) / len(pcts), 1) if pcts else 0.0,
        "class_average_pct": round(float(class_avg_row["avg_pct"] or 0.0), 1) if class_avg_row and class_avg_row["avg_pct"] is not None else None,
        "best_pct": max(pcts) if pcts else None,
        "lowest_pct": min(pcts) if pcts else None,
        "history": history[:20],
        "actor_is_form_teacher": bool(actor_form_cls),
        "actor_form_class": actor_form_cls,
        "can_promote_this_student": can_promote,
    }


def _tool_class_analytics(conn: sqlite3.Connection, actor: ActorContext, params: Dict[str, Any]) -> Dict[str, Any]:
    cls_filter = str(params.get("class_name") or "").strip().lower()
    exams = _get_accessible_exams(conn, actor, min_role="co_teacher")
    by_class: Dict[str, Dict[str, Any]] = {}
    for e in exams:
        cname = str(e.get("class") or "Unassigned").strip() or "Unassigned"
        if cls_filter and cname.lower() != cls_filter:
            continue
        eid = int(e["id"])
        rows = conn.execute("SELECT percentage FROM scores WHERE exam_id = ? AND submitted = 1", (eid,)).fetchall()
        pcts = [float(r[0] or 0.0) for r in rows]
        bucket = by_class.setdefault(cname, {"class": cname, "exams": [], "all_pcts": []})
        avg_e = round(sum(pcts) / len(pcts), 1) if pcts else None
        bucket["exams"].append({"exam_id": eid, "name": str(e.get("name") or ""), "attempts": len(pcts), "avg_pct": avg_e})
        bucket["all_pcts"].extend(pcts)

    summary = []
    for cname, b in sorted(by_class.items()):
        all_p = b["all_pcts"]
        passed = sum(1 for p in all_p if p >= 50.0)
        weakest = sorted([x for x in b["exams"] if x["avg_pct"] is not None], key=lambda x: x["avg_pct"])[:3]
        summary.append({
            "class": cname,
            "exam_count": len(b["exams"]),
            "completed_attempts": len(all_p),
            "average_pct": round(sum(all_p) / len(all_p), 1) if all_p else 0.0,
            "pass_rate_pct": round((passed / len(all_p)) * 100.0, 1) if all_p else 0.0,
            "weakest_exams": weakest,
        })
    return {"classes": summary[:20]}


def _tool_list_pending_students(conn: sqlite3.Connection, params: Dict[str, Any]) -> Dict[str, Any]:
    if not _table_exists(conn, "pending_registrations"):
        return {"pending_students": [], "count": 0}
    cls_filter = str(params.get("class_name") or "").strip().lower()
    rows = conn.execute(
        """
        SELECT id, username, full_name, email, class, specialisation, registered_at
        FROM pending_registrations
        WHERE status = 'pending'
        ORDER BY id DESC
        LIMIT 30
        """
    ).fetchall()
    out = []
    for r in rows:
        if cls_filter and str(r["class"] or "").strip().lower() != cls_filter:
            continue
        out.append({
            "id": int(r["id"]),
            "username": str(r["username"] or ""),
            "full_name": str(r["full_name"] or ""),
            "email": str(r["email"] or ""),
            "class": str(r["class"] or ""),
            "specialisation": str(r["specialisation"] or "General"),
            "registered_at": str(r["registered_at"] or ""),
        })
    return {"pending_students": out, "count": len(out)}


def _tool_list_teachers(conn: sqlite3.Connection) -> Dict[str, Any]:
    if not _table_exists(conn, "teachers"):
        return {"teachers": [], "count": 0}
    rows = conn.execute("SELECT * FROM teachers ORDER BY id ASC LIMIT 30").fetchall()
    out = []
    for r in rows:
        d = dict(r)
        tid = int(d["id"])
        ecnt = int(conn.execute("SELECT COUNT(*) FROM exams WHERE teacher_id = ?", (tid,)).fetchone()[0] or 0)
        out.append({
            "id": tid,
            "username": str(d.get("username") or ""),
            "full_name": str(d.get("full_name") or d.get("username") or ""),
            "teaching_classes": get_teacher_assigned_classes(conn, tid),
            "class_teacher_of": str(d.get("class_teacher_of") or ""),
            "exam_count": ecnt,
        })
    return {"teachers": out, "count": len(out)}


def _tool_warning_logs(conn: sqlite3.Connection, actor: ActorContext, params: Dict[str, Any]) -> Dict[str, Any]:
    if not _table_exists(conn, "warning_logs"):
        return {"warnings": [], "count": 0}
    limit = max(1, min(30, int(params.get("limit") or 20)))
    accessible_ids = {int(e["id"]) for e in _get_accessible_exams(conn, actor, min_role="co_teacher")}
    exam_filter = params.get("exam_id")
    if exam_filter is not None and str(exam_filter).strip() != "":
        exam = _resolve_exam_for_actor(conn, actor, exam_id=exam_filter, min_role="co_teacher")
        accessible_ids = {int(exam["id"])}
    student_q = str(params.get("student_name") or "").strip().lower()

    rows = conn.execute(
        "SELECT id, student_id, student_name, exam_id, exam_name, warning_message, warning_count, timestamp FROM warning_logs ORDER BY id DESC LIMIT 100"
    ).fetchall()
    out = []
    for r in rows:
        if actor.role == "teacher" and int(r["exam_id"] or 0) not in accessible_ids:
            continue
        if exam_filter is not None and str(exam_filter).strip() != "" and int(r["exam_id"] or 0) not in accessible_ids:
            continue
        if student_q and student_q not in str(r["student_name"] or "").lower():
            continue
        out.append({
            "id": int(r["id"]),
            "student_name": str(r["student_name"] or ""),
            "exam_id": r["exam_id"],
            "exam_name": str(r["exam_name"] or ""),
            "message": str(r["warning_message"] or ""),
            "warning_count": int(r["warning_count"] or 1),
            "timestamp": str(r["timestamp"] or ""),
        })
        if len(out) >= limit:
            break
    return {"warnings": out, "count": len(out)}


def _tool_audit_logs(conn: sqlite3.Connection, params: Dict[str, Any]) -> Dict[str, Any]:
    if not _table_exists(conn, "audit_logs"):
        return {"logs": [], "count": 0}
    limit = max(1, min(30, int(params.get("limit") or 20)))
    rows = conn.execute(
        "SELECT id, user_role, username, action, timestamp FROM audit_logs ORDER BY id DESC LIMIT ?",
        (limit,),
    ).fetchall()
    return {
        "logs": [
            {
                "id": int(r["id"]),
                "user_role": str(r["user_role"] or ""),
                "username": str(r["username"] or ""),
                "action": str(r["action"] or ""),
                "timestamp": str(r["timestamp"] or ""),
            }
            for r in rows
        ],
        "count": len(rows),
    }


def _tool_live_attempts(conn: sqlite3.Connection, actor: ActorContext, params: Dict[str, Any]) -> Dict[str, Any]:
    if not _table_exists(conn, "scores"):
        return {"live_attempts": [], "count": 0, "scope": "school" if actor.role == "admin" else "teacher"}
    accessible_ids = {int(e["id"]) for e in _get_accessible_exams(conn, actor, min_role="co_teacher")}
    if params.get("exam_id") is not None and str(params.get("exam_id")).strip() != "" or params.get("exam_name"):
        exam = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"), min_role="co_teacher")
        accessible_ids = {int(exam["id"])}
    paused_only = _parse_bool(params.get("paused_only"), False)
    resume_only = _parse_bool(params.get("resume_requested_only"), False)

    rows = conn.execute(
        """
        SELECT sc.id, sc.student_id, sc.exam_id, sc.current_progress, sc.warnings_count,
               sc.is_paused, sc.resume_requested, sc.remaining_time,
               st.full_name, st.username, e.name AS exam_name
        FROM scores sc
        LEFT JOIN students st ON st.id = sc.student_id
        LEFT JOIN exams e ON e.id = sc.exam_id
        WHERE sc.submitted = 0 AND sc.status = 'in_progress'
        ORDER BY sc.id DESC
        LIMIT 50
        """
    ).fetchall()
    out = []
    for r in rows:
        if int(r["exam_id"] or 0) not in accessible_ids:
            continue
        is_p = bool(int(r["is_paused"] or 0))
        res_req = bool(int(r["resume_requested"] or 0))
        if paused_only and not is_p:
            continue
        if resume_only and not res_req:
            continue
        out.append({
            "attempt_id": int(r["id"]),
            "student_id": r["student_id"],
            "student_name": str(r["full_name"] or r["username"] or ""),
            "exam_id": int(r["exam_id"]),
            "exam_name": str(r["exam_name"] or ""),
            "progress": str(r["current_progress"] or ""),
            "warnings_count": int(r["warnings_count"] or 0),
            "is_paused": is_p,
            "resume_requested": res_req,
            "remaining_time_sec": int(r["remaining_time"] or 0),
        })
        if len(out) >= 30:
            break
    return {
        "live_attempts": out,
        "count": len(out),
        "paused_count": sum(1 for x in out if x["is_paused"]),
        "resume_requests_count": sum(1 for x in out if x["resume_requested"]),
        "scope": "school" if actor.role == "admin" else "teacher",
    }


# ---------------------------------------------------------------------------
# Confirmed Write Actions + Atomic Undo
# ---------------------------------------------------------------------------

def execute_write_action(
    conn: sqlite3.Connection,
    actor: ActorContext,
    action_type: str,
    params: Optional[Dict[str, Any]] = None,
    undo: bool = False,
    undo_payload: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Execute a server-validated confirmed write action (or its Undo) against SQLite."""
    meta = WRITE_ACTION_META.get(action_type)
    if not meta:
        raise ValueError(f"Unsupported action: {action_type}")
    if actor.role not in meta["roles"]:
        ce_allowed = False
        if actor.role == "teacher":
            from cognitara.security.permissions import get_teacher_ce_grants
            from cognitara.services.copilot_schemas import ce_grants_allow_tool

            grants = get_teacher_ce_grants(conn, int(actor.user_id))
            ce_allowed = ce_grants_allow_tool(grants, action_type, is_write=True)
        if not ce_allowed:
            if "teacher" in meta["roles"] and "admin" not in meta["roles"]:
                raise PermissionError(
                    f"Action '{action_type}' is for Subject Teachers on regular class exams. Administrators author Common Entrance exams."
                )
            raise PermissionError(f"Action '{action_type}' requires admin permissions.")

    p = params or {}
    up = undo_payload or {}

    if action_type == "toggle_exam_active":
        return _exec_toggle_exam_active(conn, actor, p, undo, up)
    if action_type in ("deactivate_exam", "reactivate_exam"):
        return _exec_deactivate_or_reactivate_exam(conn, actor, action_type, p, undo, up)
    if action_type == "toggle_result_release":
        return _exec_toggle_result_release(conn, actor, p, undo, up)
    if action_type == "execute_plan":
        return _execute_plan_v2_impl(conn, actor, p, undo, up, _v2_helpers(), execute_write_action)
    if action_type == "create_exam":
        return _exec_create_exam(conn, actor, p, undo, up)
    if action_type == "insert_questions_to_exam":
        return _exec_insert_questions_to_exam(conn, actor, p, undo, up)
    if action_type == "update_exam_settings":
        return _exec_update_exam_settings(conn, actor, p, undo, up)
    if action_type == "pause_or_resume_attempt":
        return _exec_pause_or_resume_attempt(conn, actor, p, undo, up)
    if action_type == "approve_pending_students":
        return _exec_approve_pending_students(conn, actor, p)
    if action_type == "reject_pending_student":
        return _exec_reject_pending_student(conn, actor, p)
    if action_type == "reset_student_attempt":
        return _exec_reset_student_attempt(conn, actor, p)
    if action_type == "add_class":
        return _exec_add_class(conn, actor, p, undo, up)
    if action_type == "create_student":
        return _exec_create_student(conn, actor, p, undo, up)
    if action_type == "create_teacher":
        return _exec_create_teacher(conn, actor, p, undo, up)
    if action_type == "toggle_online_portal":
        return {"ok": False, "message": "Online portal access toggles are available in the Online Cloud Portal."}
    if action_type == "navigate":
        href = safe_relative_href(p.get("href"))
        if not href:
            raise ValueError("Invalid navigation target.")
        if actor.role == "teacher" and href.lower().startswith("/admin"):
            raise PermissionError("Administrator pages require School Administrator access.")
        return {"ok": True, "message": "Ready to navigate.", "href": href}

    v2_out = _execute_v2_write_action(conn, actor, action_type, p, undo, up, _v2_helpers())
    if v2_out is not None:
        return v2_out

    raise ValueError(f"Unhandled write action: {action_type}")


def _exec_toggle_exam_active(
    conn: sqlite3.Connection, actor: ActorContext, p: Dict[str, Any], undo: bool, up: Dict[str, Any]
) -> Dict[str, Any]:
    if undo:
        eid = _require_int(up.get("exam_id"), "exam_id")
        prev_active = 1 if _parse_bool(up.get("prev_active"), False) else 0
        exam = _resolve_exam_for_actor(conn, actor, exam_id=eid, min_role="co_teacher")
        conn.execute("UPDATE exams SET active = ? WHERE id = ?", (prev_active, eid))
        _write_audit(conn, actor, f"Undid exam status change on '{exam['name']}' (active={prev_active})")
        conn.commit()
        return {"ok": True, "message": f"Restored '{exam['name']}' to {'active' if prev_active else 'inactive'}.", "refresh_hint": "exams"}

    exam = _resolve_exam_for_actor(conn, actor, p.get("exam_id"), p.get("exam_name"), min_role="co_teacher")
    eid = int(exam["id"])
    prev_active = int(exam.get("active") or 0)
    target = 1 if _parse_bool(p.get("active"), not bool(prev_active)) else 0
    conn.execute("UPDATE exams SET active = ? WHERE id = ?", (target, eid))
    _write_audit(conn, actor, f"{'Activated' if target else 'Stopped'} exam '{exam['name']}' (#{eid})")
    conn.commit()
    return {
        "ok": True,
        "message": f"{'Activated' if target else 'Stopped'} '{exam['name']}'.",
        "undo_payload": {"exam_id": eid, "prev_active": prev_active},
        "refresh_hint": "exams",
    }


def _exec_deactivate_or_reactivate_exam(
    conn: sqlite3.Connection,
    actor: ActorContext,
    action_type: str,
    p: Dict[str, Any],
    undo: bool,
    up: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Safe Undo Parity (Spec Section 6.2):
    Updates active/deactivated flags ONLY without auto-submitting or altering live student attempts.
    """
    if undo:
        eid = _require_int(up.get("exam_id"), "exam_id")
        prev_active = 1 if _parse_bool(up.get("prev_active"), False) else 0
        prev_deact = 1 if _parse_bool(up.get("prev_deactivated"), False) else 0
        exam = _resolve_exam_for_actor(conn, actor, exam_id=eid, min_role="co_teacher")
        conn.execute("UPDATE exams SET active = ?, deactivated = ? WHERE id = ?", (prev_active, prev_deact, eid))
        _write_audit(conn, actor, f"Undid deactivate/reactivate on '{exam['name']}' (#{eid})")
        conn.commit()
        return {"ok": True, "message": f"Restored '{exam['name']}' to its previous status.", "refresh_hint": "exams"}

    exam = _resolve_exam_for_actor(conn, actor, p.get("exam_id"), p.get("exam_name"), min_role="co_teacher")
    eid = int(exam["id"])
    prev_active = int(exam.get("active") or 0)
    prev_deact = int(exam.get("deactivated") or 0)
    live_cnt = int(
        conn.execute(
            "SELECT COUNT(*) FROM scores WHERE exam_id = ? AND submitted = 0 AND status = 'in_progress'",
            (eid,),
        ).fetchone()[0]
        or 0
    )

    if action_type == "deactivate_exam":
        conn.execute("UPDATE exams SET active = 0, deactivated = 1 WHERE id = ?", (eid,))
        note = str(p.get("note") or p.get("reason") or "").strip()[:240]
        if note and _table_exists(conn, "exam_deactivation_notes"):
            note_cols = _table_columns(conn, "exam_deactivation_notes")
            col_name = "reason" if "reason" in note_cols else ("note" if "note" in note_cols else "")
            if col_name:
                conn.execute(
                    f"INSERT INTO exam_deactivation_notes (exam_id, {col_name}, admin_username) VALUES (?, ?, ?)",
                    (eid, note, actor.username),
                )
        _write_audit(conn, actor, f"Deactivated exam '{exam['name']}' (#{eid}, live untouched={live_cnt})")
        conn.commit()
        msg = f"Deactivated '{exam['name']}'."
        if live_cnt:
            msg += f" {live_cnt} live attempt(s) were left untouched."
        return {
            "ok": True,
            "message": msg,
            "live_attempts_untouched": live_cnt,
            "undo_payload": {"exam_id": eid, "prev_active": prev_active, "prev_deactivated": prev_deact},
            "refresh_hint": "exams",
        }

    # reactivate_exam
    conn.execute("UPDATE exams SET deactivated = 0 WHERE id = ?", (eid,))
    _write_audit(conn, actor, f"Reactivated exam '{exam['name']}' (#{eid})")
    conn.commit()
    return {
        "ok": True,
        "message": f"Reactivated '{exam['name']}'.",
        "undo_payload": {"exam_id": eid, "prev_active": prev_active, "prev_deactivated": prev_deact},
        "refresh_hint": "exams",
    }


def _exec_toggle_result_release(
    conn: sqlite3.Connection, actor: ActorContext, p: Dict[str, Any], undo: bool, up: Dict[str, Any]
) -> Dict[str, Any]:
    if actor.role == "teacher" and _table_exists(conn, "school_settings"):
        s_cols = _table_columns(conn, "school_settings")
        if "allow_teacher_release" in s_cols:
            row = conn.execute("SELECT allow_teacher_release FROM school_settings WHERE id = 1").fetchone()
            if row and int(row[0] or 0) == 0:
                raise PermissionError("School settings do not allow teachers to toggle result release.")

    e_cols = _table_columns(conn, "exams")
    if "results_released" not in e_cols:
        raise ValueError("Result release toggle is not enabled in this database schema.")

    if undo:
        eid = _require_int(up.get("exam_id"), "exam_id")
        prev_rel = 1 if _parse_bool(up.get("prev_released"), False) else 0
        exam = _resolve_exam_for_actor(conn, actor, exam_id=eid, min_role="co_teacher")
        conn.execute("UPDATE exams SET results_released = ? WHERE id = ?", (prev_rel, eid))
        if "results_released" in _table_columns(conn, "scores"):
            conn.execute("UPDATE scores SET results_released = ? WHERE exam_id = ? AND submitted = 1", (prev_rel, eid))
        _write_audit(conn, actor, f"Undid result release change on '{exam['name']}'")
        conn.commit()
        return {"ok": True, "message": f"Restored result visibility for '{exam['name']}'.", "refresh_hint": "results"}

    exam = _resolve_exam_for_actor(conn, actor, p.get("exam_id"), p.get("exam_name"), min_role="co_teacher")
    eid = int(exam["id"])
    prev_rel = int(exam.get("results_released") if exam.get("results_released") is not None else 1)
    target = 1 if _parse_bool(p.get("released"), not bool(prev_rel)) else 0
    conn.execute("UPDATE exams SET results_released = ? WHERE id = ?", (target, eid))
    if "results_released" in _table_columns(conn, "scores"):
        conn.execute("UPDATE scores SET results_released = ? WHERE exam_id = ? AND submitted = 1", (target, eid))
    _write_audit(conn, actor, f"{'Released' if target else 'Hid'} results for '{exam['name']}'")
    conn.commit()
    return {
        "ok": True,
        "message": f"{'Released' if target else 'Hid'} results for '{exam['name']}'.",
        "undo_payload": {"exam_id": eid, "prev_released": prev_rel},
        "refresh_hint": "results",
    }


def _resolve_copilot_subject(
    conn: sqlite3.Connection,
    raw_subject: Any,
    *,
    subject_id: Any = None,
    allow_archived_id: Optional[int] = None,
    fallback_general: bool = True,
) -> tuple[str, Optional[int]]:
    """Enforce the school Subject Catalog when `subjects` has active courses."""
    if not _table_exists(conn, "subjects"):
        return (str(raw_subject or "General").strip()[:60] or "General"), None
    from cognitara.services.subject_service import list_subjects, resolve_registered_subject

    active_subjects = list_subjects(conn, include_inactive=False)
    if not active_subjects:
        return (str(raw_subject or "General").strip()[:60] or "General"), None

    raw_clean = str(raw_subject or "").strip()
    sid_int = None
    if subject_id is not None and str(subject_id).strip() != "":
        try:
            sid_int = int(subject_id)
        except Exception:
            sid_int = None

    if not raw_clean and sid_int is None:
        if fallback_general:
            gen = resolve_registered_subject(conn, "General")
            if gen:
                return str(gen["name"]), int(gen["id"])
        sample = ", ".join(s["name"] for s in active_subjects[:12])
        raise ValueError(f"Choose a registered subject from the school Subject Catalog: {sample}.")

    resolved = resolve_registered_subject(
        conn,
        raw_clean,
        subject_id=sid_int,
        allow_archived_id=allow_archived_id,
    )
    if not resolved:
        sample = ", ".join(s["name"] for s in active_subjects[:12])
        raise ValueError(
            f"'{raw_clean or sid_int}' is not a registered subject in the school Subject Catalog. "
            f"Choose one of: {sample}."
        )
    return str(resolved["name"]), int(resolved["id"])


def _exec_create_exam(
    conn: sqlite3.Connection,
    actor: ActorContext,
    p: Dict[str, Any],
    undo: bool,
    up: Dict[str, Any],
    *,
    commit: bool = True,
) -> Dict[str, Any]:
    if undo:
        eid = _require_int(up.get("exam_id"), "exam_id")
        exam = _resolve_exam_for_actor(conn, actor, exam_id=eid, min_role="owner")
        if actor.role == "teacher":
            owner_tid = exam.get("teacher_id")
            if owner_tid is None or int(owner_tid) != int(actor.user_id):
                raise PermissionError("Teachers can only undo exams they created themselves.")
        att_cnt = int(conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ?", (eid,)).fetchone()[0] or 0)
        if att_cnt > 0:
            return {"ok": False, "message": "Cannot undo exam creation because students already attempted it."}
        q_cnt = int(conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ?", (eid,)).fetchone()[0] or 0)
        if q_cnt > 0:
            return {"ok": False, "message": "Cannot undo exam creation because this exam already contains questions."}
        conn.execute("DELETE FROM exam_sections WHERE exam_id = ?", (eid,))
        conn.execute("DELETE FROM exams WHERE id = ?", (eid,))
        _write_audit(conn, actor, f"Undid creation of empty exam '{exam['name']}' (#{eid})")
        if commit:
            conn.commit()
        return {"ok": True, "message": f"Removed newly created exam '{exam['name']}'.", "refresh_hint": "exams"}

    name = str(p.get("name") or "").strip()[:140]
    class_name = str(p.get("class_name") or p.get("class") or "").strip()[:60]
    if not name or not class_name:
        raise ValueError("Exam name and class_name are required.")
    if actor.role == "teacher":
        assigned = {c.lower() for c in get_teacher_assigned_classes(conn, actor.user_id)}
        if class_name.lower() not in assigned:
            raise PermissionError(f"You are not assigned to create exams for '{class_name}'.")
    duration = max(5, min(360, _require_int(p.get("duration") if p.get("duration") is not None else 30, "duration")))
    subject_tag, subject_id = _resolve_copilot_subject(
        conn,
        p.get("subject_tag") or p.get("subject"),
        subject_id=p.get("subject_id"),
        fallback_general=True,
    )
    spec = str(p.get("specialisation") or "General").strip()[:60] or "General"
    calc = str(p.get("calculator_type") or "none").strip().lower()
    if calc not in ("none", "simple", "advanced"):
        calc = "none"
    max_warn = max(1, min(20, _require_int(p.get("max_warnings") if p.get("max_warnings") is not None else 5, "max_warnings")))
    teacher_id = actor.user_id if actor.role == "teacher" else (_require_int(p["teacher_id"], "teacher_id") if p.get("teacher_id") else None)

    e_cols = _table_columns(conn, "exams")
    cols = ["name", "class", "duration", "active", "teacher_id", "calculator_type", "max_warnings", "subject_tag"]
    vals: List[Any] = [name, class_name, duration, 0, teacher_id, calc, max_warn, subject_tag]
    if "specialisation_tag" in e_cols:
        cols.append("specialisation_tag")
        vals.append(spec)
    elif "specialisation" in e_cols:
        cols.append("specialisation")
        vals.append(spec)
    if "subject_id" in e_cols and subject_id is not None:
        cols.append("subject_id")
        vals.append(subject_id)
    if "difficulty_balance_mode" in e_cols and p.get("difficulty_balance_mode") is not None:
        from cognitara.services.question_balancer import normalize_balance_mode, normalize_mix

        bmode = normalize_balance_mode(p.get("difficulty_balance_mode"))
        me, mm, mh = normalize_mix(
            p.get("difficulty_mix_easy", 30),
            p.get("difficulty_mix_medium", 50),
            p.get("difficulty_mix_hard", 20),
        )
        cols.extend(["difficulty_balance_mode", "difficulty_mix_easy", "difficulty_mix_medium", "difficulty_mix_hard"])
        vals.extend([bmode, me, mm, mh])

    ph = ",".join("?" for _ in cols)
    cur = conn.execute(f"INSERT INTO exams ({', '.join(cols)}) VALUES ({ph})", vals)
    eid = int(cur.lastrowid)
    sec_cur = conn.execute(
        "INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)",
        (eid,),
    )
    sec_id = int(sec_cur.lastrowid)
    _write_audit(conn, actor, f"Created exam '{name}' (#{eid}) for {class_name}")
    if commit:
        conn.commit()
    href = f"/admin/exams-management" if actor.role == "admin" else f"/teacher/exam_section/{sec_id}/questions"
    return {
        "ok": True,
        "message": f"Created '{name}' ({class_name}, {subject_tag}, {duration} min) with Section A.",
        "exam_id": eid,
        "section_id": sec_id,
        "subject_tag": subject_tag,
        "subject_id": subject_id,
        "created_exam_id": eid,
        "created_exam_name": name,
        "created_section_id": sec_id,
        "created_section_name": "Section A",
        "href": href,
        "undo_payload": {"exam_id": eid},
        "refresh_hint": "exams",
    }


def _exec_pause_or_resume_attempt(
    conn: sqlite3.Connection, actor: ActorContext, p: Dict[str, Any], undo: bool, up: Dict[str, Any]
) -> Dict[str, Any]:
    if undo:
        snapshots = up.get("snapshots")
        if not isinstance(snapshots, list):
            raise ValueError("Invalid undo snapshots payload.")
        verified: List[tuple] = []
        for s in snapshots:
            if not isinstance(s, dict):
                raise ValueError("Invalid snapshot item.")
            att_id = _require_int(s.get("id"), "attempt_id")
            prev_paused = 1 if _parse_bool(s.get("prev_paused"), False) else 0
            row = conn.execute("SELECT id, exam_id FROM scores WHERE id = ?", (att_id,)).fetchone()
            if not row:
                continue
            _resolve_exam_for_actor(conn, actor, exam_id=int(row["exam_id"]), min_role="co_teacher")
            verified.append((prev_paused, att_id))
        for prev_paused, att_id in verified:
            conn.execute(
                "UPDATE scores SET is_paused = ?, paused_by = ? WHERE id = ?",
                (prev_paused, actor.username if prev_paused else None, att_id),
            )
        _write_audit(conn, actor, f"Undid pause/resume on {len(verified)} attempt(s)")
        conn.commit()
        return {"ok": True, "message": f"Restored pause state on {len(verified)} attempt(s).", "refresh_hint": "support"}

    pause_flag = 1 if str(p.get("mode") or p.get("action") or "pause").strip().lower() == "pause" else 0
    attempt_id = p.get("attempt_id")
    targets = []
    if attempt_id is not None and str(attempt_id).strip() != "":
        att_int = _require_int(attempt_id, "attempt_id")
        row = conn.execute("SELECT id, exam_id, is_paused FROM scores WHERE id = ? AND submitted = 0", (att_int,)).fetchone()
        if not row:
            raise ValueError("Live attempt not found.")
        _resolve_exam_for_actor(conn, actor, exam_id=row["exam_id"], min_role="co_teacher")
        targets = [dict(row)]
    else:
        exam = _resolve_exam_for_actor(conn, actor, p.get("exam_id"), p.get("exam_name"), min_role="co_teacher")
        rows = conn.execute(
            "SELECT id, exam_id, is_paused FROM scores WHERE exam_id = ? AND submitted = 0 AND status = 'in_progress'",
            (int(exam["id"]),),
        ).fetchall()
        targets = [dict(r) for r in rows]

    if not targets:
        return {"ok": True, "message": "No live in-progress attempts matched.", "undo_payload": {"snapshots": []}}

    snaps = [{"id": int(t["id"]), "prev_paused": int(t.get("is_paused") or 0)} for t in targets]
    for t in targets:
        conn.execute(
            "UPDATE scores SET is_paused = ?, paused_by = ? WHERE id = ?",
            (pause_flag, actor.username if pause_flag else None, int(t["id"])),
        )
    _write_audit(conn, actor, f"{'Paused' if pause_flag else 'Resumed'} {len(targets)} live attempt(s)")
    conn.commit()
    return {
        "ok": True,
        "message": f"{'Paused' if pause_flag else 'Resumed'} {len(targets)} live attempt(s).",
        "undo_payload": {"snapshots": snaps},
        "refresh_hint": "support",
    }


def _exec_approve_pending_students(conn: sqlite3.Connection, actor: ActorContext, p: Dict[str, Any]) -> Dict[str, Any]:
    if not _table_exists(conn, "pending_registrations"):
        return {"ok": True, "approved_count": 0, "message": "No pending student registrations."}

    approve_all = _parse_bool(p.get("approve_all"), False)
    raw_ids_supplied = p.get("pending_ids") is not None or p.get("pending_id") is not None
    raw_ids = p.get("pending_ids") if isinstance(p.get("pending_ids"), list) else ([] if p.get("pending_id") is None else [p.get("pending_id")])
    id_set: Set[int] = set()
    for x in raw_ids:
        if isinstance(x, bool):
            continue
        s = str(x).strip()
        if s.isdigit() and int(s) > 0:
            id_set.add(int(s))
    cls_filter = str(p.get("class_name") or "").strip().lower()

    if raw_ids_supplied and not id_set:
        raise ValueError("No valid numeric pending student IDs were provided.")
    if not approve_all and not cls_filter and not id_set:
        raise ValueError("Specify pending_id/pending_ids, class_name, or approve_all=true.")

    rows = conn.execute("SELECT * FROM pending_registrations WHERE status = 'pending'").fetchall()

    selected = []
    for r in rows:
        d = dict(r)
        if id_set and int(d["id"]) not in id_set:
            continue
        if cls_filter and str(d.get("class") or "").strip().lower() != cls_filter:
            continue
        selected.append(d)

    s_cols = _table_columns(conn, "students")
    has_prov = {"registered_by_role", "registered_by_teacher_id", "registered_by_name"}.issubset(s_cols)
    approved = 0
    for d in selected:
        existing = conn.execute("SELECT id FROM students WHERE LOWER(username) = LOWER(?)", (d["username"],)).fetchone()
        if existing:
            conn.execute("UPDATE students SET status = 'approved', approved_at = CURRENT_TIMESTAMP WHERE id = ?", (existing[0],))
        else:
            if has_prov:
                conn.execute(
                    """
                    INSERT INTO students (
                        username, password, class, photo, status, approved_at, email, full_name, specialisation,
                        registered_by_role, registered_by_teacher_id, registered_by_name
                    )
                    VALUES (?, ?, ?, ?, 'approved', CURRENT_TIMESTAMP, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        d["username"],
                        d["password"],
                        d.get("class") or "",
                        d.get("photo") or "default.png",
                        d.get("email") or "",
                        d.get("full_name") or d["username"],
                        d.get("specialisation") or "General",
                        d.get("registered_by_role") or "self",
                        d.get("registered_by_teacher_id"),
                        d.get("registered_by_name") or "",
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO students (username, password, class, photo, status, approved_at, email, full_name, specialisation)
                    VALUES (?, ?, ?, ?, 'approved', CURRENT_TIMESTAMP, ?, ?, ?)
                    """,
                    (
                        d["username"],
                        d["password"],
                        d.get("class") or "",
                        d.get("photo") or "default.png",
                        d.get("email") or "",
                        d.get("full_name") or d["username"],
                        d.get("specialisation") or "General",
                    ),
                )
        conn.execute("DELETE FROM pending_registrations WHERE id = ?", (d["id"],))
        approved += 1

    _write_audit(conn, actor, f"Approved {approved} pending student registration(s)")
    conn.commit()
    return {
        "ok": True,
        "approved_count": approved,
        "message": f"Approved {approved} pending student(s)." if approved else "No matching pending students found.",
        "refresh_hint": "approvals",
    }


def _exec_reject_pending_student(conn: sqlite3.Connection, actor: ActorContext, p: Dict[str, Any]) -> Dict[str, Any]:
    if not _table_exists(conn, "pending_registrations"):
        raise ValueError("No pending registrations table found.")
    pid = p.get("pending_id")
    uname = str(p.get("username") or "").strip()
    row = None
    if pid:
        row = conn.execute("SELECT * FROM pending_registrations WHERE id = ? AND status = 'pending'", (int(pid),)).fetchone()
    elif uname:
        row = conn.execute("SELECT * FROM pending_registrations WHERE LOWER(username) = LOWER(?) AND status = 'pending'", (uname,)).fetchone()
    if not row:
        raise ValueError("Pending student registration not found.")
    conn.execute("DELETE FROM pending_registrations WHERE id = ?", (row["id"],))
    _write_audit(conn, actor, f"Rejected pending registration '{row['username']}'")
    conn.commit()
    return {"ok": True, "message": f"Rejected pending registration for {row['full_name'] or row['username']}.", "refresh_hint": "approvals"}


def _exec_reset_student_attempt(conn: sqlite3.Connection, actor: ActorContext, p: Dict[str, Any]) -> Dict[str, Any]:
    exam = _resolve_exam_for_actor(conn, actor, p.get("exam_id"), p.get("exam_name"), min_role="co_teacher")
    eid = int(exam["id"])
    sid = p.get("student_id")
    if not sid and p.get("student_name"):
        q = f"%{str(p['student_name']).strip()}%"
        srow = conn.execute("SELECT id, full_name, username FROM students WHERE full_name LIKE ? OR username LIKE ? LIMIT 1", (q, q)).fetchone()
        if srow:
            sid = int(srow["id"])
    if not sid:
        raise ValueError("Specify student_id or student_name to reset an attempt.")
    sid = int(sid)
    sc = conn.execute("SELECT id FROM scores WHERE student_id = ? AND exam_id = ?", (sid, eid)).fetchone()
    if not sc:
        raise ValueError("No exam attempt found for that student and exam.")
    if _table_exists(conn, "exam_question_responses"):
        conn.execute("DELETE FROM exam_question_responses WHERE attempt_id = ?", (sc["id"],))
    conn.execute("DELETE FROM scores WHERE id = ?", (sc["id"],))
    _write_audit(conn, actor, f"Reset attempt for student #{sid} on exam '{exam['name']}' (#{eid})")
    conn.commit()
    return {"ok": True, "message": f"Reset attempt on '{exam['name']}'. The student can retake it now.", "refresh_hint": "attempts"}


def _exec_add_class(
    conn: sqlite3.Connection, actor: ActorContext, p: Dict[str, Any], undo: bool, up: Dict[str, Any]
) -> Dict[str, Any]:
    if not _table_exists(conn, "classes"):
        raise ValueError("Classes table is not initialized.")
    if undo:
        cname = str(up.get("class_name") or "").strip()
        stu_cnt = int(conn.execute("SELECT COUNT(*) FROM students WHERE class = ?", (cname,)).fetchone()[0] or 0)
        if stu_cnt > 0:
            return {"ok": False, "message": f"Cannot undo removing '{cname}' because {stu_cnt} student(s) are enrolled in it."}
        conn.execute("DELETE FROM classes WHERE name = ?", (cname,))
        _write_audit(conn, actor, f"Undid adding class '{cname}'")
        conn.commit()
        return {"ok": True, "message": f"Removed class '{cname}'.", "refresh_hint": "settings"}

    cname = str(p.get("class_name") or "").strip()[:50]
    if not cname:
        raise ValueError("class_name is required.")
    existing = conn.execute("SELECT id FROM classes WHERE LOWER(name) = LOWER(?)", (cname,)).fetchone()
    if existing:
        return {"ok": True, "message": f"Class '{cname}' already exists."}
    cat = str(p.get("level_category") or "Secondary").strip()[:40] or "Secondary"
    max_ord = conn.execute("SELECT COALESCE(MAX(display_order), 0) FROM classes").fetchone()[0]
    conn.execute(
        "INSERT INTO classes (name, display_order, level_category, active) VALUES (?, ?, ?, 1)",
        (cname, int(max_ord or 0) + 10, cat),
    )
    _write_audit(conn, actor, f"Added class '{cname}'")
    conn.commit()
    return {"ok": True, "message": f"Added class '{cname}'.", "undo_payload": {"class_name": cname}, "refresh_hint": "settings"}


def _exec_create_student(
    conn: sqlite3.Connection, actor: ActorContext, p: Dict[str, Any], undo: bool, up: Dict[str, Any]
) -> Dict[str, Any]:
    if undo:
        sid = _require_int(up.get("student_id"), "student_id")
        att = int(conn.execute("SELECT COUNT(*) FROM scores WHERE student_id = ?", (sid,)).fetchone()[0] or 0)
        if att > 0:
            return {"ok": False, "message": "Cannot undo student creation because they already have exam attempts."}
        conn.execute("DELETE FROM students WHERE id = ?", (sid,))
        _write_audit(conn, actor, f"Undid creating student #{sid}")
        conn.commit()
        return {"ok": True, "message": "Removed newly created student.", "refresh_hint": "students"}

    full_name = str(p.get("full_name") or "").strip()[:120]
    username = str(p.get("username") or "").strip().lower()[:60]
    class_name = str(p.get("class_name") or p.get("class") or "").strip()[:60]
    if not full_name or not username or not class_name:
        raise ValueError("full_name, username, and class_name are required.")
    if conn.execute("SELECT id FROM students WHERE LOWER(username) = ?", (username,)).fetchone():
        raise ValueError(f"Student username '{username}' already exists.")
    temp_pw = str(p.get("password") or "").strip() or f"CT-{secrets.token_hex(3).upper()}"
    spec = str(p.get("specialisation") or "General").strip()[:60] or "General"
    email = str(p.get("email") or "").strip()[:120]
    cur = conn.execute(
        """
        INSERT INTO students (username, password, class, status, approved_at, email, full_name, specialisation)
        VALUES (?, ?, ?, 'approved', CURRENT_TIMESTAMP, ?, ?, ?)
        """,
        (username, generate_password_hash(temp_pw), class_name, email, full_name, spec),
    )
    sid = int(cur.lastrowid)
    _write_audit(conn, actor, f"Created student '{full_name}' ({username}) in {class_name}")
    conn.commit()
    return {
        "ok": True,
        "student_id": sid,
        "username": username,
        "temp_password": temp_pw,
        "message": f"Created student {full_name} (@{username}, {class_name}). Temporary password: {temp_pw}",
        "undo_payload": {"student_id": sid},
        "refresh_hint": "students",
    }


def _exec_create_teacher(
    conn: sqlite3.Connection, actor: ActorContext, p: Dict[str, Any], undo: bool, up: Dict[str, Any]
) -> Dict[str, Any]:
    if undo:
        tid = _require_int(up.get("teacher_id"), "teacher_id")
        ex_cnt = int(conn.execute("SELECT COUNT(*) FROM exams WHERE teacher_id = ?", (tid,)).fetchone()[0] or 0)
        if ex_cnt > 0:
            return {"ok": False, "message": "Cannot undo teacher creation because they already own exams."}
        conn.execute("DELETE FROM teachers WHERE id = ?", (tid,))
        _write_audit(conn, actor, f"Undid creating teacher #{tid}")
        conn.commit()
        return {"ok": True, "message": "Removed newly created teacher.", "refresh_hint": "teachers"}

    full_name = str(p.get("full_name") or "").strip()[:120]
    username = str(p.get("username") or "").strip().lower()[:60]
    if not full_name or not username:
        raise ValueError("full_name and username are required.")
    if conn.execute("SELECT id FROM teachers WHERE LOWER(username) = ?", (username,)).fetchone():
        raise ValueError(f"Teacher username '{username}' already exists.")
    classes_raw = p.get("teaching_classes") or p.get("classes") or p.get("assigned_classes") or []
    classes_list = [str(c).strip() for c in classes_raw if str(c).strip()] if isinstance(classes_raw, list) else _parse_class_csv(classes_raw)
    primary_cls = classes_list[0] if classes_list else ""
    temp_pw = str(p.get("password") or "").strip() or f"CT-{secrets.token_hex(3).upper()}"

    cur = conn.execute(
        """
        INSERT INTO teachers (username, full_name, password, class, teaching_classes, class_teacher_of)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            username,
            full_name,
            generate_password_hash(temp_pw),
            primary_cls,
            ",".join(classes_list),
            str(p.get("class_teacher_of") or "").strip()[:60],
        ),
    )
    tid = int(cur.lastrowid)
    if classes_list and _table_exists(conn, "teacher_class_assignments"):
        for cls_name in classes_list:
            try:
                conn.execute(
                    "INSERT OR IGNORE INTO teacher_class_assignments (teacher_id, class_name, specialisation) VALUES (?, ?, ?)",
                    (tid, cls_name, "General"),
                )
            except sqlite3.Error:
                pass
    _write_audit(conn, actor, f"Created teacher '{full_name}' ({username})")
    conn.commit()
    return {
        "ok": True,
        "teacher_id": tid,
        "username": username,
        "temp_password": temp_pw,
        "message": f"Created teacher {full_name} (@{username}). Temporary password: {temp_pw}",
        "undo_payload": {"teacher_id": tid},
        "refresh_hint": "teachers",
    }


def build_actor_profile(conn: sqlite3.Connection, actor: ActorContext) -> Dict[str, Any]:
    """Build a server-verified personalization profile for the signed-in Teacher or Admin."""
    school_name = "CogniTara School"
    current_term = ""
    academic_session = ""
    if _table_exists(conn, "school_settings"):
        s_cols = _table_columns(conn, "school_settings")
        pick = [c for c in ("school_name", "current_term", "academic_session") if c in s_cols]
        if pick:
            row = conn.execute(f"SELECT {', '.join(pick)} FROM school_settings WHERE id = 1").fetchone()
            if row:
                d = dict(row)
                school_name = str(d.get("school_name") or school_name).strip()[:120]
                current_term = str(d.get("current_term") or "").strip()[:60]
                academic_session = str(d.get("academic_session") or "").strip()[:40]

    assigned_classes: List[str] = []
    form_class = ""
    if actor.role == "teacher":
        assigned_classes = get_teacher_assigned_classes(conn, actor.user_id)
        if _table_exists(conn, "teachers"):
            t_cols = _table_columns(conn, "teachers")
            if "class_teacher_of" in t_cols:
                trow = conn.execute("SELECT class_teacher_of FROM teachers WHERE id = ?", (actor.user_id,)).fetchone()
                if trow:
                    form_class = str(trow["class_teacher_of"] or "").strip()[:60]
    else:
        if _table_exists(conn, "classes"):
            rows = conn.execute("SELECT name FROM classes ORDER BY display_order ASC, name ASC LIMIT 30").fetchall()
            assigned_classes = [str(r["name"]).strip() for r in rows if str(r["name"] or "").strip()]

    exams = _get_accessible_exams(conn, actor)
    if not assigned_classes:
        seen_c: Set[str] = set()
        for e in exams:
            cn = str(e.get("class") or "").strip()
            if cn and cn.lower() not in seen_c:
                seen_c.add(cn.lower())
                assigned_classes.append(cn)

    subjects: List[str] = []
    seen_s: Set[str] = set()
    for e in exams:
        st = str(e.get("subject_tag") or "").strip()
        if st and st.lower() != "general" and st.lower() not in seen_s:
            seen_s.add(st.lower())
            subjects.append(st)

    sec_map: Dict[int, List[Dict[str, Any]]] = {}
    if exams and _table_exists(conn, "exam_sections"):
        eids = [int(e["id"]) for e in exams]
        ph = ",".join("?" for _ in eids)
        srows = conn.execute(
            f"SELECT id, exam_id, section_name FROM exam_sections WHERE exam_id IN ({ph}) ORDER BY section_order ASC, id ASC",
            eids,
        ).fetchall()
        for sr in srows:
            sec_map.setdefault(int(sr["exam_id"]), []).append(
                {"id": int(sr["id"]), "name": str(sr["section_name"] or "Section A")}
            )

    accessible_exams: List[Dict[str, Any]] = []
    active_count = 0
    for e in exams[:40]:
        eid = int(e["id"])
        is_act = bool(e.get("active")) and not bool(e.get("deactivated"))
        if is_act:
            active_count += 1
        t_owner = e.get("teacher_id")
        owned_by_actor = actor.role == "admin" or (
            t_owner is not None and str(t_owner).strip() != "" and int(t_owner) == int(actor.user_id)
        )
        accessible_exams.append(
            {
                "id": eid,
                "name": str(e.get("name") or f"Exam #{eid}"),
                "class_name": str(e.get("class") or ""),
                "subject_tag": str(e.get("subject_tag") or "General"),
                "active": is_act,
                "owned_by_actor": owned_by_actor,
                "sections": sec_map.get(eid) or [],
            }
        )

    pending_cnt = 0
    accessible_ce_exams: List[Dict[str, Any]] = []
    ce_pending_admissions_cnt = 0
    ce_grants: List[Dict[str, Any]] = []
    teacher_student_reg_mode = "disabled"
    if _table_exists(conn, "school_settings"):
        try:
            from cognitara.services.teacher_enrollment import get_teacher_student_reg_mode

            teacher_student_reg_mode = get_teacher_student_reg_mode(conn)
        except Exception:
            teacher_student_reg_mode = "disabled"

    registered_subjects: List[Dict[str, Any]] = []
    if _table_exists(conn, "subjects"):
        try:
            from cognitara.services.subject_service import list_subjects

            registered_subjects = [
                {
                    "id": s["id"],
                    "name": s["name"],
                    "code": s["code"],
                    "department": s["department"],
                }
                for s in list_subjects(conn, include_inactive=False)[:60]
            ]
        except Exception:
            registered_subjects = []

    if actor.role == "teacher":
        try:
            from cognitara.security.permissions import get_teacher_ce_grants

            ce_grants = get_teacher_ce_grants(conn, int(actor.user_id))
        except Exception:
            ce_grants = []

    if actor.role == "admin":
        if _table_exists(conn, "pending_registrations"):
            pending_cnt += int(
                conn.execute("SELECT COUNT(*) FROM pending_registrations WHERE COALESCE(status, 'pending') = 'pending'").fetchone()[0]
                or 0
            )
        if _table_exists(conn, "students") and "status" in _table_columns(conn, "students"):
            pending_cnt += int(
                conn.execute("SELECT COUNT(*) FROM students WHERE status = 'pending'").fetchone()[0] or 0
            )
        if _table_exists(conn, "ce_exams"):
            ce_rows = conn.execute(
                "SELECT id, name, target_class, duration, passing_score, active FROM ce_exams ORDER BY active DESC, id DESC LIMIT 40"
            ).fetchall()
            ce_sec_map: Dict[int, List[Dict[str, Any]]] = {}
            if ce_rows and _table_exists(conn, "ce_sections"):
                ce_ids = [int(r["id"]) for r in ce_rows]
                cph = ",".join("?" for _ in ce_ids)
                cs_rows = conn.execute(
                    f"SELECT id, exam_id, section_name FROM ce_sections WHERE exam_id IN ({cph}) ORDER BY section_order ASC, id ASC",
                    ce_ids,
                ).fetchall()
                for csr in cs_rows:
                    ce_sec_map.setdefault(int(csr["exam_id"]), []).append(
                        {"id": int(csr["id"]), "name": str(csr["section_name"] or "Section A")}
                    )
            for cr in ce_rows:
                cid = int(cr["id"])
                accessible_ce_exams.append(
                    {
                        "id": cid,
                        "name": str(cr["name"] or f"Entrance Exam #{cid}"),
                        "target_class": str(cr["target_class"] or ""),
                        "class_name": str(cr["target_class"] or ""),
                        "subject_tag": "Common Entrance",
                        "duration": int(cr["duration"] or 60),
                        "passing_score": int(cr["passing_score"] or 50),
                        "active": bool(cr["active"]),
                        "owned_by_actor": True,
                        "sections": ce_sec_map.get(cid) or [],
                    }
                )
        if _table_exists(conn, "ce_attempts"):
            ca_cols = _table_columns(conn, "ce_attempts")
            comp_clause = " AND completed_at IS NOT NULL" if "completed_at" in ca_cols else ""
            ce_pending_admissions_cnt = int(
                conn.execute(
                    f"SELECT COUNT(*) FROM ce_attempts WHERE COALESCE(status, 'pending') = 'pending'{comp_clause}"
                ).fetchone()[0]
                or 0
            )
    elif actor.role == "teacher" and ce_grants and _table_exists(conn, "ce_exams"):
        has_global = any(g.get("ce_exam_id") is None for g in ce_grants)
        allowed_cids = {int(g["ce_exam_id"]) for g in ce_grants if g.get("ce_exam_id") is not None}
        ce_rows = conn.execute(
            "SELECT id, name, target_class, duration, passing_score, active FROM ce_exams ORDER BY active DESC, id DESC LIMIT 40"
        ).fetchall()
        for cr in ce_rows:
            cid = int(cr["id"])
            if not has_global and cid not in allowed_cids:
                continue
            accessible_ce_exams.append(
                {
                    "id": cid,
                    "name": str(cr["name"] or f"Entrance Exam #{cid}"),
                    "target_class": str(cr["target_class"] or ""),
                    "class_name": str(cr["target_class"] or ""),
                    "subject_tag": "Common Entrance",
                    "duration": int(cr["duration"] or 60),
                    "passing_score": int(cr["passing_score"] or 50),
                    "active": bool(cr["active"]),
                    "owned_by_actor": False,
                    "sections": [],
                }
            )

    is_form_teacher = bool(form_class) if actor.role == "teacher" else False
    return {
        "display_name": actor.display_name,
        "username": actor.username,
        "role": actor.role,
        "school_name": school_name,
        "current_term": current_term,
        "academic_session": academic_session,
        "assigned_classes": assigned_classes[:20],
        "form_class": form_class,
        "is_form_teacher": is_form_teacher,
        "can_promote_students": actor.role == "admin" or is_form_teacher,
        "teacher_student_registration_mode": teacher_student_reg_mode,
        "can_register_students": actor.role == "admin" or teacher_student_reg_mode != "disabled",
        "subjects": subjects[:12],
        "registered_subjects": registered_subjects,
        "exam_count": len(exams),
        "active_exam_count": active_count,
        "pending_approvals_count": pending_cnt if actor.role == "admin" else 0,
        "accessible_exams": accessible_exams,
        "ce_grants": ce_grants,
        "ce_exam_count": len(accessible_ce_exams),
        "ce_pending_admissions_count": ce_pending_admissions_cnt,
        "accessible_ce_exams": accessible_ce_exams,
    }


def _tool_compare_classes(conn: sqlite3.Connection, actor: ActorContext) -> Dict[str, Any]:
    """Compare average score, pass rate, and attempts across accessible classes."""
    exams = _get_accessible_exams(conn, actor, min_role="co_teacher")
    by_class: Dict[str, Dict[str, Any]] = {}
    for e in exams:
        cls = str(e.get("class") or "Unassigned").strip() or "Unassigned"
        bucket = by_class.setdefault(cls, {"class_name": cls, "exam_ids": [], "exam_count": 0})
        bucket["exam_ids"].append(int(e["id"]))
        bucket["exam_count"] += 1

    rows_out: List[Dict[str, Any]] = []
    for cls, info in sorted(by_class.items()):
        eids = info["exam_ids"]
        ph = ",".join("?" for _ in eids)
        srows = conn.execute(
            f"SELECT score, total FROM scores WHERE exam_id IN ({ph}) AND submitted = 1 AND total > 0",
            eids,
        ).fetchall()
        pcts = [round((float(r["score"] or 0) / float(r["total"])) * 100.0, 1) for r in srows]
        avg_pct = round(sum(pcts) / len(pcts), 1) if pcts else 0.0
        pass_rate = round(sum(1 for x in pcts if x >= 50.0) / len(pcts) * 100.0, 1) if pcts else 0.0
        rows_out.append(
            {
                "class_name": cls,
                "exams": info["exam_count"],
                "attempts": len(pcts),
                "average_pct": avg_pct,
                "pass_rate_pct": pass_rate,
            }
        )
    rows_out.sort(key=lambda r: (-r["average_pct"], r["class_name"]))
    return {"classes": rows_out[:25]}


def _exec_update_exam_settings(
    conn: sqlite3.Connection,
    actor: ActorContext,
    p: Dict[str, Any],
    undo: bool,
    up: Dict[str, Any],
) -> Dict[str, Any]:
    e_cols = _table_columns(conn, "exams")
    if undo:
        eid = _require_int(up.get("exam_id"), "exam_id")
        exam = _resolve_exam_for_actor(conn, actor, exam_id=eid)
        cur_calc = str(exam.get("calculator_type") or "none").strip().lower()
        if cur_calc not in ("none", "simple", "advanced"):
            cur_calc = "none"
        prev_name = str(up.get("prev_name") or exam.get("name") or "").strip()[:140]
        prev_dur = max(5, min(360, _require_int(up.get("prev_duration", exam.get("duration") or 30), "prev_duration")))
        prev_calc = str(up.get("prev_calculator_type") or cur_calc).strip().lower()
        if prev_calc == "basic":
            prev_calc = "simple"
        elif prev_calc == "scientific":
            prev_calc = "advanced"
        if prev_calc not in ("none", "simple", "advanced"):
            prev_calc = cur_calc
        prev_warn = max(1, min(20, _require_int(up.get("prev_max_warnings", exam.get("max_warnings") or 5), "prev_max_warnings")))
        sets = ["name = ?", "duration = ?", "calculator_type = ?", "max_warnings = ?"]
        vals: List[Any] = [prev_name, prev_dur, prev_calc, prev_warn]
        if "subject_tag" in e_cols and "prev_subject_tag" in up:
            sets.append("subject_tag = ?")
            vals.append(str(up.get("prev_subject_tag") or "General")[:60])
        if "subject_id" in e_cols and "prev_subject_id" in up:
            sets.append("subject_id = ?")
            vals.append(up.get("prev_subject_id"))
        if "specialisation" in e_cols and "prev_specialisation" in up:
            sets.append("specialisation = ?")
            vals.append(str(up.get("prev_specialisation") or "General")[:60])
        if "difficulty_balance_mode" in e_cols and "prev_difficulty_balance_mode" in up:
            sets.extend([
                "difficulty_balance_mode = ?",
                "difficulty_mix_easy = ?",
                "difficulty_mix_medium = ?",
                "difficulty_mix_hard = ?",
            ])
            vals.extend([
                str(up.get("prev_difficulty_balance_mode") or "balanced_auto"),
                int(up.get("prev_difficulty_mix_easy", 30)),
                int(up.get("prev_difficulty_mix_medium", 50)),
                int(up.get("prev_difficulty_mix_hard", 20)),
            ])
        vals.append(eid)
        conn.execute(f"UPDATE exams SET {', '.join(sets)} WHERE id = ?", vals)
        _write_audit(conn, actor, f"Restored settings on exam '{prev_name}' (#{eid})")
        conn.commit()
        return {"ok": True, "message": f"Restored previous settings for '{prev_name}'.", "refresh_hint": "exams"}

    exam = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"))
    eid = int(exam["id"])
    prev_name = str(exam.get("name") or "")
    prev_dur = int(exam.get("duration") or 30)
    prev_calc = str(exam.get("calculator_type") or "none").lower()
    prev_warn = int(exam.get("max_warnings") or 5)
    prev_subj = str(exam.get("subject_tag") or "General")
    prev_subj_id = exam.get("subject_id")
    prev_spec = str(exam.get("specialisation") or "General")
    prev_bmode = str(exam.get("difficulty_balance_mode") or "balanced_auto")
    prev_me = int(exam.get("difficulty_mix_easy") if exam.get("difficulty_mix_easy") is not None else 30)
    prev_mm = int(exam.get("difficulty_mix_medium") if exam.get("difficulty_mix_medium") is not None else 50)
    prev_mh = int(exam.get("difficulty_mix_hard") if exam.get("difficulty_mix_hard") is not None else 20)

    next_name = str(p.get("name") or prev_name).strip()[:140] or prev_name
    next_dur = max(5, min(360, _require_int(p["duration"], "duration"))) if p.get("duration") is not None else prev_dur
    next_calc = str(p.get("calculator_type") or prev_calc).strip().lower()
    if next_calc == "basic":
        next_calc = "simple"
    elif next_calc == "scientific":
        next_calc = "advanced"
    if next_calc not in ("none", "simple", "advanced"):
        next_calc = prev_calc
    next_warn = max(1, min(20, _require_int(p["max_warnings"], "max_warnings"))) if p.get("max_warnings") is not None else prev_warn

    if p.get("subject_tag") is not None or p.get("subject") is not None or p.get("subject_id") is not None:
        next_subj, next_subj_id = _resolve_copilot_subject(
            conn,
            p.get("subject_tag") if p.get("subject_tag") is not None else p.get("subject"),
            subject_id=p.get("subject_id"),
            allow_archived_id=int(prev_subj_id) if prev_subj_id is not None else None,
            fallback_general=False,
        )
    else:
        next_subj, next_subj_id = prev_subj, prev_subj_id

    next_spec = str(p.get("specialisation") or prev_spec).strip()[:60] or prev_spec

    sets = ["name = ?", "duration = ?", "calculator_type = ?", "max_warnings = ?"]
    vals = [next_name, next_dur, next_calc, next_warn]
    if "subject_tag" in e_cols:
        sets.append("subject_tag = ?")
        vals.append(next_subj)
    if "subject_id" in e_cols:
        sets.append("subject_id = ?")
        vals.append(next_subj_id)
    if "specialisation" in e_cols:
        sets.append("specialisation = ?")
        vals.append(next_spec)

    if "difficulty_balance_mode" in e_cols and any(
        k in p for k in ("difficulty_balance_mode", "difficulty_mix_easy", "difficulty_mix_medium", "difficulty_mix_hard")
    ):
        from cognitara.services.question_balancer import normalize_balance_mode, normalize_mix

        next_bmode = normalize_balance_mode(p.get("difficulty_balance_mode") or prev_bmode)
        next_me, next_mm, next_mh = normalize_mix(
            p.get("difficulty_mix_easy", prev_me),
            p.get("difficulty_mix_medium", prev_mm),
            p.get("difficulty_mix_hard", prev_mh),
        )
        sets.extend([
            "difficulty_balance_mode = ?",
            "difficulty_mix_easy = ?",
            "difficulty_mix_medium = ?",
            "difficulty_mix_hard = ?",
        ])
        vals.extend([next_bmode, next_me, next_mm, next_mh])

    vals.append(eid)
    conn.execute(f"UPDATE exams SET {', '.join(sets)} WHERE id = ?", vals)
    _write_audit(conn, actor, f"Updated settings on exam '{next_name}' (#{eid}): {next_dur}m, calc={next_calc}, warn={next_warn}")
    conn.commit()
    return {
        "ok": True,
        "message": f"Updated '{next_name}': {next_dur} min, subject {next_subj}, calculator {next_calc}, max warnings {next_warn}.",
        "undo_payload": {
            "exam_id": eid,
            "prev_name": prev_name,
            "prev_duration": prev_dur,
            "prev_calculator_type": prev_calc,
            "prev_max_warnings": prev_warn,
            "prev_subject_tag": prev_subj,
            "prev_subject_id": prev_subj_id,
            "prev_specialisation": prev_spec,
            "prev_difficulty_balance_mode": prev_bmode,
            "prev_difficulty_mix_easy": prev_me,
            "prev_difficulty_mix_medium": prev_mm,
            "prev_difficulty_mix_hard": prev_mh,
        },
        "refresh_hint": "exams",
    }


def _exec_insert_questions_to_exam(
    conn: sqlite3.Connection,
    actor: ActorContext,
    p: Dict[str, Any],
    undo: bool,
    up: Dict[str, Any],
) -> Dict[str, Any]:
    from cognitara.services.copilot_uploads import validate_data_url_image
    from cognitara.services.document_parser import resolve_answer_letter
    from cognitara.services.question_balancer import normalize_difficulty

    if undo:
        raw_ids = up.get("inserted_ids") if isinstance(up.get("inserted_ids"), list) else []
        if len(raw_ids) > 100:
            raise ValueError("Undo payload exceeds the 100-question batch limit.")
        ids = [int(x) for x in raw_ids if not isinstance(x, bool) and str(x).isdigit() and int(x) > 0]
        raw_csec = up.get("created_section_ids") if isinstance(up.get("created_section_ids"), list) else []
        created_sec_ids = [int(x) for x in raw_csec if not isinstance(x, bool) and str(x).isdigit() and int(x) > 0]
        raw_cgid = up.get("created_group_id")
        created_gid = _require_int(raw_cgid, "created_group_id") if raw_cgid not in (None, "", 0) else None
        eid = _require_int(up.get("exam_id") or up.get("created_exam_id"), "exam_id")
        created_eid_raw = up.get("created_exam_id")
        created_eid = _require_int(created_eid_raw, "created_exam_id") if created_eid_raw not in (None, "", 0) else None

        # Verify server-signed HMAC undo token binding actor, exam, created_exam_id, inserted_ids, created_section_ids, and created_group_id
        _verify_insert_undo_payload(
            actor, eid, ids, created_eid, up, created_section_ids=created_sec_ids, created_group_id=created_gid
        )

        exam = _resolve_exam_for_actor(conn, actor, exam_id=eid)
        if actor.role == "teacher" and created_eid is not None and int(created_eid) == eid:
            owner_tid = exam.get("teacher_id")
            if owner_tid is None or int(owner_tid) != int(actor.user_id):
                raise CopilotForbiddenError("Teachers can only undo exams they created themselves.")

        if ids:
            ph = ",".join("?" for _ in ids)
            if _table_exists(conn, "exam_question_responses"):
                eqr_cols = _table_columns(conn, "exam_question_responses")
                if "exam_id" in eqr_cols:
                    conn.execute(f"DELETE FROM exam_question_responses WHERE exam_id = ? AND question_id IN ({ph})", [eid] + ids)
                else:
                    conn.execute(f"DELETE FROM exam_question_responses WHERE question_id IN ({ph})", ids)
            conn.execute(f"DELETE FROM questions WHERE exam_id = ? AND id IN ({ph})", [eid] + ids)

        if created_gid is not None and _table_exists(conn, "exam_question_groups"):
            conn.execute("DELETE FROM exam_question_groups WHERE id = ? AND exam_id = ?", (created_gid, eid))

        removed_sections = 0
        removed_exam = False
        if created_eid is not None and int(created_eid) == eid:
            att_cnt = int(conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ?", (eid,)).fetchone()[0] or 0)
            rem_q = int(conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ?", (eid,)).fetchone()[0] or 0)
            if att_cnt == 0 and rem_q == 0:
                if _table_exists(conn, "exam_question_groups"):
                    conn.execute("DELETE FROM exam_question_groups WHERE exam_id = ?", (eid,))
                conn.execute("DELETE FROM exam_sections WHERE exam_id = ?", (eid,))
                conn.execute("DELETE FROM exams WHERE id = ?", (eid,))
                removed_exam = True
        elif created_sec_ids:
            for csid in created_sec_ids:
                rem_in_sec = int(
                    conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ? AND section_id = ?", (eid, csid)).fetchone()[0] or 0
                )
                if rem_in_sec == 0:
                    conn.execute("DELETE FROM exam_sections WHERE id = ? AND exam_id = ?", (csid, eid))
                    removed_sections += 1

        _write_audit(conn, actor, f"Undid Copilot import of {len(ids)} question(s) from '{exam['name']}' (#{eid})")
        conn.commit()
        msg = (
            f"Removed {len(ids)} imported question(s) and newly created exam '{exam['name']}'."
            if removed_exam
            else f"Removed {len(ids)} imported question(s) from '{exam['name']}'."
        )
        return {"ok": True, "removed_sections": removed_sections, "message": msg, "refresh_hint": "questions"}

    raw_qs = p.get("questions") if isinstance(p.get("questions"), list) else []
    if not raw_qs:
        raise ValueError("Provide at least one question to insert.")
    if len(raw_qs) > 100:
        raise ValueError("You can insert at most 100 questions in a single batch.")

    # Validate and normalize ALL questions BEFORE creating any exam or mutating the database
    prepared_qs: List[Dict[str, str]] = []
    for item in raw_qs[:100]:
        if not isinstance(item, dict):
            continue
        q_text = str(item.get("question") or "").strip()[:4000]
        o1 = str(item.get("option1") or "").strip()[:1000]
        o2 = str(item.get("option2") or "").strip()[:1000]
        o3 = str(item.get("option3") or "").strip()[:1000]
        o4 = str(item.get("option4") or "").strip()[:1000]
        if not q_text or not o1 or not o2:
            continue
        letter = resolve_answer_letter(str(item.get("answer") or ""), o1, o2, o3, o4)
        ans_map = {"A": o1, "B": o2, "C": o3 or o1, "D": o4 or o1}
        ans_val = ans_map.get(letter, o1)
        exp = str(item.get("explanation") or "").strip()[:2000]
        sec_hint = str(item.get("section") or item.get("section_name") or "").strip()[:100]
        diff = normalize_difficulty(item.get("difficulty"))
        raw_img = str(item.get("image_data") or "").strip()
        img = ""
        if raw_img:
            try:
                clean_img = validate_data_url_image(raw_img, reencode=True)
                if len(clean_img) <= 480_000:
                    img = clean_img
            except Exception:
                img = ""
        prepared_qs.append(
            {
                "question": q_text,
                "option1": o1,
                "option2": o2,
                "option3": o3,
                "option4": o4,
                "answer": ans_val,
                "explanation": exp,
                "image_data": img,
                "section": sec_hint,
                "difficulty": diff,
            }
        )

    if not prepared_qs:
        raise ValueError("No valid questions with a stem and at least 2 options were provided.")

    created_exam_id: Optional[int] = None
    created_section_id: Optional[int] = None
    created_section_ids: List[int] = []
    created_group_id: Optional[int] = None
    create_spec = p.get("create_exam") if isinstance(p.get("create_exam"), dict) else None
    passage_spec = p.get("passage_group") if isinstance(p.get("passage_group"), dict) else None
    default_sec_name = "Section A"

    try:
        if create_spec:
            created = _exec_create_exam(conn, actor, create_spec, undo=False, up={}, commit=False)
            eid = int(created["exam_id"])
            sec_id = int(created["section_id"])
            exam_name = str(create_spec.get("name") or f"Exam #{eid}").strip()
            created_exam_id = eid
            created_section_id = sec_id
        else:
            exam = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"))
            eid = int(exam["id"])
            exam_name = str(exam["name"])
            sec_id = None
            if p.get("section_id"):
                s_num = _require_int(p.get("section_id"), "section_id")
                srow = conn.execute("SELECT id, section_name FROM exam_sections WHERE id = ? AND exam_id = ?", (s_num, eid)).fetchone()
                if not srow:
                    raise ValueError(f"Section #{s_num} does not belong to '{exam_name}'.")
                sec_id = int(srow["id"])
                default_sec_name = str(srow["section_name"] or "Section A")
            else:
                srow = conn.execute(
                    "SELECT id, section_name FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC LIMIT 1",
                    (eid,),
                ).fetchone()
                if srow:
                    sec_id = int(srow["id"])
                    default_sec_name = str(srow["section_name"] or "Section A")
                else:
                    cur_s = conn.execute(
                        "INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)",
                        (eid,),
                    )
                    sec_id = int(cur_s.lastrowid)
                    created_section_ids.append(sec_id)

        # Optional atomic comprehension passage / case-study group
        if passage_spec and str(passage_spec.get("group_name") or "").strip():
            from cognitara.services.copilot_schemas import normalize_question_group_type

            gname = str(passage_spec.get("group_name") or "").strip()[:140]
            gtype = normalize_question_group_type(passage_spec.get("group_type") or "comprehension")
            gcontent = str(passage_spec.get("group_content") or "").strip()[:8000]
            ginstr = str(passage_spec.get("instruction_text") or "").strip()[:1000]
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS exam_question_groups (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    exam_id INTEGER NOT NULL,
                    section_id INTEGER NOT NULL,
                    group_name TEXT NOT NULL,
                    group_type TEXT DEFAULT 'normal',
                    group_content TEXT,
                    group_image TEXT,
                    instruction_text TEXT,
                    display_order INTEGER DEFAULT 0,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            max_gord = int(
                conn.execute("SELECT COALESCE(MAX(display_order), 0) FROM exam_question_groups WHERE exam_id = ? AND section_id = ?", (eid, sec_id)).fetchone()[0]
                or 0
            )
            cur_g = conn.execute(
                "INSERT INTO exam_question_groups (exam_id, section_id, group_name, group_type, group_content, instruction_text, display_order) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (eid, sec_id, gname, gtype, gcontent, ginstr, max_gord + 1),
            )
            created_group_id = int(cur_g.lastrowid)

        # Build case-insensitive map of existing sections so multi-section batches atomically create missing sections
        existing_secs = conn.execute(
            "SELECT id, section_name, section_order FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC",
            (eid,),
        ).fetchall()
        sec_map: Dict[str, int] = {}
        max_order = 0
        for s_item in existing_secs:
            sname_k = str(s_item["section_name"] or "").strip().lower()
            if sname_k:
                sec_map[sname_k] = int(s_item["id"])
            try:
                max_order = max(max_order, int(s_item["section_order"] or 0))
            except Exception:
                pass

        q_cols = _table_columns(conn, "questions")
        has_exp = "explanation" in q_cols
        has_sec = "section_id" in q_cols
        has_img = "image_data" in q_cols
        has_grp = "group_id" in q_cols
        has_diff = "difficulty" in q_cols

        inserted_ids: List[int] = []
        for item in prepared_qs:
            item_sec_id = sec_id
            sec_hint = item.get("section") or ""
            if has_sec and sec_hint:
                s_key = sec_hint.lower()
                if s_key in sec_map:
                    item_sec_id = sec_map[s_key]
                else:
                    max_order += 1
                    cur_new_sec = conn.execute(
                        "INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, ?, ?, 1)",
                        (eid, sec_hint, max_order),
                    )
                    new_sid = int(cur_new_sec.lastrowid)
                    sec_map[s_key] = new_sid
                    created_section_ids.append(new_sid)
                    item_sec_id = new_sid

            cols = ["exam_id", "question", "option1", "option2", "option3", "option4", "answer"]
            vals: List[Any] = [
                eid,
                item["question"],
                item["option1"],
                item["option2"],
                item["option3"],
                item["option4"],
                item["answer"],
            ]
            if has_exp:
                cols.append("explanation")
                vals.append(item["explanation"])
            if has_sec and item_sec_id is not None:
                cols.append("section_id")
                vals.append(item_sec_id)
            if has_grp and created_group_id is not None:
                cols.append("group_id")
                vals.append(created_group_id)
            if has_img:
                cols.append("image_data")
                vals.append(item["image_data"])
            if has_diff:
                cols.append("difficulty")
                vals.append(item["difficulty"])
            ph = ",".join("?" for _ in cols)
            cur = conn.execute(f"INSERT INTO questions ({', '.join(cols)}) VALUES ({ph})", vals)
            inserted_ids.append(int(cur.lastrowid))

        _write_audit(conn, actor, f"Inserted {len(inserted_ids)} question(s) into '{exam_name}' (#{eid})")
        conn.commit()
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise

    has_explanations = any(bool(item.get("explanation")) for item in prepared_qs)
    href = f"/teacher/exam_section/{sec_id}/questions" if actor.role == "teacher" and sec_id else "/admin/exams-management"
    return {
        "ok": True,
        "exam_id": eid,
        "exam_name": exam_name,
        "section_id": sec_id,
        "section_name": default_sec_name,
        "created_section_ids": created_section_ids,
        "created_group_id": created_group_id,
        "has_explanations": has_explanations,
        "inserted_count": len(inserted_ids),
        "href": href,
        "message": (
            f"Created '{exam_name}' and added {len(inserted_ids)} question(s)."
            if created_exam_id
            else f"Added {len(inserted_ids)} question(s) to '{exam_name}'."
        ),
        "undo_payload": _sign_insert_undo_payload(
            actor,
            eid,
            inserted_ids,
            created_exam_id,
            created_section_id,
            created_section_ids=created_section_ids,
            created_group_id=created_group_id,
        ),
        "refresh_hint": "questions",
    }
