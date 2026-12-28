"""TDD regression tests for CogniTara Copilot v2.17.0 Task 1 core fixes:
1. Target exam resolution ('Testing' beats longer inferred subject 'CHEMISTRY' and wrong LLM exam_id).
2. Unspecified target fallback never poisons working_state_json.
3. Instant deterministic Quick-Form short-circuit (zero leaked prompt instruction, zero ASCII form, 1 round).
4. Smarter conversational follow-ups on general/capability turns + recent-turn deduplication.
"""

from __future__ import annotations

import sqlite3
from typing import List

from cognitara.services import ai_agent_copilot as agent
from cognitara.services.copilot_schemas import (
    normalize_followups_v2,
    resolve_target_exam_from_context,
)
from cognitara.services.copilot_tools import ActorContext


def _seed_conn(tmp_path) -> sqlite3.Connection:
    db_path = str(tmp_path / "test_v217_core.db")
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE school_settings (id INTEGER PRIMARY KEY AUTOINCREMENT, school_name TEXT DEFAULT 'Demo School', current_term TEXT DEFAULT 'First Term', academic_session TEXT DEFAULT '2026/2027');
        CREATE TABLE classes (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE);
        CREATE TABLE teachers (id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT, username TEXT UNIQUE, password TEXT, subjects TEXT DEFAULT '', teaching_classes TEXT DEFAULT '', assigned_classes TEXT DEFAULT '', class_teacher_of TEXT DEFAULT '');
        CREATE TABLE students (id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT, username TEXT UNIQUE, password TEXT, class TEXT, status TEXT DEFAULT 'approved');
        CREATE TABLE exams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, class TEXT, subject_tag TEXT DEFAULT '', duration INTEGER DEFAULT 45, active INTEGER DEFAULT 1, deactivated INTEGER DEFAULT 0, results_released INTEGER DEFAULT 0, teacher_id INTEGER, passing_score INTEGER DEFAULT 50);
        CREATE TABLE exam_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_name TEXT, section_order INTEGER DEFAULT 1, questions_to_show INTEGER DEFAULT 0, randomize INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
        CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_id INTEGER, question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT, answer TEXT, explanation TEXT DEFAULT '', display_order INTEGER DEFAULT 0, mandatory INTEGER DEFAULT 0, image TEXT DEFAULT '');
        CREATE TABLE scores (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, exam_id INTEGER, score INTEGER DEFAULT 0, total INTEGER DEFAULT 0, percentage REAL DEFAULT 0, submitted INTEGER DEFAULT 1, status TEXT DEFAULT 'completed');
        CREATE TABLE pending_registrations (id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT, username TEXT, class TEXT, status TEXT DEFAULT 'pending');
        CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, role TEXT, action TEXT, details TEXT DEFAULT '', timestamp TEXT DEFAULT CURRENT_TIMESTAMP);
        """
    )
    conn.execute("INSERT INTO school_settings (school_name) VALUES ('Demo School')")
    conn.execute("INSERT INTO classes (name) VALUES ('Grade 11'), ('Grade 12'), ('Grade 9')")
    conn.execute(
        "INSERT INTO teachers (id, full_name, username, password, subjects, teaching_classes, assigned_classes) VALUES (1, 'Makinde Ade', 'makinde', 'pw', 'Chemistry, Mathematics', 'Grade 11, Grade 12, Grade 9', 'Grade 11, Grade 12, Grade 9')"
    )
    conn.execute(
        "INSERT INTO exams (id, name, class, subject_tag, duration, active, teacher_id) VALUES (10, 'CHEMISTRY', 'Grade 11', 'Chemistry', 45, 1, 1)"
    )
    conn.execute(
        "INSERT INTO exam_sections (id, exam_id, section_name, section_order, active) VALUES (101, 10, 'Redox and Electrolysis', 1, 1)"
    )
    conn.execute(
        "INSERT INTO exams (id, name, class, subject_tag, duration, active, teacher_id) VALUES (20, 'Testing', 'Grade 11', 'General', 60, 0, 1)"
    )
    conn.execute(
        "INSERT INTO exam_sections (id, exam_id, section_name, section_order, active) VALUES (201, 20, 'Section A', 1, 1)"
    )
    conn.commit()
    return conn


def test_explicit_short_exam_name_testing_beats_longer_subject_chemistry():
    exams = [
        {"id": 10, "name": "CHEMISTRY", "class_name": "Grade 11", "sections": [{"id": 101, "name": "Redox and Electrolysis"}]},
        {"id": 20, "name": "Testing", "class_name": "Grade 11", "sections": [{"id": 201, "name": "Section A"}]},
    ]
    res = resolve_target_exam_from_context(
        prompt="Generate 10 multiple-choice questions for Testing",
        accessible_exams=exams,
        explicit_exam_name="Testing",
        explicit_exam_id=10,
    )
    assert res["mode"] == "existing"
    assert res["exam_id"] == 20
    assert res["exam_name"] == "Testing"
    assert res["section_id"] == 201
    assert res["section_name"] == "Section A"
    assert res.get("explicit_match") is True


def test_generate_questions_does_not_let_subject_chemistry_hijack_testing(tmp_path, monkeypatch):
    conn = _seed_conn(tmp_path)
    actor = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Makinde Ade")

    def fake_llm_step(*args, **kwargs):
        return {
            "provider": "ai",
            "step": {
                "type": "tool_calls",
                "calls": [
                    {
                        "call_id": "c1",
                        "tool": "generate_exam_questions",
                        "args": {
                            "topic": "Chemistry",
                            "subject": "Chemistry",
                            "count": 2,
                            "exam_id": 10,
                            "exam_name": "Testing",
                        },
                    }
                ],
            },
        }

    def fake_gen_questions(*args, **kwargs):
        # The model proposed two despite a ten-question request. Verify the
        # missing eight are recovered without changing the intended paper.
        if kwargs["count"] == 8:
            return [dict(question=f"Which element has atomic number {i}?", option1="H", option2="O",
                         option3="N", option4="C", answer="A") for i in range(11, 19)]
        assert kwargs["count"] == 10
        return [
            {
                "question": "What is the atomic number of Carbon?",
                "option1": "4",
                "option2": "6",
                "option3": "8",
                "option4": "12",
                "answer": "B",
                "explanation": "",
            },
            {
                "question": "Which gas is evolved when zinc reacts with dilute HCl?",
                "option1": "Oxygen",
                "option2": "Nitrogen",
                "option3": "Hydrogen",
                "option4": "Chlorine",
                "answer": "C",
                "explanation": "",
            },
        ]

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_llm_step)
    monkeypatch.setattr(agent, "_generate_exam_questions_with_ai", fake_gen_questions)

    events = list(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=actor,
            message="Generate 10 multiple-choice questions for Testing",
            history=[],
            page_context={"page_type": "exams_management"},
            ai_ctx={"configured": True},
        )
    )
    conn.close()
    done = [e["payload"] for e in events if e.get("event") == "done"][-1]
    assert done["ok"] is True
    qp = done["question_patch"]
    assert len(qp["ops"]) == 10
    assert qp["target_exam_id"] == 20
    assert qp["exam_name"] == "Testing"
    assert qp["section_name"] == "Section A"
    assert "Testing" in done["reply_markdown"]
    assert "CHEMISTRY" not in done["reply_markdown"]


def test_unspecified_fallback_never_poisons_working_state(tmp_path, monkeypatch):
    conn = _seed_conn(tmp_path)
    actor = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Makinde Ade")

    def fake_llm_step(*args, **kwargs):
        return {
            "provider": "ai",
            "step": {
                "type": "tool_calls",
                "calls": [
                    {
                        "call_id": "c1",
                        "tool": "generate_exam_questions",
                        "args": {"topic": "Quadratic Equations", "count": 1},
                    }
                ],
            },
        }

    def fake_gen_questions(*args, **kwargs):
        return [
            {
                "question": "Solve x^2 - 9 = 0",
                "option1": "3 only",
                "option2": "-3 only",
                "option3": "3 or -3",
                "option4": "9",
                "answer": "C",
                "explanation": "",
            }
        ]

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_llm_step)
    monkeypatch.setattr(agent, "_generate_exam_questions_with_ai", fake_gen_questions)

    events = list(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=actor,
            message="Generate 1 question on Quadratic Equations",
            history=[],
            page_context={"page_type": "dashboard"},
            ai_ctx={"configured": True},
        )
    )
    conn.close()
    done = [e["payload"] for e in events if e.get("event") == "done"][-1]
    assert done["ok"] is True
    ws_patch = done.get("working_state_patch") or {}
    assert ws_patch.get("active_exam_id") is None
    assert ws_patch.get("active_exam_name", "") == ""


def test_quick_form_short_circuits_immediately_without_prompt_leak(tmp_path, monkeypatch):
    conn = _seed_conn(tmp_path)
    actor = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Makinde Ade")
    llm_calls: List[int] = []

    def fake_llm_step(*args, **kwargs):
        llm_calls.append(1)
        if len(llm_calls) == 1:
            return {
                "provider": "ai",
                "step": {
                    "type": "tool_calls",
                    "calls": [
                        {
                            "call_id": "c1",
                            "tool": "stage_action",
                            "args": {"action_type": "create_exam", "title": "Create New Exam", "params": {}},
                        }
                    ],
                },
            }
        raise AssertionError("Quick-Form must short-circuit immediately without a second LLM round")

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_llm_step)

    events = list(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=actor,
            message="Create an exam",
            history=[],
            page_context={"page_type": "exams_management"},
            ai_ctx={"configured": True},
        )
    )
    conn.close()
    done = [e["payload"] for e in events if e.get("event") == "done"][-1]
    assert len(llm_calls) == 1
    assert done["ok"] is True
    assert done["input_card"] is not None
    assert done["input_card"]["action_type"] == "create_exam"
    assert done["followup_mode"] == "none"
    assert done["followups"] == []
    reply = done["reply_markdown"]
    assert "Write one brief sentence" not in reply
    assert "Exam Name: ___" not in reply
    assert "- [ ]" not in reply


def test_sanitizer_strips_leaked_quickform_instruction_and_ascii_form():
    dirty = (
        "Ready to create your exam! Please fill in the required fields:\n"
        "Exam Name: ________________________\n"
        "Class:\n"
        "- [ ] Grade 11\n"
        "- [ ] Grade 12\n"
        "Write one brief sentence inviting the user to fill the form below and finish now.\n"
    )
    cleaned = agent.sanitize_copilot_markdown(dirty)
    assert "Write one brief sentence" not in cleaned
    assert "____" not in cleaned
    assert "- [ ]" not in cleaned


def test_conversational_who_are_you_returns_grounded_followups_and_deduplicates_recent_turns():
    out = normalize_followups_v2(
        role="teacher",
        followup_mode="",
        raw_followups=[],
        context_hint="general",
        actor_profile={
            "subjects": ["Chemistry", "Mathematics"],
            "accessible_exams": [{"id": 20, "name": "Testing", "class_name": "Grade 11"}],
        },
        working_state={"active_exam_id": 20, "active_exam_name": "Testing"},
        recent_prompts=["Who are you"],
    )
    assert out["followup_mode"] == "cards"
    assert len(out["followups"]) == 2
    combined = " ".join(f["label"] + " " + f["prompt"] for f in out["followups"])
    assert "Testing" in combined or "Create" in combined

    out2 = normalize_followups_v2(
        role="teacher",
        followup_mode="",
        raw_followups=[
            {"label": "Create a new exam", "prompt": "Create a new exam"},
            {"label": "Generate 10 questions for Testing", "prompt": "Generate 10 questions for Testing"},
            {"label": "Audit readiness of Testing", "prompt": "Run a readiness check on Testing"},
        ],
        context_hint="general",
        working_state={"active_exam_id": 20, "active_exam_name": "Testing"},
        recent_prompts=["Create a new exam"],
    )
    labels_low = [f["label"].lower() for f in out2["followups"]]
    assert not any("create a new exam" in l for l in labels_low)
    assert any("testing" in f["prompt"].lower() for f in out2["followups"])


def test_howto_question_blocks_unasked_navigate_and_converts_to_yes_no_followup(tmp_path, monkeypatch):
    conn = _seed_conn(tmp_path)
    actor = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    calls = []

    def fake_llm_step(*args, **kwargs):
        calls.append(1)
        if len(calls) == 1:
            return {
                "provider": "ai",
                "step": {
                    "type": "tool_calls",
                    "calls": [
                        {
                            "call_id": "c1",
                            "tool": "stage_action",
                            "args": {
                                "action_type": "navigate",
                                "title": "Open Import Exam",
                                "params": {"href": "/teacher/import_exam"},
                            },
                        },
                        {
                            "call_id": "c2",
                            "tool": "finish_response",
                            "args": {
                                "reply_markdown": "I've staged a navigation card to open the Import Exam page.",
                                "thread_title": "Import Exams",
                                "followup_mode": "none",
                                "followups": [],
                            },
                        },
                    ],
                },
            }
        return {
            "provider": "ai",
            "step": {
                "type": "final",
                "reply_markdown": "You can import exams from Word, PDF, or CSV on the Import Exam page, or upload files directly here.",
                "thread_title": "How to Import Exams",
                "followup_mode": "yes_no",
                "closing_question": "Would you like me to open the Import Exam page for you?",
                "followups": [{"label": "Yes", "prompt": "Open the Import Exam page"}],
                "proposed_actions": [],
            },
        }

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_llm_step)
    events = list(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=actor,
            message="how can i import exams",
            history=[],
            page_context={"page_type": "dashboard"},
            ai_ctx={"configured": True},
        )
    )
    conn.close()
    done = [e["payload"] for e in events if e.get("event") == "done"][-1]
    assert done["ok"] is True
    assert done["proposed_actions"] == [], "How-to question must NOT attach unasked navigate action card"
    assert "staged a navigation card" not in done["reply_markdown"].lower()
    assert done["followup_mode"] == "yes_no"
    assert "open" in done["closing_question"].lower() and "import" in done["closing_question"].lower()
    assert len(done["followups"]) == 1
    assert done["followups"][0]["label"] == "Yes"


def test_direct_open_command_still_stages_navigate_card(tmp_path, monkeypatch):
    conn = _seed_conn(tmp_path)
    actor = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    def fake_llm_step(*args, **kwargs):
        return {
            "provider": "ai",
            "step": {
                "type": "tool_calls",
                "calls": [
                    {
                        "call_id": "c1",
                        "tool": "stage_action",
                        "args": {
                            "action_type": "navigate",
                            "title": "Open Import Exam",
                            "params": {"href": "/teacher/import_exam"},
                        },
                    },
                    {
                        "call_id": "c2",
                        "tool": "finish_response",
                        "args": {
                            "reply_markdown": "Click below to open the Import Exam page.",
                            "thread_title": "Open Import Exam",
                            "followup_mode": "none",
                            "followups": [],
                        },
                    },
                ],
            },
        }

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_llm_step)
    events = list(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=actor,
            message="Open the Import Exam page",
            history=[],
            page_context={"page_type": "dashboard"},
            ai_ctx={"configured": True},
        )
    )
    conn.close()
    done = [e["payload"] for e in events if e.get("event") == "done"][-1]
    assert done["ok"] is True
    assert len(done["proposed_actions"]) == 1
    assert done["proposed_actions"][0]["action_type"] == "navigate"


def test_how_many_exams_never_returns_generic_need_more_detail_fallback():
    actor = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")
    # Even when get_daily_briefing is the only tool observation and model fails to finish cleanly
    obs = [
        {
            "tool": "get_daily_briefing",
            "result": {
                "total_exams": 12,
                "active_exams_count": 2,
                "inactive_exams_count": 10,
                "approved_students": 23,
                "live_attempts_count": 0,
            },
        }
    ]
    out = agent._synthesize_fallback_reply(actor, [], [], obs)
    assert "need a little more detail" not in out.lower()
    assert "12" in out
    assert "2" in out


def test_student_performance_query_suppresses_unrelated_workspace_snapshot_visual_block():
    from cognitara.services.copilot_edtech import build_visual_blocks_from_observations

    obs = [
        {
            "tool": "get_school_overview",
            "result": {"approved_students": 23, "active_exams": 2, "live_in_progress_attempts": 0, "completed_attempts": 36},
        },
        {
            "tool": "get_student_performance",
            "result": {"student": {"full_name": "Emmanuel Akinbola"}, "attempts_count": 2, "average_percentage": 4.0},
        },
    ]
    blocks = build_visual_blocks_from_observations(obs)
    titles = [str(b.get("title") or "").lower() for b in blocks]
    assert "workspace snapshot" not in titles


def test_sanitizer_strips_internal_staged_navigation_jargon():
    dirty = "I've staged a navigation card to open the **Smart Document Importer** page."
    cleaned = agent.sanitize_copilot_markdown(dirty)
    assert "staged a navigation card" not in cleaned.lower()

