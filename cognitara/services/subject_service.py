"""
CogniTara Admin Course / Subject Catalog Service (v2.21.0).

Provides structured, admin-governed school subjects so teachers pick from clean
official courses, eliminating duplicate spelling variants and powering department
analytics and Copilot curriculum gap diagnostics.
"""

from __future__ import annotations

import re
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

DEPARTMENTS: Tuple[str, ...] = (
    "STEM",
    "Languages",
    "Humanities",
    "Commercial",
    "Vocational",
    "General",
)

STANDARD_SCHOOL_SUBJECTS: Tuple[Tuple[str, str, str], ...] = (
    ("Mathematics", "MTH", "STEM"),
    ("English Language", "ENG", "Languages"),
    ("Further Mathematics", "FMT", "STEM"),
    ("Physics", "PHY", "STEM"),
    ("Chemistry", "CHM", "STEM"),
    ("Biology", "BIO", "STEM"),
    ("Computer Studies", "ICT", "STEM"),
    ("Agricultural Science", "AGR", "STEM"),
    ("Basic Science", "BSC", "STEM"),
    ("Basic Technology", "BTC", "STEM"),
    ("Economics", "ECO", "Commercial"),
    ("Financial Accounting", "ACC", "Commercial"),
    ("Commerce", "COM", "Commercial"),
    ("Business Studies", "BST", "Commercial"),
    ("Government", "GOV", "Humanities"),
    ("Civic Education", "CVE", "Humanities"),
    ("Geography", "GEO", "Humanities"),
    ("Social Studies", "SOS", "Humanities"),
    ("Literature-in-English", "LIT", "Languages"),
    ("Christian Religious Studies", "CRS", "Humanities"),
    ("Islamic Religious Studies", "IRS", "Humanities"),
    ("History", "HIS", "Humanities"),
    ("French", "FRE", "Languages"),
    ("Fine Art", "ART", "Vocational"),
)


def normalize_department(raw: Any) -> str:
    val = str(raw or "General").strip()
    for dept in DEPARTMENTS:
        if dept.lower() == val.lower():
            return dept
    return "General"


def _normalize_code(raw: Any, fallback_name: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9]", "", str(raw or "").strip().upper())[:8]
    if clean:
        return clean
    words = [w for w in re.split(r"[^A-Za-z0-9]+", str(fallback_name or "").strip()) if w]
    if not words:
        return "GEN"
    if len(words) == 1:
        return words[0][:3].upper()
    return "".join(w[0] for w in words[:4]).upper()


def _make_sync_uid(conn: sqlite3.Connection, name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", str(name or "").strip().lower()).strip("-") or "subject"
    base = f"subj:{slug}"
    uid = base
    n = 2
    while conn.execute("SELECT 1 FROM subjects WHERE sync_uid = ?", (uid,)).fetchone():
        uid = f"{base}-{n}"
        n += 1
    return uid


def _row_to_dict(row: Any) -> Dict[str, Any]:
    if row is None:
        return {}
    if isinstance(row, dict):
        return dict(row)
    try:
        return dict(row)
    except Exception:
        return {
            "id": row[0],
            "sync_uid": row[1],
            "name": row[2],
            "code": row[3],
            "department": row[4],
            "active": row[5],
            "display_order": row[6],
        }


def list_subjects(
    conn: sqlite3.Connection,
    include_inactive: bool = False,
    with_exam_counts: bool = False,
) -> List[Dict[str, Any]]:
    where = "WHERE s.deleted_at IS NULL"
    if not include_inactive:
        where += " AND COALESCE(s.active, 1) = 1"

    if with_exam_counts:
        sql = f"""
            SELECT s.id, s.sync_uid, s.name, s.code, s.department, s.active, s.display_order,
                   s.created_at, s.updated_at,
                   (SELECT COUNT(*) FROM exams e
                    WHERE (e.subject_id = s.id OR LOWER(TRIM(COALESCE(e.subject_tag, ''))) = LOWER(s.name))
                      AND COALESCE(e.deactivated, 0) = 0) AS exam_count
            FROM subjects s
            {where}
            ORDER BY CASE WHEN LOWER(s.name) = 'general' THEN 1 ELSE 0 END, s.department ASC, s.display_order ASC, LOWER(s.name) ASC
        """
    else:
        sql = f"""
            SELECT s.id, s.sync_uid, s.name, s.code, s.department, s.active, s.display_order,
                   s.created_at, s.updated_at
            FROM subjects s
            {where}
            ORDER BY CASE WHEN LOWER(s.name) = 'general' THEN 1 ELSE 0 END, s.department ASC, s.display_order ASC, LOWER(s.name) ASC
        """
    cur = conn.execute(sql)
    cols = [d[0] for d in cur.description]
    out: List[Dict[str, Any]] = []
    for raw in cur.fetchall():
        d = {cols[i]: raw[i] for i in range(len(cols))}
        d["id"] = int(d["id"])
        d["active"] = bool(int(d.get("active") if d.get("active") is not None else 1))
        if "exam_count" in d:
            d["exam_count"] = int(d["exam_count"] or 0)
        out.append(d)
    return out


def resolve_registered_subject(
    conn: sqlite3.Connection,
    raw_value: Any,
    *,
    subject_id: Optional[int] = None,
    allow_archived_id: Optional[int] = None,
) -> Optional[Dict[str, Any]]:
    """
    Resolves a subject ID, canonical name (case-insensitive), or short code against
    the school's active registered subjects. When editing an existing exam whose
    subject was later archived, pass `allow_archived_id` so saving stays valid.
    """
    candidates = list_subjects(conn, include_inactive=True)
    active_list = [s for s in candidates if s["active"]]

    if subject_id is not None:
        try:
            sid = int(subject_id)
        except Exception:
            sid = 0
        for s in active_list:
            if s["id"] == sid:
                return s
        if allow_archived_id is not None and sid == int(allow_archived_id):
            for s in candidates:
                if s["id"] == sid:
                    return s

    clean = " ".join(str(raw_value or "").strip().split())
    if not clean:
        return None
    low = clean.lower()
    up = clean.upper()

    for s in active_list:
        if s["name"].lower() == low:
            return s
    for s in active_list:
        if s["code"] and s["code"].upper() == up:
            return s

    if allow_archived_id is not None:
        for s in candidates:
            if s["id"] == int(allow_archived_id) and (
                s["name"].lower() == low or (s["code"] and s["code"].upper() == up)
            ):
                return s

    return None


def create_subject(
    conn: sqlite3.Connection,
    name: str,
    code: str = "",
    department: str = "General",
) -> Dict[str, Any]:
    clean_name = " ".join(str(name or "").strip().split())[:80]
    if not clean_name:
        raise ValueError("Subject name is required.")

    existing = conn.execute(
        "SELECT id, deleted_at FROM subjects WHERE LOWER(TRIM(name)) = LOWER(?) LIMIT 1",
        (clean_name,),
    ).fetchone()
    norm_code = _normalize_code(code, clean_name)
    norm_dept = normalize_department(department)

    if existing:
        ex_id = int(existing[0])
        ex_deleted = existing[1]
        if ex_deleted is None:
            raise ValueError(f"Subject '{clean_name}' already exists.")
        # Restore soft-deleted subject cleanly
        conn.execute(
            """
            UPDATE subjects
            SET name = ?, code = ?, department = ?, active = 1, deleted_at = NULL, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (clean_name, norm_code, norm_dept, ex_id),
        )
        return next(s for s in list_subjects(conn, include_inactive=True) if s["id"] == ex_id)

    max_order = conn.execute("SELECT COALESCE(MAX(display_order), 0) FROM subjects").fetchone()[0] or 0
    uid = _make_sync_uid(conn, clean_name)
    cur = conn.execute(
        """
        INSERT INTO subjects (sync_uid, name, code, department, active, display_order, deleted_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, 1, ?, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        """,
        (uid, clean_name, norm_code, norm_dept, int(max_order) + 1),
    )
    new_id = int(cur.lastrowid)
    return next(s for s in list_subjects(conn, include_inactive=True) if s["id"] == new_id)


def update_subject(
    conn: sqlite3.Connection,
    subject_id: int,
    *,
    name: Optional[str] = None,
    code: Optional[str] = None,
    department: Optional[str] = None,
    active: Optional[bool] = None,
) -> Dict[str, Any]:
    row = conn.execute(
        "SELECT id, name, code, department, active FROM subjects WHERE id = ? AND deleted_at IS NULL",
        (int(subject_id),),
    ).fetchone()
    if not row:
        raise ValueError("Subject not found.")

    old_name = str(row[1])
    new_name = " ".join(str(name).strip().split())[:80] if name is not None else old_name
    if not new_name:
        raise ValueError("Subject name cannot be empty.")

    if new_name.lower() != old_name.lower():
        dup = conn.execute(
            "SELECT id FROM subjects WHERE LOWER(TRIM(name)) = LOWER(?) AND id != ? AND deleted_at IS NULL",
            (new_name, int(subject_id)),
        ).fetchone()
        if dup:
            raise ValueError(f"Another subject named '{new_name}' already exists. Use Merge instead.")

    new_code = _normalize_code(code, new_name) if code is not None else str(row[2] or "")
    new_dept = normalize_department(department) if department is not None else str(row[3] or "General")
    new_active = (1 if active else 0) if active is not None else int(row[4] if row[4] is not None else 1)

    conn.execute(
        """
        UPDATE subjects
        SET name = ?, code = ?, department = ?, active = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        """,
        (new_name, new_code, new_dept, new_active, int(subject_id)),
    )

    if new_name != old_name:
        conn.execute(
            """
            UPDATE exams
            SET subject_tag = ?, subject_id = ?
            WHERE subject_id = ? OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(?)
            """,
            (new_name, int(subject_id), int(subject_id), old_name),
        )

    return next(s for s in list_subjects(conn, include_inactive=True) if s["id"] == int(subject_id))


def merge_subjects(
    conn: sqlite3.Connection,
    source_id: int,
    target_id: int,
) -> Dict[str, Any]:
    sid = int(source_id)
    tid = int(target_id)
    if sid == tid:
        raise ValueError("Source and target subjects must be different.")

    src = conn.execute(
        "SELECT id, name FROM subjects WHERE id = ? AND deleted_at IS NULL", (sid,)
    ).fetchone()
    dst = conn.execute(
        "SELECT id, name FROM subjects WHERE id = ? AND deleted_at IS NULL", (tid,)
    ).fetchone()
    if not src or not dst:
        raise ValueError("Both source and target subjects must exist.")

    src_name = str(src[1])
    dst_name = str(dst[1])
    cur = conn.execute(
        """
        UPDATE exams
        SET subject_id = ?, subject_tag = ?
        WHERE subject_id = ? OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(?)
        """,
        (tid, dst_name, sid, src_name),
    )
    moved_exams = int(cur.rowcount or 0)
    conn.execute(
        """
        UPDATE subjects
        SET active = 0, deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        """,
        (sid,),
    )
    return {
        "source_id": sid,
        "source_name": src_name,
        "target_id": tid,
        "target_name": dst_name,
        "moved_exams": moved_exams,
    }


def archive_or_delete_subject(
    conn: sqlite3.Connection,
    subject_id: int,
) -> Dict[str, Any]:
    sid = int(subject_id)
    row = conn.execute(
        "SELECT id, name FROM subjects WHERE id = ? AND deleted_at IS NULL", (sid,)
    ).fetchone()
    if not row:
        raise ValueError("Subject not found.")
    sname = str(row[1])
    if sname.lower() == "general":
        raise ValueError("The default 'General' subject cannot be deleted.")

    exam_count = conn.execute(
        "SELECT COUNT(*) FROM exams WHERE subject_id = ? OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(?)",
        (sid, sname),
    ).fetchone()[0] or 0

    if int(exam_count) > 0:
        # Archive instead of hard-deleting so existing exams remain intact
        conn.execute(
            "UPDATE subjects SET active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (sid,),
        )
        return {"id": sid, "name": sname, "action": "archived", "exam_count": int(exam_count)}

    conn.execute(
        "UPDATE subjects SET active = 0, deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (sid,),
    )
    return {"id": sid, "name": sname, "action": "deleted", "exam_count": 0}


def seed_standard_subjects(conn: sqlite3.Connection) -> Dict[str, Any]:
    existing_lower = {
        s["name"].lower() for s in list_subjects(conn, include_inactive=True)
    }
    added = 0
    for name, code, dept in STANDARD_SCHOOL_SUBJECTS:
        if name.lower() in existing_lower:
            continue
        create_subject(conn, name=name, code=code, department=dept)
        existing_lower.add(name.lower())
        added += 1
    return {"added": added, "total": len(list_subjects(conn, include_inactive=False))}


def get_department_analytics_summary(conn: sqlite3.Connection) -> Dict[str, Any]:
    """
    Aggregates completed student exam performance by registered Department
    and detects registered active subjects with zero active exams (curriculum gaps).
    """
    active_subjects = list_subjects(conn, include_inactive=False, with_exam_counts=True)
    dept_by_subject_lower = {s["name"].lower(): s["department"] for s in active_subjects}

    dept_stats: Dict[str, Dict[str, Any]] = {}
    try:
        rows = conn.execute(
            """
            SELECT COALESCE(s.department, 'General') AS dept,
                   COUNT(DISTINCT e.id) AS exam_count,
                   COUNT(sc.id) AS attempt_count,
                   AVG(sc.percentage) AS avg_pct,
                   SUM(CASE WHEN sc.percentage >= 50 THEN 1 ELSE 0 END) AS pass_count
            FROM exams e
            LEFT JOIN subjects s ON (e.subject_id = s.id OR LOWER(TRIM(COALESCE(e.subject_tag, ''))) = LOWER(s.name))
                                AND s.deleted_at IS NULL
            LEFT JOIN scores sc ON sc.exam_id = e.id AND sc.status = 'completed'
            WHERE COALESCE(e.deactivated, 0) = 0
            GROUP BY COALESCE(s.department, 'General')
            ORDER BY avg_pct DESC
            """
        ).fetchall()
        for r in rows:
            dept = str(r[0] or "General")
            att = int(r[2] or 0)
            avg_p = round(float(r[3] or 0.0), 1) if att > 0 else 0.0
            pass_r = round((float(r[4] or 0) / att) * 100.0, 1) if att > 0 else 0.0
            dept_stats[dept] = {
                "department": dept,
                "exam_count": int(r[1] or 0),
                "attempt_count": att,
                "avg_score": avg_p,
                "avg_percentage": avg_p,
                "pass_rate": pass_r,
            }
    except Exception:
        pass

    unassessed = [
        {"id": s["id"], "name": s["name"], "code": s["code"], "department": s["department"]}
        for s in active_subjects
        if int(s.get("exam_count") or 0) == 0 and s["name"].lower() != "general"
    ]
    return {
        "total_registered_subjects": len(active_subjects),
        "departments": list(dept_stats.values()),
        "unassessed_subjects": unassessed,
        "subject_department_map": dept_by_subject_lower,
    }
