"""
CogniTara Copilot Harness v2 - Offline Studio Extended Read Tools, Confirmed Write Actions,
Unified HMAC-SHA256 Undo Signing, Action Pre-Validation, and Topic Question Generator.

Imported and re-exported by `cognitara/services/copilot_tools.py`.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from werkzeug.security import generate_password_hash

from cognitara.services.copilot_schemas import READ_TOOL_SCHEMAS, WRITE_ACTION_SCHEMAS

_UNDO_TTL_SECONDS = 1800


def sign_copilot_undo_payload(
    secret: bytes,
    actor: Any,
    action_type: str,
    payload: Dict[str, Any],
) -> Dict[str, Any]:
    """Sign any batch or sensitive Undo payload with a 30-min HMAC-SHA256 token."""
    clean = {k: v for k, v in (payload or {}).items() if k not in ("undo_sig", "undo_exp")}
    exp = int(time.time()) + _UNDO_TTL_SECONDS
    canonical = json.dumps(clean, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    msg = f"local|{actor.role}|{int(actor.user_id)}|{action_type}|{canonical}|{exp}"
    sig = hmac.new(secret, msg.encode("utf-8"), hashlib.sha256).hexdigest()
    return {**clean, "undo_exp": exp, "undo_sig": sig}


def verify_copilot_undo_payload(
    secret: bytes,
    actor: Any,
    action_type: str,
    undo_payload: Dict[str, Any],
) -> None:
    """Verify server-signed HMAC-SHA256 Undo token; raise PermissionError on tamper or expiry."""
    if not isinstance(undo_payload, dict):
        raise PermissionError("Invalid or missing undo payload.")
    raw_sig = str(undo_payload.get("undo_sig") or "").strip()
    raw_exp = undo_payload.get("undo_exp")
    if not raw_sig or raw_exp is None or isinstance(raw_exp, bool):
        raise PermissionError("Invalid or missing undo signature.")
    try:
        exp = int(raw_exp)
    except (TypeError, ValueError):
        raise PermissionError("Invalid undo expiration.")
    if exp < int(time.time()):
        raise PermissionError("This undo token has expired.")
    clean = {k: v for k, v in undo_payload.items() if k not in ("undo_sig", "undo_exp")}
    canonical = json.dumps(clean, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    msg = f"local|{actor.role}|{int(actor.user_id)}|{action_type}|{canonical}|{exp}"
    expected = hmac.new(secret, msg.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(raw_sig, expected):
        raise PermissionError("Invalid or tampered undo token.")


# ---------------------------------------------------------------------------
# 7 New Read Tools (SQLite)
# ---------------------------------------------------------------------------

def run_v2_read_tool(
    conn: sqlite3.Connection,
    actor: Any,
    tool_name: str,
    params: Dict[str, Any],
    helpers: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    _table_exists = helpers["table_exists"]
    _table_columns = helpers["table_columns"]
    _get_accessible_exams = helpers["get_accessible_exams"]
    _get_accessible_students = helpers["get_accessible_students"]
    _resolve_exam_for_actor = helpers["resolve_exam_for_actor"]
    get_teacher_assigned_classes = helpers["get_teacher_assigned_classes"]

    if tool_name == "get_daily_briefing":
        exams = _get_accessible_exams(conn, actor)
        exam_ids = [int(e["id"]) for e in exams]
        students = _get_accessible_students(conn, actor)
        active_exams = [e for e in exams if int(e.get("active") or 0) == 1 and int(e.get("deactivated") or 0) == 0]
        inactive_exams = [e for e in exams if int(e.get("active") or 0) == 0 and int(e.get("deactivated") or 0) == 0]

        live_cnt = 0
        paused_cnt = 0
        resume_req_cnt = 0
        unreleased_graded = 0
        at_risk_cnt = 0
        warnings_recent = 0

        if exam_ids and _table_exists(conn, "scores"):
            ph = ",".join("?" for _ in exam_ids)
            sc_cols = _table_columns(conn, "scores")
            has_pause = "is_paused" in sc_cols
            has_res = "resume_requested" in sc_cols
            live_rows = conn.execute(
                f"SELECT id{', is_paused' if has_pause else ''}{', resume_requested' if has_res else ''} "
                f"FROM scores WHERE exam_id IN ({ph}) AND submitted = 0 AND status = 'in_progress'",
                exam_ids,
            ).fetchall()
            live_cnt = len(live_rows)
            if has_pause:
                paused_cnt = sum(1 for r in live_rows if int(r["is_paused"] or 0) == 1)
            if has_res:
                resume_req_cnt = sum(1 for r in live_rows if int(r["resume_requested"] or 0) == 1)

            e_cols = _table_columns(conn, "exams")
            if "results_released" in e_cols:
                unrel_ids = [int(e["id"]) for e in exams if int(e.get("results_released") or 0) == 0]
                if unrel_ids:
                    uph = ",".join("?" for _ in unrel_ids)
                    unreleased_graded = int(
                        conn.execute(
                            f"SELECT COUNT(DISTINCT exam_id) FROM scores WHERE exam_id IN ({uph}) AND submitted = 1",
                            unrel_ids,
                        ).fetchone()[0]
                        or 0
                    )

            risk_rows = conn.execute(
                f"""
                SELECT student_id, AVG(percentage) AS avg_pct, SUM(COALESCE(warnings_count, 0)) AS warns
                FROM scores WHERE exam_id IN ({ph}) AND submitted = 1
                GROUP BY student_id
                """,
                exam_ids,
            ).fetchall()
            at_risk_cnt = sum(
                1 for r in risk_rows if float(r["avg_pct"] or 0.0) < 50.0 or int(r["warns"] or 0) >= 3
            )

        if exam_ids and _table_exists(conn, "warning_logs"):
            ph = ",".join("?" for _ in exam_ids)
            warnings_recent = int(
                conn.execute(f"SELECT COUNT(*) FROM warning_logs WHERE exam_id IN ({ph})", exam_ids).fetchone()[0] or 0
            )

        out: Dict[str, Any] = {
            "scope": "school" if actor.role == "admin" else "teacher",
            "school_wide_access": actor.role == "admin",
            "total_exams": len(exams),
            "active_exams_count": len(active_exams),
            "inactive_exams_count": len(inactive_exams),
            "active_exam_names": [str(e.get("name") or "") for e in active_exams[:8]],
            "students_in_scope": sum(1 for s in students if str(s.get("status") or "approved") == "approved"),
            "live_attempts_count": live_cnt,
            "paused_attempts_count": paused_cnt,
            "resume_requests_count": resume_req_cnt,
            "unreleased_graded_exams": unreleased_graded,
            "at_risk_students_count": at_risk_cnt,
            "warnings_total": warnings_recent,
        }
        if actor.role == "admin":
            pending_cnt = 0
            if _table_exists(conn, "pending_registrations"):
                pending_cnt = int(
                    conn.execute("SELECT COUNT(*) FROM pending_registrations WHERE status = 'pending'").fetchone()[0] or 0
                )
            out["pending_student_approvals"] = pending_cnt
            out["total_teachers"] = (
                int(conn.execute("SELECT COUNT(*) FROM teachers").fetchone()[0] or 0)
                if _table_exists(conn, "teachers")
                else 0
            )
        else:
            out["assigned_classes"] = get_teacher_assigned_classes(conn, actor.user_id)
        return out

    if tool_name == "get_exam_sections":
        exam = _resolve_exam_for_actor(conn, actor, params.get("exam_id"), params.get("exam_name"))
        eid = int(exam["id"])
        sections: List[Dict[str, Any]] = []
        if _table_exists(conn, "exam_sections"):
            sec_cols = _table_columns(conn, "exam_sections")
            has_active = "active" in sec_cols
            rows = conn.execute(
                "SELECT * FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC",
                (eid,),
            ).fetchall()
            for r in rows:
                d = dict(r)
                sid = int(d["id"])
                q_cnt = int(
                    conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ? AND section_id = ?", (eid, sid)).fetchone()[0]
                    or 0
                )
                sections.append({
                    "id": sid,
                    "name": str(d.get("section_name") or "Section A"),
                    "active": bool(int(d.get("active", 1) or 0)) if has_active else True,
                    "question_count": q_cnt,
                    "questions_to_show": int(d.get("questions_to_show") or 0),
                    "randomize": bool(int(d.get("randomize", 1) or 0)),
                    "section_order": int(d.get("section_order") or 0),
                })
        return {"exam_id": eid, "exam_name": str(exam.get("name") or ""), "sections": sections, "count": len(sections)}

    if tool_name == "get_exam_readiness_audit":
        exam = _resolve_exam_for_actor(conn, actor, params.get("exam_id"), params.get("exam_name"))
        eid = int(exam["id"])
        exam_name = str(exam.get("name") or "")
        exam_cls = str(exam.get("class") or "")
        duration = int(exam.get("duration") or 30)
        is_active = bool(int(exam.get("active") or 0))
        is_deact = bool(int(exam.get("deactivated") or 0))

        q_rows = conn.execute(
            "SELECT id, section_id, question, option1, option2, option3, option4, answer FROM questions WHERE exam_id = ?",
            (eid,),
        ).fetchall()
        total_q = len(q_rows)
        issues: List[str] = []
        blocking: List[str] = []

        if is_deact:
            blocking.append("Exam is currently deactivated by an Administrator.")
        if total_q == 0:
            blocking.append("Exam has 0 questions.")

        missing_ans = 0
        missing_opts = 0
        seen_stems: Dict[str, int] = {}
        dup_count = 0
        for q in q_rows:
            stem = re.sub(r"\s+", " ", str(q["question"] or "").strip().lower())
            if stem:
                seen_stems[stem] = seen_stems.get(stem, 0) + 1
                if seen_stems[stem] == 2:
                    dup_count += 1
            if not str(q["option1"] or "").strip() or not str(q["option2"] or "").strip():
                missing_opts += 1
            if not str(q["answer"] or "").strip():
                missing_ans += 1

        if missing_ans:
            blocking.append(f"{missing_ans} question(s) have no answer key set.")
        if missing_opts:
            blocking.append(f"{missing_opts} question(s) are missing options A or B.")
        if dup_count:
            issues.append(f"{dup_count} duplicate question stem(s) detected.")

        empty_secs: List[str] = []
        if _table_exists(conn, "exam_sections"):
            sec_rows = conn.execute("SELECT id, section_name, active FROM exam_sections WHERE exam_id = ?", (eid,)).fetchall()
            if not sec_rows:
                issues.append("Exam has no sections configured.")
            for s in sec_rows:
                scnt = int(
                    conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ? AND section_id = ?", (eid, int(s["id"]))).fetchone()[0]
                    or 0
                )
                if scnt == 0:
                    empty_secs.append(str(s["section_name"] or f"Section #{s['id']}"))
            if empty_secs:
                issues.append(f"Empty section(s) with 0 questions: {', '.join(empty_secs)}.")

        enrolled = 0
        if exam_cls and _table_exists(conn, "students"):
            enrolled = int(
                conn.execute(
                    "SELECT COUNT(*) FROM students WHERE LOWER(class) = LOWER(?) AND (status IS NULL OR status = 'approved')",
                    (exam_cls,),
                ).fetchone()[0]
                or 0
            )
            if enrolled == 0:
                issues.append(f"No approved students are currently enrolled in '{exam_cls}'.")

        sec_per_q = round((duration * 60.0) / total_q, 1) if total_q else 0.0
        if total_q and sec_per_q < 20.0:
            issues.append(f"Tight pacing: {duration} min for {total_q} questions ({sec_per_q}s per question).")
        if not is_active and not is_deact:
            issues.append("Exam is currently inactive (students cannot start until activated).")

        status = "blocked" if blocking else ("needs_attention" if issues else "ready")
        return {
            "exam_id": eid,
            "exam_name": exam_name,
            "class": exam_cls,
            "duration_min": duration,
            "active": is_active,
            "deactivated": is_deact,
            "total_questions": total_q,
            "enrolled_students_in_class": enrolled,
            "seconds_per_question": sec_per_q,
            "duplicate_questions_count": dup_count,
            "missing_answers_count": missing_ans,
            "missing_options_count": missing_opts,
            "empty_sections": empty_secs,
            "readiness_status": status,
            "blocking_issues": blocking,
            "issues": blocking + issues,
        }

    if tool_name == "get_at_risk_students":
        threshold = float(params.get("threshold_pct") or 50.0)
        threshold = max(10.0, min(95.0, threshold))
        cls_filter = str(params.get("class_name") or "").strip().lower()
        exams = _get_accessible_exams(conn, actor)
        if params.get("exam_id") or params.get("exam_name"):
            ex = _resolve_exam_for_actor(conn, actor, params.get("exam_id"), params.get("exam_name"))
            exams = [ex]
        exam_ids = [int(e["id"]) for e in exams]
        if not exam_ids or not _table_exists(conn, "scores"):
            return {"threshold_pct": threshold, "at_risk_students": [], "count": 0}

        accessible_students = {int(s["id"]): s for s in _get_accessible_students(conn, actor)}
        ph = ",".join("?" for _ in exam_ids)
        rows = conn.execute(
            f"""
            SELECT student_id,
                   COUNT(*) AS exams_taken,
                   AVG(percentage) AS avg_pct,
                   MIN(percentage) AS lowest_pct,
                   SUM(COALESCE(warnings_count, 0)) AS total_warnings
            FROM scores
            WHERE exam_id IN ({ph}) AND submitted = 1
            GROUP BY student_id
            """,
            exam_ids,
        ).fetchall()

        at_risk: List[Dict[str, Any]] = []
        for r in rows:
            sid = int(r["student_id"] or 0)
            stu = accessible_students.get(sid)
            if not stu:
                continue
            s_cls = str(stu.get("class") or "").strip()
            if cls_filter and s_cls.lower() != cls_filter:
                continue
            avg_pct = round(float(r["avg_pct"] or 0.0), 1)
            warns = int(r["total_warnings"] or 0)
            if avg_pct < threshold or warns >= 3:
                reasons: List[str] = []
                if avg_pct < threshold:
                    reasons.append(f"Average {avg_pct}% (< {int(threshold)}%)")
                if warns >= 3:
                    reasons.append(f"{warns} integrity warning(s)")
                at_risk.append({
                    "student_id": sid,
                    "full_name": str(stu.get("full_name") or stu.get("username") or f"Student #{sid}"),
                    "username": str(stu.get("username") or ""),
                    "class": s_cls,
                    "exams_taken": int(r["exams_taken"] or 0),
                    "average_pct": avg_pct,
                    "lowest_pct": round(float(r["lowest_pct"] or 0.0), 1),
                    "total_warnings": warns,
                    "reasons": reasons,
                })
        at_risk.sort(key=lambda x: (x["average_pct"], -x["total_warnings"], x["full_name"]))
        return {"threshold_pct": threshold, "at_risk_students": at_risk[:25], "count": len(at_risk)}

    if tool_name == "get_student_progression":
        exams = _get_accessible_exams(conn, actor)
        exam_ids = [int(e["id"]) for e in exams]
        if not exam_ids or not _table_exists(conn, "scores"):
            return {"timeline": [], "trend": "insufficient_data", "students": []}

        students = _get_accessible_students(conn, actor)
        ph = ",".join("?" for _ in exam_ids)
        if params.get("student_id") or params.get("student_name"):
            target = None
            if params.get("student_id"):
                sid_q = int(params["student_id"])
                target = next((s for s in students if int(s["id"]) == sid_q), None)
                if not target and actor.role == "teacher":
                    exists = conn.execute("SELECT 1 FROM students WHERE id = ?", (sid_q,)).fetchone()
                    if exists:
                        raise PermissionError("You do not have permission to view this student.")
            else:
                q = str(params.get("student_name") or "").strip().lower()
                target = next((s for s in students if q in f"{s.get('full_name', '')} {s.get('username', '')}".lower()), None)
            if not target:
                raise ValueError("Student not found in your accessible scope.")
            sid = int(target["id"])
            rows = conn.execute(
                f"""
                SELECT sc.exam_id, sc.percentage, sc.score, sc.total,
                       COALESCE(sc.end_time, sc.start_time, '') AS taken_at,
                       e.name AS exam_name
                FROM scores sc
                LEFT JOIN exams e ON e.id = sc.exam_id
                WHERE sc.student_id = ? AND sc.exam_id IN ({ph}) AND sc.submitted = 1
                ORDER BY COALESCE(sc.end_time, sc.start_time, '') ASC, sc.id ASC
                """,
                [sid] + exam_ids,
            ).fetchall()
            timeline = [
                {
                    "exam_id": int(r["exam_id"]),
                    "exam_name": str(r["exam_name"] or f"Exam #{r['exam_id']}"),
                    "percentage": round(float(r["percentage"] or 0.0), 1),
                    "score": int(r["score"] or 0),
                    "total": int(r["total"] or 0),
                    "taken_at": str(r["taken_at"] or ""),
                }
                for r in rows
            ]
            delta = round(timeline[-1]["percentage"] - timeline[0]["percentage"], 1) if len(timeline) >= 2 else 0.0
            trend = "insufficient_data" if len(timeline) < 2 else ("improving" if delta >= 5.0 else ("declining" if delta <= -5.0 else "steady"))
            return {
                "student_id": sid,
                "full_name": str(target.get("full_name") or target.get("username") or ""),
                "class": str(target.get("class") or ""),
                "delta_pct": delta,
                "trend": trend,
                "timeline": timeline[-20:],
            }

        # Class-level progression summary
        cls_filter = str(params.get("class_name") or "").strip().lower()
        stu_map = {
            int(s["id"]): s
            for s in students
            if not cls_filter or str(s.get("class") or "").strip().lower() == cls_filter
        }
        rows = conn.execute(
            f"""
            SELECT sc.student_id, sc.percentage, COALESCE(sc.end_time, sc.start_time, '') AS taken_at
            FROM scores sc
            WHERE sc.exam_id IN ({ph}) AND sc.submitted = 1
            ORDER BY sc.student_id ASC, COALESCE(sc.end_time, sc.start_time, '') ASC, sc.id ASC
            """,
            exam_ids,
        ).fetchall()
        by_stu: Dict[int, List[float]] = {}
        for r in rows:
            sid = int(r["student_id"] or 0)
            if sid in stu_map:
                by_stu.setdefault(sid, []).append(round(float(r["percentage"] or 0.0), 1))
        summary = []
        for sid, pcts in by_stu.items():
            if len(pcts) < 2:
                continue
            delta = round(pcts[-1] - pcts[0], 1)
            trend = "improving" if delta >= 5.0 else ("declining" if delta <= -5.0 else "steady")
            stu = stu_map[sid]
            summary.append({
                "student_id": sid,
                "full_name": str(stu.get("full_name") or stu.get("username") or ""),
                "class": str(stu.get("class") or ""),
                "attempts": len(pcts),
                "first_pct": pcts[0],
                "latest_pct": pcts[-1],
                "delta_pct": delta,
                "trend": trend,
            })
        summary.sort(key=lambda x: x["delta_pct"])
        return {"students": summary[:25], "count": len(summary)}

    if tool_name == "get_school_settings":
        row = None
        if _table_exists(conn, "school_settings"):
            r = conn.execute("SELECT * FROM school_settings WHERE id = 1").fetchone()
            row = dict(r) if r else {}
        else:
            row = {}
        base: Dict[str, Any] = {
            "school_name": str(row.get("school_name") or "CogniTara School"),
            "current_term": str(row.get("current_term") or ""),
            "academic_session": str(row.get("academic_session") or ""),
            "allow_teacher_release": bool(int(row.get("allow_teacher_release", 1) or 0)),
            "allow_student_review": bool(int(row.get("allow_student_review", 1) or 0)),
        }
        if actor.role == "admin":
            classes: List[str] = []
            if _table_exists(conn, "classes"):
                classes = [str(c["name"]) for c in conn.execute("SELECT name FROM classes ORDER BY display_order ASC, id ASC").fetchall()]
            base["classes"] = classes
            base["default_result_visibility"] = str(row.get("default_result_visibility") or "immediate")
            base["max_warnings"] = int(row.get("max_warnings") or 5)
            base["anti_cheating_profile"] = str(row.get("anti_cheating_profile") or "standard")
        return base

    if tool_name == "get_teacher_workload":
        if not _table_exists(conn, "teachers"):
            return {"teachers": [], "count": 0}
        rows = conn.execute("SELECT * FROM teachers ORDER BY id ASC LIMIT 40").fetchall()
        out_t: List[Dict[str, Any]] = []
        for r in rows:
            d = dict(r)
            tid = int(d["id"])
            ex_rows = conn.execute("SELECT id, active, deactivated FROM exams WHERE teacher_id = ?", (tid,)).fetchall()
            eids = [int(x["id"]) for x in ex_rows]
            act_cnt = sum(1 for x in ex_rows if int(x["active"] or 0) == 1 and int(x["deactivated"] or 0) == 0)
            q_cnt = 0
            att_cnt = 0
            if eids:
                ph = ",".join("?" for _ in eids)
                q_cnt = int(conn.execute(f"SELECT COUNT(*) FROM questions WHERE exam_id IN ({ph})", eids).fetchone()[0] or 0)
                if _table_exists(conn, "scores"):
                    att_cnt = int(
                        conn.execute(f"SELECT COUNT(*) FROM scores WHERE exam_id IN ({ph}) AND submitted = 1", eids).fetchone()[0]
                        or 0
                    )
            out_t.append({
                "id": tid,
                "full_name": str(d.get("full_name") or d.get("username") or ""),
                "username": str(d.get("username") or ""),
                "teaching_classes": get_teacher_assigned_classes(conn, tid),
                "class_teacher_of": str(d.get("class_teacher_of") or ""),
                "exams_created": len(eids),
                "active_exams": act_cnt,
                "questions_authored": q_cnt,
                "graded_attempts": att_cnt,
            })
        out_t.sort(key=lambda x: (-x["exams_created"], -x["questions_authored"], x["full_name"]))
        return {"teachers": out_t, "count": len(out_t)}

    return None


# ---------------------------------------------------------------------------
# Live Attempt Resolver Helper
# ---------------------------------------------------------------------------

def _resolve_live_attempts(
    conn: sqlite3.Connection,
    actor: Any,
    params: Dict[str, Any],
    helpers: Dict[str, Any],
    only_resume_requested: bool = False,
) -> List[Dict[str, Any]]:
    _get_accessible_exams = helpers["get_accessible_exams"]
    _resolve_exam_for_actor = helpers["resolve_exam_for_actor"]
    _require_int = helpers["require_int"]
    _parse_bool = helpers["parse_bool"]

    accessible_ids = {int(e["id"]) for e in _get_accessible_exams(conn, actor)}
    if params.get("attempt_id"):
        aid = _require_int(params["attempt_id"], "attempt_id")
        row = conn.execute(
            """
            SELECT sc.*, st.full_name, st.username, e.name AS exam_name, e.duration AS exam_duration
            FROM scores sc
            LEFT JOIN students st ON st.id = sc.student_id
            LEFT JOIN exams e ON e.id = sc.exam_id
            WHERE sc.id = ? AND sc.submitted = 0
            """,
            (aid,),
        ).fetchone()
        if not row:
            raise ValueError("Live attempt not found.")
        _resolve_exam_for_actor(conn, actor, exam_id=row["exam_id"])
        return [dict(row)]

    if params.get("exam_id") or params.get("exam_name"):
        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        accessible_ids = {int(ex["id"])}

    student_q = str(params.get("student_name") or "").strip().lower()
    all_live = _parse_bool(params.get("all_live"), False)
    if not student_q and not params.get("exam_id") and not params.get("exam_name") and not all_live and not only_resume_requested:
        raise ValueError("Specify attempt_id, student_name, exam_id/exam_name, or all_live=true.")

    rows = conn.execute(
        """
        SELECT sc.*, st.full_name, st.username, e.name AS exam_name, e.duration AS exam_duration
        FROM scores sc
        LEFT JOIN students st ON st.id = sc.student_id
        LEFT JOIN exams e ON e.id = sc.exam_id
        WHERE sc.submitted = 0 AND sc.status = 'in_progress'
        ORDER BY sc.id DESC LIMIT 100
        """
    ).fetchall()
    out: List[Dict[str, Any]] = []
    for r in rows:
        d = dict(r)
        if int(d.get("exam_id") or 0) not in accessible_ids:
            continue
        if only_resume_requested and int(d.get("resume_requested") or 0) != 1:
            continue
        if student_q and student_q not in f"{d.get('full_name', '')} {d.get('username', '')}".lower():
            continue
        out.append(d)
    return out


# ---------------------------------------------------------------------------
# 16 New Confirmed Write Actions + Unified HMAC Undo (SQLite)
# ---------------------------------------------------------------------------

def execute_v2_write_action(
    conn: sqlite3.Connection,
    actor: Any,
    action_type: str,
    params: Dict[str, Any],
    undo: bool,
    undo_payload: Dict[str, Any],
    helpers: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    _table_exists = helpers["table_exists"]
    _table_columns = helpers["table_columns"]
    _write_audit = helpers["write_audit"]
    _get_accessible_exams = helpers["get_accessible_exams"]
    _resolve_exam_for_actor = helpers["resolve_exam_for_actor"]
    get_teacher_assigned_classes = helpers["get_teacher_assigned_classes"]
    _parse_bool = helpers["parse_bool"]
    _require_int = helpers["require_int"]
    secret: bytes = helpers["get_undo_hmac_secret"]()

    if action_type == "bulk_toggle_exams":
        if undo:
            verify_copilot_undo_payload(secret, actor, "bulk_toggle_exams", undo_payload)
            snaps = undo_payload.get("snapshots") if isinstance(undo_payload.get("snapshots"), list) else []
            restored = 0
            for s in snaps[:30]:
                eid = _require_int(s.get("exam_id"), "exam_id")
                prev = 1 if _parse_bool(s.get("prev_active"), False) else 0
                _resolve_exam_for_actor(conn, actor, exam_id=eid)
                conn.execute("UPDATE exams SET active = ? WHERE id = ?", (prev, eid))
                restored += 1
            _write_audit(conn, actor, f"Undid bulk exam toggle on {restored} exam(s)")
            conn.commit()
            return {"ok": True, "message": f"Restored previous active state on {restored} exam(s).", "refresh_hint": "exams"}

        target_active = 1 if _parse_bool(params.get("active"), True) else 0
        scope = str(params.get("scope") or "").strip().lower()
        cls_filter = str(params.get("class_name") or "").strip().lower()
        raw_ids = params.get("exam_ids") if isinstance(params.get("exam_ids"), list) else []
        targets: List[Dict[str, Any]] = []
        if raw_ids:
            for raw_id in raw_ids[:30]:
                ex = _resolve_exam_for_actor(conn, actor, exam_id=raw_id)
                if int(ex.get("deactivated") or 0) == 0:
                    targets.append(ex)
        else:
            for ex in _get_accessible_exams(conn, actor):
                if int(ex.get("deactivated") or 0) != 0:
                    continue
                if cls_filter and str(ex.get("class") or "").strip().lower() != cls_filter:
                    continue
                is_act = int(ex.get("active") or 0) == 1
                if scope == "all_inactive" and is_act:
                    continue
                if scope == "all_active" and not is_act:
                    continue
                if is_act == bool(target_active) and scope in ("", "all"):
                    continue
                targets.append(ex)
                if len(targets) >= 30:
                    break
        if not targets:
            return {"ok": True, "updated_count": 0, "message": "No matching exams needed to be changed.", "refresh_hint": "exams"}
        snaps = [{"exam_id": int(ex["id"]), "prev_active": bool(int(ex.get("active") or 0))} for ex in targets]
        for ex in targets:
            conn.execute("UPDATE exams SET active = ? WHERE id = ?", (target_active, int(ex["id"])))
        verb = "Activated" if target_active else "Stopped"
        _write_audit(conn, actor, f"{verb} {len(targets)} exam(s) via bulk toggle")
        conn.commit()
        return {
            "ok": True,
            "updated_count": len(targets),
            "exam_names": [str(ex.get("name") or "") for ex in targets],
            "message": f"{verb} {len(targets)} exam(s): {', '.join(str(ex.get('name') or '') for ex in targets[:4])}{'...' if len(targets) > 4 else ''}.",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "bulk_toggle_exams", {"snapshots": snaps}),
            "refresh_hint": "exams",
        }

    if action_type == "bulk_release_results":
        if actor.role == "teacher" and _table_exists(conn, "school_settings"):
            s_cols = _table_columns(conn, "school_settings")
            if "allow_teacher_release" in s_cols:
                r = conn.execute("SELECT allow_teacher_release FROM school_settings WHERE id = 1").fetchone()
                if r and int(r["allow_teacher_release"] or 0) == 0:
                    raise PermissionError("School settings do not allow teachers to toggle result release.")
        e_cols = _table_columns(conn, "exams")
        sc_cols = _table_columns(conn, "scores")
        if "results_released" not in e_cols:
            raise ValueError("Result release toggle is not available in this database version.")
        if undo:
            verify_copilot_undo_payload(secret, actor, "bulk_release_results", undo_payload)
            snaps = undo_payload.get("snapshots") if isinstance(undo_payload.get("snapshots"), list) else []
            for s in snaps[:30]:
                eid = _require_int(s.get("exam_id"), "exam_id")
                prev = 1 if _parse_bool(s.get("prev_released"), False) else 0
                _resolve_exam_for_actor(conn, actor, exam_id=eid)
                conn.execute("UPDATE exams SET results_released = ? WHERE id = ?", (prev, eid))
                if "results_released" in sc_cols:
                    conn.execute("UPDATE scores SET results_released = ? WHERE exam_id = ? AND submitted = 1", (prev, eid))
            _write_audit(conn, actor, f"Undid bulk result release on {len(snaps)} exam(s)")
            conn.commit()
            return {"ok": True, "message": f"Restored result visibility on {len(snaps)} exam(s).", "refresh_hint": "results"}

        target_rel = 1 if _parse_bool(params.get("released"), True) else 0
        scope = str(params.get("scope") or "").strip().lower()
        cls_filter = str(params.get("class_name") or "").strip().lower()
        raw_ids = params.get("exam_ids") if isinstance(params.get("exam_ids"), list) else []
        targets = []
        if raw_ids:
            for raw_id in raw_ids[:30]:
                targets.append(_resolve_exam_for_actor(conn, actor, exam_id=raw_id))
        else:
            for ex in _get_accessible_exams(conn, actor):
                if cls_filter and str(ex.get("class") or "").strip().lower() != cls_filter:
                    continue
                cur_rel = int(ex.get("results_released") if ex.get("results_released") is not None else 1) == 1
                if scope == "all_unreleased" and cur_rel:
                    continue
                if scope == "all_released" and not cur_rel:
                    continue
                if cur_rel == bool(target_rel) and scope in ("", "all"):
                    continue
                targets.append(ex)
                if len(targets) >= 30:
                    break
        if not targets:
            return {"ok": True, "updated_count": 0, "message": "No matching exams needed result visibility changes.", "refresh_hint": "results"}
        snaps = [{"exam_id": int(ex["id"]), "prev_released": bool(int(ex.get("results_released") if ex.get("results_released") is not None else 1))} for ex in targets]
        for ex in targets:
            eid = int(ex["id"])
            conn.execute("UPDATE exams SET results_released = ? WHERE id = ?", (target_rel, eid))
            if "results_released" in sc_cols:
                conn.execute("UPDATE scores SET results_released = ? WHERE exam_id = ? AND submitted = 1", (target_rel, eid))
        verb = "Released" if target_rel else "Hid"
        _write_audit(conn, actor, f"{verb} results for {len(targets)} exam(s)")
        conn.commit()
        return {
            "ok": True,
            "updated_count": len(targets),
            "message": f"{verb} results for {len(targets)} exam(s).",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "bulk_release_results", {"snapshots": snaps}),
            "refresh_hint": "results",
        }

    if action_type == "duplicate_exam":
        if undo:
            verify_copilot_undo_payload(secret, actor, "duplicate_exam", undo_payload)
            eid = _require_int(undo_payload.get("exam_id"), "exam_id")
            ex = _resolve_exam_for_actor(conn, actor, exam_id=eid)
            if actor.role == "teacher" and int(ex.get("teacher_id") or 0) != int(actor.user_id):
                raise PermissionError("Teachers can only undo exams they created themselves.")
            if int(conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ?", (eid,)).fetchone()[0] or 0) > 0:
                return {"ok": False, "message": "Cannot undo exam duplication because students already attempted it."}
            conn.execute("DELETE FROM questions WHERE exam_id = ?", (eid,))
            if _table_exists(conn, "exam_sections"):
                conn.execute("DELETE FROM exam_sections WHERE exam_id = ?", (eid,))
            conn.execute("DELETE FROM exams WHERE id = ?", (eid,))
            _write_audit(conn, actor, f"Undid duplication of exam '{ex['name']}' (#{eid})")
            conn.commit()
            return {"ok": True, "message": f"Removed cloned exam '{ex['name']}'.", "refresh_hint": "exams"}

        src = _resolve_exam_for_actor(conn, actor, exam_id=params.get("source_exam_id") or params.get("exam_id"), exam_name=params.get("source_exam_name") or params.get("exam_name"))
        src_id = int(src["id"])
        new_name = str(params.get("new_name") or f"{src['name']} (Copy)").strip()[:140]
        target_cls = str(params.get("target_class") or params.get("class_name") or src.get("class") or "").strip()[:60]
        if actor.role == "teacher":
            assigned = {c.lower() for c in get_teacher_assigned_classes(conn, actor.user_id)}
            if target_cls.lower() not in assigned:
                raise PermissionError(f"You are not assigned to create exams for '{target_cls}'.")
        q_rows = conn.execute("SELECT * FROM questions WHERE exam_id = ? ORDER BY id ASC LIMIT 250", (src_id,)).fetchall()
        owner_tid = actor.user_id if actor.role == "teacher" else src.get("teacher_id")
        try:
            cur = conn.execute(
                """
                INSERT INTO exams (name, class, duration, active, teacher_id, specialisation, subject_tag, max_warnings, calculator_type, deactivated)
                VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, 0)
                """,
                (
                    new_name,
                    target_cls,
                    int(src.get("duration") or 30),
                    owner_tid,
                    str(src.get("specialisation") or "General"),
                    str(src.get("subject_tag") or "General"),
                    int(src.get("max_warnings") or 5),
                    str(src.get("calculator_type") or "none"),
                ),
            )
            new_eid = int(cur.lastrowid)
            sec_map: Dict[int, int] = {}
            if _table_exists(conn, "exam_sections"):
                srows = conn.execute("SELECT * FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC", (src_id,)).fetchall()
                for s in srows:
                    sd = dict(s)
                    scur = conn.execute(
                        "INSERT INTO exam_sections (exam_id, section_name, questions_to_show, randomize, section_order, active) VALUES (?, ?, ?, ?, ?, ?)",
                        (new_eid, sd.get("section_name") or "Section A", int(sd.get("questions_to_show") or 0), int(sd.get("randomize", 1) or 0), int(sd.get("section_order") or 0), int(sd.get("active", 1) or 0)),
                    )
                    sec_map[int(sd["id"])] = int(scur.lastrowid)
                if not sec_map:
                    scur = conn.execute("INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)", (new_eid,))
                    sec_map[0] = int(scur.lastrowid)

            q_cols = _table_columns(conn, "questions")
            has_exp = "explanation" in q_cols
            has_img = "image_data" in q_cols
            default_sec = next(iter(sec_map.values()), None)
            for q in q_rows:
                qd = dict(q)
                mapped_sec = sec_map.get(int(qd.get("section_id") or 0), default_sec)
                cols = ["exam_id", "section_id", "question", "option1", "option2", "option3", "option4", "answer"]
                vals: List[Any] = [new_eid, mapped_sec, qd.get("question") or "", qd.get("option1") or "", qd.get("option2") or "", qd.get("option3") or "", qd.get("option4") or "", qd.get("answer") or ""]
                if has_exp:
                    cols.append("explanation")
                    vals.append(qd.get("explanation") or "")
                if has_img:
                    cols.append("image_data")
                    vals.append(qd.get("image_data") or "")
                ph = ",".join("?" for _ in cols)
                conn.execute(f"INSERT INTO questions ({', '.join(cols)}) VALUES ({ph})", vals)
            _write_audit(conn, actor, f"Duplicated exam '{src['name']}' into '{new_name}' (#{new_eid}, {len(q_rows)} Qs)")
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        return {
            "ok": True,
            "exam_id": new_eid,
            "section_id": default_sec,
            "created_exam_id": new_eid,
            "created_exam_name": new_name,
            "created_section_id": default_sec,
            "created_section_name": "Section A",
            "copied_questions": len(q_rows),
            "message": f"Duplicated '{src['name']}' as '{new_name}' ({target_cls}, {len(q_rows)} question(s), inactive).",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "duplicate_exam", {"exam_id": new_eid}),
            "refresh_hint": "exams",
        }

    if action_type == "add_exam_section":
        if undo:
            verify_copilot_undo_payload(secret, actor, "add_exam_section", undo_payload)
            eid = _require_int(undo_payload.get("exam_id"), "exam_id")
            sid = _require_int(undo_payload.get("section_id"), "section_id")
            _resolve_exam_for_actor(conn, actor, exam_id=eid)
            q_cnt = int(conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ? AND section_id = ?", (eid, sid)).fetchone()[0] or 0)
            if q_cnt > 0:
                return {"ok": False, "message": "Cannot undo section creation because it already contains questions."}
            conn.execute("DELETE FROM exam_sections WHERE id = ? AND exam_id = ?", (sid, eid))
            _write_audit(conn, actor, f"Undid adding section #{sid} on exam #{eid}")
            conn.commit()
            return {"ok": True, "message": "Removed newly added section.", "refresh_hint": "questions"}

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        sec_name = str(params.get("section_name") or "").strip()[:80]
        if not sec_name:
            raise ValueError("section_name is required.")
        q_show = max(0, min(500, int(params.get("questions_to_show") or 0)))
        rand = 1 if _parse_bool(params.get("randomize"), True) else 0
        max_ord = int(conn.execute("SELECT COALESCE(MAX(section_order), 0) FROM exam_sections WHERE exam_id = ?", (eid,)).fetchone()[0] or 0)
        cur = conn.execute(
            "INSERT INTO exam_sections (exam_id, section_name, questions_to_show, randomize, section_order, active) VALUES (?, ?, ?, ?, ?, 1)",
            (eid, sec_name, q_show, rand, max_ord + 1),
        )
        sid = int(cur.lastrowid)
        _write_audit(conn, actor, f"Added section '{sec_name}' to exam '{ex['name']}' (#{eid})")
        conn.commit()
        return {
            "ok": True,
            "exam_id": eid,
            "section_id": sid,
            "message": f"Added section '{sec_name}' to '{ex['name']}'.",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "add_exam_section", {"exam_id": eid, "section_id": sid}),
            "refresh_hint": "questions",
        }

    if action_type == "toggle_section_active":
        if undo:
            verify_copilot_undo_payload(secret, actor, "toggle_section_active", undo_payload)
            eid = _require_int(undo_payload.get("exam_id"), "exam_id")
            sid = _require_int(undo_payload.get("section_id"), "section_id")
            prev = 1 if _parse_bool(undo_payload.get("prev_active"), True) else 0
            _resolve_exam_for_actor(conn, actor, exam_id=eid)
            conn.execute("UPDATE exam_sections SET active = ? WHERE id = ? AND exam_id = ?", (prev, sid, eid))
            _write_audit(conn, actor, f"Restored section #{sid} active={prev} on exam #{eid}")
            conn.commit()
            return {"ok": True, "message": "Restored section status.", "refresh_hint": "questions"}

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        sec_row = None
        if params.get("section_id"):
            sec_row = conn.execute("SELECT * FROM exam_sections WHERE id = ? AND exam_id = ?", (_require_int(params["section_id"], "section_id"), eid)).fetchone()
        elif params.get("section_name"):
            sec_row = conn.execute("SELECT * FROM exam_sections WHERE exam_id = ? AND LOWER(section_name) = LOWER(?)", (eid, str(params["section_name"]).strip())).fetchone()
        if not sec_row:
            raise ValueError("Target section was not found in this exam.")
        sid = int(sec_row["id"])
        prev = bool(int(sec_row["active"] if "active" in sec_row.keys() else 1))
        nxt = _parse_bool(params.get("active"), not prev)
        conn.execute("UPDATE exam_sections SET active = ? WHERE id = ? AND exam_id = ?", (1 if nxt else 0, sid, eid))
        _write_audit(conn, actor, f"{'Enabled' if nxt else 'Disabled'} section '{sec_row['section_name']}' on '{ex['name']}'")
        conn.commit()
        return {
            "ok": True,
            "message": f"{'Enabled' if nxt else 'Disabled'} section '{sec_row['section_name']}' in '{ex['name']}'.",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "toggle_section_active", {"exam_id": eid, "section_id": sid, "prev_active": prev}),
            "refresh_hint": "questions",
        }

    if action_type == "delete_exam":
        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        if actor.role == "teacher" and int(ex.get("teacher_id") or 0) != int(actor.user_id):
            raise PermissionError("Teachers can only delete exams they created themselves.")
        att_cnt = int(conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ?", (eid,)).fetchone()[0] or 0) if _table_exists(conn, "scores") else 0
        if att_cnt > 0:
            raise ValueError(f"Cannot delete '{ex['name']}' because it already has {att_cnt} student attempt(s).")
        conn.execute("DELETE FROM questions WHERE exam_id = ?", (eid,))
        if _table_exists(conn, "exam_sections"):
            conn.execute("DELETE FROM exam_sections WHERE exam_id = ?", (eid,))
        conn.execute("DELETE FROM exams WHERE id = ?", (eid,))
        _write_audit(conn, actor, f"Deleted empty exam '{ex['name']}' (#{eid})")
        conn.commit()
        return {"ok": True, "message": f"Deleted '{ex['name']}'.", "refresh_hint": "exams"}

    if action_type == "extend_attempt_time":
        sc_cols = _table_columns(conn, "scores")
        has_dl = "authoritative_deadline" in sc_cols
        if undo:
            verify_copilot_undo_payload(secret, actor, "extend_attempt_time", undo_payload)
            snaps = undo_payload.get("snapshots") if isinstance(undo_payload.get("snapshots"), list) else []
            restored = 0
            for s in snaps[:50]:
                aid = _require_int(s.get("attempt_id"), "attempt_id")
                prev_rem = max(30, int(s.get("prev_remaining_time") or 60))
                row = conn.execute("SELECT exam_id, is_paused FROM scores WHERE id = ? AND submitted = 0", (aid,)).fetchone()
                if not row:
                    continue
                _resolve_exam_for_actor(conn, actor, exam_id=row["exam_id"])
                if has_dl and int(row["is_paused"] or 0) == 0:
                    dl = (datetime.now(timezone.utc) + timedelta(seconds=prev_rem)).isoformat()
                    conn.execute("UPDATE scores SET remaining_time = ?, authoritative_deadline = ? WHERE id = ?", (prev_rem, dl, aid))
                else:
                    conn.execute("UPDATE scores SET remaining_time = ? WHERE id = ?", (prev_rem, aid))
                restored += 1
            _write_audit(conn, actor, f"Undid time adjustment on {restored} live attempt(s)")
            conn.commit()
            return {"ok": True, "message": f"Restored previous timer on {restored} live attempt(s).", "refresh_hint": "support"}

        mins = _require_int(params.get("minutes"), "minutes")
        if mins == 0 or mins < -60 or mins > 120:
            raise ValueError("minutes must be a non-zero integer between -60 and 120.")
        targets = _resolve_live_attempts(conn, actor, params, helpers)
        if not targets:
            return {"ok": True, "message": "No matching live attempts found.", "refresh_hint": "support"}
        snaps = []
        for t in targets[:50]:
            aid = int(t["id"])
            cur_rem = max(0, int(t.get("remaining_time") or (int(t.get("exam_duration") or 30) * 60)))
            nxt_rem = max(30, cur_rem + mins * 60)
            snaps.append({"attempt_id": aid, "prev_remaining_time": cur_rem})
            if has_dl and int(t.get("is_paused") or 0) == 0:
                dl = (datetime.now(timezone.utc) + timedelta(seconds=nxt_rem)).isoformat()
                conn.execute("UPDATE scores SET remaining_time = ?, authoritative_deadline = ? WHERE id = ?", (nxt_rem, dl, aid))
            else:
                conn.execute("UPDATE scores SET remaining_time = ? WHERE id = ?", (nxt_rem, aid))
        verb = f"Added {mins} min" if mins > 0 else f"Subtracted {abs(mins)} min"
        _write_audit(conn, actor, f"{verb} on {len(snaps)} live attempt(s)")
        conn.commit()
        return {
            "ok": True,
            "updated_count": len(snaps),
            "message": f"{verb} for {len(snaps)} live attempt(s).",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "extend_attempt_time", {"snapshots": snaps}),
            "refresh_hint": "support",
        }

    if action_type == "reset_attempt_warnings":
        if undo:
            verify_copilot_undo_payload(secret, actor, "reset_attempt_warnings", undo_payload)
            snaps = undo_payload.get("snapshots") if isinstance(undo_payload.get("snapshots"), list) else []
            for s in snaps[:50]:
                aid = _require_int(s.get("attempt_id"), "attempt_id")
                prev_w = max(0, int(s.get("prev_warnings") or 0))
                row = conn.execute("SELECT exam_id FROM scores WHERE id = ? AND submitted = 0", (aid,)).fetchone()
                if not row:
                    continue
                _resolve_exam_for_actor(conn, actor, exam_id=row["exam_id"])
                conn.execute("UPDATE scores SET warnings_count = ? WHERE id = ?", (prev_w, aid))
            _write_audit(conn, actor, f"Undid warning reset on {len(snaps)} live attempt(s)")
            conn.commit()
            return {"ok": True, "message": f"Restored warning counts on {len(snaps)} attempt(s).", "refresh_hint": "support"}

        targets = _resolve_live_attempts(conn, actor, params, helpers)
        if not targets:
            return {"ok": True, "message": "No matching live attempts found.", "refresh_hint": "support"}
        snaps = []
        has_wra = _table_exists(conn, "warning_reset_audit")
        for t in targets[:50]:
            aid = int(t["id"])
            prev_w = int(t.get("warnings_count") or 0)
            snaps.append({"attempt_id": aid, "prev_warnings": prev_w})
            conn.execute("UPDATE scores SET warnings_count = 0 WHERE id = ?", (aid,))
            if has_wra:
                try:
                    conn.execute(
                        "INSERT INTO warning_reset_audit (attempt_id, exam_type, student_id, exam_id, reset_by, role, previous_count, new_count, reason) "
                        "VALUES (?, 'regular', ?, ?, ?, ?, ?, 0, 'Copilot confirmed reset')",
                        (aid, t.get("student_id"), t.get("exam_id"), actor.username, actor.role, prev_w),
                    )
                except Exception:
                    pass
        _write_audit(conn, actor, f"Reset warnings to 0 on {len(snaps)} live attempt(s)")
        conn.commit()
        return {
            "ok": True,
            "updated_count": len(snaps),
            "message": f"Reset warnings to 0 on {len(snaps)} live attempt(s).",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "reset_attempt_warnings", {"snapshots": snaps}),
            "refresh_hint": "support",
        }

    if action_type == "approve_resume_request":
        sc_cols = _table_columns(conn, "scores")
        has_dl = "authoritative_deadline" in sc_cols
        if undo:
            verify_copilot_undo_payload(secret, actor, "approve_resume_request", undo_payload)
            snaps = undo_payload.get("snapshots") if isinstance(undo_payload.get("snapshots"), list) else []
            for s in snaps[:50]:
                aid = _require_int(s.get("attempt_id"), "attempt_id")
                row = conn.execute("SELECT exam_id FROM scores WHERE id = ? AND submitted = 0", (aid,)).fetchone()
                if not row:
                    continue
                _resolve_exam_for_actor(conn, actor, exam_id=row["exam_id"])
                conn.execute("UPDATE scores SET is_paused = 1, resume_requested = 1 WHERE id = ?", (aid,))
            _write_audit(conn, actor, f"Undid resume approval on {len(snaps)} live attempt(s)")
            conn.commit()
            return {"ok": True, "message": f"Re-paused {len(snaps)} attempt(s).", "refresh_hint": "support"}

        targets = _resolve_live_attempts(conn, actor, params, helpers, only_resume_requested=not bool(params.get("attempt_id") or params.get("student_name")))
        if not targets:
            return {"ok": True, "message": "No live attempts awaiting resume approval were found.", "refresh_hint": "support"}
        snaps = []
        for t in targets[:50]:
            aid = int(t["id"])
            rem = max(60, int(t.get("remaining_time") or 60))
            snaps.append({"attempt_id": aid})
            if has_dl:
                dl = (datetime.now(timezone.utc) + timedelta(seconds=rem)).isoformat()
                conn.execute("UPDATE scores SET is_paused = 0, resume_requested = 0, remaining_time = ?, authoritative_deadline = ? WHERE id = ?", (rem, dl, aid))
            else:
                conn.execute("UPDATE scores SET is_paused = 0, resume_requested = 0, remaining_time = ? WHERE id = ?", (rem, aid))
        _write_audit(conn, actor, f"Approved resume request on {len(snaps)} live attempt(s)")
        conn.commit()
        return {
            "ok": True,
            "updated_count": len(snaps),
            "message": f"Approved unlock and resumed {len(snaps)} live attempt(s).",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "approve_resume_request", {"snapshots": snaps}),
            "refresh_hint": "support",
        }

    if action_type == "force_submit_attempt":
        targets = _resolve_live_attempts(conn, actor, params, helpers)
        if not targets:
            return {"ok": True, "message": "No matching live attempts found to force-submit.", "refresh_hint": "support"}
        for t in targets[:50]:
            aid = int(t["id"])
            conn.execute(
                "UPDATE scores SET force_submit = 1, submitted = 1, status = 'completed', is_paused = 0, end_time = CURRENT_TIMESTAMP WHERE id = ?",
                (aid,),
            )
        _write_audit(conn, actor, f"Force-submitted {len(targets)} live attempt(s)")
        conn.commit()
        return {"ok": True, "updated_count": len(targets), "message": f"Force-submitted {len(targets)} live attempt(s).", "refresh_hint": "support"}

    if action_type == "delete_class":
        if not _table_exists(conn, "classes"):
            raise ValueError("Classes table is not available.")
        if undo:
            verify_copilot_undo_payload(secret, actor, "delete_class", undo_payload)
            cname = str(undo_payload.get("class_name") or "").strip()[:50]
            if not cname:
                raise ValueError("class_name is required to undo.")
            conn.execute("INSERT OR IGNORE INTO classes (name) VALUES (?)", (cname,))
            _write_audit(conn, actor, f"Restored deleted class '{cname}'")
            conn.commit()
            return {"ok": True, "message": f"Restored class '{cname}'.", "refresh_hint": "settings"}

        cname = str(params.get("class_name") or "").strip()[:50]
        if not cname:
            raise ValueError("class_name is required.")
        enrolled = int(conn.execute("SELECT COUNT(*) FROM students WHERE LOWER(class) = LOWER(?)", (cname,)).fetchone()[0] or 0) if _table_exists(conn, "students") else 0
        if enrolled > 0:
            raise ValueError(f"Cannot delete class '{cname}' because {enrolled} student(s) are currently enrolled in it.")
        cur = conn.execute("DELETE FROM classes WHERE LOWER(name) = LOWER(?)", (cname,))
        if cur.rowcount == 0:
            raise ValueError(f"Class '{cname}' was not found.")
        _write_audit(conn, actor, f"Deleted empty class '{cname}'")
        conn.commit()
        return {
            "ok": True,
            "message": f"Deleted empty class '{cname}'.",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "delete_class", {"class_name": cname}),
            "refresh_hint": "settings",
        }

    if action_type == "update_student":
        if undo:
            verify_copilot_undo_payload(secret, actor, "update_student", undo_payload)
            sid = _require_int(undo_payload.get("student_id"), "student_id")
            conn.execute(
                "UPDATE students SET full_name = ?, class = ?, specialisation = ? WHERE id = ?",
                (str(undo_payload.get("prev_full_name") or ""), str(undo_payload.get("prev_class") or ""), str(undo_payload.get("prev_specialisation") or "General"), sid),
            )
            _write_audit(conn, actor, f"Restored student #{sid} profile fields")
            conn.commit()
            return {"ok": True, "message": "Restored student profile details.", "refresh_hint": "students"}

        row = None
        if params.get("student_id"):
            row = conn.execute("SELECT * FROM students WHERE id = ?", (_require_int(params["student_id"], "student_id"),)).fetchone()
        elif params.get("student_name"):
            q = f"%{str(params['student_name']).strip()}%"
            row = conn.execute("SELECT * FROM students WHERE full_name LIKE ? OR username LIKE ? LIMIT 1", (q, q)).fetchone()
        if not row:
            raise ValueError("Student was not found.")
        d = dict(row)
        sid = int(d["id"])
        next_name = str(params.get("full_name") or d.get("full_name") or "").strip()[:120]
        next_cls = str(params.get("class_name") or params.get("class") or d.get("class") or "").strip()[:60]
        next_spec = str(params.get("specialisation") or d.get("specialisation") or "General").strip()[:60]
        reset_pw = _parse_bool(params.get("reset_password"), False)
        temp_pw = ""
        if reset_pw:
            temp_pw = f"CT-{secrets.token_hex(3).upper()}"
            conn.execute(
                "UPDATE students SET full_name = ?, class = ?, specialisation = ?, password = ? WHERE id = ?",
                (next_name, next_cls, next_spec, generate_password_hash(temp_pw), sid),
            )
        else:
            conn.execute(
                "UPDATE students SET full_name = ?, class = ?, specialisation = ? WHERE id = ?",
                (next_name, next_cls, next_spec, sid),
            )
        _write_audit(conn, actor, f"Updated student '{next_name}' (#{sid}){' + password reset' if reset_pw else ''}")
        conn.commit()
        msg = f"Updated student {next_name} ({next_cls})." + (f" Temporary password: {temp_pw}" if temp_pw else "")
        out: Dict[str, Any] = {
            "ok": True,
            "student_id": sid,
            "message": msg,
            "undo_payload": sign_copilot_undo_payload(
                secret,
                actor,
                "update_student",
                {"student_id": sid, "prev_full_name": str(d.get("full_name") or ""), "prev_class": str(d.get("class") or ""), "prev_specialisation": str(d.get("specialisation") or "General")},
            ),
            "refresh_hint": "students",
        }
        if temp_pw:
            out["temp_password"] = temp_pw
        return out

    if action_type == "update_teacher":
        t_cols = _table_columns(conn, "teachers")
        if undo:
            verify_copilot_undo_payload(secret, actor, "update_teacher", undo_payload)
            tid = _require_int(undo_payload.get("teacher_id"), "teacher_id")
            prev_cls = list(undo_payload.get("prev_classes") or [])
            cls_csv = ",".join(prev_cls)
            sets = ["full_name = ?", "class = ?", "class_teacher_of = ?"]
            vals: List[Any] = [str(undo_payload.get("prev_full_name") or ""), prev_cls[0] if prev_cls else "", str(undo_payload.get("prev_form_class") or "")]
            if "teaching_classes" in t_cols:
                sets.append("teaching_classes = ?")
                vals.append(cls_csv)
            if "classes" in t_cols:
                sets.append("classes = ?")
                vals.append(cls_csv)
            vals.append(tid)
            conn.execute(f"UPDATE teachers SET {', '.join(sets)} WHERE id = ?", vals)
            if _table_exists(conn, "teacher_class_assignments"):
                conn.execute("DELETE FROM teacher_class_assignments WHERE teacher_id = ?", (tid,))
                for c in prev_cls:
                    conn.execute("INSERT INTO teacher_class_assignments (teacher_id, class_name) VALUES (?, ?)", (tid, c))
            _write_audit(conn, actor, f"Restored teacher #{tid} profile fields")
            conn.commit()
            return {"ok": True, "message": "Restored teacher profile details.", "refresh_hint": "teachers"}

        row = None
        if params.get("teacher_id"):
            row = conn.execute("SELECT * FROM teachers WHERE id = ?", (_require_int(params["teacher_id"], "teacher_id"),)).fetchone()
        elif params.get("teacher_name"):
            q = f"%{str(params['teacher_name']).strip()}%"
            row = conn.execute("SELECT * FROM teachers WHERE full_name LIKE ? OR username LIKE ? LIMIT 1", (q, q)).fetchone()
        if not row:
            raise ValueError("Teacher was not found.")
        d = dict(row)
        tid = int(d["id"])
        prev_classes = get_teacher_assigned_classes(conn, tid)
        next_name = str(params.get("full_name") or d.get("full_name") or d.get("username") or "").strip()[:120]
        next_form = str(params["class_teacher_of"]).strip()[:60] if params.get("class_teacher_of") is not None else str(d.get("class_teacher_of") or "")
        raw_tc = params.get("teaching_classes")
        if isinstance(raw_tc, list):
            next_classes = [str(c).strip()[:50] for c in raw_tc if str(c).strip()]
        elif isinstance(raw_tc, str) and raw_tc.strip():
            next_classes = [c.strip()[:50] for c in raw_tc.split(",") if c.strip()]
        else:
            next_classes = prev_classes
        cls_csv = ",".join(next_classes)
        reset_pw = _parse_bool(params.get("reset_password"), False)
        temp_pw = f"CT-{secrets.token_hex(3).upper()}" if reset_pw else ""

        sets = ["full_name = ?", "class = ?", "class_teacher_of = ?"]
        vals = [next_name, next_classes[0] if next_classes else "", next_form]
        if "teaching_classes" in t_cols:
            sets.append("teaching_classes = ?")
            vals.append(cls_csv)
        if "classes" in t_cols:
            sets.append("classes = ?")
            vals.append(cls_csv)
        if reset_pw:
            sets.append("password = ?")
            vals.append(generate_password_hash(temp_pw))
        vals.append(tid)
        conn.execute(f"UPDATE teachers SET {', '.join(sets)} WHERE id = ?", vals)
        if raw_tc is not None and _table_exists(conn, "teacher_class_assignments"):
            conn.execute("DELETE FROM teacher_class_assignments WHERE teacher_id = ?", (tid,))
            for c in next_classes:
                conn.execute("INSERT INTO teacher_class_assignments (teacher_id, class_name) VALUES (?, ?)", (tid, c))
        _write_audit(conn, actor, f"Updated teacher '{next_name}' (#{tid}){' + password reset' if reset_pw else ''}")
        conn.commit()
        msg = f"Updated teacher {next_name}." + (f" Temporary password: {temp_pw}" if temp_pw else "")
        out = {
            "ok": True,
            "teacher_id": tid,
            "message": msg,
            "undo_payload": sign_copilot_undo_payload(
                secret,
                actor,
                "update_teacher",
                {"teacher_id": tid, "prev_full_name": str(d.get("full_name") or ""), "prev_classes": prev_classes, "prev_form_class": str(d.get("class_teacher_of") or "")},
            ),
            "refresh_hint": "teachers",
        }
        if temp_pw:
            out["temp_password"] = temp_pw
        return out

    if action_type == "promote_students":
        if undo:
            verify_copilot_undo_payload(secret, actor, "promote_students", undo_payload)
            from_cls = str(undo_payload.get("from_class") or "").strip()
            sids = [int(x) for x in (undo_payload.get("student_ids") or []) if not isinstance(x, bool) and int(x) > 0]
            if sids and from_cls:
                ph = ",".join("?" for _ in sids)
                conn.execute(f"UPDATE students SET class = ? WHERE id IN ({ph})", [from_cls] + sids)
            _write_audit(conn, actor, f"Undid promoting {len(sids)} student(s) back to '{from_cls}'")
            conn.commit()
            return {"ok": True, "message": f"Restored {len(sids)} student(s) back to '{from_cls}'.", "refresh_hint": "students"}

        from_cls = str(params.get("from_class") or "").strip()[:60]
        to_cls = str(params.get("to_class") or "").strip()[:60]
        if not from_cls or not to_cls:
            raise ValueError("from_class and to_class are required.")
        if from_cls.lower() == to_cls.lower():
            raise ValueError("from_class and to_class must be different classes.")
        raw_sids = params.get("student_ids") if isinstance(params.get("student_ids"), list) else []
        if raw_sids:
            sids = [_require_int(x, "student_id") for x in raw_sids[:200]]
            ph = ",".join("?" for _ in sids)
            rows = conn.execute(
                f"SELECT id, specialisation FROM students WHERE id IN ({ph}) AND LOWER(class) = LOWER(?) AND (status IS NULL OR status = 'approved')",
                sids + [from_cls],
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT id, specialisation FROM students WHERE LOWER(class) = LOWER(?) AND (status IS NULL OR status = 'approved') LIMIT 200",
                (from_cls,),
            ).fetchall()
        moved_ids = [int(r["id"]) for r in rows]
        if not moved_ids:
            return {"ok": True, "promoted_count": 0, "message": f"No approved students found in '{from_cls}'.", "refresh_hint": "students"}
        ph = ",".join("?" for _ in moved_ids)
        conn.execute(f"UPDATE students SET class = ? WHERE id IN ({ph})", [to_cls] + moved_ids)
        if _table_exists(conn, "student_promotions"):
            for r in rows:
                try:
                    conn.execute(
                        "INSERT INTO student_promotions (student_id, from_class, to_class, promoted_by, role, promotion_type, specialisation) VALUES (?, ?, ?, ?, ?, 'copilot', ?)",
                        (int(r["id"]), from_cls, to_cls, actor.username, actor.role, str(r["specialisation"] or "General")),
                    )
                except Exception:
                    pass
        _write_audit(conn, actor, f"Promoted {len(moved_ids)} student(s) from '{from_cls}' to '{to_cls}'")
        conn.commit()
        return {
            "ok": True,
            "promoted_count": len(moved_ids),
            "message": f"Promoted {len(moved_ids)} student(s) from '{from_cls}' to '{to_cls}'.",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "promote_students", {"from_class": from_cls, "to_class": to_cls, "student_ids": moved_ids}),
            "refresh_hint": "students",
        }

    if action_type == "update_school_settings":
        if not _table_exists(conn, "school_settings"):
            raise ValueError("School settings table is not initialized.")
        s_cols = _table_columns(conn, "school_settings")
        row = conn.execute("SELECT * FROM school_settings WHERE id = 1").fetchone()
        cur = dict(row) if row else {}

        def _norm_vis(raw: Any, fallback: str) -> str:
            v = str(raw or fallback).strip().lower()
            if v in ("manual", "hidden", "withheld"):
                return "withheld"
            return "immediate" if v == "immediate" else fallback

        if undo:
            verify_copilot_undo_payload(secret, actor, "update_school_settings", undo_payload)
            updates = []
            vals = []
            for col in ("school_name", "current_term", "academic_session", "default_result_visibility", "allow_teacher_release", "allow_student_review", "max_warnings"):
                if col in s_cols and col in undo_payload:
                    updates.append(f"{col} = ?")
                    vals.append(undo_payload[col])
            if updates:
                conn.execute(f"UPDATE school_settings SET {', '.join(updates)} WHERE id = 1", vals)
            _write_audit(conn, actor, "Restored previous school settings")
            conn.commit()
            return {"ok": True, "message": "Restored previous school settings.", "refresh_hint": "settings"}

        prev_snap: Dict[str, Any] = {}
        updates = []
        vals = []
        field_specs = {
            "school_name": lambda v: str(v).strip()[:120],
            "current_term": lambda v: str(v).strip()[:60],
            "academic_session": lambda v: str(v).strip()[:40],
            "default_result_visibility": lambda v: _norm_vis(v, str(cur.get("default_result_visibility") or "immediate")),
            "allow_teacher_release": lambda v: 1 if _parse_bool(v, True) else 0,
            "allow_student_review": lambda v: 1 if _parse_bool(v, True) else 0,
            "max_warnings": lambda v: max(1, min(20, _require_int(v, "max_warnings"))),
        }
        changed_labels: List[str] = []
        for col, fn in field_specs.items():
            if col in params and params[col] is not None and col in s_cols:
                prev_snap[col] = cur.get(col)
                nxt_val = fn(params[col])
                updates.append(f"{col} = ?")
                vals.append(nxt_val)
                changed_labels.append(f"{col}={nxt_val}")
        if not updates:
            raise ValueError("Provide at least one school setting field to update.")
        conn.execute(f"UPDATE school_settings SET {', '.join(updates)} WHERE id = 1", vals)
        _write_audit(conn, actor, f"Updated school settings ({', '.join(changed_labels[:4])})")
        conn.commit()
        return {
            "ok": True,
            "message": f"Updated school settings ({', '.join(changed_labels[:4])}).",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "update_school_settings", prev_snap),
            "refresh_hint": "settings",
        }

    if action_type == "clear_warning_logs":
        if not _table_exists(conn, "warning_logs"):
            return {"ok": True, "deleted_count": 0, "message": "No warning logs exist.", "refresh_hint": "logs"}
        if params.get("exam_id") or params.get("exam_name"):
            ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
            cur = conn.execute("DELETE FROM warning_logs WHERE exam_id = ?", (int(ex["id"]),))
            cnt = int(cur.rowcount or 0)
            _write_audit(conn, actor, f"Cleared {cnt} warning log(s) for '{ex['name']}'")
            conn.commit()
            return {"ok": True, "deleted_count": cnt, "message": f"Cleared {cnt} warning log(s) for '{ex['name']}'.", "refresh_hint": "logs"}
        if _parse_bool(params.get("all"), False):
            cur = conn.execute("DELETE FROM warning_logs")
            cnt = int(cur.rowcount or 0)
            _write_audit(conn, actor, f"Cleared all {cnt} warning log(s)")
            conn.commit()
            return {"ok": True, "deleted_count": cnt, "message": f"Cleared {cnt} warning log(s).", "refresh_hint": "logs"}
        raise ValueError("Specify exam_id/exam_name or all=true to clear warning logs.")

    return None


# ---------------------------------------------------------------------------
# Pre-Confirmation Staged Action Validator (Used by Harness v2 `stage_action`)
# ---------------------------------------------------------------------------

def validate_staged_action_params(
    conn: sqlite3.Connection,
    actor: Any,
    action_type: str,
    params: Dict[str, Any],
    helpers: Dict[str, Any],
) -> Tuple[Dict[str, Any], List[str]]:
    """
    Validate RBAC + resolve target references before staging a confirmation card.
    Raises PermissionError on unauthorized role/scope or ValueError on invalid params.
    Returns (enriched_params, suggested_details).
    """
    meta = WRITE_ACTION_SCHEMAS.get(action_type)
    if not meta:
        raise ValueError(f"Unsupported action: {action_type}")
    if actor.role not in meta["roles"]:
        raise PermissionError(f"'{action_type}' requires School Administrator access.")

    p = dict(params or {})
    details: List[str] = []
    _resolve_exam_for_actor = helpers["resolve_exam_for_actor"]
    _get_accessible_exams = helpers["get_accessible_exams"]
    _parse_bool = helpers["parse_bool"]
    safe_relative_href = helpers["safe_relative_href"]

    if action_type == "navigate":
        href = safe_relative_href(p.get("href"))
        if not href:
            raise ValueError("Invalid navigation target.")
        if actor.role == "teacher" and href.lower().startswith("/admin"):
            raise PermissionError("Administrator pages require School Administrator access.")
        p["href"] = href
        details.append(f"Open {href}")
        return p, details

    if action_type in ("toggle_exam_active", "toggle_result_release", "update_exam_settings", "add_exam_section", "toggle_section_active", "delete_exam", "deactivate_exam", "reactivate_exam"):
        if p.get("exam_id") or p.get("exam_name"):
            ex = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"))
            p["exam_id"] = int(ex["id"])
            p["exam_name"] = str(ex["name"])
            details.append(f"Exam: {ex['name']} ({ex.get('class') or ''})")

    if action_type == "bulk_toggle_exams":
        target_active = _parse_bool(p.get("active"), True)
        p["active"] = target_active
        raw_ids = p.get("exam_ids") if isinstance(p.get("exam_ids"), list) else []
        scope = str(p.get("scope") or "").strip().lower()
        cls_filter = str(p.get("class_name") or "").strip().lower()
        matched = []
        if raw_ids:
            for rid in raw_ids[:30]:
                ex = _resolve_exam_for_actor(conn, actor, exam_id=rid)
                if int(ex.get("deactivated") or 0) == 0:
                    matched.append(ex)
        else:
            for ex in _get_accessible_exams(conn, actor):
                if int(ex.get("deactivated") or 0) != 0:
                    continue
                if cls_filter and str(ex.get("class") or "").strip().lower() != cls_filter:
                    continue
                is_act = int(ex.get("active") or 0) == 1
                if scope == "all_inactive" and is_act:
                    continue
                if scope == "all_active" and not is_act:
                    continue
                if is_act == target_active and scope in ("", "all"):
                    continue
                matched.append(ex)
                if len(matched) >= 30:
                    break
        if matched:
            p["exam_ids"] = [int(x["id"]) for x in matched]
            details.append(f"{'Activate' if target_active else 'Stop'} {len(matched)} exam(s)")
            for ex in matched[:4]:
                details.append(f"{ex['name']} ({ex.get('class') or ''})")
            if len(matched) > 4:
                details.append(f"...and {len(matched) - 4} more")

    if action_type == "duplicate_exam":
        src = _resolve_exam_for_actor(conn, actor, exam_id=p.get("source_exam_id") or p.get("exam_id"), exam_name=p.get("source_exam_name") or p.get("exam_name"))
        p["source_exam_id"] = int(src["id"])
        p["source_exam_name"] = str(src["name"])
        details.append(f"Source: {src['name']}")
        if p.get("new_name"):
            details.append(f"New copy: {p['new_name']}")

    return p, details
