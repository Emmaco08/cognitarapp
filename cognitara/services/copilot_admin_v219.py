"""
CogniTara Copilot v2.19.0 - Executive Admin Copilot & Full Common Entrance Engine (Offline SQLite).

Provides:
  - Complete Common Entrance (`ce_*`) Read Tools & Confirmed Write Actions (+ 30-min HMAC Undo)
  - Executive School Operations Audit, Curriculum & Teacher Coverage Matrix, Printable Board/Broadsheet/Merit Reports
  - Co-Admin Management (with self-delete & last-admin guards), Bulk Student Onboarding, Teacher Exam Reassignment,
    Academic Class Presets, Term Rollover Bulk Exam Deactivation/Reactivation, and Database Health/Optimization.
"""

from __future__ import annotations

import os
import random
import re
import secrets
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

from werkzeug.security import generate_password_hash

from cognitara.services.ai_question_copilot import resolve_stored_answer_letter

ADMIN_V219_READ_TOOLS: Set[str] = {
    "get_ce_questions",
    "list_ce_candidates",
    "simulate_ce_admissions",
    "get_ce_settings",
    "run_school_operations_audit",
    "get_curriculum_coverage_matrix",
    "export_executive_report",
    "list_admins",
    "list_exam_attempts",
    "get_db_and_cloud_health",
    "list_ce_teacher_access",
    "list_exam_collaborators",
    "list_school_subjects",
    "get_usage_insights_report",
}

ADMIN_V219_WRITE_ACTIONS: Set[str] = {
    "create_ce_exam",
    "update_ce_exam",
    "toggle_ce_exam_active",
    "delete_ce_exam",
    "add_ce_section",
    "rename_ce_section",
    "update_ce_section",
    "delete_ce_section",
    "toggle_ce_section_active",
    "insert_ce_questions",
    "bulk_edit_ce_questions",
    "delete_ce_questions",
    "attach_ce_question_diagram",
    "register_ce_candidate",
    "approve_ce_candidates",
    "reject_ce_candidates",
    "reset_ce_attempt",
    "control_ce_live_attempts",
    "update_ce_settings",
    "create_admin",
    "delete_admin",
    "bulk_register_students",
    "reassign_teacher_exams",
    "apply_class_preset",
    "bulk_deactivate_or_reactivate_exams",
    "optimize_database",
    "grant_ce_teacher_access",
    "revoke_ce_teacher_access",
    "set_teacher_student_registration_mode",
    "manage_exam_collaborators",
    "manage_school_subjects",
}

CLASS_PRESETS: Dict[str, Tuple[str, List[str]]] = {
    "nigerian_secondary": ("Secondary", ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"]),
    "nigerian_primary": ("Primary", ["Primary 1", "Primary 2", "Primary 3", "Primary 4", "Primary 5", "Primary 6"]),
    "british_igcse": ("Secondary", ["Year 7", "Year 8", "Year 9", "Year 10", "Year 11", "Year 12"]),
    "american_k12": ("High School", ["Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"]),
}


def _require_ce_actor_permission(
    conn: sqlite3.Connection,
    actor: Any,
    min_tier: str,
    ce_exam_id: Optional[int] = None,
    *,
    require_global: bool = False,
) -> None:
    if getattr(actor, "role", "") == "admin":
        return
    if getattr(actor, "role", "") != "teacher":
        raise PermissionError("Common Entrance access requires Administrator or delegated Teacher permissions.")
    from cognitara.security.permissions import CE_TIER_RANK, get_teacher_ce_permission

    needed = CE_TIER_RANK.get(str(min_tier).lower(), 99)
    target_cid = None if require_global else (int(ce_exam_id) if ce_exam_id is not None else None)
    lvl = get_teacher_ce_permission(conn, int(actor.user_id), ce_exam_id=target_cid)
    if CE_TIER_RANK.get(str(lvl or "").lower(), 0) < needed:
        scope_msg = "global Common Entrance" if require_global else (f"Common Entrance exam #{target_cid}" if target_cid else "Common Entrance")
        raise PermissionError(
            f"You do not have '{min_tier}' permission for {scope_msg}."
        )


def _enforce_teacher_ce_gate(
    conn: sqlite3.Connection,
    actor: Any,
    name: str,
    params: Dict[str, Any],
    helpers: Dict[str, Any],
    *,
    is_write: bool,
    undo: bool = False,
    undo_payload: Optional[Dict[str, Any]] = None,
) -> None:
    """Strictly enforce delegated CE teacher tier and single-exam isolation before executing any CE tool/action."""
    if getattr(actor, "role", "") == "admin":
        return
    if getattr(actor, "role", "") != "teacher":
        raise PermissionError(f"'{name}' requires School Administrator access.")

    from cognitara.services.copilot_schemas import (
        CE_TEACHER_READ_TOOL_TIERS,
        CE_TEACHER_WRITE_ACTION_TIERS,
    )

    table = CE_TEACHER_WRITE_ACTION_TIERS if is_write else CE_TEACHER_READ_TOOL_TIERS
    req = table.get(name)
    if not req:
        raise PermissionError(f"'{name}' requires School Administrator access.")

    min_tier, require_global = req
    if is_write and name == "insert_ce_questions" and not undo and (params.get("create_ce_exam") or params.get("create_exam")):
        _require_ce_actor_permission(conn, actor, "full_access", ce_exam_id=None, require_global=True)
        return

    if require_global:
        _require_ce_actor_permission(conn, actor, min_tier, ce_exam_id=None, require_global=True)
        return

    # Determine target ce_exam_id(s)
    cid: Optional[int] = None
    up = undo_payload or {}
    if undo:
        if up.get("ce_exam_id") is not None:
            cid = int(up["ce_exam_id"])
        elif isinstance(up.get("row"), dict) and up["row"].get("exam_id") is not None:
            cid = int(up["row"]["exam_id"])
        elif isinstance(up.get("ce_exam_ids"), list) and up["ce_exam_ids"]:
            exam_ids = sorted({int(x) for x in up["ce_exam_ids"] if not isinstance(x, bool) and int(x) > 0})
            if exam_ids:
                for ecid in exam_ids:
                    _require_ce_actor_permission(conn, actor, min_tier, ce_exam_id=ecid, require_global=False)
                return
        if cid is None:
            _require_ce_actor_permission(conn, actor, min_tier, ce_exam_id=None, require_global=True)
            return
        _require_ce_actor_permission(conn, actor, min_tier, ce_exam_id=cid, require_global=False)
        return

    explicit_cid: Optional[int] = None
    if params.get("ce_exam_id") is not None and str(params.get("ce_exam_id")).strip() != "":
        explicit_cid = int(params["ce_exam_id"])
    elif params.get("exam_id") is not None and str(params.get("exam_id")).strip() != "":
        explicit_cid = int(params["exam_id"])
    elif params.get("ce_exam_name") or params.get("exam_name"):
        ce = resolve_ce_exam(conn, helpers, None, params.get("ce_exam_name") or params.get("exam_name"), allow_default_first=False)
        explicit_cid = int(ce["id"])

    # Always resolve attempt_id even when ce_exam_id was also supplied (prevents cross-exam bypass)
    if params.get("attempt_id") is not None and str(params.get("attempt_id")).strip() != "":
        if helpers["table_exists"](conn, "ce_attempts"):
            ar = conn.execute("SELECT exam_id FROM ce_attempts WHERE id = ?", (int(params["attempt_id"]),)).fetchone()
            if ar and ar[0] is not None:
                att_cid = int(ar[0])
                if explicit_cid is not None and att_cid != explicit_cid:
                    raise PermissionError(
                        f"Attempt #{int(params['attempt_id'])} belongs to a different Common Entrance exam (#{att_cid})."
                    )
                _require_ce_actor_permission(conn, actor, min_tier, ce_exam_id=att_cid, require_global=False)
                return

    # Always verify every attempt_id in attempt_ids list against teacher's CE grants (prevents cross-exam spoofing)
    raw_aids = params.get("attempt_ids") if isinstance(params.get("attempt_ids"), list) else []
    if raw_aids and helpers["table_exists"](conn, "ce_attempts"):
        clean_aids = [int(x) for x in raw_aids[:100] if not isinstance(x, bool) and str(x).strip().isdigit()]
        if clean_aids:
            ph = ",".join("?" for _ in clean_aids)
            att_rows = conn.execute(f"SELECT DISTINCT exam_id FROM ce_attempts WHERE id IN ({ph})", clean_aids).fetchall()
            att_cids = sorted({int(r[0]) for r in att_rows if r[0] is not None})
            for ecid in att_cids:
                if explicit_cid is not None and ecid != explicit_cid:
                    raise PermissionError(
                        f"Attempt list includes an attempt belonging to a different Common Entrance exam (#{ecid})."
                    )
                _require_ce_actor_permission(conn, actor, min_tier, ce_exam_id=ecid, require_global=False)
            if explicit_cid is not None:
                _require_ce_actor_permission(conn, actor, min_tier, ce_exam_id=explicit_cid, require_global=False)
                return
            if att_cids:
                return

    # Resolve section_id ownership when present
    if params.get("section_id") is not None and str(params.get("section_id")).strip() != "":
        if helpers["table_exists"](conn, "ce_sections"):
            sr = conn.execute("SELECT exam_id FROM ce_sections WHERE id = ?", (int(params["section_id"]),)).fetchone()
            if sr and sr[0] is not None:
                sec_cid = int(sr[0])
                if explicit_cid is not None and sec_cid != explicit_cid:
                    raise PermissionError(
                        f"Section #{int(params['section_id'])} does not belong to Common Entrance exam #{explicit_cid}."
                    )
                explicit_cid = sec_cid

    # Resolve candidate_id ownership when no explicit exam was passed
    if explicit_cid is None and params.get("candidate_id") is not None and str(params.get("candidate_id")).strip() != "":
        if helpers["table_exists"](conn, "ce_students"):
            cr = conn.execute("SELECT exam_id FROM ce_students WHERE id = ?", (int(params["candidate_id"]),)).fetchone()
            if cr and cr[0] is not None:
                explicit_cid = int(cr[0])

    cid = explicit_cid

    if cid is None and not is_write and name == "list_ce_candidates":
        # Checked & filtered per-exam inside list_ce_candidates if no explicit exam filter was passed
        from cognitara.security.permissions import CE_TIER_RANK, get_teacher_ce_grants

        needed = CE_TIER_RANK.get(min_tier, 99)
        grants = get_teacher_ce_grants(conn, int(actor.user_id))
        if not any(CE_TIER_RANK.get(str(g.get("permission_level") or ""), 0) >= needed for g in grants):
            raise PermissionError(f"You do not have '{min_tier}' permission for Common Entrance candidates.")
        return

    if cid is None:
        # No exam specified: require global grant at min_tier
        _require_ce_actor_permission(conn, actor, min_tier, ce_exam_id=None, require_global=True)
        return

    _require_ce_actor_permission(conn, actor, min_tier, ce_exam_id=cid, require_global=False)


def _slug_username(prefix: str, full_name: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "_", str(full_name or "").strip().lower()).strip("_")
    base = cleaned[:24] or "user"
    return f"{prefix}_{base}" if prefix else base


def _ensure_unique_username(conn: sqlite3.Connection, table_name: str, desired: str) -> str:
    cand = re.sub(r"[^a-z0-9_.-]+", "", desired.strip().lower())[:50] or f"user_{secrets.token_hex(2)}"
    row = conn.execute(f"SELECT id FROM {table_name} WHERE LOWER(username) = LOWER(?)", (cand,)).fetchone()
    if not row:
        return cand
    for idx in range(2, 50):
        alt = f"{cand[:44]}_{idx}"
        if not conn.execute(f"SELECT id FROM {table_name} WHERE LOWER(username) = LOWER(?)", (alt,)).fetchone():
            return alt
    return f"{cand[:40]}_{secrets.token_hex(3)}"


def resolve_ce_exam(
    conn: sqlite3.Connection,
    helpers: Dict[str, Any],
    ce_exam_id: Any = None,
    ce_exam_name: Any = None,
    *,
    allow_default_first: bool = True,
) -> Dict[str, Any]:
    table_exists = helpers["table_exists"]
    require_int = helpers["require_int"]
    if not table_exists(conn, "ce_exams"):
        raise ValueError("Common Entrance module is not initialized in this database.")

    if ce_exam_id is not None and str(ce_exam_id).strip() != "":
        cid = require_int(ce_exam_id, "ce_exam_id")
        row = conn.execute("SELECT * FROM ce_exams WHERE id = ?", (cid,)).fetchone()
        if not row:
            raise ValueError(f"Common Entrance exam #{cid} was not found.")
        return dict(row)

    query = str(ce_exam_name or "").strip()
    rows = [dict(r) for r in conn.execute("SELECT * FROM ce_exams ORDER BY active DESC, id DESC").fetchall()]
    if not rows:
        raise ValueError("No Common Entrance exams exist yet. Create one first.")
    if not query:
        if allow_default_first:
            return rows[0]
        raise ValueError("Specify which Common Entrance exam to target.")

    q_low = query.lower()
    exact = [r for r in rows if str(r.get("name") or "").strip().lower() == q_low]
    if exact:
        return exact[0]
    partial = [
        r
        for r in rows
        if q_low in str(r.get("name") or "").lower()
        or q_low in f"{r.get('target_class', '')} {r.get('name', '')}".lower()
    ]
    if partial:
        return partial[0]
    raise ValueError(f"Common Entrance exam matching '{query}' was not found.")


def resolve_ce_section(
    conn: sqlite3.Connection,
    helpers: Dict[str, Any],
    ce_exam_id: int,
    section_id: Any = None,
    section_name: Any = None,
    *,
    allow_default_first: bool = False,
) -> Dict[str, Any]:
    table_exists = helpers["table_exists"]
    require_int = helpers["require_int"]
    if not table_exists(conn, "ce_sections"):
        raise ValueError("Common Entrance sections table is not initialized.")
    secs = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM ce_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC",
            (ce_exam_id,),
        ).fetchall()
    ]
    if not secs:
        raise ValueError("This Common Entrance exam has no sections yet.")
    if section_id is not None and str(section_id).strip() != "":
        sid = require_int(section_id, "section_id")
        found = next((s for s in secs if int(s["id"]) == sid), None)
        if not found:
            raise ValueError(f"Section #{sid} does not belong to Common Entrance exam #{ce_exam_id}.")
        return found
    sname = str(section_name or "").strip().lower()
    if sname:
        found = next((s for s in secs if str(s.get("section_name") or "").strip().lower() == sname), None)
        if not found:
            found = next((s for s in secs if sname in str(s.get("section_name") or "").strip().lower()), None)
        if not found:
            raise ValueError(f"Section '{section_name}' was not found in this Common Entrance exam.")
        return found
    if allow_default_first or len(secs) == 1:
        return secs[0]
    raise ValueError("Specify section_id or section_name.")


def _resolve_teacher_row(conn: sqlite3.Connection, helpers: Dict[str, Any], ref_id: Any, ref_name: Any, label: str) -> Dict[str, Any]:
    require_int = helpers["require_int"]
    if ref_id is not None and str(ref_id).strip() != "":
        tid = require_int(ref_id, label)
        row = conn.execute("SELECT * FROM teachers WHERE id = ?", (tid,)).fetchone()
        if not row:
            raise ValueError(f"Teacher #{tid} was not found.")
        return dict(row)
    q = str(ref_name or "").strip()
    if not q:
        raise ValueError(f"Specify {label}.")
    row = conn.execute(
        "SELECT * FROM teachers WHERE LOWER(username) = LOWER(?) OR LOWER(full_name) = LOWER(?) LIMIT 1",
        (q, q),
    ).fetchone()
    if not row:
        like_q = f"%{q}%"
        row = conn.execute(
            "SELECT * FROM teachers WHERE full_name LIKE ? OR username LIKE ? LIMIT 1",
            (like_q, like_q),
        ).fetchone()
    if not row:
        raise ValueError(f"Teacher '{q}' was not found.")
    return dict(row)


# ---------------------------------------------------------------------------
# Quick-Form Input Cards for Admin Actions
# ---------------------------------------------------------------------------

def build_admin_v219_input_card(
    conn: sqlite3.Connection,
    actor: Any,
    action_type: str,
    partial_params: Optional[Dict[str, Any]] = None,
    *,
    helpers: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, Any]]:
    if getattr(actor, "role", "") != "admin":
        return None
    p = dict(partial_params or {})
    h = helpers or {}
    table_exists = h.get("table_exists")

    classes: List[str] = []
    if callable(table_exists) and table_exists(conn, "classes"):
        rows = conn.execute("SELECT name FROM classes ORDER BY display_order ASC, name ASC LIMIT 40").fetchall()
        classes = [str(r["name"]).strip() for r in rows if str(r["name"] or "").strip()]

    ce_names: List[str] = []
    if callable(table_exists) and table_exists(conn, "ce_exams"):
        crows = conn.execute("SELECT name FROM ce_exams ORDER BY active DESC, id DESC LIMIT 30").fetchall()
        ce_names = [str(r["name"]).strip() for r in crows if str(r["name"] or "").strip()]

    if action_type == "create_ce_exam":
        target_field: Dict[str, Any] = {
            "name": "target_class",
            "label": "Target Admission Class",
            "type": "select" if classes else "text",
            "required": True,
            "placeholder": "e.g. JSS 1",
            "value": str(p.get("target_class") or (classes[0] if classes else "JSS 1")).strip(),
        }
        if classes:
            target_field["options"] = classes
        return {
            "action_type": "create_ce_exam",
            "title": "Create Common Entrance Exam",
            "subtitle": "Enter the entrance exam title, target admission class, duration, and cutoff.",
            "submit_label": "Create Entrance Exam",
            "fields": [
                {
                    "name": "name",
                    "label": "Entrance Exam Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. 2026 JSS 1 Common Entrance",
                    "value": str(p.get("name") or "").strip(),
                },
                target_field,
                {
                    "name": "duration",
                    "label": "Duration (minutes)",
                    "type": "number",
                    "required": False,
                    "min": 10,
                    "max": 360,
                    "value": int(p.get("duration") or 60),
                },
                {
                    "name": "passing_score",
                    "label": "Passing Cutoff (%)",
                    "type": "number",
                    "required": False,
                    "min": 1,
                    "max": 100,
                    "value": int(p.get("passing_score") or 50),
                },
            ],
        }

    if action_type == "add_ce_section":
        ce_field: Dict[str, Any] = {
            "name": "ce_exam_name",
            "label": "Common Entrance Exam",
            "type": "select" if ce_names else "text",
            "required": not bool(p.get("ce_exam_id")),
            "placeholder": "e.g. 2026 JSS 1 Common Entrance",
            "value": str(p.get("ce_exam_name") or (ce_names[0] if ce_names else "")).strip(),
        }
        if ce_names:
            ce_field["options"] = ce_names
        return {
            "action_type": "add_ce_section",
            "title": "Add Common Entrance Section",
            "subtitle": "Add a subject paper or section to a Common Entrance exam.",
            "submit_label": "Add Section",
            "preset_params": {"ce_exam_id": p["ce_exam_id"]} if p.get("ce_exam_id") else {},
            "fields": [
                ce_field,
                {
                    "name": "section_name",
                    "label": "Section / Subject Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. Quantitative Reasoning",
                    "value": str(p.get("section_name") or "").strip(),
                },
                {
                    "name": "questions_to_show",
                    "label": "Questions to Show (0 = all)",
                    "type": "number",
                    "required": False,
                    "min": 0,
                    "max": 250,
                    "value": int(p.get("questions_to_show") or 0),
                },
            ],
        }

    if action_type == "register_ce_candidate":
        ce_field = {
            "name": "ce_exam_name",
            "label": "Common Entrance Exam",
            "type": "select" if ce_names else "text",
            "required": not bool(p.get("ce_exam_id")),
            "placeholder": "e.g. 2026 JSS 1 Common Entrance",
            "value": str(p.get("ce_exam_name") or (ce_names[0] if ce_names else "")).strip(),
        }
        if ce_names:
            ce_field["options"] = ce_names
        return {
            "action_type": "register_ce_candidate",
            "title": "Register Entrance Candidate",
            "subtitle": "Create an applicant login and assign them to a Common Entrance exam.",
            "submit_label": "Register Candidate",
            "preset_params": {"ce_exam_id": p["ce_exam_id"]} if p.get("ce_exam_id") else {},
            "fields": [
                ce_field,
                {
                    "name": "full_name",
                    "label": "Candidate Full Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. Samuel Eze",
                    "value": str(p.get("full_name") or "").strip(),
                },
                {
                    "name": "email",
                    "label": "Parent / Candidate Email (optional)",
                    "type": "text",
                    "required": False,
                    "placeholder": "e.g. parent@example.com",
                    "value": str(p.get("email") or "").strip(),
                },
            ],
        }

    if action_type == "create_admin":
        return {
            "action_type": "create_admin",
            "title": "Create Co-Administrator",
            "subtitle": "Provision a new School Administrator account with a personal name and secure temporary password.",
            "submit_label": "Create Administrator",
            "fields": [
                {
                    "name": "full_name",
                    "label": "Administrator Full Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. Mrs. Ngozi Adeyemi",
                    "value": str(p.get("full_name") or "").strip(),
                },
                {
                    "name": "username",
                    "label": "Administrator Username",
                    "type": "text",
                    "required": True,
                    "placeholder": "e.g. vice_principal",
                    "value": str(p.get("username") or "").strip(),
                },
            ],
        }

    return None


# ---------------------------------------------------------------------------
# Staged Parameter Validation for v2.19.0 Admin Actions
# ---------------------------------------------------------------------------

def validate_admin_v219_staged_action(
    conn: sqlite3.Connection,
    actor: Any,
    action_type: str,
    params: Dict[str, Any],
    helpers: Dict[str, Any],
    missing_exc_cls: Any,
) -> Optional[Tuple[Dict[str, Any], List[str]]]:
    if action_type not in ADMIN_V219_WRITE_ACTIONS:
        return None
    if getattr(actor, "role", "") != "admin":
        _enforce_teacher_ce_gate(conn, actor, action_type, dict(params or {}), helpers, is_write=True)

    p = dict(params or {})
    details: List[str] = []
    require_int = helpers["require_int"]
    parse_bool = helpers["parse_bool"]
    table_exists = helpers["table_exists"]

    if action_type == "create_ce_exam":
        name_val = str(p.get("name") or "").strip()
        if not name_val:
            icard = build_admin_v219_input_card(conn, actor, "create_ce_exam", p, helpers=helpers)
            raise missing_exc_cls("Provide a Common Entrance exam name.", icard or {}, ["name"])
        tcls = str(p.get("target_class") or "JSS 1").strip()[:60] or "JSS 1"
        dur = max(10, min(360, int(p.get("duration") or 60)))
        pscore = max(1, min(100, int(p.get("passing_score") or 50)))
        p["name"] = name_val[:140]
        p["target_class"] = tcls
        p["duration"] = dur
        p["passing_score"] = pscore
        details.extend([f"Entrance Exam: {p['name']}", f"Target Class: {tcls}", f"Duration: {dur} min | Cutoff: {pscore}%"])
        return p, details

    if action_type in ("update_ce_exam", "toggle_ce_exam_active", "delete_ce_exam"):
        ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id") or p.get("exam_id"), p.get("ce_exam_name") or p.get("exam_name"))
        cid = int(ce["id"])
        p["ce_exam_id"] = cid
        p["ce_exam_name"] = str(ce["name"])
        details.append(f"Entrance Exam: {ce['name']} ({ce.get('target_class') or ''})")
        if action_type == "delete_ce_exam" and table_exists(conn, "ce_attempts"):
            att = int(conn.execute("SELECT COUNT(*) FROM ce_attempts WHERE exam_id = ?", (cid,)).fetchone()[0] or 0)
            if att > 0:
                raise ValueError(f"Cannot delete '{ce['name']}' because {att} candidate attempt(s) exist. Stop/deactivate it instead.")
            details.append("Policy: 0 attempts verified (30-min Undo available)")
        elif action_type == "toggle_ce_exam_active":
            nxt = parse_bool(p.get("active"), not bool(ce.get("active")))
            p["active"] = nxt
            details.append(f"New Status: {'Active' if nxt else 'Stopped'}")
        else:
            if p.get("duration") is not None:
                details.append(f"Duration: {int(p['duration'])} min")
            if p.get("passing_score") is not None:
                details.append(f"Passing Cutoff: {int(p['passing_score'])}%")
        return p, details

    if action_type == "add_ce_section":
        sname = str(p.get("section_name") or "").strip()
        if not sname:
            icard = build_admin_v219_input_card(conn, actor, "add_ce_section", p, helpers=helpers)
            raise missing_exc_cls("Specify the new Common Entrance section name.", icard or {}, ["section_name"])
        ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id") or p.get("exam_id"), p.get("ce_exam_name") or p.get("exam_name"))
        p["ce_exam_id"] = int(ce["id"])
        p["ce_exam_name"] = str(ce["name"])
        p["section_name"] = sname[:120]
        details.extend([f"Entrance Exam: {ce['name']}", f"New Section: {p['section_name']}"])
        return p, details

    if action_type in ("rename_ce_section", "update_ce_section", "delete_ce_section", "toggle_ce_section_active"):
        ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id") or p.get("exam_id"), p.get("ce_exam_name") or p.get("exam_name"))
        cid = int(ce["id"])
        sec = resolve_ce_section(conn, helpers, cid, p.get("section_id"), p.get("section_name"), allow_default_first=True)
        p["ce_exam_id"] = cid
        p["ce_exam_name"] = str(ce["name"])
        p["section_id"] = int(sec["id"])
        p["section_name"] = str(sec["section_name"])
        details.extend([f"Entrance Exam: {ce['name']}", f"Section: {sec['section_name']}"])
        if action_type == "rename_ce_section":
            nname = str(p.get("new_name") or "").strip()
            if not nname:
                raise ValueError("Provide new_name to rename the Common Entrance section.")
            p["new_name"] = nname[:120]
            details.append(f"Rename to: {p['new_name']}")
        return p, details

    if action_type == "bulk_edit_ce_questions":
        ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id") or p.get("exam_id"), p.get("ce_exam_name") or p.get("exam_name"))
        op = str(p.get("operation") or "").strip().lower()
        if op not in ("remove_explanations", "shuffle_options", "strip_numbering", "mark_mandatory", "unmark_mandatory", "remove_duplicates", "apply_patch"):
            raise ValueError("Specify a valid Common Entrance bulk question operation.")
        p["ce_exam_id"] = int(ce["id"])
        p["ce_exam_name"] = str(ce["name"])
        p["operation"] = op
        details.extend([f"Entrance Exam: {ce['name']}", f"Operation: {op.replace('_', ' ')}"])
        return p, details

    if action_type == "delete_ce_questions":
        ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id") or p.get("exam_id"), p.get("ce_exam_name") or p.get("exam_name"))
        cid = int(ce["id"])
        if table_exists(conn, "ce_attempts"):
            att = int(conn.execute("SELECT COUNT(*) FROM ce_attempts WHERE exam_id = ?", (cid,)).fetchone()[0] or 0)
            if att > 0:
                raise ValueError(f"Cannot delete questions from '{ce['name']}' because {att} candidate attempt(s) exist.")
        qids = [require_int(x, "question_id") for x in (p.get("question_ids") if isinstance(p.get("question_ids"), list) else [])[:100]]
        if not qids:
            raise ValueError("Specify at least one question_id to delete.")
        p["ce_exam_id"] = cid
        p["ce_exam_name"] = str(ce["name"])
        p["question_ids"] = qids
        details.extend([f"Entrance Exam: {ce['name']}", f"Delete: {len(qids)} question(s) (30-min Undo)"])
        return p, details

    if action_type == "attach_ce_question_diagram":
        from cognitara.services.copilot_diagrams import validate_png_data_uri

        ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id") or p.get("exam_id"), p.get("ce_exam_name") or p.get("exam_name"))
        cid = int(ce["id"])
        qid = require_int(p.get("question_id"), "question_id")
        if not conn.execute("SELECT id FROM ce_questions WHERE id = ? AND exam_id = ?", (qid, cid)).fetchone():
            raise ValueError(f"Question #{qid} does not belong to '{ce['name']}'.")
        if str(p.get("image_data") or "").strip():
            validate_png_data_uri(p.get("image_data"))
        elif not str(p.get("diagram_type") or "").strip():
            raise ValueError("Provide a PNG image_data URI or diagram_type to attach.")
        p["ce_exam_id"] = cid
        p["ce_exam_name"] = str(ce["name"])
        p["question_id"] = qid
        details.extend([f"Entrance Exam: {ce['name']}", f"Question: #{qid}"])
        return p, details

    if action_type == "register_ce_candidate":
        fname = str(p.get("full_name") or "").strip()
        if not fname:
            icard = build_admin_v219_input_card(conn, actor, "register_ce_candidate", p, helpers=helpers)
            raise missing_exc_cls("Provide the candidate's full name.", icard or {}, ["full_name"])
        ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id") or p.get("exam_id"), p.get("ce_exam_name") or p.get("exam_name"))
        p["ce_exam_id"] = int(ce["id"])
        p["ce_exam_name"] = str(ce["name"])
        p["full_name"] = fname[:120]
        details.extend([f"Candidate: {p['full_name']}", f"Entrance Exam: {ce['name']} ({ce.get('target_class') or ''})"])
        return p, details

    if action_type in ("approve_ce_candidates", "reject_ce_candidates"):
        if p.get("ce_exam_id") or p.get("ce_exam_name") or p.get("exam_name"):
            ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id"), p.get("ce_exam_name") or p.get("exam_name"))
            p["ce_exam_id"] = int(ce["id"])
            p["ce_exam_name"] = str(ce["name"])
            details.append(f"Entrance Exam: {ce['name']}")
        if p.get("min_score_pct") is not None:
            details.append(f"Minimum Score Cutoff: {float(p['min_score_pct'])}%")
        if p.get("max_score_pct") is not None:
            details.append(f"Maximum Score Threshold: {float(p['max_score_pct'])}%")
        if isinstance(p.get("attempt_ids"), list) and p["attempt_ids"]:
            details.append(f"Selected Attempts: {len(p['attempt_ids'])}")
        return p, details

    if action_type in ("reset_ce_attempt", "control_ce_live_attempts"):
        if p.get("ce_exam_id") or p.get("ce_exam_name") or p.get("exam_name"):
            ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id"), p.get("ce_exam_name") or p.get("exam_name"))
            p["ce_exam_id"] = int(ce["id"])
            p["ce_exam_name"] = str(ce["name"])
            details.append(f"Entrance Exam: {ce['name']}")
        if action_type == "control_ce_live_attempts":
            op = str(p.get("operation") or "").strip().lower()
            if op not in ("pause", "resume", "extend_time", "reset_warnings", "force_submit"):
                raise ValueError("operation must be one of: pause, resume, extend_time, reset_warnings, force_submit.")
            p["operation"] = op
            details.append(f"Live Control: {op.replace('_', ' ')}")
        return p, details

    if action_type == "update_ce_settings":
        details.append("Target: Common Entrance Portal Configuration")
        for k in ("portal_title", "admission_session", "admission_batch", "result_visibility", "default_passing_score"):
            if p.get(k) is not None:
                details.append(f"{k.replace('_', ' ').title()}: {p[k]}")
        return p, details

    if action_type == "create_admin":
        uname = str(p.get("username") or "").strip().lower()
        fname = str(p.get("full_name") or "").strip()[:120]
        if not uname:
            icard = build_admin_v219_input_card(conn, actor, "create_admin", p, helpers=helpers)
            raise missing_exc_cls("Provide a username for the new Administrator.", icard or {}, ["username"])
        if table_exists(conn, "admin") and conn.execute("SELECT id FROM admin WHERE LOWER(username) = ?", (uname,)).fetchone():
            raise ValueError(f"Administrator username '{uname}' already exists.")
        p["username"] = uname[:60]
        p["full_name"] = fname or p["username"]
        details.append(f"New Co-Administrator: {p['full_name']} (@{p['username']})")
        return p, details

    if action_type == "delete_admin":
        from cognitara.database.initialization import ensure_admin_identity_schema
        ensure_admin_identity_schema(conn)
        row = None
        if p.get("admin_id"):
            row = conn.execute(
                "SELECT id, username, COALESCE(is_superadmin, 0) AS is_superadmin FROM admin WHERE id = ?",
                (require_int(p["admin_id"], "admin_id"),),
            ).fetchone()
        elif p.get("username"):
            row = conn.execute(
                "SELECT id, username, COALESCE(is_superadmin, 0) AS is_superadmin FROM admin WHERE LOWER(username) = LOWER(?)",
                (str(p["username"]).strip(),),
            ).fetchone()
        if not row:
            raise ValueError("Administrator account not found.")
        if int(row["is_superadmin"] or 0) == 1:
            raise PermissionError("The primary desktop Super Admin account cannot be removed.")
        if int(row["id"]) == int(actor.user_id) or str(row["username"]).strip().lower() == str(actor.username).strip().lower():
            raise PermissionError("You cannot delete your own active administrator account.")
        total_adm = int(conn.execute("SELECT COUNT(*) FROM admin").fetchone()[0] or 0)
        if total_adm <= 1:
            raise ValueError("Cannot delete the last remaining administrator account.")
        p["admin_id"] = int(row["id"])
        p["username"] = str(row["username"])
        details.append(f"Remove Co-Administrator: @{p['username']}")
        return p, details

    if action_type == "bulk_register_students":
        cls_name = str(p.get("class_name") or p.get("class") or "").strip()[:60]
        raw_stus = p.get("students") if isinstance(p.get("students"), list) else []
        if not cls_name:
            raise ValueError("Provide class_name for bulk student registration.")
        if not raw_stus:
            raise ValueError("Provide a non-empty students array.")
        p["class_name"] = cls_name
        details.extend([f"Class: {cls_name}", f"Students to Enroll: {min(100, len(raw_stus))}"])
        return p, details

    if action_type == "reassign_teacher_exams":
        ft = _resolve_teacher_row(conn, helpers, p.get("from_teacher_id"), p.get("from_teacher"), "from_teacher")
        tt = _resolve_teacher_row(conn, helpers, p.get("to_teacher_id"), p.get("to_teacher"), "to_teacher")
        if int(ft["id"]) == int(tt["id"]):
            raise ValueError("Source and destination teachers must be different.")
        p["from_teacher_id"] = int(ft["id"])
        p["to_teacher_id"] = int(tt["id"])
        details.append(f"Reassign: {ft.get('full_name') or ft['username']} -> {tt.get('full_name') or tt['username']}")
        return p, details

    if action_type == "apply_class_preset":
        pkey = str(p.get("preset") or "").strip().lower()
        if pkey not in CLASS_PRESETS:
            raise ValueError(f"Unknown preset '{pkey}'. Choose one of: {', '.join(sorted(CLASS_PRESETS))}.")
        p["preset"] = pkey
        cat, names = CLASS_PRESETS[pkey]
        details.extend([f"Preset: {pkey} ({cat})", f"Classes: {', '.join(names)}"])
        return p, details

    if action_type == "bulk_deactivate_or_reactivate_exams":
        mode = str(p.get("mode") or "deactivate").strip().lower()
        if mode not in ("deactivate", "reactivate"):
            raise ValueError("mode must be 'deactivate' or 'reactivate'.")
        p["mode"] = mode
        scope = str(p.get("scope") or ("all_active" if mode == "deactivate" else "all_deactivated")).strip().lower()
        p["scope"] = scope
        details.extend([f"Mode: {mode.title()}", f"Scope: {scope.replace('_', ' ')}"])
        return p, details

    if action_type == "optimize_database":
        details.append("Action: Run non-destructive SQLite query planner & index optimization")
        return p, details

    if action_type == "grant_ce_teacher_access":
        tc = _resolve_teacher_row(conn, helpers, p.get("teacher_id"), p.get("teacher_name"), "teacher")
        from cognitara.security.permissions import normalize_ce_permission_level

        lvl = normalize_ce_permission_level(p.get("permission_level") or "questions_only")
        p["teacher_id"] = int(tc["id"])
        p["permission_level"] = lvl
        scope_label = "Global (All Common Entrance Exams)"
        if p.get("ce_exam_id") or p.get("ce_exam_name"):
            ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id"), p.get("ce_exam_name"), allow_default_first=False)
            p["ce_exam_id"] = int(ce["id"])
            scope_label = str(ce["name"])
        details.extend([
            f"Teacher: {tc.get('full_name') or tc['username']}",
            f"Permission Tier: {lvl}",
            f"Scope: {scope_label}",
        ])
        return p, details

    if action_type == "revoke_ce_teacher_access":
        if p.get("permission_id"):
            p["permission_id"] = require_int(p["permission_id"], "permission_id")
            details.append(f"Revoke CE Grant #{p['permission_id']}")
        else:
            tc = _resolve_teacher_row(conn, helpers, p.get("teacher_id"), p.get("teacher_name"), "teacher")
            p["teacher_id"] = int(tc["id"])
            scope_label = "All CE Grants"
            if p.get("ce_exam_id") or p.get("ce_exam_name"):
                ce = resolve_ce_exam(conn, helpers, p.get("ce_exam_id"), p.get("ce_exam_name"), allow_default_first=False)
                p["ce_exam_id"] = int(ce["id"])
                scope_label = str(ce["name"])
            details.extend([f"Teacher: {tc.get('full_name') or tc['username']}", f"Scope: {scope_label}"])
        return p, details

    if action_type == "set_teacher_student_registration_mode":
        mode = str(p.get("mode") or "").strip().lower()
        if mode not in ("disabled", "pending_approval", "direct_approve"):
            raise ValueError("mode must be 'disabled', 'pending_approval', or 'direct_approve'.")
        p["mode"] = mode
        details.append(f"Teacher Student Registration Mode: {mode}")
        return p, details

    if action_type == "manage_exam_collaborators":
        op = str(p.get("operation") or "add").strip().lower()
        if op not in ("add", "update", "remove"):
            raise ValueError("operation must be 'add', 'update', or 'remove'.")
        exam = helpers["resolve_exam_for_actor"](conn, actor, p.get("exam_id"), p.get("exam_name"))
        tc = _resolve_teacher_row(conn, helpers, p.get("teacher_id"), p.get("teacher_name"), "teacher")
        role_val = str(p.get("access_role") or p.get("role") or "co_teacher").strip().lower()
        if op != "remove" and role_val not in ("co_teacher", "editor"):
            raise ValueError("access_role must be 'co_teacher' or 'editor'.")
        p["operation"] = op
        p["exam_id"] = int(exam["id"])
        p["teacher_id"] = int(tc["id"])
        p["access_role"] = role_val
        details.extend([
            f"Operation: {op.title()} Collaborator",
            f"Exam: {exam['name']}",
            f"Teacher: {tc.get('full_name') or tc['username']}" + (f" ({role_val})" if op != "remove" else ""),
        ])
        return p, details

    if action_type == "manage_school_subjects":
        op = str(p.get("operation") or "add").strip().lower()
        if op not in ("add", "update", "archive", "merge", "seed_standard"):
            raise ValueError("operation must be 'add', 'update', 'archive', 'merge', or 'seed_standard'.")
        p["operation"] = op
        if op == "add":
            nm = str(p.get("name") or "").strip()[:80]
            if not nm:
                raise ValueError("Provide subject name to add.")
            p["name"] = nm
            details.append(f"Add Subject: {nm}")
        elif op == "seed_standard":
            details.append("Seed Standard 24 School Subjects (idempotent)")
        elif op == "merge":
            details.append(f"Merge Subject: {p.get('source_name') or p.get('source_subject_id')} -> {p.get('target_name') or p.get('target_subject_id')}")
        else:
            details.append(f"{op.title()} Subject: {p.get('name') or p.get('subject_name') or p.get('subject_id')}")
        return p, details

    return p, details


# ---------------------------------------------------------------------------
# Admin & Delegated Read Tools (SQLite)
# ---------------------------------------------------------------------------

def run_admin_v219_read_tool(
    conn: sqlite3.Connection,
    actor: Any,
    tool_name: str,
    params: Dict[str, Any],
    helpers: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    if tool_name not in ADMIN_V219_READ_TOOLS:
        return None
    if getattr(actor, "role", "") != "admin":
        if tool_name not in ("list_school_subjects", "list_exam_collaborators"):
            _enforce_teacher_ce_gate(conn, actor, tool_name, params, helpers, is_write=False)

    table_exists = helpers["table_exists"]
    table_columns = helpers["table_columns"]
    get_teacher_assigned_classes = helpers["get_teacher_assigned_classes"]

    if tool_name == "get_ce_questions":
        ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        where = ["q.exam_id = ?"]
        qargs: List[Any] = [cid]
        if params.get("section_id"):
            where.append("q.section_id = ?")
            qargs.append(int(params["section_id"]))
        elif params.get("section_name"):
            sec = resolve_ce_section(conn, helpers, cid, None, params.get("section_name"))
            where.append("q.section_id = ?")
            qargs.append(int(sec["id"]))
        if params.get("search"):
            s_like = f"%{str(params['search']).strip()}%"
            where.append("(q.question LIKE ? OR q.option1 LIKE ? OR q.option2 LIKE ? OR q.option3 LIKE ? OR q.option4 LIKE ?)")
            qargs.extend([s_like, s_like, s_like, s_like, s_like])
        limit = max(1, min(100, int(params.get("limit") or 50)))
        has_groups = table_exists(conn, "ce_question_groups")
        has_secs = table_exists(conn, "ce_sections")
        join_sec = "LEFT JOIN ce_sections s ON s.id = q.section_id" if has_secs else ""
        sel_sec = ", COALESCE(s.section_name, 'Section A') AS section_name" if has_secs else ", 'Section A' AS section_name"
        join_grp = "LEFT JOIN ce_question_groups g ON g.id = q.group_id" if has_groups else ""
        sel_grp = ", COALESCE(g.group_name, '') AS group_name" if has_groups else ", '' AS group_name"

        rows = conn.execute(
            f"""
            SELECT q.*{sel_sec}{sel_grp}
            FROM ce_questions q
            {join_sec}
            {join_grp}
            WHERE {' AND '.join(where)}
            ORDER BY COALESCE(q.section_id, 0) ASC, COALESCE(q.display_order, 0) ASC, q.id ASC
            LIMIT ?
            """,
            qargs + [limit],
        ).fetchall()
        total_cnt = int(conn.execute("SELECT COUNT(*) FROM ce_questions WHERE exam_id = ?", (cid,)).fetchone()[0] or 0)
        items: List[Dict[str, Any]] = []
        for idx, r in enumerate(rows, start=1):
            d = dict(r)
            o1 = str(d.get("option1") or "")
            o2 = str(d.get("option2") or "")
            o3 = str(d.get("option3") or "")
            o4 = str(d.get("option4") or "")
            items.append(
                {
                    "index": idx,
                    "id": int(d["id"]),
                    "section_id": d.get("section_id"),
                    "section_name": str(d.get("section_name") or "Section A"),
                    "group_id": d.get("group_id"),
                    "group_name": str(d.get("group_name") or ""),
                    "question": str(d.get("question") or ""),
                    "option1": o1,
                    "option2": o2,
                    "option3": o3,
                    "option4": o4,
                    "answer": str(d.get("answer") or ""),
                    "answer_letter": resolve_stored_answer_letter(str(d.get("answer") or ""), o1, o2, o3, o4),
                    "explanation": str(d.get("explanation") or ""),
                    "has_image": bool(str(d.get("image") or d.get("image_data") or "").strip()),
                    "mandatory": bool(d.get("mandatory")),
                }
            )
        return {
            "ok": True,
            "ce_exam_id": cid,
            "ce_exam_name": str(ce["name"]),
            "target_class": str(ce.get("target_class") or ""),
            "total_questions": total_cnt,
            "questions": items,
        }

    if tool_name == "list_ce_candidates":
        if not table_exists(conn, "ce_students"):
            return {"ok": True, "total": 0, "candidates": []}
        cid_filter: Optional[int] = None
        if params.get("ce_exam_id") or params.get("ce_exam_name"):
            ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id"), params.get("ce_exam_name"))
            cid_filter = int(ce["id"])
        status_f = str(params.get("status") or "all").strip().lower()
        search_f = str(params.get("search") or "").strip().lower()
        min_pct = float(params["min_score_pct"]) if params.get("min_score_pct") is not None else None
        limit = max(1, min(150, int(params.get("limit") or 60)))

        where_c: List[str] = ["1=1"]
        c_args: List[Any] = []
        if cid_filter is not None:
            where_c.append("cs.exam_id = ?")
            c_args.append(cid_filter)
        elif getattr(actor, "role", "") == "teacher":
            from cognitara.security.permissions import CE_TIER_RANK, get_teacher_ce_grants

            grants = get_teacher_ce_grants(conn, int(actor.user_id))
            has_global_mgr = any(
                g.get("ce_exam_id") is None and CE_TIER_RANK.get(str(g.get("permission_level") or ""), 0) >= 2
                for g in grants
            )
            if not has_global_mgr:
                allowed_ids = sorted(
                    {
                        int(g["ce_exam_id"])
                        for g in grants
                        if g.get("ce_exam_id") is not None
                        and CE_TIER_RANK.get(str(g.get("permission_level") or ""), 0) >= 2
                    }
                )
                if not allowed_ids:
                    return {"ok": True, "total": 0, "candidates": []}
                where_c.append(f"cs.exam_id IN ({','.join('?' for _ in allowed_ids)})")
                c_args.extend(allowed_ids)
        if search_f:
            s_like = f"%{search_f}%"
            where_c.append("(LOWER(cs.full_name) LIKE ? OR LOWER(cs.username) LIKE ? OR LOWER(COALESCE(cs.email, '')) LIKE ?)")
            c_args.extend([s_like, s_like, s_like])

        ca_cols = table_columns(conn, "ce_attempts") if table_exists(conn, "ce_attempts") else set()
        sel_completed = "ca.completed_at AS completed_at" if "completed_at" in ca_cols else "NULL AS completed_at"
        sel_paused = "ca.is_paused AS is_paused" if "is_paused" in ca_cols else "0 AS is_paused"
        sel_rem = "ca.remaining_time AS remaining_time" if "remaining_time" in ca_cols else "NULL AS remaining_time"
        sel_warn = "ca.warnings_count AS warnings_count" if "warnings_count" in ca_cols else "0 AS warnings_count"

        rows = conn.execute(
            f"""
            SELECT cs.*,
                   ce.name AS ce_exam_name,
                   ce.target_class AS target_class,
                   ca.id AS attempt_id,
                   ca.score AS score,
                   ca.total AS total,
                   ca.percentage AS percentage,
                   ca.passed AS passed,
                   ca.status AS attempt_status,
                   {sel_warn},
                   {sel_rem},
                   {sel_paused},
                   {sel_completed}
            FROM ce_students cs
            LEFT JOIN ce_exams ce ON ce.id = cs.exam_id
            LEFT JOIN ce_attempts ca ON ca.id = (
                SELECT a2.id FROM ce_attempts a2
                WHERE a2.student_id = cs.id AND (cs.exam_id IS NULL OR a2.exam_id = cs.exam_id)
                ORDER BY a2.id DESC LIMIT 1
            )
            WHERE {' AND '.join(where_c)}
            ORDER BY COALESCE(ca.percentage, -1) DESC, cs.id DESC
            """,
            c_args,
        ).fetchall()

        out_cands: List[Dict[str, Any]] = []
        for r in rows:
            d = dict(r)
            astat = str(d.get("attempt_status") or "not_started").strip().lower()
            pct_val = round(float(d.get("percentage") or 0.0), 1) if d.get("attempt_id") is not None else None
            if status_f and status_f != "all":
                if status_f != astat:
                    continue
            if min_pct is not None and (pct_val is None or pct_val < min_pct):
                continue
            out_cands.append(
                {
                    "candidate_id": int(d["id"]),
                    "full_name": str(d.get("full_name") or ""),
                    "username": str(d.get("username") or ""),
                    "email": str(d.get("email") or ""),
                    "ce_exam_id": d.get("exam_id"),
                    "ce_exam_name": str(d.get("ce_exam_name") or ""),
                    "target_class": str(d.get("target_class") or ""),
                    "attempt_id": d.get("attempt_id"),
                    "score": d.get("score"),
                    "total": d.get("total"),
                    "percentage": pct_val,
                    "passed": bool(d.get("passed")) if d.get("attempt_id") is not None else False,
                    "status": astat,
                    "warnings_count": int(d.get("warnings_count") or 0),
                    "is_paused": bool(d.get("is_paused")),
                }
            )
            if len(out_cands) >= limit:
                break
        return {"ok": True, "total": len(out_cands), "candidates": out_cands}

    if tool_name == "simulate_ce_admissions":
        ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        cutoff = float(params["cutoff_pct"]) if params.get("cutoff_pct") is not None else float(ce.get("passing_score") or 50)
        cutoff = max(0.0, min(100.0, round(cutoff, 1)))
        capacity = int(params["capacity"]) if params.get("capacity") is not None and int(params["capacity"]) > 0 else None

        att_rows = []
        if table_exists(conn, "ce_attempts"):
            att_rows = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT ca.*, COALESCE(cs.full_name, '') AS full_name, COALESCE(cs.username, '') AS username
                    FROM ce_attempts ca
                    LEFT JOIN ce_students cs ON cs.id = ca.student_id
                    WHERE ca.exam_id = ? AND COALESCE(ca.status, 'pending') != 'in_progress'
                    ORDER BY ca.percentage DESC, ca.id ASC
                    """,
                    (cid,),
                ).fetchall()
            ]

        total_comp = len(att_rows)
        pcts = [round(float(r.get("percentage") or 0.0), 1) for r in att_rows]
        avg_pct = round(sum(pcts) / total_comp, 1) if total_comp else 0.0
        qualified = [r for r in att_rows if float(r.get("percentage") or 0.0) >= cutoff]
        qual_cnt = len(qualified)
        pass_rate = round((qual_cnt / total_comp) * 100.0, 1) if total_comp else 0.0

        borderline = []
        for r in att_rows:
            rp = round(float(r.get("percentage") or 0.0), 1)
            if (cutoff - 3.0) <= rp < cutoff:
                borderline.append(
                    {
                        "attempt_id": int(r["id"]),
                        "student_id": r.get("student_id"),
                        "full_name": str(r.get("full_name") or r.get("username") or f"Candidate #{r['id']}"),
                        "username": str(r.get("username") or ""),
                        "percentage": rp,
                        "gap_pct": round(cutoff - rp, 1),
                        "status": str(r.get("status") or "pending"),
                    }
                )

        raw_cmp = params.get("compare_cutoffs")
        if isinstance(raw_cmp, list) and raw_cmp:
            cmp_vals = sorted({max(0.0, min(100.0, round(float(x), 1))) for x in raw_cmp[:8]})
        else:
            cmp_vals = sorted({max(20.0, cutoff - 10.0), cutoff, min(95.0, cutoff + 10.0)})
        cmp_table = []
        for cv in cmp_vals:
            q_at_cv = sum(1 for pval in pcts if pval >= cv)
            cmp_table.append(
                {
                    "cutoff_pct": cv,
                    "qualified_count": q_at_cv,
                    "pass_rate_pct": round((q_at_cv / total_comp) * 100.0, 1) if total_comp else 0.0,
                }
            )

        top_cands = [
            {
                "rank": idx,
                "attempt_id": int(r["id"]),
                "full_name": str(r.get("full_name") or r.get("username") or f"Candidate #{r['id']}"),
                "username": str(r.get("username") or ""),
                "percentage": round(float(r.get("percentage") or 0.0), 1),
                "status": str(r.get("status") or "pending"),
            }
            for idx, r in enumerate(att_rows[:12], start=1)
        ]

        out_sim: Dict[str, Any] = {
            "ok": True,
            "ce_exam_id": cid,
            "ce_exam_name": str(ce["name"]),
            "target_class": str(ce.get("target_class") or ""),
            "cutoff_pct": cutoff,
            "total_completed": total_comp,
            "qualified_count": qual_cnt,
            "pass_rate_pct": pass_rate,
            "average_pct": avg_pct,
            "borderline_count": len(borderline),
            "borderline_candidates": borderline[:15],
            "top_candidates": top_cands,
            "cutoff_comparison": cmp_table,
        }
        if capacity:
            admitted_cap = min(capacity, qual_cnt)
            out_sim["capacity"] = capacity
            out_sim["admitted_within_capacity"] = admitted_cap
            if total_comp >= capacity and att_rows:
                out_sim["capacity_merit_cutoff_pct"] = round(float(att_rows[capacity - 1].get("percentage") or 0.0), 1)
        return out_sim

    if tool_name == "get_ce_settings":
        if not table_exists(conn, "ce_settings"):
            return {"ok": True, "settings": {}}
        row = conn.execute("SELECT * FROM ce_settings WHERE id = 1").fetchone()
        return {"ok": True, "settings": dict(row) if row else {}}

    if tool_name == "get_curriculum_coverage_matrix":
        cls_filter = str(params.get("class_name") or "").strip().lower()
        cls_rows = [dict(r) for r in conn.execute("SELECT * FROM classes ORDER BY display_order ASC, name ASC").fetchall()] if table_exists(conn, "classes") else []
        teacher_rows = [dict(r) for r in conn.execute("SELECT * FROM teachers ORDER BY id ASC").fetchall()] if table_exists(conn, "teachers") else []
        exam_rows = [dict(r) for r in conn.execute("SELECT * FROM exams WHERE COALESCE(deactivated, 0) = 0").fetchall()] if table_exists(conn, "exams") else []
        stu_rows = [dict(r) for r in conn.execute("SELECT class, status FROM students").fetchall()] if table_exists(conn, "students") else []

        teacher_classes_map: Dict[int, List[str]] = {}
        unassigned_teachers: List[str] = []
        for t in teacher_rows:
            tid = int(t["id"])
            t_cls = get_teacher_assigned_classes(conn, tid)
            teacher_classes_map[tid] = t_cls
            if not t_cls:
                unassigned_teachers.append(str(t.get("full_name") or t.get("username") or f"Teacher #{tid}"))

        matrix: List[Dict[str, Any]] = []
        for c in cls_rows:
            cname = str(c.get("name") or "").strip()
            if not cname:
                continue
            if cls_filter and cname.lower() != cls_filter:
                continue
            clow = cname.lower()
            form_t = ""
            assigned_t: List[str] = []
            for t in teacher_rows:
                tid = int(t["id"])
                tdisp = str(t.get("full_name") or t.get("username") or f"Teacher #{tid}")
                if str(t.get("class_teacher_of") or "").strip().lower() == clow and not form_t:
                    form_t = tdisp
                if any(tc.lower() == clow for tc in teacher_classes_map.get(tid, [])):
                    assigned_t.append(tdisp)

            c_exams = [e for e in exam_rows if str(e.get("class") or "").strip().lower() == clow]
            active_c_exams = [e for e in c_exams if int(e.get("active") or 0) == 1]
            subjs = sorted(
                {
                    str(e.get("subject_tag") or "").strip()
                    for e in c_exams
                    if str(e.get("subject_tag") or "").strip()
                }
            )
            stu_cnt = sum(
                1
                for s in stu_rows
                if str(s.get("class") or "").strip().lower() == clow and str(s.get("status") or "approved") == "approved"
            )
            matrix.append(
                {
                    "class_name": cname,
                    "form_teacher": form_t,
                    "assigned_teachers": assigned_t,
                    "student_count": stu_cnt,
                    "exam_count": len(c_exams),
                    "active_exam_count": len(active_c_exams),
                    "subjects_with_exams": subjs,
                    "has_gap": (not bool(form_t)) or (len(c_exams) == 0),
                }
            )

        missing_ft = [m["class_name"] for m in matrix if not m["form_teacher"]]
        zero_ex = [m["class_name"] for m in matrix if m["exam_count"] == 0]
        return {
            "ok": True,
            "total_classes": len(matrix),
            "covered_classes": sum(1 for m in matrix if not m["has_gap"]),
            "missing_form_teacher_classes": missing_ft,
            "zero_exam_classes": zero_ex,
            "unassigned_teachers": unassigned_teachers,
            "classes": matrix,
        }

    if tool_name == "run_school_operations_audit":
        cov = run_admin_v219_read_tool(conn, actor, "get_curriculum_coverage_matrix", {}, helpers) or {}
        matrix = cov.get("classes") or []
        uncovered_classes = [
            m["class_name"] for m in matrix if m.get("has_gap")
        ]
        unassigned_teachers = list(cov.get("unassigned_teachers") or [])

        empty_exams: List[str] = []
        unreleased_exams: List[str] = []
        if table_exists(conn, "exams"):
            ex_rows = [dict(r) for r in conn.execute("SELECT * FROM exams WHERE COALESCE(deactivated, 0) = 0 ORDER BY id DESC").fetchall()]
            for e in ex_rows:
                eid = int(e["id"])
                ename = str(e.get("name") or f"Exam #{eid}")
                qcnt = int(conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ?", (eid,)).fetchone()[0] or 0) if table_exists(conn, "questions") else 0
                if qcnt == 0:
                    empty_exams.append(ename)
                if table_exists(conn, "scores") and int(e.get("results_released") or 0) == 0:
                    scnt = int(conn.execute("SELECT COUNT(*) FROM scores WHERE exam_id = ? AND submitted = 1", (eid,)).fetchone()[0] or 0)
                    if scnt > 0:
                        unreleased_exams.append(ename)

        pending_stu = 0
        if table_exists(conn, "pending_registrations"):
            pending_stu += int(conn.execute("SELECT COUNT(*) FROM pending_registrations WHERE COALESCE(status, 'pending') = 'pending'").fetchone()[0] or 0)
        if table_exists(conn, "students") and "status" in table_columns(conn, "students"):
            pending_stu += int(conn.execute("SELECT COUNT(*) FROM students WHERE status = 'pending'").fetchone()[0] or 0)

        empty_ce_exams: List[str] = []
        ce_pending_adm = 0
        if table_exists(conn, "ce_exams"):
            for ce in conn.execute("SELECT id, name FROM ce_exams ORDER BY id DESC").fetchall():
                cid = int(ce["id"])
                cq = int(conn.execute("SELECT COUNT(*) FROM ce_questions WHERE exam_id = ?", (cid,)).fetchone()[0] or 0) if table_exists(conn, "ce_questions") else 0
                if cq == 0:
                    empty_ce_exams.append(str(ce["name"]))
        if table_exists(conn, "ce_attempts"):
            ca_done_sql = " AND completed_at IS NOT NULL" if "completed_at" in table_columns(conn, "ce_attempts") else ""
            ce_pending_adm = int(
                conn.execute(
                    f"SELECT COUNT(*) FROM ce_attempts WHERE COALESCE(status, 'pending') = 'pending'{ca_done_sql}"
                ).fetchone()[0]
                or 0
            )

        live_paused = 0
        if table_exists(conn, "scores") and "is_paused" in table_columns(conn, "scores"):
            live_paused = int(conn.execute("SELECT COUNT(*) FROM scores WHERE submitted = 0 AND is_paused = 1").fetchone()[0] or 0)

        checks = [
            {
                "ok": len(empty_exams) == 0,
                "label": "All active class exams contain questions" if not empty_exams else f"{len(empty_exams)} class exam(s) have 0 questions",
            },
            {
                "ok": len(unreleased_exams) == 0,
                "label": "All graded class exams have released results" if not unreleased_exams else f"{len(unreleased_exams)} graded exam(s) have withheld results",
            },
            {
                "ok": pending_stu == 0,
                "label": "Zero pending student approvals" if pending_stu == 0 else f"{pending_stu} student registration(s) awaiting approval",
            },
            {
                "ok": len(uncovered_classes) == 0,
                "label": "Every class has a Form Teacher and exam coverage" if not uncovered_classes else f"{len(uncovered_classes)} class(es) missing Form Teacher or exams",
            },
            {
                "ok": len(unassigned_teachers) == 0 and ce_pending_adm == 0,
                "label": "Staff assignments & Common Entrance admissions up to date"
                if (not unassigned_teachers and ce_pending_adm == 0)
                else f"{len(unassigned_teachers)} unassigned teacher(s), {ce_pending_adm} pending entrance admission(s)",
            },
        ]

        deductions = (
            min(30, len(empty_exams) * 15)
            + min(20, len(unreleased_exams) * 8)
            + min(15, pending_stu * 5)
            + min(20, len(uncovered_classes) * 8)
            + min(10, len(unassigned_teachers) * 5)
            + min(15, ce_pending_adm * 4)
            + min(10, len(empty_ce_exams) * 8)
        )
        health_score = max(10, min(100, 100 - deductions))
        return {
            "ok": True,
            "health_score": health_score,
            "ready": health_score >= 75 and len(empty_exams) == 0,
            "checks": checks,
            "empty_exams": empty_exams,
            "unreleased_exams": unreleased_exams,
            "uncovered_classes": uncovered_classes,
            "unassigned_teachers": unassigned_teachers,
            "pending_student_approvals": pending_stu,
            "empty_ce_exams": empty_ce_exams,
            "ce_pending_admissions": ce_pending_adm,
            "paused_live_attempts": live_paused,
        }

    if tool_name == "export_executive_report":
        rtype = str(params.get("report_type") or "principal_board_report").strip().lower()
        school_name = "CogniTara School"
        school_motto = ""
        academic_session = ""
        current_term = ""
        if table_exists(conn, "school_settings"):
            scols = table_columns(conn, "school_settings")
            pick = [c for c in ("school_name", "school_motto", "academic_session", "current_term") if c in scols]
            if pick:
                srow = conn.execute(f"SELECT {', '.join(pick)} FROM school_settings WHERE id = 1").fetchone()
                if srow:
                    sd = dict(srow)
                    school_name = str(sd.get("school_name") or school_name)
                    school_motto = str(sd.get("school_motto") or "")
                    academic_session = str(sd.get("academic_session") or "")
                    current_term = str(sd.get("current_term") or "")
        gen_ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

        if rtype == "ce_exam_paper":
            ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
            cid = int(ce["id"])
            inc_key = helpers["parse_bool"](params.get("include_answer_key"), True)
            q_res = run_admin_v219_read_tool(conn, actor, "get_ce_questions", {"ce_exam_id": cid, "limit": 100}, helpers) or {}
            sec_buckets: Dict[str, List[Dict[str, Any]]] = {}
            for idx, q in enumerate(q_res.get("questions") or [], start=1):
                sname = str(q.get("section_name") or "Section A")
                sec_buckets.setdefault(sname, []).append(
                    {
                        "number": idx,
                        "question": q["question"],
                        "options": {"A": q["option1"], "B": q["option2"], "C": q["option3"], "D": q["option4"]},
                        "answer": q["answer_letter"] if inc_key else "",
                        "explanation": q["explanation"] if inc_key else "",
                    }
                )
            pcard = {
                "kind": "exam_paper",
                "school_name": school_name,
                "exam_id": cid,
                "exam_name": str(ce["name"]),
                "class_name": f"Admission into {ce.get('target_class') or ''}".strip(),
                "subject": "Common Entrance Examination",
                "duration": int(ce.get("duration") or 60),
                "total_questions": len(q_res.get("questions") or []),
                "include_answer_key": inc_key,
                "sections": [{"section_name": k, "questions": v} for k, v in sec_buckets.items()],
            }
            return {"ok": True, "report_type": rtype, "printable_card": pcard}

        if rtype == "class_broadsheet":
            cname = str(params.get("class_name") or "").strip()
            if not cname and table_exists(conn, "classes"):
                fc = conn.execute("SELECT name FROM classes ORDER BY display_order ASC, name ASC LIMIT 1").fetchone()
                cname = str(fc["name"]) if fc else "SS 1"
            stus = [
                dict(r)
                for r in conn.execute(
                    "SELECT id, username, full_name, specialisation FROM students WHERE LOWER(class) = LOWER(?) AND COALESCE(status, 'approved') = 'approved' ORDER BY full_name ASC",
                    (cname,),
                ).fetchall()
            ]
            ex_list = [
                dict(r)
                for r in conn.execute(
                    "SELECT id, name, subject_tag FROM exams WHERE LOWER(class) = LOWER(?) AND COALESCE(deactivated, 0) = 0 ORDER BY id ASC",
                    (cname,),
                ).fetchall()
            ]
            subj_cols: List[Tuple[int, str]] = [
                (int(e["id"]), str(e.get("subject_tag") or e.get("name") or f"Exam {e['id']}")[:18]) for e in ex_list[:8]
            ]
            score_map: Dict[Tuple[int, int], float] = {}
            if ex_list and table_exists(conn, "scores"):
                eids = [int(e["id"]) for e in ex_list]
                ph = ",".join("?" for _ in eids)
                for sr in conn.execute(f"SELECT student_id, exam_id, percentage FROM scores WHERE exam_id IN ({ph}) AND submitted = 1", eids).fetchall():
                    score_map[(int(sr["student_id"]), int(sr["exam_id"]))] = round(float(sr["percentage"] or 0.0), 1)

            raw_rows: List[Dict[str, Any]] = []
            for s in stus:
                sid = int(s["id"])
                vals: List[float] = []
                subj_cells: List[str] = []
                for eid, _slbl in subj_cols:
                    v = score_map.get((sid, eid))
                    if v is not None:
                        vals.append(v)
                        subj_cells.append(f"{v}%")
                    else:
                        subj_cells.append("-")
                avg_s = round(sum(vals) / len(vals), 1) if vals else 0.0
                raw_rows.append(
                    {
                        "student_id": sid,
                        "full_name": str(s.get("full_name") or s["username"]),
                        "username": str(s["username"]),
                        "subjects_taken": len(vals),
                        "average_pct": avg_s,
                        "subject_cells": subj_cells,
                    }
                )
            raw_rows.sort(key=lambda r: (-r["average_pct"], r["full_name"]))
            columns = ["Rank", "Student Name", "Username"] + [lbl for _, lbl in subj_cols] + ["Average"]
            rows_out = []
            for idx, r in enumerate(raw_rows, start=1):
                cells = [str(idx), r["full_name"], f"@{r['username']}"] + r["subject_cells"] + [f"{r['average_pct']}%"]
                rows_out.append({**r, "rank": idx, "cells": cells})
            cls_avg = round(sum(r["average_pct"] for r in rows_out) / len(rows_out), 1) if rows_out else 0.0
            pcard = {
                "kind": "executive_report",
                "report_type": "class_broadsheet",
                "school_name": school_name,
                "school_motto": school_motto,
                "academic_session": academic_session,
                "current_term": current_term,
                "generated_at": gen_ts,
                "title": f"{cname} Master Result Broadsheet",
                "subtitle": f"{current_term} {academic_session}".strip() or "Official Class Broadsheet",
                "kpis": [
                    {"label": "Class", "value": cname},
                    {"label": "Students", "value": str(len(rows_out))},
                    {"label": "Subjects", "value": str(len(subj_cols))},
                    {"label": "Class Mean", "value": f"{cls_avg}%"},
                ],
                "columns": columns,
                "rows": rows_out,
            }
            return {"ok": True, "report_type": rtype, "class_name": cname, "printable_card": pcard}

        if rtype == "ce_merit_list":
            ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
            cid = int(ce["id"])
            cutoff = float(params["cutoff_pct"]) if params.get("cutoff_pct") is not None else float(ce.get("passing_score") or 50)
            sim = run_admin_v219_read_tool(conn, actor, "simulate_ce_admissions", {"ce_exam_id": cid, "cutoff_pct": cutoff}, helpers) or {}
            att_rows = conn.execute(
                """
                SELECT ca.*, COALESCE(cs.full_name, '') AS full_name, COALESCE(cs.username, '') AS username
                FROM ce_attempts ca
                LEFT JOIN ce_students cs ON cs.id = ca.student_id
                WHERE ca.exam_id = ? AND COALESCE(ca.status, 'pending') != 'in_progress'
                ORDER BY ca.percentage DESC, ca.id ASC
                """,
                (cid,),
            ).fetchall()
            columns = ["Rank", "Candidate Name", "Username", "Score", "Percentage", "Qualification", "Admission Status"]
            rows_out = []
            for idx, r in enumerate(att_rows, start=1):
                d = dict(r)
                pct = round(float(d.get("percentage") or 0.0), 1)
                qual = "Qualified" if pct >= cutoff else ("Borderline" if pct >= cutoff - 3.0 else "Below Cutoff")
                st_txt = str(d.get("status") or "pending").title()
                fname = str(d.get("full_name") or d.get("username") or f"Candidate #{d['id']}")
                rows_out.append(
                    {
                        "rank": idx,
                        "full_name": fname,
                        "username": str(d.get("username") or ""),
                        "percentage": pct,
                        "qualification": qual,
                        "status": st_txt,
                        "cells": [str(idx), fname, f"@{d.get('username') or ''}", f"{d.get('score') or 0}/{d.get('total') or 0}", f"{pct}%", qual, st_txt],
                    }
                )
            pcard = {
                "kind": "executive_report",
                "report_type": "ce_merit_list",
                "school_name": school_name,
                "school_motto": school_motto,
                "academic_session": academic_session,
                "current_term": current_term,
                "generated_at": gen_ts,
                "title": f"Common Entrance Merit List: {ce['name']}",
                "subtitle": f"Target Admission Class: {ce.get('target_class') or ''} | Cutoff: {cutoff}%",
                "kpis": [
                    {"label": "Completed", "value": str(sim.get("total_completed", 0))},
                    {"label": "Qualified", "value": str(sim.get("qualified_count", 0))},
                    {"label": "Pass Rate", "value": f"{sim.get('pass_rate_pct', 0)}%"},
                    {"label": "Average", "value": f"{sim.get('average_pct', 0)}%"},
                ],
                "columns": columns,
                "rows": rows_out,
            }
            return {"ok": True, "report_type": rtype, "ce_exam_id": cid, "printable_card": pcard}

        # Default: principal_board_report
        audit = run_admin_v219_read_tool(conn, actor, "run_school_operations_audit", {}, helpers) or {}
        cov = run_admin_v219_read_tool(conn, actor, "get_curriculum_coverage_matrix", {}, helpers) or {}
        total_stu = int(conn.execute("SELECT COUNT(*) FROM students WHERE COALESCE(status, 'approved') = 'approved'").fetchone()[0] or 0) if table_exists(conn, "students") else 0
        total_tea = int(conn.execute("SELECT COUNT(*) FROM teachers").fetchone()[0] or 0) if table_exists(conn, "teachers") else 0
        total_ex = int(conn.execute("SELECT COUNT(*) FROM exams WHERE COALESCE(deactivated, 0) = 0").fetchone()[0] or 0) if table_exists(conn, "exams") else 0
        avg_all = 0.0
        if table_exists(conn, "scores"):
            ar = conn.execute("SELECT AVG(percentage) FROM scores WHERE submitted = 1").fetchone()
            if ar and ar[0] is not None:
                avg_all = round(float(ar[0]), 1)

        columns = ["Class", "Form Teacher", "Students", "Exams", "Subjects Covered", "Status"]
        rows_out = []
        for m in cov.get("classes") or []:
            subjs_txt = ", ".join(m.get("subjects_with_exams") or []) or "None"
            st_lbl = "Action Needed" if m.get("has_gap") else "Ready"
            rows_out.append(
                {
                    "class_name": m["class_name"],
                    "cells": [
                        m["class_name"],
                        m.get("form_teacher") or "Unassigned",
                        str(m.get("student_count", 0)),
                        str(m.get("exam_count", 0)),
                        subjs_txt,
                        st_lbl,
                    ],
                }
            )
        pcard = {
            "kind": "executive_report",
            "report_type": "principal_board_report",
            "school_name": school_name,
            "school_motto": school_motto,
            "academic_session": academic_session,
            "current_term": current_term,
            "generated_at": gen_ts,
            "title": "Principal & Board Executive Operations Report",
            "subtitle": f"{current_term} {academic_session}".strip() or "Whole-School Academic & Operational Digest",
            "kpis": [
                {"label": "Readiness Score", "value": f"{audit.get('health_score', 100)}/100"},
                {"label": "Students", "value": str(total_stu)},
                {"label": "Teachers", "value": str(total_tea)},
                {"label": "School Mean", "value": f"{avg_all}%"},
            ],
            "columns": columns,
            "rows": rows_out,
            "notes": [c.get("label", "") for c in (audit.get("checks") or []) if isinstance(c, dict)],
        }
        return {"ok": True, "report_type": "principal_board_report", "total_exams": total_ex, "printable_card": pcard}

    if tool_name == "list_admins":
        if not table_exists(conn, "admin"):
            return {"ok": True, "total": 0, "admins": []}
        from cognitara.database.initialization import ensure_admin_identity_schema
        ensure_admin_identity_schema(conn)
        school_name = "CogniTara School"
        if table_exists(conn, "school_settings"):
            sr = conn.execute("SELECT school_name FROM school_settings WHERE id = 1").fetchone()
            if sr and str(sr["school_name"] or "").strip():
                school_name = str(sr["school_name"]).strip()
        rows = conn.execute(
            "SELECT id, username, COALESCE(full_name, '') AS full_name, COALESCE(is_superadmin, 0) AS is_superadmin FROM admin ORDER BY COALESCE(is_superadmin, 0) DESC, id ASC"
        ).fetchall()
        adms = [
            {
                "id": int(r["id"]),
                "username": str(r["username"]),
                "full_name": school_name if int(r["is_superadmin"] or 0) == 1 else (str(r["full_name"] or "").strip() or str(r["username"])),
                "is_super_admin": bool(int(r["is_superadmin"] or 0) == 1),
                "is_current_actor": int(r["id"]) == int(actor.user_id),
            }
            for r in rows
        ]
        return {"ok": True, "total": len(adms), "admins": adms}

    if tool_name == "list_exam_attempts":
        if not table_exists(conn, "scores"):
            return {"ok": True, "total": 0, "attempts": []}
        where_a = ["1=1"]
        a_args: List[Any] = []
        if params.get("exam_id"):
            where_a.append("sc.exam_id = ?")
            a_args.append(int(params["exam_id"]))
        elif params.get("exam_name"):
            where_a.append("LOWER(e.name) LIKE ?")
            a_args.append(f"%{str(params['exam_name']).strip().lower()}%")
        if params.get("class_name"):
            where_a.append("LOWER(COALESCE(st.class, e.class, '')) = LOWER(?)")
            a_args.append(str(params["class_name"]).strip())
        st_f = str(params.get("status") or "all").strip().lower()
        if st_f == "completed":
            where_a.append("sc.submitted = 1")
        elif st_f == "in_progress":
            where_a.append("sc.submitted = 0 AND COALESCE(sc.is_paused, 0) = 0")
        elif st_f == "paused":
            where_a.append("sc.submitted = 0 AND COALESCE(sc.is_paused, 0) = 1")
        if params.get("search"):
            sl = f"%{str(params['search']).strip().lower()}%"
            where_a.append("(LOWER(COALESCE(st.full_name, '')) LIKE ? OR LOWER(COALESCE(st.username, '')) LIKE ?)")
            a_args.extend([sl, sl])
        limit = max(1, min(120, int(params.get("limit") or 50)))
        rows = conn.execute(
            f"""
            SELECT sc.id, sc.student_id, sc.exam_id, sc.score, sc.total, sc.percentage, sc.grade_label,
                   sc.submitted, sc.status, sc.warnings_count, sc.is_paused,
                   COALESCE(st.full_name, st.username, '') AS student_name,
                   COALESCE(st.username, '') AS username,
                   COALESCE(st.class, '') AS class_name,
                   COALESCE(e.name, '') AS exam_name
            FROM scores sc
            LEFT JOIN students st ON st.id = sc.student_id
            LEFT JOIN exams e ON e.id = sc.exam_id
            WHERE {' AND '.join(where_a)}
            ORDER BY sc.id DESC
            LIMIT ?
            """,
            a_args + [limit],
        ).fetchall()
        atts = [dict(r) for r in rows]
        return {"ok": True, "total": len(atts), "attempts": atts}

    if tool_name == "get_db_and_cloud_health":
        target_tables = (
            "admin",
            "teachers",
            "students",
            "pending_registrations",
            "classes",
            "exams",
            "questions",
            "scores",
            "ce_exams",
            "ce_questions",
            "ce_students",
            "ce_attempts",
            "audit_logs",
        )
        counts: Dict[str, int] = {}
        for t in target_tables:
            if table_exists(conn, t):
                counts[t] = int(conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] or 0)
            else:
                counts[t] = 0
        page_count = int(conn.execute("PRAGMA page_count").fetchone()[0] or 0)
        page_size = int(conn.execute("PRAGMA page_size").fetchone()[0] or 4096)
        freelist = int(conn.execute("PRAGMA freelist_count").fetchone()[0] or 0)
        jmode = str(conn.execute("PRAGMA journal_mode").fetchone()[0] or "memory")
        online_enabled = False
        if table_exists(conn, "school_settings") and "online_portal_enabled" in table_columns(conn, "school_settings"):
            sr = conn.execute("SELECT online_portal_enabled FROM school_settings WHERE id = 1").fetchone()
            online_enabled = bool(sr[0]) if sr else False
        return {
            "ok": True,
            "platform": "offline",
            "journal_mode": jmode,
            "db_size_bytes": page_count * page_size,
            "freelist_pages": freelist,
            "online_portal_enabled": online_enabled,
            "tables": counts,
        }

    if tool_name == "list_ce_teacher_access":
        if not table_exists(conn, "ce_teacher_permissions"):
            return {"ok": True, "count": 0, "grants": []}
        where_g: List[str] = ["p.deleted_at IS NULL"]
        g_args: List[Any] = []
        if params.get("teacher_id") or params.get("teacher_name"):
            tc = _resolve_teacher_row(conn, helpers, params.get("teacher_id"), params.get("teacher_name"), "teacher")
            where_g.append("p.teacher_id = ?")
            g_args.append(int(tc["id"]))
        if params.get("ce_exam_id") or params.get("ce_exam_name"):
            ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id"), params.get("ce_exam_name"), allow_default_first=False)
            where_g.append("(p.ce_exam_id = ? OR p.ce_exam_id IS NULL)")
            g_args.append(int(ce["id"]))
        rows = conn.execute(
            f"""
            SELECT p.id, p.sync_uid, p.teacher_id, p.ce_exam_id, p.permission_level, p.granted_by, p.created_at,
                   COALESCE(t.full_name, t.username, '') AS teacher_name,
                   COALESCE(t.username, '') AS teacher_username,
                   COALESCE(ce.name, '') AS ce_exam_name
            FROM ce_teacher_permissions p
            LEFT JOIN teachers t ON t.id = p.teacher_id
            LEFT JOIN ce_exams ce ON ce.id = p.ce_exam_id
            WHERE {' AND '.join(where_g)}
            ORDER BY CASE WHEN p.ce_exam_id IS NULL THEN 0 ELSE 1 END, p.id DESC
            """,
            g_args,
        ).fetchall()
        grants_out = []
        for r in rows:
            d = dict(r)
            cid_val = int(d["ce_exam_id"]) if d.get("ce_exam_id") is not None else None
            grants_out.append({
                "id": int(d["id"]),
                "teacher_id": int(d["teacher_id"]),
                "teacher_name": str(d.get("teacher_name") or ""),
                "teacher_username": str(d.get("teacher_username") or ""),
                "ce_exam_id": cid_val,
                "ce_exam_name": str(d.get("ce_exam_name") or "") if cid_val is not None else "Global (All Common Entrance Exams)",
                "permission_level": str(d.get("permission_level") or "questions_only"),
                "scope_label": "Global" if cid_val is None else str(d.get("ce_exam_name") or f"CE Exam #{cid_val}"),
                "granted_by": str(d.get("granted_by") or "admin"),
            })
        return {"ok": True, "count": len(grants_out), "grants": grants_out}

    if tool_name == "list_exam_collaborators":
        exam = helpers["resolve_exam_for_actor"](conn, actor, params.get("exam_id"), params.get("exam_name"))
        eid = int(exam["id"])
        from cognitara.security.permissions import list_exam_collaborators

        collabs = list_exam_collaborators(conn, eid)
        owner_tid = exam.get("teacher_id")
        owner_name = ""
        if owner_tid is not None and table_exists(conn, "teachers"):
            trow = conn.execute("SELECT full_name, username FROM teachers WHERE id = ?", (int(owner_tid),)).fetchone()
            if trow:
                owner_name = str(trow["full_name"] or trow["username"] or "")
        return {
            "ok": True,
            "exam_id": eid,
            "exam_name": str(exam.get("name") or ""),
            "owner_teacher_id": int(owner_tid) if owner_tid is not None else None,
            "owner_teacher_name": owner_name,
            "count": len(collabs),
            "collaborators": collabs,
        }

    if tool_name == "list_school_subjects":
        if not table_exists(conn, "subjects"):
            return {"ok": True, "total": 0, "subjects": []}
        from cognitara.services.subject_service import get_department_analytics_summary, list_subjects

        inc_inact = helpers["parse_bool"](params.get("include_inactive"), False)
        subjs = list_subjects(conn, include_inactive=inc_inact, with_exam_counts=True)
        out: Dict[str, Any] = {
            "ok": True,
            "total": len(subjs),
            "subjects": subjs,
        }
        if helpers["parse_bool"](params.get("with_department_analytics"), getattr(actor, "role", "") == "admin"):
            dept = get_department_analytics_summary(conn)
            out["departments"] = dept.get("departments") or []
            out["unassessed_subjects"] = dept.get("unassessed_subjects") or []
        return out

    if tool_name == "get_usage_insights_report":
        from cognitara.services.usage_telemetry import build_usage_insights_report

        w_raw = params.get("window_days")
        try:
            w_days = int(w_raw) if w_raw is not None else 30
        except Exception:
            w_days = 30
        if w_days not in (7, 30, 90):
            w_days = 30 if w_days <= 45 else 90
        surface_f = str(params.get("surface") or "all").strip().lower()
        rep = build_usage_insights_report(conn, window_days=w_days, surface_filter=surface_f)
        # Ensure zero banned long dashes anywhere in recommendations
        recs = [
            str(r).replace("\u2014", " - ").replace("\u2013", "-")
            for r in (rep.get("recommendations") or [])
        ]
        rep["recommendations"] = recs
        rep["used_features_count"] = int(rep.get("active_features_count") or 0)
        rep["total_features_count"] = int(rep.get("total_features") or 0)
        rep["ok"] = True
        return rep

    return None


# ---------------------------------------------------------------------------
# Admin & Delegated Confirmed Write Actions + 30-min HMAC Undo (SQLite)
# ---------------------------------------------------------------------------

def execute_admin_v219_write_action(
    conn: sqlite3.Connection,
    actor: Any,
    action_type: str,
    params: Dict[str, Any],
    undo: bool,
    undo_payload: Dict[str, Any],
    helpers: Dict[str, Any],
    sign_undo_fn: Any,
    verify_undo_fn: Any,
) -> Optional[Dict[str, Any]]:
    if action_type not in ADMIN_V219_WRITE_ACTIONS:
        return None
    if getattr(actor, "role", "") != "admin":
        _enforce_teacher_ce_gate(
            conn,
            actor,
            action_type,
            params,
            helpers,
            is_write=True,
            undo=undo,
            undo_payload=undo_payload,
        )

    secret = helpers["get_undo_hmac_secret"]()
    table_exists = helpers["table_exists"]
    table_columns = helpers["table_columns"]
    write_audit = helpers["write_audit"]
    require_int = helpers["require_int"]
    parse_bool = helpers["parse_bool"]

    def _sign(payload: Dict[str, Any]) -> Dict[str, Any]:
        return sign_undo_fn(secret, actor, action_type, payload)

    def _verify() -> None:
        verify_undo_fn(secret, actor, action_type, undo_payload)

    # 1. create_ce_exam
    if action_type == "create_ce_exam":
        if not table_exists(conn, "ce_exams"):
            raise ValueError("Common Entrance module is not initialized in this database.")
        if undo:
            _verify()
            cid = require_int(undo_payload.get("ce_exam_id"), "ce_exam_id")
            att = int(conn.execute("SELECT COUNT(*) FROM ce_attempts WHERE exam_id = ?", (cid,)).fetchone()[0] or 0) if table_exists(conn, "ce_attempts") else 0
            if att > 0:
                raise ValueError("Cannot undo Common Entrance exam creation after candidate attempts exist.")
            if table_exists(conn, "ce_questions"):
                conn.execute("DELETE FROM ce_questions WHERE exam_id = ?", (cid,))
            if table_exists(conn, "ce_question_groups"):
                conn.execute("DELETE FROM ce_question_groups WHERE exam_id = ?", (cid,))
            if table_exists(conn, "ce_sections"):
                conn.execute("DELETE FROM ce_sections WHERE exam_id = ?", (cid,))
            conn.execute("DELETE FROM ce_exams WHERE id = ?", (cid,))
            write_audit(conn, actor, f"Undid Common Entrance exam creation (#{cid})")
            conn.commit()
            return {"ok": True, "message": "Removed newly created Common Entrance exam.", "refresh_hint": "common_entrance"}

        name = str(params.get("name") or "").strip()[:140]
        if not name:
            raise ValueError("Provide a Common Entrance exam name.")
        target_class = str(params.get("target_class") or "JSS 1").strip()[:60] or "JSS 1"
        duration = max(10, min(360, int(params.get("duration") or 60)))
        passing_score = max(1, min(100, int(params.get("passing_score") or 50)))
        description = str(params.get("description") or "").strip()[:400]
        active_val = 1 if parse_bool(params.get("active"), True) else 0
        cur = conn.execute(
            "INSERT INTO ce_exams (name, description, target_class, duration, passing_score, active) VALUES (?, ?, ?, ?, ?, ?)",
            (name, description, target_class, duration, passing_score, active_val),
        )
        cid = int(cur.lastrowid)
        sec_id = None
        if table_exists(conn, "ce_sections"):
            scur = conn.execute(
                "INSERT INTO ce_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)",
                (cid,),
            )
            sec_id = int(scur.lastrowid)
        write_audit(conn, actor, f"Created Common Entrance exam '{name}' (#{cid}) for {target_class}")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": cid,
            "created_ce_exam_id": cid,
            "ce_exam_name": name,
            "exam_name": name,
            "section_id": sec_id,
            "created_ce_section_id": sec_id,
            "href": "/admin/common-entrance",
            "message": f"Created Common Entrance exam '{name}' for {target_class} ({duration} min, cutoff {passing_score}%).",
            "undo_payload": _sign({"ce_exam_id": cid}),
            "refresh_hint": "common_entrance",
        }

    # 2. update_ce_exam
    if action_type == "update_ce_exam":
        ce_cols = table_columns(conn, "ce_exams")
        if undo:
            _verify()
            cid = require_int(undo_payload.get("ce_exam_id"), "ce_exam_id")
            prev = undo_payload.get("prev") if isinstance(undo_payload.get("prev"), dict) else {}
            sets: List[str] = []
            vals: List[Any] = []
            for k in ("name", "description", "target_class", "duration", "passing_score", "total_questions_to_show", "calculator_type", "max_warnings", "results_released"):
                if k in ce_cols and k in prev:
                    sets.append(f"{k} = ?")
                    vals.append(prev[k])
            if sets:
                vals.append(cid)
                conn.execute(f"UPDATE ce_exams SET {', '.join(sets)} WHERE id = ?", vals)
            write_audit(conn, actor, f"Restored Common Entrance exam #{cid} settings")
            conn.commit()
            return {"ok": True, "message": "Restored previous Common Entrance exam settings.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        prev_snap = {
            k: ce.get(k)
            for k in ("name", "description", "target_class", "duration", "passing_score", "total_questions_to_show", "calculator_type", "max_warnings", "results_released")
            if k in ce_cols
        }
        nxt_name = str(params.get("name") or ce.get("name") or "").strip()[:140] or str(ce["name"])
        nxt_desc = str(params["description"]).strip()[:400] if params.get("description") is not None else str(ce.get("description") or "")
        nxt_cls = str(params.get("target_class") or ce.get("target_class") or "JSS 1").strip()[:60]
        nxt_dur = max(10, min(360, int(params["duration"]))) if params.get("duration") is not None else int(ce.get("duration") or 60)
        nxt_pass = max(1, min(100, int(params["passing_score"]))) if params.get("passing_score") is not None else int(ce.get("passing_score") or 50)
        nxt_tot = max(1, min(500, int(params["total_questions_to_show"]))) if params.get("total_questions_to_show") is not None else int(ce.get("total_questions_to_show") or 100)
        nxt_calc = str(params.get("calculator_type") or ce.get("calculator_type") or "none").strip().lower()
        if nxt_calc not in ("none", "simple", "advanced"):
            nxt_calc = "none"
        nxt_warn = max(1, min(20, int(params["max_warnings"]))) if params.get("max_warnings") is not None else int(ce.get("max_warnings") or 5)
        nxt_rel = (1 if parse_bool(params.get("results_released"), False) else 0) if params.get("results_released") is not None else int(ce.get("results_released") or 0)

        updates = [
            ("name", nxt_name),
            ("description", nxt_desc),
            ("target_class", nxt_cls),
            ("duration", nxt_dur),
            ("passing_score", nxt_pass),
            ("total_questions_to_show", nxt_tot),
            ("calculator_type", nxt_calc),
            ("max_warnings", nxt_warn),
            ("results_released", nxt_rel),
        ]
        sets = [f"{k} = ?" for k, _ in updates if k in ce_cols]
        vals = [v for k, v in updates if k in ce_cols] + [cid]
        conn.execute(f"UPDATE ce_exams SET {', '.join(sets)} WHERE id = ?", vals)
        write_audit(conn, actor, f"Updated Common Entrance exam '{nxt_name}' (#{cid})")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": cid,
            "ce_exam_name": nxt_name,
            "message": f"Updated Common Entrance exam '{nxt_name}' ({nxt_dur} min, cutoff {nxt_pass}%).",
            "undo_payload": _sign({"ce_exam_id": cid, "prev": prev_snap}),
            "refresh_hint": "common_entrance",
        }

    # 3. toggle_ce_exam_active
    if action_type == "toggle_ce_exam_active":
        if undo:
            _verify()
            cid = require_int(undo_payload.get("ce_exam_id"), "ce_exam_id")
            prev = 1 if parse_bool(undo_payload.get("prev_active"), True) else 0
            conn.execute("UPDATE ce_exams SET active = ? WHERE id = ?", (prev, cid))
            write_audit(conn, actor, f"Undid Common Entrance active toggle on #{cid}")
            conn.commit()
            return {"ok": True, "message": f"Restored Common Entrance exam status to {'active' if prev else 'stopped'}.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        prev = int(ce.get("active") or 0)
        target = 1 if parse_bool(params.get("active"), not bool(prev)) else 0
        conn.execute("UPDATE ce_exams SET active = ? WHERE id = ?", (target, cid))
        write_audit(conn, actor, f"{'Activated' if target else 'Stopped'} Common Entrance exam '{ce['name']}' (#{cid})")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": cid,
            "ce_exam_name": str(ce["name"]),
            "exam_name": str(ce["name"]),
            "message": f"{'Activated' if target else 'Stopped'} Common Entrance exam '{ce['name']}'.",
            "undo_payload": _sign({"ce_exam_id": cid, "prev_active": prev}),
            "refresh_hint": "common_entrance",
        }

    # 4. delete_ce_exam
    if action_type == "delete_ce_exam":
        from cognitara.services.copilot_memory import consume_undo_snapshot, save_undo_snapshot

        if undo:
            _verify()
            snap_id = str(undo_payload.get("snapshot_id") or "").strip()
            snap = consume_undo_snapshot(conn, actor, snap_id, action_type) if snap_id else None
            if not isinstance(snap, dict) or not isinstance(snap.get("ce_exam"), dict):
                raise ValueError("Undo snapshot for deleted Common Entrance exam expired.")
            ce_d = snap["ce_exam"]
            ce_cols = [k for k in ce_d.keys() if k in table_columns(conn, "ce_exams")]
            conn.execute(
                f"INSERT INTO ce_exams ({', '.join(ce_cols)}) VALUES ({','.join('?' for _ in ce_cols)})",
                [ce_d[k] for k in ce_cols],
            )
            for tbl, key in (("ce_sections", "sections"), ("ce_question_groups", "groups"), ("ce_questions", "questions")):
                if table_exists(conn, tbl):
                    tcols = table_columns(conn, tbl)
                    for row_d in snap.get(key) or []:
                        rk = [k for k in row_d.keys() if k in tcols]
                        if rk:
                            conn.execute(f"INSERT INTO {tbl} ({', '.join(rk)}) VALUES ({','.join('?' for _ in rk)})", [row_d[k] for k in rk])
            write_audit(conn, actor, f"Restored deleted Common Entrance exam '{ce_d.get('name')}'")
            conn.commit()
            return {"ok": True, "message": f"Restored Common Entrance exam '{ce_d.get('name')}'.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        if table_exists(conn, "ce_attempts"):
            att = int(conn.execute("SELECT COUNT(*) FROM ce_attempts WHERE exam_id = ?", (cid,)).fetchone()[0] or 0)
            if att > 0:
                raise ValueError(f"Cannot delete '{ce['name']}' because {att} candidate attempt(s) exist. Stop/deactivate it instead.")
        secs = [dict(r) for r in conn.execute("SELECT * FROM ce_sections WHERE exam_id = ?", (cid,)).fetchall()] if table_exists(conn, "ce_sections") else []
        grps = [dict(r) for r in conn.execute("SELECT * FROM ce_question_groups WHERE exam_id = ?", (cid,)).fetchall()] if table_exists(conn, "ce_question_groups") else []
        qs = [dict(r) for r in conn.execute("SELECT * FROM ce_questions WHERE exam_id = ?", (cid,)).fetchall()] if table_exists(conn, "ce_questions") else []
        snap_id = save_undo_snapshot(conn, actor, action_type, {"ce_exam": ce, "sections": secs, "groups": grps, "questions": qs})
        if table_exists(conn, "ce_questions"):
            conn.execute("DELETE FROM ce_questions WHERE exam_id = ?", (cid,))
        if table_exists(conn, "ce_question_groups"):
            conn.execute("DELETE FROM ce_question_groups WHERE exam_id = ?", (cid,))
        if table_exists(conn, "ce_sections"):
            conn.execute("DELETE FROM ce_sections WHERE exam_id = ?", (cid,))
        conn.execute("DELETE FROM ce_exams WHERE id = ?", (cid,))
        write_audit(conn, actor, f"Deleted 0-attempt Common Entrance exam '{ce['name']}' (#{cid})")
        conn.commit()
        return {
            "ok": True,
            "message": f"Deleted Common Entrance exam '{ce['name']}'.",
            "undo_payload": _sign({"ce_exam_id": cid, "snapshot_id": snap_id}),
            "refresh_hint": "common_entrance",
        }

    # 5. add_ce_section
    if action_type == "add_ce_section":
        if undo:
            _verify()
            sid = require_int(undo_payload.get("section_id"), "section_id")
            qcnt = int(conn.execute("SELECT COUNT(*) FROM ce_questions WHERE section_id = ?", (sid,)).fetchone()[0] or 0) if table_exists(conn, "ce_questions") else 0
            if qcnt > 0:
                raise ValueError("Cannot undo section creation because questions have been added to it.")
            conn.execute("DELETE FROM ce_sections WHERE id = ?", (sid,))
            write_audit(conn, actor, f"Undid Common Entrance section #{sid}")
            conn.commit()
            return {"ok": True, "message": "Removed newly added Common Entrance section.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        sname = str(params.get("section_name") or "").strip()[:120]
        if not sname:
            raise ValueError("Provide section_name.")
        qshow = max(0, min(300, int(params.get("questions_to_show") or 0)))
        rand = 1 if parse_bool(params.get("randomize"), True) else 0
        max_ord = int(conn.execute("SELECT COALESCE(MAX(section_order), 0) FROM ce_sections WHERE exam_id = ?", (cid,)).fetchone()[0] or 0)
        cur = conn.execute(
            "INSERT INTO ce_sections (exam_id, section_name, section_order, questions_to_show, randomize, active) VALUES (?, ?, ?, ?, ?, 1)",
            (cid, sname, max_ord + 1, qshow, rand),
        )
        sid = int(cur.lastrowid)
        write_audit(conn, actor, f"Added section '{sname}' (#{sid}) to Common Entrance exam '{ce['name']}'")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": cid,
            "ce_exam_name": str(ce["name"]),
            "section_id": sid,
            "created_section_id": sid,
            "section_name": sname,
            "created_section_name": sname,
            "message": f"Added section '{sname}' to '{ce['name']}'.",
            "undo_payload": _sign({"ce_exam_id": cid, "section_id": sid}),
            "refresh_hint": "common_entrance",
        }

    def _ce_exam_id_from_section_or_params() -> Any:
        explicit = params.get("ce_exam_id") or params.get("exam_id")
        if explicit is not None and str(explicit).strip() != "":
            return explicit
        if params.get("ce_exam_name") or params.get("exam_name"):
            return None
        if params.get("section_id") is not None and str(params.get("section_id")).strip() != "" and table_exists(conn, "ce_sections"):
            try:
                sec_row = conn.execute(
                    "SELECT exam_id FROM ce_sections WHERE id = ?",
                    (int(params.get("section_id")),),
                ).fetchone()
                if sec_row and sec_row["exam_id"] is not None:
                    return int(sec_row["exam_id"])
            except Exception:
                pass
        return None

    # 6. rename_ce_section
    if action_type == "rename_ce_section":
        if undo:
            _verify()
            sid = require_int(undo_payload.get("section_id"), "section_id")
            prev_n = str(undo_payload.get("prev_name") or "").strip()
            conn.execute("UPDATE ce_sections SET section_name = ? WHERE id = ?", (prev_n, sid))
            write_audit(conn, actor, f"Restored Common Entrance section #{sid} name to '{prev_n}'")
            conn.commit()
            return {"ok": True, "updated_section_id": sid, "updated_section_name": prev_n, "message": f"Restored section name to '{prev_n}'.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, _ce_exam_id_from_section_or_params(), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        sec = resolve_ce_section(conn, helpers, cid, params.get("section_id"), params.get("section_name"), allow_default_first=True)
        new_name = str(params.get("new_name") or "").strip()[:120]
        if not new_name:
            raise ValueError("Provide new_name.")
        sid = int(sec["id"])
        prev_name = str(sec.get("section_name") or "")
        conn.execute("UPDATE ce_sections SET section_name = ? WHERE id = ?", (new_name, sid))
        write_audit(conn, actor, f"Renamed Common Entrance section '{prev_name}' -> '{new_name}' in '{ce['name']}'")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": cid,
            "section_id": sid,
            "updated_section_id": sid,
            "updated_section_name": new_name,
            "message": f"Renamed section '{prev_name}' to '{new_name}' in '{ce['name']}'.",
            "undo_payload": _sign({"ce_exam_id": cid, "section_id": sid, "prev_name": prev_name}),
            "refresh_hint": "common_entrance",
        }

    # 7. update_ce_section
    if action_type == "update_ce_section":
        if undo:
            _verify()
            sid = require_int(undo_payload.get("section_id"), "section_id")
            conn.execute(
                "UPDATE ce_sections SET section_name = ?, questions_to_show = ?, randomize = ?, section_order = ? WHERE id = ?",
                (
                    str(undo_payload.get("prev_name") or "Section A"),
                    int(undo_payload.get("prev_qshow") or 0),
                    int(undo_payload.get("prev_rand") or 1),
                    int(undo_payload.get("prev_order") or 1),
                    sid,
                ),
            )
            conn.commit()
            return {"ok": True, "message": "Restored Common Entrance section settings.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, _ce_exam_id_from_section_or_params(), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        sec = resolve_ce_section(conn, helpers, cid, params.get("section_id"), params.get("section_name"), allow_default_first=True)
        sid = int(sec["id"])
        nxt_name = str(params.get("new_name") or params.get("section_name") or sec.get("section_name") or "Section A").strip()[:120]
        nxt_qshow = max(0, min(300, int(params["questions_to_show"]))) if params.get("questions_to_show") is not None else int(sec.get("questions_to_show") or 0)
        nxt_rand = (1 if parse_bool(params.get("randomize"), True) else 0) if params.get("randomize") is not None else int(sec.get("randomize") or 1)
        nxt_ord = max(0, int(params["section_order"])) if params.get("section_order") is not None else int(sec.get("section_order") or 1)
        conn.execute(
            "UPDATE ce_sections SET section_name = ?, questions_to_show = ?, randomize = ?, section_order = ? WHERE id = ?",
            (nxt_name, nxt_qshow, nxt_rand, nxt_ord, sid),
        )
        write_audit(conn, actor, f"Updated Common Entrance section '{nxt_name}' (#{sid})")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": cid,
            "section_id": sid,
            "message": f"Updated section '{nxt_name}' in '{ce['name']}'.",
            "undo_payload": _sign(
                {
                    "ce_exam_id": cid,
                    "section_id": sid,
                    "prev_name": str(sec.get("section_name") or ""),
                    "prev_qshow": int(sec.get("questions_to_show") or 0),
                    "prev_rand": int(sec.get("randomize") or 1),
                    "prev_order": int(sec.get("section_order") or 1),
                }
            ),
            "refresh_hint": "common_entrance",
        }

    # 8. delete_ce_section
    if action_type == "delete_ce_section":
        if undo:
            _verify()
            d = undo_payload.get("row") if isinstance(undo_payload.get("row"), dict) else {}
            scols = [k for k in d.keys() if k in table_columns(conn, "ce_sections")]
            if scols:
                conn.execute(
                    f"INSERT INTO ce_sections ({', '.join(scols)}) VALUES ({','.join('?' for _ in scols)})",
                    [d[k] for k in scols],
                )
            conn.commit()
            return {"ok": True, "message": "Restored deleted Common Entrance section.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, _ce_exam_id_from_section_or_params(), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        sec = resolve_ce_section(conn, helpers, cid, params.get("section_id"), params.get("section_name"))
        sid = int(sec["id"])
        sec_cnt = int(conn.execute("SELECT COUNT(*) FROM ce_sections WHERE exam_id = ?", (cid,)).fetchone()[0] or 0)
        if sec_cnt <= 1:
            raise ValueError("Cannot delete the only section of a Common Entrance exam.")
        qcnt = int(conn.execute("SELECT COUNT(*) FROM ce_questions WHERE section_id = ?", (sid,)).fetchone()[0] or 0) if table_exists(conn, "ce_questions") else 0
        if qcnt > 0:
            raise ValueError(f"Section '{sec['section_name']}' still contains {qcnt} question(s). Delete or move them first.")
        conn.execute("DELETE FROM ce_sections WHERE id = ?", (sid,))
        write_audit(conn, actor, f"Deleted empty Common Entrance section '{sec['section_name']}'")
        conn.commit()
        return {
            "ok": True,
            "message": f"Deleted empty section '{sec['section_name']}' from '{ce['name']}'.",
            "undo_payload": _sign({"ce_exam_id": cid, "row": sec}),
            "refresh_hint": "common_entrance",
        }

    # 9. toggle_ce_section_active
    if action_type == "toggle_ce_section_active":
        if undo:
            _verify()
            sid = require_int(undo_payload.get("section_id"), "section_id")
            prev = 1 if parse_bool(undo_payload.get("prev_active"), True) else 0
            conn.execute("UPDATE ce_sections SET active = ? WHERE id = ?", (prev, sid))
            conn.commit()
            return {"ok": True, "message": "Restored Common Entrance section active state.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, _ce_exam_id_from_section_or_params(), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        sec = resolve_ce_section(conn, helpers, cid, params.get("section_id"), params.get("section_name"), allow_default_first=True)
        sid = int(sec["id"])
        prev = int(sec.get("active") if sec.get("active") is not None else 1)
        nxt = 1 if parse_bool(params.get("active"), not bool(prev)) else 0
        conn.execute("UPDATE ce_sections SET active = ? WHERE id = ?", (nxt, sid))
        write_audit(conn, actor, f"{'Enabled' if nxt else 'Disabled'} Common Entrance section '{sec['section_name']}'")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": cid,
            "section_id": sid,
            "message": f"{'Enabled' if nxt else 'Disabled'} section '{sec['section_name']}'.",
            "undo_payload": _sign({"ce_exam_id": cid, "section_id": sid, "prev_active": prev}),
            "refresh_hint": "common_entrance",
        }

    # 10. insert_ce_questions
    if action_type == "insert_ce_questions":
        from cognitara.services.copilot_uploads import validate_data_url_image
        from cognitara.services.document_parser import resolve_answer_letter

        if undo:
            _verify()
            cid = require_int(undo_payload.get("ce_exam_id"), "ce_exam_id")
            ids = [int(x) for x in (undo_payload.get("inserted_ids") or []) if not isinstance(x, bool) and int(x) > 0]
            created_ce_id = undo_payload.get("created_ce_exam_id")
            created_sec_ids = [int(x) for x in (undo_payload.get("created_section_ids") or []) if not isinstance(x, bool) and int(x) > 0]
            created_gid = undo_payload.get("created_group_id")

            if ids:
                ph = ",".join("?" for _ in ids)
                conn.execute(f"DELETE FROM ce_questions WHERE exam_id = ? AND id IN ({ph})", [cid] + ids)
            if created_gid and table_exists(conn, "ce_question_groups"):
                conn.execute("DELETE FROM ce_question_groups WHERE id = ? AND exam_id = ?", (int(created_gid), cid))
            if created_ce_id and int(created_ce_id) == cid:
                att = int(conn.execute("SELECT COUNT(*) FROM ce_attempts WHERE exam_id = ?", (cid,)).fetchone()[0] or 0) if table_exists(conn, "ce_attempts") else 0
                rem_q = int(conn.execute("SELECT COUNT(*) FROM ce_questions WHERE exam_id = ?", (cid,)).fetchone()[0] or 0)
                if att == 0 and rem_q == 0:
                    if table_exists(conn, "ce_sections"):
                        conn.execute("DELETE FROM ce_sections WHERE exam_id = ?", (cid,))
                    conn.execute("DELETE FROM ce_exams WHERE id = ?", (cid,))
            elif created_sec_ids and table_exists(conn, "ce_sections"):
                for csid in created_sec_ids:
                    rem_s = int(conn.execute("SELECT COUNT(*) FROM ce_questions WHERE exam_id = ? AND section_id = ?", (cid, csid)).fetchone()[0] or 0)
                    if rem_s == 0:
                        conn.execute("DELETE FROM ce_sections WHERE id = ? AND exam_id = ?", (csid, cid))
            write_audit(conn, actor, f"Undid insertion of {len(ids)} Common Entrance question(s) in #{cid}")
            conn.commit()
            return {"ok": True, "message": f"Removed {len(ids)} imported Common Entrance question(s).", "refresh_hint": "common_entrance"}

        raw_qs = params.get("questions") if isinstance(params.get("questions"), list) else []
        if not raw_qs:
            raise ValueError("Provide at least one Common Entrance question to insert.")
        if len(raw_qs) > 100:
            raise ValueError("You can insert at most 100 questions in a single batch.")

        prepared: List[Dict[str, str]] = []
        from cognitara.services.question_balancer import normalize_difficulty

        for item in raw_qs[:100]:
            if not isinstance(item, dict):
                continue
            q_txt = str(item.get("question") or "").strip()[:4000]
            o1 = str(item.get("option1") or "").strip()[:1000]
            o2 = str(item.get("option2") or "").strip()[:1000]
            o3 = str(item.get("option3") or "").strip()[:1000]
            o4 = str(item.get("option4") or "").strip()[:1000]
            if not q_txt or not o1 or not o2:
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
            prepared.append(
                {
                    "question": q_txt,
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
        if not prepared:
            raise ValueError("No valid Common Entrance questions with a stem and at least 2 options were provided.")

        create_spec = params.get("create_ce_exam") or params.get("create_exam")
        create_spec = create_spec if isinstance(create_spec, dict) else None
        passage_spec = params.get("passage_group") if isinstance(params.get("passage_group"), dict) else None
        created_ce_id: Optional[int] = None
        created_sec_ids: List[int] = []
        created_gid: Optional[int] = None
        default_sec_name = "Section A"

        if create_spec:
            cname = str(create_spec.get("name") or "").strip()[:140]
            if not cname:
                raise ValueError("Provide a name for the new Common Entrance exam.")
            tcls = str(create_spec.get("target_class") or create_spec.get("class_name") or create_spec.get("class") or "JSS 1").strip()[:60] or "JSS 1"
            cdur = max(10, min(360, int(create_spec.get("duration") or 60)))
            cpass = max(1, min(100, int(create_spec.get("passing_score") or 50)))
            cur_ce = conn.execute(
                "INSERT INTO ce_exams (name, description, target_class, duration, passing_score, active) VALUES (?, '', ?, ?, ?, 1)",
                (cname, tcls, cdur, cpass),
            )
            cid = int(cur_ce.lastrowid)
            created_ce_id = cid
            ce_name = cname
            scur = conn.execute(
                "INSERT INTO ce_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)",
                (cid,),
            )
            sec_id = int(scur.lastrowid)
            created_sec_ids.append(sec_id)
        else:
            ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
            cid = int(ce["id"])
            ce_name = str(ce["name"])
            if params.get("section_id"):
                sec = resolve_ce_section(conn, helpers, cid, params.get("section_id"), None)
                sec_id = int(sec["id"])
                default_sec_name = str(sec["section_name"] or "Section A")
            elif str(params.get("section_name") or "").strip():
                req_sname = str(params.get("section_name") or "").strip()[:100]
                srow = conn.execute(
                    "SELECT id, section_name FROM ce_sections WHERE exam_id = ? AND LOWER(TRIM(section_name)) = LOWER(TRIM(?)) LIMIT 1",
                    (cid, req_sname),
                ).fetchone()
                if srow:
                    sec_id = int(srow["id"])
                    default_sec_name = str(srow["section_name"] or req_sname)
                else:
                    _require_ce_actor_permission(conn, actor, "exam_manager", ce_exam_id=cid, require_global=False)
                    max_o = int(conn.execute("SELECT COALESCE(MAX(section_order), 0) FROM ce_sections WHERE exam_id = ?", (cid,)).fetchone()[0] or 0)
                    scur = conn.execute(
                        "INSERT INTO ce_sections (exam_id, section_name, section_order, active) VALUES (?, ?, ?, 1)",
                        (cid, req_sname, max_o + 1),
                    )
                    sec_id = int(scur.lastrowid)
                    default_sec_name = req_sname
                    created_sec_ids.append(sec_id)
            else:
                srow = conn.execute(
                    "SELECT id, section_name FROM ce_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC LIMIT 1",
                    (cid,),
                ).fetchone()
                if srow:
                    sec_id = int(srow["id"])
                    default_sec_name = str(srow["section_name"] or "Section A")
                else:
                    _require_ce_actor_permission(conn, actor, "exam_manager", ce_exam_id=cid, require_global=False)
                    scur = conn.execute(
                        "INSERT INTO ce_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)",
                        (cid,),
                    )
                    sec_id = int(scur.lastrowid)
                    created_sec_ids.append(sec_id)

        if passage_spec and str(passage_spec.get("group_name") or "").strip() and table_exists(conn, "ce_question_groups"):
            from cognitara.services.copilot_schemas import normalize_question_group_type

            gname = str(passage_spec.get("group_name") or "").strip()[:140]
            gtype = normalize_question_group_type(passage_spec.get("group_type") or "comprehension")
            gcontent = str(passage_spec.get("group_content") or "").strip()[:8000]
            max_go = int(conn.execute("SELECT COALESCE(MAX(display_order), 0) FROM ce_question_groups WHERE exam_id = ?", (cid,)).fetchone()[0] or 0)
            gcur = conn.execute(
                "INSERT INTO ce_question_groups (exam_id, section_id, group_name, group_type, group_content, display_order) VALUES (?, ?, ?, ?, ?, ?)",
                (cid, sec_id, gname, gtype, gcontent, max_go + 1),
            )
            created_gid = int(gcur.lastrowid)

        existing_secs = conn.execute("SELECT id, section_name, section_order FROM ce_sections WHERE exam_id = ?", (cid,)).fetchall()
        sec_map: Dict[str, int] = {}
        max_ord = 0
        for s_item in existing_secs:
            sk = str(s_item["section_name"] or "").strip().lower()
            if sk:
                sec_map[sk] = int(s_item["id"])
            max_ord = max(max_ord, int(s_item["section_order"] or 0))

        q_cols = table_columns(conn, "ce_questions")
        has_exp = "explanation" in q_cols
        has_sec = "section_id" in q_cols
        has_grp = "group_id" in q_cols
        has_img_data = "image_data" in q_cols
        has_img = "image" in q_cols
        has_diff = "difficulty" in q_cols

        inserted_ids: List[int] = []
        for item in prepared:
            item_sec_id = sec_id
            sec_hint = item.get("section") or ""
            if has_sec and sec_hint:
                sk = sec_hint.lower()
                if sk in sec_map:
                    item_sec_id = sec_map[sk]
                else:
                    _require_ce_actor_permission(conn, actor, "exam_manager", ce_exam_id=cid, require_global=False)
                    max_ord += 1
                    ns_cur = conn.execute(
                        "INSERT INTO ce_sections (exam_id, section_name, section_order, active) VALUES (?, ?, ?, 1)",
                        (cid, sec_hint, max_ord),
                    )
                    ns_id = int(ns_cur.lastrowid)
                    sec_map[sk] = ns_id
                    created_sec_ids.append(ns_id)
                    item_sec_id = ns_id

            cols = ["exam_id", "question", "option1", "option2", "option3", "option4", "answer"]
            vals_q: List[Any] = [cid, item["question"], item["option1"], item["option2"], item["option3"], item["option4"], item["answer"]]
            if has_exp:
                cols.append("explanation")
                vals_q.append(item["explanation"])
            if has_sec:
                cols.append("section_id")
                vals_q.append(item_sec_id)
            if has_grp and created_gid is not None:
                cols.append("group_id")
                vals_q.append(created_gid)
            if has_img_data and item["image_data"]:
                cols.append("image_data")
                vals_q.append(item["image_data"])
            elif has_img and item["image_data"]:
                cols.append("image")
                vals_q.append(item["image_data"])
            if has_diff:
                cols.append("difficulty")
                vals_q.append(item["difficulty"])
            qcur = conn.execute(f"INSERT INTO ce_questions ({', '.join(cols)}) VALUES ({','.join('?' for _ in cols)})", vals_q)
            inserted_ids.append(int(qcur.lastrowid))

        write_audit(conn, actor, f"Inserted {len(inserted_ids)} question(s) into Common Entrance exam '{ce_name}' (#{cid})")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": cid,
            "exam_id": cid,
            "ce_exam_name": ce_name,
            "exam_name": ce_name,
            "section_id": sec_id,
            "section_name": default_sec_name,
            "inserted_ids": inserted_ids,
            "inserted_count": len(inserted_ids),
            "created_ce_exam_id": created_ce_id,
            "created_section_ids": created_sec_ids,
            "created_group_id": created_gid,
            "has_explanations": any(bool(x["explanation"]) for x in prepared),
            "href": "/admin/common-entrance",
            "message": (
                f"Created Common Entrance exam '{ce_name}' and added {len(inserted_ids)} question(s)."
                if created_ce_id
                else f"Added {len(inserted_ids)} question(s) to Common Entrance exam '{ce_name}'."
            ),
            "undo_payload": _sign(
                {
                    "ce_exam_id": cid,
                    "inserted_ids": inserted_ids,
                    "created_ce_exam_id": created_ce_id,
                    "created_section_ids": created_sec_ids,
                    "created_group_id": created_gid,
                }
            ),
            "refresh_hint": "common_entrance",
        }

    # 11. bulk_edit_ce_questions
    if action_type == "bulk_edit_ce_questions":
        from cognitara.services.copilot_memory import consume_undo_snapshot, save_undo_snapshot

        if undo:
            _verify()
            cid = require_int(undo_payload.get("ce_exam_id"), "ce_exam_id")
            snap_id = str(undo_payload.get("snapshot_id") or "").strip()
            snap = consume_undo_snapshot(conn, actor, snap_id, action_type) if snap_id else None
            if not isinstance(snap, dict):
                raise ValueError("Undo snapshot expired.")
            for ins_id in snap.get("inserted_ids") or []:
                conn.execute("DELETE FROM ce_questions WHERE id = ? AND exam_id = ?", (int(ins_id), cid))
            for row_d in snap.get("updated") or []:
                conn.execute(
                    "UPDATE ce_questions SET question = ?, option1 = ?, option2 = ?, option3 = ?, option4 = ?, answer = ?, explanation = ?, mandatory = ? WHERE id = ? AND exam_id = ?",
                    (
                        row_d["question"],
                        row_d["option1"],
                        row_d["option2"],
                        row_d["option3"],
                        row_d["option4"],
                        row_d["answer"],
                        row_d["explanation"],
                        row_d["mandatory"],
                        int(row_d["id"]),
                        cid,
                    ),
                )
            q_cols = table_columns(conn, "ce_questions")
            for row_d in snap.get("deleted") or []:
                rk = [k for k in row_d.keys() if k in q_cols]
                if rk:
                    conn.execute(f"INSERT INTO ce_questions ({', '.join(rk)}) VALUES ({','.join('?' for _ in rk)})", [row_d[k] for k in rk])
            write_audit(conn, actor, f"Undid Common Entrance question edit on #{cid}")
            conn.commit()
            return {"ok": True, "message": "Restored Common Entrance questions to their previous state.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        op = str(params.get("operation") or "").strip().lower()
        if op == "apply_patch":
            sec = resolve_ce_section(conn, helpers, cid, params.get("section_id"), params.get("section_name"), allow_default_first=True)
            sec_id = int(sec["id"])
            upd_list = params.get("updates") if isinstance(params.get("updates"), list) else []
            rem_list = params.get("remove_ids") if isinstance(params.get("remove_ids"), list) else []
            add_list = params.get("additions") if isinstance(params.get("additions"), list) else []
            updated_before_p: List[Dict[str, Any]] = []
            deleted_before_p: List[Dict[str, Any]] = []
            inserted_ids_p: List[int] = []
            for u_item in upd_list[:100]:
                if not isinstance(u_item, dict):
                    continue
                qid = int(u_item.get("id") or u_item.get("local_id") or 0)
                patch = u_item.get("patch") if isinstance(u_item.get("patch"), dict) else {}
                if qid <= 0 or not patch:
                    continue
                old_r = conn.execute("SELECT * FROM ce_questions WHERE id = ? AND exam_id = ?", (qid, cid)).fetchone()
                if not old_r:
                    continue
                od = dict(old_r)
                updated_before_p.append(
                    {
                        "id": qid,
                        "question": str(od.get("question") or ""),
                        "option1": str(od.get("option1") or ""),
                        "option2": str(od.get("option2") or ""),
                        "option3": str(od.get("option3") or ""),
                        "option4": str(od.get("option4") or ""),
                        "answer": str(od.get("answer") or ""),
                        "explanation": str(od.get("explanation") or ""),
                        "mandatory": int(od.get("mandatory") or 0),
                    }
                )
                nq = str(patch.get("question", od.get("question") or "")).strip()
                no1 = str(patch.get("option1", od.get("option1") or "")).strip()
                no2 = str(patch.get("option2", od.get("option2") or "")).strip()
                no3 = str(patch.get("option3", od.get("option3") or "")).strip()
                no4 = str(patch.get("option4", od.get("option4") or "")).strip()
                raw_a = str(patch.get("answer", od.get("answer") or "")).strip()
                up_a = raw_a.upper()
                nans = {"A": no1, "1": no1, "B": no2, "2": no2, "C": no3, "3": no3, "D": no4, "4": no4}.get(up_a, raw_a or no1)
                nexp = str(patch.get("explanation", od.get("explanation") or "")).strip()
                nmand = 1 if parse_bool(patch.get("mandatory"), bool(od.get("mandatory"))) else 0
                conn.execute(
                    "UPDATE ce_questions SET question = ?, option1 = ?, option2 = ?, option3 = ?, option4 = ?, answer = ?, explanation = ?, mandatory = ? WHERE id = ? AND exam_id = ?",
                    (nq, no1, no2, no3, no4, nans, nexp, nmand, qid, cid),
                )
            for rid_raw in rem_list[:100]:
                rid = int(rid_raw or 0)
                if rid <= 0:
                    continue
                old_r = conn.execute("SELECT * FROM ce_questions WHERE id = ? AND exam_id = ?", (rid, cid)).fetchone()
                if old_r:
                    deleted_before_p.append(dict(old_r))
                    conn.execute("DELETE FROM ce_questions WHERE id = ? AND exam_id = ?", (rid, cid))
            max_ord_r = conn.execute("SELECT COALESCE(MAX(display_order), 0) FROM ce_questions WHERE exam_id = ?", (cid,)).fetchone()
            next_ord = int(max_ord_r[0] or 0) if max_ord_r else 0
            for a_item in add_list[:50]:
                if not isinstance(a_item, dict):
                    continue
                aq = str(a_item.get("question") or "").strip()
                ao1 = str(a_item.get("option1") or "").strip()
                ao2 = str(a_item.get("option2") or "").strip()
                ao3 = str(a_item.get("option3") or "").strip()
                ao4 = str(a_item.get("option4") or "").strip()
                if not aq or not ao1 or not ao2:
                    continue
                raw_a = str(a_item.get("answer") or "A").strip().upper()
                aans = {"A": ao1, "1": ao1, "B": ao2, "2": ao2, "C": ao3, "3": ao3, "D": ao4, "4": ao4}.get(raw_a, ao1)
                aexp = str(a_item.get("explanation") or "").strip()
                amand = 1 if parse_bool(a_item.get("mandatory"), False) else 0
                next_ord += 1
                cur = conn.execute(
                    "INSERT INTO ce_questions (exam_id, section_id, question, option1, option2, option3, option4, answer, explanation, display_order, mandatory) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (cid, sec_id, aq, ao1, ao2, ao3, ao4, aans, aexp, next_ord, amand),
                )
                inserted_ids_p.append(int(cur.lastrowid))
            snap_id = save_undo_snapshot(
                conn,
                actor,
                action_type,
                {"updated": updated_before_p, "deleted": deleted_before_p, "inserted_ids": inserted_ids_p},
            )
            write_audit(
                conn,
                actor,
                f"Applied Copilot patch to Common Entrance '{ce['name']}' ({len(updated_before_p)} updated, {len(deleted_before_p)} removed, {len(inserted_ids_p)} added)",
            )
            conn.commit()
            return {
                "ok": True,
                "ce_exam_id": cid,
                "updated": len(updated_before_p),
                "removed": len(deleted_before_p),
                "added": len(inserted_ids_p),
                "message": f"Saved Common Entrance changes in '{ce['name']}' ({len(updated_before_p)} updated, {len(deleted_before_p)} removed, {len(inserted_ids_p)} added).",
                "undo_payload": _sign({"ce_exam_id": cid, "snapshot_id": snap_id}),
                "refresh_hint": "common_entrance",
            }
        where_q = "exam_id = ?"
        q_args: List[Any] = [cid]
        if params.get("section_id"):
            where_q += " AND section_id = ?"
            q_args.append(int(params["section_id"]))
        rows = [dict(r) for r in conn.execute(f"SELECT * FROM ce_questions WHERE {where_q} ORDER BY id ASC", q_args).fetchall()]
        if not rows:
            return {"ok": True, "updated_count": 0, "message": f"No questions found in '{ce['name']}'.", "refresh_hint": "common_entrance"}

        updated_before: List[Dict[str, Any]] = []
        deleted_before: List[Dict[str, Any]] = []
        seen_stems: Set[str] = set()
        num_re = re.compile(r"^\s*(?:Q(?:uestion)?\s*)?\d+\s*[\.\)\-:]\s*", re.IGNORECASE)

        for r in rows:
            qid = int(r["id"])
            if op == "remove_duplicates":
                norm_s = re.sub(r"\s+", " ", str(r.get("question") or "").strip().lower())
                if norm_s in seen_stems:
                    deleted_before.append(r)
                    conn.execute("DELETE FROM ce_questions WHERE id = ? AND exam_id = ?", (qid, cid))
                else:
                    seen_stems.add(norm_s)
                continue

            q_txt = str(r.get("question") or "")
            o1 = str(r.get("option1") or "")
            o2 = str(r.get("option2") or "")
            o3 = str(r.get("option3") or "")
            o4 = str(r.get("option4") or "")
            ans = str(r.get("answer") or "")
            exp = str(r.get("explanation") or "")
            mand = int(r.get("mandatory") or 0)

            nxt_q, nxt_o1, nxt_o2, nxt_o3, nxt_o4, nxt_ans, nxt_exp, nxt_mand = q_txt, o1, o2, o3, o4, ans, exp, mand
            if op == "remove_explanations":
                nxt_exp = ""
            elif op == "strip_numbering":
                nxt_q = num_re.sub("", q_txt).strip() or q_txt
            elif op == "mark_mandatory":
                nxt_mand = 1
            elif op == "unmark_mandatory":
                nxt_mand = 0
            elif op == "shuffle_options":
                letter = resolve_stored_answer_letter(ans, o1, o2, o3, o4)
                opts = [("A", o1), ("B", o2), ("C", o3), ("D", o4)]
                non_empty = [x for x in opts if x[1].strip()]
                if len(non_empty) >= 2:
                    correct_text = dict(opts).get(letter, o1)
                    texts = [x[1] for x in non_empty]
                    rng = random.Random(qid + int(datetime.now(timezone.utc).timestamp()))
                    rng.shuffle(texts)
                    padded = texts + [""] * (4 - len(texts))
                    nxt_o1, nxt_o2, nxt_o3, nxt_o4 = padded[0], padded[1], padded[2], padded[3]
                    nxt_ans = correct_text

            if (nxt_q, nxt_o1, nxt_o2, nxt_o3, nxt_o4, nxt_ans, nxt_exp, nxt_mand) != (q_txt, o1, o2, o3, o4, ans, exp, mand):
                updated_before.append(
                    {
                        "id": qid,
                        "question": q_txt,
                        "option1": o1,
                        "option2": o2,
                        "option3": o3,
                        "option4": o4,
                        "answer": ans,
                        "explanation": exp,
                        "mandatory": mand,
                    }
                )
                conn.execute(
                    "UPDATE ce_questions SET question = ?, option1 = ?, option2 = ?, option3 = ?, option4 = ?, answer = ?, explanation = ?, mandatory = ? WHERE id = ? AND exam_id = ?",
                    (nxt_q, nxt_o1, nxt_o2, nxt_o3, nxt_o4, nxt_ans, nxt_exp, nxt_mand, qid, cid),
                )

        changed_cnt = len(updated_before) + len(deleted_before)
        snap_id = save_undo_snapshot(conn, actor, action_type, {"updated": updated_before, "deleted": deleted_before})
        write_audit(conn, actor, f"Bulk-edited {changed_cnt} Common Entrance question(s) ({op}) in '{ce['name']}'")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": cid,
            "updated_count": changed_cnt,
            "message": f"Applied '{op.replace('_', ' ')}' to {changed_cnt} question(s) in '{ce['name']}'.",
            "undo_payload": _sign({"ce_exam_id": cid, "snapshot_id": snap_id}),
            "refresh_hint": "common_entrance",
        }

    # 12. delete_ce_questions
    if action_type == "delete_ce_questions":
        from cognitara.services.copilot_memory import consume_undo_snapshot, save_undo_snapshot

        if undo:
            _verify()
            snap_id = str(undo_payload.get("snapshot_id") or "").strip()
            snap = consume_undo_snapshot(conn, actor, snap_id, action_type) if snap_id else None
            if not isinstance(snap, dict):
                raise ValueError("Undo snapshot expired.")
            q_cols = table_columns(conn, "ce_questions")
            for row_d in snap.get("rows") or []:
                rk = [k for k in row_d.keys() if k in q_cols]
                if rk:
                    conn.execute(f"INSERT INTO ce_questions ({', '.join(rk)}) VALUES ({','.join('?' for _ in rk)})", [row_d[k] for k in rk])
            conn.commit()
            return {"ok": True, "message": "Restored deleted Common Entrance question(s).", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        if table_exists(conn, "ce_attempts"):
            att = int(conn.execute("SELECT COUNT(*) FROM ce_attempts WHERE exam_id = ?", (cid,)).fetchone()[0] or 0)
            if att > 0:
                raise ValueError(f"Cannot delete questions from '{ce['name']}' because {att} candidate attempt(s) exist.")
        qids = [require_int(x, "question_id") for x in (params.get("question_ids") if isinstance(params.get("question_ids"), list) else [])[:100]]
        if not qids:
            raise ValueError("Specify at least one question_id.")
        ph = ",".join("?" for _ in qids)
        rows = [dict(r) for r in conn.execute(f"SELECT * FROM ce_questions WHERE exam_id = ? AND id IN ({ph})", [cid] + qids).fetchall()]
        if not rows:
            raise ValueError("No matching questions found in that Common Entrance exam.")
        snap_id = save_undo_snapshot(conn, actor, action_type, {"rows": rows})
        conn.execute(f"DELETE FROM ce_questions WHERE exam_id = ? AND id IN ({ph})", [cid] + qids)
        write_audit(conn, actor, f"Deleted {len(rows)} Common Entrance question(s) from '{ce['name']}'")
        conn.commit()
        return {
            "ok": True,
            "deleted_count": len(rows),
            "message": f"Deleted {len(rows)} question(s) from '{ce['name']}'.",
            "undo_payload": _sign({"ce_exam_id": cid, "snapshot_id": snap_id}),
            "refresh_hint": "common_entrance",
        }

    # 13. attach_ce_question_diagram
    if action_type == "attach_ce_question_diagram":
        from cognitara.services.copilot_diagrams import render_stem_diagram_png_data_uri, validate_png_data_uri
        from cognitara.services.copilot_memory import consume_undo_snapshot, save_undo_snapshot

        def _images_dir() -> str:
            env_dir = str(os.environ.get("COGNITARA_STATIC_IMAGES_DIR") or "").strip()
            return env_dir if env_dir else os.path.join(os.getcwd(), "static", "images")

        if undo:
            _verify()
            cid = require_int(undo_payload.get("ce_exam_id"), "ce_exam_id")
            qid = require_int(undo_payload.get("question_id"), "question_id")
            prev_img = str(undo_payload.get("prev_image") or "")
            created_fname = str(undo_payload.get("created_filename") or "")
            snap_id = str(undo_payload.get("snapshot_id") or "").strip()
            prev_data = ""
            if snap_id:
                snap = consume_undo_snapshot(conn, actor, snap_id, action_type)
                if isinstance(snap, dict):
                    prev_data = str(snap.get("prev_image_data") or "")
            q_cols = table_columns(conn, "ce_questions")
            if "image" in q_cols:
                conn.execute("UPDATE ce_questions SET image = ? WHERE id = ? AND exam_id = ?", (prev_img, qid, cid))
            if "image_data" in q_cols:
                conn.execute("UPDATE ce_questions SET image_data = ? WHERE id = ? AND exam_id = ?", (prev_data, qid, cid))
            if created_fname.startswith("copilot_cediag_") and created_fname.endswith(".png"):
                try:
                    fp = os.path.join(_images_dir(), os.path.basename(created_fname))
                    if os.path.isfile(fp):
                        os.remove(fp)
                except Exception:
                    pass
            conn.commit()
            return {"ok": True, "message": f"Restored previous image on Common Entrance question #{qid}.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        qid = require_int(params.get("question_id"), "question_id")
        q_cols = table_columns(conn, "ce_questions")
        qrow = conn.execute("SELECT * FROM ce_questions WHERE id = ? AND exam_id = ?", (qid, cid)).fetchone()
        if not qrow:
            raise ValueError(f"Question #{qid} does not belong to '{ce['name']}'.")
        qd = dict(qrow)
        prev_img = str(qd.get("image") or "")
        prev_data = str(qd.get("image_data") or "")

        raw_img = str(params.get("image_data") or "").strip()
        if raw_img:
            png_bytes = validate_png_data_uri(raw_img)
            clean_uri = raw_img
        elif params.get("diagram_type"):
            clean_uri = render_stem_diagram_png_data_uri(
                str(params.get("diagram_type") or "coordinate_graph"),
                str(params.get("title") or "STEM Diagram"),
                params.get("spec") if isinstance(params.get("spec"), dict) else {},
            )
            png_bytes = validate_png_data_uri(clean_uri)
        else:
            raise ValueError("Provide a PNG image_data URI or diagram_type.")

        img_dir = _images_dir()
        os.makedirs(img_dir, exist_ok=True)
        fname = f"copilot_cediag_{uuid.uuid4().hex[:12]}.png"
        with open(os.path.join(img_dir, fname), "wb") as fh:
            fh.write(png_bytes)

        snap_id = save_undo_snapshot(conn, actor, action_type, {"prev_image_data": prev_data})
        if "image" in q_cols:
            conn.execute("UPDATE ce_questions SET image = ? WHERE id = ? AND exam_id = ?", (fname, qid, cid))
        if "image_data" in q_cols:
            conn.execute("UPDATE ce_questions SET image_data = ? WHERE id = ? AND exam_id = ?", (clean_uri, qid, cid))
        write_audit(conn, actor, f"Attached STEM diagram '{fname}' to Common Entrance question #{qid}")
        conn.commit()
        return {
            "ok": True,
            "ce_exam_id": cid,
            "question_id": qid,
            "image_filename": fname,
            "message": f"Attached PNG diagram to question #{qid} in '{ce['name']}'.",
            "undo_payload": _sign({"ce_exam_id": cid, "question_id": qid, "prev_image": prev_img, "created_filename": fname, "snapshot_id": snap_id}),
            "refresh_hint": "common_entrance",
        }

    # 14. register_ce_candidate
    if action_type == "register_ce_candidate":
        if undo:
            _verify()
            cand_id = require_int(undo_payload.get("candidate_id"), "candidate_id")
            att = int(conn.execute("SELECT COUNT(*) FROM ce_attempts WHERE student_id = ?", (cand_id,)).fetchone()[0] or 0) if table_exists(conn, "ce_attempts") else 0
            if att > 0:
                raise ValueError("Cannot undo candidate registration because exam attempts exist.")
            conn.execute("DELETE FROM ce_students WHERE id = ?", (cand_id,))
            conn.commit()
            return {"ok": True, "message": "Removed newly registered Common Entrance candidate.", "refresh_hint": "common_entrance"}

        ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id") or params.get("exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
        cid = int(ce["id"])
        full_name = str(params.get("full_name") or "").strip()[:120]
        if not full_name:
            raise ValueError("Provide candidate full_name.")
        desired_u = str(params.get("username") or "").strip().lower() or _slug_username("ce", full_name)
        uname = _ensure_unique_username(conn, "ce_students", desired_u)
        temp_pw = str(params.get("password") or "").strip() or f"CE-{secrets.token_hex(3).upper()}"
        email = str(params.get("email") or "").strip()[:120]
        phone = str(params.get("phone") or "").strip()[:40]
        address = str(params.get("address") or "").strip()[:200]
        cur = conn.execute(
            "INSERT INTO ce_students (exam_id, full_name, username, email, password, phone, address) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (cid, full_name, uname, email, generate_password_hash(temp_pw), phone, address),
        )
        cand_id = int(cur.lastrowid)
        write_audit(conn, actor, f"Registered Common Entrance candidate '{full_name}' (@{uname}) for '{ce['name']}'")
        conn.commit()
        return {
            "ok": True,
            "candidate_id": cand_id,
            "username": uname,
            "temp_password": temp_pw,
            "ce_exam_id": cid,
            "message": f"Registered candidate {full_name} (@{uname}) for '{ce['name']}'. Temporary password: {temp_pw}",
            "undo_payload": _sign({"ce_exam_id": cid, "candidate_id": cand_id}),
            "refresh_hint": "common_entrance",
        }

    # 15. approve_ce_candidates
    if action_type == "approve_ce_candidates":
        if undo:
            _verify()
            att_ids = [int(x) for x in (undo_payload.get("attempt_ids") or []) if not isinstance(x, bool) and int(x) > 0]
            stu_ids = [int(x) for x in (undo_payload.get("enrolled_student_ids") or []) if not isinstance(x, bool) and int(x) > 0]
            ca_cols_u = table_columns(conn, "ce_attempts") if table_exists(conn, "ce_attempts") else set()
            for aid in att_ids:
                if "reviewed_at" in ca_cols_u and "reviewed_by" in ca_cols_u:
                    conn.execute("UPDATE ce_attempts SET status = 'pending', reviewed_at = NULL, reviewed_by = NULL WHERE id = ?", (aid,))
                else:
                    conn.execute("UPDATE ce_attempts SET status = 'pending' WHERE id = ?", (aid,))
            for sid in stu_ids:
                scnt = int(conn.execute("SELECT COUNT(*) FROM scores WHERE student_id = ?", (sid,)).fetchone()[0] or 0) if table_exists(conn, "scores") else 0
                if scnt == 0:
                    conn.execute("DELETE FROM students WHERE id = ?", (sid,))
            write_audit(conn, actor, f"Undid Common Entrance admission approval for {len(att_ids)} candidate(s)")
            conn.commit()
            return {"ok": True, "message": f"Reverted admission approval for {len(att_ids)} candidate(s).", "refresh_hint": "common_entrance"}

        ca_cols_ap = table_columns(conn, "ce_attempts") if table_exists(conn, "ce_attempts") else set()
        where_ap = ["COALESCE(ca.status, 'pending') = 'pending'"]
        if "completed_at" in ca_cols_ap:
            where_ap.append("ca.completed_at IS NOT NULL")
        ap_args: List[Any] = []
        scoped_ap_cid: Optional[int] = None
        if params.get("ce_exam_id") or params.get("ce_exam_name") or params.get("exam_name"):
            ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
            scoped_ap_cid = int(ce["id"])
            where_ap.append("ca.exam_id = ?")
            ap_args.append(scoped_ap_cid)
        raw_aids = params.get("attempt_ids") if isinstance(params.get("attempt_ids"), list) else []
        if raw_aids:
            clean_aids = [require_int(x, "attempt_id") for x in raw_aids[:100]]
            where_ap.append(f"ca.id IN ({','.join('?' for _ in clean_aids)})")
            ap_args.extend(clean_aids)
        elif params.get("min_score_pct") is not None:
            where_ap.append("ca.percentage >= ?")
            ap_args.append(float(params["min_score_pct"]))
        elif parse_bool(params.get("approve_all_passed"), False):
            where_ap.append("ca.passed = 1")
        else:
            raise ValueError("Specify attempt_ids, min_score_pct, or approve_all_passed=true.")

        rows = conn.execute(
            f"""
            SELECT ca.*, cs.full_name, cs.username, cs.email, cs.password, cs.photo, ce.target_class
            FROM ce_attempts ca
            INNER JOIN ce_students cs ON cs.id = ca.student_id
            LEFT JOIN ce_exams ce ON ce.id = ca.exam_id
            WHERE {' AND '.join(where_ap)}
            ORDER BY ca.percentage DESC
            """,
            ap_args,
        ).fetchall()

        approved_aids: List[int] = []
        approved_exam_ids: List[int] = []
        enrolled_sids: List[int] = []
        override_cls = str(params.get("target_class") or "").strip()[:60]
        notes = str(params.get("admin_notes") or "").strip()[:240]

        for r in rows:
            d = dict(r)
            if d.get("exam_id") is not None:
                _require_ce_actor_permission(conn, actor, "full_access", ce_exam_id=int(d["exam_id"]), require_global=False)
                if int(d["exam_id"]) not in approved_exam_ids:
                    approved_exam_ids.append(int(d["exam_id"]))
            aid = int(d["id"])
            tcls = override_cls or str(d.get("target_class") or "JSS 1").strip() or "JSS 1"
            if {"reviewed_at", "reviewed_by", "admin_notes"}.issubset(ca_cols_ap):
                conn.execute(
                    "UPDATE ce_attempts SET status = 'approved', reviewed_at = CURRENT_TIMESTAMP, reviewed_by = ?, admin_notes = COALESCE(NULLIF(?, ''), admin_notes) WHERE id = ?",
                    (actor.username, notes, aid),
                )
            else:
                conn.execute("UPDATE ce_attempts SET status = 'approved' WHERE id = ?", (aid,))
            approved_aids.append(aid)

            if table_exists(conn, "students"):
                uname = _ensure_unique_username(conn, "students", str(d.get("username") or _slug_username("", str(d.get("full_name") or "student"))))
                scur = conn.execute(
                    """
                    INSERT INTO students (username, password, full_name, email, class, specialisation, photo, status, approved_at)
                    VALUES (?, ?, ?, ?, ?, 'General', ?, 'approved', CURRENT_TIMESTAMP)
                    """,
                    (
                        uname,
                        str(d.get("password") or generate_password_hash(secrets.token_hex(4))),
                        str(d.get("full_name") or uname),
                        str(d.get("email") or ""),
                        tcls,
                        str(d.get("photo") or "default.png"),
                    ),
                )
                enrolled_sids.append(int(scur.lastrowid))

        write_audit(conn, actor, f"Approved {len(approved_aids)} Common Entrance candidate(s) and enrolled into students")
        conn.commit()
        ap_undo: Dict[str, Any] = {"attempt_ids": approved_aids, "enrolled_student_ids": enrolled_sids}
        if scoped_ap_cid is not None:
            ap_undo["ce_exam_id"] = scoped_ap_cid
        elif len(approved_exam_ids) == 1:
            ap_undo["ce_exam_id"] = approved_exam_ids[0]
        elif approved_exam_ids:
            ap_undo["ce_exam_ids"] = approved_exam_ids
        return {
            "ok": True,
            "approved_count": len(approved_aids),
            "enrolled_student_ids": enrolled_sids,
            "message": f"Approved and enrolled {len(approved_aids)} Common Entrance candidate(s).",
            "undo_payload": _sign(ap_undo),
            "refresh_hint": "common_entrance",
        }

    # 16. reject_ce_candidates
    if action_type == "reject_ce_candidates":
        ca_cols_rj = table_columns(conn, "ce_attempts") if table_exists(conn, "ce_attempts") else set()
        if undo:
            _verify()
            att_ids = [int(x) for x in (undo_payload.get("attempt_ids") or []) if not isinstance(x, bool) and int(x) > 0]
            for aid in att_ids:
                if "reviewed_at" in ca_cols_rj and "reviewed_by" in ca_cols_rj:
                    conn.execute("UPDATE ce_attempts SET status = 'pending', reviewed_at = NULL, reviewed_by = NULL WHERE id = ?", (aid,))
                else:
                    conn.execute("UPDATE ce_attempts SET status = 'pending' WHERE id = ?", (aid,))
            conn.commit()
            return {"ok": True, "message": f"Reverted rejection for {len(att_ids)} candidate(s).", "refresh_hint": "common_entrance"}

        where_rj = ["COALESCE(ca.status, 'pending') = 'pending'"]
        if "completed_at" in ca_cols_rj:
            where_rj.append("ca.completed_at IS NOT NULL")
        rj_args: List[Any] = []
        scoped_rj_cid: Optional[int] = None
        if params.get("ce_exam_id") or params.get("ce_exam_name") or params.get("exam_name"):
            ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id"), params.get("ce_exam_name") or params.get("exam_name"))
            scoped_rj_cid = int(ce["id"])
            where_rj.append("ca.exam_id = ?")
            rj_args.append(scoped_rj_cid)
        raw_aids = params.get("attempt_ids") if isinstance(params.get("attempt_ids"), list) else []
        if raw_aids:
            clean_aids = [require_int(x, "attempt_id") for x in raw_aids[:100]]
            where_rj.append(f"ca.id IN ({','.join('?' for _ in clean_aids)})")
            rj_args.extend(clean_aids)
        elif params.get("max_score_pct") is not None:
            where_rj.append("ca.percentage < ?")
            rj_args.append(float(params["max_score_pct"]))
        elif parse_bool(params.get("reject_all_failed"), False):
            where_rj.append("ca.passed = 0")
        else:
            raise ValueError("Specify attempt_ids, max_score_pct, or reject_all_failed=true.")

        rows = conn.execute(f"SELECT id, exam_id FROM ce_attempts ca WHERE {' AND '.join(where_rj)}", rj_args).fetchall()
        rj_ids: List[int] = []
        rj_exam_ids: List[int] = []
        for r in rows:
            if r["exam_id"] is not None:
                _require_ce_actor_permission(conn, actor, "full_access", ce_exam_id=int(r["exam_id"]), require_global=False)
                if int(r["exam_id"]) not in rj_exam_ids:
                    rj_exam_ids.append(int(r["exam_id"]))
            rj_ids.append(int(r["id"]))
        notes = str(params.get("admin_notes") or "").strip()[:240]
        for aid in rj_ids:
            if {"reviewed_at", "reviewed_by", "admin_notes"}.issubset(ca_cols_rj):
                conn.execute(
                    "UPDATE ce_attempts SET status = 'rejected', reviewed_at = CURRENT_TIMESTAMP, reviewed_by = ?, admin_notes = COALESCE(NULLIF(?, ''), admin_notes) WHERE id = ?",
                    (actor.username, notes, aid),
                )
            else:
                conn.execute("UPDATE ce_attempts SET status = 'rejected' WHERE id = ?", (aid,))
        write_audit(conn, actor, f"Rejected {len(rj_ids)} Common Entrance candidate attempt(s)")
        conn.commit()
        rj_undo: Dict[str, Any] = {"attempt_ids": rj_ids}
        if scoped_rj_cid is not None:
            rj_undo["ce_exam_id"] = scoped_rj_cid
        elif len(rj_exam_ids) == 1:
            rj_undo["ce_exam_id"] = rj_exam_ids[0]
        elif rj_exam_ids:
            rj_undo["ce_exam_ids"] = rj_exam_ids
        return {
            "ok": True,
            "rejected_count": len(rj_ids),
            "message": f"Marked {len(rj_ids)} Common Entrance candidate(s) as rejected.",
            "undo_payload": _sign(rj_undo),
            "refresh_hint": "common_entrance",
        }

    # 17. reset_ce_attempt
    if action_type == "reset_ce_attempt":
        row = None
        explicit_reset_cid: Optional[int] = None
        if params.get("ce_exam_id") is not None and str(params.get("ce_exam_id")).strip() != "":
            explicit_reset_cid = require_int(params["ce_exam_id"], "ce_exam_id")
        elif params.get("ce_exam_name") or params.get("exam_name"):
            ce_r = resolve_ce_exam(conn, helpers, None, params.get("ce_exam_name") or params.get("exam_name"), allow_default_first=False)
            explicit_reset_cid = int(ce_r["id"])

        if params.get("attempt_id"):
            if explicit_reset_cid is not None:
                row = conn.execute(
                    "SELECT * FROM ce_attempts WHERE id = ? AND exam_id = ?",
                    (require_int(params["attempt_id"], "attempt_id"), explicit_reset_cid),
                ).fetchone()
            else:
                row = conn.execute("SELECT * FROM ce_attempts WHERE id = ?", (require_int(params["attempt_id"], "attempt_id"),)).fetchone()
        else:
            cand_id = params.get("candidate_id")
            if not cand_id and params.get("candidate_name"):
                q = f"%{str(params['candidate_name']).strip()}%"
                if explicit_reset_cid is not None:
                    cr = conn.execute(
                        "SELECT id FROM ce_students WHERE exam_id = ? AND (full_name LIKE ? OR username LIKE ?) LIMIT 1",
                        (explicit_reset_cid, q, q),
                    ).fetchone()
                else:
                    cr = conn.execute("SELECT id FROM ce_students WHERE full_name LIKE ? OR username LIKE ? LIMIT 1", (q, q)).fetchone()
                if cr:
                    cand_id = int(cr["id"])
            if not cand_id:
                raise ValueError("Specify attempt_id, candidate_id, or candidate_name.")
            if explicit_reset_cid is not None:
                row = conn.execute(
                    "SELECT * FROM ce_attempts WHERE student_id = ? AND exam_id = ? ORDER BY id DESC LIMIT 1",
                    (int(cand_id), explicit_reset_cid),
                ).fetchone()
            else:
                row = conn.execute("SELECT * FROM ce_attempts WHERE student_id = ? ORDER BY id DESC LIMIT 1", (int(cand_id),)).fetchone()
        if not row:
            raise ValueError("Common Entrance attempt not found.")
        if row["exam_id"] is not None:
            _require_ce_actor_permission(conn, actor, "full_access", ce_exam_id=int(row["exam_id"]), require_global=False)
        aid = int(row["id"])
        if table_exists(conn, "ce_attempt_questions"):
            conn.execute("DELETE FROM ce_attempt_questions WHERE attempt_id = ?", (aid,))
        if table_exists(conn, "ce_warning_logs") and row["student_id"] and row["exam_id"]:
            conn.execute("DELETE FROM ce_warning_logs WHERE student_id = ? AND exam_id = ?", (row["student_id"], row["exam_id"]))
        conn.execute("DELETE FROM ce_attempts WHERE id = ?", (aid,))
        write_audit(conn, actor, f"Reset Common Entrance attempt #{aid}")
        conn.commit()
        return {"ok": True, "message": "Reset Common Entrance attempt. The candidate can retake the exam now.", "refresh_hint": "common_entrance"}

    # 18. control_ce_live_attempts
    if action_type == "control_ce_live_attempts":
        if undo:
            _verify()
            snaps = undo_payload.get("snapshots") if isinstance(undo_payload.get("snapshots"), list) else []
            for s in snaps[:100]:
                conn.execute(
                    "UPDATE ce_attempts SET is_paused = ?, remaining_time = ?, warnings_count = ? WHERE id = ? AND status = 'in_progress'",
                    (int(s.get("prev_paused") or 0), int(s.get("prev_rem") or 0), int(s.get("prev_warn") or 0), int(s["id"])),
                )
            conn.commit()
            return {"ok": True, "message": f"Restored live session state on {len(snaps)} Common Entrance attempt(s).", "refresh_hint": "common_entrance"}

        op = str(params.get("operation") or "").strip().lower()
        where_l = ["ca.status = 'in_progress'"]
        l_args: List[Any] = []
        scoped_live_cid: Optional[int] = None
        if params.get("attempt_id"):
            where_l.append("ca.id = ?")
            l_args.append(require_int(params["attempt_id"], "attempt_id"))
        if params.get("ce_exam_id") or params.get("ce_exam_name"):
            ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id"), params.get("ce_exam_name"))
            scoped_live_cid = int(ce["id"])
            where_l.append("ca.exam_id = ?")
            l_args.append(scoped_live_cid)
        if params.get("candidate_name"):
            ql = f"%{str(params['candidate_name']).strip().lower()}%"
            where_l.append("(LOWER(cs.full_name) LIKE ? OR LOWER(cs.username) LIKE ?)")
            l_args.extend([ql, ql])

        targets = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT ca.* FROM ce_attempts ca
                LEFT JOIN ce_students cs ON cs.id = ca.student_id
                WHERE {' AND '.join(where_l)}
                """,
                l_args,
            ).fetchall()
        ]
        if not targets:
            return {"ok": True, "updated_count": 0, "message": "No live in-progress Common Entrance attempts matched.", "refresh_hint": "common_entrance"}

        live_exam_ids: List[int] = []
        for t in targets[:100]:
            if t.get("exam_id") is not None:
                _require_ce_actor_permission(conn, actor, "exam_manager", ce_exam_id=int(t["exam_id"]), require_global=False)
                if int(t["exam_id"]) not in live_exam_ids:
                    live_exam_ids.append(int(t["exam_id"]))

        snaps = [
            {
                "id": int(t["id"]),
                "prev_paused": int(t.get("is_paused") or 0),
                "prev_rem": int(t.get("remaining_time") or 0),
                "prev_warn": int(t.get("warnings_count") or 0),
            }
            for t in targets[:100]
        ]
        mins = int(params.get("minutes") or 10)
        for t in targets[:100]:
            aid = int(t["id"])
            if op == "pause":
                conn.execute("UPDATE ce_attempts SET is_paused = 1 WHERE id = ?", (aid,))
            elif op == "resume":
                conn.execute("UPDATE ce_attempts SET is_paused = 0, resume_requested = 0 WHERE id = ?", (aid,))
            elif op == "extend_time":
                nxt_rem = max(30, int(t.get("remaining_time") or 0) + mins * 60)
                conn.execute("UPDATE ce_attempts SET remaining_time = ? WHERE id = ?", (nxt_rem, aid))
            elif op == "reset_warnings":
                conn.execute("UPDATE ce_attempts SET warnings_count = 0 WHERE id = ?", (aid,))
            elif op == "force_submit":
                if "completed_at" in table_columns(conn, "ce_attempts"):
                    conn.execute(
                        "UPDATE ce_attempts SET force_submit = 1, status = 'pending', is_paused = 0, completed_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (aid,),
                    )
                else:
                    conn.execute(
                        "UPDATE ce_attempts SET status = 'pending' WHERE id = ?",
                        (aid,),
                    )
            else:
                raise ValueError(f"Unsupported live operation: {op}")

        write_audit(conn, actor, f"Common Entrance live control '{op}' on {len(targets)} attempt(s)")
        conn.commit()
        res_ctrl: Dict[str, Any] = {
            "ok": True,
            "updated_count": len(targets),
            "message": f"Applied '{op.replace('_', ' ')}' to {len(targets)} live Common Entrance attempt(s).",
            "refresh_hint": "common_entrance",
        }
        if op != "force_submit":
            ctrl_undo: Dict[str, Any] = {"snapshots": snaps}
            if scoped_live_cid is not None:
                ctrl_undo["ce_exam_id"] = scoped_live_cid
            elif len(live_exam_ids) == 1:
                ctrl_undo["ce_exam_id"] = live_exam_ids[0]
            elif live_exam_ids:
                ctrl_undo["ce_exam_ids"] = live_exam_ids
            res_ctrl["undo_payload"] = _sign(ctrl_undo)
        return res_ctrl

    # 19. update_ce_settings
    if action_type == "update_ce_settings":
        if not table_exists(conn, "ce_settings"):
            raise ValueError("ce_settings table is not initialized.")
        scols = table_columns(conn, "ce_settings")
        editable = (
            "portal_title",
            "institution_name",
            "admission_session",
            "admission_batch",
            "registration_open",
            "direct_submit",
            "result_visibility",
            "default_passing_score",
            "anti_cheating_profile",
            "pending_message",
            "approved_message",
            "rejected_message",
        )
        if undo:
            _verify()
            prev = undo_payload.get("prev") if isinstance(undo_payload.get("prev"), dict) else {}
            sets = [f"{k} = ?" for k in editable if k in scols and k in prev]
            vals = [prev[k] for k in editable if k in scols and k in prev]
            if sets:
                conn.execute(f"UPDATE ce_settings SET {', '.join(sets)} WHERE id = 1", vals)
            conn.commit()
            return {"ok": True, "message": "Restored previous Common Entrance portal settings.", "refresh_hint": "common_entrance"}

        cur_row = conn.execute("SELECT * FROM ce_settings WHERE id = 1").fetchone()
        cur_d = dict(cur_row) if cur_row else {}
        prev_snap = {k: cur_d.get(k) for k in editable if k in scols}
        sets_u: List[str] = []
        vals_u: List[Any] = []
        for k in editable:
            if k not in scols or params.get(k) is None:
                continue
            val = params[k]
            if k in ("registration_open", "direct_submit"):
                val = 1 if parse_bool(val, False) else 0
            elif k == "default_passing_score":
                val = max(1, min(100, int(val)))
            else:
                val = str(val).strip()[:240]
            sets_u.append(f"{k} = ?")
            vals_u.append(val)
        if not sets_u:
            raise ValueError("Provide at least one Common Entrance setting field to update.")
        conn.execute(f"UPDATE ce_settings SET {', '.join(sets_u)} WHERE id = 1", vals_u)
        write_audit(conn, actor, f"Updated Common Entrance portal settings ({len(sets_u)} field(s))")
        conn.commit()
        return {
            "ok": True,
            "message": f"Updated Common Entrance portal settings ({len(sets_u)} field(s)).",
            "undo_payload": _sign({"prev": prev_snap}),
            "refresh_hint": "common_entrance",
        }

    # 20. create_admin
    if action_type == "create_admin":
        from cognitara.database.initialization import ensure_admin_identity_schema
        ensure_admin_identity_schema(conn)
        if undo:
            _verify()
            aid = require_int(undo_payload.get("admin_id"), "admin_id")
            if aid == int(actor.user_id):
                raise PermissionError("Cannot undo your own active administrator account.")
            sup_row = conn.execute("SELECT COALESCE(is_superadmin, 0) AS is_superadmin FROM admin WHERE id = ?", (aid,)).fetchone()
            if sup_row and int(sup_row["is_superadmin"] or 0) == 1:
                raise PermissionError("The primary desktop Super Admin account cannot be removed.")
            conn.execute("DELETE FROM admin WHERE id = ?", (aid,))
            conn.commit()
            return {"ok": True, "message": "Removed newly created co-administrator account.", "refresh_hint": "admins"}

        uname = str(params.get("username") or "").strip().lower()[:60]
        if not uname:
            raise ValueError("Provide username for the new Administrator.")
        if conn.execute("SELECT id FROM admin WHERE LOWER(username) = ?", (uname,)).fetchone():
            raise ValueError(f"Administrator username '{uname}' already exists.")
        fname = str(params.get("full_name") or uname).strip()[:140] or uname
        temp_pw = str(params.get("password") or "").strip() or f"ADM-{secrets.token_hex(3).upper()}"
        cur = conn.execute(
            "INSERT INTO admin (username, password, full_name, is_superadmin, updated_at) VALUES (?, ?, ?, 0, CURRENT_TIMESTAMP)",
            (uname, generate_password_hash(temp_pw), fname),
        )
        aid = int(cur.lastrowid)
        write_audit(conn, actor, f"Created co-administrator '{fname}' (@{uname}, #{aid})")
        conn.commit()
        return {
            "ok": True,
            "admin_id": aid,
            "username": uname,
            "full_name": fname,
            "temp_password": temp_pw,
            "message": f"Created co-administrator {fname} (@{uname}). Temporary password: {temp_pw}",
            "undo_payload": _sign({"admin_id": aid}),
            "refresh_hint": "admins",
        }

    # 21. delete_admin
    if action_type == "delete_admin":
        from cognitara.database.initialization import ensure_admin_identity_schema
        ensure_admin_identity_schema(conn)
        row = None
        if params.get("admin_id"):
            row = conn.execute(
                "SELECT id, username, COALESCE(is_superadmin, 0) AS is_superadmin FROM admin WHERE id = ?",
                (require_int(params["admin_id"], "admin_id"),),
            ).fetchone()
        elif params.get("username"):
            row = conn.execute(
                "SELECT id, username, COALESCE(is_superadmin, 0) AS is_superadmin FROM admin WHERE LOWER(username) = LOWER(?)",
                (str(params["username"]).strip(),),
            ).fetchone()
        if not row:
            raise ValueError("Administrator account not found.")
        if int(row["is_superadmin"] or 0) == 1:
            raise PermissionError("The primary desktop Super Admin account cannot be removed.")
        target_id = int(row["id"])
        target_u = str(row["username"])
        if target_id == int(actor.user_id) or target_u.strip().lower() == str(actor.username).strip().lower():
            raise PermissionError("You cannot delete your own active administrator account.")
        total_adm = int(conn.execute("SELECT COUNT(*) FROM admin").fetchone()[0] or 0)
        if total_adm <= 1:
            raise ValueError("Cannot delete the last remaining administrator account.")
        conn.execute("DELETE FROM admin WHERE id = ?", (target_id,))
        write_audit(conn, actor, f"Removed co-administrator '@{target_u}' (#{target_id})")
        conn.commit()
        return {"ok": True, "message": f"Removed co-administrator @{target_u}.", "refresh_hint": "admins"}

    # 22. bulk_register_students
    if action_type == "bulk_register_students":
        if undo:
            _verify()
            sids = [int(x) for x in (undo_payload.get("student_ids") or []) if not isinstance(x, bool) and int(x) > 0]
            removed = 0
            for sid in sids:
                att = int(conn.execute("SELECT COUNT(*) FROM scores WHERE student_id = ?", (sid,)).fetchone()[0] or 0) if table_exists(conn, "scores") else 0
                if att == 0:
                    conn.execute("DELETE FROM students WHERE id = ?", (sid,))
                    removed += 1
            write_audit(conn, actor, f"Undid bulk registration of {removed} student(s)")
            conn.commit()
            return {"ok": True, "removed_count": removed, "message": f"Removed {removed} bulk-registered student(s).", "refresh_hint": "students"}

        cls_name = str(params.get("class_name") or params.get("class") or "").strip()[:60]
        if not cls_name:
            raise ValueError("Provide class_name.")
        default_spec = str(params.get("specialisation") or "General").strip()[:60] or "General"
        raw_stus = params.get("students") if isinstance(params.get("students"), list) else []
        if not raw_stus:
            raise ValueError("Provide a non-empty students array.")

        created_ids: List[int] = []
        creds: List[Dict[str, str]] = []
        for item in raw_stus[:100]:
            if isinstance(item, str):
                fname = item.strip()[:120]
                item_d: Dict[str, Any] = {"full_name": fname}
            elif isinstance(item, dict):
                item_d = item
                fname = str(item_d.get("full_name") or "").strip()[:120]
            else:
                continue
            if not fname:
                continue
            desired_u = str(item_d.get("username") or "").strip().lower() or _slug_username("", fname)
            uname = _ensure_unique_username(conn, "students", desired_u)
            temp_pw = f"CT-{secrets.token_hex(3).upper()}"
            email = str(item_d.get("email") or "").strip()[:120]
            spec = str(item_d.get("specialisation") or default_spec).strip()[:60] or default_spec
            cur = conn.execute(
                """
                INSERT INTO students (username, password, full_name, email, class, specialisation, status, approved_at)
                VALUES (?, ?, ?, ?, ?, ?, 'approved', CURRENT_TIMESTAMP)
                """,
                (uname, generate_password_hash(temp_pw), fname, email, cls_name, spec),
            )
            created_ids.append(int(cur.lastrowid))
            creds.append({"full_name": fname, "username": uname, "temp_password": temp_pw})

        if not created_ids:
            raise ValueError("No valid student names were provided.")
        write_audit(conn, actor, f"Bulk-registered {len(created_ids)} student(s) into {cls_name}")
        conn.commit()
        return {
            "ok": True,
            "created_count": len(created_ids),
            "class_name": cls_name,
            "credentials": creds[:25],
            "message": f"Enrolled {len(created_ids)} student(s) into {cls_name}.",
            "undo_payload": _sign({"student_ids": created_ids}),
            "refresh_hint": "students",
        }

    # 23. reassign_teacher_exams
    if action_type == "reassign_teacher_exams":
        if undo:
            _verify()
            pairs = undo_payload.get("previous_owners") if isinstance(undo_payload.get("previous_owners"), list) else []
            for pr in pairs:
                if isinstance(pr, dict):
                    conn.execute("UPDATE exams SET teacher_id = ? WHERE id = ?", (pr.get("prev_teacher_id"), int(pr["exam_id"])))
            write_audit(conn, actor, f"Undid exam reassignment on {len(pairs)} exam(s)")
            conn.commit()
            return {"ok": True, "message": f"Restored previous teacher ownership on {len(pairs)} exam(s).", "refresh_hint": "exams"}

        ft = _resolve_teacher_row(conn, helpers, params.get("from_teacher_id"), params.get("from_teacher"), "from_teacher")
        tt = _resolve_teacher_row(conn, helpers, params.get("to_teacher_id"), params.get("to_teacher"), "to_teacher")
        from_tid = int(ft["id"])
        to_tid = int(tt["id"])
        if from_tid == to_tid:
            raise ValueError("Source and destination teachers must be different.")

        where_e = ["teacher_id = ?"]
        e_args: List[Any] = [from_tid]
        if params.get("exam_id"):
            where_e.append("id = ?")
            e_args.append(require_int(params["exam_id"], "exam_id"))
        elif params.get("exam_name"):
            where_e.append("LOWER(name) LIKE ?")
            e_args.append(f"%{str(params['exam_name']).strip().lower()}%")
        if params.get("class_name"):
            where_e.append("LOWER(class) = LOWER(?)")
            e_args.append(str(params["class_name"]).strip())

        matched = [dict(r) for r in conn.execute(f"SELECT id, name, teacher_id FROM exams WHERE {' AND '.join(where_e)}", e_args).fetchall()]
        if not matched:
            raise ValueError("No matching exams owned by that teacher were found.")
        prev_owners = [{"exam_id": int(m["id"]), "prev_teacher_id": m.get("teacher_id")} for m in matched]
        for m in matched:
            conn.execute("UPDATE exams SET teacher_id = ? WHERE id = ?", (to_tid, int(m["id"])))
        ft_disp = str(ft.get("full_name") or ft["username"])
        tt_disp = str(tt.get("full_name") or tt["username"])
        write_audit(conn, actor, f"Reassigned {len(matched)} exam(s) from '{ft_disp}' to '{tt_disp}'")
        conn.commit()
        return {
            "ok": True,
            "reassigned_count": len(matched),
            "message": f"Reassigned {len(matched)} exam(s) from {ft_disp} to {tt_disp}.",
            "undo_payload": _sign({"previous_owners": prev_owners}),
            "refresh_hint": "exams",
        }

    # 24. apply_class_preset
    if action_type == "apply_class_preset":
        if undo:
            _verify()
            added = [str(x) for x in (undo_payload.get("added_classes") or []) if str(x).strip()]
            removed = 0
            for cname in added:
                stu_cnt = int(conn.execute("SELECT COUNT(*) FROM students WHERE LOWER(class) = LOWER(?)", (cname,)).fetchone()[0] or 0) if table_exists(conn, "students") else 0
                if stu_cnt == 0:
                    conn.execute("DELETE FROM classes WHERE LOWER(name) = LOWER(?)", (cname,))
                    removed += 1
            conn.commit()
            return {"ok": True, "message": f"Removed {removed} preset class(es).", "refresh_hint": "settings"}

        pkey = str(params.get("preset") or "").strip().lower()
        if pkey not in CLASS_PRESETS:
            raise ValueError(f"Unknown preset '{pkey}'.")
        cat, names = CLASS_PRESETS[pkey]
        existing_low = {str(r["name"] or "").strip().lower() for r in conn.execute("SELECT name FROM classes").fetchall()}
        max_ord = int(conn.execute("SELECT COALESCE(MAX(display_order), 0) FROM classes").fetchone()[0] or 0)
        added_names: List[str] = []
        for idx, cname in enumerate(names, start=1):
            if cname.lower() in existing_low:
                continue
            conn.execute(
                "INSERT INTO classes (name, level_category, display_order, active) VALUES (?, ?, ?, 1)",
                (cname, cat, max_ord + idx * 10),
            )
            added_names.append(cname)
        write_audit(conn, actor, f"Applied class preset '{pkey}' ({len(added_names)} new class(es))")
        conn.commit()
        return {
            "ok": True,
            "added_classes": added_names,
            "message": f"Applied '{pkey}' preset ({len(added_names)} new class(es) added).",
            "undo_payload": _sign({"added_classes": added_names}),
            "refresh_hint": "settings",
        }

    # 25. bulk_deactivate_or_reactivate_exams
    if action_type == "bulk_deactivate_or_reactivate_exams":
        e_cols = table_columns(conn, "exams")
        if undo:
            _verify()
            snaps = undo_payload.get("snapshots") if isinstance(undo_payload.get("snapshots"), list) else []
            for s in snaps:
                if isinstance(s, dict):
                    conn.execute(
                        "UPDATE exams SET active = ?, deactivated = ? WHERE id = ?",
                        (int(s.get("prev_active") or 0), int(s.get("prev_deactivated") or 0), int(s["id"])),
                    )
            write_audit(conn, actor, f"Undid bulk deactivate/reactivate on {len(snaps)} exam(s)")
            conn.commit()
            return {"ok": True, "message": f"Restored active/deactivated state on {len(snaps)} exam(s).", "refresh_hint": "exams"}

        mode = str(params.get("mode") or "deactivate").strip().lower()
        scope = str(params.get("scope") or ("all_active" if mode == "deactivate" else "all_deactivated")).strip().lower()
        where_b = ["1=1"]
        b_args: List[Any] = []
        if scope == "ids" or (isinstance(params.get("exam_ids"), list) and params["exam_ids"]):
            eids = [require_int(x, "exam_id") for x in (params.get("exam_ids") or [])[:200]]
            if not eids:
                raise ValueError("Provide exam_ids for scope='ids'.")
            where_b.append(f"id IN ({','.join('?' for _ in eids)})")
            b_args.extend(eids)
        elif scope == "class" or params.get("class_name"):
            cname = str(params.get("class_name") or "").strip()
            if not cname:
                raise ValueError("Provide class_name for scope='class'.")
            where_b.append("LOWER(class) = LOWER(?)")
            b_args.append(cname)
        elif mode == "deactivate":
            where_b.append("COALESCE(deactivated, 0) = 0")
        else:
            where_b.append("COALESCE(deactivated, 0) = 1")

        rows = [dict(r) for r in conn.execute(f"SELECT id, active, COALESCE(deactivated, 0) AS deactivated FROM exams WHERE {' AND '.join(where_b)}", b_args).fetchall()]
        snaps = [{"id": int(r["id"]), "prev_active": int(r.get("active") or 0), "prev_deactivated": int(r.get("deactivated") or 0)} for r in rows]
        note = str(params.get("note") or "").strip()[:200]
        for r in rows:
            eid = int(r["id"])
            if mode == "deactivate":
                if "deactivation_note" in e_cols and note:
                    conn.execute("UPDATE exams SET deactivated = 1, active = 0, deactivation_note = ? WHERE id = ?", (note, eid))
                else:
                    conn.execute("UPDATE exams SET deactivated = 1, active = 0 WHERE id = ?", (eid,))
            else:
                conn.execute("UPDATE exams SET deactivated = 0 WHERE id = ?", (eid,))
        write_audit(conn, actor, f"Bulk-{mode}d {len(rows)} exam(s)")
        conn.commit()
        return {
            "ok": True,
            "updated_count": len(rows),
            "message": f"{'Deactivated' if mode == 'deactivate' else 'Reactivated'} {len(rows)} exam(s).",
            "undo_payload": _sign({"snapshots": snaps}),
            "refresh_hint": "exams",
        }

    # 26. optimize_database
    if action_type == "optimize_database":
        try:
            conn.execute("PRAGMA optimize")
        except Exception:
            pass
        try:
            conn.execute("PRAGMA wal_checkpoint(PASSIVE)")
        except Exception:
            pass
        write_audit(conn, actor, "Ran non-destructive database optimization")
        conn.commit()
        return {"ok": True, "message": "Completed non-destructive database query planner and index optimization.", "refresh_hint": "settings"}

    # 27. grant_ce_teacher_access
    if action_type == "grant_ce_teacher_access":
        if not table_exists(conn, "ce_teacher_permissions"):
            raise ValueError("Common Entrance delegation table is not initialized.")
        from cognitara.security.permissions import grant_ce_teacher_permission, normalize_ce_permission_level

        if undo:
            _verify()
            gid = require_int(undo_payload.get("grant_id"), "grant_id")
            if undo_payload.get("existed"):
                prev_lvl = str(undo_payload.get("prev_level") or "questions_only")
                conn.execute(
                    "UPDATE ce_teacher_permissions SET permission_level = ?, deleted_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (prev_lvl, gid),
                )
            else:
                conn.execute(
                    "UPDATE ce_teacher_permissions SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (gid,),
                )
            write_audit(conn, actor, f"Undid Common Entrance permission grant (#{gid})")
            conn.commit()
            return {"ok": True, "message": "Restored previous Common Entrance teacher permission state.", "refresh_hint": "common_entrance"}

        tc = _resolve_teacher_row(conn, helpers, params.get("teacher_id"), params.get("teacher_name"), "teacher")
        tid = int(tc["id"])
        lvl = normalize_ce_permission_level(params.get("permission_level") or "questions_only")
        cid: Optional[int] = None
        scope_label = "Global (All Common Entrance Exams)"
        if params.get("ce_exam_id") is not None and str(params.get("ce_exam_id")).strip() != "" or params.get("ce_exam_name"):
            ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id"), params.get("ce_exam_name"), allow_default_first=False)
            cid = int(ce["id"])
            scope_label = str(ce["name"])

        if cid is None:
            prev_row = conn.execute(
                "SELECT id, permission_level FROM ce_teacher_permissions WHERE teacher_id = ? AND ce_exam_id IS NULL AND deleted_at IS NULL LIMIT 1",
                (tid,),
            ).fetchone()
        else:
            prev_row = conn.execute(
                "SELECT id, permission_level FROM ce_teacher_permissions WHERE teacher_id = ? AND ce_exam_id = ? AND deleted_at IS NULL LIMIT 1",
                (tid, cid),
            ).fetchone()

        granted = grant_ce_teacher_permission(conn, tid, lvl, ce_exam_id=cid, granted_by=actor.username)
        gid = int(granted["id"])
        tdisp = str(tc.get("full_name") or tc["username"])
        write_audit(conn, actor, f"Granted CE '{lvl}' to '{tdisp}' ({scope_label})")
        conn.commit()
        return {
            "ok": True,
            "grant_id": gid,
            "teacher_id": tid,
            "ce_exam_id": cid,
            "permission_level": lvl,
            "scope_label": scope_label,
            "message": f"Granted {tdisp} Common Entrance '{lvl}' access ({scope_label}).",
            "undo_payload": _sign({
                "grant_id": gid,
                "existed": prev_row is not None,
                "prev_level": str(prev_row["permission_level"]) if prev_row else None,
            }),
            "refresh_hint": "common_entrance",
        }

    # 28. revoke_ce_teacher_access
    if action_type == "revoke_ce_teacher_access":
        if not table_exists(conn, "ce_teacher_permissions"):
            raise ValueError("Common Entrance delegation table is not initialized.")
        if undo:
            _verify()
            prev_rows = undo_payload.get("revoked_rows") if isinstance(undo_payload.get("revoked_rows"), list) else []
            for pr in prev_rows:
                if isinstance(pr, dict) and pr.get("id"):
                    conn.execute(
                        "UPDATE ce_teacher_permissions SET deleted_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (int(pr["id"]),),
                    )
            write_audit(conn, actor, f"Undid revocation of {len(prev_rows)} Common Entrance permission grant(s)")
            conn.commit()
            return {"ok": True, "restored_count": len(prev_rows), "message": f"Restored {len(prev_rows)} Common Entrance permission grant(s).", "refresh_hint": "common_entrance"}

        matched_rows: List[Dict[str, Any]] = []
        if params.get("permission_id"):
            pid = require_int(params["permission_id"], "permission_id")
            r = conn.execute(
                "SELECT id, teacher_id, ce_exam_id, permission_level FROM ce_teacher_permissions WHERE id = ? AND deleted_at IS NULL",
                (pid,),
            ).fetchone()
            if r:
                matched_rows = [dict(r)]
        else:
            tc = _resolve_teacher_row(conn, helpers, params.get("teacher_id"), params.get("teacher_name"), "teacher")
            tid = int(tc["id"])
            if params.get("ce_exam_id") is not None and str(params.get("ce_exam_id")).strip() != "" or params.get("ce_exam_name"):
                ce = resolve_ce_exam(conn, helpers, params.get("ce_exam_id"), params.get("ce_exam_name"), allow_default_first=False)
                cid = int(ce["id"])
                rows = conn.execute(
                    "SELECT id, teacher_id, ce_exam_id, permission_level FROM ce_teacher_permissions WHERE teacher_id = ? AND ce_exam_id = ? AND deleted_at IS NULL",
                    (tid, cid),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT id, teacher_id, ce_exam_id, permission_level FROM ce_teacher_permissions WHERE teacher_id = ? AND deleted_at IS NULL",
                    (tid,),
                ).fetchall()
            matched_rows = [dict(r) for r in rows]

        if not matched_rows:
            raise ValueError("No active Common Entrance permission grants matched that filter.")
        for mr in matched_rows:
            conn.execute(
                "UPDATE ce_teacher_permissions SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (int(mr["id"]),),
            )
        write_audit(conn, actor, f"Revoked {len(matched_rows)} Common Entrance permission grant(s)")
        conn.commit()
        return {
            "ok": True,
            "revoked_count": len(matched_rows),
            "message": f"Revoked {len(matched_rows)} Common Entrance permission grant(s).",
            "undo_payload": _sign({"revoked_rows": matched_rows}),
            "refresh_hint": "common_entrance",
        }

    # 29. set_teacher_student_registration_mode
    if action_type == "set_teacher_student_registration_mode":
        from cognitara.services.teacher_enrollment import get_teacher_student_reg_mode, set_teacher_student_reg_mode

        if undo:
            _verify()
            prev_mode = str(undo_payload.get("prev_mode") or "disabled")
            set_teacher_student_reg_mode(conn, prev_mode, actor_username=actor.username)
            write_audit(conn, actor, f"Restored teacher student registration mode to '{prev_mode}'")
            conn.commit()
            return {"ok": True, "mode": prev_mode, "message": f"Restored teacher student registration policy to '{prev_mode}'.", "refresh_hint": "settings"}

        prev_mode = get_teacher_student_reg_mode(conn)
        nxt_mode = set_teacher_student_reg_mode(conn, str(params.get("mode") or ""), actor_username=actor.username)
        write_audit(conn, actor, f"Changed teacher student registration mode from '{prev_mode}' to '{nxt_mode}'")
        conn.commit()
        return {
            "ok": True,
            "mode": nxt_mode,
            "prev_mode": prev_mode,
            "message": f"Updated teacher student registration mode to '{nxt_mode}'.",
            "undo_payload": _sign({"prev_mode": prev_mode}),
            "refresh_hint": "settings",
        }

    # 30. manage_exam_collaborators
    if action_type == "manage_exam_collaborators":
        from cognitara.security.permissions import add_exam_collaborator, remove_exam_collaborator

        if undo:
            _verify()
            eid = require_int(undo_payload.get("exam_id"), "exam_id")
            tid = require_int(undo_payload.get("teacher_id"), "teacher_id")
            if undo_payload.get("existed"):
                add_exam_collaborator(conn, eid, tid, role=str(undo_payload.get("prev_role") or "co_teacher"), granted_by=actor.username)
            else:
                remove_exam_collaborator(conn, eid, tid)
            write_audit(conn, actor, f"Undid collaborator update on exam #{eid} for teacher #{tid}")
            conn.commit()
            return {"ok": True, "message": "Restored previous exam collaborator state.", "refresh_hint": "exams"}

        op = str(params.get("operation") or "add").strip().lower()
        exam = helpers["resolve_exam_for_actor"](conn, actor, params.get("exam_id"), params.get("exam_name"))
        eid = int(exam["id"])
        tc = _resolve_teacher_row(conn, helpers, params.get("teacher_id"), params.get("teacher_name"), "teacher")
        tid = int(tc["id"])
        tdisp = str(tc.get("full_name") or tc["username"])

        prev_c = conn.execute(
            "SELECT access_role FROM exam_collaborators WHERE exam_id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1",
            (eid, tid),
        ).fetchone()
        existed = prev_c is not None
        prev_role = str(prev_c["access_role"]) if prev_c else None

        if op == "remove":
            res_rm = remove_exam_collaborator(conn, eid, tid)
            if int(res_rm.get("removed") or 0) == 0:
                raise ValueError(f"{tdisp} is not an active collaborator on '{exam['name']}'.")
            write_audit(conn, actor, f"Removed collaborator '{tdisp}' from '{exam['name']}' (#{eid})")
            conn.commit()
            return {
                "ok": True,
                "exam_id": eid,
                "teacher_id": tid,
                "message": f"Removed {tdisp} from '{exam['name']}'.",
                "undo_payload": _sign({"exam_id": eid, "teacher_id": tid, "existed": True, "prev_role": prev_role or "co_teacher"}),
                "refresh_hint": "exams",
            }

        role_val = str(params.get("access_role") or params.get("role") or "co_teacher").strip().lower()
        added = add_exam_collaborator(conn, eid, tid, role=role_val, granted_by=actor.username)
        write_audit(conn, actor, f"Assigned '{tdisp}' as {role_val} on '{exam['name']}' (#{eid})")
        conn.commit()
        return {
            "ok": True,
            "exam_id": eid,
            "teacher_id": tid,
            "access_role": role_val,
            "collaborator": added,
            "message": f"Assigned {tdisp} as {role_val} on '{exam['name']}'.",
            "undo_payload": _sign({"exam_id": eid, "teacher_id": tid, "existed": existed, "prev_role": prev_role}),
            "refresh_hint": "exams",
        }

    # 31. manage_school_subjects
    if action_type == "manage_school_subjects":
        from cognitara.services.subject_service import (
            archive_or_delete_subject,
            create_subject,
            list_subjects,
            merge_subjects,
            resolve_registered_subject,
            seed_standard_subjects,
            update_subject,
        )

        if undo:
            _verify()
            uop = str(undo_payload.get("operation") or "")
            if uop == "add":
                sid = require_int(undo_payload.get("subject_id"), "subject_id")
                ex_cnt = int(conn.execute("SELECT COUNT(*) FROM exams WHERE subject_id = ?", (sid,)).fetchone()[0] or 0)
                if ex_cnt > 0:
                    raise ValueError("Cannot undo subject creation because exams already use this subject.")
                conn.execute("UPDATE subjects SET active = 0, deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?", (sid,))
            elif uop == "update":
                sid = require_int(undo_payload.get("subject_id"), "subject_id")
                prev_n = str(undo_payload.get("prev_name") or "")
                conn.execute(
                    "UPDATE subjects SET name = ?, code = ?, department = ?, active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (prev_n, str(undo_payload.get("prev_code") or ""), str(undo_payload.get("prev_department") or "General"), 1 if undo_payload.get("prev_active") else 0, sid),
                )
                for aeid in undo_payload.get("affected_exam_ids") or []:
                    conn.execute("UPDATE exams SET subject_tag = ?, subject_id = ? WHERE id = ?", (prev_n, sid, int(aeid)))
            elif uop == "archive":
                sid = require_int(undo_payload.get("subject_id"), "subject_id")
                conn.execute(
                    "UPDATE subjects SET active = ?, deleted_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (1 if undo_payload.get("prev_active", True) else 0, sid),
                )
            elif uop == "merge":
                src_id = require_int(undo_payload.get("source_id"), "source_id")
                src_name = str(undo_payload.get("source_name") or "")
                conn.execute("UPDATE subjects SET active = 1, deleted_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?", (src_id,))
                for meid in undo_payload.get("moved_exam_ids") or []:
                    conn.execute("UPDATE exams SET subject_id = ?, subject_tag = ? WHERE id = ?", (src_id, src_name, int(meid)))
            elif uop == "seed_standard":
                for sid in undo_payload.get("added_ids") or []:
                    ex_cnt = int(conn.execute("SELECT COUNT(*) FROM exams WHERE subject_id = ?", (int(sid),)).fetchone()[0] or 0)
                    if ex_cnt == 0:
                        conn.execute("UPDATE subjects SET active = 0, deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?", (int(sid),))
            write_audit(conn, actor, f"Undid subject catalog operation '{uop}'")
            conn.commit()
            return {"ok": True, "message": "Restored Subject Catalog to its previous state.", "refresh_hint": "settings"}

        op = str(params.get("operation") or "add").strip().lower()
        if op == "add":
            created = create_subject(
                conn,
                name=str(params.get("name") or ""),
                code=str(params.get("code") or ""),
                department=str(params.get("department") or "General"),
            )
            write_audit(conn, actor, f"Added school subject '{created['name']}' ({created['code']})")
            conn.commit()
            return {
                "ok": True,
                "operation": "add",
                "subject": created,
                "message": f"Registered subject '{created['name']}' ({created['code']}, {created['department']}).",
                "undo_payload": _sign({"operation": "add", "subject_id": created["id"]}),
                "refresh_hint": "settings",
            }

        if op == "seed_standard":
            before_ids = {s["id"] for s in list_subjects(conn, include_inactive=True)}
            res_seed = seed_standard_subjects(conn)
            after_subs = list_subjects(conn, include_inactive=True)
            added_ids = [s["id"] for s in after_subs if s["id"] not in before_ids]
            write_audit(conn, actor, f"Seeded {res_seed['added']} standard school subject(s)")
            conn.commit()
            return {
                "ok": True,
                "operation": "seed_standard",
                "added": res_seed["added"],
                "total": res_seed["total"],
                "message": f"Seeded {res_seed['added']} standard school subject(s) ({res_seed['total']} active total).",
                "undo_payload": _sign({"operation": "seed_standard", "added_ids": added_ids}),
                "refresh_hint": "settings",
            }

        def _find_subject(sid_raw: Any, name_raw: Any) -> Dict[str, Any]:
            all_subs = list_subjects(conn, include_inactive=True)
            if sid_raw is not None and str(sid_raw).strip() != "":
                sid_i = require_int(sid_raw, "subject_id")
                found = next((s for s in all_subs if s["id"] == sid_i), None)
                if found:
                    return found
            q = str(name_raw or "").strip()
            if q:
                found = resolve_registered_subject(conn, q)
                if found:
                    return found
                found = next((s for s in all_subs if s["name"].lower() == q.lower() or s["code"].upper() == q.upper()), None)
                if found:
                    return found
            raise ValueError(f"Subject '{name_raw or sid_raw}' was not found in the Subject Catalog.")

        if op == "update":
            target = _find_subject(params.get("subject_id"), params.get("subject_name") or params.get("name"))
            sid = int(target["id"])
            affected_eids = [
                int(r[0])
                for r in conn.execute(
                    "SELECT id FROM exams WHERE subject_id = ? OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(?)",
                    (sid, target["name"]),
                ).fetchall()
            ]
            updated = update_subject(
                conn,
                sid,
                name=params.get("new_name") if params.get("new_name") is not None else (params.get("name") if params.get("subject_id") else None),
                code=params.get("code"),
                department=params.get("department"),
                active=parse_bool(params["active"], True) if params.get("active") is not None else None,
            )
            write_audit(conn, actor, f"Updated school subject #{sid} to '{updated['name']}'")
            conn.commit()
            return {
                "ok": True,
                "operation": "update",
                "subject": updated,
                "message": f"Updated subject '{updated['name']}' ({updated['code']}, {updated['department']}).",
                "undo_payload": _sign({
                    "operation": "update",
                    "subject_id": sid,
                    "prev_name": target["name"],
                    "prev_code": target["code"],
                    "prev_department": target["department"],
                    "prev_active": target["active"],
                    "affected_exam_ids": affected_eids,
                }),
                "refresh_hint": "settings",
            }

        if op == "archive":
            target = _find_subject(params.get("subject_id"), params.get("subject_name") or params.get("name"))
            sid = int(target["id"])
            res_arch = archive_or_delete_subject(conn, sid)
            write_audit(conn, actor, f"{res_arch['action'].title()} school subject '{target['name']}'")
            conn.commit()
            return {
                "ok": True,
                "operation": "archive",
                "result": res_arch,
                "message": f"{res_arch['action'].title()} subject '{target['name']}'.",
                "undo_payload": _sign({"operation": "archive", "subject_id": sid, "prev_active": target["active"]}),
                "refresh_hint": "settings",
            }

        if op == "merge":
            src = _find_subject(params.get("source_subject_id"), params.get("source_name") or params.get("source_subject_name"))
            dst = _find_subject(params.get("target_subject_id"), params.get("target_name") or params.get("target_subject_name"))
            moved_eids = [
                int(r[0])
                for r in conn.execute(
                    "SELECT id FROM exams WHERE subject_id = ? OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(?)",
                    (int(src["id"]), src["name"]),
                ).fetchall()
            ]
            res_m = merge_subjects(conn, int(src["id"]), int(dst["id"]))
            write_audit(conn, actor, f"Merged subject '{src['name']}' into '{dst['name']}' ({res_m['moved_exams']} exam(s))")
            conn.commit()
            return {
                "ok": True,
                "operation": "merge",
                "moved_exams": res_m["moved_exams"],
                "message": f"Merged '{src['name']}' into '{dst['name']}' ({res_m['moved_exams']} exam(s) updated).",
                "undo_payload": _sign({
                    "operation": "merge",
                    "source_id": int(src["id"]),
                    "source_name": src["name"],
                    "target_id": int(dst["id"]),
                    "moved_exam_ids": moved_eids,
                }),
                "refresh_hint": "settings",
            }

        raise ValueError(f"Unsupported subject operation '{op}'.")

    return None
