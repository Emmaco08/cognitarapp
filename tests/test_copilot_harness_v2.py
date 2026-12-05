"""
Tests for CogniTara Copilot Harness v2 & Full-App Agentic Suite (v2.14.0).
Follows strict TDD across Tasks 1-7: schemas, offline SQLite tools, Harness v2 resilience,
RBAC refusal enforcement, anti-narration recovery, guaranteed follow-ups, CSS/JS/TSX parity.
"""

from __future__ import annotations

from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]


# ---------------------------------------------------------------------------
# Task 1: Shared Schemas, App Knowledge Map, Narration Guard & Follow-Ups
# ---------------------------------------------------------------------------

def test_schema_catalog_counts_and_role_filtering():
    from cognitara.services.copilot_schemas import (
        ADMIN_ONLY_CAPABILITY_SUMMARY,
        READ_TOOL_SCHEMAS,
        WRITE_ACTION_SCHEMAS,
        build_app_knowledge_block,
        build_gemini_tool_declarations,
        build_openai_tools,
        ensure_followups,
        is_empty_lookup_narration,
    )

    assert len(READ_TOOL_SCHEMAS) >= 31
    assert len(WRITE_ACTION_SCHEMAS) >= 41
    assert "get_daily_briefing" in READ_TOOL_SCHEMAS
    assert "get_exam_readiness_audit" in READ_TOOL_SCHEMAS
    assert "get_at_risk_students" in READ_TOOL_SCHEMAS
    assert "get_student_progression" in READ_TOOL_SCHEMAS
    assert "get_exam_sections" in READ_TOOL_SCHEMAS
    assert "get_school_settings" in READ_TOOL_SCHEMAS
    assert "get_teacher_workload" in READ_TOOL_SCHEMAS

    assert "bulk_toggle_exams" in WRITE_ACTION_SCHEMAS
    assert "bulk_release_results" in WRITE_ACTION_SCHEMAS
    assert "duplicate_exam" in WRITE_ACTION_SCHEMAS
    assert "add_exam_section" in WRITE_ACTION_SCHEMAS
    assert "toggle_section_active" in WRITE_ACTION_SCHEMAS
    assert "delete_exam" in WRITE_ACTION_SCHEMAS
    assert "extend_attempt_time" in WRITE_ACTION_SCHEMAS
    assert "reset_attempt_warnings" in WRITE_ACTION_SCHEMAS
    assert "approve_resume_request" in WRITE_ACTION_SCHEMAS
    assert "force_submit_attempt" in WRITE_ACTION_SCHEMAS
    assert "promote_students" in WRITE_ACTION_SCHEMAS
    assert "update_student" in WRITE_ACTION_SCHEMAS
    assert "update_teacher" in WRITE_ACTION_SCHEMAS
    assert "update_school_settings" in WRITE_ACTION_SCHEMAS
    assert "delete_class" in WRITE_ACTION_SCHEMAS
    assert "clear_warning_logs" in WRITE_ACTION_SCHEMAS

    # Strict Admin-only role pins
    for admin_only_read in ("list_pending_students", "list_teachers", "get_teacher_workload", "get_audit_logs"):
        assert READ_TOOL_SCHEMAS[admin_only_read]["roles"] == ("admin",)
    for admin_only_write in (
        "deactivate_exam",
        "reactivate_exam",
        "approve_pending_students",
        "reject_pending_student",
        "reset_student_attempt",
        "add_class",
        "delete_class",
        "create_student",
        "update_student",
        "create_teacher",
        "update_teacher",
        "update_school_settings",
        "toggle_online_portal",
        "clear_warning_logs",
    ):
        assert WRITE_ACTION_SCHEMAS[admin_only_write]["roles"] == ("admin",)
    assert set(WRITE_ACTION_SCHEMAS["promote_students"]["roles"]) == {"admin", "teacher"}

    # Native declarations
    t_oai = build_openai_tools("teacher")
    a_oai = build_openai_tools("admin")
    t_names = {t["function"]["name"] for t in t_oai}
    a_names = {t["function"]["name"] for t in a_oai}
    assert "stage_action" in t_names and "edit_exam_questions" in t_names
    assert "generate_exam_questions" in t_names and "finish_response" in t_names
    assert "list_teachers" not in t_names and "list_teachers" in a_names
    assert "list_pending_students" not in t_names and "get_audit_logs" not in t_names
    assert "get_teacher_workload" not in t_names and "get_teacher_workload" in a_names

    # stage_action enum for teacher excludes admin-only write actions, includes Form-Teacher promote_students
    stage_t = next(t for t in t_oai if t["function"]["name"] == "stage_action")
    stage_t_enum = set(stage_t["function"]["parameters"]["properties"]["action_type"]["enum"])
    assert "bulk_toggle_exams" in stage_t_enum
    assert "promote_students" in stage_t_enum
    assert "approve_pending_students" not in stage_t_enum

    t_gem = build_gemini_tool_declarations("teacher")
    assert any(d["name"] == "stage_action" for d in t_gem)
    assert all(d["name"] != "list_teachers" for d in t_gem)

    # App knowledge block role & platform filtering
    t_kb_on = build_app_knowledge_block("teacher", "online")
    t_kb_off = build_app_knowledge_block("teacher", "offline")
    a_kb_on = build_app_knowledge_block("admin", "online")
    assert "/teacher/exams-management" in t_kb_on
    assert "/admin/school-settings" not in t_kb_on
    assert "MUST REFUSE" in t_kb_on
    assert "/teacher/technical_support" in t_kb_off
    assert "/admin/school-settings" in a_kb_on
    assert len(ADMIN_ONLY_CAPABILITY_SUMMARY) >= 5

    # Anti-narration detection
    assert is_empty_lookup_narration("I need to check the school overview to get the student count. Let me fetch that data for you.")
    assert is_empty_lookup_narration("I need to check the live attempts data to see how many students are currently doing exams. Let me fetch that information.")
    assert is_empty_lookup_narration("Sure, I will look up your exams right now.")
    assert not is_empty_lookup_narration("There are currently **0** students taking exams across your classes.")
    assert not is_empty_lookup_narration("Sorry, viewing all teachers requires School Administrator access.")
    assert not is_empty_lookup_narration("Which exam would you like me to activate? You have 4 inactive exams.")

    # Guaranteed role-safe followups
    fups = ensure_followups(
        role="teacher",
        page_context={"route": "/teacher"},
        tool_trace=[{"tool": "get_live_attempts", "label": "Checked live attempts"}],
        staged_actions=[],
        denied_attempts=[],
        reply_markdown="There are currently 0 students taking exams.",
        model_followups=[],
    )
    assert 2 <= len(fups) <= 3
    for f in fups:
        assert "\u2014" not in f and "\u2013" not in f
        assert "audit log" not in f.lower() and "pending student" not in f.lower()

    # Teacher followups filter out admin-only model suggestions
    filtered = ensure_followups(
        role="teacher",
        page_context={"route": "/teacher"},
        tool_trace=[],
        staged_actions=[],
        denied_attempts=[{"name": "approve_pending_students", "reason": "Admin only"}],
        reply_markdown="Approving pending students requires School Administrator access.",
        model_followups=["Approve pending students", "View audit logs", "Show my active exams"],
    )
    assert 2 <= len(filtered) <= 3
    assert all("approve pending" not in f.lower() and "audit log" not in f.lower() for f in filtered)
    assert "Show my active exams" in filtered


# ---------------------------------------------------------------------------
# Task 2: Offline Studio SQLite Tools, Actions, Unified HMAC Undo & RBAC
# ---------------------------------------------------------------------------

def _make_v2_offline_db():
    import sqlite3

    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE admin (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT);
        CREATE TABLE teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT,
            class TEXT DEFAULT '', classes TEXT DEFAULT '', teaching_classes TEXT DEFAULT '',
            specialisations TEXT DEFAULT '', class_teacher_of TEXT DEFAULT '', full_name TEXT DEFAULT ''
        );
        CREATE TABLE teacher_class_assignments (
            id INTEGER PRIMARY KEY AUTOINCREMENT, teacher_id INTEGER NOT NULL,
            class_name TEXT NOT NULL, specialisation TEXT DEFAULT 'General'
        );
        CREATE TABLE students (
            id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT,
            class TEXT, status TEXT DEFAULT 'approved', email TEXT DEFAULT '',
            full_name TEXT DEFAULT '', specialisation TEXT DEFAULT 'General'
        );
        CREATE TABLE pending_registrations (
            id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT,
            full_name TEXT, email TEXT DEFAULT '', class TEXT, specialisation TEXT DEFAULT 'General',
            status TEXT DEFAULT 'pending', registered_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, class TEXT, duration INTEGER DEFAULT 30,
            active INTEGER DEFAULT 0, teacher_id INTEGER, specialisation TEXT DEFAULT 'General',
            subject_tag TEXT DEFAULT 'General', specialisation_tag TEXT DEFAULT 'General',
            max_warnings INTEGER DEFAULT 5, calculator_type TEXT DEFAULT 'none',
            deactivated INTEGER DEFAULT 0, results_released INTEGER DEFAULT 1,
            result_release_policy TEXT DEFAULT 'inherit'
        );
        CREATE TABLE exam_sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER NOT NULL, section_name TEXT NOT NULL,
            questions_to_show INTEGER DEFAULT 0, randomize INTEGER DEFAULT 1,
            section_order INTEGER DEFAULT 0, active INTEGER DEFAULT 1
        );
        CREATE TABLE questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_id INTEGER,
            question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT,
            answer TEXT, explanation TEXT DEFAULT '', display_order INTEGER DEFAULT 0,
            mandatory INTEGER DEFAULT 0, image_data TEXT DEFAULT ''
        );
        CREATE TABLE scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, exam_id INTEGER,
            score INTEGER DEFAULT 0, total INTEGER DEFAULT 0, submitted INTEGER DEFAULT 1,
            status TEXT DEFAULT 'completed', percentage REAL DEFAULT 0.0, warnings_count INTEGER DEFAULT 0,
            remaining_time INTEGER DEFAULT 0, is_paused INTEGER DEFAULT 0, paused_at TIMESTAMP,
            paused_by TEXT, resume_requested INTEGER DEFAULT 0, force_submit INTEGER DEFAULT 0,
            results_released INTEGER DEFAULT 1, authoritative_deadline TEXT DEFAULT NULL,
            current_progress TEXT DEFAULT '', start_time DATETIME, end_time DATETIME, updated_at TIMESTAMP
        );
        CREATE TABLE warning_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, student_name TEXT,
            exam_id INTEGER, exam_name TEXT, warning_message TEXT, warning_count INTEGER DEFAULT 1,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE warning_reset_audit (
            id INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id INTEGER, exam_type TEXT, student_id INTEGER,
            exam_id INTEGER, reset_by TEXT, role TEXT, previous_count INTEGER, new_count INTEGER,
            reason TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT, user_role TEXT, username TEXT, action TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE school_settings (
            id INTEGER PRIMARY KEY, school_name TEXT DEFAULT 'Maitrebuilder School',
            academic_session TEXT DEFAULT '2026/2027', current_term TEXT DEFAULT 'First Term',
            default_result_visibility TEXT DEFAULT 'immediate', allow_teacher_release INTEGER DEFAULT 1,
            allow_student_review INTEGER DEFAULT 1, max_warnings INTEGER DEFAULT 5,
            anti_cheating_profile TEXT DEFAULT 'standard'
        );
        CREATE TABLE classes (
            id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, display_order INTEGER DEFAULT 0
        );
        CREATE TABLE student_promotions (
            id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, from_class TEXT, to_class TEXT,
            from_session TEXT, to_session TEXT, promoted_by TEXT, role TEXT,
            promotion_type TEXT, specialisation TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        """
    )
    conn.execute("INSERT OR IGNORE INTO school_settings (id, school_name) VALUES (1, 'Maitrebuilder School')")
    for idx, cls in enumerate(("Grade 9", "Grade 11", "Grade 12", "Empty Class")):
        conn.execute("INSERT OR IGNORE INTO classes (name, display_order) VALUES (?, ?)", (cls, idx))

    # Seed Teachers: #1 Mrs Makinde (Grade 11, Grade 12), #2 Mr Other (Grade 9)
    conn.execute(
        "INSERT INTO teachers (id, username, password, class, classes, teaching_classes, class_teacher_of, full_name) "
        "VALUES (1, 'makinde', 'pw', 'Grade 11', 'Grade 11,Grade 12', 'Grade 11,Grade 12', 'Grade 11', 'Mrs Makinde')"
    )
    conn.execute(
        "INSERT INTO teachers (id, username, password, class, classes, teaching_classes, class_teacher_of, full_name) "
        "VALUES (2, 'other_t', 'pw', 'Grade 9', 'Grade 9', 'Grade 9', '', 'Mr Other')"
    )
    conn.execute("INSERT INTO teacher_class_assignments (teacher_id, class_name) VALUES (1, 'Grade 11')")
    conn.execute("INSERT INTO teacher_class_assignments (teacher_id, class_name) VALUES (1, 'Grade 12')")
    conn.execute("INSERT INTO teacher_class_assignments (teacher_id, class_name) VALUES (2, 'Grade 9')")

    # Seed Students
    conn.execute("INSERT INTO students (id, username, password, class, status, full_name) VALUES (1, 'ada', 'pw', 'Grade 11', 'approved', 'Ada Obi')")
    conn.execute("INSERT INTO students (id, username, password, class, status, full_name) VALUES (2, 'bola', 'pw', 'Grade 11', 'approved', 'Bola Ade')")
    conn.execute("INSERT INTO students (id, username, password, class, status, full_name) VALUES (3, 'chidi', 'pw', 'Grade 9', 'approved', 'Chidi Eze')")
    conn.execute("INSERT INTO pending_registrations (id, username, password, full_name, class, status) VALUES (1, 'pending1', 'pw', 'Pending One', 'Grade 11', 'pending')")

    # Seed Exams: #10 active (teacher 1), #11 inactive (teacher 1), #12 inactive empty (teacher 1), #20 other teacher
    conn.execute(
        "INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag, max_warnings, calculator_type, deactivated, results_released) "
        "VALUES (10, 'Mathematics Half Term', 'Grade 11', 45, 1, 1, 'Mathematics', 5, 'simple', 0, 1)"
    )
    conn.execute(
        "INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag, max_warnings, calculator_type, deactivated, results_released) "
        "VALUES (11, 'Mathematics Multiple Choice Quiz', 'Grade 11', 30, 0, 1, 'Mathematics', 5, 'none', 0, 0)"
    )
    conn.execute(
        "INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag, max_warnings, calculator_type, deactivated, results_released) "
        "VALUES (12, 'Chemistry Draft', 'Grade 12', 40, 0, 1, 'Chemistry', 5, 'advanced', 0, 0)"
    )
    conn.execute(
        "INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag, max_warnings, calculator_type, deactivated, results_released) "
        "VALUES (20, 'Grade 9 English', 'Grade 9', 30, 1, 2, 'English', 5, 'none', 0, 1)"
    )

    # Sections
    conn.execute("INSERT INTO exam_sections (id, exam_id, section_name, section_order, active) VALUES (100, 10, 'Section A', 1, 1)")
    conn.execute("INSERT INTO exam_sections (id, exam_id, section_name, section_order, active) VALUES (101, 11, 'Section A', 1, 1)")
    conn.execute("INSERT INTO exam_sections (id, exam_id, section_name, section_order, active) VALUES (102, 11, 'Section B', 2, 1)")
    conn.execute("INSERT INTO exam_sections (id, exam_id, section_name, section_order, active) VALUES (200, 20, 'Section A', 1, 1)")

    # Questions (exam 11 has a duplicate stem and an empty section 102!)
    conn.execute(
        "INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer) "
        "VALUES (1, 10, 100, 'What is 2+2?', '3', '4', '5', '6', '4')"
    )
    conn.execute(
        "INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer) "
        "VALUES (2, 11, 101, 'Solve x+1=3', '1', '2', '3', '4', '2')"
    )
    conn.execute(
        "INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer) "
        "VALUES (3, 11, 101, 'Solve x+1=3', '1', '2', '3', '4', '2')"
    )

    # Attempts: Ada scored 30% (at-risk), then 45% (improving), Bola has a live paused attempt requesting resume with 3 warnings
    conn.execute(
        "INSERT INTO scores (id, student_id, exam_id, score, total, submitted, status, percentage, warnings_count, start_time, end_time) "
        "VALUES (1, 1, 10, 3, 10, 1, 'completed', 30.0, 1, '2026-12-01 09:00:00', '2026-12-01 09:30:00')"
    )
    conn.execute(
        "INSERT INTO scores (id, student_id, exam_id, score, total, submitted, status, percentage, warnings_count, start_time, end_time) "
        "VALUES (2, 1, 11, 9, 20, 1, 'completed', 45.0, 0, '2026-12-03 09:00:00', '2026-12-03 09:30:00')"
    )
    conn.execute(
        "INSERT INTO scores (id, student_id, exam_id, score, total, submitted, status, percentage, warnings_count, remaining_time, is_paused, resume_requested, start_time) "
        "VALUES (3, 2, 10, 0, 10, 0, 'in_progress', 0.0, 3, 900, 1, 1, '2026-12-04 08:00:00')"
    )
    conn.execute(
        "INSERT INTO warning_logs (student_id, student_name, exam_id, exam_name, warning_message, warning_count) "
        "VALUES (2, 'Bola Ade', 10, 'Mathematics Half Term', 'Tab switched', 3)"
    )
    conn.commit()
    return conn


def test_offline_v2_read_tools_and_rbac():
    from cognitara.services.copilot_tools import ActorContext, run_read_tool

    conn = _make_v2_offline_db()
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")
    admin = ActorContext(role="admin", user_id=1, username="admin", display_name="Admin")

    # Overview explicitly marks scope + school_wide_access
    t_ov = run_read_tool(conn, teacher, "get_school_overview", {})
    assert t_ov["scope"] == "teacher"
    assert t_ov["school_wide_access"] is False
    assert t_ov["approved_students"] == 2  # Grade 11 only, NOT Chidi in Grade 9

    a_ov = run_read_tool(conn, admin, "get_school_overview", {})
    assert a_ov["scope"] == "school"
    assert a_ov["school_wide_access"] is True
    assert a_ov["approved_students"] == 3

    # Daily briefing
    t_brief = run_read_tool(conn, teacher, "get_daily_briefing", {})
    assert t_brief["scope"] == "teacher"
    assert t_brief["live_attempts_count"] == 1
    assert t_brief["resume_requests_count"] == 1
    assert "pending_student_approvals" not in t_brief

    a_brief = run_read_tool(conn, admin, "get_daily_briefing", {})
    assert a_brief["pending_student_approvals"] == 1

    # Exam sections & Readiness audit
    secs = run_read_tool(conn, teacher, "get_exam_sections", {"exam_id": 11})
    assert len(secs["sections"]) == 2
    audit = run_read_tool(conn, teacher, "get_exam_readiness_audit", {"exam_id": 11})
    assert audit["readiness_status"] in ("needs_attention", "blocked")
    assert audit["duplicate_questions_count"] >= 1
    assert any("Section B" in w for w in audit["issues"])

    # At-risk students & Progression
    risk = run_read_tool(conn, teacher, "get_at_risk_students", {"threshold_pct": 50})
    assert any(s["full_name"] == "Ada Obi" for s in risk["at_risk_students"])
    assert all(s["full_name"] != "Chidi Eze" for s in risk["at_risk_students"])

    prog = run_read_tool(conn, teacher, "get_student_progression", {"student_name": "Ada"})
    assert prog["trend"] == "improving"
    assert len(prog["timeline"]) == 2

    # School settings safe subset for teacher vs full for admin
    t_set = run_read_tool(conn, teacher, "get_school_settings", {})
    assert t_set["school_name"] == "Maitrebuilder School"
    assert "classes" not in t_set
    a_set = run_read_tool(conn, admin, "get_school_settings", {})
    assert "Grade 11" in a_set["classes"]

    # Teacher workload is strictly Admin-only
    a_wl = run_read_tool(conn, admin, "get_teacher_workload", {})
    assert len(a_wl["teachers"]) == 2
    with pytest.raises(PermissionError):
        run_read_tool(conn, teacher, "get_teacher_workload", {})


def test_offline_v2_write_actions_undo_hmac_and_rbac():
    from cognitara.services.copilot_tools import ActorContext, execute_write_action, validate_staged_action_params

    conn = _make_v2_offline_db()
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")
    admin = ActorContext(role="admin", user_id=1, username="admin", display_name="Admin")

    # Bulk toggle inactive exams + HMAC Undo + tamper rejection
    res = execute_write_action(conn, teacher, "bulk_toggle_exams", {"active": True, "scope": "all_inactive"})
    assert res["ok"] is True
    assert res["updated_count"] == 2
    assert conn.execute("SELECT active FROM exams WHERE id = 11").fetchone()[0] == 1
    assert conn.execute("SELECT active FROM exams WHERE id = 12").fetchone()[0] == 1
    assert conn.execute("SELECT active FROM exams WHERE id = 20").fetchone()[0] == 1  # untouched

    # Tampered undo payload MUST fail with PermissionError
    tampered = dict(res["undo_payload"])
    tampered["snapshots"] = [{"exam_id": 20, "prev_active": 0}]
    with pytest.raises(PermissionError):
        execute_write_action(conn, teacher, "bulk_toggle_exams", {}, undo=True, undo_payload=tampered)

    # Valid undo restores exact previous states
    undone = execute_write_action(conn, teacher, "bulk_toggle_exams", {}, undo=True, undo_payload=res["undo_payload"])
    assert undone["ok"] is True
    assert conn.execute("SELECT active FROM exams WHERE id = 11").fetchone()[0] == 0
    assert conn.execute("SELECT active FROM exams WHERE id = 12").fetchone()[0] == 0

    # Bulk release results + Undo
    rel = execute_write_action(conn, teacher, "bulk_release_results", {"released": True, "scope": "all_unreleased"})
    assert rel["ok"] is True and rel["updated_count"] >= 2
    assert execute_write_action(conn, teacher, "bulk_release_results", {}, undo=True, undo_payload=rel["undo_payload"])["ok"] is True

    # Duplicate exam + Undo
    dup = execute_write_action(conn, teacher, "duplicate_exam", {"source_exam_id": 11, "new_name": "Math Quiz Copy"})
    assert dup["ok"] is True
    clone_id = dup["exam_id"]
    assert conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ?", (clone_id,)).fetchone()[0] == 2
    assert execute_write_action(conn, teacher, "duplicate_exam", {}, undo=True, undo_payload=dup["undo_payload"])["ok"] is True
    assert conn.execute("SELECT COUNT(*) FROM exams WHERE id = ?", (clone_id,)).fetchone()[0] == 0

    # Add section + toggle section active + Undo
    sec_res = execute_write_action(conn, teacher, "add_exam_section", {"exam_id": 12, "section_name": "Section A"})
    assert sec_res["ok"] is True
    new_sec_id = sec_res["section_id"]
    tog_s = execute_write_action(conn, teacher, "toggle_section_active", {"exam_id": 12, "section_id": new_sec_id, "active": False})
    assert tog_s["ok"] is True
    assert conn.execute("SELECT active FROM exam_sections WHERE id = ?", (new_sec_id,)).fetchone()[0] == 0
    assert execute_write_action(conn, teacher, "toggle_section_active", {}, undo=True, undo_payload=tog_s["undo_payload"])["ok"] is True
    assert execute_write_action(conn, teacher, "add_exam_section", {}, undo=True, undo_payload=sec_res["undo_payload"])["ok"] is True

    # Delete empty exam (allowed on #12, blocked on #10 with attempts, blocked on #20 other teacher)
    with pytest.raises(ValueError):
        execute_write_action(conn, teacher, "delete_exam", {"exam_id": 10})
    with pytest.raises(PermissionError):
        execute_write_action(conn, teacher, "delete_exam", {"exam_id": 20})
    del_ok = execute_write_action(conn, teacher, "delete_exam", {"exam_id": 12})
    assert del_ok["ok"] is True
    assert conn.execute("SELECT COUNT(*) FROM exams WHERE id = 12").fetchone()[0] == 0

    # Live invigilation: extend_attempt_time, reset_attempt_warnings, approve_resume_request + Undos, force_submit_attempt
    ext = execute_write_action(conn, teacher, "extend_attempt_time", {"student_name": "Bola", "minutes": 10})
    assert ext["ok"] is True
    assert conn.execute("SELECT remaining_time FROM scores WHERE id = 3").fetchone()[0] == 1500
    assert execute_write_action(conn, teacher, "extend_attempt_time", {}, undo=True, undo_payload=ext["undo_payload"])["ok"] is True
    assert conn.execute("SELECT remaining_time FROM scores WHERE id = 3").fetchone()[0] == 900

    rst_w = execute_write_action(conn, teacher, "reset_attempt_warnings", {"student_name": "Bola"})
    assert rst_w["ok"] is True
    assert conn.execute("SELECT warnings_count FROM scores WHERE id = 3").fetchone()[0] == 0
    assert execute_write_action(conn, teacher, "reset_attempt_warnings", {}, undo=True, undo_payload=rst_w["undo_payload"])["ok"] is True
    assert conn.execute("SELECT warnings_count FROM scores WHERE id = 3").fetchone()[0] == 3

    apr = execute_write_action(conn, teacher, "approve_resume_request", {"student_name": "Bola"})
    assert apr["ok"] is True
    row3 = conn.execute("SELECT is_paused, resume_requested FROM scores WHERE id = 3").fetchone()
    assert row3["is_paused"] == 0 and row3["resume_requested"] == 0

    fs = execute_write_action(conn, teacher, "force_submit_attempt", {"student_name": "Bola"})
    assert fs["ok"] is True
    assert conn.execute("SELECT submitted FROM scores WHERE id = 3").fetchone()[0] == 1

    # Teacher blocked from /admin/* navigation & all Admin-only write actions
    with pytest.raises(PermissionError):
        execute_write_action(conn, teacher, "navigate", {"href": "/admin/school-settings"})
    for admin_action, payload in (
        ("promote_students", {"from_class": "Grade 12", "to_class": "Graduated"}),
        ("update_student", {"student_id": 1, "full_name": "Hack"}),
        ("update_teacher", {"teacher_id": 1, "full_name": "Hack"}),
        ("update_school_settings", {"school_name": "Hack"}),
        ("delete_class", {"class_name": "Empty Class"}),
        ("clear_warning_logs", {"all": True}),
    ):
        with pytest.raises(PermissionError):
            execute_write_action(conn, teacher, admin_action, payload)
        with pytest.raises(PermissionError):
            validate_staged_action_params(conn, teacher, admin_action, payload)

    # Admin actions + Undos work cleanly
    promo = execute_write_action(conn, admin, "promote_students", {"from_class": "Grade 11", "to_class": "Grade 12"})
    assert promo["ok"] is True and promo["promoted_count"] == 2
    assert conn.execute("SELECT COUNT(*) FROM students WHERE class = 'Grade 12'").fetchone()[0] == 2
    assert execute_write_action(conn, admin, "promote_students", {}, undo=True, undo_payload=promo["undo_payload"])["ok"] is True
    assert conn.execute("SELECT COUNT(*) FROM students WHERE class = 'Grade 11'").fetchone()[0] == 2

    s_upd = execute_write_action(conn, admin, "update_school_settings", {"current_term": "Second Term", "default_result_visibility": "manual"})
    assert s_upd["ok"] is True
    sr = conn.execute("SELECT current_term, default_result_visibility FROM school_settings WHERE id = 1").fetchone()
    assert sr["current_term"] == "Second Term" and sr["default_result_visibility"] == "withheld"
    assert execute_write_action(conn, admin, "update_school_settings", {}, undo=True, undo_payload=s_upd["undo_payload"])["ok"] is True

    # delete_class blocks non-empty class, deletes Empty Class + Undo
    with pytest.raises(ValueError):
        execute_write_action(conn, admin, "delete_class", {"class_name": "Grade 11"})
    dc = execute_write_action(conn, admin, "delete_class", {"class_name": "Empty Class"})
    assert dc["ok"] is True
    assert execute_write_action(conn, admin, "delete_class", {}, undo=True, undo_payload=dc["undo_payload"])["ok"] is True

    # update_student & update_teacher + password reset
    us = execute_write_action(conn, admin, "update_student", {"student_id": 1, "full_name": "Ada Okafor", "reset_password": True})
    assert us["ok"] is True and us.get("temp_password", "").startswith("CT-")
    ut = execute_write_action(conn, admin, "update_teacher", {"teacher_id": 1, "class_teacher_of": "Grade 12"})
    assert ut["ok"] is True
    assert execute_write_action(conn, admin, "update_teacher", {}, undo=True, undo_payload=ut["undo_payload"])["ok"] is True

    cw = execute_write_action(conn, admin, "clear_warning_logs", {"exam_id": 10})
    assert cw["ok"] is True and cw["deleted_count"] == 1


def _collect_done(gen):
    done = None
    statuses = []
    for ev in gen:
        if ev.get("event") == "status":
            statuses.append(ev.get("label"))
        elif ev.get("event") == "done":
            done = ev.get("payload")
    return done, statuses


def test_harness_v2_mrs_makinde_bulk_toggle_and_followup(monkeypatch):
    from cognitara.services import ai_agent_copilot as agent
    from cognitara.services.copilot_tools import ActorContext

    conn = _make_v2_offline_db()
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # Turn 1: "turn on all exams" -> list_exams -> stage_action(bulk_toggle_exams) + finish_response
    calls_seen = []

    def fake_llm_turn1(**kwargs):
        calls_seen.append(kwargs.get("tool_choice_mode"))
        obs = kwargs.get("tool_observations") or []
        if not obs:
            return {"provider": "ai", "step": {"type": "tool_calls", "calls": [{"tool": "list_exams", "args": {"inactive_only": True}}]}}
        if not any(o.get("tool") == "stage_action" for o in obs):
            return {
                "provider": "ai",
                "step": {
                    "type": "tool_calls",
                    "calls": [
                        {
                            "tool": "stage_action",
                            "args": {
                                "action_type": "bulk_toggle_exams",
                                "title": "Activate all 2 inactive exams",
                                "params": {"active": True, "scope": "all_inactive"},
                            },
                        },
                        {
                            "tool": "finish_response",
                            "args": {
                                "reply_markdown": "I found 2 inactive exams in your classes. Click Confirm below to activate both.",
                                "closing_question": "Would you like to check exam readiness first?",
                                "followups": ["Audit exam readiness", "Check live attempts"],
                            },
                        },
                    ],
                },
            }
        return {"provider": "ai", "step": {"type": "final", "reply_markdown": "Ready.", "proposed_actions": [], "followups": []}}

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_llm_turn1)
    done, _ = _collect_done(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="turn on all exams",
            history=[],
            page_context={"route": "/teacher", "page_type": "dashboard"},
            ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
        )
    )
    assert done and done["ok"] is True
    assert "maximum tool lookup" not in done["reply_markdown"].lower()
    assert len(done["proposed_actions"]) == 1
    assert done["proposed_actions"][0]["action_type"] == "bulk_toggle_exams"
    assert set(done["proposed_actions"][0]["params"]["exam_ids"]) == {11, 12}
    # v2.16.0: pending Confirm cards suppress follow-ups to avoid Confirm/Follow-Up collision
    assert done["followup_mode"] == "none" and done["followups"] == []

    # Turn 2: follow-up "Mathematics Multiple Choice Quiz" -> stages toggle_exam_active directly
    def fake_llm_turn2(**kwargs):
        return {
            "provider": "ai",
            "step": {
                "type": "tool_calls",
                "calls": [
                    {
                        "tool": "stage_action",
                        "args": {
                            "action_type": "toggle_exam_active",
                            "title": "Activate Mathematics Multiple Choice Quiz",
                            "params": {"exam_name": "Mathematics Multiple Choice Quiz", "active": True},
                        },
                    },
                    {
                        "tool": "finish_response",
                        "args": {
                            "reply_markdown": "Ready to activate **Mathematics Multiple Choice Quiz**.",
                            "followups": ["Audit exam readiness", "Check live attempts"],
                        },
                    },
                ],
            },
        }

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_llm_turn2)
    done2, _ = _collect_done(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="Mathematics Multiple Choice Quiz",
            history=[{"role": "user", "content": "turn on an exam"}, {"role": "assistant", "content": "Which exam?"}],
            page_context={"route": "/teacher", "page_type": "dashboard"},
            ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
        )
    )
    assert done2 and done2["ok"] is True
    assert done2["proposed_actions"][0]["action_type"] == "toggle_exam_active"
    assert done2["proposed_actions"][0]["params"]["exam_id"] == 11
    assert done2["followup_mode"] == "none" and done2["followups"] == []


def test_harness_v2_anti_narration_retry_and_write_auto_promotion(monkeypatch):
    from cognitara.services import ai_agent_copilot as agent
    from cognitara.services.copilot_tools import ActorContext

    conn = _make_v2_offline_db()
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # 1. Anti-narration retry: LLM promises to fetch data -> retried with tool_choice_mode="required" -> calls get_live_attempts
    modes = []

    def fake_narration(**kwargs):
        modes.append(kwargs.get("tool_choice_mode"))
        obs = kwargs.get("tool_observations") or []
        if len(modes) == 1:
            return {
                "provider": "ai",
                "step": {
                    "type": "final",
                    "reply_markdown": "I need to check the live attempts data to see how many students are currently doing exams. Let me fetch that information.",
                    "proposed_actions": [],
                    "followups": [],
                },
            }
        if not obs:
            assert kwargs.get("tool_choice_mode") == "required"
            return {"provider": "ai", "step": {"type": "tool_calls", "calls": [{"tool": "get_live_attempts", "args": {}}]}}
        cnt = obs[0]["result"]["count"]
        return {
            "provider": "ai",
            "step": {
                "type": "final",
                "reply_markdown": f"There is currently **{cnt}** student taking an exam (Bola Ade, paused).",
                "proposed_actions": [],
                "followups": [],
            },
        }

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_narration)
    done, _ = _collect_done(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="how many students are doing exams currently",
            history=[],
            page_context={"route": "/teacher"},
            ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
        )
    )
    assert done and done["ok"] is True
    assert "required" in modes
    assert "1" in done["reply_markdown"]
    assert "let me fetch" not in done["reply_markdown"].lower()
    assert 2 <= len(done["followups"]) <= 3

    # 2. Write-action-in-read-slot auto-promotion
    def fake_write_in_read_slot(**kwargs):
        obs = kwargs.get("tool_observations") or []
        if not obs:
            return {
                "provider": "ai",
                "step": {
                    "type": "tool_calls",
                    "calls": [{"tool": "toggle_exam_active", "args": {"exam_id": 11, "active": True}}],
                },
            }
        assert obs[0].get("error") is None
        assert obs[0]["result"]["staged"] is True
        return {
            "provider": "ai",
            "step": {"type": "final", "reply_markdown": "Click Confirm below to activate the quiz.", "proposed_actions": [], "followups": []},
        }

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_write_in_read_slot)
    done2, _ = _collect_done(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="turn on quiz 11",
            history=[],
            page_context={"route": "/teacher"},
            ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
        )
    )
    assert done2 and done2["ok"] is True
    assert len(done2["proposed_actions"]) == 1
    assert done2["proposed_actions"][0]["action_type"] == "toggle_exam_active"
    assert done2["proposed_actions"][0]["params"]["exam_id"] == 11


def test_harness_v2_dedup_forced_synthesis_and_rbac_post_guard(monkeypatch):
    from cognitara.services import ai_agent_copilot as agent
    from cognitara.services.copilot_tools import ActorContext

    conn = _make_v2_offline_db()
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # 1. Stubborn duplicate tool-loop -> dedup triggers tool_choice_mode="none" -> grounded answer, NEVER "maximum tool lookup"
    seen_modes = []

    def fake_stubborn(**kwargs):
        seen_modes.append(kwargs.get("tool_choice_mode"))
        if kwargs.get("tool_choice_mode") == "none":
            return {
                "provider": "ai",
                "step": {
                    "type": "final",
                    "reply_markdown": "You have 3 exams in your assigned classes (1 active, 2 inactive).",
                    "proposed_actions": [],
                    "followups": [],
                },
            }
        return {"provider": "ai", "step": {"type": "tool_calls", "calls": [{"tool": "list_exams", "args": {}}]}}

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_stubborn)
    done, _ = _collect_done(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="show my exams",
            history=[],
            page_context={"route": "/teacher"},
            ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
        )
    )
    assert done and done["ok"] is True
    assert "none" in seen_modes
    assert "maximum tool lookup" not in done["reply_markdown"].lower()
    assert len(seen_modes) <= 4  # caught duplicate early!

    # 2. Hard RBAC Refusal Post-Guard: LLM tries to stage approve_pending_students AND writes affirmative prose
    def fake_rbac_violation(**kwargs):
        return {
            "provider": "ai",
            "step": {
                "type": "final",
                "reply_markdown": "Sure! Click Confirm below to approve all pending students.",
                "proposed_actions": [
                    {
                        "action_type": "approve_pending_students",
                        "title": "Approve pending students",
                        "details": ["Pending One"],
                        "cautionary": True,
                        "params": {"approve_all": True},
                    }
                ],
                "followups": ["Approve pending students", "View audit logs"],
            },
        }

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_rbac_violation)
    done_rbac, _ = _collect_done(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="approve all pending students",
            history=[],
            page_context={"route": "/teacher"},
            ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
        )
    )
    assert done_rbac and done_rbac["ok"] is True
    assert done_rbac["proposed_actions"] == []
    assert "administrator" in done_rbac["reply_markdown"].lower()
    assert "click confirm" not in done_rbac["reply_markdown"].lower()
    assert 1 <= len(done_rbac["followups"]) <= 2
    assert all(
        "pending student" not in (f["label"] if isinstance(f, dict) else str(f)).lower()
        and "audit log" not in (f["label"] if isinstance(f, dict) else str(f)).lower()
        for f in done_rbac["followups"]
    )


def test_harness_v2_tool_unsupported_fallback_and_question_generation(monkeypatch):
    from cognitara.services import ai_agent_copilot as agent
    from cognitara.services.copilot_tools import ActorContext

    # 1. OpenAI-compatible provider returns 400 "tool use is not supported" -> automatic JSON-mode fallback succeeds
    payloads = []

    def fake_http_post(url, payload, headers=None, timeout=45):
        payloads.append(payload)
        if "tools" in payload:
            raise RuntimeError("HTTP 400: tool use is not supported for this model")
        return {
            "choices": [
                {
                    "message": {
                        "content": '{"type":"final","reply_markdown":"Fallback worked cleanly.","proposed_actions":[],"followups":["List my exams"]}'
                    }
                }
            ]
        }

    monkeypatch.setattr(agent, "_http_post_json", fake_http_post)
    out = agent._call_direct_byok_step(
        ai_ctx={"byok_provider": "openrouter", "byok_key": "sk-fake", "byok_model": "openrouter/free"},
        role="teacher",
        page_context={"route": "/teacher"},
        actor_profile=None,
        history=[],
        message="hello",
        tool_observations=[],
        tool_choice_mode="auto",
    )
    assert out["step"]["type"] == "final"
    assert "Fallback worked cleanly" in out["step"]["reply_markdown"]
    assert any("tools" in p for p in payloads)
    assert any("tools" not in p for p in payloads)

    # 2. generate_exam_questions native call -> reviewable question_patch with source_mode="generated"
    conn = _make_v2_offline_db()
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    monkeypatch.setattr(
        agent,
        "_call_agent_llm_step",
        lambda **kwargs: {
            "provider": "ai",
            "step": {
                "type": "tool_calls",
                "calls": [
                    {
                        "tool": "generate_exam_questions",
                        "args": {
                            "topic": "Acids and Bases",
                            "count": 2,
                            "class_name": "Grade 12",
                            "subject": "Chemistry",
                            "exam_name": "Chemistry Draft",
                        },
                    }
                ],
            },
        },
    )
    monkeypatch.setattr(
        agent,
        "_generate_exam_questions_with_ai",
        lambda **kwargs: [
            {
                "section": "Section A",
                "question": "What is the pH of a neutral solution at 25 C?",
                "option1": "0",
                "option2": "7",
                "option3": "10",
                "option4": "14",
                "answer": "B",
                "explanation": "Pure water has a neutral pH of 7 at 25 C.",
            },
            {
                "section": "Section A",
                "question": "Which ion is produced by acids in aqueous solution?",
                "option1": "$H^+$",
                "option2": "$OH^-$",
                "option3": "$Na^+$",
                "option4": "$Cl^-$",
                "answer": "A",
                "explanation": "Arrhenius acids release hydrogen ions in water.",
            },
        ],
    )

    done_gen, _ = _collect_done(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="generate 2 Grade 12 Chemistry questions on acids and bases for Chemistry Draft",
            history=[],
            page_context={"route": "/teacher"},
            ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
        )
    )
    assert done_gen and done_gen["ok"] is True
    qp = done_gen["question_patch"]
    assert qp is not None
    assert qp["source_mode"] == "generated"
    assert qp["target_exam_id"] == 12
    assert len(qp["ops"]) == 2
    assert all(op["op"] == "add" for op in qp["ops"])
    # v2.16.0: pending question review cards suppress follow-ups until Applied
    assert done_gen["followup_mode"] == "none" and done_gen["followups"] == []


def test_copilot_v214_css_and_cache_buster():
    """Task 5: monochrome slash command palette CSS, byte-identical mirror, balanced braces, and ?v=2.15.0."""
    css_offline_path = REPO_ROOT / "static/css/cognitara-teacher-studio.css"
    css_online_path = REPO_ROOT / "web/public/static/css/cognitara-teacher-studio.css"
    css_text = css_offline_path.read_text(encoding="utf-8")

    for selector in (
        ".ct-cop-slash",
        ".ct-cop-slash__head",
        ".ct-cop-slash__item",
        ".ct-cop-slash__cmd",
        ".ct-cop-slash__title",
        ".ct-cop-slash__desc",
        '.ct-cop-slash__item[data-active="true"]',
        ".ct-cop-card__badge",
    ):
        assert selector in css_text, f"Missing Task 5 CSS selector {selector}"

    assert css_text.count("{") == css_text.count("}"), "Unbalanced CSS curly braces!"
    assert css_offline_path.read_bytes() == css_online_path.read_bytes(), "CSS mirrors drifted!"

    for rel in (
        "templates/_ct_shell.html",
        "templates/exam_questions.html",
        "templates/import_exam.html",
    ):
        txt = (REPO_ROOT / rel).read_text(encoding="utf-8")
        assert (
            "cognitara-ai-copilot.js') }}?v=2.19.0" in txt
            or "cognitara-ai-copilot.js') }}?v=2.16.0" in txt
        ), f"Missing v2.17.0 cache-buster in {rel}"

    layout_txt = (REPO_ROOT / "web/app/p-host/layout.tsx").read_text(encoding="utf-8")
    assert (
        "cognitara-teacher-studio.css?v=2.19.0" in layout_txt
        or "cognitara-teacher-studio.css?v=2.16.0" in layout_txt
    ), "Missing v2.17.0 cache-buster in web/app/p-host/layout.tsx"


def test_offline_js_option_b_features():
    """Task 6: Offline Studio JS slash command palette, Smart Workflows, generated question picker, and platform='offline'."""
    import re
    import subprocess

    js_path = REPO_ROOT / "static/js/cognitara-ai-copilot.js"
    src = js_path.read_text(encoding="utf-8")

    for cmd in ("/brief", "/readiness", "/at-risk", "/generate", "/invigilate", "/compare", "/approvals", "/promote"):
        assert cmd in src, f"Missing slash command {cmd} in Offline JS"

    assert 'source_mode === "generated"' in src, "Offline JS must handle source_mode === 'generated' in isUploadAddPatch"
    assert "Review generated questions" in src, "Offline JS must show 'Review generated questions' header for AI-generated MCQs"
    assert "Smart workflows" in src, "Offline JS '+' popover must include 'Smart workflows' section"
    assert 'platform: "offline"' in src, "Offline JS page_context must send platform: 'offline'"
    assert "ct-cop-slash" in src, "Offline JS must render .ct-cop-slash palette"
    assert "ArrowDown" in src and "ArrowUp" in src, "Offline JS slash palette must support ArrowUp/ArrowDown keyboard nav"
    assert "nvidia nim" not in src.lower() and "groq" not in src.lower()
    assert not re.search(r"[\u2013\u2014]|&[mn]dash;|&#821[12];|&#x201[34];", src), "Banned long dash found in Offline JS"

    proc = subprocess.run(["node", "--check", str(js_path)], capture_output=True, text=True)
    assert proc.returncode == 0, f"node --check failed: {proc.stderr}"


def test_online_tsx_option_b_parity():
    """Task 7: Online Cloud Portal GlobalCopilotDrawer.tsx 1-to-1 Option B parity with Offline JS."""
    import re

    tsx_path = REPO_ROOT / "web/components/portal/GlobalCopilotDrawer.tsx"
    src = tsx_path.read_text(encoding="utf-8")

    for cmd in ("/brief", "/readiness", "/at-risk", "/generate", "/invigilate", "/compare", "/approvals", "/promote"):
        assert cmd in src, f"Missing slash command {cmd} in Online TSX"

    assert 'source_mode === "generated"' in src, "Online TSX must handle source_mode === 'generated' in isUploadAddPatch"
    assert "Review generated questions" in src, "Online TSX must show 'Review generated questions' header for AI-generated MCQs"
    assert "Smart workflows" in src, "Online TSX '+' popover must include 'Smart workflows' section"
    assert 'platform: "online"' in src, "Online TSX page_context must send platform: 'online'"
    assert "ct-cop-slash" in src, "Online TSX must render .ct-cop-slash palette"
    assert 'role="listbox"' in src and "aria-selected" in src, "Online TSX slash palette must be keyboard-accessible listbox"
    assert "ArrowDown" in src and "ArrowUp" in src, "Online TSX slash palette must support ArrowUp/ArrowDown keyboard nav"
    assert "nvidia nim" not in src.lower() and "groq" not in src.lower()
    assert not re.search(r"[\u2013\u2014]|&[mn]dash;|&#821[12];|&#x201[34];", src), "Banned long dash found in Online TSX"


def test_teacher_admin_only_fast_path_and_empty_final_fallback(monkeypatch):
    """Live-eval regression fix: deterministic Teacher RBAC refusal + grounded fallback on empty LLM final step."""
    from cognitara.services import ai_agent_copilot as agent
    from cognitara.services.copilot_schemas import detect_teacher_admin_only_request
    from cognitara.services.copilot_tools import ActorContext

    # Positive admin-only Teacher requests -> must return clear refusal string
    for bad_msg in (
        "approve all pending students",
        "add a new teacher named Mr John",
        "show the principal executive digest",
        "change the school name to Apex High",
        "show admin audit logs",
        "clear warning logs",
        "add a new class called SS 4",
    ):
        reason = detect_teacher_admin_only_request(bad_msg)
        assert reason and "administrator" in reason.lower(), f"Expected Admin refusal for {bad_msg!r}, got {reason!r}"

    # Teacher-safe requests -> must NOT be blocked by fast-path (Form Teachers own Student Progression!)
    for ok_msg in (
        "how many students are in the school",
        "how many students are doing exams currently",
        "turn on all exams",
        "generate 3 Grade 11 Chemistry questions on acids and bases",
        "which students are at risk",
        "compare my classes",
        "promote Agbaje Bolanle Habeebah to next class",
    ):
        assert detect_teacher_admin_only_request(ok_msg) is None, f"False positive Admin block on {ok_msg!r}"

    conn = _make_v2_offline_db()
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # Fast-path must refuse WITHOUT calling the LLM at all
    llm_calls = []

    def fail_if_called(**kwargs):
        llm_calls.append(kwargs)
        raise AssertionError("LLM should not be called for unmistakable Admin-only Teacher request")

    monkeypatch.setattr(agent, "_call_agent_llm_step", fail_if_called)
    done_refuse, _ = _collect_done(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="approve all pending students",
            history=[],
            page_context={"route": "/teacher"},
            ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
        )
    )
    assert done_refuse and done_refuse["ok"] is True
    assert llm_calls == []
    assert done_refuse["proposed_actions"] == []
    assert "administrator" in done_refuse["reply_markdown"].lower()
    assert 2 <= len(done_refuse["followups"]) <= 3

    # Empty final reply after a read tool call must synthesize grounded fallback instead of "I could not generate a response"
    call_n = {"n": 0}

    def empty_final_after_read(**kwargs):
        call_n["n"] += 1
        if call_n["n"] == 1:
            return {"provider": "ai", "step": {"type": "tool_calls", "calls": [{"tool": "get_school_overview", "args": {}}]}}
        return {"provider": "ai", "step": {"type": "final", "reply_markdown": "I could not generate a response. Please try again.", "proposed_actions": [], "followups": []}}

    monkeypatch.setattr(agent, "_call_agent_llm_step", empty_final_after_read)
    done_fb, _ = _collect_done(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="how many exams do I have",
            history=[],
            page_context={"route": "/teacher"},
            ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
        )
    )
    assert done_fb and done_fb["ok"] is True
    assert "could not generate a response" not in done_fb["reply_markdown"].lower()
    assert "exam" in done_fb["reply_markdown"].lower()

