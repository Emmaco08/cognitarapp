"""Admin-controlled 3-mode Teacher Student Registration service (v2.21.0).

Modes stored in ``school_settings.teacher_student_registration_mode``:
- ``disabled``: Only school administrators can register students.
- ``pending_approval``: Teachers submit students into ``pending_registrations`` for Admin review.
- ``direct_approve``: Teachers register students directly into active ``students``.

Used by both Flask routes (``/teacher/add-student``) and Teacher Copilot tools.
"""

from __future__ import annotations

import re
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from werkzeug.security import generate_password_hash

from cognitara.utils.helpers import log_action

VALID_TEACHER_STUDENT_REG_MODES = ("disabled", "pending_approval", "direct_approve")

_SAFE_USERNAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")


def normalize_reg_mode(raw: Any) -> str:
    val = str(raw or "").strip().lower()
    if val in VALID_TEACHER_STUDENT_REG_MODES:
        return val
    return "disabled"


def get_teacher_student_reg_mode(conn: sqlite3.Connection) -> str:
    try:
        row = conn.execute(
            "SELECT teacher_student_registration_mode FROM school_settings WHERE id = 1"
        ).fetchone()
        if row and row[0]:
            return normalize_reg_mode(row[0])
    except sqlite3.OperationalError:
        pass
    return "disabled"


def set_teacher_student_reg_mode(
    conn: sqlite3.Connection,
    mode: str,
    actor_username: str = "admin",
) -> str:
    clean_mode = normalize_reg_mode(mode)
    if str(mode or "").strip().lower() not in VALID_TEACHER_STUDENT_REG_MODES:
        raise ValueError(
            "Invalid teacher student registration mode. Use 'disabled', 'pending_approval', or 'direct_approve'."
        )
    conn.execute(
        """
        INSERT OR IGNORE INTO school_settings (id, school_name, academic_session, current_term)
        VALUES (1, 'CogniTara High School', '2026/2027', 'First Term')
        """
    )
    conn.execute(
        """
        UPDATE school_settings
        SET teacher_student_registration_mode = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = 1
        """,
        (clean_mode,),
    )
    log_action(
        "Admin",
        actor_username or "admin",
        f"Set teacher student registration policy to '{clean_mode}'",
        conn=conn,
    )
    return clean_mode


def get_teacher_allowed_classes(
    conn: sqlite3.Connection,
    teacher_id: int,
) -> Tuple[List[str], bool]:
    """Return ``(allowed_classes, is_restricted)`` for a teacher.

    When a teacher has explicit class assignments (via ``teacher_class_assignments``,
    ``teachers.teaching_classes``, ``teachers.class``, or ``teachers.class_teacher_of``),
    ``is_restricted`` is ``True`` and they may only register students into those classes.
    Otherwise all active school classes are returned with ``is_restricted = False``.
    """
    assigned: List[str] = []
    seen = set()

    def _add(val: Optional[str]) -> None:
        cleaned = str(val or "").strip()
        if cleaned and cleaned.lower() not in seen:
            seen.add(cleaned.lower())
            assigned.append(cleaned)

    try:
        rows = conn.execute(
            "SELECT DISTINCT class_name FROM teacher_class_assignments WHERE teacher_id = ? ORDER BY class_name ASC",
            (int(teacher_id),),
        ).fetchall()
        for r in rows:
            _add(r[0])
    except sqlite3.OperationalError:
        pass

    try:
        t_row = conn.execute(
            "SELECT class, teaching_classes, class_teacher_of FROM teachers WHERE id = ?",
            (int(teacher_id),),
        ).fetchone()
        if t_row:
            _add(t_row["class"])
            _add(t_row["class_teacher_of"])
            raw_tc = str(t_row["teaching_classes"] or "").strip()
            if raw_tc:
                for piece in raw_tc.split(","):
                    _add(piece)
    except sqlite3.OperationalError:
        pass

    if assigned:
        return assigned, True

    school_classes: List[str] = []
    try:
        c_rows = conn.execute(
            "SELECT name FROM classes WHERE active = 1 ORDER BY display_order ASC, name ASC"
        ).fetchall()
        school_classes = [str(r[0]).strip() for r in c_rows if str(r[0] or "").strip()]
    except sqlite3.OperationalError:
        pass
    if not school_classes:
        school_classes = ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"]
    return school_classes, False


def _username_exists_anywhere(conn: sqlite3.Connection, username: str) -> bool:
    """Case-insensitive duplicate check across BOTH students and pending_registrations."""
    uname = username.strip()
    if not uname:
        return False
    row1 = conn.execute(
        "SELECT 1 FROM students WHERE LOWER(username) = LOWER(?) LIMIT 1",
        (uname,),
    ).fetchone()
    if row1:
        return True
    try:
        row2 = conn.execute(
            "SELECT 1 FROM pending_registrations WHERE LOWER(username) = LOWER(?) LIMIT 1",
            (uname,),
        ).fetchone()
        if row2:
            return True
    except sqlite3.OperationalError:
        pass
    return False


def register_student_as_teacher(
    conn: sqlite3.Connection,
    teacher_row: Any,
    payload: Dict[str, Any],
) -> Dict[str, Any]:
    """Validate policy, assigned-class scope, and duplicates, then enroll/queue student."""
    mode = get_teacher_student_reg_mode(conn)
    if mode == "disabled":
        return {
            "ok": False,
            "status_code": 403,
            "error": "Teacher student registration is currently disabled by your school administrator.",
        }

    teacher_dict = dict(teacher_row) if not isinstance(teacher_row, dict) else teacher_row
    teacher_id = int(teacher_dict["id"])
    teacher_username = str(teacher_dict.get("username") or "").strip() or f"teacher_{teacher_id}"
    teacher_name = str(teacher_dict.get("full_name") or "").strip() or teacher_username

    full_name = str(payload.get("full_name") or "").strip()[:120]
    raw_username = str(payload.get("username") or "").strip()[:60]
    password = str(payload.get("password") or "").strip()
    student_class = str(
        payload.get("student_class") or payload.get("class") or ""
    ).strip()[:60]
    specialisation = str(payload.get("specialisation") or "General").strip()[:60] or "General"
    email = str(payload.get("email") or "").strip()[:120]
    photo = str(payload.get("photo") or "default.png").strip() or "default.png"

    if len(full_name) < 2:
        return {
            "ok": False,
            "status_code": 400,
            "error": "Enter the student's full name (at least 2 characters).",
        }
    if not raw_username:
        slug = _SAFE_USERNAME_RE.sub(".", full_name.lower()).strip("._-")
        raw_username = slug or f"student.{teacher_id}"
    username = raw_username.strip()
    if len(username) < 2 or " " in username:
        return {
            "ok": False,
            "status_code": 400,
            "error": "Enter a valid username (at least 2 characters, no spaces).",
        }
    if not password:
        password = "student123"
    if len(password) < 4:
        return {
            "ok": False,
            "status_code": 400,
            "error": "Password must be at least 4 characters long.",
        }
    if not student_class:
        return {
            "ok": False,
            "status_code": 400,
            "error": "Select a class for the student.",
        }

    allowed_classes, is_restricted = get_teacher_allowed_classes(conn, teacher_id)
    allowed_lookup = {c.lower(): c for c in allowed_classes}
    if is_restricted and student_class.lower() not in allowed_lookup:
        return {
            "ok": False,
            "status_code": 403,
            "error": f"You can only register students into your assigned classes ({', '.join(allowed_classes)}).",
        }
    # Canonicalize class casing when matched
    canonical_class = allowed_lookup.get(student_class.lower(), student_class)

    if _username_exists_anywhere(conn, username):
        return {
            "ok": False,
            "status_code": 400,
            "error": f"Username '{username}' is already taken by an existing or pending student.",
        }

    hashed_pw = generate_password_hash(password)

    if mode == "pending_approval":
        conn.execute(
            """
            INSERT INTO pending_registrations (
                username, password, full_name, email, class, specialisation,
                photo, status, registered_by_role, registered_by_teacher_id, registered_by_name
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'teacher', ?, ?)
            """,
            (
                username,
                hashed_pw,
                full_name,
                email,
                canonical_class,
                specialisation,
                photo,
                teacher_id,
                teacher_name,
            ),
        )
        pending_id = int(conn.execute("SELECT last_insert_rowid()").fetchone()[0])
        log_action(
            "Teacher",
            teacher_username,
            f"Submitted student '{full_name}' (@{username}, {canonical_class}) for Admin approval",
            conn=conn,
        )
        return {
            "ok": True,
            "status_code": 201,
            "mode": mode,
            "status": "pending",
            "pending_id": pending_id,
            "username": username,
            "full_name": full_name,
            "student_class": canonical_class,
            "specialisation": specialisation,
            "registered_by_name": teacher_name,
            "message": f"Submitted {full_name} (@{username}) for Administrator approval.",
        }

    # mode == "direct_approve"
    conn.execute(
        """
        INSERT INTO students (
            username, password, full_name, email, class, specialisation,
            photo, status, approved_at, registered_by_role, registered_by_teacher_id, registered_by_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', CURRENT_TIMESTAMP, 'teacher', ?, ?)
        """,
        (
            username,
            hashed_pw,
            full_name,
            email,
            canonical_class,
            specialisation,
            photo,
            teacher_id,
            teacher_name,
        ),
    )
    student_id = int(conn.execute("SELECT last_insert_rowid()").fetchone()[0])
    log_action(
        "Teacher",
        teacher_username,
        f"Registered student '{full_name}' (@{username}, {canonical_class}) directly to Students roster",
        conn=conn,
    )
    return {
        "ok": True,
        "status_code": 201,
        "mode": mode,
        "status": "approved",
        "student_id": student_id,
        "username": username,
        "full_name": full_name,
        "student_class": canonical_class,
        "specialisation": specialisation,
        "registered_by_name": teacher_name,
        "message": f"Registered {full_name} (@{username}) directly into {canonical_class}.",
    }


def list_teacher_registered_students(
    conn: sqlite3.Connection,
    teacher_id: int,
    limit: int = 50,
) -> List[Dict[str, Any]]:
    """Return both pending and approved students submitted by a teacher, newest first."""
    items: List[Dict[str, Any]] = []
    try:
        pending_rows = conn.execute(
            """
            SELECT id, username, full_name, email, class AS student_class, specialisation,
                   status, registered_at AS created_at, registered_by_name
            FROM pending_registrations
            WHERE registered_by_role = 'teacher' AND registered_by_teacher_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (int(teacher_id), int(limit)),
        ).fetchall()
        for r in pending_rows:
            d = dict(r)
            d["source_table"] = "pending_registrations"
            d["status"] = "pending"
            items.append(d)
    except sqlite3.OperationalError:
        pass

    try:
        approved_rows = conn.execute(
            """
            SELECT id, username, full_name, email, class AS student_class, specialisation,
                   status, COALESCE(approved_at, '') AS created_at, registered_by_name
            FROM students
            WHERE registered_by_role = 'teacher' AND registered_by_teacher_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (int(teacher_id), int(limit)),
        ).fetchall()
        for r in approved_rows:
            d = dict(r)
            d["source_table"] = "students"
            d["status"] = str(d.get("status") or "approved")
            items.append(d)
    except sqlite3.OperationalError:
        pass

    items.sort(key=lambda x: str(x.get("created_at") or ""), reverse=True)
    return items[:limit]
