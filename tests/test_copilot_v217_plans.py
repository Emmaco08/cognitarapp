"""
CogniTara Copilot v2.17.0 - Task 3 TDD Suite:
Multi-Step Autonomous Plan Cards (`stage_plan` / `execute_plan` + `$prev_exam` linking
+ Mid-Plan Rollback + Composite HMAC Undo + `plan_card_json` Persistence).
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from cognitara.services import ai_agent_copilot as agent
from cognitara.services.copilot_history import (
    append_or_replace_message,
    create_thread,
    ensure_copilot_history_tables,
    get_thread_with_messages,
    update_message_card_state,
)
from cognitara.services.copilot_tools import (
    ActorContext,
    execute_write_action,
    validate_staged_plan,
)


def _seed_plan_db(tmp_path: Path) -> sqlite3.Connection:
    db_path = tmp_path / "task3_plans.db"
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
        INSERT INTO classes (name, display_order) VALUES ('Grade 11', 1), ('Grade 12', 2), ('SS 2', 3);

        CREATE TABLE teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT, full_name TEXT, password TEXT,
            class TEXT, teaching_classes TEXT, class_teacher_of TEXT
        );
        INSERT INTO teachers (id, username, full_name, password, class, teaching_classes, class_teacher_of)
        VALUES (1, 'makinde', 'Mrs Makinde', 'x', 'SS 2', 'SS 2, Grade 11', 'SS 2');

        CREATE TABLE students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT, full_name TEXT, password TEXT,
            class TEXT, specialisation TEXT DEFAULT 'General', status TEXT DEFAULT 'approved'
        );
        INSERT INTO students (id, username, full_name, password, class) VALUES (1, 'ada', 'Ada Okafor', 'x', 'SS 2');

        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT, class TEXT, duration INTEGER DEFAULT 45,
            active INTEGER DEFAULT 0, deactivated INTEGER DEFAULT 0,
            results_released INTEGER DEFAULT 0,
            teacher_id INTEGER, subject_tag TEXT DEFAULT 'General',
            specialisation TEXT DEFAULT 'General',
            specialisation_tag TEXT DEFAULT 'General',
            calculator_type TEXT DEFAULT 'none', max_warnings INTEGER DEFAULT 5,
            instructions TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE exam_sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER, section_name TEXT, active INTEGER DEFAULT 1,
            questions_to_show INTEGER DEFAULT 0, randomize INTEGER DEFAULT 0,
            section_order INTEGER DEFAULT 1, display_order INTEGER DEFAULT 1
        );

        CREATE TABLE questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER, section_id INTEGER,
            question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT,
            answer TEXT, explanation TEXT DEFAULT '', mandatory INTEGER DEFAULT 0,
            image TEXT DEFAULT '', display_order INTEGER DEFAULT 0
        );

        CREATE TABLE scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, exam_id INTEGER, score INTEGER, total INTEGER,
            percentage REAL, submitted INTEGER DEFAULT 1
        );

        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_type TEXT, username TEXT, action TEXT, details TEXT, timestamp TEXT
        );
        """
    )
    ensure_copilot_history_tables(conn)
    conn.commit()
    return conn


def test_stage_plan_validates_all_steps_and_blocks_teacher_admin_step(tmp_path):
    conn = _seed_plan_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # Teacher attempting a plan with an Admin-only step MUST be rejected pre-staging
    with pytest.raises(PermissionError):
        validate_staged_plan(
            conn,
            teacher,
            {
                "title": "Create exam and alter school settings",
                "steps": [
                    {"action_type": "create_exam", "title": "Create Physics Mid-Term", "params": {"name": "Physics Mid-Term", "class_name": "SS 2"}},
                    {"action_type": "update_school_settings", "title": "Change school name", "params": {"school_name": "Hacked School"}},
                ],
            },
        )

    # Fewer than 2 steps or more than 5 steps rejected
    with pytest.raises(ValueError):
        validate_staged_plan(
            conn,
            teacher,
            {
                "title": "Single step plan",
                "steps": [{"action_type": "create_exam", "title": "Only one", "params": {"name": "Solo", "class_name": "SS 2"}}],
            },
        )

    conn.close()


def test_stage_plan_missing_create_exam_name_falls_back_to_input_card(tmp_path, monkeypatch):
    conn = _seed_plan_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    def fake_llm_step(*args, **kwargs):
        return {
            "provider": "ai",
            "step": {
                "type": "tool_calls",
                "calls": [
                    {
                        "call_id": "p1",
                        "tool": "stage_plan",
                        "args": {
                            "title": "Set up exam with 2 sections",
                            "steps": [
                                {"action_type": "create_exam", "title": "Create exam", "params": {"class_name": "SS 2"}},
                                {"action_type": "add_exam_section", "title": "Add Mechanics", "params": {"exam_id": "$prev_exam", "section_name": "Mechanics"}},
                            ],
                        },
                    }
                ],
            },
        }

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_llm_step)
    events = list(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="Create an exam for SS 2 and add a Mechanics section",
            history=[],
            page_context={"page_type": "dashboard"},
            ai_ctx={"configured": True},
        )
    )
    conn.close()
    done = [e["payload"] for e in events if e.get("event") == "done"][-1]
    assert done["ok"] is True
    assert done.get("input_card") is not None
    assert done["input_card"]["action_type"] == "create_exam"
    assert done.get("plan_card") is None


def test_execute_plan_resolves_prev_exam_and_composite_undo_reverses_all_steps(tmp_path):
    conn = _seed_plan_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    plan_card = validate_staged_plan(
        conn,
        teacher,
        {
            "title": "Build SS 2 Physics Mid-Term",
            "summary": "Create exam, add Mechanics section, and configure 60 min advanced calculator.",
            "steps": [
                {
                    "action_type": "create_exam",
                    "title": "Create Physics Mid-Term",
                    "params": {"name": "Physics Mid-Term", "class_name": "SS 2", "duration": 45},
                },
                {
                    "action_type": "add_exam_section",
                    "title": "Add Mechanics section",
                    "params": {"exam_id": "$prev_exam", "section_name": "Mechanics"},
                },
                {
                    "action_type": "update_exam_settings",
                    "title": "Set 60 min & advanced calculator",
                    "params": {"exam_id": "$prev_exam", "duration": 60, "calculator_type": "advanced"},
                },
            ],
        },
    )
    assert len(plan_card["steps"]) == 3
    assert plan_card["reversible"] is True

    res = execute_write_action(conn, teacher, "execute_plan", {"title": plan_card["title"], "steps": plan_card["steps"]})
    assert res["ok"] is True
    assert res["completed_count"] == 3
    eid = res["exam_id"]
    assert eid and eid > 0

    ex_row = conn.execute("SELECT name, class, duration, calculator_type FROM exams WHERE id = ?", (eid,)).fetchone()
    assert ex_row is not None
    assert ex_row["name"] == "Physics Mid-Term"
    assert ex_row["duration"] == 60
    assert ex_row["calculator_type"] == "advanced"

    secs = [r["section_name"] for r in conn.execute("SELECT section_name FROM exam_sections WHERE exam_id = ?", (eid,)).fetchall()]
    assert "Mechanics" in secs
    assert len(secs) >= 2  # default Section A + Mechanics

    # Composite Undo reverses ALL 3 steps cleanly!
    undone = execute_write_action(conn, teacher, "execute_plan", {}, undo=True, undo_payload=res["undo_payload"])
    assert undone["ok"] is True
    assert undone["undone_count"] == 3
    assert conn.execute("SELECT COUNT(*) FROM exams WHERE id = ?", (eid,)).fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM exam_sections WHERE exam_id = ?", (eid,)).fetchone()[0] == 0
    conn.close()


def test_execute_plan_mid_step_failure_rolls_back_prior_steps(tmp_path):
    conn = _seed_plan_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # Step 1 creates an exam; Step 2 intentionally fails (rename a non-existent section / empty new_name)
    steps = [
        {
            "action_type": "create_exam",
            "title": "Create Orphan Test Exam",
            "params": {"name": "Should Roll Back", "class_name": "SS 2", "duration": 30},
        },
        {
            "action_type": "rename_exam_section",
            "title": "Invalid empty rename",
            "params": {"exam_id": "$prev_exam", "section_name": "Section A", "new_name": ""},
        },
    ]
    with pytest.raises(ValueError, match="Rolled back 1 completed step"):
        execute_write_action(conn, teacher, "execute_plan", {"title": "Failing Plan", "steps": steps})

    # Verify Step 1's exam was rolled back automatically (zero orphan exams!)
    assert conn.execute("SELECT COUNT(*) FROM exams WHERE name = 'Should Roll Back'").fetchone()[0] == 0
    conn.close()


def test_plan_card_persists_in_history_and_updates_state(tmp_path):
    conn = _seed_plan_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    plan_card = {
        "plan_id": "plan-123",
        "title": "Prepare SS 2 Physics",
        "summary": "2 steps",
        "steps": [
            {"index": 0, "action_type": "create_exam", "title": "Create exam", "params": {"name": "Physics", "class_name": "SS 2"}},
            {"index": 1, "action_type": "add_exam_section", "title": "Add Optics", "params": {"exam_id": "$prev_exam", "section_name": "Optics"}},
        ],
        "reversible": True,
        "state": "pending",
    }
    th = create_thread(conn, teacher, "Physics Plan")
    tid = th["id"]
    saved = append_or_replace_message(
        conn,
        teacher,
        tid,
        prompt="Create Physics exam and add Optics section",
        payload={
            "reply_markdown": "Ready to run this 2-step plan.",
            "plan_card": plan_card,
            "proposed_actions": [],
            "followups": [],
        },
    )
    mid = saved["id"]

    loaded = get_thread_with_messages(conn, teacher, tid)
    ai_msg = loaded["messages"][-1]
    assert ai_msg["plan_card"]["plan_id"] == "plan-123"
    assert ai_msg["plan_card"]["state"] == "pending"

    ok = update_message_card_state(
        conn,
        teacher,
        mid,
        card_kind="plan",
        state="applied",
        message="Completed all 2 steps.",
        result_meta={"exam_id": 42, "exam_name": "Physics"},
    )
    assert ok is True
    reloaded = get_thread_with_messages(conn, teacher, tid)
    ai_msg2 = reloaded["messages"][-1]
    assert ai_msg2["plan_card"]["state"] == "applied"
    assert ai_msg2["plan_card"]["status_message"] == "Completed all 2 steps."
    conn.close()
