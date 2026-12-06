"""
Comprehensive unit & Flask integration tests for the CogniTara Global Agentic Copilot (v2.12.0):
- Task 1: SQLite RBAC helpers, 13 read tools (including per-question item difficulty),
  and 14 confirmed write executors with atomic Undo and audit logging.
- Task 2: 3-tier agent orchestrator (instant local fast-path, multi-step JSON tool loop,
  plain-prose fallback, cross-page question delegation, offline fallback) and Flask NDJSON/JSON routes.
- Task 6: Global shell wiring (Admin & Teacher only, Student excluded), JS syntax & Markdown XSS escaping.
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from unittest.mock import patch

import pytest


def _build_copilot_db() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE admin (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE,
            password TEXT
        );
        CREATE TABLE teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE,
            full_name TEXT DEFAULT '',
            password TEXT,
            class TEXT DEFAULT '',
            photo TEXT DEFAULT 'default.png',
            teaching_classes TEXT DEFAULT '',
            specialisations TEXT DEFAULT '',
            class_teacher_of TEXT DEFAULT ''
        );
        CREATE TABLE students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE,
            password TEXT,
            class TEXT,
            photo TEXT DEFAULT 'default.png',
            status TEXT DEFAULT 'approved',
            registered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            approved_at DATETIME,
            email TEXT DEFAULT '',
            full_name TEXT DEFAULT '',
            specialisation TEXT DEFAULT 'General'
        );
        CREATE TABLE pending_registrations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE,
            password TEXT,
            full_name TEXT,
            email TEXT DEFAULT '',
            class TEXT,
            photo TEXT DEFAULT 'default.png',
            specialisation TEXT DEFAULT 'General',
            registered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            status TEXT DEFAULT 'pending'
        );
        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            class TEXT,
            duration INTEGER DEFAULT 30,
            active INTEGER DEFAULT 0,
            teacher_id INTEGER,
            calculator_type TEXT DEFAULT 'none',
            max_warnings INTEGER DEFAULT 5,
            deactivated INTEGER DEFAULT 0,
            subject_tag TEXT DEFAULT 'General',
            specialisation_tag TEXT DEFAULT 'General',
            result_release_policy TEXT DEFAULT 'inherit',
            results_released INTEGER DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE exam_sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER,
            section_name TEXT,
            questions_to_show INTEGER DEFAULT 0,
            randomize INTEGER DEFAULT 0,
            section_order INTEGER DEFAULT 1,
            active INTEGER DEFAULT 1
        );
        CREATE TABLE questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER,
            section_id INTEGER,
            group_id INTEGER,
            question TEXT,
            option1 TEXT,
            option2 TEXT,
            option3 TEXT,
            option4 TEXT,
            answer TEXT,
            image TEXT DEFAULT '',
            display_order INTEGER DEFAULT 0,
            mandatory INTEGER DEFAULT 0,
            explanation TEXT DEFAULT ''
        );
        CREATE TABLE scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER,
            exam_id INTEGER,
            score INTEGER DEFAULT 0,
            total INTEGER DEFAULT 0,
            percentage REAL DEFAULT 0,
            submitted INTEGER DEFAULT 1,
            status TEXT DEFAULT 'completed',
            start_time DATETIME DEFAULT CURRENT_TIMESTAMP,
            end_time DATETIME DEFAULT CURRENT_TIMESTAMP,
            current_progress TEXT DEFAULT '',
            warnings_count INTEGER DEFAULT 0,
            remaining_time INTEGER DEFAULT 0,
            is_paused INTEGER DEFAULT 0,
            paused_at DATETIME,
            paused_by TEXT,
            auto_submitted INTEGER DEFAULT 0,
            resume_requested INTEGER DEFAULT 0,
            results_released INTEGER DEFAULT 1
        );
        CREATE TABLE exam_question_responses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            attempt_id INTEGER NOT NULL,
            question_id INTEGER NOT NULL,
            student_id INTEGER NOT NULL,
            exam_id INTEGER NOT NULL,
            section_id INTEGER,
            user_answer TEXT,
            is_correct INTEGER DEFAULT 0,
            time_spent INTEGER DEFAULT 0,
            answered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE warning_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER,
            student_name TEXT,
            exam_id INTEGER,
            exam_name TEXT,
            warning_message TEXT,
            warning_count INTEGER DEFAULT 1,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_role TEXT,
            username TEXT,
            action TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE classes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            display_order INTEGER NOT NULL DEFAULT 0,
            level_category TEXT DEFAULT 'Secondary',
            active INTEGER NOT NULL DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE school_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            school_name TEXT NOT NULL DEFAULT 'CogniTara Academy',
            academic_session TEXT NOT NULL DEFAULT '2026/2027',
            current_term TEXT NOT NULL DEFAULT 'First Term',
            allow_teacher_release INTEGER NOT NULL DEFAULT 1,
            ai_provider TEXT DEFAULT '',
            ai_api_key_enc TEXT DEFAULT '',
            ai_model_override TEXT DEFAULT ''
        );
        CREATE TABLE teacher_class_assignments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            teacher_id INTEGER,
            class_name TEXT
        );

        INSERT INTO school_settings (id, school_name, allow_teacher_release) VALUES (1, 'CogniTara Academy', 1);
        INSERT INTO classes (name, display_order, level_category, active) VALUES ('SS 2', 100, 'Senior Secondary', 1), ('SS 3', 110, 'Senior Secondary', 1);

        INSERT INTO admin (id, username, password) VALUES (1, 'principal', 'hash');
        INSERT INTO teachers (id, username, full_name, password, class, teaching_classes, class_teacher_of) VALUES
            (10, 'ada', 'Ada Lovelace', 'hash', 'SS 2', 'SS 2', 'SS 2'),
            (11, 'alan', 'Alan Turing', 'hash', 'SS 3', 'SS 3', 'SS 3');

        INSERT INTO students (id, username, password, class, status, full_name, specialisation) VALUES
            (101, 'chidi', 'hash', 'SS 2', 'approved', 'Chidi Okonkwo', 'Science'),
            (102, 'amina', 'hash', 'SS 2', 'approved', 'Amina Bello', 'Science'),
            (103, 'tunde', 'hash', 'SS 2', 'approved', 'Tunde Bakare', 'Science'),
            (104, 'grace', 'hash', 'SS 3', 'approved', 'Grace Hopper', 'Science');

        INSERT INTO pending_registrations (id, username, password, full_name, email, class, specialisation, status) VALUES
            (201, 'bola_new', 'hash', 'Bola Adeyemi', 'bola@school.edu', 'SS 2', 'Science', 'pending'),
            (202, 'kemi_new', 'hash', 'Kemi Yusuf', 'kemi@school.edu', 'SS 3', 'Arts', 'pending');

        INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag, deactivated, results_released) VALUES
            (1, 'SS 2 Physics Term 1', 'SS 2', 45, 1, 10, 'Physics', 0, 1),
            (2, 'SS 2 Admin Quiz', 'SS 2', 20, 0, NULL, 'General', 0, 1),
            (3, 'SS 3 Chemistry Final', 'SS 3', 60, 1, 11, 'Chemistry', 0, 1);

        INSERT INTO exam_sections (id, exam_id, section_name, section_order, active) VALUES
            (11, 1, 'Section A', 1, 1),
            (12, 2, 'Section A', 1, 1),
            (13, 3, 'Section A', 1, 1);

        INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer, display_order, explanation) VALUES
            (501, 1, 11, 'What is the SI unit of Force?', 'Joule', 'Newton', 'Watt', 'Pascal', 'Newton', 1, 'Force is measured in Newtons.'),
            (502, 1, 11, 'Solve $2x + 6 = 14$', '3', '4', '5', '6', '4', 2, 'Subtract 6 then divide by 2.'),
            (503, 1, 11, 'Which wave is longitudinal?', 'Light', 'Radio', 'Sound', 'X-ray', 'Sound', 3, 'Sound waves oscillate parallel to propagation.');

        -- 3 completed attempts + 1 live in_progress attempt on exam 1
        INSERT INTO scores (id, student_id, exam_id, score, total, percentage, submitted, status, warnings_count, is_paused, results_released) VALUES
            (901, 101, 1, 2, 3, 66.7, 1, 'completed', 0, 0, 1),
            (902, 102, 1, 2, 3, 66.7, 1, 'completed', 1, 0, 1),
            (903, 103, 1, 1, 3, 33.3, 1, 'completed', 2, 0, 1),
            (904, 101, 2, 0, 0, 0.0, 0, 'in_progress', 0, 0, 1),
            (905, 104, 3, 3, 3, 100.0, 1, 'completed', 0, 0, 1);

        -- Per-question responses for exam 1: Q1 (501) 3/3 right, Q2 (502) 0/3 right (all picked '5'), Q3 (503) 2/3 right
        INSERT INTO exam_question_responses (attempt_id, question_id, student_id, exam_id, section_id, user_answer, is_correct, time_spent) VALUES
            (901, 501, 101, 1, 11, 'Newton', 1, 12),
            (902, 501, 102, 1, 11, 'Newton', 1, 10),
            (903, 501, 103, 1, 11, 'Newton', 1, 14),
            (901, 502, 101, 1, 11, '5', 0, 48),
            (902, 502, 102, 1, 11, '5', 0, 52),
            (903, 502, 103, 1, 11, '5', 0, 50),
            (901, 503, 101, 1, 11, 'Sound', 1, 20),
            (902, 503, 102, 1, 11, 'Sound', 1, 18),
            (903, 503, 103, 1, 11, 'Light', 0, 31);

        INSERT INTO warning_logs (student_id, student_name, exam_id, exam_name, warning_message, warning_count) VALUES
            (103, 'Tunde Bakare', 1, 'SS 2 Physics Term 1', 'Tab switched', 2),
            (104, 'Grace Hopper', 3, 'SS 3 Chemistry Final', 'Window blur', 1);

        INSERT INTO audit_logs (user_role, username, action) VALUES
            ('admin', 'principal', 'Updated school settings');
        """
    )
    conn.commit()
    return conn


def test_rbac_teacher_exam_and_student_scoping():
    from cognitara.services.copilot_tools import (
        ActorContext,
        can_actor_access_exam,
        run_read_tool,
    )

    conn = _build_copilot_db()
    teacher1 = ActorContext(role="teacher", user_id=10, username="ada", display_name="Ada Lovelace")
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")

    exams = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM exams").fetchall()}
    assert can_actor_access_exam(conn, teacher1, exams[1]) is True
    assert can_actor_access_exam(conn, teacher1, exams[2]) is False  # v2.21: unassigned teacher_id IS NULL is Admin-only until transferred/shared
    assert can_actor_access_exam(conn, teacher1, exams[3]) is False  # owned by teacher2
    assert can_actor_access_exam(conn, admin, exams[2]) is True
    assert can_actor_access_exam(conn, admin, exams[3]) is True

    # Teacher list_exams must only expose exams owned or collaborated on (not unassigned exam 2 or teacher2's exam 3)
    listed = run_read_tool(conn, teacher1, "list_exams", {})
    assert sorted(e["id"] for e in listed["exams"]) == [1]

    # Teacher denied direct item difficulty lookup on another teacher's exam
    with pytest.raises(PermissionError):
        run_read_tool(conn, teacher1, "get_exam_item_difficulty", {"exam_id": 3})

    # Teacher denied Admin-only tools
    with pytest.raises(PermissionError):
        run_read_tool(conn, teacher1, "list_pending_students", {})
    with pytest.raises(PermissionError):
        run_read_tool(conn, teacher1, "get_audit_logs", {})

    # Teacher student search must stay inside SS 2 (never returns Grace in SS 3)
    stu = run_read_tool(conn, teacher1, "search_students", {})
    assert all(s["class"] == "SS 2" for s in stu["students"])
    assert "grace" not in [s["username"] for s in stu["students"]]

    # Admin sees pending students & audit logs
    pend = run_read_tool(conn, admin, "list_pending_students", {})
    assert len(pend["pending_students"]) == 2
    aud = run_read_tool(conn, admin, "get_audit_logs", {})
    assert len(aud["logs"]) >= 1


def test_item_difficulty_hardest_question_and_wrong_distractor():
    from cognitara.services.copilot_tools import ActorContext, run_read_tool

    conn = _build_copilot_db()
    teacher1 = ActorContext(role="teacher", user_id=10, username="ada", display_name="Ada Lovelace")

    diff = run_read_tool(conn, teacher1, "get_exam_item_difficulty", {"exam_id": 1})
    assert diff["exam_id"] == 1
    assert diff["completed_attempts"] == 3
    items = diff["items"]
    assert len(items) == 3
    # Hardest first: Q2 (id 502) has 0% accuracy, 100% wrong, everyone chose '5', avg time 50s
    hardest = items[0]
    assert hardest["question_id"] == 502
    assert hardest["question_index"] == 2
    assert hardest["accuracy_pct"] == 0.0
    assert hardest["wrong_pct"] == 100.0
    assert hardest["most_common_wrong_option"] == "5"
    assert hardest["avg_time_sec"] == 50.0
    # Easiest last: Q1 (id 501) has 100% accuracy
    assert items[-1]["question_id"] == 501
    assert items[-1]["accuracy_pct"] == 100.0


def test_write_actions_and_undo_invariants():
    from cognitara.services.copilot_tools import ActorContext, execute_write_action

    conn = _build_copilot_db()
    teacher1 = ActorContext(role="teacher", user_id=10, username="ada", display_name="Ada Lovelace")
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")

    # 1. toggle_exam_active + Undo
    res = execute_write_action(conn, teacher1, "toggle_exam_active", {"exam_id": 1, "active": False})
    assert res["ok"] is True
    assert conn.execute("SELECT active FROM exams WHERE id = 1").fetchone()["active"] == 0
    undo_res = execute_write_action(conn, teacher1, "toggle_exam_active", {}, undo=True, undo_payload=res["undo_payload"])
    assert undo_res["ok"] is True
    assert conn.execute("SELECT active FROM exams WHERE id = 1").fetchone()["active"] == 1

    # Teacher cannot toggle another teacher's exam
    with pytest.raises(PermissionError):
        execute_write_action(conn, teacher1, "toggle_exam_active", {"exam_id": 3, "active": False})

    # 2. deactivate_exam on exam 2 (which has 1 live in_progress attempt id=904) must NOT auto-submit it!
    conn.execute("UPDATE exams SET active = 1 WHERE id = 2")
    conn.commit()
    deact = execute_write_action(conn, admin, "deactivate_exam", {"exam_id": 2, "note": "Maintenance"})
    assert deact["ok"] is True
    assert deact["live_attempts_untouched"] == 1
    row2 = conn.execute("SELECT active, deactivated FROM exams WHERE id = 2").fetchone()
    assert row2["active"] == 0 and row2["deactivated"] == 1
    live_score = conn.execute("SELECT submitted, status FROM scores WHERE id = 904").fetchone()
    assert live_score["submitted"] == 0 and live_score["status"] == "in_progress"
    # Undo restores exact prior flags cleanly
    undo_deact = execute_write_action(conn, admin, "deactivate_exam", {}, undo=True, undo_payload=deact["undo_payload"])
    assert undo_deact["ok"] is True
    row2_after = conn.execute("SELECT active, deactivated FROM exams WHERE id = 2").fetchone()
    assert row2_after["active"] == 1 and row2_after["deactivated"] == 0

    # 3. approve_pending_students (Admin only)
    with pytest.raises(PermissionError):
        execute_write_action(conn, teacher1, "approve_pending_students", {"approve_all": True})
    appr = execute_write_action(conn, admin, "approve_pending_students", {"class_name": "SS 2"})
    assert appr["ok"] is True
    assert appr["approved_count"] == 1
    assert conn.execute("SELECT status FROM students WHERE username = 'bola_new'").fetchone()["status"] == "approved"
    assert conn.execute("SELECT COUNT(*) AS c FROM pending_registrations WHERE status = 'pending'").fetchone()["c"] == 1

    # 4. create_exam + Undo
    created = execute_write_action(
        conn,
        teacher1,
        "create_exam",
        {"name": "SS 2 Optics Quiz", "class_name": "SS 2", "duration": 30, "subject_tag": "Physics"},
    )
    assert created["ok"] is True
    new_exam_id = created["exam_id"]
    assert conn.execute("SELECT COUNT(*) AS c FROM exam_sections WHERE exam_id = ?", (new_exam_id,)).fetchone()["c"] == 1
    undo_create = execute_write_action(conn, teacher1, "create_exam", {}, undo=True, undo_payload=created["undo_payload"])
    assert undo_create["ok"] is True
    assert conn.execute("SELECT id FROM exams WHERE id = ?", (new_exam_id,)).fetchone() is None

    # 5. add_class + Undo
    cls_res = execute_write_action(conn, admin, "add_class", {"class_name": "SS 1"})
    assert cls_res["ok"] is True
    assert conn.execute("SELECT name FROM classes WHERE name = 'SS 1'").fetchone() is not None
    assert execute_write_action(conn, admin, "add_class", {}, undo=True, undo_payload=cls_res["undo_payload"])["ok"] is True
    assert conn.execute("SELECT name FROM classes WHERE name = 'SS 1'").fetchone() is None

    # 6. create_student + Undo, create_teacher + Undo, reset_student_attempt
    stu_res = execute_write_action(
        conn,
        admin,
        "create_student",
        {"full_name": "Zainab Musa", "username": "zainab_m", "class_name": "SS 2"},
    )
    assert stu_res["ok"] is True and stu_res["temp_password"]
    assert execute_write_action(conn, admin, "create_student", {}, undo=True, undo_payload=stu_res["undo_payload"])["ok"] is True

    tch_res = execute_write_action(
        conn,
        admin,
        "create_teacher",
        {"full_name": "Dr. Emeka", "username": "emeka_t", "teaching_classes": ["SS 2"]},
    )
    assert tch_res["ok"] is True and tch_res["temp_password"]
    assert execute_write_action(conn, admin, "create_teacher", {}, undo=True, undo_payload=tch_res["undo_payload"])["ok"] is True

    rst = execute_write_action(conn, admin, "reset_student_attempt", {"student_id": 103, "exam_id": 1})
    assert rst["ok"] is True
    assert conn.execute("SELECT id FROM scores WHERE student_id = 103 AND exam_id = 1").fetchone() is None

    # Audit log recorded writes
    audit_count = conn.execute("SELECT COUNT(*) AS c FROM audit_logs").fetchone()["c"]
    assert audit_count >= 6


# ---------------------------------------------------------------------------
# Task 2: 3-Tier Agent Loop, Plain-Prose Fallback, Cross-Page Question Ops & Flask NDJSON Routes
# ---------------------------------------------------------------------------


def test_parse_agent_step_handles_plain_prose_and_code_fences():
    from cognitara.services.ai_agent_copilot import parse_agent_step

    # Plain prose fallback (pins Review Focus #3)
    prose = "Photosynthesis converts light energy into chemical energy ($6\\text{CO}_2 + 6\\text{H}_2\\text{O}$)."
    s1 = parse_agent_step(prose)
    assert s1["type"] == "final"
    assert "Photosynthesis" in s1["reply_markdown"]

    # Wrapped <think> + fenced JSON with LaTeX backslash
    raw = '<think>need difficulty</think>\n```json\n{"type": "tool_calls", "calls": [{"tool": "get_exam_item_difficulty", "args": {"exam_id": 1}}]}\n```'
    s2 = parse_agent_step(raw)
    assert s2["type"] == "tool_calls"
    assert s2["calls"][0]["tool"] == "get_exam_item_difficulty"


def test_agent_multi_step_tool_loop_and_offline_fallback():
    from cognitara.services.ai_agent_copilot import run_agent_copilot_stream
    from cognitara.services.copilot_tools import ActorContext

    conn = _build_copilot_db()
    teacher1 = ActorContext(role="teacher", user_id=10, username="ada", display_name="Ada Lovelace")

    call_count = {"n": 0}

    def fake_llm_step(**kwargs):
        call_count["n"] += 1
        if call_count["n"] == 1:
            return {
                "provider": "nvidia",
                "provider_label": "NVIDIA NIM",
                "model": "nvidia/nemotron-3.5-lightning-30b-a3b",
                "step": {"type": "tool_calls", "calls": [{"tool": "get_exam_item_difficulty", "args": {"exam_id": 1}}]},
            }
        # Confirm tool observation was fed back into step 2!
        obs = kwargs.get("tool_observations") or []
        assert any(o.get("tool") == "get_exam_item_difficulty" for o in obs)
        return {
            "provider": "nvidia",
            "provider_label": "NVIDIA NIM",
            "model": "nvidia/nemotron-3.5-lightning-30b-a3b",
            "step": {
                "type": "final",
                "reply_markdown": "Question 2 was the most difficult (0% accuracy; every student picked **5**).",
                "followups": ["Fix Q2 distractors"],
            },
        }

    with patch("cognitara.services.ai_agent_copilot._call_agent_llm_step", side_effect=fake_llm_step):
        events = list(
            run_agent_copilot_stream(
                conn=conn,
                actor=teacher1,
                message="What is the most difficult question?",
                history=[],
                page_context={"exam_id": 1, "page_type": "exam_results"},
                ai_ctx={"byok_provider": "nvidia", "byok_key": "nvapi-fake"},
            )
        )

    statuses = [e for e in events if e.get("event") == "status"]
    dones = [e for e in events if e.get("event") == "done"]
    assert len(statuses) >= 1
    assert len(dones) == 1
    payload = dones[0]["payload"]
    assert payload["ok"] is True
    assert "Question 2" in payload["reply_markdown"]
    assert payload["tool_trace"][0]["tool"] == "get_exam_item_difficulty"

    # Offline fallback when AI fails completely still answers hardest question locally!
    with patch("cognitara.services.ai_agent_copilot._call_agent_llm_step", side_effect=RuntimeError("No internet")):
        offline_events = list(
            run_agent_copilot_stream(
                conn=conn,
                actor=teacher1,
                message="What is the most difficult question?",
                history=[],
                page_context={"exam_id": 1},
                ai_ctx={},
            )
        )
    off_done = [e for e in offline_events if e.get("event") == "done"][0]["payload"]
    assert off_done["ok"] is True
    assert off_done["mode"] == "local"
    assert "502" in json.dumps(off_done) or "2x + 6 = 14" in off_done["reply_markdown"]


def test_agent_cross_page_question_delegation():
    from cognitara.services.ai_agent_copilot import run_agent_copilot_stream
    from cognitara.services.copilot_tools import ActorContext

    conn = _build_copilot_db()
    teacher1 = ActorContext(role="teacher", user_id=10, username="ada", display_name="Ada Lovelace")

    def fake_delegate(**kwargs):
        return {
            "provider": "nvidia",
            "provider_label": "NVIDIA NIM",
            "model": "nvidia/nemotron-3.5-lightning-30b-a3b",
            "step": {
                "type": "delegate_question_copilot",
                "prompt": "remove all explanations",
                "target_mode": "live",
                "exam_id": 1,
            },
        }

    with patch("cognitara.services.ai_agent_copilot._call_agent_llm_step", side_effect=fake_delegate):
        events = list(
            run_agent_copilot_stream(
                conn=conn,
                actor=teacher1,
                message="Remove all explanations from SS 2 Physics Term 1",
                history=[],
                page_context={"page_type": "exam_results", "exam_id": 1},
                ai_ctx={"byok_provider": "nvidia", "byok_key": "nvapi-fake"},
            )
        )

    payload = [e for e in events if e.get("event") == "done"][0]["payload"]
    assert payload["ok"] is True
    qpatch = payload["question_patch"]
    assert qpatch is not None
    assert qpatch["target_mode"] == "live"
    assert qpatch["target_exam_id"] == 1
    assert qpatch["target_section_id"] == 11
    assert len(qpatch["ops"]) == 3


def test_flask_copilot_routes_auth_ndjson_and_execute(tmp_path):
    import os
    from flask import Flask
    from cognitara.routes.copilot import copilot_bp

    db_file = tmp_path / "copilot_flask_test.db"
    mem = _build_copilot_db()
    disk = sqlite3.connect(str(db_file))
    mem.backup(disk)
    disk.close()
    mem.close()

    def _get_conn():
        c = sqlite3.connect(str(db_file))
        c.row_factory = sqlite3.Row
        return c

    app = Flask(__name__)
    app.secret_key = "test-secret"
    app.register_blueprint(copilot_bp)
    client = app.test_client()

    with patch("cognitara.routes.copilot.get_db_connection", side_effect=_get_conn):
        # 1. Guest rejected (401)
        r_guest = client.post("/api/copilot/chat", json={"message": "hi"})
        assert r_guest.status_code == 401

        # 2. Student session rejected (403/401) - pins Review Focus #1
        with client.session_transaction() as sess:
            sess["student_id"] = 101
            sess["role"] = "Student"
        r_stu = client.post("/api/copilot/chat", json={"message": "give me answers"})
        assert r_stu.status_code in (401, 403)
        r_stu_exec = client.post("/api/copilot/execute", json={"action_type": "toggle_exam_active", "params": {"exam_id": 1}})
        assert r_stu_exec.status_code in (401, 403)

        # 3. Teacher NDJSON stream & JSON fallback
        with client.session_transaction() as sess:
            sess.clear()
            sess["teacher_id"] = 10
            sess["username"] = "ada"
            sess["role"] = "Teacher"

        with patch("cognitara.services.ai_agent_copilot._call_agent_llm_step", side_effect=RuntimeError("offline")):
            r_nd = client.post(
                "/api/copilot/chat",
                json={"message": "What is the most difficult question?", "page_context": {"exam_id": 1}},
                headers={"Accept": "application/x-ndjson"},
            )
            assert r_nd.status_code == 200
            assert "application/x-ndjson" in r_nd.content_type
            lines = [json.loads(line) for line in r_nd.get_data(as_text=True).strip().splitlines() if line.strip()]
            assert lines[-1]["event"] == "done"
            assert lines[-1]["payload"]["ok"] is True

            r_json = client.post(
                "/api/copilot/chat",
                json={"message": "What is the most difficult question?", "page_context": {"exam_id": 1}},
                headers={"Accept": "application/json"},
            )
            assert r_json.status_code == 200
            assert r_json.get_json()["ok"] is True

        # 4. Teacher blocked from admin-only write action (403)
        r_forbid = client.post(
            "/api/copilot/execute",
            json={"action_type": "approve_pending_students", "params": {"approve_all": True}},
        )
        assert r_forbid.status_code == 403

        # 5. Admin executes toggle_exam_active + Undo
        with client.session_transaction() as sess:
            sess.clear()
            sess["admin_id"] = 1
            sess["username"] = "principal"
            sess["role"] = "Admin"

        r_exec = client.post(
            "/api/copilot/execute",
            json={"action_type": "toggle_exam_active", "params": {"exam_id": 1, "active": False}},
        )
        assert r_exec.status_code == 200
        j = r_exec.get_json()
        assert j["ok"] is True and j["undo_payload"]["prev_active"] == 1

        r_undo = client.post(
            "/api/copilot/execute",
            json={"action_type": "toggle_exam_active", "undo": True, "undo_payload": j["undo_payload"]},
        )
        assert r_undo.status_code == 200 and r_undo.get_json()["ok"] is True


# ---------------------------------------------------------------------------
# Task 6: Global Shell Wiring (Admin/Teacher Only, Student Excluded) & JS XSS Guard
# ---------------------------------------------------------------------------


def test_offline_shell_mounts_copilot_for_admin_teacher_not_student():
    root = Path(__file__).resolve().parents[1]
    shell_html = (root / "templates/_ct_shell.html").read_text(encoding="utf-8")

    # Split macros cleanly to inspect each role macro independently
    admin_start = shell_html.index("macro admin_shell_start")
    teacher_start = shell_html.index("macro teacher_shell_start")
    student_start = shell_html.index("macro student_topbar")
    shell_end_idx = shell_html.index("macro shell_end")

    admin_block = shell_html[admin_start:teacher_start]
    teacher_block = shell_html[teacher_start:student_start]
    student_block = shell_html[student_start:shell_end_idx]
    end_block = shell_html[shell_end_idx:]

    assert 'id="ctCopilotTopbarBtn"' in admin_block
    assert 'data-ct-copilot-role="admin"' in admin_block
    assert 'id="ctCopilotTopbarBtn"' in teacher_block
    assert 'data-ct-copilot-role="teacher"' in teacher_block
    assert "ctCopilotTopbarBtn" not in student_block
    assert "cognitara-ai-copilot" not in student_block
    assert "js/cognitara-ai-copilot.js" in end_block


def test_js_syntax_and_markdown_xss_guard():
    import subprocess

    root = Path(__file__).resolve().parents[1]
    js_file = root / "static/js/cognitara-ai-copilot.js"

    chk = subprocess.run(["node", "--check", str(js_file)], capture_output=True, text=True)
    assert chk.returncode == 0, f"JS syntax error: {chk.stderr}"

    # Evaluate exported Markdown renderer in a minimal VM sandbox to verify XSS escaping (Review Focus #4)
    node_probe = r"""
const fs = require('fs');
const vm = require('vm');
const code = fs.readFileSync(process.argv[1], 'utf8');
const sandbox = {
  window: {},
  document: {
    readyState: 'loading',
    addEventListener: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
    documentElement: { classList: { toggle: () => {} } },
  },
  sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  location: { pathname: '/admin', href: 'http://localhost/admin' },
  console,
  setTimeout,
  clearTimeout,
};
sandbox.window = sandbox;
vm.runInNewContext(code, sandbox);
if (!sandbox.CTCopilot || typeof sandbox.CTCopilot.renderMarkdownSafe !== 'function') {
  throw new Error('CTCopilot.renderMarkdownSafe missing');
}
const html = sandbox.CTCopilot.renderMarkdownSafe(
  'Hello **world** <script>alert(1)</script> and <img src=x onerror=alert(2)> and [bad](javascript:alert(3)) and $2x+6=14$\n\n| Q | Acc |\n|---|---|\n| Q1 | 0% |'
);
if (html.includes('<script') || html.includes('<img') || html.includes('href="javascript:')) {
  throw new Error('XSS NOT ESCAPED: ' + html);
}
if (!html.includes('&lt;script&gt;') || !html.includes('&lt;img')) {
  throw new Error('Escaped HTML entities missing: ' + html);
}
if (!html.includes('<strong>world</strong>') || !html.includes('<table')) {
  throw new Error('Markdown not rendered: ' + html);
}
console.log('XSS_AND_MD_OK');
"""
    res = subprocess.run(["node", "-e", node_probe, str(js_file)], capture_output=True, text=True)
    assert res.returncode == 0, f"Markdown XSS probe failed: {res.stderr} {res.stdout}"
    assert "XSS_AND_MD_OK" in res.stdout


def test_online_portal_copilot_wiring_and_v212_typography_guard():
    root = Path(__file__).resolve().parents[1]
    v212_files = [
        root / "cognitara/services/copilot_tools.py",
        root / "cognitara/services/ai_agent_copilot.py",
        root / "cognitara/routes/copilot.py",
        root / "static/js/cognitara-ai-copilot.js",
        root / "static/css/cognitara-teacher-studio.css",
        root / "web/public/static/css/cognitara-teacher-studio.css",
        root / "web/lib/copilot-agent-prompt.ts",
        root / "web/lib/copilot-tools.ts",
        root / "web/lib/ai-agent-copilot.ts",
        root / "web/app/api/v1/ai/copilot-chat/route.ts",
        root / "web/app/api/v1/ai/copilot-agent/route.ts",
        root / "web/app/api/v1/ai/copilot-execute/route.ts",
        root / "web/components/portal/CopilotEmblem.tsx",
        root / "web/components/portal/CopilotContext.tsx",
        root / "web/components/portal/GlobalCopilotDrawer.tsx",
        root / "web/components/portal/AiQuestionCopilotPanel.tsx",
        root / "web/components/portal/OfflineShell.tsx",
        root / "web/app/p-host/layout.tsx",
    ]

    banned = ["\u2014", "\u2013", "&" + "mdash;", "&" + "ndash;"]
    for fp in v212_files:
        txt = fp.read_text(encoding="utf-8")
        for token in banned:
            assert token not in txt, f"Banned long hyphen {token!r} found in {fp}"

    layout_ts = (root / "web/app/p-host/layout.tsx").read_text(encoding="utf-8")
    assert "CopilotProvider" in layout_ts
    assert "cognitara-teacher-studio.css?v=2.19.0" in layout_ts

    shell_ts = (root / "web/components/portal/OfflineShell.tsx").read_text(encoding="utf-8")
    assert "ctCopilotTopbarBtn" in shell_ts
    assert "CopilotEmblem" in shell_ts
    assert "registerShellMeta" in shell_ts

    # Verify Student portal shell/pages never mount Copilot trigger or register shellMeta
    student_dir = root / "web/app/p-host/student"
    for p in student_dir.rglob("*.tsx"):
        s_txt = p.read_text(encoding="utf-8")
        assert "ctCopilotTopbarBtn" not in s_txt
        assert "registerShellMeta" not in s_txt


def test_review_security_and_contract_regressions():
    """TDD regression suite pinning Critical #1-#4 and Important #2,#3,#4,#7,#10,#11."""
    import subprocess
    from cognitara.services.copilot_tools import ActorContext, execute_write_action, run_read_tool
    from cognitara.services.ai_agent_copilot import _sanitize_proposed_actions, run_agent_copilot_stream

    conn = _build_copilot_db()
    # Add exam_deactivation_notes table matching cognitara/database/initialization.py (uses `reason`, not `note`)
    conn.execute(
        """
        CREATE TABLE exam_deactivation_notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER NOT NULL,
            reason TEXT NOT NULL,
            admin_username TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    # Add an Admin-owned exam (teacher_id IS NULL) in SS 2 with a question so Teacher cannot Undo-delete it
    conn.execute("INSERT INTO exams (id, name, class, duration, active, deactivated, teacher_id, subject_tag, results_released) VALUES (99, 'Admin SS2 Exam', 'SS 2', 45, 1, 0, NULL, 'Physics', 1)")
    conn.execute("INSERT INTO exam_sections (id, exam_id, section_name) VALUES (99, 99, 'Section A')")
    conn.execute("INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer) VALUES (990, 99, 99, 'Q?', 'A', 'B', 'C', 'D', 'A')")
    # Add a score for Chidi (101) on Teacher 11's exam (#3, SS 3) and a live attempt on exam #3
    conn.execute("INSERT INTO scores (id, student_id, exam_id, score, total, percentage, submitted, status, is_paused) VALUES (955, 101, 3, 10, 10, 100.0, 1, 'completed', 0)")
    conn.execute("INSERT INTO scores (id, student_id, exam_id, score, total, percentage, submitted, status, is_paused) VALUES (956, 104, 3, 0, 10, 0.0, 0, 'in_progress', 0)")
    conn.commit()

    teacher1 = ActorContext(role="teacher", user_id=10, username="ada", display_name="Ada")
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")

    # Critical #3: Teacher 10 must NOT be able to pause/resume Teacher 11's attempt (#956) via Undo
    with pytest.raises(PermissionError):
        execute_write_action(
            conn,
            teacher1,
            "pause_or_resume_attempt",
            {},
            undo=True,
            undo_payload={"snapshots": [{"id": 956, "prev_paused": 1}]},
        )

    # Critical #4: Teacher 10 must NOT delete Admin-owned SS 2 exam (#99) via create_exam Undo
    with pytest.raises(PermissionError):
        execute_write_action(conn, teacher1, "create_exam", {}, undo=True, undo_payload={"exam_id": 99})

    # Critical #4b: Even the owning Teacher cannot Undo-delete an exam (#1) that already has questions, and Admin cannot invoke create_exam
    res_nonempty = execute_write_action(conn, teacher1, "create_exam", {}, undo=True, undo_payload={"exam_id": 1})
    assert res_nonempty["ok"] is False
    assert conn.execute("SELECT COUNT(*) FROM exams WHERE id = 1").fetchone()[0] == 1
    with pytest.raises(PermissionError):
        execute_write_action(conn, admin, "create_exam", {}, undo=True, undo_payload={"exam_id": 99})

    # Important #2: Teacher 10 (assigned SS 2) cannot create an exam in SS 3
    with pytest.raises(PermissionError):
        execute_write_action(conn, teacher1, "create_exam", {"name": "Sneaky SS3", "class_name": "SS 3"})

    # Important #3: Teacher 10's search_students & student_performance must NOT include exam #3 (Teacher 11's score=100%)
    s_search = run_read_tool(conn, teacher1, "search_students", {"query": "Chidi"})
    assert s_search["students"][0]["exams_taken"] == 1
    assert s_search["students"][0]["average_pct"] == 66.7
    s_perf = run_read_tool(conn, teacher1, "get_student_performance", {"student_id": 101})
    assert s_perf["exams_taken"] == 1
    assert s_perf["class_average_pct"] == 55.6  # (66.7 + 66.7 + 33.3) / 3, excluding exam #3's 100%

    # Important #4: approve_pending_students with empty params or invalid pending_ids must NOT approve everyone
    with pytest.raises(ValueError):
        execute_write_action(conn, admin, "approve_pending_students", {})
    with pytest.raises(ValueError):
        execute_write_action(conn, admin, "approve_pending_students", {"pending_ids": ["not-a-number"]})
    assert conn.execute("SELECT COUNT(*) FROM pending_registrations WHERE status = 'pending'").fetchone()[0] == 2

    # Important #7: deactivate_exam persists deactivation note into `reason` column
    d_res = execute_write_action(conn, admin, "deactivate_exam", {"exam_id": 1, "note": "Paper leak check"})
    assert d_res["ok"] is True
    note_row = conn.execute("SELECT reason FROM exam_deactivation_notes WHERE exam_id = 1").fetchone()
    assert note_row is not None and note_row["reason"] == "Paper leak check"
    execute_write_action(conn, admin, "deactivate_exam", {}, undo=True, undo_payload=d_res["undo_payload"])

    # Important #11: string "false" must deactivate (active=0), NOT activate (bool("false") == True bug)
    t_res = execute_write_action(conn, admin, "toggle_exam_active", {"exam_id": 1, "active": "false"})
    assert t_res["ok"] is True
    assert conn.execute("SELECT active FROM exams WHERE id = 1").fetchone()[0] == 0

    # Critical #2: Server sanitizes javascript: and //evil.com navigate actions
    sanitized = _sanitize_proposed_actions(
        admin,
        [
            {"action_type": "navigate", "title": "Bad JS", "params": {"href": "javascript:alert(1)"}},
            {"action_type": "navigate", "title": "Bad Proto", "params": {"href": "//evil.com/phish"}},
            {"action_type": "navigate", "title": "Good", "params": {"href": "/admin/results"}},
        ],
    )
    assert len(sanitized) == 1 and sanitized[0]["params"]["href"] == "/admin/results"

    # Important #10: Non-numeric section_id in page_context does not crash with ValueError; looping tool calls synthesize a grounded fallback instead of failing with max lookup steps
    with patch(
        "cognitara.services.ai_agent_copilot._call_agent_llm_step",
        return_value={"provider": "test", "provider_label": "Test", "step": {"type": "tool_calls", "calls": [{"tool": "get_school_overview", "args": {}}]}},
    ):
        evts = list(
            run_agent_copilot_stream(
                conn=conn,
                actor=admin,
                message="Loop forever",
                history=[],
                page_context={"section_id": "Section A"},
                ai_ctx={},
            )
        )
        assert evts[-1]["event"] == "done"
        reply_lc = evts[-1]["payload"]["reply_markdown"].lower()
        assert "maximum tool lookup steps" not in reply_lc
        assert "approved student" in reply_lc or "exam" in reply_lc
        assert 2 <= len(evts[-1]["payload"].get("followups") or []) <= 3

    # Critical #1 & #2 in Offline JS: verify applyQuestionPatch sends updates/remove_ids/additions (NOT {ops:...}) and safeRelativeHref rejects javascript:
    root = Path(__file__).resolve().parents[1]
    js_src = (root / "static/js/cognitara-ai-copilot.js").read_text(encoding="utf-8")
    assert "updates:" in js_src and "remove_ids:" in js_src and "additions:" in js_src
    assert 'JSON.stringify({ ops:' not in js_src and "JSON.stringify({ ops:" not in js_src
    assert "CTPjax.visit" not in js_src
    node_href_probe = r"""
const fs = require('fs'), vm = require('vm');
const code = fs.readFileSync(process.argv[1], 'utf8');
const sb = {
  window: {},
  document: { readyState: 'loading', addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [], documentElement: { classList: { toggle: () => {} } } },
  sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  location: { pathname: '/admin', href: 'http://localhost/admin' },
  console, setTimeout, clearTimeout,
};
sb.window = sb;
vm.runInNewContext(code, sb);
if (typeof sb.CTCopilot.safeRelativeHref !== 'function') throw new Error('safeRelativeHref missing');
if (sb.CTCopilot.safeRelativeHref('javascript:alert(1)') !== null) throw new Error('JS href allowed');
if (sb.CTCopilot.safeRelativeHref('//evil.com') !== null) throw new Error('Proto-relative href allowed');
if (sb.CTCopilot.safeRelativeHref('/\\evil.com') !== null) throw new Error('Backslash href allowed');
if (sb.CTCopilot.safeRelativeHref('/admin/results') !== '/admin/results') throw new Error('Valid href rejected');
console.log('HREF_OK');
"""
    chk = subprocess.run(["node", "-e", node_href_probe, str(root / "static/js/cognitara-ai-copilot.js")], capture_output=True, text=True)
    assert chk.returncode == 0 and "HREF_OK" in chk.stdout, f"JS href probe failed: {chk.stderr} {chk.stdout}"
    conn.close()


