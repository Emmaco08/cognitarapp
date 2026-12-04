"""
CogniTara Copilot v2.17.0 - Task 2 TDD Suite:
  - Form Teacher Student Progression (promote_students scoped to class_teacher_of + auto next-class + Undo)
  - Student Exam Script Inspection (get_student_exam_script)
  - Exam Integrity Forensics (/forensics: collusion pairs, rapid guessing, speed anomaly, score spike, RBAC, cohort < 3)
  - Parallel Anti-Cheat Forms (/forms: isomorphic Form B with default_target='__new__', explanations off by default)
  - Class Remediation & Printable Reteach Sheet (/remediate: mastery tiers + misconceptions + printable_card)
  - Admin-only Principal Executive Digest (/principal: blocks Teacher with PermissionError)
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any, Dict, List

import pytest

from cognitara.services.copilot_tools import (
    ActorContext,
    execute_write_action,
    run_read_tool,
    validate_staged_action_params as validate_staged_action,
)
from cognitara.services import ai_agent_copilot as agent


def _seed_task2_db(tmp_path: Path) -> sqlite3.Connection:
    db_path = tmp_path / "task2_test.db"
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
            anti_cheating_profile TEXT DEFAULT 'standard'
        );
        INSERT INTO school_settings (id) VALUES (1);

        CREATE TABLE classes (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, display_order INTEGER DEFAULT 0);
        INSERT INTO classes (name, display_order) VALUES ('Grade 9', 1), ('Grade 11', 2), ('Grade 12', 3);

        CREATE TABLE teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT, full_name TEXT, password TEXT,
            class TEXT, teaching_classes TEXT, class_teacher_of TEXT,
            specialisation TEXT, specialisations_json TEXT
        );
        INSERT INTO teachers (id, username, full_name, password, class, teaching_classes, class_teacher_of)
        VALUES
            (1, 'makinde', 'Mrs Makinde', 'x', 'Grade 11', 'Grade 11, Grade 9', 'Grade 11'),
            (2, 'okeke', 'Mr Okeke', 'x', 'Grade 12', 'Grade 12', 'Grade 12');

        CREATE TABLE students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT, full_name TEXT, password TEXT,
            class TEXT, specialisation TEXT DEFAULT 'General', status TEXT DEFAULT 'approved'
        );
        INSERT INTO students (id, username, full_name, password, class, status) VALUES
            (101, 'habeebah', 'Agbaje Bolanle Habeebah', 'x', 'Grade 11', 'approved'),
            (102, 'collude_a', 'Alice Collude', 'x', 'Grade 11', 'approved'),
            (103, 'collude_b', 'Bob Collude', 'x', 'Grade 11', 'approved'),
            (104, 'guesser', 'Charlie Guesser', 'x', 'Grade 11', 'approved'),
            (105, 'speedster', 'Diana Speed', 'x', 'Grade 11', 'approved'),
            (106, 'normal1', 'Ethan Normal', 'x', 'Grade 11', 'approved'),
            (107, 'other_cls', 'Grace Nine', 'x', 'Grade 9', 'approved');

        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT, class TEXT, duration INTEGER DEFAULT 45,
            active INTEGER DEFAULT 1, deactivated INTEGER DEFAULT 0,
            results_released INTEGER DEFAULT 1,
            teacher_id INTEGER, subject_tag TEXT DEFAULT 'Mathematics',
            specialisation TEXT DEFAULT 'General',
            calculator_type TEXT DEFAULT 'none', max_warnings INTEGER DEFAULT 5
        );
        INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag) VALUES
            (10, 'Further Mathematics', 'Grade 11', 45, 1, 1, 'Mathematics'),
            (11, 'Prior Math 1', 'Grade 11', 30, 1, 1, 'Mathematics'),
            (12, 'Prior Math 2', 'Grade 11', 30, 1, 1, 'Mathematics'),
            (20, 'Small Quiz', 'Grade 11', 20, 1, 1, 'Mathematics'),
            (30, 'Okeke Physics', 'Grade 12', 45, 1, 2, 'Physics');

        CREATE TABLE exam_sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER, section_name TEXT, active INTEGER DEFAULT 1,
            questions_to_show INTEGER DEFAULT 0, randomize INTEGER DEFAULT 0,
            section_order INTEGER DEFAULT 1, display_order INTEGER DEFAULT 1
        );
        INSERT INTO exam_sections (id, exam_id, section_name) VALUES
            (100, 10, 'Section A'),
            (200, 20, 'Section A'),
            (300, 30, 'Section A');

        CREATE TABLE questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER, section_id INTEGER,
            question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT,
            answer TEXT, explanation TEXT DEFAULT '', mandatory INTEGER DEFAULT 0,
            image TEXT DEFAULT '', display_order INTEGER DEFAULT 0
        );
        INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer) VALUES
            (1, 10, 100, 'What is the derivative of x^2?', 'x', '2x', 'x^2', '2', 'B'),
            (2, 10, 100, 'Integral of 2x dx?', 'x^2 + C', '2x^2 + C', 'x + C', '2 + C', 'A'),
            (3, 10, 100, 'Solve log10(100)?', '1', '2', '10', '100', 'B'),
            (4, 10, 100, 'Value of sin(90 deg)?', '0', '0.5', '1', '-1', 'C'),
            (5, 10, 100, 'Determinant of [[2,0],[0,3]]?', '5', '6', '1', '0', 'B');

        CREATE TABLE scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, exam_id INTEGER, score INTEGER, total INTEGER,
            percentage REAL, submitted INTEGER DEFAULT 1, warnings_count INTEGER DEFAULT 0,
            time_taken INTEGER DEFAULT 1200, submitted_at TEXT DEFAULT '2026-12-04 10:00:00'
        );

        -- Prior exams for Diana Speed (avg 45%) so 100% triggers >= +30 score spike
        INSERT INTO scores (id, student_id, exam_id, score, total, percentage, submitted, warnings_count) VALUES
            (501, 105, 11, 4, 10, 40.0, 1, 0),
            (502, 105, 12, 5, 10, 50.0, 1, 0);

        -- Further Mathematics (exam 10): 6 submitted attempts
        INSERT INTO scores (id, student_id, exam_id, score, total, percentage, submitted, warnings_count) VALUES
            (601, 101, 10, 3, 5, 60.0, 1, 0),
            (602, 102, 10, 1, 5, 20.0, 1, 1),
            (603, 103, 10, 1, 5, 20.0, 1, 1),
            (604, 104, 10, 1, 5, 20.0, 1, 0),
            (605, 105, 10, 5, 5, 100.0, 1, 4),
            (606, 106, 10, 4, 5, 80.0, 1, 0);

        -- Small Quiz (exam 20): only 2 attempts (cohort < 3)
        INSERT INTO scores (id, student_id, exam_id, score, total, percentage, submitted, warnings_count) VALUES
            (701, 101, 20, 4, 5, 80.0, 1, 0),
            (702, 106, 20, 3, 5, 60.0, 1, 0);

        CREATE TABLE exam_question_responses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            attempt_id INTEGER, question_id INTEGER, student_id INTEGER, exam_id INTEGER,
            section_id INTEGER, user_answer TEXT, is_correct INTEGER, time_spent INTEGER DEFAULT 25,
            answered_at TEXT DEFAULT '2026-12-04 09:50:00'
        );

        -- Alice (102) & Bob (103) share 4 identical WRONG answers on Q1..Q4 (100% wrong overlap!)
        INSERT INTO exam_question_responses (attempt_id, question_id, student_id, exam_id, section_id, user_answer, is_correct, time_spent) VALUES
            (602, 1, 102, 10, 100, 'A', 0, 20),
            (602, 2, 102, 10, 100, 'B', 0, 20),
            (602, 3, 102, 10, 100, 'C', 0, 20),
            (602, 4, 102, 10, 100, 'A', 0, 20),
            (602, 5, 102, 10, 100, 'B', 1, 20),

            (603, 1, 103, 10, 100, 'A', 0, 22),
            (603, 2, 103, 10, 100, 'B', 0, 22),
            (603, 3, 103, 10, 100, 'C', 0, 22),
            (603, 4, 103, 10, 100, 'A', 0, 22),
            (603, 5, 103, 10, 100, 'B', 1, 22),

            -- Charlie (104): rapid guesser (1-2s on 5/5 items, 20% score)
            (604, 1, 104, 10, 100, 'D', 0, 1),
            (604, 2, 104, 10, 100, 'C', 0, 2),
            (604, 3, 104, 10, 100, 'D', 0, 1),
            (604, 4, 104, 10, 100, 'D', 0, 2),
            (604, 5, 104, 10, 100, 'B', 1, 2),

            -- Diana (105): speed anomaly (2s/item, 100% score, 4 warnings, +55% spike over prior 45%)
            (605, 1, 105, 10, 100, 'B', 1, 2),
            (605, 2, 105, 10, 100, 'A', 1, 2),
            (605, 3, 105, 10, 100, 'B', 1, 2),
            (605, 4, 105, 10, 100, 'C', 1, 2),
            (605, 5, 105, 10, 100, 'B', 1, 2),

            -- Habeebah (101): borderline 60%, missed Q1 and Q2
            (601, 1, 101, 10, 100, 'A', 0, 30),
            (601, 2, 101, 10, 100, 'B', 0, 30),
            (601, 3, 101, 10, 100, 'B', 1, 30),
            (601, 4, 101, 10, 100, 'C', 1, 30),
            (601, 5, 101, 10, 100, 'B', 1, 30),

            -- Ethan (106): extension 80%, missed Q1
            (606, 1, 106, 10, 100, 'A', 0, 35),
            (606, 2, 106, 10, 100, 'A', 1, 35),
            (606, 3, 106, 10, 100, 'B', 1, 35),
            (606, 4, 106, 10, 100, 'C', 1, 35),
            (606, 5, 106, 10, 100, 'B', 1, 35);

        CREATE TABLE student_promotions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, from_class TEXT, to_class TEXT,
            from_session TEXT, to_session TEXT, promoted_by TEXT,
            role TEXT, promotion_type TEXT, specialisation TEXT, timestamp TEXT
        );
        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_type TEXT, username TEXT, action TEXT, details TEXT, timestamp TEXT
        );
        CREATE TABLE warning_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, exam_id INTEGER, reason TEXT, timestamp TEXT
        );
        """
    )
    conn.commit()
    return conn


def test_form_teacher_can_promote_student_in_own_form_class_and_blocks_other_class(tmp_path):
    conn = _seed_task2_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # 1. Mrs Makinde (form class Grade 11) promotes Agbaje Bolanle Habeebah by name with automatic next class (Grade 12)
    validated, details = validate_staged_action(
        conn, teacher, "promote_students", {"student_name": "Agbaje Bolanle Habeebah"}
    )
    assert validated["from_class"] == "Grade 11"
    assert validated["to_class"] == "Grade 12"
    assert validated["student_ids"] == [101]

    res = execute_write_action(conn, teacher, "promote_students", validated)
    assert res["ok"] is True
    assert res["promoted_count"] == 1
    row = conn.execute("SELECT class FROM students WHERE id = 101").fetchone()
    assert row["class"] == "Grade 12"

    # Undo restores Habeebah back to Grade 11
    undone = execute_write_action(conn, teacher, "promote_students", {}, undo=True, undo_payload=res["undo_payload"])
    assert undone["ok"] is True
    row_after = conn.execute("SELECT class FROM students WHERE id = 101").fetchone()
    assert row_after["class"] == "Grade 11"

    # 2. Mrs Makinde CANNOT promote a Grade 9 student (outside her form class Grade 11)
    with pytest.raises(PermissionError):
        validate_staged_action(conn, teacher, "promote_students", {"student_name": "Grace Nine"})
    conn.close()


def test_student_exam_script_tool_returns_exact_missed_questions(tmp_path):
    conn = _seed_task2_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")
    out = run_read_tool(
        conn,
        teacher,
        "get_student_exam_script",
        {"student_name": "Agbaje Bolanle Habeebah", "exam_name": "Further Mathematics"},
    )
    assert out["student"]["full_name"] == "Agbaje Bolanle Habeebah"
    assert out["exam_name"] == "Further Mathematics"
    assert out["score"] == 3
    assert out["total"] == 5
    assert len(out["missed_questions"]) == 2
    assert out["missed_questions"][0]["user_answer"] == "A"
    assert out["missed_questions"][0]["correct_answer"] == "B"
    conn.close()


def test_forensics_detects_wrong_answer_collusion_rapid_guessing_speed_anomaly_and_score_spike(tmp_path):
    conn = _seed_task2_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")
    out = run_read_tool(conn, teacher, "get_exam_integrity_forensics", {"exam_name": "Further Mathematics"})
    assert out["exam_name"] == "Further Mathematics"
    assert out["cohort_size"] == 6
    pairs = out["collusion_pairs"]
    assert len(pairs) >= 1
    pair_names = {pairs[0]["student_a"], pairs[0]["student_b"]}
    assert pair_names == {"Alice Collude", "Bob Collude"}
    assert pairs[0]["shared_wrong_count"] == 4
    assert pairs[0]["overlap_pct"] >= 60.0

    flagged = {f["student_name"]: f for f in out["flagged_students"]}
    assert "Charlie Guesser" in flagged
    assert any("rapid" in r.lower() for r in flagged["Charlie Guesser"]["flags"])
    assert "Diana Speed" in flagged
    assert any("speed" in r.lower() or "spike" in r.lower() for r in flagged["Diana Speed"]["flags"])
    assert 0 <= flagged["Diana Speed"]["risk_score"] <= 100

    vblocks = out.get("visual_blocks") or []
    vtypes = {b.get("type") for b in vblocks}
    assert "kpi_strip" in vtypes
    assert "bar_chart" in vtypes
    conn.close()


def test_forensics_cohort_under_three_skips_collusion_and_blocks_cross_teacher(tmp_path):
    conn = _seed_task2_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    small = run_read_tool(conn, teacher, "get_exam_integrity_forensics", {"exam_name": "Small Quiz"})
    assert small["cohort_size"] == 2
    assert small["collusion_pairs"] == []
    assert small["collusion_skipped_reason"]

    with pytest.raises(PermissionError):
        run_read_tool(conn, teacher, "get_exam_integrity_forensics", {"exam_name": "Okeke Physics"})
    conn.close()


def test_parallel_exam_forms_returns_new_exam_question_patch_without_explanations_by_default(tmp_path, monkeypatch):
    conn = _seed_task2_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    def fake_gen_ai(*args, **kwargs):
        return [
            {
                "question": "What is the derivative of 3x^2?",
                "option1": "3x",
                "option2": "6x",
                "option3": "6x^2",
                "option4": "3",
                "answer": "B",
                "explanation": "Power rule gives 6x.",
            },
            {
                "question": "Evaluate log10(1000)?",
                "option1": "2",
                "option2": "3",
                "option3": "10",
                "option4": "100",
                "answer": "B",
                "explanation": "10^3 = 1000.",
            },
        ]

    def fake_llm_step(*args, **kwargs):
        return {
            "provider": "ai",
            "step": {
                "type": "tool_calls",
                "calls": [
                    {
                        "call_id": "c1",
                        "tool": "generate_parallel_exam_forms",
                        "args": {"exam_name": "Further Mathematics", "form_label": "Form B", "count": 2},
                    }
                ],
            },
        }

    monkeypatch.setattr(agent, "_generate_exam_questions_with_ai", fake_gen_ai)
    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_llm_step)

    events = list(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="/forms Create Form B for Further Mathematics",
            history=[],
            page_context={"page_type": "exams_management"},
            ai_ctx={"configured": True},
        )
    )
    conn.close()
    done = [e["payload"] for e in events if e.get("event") == "done"][-1]
    assert done["ok"] is True
    qp = done["question_patch"]
    assert qp["source_mode"] == "parallel_form"
    assert qp["default_target"] == "__new__"
    assert qp["requested_new_name"] == "Further Mathematics - Form B"
    assert len(qp["ops"]) == 2
    assert all(op["question"]["explanation"] == "" for op in qp["ops"])


def test_remediation_segments_mastery_tiers_and_builds_printable_reteach_sheet(tmp_path):
    conn = _seed_task2_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")
    out = run_read_tool(conn, teacher, "get_class_remediation_plan", {"exam_name": "Further Mathematics"})
    assert out["exam_name"] == "Further Mathematics"
    tiers = out["tiers"]
    # <50%: Alice (20%), Bob (20%), Charlie (20%) => 3
    assert len(tiers["needs_reteach"]) == 3
    # 50-69%: Habeebah (60%) => 1
    assert len(tiers["borderline"]) == 1
    # >=70%: Diana (100%), Ethan (80%) => 2
    assert len(tiers["extension"]) == 2

    top_missed = out["top_missed_items"]
    assert len(top_missed) >= 1
    assert top_missed[0]["dominant_wrong_option"] == "A"

    pcard = out["printable_card"]
    assert pcard["kind"] == "reteach_sheet"
    assert "Further Mathematics" in pcard["title"]
    assert len(pcard["sections"]) >= 1
    conn.close()


def test_principal_digest_tool_rejects_teacher_role_and_allows_admin(tmp_path):
    conn = _seed_task2_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")

    with pytest.raises(PermissionError):
        run_read_tool(conn, teacher, "get_principal_executive_digest", {})

    digest = run_read_tool(conn, admin, "get_principal_executive_digest", {})
    assert digest["total_students"] == 7
    assert digest["total_exams"] == 5
    assert "class_rankings" in digest
    conn.close()
