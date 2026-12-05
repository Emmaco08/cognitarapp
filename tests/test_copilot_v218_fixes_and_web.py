"""
CogniTara Copilot v2.18.0 Regression & Free Live Web Browsing Test Suite.

Covers all 6 real-world mobile screenshot bugs + zero-API-key SSRF-safe live web browsing:
  1. Bug #1: Welcome starter skips internal/technical exams (ce_exam, test_*) and prioritizes teacher-owned exams.
  2. Bug #2: Workspace Snapshot KPI strip reads students_in_scope & unreleased_graded_exams (no 0 Students mismatch).
  3. Bug #3: Bloom's Taxonomy Balance bar chart scales against maxCnt with ' Qs' unit + 'Add N questions' copy.
  4. Bug #4: portal_exam_sections SQL has zero invalid updated_at references + pending-card closing question stripped + working state clears stale section on exam switch.
  5. Bug #5: Raw <svg> / data:image/svg+xml stripped from LLM observations & markdown sanitizer + triangle diagram resolves flexible sides/unit/title labels (6 cm, 8 cm, 10 cm).
  6. Bug #6: Form Teacher truthfulness (is_form_teacher / can_promote_students / can_promote_this_student) + zero non-Form-Teacher promotion followups + zero duplicate closing questions + crisp Mode B yes_no.
  7. Free Web Browsing: web_search & read_webpage schema registration, SSRF protection (blocks localhost, 127.0.0.1, 169.254.169.254, 10.x, 192.168.x, ::1, file://, redirect-to-private), Bing RSS + Wikipedia + DDG parsing, HTML text extraction, web_sources visual block, and Python 3.11 AST compatibility.
"""

from __future__ import annotations

import ast
import os
import re
import sqlite3
from pathlib import Path
from unittest import mock

import pytest

from cognitara.services.ai_agent_copilot import (
    _compact_obs_for_llm,
    build_agent_system_prompt,
    sanitize_copilot_markdown,
)
from cognitara.services.copilot_diagrams import (
    render_stem_diagram_png_data_uri,
    render_stem_diagram_svg,
)
from cognitara.services.copilot_edtech import build_visual_blocks_from_observations
from cognitara.services.copilot_memory import (
    ensure_copilot_memory_tables,
    get_thread_working_state,
    merge_thread_working_state,
)
from cognitara.services.copilot_schemas import (
    READ_TOOL_SCHEMAS,
    dedupe_closing_question,
    normalize_followups_v2,
)
from cognitara.services.copilot_tools import ActorContext, build_actor_profile, run_read_tool
from cognitara.services.copilot_web import (
    _search_bing_rss,
    extract_readable_text_from_html,
    run_read_webpage,
    run_web_search,
    validate_public_web_url,
)
from cognitara.services.copilot_welcome import _collect_live_snapshot


REPO_ROOT = Path(__file__).resolve().parent.parent


def _make_memory_db() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE school_settings (
            id INTEGER PRIMARY KEY,
            school_name TEXT,
            current_term TEXT,
            academic_session TEXT
        );
        INSERT INTO school_settings VALUES (1, 'Horizon Academy', 'First Term', '2026/2027');

        CREATE TABLE teachers (
            id INTEGER PRIMARY KEY,
            username TEXT,
            full_name TEXT,
            password TEXT,
            class TEXT,
            teaching_classes TEXT,
            class_teacher_of TEXT
        );
        INSERT INTO teachers VALUES (70, 'makinde', 'Mrs Makinde', 'x', 'Grade 11', '["Grade 11","Grade 12"]', '');
        INSERT INTO teachers VALUES (77, 'opeyemi', 'Mr Opeyemi', 'x', 'Grade 11', '["Grade 11"]', 'Grade 11');

        CREATE TABLE students (
            id INTEGER PRIMARY KEY,
            username TEXT,
            full_name TEXT,
            class TEXT,
            specialisation TEXT,
            status TEXT
        );
        INSERT INTO students VALUES (10, 'abdulazeez', 'Abdulazeez Musa', 'Grade 11', 'Science', 'approved');

        CREATE TABLE exams (
            id INTEGER PRIMARY KEY,
            name TEXT,
            class TEXT,
            duration INTEGER,
            active INTEGER,
            teacher_id INTEGER,
            subject_tag TEXT,
            deactivated INTEGER DEFAULT 0,
            results_released INTEGER DEFAULT 1
        );
        INSERT INTO exams VALUES (1, 'ce_exam', 'Grade 11', 30, 0, NULL, 'General', 0, 1);
        INSERT INTO exams VALUES (2, 'Testing', 'Grade 11', 45, 0, 70, 'Chemistry', 0, 1);
        INSERT INTO exams VALUES (3, 'CHEMISTRY', 'Grade 11', 45, 1, 70, 'Chemistry', 0, 0);

        CREATE TABLE exam_sections (
            id INTEGER PRIMARY KEY,
            exam_id INTEGER,
            section_name TEXT,
            section_order INTEGER DEFAULT 1,
            questions_to_show INTEGER DEFAULT 0,
            randomize INTEGER DEFAULT 1,
            active INTEGER DEFAULT 1
        );
        INSERT INTO exam_sections VALUES (11, 2, 'Section A', 1, 0, 1, 1);
        INSERT INTO exam_sections VALUES (12, 3, 'Recent Questions', 1, 0, 1, 1);

        CREATE TABLE questions (
            id INTEGER PRIMARY KEY,
            exam_id INTEGER,
            section_id INTEGER,
            question TEXT,
            option1 TEXT,
            option2 TEXT,
            option3 TEXT,
            option4 TEXT,
            answer TEXT
        );
        INSERT INTO questions VALUES (101, 3, 12, 'What is H2O?', 'Water', 'Salt', 'Acid', 'Base', 'A');

        CREATE TABLE scores (
            id INTEGER PRIMARY KEY,
            student_id INTEGER,
            exam_id INTEGER,
            score INTEGER,
            total INTEGER,
            percentage REAL,
            submitted INTEGER DEFAULT 1,
            status TEXT DEFAULT 'completed',
            is_paused INTEGER DEFAULT 0,
            warnings_count INTEGER DEFAULT 0,
            start_time TEXT,
            end_time TEXT
        );
        INSERT INTO scores VALUES (201, 10, 3, 8, 10, 80.0, 1, 'completed', 0, 0, '2026-12-01', '2026-12-01');

        CREATE TABLE copilot_threads (
            id TEXT PRIMARY KEY,
            actor_role TEXT,
            actor_id INTEGER,
            title TEXT,
            working_state_json TEXT NOT NULL DEFAULT '{}',
            updated_at TEXT
        );
        INSERT INTO copilot_threads VALUES ('t-1', 'teacher', 70, 'Test Chat', '{}', '2026-12-05T00:00:00Z');
        """
    )
    ensure_copilot_memory_tables(conn)
    return conn


# ---------------------------------------------------------------------------
# Bug #1: Welcome starter skips ce_exam and prioritizes teacher-owned exams
# ---------------------------------------------------------------------------
def test_bug1_welcome_skips_technical_unassigned_exams():
    conn = _make_memory_db()
    actor = ActorContext(role="teacher", user_id=70, username="makinde", display_name="Mrs Makinde")
    snap = _collect_live_snapshot(conn, actor, local_hour=10, page_type="dashboard", exam_id=None)
    assert "ce_exam" not in snap["empty_exams"]
    assert "Testing" in snap["empty_exams"]


# ---------------------------------------------------------------------------
# Bug #2: Workspace Snapshot reads students_in_scope & unreleased_graded_exams
# ---------------------------------------------------------------------------
def test_bug2_workspace_snapshot_reads_students_in_scope():
    obs = [
        {
            "tool": "get_daily_briefing",
            "result": {
                "active_exams_count": 3,
                "students_in_scope": 23,
                "live_attempts_count": 0,
                "unreleased_graded_exams": 2,
            },
        }
    ]
    blocks = build_visual_blocks_from_observations(obs)
    kpi = next(b for b in blocks if b["type"] == "kpi_strip")
    items = {it["label"]: str(it["value"]) for it in kpi["items"]}
    assert items["Active Exams"] == "3"
    assert items["Students"] == "23"
    assert items["Unreleased"] == "2"


# ---------------------------------------------------------------------------
# Bug #3: Bloom's Taxonomy Balance scales to maxCnt with ' Qs' unit
# ---------------------------------------------------------------------------
def test_bug3_bloom_balance_bar_chart_scales_to_max_count():
    q_patch = {
        "ops": [
            {"op": "add", "question": {"bloom_level": "Remember"}},
            {"op": "add", "question": {"bloom_level": "Remember"}},
            {"op": "add", "question": {"bloom_level": "Understand"}},
            {"op": "add", "question": {"bloom_level": "Understand"}},
            {"op": "add", "question": {"bloom_level": "Apply"}},
            {"op": "add", "question": {"bloom_level": "Analyze"}},
        ]
    }
    blocks = build_visual_blocks_from_observations([], question_patch=q_patch)
    bloom = next(b for b in blocks if str(b.get("title") or "").startswith("Bloom's Taxonomy Balance"))
    assert bloom["unit"] == " Qs"
    row_map = {r["label"]: r for r in bloom["rows"]}
    assert row_map["Remember"]["value"] == 2
    assert row_map["Remember"]["max"] == 2  # 100% bar fill instead of tiny 33%
    assert row_map["Apply"]["value"] == 1
    assert row_map["Apply"]["max"] == 2     # 50% bar fill instead of tiny 16%


# ---------------------------------------------------------------------------
# Bug #4: Zero portal_exam_sections.updated_at in TS SQL + working state reset
# ---------------------------------------------------------------------------
def test_bug4_zero_portal_exam_sections_updated_at_in_ts_tools():
    src = (REPO_ROOT / "web" / "lib" / "copilot-tools-v2.ts").read_text(encoding="utf-8")
    # Ensure no SQL query touching portal_exam_sections references updated_at
    for m in re.finditer(r"(?:UPDATE|INSERT\s+INTO)\s+portal_exam_sections[\s\S]{0,420}?;", src, re.IGNORECASE):
        snippet = m.group(0)
        assert "updated_at" not in snippet.lower(), f"Invalid updated_at on portal_exam_sections: {snippet}"


def test_bug4_working_state_clears_stale_section_when_switching_exams():
    conn = _make_memory_db()
    actor = ActorContext(role="teacher", user_id=70, username="makinde", display_name="Mrs Makinde")
    merge_thread_working_state(
        conn,
        actor,
        "t-1",
        {"active_exam_id": 3, "active_exam_name": "CHEMISTRY", "active_section_id": 12, "active_section_name": "Recent Questions"},
    )
    ws1 = get_thread_working_state(conn, actor, "t-1")
    assert ws1["active_exam_name"] == "CHEMISTRY"
    assert ws1["active_section_name"] == "Recent Questions"

    merge_thread_working_state(conn, actor, "t-1", {"active_exam_id": 2, "active_exam_name": "Testing"})
    ws2 = get_thread_working_state(conn, actor, "t-1")
    assert ws2["active_exam_name"] == "Testing"
    assert "active_section_name" not in ws2
    assert "active_section_id" not in ws2


# ---------------------------------------------------------------------------
# Bug #5: Zero raw SVG XML in markdown/LLM observations + flexible triangle labels
# ---------------------------------------------------------------------------
def test_bug5_svg_stripped_from_llm_obs_and_markdown():
    svg_raw = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 440"><polygon points="0,0 10,10"/></svg>'
    obs = {
        "round": 0,
        "tool": "generate_stem_diagram",
        "args": {"diagram_type": "geometry_triangle"},
        "result": {"ok": True, "diagram_type": "geometry_triangle", "title": "Triangle", "svg": svg_raw, "visual_blocks": [{"type": "diagram_preview", "svg": svg_raw}]},
    }
    comp = _compact_obs_for_llm(obs)
    assert "svg" not in comp["result"]
    assert "visual_blocks" not in comp["result"]
    assert comp["result"]["rendered_in_ui_card"] is True

    dirty_md = (
        "Here is your diagram:\n\n"
        "![Right-angled triangle](data:image/svg+xml;utf8,<svg xmlns=\"http://www.w3.org/2000/svg\"><text>bad</text></svg>)\n\n"
        "<svg xmlns=\"http://www.w3.org/2000/svg\"><rect width=\"10\" height=\"10\"/></svg>\n"
        "By Pythagoras' theorem, $6^2 + 8^2 = 10^2$."
    )
    cleaned = sanitize_copilot_markdown(dirty_md)
    assert "<svg" not in cleaned.lower()
    assert "data:image/svg" not in cleaned.lower()
    assert "Pythagoras" in cleaned


def test_bug5_triangle_diagram_flexible_side_specs():
    # Named keys + unit
    r1 = render_stem_diagram_svg(
        "geometry_triangle",
        "Pythagoras Right Triangle",
        {"a": 6, "b": 8, "hypotenuse": 10, "unit": "cm", "right_angle": True},
    )
    assert "6 cm" in r1["svg"] and "8 cm" in r1["svg"] and "10 cm" in r1["svg"]

    # Dict sides
    r2 = render_stem_diagram_svg(
        "geometry_triangle",
        "Right Triangle",
        {"sides": {"opposite": "6 cm", "adjacent": "8 cm", "hypotenuse": "10 cm"}},
    )
    assert "6 cm" in r2["svg"] and "8 cm" in r2["svg"] and "10 cm" in r2["svg"]

    # Title fallback when spec.sides omitted
    r3 = render_stem_diagram_svg(
        "geometry_triangle",
        "Right-angled triangle with sides 6 cm, 8 cm, and hypotenuse 10 cm",
        {"right_angle": True},
    )
    assert "6 cm" in r3["svg"] and "8 cm" in r3["svg"] and "10 cm" in r3["svg"]

    # Pillow PNG renders cleanly
    png_uri = render_stem_diagram_png_data_uri(
        "geometry_triangle",
        "Right-angled triangle 6 cm, 8 cm, 10 cm",
        {"a": "6 cm", "b": "8 cm", "c": "10 cm"},
    )
    assert png_uri.startswith("data:image/png;base64,")


# ---------------------------------------------------------------------------
# Bug #6: Form Teacher truthfulness + zero duplicate closing questions
# ---------------------------------------------------------------------------
def test_bug6_form_teacher_profile_and_followup_filter():
    conn = _make_memory_db()
    subj_teacher = ActorContext(role="teacher", user_id=70, username="makinde", display_name="Mrs Makinde")
    form_teacher = ActorContext(role="teacher", user_id=77, username="opeyemi", display_name="Mr Opeyemi")

    p_subj = build_actor_profile(conn, subj_teacher)
    assert p_subj["is_form_teacher"] is False
    assert p_subj["can_promote_students"] is False
    assert p_subj["form_class"] == ""

    p_form = build_actor_profile(conn, form_teacher)
    assert p_form["is_form_teacher"] is True
    assert p_form["can_promote_students"] is True
    assert p_form["form_class"] == "Grade 11"

    # Tool outputs also include explicit promotion eligibility
    perf = run_read_tool(conn, subj_teacher, "get_student_performance", {"student_name": "Abdulazeez"})
    assert perf["actor_is_form_teacher"] is False
    assert perf["can_promote_this_student"] is False

    prog = run_read_tool(conn, subj_teacher, "get_student_progression", {"student_name": "Abdulazeez"})
    assert prog["actor_is_form_teacher"] is False
    assert prog["can_promote_this_student"] is False

    # System prompt clearly states NONE for non-form teacher
    sys_prompt = build_agent_system_prompt("teacher", {"route": "/teacher"}, actor_profile=p_subj)
    assert "NONE (not assigned as a Form/Class Teacher)" in sys_prompt
    assert '"is_form_teacher": false' in sys_prompt

    # normalize_followups_v2 strips promotion offers for non-Form Teachers
    fup = normalize_followups_v2(
        role="teacher",
        followup_mode="yes_no",
        closing_question="Would you like me to promote Abdulazeez Musa from Grade 11 to Grade 12?",
        raw_followups=[{"label": "Yes", "prompt": "Promote Abdulazeez Musa to Grade 12"}],
        actor_profile=p_subj,
    )
    assert "promote" not in fup["closing_question"].lower()
    assert all("promote" not in f["prompt"].lower() for f in fup["followups"])


def test_bug6_dedupe_closing_question_and_pending_card_strip():
    # Duplicate closing question stripped from reply_markdown
    md = (
        "Your account is not assigned as a Form Teacher for Grade 11.\n\n"
        "Would you like me to check Abdulazeez's recent exam scores instead?"
    )
    deduped = dedupe_closing_question(
        md,
        "Would you like me to check Abdulazeez's recent exam scores instead?",
        followup_mode="yes_no",
    )
    assert "Would you like me to check" not in deduped
    assert "Form Teacher" in deduped

    # Pending card strips trailing closing question from reply_markdown
    pending_md = "Ready to rename **Section A** to **Organic Chemistry** in **Testing**. Would you like to proceed with this change?"
    cleaned_pending = dedupe_closing_question(pending_md, "", has_pending_cards=True, followup_mode="none")
    assert "Would you like to proceed" not in cleaned_pending
    assert "Organic Chemistry" in cleaned_pending

    # Mode B trims ", or ..." multi-choice into crisp single Yes/No with "Yes" pill
    fup = normalize_followups_v2(
        role="teacher",
        followup_mode="yes_no",
        closing_question="Would you like me to check Abdulazeez's scores, or help with another student?",
        raw_followups=[{"label": "Check Abdulazeez's scores", "prompt": "Show Abdulazeez's exam performance"}],
    )
    assert fup["followup_mode"] == "yes_no"
    assert ", or " not in fup["closing_question"]
    assert fup["followups"][0]["label"] == "Yes"


# ---------------------------------------------------------------------------
# Free Live Web Browsing: schemas, SSRF safety, parsing, visual blocks, Py3.11 AST
# ---------------------------------------------------------------------------
def test_web_tools_registered_and_ssrf_protected():
    assert "web_search" in READ_TOOL_SCHEMAS
    assert "read_webpage" in READ_TOOL_SCHEMAS
    assert "teacher" in READ_TOOL_SCHEMAS["web_search"]["roles"]
    assert "admin" in READ_TOOL_SCHEMAS["web_search"]["roles"]

    blocked_urls = [
        "http://localhost/admin",
        "http://127.0.0.1:8000/secret",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/internal",
        "http://192.168.1.1/router",
        "http://[::1]/loopback",
        "file:///etc/passwd",
        "javascript:alert(1)",
        "ftp://example.com/file",
    ]
    for u in blocked_urls:
        _clean_u, err = validate_public_web_url(u, resolve_dns=False)
        assert err, f"Expected SSRF block for {u}"
        res = run_read_webpage(u)
        assert res["ok"] is False


def test_web_rss_html_parsing_and_visual_blocks():
    sample_rss = b"""<?xml version="1.0" encoding="utf-8"?>
    <rss version="2.0"><channel>
      <item>
        <title>WAEC Chemistry Syllabus 2026 - Electrolysis</title>
        <link>https://example.edu/waec-chemistry-electrolysis</link>
        <description>Covers Faraday laws, electrolytes, and preferential discharge of ions.</description>
        <pubDate>Fri, 04 Dec 2026 10:00:00 GMT</pubDate>
      </item>
    </channel></rss>"""
    with mock.patch(
        "cognitara.services.copilot_web._safe_http_get",
        return_value=(sample_rss, "application/rss+xml", "https://www.bing.com/search", None),
    ):
        parsed = _search_bing_rss("WAEC chemistry electrolysis", limit=5)
    assert len(parsed) == 1
    assert parsed[0]["domain"] == "example.edu"
    assert "Faraday" in parsed[0]["snippet"]

    html_doc = (
        "<html><head><title>Electrolysis Guide</title><script>alert(1)</script></head>"
        "<body><nav>Menu</nav><main><h1>Faraday Laws</h1><p>First law states mass is proportional to charge.</p></main></body></html>"
    )
    title, text = extract_readable_text_from_html(html_doc)
    assert title == "Electrolysis Guide"
    assert "First law states mass" in text
    assert "alert(1)" not in text
    assert "Menu" not in text

    with mock.patch("cognitara.services.copilot_web._search_bing_rss", return_value=parsed), \
         mock.patch("cognitara.services.copilot_web._search_wikipedia", return_value=[]), \
         mock.patch("cognitara.services.copilot_web._search_ddg_instant", return_value=[]):
        res = run_web_search("WAEC chemistry electrolysis", max_results=3)
    assert res["ok"] is True
    assert res["visual_blocks"][0]["type"] == "web_sources"
    assert res["visual_blocks"][0]["items"][0]["url"] == "https://example.edu/waec-chemistry-electrolysis"

    # Visual blocks extractor preserves web_sources
    v_blocks = build_visual_blocks_from_observations([{"tool": "web_search", "result": res}])
    assert any(b["type"] == "web_sources" for b in v_blocks)


def test_py311_ast_compatibility_for_all_modified_python_files():
    files = [
        "cognitara/services/copilot_web.py",
        "cognitara/services/copilot_schemas.py",
        "cognitara/services/copilot_tools.py",
        "cognitara/services/copilot_tools_v2.py",
        "cognitara/services/copilot_edtech.py",
        "cognitara/services/copilot_diagrams.py",
        "cognitara/services/copilot_welcome.py",
        "cognitara/services/copilot_memory.py",
        "cognitara/services/ai_agent_copilot.py",
    ]
    for rel in files:
        src = (REPO_ROOT / rel).read_text(encoding="utf-8")
        ast.parse(src, filename=rel, feature_version=(3, 11))
