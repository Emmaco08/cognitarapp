"""
CogniTara Copilot v2.17.0 - Task 4 TDD Suite:
Comprehension Passages (`create_question_group`, `insert_questions_to_exam` `passage_group`, `with_passage`),
Cross-Exam Question Bank (`search_question_bank`), `move_questions_between_sections`,
`delete_exam_questions` (attempts > 0 block + 30-min Undo), `analyze_syllabus_coverage`,
and Admin-only `get_grading_scales` + `update_grading_scale` (contiguous 0..100, future-only, HMAC Undo).
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import pytest

from cognitara.services.copilot_history import ensure_copilot_history_tables
from cognitara.services.copilot_edtech import build_visual_blocks_from_observations
from cognitara.services.copilot_tools import (
    ActorContext,
    run_read_tool,
    execute_write_action,
    validate_staged_action_params,
)


def _seed_task4_db(tmp_path: Path) -> sqlite3.Connection:
    db_path = tmp_path / "task4.db"
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE school_settings (
            id INTEGER PRIMARY KEY,
            school_name TEXT DEFAULT 'Demo Academy',
            current_term TEXT DEFAULT 'First Term',
            academic_session TEXT DEFAULT '2026/2027',
            allow_teacher_release INTEGER DEFAULT 1,
            allow_student_review INTEGER DEFAULT 1,
            default_result_visibility TEXT DEFAULT 'immediate',
            max_warnings INTEGER DEFAULT 5,
            anti_cheating_profile TEXT DEFAULT 'standard',
            active_grading_scheme_id INTEGER DEFAULT 1
        );
        INSERT INTO school_settings (id, active_grading_scheme_id) VALUES (1, 1);

        CREATE TABLE grading_schemes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            scheme_type TEXT NOT NULL DEFAULT 'school',
            is_default INTEGER NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE grading_scheme_rules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            scheme_id INTEGER NOT NULL,
            grade_label TEXT NOT NULL,
            min_percentage REAL NOT NULL,
            max_percentage REAL NOT NULL,
            grade_point REAL DEFAULT 0.0,
            remark TEXT NOT NULL,
            badge_color TEXT DEFAULT '#10b981',
            display_order INTEGER NOT NULL DEFAULT 0
        );
        INSERT INTO grading_schemes (id, name, description, scheme_type, is_default)
        VALUES (1, 'WAEC 9-Point Scale', 'WAEC default', 'school', 1);
        INSERT INTO grading_scheme_rules (scheme_id, grade_label, min_percentage, max_percentage, grade_point, remark, display_order) VALUES
            (1, 'A1', 75.0, 100.0, 4.0, 'Excellent', 1),
            (1, 'B2', 70.0, 75.0, 3.5, 'Very Good', 2),
            (1, 'B3', 65.0, 70.0, 3.0, 'Good', 3),
            (1, 'C4', 60.0, 65.0, 2.5, 'Credit', 4),
            (1, 'C5', 55.0, 60.0, 2.0, 'Credit', 5),
            (1, 'C6', 50.0, 55.0, 1.5, 'Credit', 6),
            (1, 'D7', 45.0, 50.0, 1.0, 'Pass', 7),
            (1, 'E8', 40.0, 45.0, 0.5, 'Pass', 8),
            (1, 'F9', 0.0, 40.0, 0.0, 'Fail', 9);

        CREATE TABLE classes (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, display_order INTEGER DEFAULT 0);
        INSERT INTO classes (name, display_order) VALUES ('SS 2', 1), ('SS 3', 2);

        CREATE TABLE teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT, full_name TEXT, password TEXT,
            class TEXT, teaching_classes TEXT, class_teacher_of TEXT
        );
        INSERT INTO teachers (id, username, full_name, password, class, teaching_classes, class_teacher_of) VALUES
            (1, 'makinde', 'Mrs Makinde', 'x', 'SS 2', 'SS 2, SS 3', 'SS 2'),
            (2, 'okafor', 'Mr Okafor', 'x', 'SS 3', 'SS 3', 'SS 3');

        CREATE TABLE students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT, full_name TEXT, password TEXT,
            class TEXT, specialisation TEXT DEFAULT 'General', status TEXT DEFAULT 'approved'
        );
        INSERT INTO students (id, username, full_name, password, class) VALUES
            (1, 'ada', 'Ada Okafor', 'x', 'SS 2'),
            (2, 'chidi', 'Chidi Eze', 'x', 'SS 2');

        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT, class TEXT, duration INTEGER DEFAULT 45,
            active INTEGER DEFAULT 0, deactivated INTEGER DEFAULT 0,
            results_released INTEGER DEFAULT 0,
            teacher_id INTEGER, subject_tag TEXT DEFAULT 'Chemistry',
            specialisation TEXT DEFAULT 'General',
            specialisation_tag TEXT DEFAULT 'General',
            calculator_type TEXT DEFAULT 'none', max_warnings INTEGER DEFAULT 5,
            instructions TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO exams (id, name, class, teacher_id, subject_tag) VALUES
            (10, 'Chemistry Unattempted', 'SS 2', 1, 'Chemistry'),
            (11, 'Chemistry Attempted', 'SS 2', 1, 'Chemistry'),
            (12, 'Okafor Biology', 'SS 3', 2, 'Biology');

        CREATE TABLE exam_sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER, section_name TEXT, active INTEGER DEFAULT 1,
            questions_to_show INTEGER DEFAULT 0, randomize INTEGER DEFAULT 0,
            section_order INTEGER DEFAULT 1, display_order INTEGER DEFAULT 1
        );
        INSERT INTO exam_sections (id, exam_id, section_name, section_order, display_order) VALUES
            (101, 10, 'Section A', 1, 1),
            (102, 10, 'Section B', 2, 2),
            (111, 11, 'Section A', 1, 1),
            (121, 12, 'Section A', 1, 1);

        CREATE TABLE exam_question_groups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER NOT NULL,
            section_id INTEGER NOT NULL,
            group_name TEXT NOT NULL,
            group_type TEXT DEFAULT 'normal',
            group_content TEXT,
            group_image TEXT DEFAULT '',
            instruction_text TEXT DEFAULT '',
            display_order INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER, section_id INTEGER, group_id INTEGER DEFAULT NULL,
            question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT,
            answer TEXT, explanation TEXT DEFAULT '', mandatory INTEGER DEFAULT 0,
            image TEXT DEFAULT '', display_order INTEGER DEFAULT 0
        );
        INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer, display_order) VALUES
            (1, 10, 101, 'Calculate the molar mass of H2SO4 in stoichiometry.', '98 g/mol', '49 g/mol', '64 g/mol', '32 g/mol', '98 g/mol', 1),
            (2, 10, 101, 'What is the pH of a neutral solution of acids and bases at 25C?', '1', '7', '10', '14', '7', 2),
            (3, 10, 101, 'Which gas is evolved at the cathode during electrolysis of brine?', 'Oxygen', 'Hydrogen', 'Chlorine', 'Nitrogen', 'Hydrogen', 3),
            (4, 11, 111, 'Define oxidation in redox electrochemistry.', 'Gain of electrons', 'Loss of electrons', 'Gain of protons', 'Loss of neutrons', 'Loss of electrons', 1),
            (5, 12, 121, 'Which organelle performs cellular respiration in biology?', 'Ribosome', 'Mitochondria', 'Golgi body', 'Vacuole', 'Mitochondria', 1);

        CREATE TABLE scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, exam_id INTEGER, score INTEGER, total INTEGER,
            percentage REAL, grade_label TEXT DEFAULT 'A1', grade_remark TEXT DEFAULT 'Excellent',
            submitted INTEGER DEFAULT 1, status TEXT DEFAULT 'completed',
            current_progress TEXT DEFAULT '{}'
        );
        INSERT INTO scores (id, student_id, exam_id, score, total, percentage, grade_label, grade_remark, submitted, status, current_progress)
        VALUES (1, 1, 11, 0, 1, 0.0, 'F9', 'Fail', 1, 'completed', '{"answers":{"q4":"Gain of electrons"}}'),
               (2, 2, 11, 0, 1, 0.0, 'F9', 'Fail', 1, 'completed', '{"answers":{"q4":"Gain of electrons"}}');

        CREATE TABLE exam_question_responses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            attempt_id INTEGER, question_id INTEGER, user_answer TEXT, is_correct INTEGER DEFAULT 0, time_spent INTEGER DEFAULT 10
        );
        INSERT INTO exam_question_responses (attempt_id, question_id, user_answer, is_correct) VALUES
            (1, 4, 'Gain of electrons', 0),
            (2, 4, 'Gain of electrons', 0);

        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_type TEXT, username TEXT, action TEXT, details TEXT, timestamp TEXT
        );
        """
    )
    ensure_copilot_history_tables(conn)
    conn.commit()
    return conn


def test_create_question_group_normalizes_group_type_and_links_questions_with_undo(tmp_path):
    conn = _seed_task4_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # 1. 'passage' and 'case_study' MUST normalize to 'comprehension'; 'instruction' -> 'normal'
    res = execute_write_action(
        conn,
        teacher,
        "create_question_group",
        {
            "exam_id": 10,
            "section_id": 101,
            "group_name": "Acid Rain Passage",
            "group_type": "passage",
            "group_content": "Sulfur dioxide reacts with atmospheric water vapor to form acid rain.",
            "instruction_text": "Read the passage carefully and answer questions 1-2.",
            "question_ids": [1, 2],
        },
    )
    assert res["ok"] is True
    gid = res["created_group_id"]
    row = conn.execute("SELECT * FROM exam_question_groups WHERE id = ?", (gid,)).fetchone()
    assert row is not None
    assert row["group_type"] == "comprehension"
    assert row["group_name"] == "Acid Rain Passage"
    assert conn.execute("SELECT group_id FROM questions WHERE id = 1").fetchone()["group_id"] == gid
    assert conn.execute("SELECT group_id FROM questions WHERE id = 2").fetchone()["group_id"] == gid

    # Undo removes group AND unlinks questions
    undone = execute_write_action(conn, teacher, "create_question_group", {}, undo=True, undo_payload=res["undo_payload"])
    assert undone["ok"] is True
    assert conn.execute("SELECT COUNT(*) FROM exam_question_groups WHERE id = ?", (gid,)).fetchone()[0] == 0
    assert conn.execute("SELECT group_id FROM questions WHERE id = 1").fetchone()["group_id"] is None

    # Check 'instruction' -> 'normal'
    res2 = execute_write_action(
        conn,
        teacher,
        "create_question_group",
        {
            "exam_id": 10,
            "section_id": 101,
            "group_name": "General Instructions",
            "group_type": "instruction",
            "group_content": "Answer all questions.",
        },
    )
    assert conn.execute("SELECT group_type FROM exam_question_groups WHERE id = ?", (res2["created_group_id"],)).fetchone()["group_type"] == "normal"

    # 2. insert_questions_to_exam with passage_group creates group + linked questions atomically and Undoes BOTH
    ins = execute_write_action(
        conn,
        teacher,
        "insert_questions_to_exam",
        {
            "exam_id": 10,
            "section_id": 101,
            "passage_group": {
                "group_name": "Haber Process Case Study",
                "group_type": "case_study",
                "group_content": "Nitrogen and hydrogen combine over an iron catalyst at 450C and 200 atm.",
                "instruction_text": "Use the case study to answer.",
            },
            "questions": [
                {
                    "question": "Which catalyst is used in the Haber process?",
                    "option1": "Iron",
                    "option2": "Platinum",
                    "option3": "Vanadium(V) oxide",
                    "option4": "Copper",
                    "answer": "A",
                }
            ],
        },
    )
    assert ins["ok"] is True
    assert ins.get("created_group_id")
    pgid = ins["created_group_id"]
    pg = conn.execute("SELECT group_type FROM exam_question_groups WHERE id = ?", (pgid,)).fetchone()
    assert pg["group_type"] == "comprehension"
    q_linked = conn.execute("SELECT COUNT(*) FROM questions WHERE group_id = ?", (pgid,)).fetchone()[0]
    assert q_linked == 1

    # Undo removes both inserted questions and the newly created passage group
    ins_undo = execute_write_action(conn, teacher, "insert_questions_to_exam", {}, undo=True, undo_payload=ins["undo_payload"])
    assert ins_undo["ok"] is True
    assert conn.execute("SELECT COUNT(*) FROM exam_question_groups WHERE id = ?", (pgid,)).fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM questions WHERE group_id = ?", (pgid,)).fetchone()[0] == 0
    conn.close()


def test_search_question_bank_enforces_teacher_scope_and_difficulty_band(tmp_path):
    conn = _seed_task4_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # Search for teacher 1 must NEVER leak teacher 2's Biology question (id=5)
    res_all = run_read_tool(conn, teacher, "search_question_bank", {"query": "", "limit": 20})
    ids = [q["question_id"] for q in res_all["questions"]]
    assert 5 not in ids
    assert 1 in ids and 4 in ids

    # Historical accuracy & difficulty_band: Q4 had 0/2 = 0% -> 'hard'
    res_hard = run_read_tool(conn, teacher, "search_question_bank", {"query": "redox", "difficulty_band": "hard"})
    assert len(res_hard["questions"]) == 1
    q4 = res_hard["questions"][0]
    assert q4["question_id"] == 4
    assert q4["attempts_count"] == 2
    assert q4["accuracy_pct"] == 0.0
    assert q4["difficulty_band"] == "hard"
    conn.close()


def test_move_questions_between_sections_roundtrip_undo(tmp_path):
    conn = _seed_task4_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    res = execute_write_action(
        conn,
        teacher,
        "move_questions_between_sections",
        {
            "exam_id": 10,
            "question_ids": [1, 2],
            "target_section_name": "Section B",
        },
    )
    assert res["ok"] is True
    assert res["moved_count"] == 2
    assert conn.execute("SELECT section_id FROM questions WHERE id = 1").fetchone()["section_id"] == 102
    assert conn.execute("SELECT section_id FROM questions WHERE id = 2").fetchone()["section_id"] == 102

    undone = execute_write_action(conn, teacher, "move_questions_between_sections", {}, undo=True, undo_payload=res["undo_payload"])
    assert undone["ok"] is True
    assert conn.execute("SELECT section_id FROM questions WHERE id = 1").fetchone()["section_id"] == 101
    assert conn.execute("SELECT section_id FROM questions WHERE id = 2").fetchone()["section_id"] == 101
    conn.close()


def test_delete_exam_questions_blocks_exam_with_completed_or_live_attempts_and_allows_unattempted_with_undo(tmp_path):
    conn = _seed_task4_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # Exam 11 has completed attempts -> MUST block deletion both at validation and execution!
    with pytest.raises(ValueError, match="attempt"):
        validate_staged_action_params(conn, teacher, "delete_exam_questions", {"exam_id": 11, "question_ids": [4]})
    with pytest.raises(ValueError, match="attempt"):
        execute_write_action(conn, teacher, "delete_exam_questions", {"exam_id": 11, "question_ids": [4]})
    assert conn.execute("SELECT COUNT(*) FROM questions WHERE id = 4").fetchone()[0] == 1

    # Also test live in-progress attempt (submitted = 0) blocks deletion on Exam 10
    conn.execute(
        "INSERT INTO scores (student_id, exam_id, score, total, percentage, submitted, status) VALUES (1, 10, 0, 3, 0, 0, 'in_progress')"
    )
    conn.commit()
    with pytest.raises(ValueError, match="attempt"):
        execute_write_action(conn, teacher, "delete_exam_questions", {"exam_id": 10, "question_ids": [3]})
    conn.execute("DELETE FROM scores WHERE exam_id = 10")
    conn.commit()

    # Now Exam 10 has 0 attempts -> deletion succeeds AND 30-min snapshot Undo restores row verbatim!
    res = execute_write_action(conn, teacher, "delete_exam_questions", {"exam_id": 10, "question_ids": [2, 3]})
    assert res["ok"] is True
    assert res["deleted_count"] == 2
    assert conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = 10").fetchone()[0] == 1

    undone = execute_write_action(conn, teacher, "delete_exam_questions", {}, undo=True, undo_payload=res["undo_payload"])
    assert undone["ok"] is True
    assert undone["restored_count"] == 2
    assert conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = 10").fetchone()[0] == 3
    q2 = conn.execute("SELECT question, answer FROM questions WHERE exam_id = 10 AND question LIKE '%pH%'").fetchone()
    assert q2 is not None and q2["answer"] == "7"
    conn.close()


def test_analyze_syllabus_coverage_builds_bar_chart_matrix(tmp_path):
    conn = _seed_task4_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    res = run_read_tool(
        conn,
        teacher,
        "analyze_syllabus_coverage",
        {
            "exam_id": 10,
            "topics": ["Stoichiometry", "Acids and Bases", "Electrolysis", "Organic Chemistry", "Nuclear Physics"],
        },
    )
    assert res["ok"] is True
    assert res["total_questions"] == 3
    covered = {t["topic"] for t in res["topics"] if t["count"] > 0}
    uncovered = {t["topic"] for t in res["topics"] if t["count"] == 0}
    assert "Stoichiometry" in covered
    assert "Acids and Bases" in covered
    assert "Electrolysis" in covered
    assert "Organic Chemistry" in uncovered
    assert "Nuclear Physics" in uncovered

    visuals = build_visual_blocks_from_observations([{"tool": "analyze_syllabus_coverage", "result": res}])
    assert any(b.get("type") == "bar_chart" for b in visuals)
    conn.close()


def test_update_grading_scale_admin_only_contiguous_validation_future_only_and_undo(tmp_path):
    conn = _seed_task4_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")

    # 1. Teacher is blocked on BOTH read and write (Admin-only)
    with pytest.raises(PermissionError):
        run_read_tool(conn, teacher, "get_grading_scales", {})
    with pytest.raises(PermissionError):
        execute_write_action(conn, teacher, "update_grading_scale", {"preset": "standard_af"})

    # 2. Admin can read current WAEC scale
    scales = run_read_tool(conn, admin, "get_grading_scales", {})
    assert scales["ok"] is True
    assert scales["active_scheme"]["name"] == "WAEC 9-Point Scale"
    assert len(scales["active_rules"]) == 9

    # 3. Contiguous validation rejects gaps (0..50, 60..100) and overlaps
    with pytest.raises(ValueError, match="(?i)gap"):
        execute_write_action(
            conn,
            admin,
            "update_grading_scale",
            {
                "scheme_name": "Broken Gap Scale",
                "rules": [
                    {"grade_label": "F", "min_percentage": 0, "max_percentage": 50, "remark": "Fail"},
                    {"grade_label": "A", "min_percentage": 60, "max_percentage": 100, "remark": "Pass"},
                ],
            },
        )

    # 4. Switching to standard_af succeeds, does NOT touch completed scores, and Undo restores WAEC!
    before_scores = conn.execute("SELECT id, grade_label FROM scores ORDER BY id").fetchall()
    res = execute_write_action(conn, admin, "update_grading_scale", {"preset": "standard_af"})
    assert res["ok"] is True
    after_scales = run_read_tool(conn, admin, "get_grading_scales", {})
    assert "A-F" in after_scales["active_scheme"]["name"] or "Standard" in after_scales["active_scheme"]["name"]
    assert any(r["grade_label"] == "A" for r in after_scales["active_rules"])
    # Existing completed scores untouched (future-only policy!)
    after_scores = conn.execute("SELECT id, grade_label FROM scores ORDER BY id").fetchall()
    assert [dict(r) for r in before_scores] == [dict(r) for r in after_scores]

    # Undo restores WAEC 9-Point Scale cleanly
    undone = execute_write_action(conn, admin, "update_grading_scale", {}, undo=True, undo_payload=res["undo_payload"])
    assert undone["ok"] is True
    restored = run_read_tool(conn, admin, "get_grading_scales", {})
    assert restored["active_scheme"]["name"] == "WAEC 9-Point Scale"
    assert len(restored["active_rules"]) == 9
    conn.close()
