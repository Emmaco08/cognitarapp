"""TDD tests for CogniTara Copilot v2.16.0 Task 3: Section/Bulk/Admin/CE Actions, Multi-Section Insert, Pre-Staging Gate & Post-Confirm Follow-Ups."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest


def _make_actions_db(tmp_path: Path):
    db_file = tmp_path / "actions_v216.db"
    conn = sqlite3.connect(str(db_file))
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE admins (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT, role TEXT DEFAULT 'admin');
        CREATE TABLE teachers (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT, assigned_classes TEXT DEFAULT 'Grade 11', subjects TEXT DEFAULT 'Chemistry', is_form_teacher INTEGER DEFAULT 0, form_class TEXT DEFAULT '');
        CREATE TABLE students (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT, class TEXT, approved INTEGER DEFAULT 1);
        CREATE TABLE classes (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE);
        CREATE TABLE exams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, class TEXT, duration INTEGER DEFAULT 30, active INTEGER DEFAULT 1, deactivated INTEGER DEFAULT 0, results_released INTEGER DEFAULT 0, teacher_id INTEGER, subject_tag TEXT DEFAULT '', passing_score INTEGER DEFAULT 50, randomize_questions INTEGER DEFAULT 0, calculator_type TEXT DEFAULT 'none', total_questions_to_show INTEGER DEFAULT 0);
        CREATE TABLE exam_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_name TEXT, section_order INTEGER DEFAULT 1, questions_to_show INTEGER DEFAULT 0, randomize INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
        CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_id INTEGER, question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT, answer TEXT, explanation TEXT DEFAULT '', mandatory INTEGER DEFAULT 0, image_data TEXT DEFAULT '');
        CREATE TABLE scores (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, exam_id INTEGER, score INTEGER DEFAULT 0, total INTEGER DEFAULT 0, percentage REAL DEFAULT 0, submitted INTEGER DEFAULT 1, status TEXT DEFAULT 'completed', is_paused INTEGER DEFAULT 0, resume_requested INTEGER DEFAULT 0, warnings_count INTEGER DEFAULT 0);
        CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, role TEXT, action TEXT, details TEXT DEFAULT '', timestamp TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE ce_exams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, description TEXT DEFAULT '', target_class TEXT DEFAULT 'JSS 1', duration INTEGER DEFAULT 60, passing_score INTEGER DEFAULT 50, total_questions_to_show INTEGER DEFAULT 0, active INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE ce_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_name TEXT, section_order INTEGER DEFAULT 1, questions_to_show INTEGER DEFAULT 0, randomize INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
        CREATE TABLE ce_questions (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_id INTEGER, question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT, answer TEXT);
        CREATE TABLE ce_students (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, full_name TEXT, username TEXT);
        CREATE TABLE ce_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, exam_id INTEGER, score INTEGER DEFAULT 0, total INTEGER DEFAULT 0, percentage REAL DEFAULT 0, passed INTEGER DEFAULT 0, status TEXT DEFAULT 'completed', answers TEXT DEFAULT '{}');
        """
    )
    conn.execute("INSERT INTO classes (name) VALUES ('Grade 11'), ('Grade 10')")
    conn.execute("INSERT INTO admins (username, password, full_name) VALUES ('admin', 'x', 'School Admin')")
    conn.execute("INSERT INTO teachers (username, password, full_name, assigned_classes, subjects) VALUES ('makinde', 'x', 'Mrs Makinde', 'Grade 11', 'Chemistry')")
    conn.execute("INSERT INTO teachers (username, password, full_name, assigned_classes, subjects) VALUES ('bello', 'x', 'Mr Bello', 'Grade 10', 'Physics')")
    conn.execute("INSERT INTO students (username, password, full_name, class, approved) VALUES ('stu_att', 'x', 'Student With Attempt', 'Grade 11', 1)")
    conn.execute("INSERT INTO students (username, password, full_name, class, approved) VALUES ('stu_clean', 'x', 'Student Clean', 'Grade 11', 1)")
    conn.commit()
    t1 = int(conn.execute("SELECT id FROM teachers WHERE username='makinde'").fetchone()["id"])
    t2 = int(conn.execute("SELECT id FROM teachers WHERE username='bello'").fetchone()["id"])
    a1 = int(conn.execute("SELECT id FROM admins WHERE username='admin'").fetchone()["id"])
    s_att = int(conn.execute("SELECT id FROM students WHERE username='stu_att'").fetchone()["id"])
    s_clean = int(conn.execute("SELECT id FROM students WHERE username='stu_clean'").fetchone()["id"])

    conn.execute("INSERT INTO exams (name, class, duration, active, teacher_id, subject_tag) VALUES ('Cognitara', 'Grade 11', 45, 0, ?, 'Chemistry')", (t1,))
    eid = int(conn.execute("SELECT id FROM exams WHERE name='Cognitara'").fetchone()["id"])
    conn.execute("INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)", (eid,))
    conn.execute("INSERT INTO scores (student_id, exam_id, score, total, percentage, submitted, status) VALUES (?, ?, 8, 10, 80.0, 1, 'completed')", (s_att, eid))
    conn.commit()
    return conn, a1, t1, t2, s_att, s_clean, eid


def test_rename_update_delete_section_with_undo_and_rbac(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, execute_write_action

    conn, _, t1, t2, _, _, eid = _make_actions_db(tmp_path)
    teacher_actor = ActorContext(role="teacher", user_id=t1, username="makinde", display_name="Mrs Makinde")
    other_teacher = ActorContext(role="teacher", user_id=t2, username="bello", display_name="Mr Bello")

    res = execute_write_action(
        conn,
        teacher_actor,
        "rename_exam_section",
        {"exam_name": "Cognitara", "section_name": "Section A", "new_name": "Math Blitz"},
    )
    assert res["ok"] is True
    assert res["updated_section_name"] == "Math Blitz"

    # Cross-teacher must be rejected
    with pytest.raises(PermissionError):
        execute_write_action(
            conn,
            other_teacher,
            "rename_exam_section",
            {"exam_id": res["exam_id"], "section_id": res["updated_section_id"], "new_name": "Hacked"},
        )

    # Undo restores Section A
    undo_res = execute_write_action(
        conn,
        teacher_actor,
        "rename_exam_section",
        {},
        undo=True,
        undo_payload=res["undo_payload"],
    )
    assert undo_res["ok"] is True
    assert undo_res["updated_section_name"] == "Section A"

    # Update section config + Undo
    upd = execute_write_action(
        conn,
        teacher_actor,
        "update_exam_section",
        {"exam_id": eid, "section_name": "Section A", "questions_to_show": 10, "randomize": True},
    )
    assert upd["ok"] is True
    row = conn.execute("SELECT questions_to_show, randomize FROM exam_sections WHERE exam_id = ?", (eid,)).fetchone()
    assert int(row["questions_to_show"]) == 10 and int(row["randomize"]) == 1
    upd_u = execute_write_action(conn, teacher_actor, "update_exam_section", {}, undo=True, undo_payload=upd["undo_payload"])
    assert upd_u["ok"] is True

    # Delete sole section is blocked
    with pytest.raises(ValueError, match="only section"):
        execute_write_action(conn, teacher_actor, "delete_exam_section", {"exam_id": eid, "section_name": "Section A"})

    # Add a second empty section and delete it cleanly (on a 0-attempt exam)
    conn.execute("INSERT INTO exams (name, class, duration, active, teacher_id) VALUES ('Draft Exam', 'Grade 11', 30, 0, ?)", (t1,))
    deid = int(conn.execute("SELECT id FROM exams WHERE name='Draft Exam'").fetchone()["id"])
    conn.execute("INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)", (deid,))
    conn.execute("INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section B', 2, 1)", (deid,))
    conn.commit()
    del_res = execute_write_action(conn, teacher_actor, "delete_exam_section", {"exam_id": deid, "section_name": "Section B"})
    assert del_res["ok"] is True
    cnt_sec = conn.execute("SELECT COUNT(*) FROM exam_sections WHERE exam_id = ?", (deid,)).fetchone()[0]
    assert cnt_sec == 1
    conn.close()


def test_bulk_edit_snapshot_undo_and_cross_actor_rejection(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, execute_write_action

    conn, _, t1, t2, _, _, _ = _make_actions_db(tmp_path)
    teacher_actor = ActorContext(role="teacher", user_id=t1, username="makinde", display_name="Mrs Makinde")
    other_teacher = ActorContext(role="teacher", user_id=t2, username="bello", display_name="Mr Bello")

    conn.execute("INSERT INTO exams (name, class, duration, active, teacher_id) VALUES ('Large Exam', 'Grade 11', 60, 0, ?)", (t1,))
    leid = int(conn.execute("SELECT id FROM exams WHERE name='Large Exam'").fetchone()["id"])
    cur = conn.execute("INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)", (leid,))
    lsid = int(cur.lastrowid)
    for i in range(60):
        conn.execute(
            "INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, explanation) "
            "VALUES (?, ?, ?, 'Alpha', 'Beta', 'Gamma', 'Delta', 'Alpha', ?)",
            (leid, lsid, f"{i+1}. What is question number {i+1}?", f"Detailed explanation for question {i+1} " + ("x" * 90)),
        )
    conn.commit()

    res = execute_write_action(
        conn,
        teacher_actor,
        "bulk_edit_exam_questions",
        {"exam_name": "Large Exam", "operation": "remove_explanations"},
    )
    assert res["ok"] is True
    assert res["affected_count"] == 60
    assert res["undo_payload"].get("snapshot_id")

    rem_nonempty = conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ? AND explanation != ''", (leid,)).fetchone()[0]
    assert rem_nonempty == 0

    # Other actor replay must fail
    with pytest.raises(PermissionError):
        execute_write_action(
            conn,
            other_teacher,
            "bulk_edit_exam_questions",
            {},
            undo=True,
            undo_payload=res["undo_payload"],
        )

    # Original actor undo restores all 60 explanations
    u = execute_write_action(
        conn,
        teacher_actor,
        "bulk_edit_exam_questions",
        {},
        undo=True,
        undo_payload=res["undo_payload"],
    )
    assert u["ok"] is True
    assert u["restored_count"] == 60
    restored_nonempty = conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ? AND explanation != ''", (leid,)).fetchone()[0]
    assert restored_nonempty == 60

    # Strip numbering operation
    res_strip = execute_write_action(
        conn,
        teacher_actor,
        "bulk_edit_exam_questions",
        {"exam_id": leid, "operation": "strip_numbering"},
    )
    assert res_strip["ok"] is True and res_strip["affected_count"] == 60
    q1 = conn.execute("SELECT question FROM questions WHERE exam_id = ? ORDER BY id ASC LIMIT 1", (leid,)).fetchone()["question"]
    assert q1.startswith("What is question number")
    conn.close()


def test_multi_section_insert_undo_preserves_existing_and_nonempty_sections(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, execute_write_action

    conn, _, t1, _, _, _, eid = _make_actions_db(tmp_path)
    teacher_actor = ActorContext(role="teacher", user_id=t1, username="makinde", display_name="Mrs Makinde")

    qs = [
        {"question": "Q1", "option1": "1", "option2": "2", "option3": "3", "option4": "4", "answer": "A", "section": "Section A"},
        {"question": "Q2", "option1": "1", "option2": "2", "option3": "3", "option4": "4", "answer": "B", "section": "Section B"},
        {"question": "Q3", "option1": "1", "option2": "2", "option3": "3", "option4": "4", "answer": "C", "section": "Section C"},
    ]
    res = execute_write_action(conn, teacher_actor, "insert_questions_to_exam", {"exam_name": "Cognitara", "questions": qs})
    assert res["ok"] is True
    assert len(res["created_section_ids"]) == 2

    # Simulate teacher manually adding a question to Section C before hitting Undo
    sec_c_id = res["created_section_ids"][1]
    conn.execute(
        "INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer) VALUES (?, ?, 'Manual', 'a', 'b', 'c', 'd', 'a')",
        (res["exam_id"], sec_c_id),
    )
    conn.commit()

    u = execute_write_action(
        conn,
        teacher_actor,
        "insert_questions_to_exam",
        {},
        undo=True,
        undo_payload=res["undo_payload"],
    )
    assert u["ok"] is True
    remaining = {
        r["section_name"]
        for r in conn.execute("SELECT section_name FROM exam_sections WHERE exam_id = ?", (res["exam_id"],)).fetchall()
    }
    assert "Section A" in remaining
    assert "Section C" in remaining
    assert "Section B" not in remaining
    conn.close()


def test_pre_staging_gate_emits_input_card_for_empty_create_exam_and_post_followups(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, validate_staged_action_params
    from cognitara.services.copilot_tools_v2 import MissingActionFieldsError, build_post_confirm_followups

    conn, _, t1, _, _, _, _ = _make_actions_db(tmp_path)
    teacher_actor = ActorContext(role="teacher", user_id=t1, username="makinde", display_name="Mrs Makinde")

    with pytest.raises(MissingActionFieldsError) as exc_info:
        validate_staged_action_params(conn, teacher_actor, "create_exam", {})
    card = exc_info.value.input_card
    assert card is not None and card["action_type"] == "create_exam"
    assert [f["name"] for f in card["fields"][:2]] == ["name", "class_name"]

    fups = build_post_confirm_followups("create_exam", {"created_exam_name": "Cognitara Entrance Exam"})
    assert len(fups) == 2
    assert "Cognitara Entrance Exam" in fups[0]["prompt"]

    fups_no_exp = build_post_confirm_followups(
        "insert_questions_to_exam",
        {"exam_name": "Cognitara", "has_explanations": False},
    )
    assert any("Add explanations" in f["label"] for f in fups_no_exp)
    conn.close()


def test_admin_delete_guards_and_ce_admin_only(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, execute_write_action

    conn, a1, t1, t2, s_att, s_clean, eid = _make_actions_db(tmp_path)
    admin_actor = ActorContext(role="admin", user_id=a1, username="admin", display_name="School Admin")
    teacher_actor = ActorContext(role="teacher", user_id=t1, username="makinde", display_name="Mrs Makinde")

    # Student with attempts refused via Copilot
    with pytest.raises(ValueError, match="/admin/students"):
        execute_write_action(conn, admin_actor, "delete_student", {"student_id": s_att})

    # Clean student with 0 attempts can be deleted by Admin
    del_s = execute_write_action(conn, admin_actor, "delete_student", {"student_id": s_clean})
    assert del_s["ok"] is True

    # Delete teacher unlinks owned exams to teacher_id = NULL when no reassign target provided
    del_t = execute_write_action(conn, admin_actor, "delete_teacher", {"teacher_id": t1})
    assert del_t["ok"] is True
    owner_after = conn.execute("SELECT teacher_id FROM exams WHERE id = ?", (eid,)).fetchone()["teacher_id"]
    assert owner_after is None

    # Teacher cannot run CE actions
    with pytest.raises(PermissionError):
        execute_write_action(conn, teacher_actor, "create_ce_exam", {"name": "CE 2026", "target_class": "JSS 1"})

    # Admin can create, toggle, and rename CE section with Undo
    ce = execute_write_action(conn, admin_actor, "create_ce_exam", {"name": "CE 2026", "target_class": "JSS 1"})
    assert ce["ok"] is True and ce["created_ce_exam_id"] > 0

    ce_tog = execute_write_action(conn, admin_actor, "toggle_ce_exam_active", {"ce_exam_id": ce["created_ce_exam_id"], "active": False})
    assert ce_tog["ok"] is True
    ce_ren = execute_write_action(
        conn,
        admin_actor,
        "rename_ce_section",
        {"ce_exam_id": ce["created_ce_exam_id"], "section_name": "Section A", "new_name": "Verbal Reasoning"},
    )
    assert ce_ren["ok"] is True and ce_ren["updated_section_name"] == "Verbal Reasoning"
    ce_ren_u = execute_write_action(conn, admin_actor, "rename_ce_section", {}, undo=True, undo_payload=ce_ren["undo_payload"])
    assert ce_ren_u["ok"] is True and ce_ren_u["updated_section_name"] == "Section A"
    conn.close()
