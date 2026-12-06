from functools import wraps
import sqlite3
from typing import Any, Dict, List, Literal, Optional
from flask import session, redirect, url_for, request, jsonify

from cognitara.database.connection import get_db_connection

CE_TIER_RANK: Dict[str, int] = {
    "questions_only": 1,
    "exam_manager": 2,
    "full_access": 3,
}

EXAM_ROLE_RANK: Dict[str, int] = {
    "editor": 1,
    "co_teacher": 2,
    "owner": 3,
}


def is_admin():
    return session.get("role") == "Admin" or "admin_id" in session


def is_teacher():
    return session.get("role") == "Teacher" or "teacher_id" in session


def is_student():
    return session.get("role") == "Student" or "student_id" in session


def is_ce_student():
    return "ce_student_id" in session


def _wants_json_response() -> bool:
    return bool(
        request.is_json
        or request.headers.get("X-Requested-With") == "XMLHttpRequest"
        or "application/json" in str(request.headers.get("Accept") or "")
        or request.method in ("POST", "PUT", "PATCH", "DELETE")
    )


def require_admin(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not is_admin():
            if _wants_json_response():
                return {"error": "Unauthorized", "message": "Admin privileges required"}, 401
            return redirect("/")
        return f(*args, **kwargs)
    return decorated_function


def require_teacher(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not is_teacher() and not is_admin():
            if _wants_json_response():
                return {"error": "Unauthorized", "message": "Teacher privileges required"}, 401
            return redirect("/")
        return f(*args, **kwargs)
    return decorated_function


def require_student(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not is_student():
            if _wants_json_response():
                return {"error": "Unauthorized", "message": "Student login required"}, 401
            return redirect("/")
        return f(*args, **kwargs)
    return decorated_function


def require_ce_student(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not is_ce_student():
            if _wants_json_response():
                return {"error": "Unauthorized", "message": "Common Entrance student login required"}, 401
            return redirect("/ce_login")
        return f(*args, **kwargs)
    return decorated_function


# ---------------------------------------------------------------------------
# Common Entrance Teacher Delegation RBAC (v2.21.0)
# ---------------------------------------------------------------------------

def normalize_ce_permission_level(raw: Any) -> str:
    val = str(raw or "questions_only").strip().lower()
    if val in CE_TIER_RANK:
        return val
    raise ValueError(f"Invalid Common Entrance permission tier '{raw}'. Choose questions_only, exam_manager, or full_access.")


def get_teacher_ce_permission(
    conn: sqlite3.Connection,
    teacher_id: int,
    ce_exam_id: Optional[int] = None,
) -> Optional[str]:
    """
    Returns the highest active CE permission tier for `teacher_id`.
    - When `ce_exam_id` is None: returns ONLY the global grant (`ce_exam_id IS NULL`).
    - When `ce_exam_id` is an int: considers both the global grant and that exam's grant,
      returning whichever has higher precedence (`full_access` > `exam_manager` > `questions_only`).
    """
    try:
        if ce_exam_id is None:
            rows = conn.execute(
                """
                SELECT permission_level
                FROM ce_teacher_permissions
                WHERE teacher_id = ? AND ce_exam_id IS NULL AND deleted_at IS NULL
                """,
                (int(teacher_id),),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT permission_level
                FROM ce_teacher_permissions
                WHERE teacher_id = ?
                  AND (ce_exam_id IS NULL OR ce_exam_id = ?)
                  AND deleted_at IS NULL
                """,
                (int(teacher_id), int(ce_exam_id)),
            ).fetchall()
    except sqlite3.OperationalError:
        return None

    best_tier: Optional[str] = None
    best_rank = 0
    for r in rows:
        lvl = str(r[0] if not isinstance(r, sqlite3.Row) else r["permission_level"]).strip().lower()
        rank = CE_TIER_RANK.get(lvl, 0)
        if rank > best_rank:
            best_rank = rank
            best_tier = lvl
    return best_tier


def get_teacher_ce_grants(conn: sqlite3.Connection, teacher_id: int) -> List[Dict[str, Any]]:
    """Lists all active CE grants (global and exam-scoped) assigned to a teacher."""
    try:
        rows = conn.execute(
            """
            SELECT p.id, p.sync_uid, p.teacher_id, p.ce_exam_id, p.permission_level,
                   p.granted_by, p.created_at, p.updated_at,
                   ce.name AS ce_exam_name, ce.target_class AS ce_target_class
            FROM ce_teacher_permissions p
            LEFT JOIN ce_exams ce ON ce.id = p.ce_exam_id
            WHERE p.teacher_id = ? AND p.deleted_at IS NULL
            ORDER BY CASE WHEN p.ce_exam_id IS NULL THEN 0 ELSE 1 END, p.id DESC
            """,
            (int(teacher_id),),
        ).fetchall()
    except sqlite3.OperationalError:
        return []
    out: List[Dict[str, Any]] = []
    for r in rows:
        d = dict(r) if isinstance(r, sqlite3.Row) else {
            "id": r[0], "sync_uid": r[1], "teacher_id": r[2], "ce_exam_id": r[3],
            "permission_level": r[4], "granted_by": r[5], "created_at": r[6],
            "updated_at": r[7], "ce_exam_name": r[8], "ce_target_class": r[9],
        }
        d["id"] = int(d["id"])
        d["teacher_id"] = int(d["teacher_id"])
        d["ce_exam_id"] = int(d["ce_exam_id"]) if d["ce_exam_id"] is not None else None
        out.append(d)
    return out


def has_ce_access(
    conn: sqlite3.Connection,
    min_level: str,
    exam_id: Optional[int] = None,
    require_global: bool = False,
) -> bool:
    """
    Checks whether the current Flask session has at least `min_level` CE permission.
    - Admin always passes.
    - Teacher with `require_global=True` MUST hold a global (`ce_exam_id IS NULL`) grant >= `min_level`.
    - Teacher with `exam_id` MUST hold either a global grant or exam-specific grant for `exam_id` >= `min_level`.
    - Teacher with `exam_id=None` and `require_global=False` passes if they hold ANY active grant >= `min_level`.
    """
    if is_admin():
        return True
    if not is_teacher():
        return False
    tid = session.get("teacher_id")
    if not tid:
        return False
    needed = CE_TIER_RANK.get(str(min_level).lower(), 99)
    if require_global:
        lvl = get_teacher_ce_permission(conn, int(tid), ce_exam_id=None)
        return CE_TIER_RANK.get(lvl or "", 0) >= needed
    if exam_id is not None:
        lvl = get_teacher_ce_permission(conn, int(tid), ce_exam_id=int(exam_id))
        return CE_TIER_RANK.get(lvl or "", 0) >= needed
    grants = get_teacher_ce_grants(conn, int(tid))
    return any(CE_TIER_RANK.get(str(g.get("permission_level") or ""), 0) >= needed for g in grants)


def _resolve_ce_exam_id_from_db(
    conn: sqlite3.Connection,
    kwargs: Dict[str, Any],
    *,
    exam_param: Optional[str] = None,
    section_param: Optional[str] = None,
    question_param: Optional[str] = None,
    group_param: Optional[str] = None,
    attempt_param: Optional[str] = None,
) -> Optional[int]:
    if exam_param and kwargs.get(exam_param) is not None:
        try:
            return int(kwargs[exam_param])
        except (ValueError, TypeError):
            return None
    if section_param and kwargs.get(section_param) is not None:
        row = conn.execute(
            "SELECT exam_id FROM ce_sections WHERE id = ?",
            (int(kwargs[section_param]),),
        ).fetchone()
        return int(row[0]) if row and row[0] is not None else None
    if question_param and kwargs.get(question_param) is not None:
        row = conn.execute(
            """
            SELECT COALESCE(q.exam_id, s.exam_id)
            FROM ce_questions q
            LEFT JOIN ce_sections s ON s.id = q.section_id
            WHERE q.id = ?
            """,
            (int(kwargs[question_param]),),
        ).fetchone()
        return int(row[0]) if row and row[0] is not None else None
    if group_param and kwargs.get(group_param) is not None:
        row = conn.execute(
            """
            SELECT COALESCE(g.exam_id, s.exam_id)
            FROM ce_question_groups g
            LEFT JOIN ce_sections s ON s.id = g.section_id
            WHERE g.id = ?
            """,
            (int(kwargs[group_param]),),
        ).fetchone()
        return int(row[0]) if row and row[0] is not None else None
    if attempt_param and kwargs.get(attempt_param) is not None:
        row = conn.execute(
            "SELECT exam_id FROM ce_attempts WHERE id = ?",
            (int(kwargs[attempt_param]),),
        ).fetchone()
        return int(row[0]) if row and row[0] is not None else None
    return None


def require_ce_access(
    min_level: str,
    *,
    exam_param: Optional[str] = None,
    section_param: Optional[str] = None,
    question_param: Optional[str] = None,
    group_param: Optional[str] = None,
    attempt_param: Optional[str] = None,
    require_global: bool = False,
):
    """Decorator enforcing Admin or tiered/scoped Teacher Common Entrance permission."""
    def decorator(f):
        @wraps(f)
        def wrapped(*args, **kwargs):
            if not is_admin() and not is_teacher():
                if _wants_json_response():
                    return jsonify({"ok": False, "error": "Unauthorized"}), 401
                return redirect("/")
            if is_admin():
                return f(*args, **kwargs)

            conn = get_db_connection()
            try:
                resolved_exam_id = _resolve_ce_exam_id_from_db(
                    conn,
                    kwargs,
                    exam_param=exam_param,
                    section_param=section_param,
                    question_param=question_param,
                    group_param=group_param,
                    attempt_param=attempt_param,
                )
                # If a scoped object (exam/section/question/group/attempt) was specified
                # but does not resolve to an exam ID, deny non-global teachers safely.
                expects_scope = any([exam_param, section_param, question_param, group_param, attempt_param])
                if expects_scope and resolved_exam_id is None:
                    allowed = has_ce_access(conn, min_level, exam_id=None, require_global=True)
                else:
                    allowed = has_ce_access(conn, min_level, exam_id=resolved_exam_id, require_global=require_global)
            finally:
                conn.close()

            if not allowed:
                msg = (
                    "This Common Entrance action requires Global Full Access or School Admin privileges."
                    if require_global
                    else f"You need '{min_level}' permission on this Common Entrance exam."
                )
                if _wants_json_response():
                    return jsonify({"ok": False, "error": msg, "message": msg}), 403
                return msg, 403
            return f(*args, **kwargs)
        return wrapped
    return decorator


def list_ce_teacher_permissions(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    try:
        rows = conn.execute(
            """
            SELECT p.id, p.sync_uid, p.teacher_id, p.ce_exam_id, p.permission_level,
                   p.granted_by, p.created_at, p.updated_at,
                   t.username AS teacher_username, t.full_name AS teacher_name,
                   ce.name AS ce_exam_name
            FROM ce_teacher_permissions p
            JOIN teachers t ON t.id = p.teacher_id
            LEFT JOIN ce_exams ce ON ce.id = p.ce_exam_id
            WHERE p.deleted_at IS NULL
            ORDER BY p.id DESC
            """
        ).fetchall()
    except sqlite3.OperationalError:
        return []
    out: List[Dict[str, Any]] = []
    for r in rows:
        d = dict(r)
        d["id"] = int(d["id"])
        d["teacher_id"] = int(d["teacher_id"])
        d["ce_exam_id"] = int(d["ce_exam_id"]) if d["ce_exam_id"] is not None else None
        out.append(d)
    return out


def grant_ce_teacher_permission(
    conn: sqlite3.Connection,
    teacher_id: int,
    permission_level: str,
    ce_exam_id: Optional[int] = None,
    granted_by: str = "admin",
) -> Dict[str, Any]:
    lvl = normalize_ce_permission_level(permission_level)
    tid = int(teacher_id)
    t_row = conn.execute("SELECT id, username, full_name FROM teachers WHERE id = ?", (tid,)).fetchone()
    if not t_row:
        raise ValueError("Teacher not found.")

    eid = int(ce_exam_id) if ce_exam_id is not None and str(ce_exam_id).strip() != "" else None
    exam_name = None
    if eid is not None:
        e_row = conn.execute("SELECT id, name FROM ce_exams WHERE id = ?", (eid,)).fetchone()
        if not e_row:
            raise ValueError("Common Entrance exam not found.")
        exam_name = str(e_row[1])

    sync_uid = f"ceperm:t{tid}:{'all' if eid is None else f'e{eid}'}"
    existing = conn.execute(
        "SELECT id FROM ce_teacher_permissions WHERE sync_uid = ? LIMIT 1",
        (sync_uid,),
    ).fetchone()
    if existing:
        pid = int(existing[0])
        conn.execute(
            """
            UPDATE ce_teacher_permissions
            SET permission_level = ?, granted_by = ?, deleted_at = NULL, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (lvl, str(granted_by or "admin"), pid),
        )
    else:
        cur = conn.execute(
            """
            INSERT INTO ce_teacher_permissions (
                sync_uid, teacher_id, ce_exam_id, permission_level, granted_by, deleted_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            """,
            (sync_uid, tid, eid, lvl, str(granted_by or "admin")),
        )
        pid = int(cur.lastrowid)

    return {
        "id": pid,
        "sync_uid": sync_uid,
        "teacher_id": tid,
        "teacher_username": str(t_row[1]),
        "teacher_name": str(t_row[2] or t_row[1]),
        "ce_exam_id": eid,
        "ce_exam_name": exam_name,
        "permission_level": lvl,
        "granted_by": str(granted_by or "admin"),
    }


def revoke_ce_teacher_permission(
    conn: sqlite3.Connection,
    *,
    permission_id: Optional[int] = None,
    teacher_id: Optional[int] = None,
    ce_exam_id: Optional[int] = None,
    sync_uid: Optional[str] = None,
) -> Dict[str, Any]:
    if permission_id is not None:
        row = conn.execute(
            "SELECT id, sync_uid, teacher_id, ce_exam_id, permission_level FROM ce_teacher_permissions WHERE id = ? AND deleted_at IS NULL",
            (int(permission_id),),
        ).fetchone()
        if not row:
            raise ValueError("CE permission grant not found.")
        conn.execute(
            "UPDATE ce_teacher_permissions SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (int(permission_id),),
        )
        return {"revoked": 1, "id": int(row[0]), "sync_uid": str(row[1]), "teacher_id": int(row[2]), "ce_exam_id": row[3], "permission_level": str(row[4])}

    if sync_uid:
        cur = conn.execute(
            "UPDATE ce_teacher_permissions SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE sync_uid = ? AND deleted_at IS NULL",
            (str(sync_uid),),
        )
        return {"revoked": int(cur.rowcount or 0), "sync_uid": str(sync_uid)}

    if teacher_id is not None:
        if ce_exam_id is not None:
            cur = conn.execute(
                "UPDATE ce_teacher_permissions SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE teacher_id = ? AND ce_exam_id = ? AND deleted_at IS NULL",
                (int(teacher_id), int(ce_exam_id)),
            )
        else:
            cur = conn.execute(
                "UPDATE ce_teacher_permissions SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE teacher_id = ? AND deleted_at IS NULL",
                (int(teacher_id),),
            )
        return {"revoked": int(cur.rowcount or 0), "teacher_id": int(teacher_id), "ce_exam_id": ce_exam_id}

    raise ValueError("Provide permission_id, sync_uid, or teacher_id to revoke.")


# ---------------------------------------------------------------------------
# Exam Ownership Transfer & Co-Teacher / Editor Access (v2.21.0)
# ---------------------------------------------------------------------------

def teacher_exam_access(
    conn: sqlite3.Connection,
    teacher_id: int,
    exam_id: int,
) -> Optional[Literal["owner", "co_teacher", "editor"]]:
    """
    Resolves a teacher's role on a regular exam:
    - 'owner' if exams.teacher_id == teacher_id (unassigned teacher_id IS NULL returns None)
    - 'co_teacher' or 'editor' if present in active exam_collaborators
    - None otherwise.
    """
    row = conn.execute("SELECT teacher_id FROM exams WHERE id = ?", (int(exam_id),)).fetchone()
    if not row:
        return None
    owner_id = row[0] if not isinstance(row, sqlite3.Row) else row["teacher_id"]
    if owner_id is not None and int(owner_id) == int(teacher_id):
        return "owner"

    try:
        collab = conn.execute(
            """
            SELECT access_role FROM exam_collaborators
            WHERE exam_id = ? AND teacher_id = ? AND deleted_at IS NULL
            LIMIT 1
            """,
            (int(exam_id), int(teacher_id)),
        ).fetchone()
    except sqlite3.OperationalError:
        return None

    if not collab:
        return None
    role = str(collab[0] if not isinstance(collab, sqlite3.Row) else collab["access_role"]).strip().lower()
    if role == "co_teacher":
        return "co_teacher"
    if role == "editor":
        return "editor"
    return None


def has_exam_role(role: Optional[str], min_role: str = "editor") -> bool:
    return EXAM_ROLE_RANK.get(str(role or "").lower(), 0) >= EXAM_ROLE_RANK.get(str(min_role).lower(), 99)


def get_accessible_exam_ids(
    conn: sqlite3.Connection,
    teacher_id: int,
    min_role: str = "editor",
) -> List[int]:
    """Returns all regular exam IDs accessible to `teacher_id` at or above `min_role`."""
    tid = int(teacher_id)
    needed = EXAM_ROLE_RANK.get(str(min_role).lower(), 1)
    ids = set()

    for r in conn.execute("SELECT id FROM exams WHERE teacher_id = ?", (tid,)).fetchall():
        ids.add(int(r[0]))

    if needed <= 2:
        allowed_roles = ("co_teacher", "editor") if needed <= 1 else ("co_teacher",)
        placeholders = ",".join("?" for _ in allowed_roles)
        try:
            for r in conn.execute(
                f"SELECT exam_id FROM exam_collaborators WHERE teacher_id = ? AND deleted_at IS NULL AND access_role IN ({placeholders})",
                (tid, *allowed_roles),
            ).fetchall():
                ids.add(int(r[0]))
        except sqlite3.OperationalError:
            pass
    return sorted(ids)


def list_exam_collaborators(conn: sqlite3.Connection, exam_id: int) -> List[Dict[str, Any]]:
    try:
        rows = conn.execute(
            """
            SELECT c.id, c.sync_uid, c.exam_id, c.teacher_id, c.access_role AS role, c.access_role, c.granted_by, c.created_at,
                   t.username AS teacher_username, t.full_name AS teacher_name
            FROM exam_collaborators c
            JOIN teachers t ON t.id = c.teacher_id
            WHERE c.exam_id = ? AND c.deleted_at IS NULL
            ORDER BY c.id ASC
            """,
            (int(exam_id),),
        ).fetchall()
    except sqlite3.OperationalError:
        return []
    return [dict(r) for r in rows]


def add_exam_collaborator(
    conn: sqlite3.Connection,
    exam_id: int,
    teacher_id: int,
    role: str = "co_teacher",
    granted_by: str = "admin",
) -> Dict[str, Any]:
    norm_role = str(role or "co_teacher").strip().lower()
    if norm_role not in ("co_teacher", "editor"):
        raise ValueError("Collaborator role must be 'co_teacher' or 'editor'.")
    eid = int(exam_id)
    tid = int(teacher_id)
    ex = conn.execute("SELECT id, name, teacher_id FROM exams WHERE id = ?", (eid,)).fetchone()
    if not ex:
        raise ValueError("Exam not found.")
    if ex[2] is not None and int(ex[2]) == tid:
        raise ValueError("This teacher is already the primary owner of this exam.")
    tc = conn.execute("SELECT id, username, full_name FROM teachers WHERE id = ?", (tid,)).fetchone()
    if not tc:
        raise ValueError("Teacher not found.")

    sync_uid = f"collab:e{eid}:t{tid}"
    existing = conn.execute("SELECT id FROM exam_collaborators WHERE sync_uid = ?", (sync_uid,)).fetchone()
    if existing:
        cid = int(existing[0])
        conn.execute(
            "UPDATE exam_collaborators SET access_role = ?, granted_by = ?, deleted_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (norm_role, str(granted_by or "admin"), cid),
        )
    else:
        cur = conn.execute(
            """
            INSERT INTO exam_collaborators (sync_uid, exam_id, teacher_id, access_role, granted_by, deleted_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            """,
            (sync_uid, eid, tid, norm_role, str(granted_by or "admin")),
        )
        cid = int(cur.lastrowid)

    return {
        "id": cid,
        "sync_uid": sync_uid,
        "exam_id": eid,
        "exam_name": str(ex[1]),
        "teacher_id": tid,
        "teacher_username": str(tc[1]),
        "teacher_name": str(tc[2] or tc[1]),
        "role": norm_role,
        "access_role": norm_role,
    }


def remove_exam_collaborator(conn: sqlite3.Connection, exam_id: int, teacher_id: int) -> Dict[str, Any]:
    cur = conn.execute(
        """
        UPDATE exam_collaborators
        SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE exam_id = ? AND teacher_id = ? AND deleted_at IS NULL
        """,
        (int(exam_id), int(teacher_id)),
    )
    return {"removed": int(cur.rowcount or 0), "exam_id": int(exam_id), "teacher_id": int(teacher_id)}


def transfer_exam_ownership(
    conn: sqlite3.Connection,
    exam_id: int,
    to_teacher_id: int,
    *,
    keep_previous_as: Optional[str] = None,
    granted_by: str = "admin",
) -> Dict[str, Any]:
    eid = int(exam_id)
    new_tid = int(to_teacher_id)
    ex = conn.execute("SELECT id, name, teacher_id FROM exams WHERE id = ?", (eid,)).fetchone()
    if not ex:
        raise ValueError("Exam not found.")
    tc = conn.execute("SELECT id, username, full_name FROM teachers WHERE id = ?", (new_tid,)).fetchone()
    if not tc:
        raise ValueError("Target teacher not found.")

    old_tid = int(ex[2]) if ex[2] is not None else None
    conn.execute("UPDATE exams SET teacher_id = ? WHERE id = ?", (new_tid, eid))
    # Clear any redundant collaborator entry for the new primary owner
    conn.execute(
        "UPDATE exam_collaborators SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE exam_id = ? AND teacher_id = ? AND deleted_at IS NULL",
        (eid, new_tid),
    )
    if old_tid and old_tid != new_tid and keep_previous_as in ("co_teacher", "editor"):
        add_exam_collaborator(conn, eid, old_tid, role=keep_previous_as, granted_by=granted_by)

    return {
        "exam_id": eid,
        "exam_name": str(ex[1]),
        "from_teacher_id": old_tid,
        "to_teacher_id": new_tid,
        "to_teacher_name": str(tc[2] or tc[1]),
        "kept_previous_as": keep_previous_as if (old_tid and old_tid != new_tid and keep_previous_as in ("co_teacher", "editor")) else None,
    }


def handover_teacher_exams(
    conn: sqlite3.Connection,
    from_teacher_id: int,
    to_teacher_id: int,
    *,
    revoke_ce_grants: bool = False,
    actor: str = "admin",
) -> Dict[str, Any]:
    src_tid = int(from_teacher_id)
    dst_tid = int(to_teacher_id)
    if src_tid == dst_tid:
        raise ValueError("Source and target teachers must be different.")
    src_t = conn.execute("SELECT id, username, full_name FROM teachers WHERE id = ?", (src_tid,)).fetchone()
    dst_t = conn.execute("SELECT id, username, full_name FROM teachers WHERE id = ?", (dst_tid,)).fetchone()
    if not src_t or not dst_t:
        raise ValueError("Both source and target teachers must exist.")

    owned_rows = conn.execute("SELECT id, name FROM exams WHERE teacher_id = ?", (src_tid,)).fetchall()
    exam_ids = [int(r[0]) for r in owned_rows]
    for eid in exam_ids:
        conn.execute("UPDATE exams SET teacher_id = ? WHERE id = ?", (dst_tid, eid))
        conn.execute(
            "UPDATE exam_collaborators SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE exam_id = ? AND teacher_id = ? AND deleted_at IS NULL",
            (eid, dst_tid),
        )

    # Also clear departed teacher's collaborator entries on other exams
    conn.execute(
        "UPDATE exam_collaborators SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE teacher_id = ? AND deleted_at IS NULL",
        (src_tid,),
    )

    revoked_ce = 0
    if revoke_ce_grants:
        cur = conn.execute(
            "UPDATE ce_teacher_permissions SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE teacher_id = ? AND deleted_at IS NULL",
            (src_tid,),
        )
        revoked_ce = int(cur.rowcount or 0)

    return {
        "from_teacher_id": src_tid,
        "from_teacher_name": str(src_t[2] or src_t[1]),
        "to_teacher_id": dst_tid,
        "to_teacher_name": str(dst_t[2] or dst_t[1]),
        "transferred_count": len(exam_ids),
        "transferred_exam_ids": exam_ids,
        "revoked_ce_grants": revoked_ce,
    }
