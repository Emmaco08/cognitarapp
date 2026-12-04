"""
TDD tests for CogniTara Copilot v2.15.0:
- Task 1: Gemini 2-mode follow-ups, smart thread titles, upload target exam resolver, feedback sanitizer
- Task 2: Multi-turn action memory, revision bump on regenerate, title_locked protection, create_exam metadata
- Task 3: Cached page-aware /api/copilot/welcome AI personalizer & RBAC
- Task 4: HQ-only feedback persistence, reason filtering, SQLite outbox enqueue & non-blocking sync
"""

from __future__ import annotations

import pytest


# ---------------------------------------------------------------------------
# Task 1: Shared Schemas, Follow-ups v2, Smart Titles, Target Resolver, Sanitizer
# ---------------------------------------------------------------------------


def test_normalize_followups_v2_cards_mode_caps_at_two_and_never_pads_daily_briefing():
    from cognitara.services.copilot_schemas import normalize_followups_v2

    res = normalize_followups_v2(
        role="teacher",
        followup_mode="cards",
        closing_question="Should not stay in cards mode?",
        raw_followups=[
            "Explore Cristiano Ronaldo's career trophies",
            "Compare Ronaldo and Messi international goals",
            "Third extra suggestion that must be dropped",
        ],
        context_hint="general",
    )
    assert res["followup_mode"] == "cards"
    assert res["closing_question"] == ""
    assert len(res["followups"]) == 2
    assert res["followups"][0] == {
        "label": "Explore Cristiano Ronaldo's career trophies",
        "prompt": "Explore Cristiano Ronaldo's career trophies",
    }
    assert res["followups"][1]["label"] == "Compare Ronaldo and Messi international goals"
    assert all("daily briefing" not in f["label"].lower() for f in res["followups"])


def test_normalize_followups_v2_yes_no_mode():
    from cognitara.services.copilot_schemas import normalize_followups_v2

    res = normalize_followups_v2(
        role="teacher",
        followup_mode="yes_no",
        closing_question="Want to compare how general surgeons differ from surgical specialists?",
        raw_followups=[
            {"label": "Yes", "prompt": "Compare how general surgeons differ from surgical specialists"}
        ],
    )
    assert res["followup_mode"] == "yes_no"
    assert "compare how general surgeons" in res["closing_question"].lower()
    assert len(res["followups"]) == 1
    assert res["followups"][0]["label"] == "Yes"
    assert "general surgeons" in res["followups"][0]["prompt"].lower()


def test_normalize_followups_v2_legacy_string_list_and_teacher_rbac_filter():
    from cognitara.services.copilot_schemas import normalize_followups_v2

    res = normalize_followups_v2(
        role="teacher",
        followup_mode="",
        closing_question="",
        raw_followups=[
            "Approve all pending students",
            "Check answers for accuracy",
            "Add explanations to these questions",
            "Give me my daily briefing",
        ],
    )
    assert res["followup_mode"] == "cards"
    assert len(res["followups"]) == 2
    labels = [f["label"] for f in res["followups"]]
    assert all("pending" not in l.lower() for l in labels)
    assert labels == ["Check answers for accuracy", "Add explanations to these questions"]


def test_normalize_followups_v2_upload_fallback_never_injects_daily_briefing():
    from cognitara.services.copilot_schemas import normalize_followups_v2

    res = normalize_followups_v2(
        role="teacher",
        followup_mode="",
        closing_question="",
        raw_followups=[],
        context_hint="upload",
    )
    assert res["followup_mode"] in ("cards", "yes_no")
    assert 1 <= len(res["followups"]) <= 2
    assert all("daily briefing" not in f["label"].lower() for f in res["followups"])


def test_thread_title_normalization_and_generic_greeting_detection():
    from cognitara.services.copilot_schemas import (
        is_generic_thread_title,
        normalize_thread_title,
    )

    assert is_generic_thread_title("hi") is True
    assert is_generic_thread_title("Hello!") is True
    assert is_generic_thread_title("good morning") is True
    assert is_generic_thread_title("New conversation") is True
    assert is_generic_thread_title("Cristiano Ronaldo Career Overview") is False

    assert normalize_thread_title("Cristiano Ronaldo Career Overview.") == "Cristiano Ronaldo Career Overview"
    assert "gemini" not in normalize_thread_title("Gemini Physics Quiz Help").lower()
    assert "\u2014" not in normalize_thread_title("Physics \u2014 Wave Optics")
    assert normalize_thread_title("", fallback_prompt="hi") == "General conversation"
    assert normalize_thread_title("", fallback_prompt="please create an exam called CogniTara") == "Create an exam called CogniTara"


def test_resolve_target_exam_from_context_anaphoric_after_create_exam():
    from cognitara.services.copilot_schemas import resolve_target_exam_from_context

    history = [
        {"role": "user", "content": "Create an exam called CogniTara for Grade 11"},
        {
            "role": "assistant",
            "content": "I staged an exam creation card.\n[Completed action: create_exam -> Created exam 'CogniTara' (ID 42, Section A)]",
        },
    ]
    accessible_exams = [
        {"id": 10, "name": "SS 2 Physics Term 1", "class_name": "SS 2", "sections": [{"id": 101, "name": "Section A"}]},
        {"id": 42, "name": "CogniTara", "class_name": "Grade 11", "sections": [{"id": 420, "name": "Section A"}]},
    ]
    resolved = resolve_target_exam_from_context(
        prompt="Add these questions to the exam i just told you to create",
        history=history,
        accessible_exams=accessible_exams,
        page_context={"page_type": "dashboard"},
    )
    assert resolved["mode"] == "existing"
    assert resolved["exam_id"] == 42
    assert resolved["exam_name"] == "CogniTara"
    assert resolved["section_id"] == 420
    assert resolved["section_name"] == "Section A"


def test_resolve_target_exam_explicit_name_and_explicit_new():
    from cognitara.services.copilot_schemas import resolve_target_exam_from_context

    accessible_exams = [
        {"id": 10, "name": "SS 2 Physics Term 1", "class_name": "SS 2", "sections": [{"id": 101, "name": "Section A"}]},
        {"id": 42, "name": "CogniTara", "class_name": "Grade 11", "sections": [{"id": 420, "name": "Section A"}]},
    ]
    r_existing = resolve_target_exam_from_context(
        prompt="Put these into SS 2 Physics Term 1 please",
        history=[],
        accessible_exams=accessible_exams,
    )
    assert r_existing["mode"] == "existing"
    assert r_existing["exam_id"] == 10

    r_new = resolve_target_exam_from_context(
        prompt="Create a new exam called Organic Chemistry Quiz and add these questions",
        history=[],
        accessible_exams=accessible_exams,
    )
    assert r_new["mode"] == "new"
    assert "Organic Chemistry Quiz" in r_new["requested_new_name"]


def test_sanitize_feedback_text_strips_base64_and_secrets():
    from cognitara.services.copilot_schemas import (
        ALLOWED_FEEDBACK_REASONS,
        sanitize_feedback_text,
    )

    assert set(ALLOWED_FEEDBACK_REASONS) == {
        "wrong_answer",
        "ignored_instructions",
        "forgot_context",
        "tool_action_issue",
        "incomplete",
        "formatting_math",
    }
    raw = (
        "Attached data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA "
        "token Bearer eyJhbGciOiJIUzI1NiJ9.abc.def key sk-1234567890abcdef "
        "and gsk_abcdef1234567890 password=SuperSecret123!"
    )
    cleaned = sanitize_feedback_text(raw, max_len=240)
    assert "iVBORw0KGgo" not in cleaned
    assert "eyJhbGciOi" not in cleaned
    assert "sk-1234567890" not in cleaned
    assert "gsk_abcdef" not in cleaned
    assert "SuperSecret123" not in cleaned
    assert len(cleaned) <= 240


# ---------------------------------------------------------------------------
# Task 2: Multi-Turn Action Memory, Revision Bump, Smart Titles & Upload Target
# ---------------------------------------------------------------------------


def _make_v215_db(tmp_path):
    import sqlite3

    db_path = tmp_path / "v215_test.db"
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE admins (
            id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT DEFAULT ''
        );
        CREATE TABLE teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT,
            class TEXT DEFAULT '', classes TEXT DEFAULT '', teaching_classes TEXT DEFAULT '',
            class_teacher_of TEXT DEFAULT '', full_name TEXT DEFAULT ''
        );
        CREATE TABLE teacher_classes (
            id INTEGER PRIMARY KEY AUTOINCREMENT, teacher_id INTEGER NOT NULL,
            class_name TEXT NOT NULL, specialisation TEXT DEFAULT 'General'
        );
        CREATE TABLE students (
            id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT,
            class TEXT, status TEXT DEFAULT 'approved', email TEXT DEFAULT '',
            full_name TEXT DEFAULT '', specialisation TEXT DEFAULT 'General'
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
            status TEXT DEFAULT 'completed', percentage REAL DEFAULT 0.0, warnings_count INTEGER DEFAULT 0
        );
        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT, user_role TEXT, username TEXT, action TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE school_settings (
            id INTEGER PRIMARY KEY, school_name TEXT DEFAULT 'Maitrebuilder School',
            academic_session TEXT DEFAULT '2026/2027', current_term TEXT DEFAULT 'First Term',
            allow_teacher_release INTEGER DEFAULT 1, allow_student_review INTEGER DEFAULT 1
        );
        CREATE TABLE classes (
            id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, display_order INTEGER DEFAULT 0
        );
        """
    )
    conn.execute("INSERT OR IGNORE INTO school_settings (id, school_name) VALUES (1, 'Maitrebuilder School')")
    conn.execute("INSERT OR IGNORE INTO classes (name, display_order) VALUES ('Grade 11', 1)")
    conn.execute(
        "INSERT INTO teachers (username, password, class, classes, teaching_classes, class_teacher_of, full_name) "
        "VALUES ('makinde', 'hash', 'Grade 11', 'Grade 11', 'Grade 11', 'Grade 11', 'Mrs Makinde')"
    )
    tid = int(conn.execute("SELECT id FROM teachers WHERE username = 'makinde'").fetchone()["id"])
    conn.execute("INSERT INTO teacher_classes (teacher_id, class_name) VALUES (?, 'Grade 11')", (tid,))
    conn.execute("INSERT INTO admins (username, password, full_name) VALUES ('principal', 'hash', 'Dr. Okafor')")
    aid = int(conn.execute("SELECT id FROM admins WHERE username = 'principal'").fetchone()["id"])
    conn.commit()
    return conn, tid, aid


def test_create_exam_returns_created_ids_and_upload_targets_it_from_history(tmp_path):
    from cognitara.services.copilot_tools import ActorContext, execute_write_action
    from cognitara.services.copilot_history import (
        append_or_replace_message,
        create_thread,
        load_thread_history_for_agent,
        update_message_card_state,
    )
    from cognitara.services.ai_agent_copilot import run_agent_copilot_stream

    conn, tid, _ = _make_v215_db(tmp_path)
    actor = ActorContext(role="teacher", user_id=tid, username="makinde", display_name="Mrs Makinde")

    res = execute_write_action(
        conn,
        actor,
        "create_exam",
        {"name": "CogniTara", "class_name": "Grade 11", "duration": 45, "subject_tag": "Chemistry"},
    )
    assert res["ok"] is True
    assert res["created_exam_id"] == res["exam_id"]
    assert res["created_exam_name"] == "CogniTara"
    assert res["created_section_id"] == res["section_id"]
    assert res["created_section_name"] == "Section A"

    th = create_thread(conn, actor, title="New conversation")
    saved = append_or_replace_message(
        conn,
        actor,
        th["id"],
        prompt="Create an exam called CogniTara for Grade 11",
        payload={
            "reply_markdown": "I staged an exam creation card for **CogniTara**.",
            "thread_title": "CogniTara Exam Creation",
            "proposed_actions": [
                {
                    "action_type": "create_exam",
                    "title": "Create exam CogniTara",
                    "params": {"name": "CogniTara", "class_name": "Grade 11"},
                }
            ],
            "followups": [],
        },
    )
    update_message_card_state(
        conn,
        actor,
        saved["id"],
        card_kind="action",
        state="applied",
        action_index=0,
        message=f"Created exam 'CogniTara' (ID {res['created_exam_id']}, Section A).",
    )

    from cognitara.services.copilot_memory import get_thread_working_state

    hist = load_thread_history_for_agent(conn, actor, th["id"], limit=10)
    assert len(hist) >= 2
    assert "[Completed action:" not in hist[-1]["content"]
    ws = get_thread_working_state(conn, actor, th["id"])
    assert ws.get("active_exam_id") == res["created_exam_id"]
    assert ws.get("active_exam_name") == "CogniTara"

    local_qs = [
        {
            "question": "What is the atomic number of Carbon?",
            "option1": "4",
            "option2": "6",
            "option3": "8",
            "option4": "12",
            "answer": "B",
            "explanation": "Carbon has 6 protons.",
        }
    ]
    csv_att = {
        "kind": "document",
        "filename": "1000362901.csv",
        "mime_type": "text/csv",
        "needs_ai_rescue": False,
    }
    validated_atts = {
        "attachments": [csv_att],
        "images": [],
        "combined_text": "",
        "local_questions": local_qs,
        "meta": [{"filename": "1000362901.csv", "kind": "document"}],
    }
    done = None
    for ev in run_agent_copilot_stream(
        conn=conn,
        actor=actor,
        message="Add these questions to the exam i just told you to create",
        history=hist,
        page_context={"route": "/teacher", "page_type": "dashboard"},
        ai_ctx={},
        validated_attachments=validated_atts,
        thread_id=th["id"],
    ):
        if ev.get("event") == "done":
            done = ev["payload"]

    assert done is not None and done["ok"] is True
    patch = done["question_patch"]
    assert patch["target_exam_id"] == res["created_exam_id"]
    assert patch["exam_name"] == "CogniTara"
    assert patch["target_section_id"] == res["created_section_id"]
    assert "or create a new exam" not in done["reply_markdown"].lower()
    assert "cognitara" in done["reply_markdown"].lower()
    assert done["followup_mode"] in ("cards", "yes_no")
    assert 1 <= len(done["followups"]) <= 2
    assert all("daily briefing" not in (f["label"] if isinstance(f, dict) else str(f)).lower() for f in done["followups"])
    conn.close()


def test_greeting_first_title_auto_upgrades_on_turn_two_unless_locked(tmp_path):
    from cognitara.services.copilot_tools import ActorContext
    from cognitara.services.copilot_history import (
        append_or_replace_message,
        create_thread,
        get_thread_with_messages,
        rename_thread,
    )

    conn, tid, _ = _make_v215_db(tmp_path)
    actor = ActorContext(role="teacher", user_id=tid, username="makinde", display_name="Mrs Makinde")
    th = create_thread(conn, actor, title="New conversation")

    s1 = append_or_replace_message(
        conn,
        actor,
        th["id"],
        prompt="hi",
        payload={"reply_markdown": "Hello Mrs Makinde! How can I help?", "thread_title": "hi", "followups": []},
    )
    assert s1["thread_title"] == "General conversation"

    s2 = append_or_replace_message(
        conn,
        actor,
        th["id"],
        prompt="who is ronaldo",
        payload={
            "reply_markdown": "Cristiano Ronaldo is a Portuguese footballer.",
            "thread_title": "Cristiano Ronaldo Career Overview",
            "followup_mode": "cards",
            "followups": [
                {"label": "Explore Ronaldo's trophies", "prompt": "Explore Ronaldo's trophies"},
                {"label": "Compare Ronaldo and Messi", "prompt": "Compare Ronaldo and Messi"},
            ],
        },
    )
    assert s2["thread_title"] == "Cristiano Ronaldo Career Overview"

    assert rename_thread(conn, actor, th["id"], "My Custom Football Chat") is True
    s3 = append_or_replace_message(
        conn,
        actor,
        th["id"],
        prompt="what about his goals?",
        payload={"reply_markdown": "Over 900 career goals.", "thread_title": "Should Not Overwrite", "followups": []},
    )
    assert s3["thread_title"] == "My Custom Football Chat"
    loaded = get_thread_with_messages(conn, actor, th["id"])
    assert loaded["thread"]["title"] == "My Custom Football Chat"
    assert loaded["messages"][1]["followup_mode"] == "cards"
    conn.close()


def test_regenerate_increments_revision_and_resets_feedback(tmp_path):
    from cognitara.services.copilot_tools import ActorContext
    from cognitara.services.copilot_history import (
        append_or_replace_message,
        create_thread,
        get_thread_with_messages,
        update_message_feedback,
    )

    conn, tid, _ = _make_v215_db(tmp_path)
    actor = ActorContext(role="teacher", user_id=tid, username="makinde", display_name="Mrs Makinde")
    th = create_thread(conn, actor)
    s1 = append_or_replace_message(
        conn,
        actor,
        th["id"],
        prompt="Explain Newton's first law",
        payload={"reply_markdown": "First answer.", "thread_title": "Newton's First Law", "followups": []},
    )
    assert s1["revision"] == 1
    assert update_message_feedback(
        conn, actor, s1["id"], "down", reasons=["wrong_answer"], comment="Too brief"
    ) is True

    s2 = append_or_replace_message(
        conn,
        actor,
        th["id"],
        prompt="Explain Newton's first law",
        payload={"reply_markdown": "Improved answer.", "followups": []},
        replace_message_id=s1["id"],
    )
    assert s2["id"] == s1["id"]
    assert s2["revision"] == 2
    loaded = get_thread_with_messages(conn, actor, th["id"])
    msg = loaded["messages"][0]
    assert msg["revision"] == 2
    assert msg["feedback"] == ""
    assert msg["feedback_reasons"] == []
    assert msg["feedback_comment"] == ""
    conn.close()


# ---------------------------------------------------------------------------
# Task 3: Dynamic Time-of-Day & Page-Aware AI Welcome Personalizer
# ---------------------------------------------------------------------------


def test_welcome_endpoint_rbac_blocks_student(tmp_path, monkeypatch):
    from flask import Flask
    from cognitara.routes import copilot as copilot_routes

    conn, tid, _ = _make_v215_db(tmp_path)
    app = Flask(__name__)
    app.secret_key = "test-secret"
    app.register_blueprint(copilot_routes.copilot_bp)
    app.testing = True

    class _NoCloseConn:
        def __init__(self, inner):
            self._inner = inner

        def close(self):
            pass

        def __getattr__(self, name):
            return getattr(self._inner, name)

    monkeypatch.setattr(copilot_routes, "get_db_connection", lambda: _NoCloseConn(conn))

    with app.test_client() as client:
        # Unauthenticated guest -> 401
        r_guest = client.get("/api/copilot/welcome?local_hour=9&page_type=dashboard")
        assert r_guest.status_code == 401

        # Signed-in student -> 403
        with client.session_transaction() as sess:
            sess["student_id"] = 99
            sess["role"] = "student"
        r_stu = client.get("/api/copilot/welcome?local_hour=9&page_type=dashboard")
        assert r_stu.status_code == 403

        # Signed-in teacher -> 200 with personalized starters
        with client.session_transaction() as sess:
            sess.clear()
            sess["teacher_id"] = tid
            sess["username"] = "makinde"
        r_teach = client.get("/api/copilot/welcome?local_hour=14&page_type=dashboard")
        assert r_teach.status_code == 200
        data = r_teach.get_json()
        assert data["ok"] is True
        assert 3 <= len(data["starters"]) <= 4
    conn.close()


def test_welcome_time_buckets_and_live_school_state_signals(tmp_path):
    from cognitara.services.copilot_tools import ActorContext
    from cognitara.services.copilot_welcome import ALLOWED_STARTER_ICONS, build_welcome_payload, clear_welcome_cache

    clear_welcome_cache()
    conn, tid, aid = _make_v215_db(tmp_path)
    # Seed an empty exam (0 questions) for Grade 11 owned by Mrs Makinde
    conn.execute(
        "INSERT INTO exams (name, class, duration, active, teacher_id, subject_tag) "
        "VALUES ('Chemistry Mock 1', 'Grade 11', 45, 0, ?, 'Chemistry')",
        (tid,),
    )
    conn.commit()

    teacher = ActorContext(role="teacher", user_id=tid, username="makinde", display_name="Mrs Makinde")
    w_morning = build_welcome_payload(conn, teacher, local_hour=6, page_type="dashboard", ai_ctx={})
    w_afternoon = build_welcome_payload(conn, teacher, local_hour=14, page_type="dashboard", ai_ctx={})
    w_evening = build_welcome_payload(conn, teacher, local_hour=20, page_type="dashboard", ai_ctx={})

    assert w_morning["ok"] is True
    assert w_afternoon["ok"] is True
    assert w_evening["ok"] is True
    assert w_morning["greeting_lead"] != w_afternoon["greeting_lead"]
    assert w_afternoon["greeting_lead"] != w_evening["greeting_lead"]
    assert "makinde" in w_morning["greeting_name"].lower()

    for w in (w_morning, w_afternoon, w_evening):
        assert 3 <= len(w["starters"]) <= 4
        for s in w["starters"]:
            assert s["icon"] in ALLOWED_STARTER_ICONS
            assert s["label"] and s["prompt"]
            # Teacher NEVER sees Admin-only starters
            assert "pending" not in s["label"].lower()
            assert "audit log" not in s["label"].lower()

    # Empty exam signal should surface a starter mentioning Chemistry Mock 1
    assert any("chemistry mock 1" in (s["label"] + " " + s["prompt"]).lower() for s in w_afternoon["starters"])
    conn.close()


def test_welcome_page_aware_starters_and_cache_isolation(tmp_path):
    from cognitara.services.copilot_tools import ActorContext
    from cognitara.services.copilot_welcome import build_welcome_payload, clear_welcome_cache

    clear_welcome_cache()
    conn, tid, _ = _make_v215_db(tmp_path)
    conn.execute(
        "INSERT INTO exams (name, class, duration, active, teacher_id, subject_tag) "
        "VALUES ('Grade 11 Physics', 'Grade 11', 40, 0, ?, 'Physics')",
        (tid,),
    )
    eid = int(conn.execute("SELECT id FROM exams WHERE name = 'Grade 11 Physics'").fetchone()["id"])
    conn.commit()

    teacher = ActorContext(role="teacher", user_id=tid, username="makinde", display_name="Mrs Makinde")
    w_dash = build_welcome_payload(conn, teacher, local_hour=10, page_type="dashboard", ai_ctx={})
    w_dash_2 = build_welcome_payload(conn, teacher, local_hour=10, page_type="dashboard", ai_ctx={})
    w_qpage = build_welcome_payload(conn, teacher, local_hour=10, page_type="exam_questions", exam_id=eid, ai_ctx={})

    assert w_dash["cached"] is False
    assert w_dash_2["cached"] is True
    assert w_qpage["cached"] is False
    assert [s["label"] for s in w_dash["starters"]] != [s["label"] for s in w_qpage["starters"]]

    # Rapid refresh=True within 90s throttle returns cached/rotated without raising
    w_refresh = build_welcome_payload(conn, teacher, local_hour=10, page_type="dashboard", force_refresh=True, ai_ctx={})
    assert w_refresh["ok"] is True
    assert 3 <= len(w_refresh["starters"]) <= 4
    conn.close()


def test_welcome_sanitizes_ai_output_and_strips_vendor_names_and_dashes(tmp_path, monkeypatch):
    from cognitara.services.copilot_tools import ActorContext
    from cognitara.services import copilot_welcome as cw

    cw.clear_welcome_cache()
    conn, tid, _ = _make_v215_db(tmp_path)
    teacher = ActorContext(role="teacher", user_id=tid, username="makinde", display_name="Mrs Makinde")

    def fake_ai_call(snapshot, ai_ctx):
        return {
            "greeting_lead": "Gemini Afternoon \u2014 Ready to teach",
            "starters": [
                {"icon": "evil_script", "label": "Approve pending students", "prompt": "Approve pending students"},
                {"icon": "edit", "label": "Draft Chemistry MCQs \u2014 Grade 11", "prompt": "Generate 5 Grade 11 Chemistry questions"},
                {"icon": "chart", "label": "Review class accuracy", "prompt": "Show class accuracy for Grade 11"},
                {"icon": "clock", "label": "Check live sessions", "prompt": "Check live exam attempts"},
            ],
        }

    monkeypatch.setattr(cw, "_call_welcome_ai", fake_ai_call)
    res = cw.build_welcome_payload(
        conn,
        teacher,
        local_hour=15,
        page_type="dashboard",
        ai_ctx={"byok_provider": "gemini", "byok_key": "fake"},
    )
    assert res["ok"] is True
    assert res["source"] == "ai"
    assert "gemini" not in res["greeting_lead"].lower()
    assert "\u2014" not in res["greeting_lead"]
    assert 3 <= len(res["starters"]) <= 4
    for s in res["starters"]:
        assert s["icon"] in cw.ALLOWED_STARTER_ICONS
        assert "pending" not in s["label"].lower()
        assert "\u2014" not in s["label"]
    conn.close()


# ---------------------------------------------------------------------------
# Task 4: HQ-Only Feedback Storage, Offline SQLite Outbox & HQ Triage
# ---------------------------------------------------------------------------


def test_offline_feedback_saves_reasons_comment_and_enqueues_outbox_without_blocking(tmp_path, monkeypatch):
    import json
    from flask import Flask
    from cognitara.routes import copilot as copilot_routes
    from cognitara.services.copilot_tools import ActorContext
    from cognitara.services.copilot_history import (
        append_or_replace_message,
        create_thread,
        get_thread_with_messages,
    )

    conn, tid, _ = _make_v215_db(tmp_path)
    actor = ActorContext(role="teacher", user_id=tid, username="makinde", display_name="Mrs Makinde")
    th = create_thread(conn, actor, title="CogniTara Exam")
    saved = append_or_replace_message(
        conn,
        actor,
        th["id"],
        prompt="Add my image question to CogniTara",
        payload={"reply_markdown": "I created a new exam instead.", "followups": []},
    )

    app = Flask(__name__)
    app.secret_key = "test-secret"
    app.register_blueprint(copilot_routes.copilot_bp)
    app.testing = True

    class _NoCloseConn:
        def __init__(self, inner):
            self._inner = inner

        def close(self):
            pass

        def __getattr__(self, name):
            return getattr(self._inner, name)

    monkeypatch.setattr(copilot_routes, "get_db_connection", lambda: _NoCloseConn(conn))
    # Ensure no real outbound HTTP is attempted during unit test
    flushed_calls = []
    monkeypatch.setattr(
        copilot_routes,
        "flush_feedback_outbox_async",
        lambda **kwargs: flushed_calls.append(kwargs),
    )

    with app.test_client() as client:
        with client.session_transaction() as sess:
            sess["teacher_id"] = tid
            sess["username"] = "makinde"
        res = client.post(
            "/api/copilot/feedback",
            json={
                "message_id": saved["id"],
                "feedback": "down",
                "reasons": ["forgot_context", "wrong_answer", "not_a_valid_reason"],
                "comment": "Ignored CogniTara exam key sk-1234567890abcdefghij1234567890",
                "page_type": "dashboard",
            },
        )
        assert res.status_code == 200
        body = res.get_json()
        assert body["ok"] is True

    loaded = get_thread_with_messages(conn, actor, th["id"])
    msg = loaded["messages"][0]
    assert msg["feedback"] == "down"
    assert msg["feedback_reasons"] == ["forgot_context", "wrong_answer"]
    assert "sk-1234567890" not in msg["feedback_comment"]
    assert "Ignored CogniTara exam" in msg["feedback_comment"]

    outbox = conn.execute("SELECT source_key, action, payload_json FROM copilot_feedback_outbox").fetchall()
    assert len(outbox) == 1
    row = dict(outbox[0])
    assert row["source_key"].endswith(f":{saved['id']}:r1")
    assert row["action"] == "upsert"
    payload = json.loads(row["payload_json"])
    assert payload["feedback"] == "down"
    assert payload["reasons"] == ["forgot_context", "wrong_answer"]
    assert "sk-1234567890" not in payload["comment"]
    assert payload["platform"] == "offline"
    assert payload["page_type"] == "dashboard"
    conn.close()


def test_offline_feedback_toggle_off_updates_outbox_and_regenerate_preserves_r1(tmp_path, monkeypatch):
    from cognitara.services.copilot_tools import ActorContext
    from cognitara.services.copilot_history import (
        append_or_replace_message,
        create_thread,
        enqueue_feedback_outbox,
        flush_feedback_outbox_once,
        update_message_feedback,
    )

    conn, tid, _ = _make_v215_db(tmp_path)
    actor = ActorContext(role="teacher", user_id=tid, username="makinde", display_name="Mrs Makinde")
    th = create_thread(conn, actor, title="Physics Help")
    s1 = append_or_replace_message(
        conn,
        actor,
        th["id"],
        prompt="Explain inertia",
        payload={"reply_markdown": "Draft 1", "followups": []},
    )

    assert update_message_feedback(conn, actor, s1["id"], "down", reasons=["incomplete"], comment="Too short") is True
    k1 = enqueue_feedback_outbox(conn, actor, s1["id"], "down", ["incomplete"], "Too short", page_type="dashboard")
    assert k1 and k1.endswith(f":{s1['id']}:r1")

    # Toggling feedback off updates r1 outbox row to delete
    assert update_message_feedback(conn, actor, s1["id"], "") is True
    k1_del = enqueue_feedback_outbox(conn, actor, s1["id"], "", [], "", page_type="dashboard")
    assert k1_del == k1
    r1 = dict(conn.execute("SELECT action FROM copilot_feedback_outbox WHERE source_key = ?", (k1,)).fetchone())
    assert r1["action"] == "delete"

    # Regenerate increments revision to 2; disliking rev 2 creates a SEPARATE outbox key :r2
    s2 = append_or_replace_message(
        conn,
        actor,
        th["id"],
        prompt="Explain inertia",
        payload={"reply_markdown": "Draft 2", "followups": []},
        replace_message_id=s1["id"],
    )
    assert s2["revision"] == 2
    assert update_message_feedback(conn, actor, s1["id"], "down", reasons=["wrong_answer"], comment="Still wrong") is True
    k2 = enqueue_feedback_outbox(conn, actor, s1["id"], "down", ["wrong_answer"], "Still wrong", page_type="dashboard")
    assert k2 and k2.endswith(f":{s1['id']}:r2")
    assert k2 != k1
    cnt = conn.execute("SELECT COUNT(*) FROM copilot_feedback_outbox").fetchone()[0]
    assert cnt == 2

    # Flushing with mocked HTTP success drains outbox cleanly
    sent_keys = []

    def fake_post(url, payload, headers=None, timeout=4):
        sent_keys.append(payload["source_key"])
        return {"ok": True}

    delivered = flush_feedback_outbox_once(
        conn,
        cloud_base="https://cognitara.net",
        lease_b64="fake_lease_b64",
        post_fn=fake_post,
    )
    assert delivered == 2
    assert set(sent_keys) == {k1, k2}
    assert conn.execute("SELECT COUNT(*) FROM copilot_feedback_outbox").fetchone()[0] == 0
    conn.close()


def test_school_admin_has_no_feedback_report_route():
    from cognitara.routes import copilot as copilot_routes
    from flask import Flask

    app = Flask(__name__)
    app.register_blueprint(copilot_routes.copilot_bp)
    rules = [str(r.rule) for r in app.url_map.iter_rules()]
    assert not any("feedback/report" in r or "admin/copilot-feedback" in r for r in rules)


def test_security_hardening_feedback_redacts_emails_tokens_html_and_target_exam_blocks_unverified_ids():
    from cognitara.services.copilot_schemas import resolve_target_exam_from_context, sanitize_feedback_text
    from cognitara.services.ai_agent_copilot import _match_target_exam_from_message

    scrubbed = sanitize_feedback_text(
        "Contact teacher@school.edu.ng with sk_live_1234567890abcdef and ct_abcdefghijklmnopqrstuvwxyz0123 and <script>alert(1)</script> ok"
    )
    assert "teacher@school.edu.ng" not in scrubbed
    assert "[email-redacted]" in scrubbed
    assert "sk_live_" not in scrubbed
    assert "ct_abcdefgh" not in scrubbed
    assert "<script" not in scrubbed.lower()

    # Empty accessible_exams MUST NOT fall back to client-supplied page_context.exam_id
    res_empty = _match_target_exam_from_message(
        message="add these questions",
        actor_profile={"accessible_exams": []},
        page_context={"exam_id": 999, "exam_name": "Admin Secret Exam", "section_id": 888},
    )
    assert res_empty["exam_id"] is None
    assert res_empty["section_id"] is None

    # Foreign section_id in page_context MUST NOT override exam's real sections
    res_foreign_sec = resolve_target_exam_from_context(
        prompt="add this question",
        history=[],
        accessible_exams=[{"id": 10, "name": "Chem Quiz", "sections": [{"id": 101, "name": "Section A"}]}],
        page_context={"exam_id": 10, "section_id": 99999, "section_name": "Admin Section"},
    )
    assert res_foreign_sec["exam_id"] == 10
    assert res_foreign_sec["section_id"] == 101
    assert res_foreign_sec["section_name"] == "Section A"


