"""
Regression tests for CogniTara Studio v2.10.2 fixes:
  1. Safe stdio guards against Windows Errno 22 Invalid argument on console=False builds
  2. Elevated Program Files delta updater encoding (zero spaced -ArgumentList tokens) + C:\\Program guard
  3. Cloud-to-PC merge-online returning all acknowledged entity IDs even when 0 attempts exist
  4. Upgraded /teacher/exam_section/<id>/import_csv AI-ready CSV parity (code fences, option_a..d,
     correct_answer, mandatory flag, double-escaped LaTeX normalization)
"""

from __future__ import annotations

import errno
import importlib.util
import os
import sqlite3

from cognitara.database.bootstrap import ensure_core_database_initialized
from cognitara.utils.safe_stdio import SafeStream, install_safe_stdio, log_fatal_exception

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


class _Errno22BrokenStream:
    """Simulates a Windows console=False stdout/stderr handle that raises OSError(22)."""

    encoding = "utf-8"

    def write(self, data: str) -> int:
        raise OSError(errno.EINVAL, "Invalid argument")

    def flush(self) -> None:
        raise OSError(errno.EINVAL, "Invalid argument")


class _FlushOnlyErrno22Stream:
    """Simulates a pipe where write buffers succeed until flush() raises Errno 22 (wsgi.py line 91)."""

    encoding = "utf-8"

    def write(self, data: str) -> int:
        return len(data)

    def flush(self) -> None:
        raise OSError(errno.EINVAL, "Invalid argument")


def test_safe_stream_absorbs_errno22_and_writes_fallback_log(tmp_path):
    log_file = str(tmp_path / "logs" / "engine_runtime.log")

    # Case 1: write() and flush() both raise Errno 22
    s1 = SafeStream(_Errno22BrokenStream(), fallback_log_path=log_file)
    assert s1.write("boot line 1\n") == len("boot line 1\n")
    s1.flush()  # Must not raise

    # Case 2: flush() raises Errno 22 (exact wsgi.py line 91 crash)
    s2 = SafeStream(_FlushOnlyErrno22Stream(), fallback_log_path=log_file)
    s2.write("=" * 65 + "\n")
    s2.flush()  # Must not raise, marks stream broken
    s2.write("after flush failure\n")

    assert os.path.isfile(log_file)
    content = open(log_file, "r", encoding="utf-8").read()
    assert "boot line 1" in content
    assert "after flush failure" in content

    # Case 3: fatal exception logger writes traceback without raising
    fatal_path = log_fatal_exception(RuntimeError("synthetic startup error"), log_dir=str(tmp_path / "logs"))
    assert fatal_path and os.path.isfile(fatal_path)
    assert "synthetic startup error" in open(fatal_path, "r", encoding="utf-8").read()


def test_wsgi_early_safe_stream_and_engine_spec_hardening(tmp_path):
    spec = importlib.util.spec_from_file_location("ct_wsgi_v2102_test", os.path.join(ROOT_DIR, "wsgi.py"))
    assert spec and spec.loader
    wsgi_mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(wsgi_mod)

    log_file = str(tmp_path / "early.log")
    stream = wsgi_mod._EarlySafeStream(_Errno22BrokenStream(), fallback_log_path=log_file)
    stream.write("hello wsgi\n")
    stream.flush()
    assert "hello wsgi" in open(log_file, "r", encoding="utf-8").read()

    # Verify PyInstaller spec disables Windows traceback popup dialog
    spec_text = open(os.path.join(ROOT_DIR, "desktop", "cognitara-engine.spec"), "r", encoding="utf-8").read()
    assert "disable_windowed_traceback=True" in spec_text

    # Verify updater.ts is zero-PowerShell and delegates to native Rust Win32 helper (v2.20.0+)
    updater_ts = open(os.path.join(ROOT_DIR, "desktop", "src", "main", "updater.ts"), "r", encoding="utf-8").read()
    updater_rs = open(os.path.join(ROOT_DIR, "desktop", "updater", "src", "lib.rs"), "r", encoding="utf-8").read()
    assert "powershell" not in updater_ts.lower()
    assert "-EncodedCommand" not in updater_ts
    assert "cognitara-updater.exe" in updater_ts
    assert "Refusing unsafe installation path" in updater_rs
    assert "cleanup_legacy_c_program_artifact" in updater_rs

    # Verify installer.nsh includes conservative CogniTara-only C:\Program cleanup
    nsh_text = open(os.path.join(ROOT_DIR, "desktop", "installer", "installer.nsh"), "r", encoding="utf-8").read()
    assert 'C:\\Program\\resources\\runtime-fingerprint.json' in nsh_text


def test_merge_online_acknowledges_non_attempt_entities_when_zero_attempts(tmp_path, monkeypatch):
    data_dir = str(tmp_path / "studio_data_ack")
    os.makedirs(data_dir, exist_ok=True)
    db_path = os.path.join(data_dir, "exam.db")
    ensure_core_database_initialized(db_path, seed_sample_users=False)

    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    monkeypatch.setenv("COGNITARA_DESKTOP_TOKEN", "ack_token")
    monkeypatch.setenv("COGNITARA_DATA_DIR", data_dir)

    from cognitara import create_app

    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path
    app.config["DESKTOP_CONTROL_TOKEN"] = "ack_token"

    client = app.test_client()
    headers = {"X-CogniTara-Desktop-Token": "ack_token"}

    delta = {
        "teachers": [
            {
                "local_id": 500001,
                "username": "mr_tunde",
                "password_hash": "pbkdf2:sha256:tunde",
                "full_name": "Mr. Tunde Balogun",
                "primary_class": "SS 1",
                "classes_json": ["SS 1"],
                "specialisations_json": ["Science"],
            }
        ],
        "students": [
            {
                "local_id": 500002,
                "username": "zainab_ss1",
                "password_hash": "pbkdf2:sha256:zainab",
                "full_name": "Zainab Musa",
                "student_class": "SS 1",
                "specialisation": "Science",
                "status": "approved",
            }
        ],
        "exams": [
            {
                "local_id": 500010,
                "name": "SS 1 Chemistry Quiz",
                "exam_class": "SS 1",
                "duration": 30,
                "active": True,
                "teacher_local_id": 500001,
                "specialisation": "Science",
                "subject_tag": "Chemistry",
            }
        ],
        "sections": [
            {
                "local_id": 500020,
                "exam_local_id": 500010,
                "section_name": "Section A",
                "questions_to_show": 5,
                "randomize": True,
                "section_order": 1,
                "active": True,
            }
        ],
        "groups": [],
        "questions": [
            {
                "local_id": 500030,
                "exam_local_id": 500010,
                "section_local_id": 500020,
                "question": "Formula of water?",
                "option1": "$\\ce{H2O}$",
                "option2": "$\\ce{CO2}$",
                "option3": "$\\ce{NaCl}$",
                "option4": "$\\ce{O2}$",
                "answer": "$\\ce{H2O}$",
            }
        ],
        "attempts": [],  # 0 pending student attempts (reproducing 108 updates stuck bug)
    }

    resp = client.post("/api/internal/portal/merge-online", json={"delta": delta}, headers=headers)
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["ok"] is True
    assert body["acknowledged_attempt_ids"] == []
    assert body["acknowledged_exam_ids"] == [500010]
    assert body["acknowledged_question_ids"] == [500030]
    assert body["acknowledged_teacher_ids"] == [500001]
    assert body["acknowledged_student_ids"] == [500002]


def test_section_import_csv_matches_import_exam_ai_features(tmp_path, monkeypatch):
    data_dir = str(tmp_path / "studio_data_csv")
    os.makedirs(data_dir, exist_ok=True)
    db_path = os.path.join(data_dir, "exam.db")
    ensure_core_database_initialized(db_path, seed_sample_users=False)

    conn = sqlite3.connect(db_path)
    try:
        conn.execute(
            "INSERT INTO teachers (id, username, password, class, full_name) VALUES (1, 'teacher1', 'pbkdf2:sha256:x', 'SS 2', 'Teacher One')"
        )
        conn.execute(
            "INSERT INTO exams (id, name, class, duration, active, teacher_id) VALUES (10, 'SS 2 Maths', 'SS 2', 45, 1, 1)"
        )
        conn.execute(
            "INSERT INTO exam_sections (id, exam_id, section_name, questions_to_show, randomize, section_order, active) VALUES (319, 10, 'Section A: Calculus', 10, 1, 1, 1)"
        )
        conn.commit()
    finally:
        conn.close()

    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    monkeypatch.setenv("COGNITARA_DATA_DIR", data_dir)

    from cognitara import create_app

    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path

    client = app.test_client()
    with client.session_transaction() as sess:
        sess["teacher_id"] = 1
        sess["username"] = "teacher1"
        sess["role"] = "teacher"

    # Pasted directly from Gemini/ChatGPT with code fences, option_a..d, correct_answer, mandatory, and double-escaped LaTeX
    pasted_ai_csv = "\n".join([
        "```csv",
        "question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory",
        '"Solve for $x$: $\\\\frac{x}{2} + 5 = 11$","10","12","14","16","OPTION B","Subtract 5: $\\\\frac{x}{2} = 6 \\\\implies x = 12$","yes"',
        '"Which formula represents water?","$\\\\ce{H2O}$","$\\\\ce{CO2}$","$\\\\ce{H2SO4}$","$\\\\ce{NaCl}$","$\\\\ce{H2O}$","Water has 2 hydrogen and 1 oxygen atom.","no"',
        "```",
    ])

    resp = client.post(
        "/teacher/exam_section/319/import_csv",
        data={"csv_text": pasted_ai_csv},
    )
    assert resp.status_code == 200, resp.get_data(as_text=True)
    payload = resp.get_json()
    assert payload["success"] is True
    assert payload["count"] == 2

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute(
            "SELECT question, option1, option2, answer, explanation, mandatory FROM questions WHERE section_id = 319 ORDER BY display_order ASC"
        ).fetchall()
        assert len(rows) == 2

        # Row 1: double-escaped LaTeX normalized to single backslash, OPTION B resolved to "12", mandatory = 1
        assert r"\frac{x}{2}" in rows[0]["question"]
        assert r"\\frac" not in rows[0]["question"]
        assert rows[0]["answer"] == "12"
        assert r"\implies" in rows[0]["explanation"]
        assert rows[0]["mandatory"] == 1

        # Row 2: full-text math answer matched & normalized, mandatory = 0
        assert rows[1]["option1"] == r"$\ce{H2O}$"
        assert rows[1]["answer"] == r"$\ce{H2O}$"
        assert rows[1]["mandatory"] == 0
    finally:
        conn.close()
