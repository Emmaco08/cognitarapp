"""TDD regression tests for every Critical, Important, and Minor code-review finding in Copilot v2.16.0."""

from __future__ import annotations

import pathlib
import sqlite3

import pytest

REPO = pathlib.Path(__file__).resolve().parents[1]


def _make_review_db(tmp_path: pathlib.Path):
    db_file = tmp_path / "review_v216.db"
    conn = sqlite3.connect(str(db_file))
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE admins (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT, role TEXT DEFAULT 'admin');
        CREATE TABLE teachers (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT, class TEXT DEFAULT '', teaching_classes TEXT DEFAULT '', class_teacher_of TEXT DEFAULT '', assigned_classes TEXT DEFAULT 'Grade 11', subjects TEXT DEFAULT 'Chemistry');
        CREATE TABLE students (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT, class TEXT, status TEXT DEFAULT 'approved', approved_at TEXT, email TEXT DEFAULT '', specialisation TEXT DEFAULT 'General');
        CREATE TABLE classes (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE);
        CREATE TABLE exams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, class TEXT, duration INTEGER DEFAULT 45, active INTEGER DEFAULT 1, deactivated INTEGER DEFAULT 0, results_released INTEGER DEFAULT 0, teacher_id INTEGER, subject_tag TEXT DEFAULT 'Chemistry', passing_score INTEGER DEFAULT 50);
        CREATE TABLE exam_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_name TEXT, section_order INTEGER DEFAULT 1, questions_to_show INTEGER DEFAULT 0, randomize INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
        CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_id INTEGER, question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT, answer TEXT, explanation TEXT DEFAULT '', display_order INTEGER DEFAULT 0, mandatory INTEGER DEFAULT 0, image_data TEXT DEFAULT '');
        CREATE TABLE scores (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, exam_id INTEGER, score INTEGER DEFAULT 0, total INTEGER DEFAULT 0, percentage REAL DEFAULT 0, submitted INTEGER DEFAULT 1, status TEXT DEFAULT 'completed');
        CREATE TABLE exam_question_responses (id INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id INTEGER NOT NULL, question_id INTEGER NOT NULL, student_id INTEGER NOT NULL, exam_id INTEGER NOT NULL, section_id INTEGER, user_answer TEXT, is_correct INTEGER DEFAULT 0, time_spent INTEGER DEFAULT 10);
        CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, role TEXT, action TEXT, details TEXT DEFAULT '', timestamp TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE ce_exams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, description TEXT DEFAULT '', target_class TEXT DEFAULT 'JSS 1', duration INTEGER DEFAULT 60, passing_score INTEGER DEFAULT 50, active INTEGER DEFAULT 1);
        CREATE TABLE ce_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_name TEXT, section_order INTEGER DEFAULT 1, active INTEGER DEFAULT 1);
        CREATE TABLE ce_questions (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_id INTEGER, question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT, answer TEXT);
        CREATE TABLE ce_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, exam_id INTEGER, score INTEGER DEFAULT 0, total INTEGER DEFAULT 0, percentage REAL DEFAULT 0, passed INTEGER DEFAULT 0, status TEXT DEFAULT 'completed');
        """
    )
    conn.execute("INSERT INTO classes (name) VALUES ('Grade 11'), ('Grade 10')")
    conn.execute("INSERT INTO admins (username, password, full_name) VALUES ('admin', 'x', 'School Admin')")
    conn.execute("INSERT INTO teachers (username, password, full_name, teaching_classes, assigned_classes) VALUES ('john_t1', 'x', 'John Alpha', 'Grade 11', 'Grade 11')")
    conn.execute("INSERT INTO teachers (username, password, full_name, teaching_classes, assigned_classes) VALUES ('john_t2', 'x', 'John Beta', 'Grade 10', 'Grade 10')")
    conn.execute("INSERT INTO students (username, password, full_name, class) VALUES ('john_s1', 'x', 'John Doe', 'Grade 11')")
    conn.execute("INSERT INTO students (username, password, full_name, class) VALUES ('john_s2', 'x', 'John Smith', 'Grade 11')")
    conn.commit()
    a1 = int(conn.execute("SELECT id FROM admins WHERE username='admin'").fetchone()["id"])
    t1 = int(conn.execute("SELECT id FROM teachers WHERE username='john_t1'").fetchone()["id"])
    return conn, a1, t1


def test_critical_1_printable_window_never_passes_noopener_to_window_open():
    offline_js = (REPO / "static/js/cognitara-ai-copilot.js").read_text(encoding="utf-8")
    online_tsx = (REPO / "web/components/portal/GlobalCopilotDrawer.tsx").read_text(encoding="utf-8")
    assert 'window.open("", "_blank", "noopener,noreferrer")' not in offline_js
    assert 'window.open("", "_blank", "noopener,noreferrer")' not in online_tsx
    assert "win.opener = null" in offline_js
    assert "win.opener = null" in online_tsx


def test_critical_3_create_student_and_teacher_quickform_and_execution(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, execute_write_action, validate_staged_action_params
    from cognitara.services.copilot_tools_v2 import MissingActionFieldsError

    conn, a1, _ = _make_review_db(tmp_path)
    admin = ActorContext(role="admin", user_id=a1, username="admin", display_name="School Admin")

    # create_student missing username must emit input_card with required username
    with pytest.raises(MissingActionFieldsError) as exc_s:
        validate_staged_action_params(conn, admin, "create_student", {"full_name": "Ada Okafor", "class_name": "Grade 11"})
    fields_s = {f["name"]: f for f in exc_s.value.input_card["fields"]}
    assert "username" in fields_s and fields_s["username"]["required"] is True

    # Validating & executing with full_name + username + class_name succeeds
    params_s, _ = validate_staged_action_params(
        conn, admin, "create_student", {"full_name": "Ada Okafor", "username": "ada_ok", "class_name": "Grade 11"}
    )
    res_s = execute_write_action(conn, admin, "create_student", params_s)
    assert res_s["ok"] is True and res_s["username"] == "ada_ok"

    # create_teacher missing username must emit input_card with required username and optional teaching_classes
    with pytest.raises(MissingActionFieldsError) as exc_t:
        validate_staged_action_params(conn, admin, "create_teacher", {"full_name": "Mrs Grace"})
    fields_t = {f["name"]: f for f in exc_t.value.input_card["fields"]}
    assert "username" in fields_t and fields_t["username"]["required"] is True
    assert "teaching_classes" in fields_t and fields_t["teaching_classes"]["required"] is False

    # Validating & executing create_teacher with full_name + username + teaching_classes succeeds
    params_t, _ = validate_staged_action_params(
        conn, admin, "create_teacher", {"full_name": "Mrs Grace", "username": "grace_t", "teaching_classes": "Grade 11"}
    )
    res_t = execute_write_action(conn, admin, "create_teacher", params_t)
    assert res_t["ok"] is True and res_t["username"] == "grace_t"

    # Also accepts legacy assigned_classes fallback
    res_t2 = execute_write_action(
        conn, admin, "create_teacher", {"full_name": "Mr Musa", "username": "musa_t", "assigned_classes": "Grade 10"}
    )
    assert res_t2["ok"] is True
    row_t2 = conn.execute("SELECT teaching_classes FROM teachers WHERE username = 'musa_t'").fetchone()
    assert "Grade 10" in str(row_t2["teaching_classes"])
    conn.close()


def test_critical_4_delete_user_memory_accepts_query_or_id_via_agent_loop(tmp_path, monkeypatch):
    from cognitara.services import ai_agent_copilot as agent
    from cognitara.services.copilot_memory import list_memories, save_memory
    from cognitara.services.copilot_tools import ActorContext

    conn, _, t1 = _make_review_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=t1, username="john_t1", display_name="John Alpha")
    saved1 = save_memory(conn, teacher, category="exam_defaults", content="Default exam duration is 45 minutes", source="explicit")
    saved2 = save_memory(conn, teacher, category="tone", content="Keep bullet points concise", source="explicit")
    assert saved1["ok"] is True and saved2["ok"] is True
    mem2_id = saved2["memory"]["id"]

    calls = {"n": 0}

    def fake_llm_step(**kwargs):
        calls["n"] += 1
        if calls["n"] == 1:
            return {
                "provider": "ai",
                "step": {
                    "type": "tool_calls",
                    "calls": [
                        {"id": "c1", "tool": "delete_user_memory", "args": {"query_or_id": "45 minutes"}},
                        {"id": "c2", "tool": "delete_user_memory", "args": {"query_or_id": mem2_id}},
                    ],
                },
            }
        return {
            "provider": "ai",
            "step": {
                "type": "final",
                "reply_markdown": "Removed both saved preferences.",
                "proposed_actions": [],
                "followups": [],
            },
        }

    monkeypatch.setattr(agent, "_call_agent_llm_step", fake_llm_step)
    events = list(
        agent.run_agent_copilot_stream(
            conn=conn,
            actor=teacher,
            message="Forget my 45 minutes exam duration and concise bullet preferences",
            history=[],
            page_context={"route": "/teacher", "page_type": "dashboard"},
            ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
        )
    )
    done = next(e["payload"] for e in events if e.get("event") == "done")
    assert done["ok"] is True
    deleted_evs = [ev for ev in (done.get("memory_events") or []) if ev.get("type") == "deleted"]
    assert len(deleted_evs) == 2
    assert list_memories(conn, teacher, active_only=True) == []
    conn.close()


def test_important_5_delete_student_and_teacher_refuse_ambiguous_fuzzy_matches(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, execute_write_action

    conn, a1, _ = _make_review_db(tmp_path)
    admin = ActorContext(role="admin", user_id=a1, username="admin", display_name="School Admin")

    # Ambiguous student partial name "John" matches John Doe + John Smith -> MUST refuse
    with pytest.raises(ValueError, match="Multiple students match"):
        execute_write_action(conn, admin, "delete_student", {"student_name": "John"})

    # Ambiguous teacher partial name "John" matches John Alpha + John Beta -> MUST refuse
    with pytest.raises(ValueError, match="Multiple teachers match"):
        execute_write_action(conn, admin, "delete_teacher", {"teacher_name": "John"})

    # Exact username succeeds cleanly
    res_s = execute_write_action(conn, admin, "delete_student", {"username": "john_s1"})
    assert res_s["ok"] is True
    remaining = conn.execute("SELECT username FROM students").fetchall()
    assert [r["username"] for r in remaining] == ["john_s2"]
    conn.close()


def test_important_6_item_doctor_low_sample_guards_all_flags_and_filters_unsubmitted(tmp_path):
    from cognitara.services.copilot_edtech import tool_exam_item_doctor
    from cognitara.services.copilot_tools import ActorContext

    conn, _, t1 = _make_review_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=t1, username="john_t1", display_name="John Alpha")

    eid = int(conn.execute("INSERT INTO exams (name, class, duration, teacher_id) VALUES ('Tiny Quiz', 'Grade 11', 20, ?)", (t1,)).lastrowid)
    sid = int(conn.execute("INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)", (eid,)).lastrowid)
    q1 = int(conn.execute("INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer) VALUES (?, ?, 'Q1?', 'A1', 'B1', 'C1', 'D1', 'A1')", (eid, sid)).lastrowid)
    q2 = int(conn.execute("INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer) VALUES (?, ?, 'Q2?', 'A2', 'B2', 'C2', 'D2', 'A2')", (eid, sid)).lastrowid)

    # 2 submitted attempts (100% on Q1, 0% on Q2) + 4 UNSUBMITTED attempts (must be ignored!)
    for idx in range(2):
        aid = int(conn.execute("INSERT INTO scores (student_id, exam_id, score, total, percentage, submitted, status) VALUES (?, ?, 1, 2, 50.0, 1, 'completed')", (idx + 1, eid)).lastrowid)
        conn.execute("INSERT INTO exam_question_responses (attempt_id, question_id, student_id, exam_id, section_id, user_answer, is_correct) VALUES (?, ?, ?, ?, ?, 'A1', 1)", (aid, q1, idx + 1, eid, sid))
        conn.execute("INSERT INTO exam_question_responses (attempt_id, question_id, student_id, exam_id, section_id, user_answer, is_correct) VALUES (?, ?, ?, ?, ?, 'B2', 0)", (aid, q2, idx + 1, eid, sid))
    for idx in range(4):
        aid = int(conn.execute("INSERT INTO scores (student_id, exam_id, score, total, percentage, submitted, status) VALUES (?, ?, 0, 2, 0.0, 0, 'in_progress')", (idx + 1, eid)).lastrowid)
        conn.execute("INSERT INTO exam_question_responses (attempt_id, question_id, student_id, exam_id, section_id, user_answer, is_correct) VALUES (?, ?, ?, ?, ?, 'B1', 0)", (aid, q1, idx + 1, eid, sid))
    conn.commit()

    res = tool_exam_item_doctor(conn, teacher, {"exam_name": "Tiny Quiz"})
    assert res["ok"] is True
    assert res["low_sample"] is True
    assert res["completed_attempts"] == 2
    assert res["summary"]["broken_items"] == 0
    assert res["summary"]["giveaway_items"] == 0
    assert res["summary"]["dead_distractor_items"] == 0
    for item in res["items"]:
        assert item["attempts"] == 2  # Unsubmitted responses excluded!
        assert item["discrimination_index"] is None
        assert item["flags"] == []
    conn.close()


def test_important_7_ce_tools_and_actions_accept_ce_exam_name(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, execute_write_action, run_read_tool

    conn, a1, _ = _make_review_db(tmp_path)
    admin = ActorContext(role="admin", user_id=a1, username="admin", display_name="School Admin")

    created = execute_write_action(conn, admin, "create_ce_exam", {"name": "Entrance 2027", "target_class": "JSS 1"})
    assert created["ok"] is True

    summ = run_read_tool(conn, admin, "get_ce_exam_summary", {"ce_exam_name": "Entrance 2027"})
    assert summ["ok"] is True and summ["exam_name"] == "Entrance 2027"

    tog = execute_write_action(conn, admin, "toggle_ce_exam_active", {"ce_exam_name": "Entrance 2027", "active": False})
    assert tog["ok"] is True

    ren = execute_write_action(
        conn,
        admin,
        "rename_ce_section",
        {"ce_exam_name": "Entrance 2027", "section_name": "Section A", "new_name": "English"},
    )
    assert ren["ok"] is True and ren["updated_section_name"] == "English"
    conn.close()


def test_important_8_undo_snapshot_caps_per_actor_and_size(tmp_path):
    from cognitara.services.copilot_memory import save_undo_snapshot
    from cognitara.services.copilot_tools import ActorContext

    conn, _, t1 = _make_review_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=t1, username="john_t1", display_name="John Alpha")

    for i in range(14):
        save_undo_snapshot(conn, teacher, "bulk_edit_exam_questions", {"i": i})

    cnt = conn.execute(
        "SELECT COUNT(*) FROM copilot_undo_snapshots WHERE actor_role = ? AND actor_id = ?",
        (teacher.role, teacher.user_id),
    ).fetchone()[0]
    assert cnt <= 10

    with pytest.raises(ValueError, match="snapshot"):
        save_undo_snapshot(conn, teacher, "bulk_edit_exam_questions", {"blob": "x" * (2_200_000)})
    conn.close()


def test_important_9_bulk_toggle_empty_category_aliases_and_update_section_name_order(tmp_path):
    from cognitara.services.copilot_memory import save_memory, scrub_memory_content, update_memory
    from cognitara.services.copilot_tools import ActorContext, execute_write_action, validate_staged_action_params

    conn, _, t1 = _make_review_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=t1, username="john_t1", display_name="John Alpha")

    eid = int(conn.execute("INSERT INTO exams (name, class, duration, active, teacher_id) VALUES ('Physics Quiz', 'Grade 11', 30, 1, ?)", (t1,)).lastrowid)
    conn.execute("INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section A', 1, 1)", (eid,))
    conn.execute("INSERT INTO exam_sections (exam_id, section_name, section_order, active) VALUES (?, 'Section B', 2, 1)", (eid,))
    conn.commit()

    # bulk_toggle_exams when all exams are already active -> must raise ValueError instead of staging empty card
    with pytest.raises(ValueError, match="No matching exams"):
        validate_staged_action_params(conn, teacher, "bulk_toggle_exams", {"active": True, "scope": "all"})

    # Category aliases tone_format -> tone, teaching_profile -> curriculum
    m1 = save_memory(conn, teacher, category="tone_format", content="Keep responses brief", source="auto")
    m2 = save_memory(conn, teacher, category="teaching_profile", content="I teach SS2 Chemistry", source="auto")
    assert m1["ok"] and m1["memory"]["category"] == "tone"
    assert m2["ok"] and m2["memory"]["category"] == "curriculum"

    # Scrub HTML dash entities
    m_ent = "&" + "mdash;"
    n_ent = "&" + "ndash;"
    cleaned, err = scrub_memory_content(f"Short bullets {m_ent} never long {n_ent} please")
    assert err is None and cleaned and m_ent not in cleaned and n_ent not in cleaned

    # update_exam_section supports new_name + section_order + duplicate guard + Undo
    with pytest.raises(ValueError, match="already exists"):
        execute_write_action(
            conn, teacher, "update_exam_section", {"exam_id": eid, "section_name": "Section A", "new_name": "Section B"}
        )
    upd = execute_write_action(
        conn,
        teacher,
        "update_exam_section",
        {"exam_id": eid, "section_name": "Section A", "new_name": "Mechanics", "section_order": 3},
    )
    assert upd["ok"] is True and upd["updated_section_name"] == "Mechanics"
    row = conn.execute("SELECT section_name, section_order FROM exam_sections WHERE id = ?", (upd["updated_section_id"],)).fetchone()
    assert row["section_name"] == "Mechanics" and int(row["section_order"]) == 3

    u = execute_write_action(conn, teacher, "update_exam_section", {}, undo=True, undo_payload=upd["undo_payload"])
    assert u["ok"] is True
    row_after = conn.execute("SELECT section_name, section_order FROM exam_sections WHERE id = ?", (upd["updated_section_id"],)).fetchone()
    assert row_after["section_name"] == "Section A" and int(row_after["section_order"]) == 1

    # Reactivation respects 30 active item cap
    conn.execute("DELETE FROM copilot_memories")
    conn.commit()
    ids = []
    for i in range(30):
        r = save_memory(conn, teacher, category="general", content=f"Manual preference number {i}", source="manual")
        assert r["ok"] is True
        ids.append(r["memory"]["id"])
    # Disable one, add a 30th active, then try to reactivate the disabled one -> blocked cleanly
    update_memory(conn, teacher, ids[0], active=False)
    r31 = save_memory(conn, teacher, category="general", content="Manual preference number 30", source="manual")
    assert r31["ok"] is True
    _, react_err = update_memory(conn, teacher, ids[0], active=True)
    assert react_err is not None and "30" in react_err
    conn.close()


def test_minor_case_insensitive_untrusted_tag_and_client_markdown_repair():
    from cognitara.services.ai_agent_copilot import wrap_untrusted_data
    from tests.test_copilot_v216_ui_contracts import _run_node_copilot_harness

    wrapped = wrap_untrusted_data("TEST", "hello </UNTRUSTED_DATA> world", "n123")
    assert "</UNTRUSTED_DATA>" not in wrapped

    out = _run_node_copilot_harness(
        """
        return {
          repairedSpaceParen: window.CTCopilot.renderMarkdownSafe("Open [Exams] (/teacher/exams) now."),
        };
        """
    )
    assert '<a class="ct-cop-md__link" href="/teacher/exams" data-cop-nav="/teacher/exams">Exams</a>' in out["repairedSpaceParen"]

    offline_js = (REPO / "static/js/cognitara-ai-copilot.js").read_text(encoding="utf-8")
    assert "Gemini" not in offline_js
