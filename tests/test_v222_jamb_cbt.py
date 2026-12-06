"""
CogniTara v2.22.0 Automated Test Suite:
JAMB UTME CBT Suite, Extensible Standardized Bank Mirror, Secret Random-Year Backfill,
400-Point Scoring, Offline Flask Routes + RBAC, Copilot Parity + Undo, and Telemetry.
"""

from __future__ import annotations

import json
import os
import sqlite3
from pathlib import Path

import pytest
from werkzeug.security import generate_password_hash

from cognitara.database.bank_db import get_bank_connection, resolve_bank_db_path
from cognitara.services.standardized_exam_engine import (
    assemble_standardized_paper,
    get_standardized_bank_catalog,
    get_standardized_topics,
    grade_standardized_paper,
    normalize_standardized_config,
    strip_paper_for_student,
)
from cognitara.services.usage_telemetry import FEATURE_CATALOG, classify_request_feature


def _bank_has_jamb_data() -> bool:
    if not os.path.exists(resolve_bank_db_path()):
        return False
    conn = get_bank_connection()
    try:
        cnt = int(conn.execute("SELECT COUNT(*) FROM std_questions WHERE status = 'published'").fetchone()[0] or 0)
        return cnt >= 1000
    finally:
        conn.close()


pytestmark = pytest.mark.skipif(
    not _bank_has_jamb_data(),
    reason="Local mirrored cognitara_bank.db is required for JAMB bank assembly tests.",
)


# ---------------------------------------------------------------------------
# 1. Mirrored Question Bank & Extensibility
# ---------------------------------------------------------------------------

def test_bank_catalog_has_jamb_and_extensible_exam_bodies():
    cat = get_standardized_bank_catalog("JAMB")
    assert cat["total_questions"] >= 30000
    body_codes = {b["code"] for b in cat["exam_bodies"]}
    assert {"JAMB", "WAEC", "NECO", "JUPEB", "BECE"}.issubset(body_codes)

    subj_codes = {s["code"] for s in cat["subjects"]}
    assert {"eng", "mth", "phy", "chm", "bio"}.issubset(subj_codes)
    assert len(cat["years"]) >= 40
    assert len(cat["english_blueprint"]) == 8
    assert sum(int(s["count"]) for s in cat["english_blueprint"]) == 60


# ---------------------------------------------------------------------------
# 2. Authentic JAMB Full Mock, Subject, Topic, Custom & Secret Backfill
# ---------------------------------------------------------------------------

def test_full_jamb_mock_180_questions_and_english_8_section_blueprint():
    cfg = normalize_standardized_config({
        "exam_body": "jamb",
        "mode": "full_mock",
        "subjects": [
            {"code": "eng", "count": 60},
            {"code": "mth", "count": 40},
            {"code": "phy", "count": 40},
            {"code": "chm", "count": 40},
        ],
    })
    assert cfg["duration_minutes"] == 120
    assert cfg["score_scale"] == 400
    assert cfg["per_subject_scale"] == 100

    paper = assemble_standardized_paper(cfg, seed="full_mock_seed_1")
    assert paper["total_questions"] == 180
    assert len(paper["subjects"]) == 4

    # Verify zero duplicate question IDs across entire paper
    qids = [q["question_id"] for q in paper["questions"]]
    assert len(qids) == len(set(qids)) == 180

    # Verify Use of English has exactly 60 questions covering all 8 official sections
    eng_qs = [q for q in paper["questions"] if q["subject_code"] == "eng"]
    assert len(eng_qs) == 60
    sec_counts = {}
    for q in eng_qs:
        k = q["section_key"] or q["section_label"]
        sec_counts[k] = sec_counts.get(k, 0) + 1
    assert sec_counts.get("comprehension", 0) == 5
    assert sec_counts.get("cloze", 0) == 10
    assert sec_counts.get("novel", 0) == 10
    assert sec_counts.get("interpretation", 0) == 5
    assert sec_counts.get("antonyms", 0) == 5
    assert sec_counts.get("synonyms", 0) == 5
    assert sec_counts.get("grammar", 0) == 10
    assert sec_counts.get("oral", 0) == 10


def test_subject_defaults_english_60m_others_40m():
    eng_cfg = normalize_standardized_config({"mode": "subject", "subjects": [{"code": "eng"}]})
    assert eng_cfg["duration_minutes"] == 60
    assert eng_cfg["subjects"][0]["count"] == 60
    assert eng_cfg["score_scale"] == 100

    mth_cfg = normalize_standardized_config({"mode": "subject", "subjects": [{"code": "mth"}]})
    assert mth_cfg["duration_minutes"] == 40
    assert mth_cfg["subjects"][0]["count"] == 40
    assert mth_cfg["score_scale"] == 100


def test_topic_by_topic_and_custom_modes():
    cat = get_standardized_bank_catalog("JAMB")
    mth = next(s for s in cat["subjects"] if s["code"] == "mth")
    topics = get_standardized_topics(int(mth["id"]))
    assert len(topics) >= 10
    picked_topic = max(topics, key=lambda t: int(t["question_count"]))

    topic_cfg = normalize_standardized_config({
        "mode": "topic",
        "subjects": [{"subject_id": mth["id"], "count": 15}],
        "topic_ids": [picked_topic["id"]],
        "duration_minutes": 25,
    })
    paper = assemble_standardized_paper(topic_cfg, seed="topic_seed")
    assert paper["total_questions"] == 15
    assert paper["duration_minutes"] == 25

    custom_cfg = normalize_standardized_config({
        "mode": "custom",
        "subjects": [{"code": "phy", "count": 12}, {"code": "chm", "count": 18}],
        "duration_minutes": 35,
    })
    cpaper = assemble_standardized_paper(custom_cfg, seed="custom_seed")
    assert cpaper["total_questions"] == 30
    assert cpaper["score_scale"] == 200


def test_secret_random_year_backfill_and_zero_student_leakage():
    # 1984 Mathematics has 38 published questions -> must secretly backfill 2 non-duplicate Qs to reach 40
    mth_1984 = normalize_standardized_config({
        "mode": "subject",
        "subjects": [{"code": "mth", "count": 40}],
        "year_mode": "specific",
        "target_year": 1984,
    })
    paper_mth = assemble_standardized_paper(mth_1984, seed="backfill_1984")
    assert paper_mth["total_questions"] == 40
    assert paper_mth["meta"]["secret_backfilled_count"] >= 2
    assert len({q["question_id"] for q in paper_mth["questions"]}) == 40

    # 2022 English has < 60 published questions -> must secretly backfill to 60
    eng_2022 = normalize_standardized_config({
        "mode": "subject",
        "subjects": [{"code": "eng", "count": 60}],
        "year_mode": "specific",
        "target_year": 2022,
    })
    paper_eng = assemble_standardized_paper(eng_2022, seed="backfill_2022")
    assert paper_eng["total_questions"] == 60
    assert len({q["question_id"] for q in paper_eng["questions"]}) == 60

    # Student payload MUST NOT leak answer, explanation, source_year, difficulty, or backfill metadata!
    stripped = strip_paper_for_student(paper_mth)
    assert "meta" not in stripped
    assert "secret_backfilled_count" not in json.dumps(stripped)
    for q in stripped["questions"]:
        assert "answer" not in q
        assert "explanation" not in q
        assert "source_year" not in q
        assert "difficulty" not in q


def test_official_400_point_jamb_scoring_and_remarks():
    cfg = normalize_standardized_config({
        "mode": "full_mock",
        "subjects": [
            {"code": "eng", "count": 60},
            {"code": "mth", "count": 40},
            {"code": "phy", "count": 40},
            {"code": "chm", "count": 40},
        ],
    })
    paper = assemble_standardized_paper(cfg, seed="score_seed")
    # Answer 80% of every subject right -> 80 * 4 = 320 / 400 (Distinction)
    answers = {}
    by_subj = {}
    for q in paper["questions"]:
        by_subj.setdefault(q["subject_code"], []).append(q)
    for code, qs in by_subj.items():
        right_n = int(round(len(qs) * 0.8))
        for i, q in enumerate(qs):
            if i < right_n:
                answers[q["question_id"]] = q["answer"]
            else:
                wrong = "A" if q["answer"] != "A" else "B"
                answers[q["question_id"]] = wrong

    res = grade_standardized_paper(paper, answers, include_review=True)
    assert res["jamb_max_score"] == 400
    assert res["jamb_aggregate"] == 320
    assert "Distinction" in res["remark"]
    assert len(res["subjects"]) == 4
    assert all(s["jamb_score"] == 80 for s in res["subjects"])
    assert len(res["review"]) == 180


# ---------------------------------------------------------------------------
# 3. Offline Flask E2E: Teacher Create, Admin Blocked, Student Sit + Submit
# ---------------------------------------------------------------------------

def _make_flask_test_app(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "jamb_test_exam.db"
    monkeypatch.setenv("COGNITARA_TESTING_BYPASS_LICENSE", "1")
    monkeypatch.setenv("COGNITARA_DB_NAME", str(db_file))
    monkeypatch.setenv("COGNITARA_DB_PATH", str(db_file))
    monkeypatch.setattr("cognitara.config.Config.DATABASE_NAME", str(db_file))
    monkeypatch.setattr("cognitara.database.connection.Config.DATABASE_NAME", str(db_file))

    from cognitara.database.bootstrap import ensure_core_database_initialized
    from cognitara import create_app

    ensure_core_database_initialized(str(db_file), seed_sample_users=False)
    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = str(db_file)
    conn = sqlite3.connect(str(db_file))
    conn.row_factory = sqlite3.Row
    conn.execute(
        "INSERT OR IGNORE INTO admin (username, password) VALUES (?, ?)",
        ("jamb_admin", generate_password_hash("Admin1234!")),
    )
    conn.execute(
        "INSERT INTO teachers (username, password, full_name, class, teaching_classes) VALUES (?, ?, ?, ?, ?)",
        ("jamb_teacher", generate_password_hash("Teach1234!"), "Mr. Tunde", "SS 3", "SS 3,SS 2"),
    )
    conn.execute(
        "INSERT INTO students (username, full_name, password, class, specialisation, status) VALUES (?, ?, ?, ?, ?, 'approved')",
        ("jamb_student", "Chidi Okafor", generate_password_hash("Stud1234!"), "SS 3", "Science"),
    )
    conn.commit()
    conn.close()
    return app, db_file


def test_offline_jamb_cbt_teacher_admin_rbac_and_student_end_to_end(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    app, db_file = _make_flask_test_app(tmp_path, monkeypatch)

    # 1. Admin CANNOT create JAMB exams (403) but CAN view oversight page & list
    admin_client = app.test_client()
    with admin_client.session_transaction() as sess:
        sess["admin_id"] = 1
        sess["admin_username"] = "jamb_admin"
    assert admin_client.get("/admin/jamb-cbt").status_code == 200
    assert admin_client.get("/api/teacher/jamb-cbt/exams").status_code == 200
    r_block = admin_client.post(
        "/api/teacher/jamb-cbt/create",
        json={"mode": "subject", "target_class": "SS 3", "subjects": [{"code": "mth", "count": 10}]},
    )
    assert r_block.status_code == 403

    # 2. Teacher creates JAMB exam for assigned class SS 3, blocked for unassigned JSS 1
    teacher_client = app.test_client()
    conn = sqlite3.connect(str(db_file))
    tid = int(conn.execute("SELECT id FROM teachers WHERE username = 'jamb_teacher'").fetchone()[0])
    sid = int(conn.execute("SELECT id FROM students WHERE username = 'jamb_student'").fetchone()[0])
    conn.close()
    with teacher_client.session_transaction() as sess:
        sess["teacher_id"] = tid
        sess["teacher_username"] = "jamb_teacher"

    assert teacher_client.get("/teacher/jamb-cbt").status_code == 200
    r_bad_cls = teacher_client.post(
        "/api/teacher/jamb-cbt/create",
        json={"mode": "subject", "target_class": "JSS 1", "subjects": [{"code": "mth", "count": 10}]},
    )
    assert r_bad_cls.status_code == 403

    r_ok = teacher_client.post(
        "/api/teacher/jamb-cbt/create",
        json={
            "name": "SS 3 UTME Science Mock",
            "mode": "custom",
            "target_class": "SS 3",
            "duration_minutes": 45,
            "subjects": [{"code": "eng", "count": 12}, {"code": "mth", "count": 8}],
            "allow_calculator": True,
            "show_explanations": True,
            "active": True,
        },
    )
    assert r_ok.status_code == 200
    created = r_ok.get_json()
    assert created["ok"] is True
    exam_id = int(created["exam_id"])
    assert created["total_questions"] == 20
    assert created["score_scale"] == 200

    # 3. Student starts, renders authentic green JAMB hall, answers, and submits!
    stu_client = app.test_client()
    with stu_client.session_transaction() as sess:
        sess["student_id"] = sid
        sess["username"] = "jamb_student"
        sess["student_class"] = "SS 3"

    r_start = stu_client.get(f"/exam_start/{exam_id}")
    assert r_start.status_code == 200
    assert b"jamb-logo.png" in r_start.data

    r_begin = stu_client.get(f"/exam_begin/{exam_id}", follow_redirects=False)
    assert r_begin.status_code in (302, 303)

    r_hall = stu_client.get(f"/exam/{exam_id}")
    assert r_hall.status_code == 200
    html = r_hall.data.decode("utf-8")
    assert "Joint Admissions and Matriculation Board" in html
    assert "jamb-logo.png" in html
    # Never leak source_year or secret_backfilled_count into student HTML
    assert "secret_backfilled_count" not in html
    assert '"source_year"' not in html

    # Read frozen attempt & answer first 10 questions correctly
    conn = sqlite3.connect(str(db_file))
    conn.row_factory = sqlite3.Row
    sc_row = conn.execute("SELECT id, std_paper_json FROM scores WHERE student_id = ? AND exam_id = ?", (sid, exam_id)).fetchone()
    assert sc_row is not None
    attempt_id = int(sc_row["id"])
    paper = json.loads(sc_row["std_paper_json"])
    conn.close()

    ans_payload = {}
    for q in paper["questions"]:
        ans_payload[q["question_id"]] = q["answer"]
        r_save = stu_client.post(
            "/api/std-exam/save-answer",
            json={"attempt_id": attempt_id, "question_id": q["question_id"], "answer": q["answer"]},
        )
        assert r_save.status_code == 200

    r_sub = stu_client.post(
        "/api/std-exam/submit",
        json={"attempt_id": attempt_id, "answers": ans_payload},
    )
    assert r_sub.status_code == 200
    sub_json = r_sub.get_json()
    assert sub_json["ok"] is True
    jamb_res = sub_json["jamb_result"]
    assert jamb_res["jamb_aggregate"] == 200
    assert jamb_res["jamb_max_score"] == 200
    assert jamb_res["raw_correct"] == 20

    r_res = stu_client.get(f"/api/std-exam/result/{attempt_id}")
    assert r_res.status_code == 200
    res_json = r_res.get_json()
    assert res_json["ok"] is True
    assert res_json["jamb_result"]["jamb_aggregate"] == 200


# ---------------------------------------------------------------------------
# 4. Copilot Parity (Read Tools, Teacher Write + Undo, Admin Refusal) & Telemetry
# ---------------------------------------------------------------------------

def test_copilot_jamb_tools_teacher_undo_and_admin_refusal(tmp_path: Path):
    from cognitara.services.copilot_tools import (
        ActorContext,
        CopilotForbiddenError,
        execute_write_action,
        run_read_tool,
    )

    db_file = tmp_path / "copilot_jamb.db"
    conn = sqlite3.connect(str(db_file))
    conn.row_factory = sqlite3.Row
    conn.executescript("""
        CREATE TABLE admin (id INTEGER PRIMARY KEY, username TEXT, password TEXT);
        CREATE TABLE teachers (id INTEGER PRIMARY KEY, username TEXT, full_name TEXT, password TEXT, class TEXT, teaching_classes TEXT, status TEXT);
        CREATE TABLE students (id INTEGER PRIMARY KEY, username TEXT, full_name TEXT, class TEXT, status TEXT);
        CREATE TABLE classes (id INTEGER PRIMARY KEY, name TEXT, active INTEGER DEFAULT 1);
        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT, class TEXT, duration INTEGER, active INTEGER DEFAULT 1,
            deactivated INTEGER DEFAULT 0, teacher_id INTEGER, subject_tag TEXT,
            specialisation_tag TEXT, specialisation TEXT, max_warnings INTEGER DEFAULT 5,
            calculator_type TEXT DEFAULT 'basic', result_release_policy TEXT DEFAULT 'immediate',
            results_released INTEGER DEFAULT 1, difficulty_balance_mode TEXT DEFAULT 'balanced_auto',
            difficulty_mix_easy INTEGER DEFAULT 30, difficulty_mix_medium INTEGER DEFAULT 50,
            difficulty_mix_hard INTEGER DEFAULT 20, exam_body TEXT DEFAULT '', std_config_json TEXT
        );
        CREATE TABLE exam_sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER, section_name TEXT,
            section_order INTEGER, questions_to_show INTEGER, randomize INTEGER DEFAULT 1, active INTEGER DEFAULT 1
        );
        CREATE TABLE scores (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, exam_id INTEGER, score INTEGER, total INTEGER);
        CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, role TEXT, action TEXT, details TEXT, timestamp TEXT);
        INSERT INTO admin VALUES (1, 'principal', 'hash');
        INSERT INTO teachers VALUES (10, 't_math', 'Mr. Ade', 'hash', 'SS 3', '["SS 3"]', 'approved');
        INSERT INTO classes VALUES (1, 'SS 3', 1);
    """)
    conn.commit()

    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")
    teacher = ActorContext(role="teacher", user_id=10, username="t_math", display_name="Mr. Ade")

    # Both Admin & Teacher can read bank summary and syllabus topics
    sum_a = run_read_tool(conn, admin, "get_standardized_bank_summary", {"exam_body": "JAMB"})
    assert sum_a["ok"] is True
    assert sum_a["total_questions"] >= 30000
    assert len(sum_a["english_blueprint"]) == 8

    topics_t = run_read_tool(conn, teacher, "list_standardized_topics", {"subject_code": "mth"})
    assert topics_t["ok"] is True
    assert topics_t["topics_count"] >= 10

    # Admin MUST be blocked from creating JAMB CBT exams
    with pytest.raises((CopilotForbiddenError, PermissionError)):
        execute_write_action(
            conn,
            admin,
            "create_jamb_cbt_exam",
            {"mode": "subject", "target_class": "SS 3", "subjects": [{"code": "mth", "count": 20}]},
        )

    # Teacher creates JAMB CBT exam via Copilot, then Undoes cleanly!
    created = execute_write_action(
        conn,
        teacher,
        "create_jamb_cbt_exam",
        {
            "name": "Copilot SS 3 JAMB Math Sprint",
            "mode": "subject",
            "target_class": "SS 3",
            "subjects": [{"code": "mth", "count": 40}],
        },
    )
    assert created["ok"] is True
    eid = int(created["exam_id"])
    assert created["total_questions"] == 40
    assert created["duration_minutes"] == 40
    assert conn.execute("SELECT exam_body FROM exams WHERE id = ?", (eid,)).fetchone()[0] == "jamb"

    undone = execute_write_action(
        conn,
        teacher,
        "create_jamb_cbt_exam",
        {},
        undo=True,
        undo_payload=created["undo_payload"],
    )
    assert undone["ok"] is True
    assert conn.execute("SELECT COUNT(*) FROM exams WHERE id = ?", (eid,)).fetchone()[0] == 0
    conn.close()


def test_usage_telemetry_registers_jamb_cbt_modules():
    keys = {f["key"] for f in FEATURE_CATALOG}
    assert "jamb_cbt_builder" in keys
    assert "jamb_cbt_exam_room" in keys
    assert len(FEATURE_CATALOG) == 36
    assert classify_request_feature("/teacher/jamb-cbt", "GET", "teacher") == "jamb_cbt_builder"
    assert classify_request_feature("/admin/jamb-cbt", "GET", "admin") == "jamb_cbt_builder"
    assert classify_request_feature("/api/std-exam/submit", "POST", "student") == "jamb_cbt_exam_room"
