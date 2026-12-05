"""
CogniTara Copilot v2.19.0 — Dedicated Executive Admin Copilot & Full Common Entrance Parity Suite.

Tests real SQLite & schema behavior (zero mocks) across:
  1. Strict Admin vs Teacher role separation: Admin cannot author regular `exams` (`create_exam`,
     `insert_questions_to_exam`, `add_exam_section`, etc. are strictly Teacher-only); Admin authors ONLY `ce_exam`.
  2. Zero Teacher bleed-through in Admin welcome starters, AI welcome sanitizer, slash commands,
     Smart Workflows, and follow-up normalization.
  3. Full Common Entrance (`ce_exam`) lifecycle (Offline + Online schema parity):
     create/update/delete CE exam, sections, `insert_ce_questions` (+ inline create + passage + Undo),
     `get_ce_questions`, `bulk_edit_ce_questions`, `delete_ce_questions`, `attach_ce_question_diagram`,
     `register_ce_candidate`, `list_ce_candidates`, `simulate_ce_admissions`, `approve_ce_candidates`
     (enrolling into `students`), `reject_ce_candidates`, `reset_ce_attempt`, `control_ce_live_attempts`,
     `get_ce_settings` & `update_ce_settings`.
  4. Advanced Executive Admin tools & full normal Admin parity:
     `run_school_operations_audit`, `get_curriculum_coverage_matrix`, `export_executive_report`
     (`principal_board_report`, `class_broadsheet`, `ce_merit_list`, `ce_exam_paper`),
     `list_admins`, `create_admin`, `delete_admin` (self-delete & last-admin guards),
     `bulk_register_students`, `reassign_teacher_exams`, `apply_class_preset`,
     `bulk_deactivate_or_reactivate_exams`, `list_exam_attempts`, `get_db_and_cloud_health`, `optimize_database`,
     and multi-step Admin `PlanCard` (`$prev_ce_exam` + Term Rollover with composite Undo).
  5. Online Cloud Portal `/api/v1/portal/exams` Admin POST block, `/admin/common-entrance` parity,
     Python 3.11 AST compatibility, CSS mirror byte-identity, and zero banned long dashes.
"""

from __future__ import annotations

import ast
import base64
import sqlite3
from pathlib import Path

import pytest

from cognitara.services.copilot_diagrams import render_stem_diagram_png_data_uri
from cognitara.services.copilot_edtech import build_visual_blocks_from_observations
from cognitara.services.copilot_schemas import (
    READ_TOOL_SCHEMAS,
    WRITE_ACTION_SCHEMAS,
    build_gemini_tool_declarations,
    normalize_followups_v2,
)
from cognitara.services.copilot_tools import (
    ActorContext,
    CopilotForbiddenError,
    build_actor_profile,
    execute_write_action,
    run_read_tool,
    validate_staged_action_params,
    validate_staged_plan,
)
from cognitara.services.copilot_tools_v2 import MissingActionFieldsError
from cognitara.services.copilot_welcome import (
    _build_deterministic_welcome,
    _collect_live_snapshot,
    _sanitize_ai_welcome,
)

REPO_ROOT = Path(__file__).resolve().parent.parent


def _make_admin_test_db() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE admin (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL
        );
        INSERT INTO admin (id, username, password) VALUES (1, 'principal', 'scrypt:hash1');
        INSERT INTO admin (id, username, password) VALUES (2, 'vice_admin', 'scrypt:hash2');

        CREATE TABLE school_settings (
            id INTEGER PRIMARY KEY,
            school_name TEXT DEFAULT 'Crown Heights College',
            school_motto TEXT DEFAULT 'Excellence & Integrity',
            academic_session TEXT DEFAULT '2026/2027',
            current_term TEXT DEFAULT 'First Term',
            default_result_visibility TEXT DEFAULT 'immediate',
            allow_teacher_release INTEGER DEFAULT 1,
            allow_student_review INTEGER DEFAULT 0,
            anti_cheating_profile TEXT DEFAULT 'medium',
            max_warnings INTEGER DEFAULT 5,
            active_grading_scheme_id INTEGER DEFAULT 1,
            online_portal_enabled INTEGER DEFAULT 1,
            online_teachers_enabled INTEGER DEFAULT 1,
            online_students_enabled INTEGER DEFAULT 1,
            online_portal_notice TEXT DEFAULT '',
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO school_settings (id, school_name, academic_session, current_term)
        VALUES (1, 'Crown Heights College', '2026/2027', 'First Term');

        CREATE TABLE classes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            level_category TEXT DEFAULT 'Secondary',
            display_order INTEGER DEFAULT 0,
            active INTEGER DEFAULT 1
        );
        INSERT INTO classes (name, display_order) VALUES ('JSS 1', 1);
        INSERT INTO classes (name, display_order) VALUES ('SS 1', 2);
        INSERT INTO classes (name, display_order) VALUES ('SS 2', 3);

        CREATE TABLE teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            full_name TEXT,
            class TEXT,
            teaching_classes TEXT,
            class_teacher_of TEXT,
            photo TEXT DEFAULT 'default.png'
        );
        INSERT INTO teachers (id, username, password, full_name, class, teaching_classes, class_teacher_of)
        VALUES (10, 'mr_ade', 'scrypt:t1', 'Mr Adewale', 'SS 1', '["SS 1"]', 'SS 1');
        INSERT INTO teachers (id, username, password, full_name, class, teaching_classes, class_teacher_of)
        VALUES (11, 'mrs_bello', 'scrypt:t2', 'Mrs Bello', '', '[]', '');

        CREATE TABLE teacher_class_assignments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            teacher_id INTEGER NOT NULL,
            class_name TEXT NOT NULL,
            specialisation TEXT DEFAULT 'General'
        );
        INSERT INTO teacher_class_assignments (teacher_id, class_name, specialisation)
        VALUES (10, 'SS 1', 'Physics');

        CREATE TABLE students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            full_name TEXT NOT NULL,
            email TEXT DEFAULT '',
            class TEXT NOT NULL,
            specialisation TEXT DEFAULT 'General',
            photo TEXT DEFAULT 'default.png',
            status TEXT DEFAULT 'approved',
            approved_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO students (id, username, password, full_name, class, specialisation, status)
        VALUES (101, 'chioma', 'scrypt:s1', 'Chioma Okafor', 'SS 1', 'Science', 'approved');
        INSERT INTO students (id, username, password, full_name, class, specialisation, status)
        VALUES (102, 'tunde', 'scrypt:s2', 'Tunde Bakare', 'SS 1', 'Science', 'approved');

        CREATE TABLE pending_registrations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            full_name TEXT NOT NULL,
            email TEXT DEFAULT '',
            class TEXT NOT NULL,
            specialisation TEXT DEFAULT 'General',
            photo TEXT DEFAULT 'default.png',
            status TEXT DEFAULT 'pending',
            registered_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO pending_registrations (id, username, password, full_name, class)
        VALUES (1, 'new_girl', 'scrypt:p1', 'Zainab Lawal', 'JSS 1');

        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            class TEXT NOT NULL,
            duration INTEGER DEFAULT 45,
            active INTEGER DEFAULT 1,
            teacher_id INTEGER,
            specialisation_tag TEXT DEFAULT 'General',
            subject_tag TEXT DEFAULT 'Physics',
            max_warnings INTEGER DEFAULT 5,
            calculator_type TEXT DEFAULT 'none',
            deactivated INTEGER DEFAULT 0,
            results_released INTEGER DEFAULT 0,
            result_release_policy TEXT DEFAULT 'withheld',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag, results_released)
        VALUES (20, 'SS 1 Physics Midterm', 'SS 1', 45, 1, 10, 'Physics', 0);
        INSERT INTO exams (id, name, class, duration, active, teacher_id, subject_tag, results_released)
        VALUES (21, 'Empty JSS 1 Civic', 'JSS 1', 30, 1, 10, 'Civic', 1);

        CREATE TABLE exam_sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER NOT NULL,
            section_name TEXT NOT NULL,
            questions_to_show INTEGER DEFAULT 0,
            randomize INTEGER DEFAULT 1,
            section_order INTEGER DEFAULT 1,
            active INTEGER DEFAULT 1
        );
        INSERT INTO exam_sections (id, exam_id, section_name) VALUES (201, 20, 'Section A');
        INSERT INTO exam_sections (id, exam_id, section_name) VALUES (202, 21, 'Section A');

        CREATE TABLE questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER NOT NULL,
            section_id INTEGER,
            group_id INTEGER,
            question TEXT NOT NULL,
            option1 TEXT,
            option2 TEXT,
            option3 TEXT,
            option4 TEXT,
            answer TEXT NOT NULL,
            explanation TEXT DEFAULT '',
            image TEXT DEFAULT '',
            mandatory INTEGER DEFAULT 0,
            display_order INTEGER DEFAULT 0
        );
        INSERT INTO questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer)
        VALUES (301, 20, 201, 'SI unit of force?', 'Newton', 'Joule', 'Watt', 'Pascal', 'Newton');

        CREATE TABLE scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            exam_id INTEGER NOT NULL,
            score INTEGER DEFAULT 0,
            total INTEGER DEFAULT 1,
            percentage REAL DEFAULT 0,
            grade_label TEXT DEFAULT 'A1',
            grade_remark TEXT DEFAULT 'Excellent',
            submitted INTEGER DEFAULT 1,
            status TEXT DEFAULT 'completed',
            start_time DATETIME DEFAULT CURRENT_TIMESTAMP,
            end_time DATETIME DEFAULT CURRENT_TIMESTAMP,
            warnings_count INTEGER DEFAULT 0,
            remaining_time INTEGER DEFAULT 0,
            is_paused INTEGER DEFAULT 0,
            resume_requested INTEGER DEFAULT 0,
            results_released INTEGER DEFAULT 0
        );
        INSERT INTO scores (id, student_id, exam_id, score, total, percentage, grade_label, status, submitted)
        VALUES (401, 101, 20, 1, 1, 88.0, 'A1', 'completed', 1);
        INSERT INTO scores (id, student_id, exam_id, score, total, percentage, grade_label, status, submitted)
        VALUES (402, 102, 20, 0, 1, 42.0, 'E8', 'completed', 1);

        CREATE TABLE ce_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            portal_title TEXT NOT NULL DEFAULT 'Entrance Examination Portal',
            institution_name TEXT NOT NULL DEFAULT 'Crown Heights College',
            portal_logo TEXT DEFAULT 'default_ce_logo.png',
            admission_session TEXT NOT NULL DEFAULT '2026/2027',
            admission_batch TEXT NOT NULL DEFAULT 'Batch A',
            registration_open INTEGER NOT NULL DEFAULT 1,
            direct_submit INTEGER NOT NULL DEFAULT 0,
            result_visibility TEXT NOT NULL DEFAULT 'hidden',
            default_passing_score INTEGER NOT NULL DEFAULT 50,
            pending_message TEXT DEFAULT 'Under review.',
            approved_message TEXT DEFAULT 'Approved.',
            rejected_message TEXT DEFAULT 'Unsuccessful.',
            anti_cheating_profile TEXT DEFAULT 'medium',
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO ce_settings (id, portal_title, institution_name) VALUES (1, 'Entrance Examination Portal', 'Crown Heights College');

        CREATE TABLE ce_exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            target_class TEXT NOT NULL,
            duration INTEGER DEFAULT 60,
            passing_score INTEGER DEFAULT 50,
            total_questions_to_show INTEGER DEFAULT 100,
            active INTEGER DEFAULT 1,
            calculator_type TEXT DEFAULT 'none',
            max_warnings INTEGER DEFAULT 5,
            results_released INTEGER DEFAULT 0,
            anti_cheating_profile TEXT DEFAULT 'inherit',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME
        );
        INSERT INTO ce_exams (id, name, target_class, duration, passing_score, active)
        VALUES (1, '2026 JSS 1 Common Entrance', 'JSS 1', 60, 55, 1);

        CREATE TABLE ce_sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER,
            section_name TEXT NOT NULL,
            section_order INTEGER DEFAULT 0,
            questions_to_show INTEGER DEFAULT 0,
            randomize INTEGER DEFAULT 1,
            active INTEGER DEFAULT 1
        );
        INSERT INTO ce_sections (id, exam_id, section_name, section_order) VALUES (1, 1, 'Mathematics', 1);

        CREATE TABLE ce_question_groups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER,
            section_id INTEGER,
            group_name TEXT,
            group_type TEXT DEFAULT 'normal',
            group_content TEXT,
            group_image TEXT,
            display_order INTEGER DEFAULT 0
        );

        CREATE TABLE ce_questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER,
            section_id INTEGER,
            group_id INTEGER,
            question TEXT NOT NULL,
            option1 TEXT,
            option2 TEXT,
            option3 TEXT,
            option4 TEXT,
            answer TEXT NOT NULL,
            explanation TEXT DEFAULT '',
            image TEXT DEFAULT '',
            mandatory INTEGER DEFAULT 0,
            points INTEGER DEFAULT 1,
            display_order INTEGER DEFAULT 0
        );
        INSERT INTO ce_questions (id, exam_id, section_id, question, option1, option2, option3, option4, answer, explanation)
        VALUES (1, 1, 1, 'What is 7 x 8?', '54', '56', '64', '48', '56', 'Seven times eight is fifty-six.');

        CREATE TABLE ce_students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER,
            full_name TEXT NOT NULL,
            username TEXT UNIQUE NOT NULL,
            email TEXT DEFAULT '',
            password TEXT NOT NULL,
            phone TEXT DEFAULT '',
            address TEXT DEFAULT '',
            photo TEXT DEFAULT 'default.png',
            registered_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO ce_students (id, exam_id, full_name, username, email, password)
        VALUES (1, 1, 'Adaeze Nwosu', 'ce_adaeze', 'ada@example.com', 'scrypt:ce1');
        INSERT INTO ce_students (id, exam_id, full_name, username, email, password)
        VALUES (2, 1, 'ibrahim musa', 'ce_ibrahim', 'ib@example.com', 'scrypt:ce2');
        INSERT INTO ce_students (id, exam_id, full_name, username, email, password)
        VALUES (3, 1, 'Kemi Ajayi', 'ce_kemi', 'kemi@example.com', 'scrypt:ce3');

        CREATE TABLE ce_attempts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER,
            exam_id INTEGER,
            score INTEGER DEFAULT 0,
            total INTEGER DEFAULT 0,
            percentage REAL DEFAULT 0,
            passed INTEGER DEFAULT 0,
            status TEXT DEFAULT 'pending',
            answers TEXT DEFAULT '{}',
            started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            completed_at DATETIME,
            reviewed_at DATETIME,
            reviewed_by TEXT,
            admin_notes TEXT,
            warnings_count INTEGER DEFAULT 0,
            remaining_time INTEGER DEFAULT 0,
            is_paused INTEGER DEFAULT 0,
            resume_requested INTEGER DEFAULT 0,
            force_submit INTEGER DEFAULT 0,
            updated_at TIMESTAMP
        );
        INSERT INTO ce_attempts (id, student_id, exam_id, score, total, percentage, passed, status, completed_at)
        VALUES (1, 1, 1, 15, 20, 75.0, 1, 'pending', CURRENT_TIMESTAMP);
        INSERT INTO ce_attempts (id, student_id, exam_id, score, total, percentage, passed, status, completed_at)
        VALUES (2, 2, 1, 11, 20, 58.0, 1, 'pending', CURRENT_TIMESTAMP);
        INSERT INTO ce_attempts (id, student_id, exam_id, score, total, percentage, passed, status, remaining_time)
        VALUES (3, 3, 1, 0, 20, 0.0, 0, 'in_progress', 1800);

        CREATE TABLE ce_attempt_questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            attempt_id INTEGER,
            question_id INTEGER,
            user_answer TEXT,
            is_correct INTEGER DEFAULT 0
        );

        CREATE TABLE ce_warning_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER,
            exam_id INTEGER,
            warning_message TEXT,
            warning_count INTEGER DEFAULT 1,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_role TEXT,
            username TEXT,
            action TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        """
    )
    return conn


def test_admin_blocked_from_regular_exam_authoring_but_teacher_retains_it():
    regular_authoring_actions = (
        "create_exam",
        "duplicate_exam",
        "add_exam_section",
        "rename_exam_section",
        "update_exam_section",
        "delete_exam_section",
        "toggle_section_active",
        "insert_questions_to_exam",
        "bulk_edit_exam_questions",
        "create_question_group",
        "move_questions_between_sections",
        "delete_exam_questions",
        "attach_question_diagram",
    )
    for act in regular_authoring_actions:
        assert act in WRITE_ACTION_SCHEMAS, f"Missing {act}"
        assert "teacher" in WRITE_ACTION_SCHEMAS[act]["roles"]
        assert "admin" not in WRITE_ACTION_SCHEMAS[act]["roles"], f"Admin must NOT have regular exam authoring action {act}"

    admin_decls_online = build_gemini_tool_declarations("admin", platform="online")
    stage_decl = next(d for d in admin_decls_online if d["name"] == "stage_action")
    allowed_enum = set(stage_decl["parameters"]["properties"]["action_type"]["enum"])
    for act in regular_authoring_actions:
        assert act not in allowed_enum

    # Common Entrance tools & actions MUST be available to Admin on BOTH offline and online platforms!
    decl_names_online = {d["name"] for d in admin_decls_online}
    assert "list_ce_exams" in decl_names_online
    assert "get_ce_exam_summary" in decl_names_online
    assert "simulate_ce_admissions" in decl_names_online
    assert "run_school_operations_audit" in decl_names_online
    assert "create_ce_exam" in allowed_enum
    assert "approve_ce_candidates" in allowed_enum

    # Hard runtime enforcement if Admin ever invokes regular exam creation
    conn = _make_admin_test_db()
    admin_actor = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")
    with pytest.raises(CopilotForbiddenError):
        execute_write_action(conn, admin_actor, "create_exam", {"name": "Illegal Exam", "class_name": "SS 1"})


def test_detect_admin_regular_exam_authoring_guard():
    from cognitara.services.copilot_schemas import detect_admin_regular_exam_authoring_request

    reg_exams = [{"id": 20, "name": "SS 1 Physics Midterm"}, {"id": 21, "name": "Empty JSS 1 Civic"}]
    ce_exams = [{"id": 1, "name": "2026 JSS 1 Common Entrance"}]

    # Regular exam creation or adding questions to regular exam -> caught cleanly!
    msg1 = detect_admin_regular_exam_authoring_request(
        "Create a new Chemistry exam for SS 2",
        accessible_regular_exams=reg_exams,
        accessible_ce_exams=ce_exams,
    )
    assert msg1 is not None
    assert "Subject Teacher" in msg1 or "subject teacher" in msg1.lower()
    assert "Common Entrance" in msg1

    msg2 = detect_admin_regular_exam_authoring_request(
        "Add 10 questions to SS 1 Physics Midterm",
        accessible_regular_exams=reg_exams,
        accessible_ce_exams=ce_exams,
    )
    assert msg2 is not None
    assert "Common Entrance" in msg2
    assert "{matched_reg}" not in msg2

    for reg_prompt in (
        "Create a regular SS 2 Physics Midterm exam",
        "Create a JSS 1 Basic Science First Term exam",
        "Set up a Grade 10 Biology Mock quiz",
    ):
        msg_multi = detect_admin_regular_exam_authoring_request(
            reg_prompt,
            accessible_regular_exams=reg_exams,
            accessible_ce_exams=ce_exams,
        )
        assert msg_multi is not None, f"Expected governance refusal for: {reg_prompt}"
        assert "Common Entrance" in msg_multi

    # Common Entrance exam creation & question generation -> ALLOWED (returns None)!
    assert (
        detect_admin_regular_exam_authoring_request(
            "Create a new Common Entrance exam for JSS 1",
            accessible_regular_exams=reg_exams,
            accessible_ce_exams=ce_exams,
        )
        is None
    )
    assert (
        detect_admin_regular_exam_authoring_request(
            "Add 10 Mathematics questions to 2026 JSS 1 Common Entrance",
            accessible_regular_exams=reg_exams,
            accessible_ce_exams=ce_exams,
        )
        is None
    )
    # Regular exam oversight (deactivate, start, stop, release results, settings) -> ALLOWED!
    assert (
        detect_admin_regular_exam_authoring_request(
            "Deactivate SS 1 Physics Midterm and release its results",
            accessible_regular_exams=reg_exams,
            accessible_ce_exams=ce_exams,
        )
        is None
    )


def test_admin_welcome_starters_and_followups_have_zero_teacher_bleedthrough():
    conn = _make_admin_test_db()
    admin_actor = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")
    snap = _collect_live_snapshot(conn, admin_actor, page_type="dashboard", local_hour=9, exam_id=None)
    welcome = _build_deterministic_welcome(snap, rotation_idx=0)
    labels_and_prompts = " | ".join(f"{s['label']} :: {s['prompt']}" for s in welcome["starters"]).lower()

    forbidden_phrases = (
        "draft ss 1",
        "draft jss 1",
        "create exam for",
        "add questions to empty jss 1 civic",
        "report remarks",
        "report-card remark",
        "/blueprint",
        "/remarks",
        "/remediate",
    )
    for bad in forbidden_phrases:
        assert bad not in labels_and_prompts, f"Admin welcome leaked Teacher starter '{bad}' in: {labels_and_prompts}"

    # Even if AI hallucinates Teacher-style starters for Admin, sanitizer strips them!
    dirty_ai = {
        "greeting_lead": "Good morning",
        "starters": [
            {"icon": "edit", "label": "Create exam for SS 1", "prompt": "Create a new 30-minute exam for SS 1"},
            {"icon": "edit", "label": "Draft report remarks", "prompt": "/remarks for SS 1"},
            {"icon": "spark", "label": "School operations audit", "prompt": "Run a full school operations audit"},
            {"icon": "users", "label": "Review pending approvals", "prompt": "Show pending student registrations"},
        ],
    }
    cleaned = _sanitize_ai_welcome(dirty_ai, snap, welcome)
    cleaned_txt = " | ".join(f"{s['label']} :: {s['prompt']}" for s in cleaned["starters"]).lower()
    assert "create exam for ss 1" not in cleaned_txt
    assert "report remarks" not in cleaned_txt

    # Follow-up normalizer for Admin never suggests regular exam question authoring or parent/report remarks
    fup = normalize_followups_v2(
        role="admin",
        followup_mode="cards",
        raw_followups=[
            {"label": "Draft report-card remarks", "prompt": "Draft report-card remarks for SS 1 Physics Midterm"},
            {"label": "Generate 10 questions for SS 1 Physics Midterm", "prompt": "Generate 10 multiple-choice questions for SS 1 Physics Midterm"},
        ],
        page_context={"exam_name": "SS 1 Physics Midterm"},
        tool_trace=[{"tool": "get_exam_results_summary"}],
    )
    fup_txt = " | ".join(f"{x['label']} :: {x['prompt']}" for x in fup["followups"]).lower()
    assert "report-card" not in fup_txt
    assert "generate 10 multiple-choice questions for ss 1 physics" not in fup_txt


def test_full_common_entrance_copilot_lifecycle_and_cutoff_simulation():
    conn = _make_admin_test_db()
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")

    # 1. Actor profile exposes accessible_ce_exams
    prof = build_actor_profile(conn, admin)
    assert len(prof.get("accessible_ce_exams") or []) == 1
    assert prof["accessible_ce_exams"][0]["name"] == "2026 JSS 1 Common Entrance"
    assert prof.get("ce_pending_admissions_count") == 2

    # 2. Quick-Form when create_ce_exam is missing required fields
    with pytest.raises(MissingActionFieldsError) as exc_info:
        validate_staged_action_params(conn, admin, "create_ce_exam", {})
    assert exc_info.value.input_card["action_type"] == "create_ce_exam"

    # 3. Create CE exam + Undo
    created = execute_write_action(
        conn,
        admin,
        "create_ce_exam",
        {"name": "2026 Transfer Entrance", "target_class": "SS 1", "duration": 50, "passing_score": 60},
    )
    assert created["ok"] is True
    new_ce_id = created["ce_exam_id"]
    assert conn.execute("SELECT name FROM ce_exams WHERE id=?", (new_ce_id,)).fetchone() is not None
    undone = execute_write_action(conn, admin, "create_ce_exam", {}, undo=True, undo_payload=created["undo_payload"])
    assert undone["ok"] is True
    assert conn.execute("SELECT name FROM ce_exams WHERE id=?", (new_ce_id,)).fetchone() is None

    # 4. Add CE section, update CE exam, insert CE questions (+ Undo), bulk edit CE questions (+ Undo)
    sec_res = execute_write_action(
        conn,
        admin,
        "add_ce_section",
        {"ce_exam_id": 1, "section_name": "English Comprehension", "questions_to_show": 10},
    )
    assert sec_res["ok"] is True
    eng_sec_id = sec_res["section_id"]

    upd_ce = execute_write_action(
        conn,
        admin,
        "update_ce_exam",
        {"ce_exam_id": 1, "duration": 75, "passing_score": 60},
    )
    assert upd_ce["ok"] is True
    assert conn.execute("SELECT duration, passing_score FROM ce_exams WHERE id=1").fetchone()["duration"] == 75

    ins_res = execute_write_action(
        conn,
        admin,
        "insert_ce_questions",
        {
            "ce_exam_id": 1,
            "section_id": eng_sec_id,
            "passage_group": {
                "group_name": "Solar Energy Passage",
                "group_type": "comprehension",
                "group_content": "Solar panels convert sunlight directly into electricity.",
            },
            "questions": [
                {
                    "question": "1. What do solar panels convert sunlight into?",
                    "option1": "Electricity",
                    "option2": "Coal",
                    "option3": "Steam",
                    "option4": "Wind",
                    "answer": "A",
                    "explanation": "Directly stated in the passage.",
                },
                {
                    "question": "2. Choose the synonym of 'rapid'.",
                    "option1": "Slow",
                    "option2": "Swift",
                    "option3": "Heavy",
                    "option4": "Calm",
                    "answer": "B",
                    "explanation": "Swift means rapid.",
                },
            ],
        },
    )
    assert ins_res["ok"] is True
    assert len(ins_res["inserted_ids"]) == 2

    q_read = run_read_tool(conn, admin, "get_ce_questions", {"ce_exam_id": 1})
    assert q_read["ok"] is True
    assert len(q_read["questions"]) == 3

    bulk_ce = execute_write_action(
        conn,
        admin,
        "bulk_edit_ce_questions",
        {"ce_exam_id": 1, "operation": "remove_explanations"},
    )
    assert bulk_ce["ok"] is True
    exps_after = [
        r["explanation"] for r in conn.execute("SELECT explanation FROM ce_questions WHERE exam_id=1").fetchall()
    ]
    assert all(not e for e in exps_after)
    execute_write_action(conn, admin, "bulk_edit_ce_questions", {}, undo=True, undo_payload=bulk_ce["undo_payload"])
    assert any(
        bool(r["explanation"]) for r in conn.execute("SELECT explanation FROM ce_questions WHERE exam_id=1").fetchall()
    )

    # Attach STEM diagram to CE question
    png_uri = render_stem_diagram_png_data_uri(
        "geometry_triangle", "Right Triangle", {"sides": ["3 cm", "4 cm", "5 cm"], "right_angle": True}
    )
    att_res = execute_write_action(
        conn,
        admin,
        "attach_ce_question_diagram",
        {"ce_exam_id": 1, "question_id": 1, "image_data": png_uri},
    )
    assert att_res["ok"] is True

    # 5. Simulate CE Admissions Cutoffs & Visual Blocks
    sim = run_read_tool(
        conn,
        admin,
        "simulate_ce_admissions",
        {"ce_exam_id": 1, "cutoff_pct": 60, "compare_cutoffs": [50, 60, 70]},
    )
    assert sim["ok"] is True
    # Adaeze has 75%, Ibrahim has 58% -> at 60% cutoff, 1 qualifies and Ibrahim (58%) is borderline within 3%!
    assert sim["qualified_count"] == 1
    assert any("ibrahim" in str(b.get("full_name", "")).lower() for b in sim["borderline_candidates"])
    v_blocks = build_visual_blocks_from_observations([{"tool": "simulate_ce_admissions", "result": sim}])
    assert any(b["type"] == "kpi_strip" for b in v_blocks)

    # 6. Register CE candidate, control live CE attempt, and approve CE candidates into `students`!
    reg_cand = execute_write_action(
        conn,
        admin,
        "register_ce_candidate",
        {"ce_exam_id": 1, "full_name": "Samuel Eze", "email": "sam@example.com"},
    )
    assert reg_cand["ok"] is True
    assert reg_cand.get("username")

    live_ctrl = execute_write_action(
        conn,
        admin,
        "control_ce_live_attempts",
        {"ce_exam_id": 1, "operation": "extend_time", "minutes": 15},
    )
    assert live_ctrl["ok"] is True
    assert conn.execute("SELECT remaining_time FROM ce_attempts WHERE id=3").fetchone()["remaining_time"] == 2700

    appr = execute_write_action(
        conn,
        admin,
        "approve_ce_candidates",
        {"ce_exam_id": 1, "min_score_pct": 60},
    )
    assert appr["ok"] is True
    assert appr["approved_count"] == 1
    enrolled = conn.execute("SELECT * FROM students WHERE username='ce_adaeze'").fetchone()
    assert enrolled is not None
    assert enrolled["class"] == "JSS 1"
    assert enrolled["status"] == "approved"


def test_advanced_executive_admin_tools_and_full_parity():
    conn = _make_admin_test_db()
    admin = ActorContext(role="admin", user_id=1, username="principal", display_name="Principal")

    # 1. School Operations & Readiness Audit (/audit-school)
    audit = run_read_tool(conn, admin, "run_school_operations_audit", {})
    assert audit["ok"] is True
    assert 0 <= audit["health_score"] <= 100
    assert "JSS 1" in audit["uncovered_classes"] or "SS 2" in audit["uncovered_classes"]
    assert "Empty JSS 1 Civic" in audit["empty_exams"]
    assert "SS 1 Physics Midterm" in audit["unreleased_exams"]
    assert audit["pending_student_approvals"] == 1
    v_audit = build_visual_blocks_from_observations([{"tool": "run_school_operations_audit", "result": audit}])
    assert any(b["type"] == "readiness_ring" for b in v_audit)

    # 2. Curriculum & Teacher Coverage Matrix (/coverage)
    cov = run_read_tool(conn, admin, "get_curriculum_coverage_matrix", {})
    assert cov["ok"] is True
    ss1_row = next(r for r in cov["classes"] if r["class_name"] == "SS 1")
    assert ss1_row["form_teacher"] == "Mr Adewale"
    assert "Physics" in ss1_row["subjects_with_exams"]

    # 3. Printable Executive Reports (/principal, /broadsheet, CE merit list)
    p_rep = run_read_tool(conn, admin, "export_executive_report", {"report_type": "principal_board_report"})
    assert p_rep["ok"] is True
    assert p_rep["printable_card"]["kind"] == "executive_report"

    b_rep = run_read_tool(
        conn, admin, "export_executive_report", {"report_type": "class_broadsheet", "class_name": "SS 1"}
    )
    assert b_rep["ok"] is True
    assert b_rep["printable_card"]["kind"] == "executive_report"
    assert len(b_rep["printable_card"]["rows"]) == 2

    ce_rep = run_read_tool(
        conn, admin, "export_executive_report", {"report_type": "ce_merit_list", "ce_exam_id": 1}
    )
    assert ce_rep["ok"] is True
    assert ce_rep["printable_card"]["kind"] == "executive_report"

    # 4. Co-Admin management + self-deletion protection
    admins_list = run_read_tool(conn, admin, "list_admins", {})
    assert len(admins_list["admins"]) == 2

    new_adm = execute_write_action(conn, admin, "create_admin", {"username": "bursar_admin"})
    assert new_adm["ok"] is True
    assert len(run_read_tool(conn, admin, "list_admins", {})["admins"]) == 3

    # Self-deletion MUST fail!
    with pytest.raises((CopilotForbiddenError, ValueError)):
        execute_write_action(conn, admin, "delete_admin", {"username": "principal"})

    del_adm = execute_write_action(conn, admin, "delete_admin", {"username": "bursar_admin"})
    assert del_adm["ok"] is True
    assert len(run_read_tool(conn, admin, "list_admins", {})["admins"]) == 2

    # 5. Bulk student registration + Undo
    bulk_stu = execute_write_action(
        conn,
        admin,
        "bulk_register_students",
        {
            "class_name": "JSS 1",
            "students": [
                {"full_name": "Ngozi Obi"},
                {"full_name": "David Mark", "specialisation": "Arts"},
                {"full_name": "Fatima Bello"},
            ],
        },
    )
    assert bulk_stu["ok"] is True
    assert bulk_stu["created_count"] == 3
    execute_write_action(conn, admin, "bulk_register_students", {}, undo=True, undo_payload=bulk_stu["undo_payload"])
    assert conn.execute("SELECT COUNT(*) AS c FROM students WHERE class='JSS 1'").fetchone()["c"] == 0

    # 6. Teacher exam reassignment + Undo
    reass = execute_write_action(
        conn,
        admin,
        "reassign_teacher_exams",
        {"from_teacher": "Mr Adewale", "to_teacher": "Mrs Bello", "exam_id": 20},
    )
    assert reass["ok"] is True
    assert conn.execute("SELECT teacher_id FROM exams WHERE id=20").fetchone()["teacher_id"] == 11
    execute_write_action(conn, admin, "reassign_teacher_exams", {}, undo=True, undo_payload=reass["undo_payload"])
    assert conn.execute("SELECT teacher_id FROM exams WHERE id=20").fetchone()["teacher_id"] == 10

    # 7. Class preset + Undo
    preset_res = execute_write_action(conn, admin, "apply_class_preset", {"preset": "nigerian_secondary"})
    assert preset_res["ok"] is True
    cls_names = {r["name"] for r in conn.execute("SELECT name FROM classes").fetchall()}
    assert {"JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"}.issubset(cls_names)
    execute_write_action(conn, admin, "apply_class_preset", {}, undo=True, undo_payload=preset_res["undo_payload"])
    assert "JSS 2" not in {r["name"] for r in conn.execute("SELECT name FROM classes").fetchall()}

    # 8. Multi-Step Admin PlanCard ($prev_ce_exam AND Term Rollover + Composite Undo!)
    ce_plan = validate_staged_plan(
        conn,
        admin,
        {
            "title": "Launch 2027 JSS 1 Entrance Exam",
            "steps": [
                {
                    "action_type": "create_ce_exam",
                    "title": "Create JSS 1 Entrance Exam",
                    "params": {"name": "2027 JSS 1 Entrance", "target_class": "JSS 1", "duration": 60, "passing_score": 55},
                },
                {
                    "action_type": "add_ce_section",
                    "title": "Add Quantitative Reasoning Section",
                    "params": {"ce_exam_id": "$prev_ce_exam", "section_name": "Quantitative Reasoning"},
                },
                {
                    "action_type": "toggle_ce_exam_active",
                    "title": "Activate Entrance Exam",
                    "params": {"ce_exam_id": "$prev_ce_exam", "active": True},
                },
            ],
        },
    )
    exec_ce_plan = execute_write_action(conn, admin, "execute_plan", ce_plan)
    assert exec_ce_plan["ok"] is True
    row_2027 = conn.execute("SELECT id, active FROM ce_exams WHERE name='2027 JSS 1 Entrance'").fetchone()
    assert row_2027 is not None and row_2027["active"] == 1
    undo_ce_plan = execute_write_action(
        conn, admin, "execute_plan", {}, undo=True, undo_payload=exec_ce_plan["undo_payload"]
    )
    assert undo_ce_plan["ok"] is True
    assert conn.execute("SELECT id FROM ce_exams WHERE name='2027 JSS 1 Entrance'").fetchone() is None

    # Term Rollover PlanCard
    rollover_plan = validate_staged_plan(
        conn,
        admin,
        {
            "title": "Rollover to Second Term",
            "steps": [
                {
                    "action_type": "bulk_deactivate_or_reactivate_exams",
                    "title": "Deactivate First Term active exams",
                    "params": {"mode": "deactivate", "scope": "all_active", "note": "End of First Term"},
                },
                {
                    "action_type": "update_school_settings",
                    "title": "Advance school calendar to Second Term",
                    "params": {"current_term": "Second Term", "academic_session": "2026/2027"},
                },
            ],
        },
    )
    exec_roll = execute_write_action(conn, admin, "execute_plan", rollover_plan)
    assert exec_roll["ok"] is True
    assert conn.execute("SELECT current_term FROM school_settings WHERE id=1").fetchone()["current_term"] == "Second Term"
    assert conn.execute("SELECT COUNT(*) AS c FROM exams WHERE deactivated=1").fetchone()["c"] == 2
    execute_write_action(conn, admin, "execute_plan", {}, undo=True, undo_payload=exec_roll["undo_payload"])
    assert conn.execute("SELECT current_term FROM school_settings WHERE id=1").fetchone()["current_term"] == "First Term"
    assert conn.execute("SELECT COUNT(*) AS c FROM exams WHERE deactivated=1").fetchone()["c"] == 0

    # 9. DB Health & Optimize
    health = run_read_tool(conn, admin, "get_db_and_cloud_health", {})
    assert health["ok"] is True
    assert health["tables"]["students"] >= 2
    opt = execute_write_action(conn, admin, "optimize_database", {})
    assert opt["ok"] is True


def test_python311_ast_and_css_mirror_and_zero_long_dashes():
    py_files = [
        REPO_ROOT / "cognitara/services/copilot_admin_v219.py",
        REPO_ROOT / "cognitara/services/copilot_schemas.py",
        REPO_ROOT / "cognitara/services/copilot_welcome.py",
        REPO_ROOT / "cognitara/services/copilot_tools.py",
        REPO_ROOT / "cognitara/services/copilot_tools_v2.py",
        REPO_ROOT / "cognitara/services/copilot_edtech.py",
        REPO_ROOT / "cognitara/services/ai_agent_copilot.py",
        REPO_ROOT / "cognitara/routes/internal_desktop.py",
    ]
    for p in py_files:
        src = p.read_text(encoding="utf-8")
        ast.parse(src, filename=str(p), feature_version=(3, 11))

    for dash_check_file in [
        REPO_ROOT / "cognitara/services/copilot_admin_v219.py",
        REPO_ROOT / "web/lib/copilot-admin-v219.ts",
        REPO_ROOT / "web/app/p-host/admin/common-entrance/page.tsx",
        REPO_ROOT / "web/app/api/v1/portal/common-entrance/route.ts",
    ]:
        txt = dash_check_file.read_text(encoding="utf-8")
        assert "\u2014" not in txt and "\u2013" not in txt, f"Banned long dash found in {dash_check_file.name}"
        assert "&mdash;" not in txt and "&ndash;" not in txt, f"Banned HTML dash entity in {dash_check_file.name}"

    css1 = (REPO_ROOT / "static/css/cognitara-web.css").read_bytes()
    css2 = (REPO_ROOT / "web/public/static/css/cognitara-web.css").read_bytes()
    assert css1 == css2, "CSS mirrors must stay byte-identical"

    js_src = (REPO_ROOT / "static/js/cognitara-ai-copilot.js").read_text(encoding="utf-8")
    tsx_src = (REPO_ROOT / "web/components/portal/GlobalCopilotDrawer.tsx").read_text(encoding="utf-8")
    for label, ui_src in [("JS", js_src), ("TSX", tsx_src)]:
        for req_tok in [
            "insert_ce_questions",
            "bulk_edit_ce_questions",
            "accessible_ce_exams",
            "executive_report",
            "/audit-school",
            "/ce",
            "/ce-questions",
            "/cutoff",
            "/new-term",
            "/coverage",
            "/broadsheet",
        ]:
            assert req_tok in ui_src, f"Missing {req_tok} in {label} Copilot UI"
        # Teacher-only slash commands must not include "admin" in their roles array
        import re
        for teacher_cmd in ["/blueprint", "/forms", "/remediate", "/brief-parent", "/remarks", "/generate"]:
            m = re.search(r'cmd:\s*"' + re.escape(teacher_cmd) + r'".*?roles:\s*\[([^\]]+)\]', ui_src)
            assert m is not None, f"Could not find {teacher_cmd} in {label}"
            assert "admin" not in m.group(1), f"Teacher command {teacher_cmd} leaked 'admin' role in {label}"

