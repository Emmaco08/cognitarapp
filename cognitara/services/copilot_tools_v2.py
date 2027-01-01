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


class MissingActionFieldsError(ValueError):
    """Raised by validate_staged_action_params when required write fields are missing; carries a Quick-Form input_card."""

    def __init__(self, message: str, input_card: Dict[str, Any], missing_fields: Optional[List[str]] = None):
        super().__init__(message)
        self.input_card = input_card
        self.missing_fields = list(missing_fields or [])


def _extract_memory_duration_default(memories: Optional[List[Dict[str, Any]]]) -> int:
    for m in memories or []:
        txt = str((m or {}).get("content") or "")
        mt = re.search(r"\b(\d{2,3})\s*(?:min|mins|minute|minutes)\b", txt, re.IGNORECASE)
        if mt:
            val = int(mt.group(1))
            if 5 <= val <= 360:
                return val
    return 45


def _load_actor_class_options(conn: sqlite3.Connection, actor: Any, helpers: Dict[str, Any]) -> List[str]:
    if actor.role == "teacher":
        get_cls = helpers.get("get_teacher_assigned_classes")
        if callable(get_cls):
            return list(get_cls(conn, int(actor.user_id)) or [])[:30]
        return []
    _table_exists = helpers.get("table_exists")
    if callable(_table_exists) and _table_exists(conn, "classes"):
        rows = conn.execute("SELECT name FROM classes ORDER BY name ASC LIMIT 40").fetchall()
        return [str(r["name"]).strip() for r in rows if str(r["name"] or "").strip()]
    return []


def build_input_card_for_action(
    conn: sqlite3.Connection,
    actor: Any,
    action_type: str,
    partial_params: Optional[Dict[str, Any]] = None,
    *,
    helpers: Optional[Dict[str, Any]] = None,
    working_state: Optional[Dict[str, Any]] = None,
    memories: Optional[List[Dict[str, Any]]] = None,
) -> Optional[Dict[str, Any]]:
    """Build a structured Quick-Form input_card when a staged write action is missing required parameters."""
    p = dict(partial_params or {})
    ws = working_state if isinstance(working_state, dict) else {}
    h = helpers or {}
    classes = _load_actor_class_options(conn, actor, h)
    default_dur = _extract_memory_duration_default(memories)

    if action_type == "create_exam":
        class_field: Dict[str, Any] = {
            "name": "class_name",
            "label": "Class",
            "type": "select" if classes else "text",
            "required": True,
            "value": str(p.get("class_name") or p.get("class") or (classes[0] if len(classes) == 1 else "")).strip(),
            "placeholder": "e.g. Grade 11",
        }
        if classes:
            class_field["options"] = classes
        return {
            "action_type": "create_exam",
            "title": "Create New Exam",
            "subtitle": "Fill in the missing details below to create the exam immediately.",
            "submit_label": "Create Exam",
            "fields": [
                {
                    "name": "name",
                    "label": "Exam Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. Grade 11 Chemistry Midterm",
                    "value": str(p.get("name") or "").strip(),
                },
                class_field,
                {
                    "name": "duration",
                    "label": "Duration (minutes)",
                    "type": "number",
                    "required": False,
                    "min": 5,
                    "max": 360,
                    "value": int(p.get("duration") or default_dur),
                },
                {
                    "name": "subject_tag",
                    "label": "Subject",
                    "type": "text",
                    "required": False,
                    "placeholder": "e.g. Chemistry",
                    "value": str(p.get("subject_tag") or "").strip(),
                },
            ],
        }

    if action_type == "rename_exam_section":
        exam_name_val = str(p.get("exam_name") or ws.get("active_exam_name") or "").strip()
        exam_id_val = p.get("exam_id") or ws.get("active_exam_id")
        sec_options: List[str] = []
        if exam_id_val:
            try:
                rows = conn.execute(
                    "SELECT section_name FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC",
                    (int(exam_id_val),),
                ).fetchall()
                sec_options = [str(r["section_name"]).strip() for r in rows if str(r["section_name"] or "").strip()]
            except Exception:
                sec_options = []
        sec_field: Dict[str, Any] = {
            "name": "section_name",
            "label": "Section to Rename",
            "type": "select" if sec_options else "text",
            "required": True,
            "placeholder": "e.g. Section A",
            "value": str(p.get("section_name") or ws.get("active_section_name") or (sec_options[0] if sec_options else "")).strip(),
        }
        if sec_options:
            sec_field["options"] = sec_options
        return {
            "action_type": "rename_exam_section",
            "title": "Rename Exam Section",
            "subtitle": "Specify the section and its new name.",
            "submit_label": "Rename Section",
            "preset_params": {"exam_id": exam_id_val} if exam_id_val else {},
            "fields": [
                {
                    "name": "exam_name",
                    "label": "Exam Name",
                    "type": "text",
                    "required": not bool(exam_id_val),
                    "placeholder": "e.g. Cognitara",
                    "value": exam_name_val,
                },
                sec_field,
                {
                    "name": "new_name",
                    "label": "New Section Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. Math Blitz",
                    "value": str(p.get("new_name") or "").strip(),
                },
            ],
        }

    if action_type == "add_exam_section":
        exam_name_val = str(p.get("exam_name") or ws.get("active_exam_name") or "").strip()
        exam_id_val = p.get("exam_id") or ws.get("active_exam_id")
        return {
            "action_type": "add_exam_section",
            "title": "Add Exam Section",
            "subtitle": "Choose the exam and name for the new section.",
            "submit_label": "Add Section",
            "preset_params": {"exam_id": exam_id_val} if exam_id_val else {},
            "fields": [
                {
                    "name": "exam_name",
                    "label": "Exam Name",
                    "type": "text",
                    "required": not bool(exam_id_val),
                    "placeholder": "e.g. Cognitara",
                    "value": exam_name_val,
                },
                {
                    "name": "section_name",
                    "label": "New Section Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. Section B",
                    "value": str(p.get("section_name") or "").strip(),
                },
            ],
        }

    if action_type == "duplicate_exam":
        return {
            "action_type": "duplicate_exam",
            "title": "Duplicate Exam",
            "subtitle": "Choose the source exam and the name for the new copy.",
            "submit_label": "Duplicate Exam",
            "fields": [
                {
                    "name": "source_exam_name",
                    "label": "Source Exam",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. Chemistry Midterm",
                    "value": str(p.get("source_exam_name") or p.get("exam_name") or ws.get("active_exam_name") or "").strip(),
                },
                {
                    "name": "new_name",
                    "label": "New Copy Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. Chemistry Midterm (Makeup)",
                    "value": str(p.get("new_name") or "").strip(),
                },
            ],
        }

    if action_type == "create_student" and actor.role == "admin":
        class_field_s: Dict[str, Any] = {
            "name": "class_name",
            "label": "Class",
            "type": "select" if classes else "text",
            "required": True,
            "placeholder": "e.g. Grade 11",
            "value": str(p.get("class_name") or p.get("class") or "").strip(),
        }
        if classes:
            class_field_s["options"] = classes
        return {
            "action_type": "create_student",
            "title": "Add Student",
            "subtitle": "Enter the student's details to create their account.",
            "submit_label": "Add Student",
            "fields": [
                {
                    "name": "full_name",
                    "label": "Full Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. Ada Okafor",
                    "value": str(p.get("full_name") or "").strip(),
                },
                {
                    "name": "username",
                    "label": "Username",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. ada_okafor",
                    "value": str(p.get("username") or "").strip(),
                },
                class_field_s,
            ],
        }

    if action_type == "create_teacher" and actor.role == "admin":
        cls_prefill = p.get("teaching_classes") or p.get("classes") or p.get("assigned_classes") or ""
        if isinstance(cls_prefill, list):
            cls_prefill = ", ".join(str(x).strip() for x in cls_prefill if str(x).strip())
        return {
            "action_type": "create_teacher",
            "title": "Add Teacher",
            "subtitle": "Enter the teacher's name, login username, and classes.",
            "submit_label": "Add Teacher",
            "fields": [
                {
                    "name": "full_name",
                    "label": "Full Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. Mr Chinedu Obi",
                    "value": str(p.get("full_name") or "").strip(),
                },
                {
                    "name": "username",
                    "label": "Username",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. chinedu_obi",
                    "value": str(p.get("username") or "").strip(),
                },
                {
                    "name": "teaching_classes",
                    "label": "Teaching Classes (optional)",
                    "type": "text",
                    "required": False,
                    "placeholder": "e.g. Grade 10, Grade 11",
                    "value": str(cls_prefill).strip(),
                },
                {
                    "name": "subjects",
                    "label": "Subjects (optional)",
                    "type": "text",
                    "required": False,
                    "placeholder": "e.g. Physics, Mathematics",
                    "value": str(p.get("subjects") or "").strip(),
                },
            ],
        }

    if actor.role == "admin":
        from cognitara.services.copilot_admin_v219 import build_admin_v219_input_card

        adm_card = build_admin_v219_input_card(conn, actor, action_type, p, helpers=h)
        if adm_card is not None:
            return adm_card

    return None


def build_post_confirm_followups(action_type: str, result: Optional[Dict[str, Any]] = None) -> List[Dict[str, str]]:
    """Return strictly 0-2 contextual post-confirmation follow-up chips tailored to what just executed."""
    res = result if isinstance(result, dict) else {}
    ename = str(res.get("created_exam_name") or res.get("exam_name") or "").strip()
    ce_name = str(res.get("ce_exam_name") or "").strip()
    sname = str(res.get("updated_section_name") or res.get("created_section_name") or res.get("section_name") or "").strip()

    if action_type == "execute_plan":
        if res.get("ce_exam_id") or ce_name:
            target_ce = ce_name or ename or "this Common Entrance exam"
            return [
                {"label": f"Generate questions for {target_ce}"[:80], "prompt": f"Generate 10 Common Entrance questions for {target_ce}"},
                {"label": "Review Common Entrance exams", "prompt": "List all Common Entrance exams"},
            ]
        if res.get("exam_id") or ename:
            target = ename or "this exam"
            return [
                {"label": f"Add questions to {target}"[:80], "prompt": f"Generate 5 original questions for {target}"},
                {"label": f"Run readiness audit on {target}"[:80], "prompt": f"Run a pre-exam readiness audit on {target}"},
            ]
        return [
            {"label": "School operations audit", "prompt": "Run a full school operations and readiness audit"},
            {"label": "Give me my daily briefing", "prompt": "Give me my daily briefing"},
        ]

    if action_type in ("create_exam", "duplicate_exam"):
        target = ename or "this exam"
        return [
            {"label": f"Add questions to {target}"[:80], "prompt": f"Generate 5 original questions for {target}"},
            {"label": f"Run readiness audit on {target}"[:80], "prompt": f"Run a pre-exam readiness audit on {target}"},
        ]

    if action_type == "insert_questions_to_exam":
        target = ename or "this exam"
        has_exp = bool(res.get("has_explanations"))
        if not has_exp:
            return [
                {"label": "Add explanations to these", "prompt": f"Add concise explanations to all questions in {target}"},
                {"label": f"Audit readiness for {target}"[:80], "prompt": f"Audit exam readiness for {target}"},
            ]
        return [
            {"label": f"Audit readiness for {target}"[:80], "prompt": f"Audit exam readiness for {target}"},
            {"label": "Create printable exam paper", "prompt": f"Export a printable exam paper and marking scheme for {target}"},
        ]

    if action_type in ("rename_exam_section", "add_exam_section", "update_exam_section"):
        sec = sname or "this section"
        target = ename or "this exam"
        return [
            {"label": f"Review questions in {sec}"[:80], "prompt": f"Show the questions in {sec} of {target}"},
            {"label": f"Audit readiness for {target}"[:80], "prompt": f"Audit exam readiness for {target}"},
        ]

    if action_type == "bulk_edit_exam_questions":
        target = ename or "this exam"
        return [
            {"label": f"Audit readiness for {target}"[:80], "prompt": f"Audit exam readiness for {target}"},
            {"label": "Create printable exam paper", "prompt": f"Export a printable exam paper for {target}"},
        ]

    if action_type in ("toggle_exam_active", "bulk_toggle_exams", "bulk_deactivate_or_reactivate_exams"):
        return [
            {"label": "Check live exam sessions", "prompt": "Show live in-progress exam attempts"},
            {"label": "Give me my daily briefing", "prompt": "Give me my daily briefing"},
        ]

    if action_type in (
        "create_ce_exam",
        "update_ce_exam",
        "toggle_ce_exam_active",
        "add_ce_section",
        "rename_ce_section",
        "update_ce_section",
        "insert_ce_questions",
        "bulk_edit_ce_questions",
    ):
        target_ce = ce_name or ename or "this Common Entrance exam"
        return [
            {"label": f"Generate questions for {target_ce}"[:80], "prompt": f"Generate 10 Common Entrance questions for {target_ce}"},
            {"label": "Simulate admissions cutoffs", "prompt": f"Simulate Common Entrance admissions cutoffs for {target_ce}"},
        ]

    if action_type in ("register_ce_candidate", "approve_ce_candidates", "reject_ce_candidates", "control_ce_live_attempts"):
        return [
            {"label": "Export Entrance Merit List", "prompt": "Export a printable Common Entrance Merit List"},
            {"label": "Review Common Entrance exams", "prompt": "List all Common Entrance exams"},
        ]

    return []


# ---------------------------------------------------------------------------
# Extended Read Tools (SQLite)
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
    _require_int = helpers["require_int"]

    from cognitara.services.copilot_admin_v219 import ADMIN_V219_READ_TOOLS, run_admin_v219_read_tool

    if tool_name in ADMIN_V219_READ_TOOLS:
        return run_admin_v219_read_tool(conn, actor, tool_name, params, helpers)

    if tool_name in ("get_exam_item_doctor", "export_exam_paper", "list_ce_exams", "get_ce_exam_summary"):
        from cognitara.services.copilot_edtech import (
            tool_exam_item_doctor,
            tool_export_exam_paper,
            tool_get_ce_exam_summary,
            tool_list_ce_exams,
        )
        if tool_name == "get_exam_item_doctor":
            return tool_exam_item_doctor(conn, actor, params)
        if tool_name == "export_exam_paper":
            return tool_export_exam_paper(conn, actor, params)
        if tool_name == "list_ce_exams":
            return tool_list_ce_exams(conn, actor)
        if tool_name == "get_ce_exam_summary":
            return tool_get_ce_exam_summary(conn, actor, params)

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
        exams = _get_accessible_exams(conn, actor, min_role="co_teacher")
        if params.get("exam_id") or params.get("exam_name"):
            ex = _resolve_exam_for_actor(conn, actor, params.get("exam_id"), params.get("exam_name"), min_role="co_teacher")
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
        exams = _get_accessible_exams(conn, actor, min_role="co_teacher")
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
            student_cls = str(target.get("class") or "").strip()
            actor_form_cls = ""
            if actor.role == "teacher" and _table_exists(conn, "teachers") and "class_teacher_of" in _table_columns(conn, "teachers"):
                t_row = conn.execute("SELECT class_teacher_of FROM teachers WHERE id = ?", (actor.user_id,)).fetchone()
                if t_row:
                    actor_form_cls = str(t_row["class_teacher_of"] or "").strip()
            can_promote = actor.role == "admin" or (
                bool(actor_form_cls) and actor_form_cls.lower() == student_cls.lower()
            )
            return {
                "student_id": sid,
                "full_name": str(target.get("full_name") or target.get("username") or ""),
                "class": student_cls,
                "delta_pct": delta,
                "trend": trend,
                "timeline": timeline[-20:],
                "actor_is_form_teacher": bool(actor_form_cls),
                "actor_form_class": actor_form_cls,
                "can_promote_this_student": can_promote,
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

    if tool_name == "get_student_exam_script":
        from cognitara.services.copilot_forensics import run_student_exam_script

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"), min_role="co_teacher")
        students = _get_accessible_students(conn, actor)
        target_stu = None
        if params.get("student_id"):
            sid = _require_int(params["student_id"], "student_id")
            target_stu = next((s for s in students if int(s["id"]) == sid), None)
        elif params.get("student_name"):
            q = str(params["student_name"]).strip().lower()
            exact = [s for s in students if q in (str(s.get("full_name") or "").strip().lower(), str(s.get("username") or "").strip().lower())]
            if exact:
                target_stu = exact[0]
            else:
                hits = [s for s in students if q in f"{s.get('full_name', '')} {s.get('username', '')}".lower()]
                if len(hits) == 1:
                    target_stu = hits[0]
                elif len(hits) > 1:
                    names = ", ".join(str(s.get("full_name") or s.get("username")) for s in hits[:5])
                    raise ValueError(f"Multiple students match '{params['student_name']}': {names}. Specify the full name.")
        if not target_stu:
            raise ValueError("Student not found in your accessible classes.")
        return run_student_exam_script(conn, target_stu, ex)

    if tool_name == "get_exam_integrity_forensics":
        from cognitara.services.copilot_forensics import run_exam_integrity_forensics

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"), min_role="co_teacher")
        return run_exam_integrity_forensics(conn, ex)

    if tool_name == "get_class_remediation_plan":
        from cognitara.services.copilot_forensics import run_class_remediation_plan

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"), min_role="co_teacher")
        return run_class_remediation_plan(conn, ex)

    if tool_name == "get_principal_executive_digest":
        if actor.role != "admin":
            raise PermissionError("Principal Executive Digest requires School Administrator access.")
        from cognitara.services.copilot_forensics import run_principal_executive_digest

        return run_principal_executive_digest(conn)

    if tool_name == "search_question_bank":
        exams = _get_accessible_exams(conn, actor)
        if not exams:
            return {"ok": True, "total_matches": 0, "questions": []}
        exam_by_id = {int(e["id"]): e for e in exams}
        exam_filter = params.get("exam_id")
        if exam_filter not in (None, ""):
            ex = _resolve_exam_for_actor(conn, actor, exam_id=exam_filter)
            target_eids = [int(ex["id"])]
        else:
            target_eids = list(exam_by_id.keys())

        subj_filter = str(params.get("subject") or "").strip().lower()
        if subj_filter:
            target_eids = [
                eid
                for eid in target_eids
                if subj_filter in str(exam_by_id[eid].get("subject_tag") or "").lower()
                or subj_filter in str(exam_by_id[eid].get("name") or "").lower()
            ]
        if not target_eids:
            return {"ok": True, "total_matches": 0, "questions": []}

        q_str = str(params.get("query") or "").strip().lower()
        band_filter = str(params.get("difficulty_band") or "").strip().lower()
        try:
            limit = max(1, min(25, int(params.get("limit") or 12)))
        except Exception:
            limit = 12

        ph = ",".join("?" for _ in target_eids)
        q_cols = _table_columns(conn, "questions")
        sec_join = "LEFT JOIN exam_sections es ON es.id = q.section_id" if "section_id" in q_cols and _table_exists(conn, "exam_sections") else ""
        sec_sel = ", COALESCE(es.section_name, 'Section A') AS section_name" if sec_join else ", 'Section A' AS section_name"
        exp_sel = ", COALESCE(q.explanation, '') AS explanation" if "explanation" in q_cols else ", '' AS explanation"
        q_rows = conn.execute(
            f"SELECT q.id, q.exam_id, q.question, q.option1, q.option2, q.option3, q.option4, q.answer{exp_sel}{sec_sel} "
            f"FROM questions q {sec_join} WHERE q.exam_id IN ({ph}) ORDER BY q.id DESC LIMIT 400",
            target_eids,
        ).fetchall()

        # Compute historical accuracy per question from exam_question_responses (if available)
        stats_by_qid: Dict[int, Tuple[int, int]] = {}
        if q_rows and _table_exists(conn, "exam_question_responses"):
            qids = [int(r["id"]) for r in q_rows]
            qph = ",".join("?" for _ in qids)
            stat_rows = conn.execute(
                f"SELECT question_id, COUNT(*) AS att_cnt, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) AS ok_cnt "
                f"FROM exam_question_responses WHERE question_id IN ({qph}) GROUP BY question_id",
                qids,
            ).fetchall()
            for sr in stat_rows:
                stats_by_qid[int(sr["question_id"])] = (int(sr["att_cnt"] or 0), int(sr["ok_cnt"] or 0))

        matches: List[Dict[str, Any]] = []
        for r in q_rows:
            qid = int(r["id"])
            eid = int(r["exam_id"])
            ex = exam_by_id.get(eid) or {}
            hay = f"{r['question'] or ''} {r['option1'] or ''} {r['option2'] or ''} {r['option3'] or ''} {r['option4'] or ''} {ex.get('name') or ''} {ex.get('subject_tag') or ''}".lower()
            if q_str and q_str not in hay:
                continue
            att_cnt, ok_cnt = stats_by_qid.get(qid, (0, 0))
            if att_cnt > 0:
                acc = round((ok_cnt / att_cnt) * 100.0, 1)
                band = "hard" if acc < 45.0 else ("medium" if acc <= 75.0 else "easy")
            else:
                acc = None
                band = "unrated"
            if band_filter and band != band_filter:
                continue
            matches.append(
                {
                    "question_id": qid,
                    "exam_id": eid,
                    "exam_name": str(ex.get("name") or f"Exam #{eid}"),
                    "subject": str(ex.get("subject_tag") or "General"),
                    "class_name": str(ex.get("class") or ""),
                    "section": str(r["section_name"] or "Section A"),
                    "question": str(r["question"] or ""),
                    "option1": str(r["option1"] or ""),
                    "option2": str(r["option2"] or ""),
                    "option3": str(r["option3"] or ""),
                    "option4": str(r["option4"] or ""),
                    "answer": str(r["answer"] or ""),
                    "explanation": str(r["explanation"] or ""),
                    "attempts_count": att_cnt,
                    "accuracy_pct": acc,
                    "difficulty_band": band,
                }
            )
            if len(matches) >= limit:
                break
        return {
            "ok": True,
            "query": q_str,
            "difficulty_band": band_filter or "all",
            "total_matches": len(matches),
            "questions": matches,
        }

    if tool_name == "analyze_syllabus_coverage":
        from cognitara.services.copilot_schemas import compute_syllabus_coverage_matrix

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        raw_topics = params.get("topics") if isinstance(params.get("topics"), list) else []
        if isinstance(params.get("topics"), str):
            raw_topics = [t.strip() for t in re.split(r"[,;\n]+", str(params.get("topics"))) if t.strip()]
        if not raw_topics:
            raise ValueError("Provide a list of syllabus topics to audit against the exam.")
        q_cols = _table_columns(conn, "questions")
        sec_join = "LEFT JOIN exam_sections es ON es.id = q.section_id" if "section_id" in q_cols and _table_exists(conn, "exam_sections") else ""
        sec_sel = ", COALESCE(es.section_name, '') AS section_name" if sec_join else ", '' AS section_name"
        q_rows = conn.execute(
            f"SELECT q.id, q.question, q.option1, q.option2, q.option3, q.option4{sec_sel} FROM questions q {sec_join} WHERE q.exam_id = ?",
            (eid,),
        ).fetchall()
        return compute_syllabus_coverage_matrix(
            str(ex.get("name") or f"Exam #{eid}"),
            eid,
            [str(t) for t in raw_topics],
            [dict(r) for r in q_rows],
        )

    if tool_name == "get_grading_scales":
        if actor.role != "admin":
            raise PermissionError("Grading scale management requires School Administrator access.")
        from cognitara.services.copilot_schemas import GRADING_SCALE_PRESETS

        active_id = None
        if _table_exists(conn, "school_settings") and "active_grading_scheme_id" in _table_columns(conn, "school_settings"):
            srow = conn.execute("SELECT active_grading_scheme_id FROM school_settings WHERE id = 1").fetchone()
            if srow and srow["active_grading_scheme_id"]:
                active_id = int(srow["active_grading_scheme_id"])

        schemes_out: List[Dict[str, Any]] = []
        active_scheme: Dict[str, Any] = {"id": active_id, "name": "WAEC 9-Point Scale", "description": ""}
        active_rules: List[Dict[str, Any]] = []
        if _table_exists(conn, "grading_schemes"):
            sc_rows = conn.execute("SELECT id, name, description, scheme_type, is_default FROM grading_schemes ORDER BY is_default DESC, id ASC").fetchall()
            for sc in sc_rows:
                item = dict(sc)
                schemes_out.append(item)
                if active_id is None and int(item.get("is_default") or 0) == 1:
                    active_id = int(item["id"])
                if active_id is not None and int(item["id"]) == active_id:
                    active_scheme = item
        if active_id is not None and _table_exists(conn, "grading_scheme_rules"):
            r_rows = conn.execute(
                "SELECT grade_label, min_percentage, max_percentage, grade_point, remark, badge_color, display_order "
                "FROM grading_scheme_rules WHERE scheme_id = ? ORDER BY min_percentage DESC",
                (active_id,),
            ).fetchall()
            active_rules = [dict(r) for r in r_rows]
        if not active_rules:
            active_rules = list(GRADING_SCALE_PRESETS["waec"]["rules"])
        return {
            "ok": True,
            "active_scheme": active_scheme,
            "active_rules": active_rules,
            "schemes": schemes_out,
            "presets": list(GRADING_SCALE_PRESETS.keys()),
        }

    if tool_name == "generate_stem_diagram":
        from cognitara.services.copilot_diagrams import render_stem_diagram_svg

        dtype = str(params.get("diagram_type") or "coordinate_graph").strip()
        title = str(params.get("title") or "STEM Diagram").strip()[:90]
        spec = params.get("spec") if isinstance(params.get("spec"), dict) else {}
        rendered = render_stem_diagram_svg(dtype, title, spec)
        rendered["visual_blocks"] = [
            {
                "type": "diagram_preview",
                "title": rendered["title"],
                "caption": rendered["caption"],
                "diagram_type": rendered["diagram_type"],
                "svg": rendered["svg"],
                "spec": rendered["spec"],
            }
        ]
        return rendered

    if tool_name == "web_search":
        from cognitara.services.copilot_web import run_web_search

        q = str(params.get("query") or "").strip()
        try:
            mx = int(params.get("max_results") or 5)
        except Exception:
            mx = 5
        fresh = str(params.get("freshness") or "").strip().lower()
        return run_web_search(q, max_results=mx, freshness=fresh)

    if tool_name == "read_webpage":
        from cognitara.services.copilot_web import run_read_webpage

        target_url = str(params.get("url") or "").strip()
        return run_read_webpage(target_url)

    if tool_name == "analyze_exam_difficulty_balance":
        from cognitara.services.question_balancer import (
            normalize_balance_mode,
            normalize_difficulty,
            normalize_mix,
            preview_section_difficulty_balance,
        )

        exam = _resolve_exam_for_actor(conn, actor, params.get("exam_id"), params.get("exam_name"))
        eid = int(exam["id"])
        bmode = normalize_balance_mode(exam.get("difficulty_balance_mode") or "balanced_auto")
        mix = normalize_mix(
            exam.get("difficulty_mix_easy") if exam.get("difficulty_mix_easy") is not None else 30,
            exam.get("difficulty_mix_medium") if exam.get("difficulty_mix_medium") is not None else 50,
            exam.get("difficulty_mix_hard") if exam.get("difficulty_mix_hard") is not None else 20,
        )
        sec_rows = (
            [dict(r) for r in conn.execute("SELECT * FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC", (eid,)).fetchall()]
            if _table_exists(conn, "exam_sections")
            else []
        )
        sec_id_filter = int(params["section_id"]) if params.get("section_id") else None
        sec_name_filter = str(params.get("section_name") or "").strip().lower()
        q_cols = _table_columns(conn, "questions")
        has_diff = "difficulty" in q_cols
        has_mand = "mandatory" in q_cols
        diff_expr = "COALESCE(difficulty, 'medium') AS difficulty" if has_diff else "'medium' AS difficulty"
        mand_expr = "COALESCE(mandatory, 0) AS mandatory" if has_mand else "0 AS mandatory"

        all_qs = [
            dict(r)
            for r in conn.execute(
                f"SELECT id, section_id, {diff_expr}, {mand_expr} FROM questions WHERE exam_id = ? ORDER BY id ASC",
                (eid,),
            ).fetchall()
        ]
        pool_totals = {"easy": 0, "medium": 0, "hard": 0}
        for q in all_qs:
            pool_totals[normalize_difficulty(q.get("difficulty"))] += 1

        sections_out: List[Dict[str, Any]] = []
        if sec_rows:
            for s in sec_rows:
                sid = int(s["id"])
                sname = str(s.get("section_name") or "Section A")
                if sec_id_filter is not None and sid != sec_id_filter:
                    continue
                if sec_name_filter and sec_name_filter not in sname.lower():
                    continue
                sqs = [q for q in all_qs if int(q.get("section_id") or 0) == sid]
                q_show = int(s.get("questions_to_show") or 0)
                rand_flag = bool(int(s.get("randomize") if s.get("randomize") is not None else 1))
                prev = preview_section_difficulty_balance(sqs, target_count=q_show, balance_mode=bmode, mix=mix)
                sections_out.append({
                    "section_id": sid,
                    "section_name": sname,
                    "randomize": rand_flag,
                    "questions_to_show": q_show,
                    "total_pool": prev["total_pool"],
                    "target_count": prev["target_count"],
                    "pool": prev["pool"],
                    "per_student": prev["per_student"],
                    "balanced": prev["balanced"] and rand_flag,
                    "deficit_redistributed": prev["deficit_redistributed"],
                    "warnings": prev["warnings"],
                })
        else:
            prev = preview_section_difficulty_balance(all_qs, target_count=0, balance_mode=bmode, mix=mix)
            sections_out.append({
                "section_id": None,
                "section_name": "Section A",
                "randomize": True,
                "questions_to_show": 0,
                "total_pool": prev["total_pool"],
                "target_count": prev["target_count"],
                "pool": prev["pool"],
                "per_student": prev["per_student"],
                "balanced": prev["balanced"],
                "deficit_redistributed": prev["deficit_redistributed"],
                "warnings": prev["warnings"],
            })

        return {
            "ok": True,
            "exam_id": eid,
            "exam_name": str(exam.get("name") or ""),
            "balance_mode": bmode,
            "mix": {"easy": mix[0], "medium": mix[1], "hard": mix[2]},
            "total_questions": len(all_qs),
            "pool_totals": pool_totals,
            "sections": sections_out,
        }

    if tool_name == "get_standardized_bank_summary":
        from cognitara.services.standardized_exam_engine import get_standardized_bank_catalog

        body_code = str(params.get("exam_body") or "JAMB").strip().upper()
        cat = get_standardized_bank_catalog(body_code)
        return {
            "ok": True,
            "exam_body": body_code,
            "total_questions": int(cat.get("total_questions") or 0),
            "years_count": len(cat.get("years") or []),
            "min_year": min(cat["years"]) if cat.get("years") else None,
            "max_year": max(cat["years"]) if cat.get("years") else None,
            "exam_bodies": [
                {
                    "code": b.get("code"),
                    "name": b.get("name"),
                    "question_count": int(b.get("question_count") or 0),
                }
                for b in (cat.get("exam_bodies") or [])
            ],
            "subjects": [
                {
                    "id": s.get("id"),
                    "code": s.get("code"),
                    "name": s.get("name"),
                    "available_questions": int(s.get("available_questions") or 0),
                    "default_questions": int(s.get("default_questions") or 40),
                }
                for s in (cat.get("subjects") or [])
            ],
            "english_blueprint": [
                {"key": sec.get("key"), "label": sec.get("label"), "count": int(sec.get("count") or 0)}
                for sec in (cat.get("english_blueprint") or [])
            ],
        }

    if tool_name == "list_standardized_topics":
        from cognitara.services.standardized_exam_engine import get_standardized_bank_catalog, get_standardized_topics

        body_code = str(params.get("exam_body") or "JAMB").strip().upper()
        cat = get_standardized_bank_catalog(body_code)
        subjs = cat.get("subjects") or []
        target_sid = int(params.get("subject_id") or 0)
        code_q = str(params.get("subject_code") or "").strip().lower()
        name_q = str(params.get("subject_name") or "").strip().lower()
        matched_subj = None
        for s in subjs:
            if target_sid and int(s.get("id") or 0) == target_sid:
                matched_subj = s
                break
            if code_q and str(s.get("code") or "").strip().lower() == code_q:
                matched_subj = s
                break
            if name_q and name_q in str(s.get("name") or "").strip().lower():
                matched_subj = s
                break
        if not matched_subj:
            return {
                "ok": False,
                "error": "Matching standardized subject not found.",
                "available_subjects": [{"id": s.get("id"), "code": s.get("code"), "name": s.get("name")} for s in subjs],
            }
        topics = get_standardized_topics(int(matched_subj["id"]))
        return {
            "ok": True,
            "exam_body": body_code,
            "subject": {
                "id": matched_subj.get("id"),
                "code": matched_subj.get("code"),
                "name": matched_subj.get("name"),
                "available_questions": int(matched_subj.get("available_questions") or 0),
            },
            "topics_count": len(topics),
            "topics": topics[:60],
        }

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

    accessible_ids = {int(e["id"]) for e in _get_accessible_exams(conn, actor, min_role="co_teacher")}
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
        _resolve_exam_for_actor(conn, actor, exam_id=row["exam_id"], min_role="co_teacher")
        return [dict(row)]

    if params.get("exam_id") or params.get("exam_name"):
        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"), min_role="co_teacher")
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
# Confirmed Write Actions + Unified HMAC Undo (SQLite)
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
    _get_accessible_students = helpers["get_accessible_students"]
    _resolve_exam_for_actor = helpers["resolve_exam_for_actor"]
    get_teacher_assigned_classes = helpers["get_teacher_assigned_classes"]
    _parse_bool = helpers["parse_bool"]
    _require_int = helpers["require_int"]
    secret: bytes = helpers["get_undo_hmac_secret"]()

    from cognitara.services.copilot_admin_v219 import ADMIN_V219_WRITE_ACTIONS, execute_admin_v219_write_action

    if action_type in ADMIN_V219_WRITE_ACTIONS:
        return execute_admin_v219_write_action(
            conn,
            actor,
            action_type,
            params,
            undo,
            undo_payload,
            helpers,
            sign_copilot_undo_payload,
            verify_copilot_undo_payload,
        )

    if action_type == "bulk_toggle_exams":
        if undo:
            verify_copilot_undo_payload(secret, actor, "bulk_toggle_exams", undo_payload)
            snaps = undo_payload.get("snapshots") if isinstance(undo_payload.get("snapshots"), list) else []
            restored = 0
            for s in snaps[:30]:
                eid = _require_int(s.get("exam_id"), "exam_id")
                prev = 1 if _parse_bool(s.get("prev_active"), False) else 0
                _resolve_exam_for_actor(conn, actor, exam_id=eid, min_role="co_teacher")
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
                ex = _resolve_exam_for_actor(conn, actor, exam_id=raw_id, min_role="co_teacher")
                if int(ex.get("deactivated") or 0) == 0:
                    targets.append(ex)
        else:
            for ex in _get_accessible_exams(conn, actor, min_role="co_teacher"):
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
                _resolve_exam_for_actor(conn, actor, exam_id=eid, min_role="co_teacher")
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
                targets.append(_resolve_exam_for_actor(conn, actor, exam_id=raw_id, min_role="co_teacher"))
        else:
            for ex in _get_accessible_exams(conn, actor, min_role="co_teacher"):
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
        exam_cols = _table_columns(conn, "exams")
        spec_col = "specialisation_tag" if "specialisation_tag" in exam_cols else ("specialisation" if "specialisation" in exam_cols else None)
        try:
            if spec_col:
                cur = conn.execute(
                    f"""
                    INSERT INTO exams (name, class, duration, active, teacher_id, {spec_col}, subject_tag, max_warnings, calculator_type, deactivated)
                    VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, 0)
                    """,
                    (
                        new_name,
                        target_cls,
                        int(src.get("duration") or 30),
                        owner_tid,
                        str(src.get("specialisation_tag") or src.get("specialisation") or "General"),
                        str(src.get("subject_tag") or "General"),
                        int(src.get("max_warnings") or 5),
                        str(src.get("calculator_type") or "none"),
                    ),
                )
            else:
                cur = conn.execute(
                    """
                    INSERT INTO exams (name, class, duration, active, teacher_id, subject_tag, max_warnings, calculator_type, deactivated)
                    VALUES (?, ?, ?, 0, ?, ?, ?, ?, 0)
                    """,
                    (
                        new_name,
                        target_cls,
                        int(src.get("duration") or 30),
                        owner_tid,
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
            has_img = "image" in q_cols
            has_img_data = "image_data" in q_cols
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
                    cols.append("image")
                    vals.append(qd.get("image") or None)
                if has_img_data:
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
        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"), min_role="owner")
        eid = int(ex["id"])
        if actor.role == "teacher" and int(ex.get("teacher_id") or 0) != int(actor.user_id):
            raise PermissionError("Teachers can only delete exams they created themselves.")
        att_cnt = int(conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ?", (eid,)).fetchone()[0] or 0) if _table_exists(conn, "scores") else 0
        if att_cnt > 0:
            raise ValueError(f"Cannot delete '{ex['name']}' because it already has {att_cnt} student attempt(s).")
        if _table_exists(conn, "exam_question_responses"):
            conn.execute("DELETE FROM exam_question_responses WHERE exam_id = ?", (eid,))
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
                _resolve_exam_for_actor(conn, actor, exam_id=row["exam_id"], min_role="co_teacher")
                if has_dl and int(row["is_paused"] or 0) == 0:
                    dl = (datetime.now(timezone.utc) + timedelta(seconds=prev_rem)).strftime("%Y-%m-%d %H:%M:%S")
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
                dl = (datetime.now(timezone.utc) + timedelta(seconds=nxt_rem)).strftime("%Y-%m-%d %H:%M:%S")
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
                _resolve_exam_for_actor(conn, actor, exam_id=row["exam_id"], min_role="co_teacher")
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
                _resolve_exam_for_actor(conn, actor, exam_id=row["exam_id"], min_role="co_teacher")
                conn.execute("UPDATE scores SET is_paused = 1, resume_requested = 1 WHERE id = ?", (aid,))
            _write_audit(conn, actor, f"Undid resume approval on {len(snaps)} live attempt(s)")
            conn.commit()
            return {"ok": True, "message": f"Re-paused {len(snaps)} attempt(s).", "refresh_hint": "support"}

        targets = _resolve_live_attempts(conn, actor, params, helpers, only_resume_requested=not bool(params.get("attempt_id") or params.get("student_name")))
        if not targets:
            return {"ok": True, "message": "No live attempts awaiting resume approval were found.", "refresh_hint": "support"}
        from cognitara.services.session_service import resume_regular_attempt
        snaps = []
        for t in targets[:50]:
            aid = int(t["id"])
            res = resume_regular_attempt(
                aid,
                actor_name=str(getattr(actor, "username", None) or "Copilot"),
                role=str(getattr(actor, "role", None) or "Admin"),
                conn=conn,
            )
            if res.get("success"):
                snaps.append({"attempt_id": aid})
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
        from cognitara.services.grading_service import finalize_regular_exam_attempt
        finalized = 0
        for t in targets[:50]:
            aid = int(t["id"])
            if finalize_regular_exam_attempt(
                aid,
                conn=conn,
                force_submit=1,
                auto_submitted_reason="Force-submitted via Copilot",
            ):
                finalized += 1
        _write_audit(conn, actor, f"Force-submitted {finalized} live attempt(s)")
        conn.commit()
        return {"ok": True, "updated_count": finalized, "message": f"Force-submitted and graded {finalized} live attempt(s).", "refresh_hint": "support"}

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
        from cognitara.services.copilot_schemas import next_progression_class

        if undo:
            verify_copilot_undo_payload(secret, actor, "promote_students", undo_payload)
            from_cls = str(undo_payload.get("from_class") or "").strip()
            prev_status = str(undo_payload.get("prev_status") or "approved").strip() or "approved"
            sids = [int(x) for x in (undo_payload.get("student_ids") or []) if not isinstance(x, bool) and int(x) > 0]
            if sids and from_cls:
                ph = ",".join("?" for _ in sids)
                conn.execute(f"UPDATE students SET class = ?, status = ? WHERE id IN ({ph})", [from_cls, prev_status] + sids)
            _write_audit(conn, actor, f"Undid promoting {len(sids)} student(s) back to '{from_cls}'")
            conn.commit()
            return {"ok": True, "message": f"Restored {len(sids)} student(s) back to '{from_cls}'.", "refresh_hint": "students"}

        # Resolve single student if student_id / student_name supplied
        raw_sids = list(params.get("student_ids") or []) if isinstance(params.get("student_ids"), list) else []
        from_cls = str(params.get("from_class") or "").strip()[:60]
        to_cls = str(params.get("to_class") or "").strip()[:60]
        action_kind = str(params.get("action") or "promote").strip().lower()
        if action_kind not in ("promote", "retain", "graduate"):
            action_kind = "promote"

        if (params.get("student_id") or params.get("student_name")) and not raw_sids:
            all_stus = _get_accessible_students(conn, actor)
            found_stu = None
            if params.get("student_id"):
                sid_req = _require_int(params["student_id"], "student_id")
                found_stu = next((s for s in all_stus if int(s["id"]) == sid_req), None)
            else:
                q_stu = str(params.get("student_name") or "").strip().lower()
                exact = [s for s in all_stus if q_stu in (str(s.get("full_name") or "").strip().lower(), str(s.get("username") or "").strip().lower())]
                if exact:
                    found_stu = exact[0]
                else:
                    hits = [s for s in all_stus if q_stu in f"{s.get('full_name', '')} {s.get('username', '')}".lower()]
                    if len(hits) == 1:
                        found_stu = hits[0]
                    elif len(hits) > 1:
                        names = ", ".join(str(s.get("full_name") or s.get("username")) for s in hits[:5])
                        raise ValueError(f"Multiple students match '{params.get('student_name')}': {names}. Specify the full name.")
            if not found_stu:
                raise ValueError("Student not found in your accessible classes.")
            raw_sids = [int(found_stu["id"])]
            if not from_cls:
                from_cls = str(found_stu.get("class") or "").strip()[:60]

        if not from_cls and actor.role == "teacher":
            t_row = conn.execute("SELECT class_teacher_of FROM teachers WHERE id = ?", (actor.user_id,)).fetchone()
            if t_row and str(t_row["class_teacher_of"] or "").strip():
                from_cls = str(t_row["class_teacher_of"]).strip()[:60]

        if actor.role == "teacher":
            t_row = conn.execute("SELECT class_teacher_of FROM teachers WHERE id = ?", (actor.user_id,)).fetchone()
            form_cls = str(t_row["class_teacher_of"] or "").strip() if t_row else ""
            if not form_cls:
                raise PermissionError(
                    "You are not currently assigned as a Form/Class Teacher, so promoting students requires their Form Teacher or a School Administrator."
                )
            if not from_cls or from_cls.lower() != form_cls.lower():
                raise PermissionError(
                    f"You are the Form Teacher for '{form_cls}', not '{from_cls or 'that class'}'. "
                    f"Only '{from_cls or 'that class'}''s Form Teacher or a School Administrator can promote these students."
                )

        if action_kind == "graduate":
            to_cls = "Graduated"
        elif action_kind == "retain":
            to_cls = from_cls
        elif not to_cls or to_cls.lower() in ("next", "next class", "next level"):
            to_cls = next_progression_class(from_cls)

        if not from_cls or not to_cls:
            raise ValueError("Specify both the student's current class and target next class.")
        if action_kind == "promote" and from_cls.lower() == to_cls.lower():
            raise ValueError("from_class and to_class must be different classes.")

        if raw_sids:
            sids = [_require_int(x, "student_id") for x in raw_sids[:200]]
            ph = ",".join("?" for _ in sids)
            rows = conn.execute(
                f"SELECT id, full_name, specialisation FROM students WHERE id IN ({ph}) AND LOWER(class) = LOWER(?) AND (status IS NULL OR status = 'approved')",
                sids + [from_cls],
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT id, full_name, specialisation FROM students WHERE LOWER(class) = LOWER(?) AND (status IS NULL OR status = 'approved') LIMIT 200",
                (from_cls,),
            ).fetchall()
        moved_ids = [int(r["id"]) for r in rows]
        if not moved_ids:
            return {"ok": True, "promoted_count": 0, "message": f"No approved students found in '{from_cls}'.", "refresh_hint": "students"}
        ph = ",".join("?" for _ in moved_ids)
        if action_kind == "graduate" or to_cls.lower() == "graduated":
            conn.execute(f"UPDATE students SET class = 'Graduated', status = 'alumni' WHERE id IN ({ph})", moved_ids)
        elif action_kind == "promote":
            conn.execute(f"UPDATE students SET class = ? WHERE id IN ({ph})", [to_cls] + moved_ids)
        if _table_exists(conn, "student_promotions"):
            for r in rows:
                try:
                    conn.execute(
                        "INSERT INTO student_promotions (student_id, from_class, to_class, promoted_by, role, promotion_type, specialisation) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        (int(r["id"]), from_cls, to_cls, actor.username, actor.role, action_kind, str(r["specialisation"] or "General")),
                    )
                except Exception:
                    pass
        verb = "Graduated" if (action_kind == "graduate" or to_cls.lower() == "graduated") else ("Retained" if action_kind == "retain" else "Promoted")
        if len(rows) == 1:
            msg_out = (
                f"Retained **{rows[0]['full_name']}** in '{from_cls}'."
                if verb == "Retained"
                else f"{verb} **{rows[0]['full_name']}** from '{from_cls}' to '{to_cls}'."
            )
        else:
            msg_out = (
                f"Retained {len(moved_ids)} student(s) in '{from_cls}'."
                if verb == "Retained"
                else f"{verb} {len(moved_ids)} student(s) from '{from_cls}' to '{to_cls}'."
            )
        _write_audit(conn, actor, msg_out.replace("**", ""))
        conn.commit()
        return {
            "ok": True,
            "promoted_count": len(moved_ids),
            "message": msg_out,
            "undo_payload": sign_copilot_undo_payload(
                secret,
                actor,
                "promote_students",
                {"from_class": from_cls, "to_class": to_cls, "student_ids": moved_ids, "prev_status": "approved"},
            ),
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
            ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"), min_role="co_teacher")
            cur = conn.execute("DELETE FROM warning_logs WHERE exam_id = ?", (int(ex["id"]),))
            cnt = int(cur.rowcount or 0)
            _write_audit(conn, actor, f"Cleared {cnt} warning log(s) for '{ex['name']}'")
            conn.commit()
            return {"ok": True, "deleted_count": cnt, "message": f"Cleared {cnt} warning log(s) for '{ex['name']}'.", "refresh_hint": "logs"}
        if _parse_bool(params.get("all"), False):
            if actor.role != "admin":
                raise PermissionError("Clearing all school warning logs requires School Administrator access.")
            cur = conn.execute("DELETE FROM warning_logs")
            cnt = int(cur.rowcount or 0)
            _write_audit(conn, actor, f"Cleared all {cnt} warning log(s)")
            conn.commit()
            return {"ok": True, "deleted_count": cnt, "message": f"Cleared {cnt} warning log(s).", "refresh_hint": "logs"}
        raise ValueError("Specify exam_id/exam_name or all=true to clear warning logs.")

    # ------------------------------------------------------------------
    # v2.16.0: Section Management (rename / update / delete)
    # ------------------------------------------------------------------
    def _resolve_section_for_exam(eid: int, sec_id_raw: Any, sec_name_raw: Any) -> Dict[str, Any]:
        rows = conn.execute(
            "SELECT * FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC",
            (eid,),
        ).fetchall()
        secs = [dict(r) for r in rows]
        if not secs:
            raise ValueError("This exam does not have any sections yet.")
        if sec_id_raw not in (None, "", 0):
            sid = _require_int(sec_id_raw, "section_id")
            for s in secs:
                if int(s["id"]) == sid:
                    return s
            raise ValueError(f"Section #{sid} was not found in this exam.")
        sname = str(sec_name_raw or "").strip().lower()
        if sname:
            for s in secs:
                if str(s.get("section_name") or "").strip().lower() == sname:
                    return s
            for s in secs:
                if sname in str(s.get("section_name") or "").strip().lower():
                    return s
            avail = ", ".join(str(s.get("section_name") or "") for s in secs[:6])
            raise ValueError(f"Section '{sec_name_raw}' was not found. Available sections: {avail}.")
        if len(secs) == 1:
            return secs[0]
        avail = ", ".join(str(s.get("section_name") or "") for s in secs[:6])
        raise ValueError(f"Specify which section to update. Available sections: {avail}.")

    up = undo_payload

    if action_type == "rename_exam_section":
        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, up)
            eid = _require_int(up.get("exam_id"), "exam_id")
            sid = _require_int(up.get("section_id"), "section_id")
            prev_name = str(up.get("prev_name") or "").strip()
            ex = _resolve_exam_for_actor(conn, actor, exam_id=eid)
            conn.execute("UPDATE exam_sections SET section_name = ? WHERE id = ? AND exam_id = ?", (prev_name, sid, eid))
            _write_audit(conn, actor, f"Undid section rename in '{ex['name']}' back to '{prev_name}'")
            conn.commit()
            return {
                "ok": True,
                "exam_id": eid,
                "exam_name": str(ex["name"]),
                "updated_section_id": sid,
                "updated_section_name": prev_name,
                "message": f"Restored section name to '{prev_name}' in '{ex['name']}'.",
                "refresh_hint": "exams",
            }
        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        sec = _resolve_section_for_exam(eid, params.get("section_id"), params.get("section_name"))
        sid = int(sec["id"])
        old_name = str(sec.get("section_name") or "").strip()
        new_name = str(params.get("new_name") or "").strip()[:100]
        if not new_name:
            raise ValueError("Provide a new section name.")
        dup = conn.execute(
            "SELECT id FROM exam_sections WHERE exam_id = ? AND lower(section_name) = lower(?) AND id != ?",
            (eid, new_name, sid),
        ).fetchone()
        if dup:
            raise ValueError(f"Another section named '{new_name}' already exists in '{ex['name']}'.")
        conn.execute("UPDATE exam_sections SET section_name = ? WHERE id = ? AND exam_id = ?", (new_name, sid, eid))
        _write_audit(conn, actor, f"Renamed section '{old_name}' to '{new_name}' in '{ex['name']}' (#{eid})")
        conn.commit()
        return {
            "ok": True,
            "exam_id": eid,
            "exam_name": str(ex["name"]),
            "updated_section_id": sid,
            "updated_section_name": new_name,
            "message": f"Renamed '{old_name}' to '{new_name}' in '{ex['name']}'.",
            "undo_payload": sign_copilot_undo_payload(
                secret, actor, action_type, {"exam_id": eid, "section_id": sid, "prev_name": old_name}
            ),
            "refresh_hint": "exams",
        }

    if action_type == "update_exam_section":
        s_cols = _table_columns(conn, "exam_sections")
        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, up)
            eid = _require_int(up.get("exam_id"), "exam_id")
            sid = _require_int(up.get("section_id"), "section_id")
            ex = _resolve_exam_for_actor(conn, actor, exam_id=eid)
            sets: List[str] = []
            vals: List[Any] = []
            if "section_name" in s_cols and up.get("prev_name"):
                sets.append("section_name = ?")
                vals.append(str(up["prev_name"]).strip()[:100])
            if "section_order" in s_cols and "prev_section_order" in up:
                sets.append("section_order = ?")
                vals.append(int(up["prev_section_order"]))
            if "questions_to_show" in s_cols and "prev_questions_to_show" in up:
                sets.append("questions_to_show = ?")
                vals.append(int(up["prev_questions_to_show"]))
            if "randomize" in s_cols and "prev_randomize" in up:
                sets.append("randomize = ?")
                vals.append(int(up["prev_randomize"]))
            if "active" in s_cols and "prev_active" in up:
                sets.append("active = ?")
                vals.append(int(up["prev_active"]))
            if sets:
                vals.extend([sid, eid])
                conn.execute(f"UPDATE exam_sections SET {', '.join(sets)} WHERE id = ? AND exam_id = ?", vals)
            _write_audit(conn, actor, f"Undid section settings update on section #{sid} in '{ex['name']}'")
            conn.commit()
            return {"ok": True, "exam_id": eid, "exam_name": str(ex["name"]), "message": "Restored previous section settings.", "refresh_hint": "exams"}
        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        sec = _resolve_section_for_exam(eid, params.get("section_id"), params.get("section_name"))
        sid = int(sec["id"])
        prev_name = str(sec.get("section_name") or "").strip()
        prev_order = int(sec.get("section_order") or 1)
        prev_qts = int(sec.get("questions_to_show") or 0)
        prev_rand = int(sec.get("randomize") or 0)
        prev_act = int(sec.get("active") if sec.get("active") is not None else 1)
        sets = []
        vals = []
        next_name = prev_name
        if "section_name" in s_cols and str(params.get("new_name") or "").strip():
            cand_name = str(params.get("new_name") or "").strip()[:100]
            dup = conn.execute(
                "SELECT id FROM exam_sections WHERE exam_id = ? AND lower(section_name) = lower(?) AND id != ?",
                (eid, cand_name, sid),
            ).fetchone()
            if dup:
                raise ValueError(f"Another section named '{cand_name}' already exists in '{ex['name']}'.")
            sets.append("section_name = ?")
            vals.append(cand_name)
            next_name = cand_name
        if "section_order" in s_cols and params.get("section_order") is not None:
            s_ord = max(1, min(100, _require_int(params.get("section_order"), "section_order")))
            sets.append("section_order = ?")
            vals.append(s_ord)
        if "questions_to_show" in s_cols and params.get("questions_to_show") is not None:
            qts = max(0, min(500, _require_int(params.get("questions_to_show"), "questions_to_show")))
            sets.append("questions_to_show = ?")
            vals.append(qts)
        if "randomize" in s_cols and params.get("randomize") is not None:
            sets.append("randomize = ?")
            vals.append(1 if _parse_bool(params.get("randomize"), False) else 0)
        if "active" in s_cols and params.get("active") is not None:
            sets.append("active = ?")
            vals.append(1 if _parse_bool(params.get("active"), True) else 0)
        if not sets:
            raise ValueError("Specify at least one section setting to update (new_name, section_order, questions_to_show, randomize, or active).")
        vals.extend([sid, eid])
        conn.execute(f"UPDATE exam_sections SET {', '.join(sets)} WHERE id = ? AND exam_id = ?", vals)
        _write_audit(conn, actor, f"Updated section '{next_name}' in '{ex['name']}' (#{eid})")
        conn.commit()
        return {
            "ok": True,
            "exam_id": eid,
            "exam_name": str(ex["name"]),
            "updated_section_id": sid,
            "updated_section_name": next_name,
            "message": f"Updated settings for '{next_name}' in '{ex['name']}'.",
            "undo_payload": sign_copilot_undo_payload(
                secret,
                actor,
                action_type,
                {
                    "exam_id": eid,
                    "section_id": sid,
                    "prev_name": prev_name,
                    "prev_section_order": prev_order,
                    "prev_questions_to_show": prev_qts,
                    "prev_randomize": prev_rand,
                    "prev_active": prev_act,
                },
            ),
            "refresh_hint": "exams",
        }

    if action_type == "delete_exam_section":
        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, up)
            eid = _require_int(up.get("exam_id"), "exam_id")
            ex = _resolve_exam_for_actor(conn, actor, exam_id=eid)
            sname = str(up.get("section_name") or "Restored Section").strip()
            sorder = int(up.get("section_order") or 1)
            qts = int(up.get("questions_to_show") or 0)
            rand = int(up.get("randomize") or 0)
            act = int(up.get("active") if up.get("active") is not None else 1)
            cur = conn.execute(
                "INSERT INTO exam_sections (exam_id, section_name, section_order, questions_to_show, randomize, active) VALUES (?, ?, ?, ?, ?, ?)",
                (eid, sname, sorder, qts, rand, act),
            )
            _write_audit(conn, actor, f"Restored deleted section '{sname}' in '{ex['name']}'")
            conn.commit()
            return {"ok": True, "exam_id": eid, "section_id": int(cur.lastrowid), "message": f"Restored section '{sname}' in '{ex['name']}'.", "refresh_hint": "exams"}
        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        total_secs = int(conn.execute("SELECT COUNT(*) FROM exam_sections WHERE exam_id = ?", (eid,)).fetchone()[0] or 0)
        if total_secs <= 1:
            raise ValueError("Cannot delete the only section of an exam. Rename it or add another section first.")
        if _table_exists(conn, "scores"):
            att_cnt = int(conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ?", (eid,)).fetchone()[0] or 0)
            if att_cnt > 0:
                raise ValueError(f"Cannot delete a section in '{ex['name']}' because {att_cnt} student attempt(s) already exist.")
        sec = _resolve_section_for_exam(eid, params.get("section_id"), params.get("section_name"))
        sid = int(sec["id"])
        q_cnt = int(conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ? AND section_id = ?", (eid, sid)).fetchone()[0] or 0)
        force = _parse_bool(params.get("force_delete_questions"), False)
        if q_cnt > 0 and not force:
            raise ValueError(f"Section '{sec['section_name']}' still contains {q_cnt} question(s). Move them first or confirm with force_delete_questions=true.")
        if q_cnt > 0:
            conn.execute("DELETE FROM questions WHERE exam_id = ? AND section_id = ?", (eid, sid))
        conn.execute("DELETE FROM exam_sections WHERE id = ? AND exam_id = ?", (sid, eid))
        _write_audit(conn, actor, f"Deleted section '{sec['section_name']}' from '{ex['name']}' (#{eid}, removed {q_cnt} question(s))")
        conn.commit()
        out_del: Dict[str, Any] = {
            "ok": True,
            "exam_id": eid,
            "exam_name": str(ex["name"]),
            "deleted_section_id": sid,
            "deleted_questions": q_cnt,
            "message": f"Deleted section '{sec['section_name']}' from '{ex['name']}'.",
            "refresh_hint": "exams",
        }
        if q_cnt == 0:
            out_del["undo_payload"] = sign_copilot_undo_payload(
                secret,
                actor,
                action_type,
                {
                    "exam_id": eid,
                    "section_name": str(sec.get("section_name") or ""),
                    "section_order": int(sec.get("section_order") or 1),
                    "questions_to_show": int(sec.get("questions_to_show") or 0),
                    "randomize": int(sec.get("randomize") or 0),
                    "active": int(sec.get("active") if sec.get("active") is not None else 1),
                },
            )
        return out_del

    # ------------------------------------------------------------------
    # v2.16.0: Bulk Question Operations Across Entire Exam + Snapshot Undo
    # ------------------------------------------------------------------
    if action_type == "bulk_edit_exam_questions":
        from cognitara.services.copilot_memory import consume_undo_snapshot, save_undo_snapshot

        q_cols = _table_columns(conn, "questions")
        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, up)
            snap_id = str(up.get("snapshot_id") or "").strip()
            if not snap_id:
                raise PermissionError("Missing undo snapshot reference.")
            snap = consume_undo_snapshot(conn, actor, snap_id, action_type)
            if not snap:
                raise PermissionError("This undo snapshot has expired or was already used.")
            eid = _require_int(snap.get("exam_id"), "exam_id")
            ex = _resolve_exam_for_actor(conn, actor, exam_id=eid)
            op = str(snap.get("operation") or "")
            rows_snap = snap.get("rows") if isinstance(snap.get("rows"), list) else []
            restored = 0
            if op == "remove_duplicates":
                for row in rows_snap:
                    if not isinstance(row, dict):
                        continue
                    cols = ["exam_id", "question", "option1", "option2", "option3", "option4", "answer"]
                    vals: List[Any] = [
                        eid,
                        str(row.get("question") or ""),
                        str(row.get("option1") or ""),
                        str(row.get("option2") or ""),
                        str(row.get("option3") or ""),
                        str(row.get("option4") or ""),
                        str(row.get("answer") or ""),
                    ]
                    if "section_id" in q_cols and row.get("section_id") is not None:
                        cols.append("section_id")
                        vals.append(int(row["section_id"]))
                    if "explanation" in q_cols:
                        cols.append("explanation")
                        vals.append(str(row.get("explanation") or ""))
                    if "mandatory" in q_cols:
                        cols.append("mandatory")
                        vals.append(int(row.get("mandatory") or 0))
                    if "image_data" in q_cols:
                        cols.append("image_data")
                        vals.append(str(row.get("image_data") or ""))
                    ph = ",".join("?" for _ in cols)
                    conn.execute(f"INSERT INTO questions ({', '.join(cols)}) VALUES ({ph})", vals)
                    restored += 1
            else:
                for row in rows_snap:
                    if not isinstance(row, dict) or not row.get("id"):
                        continue
                    sets = []
                    vals = []
                    for col in ("question", "option1", "option2", "option3", "option4", "answer", "explanation", "mandatory"):
                        if col in row and col in q_cols:
                            sets.append(f"{col} = ?")
                            vals.append(row[col])
                    if sets:
                        vals.extend([int(row["id"]), eid])
                        conn.execute(f"UPDATE questions SET {', '.join(sets)} WHERE id = ? AND exam_id = ?", vals)
                        restored += 1
            _write_audit(conn, actor, f"Undid bulk question edit ({op}) on '{ex['name']}': restored {restored} question(s)")
            conn.commit()
            return {
                "ok": True,
                "exam_id": eid,
                "exam_name": str(ex["name"]),
                "restored_count": restored,
                "message": f"Restored {restored} question(s) in '{ex['name']}'.",
                "refresh_hint": "questions",
            }

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        op = str(params.get("operation") or "").strip().lower()
        allowed_ops = {"remove_explanations", "shuffle_options", "strip_numbering", "mark_mandatory", "unmark_mandatory", "remove_duplicates"}
        if op not in allowed_ops:
            raise ValueError(f"Unsupported bulk question operation '{op}'.")
        sec_filter_id: Optional[int] = None
        if params.get("section_id") or params.get("section_name"):
            sec_obj = _resolve_section_for_exam(eid, params.get("section_id"), params.get("section_name"))
            sec_filter_id = int(sec_obj["id"])

        where_sql = "exam_id = ?"
        where_vals: List[Any] = [eid]
        if sec_filter_id is not None and "section_id" in q_cols:
            where_sql += " AND section_id = ?"
            where_vals.append(sec_filter_id)
        q_rows = [dict(r) for r in conn.execute(f"SELECT * FROM questions WHERE {where_sql} ORDER BY id ASC", where_vals).fetchall()]
        if not q_rows:
            raise ValueError(f"No questions found in '{ex['name']}' to edit.")

        snap_rows: List[Dict[str, Any]] = []
        affected = 0

        if op == "remove_explanations":
            if "explanation" not in q_cols:
                raise ValueError("This database does not have an explanation column.")
            for q in q_rows:
                old_exp = str(q.get("explanation") or "")
                if old_exp.strip():
                    snap_rows.append({"id": int(q["id"]), "explanation": old_exp})
                    conn.execute("UPDATE questions SET explanation = '' WHERE id = ? AND exam_id = ?", (int(q["id"]), eid))
                    affected += 1
        elif op == "strip_numbering":
            num_re = re.compile(r"^\s*(?:Q\.?\s*)?\d+[\).:\-]\s+", re.IGNORECASE)
            for q in q_rows:
                old_q = str(q.get("question") or "")
                new_q = num_re.sub("", old_q, count=1).strip()
                if new_q and new_q != old_q:
                    snap_rows.append({"id": int(q["id"]), "question": old_q})
                    conn.execute("UPDATE questions SET question = ? WHERE id = ? AND exam_id = ?", (new_q, int(q["id"]), eid))
                    affected += 1
        elif op == "shuffle_options":
            import random as _rnd

            for q in q_rows:
                opts = [str(q.get("option1") or ""), str(q.get("option2") or ""), str(q.get("option3") or ""), str(q.get("option4") or "")]
                non_empty = [o for o in opts if o.strip()]
                if len(non_empty) < 2:
                    continue
                old_ans = str(q.get("answer") or "")
                # Resolve canonical answer text if stored as A/B/C/D
                if old_ans.strip().upper() in ("A", "B", "C", "D"):
                    idx = ord(old_ans.strip().upper()) - ord("A")
                    ans_text = opts[idx] if idx < len(opts) else opts[0]
                    store_letter = True
                else:
                    ans_text = old_ans
                    store_letter = False
                rng = _rnd.Random(f"ct_{eid}_{q['id']}_{int(time.time())}")
                shuffled = list(non_empty)
                for _ in range(4):
                    rng.shuffle(shuffled)
                    if shuffled != non_empty:
                        break
                padded = (shuffled + ["", "", "", ""])[:4]
                if padded == opts:
                    continue
                new_ans = old_ans
                if store_letter:
                    for idx, val in enumerate(padded):
                        if val == ans_text:
                            new_ans = ["A", "B", "C", "D"][idx]
                            break
                snap_rows.append({
                    "id": int(q["id"]),
                    "option1": opts[0],
                    "option2": opts[1],
                    "option3": opts[2],
                    "option4": opts[3],
                    "answer": old_ans,
                })
                conn.execute(
                    "UPDATE questions SET option1 = ?, option2 = ?, option3 = ?, option4 = ?, answer = ? WHERE id = ? AND exam_id = ?",
                    (padded[0], padded[1], padded[2], padded[3], new_ans, int(q["id"]), eid),
                )
                affected += 1
        elif op in ("mark_mandatory", "unmark_mandatory"):
            if "mandatory" not in q_cols:
                raise ValueError("This database does not support mandatory question flags.")
            target_m = 1 if op == "mark_mandatory" else 0
            for q in q_rows:
                old_m = int(q.get("mandatory") or 0)
                if old_m != target_m:
                    snap_rows.append({"id": int(q["id"]), "mandatory": old_m})
                    conn.execute("UPDATE questions SET mandatory = ? WHERE id = ? AND exam_id = ?", (target_m, int(q["id"]), eid))
                    affected += 1
        elif op == "remove_duplicates":
            seen_stems = set()
            for q in q_rows:
                norm_stem = re.sub(r"\s+", " ", str(q.get("question") or "").strip().lower())
                if not norm_stem:
                    continue
                if norm_stem in seen_stems:
                    snap_rows.append({
                        "section_id": q.get("section_id"),
                        "question": q.get("question") or "",
                        "option1": q.get("option1") or "",
                        "option2": q.get("option2") or "",
                        "option3": q.get("option3") or "",
                        "option4": q.get("option4") or "",
                        "answer": q.get("answer") or "",
                        "explanation": q.get("explanation") or "",
                        "mandatory": int(q.get("mandatory") or 0),
                        "image_data": q.get("image_data") or "",
                    })
                    if _table_exists(conn, "exam_question_responses"):
                        eqr_cols = _table_columns(conn, "exam_question_responses")
                        if "exam_id" in eqr_cols:
                            conn.execute("DELETE FROM exam_question_responses WHERE question_id = ? AND exam_id = ?", (int(q["id"]), eid))
                        else:
                            conn.execute("DELETE FROM exam_question_responses WHERE question_id = ?", (int(q["id"]),))
                    conn.execute("DELETE FROM questions WHERE id = ? AND exam_id = ?", (int(q["id"]), eid))
                    affected += 1
                else:
                    seen_stems.add(norm_stem)

        if affected == 0:
            return {
                "ok": True,
                "exam_id": eid,
                "exam_name": str(ex["name"]),
                "affected_count": 0,
                "message": f"No questions in '{ex['name']}' needed changes for {op.replace('_', ' ')}.",
                "refresh_hint": "questions",
            }

        snap_id = save_undo_snapshot(conn, actor, action_type, {"exam_id": eid, "operation": op, "rows": snap_rows})
        _write_audit(conn, actor, f"Bulk question edit ({op}) on '{ex['name']}': updated {affected} question(s)")
        conn.commit()
        return {
            "ok": True,
            "exam_id": eid,
            "exam_name": str(ex["name"]),
            "affected_count": affected,
            "operation": op,
            "message": f"Updated {affected} question(s) in '{ex['name']}' ({op.replace('_', ' ')}).",
            "undo_payload": sign_copilot_undo_payload(
                secret,
                actor,
                action_type,
                {"exam_id": eid, "operation": op, "snapshot_id": snap_id, "count": affected},
            ),
            "refresh_hint": "questions",
        }

    # ------------------------------------------------------------------
    # v2.16.0: Admin-only Delete Student & Delete Teacher
    # ------------------------------------------------------------------
    def _resolve_unique_person(table: str, label_singular: str, label_plural: str, pid: Any, uname: Any, name_q: Any):
        if pid:
            rid = _require_int(pid, f"{label_singular}_id")
            return conn.execute(f"SELECT * FROM {table} WHERE id = ?", (rid,)).fetchone()
        u_clean = str(uname or "").strip()
        if u_clean:
            return conn.execute(f"SELECT * FROM {table} WHERE lower(username) = lower(?)", (u_clean,)).fetchone()
        n_clean = str(name_q or "").strip()
        if not n_clean:
            return None
        exact = conn.execute(f"SELECT * FROM {table} WHERE lower(full_name) = lower(?)", (n_clean,)).fetchall()
        if len(exact) == 1:
            return exact[0]
        if len(exact) > 1:
            cands = ", ".join(f"{r['full_name']} (@{r['username']}, #{r['id']})" for r in exact[:5])
            raise ValueError(f"Multiple {label_plural} match '{n_clean}': {cands}. Specify the exact username or ID.")
        partial = conn.execute(
            f"SELECT * FROM {table} WHERE lower(full_name) LIKE lower(?) OR lower(username) = lower(?) LIMIT 6",
            (f"%{n_clean}%", n_clean),
        ).fetchall()
        if len(partial) == 1:
            return partial[0]
        if len(partial) > 1:
            cands = ", ".join(f"{r['full_name']} (@{r['username']}, #{r['id']})" for r in partial[:5])
            raise ValueError(f"Multiple {label_plural} match '{n_clean}': {cands}. Specify the exact username or ID.")
        return None

    if action_type == "delete_student":
        if actor.role != "admin":
            raise PermissionError("Deleting students requires School Administrator access.")
        st = _resolve_unique_person(
            "students", "student", "students",
            params.get("student_id"), params.get("username"), params.get("student_name"),
        )
        if not st:
            raise ValueError("Student not found.")
        st_d = dict(st)
        sid = int(st_d["id"])
        att_cnt = 0
        if _table_exists(conn, "scores"):
            att_cnt = int(conn.execute("SELECT COUNT(*) FROM scores WHERE student_id = ?", (sid,)).fetchone()[0] or 0)
        if att_cnt > 0:
            raise ValueError(
                f"Cannot delete '{st_d.get('full_name') or st_d.get('username')}' via Copilot because they have {att_cnt} recorded exam attempt(s). "
                "Manage or archive students with exam history at /admin/students."
            )
        conn.execute("DELETE FROM students WHERE id = ?", (sid,))
        _write_audit(conn, actor, f"Deleted student '{st_d.get('full_name')}' (@{st_d.get('username')}, #{sid})")
        conn.commit()
        return {
            "ok": True,
            "deleted_student_id": sid,
            "message": f"Deleted student '{st_d.get('full_name') or st_d.get('username')}' (0 prior attempts).",
            "refresh_hint": "students",
        }

    if action_type == "delete_teacher":
        if actor.role != "admin":
            raise PermissionError("Deleting teachers requires School Administrator access.")
        tc = _resolve_unique_person(
            "teachers", "teacher", "teachers",
            params.get("teacher_id"), params.get("username"), params.get("teacher_name"),
        )
        if not tc:
            raise ValueError("Teacher not found.")
        tc_d = dict(tc)
        tid = int(tc_d["id"])
        owned_rows = conn.execute("SELECT id FROM exams WHERE teacher_id = ?", (tid,)).fetchall()
        owned_ids = [int(r["id"]) for r in owned_rows]
        if owned_ids and _table_exists(conn, "scores"):
            ph = ",".join("?" for _ in owned_ids)
            live_cnt = int(
                conn.execute(
                    f"SELECT COUNT(*) FROM scores WHERE exam_id IN ({ph}) AND submitted = 0 AND status = 'in_progress'",
                    owned_ids,
                ).fetchone()[0]
                or 0
            )
            if live_cnt > 0:
                raise ValueError(
                    f"Cannot delete '{tc_d.get('full_name')}' while {live_cnt} live in-progress attempt(s) are active on their exams."
                )

        reassign_id: Optional[int] = None
        if params.get("reassign_to_teacher_id") or params.get("reassign_to_teacher_name"):
            rt = _resolve_unique_person(
                "teachers", "teacher", "teachers",
                params.get("reassign_to_teacher_id"), None, params.get("reassign_to_teacher_name"),
            )
            if not rt:
                raise ValueError("Reassignment target teacher was not found.")
            if int(rt["id"]) == tid:
                raise ValueError("Cannot reassign exams to the teacher being deleted.")
            reassign_id = int(rt["id"])
            conn.execute("UPDATE exams SET teacher_id = ? WHERE teacher_id = ?", (reassign_id, tid))
        else:
            conn.execute("UPDATE exams SET teacher_id = NULL WHERE teacher_id = ?", (tid,))

        conn.execute("DELETE FROM teachers WHERE id = ?", (tid,))
        _write_audit(conn, actor, f"Deleted teacher '{tc_d.get('full_name')}' (#{tid}); exams {'reassigned to #' + str(reassign_id) if reassign_id else 'unlinked to NULL'}")
        conn.commit()
        return {
            "ok": True,
            "deleted_teacher_id": tid,
            "reassigned_exam_count": len(owned_ids),
            "message": (
                f"Deleted teacher '{tc_d.get('full_name')}' and reassigned {len(owned_ids)} exam(s)."
                if reassign_id
                else f"Deleted teacher '{tc_d.get('full_name')}' and preserved {len(owned_ids)} exam(s) under School Admin ownership."
            ),
            "refresh_hint": "teachers",
        }

    # ------------------------------------------------------------------
    # v2.16.0: Offline Admin-only Common Entrance Actions
    # ------------------------------------------------------------------
    if action_type == "create_ce_exam":
        if actor.role != "admin":
            raise PermissionError("Common Entrance management requires School Administrator access.")
        if not _table_exists(conn, "ce_exams"):
            raise ValueError("Common Entrance module is not initialized in this database.")
        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, up)
            ce_id = _require_int(up.get("ce_exam_id"), "ce_exam_id")
            att = int(conn.execute("SELECT COUNT(*) FROM ce_attempts WHERE exam_id = ?", (ce_id,)).fetchone()[0] or 0) if _table_exists(conn, "ce_attempts") else 0
            if att > 0:
                raise ValueError("Cannot undo Common Entrance exam creation after attempts have been recorded.")
            if _table_exists(conn, "ce_sections"):
                conn.execute("DELETE FROM ce_sections WHERE exam_id = ?", (ce_id,))
            conn.execute("DELETE FROM ce_exams WHERE id = ?", (ce_id,))
            _write_audit(conn, actor, f"Undid Common Entrance exam creation (#{ce_id})")
            conn.commit()
            return {"ok": True, "message": "Removed newly created Common Entrance exam.", "refresh_hint": "common_entrance"}

        name = str(params.get("name") or "").strip()[:140]
        if not name:
            raise ValueError("Provide a Common Entrance exam name.")
        target_class = str(params.get("target_class") or "JSS 1").strip()[:60]
        duration = max(10, min(360, int(params.get("duration") or 60)))
        passing_score = max(1, min(100, int(params.get("passing_score") or 50)))
        description = str(params.get("description") or "").strip()[:400]
        cur = conn.execute(
            "INSERT INTO ce_exams (name, description, target_class, duration, passing_score, active) VALUES (?, ?, ?, ?, ?, 1)",
            (name, description, target_class, duration, passing_score),
        )
        ce_id = int(cur.lastrowid)
        ce_sec_id = None
        if _table_exists(conn, "ce_sections"):
            scur = conn.execute(
                "INSERT INTO ce_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)",
                (ce_id,),
            )
            ce_sec_id = int(scur.lastrowid)
        _write_audit(conn, actor, f"Created Common Entrance exam '{name}' (#{ce_id}) for {target_class}")
        conn.commit()
        return {
            "ok": True,
            "created_ce_exam_id": ce_id,
            "created_ce_section_id": ce_sec_id,
            "exam_name": name,
            "href": "/admin/common-entrance",
            "message": f"Created Common Entrance exam '{name}' for {target_class} ({duration} min, Section A).",
            "undo_payload": sign_copilot_undo_payload(secret, actor, action_type, {"ce_exam_id": ce_id}),
            "refresh_hint": "common_entrance",
        }

    if action_type == "toggle_ce_exam_active":
        if actor.role != "admin":
            raise PermissionError("Common Entrance management requires School Administrator access.")
        if not _table_exists(conn, "ce_exams"):
            raise ValueError("Common Entrance module is not initialized in this database.")
        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, up)
            ce_id = _require_int(up.get("ce_exam_id"), "ce_exam_id")
            prev = 1 if _parse_bool(up.get("prev_active"), True) else 0
            conn.execute("UPDATE ce_exams SET active = ? WHERE id = ?", (prev, ce_id))
            _write_audit(conn, actor, f"Undid Common Entrance status toggle on #{ce_id}")
            conn.commit()
            return {"ok": True, "message": f"Restored Common Entrance exam status to {'active' if prev else 'inactive'}.", "refresh_hint": "common_entrance"}
        row = None
        if params.get("ce_exam_id"):
            row = conn.execute("SELECT * FROM ce_exams WHERE id = ?", (_require_int(params["ce_exam_id"], "ce_exam_id"),)).fetchone()
        elif params.get("ce_exam_name") or params.get("exam_name"):
            en = str(params.get("ce_exam_name") or params.get("exam_name") or "").strip()
            row = conn.execute("SELECT * FROM ce_exams WHERE lower(name) = lower(?) OR lower(name) LIKE lower(?) LIMIT 1", (en, f"%{en}%")).fetchone()
        if not row:
            raise ValueError("Common Entrance exam not found.")
        ce = dict(row)
        ce_id = int(ce["id"])
        prev = int(ce.get("active") or 0)
        target = 1 if _parse_bool(params.get("active"), not bool(prev)) else 0
        conn.execute("UPDATE ce_exams SET active = ? WHERE id = ?", (target, ce_id))
        _write_audit(conn, actor, f"{'Activated' if target else 'Stopped'} Common Entrance exam '{ce['name']}' (#{ce_id})")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": ce_id,
            "exam_name": str(ce["name"]),
            "message": f"{'Activated' if target else 'Stopped'} Common Entrance exam '{ce['name']}'.",
            "undo_payload": sign_copilot_undo_payload(secret, actor, action_type, {"ce_exam_id": ce_id, "prev_active": prev}),
            "refresh_hint": "common_entrance",
        }

    if action_type == "rename_ce_section":
        if actor.role != "admin":
            raise PermissionError("Common Entrance management requires School Administrator access.")
        if not _table_exists(conn, "ce_sections"):
            raise ValueError("Common Entrance sections table is not initialized.")
        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, up)
            sid = _require_int(up.get("section_id"), "section_id")
            prev_name = str(up.get("prev_name") or "").strip()
            conn.execute("UPDATE ce_sections SET section_name = ? WHERE id = ?", (prev_name, sid))
            _write_audit(conn, actor, f"Undid Common Entrance section rename back to '{prev_name}'")
            conn.commit()
            return {"ok": True, "updated_section_id": sid, "updated_section_name": prev_name, "message": f"Restored section name to '{prev_name}'.", "refresh_hint": "common_entrance"}
        ce_row = None
        if params.get("ce_exam_id"):
            ce_row = conn.execute("SELECT * FROM ce_exams WHERE id = ?", (_require_int(params["ce_exam_id"], "ce_exam_id"),)).fetchone()
        elif params.get("ce_exam_name") or params.get("exam_name"):
            en = str(params.get("ce_exam_name") or params.get("exam_name") or "").strip()
            ce_row = conn.execute("SELECT * FROM ce_exams WHERE lower(name) = lower(?) OR lower(name) LIKE lower(?) LIMIT 1", (en, f"%{en}%")).fetchone()
        if not ce_row:
            raise ValueError("Common Entrance exam not found.")
        ce_id = int(ce_row["id"])
        secs = [dict(r) for r in conn.execute("SELECT * FROM ce_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC", (ce_id,)).fetchall()]
        sec = None
        if params.get("section_id"):
            sid_q = _require_int(params["section_id"], "section_id")
            sec = next((s for s in secs if int(s["id"]) == sid_q), None)
        elif params.get("section_name"):
            sn_q = str(params["section_name"]).strip().lower()
            sec = next((s for s in secs if str(s.get("section_name") or "").strip().lower() == sn_q), None) or next(
                (s for s in secs if sn_q in str(s.get("section_name") or "").strip().lower()), None
            )
        elif len(secs) == 1:
            sec = secs[0]
        if not sec:
            raise ValueError("Common Entrance section not found.")
        new_name = str(params.get("new_name") or "").strip()[:100]
        if not new_name:
            raise ValueError("Provide a new section name.")
        old_name = str(sec["section_name"])
        sid = int(sec["id"])
        conn.execute("UPDATE ce_sections SET section_name = ? WHERE id = ? AND exam_id = ?", (new_name, sid, ce_id))
        _write_audit(conn, actor, f"Renamed CE section '{old_name}' to '{new_name}' in '{ce_row['name']}'")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": ce_id,
            "exam_name": str(ce_row["name"]),
            "updated_section_id": sid,
            "updated_section_name": new_name,
            "message": f"Renamed '{old_name}' to '{new_name}' in Common Entrance exam '{ce_row['name']}'.",
            "undo_payload": sign_copilot_undo_payload(secret, actor, action_type, {"section_id": sid, "prev_name": old_name}),
            "refresh_hint": "common_entrance",
        }

    if action_type == "create_question_group":
        from cognitara.services.copilot_schemas import normalize_question_group_type

        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, undo_payload)
            gid = _require_int(undo_payload.get("group_id"), "group_id")
            eid = _require_int(undo_payload.get("exam_id"), "exam_id")
            _resolve_exam_for_actor(conn, actor, exam_id=eid)
            prev_links = undo_payload.get("prev_links") if isinstance(undo_payload.get("prev_links"), list) else []
            q_cols = _table_columns(conn, "questions")
            if "group_id" in q_cols:
                for lnk in prev_links[:100]:
                    qid = _require_int(lnk.get("question_id"), "question_id")
                    prev_g = lnk.get("prev_group_id")
                    conn.execute("UPDATE questions SET group_id = ? WHERE id = ? AND exam_id = ?", (prev_g, qid, eid))
                conn.execute("UPDATE questions SET group_id = NULL WHERE group_id = ? AND exam_id = ?", (gid, eid))
            if _table_exists(conn, "exam_question_groups"):
                conn.execute("DELETE FROM exam_question_groups WHERE id = ? AND exam_id = ?", (gid, eid))
            _write_audit(conn, actor, f"Undid question group #{gid} in exam #{eid}")
            conn.commit()
            return {"ok": True, "message": "Removed question group and unlinked its questions.", "refresh_hint": "questions"}

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        ename = str(ex.get("name") or f"Exam #{eid}")
        sec = None
        if params.get("section_id"):
            sid_q = _require_int(params.get("section_id"), "section_id")
            sec = conn.execute("SELECT id, section_name FROM exam_sections WHERE id = ? AND exam_id = ?", (sid_q, eid)).fetchone()
        elif params.get("section_name"):
            sn_q = str(params.get("section_name") or "").strip().lower()
            secs = conn.execute("SELECT id, section_name FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC", (eid,)).fetchall()
            sec = next((s for s in secs if str(s["section_name"] or "").strip().lower() == sn_q), None)
        else:
            sec = conn.execute("SELECT id, section_name FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC LIMIT 1", (eid,)).fetchone()
        if not sec:
            raise ValueError(f"Could not find target section inside '{ename}'.")
        sid = int(sec["id"])
        sname = str(sec["section_name"] or "Section A")

        gname = str(params.get("group_name") or "").strip()[:140]
        if not gname:
            raise ValueError("Provide a group_name for the comprehension passage or question group.")
        gtype = normalize_question_group_type(params.get("group_type") or "comprehension")
        gcontent = str(params.get("group_content") or "").strip()[:8000]
        ginstr = str(params.get("instruction_text") or "").strip()[:1000]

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
        max_ord = int(
            conn.execute("SELECT COALESCE(MAX(display_order), 0) FROM exam_question_groups WHERE exam_id = ? AND section_id = ?", (eid, sid)).fetchone()[0]
            or 0
        )
        cur = conn.execute(
            "INSERT INTO exam_question_groups (exam_id, section_id, group_name, group_type, group_content, instruction_text, display_order) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (eid, sid, gname, gtype, gcontent, ginstr, max_ord + 1),
        )
        gid = int(cur.lastrowid)

        raw_qids = params.get("question_ids") if isinstance(params.get("question_ids"), list) else []
        prev_links: List[Dict[str, Any]] = []
        linked_cnt = 0
        if raw_qids and "group_id" in _table_columns(conn, "questions"):
            for rqid in raw_qids[:100]:
                qid = _require_int(rqid, "question_id")
                qrow = conn.execute("SELECT id, group_id FROM questions WHERE id = ? AND exam_id = ?", (qid, eid)).fetchone()
                if not qrow:
                    continue
                prev_links.append({"question_id": qid, "prev_group_id": qrow["group_id"]})
                conn.execute("UPDATE questions SET group_id = ? WHERE id = ? AND exam_id = ?", (gid, qid, eid))
                linked_cnt += 1

        _write_audit(conn, actor, f"Created {gtype} group '{gname}' (#{gid}) in '{ename}' (linked {linked_cnt} question(s))")
        conn.commit()
        return {
            "ok": True,
            "exam_id": eid,
            "exam_name": ename,
            "section_id": sid,
            "section_name": sname,
            "created_group_id": gid,
            "group_name": gname,
            "group_type": gtype,
            "linked_count": linked_cnt,
            "message": f"Created {gtype} group '{gname}' in '{ename}' ({sname})" + (f" and linked {linked_cnt} question(s)." if linked_cnt else "."),
            "undo_payload": sign_copilot_undo_payload(secret, actor, action_type, {"exam_id": eid, "group_id": gid, "prev_links": prev_links}),
            "refresh_hint": "questions",
        }

    if action_type == "move_questions_between_sections":
        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, undo_payload)
            eid = _require_int(undo_payload.get("exam_id"), "exam_id")
            _resolve_exam_for_actor(conn, actor, exam_id=eid)
            prev_map = undo_payload.get("prev_sections") if isinstance(undo_payload.get("prev_sections"), list) else []
            restored = 0
            for item in prev_map[:100]:
                qid = _require_int(item.get("question_id"), "question_id")
                prev_sid = _require_int(item.get("prev_section_id"), "prev_section_id")
                conn.execute("UPDATE questions SET section_id = ? WHERE id = ? AND exam_id = ?", (prev_sid, qid, eid))
                restored += 1
            _write_audit(conn, actor, f"Undid moving {restored} question(s) in exam #{eid}")
            conn.commit()
            return {"ok": True, "restored_count": restored, "message": f"Moved {restored} question(s) back to their original section(s).", "refresh_hint": "questions"}

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        ename = str(ex.get("name") or f"Exam #{eid}")
        target_sec = None
        if params.get("target_section_id"):
            tsid = _require_int(params.get("target_section_id"), "target_section_id")
            target_sec = conn.execute("SELECT id, section_name FROM exam_sections WHERE id = ? AND exam_id = ?", (tsid, eid)).fetchone()
        elif params.get("target_section_name"):
            tsn = str(params.get("target_section_name") or "").strip().lower()
            secs = conn.execute("SELECT id, section_name FROM exam_sections WHERE exam_id = ?", (eid,)).fetchall()
            target_sec = next((s for s in secs if str(s["section_name"] or "").strip().lower() == tsn), None)
        if not target_sec:
            raise ValueError(f"Target section not found inside '{ename}'.")
        dest_sid = int(target_sec["id"])
        dest_sname = str(target_sec["section_name"] or "Section")

        raw_qids = params.get("question_ids") if isinstance(params.get("question_ids"), list) else []
        if not raw_qids:
            raise ValueError("Specify at least one question_id to move.")
        prev_sections: List[Dict[str, int]] = []
        moved = 0
        for rqid in raw_qids[:100]:
            qid = _require_int(rqid, "question_id")
            qrow = conn.execute("SELECT id, section_id FROM questions WHERE id = ? AND exam_id = ?", (qid, eid)).fetchone()
            if not qrow:
                continue
            prev_sid = int(qrow["section_id"] or 0)
            if prev_sid == dest_sid:
                continue
            prev_sections.append({"question_id": qid, "prev_section_id": prev_sid})
            conn.execute("UPDATE questions SET section_id = ? WHERE id = ? AND exam_id = ?", (dest_sid, qid, eid))
            moved += 1
        if moved == 0:
            raise ValueError("No matching questions needed to be moved to that section.")

        _write_audit(conn, actor, f"Moved {moved} question(s) to '{dest_sname}' in '{ename}' (#{eid})")
        conn.commit()
        return {
            "ok": True,
            "exam_id": eid,
            "exam_name": ename,
            "section_id": dest_sid,
            "section_name": dest_sname,
            "moved_count": moved,
            "message": f"Moved {moved} question(s) to '{dest_sname}' in '{ename}'.",
            "undo_payload": sign_copilot_undo_payload(secret, actor, action_type, {"exam_id": eid, "prev_sections": prev_sections}),
            "refresh_hint": "questions",
        }

    if action_type == "delete_exam_questions":
        from cognitara.services.copilot_memory import consume_undo_snapshot, save_undo_snapshot

        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, undo_payload)
            eid = _require_int(undo_payload.get("exam_id"), "exam_id")
            snap_id = str(undo_payload.get("snapshot_id") or "").strip()
            ex = _resolve_exam_for_actor(conn, actor, exam_id=eid)
            snap = consume_undo_snapshot(conn, actor, snap_id, action_type) if snap_id else None
            rows_to_restore = list(snap.get("rows") or []) if isinstance(snap, dict) else []
            if not rows_to_restore:
                raise ValueError("Undo snapshot expired or was already restored.")
            q_cols = _table_columns(conn, "questions")
            restored = 0
            for r in rows_to_restore:
                if not isinstance(r, dict):
                    continue
                cols = [k for k in r.keys() if k in q_cols and k != "id"]
                vals = [r[k] for k in cols]
                ph = ",".join("?" for _ in cols)
                conn.execute(f"INSERT INTO questions ({', '.join(cols)}) VALUES ({ph})", vals)
                restored += 1
            _write_audit(conn, actor, f"Restored {restored} deleted question(s) into '{ex['name']}' (#{eid})")
            conn.commit()
            return {
                "ok": True,
                "exam_id": eid,
                "exam_name": str(ex.get("name") or ""),
                "restored_count": restored,
                "message": f"Restored {restored} deleted question(s) into '{ex['name']}'.",
                "refresh_hint": "questions",
            }

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        ename = str(ex.get("name") or f"Exam #{eid}")
        # Builder Check #2: strictly block if ANY attempt (live OR completed) exists!
        if _table_exists(conn, "scores"):
            att_cnt = int(conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ?", (eid,)).fetchone()[0] or 0)
            if att_cnt > 0:
                raise ValueError(
                    f"Cannot delete questions from '{ename}' because {att_cnt} student attempt(s) already exist. "
                    "Duplicate the exam instead to edit a clean copy."
                )

        raw_qids = params.get("question_ids") if isinstance(params.get("question_ids"), list) else []
        qids = [_require_int(x, "question_id") for x in raw_qids[:100]]
        if not qids:
            raise ValueError("Specify at least one question_id to delete.")
        ph = ",".join("?" for _ in qids)
        rows = conn.execute(f"SELECT * FROM questions WHERE exam_id = ? AND id IN ({ph})", [eid] + qids).fetchall()
        if not rows:
            raise ValueError(f"None of those question IDs belong to '{ename}'.")
        snap_rows = [dict(r) for r in rows]
        del_ids = [int(r["id"]) for r in rows]
        snap_id = save_undo_snapshot(conn, actor, action_type, {"exam_id": eid, "rows": snap_rows})
        dph = ",".join("?" for _ in del_ids)
        if _table_exists(conn, "exam_question_responses"):
            conn.execute(f"DELETE FROM exam_question_responses WHERE question_id IN ({dph})", del_ids)
        conn.execute(f"DELETE FROM questions WHERE exam_id = ? AND id IN ({dph})", [eid] + del_ids)
        _write_audit(conn, actor, f"Deleted {len(del_ids)} question(s) from un-attempted exam '{ename}' (#{eid})")
        conn.commit()
        return {
            "ok": True,
            "exam_id": eid,
            "exam_name": ename,
            "deleted_count": len(del_ids),
            "message": f"Deleted {len(del_ids)} question(s) from '{ename}'. You can Undo within 30 minutes.",
            "undo_payload": sign_copilot_undo_payload(secret, actor, action_type, {"exam_id": eid, "snapshot_id": snap_id, "count": len(del_ids)}),
            "refresh_hint": "questions",
        }

    if action_type == "update_grading_scale":
        if actor.role != "admin":
            raise PermissionError("Updating grading scales requires School Administrator access.")
        from cognitara.services.copilot_schemas import GRADING_SCALE_PRESETS, validate_grading_rules_contiguous

        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, undo_payload)
            prev_sid = undo_payload.get("prev_active_scheme_id")
            created_sid = undo_payload.get("created_scheme_id")
            if prev_sid is not None and _table_exists(conn, "school_settings") and "active_grading_scheme_id" in _table_columns(conn, "school_settings"):
                conn.execute("UPDATE school_settings SET active_grading_scheme_id = ? WHERE id = 1", (int(prev_sid),))
            if created_sid is not None and _table_exists(conn, "grading_schemes"):
                if _table_exists(conn, "grading_scheme_rules"):
                    conn.execute("DELETE FROM grading_scheme_rules WHERE scheme_id = ?", (int(created_sid),))
                conn.execute("DELETE FROM grading_schemes WHERE id = ?", (int(created_sid),))
            _write_audit(conn, actor, f"Undid grading scale update (restored scheme #{prev_sid})")
            conn.commit()
            return {"ok": True, "message": "Restored the previous active school grading scale.", "refresh_hint": "settings"}

        preset_key = str(params.get("preset") or "").strip().lower().replace("-", "_")
        if preset_key:
            preset = GRADING_SCALE_PRESETS.get(preset_key)
            if not preset:
                raise ValueError(f"Unknown grading preset '{preset_key}'. Choose one of: waec, standard_af, igcse.")
            scheme_name = str(params.get("scheme_name") or preset["name"]).strip()[:100]
            scheme_desc = str(preset.get("description") or "").strip()[:240]
            raw_rules = preset["rules"]
        else:
            scheme_name = str(params.get("scheme_name") or "Custom Grading Scale").strip()[:100]
            scheme_desc = str(params.get("description") or "Custom contiguous 0-100 grading scale").strip()[:240]
            raw_rules = params.get("rules")

        ok_rules, err_msg, clean_rules = validate_grading_rules_contiguous(raw_rules)
        if not ok_rules:
            raise ValueError(err_msg)

        prev_active_id = None
        if _table_exists(conn, "school_settings") and "active_grading_scheme_id" in _table_columns(conn, "school_settings"):
            srow = conn.execute("SELECT active_grading_scheme_id FROM school_settings WHERE id = 1").fetchone()
            if srow and srow["active_grading_scheme_id"] is not None:
                prev_active_id = int(srow["active_grading_scheme_id"])

        created_scheme_id = None
        target_scheme_id = None
        if _table_exists(conn, "grading_schemes"):
            existing = conn.execute(
                "SELECT id FROM grading_schemes WHERE LOWER(name) = LOWER(?) AND scheme_type = 'school' LIMIT 1",
                (scheme_name,),
            ).fetchone()
            if existing and preset_key:
                target_scheme_id = int(existing["id"])
            else:
                cur_sc = conn.execute(
                    "INSERT INTO grading_schemes (name, description, scheme_type, is_default) VALUES (?, ?, 'school', 0)",
                    (scheme_name, scheme_desc),
                )
                target_scheme_id = int(cur_sc.lastrowid)
                created_scheme_id = target_scheme_id
                if _table_exists(conn, "grading_scheme_rules"):
                    for r in clean_rules:
                        conn.execute(
                            "INSERT INTO grading_scheme_rules (scheme_id, grade_label, min_percentage, max_percentage, grade_point, remark, badge_color, display_order) "
                            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                            (
                                target_scheme_id,
                                r["grade_label"],
                                r["min_percentage"],
                                r["max_percentage"],
                                r["grade_point"],
                                r["remark"],
                                r["badge_color"],
                                r["display_order"],
                            ),
                        )
            if _table_exists(conn, "school_settings") and "active_grading_scheme_id" in _table_columns(conn, "school_settings"):
                conn.execute("UPDATE school_settings SET active_grading_scheme_id = ? WHERE id = 1", (target_scheme_id,))

        _write_audit(conn, actor, f"Updated active school grading scale to '{scheme_name}' (future attempts only)")
        conn.commit()
        return {
            "ok": True,
            "scheme_id": target_scheme_id,
            "scheme_name": scheme_name,
            "tier_count": len(clean_rules),
            "message": f"Switched active grading scale to '{scheme_name}' ({len(clean_rules)} tiers). Applies to future exam attempts only.",
            "undo_payload": sign_copilot_undo_payload(
                secret,
                actor,
                action_type,
                {"prev_active_scheme_id": prev_active_id, "created_scheme_id": created_scheme_id},
            ),
            "refresh_hint": "settings",
        }

    if action_type == "attach_question_diagram":
        import os as _os
        import uuid as _uuid
        from cognitara.services.copilot_diagrams import render_stem_diagram_png_data_uri, validate_png_data_uri
        from cognitara.services.copilot_memory import consume_undo_snapshot, save_undo_snapshot

        def _images_dir() -> str:
            env_dir = str(_os.environ.get("COGNITARA_STATIC_IMAGES_DIR") or "").strip()
            if env_dir:
                return env_dir
            return _os.path.join(_os.getcwd(), "static", "images")

        if undo:
            verify_copilot_undo_payload(secret, actor, action_type, undo_payload)
            eid = _require_int(undo_payload.get("exam_id"), "exam_id")
            qid = _require_int(undo_payload.get("question_id"), "question_id")
            prev_img = str(undo_payload.get("prev_image") or "")
            created_fname = str(undo_payload.get("created_filename") or "")
            snap_id = str(undo_payload.get("snapshot_id") or "").strip()
            prev_img_data = ""
            if snap_id:
                snap = consume_undo_snapshot(conn, actor, snap_id, action_type)
                if isinstance(snap, dict):
                    prev_img_data = str(snap.get("prev_image_data") or "")
            _resolve_exam_for_actor(conn, actor, exam_id=eid)
            q_cols = _table_columns(conn, "questions")
            if "image" in q_cols:
                conn.execute("UPDATE questions SET image = ? WHERE id = ? AND exam_id = ?", (prev_img, qid, eid))
            if "image_data" in q_cols:
                conn.execute("UPDATE questions SET image_data = ? WHERE id = ? AND exam_id = ?", (prev_img_data, qid, eid))
            if created_fname and created_fname.startswith("copilot_diag_") and created_fname.endswith(".png"):
                try:
                    fpath = _os.path.join(_images_dir(), _os.path.basename(created_fname))
                    if _os.path.isfile(fpath):
                        _os.remove(fpath)
                except Exception:
                    pass
            _write_audit(conn, actor, f"Undid diagram attachment on question #{qid} in exam #{eid}")
            conn.commit()
            return {"ok": True, "message": f"Restored previous image on question #{qid}.", "refresh_hint": "questions"}

        ex = _resolve_exam_for_actor(conn, actor, exam_id=params.get("exam_id"), exam_name=params.get("exam_name"))
        eid = int(ex["id"])
        ename = str(ex.get("name") or f"Exam #{eid}")
        qid = _require_int(params.get("question_id"), "question_id")
        q_cols = _table_columns(conn, "questions")
        img_col_sel = ", COALESCE(image, '') AS image" if "image" in q_cols else ", '' AS image"
        img_data_sel = ", COALESCE(image_data, '') AS image_data" if "image_data" in q_cols else ", '' AS image_data"
        qrow = conn.execute(f"SELECT id{img_col_sel}{img_data_sel} FROM questions WHERE id = ? AND exam_id = ?", (qid, eid)).fetchone()
        if not qrow:
            raise ValueError(f"Question #{qid} does not belong to '{ename}'.")
        prev_img = str(qrow["image"] or "")
        prev_img_data = str(qrow["image_data"] or "")

        raw_img = str(params.get("image_data") or "").strip()
        if raw_img:
            png_bytes = validate_png_data_uri(raw_img)
            clean_data_uri = raw_img
        elif params.get("diagram_type"):
            clean_data_uri = render_stem_diagram_png_data_uri(
                str(params.get("diagram_type") or "coordinate_graph"),
                str(params.get("title") or "STEM Diagram"),
                params.get("spec") if isinstance(params.get("spec"), dict) else {},
            )
            png_bytes = validate_png_data_uri(clean_data_uri)
        else:
            raise ValueError("Provide a PNG image_data URI or a diagram_type/spec to attach.")

        img_dir = _images_dir()
        _os.makedirs(img_dir, exist_ok=True)
        fname = f"copilot_diag_{_uuid.uuid4().hex[:12]}.png"
        fpath = _os.path.join(img_dir, fname)
        with open(fpath, "wb") as fh:
            fh.write(png_bytes)

        snap_id = save_undo_snapshot(conn, actor, action_type, {"prev_image_data": prev_img_data})
        if "image" in q_cols:
            conn.execute("UPDATE questions SET image = ? WHERE id = ? AND exam_id = ?", (fname, qid, eid))
        if "image_data" in q_cols:
            conn.execute("UPDATE questions SET image_data = ? WHERE id = ? AND exam_id = ?", (clean_data_uri, qid, eid))

        _write_audit(conn, actor, f"Attached PNG STEM diagram '{fname}' to question #{qid} in '{ename}'")
        conn.commit()
        return {
            "ok": True,
            "exam_id": eid,
            "exam_name": ename,
            "question_id": qid,
            "image_filename": fname,
            "message": f"Attached PNG diagram to question #{qid} in '{ename}'.",
            "undo_payload": sign_copilot_undo_payload(
                secret,
                actor,
                action_type,
                {"exam_id": eid, "question_id": qid, "prev_image": prev_img, "created_filename": fname, "snapshot_id": snap_id},
            ),
            "refresh_hint": "questions",
        }

    if action_type == "teacher_register_student":
        if actor.role != "teacher":
            raise PermissionError("teacher_register_student is a Teacher workflow. Administrators should use create_student.")
        if undo:
            verify_copilot_undo_payload(secret, actor, "teacher_register_student", undo_payload)
            target_table = str(undo_payload.get("target_table") or "").strip()
            rec_id = _require_int(undo_payload.get("record_id"), "record_id")
            uname = str(undo_payload.get("username") or "").strip()
            if target_table == "pending_registrations":
                conn.execute(
                    "DELETE FROM pending_registrations WHERE id = ? AND registered_by_teacher_id = ?",
                    (rec_id, int(actor.user_id)),
                )
            elif target_table == "students":
                if _table_exists(conn, "scores"):
                    att = int(conn.execute("SELECT COUNT(*) FROM scores WHERE student_id = ?", (rec_id,)).fetchone()[0] or 0)
                    if att > 0:
                        raise ValueError("Cannot undo student registration because this student already has exam attempts.")
                conn.execute(
                    "DELETE FROM students WHERE id = ? AND registered_by_teacher_id = ?",
                    (rec_id, int(actor.user_id)),
                )
            else:
                raise ValueError("Invalid undo target for teacher_register_student.")
            _write_audit(conn, actor, f"Undid teacher student registration '@{uname}' (#{rec_id})")
            conn.commit()
            return {
                "ok": True,
                "undone": True,
                "message": f"Removed registered student @{uname}.",
                "refresh_hint": "students",
            }

        from cognitara.services.teacher_enrollment import register_student_as_teacher

        t_row = conn.execute("SELECT * FROM teachers WHERE id = ?", (int(actor.user_id),)).fetchone()
        if not t_row:
            raise PermissionError("Teacher account not found.")
        payload = {
            "full_name": params.get("full_name"),
            "username": params.get("username"),
            "password": params.get("password"),
            "student_class": params.get("class_name") or params.get("student_class") or params.get("class"),
            "specialisation": params.get("specialisation"),
            "email": params.get("email"),
        }
        res = register_student_as_teacher(conn, t_row, payload)
        if not res.get("ok"):
            if int(res.get("status_code") or 400) == 403:
                raise PermissionError(str(res.get("error") or "Student registration is not permitted."))
            raise ValueError(str(res.get("error") or "Could not register student."))
        conn.commit()
        target_table = "pending_registrations" if res.get("status") == "pending" else "students"
        rec_id = int(res.get("pending_id") if target_table == "pending_registrations" else res.get("student_id"))
        return {
            **res,
            "undo_payload": sign_copilot_undo_payload(
                secret,
                actor,
                "teacher_register_student",
                {"target_table": target_table, "record_id": rec_id, "username": res.get("username")},
            ),
            "refresh_hint": "students",
        }

    if action_type == "bulk_update_question_difficulty":
        from cognitara.services.question_balancer import normalize_balance_mode, normalize_difficulty, normalize_mix

        q_cols = _table_columns(conn, "questions")
        e_cols = _table_columns(conn, "exams")
        if undo:
            from cognitara.services.copilot_memory import consume_undo_snapshot

            verify_copilot_undo_payload(secret, actor, "bulk_update_question_difficulty", undo_payload)
            eid = _require_int(undo_payload.get("exam_id"), "exam_id")
            ex = _resolve_exam_for_actor(conn, actor, exam_id=eid, min_role="editor")
            snap_id = str(undo_payload.get("snapshot_id") or "").strip()
            snap = consume_undo_snapshot(conn, actor, snap_id, "bulk_update_question_difficulty") if snap_id else None
            prev_qs = snap.get("prev_questions") if isinstance(snap, dict) else undo_payload.get("prev_questions")
            prev_qs = prev_qs if isinstance(prev_qs, list) else []
            restored = 0
            if "difficulty" in q_cols:
                for item in prev_qs:
                    if isinstance(item, dict) and item.get("id") is not None:
                        conn.execute(
                            "UPDATE questions SET difficulty = ? WHERE id = ? AND exam_id = ?",
                            (normalize_difficulty(item.get("difficulty")), int(item["id"]), eid),
                        )
                        restored += 1
            prev_bal = undo_payload.get("prev_exam_balance")
            if isinstance(prev_bal, dict) and "difficulty_balance_mode" in e_cols:
                conn.execute(
                    "UPDATE exams SET difficulty_balance_mode = ?, difficulty_mix_easy = ?, difficulty_mix_medium = ?, difficulty_mix_hard = ? WHERE id = ?",
                    (
                        normalize_balance_mode(prev_bal.get("mode")),
                        int(prev_bal.get("easy", 30)),
                        int(prev_bal.get("medium", 50)),
                        int(prev_bal.get("hard", 20)),
                        eid,
                    ),
                )
            _write_audit(conn, actor, f"Undid difficulty update on '{ex['name']}' ({restored} question(s))")
            conn.commit()
            return {
                "ok": True,
                "undone": True,
                "exam_id": eid,
                "restored_questions": restored,
                "message": f"Restored previous difficulty tags and balance settings on '{ex['name']}'.",
                "refresh_hint": "questions",
            }

        ex = _resolve_exam_for_actor(
            conn,
            actor,
            exam_id=params.get("exam_id"),
            exam_name=params.get("exam_name"),
            min_role="editor",
        )
        eid = int(ex["id"])
        ename = str(ex["name"])
        prev_qs: List[Dict[str, Any]] = []
        target_updates: List[Tuple[int, str]] = []

        raw_updates = params.get("updates") if isinstance(params.get("updates"), list) else []
        if raw_updates:
            for item in raw_updates[:300]:
                if not isinstance(item, dict):
                    continue
                qid = _require_int(item.get("question_id") or item.get("id"), "question_id")
                raw_diff = str(item.get("difficulty") or "").strip().lower()
                if raw_diff not in ("easy", "medium", "hard"):
                    raise ValueError(f"Invalid difficulty '{raw_diff}'. Choose 'easy', 'medium', or 'hard'.")
                target_updates.append((qid, normalize_difficulty(raw_diff)))
        elif params.get("default_difficulty") is not None:
            raw_def = str(params.get("default_difficulty") or "").strip().lower()
            if raw_def not in ("easy", "medium", "hard"):
                raise ValueError(f"Invalid default_difficulty '{raw_def}'. Choose 'easy', 'medium', or 'hard'.")
            norm_def = normalize_difficulty(raw_def)
            if isinstance(params.get("question_ids"), list) and params["question_ids"]:
                for rid in params["question_ids"][:300]:
                    target_updates.append((_require_int(rid, "question_id"), norm_def))
            elif params.get("section_id") or params.get("section_name"):
                sec_id = None
                if params.get("section_id"):
                    sec_id = _require_int(params.get("section_id"), "section_id")
                else:
                    srow = conn.execute(
                        "SELECT id FROM exam_sections WHERE exam_id = ? AND LOWER(section_name) = LOWER(?)",
                        (eid, str(params.get("section_name") or "").strip()),
                    ).fetchone()
                    if not srow:
                        raise ValueError("Target section was not found in this exam.")
                    sec_id = int(srow["id"])
                for qrow in conn.execute("SELECT id FROM questions WHERE exam_id = ? AND section_id = ?", (eid, sec_id)).fetchall():
                    target_updates.append((int(qrow["id"]), norm_def))
            else:
                for qrow in conn.execute("SELECT id FROM questions WHERE exam_id = ?", (eid,)).fetchall():
                    target_updates.append((int(qrow["id"]), norm_def))

        has_bal_update = any(
            params.get(k) is not None
            for k in ("difficulty_balance_mode", "difficulty_mix_easy", "difficulty_mix_medium", "difficulty_mix_hard")
        )
        if not target_updates and not has_bal_update:
            raise ValueError("Provide question difficulty updates or exam difficulty_balance_mode settings.")

        if target_updates and "difficulty" in q_cols:
            dedup: Dict[int, str] = {}
            for qid, diff in target_updates:
                dedup[qid] = diff
            for qid, diff in dedup.items():
                qrow = conn.execute("SELECT id, difficulty FROM questions WHERE id = ? AND exam_id = ?", (qid, eid)).fetchone()
                if not qrow:
                    raise ValueError(f"Question #{qid} does not belong to '{ename}'.")
                prev_qs.append({"id": qid, "difficulty": normalize_difficulty(qrow["difficulty"])})
                conn.execute("UPDATE questions SET difficulty = ? WHERE id = ? AND exam_id = ?", (diff, qid, eid))

        prev_exam_balance = None
        cur_mode = normalize_balance_mode(ex.get("difficulty_balance_mode"))
        cur_e = int(ex.get("difficulty_mix_easy") if ex.get("difficulty_mix_easy") is not None else 30)
        cur_m = int(ex.get("difficulty_mix_medium") if ex.get("difficulty_mix_medium") is not None else 50)
        cur_h = int(ex.get("difficulty_mix_hard") if ex.get("difficulty_mix_hard") is not None else 20)
        new_mode, new_e, new_m, new_h = cur_mode, cur_e, cur_m, cur_h

        if has_bal_update and "difficulty_balance_mode" in e_cols:
            prev_exam_balance = {"mode": cur_mode, "easy": cur_e, "medium": cur_m, "hard": cur_h}
            if params.get("difficulty_balance_mode") is not None:
                raw_m = str(params.get("difficulty_balance_mode") or "").strip().lower()
                if raw_m not in ("balanced_auto", "custom_mix", "off"):
                    raise ValueError("difficulty_balance_mode must be 'balanced_auto', 'custom_mix', or 'off'.")
                new_mode = normalize_balance_mode(raw_m)
            e_in = int(params["difficulty_mix_easy"]) if params.get("difficulty_mix_easy") is not None else cur_e
            m_in = int(params["difficulty_mix_medium"]) if params.get("difficulty_mix_medium") is not None else cur_m
            h_in = int(params["difficulty_mix_hard"]) if params.get("difficulty_mix_hard") is not None else cur_h
            if new_mode == "custom_mix" and (e_in + m_in + h_in) != 100:
                raise ValueError("Custom difficulty mix percentages (easy + medium + hard) must total 100%.")
            new_e, new_m, new_h = normalize_mix(e_in, m_in, h_in)
            conn.execute(
                "UPDATE exams SET difficulty_balance_mode = ?, difficulty_mix_easy = ?, difficulty_mix_medium = ?, difficulty_mix_hard = ? WHERE id = ?",
                (new_mode, new_e, new_m, new_h, eid),
            )

        undo_data: Dict[str, Any] = {"exam_id": eid, "prev_exam_balance": prev_exam_balance}
        if len(prev_qs) > 40:
            undo_data["snapshot_id"] = save_undo_snapshot(conn, actor, action_type, {"prev_questions": prev_qs})
        else:
            undo_data["prev_questions"] = prev_qs

        _write_audit(conn, actor, f"Updated difficulty tags on {len(prev_qs)} question(s) in '{ename}' (mode={new_mode})")
        conn.commit()
        return {
            "ok": True,
            "exam_id": eid,
            "exam_name": ename,
            "updated_questions": len(prev_qs),
            "difficulty_balance_mode": new_mode,
            "difficulty_mix": {"easy": new_e, "medium": new_m, "hard": new_h},
            "message": f"Updated {len(prev_qs)} question difficulty tag(s) on '{ename}' (balance mode: {new_mode}).",
            "undo_payload": sign_copilot_undo_payload(secret, actor, "bulk_update_question_difficulty", undo_data),
            "refresh_hint": "questions",
        }

    if action_type == "create_jamb_cbt_exam":
        if undo:
            verify_copilot_undo_payload(secret, actor, "create_jamb_cbt_exam", undo_payload)
            eid = _require_int(undo_payload.get("exam_id"), "exam_id")
            ename = str(undo_payload.get("exam_name") or f"Exam #{eid}")
            att_cnt = int(
                conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ?", (eid,)).fetchone()[0] or 0
            )
            if att_cnt == 0:
                if _table_exists(conn, "exam_sections"):
                    conn.execute("DELETE FROM exam_sections WHERE exam_id = ?", (eid,))
                conn.execute("DELETE FROM exams WHERE id = ?", (eid,))
                _write_audit(conn, actor, f"Undid JAMB CBT exam creation '{ename}' (deleted)")
                conn.commit()
                return {
                    "ok": True,
                    "message": f"Removed newly created JAMB CBT exam '{ename}'.",
                    "refresh_hint": "exams",
                }
            conn.execute("UPDATE exams SET active = 0, deactivated = 1 WHERE id = ?", (eid,))
            _write_audit(conn, actor, f"Undid JAMB CBT exam creation '{ename}' (deactivated due to active attempts)")
            conn.commit()
            return {
                "ok": True,
                "message": f"Deactivated JAMB CBT exam '{ename}' because student attempts already started.",
                "refresh_hint": "exams",
            }

        if actor.role != "teacher":
            raise PermissionError("Only Teachers can create and assign JAMB CBT exams.")

        from cognitara.services.standardized_exam_engine import (
            assemble_standardized_paper,
            normalize_standardized_config,
        )

        allowed_cls = get_teacher_assigned_classes(conn, actor.user_id)
        target_class = str(params.get("target_class") or params.get("class_name") or params.get("class") or "").strip()
        if not target_class and allowed_cls:
            target_class = allowed_cls[0]
        if not target_class:
            raise ValueError("Target class is required to assign a JAMB CBT exam.")
        if allowed_cls:
            lookup = {c.lower(): c for c in allowed_cls}
            if target_class.lower() not in lookup:
                raise PermissionError(f"You are not assigned to class '{target_class}'.")
            target_class = lookup[target_class.lower()]

        cfg = normalize_standardized_config(params)
        mode_labels = {
            "full_mock": "JAMB UTME Full Mock",
            "subject": f"JAMB {cfg['subjects'][0]['name']} Practice",
            "topic": f"JAMB {cfg['subjects'][0]['name']} Topic Test",
            "custom": "JAMB Custom CBT",
        }
        exam_name = str(params.get("name") or "").strip() or f"{mode_labels.get(cfg['mode'], 'JAMB CBT')} ({target_class})"
        subject_tag = f"JAMB UTME ({len(cfg['subjects'])} Subjects)" if len(cfg["subjects"]) > 1 else cfg["subjects"][0]["name"]
        spec_tag = str(params.get("specialisation_tag") or params.get("specialisation") or "General").strip() or "General"
        active_flag = 1 if _parse_bool(params.get("active"), True) else 0
        max_warnings = max(1, min(20, int(params.get("max_warnings") or 5)))
        res_policy = "withheld" if str(params.get("result_release_policy") or "immediate").strip().lower() == "withheld" else "immediate"
        res_released = 1 if res_policy == "immediate" else 0

        cfg_to_store = dict(cfg)
        if cfg["paper_mode"] == "shared":
            shared_paper = assemble_standardized_paper(cfg)
            if not shared_paper["total_questions"]:
                raise ValueError("No published JAMB questions matched this configuration.")
            cfg_to_store["_shared_paper"] = shared_paper
        else:
            probe = assemble_standardized_paper(cfg, seed="copilot_probe")
            if not probe["total_questions"]:
                raise ValueError("No published JAMB questions matched this configuration.")

        exam_cols = _table_columns(conn, "exams")
        ins_pairs = [
            ("name", exam_name),
            ("class", target_class),
            ("duration", int(cfg["duration_minutes"])),
            ("active", active_flag),
            ("deactivated", 0),
            ("teacher_id", int(actor.user_id)),
            ("subject_tag", subject_tag),
            ("specialisation_tag", spec_tag),
            ("specialisation", spec_tag),
            ("max_warnings", max_warnings),
            ("calculator_type", "basic" if cfg["allow_calculator"] else "none"),
            ("result_release_policy", res_policy),
            ("results_released", res_released),
            ("difficulty_balance_mode", cfg["difficulty_balance_mode"]),
            ("difficulty_mix_easy", int(cfg["difficulty_mix"]["easy"])),
            ("difficulty_mix_medium", int(cfg["difficulty_mix"]["medium"])),
            ("difficulty_mix_hard", int(cfg["difficulty_mix"]["hard"])),
            ("exam_body", cfg["exam_body"]),
            ("std_config_json", json.dumps(cfg_to_store)),
        ]
        cols_ok = [c for c, _ in ins_pairs if c in exam_cols]
        vals_ok = [v for c, v in ins_pairs if c in exam_cols]
        cur = conn.execute(
            f"INSERT INTO exams ({', '.join(cols_ok)}) VALUES ({', '.join(['?'] * len(cols_ok))})",
            tuple(vals_ok),
        )
        new_eid = int(cur.lastrowid)

        if _table_exists(conn, "exam_sections"):
            for idx, s in enumerate(cfg["subjects"], start=1):
                conn.execute(
                    """
                    INSERT INTO exam_sections (exam_id, section_name, section_order, questions_to_show, randomize, active)
                    VALUES (?, ?, ?, ?, ?, 1)
                    """,
                    (new_eid, s["name"], idx, int(s["count"]), 0 if cfg["paper_mode"] == "shared" else 1),
                )

        total_q = sum(int(s["count"]) for s in cfg["subjects"])
        _write_audit(conn, actor, f"Created JAMB CBT exam '{exam_name}' ({cfg['mode']}, {total_q} Qs) for {target_class}")
        conn.commit()
        return {
            "ok": True,
            "exam_id": new_eid,
            "exam_name": exam_name,
            "class_name": target_class,
            "mode": cfg["mode"],
            "duration_minutes": int(cfg["duration_minutes"]),
            "total_questions": total_q,
            "score_scale": int(cfg["score_scale"]),
            "message": f"Created JAMB CBT exam '{exam_name}' for {target_class} ({total_q} questions, {cfg['duration_minutes']} min, /{cfg['score_scale']} UTME scale).",
            "undo_payload": sign_copilot_undo_payload(
                secret, actor, "create_jamb_cbt_exam", {"exam_id": new_eid, "exam_name": exam_name}
            ),
            "refresh_hint": "exams",
        }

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
    *,
    working_state: Optional[Dict[str, Any]] = None,
    memories: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[Dict[str, Any], List[str]]:
    """
    Validate RBAC + resolve target references + verify required fields before staging a confirmation card.
    Raises PermissionError on unauthorized role/scope, MissingActionFieldsError (with .input_card) on missing
    interactive fields, or ValueError on invalid params.
    Returns (enriched_params, suggested_details).
    """
    meta = WRITE_ACTION_SCHEMAS.get(action_type)
    if not meta:
        raise ValueError(f"Unsupported action: {action_type}")
    if actor.role not in meta["roles"]:
        ce_allowed = False
        if actor.role == "teacher":
            from cognitara.services.copilot_schemas import ce_grants_allow_tool
            from cognitara.security.permissions import get_teacher_ce_grants

            ce_allowed = ce_grants_allow_tool(get_teacher_ce_grants(conn, int(actor.user_id)), action_type, is_write=True)
        if not ce_allowed:
            raise PermissionError(f"'{action_type}' requires School Administrator access.")

    p = dict(params or {})
    ws = working_state if isinstance(working_state, dict) else {}
    details: List[str] = []
    _resolve_exam_for_actor = helpers["resolve_exam_for_actor"]
    _get_accessible_exams = helpers["get_accessible_exams"]
    get_teacher_assigned_classes = helpers["get_teacher_assigned_classes"]
    _parse_bool = helpers["parse_bool"]
    _table_exists = helpers["table_exists"]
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

    # Required-field gate with Quick-Form input_card for high-frequency creation/rename forms
    if action_type == "create_exam":
        name_val = str(p.get("name") or "").strip()
        cls_val = str(p.get("class_name") or p.get("class") or "").strip()
        missing = []
        if not name_val:
            missing.append("name")
        if not cls_val:
            # Auto-fill if teacher has strictly 1 assigned class
            c_opts = _load_actor_class_options(conn, actor, helpers)
            if len(c_opts) == 1:
                cls_val = c_opts[0]
                p["class_name"] = cls_val
            else:
                missing.append("class_name")
        if missing:
            icard = build_input_card_for_action(conn, actor, "create_exam", p, helpers=helpers, working_state=ws, memories=memories)
            raise MissingActionFieldsError("Provide an exam name and class to create this exam.", icard or {}, missing)
        p["name"] = name_val[:140]
        p["class_name"] = cls_val[:60]
        if not p.get("duration"):
            p["duration"] = _extract_memory_duration_default(memories)
        details.append(f"Exam: {p['name']} ({p['class_name']})")
        details.append(f"Duration: {p['duration']} min")
        if p.get("subject_tag"):
            details.append(f"Subject: {p['subject_tag']}")
        return p, details

    if action_type == "create_student":
        missing_s = []
        if not str(p.get("full_name") or "").strip():
            missing_s.append("full_name")
        if not str(p.get("username") or "").strip():
            missing_s.append("username")
        if not str(p.get("class_name") or p.get("class") or "").strip():
            missing_s.append("class_name")
        if missing_s:
            icard = build_input_card_for_action(conn, actor, "create_student", p, helpers=helpers, working_state=ws, memories=memories)
            raise MissingActionFieldsError("Provide the student's full name, username, and class.", icard or {}, missing_s)
        p["full_name"] = str(p["full_name"]).strip()[:120]
        p["username"] = str(p["username"]).strip().lower()[:60]
        p["class_name"] = str(p.get("class_name") or p.get("class") or "").strip()[:60]
        details.append(f"Student: {p['full_name']} (@{p['username']}, {p['class_name']})")
        return p, details

    if action_type == "create_teacher":
        missing_t = []
        if not str(p.get("full_name") or "").strip():
            missing_t.append("full_name")
        if not str(p.get("username") or "").strip():
            missing_t.append("username")
        if missing_t:
            icard = build_input_card_for_action(conn, actor, "create_teacher", p, helpers=helpers, working_state=ws, memories=memories)
            raise MissingActionFieldsError("Provide the teacher's full name and username.", icard or {}, missing_t)
        p["full_name"] = str(p["full_name"]).strip()[:120]
        p["username"] = str(p["username"]).strip().lower()[:60]
        cls_raw = p.get("teaching_classes") or p.get("classes") or p.get("assigned_classes")
        if cls_raw:
            p["teaching_classes"] = cls_raw
        cls_disp = ", ".join(cls_raw) if isinstance(cls_raw, list) else str(cls_raw or "").strip()
        details.append(f"Teacher: {p['full_name']} (@{p['username']}{(', ' + cls_disp) if cls_disp else ''})")
        return p, details

    from cognitara.services.copilot_admin_v219 import ADMIN_V219_WRITE_ACTIONS, validate_admin_v219_staged_action

    if action_type in ADMIN_V219_WRITE_ACTIONS:
        adm_v = validate_admin_v219_staged_action(conn, actor, action_type, p, helpers, MissingActionFieldsError)
        if adm_v is not None:
            return adm_v

    # Single-exam targeted actions (with working_state fallback when exam omitted)
    single_exam_actions = (
        "toggle_exam_active",
        "toggle_result_release",
        "update_exam_settings",
        "add_exam_section",
        "rename_exam_section",
        "update_exam_section",
        "delete_exam_section",
        "toggle_section_active",
        "bulk_edit_exam_questions",
        "delete_exam",
        "deactivate_exam",
        "reactivate_exam",
        "reset_student_attempt",
    )
    if action_type in single_exam_actions:
        if not p.get("exam_id") and not p.get("exam_name") and ws.get("active_exam_id"):
            p["exam_id"] = ws["active_exam_id"]
            if ws.get("active_exam_name"):
                p["exam_name"] = ws["active_exam_name"]
        req_role = "editor"
        if action_type == "delete_exam":
            req_role = "owner"
        elif action_type in ("toggle_exam_active", "toggle_result_release", "deactivate_exam", "reactivate_exam", "reset_student_attempt"):
            req_role = "co_teacher"
        if p.get("exam_id") or p.get("exam_name"):
            ex = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"), min_role=req_role)
            p["exam_id"] = int(ex["id"])
            p["exam_name"] = str(ex["name"])
            details.append(f"Exam: {ex['name']} ({ex.get('class') or ''})")
        elif action_type in ("rename_exam_section", "add_exam_section"):
            icard = build_input_card_for_action(conn, actor, action_type, p, helpers=helpers, working_state=ws, memories=memories)
            raise MissingActionFieldsError("Specify which exam to update.", icard or {}, ["exam_name"])
        else:
            raise ValueError("Specify which exam to update.")

        if action_type == "rename_exam_section":
            if not str(p.get("new_name") or "").strip():
                icard = build_input_card_for_action(conn, actor, "rename_exam_section", p, helpers=helpers, working_state=ws, memories=memories)
                raise MissingActionFieldsError("Specify the new section name.", icard or {}, ["new_name"])
            details.append(f"Section: {p.get('section_name') or 'Section A'} -> {p['new_name']}")

        if action_type == "add_exam_section":
            if not str(p.get("section_name") or "").strip():
                icard = build_input_card_for_action(conn, actor, "add_exam_section", p, helpers=helpers, working_state=ws, memories=memories)
                raise MissingActionFieldsError("Specify the new section name.", icard or {}, ["section_name"])
            details.append(f"New section: {p['section_name']}")

        if action_type == "delete_exam" and _table_exists(conn, "scores"):
            att = int(conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ?", (int(p["exam_id"]),)).fetchone()[0] or 0)
            if att > 0:
                raise ValueError(f"Cannot delete '{p['exam_name']}' because {att} student attempt(s) exist. Deactivate it instead.")

        if action_type == "bulk_edit_exam_questions":
            op = str(p.get("operation") or "").strip().lower()
            if op not in ("remove_explanations", "shuffle_options", "strip_numbering", "mark_mandatory", "unmark_mandatory", "remove_duplicates"):
                raise ValueError("Specify a valid bulk question operation.")
            p["operation"] = op
            details.append(f"Operation: {op.replace('_', ' ')}")

    if action_type == "bulk_toggle_exams":
        target_active = _parse_bool(p.get("active"), True)
        p["active"] = target_active
        raw_ids = p.get("exam_ids") if isinstance(p.get("exam_ids"), list) else []
        scope = str(p.get("scope") or "").strip().lower()
        cls_filter = str(p.get("class_name") or "").strip().lower()
        matched = []
        if raw_ids:
            for rid in raw_ids[:30]:
                ex = _resolve_exam_for_actor(conn, actor, exam_id=rid, min_role="co_teacher")
                if int(ex.get("deactivated") or 0) == 0:
                    matched.append(ex)
        else:
            for ex in _get_accessible_exams(conn, actor, min_role="co_teacher"):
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
        if not matched:
            state_lbl = "active" if target_active else "inactive"
            raise ValueError(f"No matching exams need to be changed (all matching exams are already {state_lbl}).")
        p["exam_ids"] = [int(x["id"]) for x in matched]
        details.append(f"{'Activate' if target_active else 'Stop'} {len(matched)} exam(s)")
        for ex in matched[:4]:
            details.append(f"{ex['name']} ({ex.get('class') or ''})")
        if len(matched) > 4:
            details.append(f"...and {len(matched) - 4} more")

    if action_type == "duplicate_exam":
        src_id = p.get("source_exam_id") or p.get("exam_id") or ws.get("active_exam_id")
        src_name = p.get("source_exam_name") or p.get("exam_name") or ws.get("active_exam_name")
        if not src_id and not src_name:
            icard = build_input_card_for_action(conn, actor, "duplicate_exam", p, helpers=helpers, working_state=ws, memories=memories)
            raise MissingActionFieldsError("Specify which exam to duplicate.", icard or {}, ["source_exam_name", "new_name"])
        src = _resolve_exam_for_actor(conn, actor, exam_id=src_id, exam_name=src_name)
        p["source_exam_id"] = int(src["id"])
        p["source_exam_name"] = str(src["name"])
        details.append(f"Source: {src['name']}")
        if p.get("new_name"):
            details.append(f"New copy: {p['new_name']}")

    if action_type == "promote_students":
        from cognitara.services.copilot_schemas import next_progression_class

        _get_accessible_students = helpers["get_accessible_students"]
        _require_int = helpers["require_int"]

        raw_sids = list(p.get("student_ids") or []) if isinstance(p.get("student_ids"), list) else []
        from_cls = str(p.get("from_class") or "").strip()[:60]
        to_cls = str(p.get("to_class") or "").strip()[:60]
        action_kind = str(p.get("action") or "promote").strip().lower()
        if action_kind not in ("promote", "retain", "graduate"):
            action_kind = "promote"
        p["action"] = action_kind

        matched_stu_name = ""
        if (p.get("student_id") or p.get("student_name")) and not raw_sids:
            all_stus = _get_accessible_students(conn, actor)
            found_stu = None
            if p.get("student_id"):
                sid_req = _require_int(p["student_id"], "student_id")
                found_stu = next((s for s in all_stus if int(s["id"]) == sid_req), None)
            else:
                q_stu = str(p.get("student_name") or "").strip().lower()
                exact = [
                    s for s in all_stus
                    if q_stu in (str(s.get("full_name") or "").strip().lower(), str(s.get("username") or "").strip().lower())
                ]
                if exact:
                    found_stu = exact[0]
                else:
                    hits = [
                        s for s in all_stus
                        if q_stu in f"{s.get('full_name', '')} {s.get('username', '')}".lower()
                    ]
                    if len(hits) == 1:
                        found_stu = hits[0]
                    elif len(hits) > 1:
                        names = ", ".join(str(s.get("full_name") or s.get("username")) for s in hits[:5])
                        raise ValueError(f"Multiple students match '{p.get('student_name')}': {names}. Specify the full name.")
            if not found_stu:
                raise ValueError("Student not found in your accessible classes.")
            raw_sids = [int(found_stu["id"])]
            matched_stu_name = str(found_stu.get("full_name") or found_stu.get("username") or "")
            if not from_cls:
                from_cls = str(found_stu.get("class") or "").strip()[:60]

        if actor.role == "teacher":
            t_row = conn.execute("SELECT class_teacher_of FROM teachers WHERE id = ?", (actor.user_id,)).fetchone()
            form_cls = str(t_row["class_teacher_of"] or "").strip() if t_row else ""
            if not form_cls:
                raise PermissionError(
                    "You are not currently assigned as a Form/Class Teacher, so promoting students requires their Form Teacher or a School Administrator."
                )
            if not from_cls:
                from_cls = form_cls
            if from_cls.lower() != form_cls.lower():
                raise PermissionError(
                    f"You are the Form Teacher for '{form_cls}', not '{from_cls}'. "
                    f"Only '{from_cls}'s Form Teacher or a School Administrator can promote these students."
                )

        if action_kind == "graduate":
            to_cls = "Graduated"
        elif action_kind == "retain":
            to_cls = from_cls
        elif not to_cls or to_cls.lower() in ("next", "next class", "next level"):
            to_cls = next_progression_class(from_cls)

        if not from_cls or not to_cls:
            raise ValueError("Specify both the student's current class and target next class.")
        if action_kind == "promote" and from_cls.lower() == to_cls.lower():
            raise ValueError("from_class and to_class must be different classes.")

        p["from_class"] = from_cls
        p["to_class"] = to_cls
        if raw_sids:
            p["student_ids"] = [_require_int(x, "student_id") for x in raw_sids[:200]]
        if matched_stu_name:
            details.append(f"Student: {matched_stu_name}")
        elif raw_sids:
            details.append(f"Students: {len(raw_sids)} selected")
        else:
            details.append(f"Scope: All approved students in {from_cls}")
        details.append(f"Progression: {from_cls} -> {to_cls}")

    elif action_type == "create_question_group":
        from cognitara.services.copilot_schemas import normalize_question_group_type

        ex = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"))
        p["exam_id"] = int(ex["id"])
        p["exam_name"] = str(ex["name"])
        gname = str(p.get("group_name") or "").strip()[:140]
        if not gname:
            raise ValueError("Provide a group_name for the comprehension passage or question group.")
        gtype = normalize_question_group_type(p.get("group_type") or "comprehension")
        p["group_name"] = gname
        p["group_type"] = gtype
        details.extend([f"Exam: {ex['name']}", f"Group: {gname} ({gtype})"])
        if isinstance(p.get("question_ids"), list) and p["question_ids"]:
            details.append(f"Link questions: {len(p['question_ids'])}")

    elif action_type == "move_questions_between_sections":
        ex = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"))
        eid = int(ex["id"])
        p["exam_id"] = eid
        p["exam_name"] = str(ex["name"])
        qids = [_require_int(x, "question_id") for x in (p.get("question_ids") if isinstance(p.get("question_ids"), list) else [])[:100]]
        if not qids:
            raise ValueError("Specify at least one question_id to move.")
        tsec = None
        if p.get("target_section_id"):
            tsid = _require_int(p.get("target_section_id"), "target_section_id")
            tsec = conn.execute("SELECT id, section_name FROM exam_sections WHERE id = ? AND exam_id = ?", (tsid, eid)).fetchone()
        elif p.get("target_section_name"):
            tsn = str(p.get("target_section_name") or "").strip().lower()
            secs = conn.execute("SELECT id, section_name FROM exam_sections WHERE exam_id = ?", (eid,)).fetchall()
            tsec = next((s for s in secs if str(s["section_name"] or "").strip().lower() == tsn), None)
        if not tsec:
            raise ValueError(f"Target section not found inside '{ex['name']}'.")
        p["target_section_id"] = int(tsec["id"])
        p["target_section_name"] = str(tsec["section_name"])
        p["question_ids"] = qids
        details.extend([f"Exam: {ex['name']}", f"Move {len(qids)} question(s) -> {tsec['section_name']}"])

    elif action_type == "delete_exam_questions":
        ex = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"))
        eid = int(ex["id"])
        if _table_exists(conn, "scores"):
            att_cnt = int(conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ?", (eid,)).fetchone()[0] or 0)
            if att_cnt > 0:
                raise ValueError(
                    f"Cannot delete questions from '{ex['name']}' because {att_cnt} student attempt(s) already exist. "
                    "Duplicate the exam instead to edit a clean copy."
                )
        qids = [_require_int(x, "question_id") for x in (p.get("question_ids") if isinstance(p.get("question_ids"), list) else [])[:100]]
        if not qids:
            raise ValueError("Specify at least one question_id to delete.")
        p["exam_id"] = eid
        p["exam_name"] = str(ex["name"])
        p["question_ids"] = qids
        details.extend([f"Exam: {ex['name']}", f"Delete: {len(qids)} question(s) (Undo available for 30 min)"])

    elif action_type == "update_grading_scale":
        if actor.role != "admin":
            raise PermissionError("Updating grading scales requires School Administrator access.")
        from cognitara.services.copilot_schemas import GRADING_SCALE_PRESETS, validate_grading_rules_contiguous

        preset_key = str(p.get("preset") or "").strip().lower().replace("-", "_")
        if preset_key:
            preset = GRADING_SCALE_PRESETS.get(preset_key)
            if not preset:
                raise ValueError(f"Unknown grading preset '{preset_key}'. Choose one of: waec, standard_af, igcse.")
            raw_rules = preset["rules"]
            sname = str(p.get("scheme_name") or preset["name"])
        else:
            raw_rules = p.get("rules")
            sname = str(p.get("scheme_name") or "Custom Grading Scale")
        ok_r, err_r, clean_r = validate_grading_rules_contiguous(raw_rules)
        if not ok_r:
            raise ValueError(err_r)
        details.extend([f"Scale: {sname} ({len(clean_r)} contiguous tiers)", "Policy: Future attempts only (completed scores preserved)"])

    elif action_type == "attach_question_diagram":
        from cognitara.services.copilot_diagrams import validate_png_data_uri

        ex = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"))
        eid = int(ex["id"])
        qid = _require_int(p.get("question_id"), "question_id")
        qrow = conn.execute("SELECT id FROM questions WHERE id = ? AND exam_id = ?", (qid, eid)).fetchone()
        if not qrow:
            raise ValueError(f"Question #{qid} does not belong to '{ex['name']}'.")
        if str(p.get("image_data") or "").strip():
            validate_png_data_uri(p.get("image_data"))
        elif not str(p.get("diagram_type") or "").strip():
            raise ValueError("Provide a PNG image_data URI or diagram_type to attach.")
        p["exam_id"] = eid
        p["exam_name"] = str(ex["name"])
        p["question_id"] = qid
        details.extend([f"Exam: {ex['name']}", f"Question: #{qid}", "Format: Monochrome PNG (<= 350 KB)"])

    elif action_type == "teacher_register_student":
        from cognitara.services.teacher_enrollment import get_teacher_allowed_classes, get_teacher_student_reg_mode

        mode = get_teacher_student_reg_mode(conn)
        if mode == "disabled":
            raise PermissionError("Teacher student registration is currently disabled by your school administrator.")
        full_name = str(p.get("full_name") or "").strip()[:120]
        cls_val = str(p.get("class_name") or p.get("student_class") or p.get("class") or "").strip()[:60]
        if len(full_name) < 2:
            raise ValueError("Provide the student's full_name (at least 2 characters).")
        if not cls_val:
            allowed_cls, _ = get_teacher_allowed_classes(conn, int(actor.user_id))
            if len(allowed_cls) == 1:
                cls_val = allowed_cls[0]
            else:
                raise ValueError("Specify the student's class_name.")
        allowed_cls, is_restricted = get_teacher_allowed_classes(conn, int(actor.user_id))
        allowed_lookup = {c.lower(): c for c in allowed_cls}
        if is_restricted and cls_val.lower() not in allowed_lookup:
            raise PermissionError(f"You can only register students into your assigned classes ({', '.join(allowed_cls)}).")
        p["full_name"] = full_name
        p["class_name"] = allowed_lookup.get(cls_val.lower(), cls_val)
        dest = "Pending Approvals queue" if mode == "pending_approval" else "Active Students roster"
        details.extend([f"Student: {p['full_name']} ({p['class_name']})", f"Policy route: {dest}"])

    elif action_type == "bulk_update_question_difficulty":
        if not p.get("exam_id") and not p.get("exam_name") and ws.get("active_exam_id"):
            p["exam_id"] = ws["active_exam_id"]
            if ws.get("active_exam_name"):
                p["exam_name"] = ws["active_exam_name"]
        ex = _resolve_exam_for_actor(conn, actor, exam_id=p.get("exam_id"), exam_name=p.get("exam_name"), min_role="editor")
        p["exam_id"] = int(ex["id"])
        p["exam_name"] = str(ex["name"])
        mode_in = p.get("difficulty_balance_mode")
        if mode_in is not None:
            raw_m = str(mode_in).strip().lower()
            if raw_m not in ("balanced_auto", "custom_mix", "off"):
                raise ValueError("difficulty_balance_mode must be 'balanced_auto', 'custom_mix', or 'off'.")
            if raw_m == "custom_mix":
                e_v = int(p.get("difficulty_mix_easy") if p.get("difficulty_mix_easy") is not None else 30)
                m_v = int(p.get("difficulty_mix_medium") if p.get("difficulty_mix_medium") is not None else 50)
                h_v = int(p.get("difficulty_mix_hard") if p.get("difficulty_mix_hard") is not None else 20)
                if e_v + m_v + h_v != 100:
                    raise ValueError("Custom difficulty mix percentages (easy + medium + hard) must total 100%.")
        details.append(f"Exam: {ex['name']}")
        if isinstance(p.get("updates"), list) and p["updates"]:
            details.append(f"Tag {len(p['updates'])} question(s) (hidden from students)")
        elif p.get("default_difficulty"):
            details.append(f"Set difficulty: {str(p['default_difficulty']).lower()} (hidden from students)")
        if mode_in is not None:
            details.append(f"Balance mode: {str(mode_in).lower()}")

    elif action_type == "create_jamb_cbt_exam":
        if actor.role != "teacher":
            raise PermissionError("Only Teachers can create and assign JAMB CBT exams.")
        from cognitara.services.standardized_exam_engine import normalize_standardized_config

        allowed_cls = get_teacher_assigned_classes(conn, actor.user_id)
        cls_val = str(p.get("target_class") or p.get("class_name") or p.get("class") or "").strip()
        if not cls_val and allowed_cls:
            cls_val = allowed_cls[0]
        if not cls_val:
            raise ValueError("Specify target_class (e.g. 'SS 3') for this JAMB CBT exam.")
        if allowed_cls:
            lookup = {c.lower(): c for c in allowed_cls}
            if cls_val.lower() not in lookup:
                raise PermissionError(f"You are not assigned to class '{cls_val}'.")
            cls_val = lookup[cls_val.lower()]
        p["target_class"] = cls_val
        cfg = normalize_standardized_config(p)
        subj_summary = ", ".join(f"{s['name']} ({s['count']})" for s in cfg["subjects"])
        details.extend([
            f"Class: {cls_val}",
            f"Mode: {cfg['mode'].replace('_', ' ').title()} ({cfg['duration_minutes']} min)",
            f"Subjects: {subj_summary}",
            f"Scale: /{cfg['score_scale']} UTME",
        ])

    return p, details


def _uses_prev_exam_ref(params: Dict[str, Any]) -> bool:
    for k in ("exam_id", "exam_name", "source_exam_id", "source_exam_name"):
        v = str(params.get(k) or "").strip()
        if v == "$prev_exam":
            return True
    return False


def _uses_prev_ce_exam_ref(params: Dict[str, Any]) -> bool:
    for k in ("ce_exam_id", "ce_exam_name", "exam_id", "exam_name"):
        v = str(params.get(k) or "").strip()
        if v == "$prev_ce_exam":
            return True
    return False


def validate_staged_plan(
    conn: sqlite3.Connection,
    actor: Any,
    plan_spec: Dict[str, Any],
    helpers: Dict[str, Any],
    *,
    working_state: Optional[Dict[str, Any]] = None,
    memories: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Validate a 2-to-5 step multi-step plan before staging:
      - Enforces strict allowlist & role RBAC on EVERY step.
      - Propagates MissingActionFieldsError if Step 1 create_exam/create_ce_exam is missing required fields.
      - Allows '$prev_exam' after create_exam/duplicate_exam and '$prev_ce_exam' after create_ce_exam.
    """
    import uuid as _uuid
    from cognitara.services.copilot_schemas import PLAN_STEP_ACTION_ALLOWLIST

    spec = plan_spec if isinstance(plan_spec, dict) else {}
    raw_steps = spec.get("steps") if isinstance(spec.get("steps"), list) else []
    if len(raw_steps) < 2 or len(raw_steps) > 5:
        raise ValueError("A multi-step plan must contain between 2 and 5 steps.")

    plan_title = str(spec.get("title") or "Multi-Step Plan").strip()[:120] or "Multi-Step Plan"
    plan_summary = str(spec.get("summary") or "").strip()[:260]
    allow_set = set(PLAN_STEP_ACTION_ALLOWLIST)

    validated_steps: List[Dict[str, Any]] = []
    has_prior_create_exam = False
    has_prior_create_ce_exam = False
    all_reversible = True
    any_cautionary = False

    for idx, raw_st in enumerate(raw_steps):
        if not isinstance(raw_st, dict):
            raise ValueError(f"Step {idx + 1} must be an object.")
        atype = str(raw_st.get("action_type") or "").strip()
        stitle = str(raw_st.get("title") or atype.replace("_", " ").title()).strip()[:100]
        sparams = dict(raw_st.get("params") or {}) if isinstance(raw_st.get("params"), dict) else {}

        if atype not in allow_set:
            raise PermissionError(f"Action '{atype}' is not permitted inside a multi-step plan.")
        meta = WRITE_ACTION_SCHEMAS.get(atype)
        if not meta:
            raise ValueError(f"Unsupported plan step action: {atype}")
        if actor.role not in meta["roles"]:
            ce_step_ok = False
            if actor.role == "teacher":
                from cognitara.services.copilot_schemas import ce_grants_allow_tool
                from cognitara.security.permissions import get_teacher_ce_grants

                ce_step_ok = ce_grants_allow_tool(get_teacher_ce_grants(conn, int(actor.user_id)), atype, is_write=True)
            if not ce_step_ok:
                raise PermissionError(f"Step {idx + 1} ('{atype}') is not permitted for role '{actor.role}'.")

        uses_prev = _uses_prev_exam_ref(sparams)
        uses_prev_ce = _uses_prev_ce_exam_ref(sparams)
        if uses_prev:
            if not has_prior_create_exam:
                raise ValueError(f"Step {idx + 1} references '$prev_exam' without an earlier exam creation step.")
            step_details: List[str] = ["Target: Newly created exam from previous step"]
            if atype == "add_exam_section":
                sname = str(sparams.get("section_name") or "").strip()
                if not sname:
                    raise ValueError(f"Step {idx + 1} (add_exam_section) requires a non-empty section_name.")
                step_details.append(f"New section: {sname}")
            elif atype == "rename_exam_section":
                nname = str(sparams.get("new_name") or "").strip()
                if not nname:
                    raise ValueError(f"Step {idx + 1} (rename_exam_section) requires a non-empty new_name.")
                step_details.append(f"Rename: {sparams.get('section_name') or 'Section A'} -> {nname}")
            elif atype == "update_exam_settings":
                if sparams.get("duration") is not None:
                    step_details.append(f"Duration: {sparams['duration']} min")
                if sparams.get("calculator_type"):
                    step_details.append(f"Calculator: {sparams['calculator_type']}")
            elif atype == "bulk_edit_exam_questions":
                op = str(sparams.get("operation") or "").strip().lower()
                if op not in ("remove_explanations", "shuffle_options", "strip_numbering", "mark_mandatory", "unmark_mandatory", "remove_duplicates"):
                    raise ValueError(f"Step {idx + 1} has invalid bulk operation '{op}'.")
                step_details.append(f"Operation: {op.replace('_', ' ')}")
            clean_p = sparams
        elif uses_prev_ce:
            if not has_prior_create_ce_exam:
                raise ValueError(f"Step {idx + 1} references '$prev_ce_exam' without an earlier Common Entrance exam creation step.")
            step_details = ["Target: Newly created Common Entrance exam from previous step"]
            if atype == "add_ce_section":
                sname = str(sparams.get("section_name") or "").strip()
                if not sname:
                    raise ValueError(f"Step {idx + 1} (add_ce_section) requires a non-empty section_name.")
                step_details.append(f"New section: {sname}")
            elif atype == "rename_ce_section":
                nname = str(sparams.get("new_name") or "").strip()
                if not nname:
                    raise ValueError(f"Step {idx + 1} (rename_ce_section) requires a non-empty new_name.")
                step_details.append(f"Rename: {sparams.get('section_name') or 'Section A'} -> {nname}")
            elif atype == "update_ce_exam":
                if sparams.get("duration") is not None:
                    step_details.append(f"Duration: {sparams['duration']} min")
                if sparams.get("passing_score") is not None:
                    step_details.append(f"Passing Cutoff: {sparams['passing_score']}%")
            elif atype == "toggle_ce_exam_active":
                act_v = helpers["parse_bool"](sparams.get("active"), True)
                step_details.append(f"Status: {'Active' if act_v else 'Stopped'}")
            clean_p = sparams
        else:
            clean_p, step_details = validate_staged_action_params(
                conn,
                actor,
                atype,
                sparams,
                helpers,
                working_state=working_state,
                memories=memories,
            )

        if atype in ("create_exam", "duplicate_exam"):
            has_prior_create_exam = True
        if atype == "create_ce_exam":
            has_prior_create_ce_exam = True
        if not bool(meta.get("reversible")):
            all_reversible = False
        if bool(meta.get("cautionary")):
            any_cautionary = True

        validated_steps.append({
            "index": idx,
            "action_type": atype,
            "title": stitle,
            "details": step_details[:5],
            "params": clean_p,
            "reversible": bool(meta.get("reversible")),
            "cautionary": bool(meta.get("cautionary")),
        })

    return {
        "plan_id": f"plan_{_uuid.uuid4().hex[:12]}",
        "title": plan_title,
        "summary": plan_summary,
        "steps": validated_steps,
        "reversible": all_reversible,
        "cautionary": any_cautionary,
        "state": "pending",
    }


def execute_plan_action(
    conn: sqlite3.Connection,
    actor: Any,
    params: Dict[str, Any],
    undo: bool,
    undo_payload: Dict[str, Any],
    helpers: Dict[str, Any],
    exec_step_fn: Any,
) -> Dict[str, Any]:
    """
    Execute a 2-to-5 step plan sequentially with '$prev_exam', '$prev_ce_exam', and '$prev_section' linking,
    automatic rollback of prior completed steps on mid-plan error, and HMAC-signed composite Undo.
    """
    from cognitara.services.copilot_schemas import PLAN_STEP_ACTION_ALLOWLIST
    from cognitara.services.copilot_memory import consume_undo_snapshot, save_undo_snapshot

    secret = helpers["get_undo_hmac_secret"]()
    _write_audit = helpers["write_audit"]

    if undo:
        verify_copilot_undo_payload(secret, actor, "execute_plan", undo_payload)
        snap_id = str(undo_payload.get("snapshot_id") or "").strip()
        plan_title = str(undo_payload.get("title") or "Multi-Step Plan").strip()
        snap = consume_undo_snapshot(conn, actor, snap_id, "execute_plan") if snap_id else None
        steps_to_undo = list(snap.get("steps") or []) if isinstance(snap, dict) else []
        if not steps_to_undo:
            raise ValueError("Composite Undo snapshot expired or was already undone.")
        undone_cnt = 0
        for item in reversed(steps_to_undo):
            st_atype = str(item.get("action_type") or "").strip()
            st_up = item.get("undo_payload") if isinstance(item.get("undo_payload"), dict) else {}
            if not st_atype or not st_up:
                continue
            ures = exec_step_fn(conn, actor, st_atype, {}, undo=True, undo_payload=st_up)
            if isinstance(ures, dict) and ures.get("ok"):
                undone_cnt += 1
        _write_audit(conn, actor, f"Undid multi-step plan '{plan_title}' ({undone_cnt} step(s))")
        conn.commit()
        return {
            "ok": True,
            "undone_count": undone_cnt,
            "message": f"Undid all {undone_cnt} step(s) in '{plan_title}'.",
            "refresh_hint": "exams",
        }

    plan_title = str(params.get("title") or "Multi-Step Plan").strip()[:120] or "Multi-Step Plan"
    raw_steps = params.get("steps") if isinstance(params.get("steps"), list) else []
    if len(raw_steps) < 2 or len(raw_steps) > 5:
        raise ValueError("A multi-step plan must contain between 2 and 5 steps.")

    allow_set = set(PLAN_STEP_ACTION_ALLOWLIST)
    for idx, st in enumerate(raw_steps):
        if not isinstance(st, dict):
            raise ValueError(f"Step {idx + 1} must be an object.")
        atype = str(st.get("action_type") or "").strip()
        if atype not in allow_set:
            raise PermissionError(f"Action '{atype}' is not permitted inside a multi-step plan.")
        meta = WRITE_ACTION_SCHEMAS.get(atype)
        if not meta or actor.role not in meta["roles"]:
            raise PermissionError(f"Step {idx + 1} ('{atype}') is not permitted for role '{actor.role}'.")

    completed_undos: List[Dict[str, Any]] = []
    step_results: List[Dict[str, Any]] = []
    last_exam_id: Optional[int] = None
    last_exam_name: str = ""
    last_ce_exam_id: Optional[int] = None
    last_ce_exam_name: str = ""
    last_section_id: Optional[int] = None
    last_section_name: str = ""

    for idx, st in enumerate(raw_steps):
        atype = str(st.get("action_type") or "").strip()
        stitle = str(st.get("title") or atype.replace("_", " ").title()).strip()
        sp = dict(st.get("params") or {}) if isinstance(st.get("params"), dict) else {}

        try:
            # Substitute $prev_exam, $prev_ce_exam, and $prev_section placeholders inside rollback-protected block
            for ek in ("exam_id", "source_exam_id"):
                if str(sp.get(ek) or "").strip() == "$prev_exam":
                    if not last_exam_id:
                        raise ValueError(f"Step {idx + 1} requires a prior created exam.")
                    sp[ek] = last_exam_id
            for nk in ("exam_name", "source_exam_name"):
                if str(sp.get(nk) or "").strip() == "$prev_exam":
                    if not last_exam_id and not last_exam_name:
                        raise ValueError(f"Step {idx + 1} requires a prior created exam.")
                    id_key = "source_exam_id" if nk == "source_exam_name" else "exam_id"
                    if last_exam_id and not sp.get(id_key):
                        sp[id_key] = last_exam_id
                    if last_exam_name:
                        sp[nk] = last_exam_name
            for cek in ("ce_exam_id", "exam_id"):
                if str(sp.get(cek) or "").strip() == "$prev_ce_exam":
                    if not last_ce_exam_id:
                        raise ValueError(f"Step {idx + 1} requires a prior created Common Entrance exam.")
                    sp["ce_exam_id"] = last_ce_exam_id
                    if cek == "exam_id":
                        sp.pop("exam_id", None)
            for cenk in ("ce_exam_name", "exam_name"):
                if str(sp.get(cenk) or "").strip() == "$prev_ce_exam":
                    if not last_ce_exam_id and not last_ce_exam_name:
                        raise ValueError(f"Step {idx + 1} requires a prior created Common Entrance exam.")
                    if last_ce_exam_id and not sp.get("ce_exam_id"):
                        sp["ce_exam_id"] = last_ce_exam_id
                    if last_ce_exam_name:
                        sp["ce_exam_name"] = last_ce_exam_name
            if str(sp.get("section_id") or "").strip() == "$prev_section":
                if not last_section_id:
                    raise ValueError(f"Step {idx + 1} requires a prior created section.")
                sp["section_id"] = last_section_id

            res = exec_step_fn(conn, actor, atype, sp, undo=False, undo_payload={})
            if not isinstance(res, dict) or not res.get("ok"):
                raise ValueError(str((res or {}).get("message") or f"Step {idx + 1} failed."))
        except Exception as exc:
            rolled_back = 0
            for prev in reversed(completed_undos):
                try:
                    if prev.get("undo_payload"):
                        rres = exec_step_fn(conn, actor, prev["action_type"], {}, undo=True, undo_payload=prev["undo_payload"])
                        if isinstance(rres, dict) and rres.get("ok"):
                            rolled_back += 1
                except Exception:
                    pass
            conn.commit()
            raise ValueError(
                f"Plan stopped at step {idx + 1} ({stitle}): {exc}. Rolled back {rolled_back} completed step(s)."
            )

        step_results.append({
            "index": idx,
            "action_type": atype,
            "title": stitle,
            "message": str(res.get("message") or "Done."),
        })
        if res.get("undo_payload"):
            completed_undos.append({
                "action_type": atype,
                "title": stitle,
                "undo_payload": res["undo_payload"],
            })

        cand_ce_id = res.get("created_ce_exam_id") or res.get("ce_exam_id")
        cand_ce_name = res.get("ce_exam_name")
        if cand_ce_id:
            try:
                last_ce_exam_id = int(cand_ce_id)
            except Exception:
                pass
            if cand_ce_name or res.get("exam_name"):
                last_ce_exam_name = str(cand_ce_name or res.get("exam_name"))
        else:
            cand_eid = res.get("created_exam_id") or res.get("exam_id")
            cand_ename = res.get("created_exam_name") or res.get("exam_name")
            if cand_eid:
                try:
                    last_exam_id = int(cand_eid)
                except Exception:
                    pass
            if cand_ename:
                last_exam_name = str(cand_ename)
        cand_sid = res.get("created_ce_section_id") or res.get("created_section_id") or res.get("updated_section_id") or res.get("section_id")
        cand_sname = res.get("created_section_name") or res.get("updated_section_name") or res.get("section_name")
        if cand_sid:
            try:
                last_section_id = int(cand_sid)
            except Exception:
                pass
        if cand_sname:
            last_section_name = str(cand_sname)

    undo_tok: Optional[Dict[str, Any]] = None
    if completed_undos:
        snap_id = save_undo_snapshot(conn, actor, "execute_plan", {"title": plan_title, "steps": completed_undos})
        undo_tok = sign_copilot_undo_payload(
            secret,
            actor,
            "execute_plan",
            {"snapshot_id": snap_id, "step_count": len(completed_undos), "title": plan_title},
        )

    _write_audit(conn, actor, f"Executed multi-step plan '{plan_title}' ({len(step_results)} step(s))")
    conn.commit()
    out: Dict[str, Any] = {
        "ok": True,
        "completed_count": len(step_results),
        "executed_steps": step_results,
        "message": f"Completed all {len(step_results)} step(s) in '{plan_title}'.",
        "refresh_hint": "common_entrance" if last_ce_exam_id else "exams",
    }
    if last_ce_exam_id:
        out["ce_exam_id"] = last_ce_exam_id
        out["created_ce_exam_id"] = last_ce_exam_id
    if last_ce_exam_name:
        out["ce_exam_name"] = last_ce_exam_name
    if last_exam_id:
        out["exam_id"] = last_exam_id
        out["created_exam_id"] = last_exam_id
    if last_exam_name:
        out["exam_name"] = last_exam_name
        out["created_exam_name"] = last_exam_name
    if last_section_id:
        out["section_id"] = last_section_id
    if last_section_name:
        out["section_name"] = last_section_name
    if undo_tok:
        out["undo_payload"] = undo_tok
    return out


