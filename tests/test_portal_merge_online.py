"""
Comprehensive tests for Cloud-to-PC online portal delta merge (`/api/internal/portal/merge-online`):
  - New exam authored online by a teacher (verifying specialisation_tag schema mapping)
  - Sections & reading comprehension passages linked to online questions
  - Adding new questions and editing existing questions on an existing offline exam
  - Merging new teachers/students and updating a pending student to approved
  - Merging submitted online student attempts + question responses idempotently
"""

import os
import sqlite3
import pytest

from cognitara.database.bootstrap import ensure_core_database_initialized


@pytest.fixture
def merge_client(tmp_path, monkeypatch):
    data_dir = str(tmp_path / "studio_data")
    os.makedirs(data_dir, exist_ok=True)
    db_path = os.path.join(data_dir, "exam.db")
    ensure_core_database_initialized(db_path, seed_sample_users=False)

    # Seed one existing offline exam + one question + one pending student
    conn = sqlite3.connect(db_path)
    try:
        conn.execute(
            "INSERT INTO exams (id, name, class, duration, active, subject_tag, specialisation_tag) VALUES (1, 'JSS 2 Maths', 'JSS 2', 30, 1, 'Mathematics', 'General')"
        )
        conn.execute(
            """
            INSERT INTO questions (id, exam_id, question, option1, option2, option3, option4, answer, explanation)
            VALUES (10, 1, 'What is 2 + 2?', '3', '4', '5', '6', '4', 'Old note')
            """
        )
        conn.execute(
            """
            INSERT INTO students (id, username, password, class, status, full_name, specialisation)
            VALUES (20, 'chidi_jss2', 'pbkdf2:sha256:dummy', 'JSS 2', 'pending', 'Chidi Okafor', 'General')
            """
        )
        conn.commit()
    finally:
        conn.close()

    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    monkeypatch.setenv("COGNITARA_DESKTOP_TOKEN", "merge_token_test")
    monkeypatch.setenv("COGNITARA_DATA_DIR", data_dir)

    from cognitara import create_app
    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path
    app.config["DESKTOP_CONTROL_TOKEN"] = "merge_token_test"

    return app.test_client(), db_path, {"X-CogniTara-Desktop-Token": "merge_token_test"}


def test_merge_online_exams_passages_questions_and_scores(merge_client):
    client, db_path, headers = merge_client

    delta = {
        "teachers": [
            {
                "local_id": 100001,
                "username": "mrs_ada",
                "password_hash": "pbkdf2:sha256:teacher",
                "full_name": "Mrs. Ada Nwosu",
                "primary_class": "SS 2",
                "classes_json": ["SS 2", "JSS 2"],
                "specialisations_json": ["Science"],
                "class_teacher_of": "SS 2",
            }
        ],
        "students": [
            {
                "local_id": 20,
                "username": "chidi_jss2",
                "password_hash": "pbkdf2:sha256:dummy",
                "full_name": "Chidi Okafor",
                "student_class": "JSS 2",
                "specialisation": "General",
                "status": "approved",
            },
            {
                "local_id": 100005,
                "username": "amara_ss2",
                "password_hash": "pbkdf2:sha256:amara",
                "full_name": "Amara Obi",
                "student_class": "SS 2",
                "specialisation": "Science",
                "status": "approved",
            },
        ],
        "exams": [
            {
                "local_id": 1,
                "name": "JSS 2 Maths",
                "exam_class": "JSS 2",
                "duration": 45,
                "active": True,
                "specialisation": "General",
                "subject_tag": "Mathematics",
            },
            {
                "local_id": 100012,
                "name": "SS 2 Comprehension & Physics",
                "exam_class": "SS 2",
                "duration": 60,
                "active": True,
                "teacher_local_id": 100001,
                "specialisation": "Science",
                "subject_tag": "Physics",
                "calculator_type": "scientific",
                "max_warnings": 4,
            },
        ],
        "sections": [
            {
                "local_id": 100021,
                "exam_local_id": 100012,
                "section_name": "Section A: Reading Passage",
                "questions_to_show": 0,
                "randomize": False,
                "section_order": 1,
                "active": True,
            }
        ],
        "groups": [
            {
                "local_id": 100031,
                "exam_local_id": 100012,
                "section_local_id": 100021,
                "group_name": "Passage 1: Newton's Laws",
                "group_type": "passage",
                "group_content": "Every object remains at rest or in uniform motion unless acted on by a net external force.",
                "instruction_text": "Read carefully and answer questions 1 to 2.",
                "display_order": 1,
            }
        ],
        "questions": [
            # Edit existing question on offline exam #1
            {
                "local_id": 10,
                "exam_local_id": 1,
                "question": "What is 2 + 2?",
                "option1": "3",
                "option2": "4",
                "option3": "5",
                "option4": "6",
                "answer": "4",
                "explanation": "Updated online by teacher",
            },
            # Brand new question added online to existing offline exam #1
            {
                "local_id": 100041,
                "exam_local_id": 1,
                "question": "Solve for x: 3x = 27",
                "option1": "6",
                "option2": "9",
                "option3": "12",
                "option4": "18",
                "answer": "9",
                "explanation": "27 divided by 3 is 9",
            },
            # Brand new question linked to online section + reading passage on new exam #100012
            {
                "local_id": 100042,
                "exam_local_id": 100012,
                "section_local_id": 100021,
                "group_local_id": 100031,
                "question": "Which law describes inertia?",
                "option1": "First law",
                "option2": "Second law",
                "option3": "Third law",
                "option4": "Law of gravitation",
                "answer": "First law",
                "explanation": "Newton's first law is the law of inertia.",
            },
        ],
        "attempts": [
            {
                "id": "11111111-2222-3333-4444-555555555555",
                "student_local_id": 100005,
                "student_username": "amara_ss2",
                "exam_local_id": 100012,
                "exam_name": "SS 2 Comprehension & Physics",
                "score": 1,
                "total": 1,
                "percentage": 100.0,
                "grade_label": "A1",
                "grade_remark": "Excellent",
                "warnings_count": 0,
                "results_released": True,
                "answers_json": {"100042": "First law"},
            }
        ],
    }

    res = client.post("/api/internal/portal/merge-online", json={"delta": delta}, headers=headers)
    assert res.status_code == 200, res.get_data(as_text=True)
    body = res.get_json()
    assert body["ok"] is True
    assert body["merged_teachers"] == 1
    assert body["merged_students"] == 1
    assert body["merged_exams"] == 1
    assert body["updated_exams"] == 1
    assert body["merged_sections"] == 1
    assert body["merged_groups"] == 1
    assert body["merged_questions"] == 2
    assert body["updated_questions"] == 1
    assert body["merged_scores"] == 1
    assert body["acknowledged_attempt_ids"] == ["11111111-2222-3333-4444-555555555555"]

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        # Pending student updated to approved
        st_chidi = conn.execute("SELECT status FROM students WHERE username = 'chidi_jss2'").fetchone()
        assert st_chidi["status"] == "approved"

        # Existing offline exam updated duration + has 2 questions now
        ex1 = conn.execute("SELECT duration FROM exams WHERE id = 1").fetchone()
        assert ex1["duration"] == 45
        q_ex1 = conn.execute("SELECT question, explanation FROM questions WHERE exam_id = 1 ORDER BY id ASC").fetchall()
        assert len(q_ex1) == 2
        assert q_ex1[0]["explanation"] == "Updated online by teacher"
        assert "3x = 27" in q_ex1[1]["question"]

        # New online exam has section + passage + linked question
        ex_new = conn.execute(
            "SELECT id, specialisation_tag, calculator_type FROM exams WHERE name = 'SS 2 Comprehension & Physics'"
        ).fetchone()
        assert ex_new is not None
        assert ex_new["specialisation_tag"] == "Science"
        assert ex_new["calculator_type"] == "scientific"

        sec = conn.execute("SELECT id, section_name FROM exam_sections WHERE exam_id = ?", (ex_new["id"],)).fetchone()
        assert sec is not None and "Reading Passage" in sec["section_name"]

        grp = conn.execute(
            "SELECT id, section_id, group_name, group_content FROM exam_question_groups WHERE exam_id = ?",
            (ex_new["id"],),
        ).fetchone()
        assert grp is not None and grp["section_id"] == sec["id"]
        assert "Newton" in grp["group_name"]

        q_new = conn.execute(
            "SELECT id, section_id, group_id, answer FROM questions WHERE exam_id = ?",
            (ex_new["id"],),
        ).fetchone()
        assert q_new["section_id"] == sec["id"]
        assert q_new["group_id"] == grp["id"]

        # Attempt + question response saved cleanly
        sc = conn.execute(
            "SELECT score, total, submitted FROM scores WHERE exam_id = ?",
            (ex_new["id"],),
        ).fetchone()
        assert sc is not None and sc["score"] == 1 and sc["submitted"] == 1

        eqr = conn.execute(
            "SELECT user_answer, is_correct FROM exam_question_responses WHERE exam_id = ?",
            (ex_new["id"],),
        ).fetchone()
        assert eqr is not None and eqr["user_answer"] == "First law" and eqr["is_correct"] == 1
    finally:
        conn.close()

    # Re-running the exact same merge must be idempotent (zero duplicate scores or exams!)
    res2 = client.post("/api/internal/portal/merge-online", json={"delta": delta}, headers=headers)
    assert res2.status_code == 200
    body2 = res2.get_json()
    assert body2["ok"] is True
    assert body2["merged_exams"] == 0
    assert body2["merged_questions"] == 0
    assert body2["merged_scores"] == 0
    assert body2["acknowledged_attempt_ids"] == ["11111111-2222-3333-4444-555555555555"]
