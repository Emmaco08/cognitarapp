"""Regression tests for all Senior Reviewer audit findings in CogniTara Copilot v2.17.0."""

from __future__ import annotations

import io
import json
import sqlite3
from pathlib import Path

from PIL import Image

from cognitara.services.copilot_diagrams import (
    render_stem_diagram_png_data_uri,
    validate_png_data_uri,
)
from cognitara.services.copilot_forensics import (
    _norm_letter,
    _resolve_correct_letter,
    run_class_remediation_plan,
)
from cognitara.services.copilot_schemas import build_app_knowledge_block
from cognitara.services.copilot_tools import ActorContext, execute_write_action

REPO_ROOT = Path(__file__).resolve().parents[1]


def _make_in_memory_db(tmp_path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(tmp_path / "review_fixes.db"))
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT,
            full_name TEXT,
            class TEXT,
            teaching_classes TEXT,
            class_teacher_of TEXT
        );
        INSERT INTO teachers (id, username, full_name, class, teaching_classes, class_teacher_of)
        VALUES (1, 'makinde', 'Mrs Makinde', 'SS 2', 'SS 2, SS 3', 'SS 2');

        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            class TEXT NOT NULL,
            duration INTEGER DEFAULT 30,
            active INTEGER DEFAULT 0,
            deactivated INTEGER DEFAULT 0,
            subject_tag TEXT DEFAULT '',
            teacher_id INTEGER
        );
        CREATE TABLE exam_sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER NOT NULL,
            section_name TEXT NOT NULL,
            section_order INTEGER DEFAULT 1
        );
        CREATE TABLE questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER NOT NULL,
            section_id INTEGER,
            question TEXT NOT NULL,
            option1 TEXT,
            option2 TEXT,
            option3 TEXT,
            option4 TEXT,
            answer TEXT,
            explanation TEXT DEFAULT '',
            mandatory INTEGER DEFAULT 0,
            image TEXT DEFAULT '',
            image_data TEXT DEFAULT ''
        );
        CREATE TABLE students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            username TEXT NOT NULL,
            class TEXT NOT NULL,
            specialisation TEXT DEFAULT '',
            status TEXT DEFAULT 'approved',
            active INTEGER DEFAULT 1
        );
        CREATE TABLE exam_attempts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            exam_id INTEGER NOT NULL,
            score REAL DEFAULT 0,
            total_questions INTEGER DEFAULT 0,
            percentage REAL DEFAULT 0,
            submitted INTEGER DEFAULT 1,
            answers_json TEXT DEFAULT '{}',
            submitted_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE exam_question_responses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER NOT NULL,
            student_id INTEGER NOT NULL,
            question_id INTEGER NOT NULL,
            user_answer TEXT,
            is_correct INTEGER DEFAULT 0
        );
        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_type TEXT,
            username TEXT,
            action TEXT,
            details TEXT,
            timestamp TEXT
        );
        """
    )
    conn.commit()
    return conn


def test_c1_portal_sync_tenant_guard_and_isolation():
    sync_src = (REPO_ROOT / "web" / "lib" / "portal-sync.ts").read_text(encoding="utf-8")
    assert "WHERE portal_copilot_memories.school_id = ${schoolId}::uuid" in sync_src
    assert "WHERE portal_copilot_school_playbooks.school_id = ${schoolId}::uuid" in sync_src
    assert "WHERE portal_copilot_saved_prompts.school_id = ${schoolId}::uuid" in sync_src
    assert "toSyncUuid(r.id, schoolId)" in sync_src


def test_c2_strict_domparser_svg_sanitizers_both_surfaces():
    js_src = (REPO_ROOT / "static" / "js" / "cognitara-ai-copilot.js").read_text(encoding="utf-8")
    tsx_src = (
        REPO_ROOT / "web" / "components" / "portal" / "GlobalCopilotDrawer.tsx"
    ).read_text(encoding="utf-8")

    for src in (js_src, tsx_src):
        assert "SAFE_SVG_TAGS" in src
        assert "SAFE_SVG_ATTRS" in src
        assert "DOMParser" in src
        assert "XMLSerializer" in src
        assert "replace(/<script" not in src


def test_i1_plan_card_normalization_both_stacks():
    py_route = (REPO_ROOT / "cognitara" / "routes" / "copilot.py").read_text(encoding="utf-8")
    ts_exec = (
        REPO_ROOT / "web" / "app" / "api" / "v1" / "ai" / "copilot-execute" / "route.ts"
    ).read_text(encoding="utf-8")
    ts_fb = (
        REPO_ROOT / "web" / "app" / "api" / "v1" / "ai" / "copilot-feedback" / "route.ts"
    ).read_text(encoding="utf-8")

    assert '"plan_card"' in py_route
    assert '"plan_card"' in ts_exec
    assert '"plan_card"' in ts_fb


def test_i2_comprehension_passage_schema_fields_both_surfaces():
    js_src = (REPO_ROOT / "static" / "js" / "cognitara-ai-copilot.js").read_text(encoding="utf-8")
    tsx_src = (
        REPO_ROOT / "web" / "components" / "portal" / "GlobalCopilotDrawer.tsx"
    ).read_text(encoding="utf-8")

    assert "qp.passage_group.group_name" in js_src
    assert "qp.passage_group.group_content" in js_src
    assert "qp.passage_group.group_name" in tsx_src
    assert "qp.passage_group.group_content" in tsx_src


def test_i3_forensics_option_text_matching_never_takes_first_char(tmp_path: Path):
    q_row = {
        "id": 101,
        "question": "Which gas is absorbed during photosynthesis?",
        "option1": "Carbon dioxide",
        "option2": "Oxygen",
        "option3": "Nitrogen",
        "option4": "Argon",
        "answer": "Carbon dioxide",
    }
    # 'Carbon dioxide' starts with 'C', but it is Option A!
    assert _norm_letter("Carbon dioxide", q_row) == "A"
    assert _norm_letter("Oxygen", q_row) == "B"
    assert _norm_letter("Argon", q_row) == "D"
    assert _norm_letter("Unknown gas", q_row) == ""
    assert _resolve_correct_letter(q_row) == "A"

    # End-to-end remediation scan with full-text answers in exam_question_responses
    conn = _make_in_memory_db(tmp_path)
    conn.execute("INSERT INTO exams (id, name, class, active, teacher_id) VALUES (1, 'Biology', 'SS 2', 1, 1)")
    conn.execute("INSERT INTO exam_sections (id, exam_id, section_name) VALUES (10, 1, 'Section A')")
    conn.execute(
        "INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer) "
        "VALUES (101, 1, 10, 'Which gas is absorbed during photosynthesis?', 'Carbon dioxide', 'Oxygen', 'Nitrogen', 'Argon', 'Carbon dioxide')"
    )
    conn.execute("INSERT INTO students (id, full_name, username, class) VALUES (1, 'Ada', 'ada', 'SS 2')")
    conn.execute("INSERT INTO students (id, full_name, username, class) VALUES (2, 'Bola', 'bola', 'SS 2')")
    conn.execute("INSERT INTO students (id, full_name, username, class) VALUES (3, 'Chidi', 'chidi', 'SS 2')")
    conn.execute(
        "INSERT INTO exam_question_responses (exam_id, student_id, question_id, user_answer, is_correct) "
        "VALUES (1, 1, 101, 'Carbon dioxide', 1), (1, 2, 101, 'Oxygen', 0), (1, 3, 101, 'Oxygen', 0)"
    )
    conn.commit()

    exam_row = dict(conn.execute("SELECT * FROM exams WHERE id = 1").fetchone())
    plan = run_class_remediation_plan(conn, exam_row)
    top_missed = plan["top_missed_items"]
    assert len(top_missed) == 1
    assert top_missed[0]["correct_option"] == "A"
    assert top_missed[0]["dominant_wrong_option"] == "B"
    assert top_missed[0]["dominant_wrong_text"] == "Oxygen"


def test_i4_reteach_sheet_normalizers_present():
    js_src = (REPO_ROOT / "static" / "js" / "cognitara-ai-copilot.js").read_text(encoding="utf-8")
    tsx_src = (
        REPO_ROOT / "web" / "components" / "portal" / "GlobalCopilotDrawer.tsx"
    ).read_text(encoding="utf-8")

    for src in (js_src, tsx_src):
        assert "normalizeReteachTiers" in src
        assert "normalizeReteachItems" in src
        assert "needs_reteach" in src
        assert "top_missed_items" in src


def test_i5_ts_v2_tool_registry_parity():
    ts_v2 = (REPO_ROOT / "web" / "lib" / "copilot-tools-v2.ts").read_text(encoding="utf-8")
    assert '"get_student_progression"' in ts_v2
    assert '"get_school_settings"' in ts_v2
    assert '"reset_attempt_warnings"' in ts_v2
    assert '"get_school_settings_summary"' not in ts_v2


def test_i6_five_photo_limit_across_all_four_sites():
    py_ai = (REPO_ROOT / "cognitara" / "services" / "ai_agent_copilot.py").read_text(encoding="utf-8")
    ts_chat = (
        REPO_ROOT / "web" / "app" / "api" / "v1" / "ai" / "copilot-chat" / "route.ts"
    ).read_text(encoding="utf-8")
    tsx_drawer = (
        REPO_ROOT / "web" / "components" / "portal" / "GlobalCopilotDrawer.tsx"
    ).read_text(encoding="utf-8")

    assert "[:3]" not in py_ai.split("img_budget")[0][-250:]
    assert ".slice(0, 5)" in ts_chat
    assert "imagesForAi || []).slice(0, 5)" in tsx_drawer


def test_i7_plan_rollback_on_prev_section_error(tmp_path: Path):
    conn = _make_in_memory_db(tmp_path)
    actor = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")

    # Step 1 creates an exam (succeeds), Step 2 references '$prev_section' which doesn't exist -> must roll back Step 1!
    try:
        execute_write_action(
            conn,
            actor,
            "execute_plan",
            {
                "title": "Rollback test plan",
                "steps": [
                    {"action_type": "create_exam", "params": {"name": "Temp Physics", "class_name": "SS 2"}},
                    {
                        "action_type": "rename_exam_section",
                        "params": {"exam_id": "$prev_exam", "section_id": "$prev_section", "new_name": "Part II"},
                    },
                ],
            },
        )
        raise AssertionError("Expected Step 2 failure to raise ValueError after rolling back Step 1")
    except ValueError as exc:
        assert "rolled back" in str(exc).lower()

    remaining = conn.execute("SELECT COUNT(*) FROM exams WHERE name = 'Temp Physics'").fetchone()[0]
    assert remaining == 0


def test_i8_attach_question_diagram_undo_restores_image_data(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("COGNITARA_STATIC_IMAGES_DIR", str(tmp_path / "imgs"))
    conn = _make_in_memory_db(tmp_path)
    conn.execute("INSERT INTO exams (id, name, class, active, teacher_id) VALUES (1, 'Physics', 'SS 2', 1, 1)")
    conn.execute("INSERT INTO exam_sections (id, exam_id, section_name) VALUES (10, 1, 'Section A')")
    conn.execute(
        "INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer, image, image_data) "
        "VALUES (55, 1, 10, 'Find hypotenuse', '3', '4', '5', '6', 'C', '', '')"
    )
    conn.commit()

    actor = ActorContext(role="teacher", user_id=1, username="makinde", display_name="Mrs Makinde")
    res = execute_write_action(
        conn,
        actor,
        "attach_question_diagram",
        {
            "exam_id": 1,
            "question_id": 55,
            "diagram_type": "geometry_triangle",
            "title": "Right Triangle",
            "spec": {"vertices": ["A", "B", "C"], "sides": ["3", "4", "5"], "right_angle": True},
        },
    )
    assert res["ok"] is True
    assert res.get("undo_payload")

    row_after = conn.execute("SELECT image, image_data FROM questions WHERE id = 55").fetchone()
    assert row_after["image"].startswith("copilot_diag_")
    assert row_after["image_data"].startswith("data:image/png;base64,")

    # Now undo and verify BOTH image AND image_data are restored back to empty string!
    undo_res = execute_write_action(
        conn,
        actor,
        "attach_question_diagram",
        {},
        undo=True,
        undo_payload=res["undo_payload"],
    )
    assert undo_res["ok"] is True
    row_undone = conn.execute("SELECT image, image_data FROM questions WHERE id = 55").fetchone()
    assert row_undone["image"] == ""
    assert row_undone["image_data"] == ""


def test_m2_pillow_bar_histogram_and_circuit_diagrams():
    bar_uri = render_stem_diagram_png_data_uri(
        "bar_histogram",
        "Score Distribution",
        {"bars": [{"label": "0-49", "value": 4}, {"label": "50-69", "value": 9}, {"label": "70+", "value": 12}]},
    )
    circ_uri = render_stem_diagram_png_data_uri(
        "circuit_series_parallel",
        "Series Circuit",
        {"voltage": "12V", "resistors": ["4 ohm", "6 ohm"]},
    )
    bar_bytes = validate_png_data_uri(bar_uri)
    circ_bytes = validate_png_data_uri(circ_uri)
    assert len(bar_bytes) > 500
    assert len(circ_bytes) > 500
    assert bar_bytes != circ_bytes

    im_bar = Image.open(io.BytesIO(bar_bytes))
    im_circ = Image.open(io.BytesIO(circ_bytes))
    assert im_bar.size == (720, 440)
    assert im_circ.size == (720, 440)


def test_m3_offline_teacher_route_catalog_includes_import_exam():
    catalog = build_app_knowledge_block("teacher", "offline")
    assert "/teacher/import_exam" in catalog


def test_m4_promote_students_retain_and_graduate_wording(tmp_path: Path):
    conn = _make_in_memory_db(tmp_path)
    conn.execute("INSERT INTO students (id, full_name, username, class) VALUES (1, 'Amina Bello', 'amina', 'SS 2')")
    conn.execute("INSERT INTO students (id, full_name, username, class) VALUES (2, 'Tunde Obi', 'tunde', 'SS 3')")
    conn.commit()

    actor = ActorContext(role="admin", user_id=1, username="admin", display_name="Principal")
    r_ret = execute_write_action(
        conn,
        actor,
        "promote_students",
        {"student_ids": [1], "from_class": "SS 2", "action": "retain"},
    )
    assert r_ret["ok"] is True
    assert "Retained" in r_ret["message"]
    assert "Promoted" not in r_ret["message"]

    r_grad = execute_write_action(
        conn,
        actor,
        "promote_students",
        {"student_ids": [2], "from_class": "SS 3", "action": "graduate"},
    )
    assert r_grad["ok"] is True
    assert "Graduated" in r_grad["message"]
    assert "Promoted" not in r_grad["message"]
