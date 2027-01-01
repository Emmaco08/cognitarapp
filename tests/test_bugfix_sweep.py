"""
Regression tests covering the cross-cutting bug-fix sweep across:
  - SQLite bootstrap schema & partial unique attempt indexes
  - Standardized JAMB shared-paper group materialization & 0% difficulty mix
  - License drain path allowlist (trailing slash normalization & std-exam/auto-lock routes)
  - Violation logging IDOR protection & resume-on-expiry finalization
  - Calculator precedence (-2^2 = -4, 2^-3 = 0.125) and scientific notation (1e-19) in JS + Python
  - Document parser answer resolution, nested RTF stripping, and intermediate answer keys
  - Safe JSON script embedding & Pillow decompression-bomb pixel ceiling
"""
from __future__ import annotations

import json
import sqlite3
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]


def _make_fresh_db(tmp_path: Path) -> Path:
    from cognitara.database.bootstrap import ensure_core_database_initialized
    from cognitara.database.initialization import ensure_deadline_columns, init_phase4_6_schema

    db_path = tmp_path / "fresh_sweep.db"
    ensure_core_database_initialized(str(db_path))
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        ensure_deadline_columns(conn)
        init_phase4_6_schema(conn)
        conn.commit()
    finally:
        conn.close()
    return db_path


def test_fresh_schema_has_ce_columns_submitted_default_zero_and_unique_indexes(tmp_path: Path):
    db_path = _make_fresh_db(tmp_path)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        ce_group_cols = {r["name"] for r in conn.execute("PRAGMA table_info(ce_question_groups)").fetchall()}
        ce_att_cols = {r["name"] for r in conn.execute("PRAGMA table_info(ce_attempts)").fetchall()}
        ce_aq_cols = {r["name"] for r in conn.execute("PRAGMA table_info(ce_attempt_questions)").fetchall()}
        score_cols = {r["name"]: r for r in conn.execute("PRAGMA table_info(scores)").fetchall()}
        indexes = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='index'").fetchall()}

        assert "instruction_text" in ce_group_cols
        assert "resume_requested_at" in ce_att_cols
        assert "started_at" in ce_aq_cols
        assert str(score_cols["submitted"]["dflt_value"]) == "0"
        assert "uq_scores_student_exam_in_progress" in indexes
        assert "uq_ce_attempts_student_exam_in_progress" in indexes

        # Partial unique index must block duplicate in_progress attempts for same (student_id, exam_id)
        conn.execute("INSERT INTO students (id, username, password, full_name, class, status) VALUES (1, 'stu1', 'x', 'Stu One', 'SS 1', 'approved')")
        conn.execute("INSERT INTO exams (id, name, class, duration, active) VALUES (1, 'Math', 'SS 1', 30, 1)")
        conn.execute("INSERT INTO scores (student_id, exam_id, status) VALUES (1, 1, 'in_progress')")
        row = conn.execute("SELECT submitted FROM scores WHERE student_id=1 AND exam_id=1").fetchone()
        assert row["submitted"] == 0
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("INSERT INTO scores (student_id, exam_id, status) VALUES (1, 1, 'in_progress')")
    finally:
        conn.close()


def test_jamb_shared_paper_materializes_groups_and_preserves_zero_difficulty_mix(tmp_path: Path):
    from cognitara.routes.standardized import _materialize_shared_paper
    from cognitara.services.standardized_exam_engine import normalize_std_config

    cfg = normalize_std_config({
        "mode": "subject",
        "subjects": [{"subject_id": 1, "code": "mth", "name": "Mathematics", "count": 20}],
        "difficulty_balance_mode": "custom_mix",
        "difficulty_mix": {"easy": 0, "medium": 100, "hard": 0},
    })
    assert cfg["difficulty_mix"] == {"easy": 0, "medium": 100, "hard": 0}

    db_path = _make_fresh_db(tmp_path)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("INSERT INTO exams (id, name, class, duration, active) VALUES (10, 'JAMB Shared', 'SS 3', 60, 1)")
        shared_paper = {
            "subjects": [{"subject_id": 1, "code": "eng", "name": "Use of English", "question_count": 1}],
            "questions": [
                {
                    "question_id": "q-eng-1",
                    "subject_id": 1,
                    "subject_name": "Use of English",
                    "section_label": "Comprehension",
                    "section_instruction": "Read the passage carefully.",
                    "passage": {"id": "p-1", "title": "Passage I", "body": "The quick brown fox."},
                    "body": "What jumped?",
                    "options": [
                        {"key": "A", "text": "Fox"},
                        {"key": "B", "text": "Dog"},
                        {"key": "C", "text": "Cat"},
                        {"key": "D", "text": "Bird"},
                    ],
                    "answer": "A",
                    "explanation": "Fox is stated in the passage.",
                    "difficulty": "easy",
                    "source_year": 2023,
                }
            ],
        }
        _materialize_shared_paper(conn, 10, shared_paper)
        conn.commit()
        grp = conn.execute("SELECT * FROM exam_question_groups WHERE exam_id = 10").fetchone()
        assert grp is not None
        assert grp["group_name"] == "Passage I"
        q = conn.execute("SELECT * FROM questions WHERE exam_id = 10").fetchone()
        assert q is not None
        assert q["group_id"] == grp["id"]
    finally:
        conn.close()


def test_license_drain_allowlist_covers_std_exam_and_auto_lock_routes():
    from cognitara.security.license_guard import _is_drain_allowed_path

    for path in (
        "/exam_save_single_answer",
        "/exam_clear_auto_lock",
        "/ce_clear_auto_lock",
        "/api/std-exam/save-answer",
        "/api/std-exam/submit",
        "/api/std-exam/result/42",
        "/api/bank/media/diagrams/fig1.png",
        "/uploads/images/photo.jpg",
    ):
        assert _is_drain_allowed_path(path), f"Expected drain allowlist to permit {path}"
    assert not _is_drain_allowed_path("/admin/add_teacher")


def test_violation_logging_blocks_idor_and_resume_finalizes_expired(tmp_path: Path):
    from cognitara.services.session_service import resume_regular_attempt
    from cognitara.services.violation_service import log_regular_warning

    db_path = _make_fresh_db(tmp_path)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("INSERT INTO students (id, username, password, full_name, class, status) VALUES (1, 's1', 'x', 'S1', 'SS 1', 'approved')")
        conn.execute("INSERT INTO students (id, username, password, full_name, class, status) VALUES (2, 's2', 'x', 'S2', 'SS 1', 'approved')")
        conn.execute("INSERT INTO exams (id, name, class, duration, active) VALUES (1, 'Bio', 'SS 1', 30, 1)")
        conn.execute(
            "INSERT INTO scores (id, student_id, exam_id, status, submitted, is_paused, remaining_time, warnings_count) VALUES (100, 1, 1, 'in_progress', 0, 1, 0, 0)"
        )
        conn.commit()

        # Student 2 must not be able to poison Student 1's attempt warnings
        res_idor = log_regular_warning(100, 2, "s2", "Tab switch", conn=conn)
        assert not res_idor.get("success")
        row = conn.execute("SELECT warnings_count FROM scores WHERE id=100").fetchone()
        assert row["warnings_count"] == 0

        # Resuming an attempt with 0 remaining seconds must finalize it instead of granting a fresh timer
        res_resume = resume_regular_attempt(100, actor_name="admin", conn=conn)
        assert not res_resume.get("success")
        assert res_resume.get("status_code") == 409
        row_after = conn.execute("SELECT status, submitted FROM scores WHERE id=100").fetchone()
        assert row_after["status"] == "completed"
        assert row_after["submitted"] == 1
    finally:
        conn.close()


def test_calculator_precedence_and_scientific_notation_python_and_js():
    from cognitara.utils.helpers import SafeMathEvaluator

    assert SafeMathEvaluator.evaluate("-2^2") == -4
    assert SafeMathEvaluator.evaluate("5!") == 120
    assert SafeMathEvaluator.evaluate("10 − 3") == 7
    assert pytest.approx(SafeMathEvaluator.evaluate("sin⁻¹(0.5)", angle_unit="deg"), rel=1e-6) == 30.0
    assert SafeMathEvaluator.evaluate("1e-19 * 2") == pytest.approx(2e-19)

    node_script = r"""
    const fs = require('fs');
    const vm = require('vm');
    const src = fs.readFileSync('static/js/cognitara-calc.js', 'utf8');
    const sandbox = {
      window: {},
      document: { addEventListener() {}, querySelector() { return null; } },
      localStorage: { getItem() { return null; }, setItem() {} },
    };
    sandbox.window = sandbox;
    vm.runInNewContext(src, sandbox);
    const calc = sandbox.window.CogniTaraCalculator;
    const out = {
      negPow: calc.shuntingYardEvaluate('-2^2', 'deg'),
      powNeg: calc.shuntingYardEvaluate('2^-3', 'deg'),
      sci: calc.shuntingYardEvaluate('1e-19*2', 'deg'),
      fmtSci: calc.formatNumber(1e-19),
      fmtNegPow: calc.formatNumber(calc.shuntingYardEvaluate('-2^2', 'deg')),
      negMul: calc.shuntingYardEvaluate('-2*3', 'deg'),
      factNeg: calc.shuntingYardEvaluate('-3!', 'deg'),
    };
    console.log(JSON.stringify(out));
    """
    proc = subprocess.run(
        ["node", "-e", node_script],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    res = json.loads(proc.stdout.strip())
    assert res["negPow"] == -4
    assert res["powNeg"] == pytest.approx(0.125)
    assert res["sci"] == pytest.approx(2e-19)
    assert res["fmtSci"] == "1e-19"
    assert res["fmtNegPow"] == "-4"
    assert res["negMul"] == -6
    assert res["factNeg"] == -6


def test_document_parser_exact_option_match_rtf_and_answer_key_boundary():
    from cognitara.services.document_parser import parse_exam_text, resolve_answer_letter, strip_rtf

    # Exact option match must beat leading-letter regex
    assert resolve_answer_letter("A cell wall", "Nucleus", "Mitochondria", "Ribosome", "A cell wall") == "D"
    assert resolve_answer_letter("C programming", "Python", "C programming", "Rust", "Go") == "B"
    assert resolve_answer_letter("B. Mitochondria", "Nucleus", "Mitochondria", "Ribosome", "Cell wall") == "B"

    # Nested RTF destination groups must be fully stripped
    rtf = rb"{\rtf1\ansi{\fonttbl{\f0\fnil Arial;}{\f1 Times New Roman;}}{\colortbl;\red0\green0\blue0;}1. What is 2+2?\par A. 3\par B. 4}"
    plain = strip_rtf(rtf)
    assert "Arial" not in plain
    assert "Times New Roman" not in plain
    assert "What is 2+2?" in plain

    # Answer Key after Section A must not discard Section B questions
    doc = """SECTION A
1. Capital of Nigeria?
A. Lagos
B. Abuja
C. Kano
D. Enugu

ANSWER KEY
1. B

SECTION B
2. Chemical symbol for water?
A. H2O
B. CO2
C. O2
D. NaCl
Answer: A
"""
    parsed = parse_exam_text(doc)
    assert len(parsed["questions"]) == 2
    assert parsed["questions"][0]["answer"] == "B"
    assert parsed["questions"][1]["answer"] == "A"


def test_safe_json_dumps_and_pillow_limit():
    from PIL import Image
    from cognitara.utils.helpers import compress_image, safe_json_dumps

    dumped = safe_json_dumps(["</script><img onerror=alert(1)>"])
    assert "</script>" not in dumped
    assert "\\u003c" in dumped

    # compress_image must never disable Pillow's decompression bomb guard
    compress_image(None, "/tmp/does-not-exist-test.jpg")
    assert Image.MAX_IMAGE_PIXELS is not None and Image.MAX_IMAGE_PIXELS <= 40_000_000
