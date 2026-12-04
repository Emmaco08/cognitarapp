"""TDD tests for CogniTara Copilot v2.16.0 Task 4: Item Doctor, Printable Exam Paper, CE Reads, Visual Blocks & Deep Welcome."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest


def _make_edtech_db(tmp_path: Path):
    db_file = tmp_path / "edtech_v216.db"
    conn = sqlite3.connect(str(db_file))
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE admins (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT, role TEXT DEFAULT 'admin');
        CREATE TABLE teachers (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT, assigned_classes TEXT DEFAULT 'Grade 11', subjects TEXT DEFAULT 'Chemistry');
        CREATE TABLE students (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT, class TEXT, approved INTEGER DEFAULT 1);
        CREATE TABLE exams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, class TEXT, duration INTEGER DEFAULT 45, active INTEGER DEFAULT 1, deactivated INTEGER DEFAULT 0, results_released INTEGER DEFAULT 0, teacher_id INTEGER, subject_tag TEXT DEFAULT 'Chemistry', passing_score INTEGER DEFAULT 50);
        CREATE TABLE exam_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_name TEXT, section_order INTEGER DEFAULT 1, questions_to_show INTEGER DEFAULT 0, randomize INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
        CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_id INTEGER, question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT, answer TEXT, explanation TEXT DEFAULT '', display_order INTEGER DEFAULT 0, mandatory INTEGER DEFAULT 0);
        CREATE TABLE scores (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, exam_id INTEGER, score INTEGER DEFAULT 0, total INTEGER DEFAULT 0, percentage REAL DEFAULT 0, submitted INTEGER DEFAULT 1, status TEXT DEFAULT 'completed');
        CREATE TABLE exam_question_responses (id INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id INTEGER NOT NULL, question_id INTEGER NOT NULL, student_id INTEGER NOT NULL, exam_id INTEGER NOT NULL, section_id INTEGER, user_answer TEXT, is_correct INTEGER DEFAULT 0, time_spent INTEGER DEFAULT 10);
        CREATE TABLE ce_exams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, description TEXT DEFAULT '', target_class TEXT DEFAULT 'JSS 1', duration INTEGER DEFAULT 60, passing_score INTEGER DEFAULT 50, active INTEGER DEFAULT 1);
        CREATE TABLE ce_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_name TEXT, section_order INTEGER DEFAULT 1, active INTEGER DEFAULT 1);
        CREATE TABLE ce_questions (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_id INTEGER, question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT, answer TEXT);
        CREATE TABLE ce_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, exam_id INTEGER, score INTEGER DEFAULT 0, total INTEGER DEFAULT 0, percentage REAL DEFAULT 0, passed INTEGER DEFAULT 0, status TEXT DEFAULT 'completed');
        """
    )
    conn.execute("INSERT INTO admins (username, password, full_name) VALUES ('admin', 'x', 'School Admin')")
    conn.execute("INSERT INTO teachers (username, password, full_name, assigned_classes, subjects) VALUES ('makinde', 'x', 'Mrs Makinde', 'Grade 11', 'Chemistry')")
    conn.execute("INSERT INTO teachers (username, password, full_name, assigned_classes, subjects) VALUES ('bello', 'x', 'Mr Bello', 'Grade 10', 'Physics')")
    for i in range(1, 9):
        conn.execute("INSERT INTO students (username, password, full_name, class, approved) VALUES (?, 'x', ?, 'Grade 11', 1)", (f"stu{i}", f"Student {i}"))
    conn.commit()
    a1 = int(conn.execute("SELECT id FROM admins WHERE username='admin'").fetchone()["id"])
    t1 = int(conn.execute("SELECT id FROM teachers WHERE username='makinde'").fetchone()["id"])
    t2 = int(conn.execute("SELECT id FROM teachers WHERE username='bello'").fetchone()["id"])
    stu_ids = [int(r["id"]) for r in conn.execute("SELECT id FROM students ORDER BY id ASC").fetchall()]

    # 1. Low Sample Quiz (2 attempts)
    conn.execute("INSERT INTO exams (name, class, duration, teacher_id, subject_tag) VALUES ('Low Sample Quiz', 'Grade 11', 30, ?, 'Chemistry')", (t1,))
    low_eid = int(conn.execute("SELECT id FROM exams WHERE name='Low Sample Quiz'").fetchone()["id"])
    low_sid = int(conn.execute("INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)", (low_eid,)).lastrowid)
    low_qid = int(conn.execute("INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer) VALUES (?, ?, 'Atomic number of H?', '1', '2', '3', '4', '1')", (low_eid, low_sid)).lastrowid)
    for idx, pct in enumerate([100.0, 0.0]):
        att_id = int(conn.execute("INSERT INTO scores (student_id, exam_id, score, total, percentage, submitted) VALUES (?, ?, ?, 1, ?, 1)", (stu_ids[idx], low_eid, 1 if idx == 0 else 0, pct)).lastrowid)
        conn.execute("INSERT INTO exam_question_responses (attempt_id, question_id, student_id, exam_id, section_id, user_answer, is_correct) VALUES (?, ?, ?, ?, ?, ?, ?)", (att_id, low_qid, stu_ids[idx], low_eid, low_sid, "1" if idx == 0 else "2", 1 if idx == 0 else 0))

    # 2. Chemistry Midterm (8 attempts: Q1 broken/miskeyed, Q2 dead distractor, Q3 giveaway 100%)
    conn.execute("INSERT INTO exams (name, class, duration, teacher_id, subject_tag) VALUES ('Chemistry Midterm', 'Grade 11', 45, ?, 'Chemistry')", (t1,))
    mid_eid = int(conn.execute("SELECT id FROM exams WHERE name='Chemistry Midterm'").fetchone()["id"])
    mid_sid = int(conn.execute("INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)", (mid_eid,)).lastrowid)
    q_broken = int(conn.execute("INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, display_order) VALUES (?, ?, 'Miskeyed molar mass question?', '18', '36', '12', '44', '44', 1)", (mid_eid, mid_sid)).lastrowid)
    q_dead = int(conn.execute("INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, display_order) VALUES (?, ?, 'pH of pure water?', '7', '1', '14', '999', '7', 2)", (mid_eid, mid_sid)).lastrowid)
    q_easy = int(conn.execute("INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, display_order) VALUES (?, ?, 'Symbol for Oxygen?', 'O', 'H', 'N', 'C', 'O', 3)", (mid_eid, mid_sid)).lastrowid)

    # 8 students ordered from lowest score to highest score
    pcts = [25.0, 35.0, 45.0, 55.0, 65.0, 75.0, 88.0, 95.0]
    for i, pct in enumerate(pcts):
        att_id = int(conn.execute("INSERT INTO scores (student_id, exam_id, score, total, percentage, submitted) VALUES (?, ?, ?, 3, ?, 1)", (stu_ids[i], mid_eid, int(pct // 33), pct)).lastrowid)
        # Q1 broken: ONLY bottom student got keyed answer '44', top students picked '18' -> low accuracy (12.5%) and negative D
        ans1 = "44" if i == 0 else "18"
        conn.execute("INSERT INTO exam_question_responses (attempt_id, question_id, student_id, exam_id, section_id, user_answer, is_correct) VALUES (?, ?, ?, ?, ?, ?, ?)", (att_id, q_broken, stu_ids[i], mid_eid, mid_sid, ans1, 1 if ans1 == "44" else 0))
        # Q2 dead distractor: top half picked '7', bottom half picked '1' or '14', NOBODY picked '999' (option D = 0%)
        ans2 = "7" if i >= 3 else ("1" if i % 2 == 0 else "14")
        conn.execute("INSERT INTO exam_question_responses (attempt_id, question_id, student_id, exam_id, section_id, user_answer, is_correct) VALUES (?, ?, ?, ?, ?, ?, ?)", (att_id, q_dead, stu_ids[i], mid_eid, mid_sid, ans2, 1 if ans2 == "7" else 0))
        # Q3 giveaway: everyone picked 'O' (100% accuracy)
        conn.execute("INSERT INTO exam_question_responses (attempt_id, question_id, student_id, exam_id, section_id, user_answer, is_correct) VALUES (?, ?, ?, ?, ?, 'O', 1)", (att_id, q_easy, stu_ids[i], mid_eid, mid_sid))

    # 3. Common Entrance exam for Admin read tests
    ce_id = int(conn.execute("INSERT INTO ce_exams (name, target_class, duration, passing_score, active) VALUES ('JSS 1 Entrance 2026', 'JSS 1', 60, 50, 1)").lastrowid)
    ce_sid = int(conn.execute("INSERT INTO ce_sections (exam_id, section_name, section_order, active) VALUES (?, 'Quantitative', 1, 1)", (ce_id,)).lastrowid)
    conn.execute("INSERT INTO ce_questions (exam_id, section_id, question, option1, option2, option3, option4, answer) VALUES (?, ?, '2+2?', '3', '4', '5', '6', '4')", (ce_id, ce_sid))
    conn.execute("INSERT INTO ce_attempts (student_id, exam_id, score, total, percentage, passed, status) VALUES (1, ?, 1, 1, 100.0, 1, 'completed')", (ce_id,))
    conn.commit()
    return conn, a1, t1, t2


def test_item_doctor_low_sample_and_full_psychometrics(tmp_path):
    from cognitara.services.copilot_edtech import tool_exam_item_doctor
    from cognitara.services.copilot_tools import ActorContext, run_read_tool

    conn, _, t1, _ = _make_edtech_db(tmp_path)
    teacher_actor = ActorContext(role="teacher", user_id=t1, username="makinde", display_name="Mrs Makinde")

    # Low-sample exam (2 attempts) must NOT crash or flag dead distractors
    low = tool_exam_item_doctor(conn, teacher_actor, {"exam_name": "Low Sample Quiz"})
    assert low["ok"] is True
    assert low["low_sample"] is True
    assert low["summary"]["dead_distractor_items"] == 0

    # Full exam (8 attempts) routed through run_read_tool detects broken + dead distractor + giveaway
    full = run_read_tool(conn, teacher_actor, "get_exam_item_doctor", {"exam_name": "Chemistry Midterm"})
    assert full["ok"] is True
    assert full["low_sample"] is False
    assert full["summary"]["broken_items"] >= 1
    assert full["summary"]["dead_distractor_items"] >= 1
    assert full["summary"]["giveaway_items"] >= 1
    assert any(b["type"] == "kpi_strip" for b in full["visual_blocks"])
    assert any(b["type"] == "bar_chart" for b in full["visual_blocks"])
    conn.close()


def test_export_exam_paper_rbac_and_structure(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, run_read_tool

    conn, _, t1, t2 = _make_edtech_db(tmp_path)
    teacher_actor = ActorContext(role="teacher", user_id=t1, username="makinde", display_name="Mrs Makinde")
    other_teacher = ActorContext(role="teacher", user_id=t2, username="bello", display_name="Mr Bello")

    res = run_read_tool(conn, teacher_actor, "export_exam_paper", {"exam_name": "Chemistry Midterm"})
    assert res["ok"] is True
    pc = res["printable_card"]
    assert pc["exam_name"] == "Chemistry Midterm"
    assert len(pc["sections"]) == 1
    assert len(pc["sections"][0]["questions"]) == 3
    assert pc["sections"][0]["questions"][0]["answer_letter"] in ("A", "B", "C", "D")

    with pytest.raises(PermissionError):
        run_read_tool(conn, other_teacher, "export_exam_paper", {"exam_id": res["exam_id"]})
    with pytest.raises(ValueError):
        run_read_tool(conn, other_teacher, "export_exam_paper", {"exam_name": "Chemistry Midterm"})
    conn.close()


def test_ce_read_tools_admin_only(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, run_read_tool

    conn, a1, t1, _ = _make_edtech_db(tmp_path)
    admin_actor = ActorContext(role="admin", user_id=a1, username="admin", display_name="School Admin")
    teacher_actor = ActorContext(role="teacher", user_id=t1, username="makinde", display_name="Mrs Makinde")

    with pytest.raises(PermissionError):
        run_read_tool(conn, teacher_actor, "list_ce_exams", {})

    listed = run_read_tool(conn, admin_actor, "list_ce_exams", {})
    assert listed["ok"] is True and len(listed["exams"]) == 1
    summ = run_read_tool(conn, admin_actor, "get_ce_exam_summary", {"exam_name": "JSS 1 Entrance 2026"})
    assert summ["ok"] is True and summ["question_count"] == 1 and summ["pass_rate_pct"] == 100.0
    conn.close()


def test_visual_blocks_readiness_ring_and_bloom_bar_chart():
    from cognitara.services.copilot_edtech import build_visual_blocks_from_observations

    blocks = build_visual_blocks_from_observations(
        [
            {
                "tool": "get_exam_readiness_audit",
                "result": {
                    "exam_name": "Physics",
                    "ready": True,
                    "score": 92,
                    "checks": [{"ok": True, "label": "Active sections"}],
                },
            }
        ],
        question_patch={
            "ops": [
                {"question": {"bloom_level": "Remember"}},
                {"question": {"bloom_level": "Apply"}},
                {"question": {"bloom_level": "Apply"}},
            ]
        },
    )
    assert any(b["type"] == "readiness_ring" and b["score"] == 92 for b in blocks)
    assert any(b["type"] == "bar_chart" and "Bloom" in b["title"] for b in blocks)
    assert len(blocks) <= 2


def test_welcome_starters_adapt_to_deep_page_types():
    from cognitara.services.copilot_welcome import _build_deterministic_welcome

    w_res = _build_deterministic_welcome(
        {
            "role": "teacher",
            "display_name": "Makinde",
            "page_type": "exam_results",
            "current_exam_name": "Cognitara",
            "time_bucket": "afternoon",
        }
    )
    prompts_res = " ".join(s["prompt"] for s in w_res["starters"]).lower()
    assert "doctor" in prompts_res or "remark" in prompts_res or "marking scheme" in prompts_res

    w_ce = _build_deterministic_welcome(
        {
            "role": "admin",
            "display_name": "Admin",
            "page_type": "common_entrance",
            "time_bucket": "morning",
        }
    )
    prompts_ce = " ".join(s["prompt"] for s in w_ce["starters"]).lower()
    assert "common entrance" in prompts_ce
