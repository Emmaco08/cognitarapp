"""
Comprehensive unit & Flask integration tests for the CogniTara AI Question Copilot:
- Layer 1 Instant Local deterministic engine ($0 quota, <5 ms):
  remove explanations, remove Q10 / ranges / last N / duplicates, keep first N,
  set Q answer, mark/unmark mandatory, shuffle options (tracking correct answer),
  swap options A & B, strip leading numbering, and multi-clause compound commands.
- Layer 2 Structured AI Patch parser:
  strips <think>, repairs LaTeX JSON backslashes, validates 1-based indices,
  auto-promotes 'wrong' verifications into answer_fix update ops, protects
  option1/option2 from empty overwrites, and enforces explicit explanation removal.
- Flask routes (/teacher/api/ai_copilot_questions, /questions_json, /apply_ai_ops):
  atomic updates/removals/additions, diagram preservation (image untouched),
  canonical answer text resolution on simultaneous option+answer update, and full Undo!
"""

from __future__ import annotations

import json
import os
import sqlite3
import tempfile
from unittest.mock import patch

import pytest

from cognitara.services.ai_question_copilot import (
    normalize_copilot_questions,
    parse_copilot_ai_response,
    run_question_copilot,
    try_run_deterministic_copilot,
)


def _sample_questions(count: int = 12):
    out = []
    for i in range(1, count + 1):
        out.append({
            "index": i,
            "id": 100 + i,
            "section": "Section A",
            "question": f"{i}. What is {i} + {i}?",
            "option1": str(i * 2 - 1),
            "option2": str(i * 2),
            "option3": str(i * 2 + 1),
            "option4": str(i * 2 + 2),
            "answer": "B",
            "explanation": f"Because {i} + {i} = {i * 2}.",
            "mandatory": False,
            "has_image": i == 2,
        })
    return out


def test_deterministic_remove_explanations_and_question_10_compound():
    qs = normalize_copilot_questions(_sample_questions(12))
    res = try_run_deterministic_copilot("Remove all explanations and remove question 10", qs)
    assert res is not None
    assert res["mode"] == "local"
    assert res["provider"] == "local"

    removes = [o for o in res["ops"] if o["op"] == "remove"]
    updates = [o for o in res["ops"] if o["op"] == "update"]
    assert [r["index"] for r in removes] == [10]
    assert len(updates) == 11  # All except removed Q10
    assert all(u["patch"] == {"explanation": ""} for u in updates)
    assert all(u["index"] != 10 for u in updates)


def test_deterministic_ranges_keep_first_duplicates_and_mandatory():
    qs = normalize_copilot_questions(_sample_questions(10))
    # Delete range Q3-Q5 and Q8
    res = try_run_deterministic_copilot("delete Q3-Q5, Q8", qs)
    assert res is not None
    assert sorted(o["index"] for o in res["ops"] if o["op"] == "remove") == [3, 4, 5, 8]

    # Keep only first 6
    res_keep = try_run_deterministic_copilot("keep only first 6 questions", qs)
    assert res_keep is not None
    assert sorted(o["index"] for o in res_keep["ops"] if o["op"] == "remove") == [7, 8, 9, 10]

    # Remove duplicates
    duped = _sample_questions(4)
    duped.append({**duped[1], "index": 5, "id": 105, "question": "5. What is 2 + 2?"})
    res_dup = try_run_deterministic_copilot("remove duplicate questions", normalize_copilot_questions(duped))
    assert res_dup is not None
    assert [o["index"] for o in res_dup["ops"] if o["op"] == "remove"] == [5]

    # Mark Q1-Q3 mandatory
    res_m = try_run_deterministic_copilot("mark Q1-Q3 mandatory", qs)
    assert res_m is not None
    assert sorted(o["index"] for o in res_m["ops"] if o["op"] == "update") == [1, 2, 3]
    assert all(o["patch"]["mandatory"] is True for o in res_m["ops"])


def test_deterministic_shuffle_and_swap_preserve_correct_answer():
    qs = normalize_copilot_questions([
        {
            "index": 1,
            "id": 1,
            "question": "SI unit of Force?",
            "option1": "Joule",
            "option2": "Newton",
            "option3": "Watt",
            "option4": "Pascal",
            "answer": "B",
            "explanation": "",
            "mandatory": False,
        },
        {
            "index": 2,
            "id": 2,
            "question": "Earth orbits the Sun?",
            "option1": "True",
            "option2": "False",
            "option3": "",
            "option4": "",
            "answer": "A",
            "explanation": "",
            "mandatory": False,
        },
    ])

    # Swap A and B on Q1
    res_swap = try_run_deterministic_copilot("swap options A and B on Q1", qs)
    assert res_swap is not None
    upd = res_swap["ops"][0]
    assert upd["index"] == 1
    assert upd["patch"]["option1"] == "Newton"
    assert upd["patch"]["option2"] == "Joule"
    assert upd["patch"]["answer"] == "A"

    # Shuffle options must keep answer pointing to exact same text & keep empty slots empty
    res_shuf = try_run_deterministic_copilot("shuffle options", qs)
    assert res_shuf is not None
    for op in res_shuf["ops"]:
        p = op["patch"]
        letter_map = {"A": p["option1"], "B": p["option2"], "C": p["option3"], "D": p["option4"]}
        if op["index"] == 1:
            assert letter_map[p["answer"]] == "Newton"
            assert sorted([p["option1"], p["option2"], p["option3"], p["option4"]]) == ["Joule", "Newton", "Pascal", "Watt"]
        elif op["index"] == 2:
            assert letter_map[p["answer"]] == "True"
            assert p["option3"] == "" and p["option4"] == ""


def test_semantic_prompts_route_to_ai_not_local():
    qs = normalize_copilot_questions(_sample_questions(5))
    assert try_run_deterministic_copilot("Check if every answer is correct", qs) is None
    assert try_run_deterministic_copilot("Remove explanations and check if all answers are right", qs) is None
    assert try_run_deterministic_copilot("Rewrite Q2 to be clearer with KaTeX math", qs) is None
    assert try_run_deterministic_copilot("Add 3 more algebra questions", qs) is None


def test_ai_response_parser_sanitizes_latex_indices_and_promotes_wrong_verifications():
    qs = normalize_copilot_questions([
        {
            "index": 1,
            "id": 501,
            "question": "Solve $2x + 6 = 14$",
            "option1": "3",
            "option2": "4",
            "option3": "5",
            "option4": "6",
            "answer": "A",
            "explanation": "Old note",
            "mandatory": False,
        },
        {
            "index": 2,
            "id": 502,
            "question": "Derivative of $x^2$?",
            "option1": "$2x$",
            "option2": "$x$",
            "option3": "$x^2$",
            "option4": "$2$",
            "answer": "A",
            "explanation": "Power rule",
            "mandatory": False,
        },
    ])

    raw_ai = r"""<think>Let me verify carefully.</think>
```json
{
  "summary": "Checked 2 questions: Q1 was wrong (B not A), Q2 is correct.",
  "verifications": [
    {"index": 1, "note": "2x = 8 gives x = \frac{8}{2} = 4 (Option B).", "current_answer": "A", "suggested_answer": "B", "status": "wrong"},
    {"index": 2, "note": "\frac{d}{dx} x^2 = 2x.", "current_answer": "A", "suggested_answer": "A", "status": "correct"},
    {"index": 999, "note": "Hallucinated index", "current_answer": "A", "suggested_answer": "C", "status": "wrong"}
  ],
  "ops": [
    {"op": "remove", "index": 0, "reason": "Bad index must be dropped"},
    {"op": "remove", "index": 99, "reason": "Out of range must be dropped"},
    {"op": "update", "index": 2, "patch": {"option1": ""}, "reason": "Cannot wipe option1"}
  ]
}
```"""

    parsed = parse_copilot_ai_response(
        raw_ai,
        qs,
        default_section="Section A",
        prompt="Check if all answers are correct and remove explanations",
    )

    # Hallucinated index 999 dropped; Q1 & Q2 kept
    assert [v["index"] for v in parsed["verifications"]] == [1, 2]
    assert parsed["verifications"][0]["status"] == "wrong"
    assert parsed["verifications"][0]["suggested_answer"] == "B"
    assert r"\frac{8}{2}" in parsed["verifications"][0]["note"]

    # Bad remove ops dropped; Q1 wrong verification auto-promoted to answer_fix + explanations cleared!
    assert [o for o in parsed["ops"] if o["op"] == "remove"] == []
    by_idx = {o["index"]: o for o in parsed["ops"] if o["op"] == "update"}
    assert by_idx[1]["patch"]["answer"] == "B"
    assert by_idx[1]["patch"]["explanation"] == ""
    assert by_idx[2]["patch"] == {"explanation": ""}  # empty option1 overwrite rejected!
    assert parsed["stats"]["flagged_wrong"] == 1
    assert parsed["stats"]["verified_correct"] == 1


def test_flask_copilot_endpoints_apply_preserve_diagram_and_undo():
    from cognitara import create_app

    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp.close()
    db_path = tmp.name

    try:
        conn = sqlite3.connect(db_path)
        conn.row_factory = sqlite3.Row
        conn.executescript(
            """
            CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, password TEXT, role TEXT, full_name TEXT, active INTEGER DEFAULT 1);
            CREATE TABLE exams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, exam_class TEXT, teacher_id INTEGER, active INTEGER DEFAULT 1, duration INTEGER DEFAULT 45);
            CREATE TABLE exam_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_name TEXT, section_order INTEGER DEFAULT 1, questions_to_show INTEGER DEFAULT 0, randomize INTEGER DEFAULT 1, active INTEGER DEFAULT 1);
            CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_id INTEGER, question TEXT, option1 TEXT, option2 TEXT, option3 TEXT, option4 TEXT, answer TEXT, image TEXT, mandatory INTEGER DEFAULT 0, display_order INTEGER DEFAULT 1, explanation TEXT);
            CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
            CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, timestamp TEXT DEFAULT CURRENT_TIMESTAMP, user_role TEXT, username TEXT, action TEXT);
            INSERT INTO users (id, username, password, role, full_name) VALUES (7, 'teacher1', 'x', 'teacher', 'Ada Lovelace');
            INSERT INTO exams (id, name, exam_class, teacher_id) VALUES (10, 'Algebra Test', 'SS2', 7);
            INSERT INTO exam_sections (id, exam_id, section_name) VALUES (20, 10, 'Section A');
            INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order, explanation)
            VALUES
              (101, 10, 20, 'Solve $2x+6=14$', '3', '4', '5', '6', '3', 'diagram_q1.png', 0, 1, 'Old explanation 1'),
              (102, 10, 20, 'Unit of force?', 'Joule', 'Newton', 'Watt', 'Ohm', 'Newton', NULL, 0, 2, 'Old explanation 2');
            """
        )
        conn.commit()
        conn.close()

        app = create_app()
        app.config["TESTING"] = True
        app.config["WTF_CSRF_ENABLED"] = False

        with patch("cognitara.routes.teacher.get_db_connection", side_effect=lambda: _open_row_conn(db_path)):
            client = app.test_client()
            with client.session_transaction() as sess:
                sess["teacher_id"] = 7
                sess["username"] = "teacher1"
                sess["role"] = "teacher"

            # 1. GET /teacher/exam_section/20/questions_json
            r_get = client.get("/teacher/exam_section/20/questions_json")
            assert r_get.status_code == 200
            d_get = r_get.get_json()
            assert d_get["ok"] is True
            assert len(d_get["questions"]) == 2
            assert d_get["questions"][0]["answer"] == "A"
            assert d_get["questions"][0]["has_image"] is True
            assert d_get["questions"][1]["answer"] == "B"

            # 2. POST /teacher/api/ai_copilot_questions (instant local, $0, offline!)
            r_cop = client.post(
                "/teacher/api/ai_copilot_questions",
                json={
                    "prompt": "Remove explanations and remove question 2",
                    "questions": d_get["questions"],
                    "context": {"section_name": "Section A"},
                },
            )
            assert r_cop.status_code == 200
            d_cop = r_cop.get_json()
            assert d_cop["ok"] is True
            assert d_cop["mode"] == "local"
            assert d_cop["stats"]["removals"] == 1
            assert d_cop["stats"]["updates"] == 1

            # 3. POST /teacher/exam_section/20/apply_ai_ops (update option2 + answer B simultaneously, remove Q2, add Q3)
            r_app = client.post(
                "/teacher/exam_section/20/apply_ai_ops",
                json={
                    "updates": [{"id": 101, "patch": {"option2": "4 (exact)", "answer": "B", "explanation": ""}}],
                    "remove_ids": [102],
                    "additions": [{
                        "question": "Water formula?",
                        "option1": "CO2",
                        "option2": "H2O",
                        "option3": "O2",
                        "option4": "NaCl",
                        "answer": "B",
                        "explanation": "",
                        "mandatory": True,
                    }],
                },
            )
            assert r_app.status_code == 200
            d_app = r_app.get_json()
            assert d_app["ok"] is True
            assert d_app["updated"] == 1
            assert d_app["removed"] == 1
            assert d_app["added"] == 1

            # Verify DB: diagram preserved, canonical answer matches NEW option2 text, Q2 deleted, Q3 added!
            c2 = _open_row_conn(db_path)
            rows = c2.execute("SELECT * FROM questions WHERE section_id=20 ORDER BY display_order ASC, id ASC").fetchall()
            c2.close()
            assert len(rows) == 2
            assert rows[0]["id"] == 101
            assert rows[0]["image"] == "diagram_q1.png"  # Diagram preserved!
            assert rows[0]["option2"] == "4 (exact)"
            assert rows[0]["answer"] == "4 (exact)"  # Canonical answer updated to new option text!
            assert rows[0]["explanation"] == ""
            assert rows[1]["question"] == "Water formula?"
            assert rows[1]["answer"] == "H2O"
            assert rows[1]["mandatory"] == 1

            # 4. Atomic Undo restores Q101, Q102 (with original explanations + diagram) and deletes Q3!
            r_undo = client.post(
                "/teacher/exam_section/20/apply_ai_ops",
                json={"undo_restore": d_app["undo_payload"]},
            )
            assert r_undo.status_code == 200
            assert r_undo.get_json()["undone"] is True

            c3 = _open_row_conn(db_path)
            rows_after = c3.execute("SELECT * FROM questions WHERE section_id=20 ORDER BY display_order ASC, id ASC").fetchall()
            c3.close()
            assert len(rows_after) == 2
            assert rows_after[0]["answer"] == "3"
            assert rows_after[0]["explanation"] == "Old explanation 1"
            assert rows_after[0]["image"] == "diagram_q1.png"
            assert rows_after[1]["question"] == "Unit of force?"
            assert rows_after[1]["explanation"] == "Old explanation 2"
    finally:
        if os.path.exists(db_path):
            os.unlink(db_path)


def _open_row_conn(db_path: str):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn


def test_byok_nvidia_nim_copilot_payload_and_response():
    from cognitara.services.ai_question_copilot import run_question_copilot

    captured_payloads = []

    def fake_http_post_json(url, payload, headers=None, timeout=None):
        captured_payloads.append((url, payload))
        return {
            "choices": [
                {
                    "message": {
                        "content": (
                            '{"summary": "Audited 2 questions: 1 wrong answer fixed, explanations removed.", '
                            '"verifications": ['
                            '{"index": 1, "status": "wrong", "note": "2x = 8 so x = 4 (B)", "suggested_answer": "B"},'
                            '{"index": 2, "status": "correct", "note": "Newton is SI unit of force (B)", "suggested_answer": "B"}'
                            '], '
                            '"ops": []}'
                        )
                    }
                }
            ]
        }

    sample = [
        {"index": 1, "id": 101, "question": "Solve $2x+6=14$", "option1": "3", "option2": "4", "option3": "5", "option4": "6", "answer": "A", "explanation": "Old exp 1"},
        {"index": 2, "id": 102, "question": "SI unit of force?", "option1": "Joule", "option2": "Newton", "option3": "Watt", "option4": "Ohm", "answer": "B", "explanation": "Old exp 2"},
    ]
    ai_ctx = {"byok_provider": "nvidia", "byok_key": "nvapi-test-placeholder", "byok_model": "nvidia/nemotron-3.5-lightning-30b-a3b"}

    with patch("cognitara.services.ai_question_copilot._http_post_json", side_effect=fake_http_post_json):
        out = run_question_copilot(
            "Check all answers and remove explanations",
            sample,
            ai_ctx,
            {"exam_name": "Physics", "section_name": "Section A", "default_section": "Section A"},
        )

    assert out["ok"] is True
    assert out["mode"] == "ai"
    assert len(captured_payloads) == 1
    sent_url, sent_body = captured_payloads[0]
    assert "integrate.api.nvidia.com" in sent_url
    assert sent_body["chat_template_kwargs"]["enable_thinking"] is False
    assert out["stats"]["flagged_wrong"] == 1
    assert out["stats"]["verified_correct"] == 1
    # Both Q1 (wrong answer + explanation cleared) and Q2 (explanation cleared) must be patched!
    by_idx = {op["index"]: op for op in out["ops"] if op["op"] == "update"}
    assert by_idx[1]["patch"]["answer"] == "B"
    assert by_idx[1]["patch"]["explanation"] == ""
    assert by_idx[2]["patch"]["explanation"] == ""


def test_static_copilot_wiring_and_typography_guards():
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    copilot_files = [
        root / "cognitara/services/ai_question_copilot.py",
        root / "static/js/cognitara-ai-copilot.js",
        root / "static/css/cognitara-teacher-studio.css",
        root / "web/public/static/css/cognitara-teacher-studio.css",
        root / "web/lib/ai-question-copilot.ts",
        root / "web/app/api/v1/ai/copilot-questions/route.ts",
        root / "web/app/api/v1/portal/exams/[examId]/questions/bulk/route.ts",
        root / "web/components/portal/AiQuestionCopilotPanel.tsx",
        root / "web/components/portal/SmartDocumentImportModal.tsx",
        root / "web/app/p-host/teacher/import-exam/page.tsx",
        root / "web/app/p-host/teacher/exam/[examId]/questions/page.tsx",
    ]

    banned = ["\u2014", "\u2013", "&mdash;", "&ndash;"]
    for fp in copilot_files:
        text = fp.read_text(encoding="utf-8")
        for token in banned:
            assert token not in text, f"Banned long hyphen {token!r} found in {fp}"

    # CSS mirrors must stay byte-identical
    assert (root / "static/css/cognitara-teacher-studio.css").read_text(encoding="utf-8") == (
        root / "web/public/static/css/cognitara-teacher-studio.css"
    ).read_text(encoding="utf-8")

    # Offline templates must wire cognitara-ai-copilot.js + mount points
    eq_html = (root / "templates/exam_questions.html").read_text(encoding="utf-8")
    assert "js/cognitara-ai-copilot.js" in eq_html
    assert "openLiveAiCopilot()" in eq_html
    assert 'id="secCopilotMount"' in eq_html

    imp_html = (root / "templates/import_exam.html").read_text(encoding="utf-8")
    assert "js/cognitara-ai-copilot.js" in imp_html
    assert 'id="bulkCopilotMount"' in imp_html

    # Online portal pages must wire StagedQuestionCopilotBar & SavedSectionCopilotModal
    assert "StagedQuestionCopilotBar" in (root / "web/components/portal/SmartDocumentImportModal.tsx").read_text(encoding="utf-8")
    assert "StagedQuestionCopilotBar" in (root / "web/app/p-host/teacher/import-exam/page.tsx").read_text(encoding="utf-8")
    assert "SavedSectionCopilotModal" in (root / "web/app/p-host/teacher/exam/[examId]/questions/page.tsx").read_text(encoding="utf-8")

