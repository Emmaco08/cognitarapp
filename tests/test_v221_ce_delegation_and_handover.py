import sqlite3

from cognitara import create_app
from cognitara.database.bootstrap import ensure_core_database_initialized
from cognitara.security.permissions import (
    get_accessible_exam_ids,
    get_teacher_ce_grants,
    get_teacher_ce_permission,
    teacher_exam_access,
)


def _setup_governance_db(tmp_path):
    db_path = str(tmp_path / "gov_v221.db")
    ensure_core_database_initialized(db_path, seed_sample_users=False)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("INSERT INTO admin (username, password) VALUES ('admin1', 'pass')")
    conn.execute(
        "INSERT INTO teachers (id, username, full_name, password, class, teaching_classes) VALUES (1, 't_alice', 'Alice Okafor', 'pass', 'SS 1', 'SS 1')"
    )
    conn.execute(
        "INSERT INTO teachers (id, username, full_name, password, class, teaching_classes) VALUES (2, 't_bob', 'Bob Adeyemi', 'pass', 'SS 1', 'SS 1')"
    )
    conn.execute(
        "INSERT INTO teachers (id, username, full_name, password, class, teaching_classes) VALUES (3, 't_cara', 'Cara Musa', 'pass', 'SS 1', 'SS 1')"
    )
    conn.execute(
        "INSERT INTO teachers (id, username, full_name, password, class, teaching_classes) VALUES (4, 't_dan', 'Dan Bello', 'pass', 'SS 1', 'SS 1')"
    )
    for tid in (1, 2, 3, 4):
        conn.execute(
            "INSERT INTO teacher_class_assignments (teacher_id, class_name, specialisation) VALUES (?, 'SS 1', 'General')",
            (tid,),
        )

    # Seed two Common Entrance exams + sections + applicants + completed attempts
    conn.execute(
        "INSERT INTO ce_exams (id, name, description, target_class, duration, passing_score, active) VALUES (10, 'JSS 1 Entrance A', 'Batch A', 'JSS 1', 45, 50, 1)"
    )
    conn.execute(
        "INSERT INTO ce_exams (id, name, description, target_class, duration, passing_score, active) VALUES (20, 'JSS 1 Entrance B', 'Batch B', 'JSS 1', 45, 50, 1)"
    )
    conn.execute(
        "INSERT INTO ce_sections (id, exam_id, section_name, section_order, questions_to_show, randomize, active) VALUES (101, 10, 'English', 1, 0, 1, 1)"
    )
    conn.execute(
        "INSERT INTO ce_sections (id, exam_id, section_name, section_order, questions_to_show, randomize, active) VALUES (201, 20, 'Math', 1, 0, 1, 1)"
    )
    conn.execute(
        "INSERT INTO ce_students (id, exam_id, full_name, username, password, email) VALUES (1001, 10, 'Candidate One', 'cand1', 'pass', 'c1@test.local')"
    )
    conn.execute(
        "INSERT INTO ce_students (id, exam_id, full_name, username, password, email) VALUES (1002, 20, 'Candidate Two', 'cand2', 'pass', 'c2@test.local')"
    )
    conn.execute(
        "INSERT INTO ce_attempts (id, student_id, exam_id, score, total, percentage, status, passed, completed_at) VALUES (501, 1001, 10, 8, 10, 80.0, 'pending', 1, CURRENT_TIMESTAMP)"
    )
    conn.execute(
        "INSERT INTO ce_attempts (id, student_id, exam_id, score, total, percentage, status, passed, completed_at) VALUES (502, 1002, 20, 9, 10, 90.0, 'pending', 1, CURRENT_TIMESTAMP)"
    )

    # Seed regular exams (owned by t_alice=1, plus one legacy unassigned teacher_id IS NULL)
    conn.execute(
        "INSERT INTO exams (id, name, class, duration, teacher_id, subject_tag, specialisation_tag, active) VALUES (301, 'Physics Term 1', 'SS 1', 60, 1, 'General', 'General', 0)"
    )
    conn.execute(
        "INSERT INTO exams (id, name, class, duration, teacher_id, subject_tag, specialisation_tag, active) VALUES (302, 'Physics Term 2', 'SS 1', 60, 1, 'General', 'General', 1)"
    )
    conn.execute(
        "INSERT INTO exams (id, name, class, duration, teacher_id, subject_tag, specialisation_tag, active) VALUES (303, 'Legacy Unassigned Exam', 'SS 1', 45, NULL, 'General', 'General', 0)"
    )
    conn.execute(
        "INSERT INTO exam_sections (id, exam_id, section_name, section_order, questions_to_show, randomize, active) VALUES (401, 301, 'Section A', 1, 0, 1, 1)"
    )
    conn.execute(
        "INSERT INTO students (id, username, password, full_name, class, specialisation) VALUES (701, 'stu1', 'pass', 'Student One', 'SS 1', 'General')"
    )
    conn.execute(
        "INSERT INTO scores (id, student_id, exam_id, score, total, percentage, status) VALUES (801, 701, 301, 7, 10, 70.0, 'completed')"
    )
    conn.commit()
    return db_path, conn


def test_ce_permission_helper_precedence_and_unassigned_exam_isolation(tmp_path):
    _, conn = _setup_governance_db(tmp_path)
    try:
        # Unassigned legacy exam (teacher_id IS NULL) returns None for any teacher
        assert teacher_exam_access(conn, 1, 303) is None
        assert teacher_exam_access(conn, 2, 303) is None
        assert teacher_exam_access(conn, 1, 301) == "owner"
        assert teacher_exam_access(conn, 2, 301) is None

        # Global vs exam-scoped CE precedence: higher tier wins
        conn.execute(
            "INSERT INTO ce_teacher_permissions (sync_uid, teacher_id, ce_exam_id, permission_level) VALUES ('ce-g1', 1, NULL, 'questions_only')"
        )
        conn.execute(
            "INSERT INTO ce_teacher_permissions (sync_uid, teacher_id, ce_exam_id, permission_level) VALUES ('ce-e10', 1, 10, 'full_access')"
        )
        conn.commit()

        assert get_teacher_ce_permission(conn, 1, 10) == "full_access"
        assert get_teacher_ce_permission(conn, 1, 20) == "questions_only"
        assert get_teacher_ce_permission(conn, 1, None) == "questions_only"
        grants = get_teacher_ce_grants(conn, 1)
        assert len(grants) == 2

        # Soft-deleted grant is ignored
        conn.execute("UPDATE ce_teacher_permissions SET deleted_at = CURRENT_TIMESTAMP WHERE sync_uid = 'ce-e10'")
        conn.commit()
        assert get_teacher_ce_permission(conn, 1, 10) == "questions_only"

        # Accessible exam IDs respects min_role
        conn.execute(
            "INSERT INTO exam_collaborators (sync_uid, exam_id, teacher_id, access_role) VALUES ('col-1', 301, 2, 'co_teacher')"
        )
        conn.execute(
            "INSERT INTO exam_collaborators (sync_uid, exam_id, teacher_id, access_role) VALUES ('col-2', 301, 3, 'editor')"
        )
        conn.commit()
        assert teacher_exam_access(conn, 2, 301) == "co_teacher"
        assert teacher_exam_access(conn, 3, 301) == "editor"
        assert 301 in get_accessible_exam_ids(conn, 2, min_role="co_teacher")
        assert 301 not in get_accessible_exam_ids(conn, 3, min_role="co_teacher")
        assert 301 in get_accessible_exam_ids(conn, 3, min_role="editor")
        assert 303 not in get_accessible_exam_ids(conn, 1, min_role="editor")
    finally:
        conn.close()


def test_ce_teacher_delegation_single_exam_full_access_and_questions_only_boundaries(tmp_path, monkeypatch):
    db_path, conn = _setup_governance_db(tmp_path)
    conn.close()

    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path
    client = app.test_client()

    # Admin grants Teacher 1 full_access ONLY on CE Exam #10, and Teacher 2 questions_only on CE Exam #10
    with client.session_transaction() as sess:
        sess["admin_id"] = 1
        sess["role"] = "Admin"
        sess["username"] = "admin1"

    r_g1 = client.post(
        "/admin/ce_permissions/grant",
        json={"teacher_id": 1, "ce_exam_id": 10, "permission_level": "full_access"},
    )
    assert r_g1.status_code == 200
    assert r_g1.get_json()["ok"] is True

    r_g2 = client.post(
        "/admin/ce_permissions/grant",
        json={"teacher_id": 2, "ce_exam_id": 10, "permission_level": "questions_only"},
    )
    assert r_g2.status_code == 200

    # --- REVIEW FOCUS #3: Single-exam full_access teacher (Teacher 1 on Exam #10) ---
    with client.session_transaction() as sess:
        sess.clear()
        sess["teacher_id"] = 1
        sess["role"] = "Teacher"
        sess["username"] = "t_alice"

    # Can open Teacher CE Workspace
    assert client.get("/teacher/common-entrance").status_code == 200
    # Can edit CE Exam #10 settings
    r_set10 = client.post(
        "/admin/ce_exam/10",
        data={"name": "JSS 1 Entrance A Updated", "target_class": "JSS 1", "duration": "50", "passing_score": "55", "active": "1"},
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_set10.status_code == 200
    # Can approve applicant on CE Exam #10 (attempt 501)
    r_app10 = client.post(
        "/admin/ce_approve/501",
        json={"target_class": "JSS 1"},
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_app10.status_code == 200

    # MUST BE BLOCKED (403) on CE Exam #20 settings, CE Exam #20 approval (attempt 502), and global CE actions!
    r_set20 = client.post(
        "/admin/ce_exam/20",
        data={"name": "Hacked Exam 20", "target_class": "JSS 1", "duration": "30", "passing_score": "50"},
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_set20.status_code == 403

    r_app20 = client.post(
        "/admin/ce_approve/502",
        json={"target_class": "JSS 1"},
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_app20.status_code == 403

    r_pause_all = client.post("/admin/ce_pause_all_exams", headers={"X-Requested-With": "XMLHttpRequest"})
    assert r_pause_all.status_code == 403

    r_ce_settings = client.post(
        "/admin/ce_settings/update",
        json={"portal_title": "Hijacked"},
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_ce_settings.status_code in (401, 403)

    # Cannot grant CE permissions to other teachers
    r_self_grant = client.post(
        "/admin/ce_permissions/grant",
        json={"teacher_id": 3, "ce_exam_id": 20, "permission_level": "full_access"},
    )
    assert r_self_grant.status_code in (401, 403)

    # --- questions_only teacher (Teacher 2 on CE Exam #10) ---
    with client.session_transaction() as sess:
        sess.clear()
        sess["teacher_id"] = 2
        sess["role"] = "Teacher"
        sess["username"] = "t_bob"

    # Can add a question to CE Exam #10 section 101
    r_addq = client.post(
        "/admin/ce_section/101/questions",
        data={
            "question": "What is 3 + 4?",
            "option1": "5",
            "option2": "7",
            "option3": "8",
            "option4": "9",
            "answer": "7",
            "difficulty": "easy",
        },
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_addq.status_code in (200, 302)

    # Blocked (403) on CE Exam #10 settings and approvals
    r_qonly_set = client.post(
        "/admin/ce_exam/10",
        data={"name": "Nope", "target_class": "JSS 1", "duration": "45", "passing_score": "50"},
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_qonly_set.status_code == 403
    r_qonly_app = client.post("/admin/ce_approve/501", json={}, headers={"X-Requested-With": "XMLHttpRequest"})
    assert r_qonly_app.status_code == 403


def test_exam_handover_transfer_and_coteacher_vs_editor_rbac(tmp_path, monkeypatch):
    db_path, conn = _setup_governance_db(tmp_path)
    conn.close()

    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path
    client = app.test_client()

    # Teacher cannot transfer or share exams
    with client.session_transaction() as sess:
        sess["teacher_id"] = 1
        sess["role"] = "Teacher"
        sess["username"] = "t_alice"
    assert client.post("/admin/exams/301/transfer", json={"to_teacher_id": 2}).status_code in (401, 403)
    assert client.post("/admin/exams/301/collaborators", json={"teacher_id": 2, "role": "co_teacher"}).status_code in (401, 403)
    assert client.post("/admin/teachers/1/handover", json={"to_teacher_id": 2}).status_code in (401, 403)

    # Admin shares Exam 301 with Teacher 2 (co_teacher) and Teacher 3 (editor)
    with client.session_transaction() as sess:
        sess.clear()
        sess["admin_id"] = 1
        sess["role"] = "Admin"
        sess["username"] = "admin1"

    r_c1 = client.post("/admin/exams/301/collaborators", json={"teacher_id": 2, "role": "co_teacher"})
    assert r_c1.status_code == 200
    r_c2 = client.post("/admin/exams/301/collaborators", json={"teacher_id": 3, "role": "editor"})
    assert r_c2.status_code == 200

    # --- Co-Teacher (Teacher 2) ---
    with client.session_transaction() as sess:
        sess.clear()
        sess["teacher_id"] = 2
        sess["role"] = "Teacher"
        sess["username"] = "t_bob"

    # Can view settings, toggle active, view results, add questions
    assert client.get("/teacher/exam/301/settings").status_code == 200
    r_co_save = client.post(
        "/teacher/exam/301/settings",
        data={
            "name": "Physics Term 1 Co-Edited",
            "target_class": "SS 1",
            "duration": "55",
            "subject_tag": "General",
            "specialisation_tag": "General",
            "active": "1",
        },
    )
    assert r_co_save.status_code == 200
    # Verify active was actually flipped to 1
    c_chk = sqlite3.connect(db_path)
    assert c_chk.execute("SELECT active FROM exams WHERE id=301").fetchone()[0] == 1
    c_chk.close()
    # Can view exam results
    assert client.get("/teacher/exam/301/analytics").status_code == 200
    # Blocked on deleting the exam
    r_co_del = client.post("/teacher/exam/301/delete", headers={"X-Requested-With": "XMLHttpRequest"})
    assert r_co_del.status_code == 403

    # --- Editor (Teacher 3) ---
    with client.session_transaction() as sess:
        sess.clear()
        sess["teacher_id"] = 3
        sess["role"] = "Teacher"
        sess["username"] = "t_cara"

    # Can view settings and update non-activation fields (duration/name) without flipping active
    assert client.get("/teacher/exam/301/settings").status_code == 200
    r_ed_save = client.post(
        "/teacher/exam/301/settings",
        data={
            "name": "Physics Term 1 Editor Update",
            "target_class": "SS 1",
            "duration": "50",
            "subject_tag": "General",
            "specialisation_tag": "General",
            "active": "1",  # unchanged from current active=1
        },
    )
    assert r_ed_save.status_code == 200

    # Blocked (403) when trying to toggle exam active state (active=0 vs current 1) or toggle-status endpoint!
    r_ed_toggle = client.post("/teacher/exam/301/toggle-status", headers={"X-Requested-With": "XMLHttpRequest"})
    assert r_ed_toggle.status_code == 403

    # Blocked (403) on results/analytics and delete
    assert client.get("/teacher/exam/301/analytics", headers={"X-Requested-With": "XMLHttpRequest"}).status_code == 403
    assert client.post("/teacher/exam/301/delete", headers={"X-Requested-With": "XMLHttpRequest"}).status_code == 403

    # --- Admin Departing-Teacher Bulk Handover (Teacher 1 -> Teacher 4) ---
    with client.session_transaction() as sess:
        sess.clear()
        sess["admin_id"] = 1
        sess["role"] = "Admin"
        sess["username"] = "admin1"

    r_ho = client.post("/admin/teachers/1/handover", json={"to_teacher_id": 4})
    assert r_ho.status_code == 200
    ho_json = r_ho.get_json()
    assert ho_json["ok"] is True
    assert ho_json["transferred_count"] == 2

    c_chk2 = sqlite3.connect(db_path)
    owners = {r[0]: r[1] for r in c_chk2.execute("SELECT id, teacher_id FROM exams WHERE id IN (301, 302)").fetchall()}
    c_chk2.close()
    assert owners == {301: 4, 302: 4}


def test_hardening_delegated_ce_student_ops_and_editor_boundaries(tmp_path, monkeypatch):
    db_path, conn = _setup_governance_db(tmp_path)
    # Add a live in-progress attempt on Exam 301 and a section on Exam 302
    conn.execute(
        "INSERT INTO exam_sections (id, exam_id, section_name, section_order, questions_to_show, randomize, active) VALUES (402, 302, 'Section A', 1, 0, 1, 1)"
    )
    conn.execute(
        "INSERT INTO scores (id, student_id, exam_id, score, total, percentage, submitted, status, is_paused, remaining_time) VALUES (802, 701, 301, 0, 10, 0.0, 0, 'in_progress', 0, 1800)"
    )
    conn.commit()
    conn.close()

    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path
    client = app.test_client()

    # Admin grants Teacher 1 single-exam full_access on CE Exam 10, and Teacher 3 editor on Exam 301
    with client.session_transaction() as sess:
        sess["admin_id"] = 1
        sess["role"] = "Admin"
        sess["username"] = "admin1"

    assert client.post("/admin/ce_permissions/grant", json={"teacher_id": 1, "ce_exam_id": 10, "permission_level": "full_access"}).status_code == 200
    assert client.post("/admin/exams/301/collaborators", json={"teacher_id": 3, "role": "editor"}).status_code == 200

    # 1. Single-exam full_access teacher (Teacher 1 on CE Exam 10):
    with client.session_transaction() as sess:
        sess.clear()
        sess["teacher_id"] = 1
        sess["role"] = "Teacher"
        sess["username"] = "t_alice"

    # CAN register & delete CE candidate on granted Exam 10 (no TypeError 500)
    r_reg = client.post(
        "/admin/ce_register_student",
        data={
            "full_name": "Ada Candidate",
            "username": "ada_cand_10",
            "password": "Pass123!",
            "email": "ada10@test.local",
            "exam_id": "10",
        },
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_reg.status_code == 200
    reg_body = r_reg.get_json()
    assert reg_body and reg_body.get("success") is True

    c = sqlite3.connect(db_path)
    new_cand_id = int(c.execute("SELECT id FROM ce_students WHERE username = 'ada_cand_10'").fetchone()[0])
    c.close()

    r_del = client.post(
        f"/admin/ce_delete_student/{new_cand_id}",
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_del.status_code == 200

    # BLOCKED (403) on registering/deleting candidate on CE Exam 20, creating CE exam, or deleting CE exam 10
    r_reg20 = client.post(
        "/admin/ce_register_student",
        data={
            "full_name": "Blocked Cand",
            "username": "blocked_20",
            "password": "Pass123!",
            "email": "b20@test.local",
            "exam_id": "20",
        },
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_reg20.status_code == 403
    assert client.post("/admin/ce_delete_student/1002", headers={"X-Requested-With": "XMLHttpRequest"}).status_code == 403
    assert client.post(
        "/admin/ce_exam/create",
        data={"name": "Unauthorized Global CE", "target_class": "JSS 1", "duration": "45", "passing_score": "50"},
        headers={"X-Requested-With": "XMLHttpRequest"},
    ).status_code == 403
    assert client.get("/admin/ce_exam/10/delete", headers={"X-Requested-With": "XMLHttpRequest"}).status_code == 403

    # 2. Editor collaborator (Teacher 3 on Exam 301):
    with client.session_transaction() as sess:
        sess.clear()
        sess["teacher_id"] = 3
        sess["role"] = "Teacher"
        sess["username"] = "t_cara"

    # ALLOWED to add a question with difficulty to assigned Exam 301 Section 401
    r_add_q = client.post(
        "/teacher/exam_section/401/questions",
        data={
            "question": "Editor added question?",
            "option1": "Opt A",
            "option2": "Opt B",
            "option3": "Opt C",
            "option4": "Opt D",
            "answer": "Opt A",
            "difficulty": "hard",
        },
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_add_q.status_code in (200, 302)
    c = sqlite3.connect(db_path)
    q_row = c.execute("SELECT difficulty FROM questions WHERE exam_id = 301 AND question = 'Editor added question?'").fetchone()
    c.close()
    assert q_row is not None and q_row[0] == "hard"

    # BLOCKED (403) on another exam's section (Exam 302 Section 402)
    r_other_q = client.post(
        "/teacher/exam_section/402/questions",
        data={
            "question": "Unauthorized Q",
            "option1": "A",
            "option2": "B",
            "option3": "C",
            "option4": "D",
            "answer": "A",
        },
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    assert r_other_q.status_code == 403

    # BLOCKED (403) on live exam controls for Exam 301 attempt 802
    assert client.post("/teacher/exam_pause/802", headers={"X-Requested-With": "XMLHttpRequest"}).status_code == 403
    assert client.post("/teacher/exam_add_time/802/5", headers={"X-Requested-With": "XMLHttpRequest"}).status_code == 403
    assert client.post("/teacher/exam_force_submit/802", headers={"X-Requested-With": "XMLHttpRequest"}).status_code == 403

    # Bulk pause_all by editor MUST NOT pause Exam 301's attempt 802
    client.post("/teacher/exam_pause_all", headers={"X-Requested-With": "XMLHttpRequest"})
    c = sqlite3.connect(db_path)
    assert int(c.execute("SELECT is_paused FROM scores WHERE id = 802").fetchone()[0]) == 0
    c.close()

    # Analytics & student exam detail for Exam 301 must not grant editor access
    r_detail = client.get("/teacher/student/701/exam/301", headers={"X-Requested-With": "XMLHttpRequest"})
    assert r_detail.status_code in (302, 403)
    r_ana = client.get("/teacher/analytics")
    assert r_ana.status_code == 200
    assert "Physics Term 1" not in r_ana.get_data(as_text=True)

