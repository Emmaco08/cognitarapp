"""
Task 7 TDD Suite: Full Admin & Teacher Copilot Parity Across All v2.21 Pillars.

Covers:
  1. Admin Copilot tools + 30-min HMAC Undo:
     - grant_ce_teacher_access (global & single-exam), list_ce_teacher_access, revoke_ce_teacher_access
     - set_teacher_student_registration_mode
     - manage_exam_collaborators (add/update/remove co_teacher & editor), list_exam_collaborators, enhanced reassign_teacher_exams
     - manage_school_subjects (add, update/rename propagation, archive, merge, seed_standard), list_school_subjects
     - get_usage_insights_report (zero banned dashes, accurate adoption/top/unused/recommendations)
  2. Teacher Copilot tools & strict governance:
     - teacher_register_student across all 3 school modes (disabled, pending_approval, direct_approve) + unassigned class & duplicate checks
     - analyze_exam_difficulty_balance & bulk_update_question_difficulty (+ Undo) + insert_questions_to_exam difficulty persistence
     - Strict registered subject catalog enforcement in create_exam & update_exam_settings
     - Collaborator RBAC in Copilot (owner vs co_teacher vs editor vs unassigned teacher_id IS NULL)
  3. Review Focus #3 (Delegated Teacher CE Copilot RBAC):
     - Teacher with 0 CE grants gets 0 CE tool declarations and PermissionError on CE tools
     - Teacher with single-exam questions_only grant gets ONLY CE question tools for that exam; blocked on other CE exam, approve_ce_candidates, create_ce_exam, update_ce_settings
     - Teacher with single-exam full_access is STILL blocked on other CE exams, create_ce_exam, get_ce_settings, update_ce_settings
     - Teacher with global full_access can create_ce_exam and update_ce_settings, but is STILL blocked from grant_ce_teacher_access (Admin-only)
  4. TypeScript & UI Slash Command Parity:
     - web/lib/copilot-schemas.ts, web/lib/copilot-admin-v219.ts, web/lib/copilot-tools-v2.ts, web/lib/copilot-tools.ts
     - Admin-only slash commands (/usage-insights, /subjects, /ce-staff, /handover) in Offline JS & Online TSX with zero Teacher bleed-through
"""

from __future__ import annotations

import os
import sqlite3
from pathlib import Path

import pytest

from cognitara.database.bootstrap import ensure_core_database_initialized
from cognitara.services.copilot_schemas import (
    READ_TOOL_SCHEMAS,
    WRITE_ACTION_SCHEMAS,
    build_app_knowledge_block,
    build_gemini_tool_declarations,
    build_openai_tools,
    detect_teacher_admin_only_request,
)
from cognitara.services.copilot_tools import (
    ActorContext,
    CopilotForbiddenError,
    build_actor_profile,
    can_actor_access_exam,
    execute_write_action,
    run_read_tool,
)
from cognitara.services.usage_telemetry import record_feature_usage

REPO_ROOT = Path(__file__).resolve().parents[1]


def _make_v221_db(tmp_path: Path) -> sqlite3.Connection:
    db_file = tmp_path / "test_v221_copilot.db"
    os.environ["DATABASE_PATH"] = str(db_file)
    ensure_core_database_initialized(str(db_file), seed_sample_users=False)
    conn = sqlite3.connect(str(db_file))
    conn.row_factory = sqlite3.Row

    # Seed admin, teachers, classes, exams, CE exams
    conn.execute("INSERT OR IGNORE INTO admin (id, username, password) VALUES (1, 'principal', 'hash')")
    conn.execute("INSERT OR IGNORE INTO classes (name, level_category, display_order, active) VALUES ('JSS 1', 'Secondary', 1, 1)")
    conn.execute("INSERT OR IGNORE INTO classes (name, level_category, display_order, active) VALUES ('SS 1', 'Secondary', 2, 1)")
    conn.execute("INSERT OR IGNORE INTO classes (name, level_category, display_order, active) VALUES ('SS 2', 'Secondary', 3, 1)")

    conn.execute(
        "INSERT INTO teachers (id, username, password, full_name, teaching_classes, class_teacher_of) "
        "VALUES (10, 't_ada', 'hash', 'Ada Lovelace', 'SS 1,SS 2', 'SS 1')"
    )
    conn.execute(
        "INSERT INTO teachers (id, username, password, full_name, teaching_classes, class_teacher_of) "
        "VALUES (11, 't_ben', 'hash', 'Ben Okafor', 'JSS 1,SS 1', '')"
    )
    conn.execute(
        "INSERT INTO teachers (id, username, password, full_name, teaching_classes, class_teacher_of) "
        "VALUES (12, 't_chidi', 'hash', 'Chidi Eze', 'SS 2', '')"
    )

    # Seed subjects (ensure Mathematics, Physics, Chemistry exist cleanly)
    conn.execute(
        "INSERT OR IGNORE INTO subjects (sync_uid, name, code, department, active, display_order) "
        "VALUES ('subj:mathematics', 'Mathematics', 'MTH', 'STEM', 1, 1)"
    )
    conn.execute(
        "INSERT OR IGNORE INTO subjects (sync_uid, name, code, department, active, display_order) "
        "VALUES ('subj:physics', 'Physics', 'PHY', 'STEM', 1, 2)"
    )
    conn.execute(
        "INSERT OR IGNORE INTO subjects (sync_uid, name, code, department, active, display_order) "
        "VALUES ('subj:maths-dup', 'Maths', 'MTH2', 'STEM', 1, 3)"
    )

    math_id = int(conn.execute("SELECT id FROM subjects WHERE name = 'Mathematics'").fetchone()[0])
    maths_dup_id = int(conn.execute("SELECT id FROM subjects WHERE name = 'Maths'").fetchone()[0])

    # Regular exams: #100 owned by Ada, #101 owned by Ada (for merge test), #102 unassigned (teacher_id IS NULL)
    conn.execute(
        "INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag, subject_id, difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard) "
        "VALUES (100, 'SS 1 Physics Midterm', 'SS 1', 45, 0, 10, 'Physics', (SELECT id FROM subjects WHERE name='Physics'), 'balanced_auto', 30, 50, 20)"
    )
    conn.execute(
        "INSERT INTO exam_sections (id, exam_id, section_name, questions_to_show, randomize, section_order, active) "
        "VALUES (200, 100, 'Section A', 6, 1, 1, 1)"
    )
    # 9 questions: 3 easy, 3 medium, 3 hard
    for idx in range(1, 10):
        diff = "easy" if idx <= 3 else ("medium" if idx <= 6 else "hard")
        conn.execute(
            "INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, difficulty, display_order) "
            "VALUES (100, 200, ?, 'A1', 'B2', 'C3', 'D4', 'A1', ?, ?)",
            (f"Physics Q{idx}?", diff, idx),
        )

    conn.execute(
        "INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag, subject_id) "
        "VALUES (101, 'SS 1 Maths Quiz', 'SS 1', 30, 0, 10, 'Maths', ?)",
        (maths_dup_id,),
    )
    conn.execute(
        "INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag, subject_id) "
        "VALUES (102, 'Unassigned Legacy Exam', 'SS 1', 30, 0, NULL, 'Mathematics', ?)",
        (math_id,),
    )

    # Seed one student & live attempt on exam 100 for collaborator RBAC tests
    conn.execute(
        "INSERT INTO students (id, username, password, full_name, class, status) "
        "VALUES (500, 'stu_zara', 'hash', 'Zara Bello', 'SS 1', 'approved')"
    )
    conn.execute(
        "INSERT INTO scores (id, student_id, exam_id, score, total, percentage, submitted, status, is_paused, remaining_time, warnings_count) "
        "VALUES (600, 500, 100, 0, 6, 0, 0, 'in_progress', 0, 1800, 1)"
    )

    # Seed 2 Common Entrance exams
    conn.execute(
        "INSERT INTO ce_exams (id, name, description, target_class, duration, passing_score, active) "
        "VALUES (301, '2026 JSS 1 Entrance', 'Batch A', 'JSS 1', 60, 50, 1)"
    )
    conn.execute(
        "INSERT INTO ce_sections (id, exam_id, section_name, section_order, active) VALUES (401, 301, 'Mathematics', 1, 1)"
    )
    conn.execute(
        "INSERT INTO ce_questions (exam_id, section_id, question, option1, option2, option3, option4, answer, difficulty) "
        "VALUES (301, 401, 'What is 2 + 2?', '3', '4', '5', '6', '4', 'easy')"
    )
    conn.execute(
        "INSERT INTO ce_exams (id, name, description, target_class, duration, passing_score, active) "
        "VALUES (302, '2026 SS 1 Transfer Entrance', 'Batch B', 'SS 1', 60, 55, 1)"
    )
    conn.execute(
        "INSERT INTO ce_sections (id, exam_id, section_name, section_order, active) VALUES (402, 302, 'English', 1, 1)"
    )
    conn.execute(
        "INSERT INTO ce_questions (exam_id, section_id, question, option1, option2, option3, option4, answer, difficulty) "
        "VALUES (302, 402, 'Synonym of bright?', 'Dark', 'Luminous', 'Cold', 'Heavy', 'Luminous', 'medium')"
    )
    # Seed a CE candidate + pending attempt on 301
    conn.execute(
        "INSERT INTO ce_students (id, username, password, full_name, exam_id) VALUES (701, 'ce_kemi', 'hash', 'Kemi Ade', 301)"
    )
    conn.execute(
        "INSERT INTO ce_attempts (id, student_id, exam_id, score, total, percentage, passed, status, completed_at) "
        "VALUES (801, 701, 301, 8, 10, 80.0, 1, 'pending', CURRENT_TIMESTAMP)"
    )

    # Seed telemetry hits so usage insights report has real metrics
    record_feature_usage(conn, "admin_dashboard", "admin", "desktop", "admin:1", duration_ms=12)
    record_feature_usage(conn, "teacher_exam_authoring", "teacher", "desktop", "teacher:10", duration_ms=25)
    record_feature_usage(conn, "teacher_copilot", "teacher", "mobile", "teacher:10", duration_ms=80)

    conn.commit()
    return conn


def test_admin_copilot_ce_delegation_and_undo(tmp_path: Path):
    conn = _make_v221_db(tmp_path)
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")

    # 1. Grant single-exam questions_only access to Ada on CE exam 301
    res = execute_write_action(
        conn,
        admin,
        "grant_ce_teacher_access",
        {"teacher_name": "Ada Lovelace", "ce_exam_id": 301, "permission_level": "questions_only"},
    )
    assert res["ok"] is True
    assert res["permission_level"] == "questions_only"
    assert res["undo_payload"]["undo_sig"]

    # 2. List CE teacher access
    listed = run_read_tool(conn, admin, "list_ce_teacher_access", {"teacher_id": 10})
    assert listed["ok"] is True
    assert listed["count"] == 1
    assert listed["grants"][0]["ce_exam_id"] == 301
    assert listed["grants"][0]["permission_level"] == "questions_only"

    # 3. Revoke with Undo, then Undo restores the grant!
    rev = execute_write_action(
        conn,
        admin,
        "revoke_ce_teacher_access",
        {"teacher_id": 10, "ce_exam_id": 301},
    )
    assert rev["ok"] is True
    assert run_read_tool(conn, admin, "list_ce_teacher_access", {"teacher_id": 10})["count"] == 0

    undone_rev = execute_write_action(
        conn,
        admin,
        "revoke_ce_teacher_access",
        {},
        undo=True,
        undo_payload=rev["undo_payload"],
    )
    assert undone_rev["ok"] is True
    assert run_read_tool(conn, admin, "list_ce_teacher_access", {"teacher_id": 10})["count"] == 1

    # 4. Undo original grant removes it cleanly
    undone_grant = execute_write_action(
        conn,
        admin,
        "grant_ce_teacher_access",
        {},
        undo=True,
        undo_payload=res["undo_payload"],
    )
    assert undone_grant["ok"] is True
    assert run_read_tool(conn, admin, "list_ce_teacher_access", {"teacher_id": 10})["count"] == 0


def test_admin_copilot_student_reg_mode_collaborators_subjects_and_usage_insights(tmp_path: Path):
    conn = _make_v221_db(tmp_path)
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")

    # 1. set_teacher_student_registration_mode + Undo
    r_mode = execute_write_action(conn, admin, "set_teacher_student_registration_mode", {"mode": "pending_approval"})
    assert r_mode["ok"] is True
    assert r_mode["mode"] == "pending_approval"
    assert conn.execute("SELECT teacher_student_registration_mode FROM school_settings WHERE id = 1").fetchone()[0] == "pending_approval"

    r_undo = execute_write_action(conn, admin, "set_teacher_student_registration_mode", {}, undo=True, undo_payload=r_mode["undo_payload"])
    assert r_undo["ok"] is True
    assert conn.execute("SELECT teacher_student_registration_mode FROM school_settings WHERE id = 1").fetchone()[0] == "disabled"

    # 2. manage_exam_collaborators (add, list, remove) + Undo
    c_add = execute_write_action(
        conn,
        admin,
        "manage_exam_collaborators",
        {"operation": "add", "exam_id": 100, "teacher_name": "Ben Okafor", "access_role": "co_teacher"},
    )
    assert c_add["ok"] is True
    c_list = run_read_tool(conn, admin, "list_exam_collaborators", {"exam_id": 100})
    assert c_list["ok"] is True
    assert c_list["count"] == 1
    assert c_list["collaborators"][0]["access_role"] == "co_teacher"

    c_undo = execute_write_action(conn, admin, "manage_exam_collaborators", {}, undo=True, undo_payload=c_add["undo_payload"])
    assert c_undo["ok"] is True
    assert run_read_tool(conn, admin, "list_exam_collaborators", {"exam_id": 100})["count"] == 0

    # 3. manage_school_subjects: add, rename propagation, merge (+ Undo), seed_standard
    s_add = execute_write_action(
        conn,
        admin,
        "manage_school_subjects",
        {"operation": "add", "name": "Data Processing", "code": "DPR", "department": "STEM"},
    )
    assert s_add["ok"] is True
    s_list = run_read_tool(conn, admin, "list_school_subjects", {"with_department_analytics": True})
    assert s_list["ok"] is True
    assert any(s["name"] == "Data Processing" for s in s_list["subjects"])

    # Merge 'Maths' -> 'Mathematics' and verify exam #101 moves to Mathematics, then Undo restores Maths!
    s_merge = execute_write_action(
        conn,
        admin,
        "manage_school_subjects",
        {"operation": "merge", "source_name": "Maths", "target_name": "Mathematics"},
    )
    assert s_merge["ok"] is True
    assert s_merge["moved_exams"] >= 1
    assert conn.execute("SELECT subject_tag FROM exams WHERE id = 101").fetchone()[0] == "Mathematics"

    s_merge_undo = execute_write_action(conn, admin, "manage_school_subjects", {}, undo=True, undo_payload=s_merge["undo_payload"])
    assert s_merge_undo["ok"] is True
    assert conn.execute("SELECT subject_tag FROM exams WHERE id = 101").fetchone()[0] == "Maths"

    # Seed standard 24 subjects
    s_seed = execute_write_action(conn, admin, "manage_school_subjects", {"operation": "seed_standard"})
    assert s_seed["ok"] is True
    assert s_seed["added"] >= 15

    # 4. get_usage_insights_report (Admin-only, zero banned dashes)
    from cognitara.services.usage_telemetry import FEATURE_CATALOG

    report = run_read_tool(conn, admin, "get_usage_insights_report", {"window_days": 30})
    assert report["ok"] is True
    assert report["used_features_count"] >= 3
    assert report["total_features_count"] == len(FEATURE_CATALOG)
    assert isinstance(report["unused_features"], list)
    assert isinstance(report["recommendations"], list)
    combined_rec = " ".join(str(x) for x in report["recommendations"])
    assert "\u2014" not in combined_rec and "\u2013" not in combined_rec

    # Teacher must NOT be able to read usage insights
    teacher = ActorContext(role="teacher", user_id=10, username="t_ada", display_name="Ada Lovelace")
    with pytest.raises(CopilotForbiddenError):
        run_read_tool(conn, teacher, "get_usage_insights_report", {"window_days": 30})


def test_teacher_copilot_student_registration_all_three_modes(tmp_path: Path):
    conn = _make_v221_db(tmp_path)
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")
    ada = ActorContext(role="teacher", user_id=10, username="t_ada", display_name="Ada Lovelace")

    # Mode 1: disabled -> PermissionError
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(
            conn,
            ada,
            "teacher_register_student",
            {"full_name": "Tunde Salami", "username": "tunde_s", "class_name": "SS 1"},
        )

    # Mode 2: pending_approval -> pending_registrations with provenance
    execute_write_action(conn, admin, "set_teacher_student_registration_mode", {"mode": "pending_approval"})
    r_pend = execute_write_action(
        conn,
        ada,
        "teacher_register_student",
        {"full_name": "Tunde Salami", "username": "tunde_s", "class_name": "SS 1"},
    )
    assert r_pend["ok"] is True
    assert r_pend["status"] == "pending"
    row_p = conn.execute(
        "SELECT registered_by_role, registered_by_teacher_id, registered_by_name FROM pending_registrations WHERE LOWER(username) = 'tunde_s'"
    ).fetchone()
    assert row_p["registered_by_role"] == "teacher"
    assert int(row_p["registered_by_teacher_id"]) == 10
    assert row_p["registered_by_name"] == "Ada Lovelace"

    # Case-insensitive cross-table duplicate rejected!
    with pytest.raises(ValueError, match="already"):
        execute_write_action(
            conn,
            ada,
            "teacher_register_student",
            {"full_name": "Tunde Duplicate", "username": "TUNDE_S", "class_name": "SS 1"},
        )

    # Unassigned class (Ada only teaches SS 1, SS 2 - NOT JSS 1) rejected!
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(
            conn,
            ada,
            "teacher_register_student",
            {"full_name": "Wrong Class Student", "username": "wrong_cls", "class_name": "JSS 1"},
        )

    # Mode 3: direct_approve -> students directly with status='approved' & provenance + Undo!
    execute_write_action(conn, admin, "set_teacher_student_registration_mode", {"mode": "direct_approve"})
    r_dir = execute_write_action(
        conn,
        ada,
        "teacher_register_student",
        {"full_name": "Ngozi Okafor", "username": "ngozi_o", "class_name": "SS 2"},
    )
    assert r_dir["ok"] is True
    assert r_dir["status"] == "approved"
    row_s = conn.execute(
        "SELECT status, registered_by_role, registered_by_teacher_id FROM students WHERE LOWER(username) = 'ngozi_o'"
    ).fetchone()
    assert row_s["status"] == "approved"
    assert row_s["registered_by_role"] == "teacher"
    assert int(row_s["registered_by_teacher_id"]) == 10

    # Undo removes newly registered student
    r_dir_undo = execute_write_action(conn, ada, "teacher_register_student", {}, undo=True, undo_payload=r_dir["undo_payload"])
    assert r_dir_undo["ok"] is True
    assert conn.execute("SELECT 1 FROM students WHERE LOWER(username) = 'ngozi_o'").fetchone() is None

    # Pre-guard detect_teacher_admin_only_request honors allow_teacher_student_reg=True
    assert detect_teacher_admin_only_request("Register a new student named Bola into SS 1", allow_teacher_student_reg=False) is not None
    assert detect_teacher_admin_only_request("Register a new student named Bola into SS 1", allow_teacher_student_reg=True) is None
    assert detect_teacher_admin_only_request("Delete student Zara Bello", allow_teacher_student_reg=True) is not None


def test_teacher_copilot_difficulty_balance_subject_enforcement_and_collaborator_rbac(tmp_path: Path):
    conn = _make_v221_db(tmp_path)
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")
    ada = ActorContext(role="teacher", user_id=10, username="t_ada", display_name="Ada Lovelace")
    ben = ActorContext(role="teacher", user_id=11, username="t_ben", display_name="Ben Okafor")
    chidi = ActorContext(role="teacher", user_id=12, username="t_chidi", display_name="Chidi Eze")

    # 1. analyze_exam_difficulty_balance
    bal = run_read_tool(conn, ada, "analyze_exam_difficulty_balance", {"exam_id": 100})
    assert bal["ok"] is True
    assert bal["pool_totals"] == {"easy": 3, "medium": 3, "hard": 3}
    assert bal["sections"][0]["per_student"] == {"easy": 2, "medium": 2, "hard": 2}
    assert bal["sections"][0]["balanced"] is True

    # 2. bulk_update_question_difficulty + Undo
    q_ids = [int(r[0]) for r in conn.execute("SELECT id FROM questions WHERE exam_id = 100 ORDER BY id ASC").fetchall()]
    upd = execute_write_action(
        conn,
        ada,
        "bulk_update_question_difficulty",
        {
            "exam_id": 100,
            "updates": [{"question_id": q_ids[0], "difficulty": "hard"}, {"question_id": q_ids[1], "difficulty": "medium"}],
            "difficulty_balance_mode": "custom_mix",
            "difficulty_mix_easy": 20,
            "difficulty_mix_medium": 50,
            "difficulty_mix_hard": 30,
        },
    )
    assert upd["ok"] is True
    assert conn.execute("SELECT difficulty FROM questions WHERE id = ?", (q_ids[0],)).fetchone()[0] == "hard"
    assert conn.execute("SELECT difficulty_balance_mode FROM exams WHERE id = 100").fetchone()[0] == "custom_mix"

    upd_undo = execute_write_action(conn, ada, "bulk_update_question_difficulty", {}, undo=True, undo_payload=upd["undo_payload"])
    assert upd_undo["ok"] is True
    assert conn.execute("SELECT difficulty FROM questions WHERE id = ?", (q_ids[0],)).fetchone()[0] == "easy"
    assert conn.execute("SELECT difficulty_balance_mode FROM exams WHERE id = 100").fetchone()[0] == "balanced_auto"

    # 3. insert_questions_to_exam persists per-question difficulty
    ins = execute_write_action(
        conn,
        ada,
        "insert_questions_to_exam",
        {
            "exam_id": 100,
            "section_id": 200,
            "questions": [
                {
                    "question": "Calculate kinetic energy of 2kg mass at 4m/s.",
                    "option1": "8 J",
                    "option2": "16 J",
                    "option3": "32 J",
                    "option4": "4 J",
                    "answer": "B",
                    "difficulty": "hard",
                }
            ],
        },
    )
    assert ins["ok"] is True
    new_qid = ins["undo_payload"]["inserted_ids"][0]
    assert conn.execute("SELECT difficulty FROM questions WHERE id = ?", (new_qid,)).fetchone()[0] == "hard"

    # 4. Subject catalog strictly enforced in create_exam & update_exam_settings
    with pytest.raises(ValueError, match="registered subject"):
        execute_write_action(
            conn,
            ada,
            "create_exam",
            {"name": "Illegal Subject Exam", "class_name": "SS 1", "subject_tag": "Astrology 101"},
        )
    # Accepts short code 'PHY' -> resolves canonical 'Physics' + subject_id!
    ok_ex = execute_write_action(
        conn,
        ada,
        "create_exam",
        {"name": "SS 1 Mechanics Test", "class_name": "SS 1", "subject_tag": "PHY", "duration": 40},
    )
    assert ok_ex["ok"] is True
    ex_row = conn.execute("SELECT subject_tag, subject_id FROM exams WHERE id = ?", (ok_ex["exam_id"],)).fetchone()
    assert ex_row["subject_tag"] == "Physics"
    assert ex_row["subject_id"] is not None

    with pytest.raises(ValueError, match="registered subject"):
        execute_write_action(
            conn,
            ada,
            "update_exam_settings",
            {"exam_id": ok_ex["exam_id"], "subject_tag": "Unregistered Subject"},
        )

    # 5. Collaborator RBAC & Unassigned exam lockout
    # Unassigned exam #102 (teacher_id IS NULL) MUST NOT be accessible to teachers anymore
    unassigned_row = dict(conn.execute("SELECT * FROM exams WHERE id = 102").fetchone())
    assert can_actor_access_exam(conn, ada, unassigned_row) is False

    # Add Ben as co_teacher and Chidi as editor on exam #100
    execute_write_action(conn, admin, "manage_exam_collaborators", {"operation": "add", "exam_id": 100, "teacher_id": 11, "access_role": "co_teacher"})
    execute_write_action(conn, admin, "manage_exam_collaborators", {"operation": "add", "exam_id": 100, "teacher_id": 12, "access_role": "editor"})

    # co_teacher (Ben) CAN read questions, toggle active, view results, view live attempts, but CANNOT delete
    assert run_read_tool(conn, ben, "get_exam_questions", {"exam_id": 100})["exam_id"] == 100
    assert run_read_tool(conn, ben, "get_exam_results_summary", {"exam_id": 100})["exam_id"] == 100
    assert execute_write_action(conn, ben, "toggle_exam_active", {"exam_id": 100, "active": True})["ok"] is True
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ben, "delete_exam", {"exam_id": 100})

    # editor (Chidi) CAN read questions & update settings/difficulty, but is REFUSED on toggle_exam_active, results, live attempts, pause
    assert run_read_tool(conn, chidi, "get_exam_questions", {"exam_id": 100})["exam_id"] == 100
    assert execute_write_action(conn, chidi, "update_exam_settings", {"exam_id": 100, "duration": 50})["ok"] is True
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, chidi, "toggle_exam_active", {"exam_id": 100, "active": False})
    with pytest.raises(CopilotForbiddenError):
        run_read_tool(conn, chidi, "get_exam_results_summary", {"exam_id": 100})
    with pytest.raises(CopilotForbiddenError):
        run_read_tool(conn, chidi, "get_live_attempts", {"exam_id": 100})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, chidi, "pause_or_resume_attempt", {"attempt_id": 600, "action": "pause"})


def test_review_focus_3_delegated_teacher_ce_copilot_rbac(tmp_path: Path):
    conn = _make_v221_db(tmp_path)
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")
    ada = ActorContext(role="teacher", user_id=10, username="t_ada", display_name="Ada Lovelace")
    ben = ActorContext(role="teacher", user_id=11, username="t_ben", display_name="Ben Okafor")
    chidi = ActorContext(role="teacher", user_id=12, username="t_chidi", display_name="Chidi Eze")

    # 0. Teacher with NO CE grants gets 0 CE declarations and PermissionError on CE tools
    decls_none = build_gemini_tool_declarations("teacher", platform="offline", ce_grants=[])
    decl_names_none = {d["name"] for d in decls_none}
    stage_none = set(next(d for d in decls_none if d["name"] == "stage_action")["parameters"]["properties"]["action_type"]["enum"])
    assert "get_ce_questions" not in decl_names_none
    assert "list_ce_exams" not in decl_names_none
    assert "approve_ce_candidates" not in stage_none
    with pytest.raises(CopilotForbiddenError):
        run_read_tool(conn, ada, "get_ce_questions", {"ce_exam_id": 301})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ada, "insert_ce_questions", {"ce_exam_id": 301, "questions": []})

    # 1. Single-exam questions_only grant for Ada on CE exam 301
    execute_write_action(conn, admin, "grant_ce_teacher_access", {"teacher_id": 10, "ce_exam_id": 301, "permission_level": "questions_only"})
    ada_profile = build_actor_profile(conn, ada)
    assert len(ada_profile["ce_grants"]) == 1
    decls_q = build_gemini_tool_declarations("teacher", platform="offline", ce_grants=ada_profile["ce_grants"])
    decl_names_q = {d["name"] for d in decls_q}
    stage_q = set(next(d for d in decls_q if d["name"] == "stage_action")["parameters"]["properties"]["action_type"]["enum"])
    assert "list_ce_exams" in decl_names_q
    assert "get_ce_questions" in decl_names_q
    assert "list_ce_candidates" not in decl_names_q
    assert "get_ce_settings" not in decl_names_q
    assert "bulk_edit_ce_questions" in stage_q
    assert "approve_ce_candidates" not in stage_q
    assert "create_ce_exam" not in stage_q
    assert "update_ce_settings" not in stage_q

    # Runtime: Ada CAN read list_ce_exams (sees ONLY 301), read & insert questions on 301
    ce_list = run_read_tool(conn, ada, "list_ce_exams", {})
    assert [e["id"] for e in ce_list["exams"]] == [301]
    ce_qs = run_read_tool(conn, ada, "get_ce_questions", {"ce_exam_id": 301})
    assert ce_qs["ok"] is True and ce_qs["ce_exam_id"] == 301
    ce_ins = execute_write_action(
        conn,
        ada,
        "insert_ce_questions",
        {
            "ce_exam_id": 301,
            "section_id": 401,
            "questions": [
                {"question": "What is 5 x 6?", "option1": "25", "option2": "30", "option3": "35", "option4": "40", "answer": "B", "difficulty": "easy"}
            ],
        },
    )
    assert ce_ins["ok"] is True
    assert conn.execute("SELECT difficulty FROM ce_questions WHERE id = ?", (ce_ins["inserted_ids"][0],)).fetchone()[0] == "easy"

    # Runtime: Ada is STRICTLY BLOCKED on exam 302, approve_ce_candidates, toggle_ce_exam_active, create_ce_exam, update_ce_settings
    with pytest.raises(CopilotForbiddenError):
        run_read_tool(conn, ada, "get_ce_questions", {"ce_exam_id": 302})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ada, "approve_ce_candidates", {"ce_exam_id": 301, "attempt_id": 801})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ada, "toggle_ce_exam_active", {"ce_exam_id": 301, "active": False})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ada, "create_ce_exam", {"name": "Blocked CE", "target_class": "JSS 1"})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ada, "update_ce_settings", {"registration_open": False})

    # 2. Single-exam full_access grant for Ben on CE exam 301 -> STILL blocked on exam 302, create_ce_exam, get_ce_settings, update_ce_settings!
    execute_write_action(conn, admin, "grant_ce_teacher_access", {"teacher_id": 11, "ce_exam_id": 301, "permission_level": "full_access"})
    assert run_read_tool(conn, ben, "list_ce_candidates", {"ce_exam_id": 301})["ok"] is True
    with pytest.raises(CopilotForbiddenError):
        run_read_tool(conn, ben, "get_ce_questions", {"ce_exam_id": 302})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ben, "create_ce_exam", {"name": "Blocked Global CE", "target_class": "JSS 1"})
    with pytest.raises(CopilotForbiddenError):
        run_read_tool(conn, ben, "get_ce_settings", {})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ben, "update_ce_settings", {"registration_open": False})

    # 3. Global full_access grant for Chidi -> allowed create_ce_exam & update_ce_settings, STILL blocked from grant_ce_teacher_access (Admin-only!)
    execute_write_action(conn, admin, "grant_ce_teacher_access", {"teacher_id": 12, "permission_level": "full_access"})
    chidi_profile = build_actor_profile(conn, chidi)
    chidi_oai = build_openai_tools("teacher", platform="offline", ce_grants=chidi_profile["ce_grants"])
    chidi_stage = set(next(t for t in chidi_oai if t["function"]["name"] == "stage_action")["function"]["parameters"]["properties"]["action_type"]["enum"])
    assert "create_ce_exam" in chidi_stage
    assert "update_ce_settings" in chidi_stage
    assert "grant_ce_teacher_access" not in chidi_stage
    assert run_read_tool(conn, chidi, "get_ce_settings", {})["ok"] is True
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, chidi, "grant_ce_teacher_access", {"teacher_id": 10, "permission_level": "full_access"})


def test_typescript_schema_and_slash_command_parity():
    ts_schemas = (REPO_ROOT / "web/lib/copilot-schemas.ts").read_text(encoding="utf-8")
    ts_admin = (REPO_ROOT / "web/lib/copilot-admin-v219.ts").read_text(encoding="utf-8")
    ts_v2 = (REPO_ROOT / "web/lib/copilot-tools-v2.ts").read_text(encoding="utf-8")
    ts_drawer = (REPO_ROOT / "web/components/portal/GlobalCopilotDrawer.tsx").read_text(encoding="utf-8")
    js_offline = (REPO_ROOT / "static/js/cognitara-ai-copilot.js").read_text(encoding="utf-8")

    new_read_tools = (
        "list_ce_teacher_access",
        "list_exam_collaborators",
        "list_school_subjects",
        "get_usage_insights_report",
        "analyze_exam_difficulty_balance",
    )
    new_write_actions = (
        "grant_ce_teacher_access",
        "revoke_ce_teacher_access",
        "set_teacher_student_registration_mode",
        "manage_exam_collaborators",
        "manage_school_subjects",
        "teacher_register_student",
        "bulk_update_question_difficulty",
    )

    for tool in new_read_tools:
        assert tool in READ_TOOL_SCHEMAS, f"Python missing read tool {tool}"
        assert f"{tool}:" in ts_schemas or f'"{tool}"' in ts_schemas, f"TypeScript schema missing read tool {tool}"

    for act in new_write_actions:
        assert act in WRITE_ACTION_SCHEMAS, f"Python missing write action {act}"
        assert f"{act}:" in ts_schemas or f'"{act}"' in ts_schemas, f"TypeScript schema missing write action {act}"

    for admin_act in ("grant_ce_teacher_access", "revoke_ce_teacher_access", "set_teacher_student_registration_mode", "manage_exam_collaborators", "manage_school_subjects"):
        assert admin_act in ts_admin, f"copilot-admin-v219.ts missing {admin_act}"
    for teacher_act in ("teacher_register_student", "bulk_update_question_difficulty", "analyze_exam_difficulty_balance"):
        assert teacher_act in ts_v2, f"copilot-tools-v2.ts missing {teacher_act}"

    # Admin-only slash commands on both Offline JS & Online TSX
    for cmd in ("/usage-insights", "/subjects", "/ce-staff", "/handover"):
        assert cmd in js_offline, f"Offline JS missing {cmd}"
        assert cmd in ts_drawer, f"Online Drawer missing {cmd}"

    # Knowledge blocks include v2.21 capabilities cleanly without banned dashes
    for role in ("admin", "teacher"):
        kb = build_app_knowledge_block(role, "offline")
        assert "\u2014" not in kb and "\u2013" not in kb
    assert "Usage Insights" in build_app_knowledge_block("admin", "offline")
    assert "Subject Catalog" in build_app_knowledge_block("admin", "offline")


def test_hardening_copilot_ce_tiers_undo_and_editor_restrictions(tmp_path: Path):
    conn = _make_v221_db(tmp_path)
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")
    ada = ActorContext(role="teacher", user_id=10, username="t_ada", display_name="Ada Lovelace")
    ben = ActorContext(role="teacher", user_id=11, username="t_ben", display_name="Ben Okafor")
    chidi = ActorContext(role="teacher", user_id=12, username="t_chidi", display_name="Chidi Eze")

    # Add a CE attempt on exam 302 for cross-exam spoofing tests
    conn.execute(
        "INSERT INTO ce_students (id, username, password, full_name, exam_id) VALUES (702, 'ce_tola', 'hash', 'Tola Bello', 302)"
    )
    conn.execute(
        "INSERT INTO ce_attempts (id, student_id, exam_id, score, total, percentage, passed, status, completed_at) "
        "VALUES (802, 702, 302, 7, 10, 70.0, 1, 'pending', CURRENT_TIMESTAMP)"
    )
    conn.commit()

    # 1. questions_only teacher (Ada on CE 301) blocked from add_ce_section, auto-section creation, list_ce_candidates, simulate_ce_admissions
    execute_write_action(conn, admin, "grant_ce_teacher_access", {"teacher_id": 10, "ce_exam_id": 301, "permission_level": "questions_only"})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ada, "add_ce_section", {"ce_exam_id": 301, "section_name": "New Sec"})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(
            conn,
            ada,
            "insert_ce_questions",
            {
                "ce_exam_id": 301,
                "section_name": "AutoCreated Unauthorized Section",
                "questions": [{"question": "Q?", "option1": "A", "option2": "B", "option3": "C", "option4": "D", "answer": "A"}],
            },
        )
    with pytest.raises(CopilotForbiddenError):
        run_read_tool(conn, ada, "list_ce_candidates", {"ce_exam_id": 301})
    with pytest.raises(CopilotForbiddenError):
        run_read_tool(conn, ada, "simulate_ce_admissions", {"ce_exam_id": 301, "cutoff": 60})

    # 2. exam_manager teacher (Ben on CE 301) blocked from simulate_ce_admissions, approve_ce_candidates, reject_ce_candidates
    execute_write_action(conn, admin, "grant_ce_teacher_access", {"teacher_id": 11, "ce_exam_id": 301, "permission_level": "exam_manager"})
    with pytest.raises(CopilotForbiddenError):
        run_read_tool(conn, ben, "simulate_ce_admissions", {"ce_exam_id": 301, "cutoff": 60})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ben, "approve_ce_candidates", {"ce_exam_id": 301, "attempt_ids": [801]})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, ben, "reject_ce_candidates", {"ce_exam_id": 301, "attempt_ids": [801]})

    # 3. Single-exam full_access teacher (Chidi on CE 301):
    execute_write_action(conn, admin, "grant_ce_teacher_access", {"teacher_id": 12, "ce_exam_id": 301, "permission_level": "full_access"})
    # Blocked from create_ce_exam, delete_ce_exam, and cross-exam reset_ce_attempt even when spoofing ce_exam_id=301 with attempt_id=802 (from exam 302!)
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, chidi, "create_ce_exam", {"name": "Blocked", "target_class": "JSS 1"})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, chidi, "delete_ce_exam", {"ce_exam_id": 301})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, chidi, "reset_ce_attempt", {"ce_exam_id": 301, "attempt_id": 802})
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, chidi, "approve_ce_candidates", {"ce_exam_id": 301, "attempt_ids": [802]})

    # Single-exam full_access teacher CAN rename_ce_section, register_ce_candidate, approve_ce_candidates AND UNDO each cleanly!
    ren = execute_write_action(conn, chidi, "rename_ce_section", {"section_id": 401, "new_name": "Mathematics Core"})
    assert ren["ok"] is True
    ren_undo = execute_write_action(conn, chidi, "rename_ce_section", {}, undo=True, undo_payload=ren["undo_payload"])
    assert ren_undo["ok"] is True
    assert conn.execute("SELECT section_name FROM ce_sections WHERE id = 401").fetchone()[0] == "Mathematics"

    reg = execute_write_action(
        conn,
        chidi,
        "register_ce_candidate",
        {"ce_exam_id": 301, "full_name": "Yemi Salami", "username": "ce_yemi"},
    )
    assert reg["ok"] is True
    reg_undo = execute_write_action(conn, chidi, "register_ce_candidate", {}, undo=True, undo_payload=reg["undo_payload"])
    assert reg_undo["ok"] is True
    assert conn.execute("SELECT 1 FROM ce_students WHERE username = 'ce_yemi'").fetchone() is None

    app_res = execute_write_action(conn, chidi, "approve_ce_candidates", {"ce_exam_id": 301, "attempt_ids": [801]})
    assert app_res["ok"] is True
    app_undo = execute_write_action(conn, chidi, "approve_ce_candidates", {}, undo=True, undo_payload=app_res["undo_payload"])
    assert app_undo["ok"] is True
    assert conn.execute("SELECT status FROM ce_attempts WHERE id = 801").fetchone()[0] == "pending"

    # 4. Editor collaborator (Chidi on regular Exam 100) blocked on co_teacher/analytics/live-reset/warning-clear Copilot tools
    execute_write_action(conn, admin, "manage_exam_collaborators", {"operation": "add", "exam_id": 100, "teacher_id": 12, "access_role": "editor"})
    for blocked_write, args in (
        ("reset_student_attempt", {"attempt_id": 600}),
        ("deactivate_exam", {"exam_id": 100}),
        ("clear_warning_logs", {"exam_id": 100}),
    ):
        with pytest.raises(CopilotForbiddenError):
            execute_write_action(conn, chidi, blocked_write, args)

    for blocked_read, args in (
        ("get_student_exam_script", {"exam_id": 100, "student_id": 500}),
        ("get_exam_item_doctor", {"exam_id": 100}),
    ):
        with pytest.raises(CopilotForbiddenError):
            run_read_tool(conn, chidi, blocked_read, args)

    # Analytics read tools scoped to co_teacher+ must exclude Exam 100 from editor Chidi
    stu_perf = run_read_tool(conn, chidi, "get_student_performance", {"student_id": 500})
    assert all(int(r.get("exam_id", 0)) != 100 for r in stu_perf.get("attempts", stu_perf.get("history", [])))
    cls_ana = run_read_tool(conn, chidi, "get_class_analytics", {"class_name": "SS 1"})
    assert int(cls_ana.get("total_attempts", 0)) == 0
    cmp_cls = run_read_tool(conn, chidi, "compare_classes", {})
    ss1_cmp = [c for c in cmp_cls.get("classes", []) if c.get("class") == "SS 1"]
    assert all(int(c.get("attempts", 0)) == 0 for c in ss1_cmp)
    at_risk = run_read_tool(conn, chidi, "get_at_risk_students", {"class_name": "SS 1"})
    assert all(int(s.get("student_id", 0)) != 500 for s in at_risk.get("students", []))
    prog = run_read_tool(conn, chidi, "get_student_progression", {"student_id": 500})
    assert all(int(r.get("exam_id", 0)) != 100 for r in prog.get("history", prog.get("attempts", [])))

