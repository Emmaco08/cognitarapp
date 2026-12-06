"""Tests for Task 5: Admin-controlled 3-mode Teacher Student Registration Policy."""

import os
import sqlite3
import tempfile
import pytest
from werkzeug.security import generate_password_hash


@pytest.fixture()
def isolated_env(monkeypatch):
    os.environ["COGNITARA_TESTING_BYPASS_LICENSE"] = "1"
    with tempfile.TemporaryDirectory() as tmp:
        db_path = os.path.join(tmp, "test_v221_t5.db")
        monkeypatch.setattr("cognitara.config.Config.DATABASE_NAME", db_path)
        monkeypatch.setattr("cognitara.database.connection.Config.DATABASE_NAME", db_path)
        monkeypatch.setenv("COGNITARA_DB_PATH", db_path)

        from cognitara.database.bootstrap import ensure_core_database_initialized
        ensure_core_database_initialized(db_path, seed_sample_users=False)

        from cognitara import create_app

        app = create_app()
        app.config["TESTING"] = True
        app.config["WTF_CSRF_ENABLED"] = False

        conn = sqlite3.connect(db_path)
        conn.row_factory = sqlite3.Row

        conn.execute(
            "INSERT INTO admin (username, password) VALUES (?, ?)",
            ("principal", generate_password_hash("AdminPass123!")),
        )
        admin_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]

        conn.execute(
            "INSERT INTO teachers (username, password, full_name, class, teaching_classes) VALUES (?, ?, ?, ?, ?)",
            ("mrs_okafor", generate_password_hash("TeachPass123!"), "Mrs. Ada Okafor", "JSS 1", "JSS 1,JSS 2"),
        )
        t1_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
        conn.execute(
            "INSERT OR IGNORE INTO teacher_class_assignments (teacher_id, class_name, specialisation) VALUES (?, ?, ?)",
            (t1_id, "JSS 1", "General"),
        )
        conn.execute(
            "INSERT OR IGNORE INTO teacher_class_assignments (teacher_id, class_name, specialisation) VALUES (?, ?, ?)",
            (t1_id, "JSS 2", "General"),
        )

        # Ensure classes exist
        for idx, cname in enumerate(["JSS 1", "JSS 2", "SS 1", "SS 3"], start=1):
            conn.execute(
                "INSERT OR IGNORE INTO classes (name, display_order, active) VALUES (?, ?, 1)",
                (cname, idx),
            )

        conn.commit()
        conn.close()

        yield {
            "app": app,
            "db_path": db_path,
            "admin_id": admin_id,
            "teacher_id": t1_id,
        }


def _login_admin(client, admin_id):
    with client.session_transaction() as sess:
        sess.clear()
        sess["admin_id"] = admin_id
        sess["username"] = "principal"
        sess["role"] = "admin"


def _login_teacher(client, teacher_id):
    with client.session_transaction() as sess:
        sess.clear()
        sess["teacher_id"] = teacher_id
        sess["username"] = "mrs_okafor"
        sess["full_name"] = "Mrs. Ada Okafor"
        sess["role"] = "teacher"


def test_teacher_registration_all_three_modes_and_provenance(isolated_env):
    from cognitara.services.teacher_enrollment import (
        get_teacher_student_reg_mode,
        list_teacher_registered_students,
    )

    app = isolated_env["app"]
    db_path = isolated_env["db_path"]
    client = app.test_client()

    # 1. Default mode is 'disabled' -> teacher blocked with 403
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    assert get_teacher_student_reg_mode(conn) == "disabled"
    conn.close()

    _login_teacher(client, isolated_env["teacher_id"])
    r_get_disabled = client.get("/teacher/add-student")
    assert r_get_disabled.status_code == 403

    r_post_disabled = client.post(
        "/teacher/add-student",
        json={
            "full_name": "Blocked Student",
            "username": "blocked_stu",
            "password": "Password123",
            "student_class": "JSS 1",
        },
    )
    assert r_post_disabled.status_code == 403

    # 2. Admin switches mode to 'pending_approval'
    _login_admin(client, isolated_env["admin_id"])
    r_set = client.post(
        "/admin/school-settings/update",
        json={"teacher_student_registration_mode": "pending_approval"},
    )
    assert r_set.status_code == 200
    assert r_set.get_json().get("ok") is True

    # 3. Teacher submits student -> goes to pending_registrations with teacher provenance
    _login_teacher(client, isolated_env["teacher_id"])
    r_get_pending = client.get("/teacher/add-student")
    assert r_get_pending.status_code == 200
    assert b"Pending Approval" in r_get_pending.data or b"pending" in r_get_pending.data.lower()

    r_sub = client.post(
        "/teacher/add-student",
        json={
            "full_name": "Chinedu Eze",
            "username": "chinedu.eze",
            "password": "PassWord123",
            "student_class": "JSS 1",
            "specialisation": "General",
            "email": "chinedu@school.edu",
        },
    )
    assert r_sub.status_code == 201
    sub_json = r_sub.get_json()
    assert sub_json["ok"] is True
    assert sub_json["status"] == "pending"

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    pend = conn.execute(
        "SELECT * FROM pending_registrations WHERE LOWER(username) = 'chinedu.eze'"
    ).fetchone()
    assert pend is not None
    assert pend["registered_by_role"] == "teacher"
    assert pend["registered_by_teacher_id"] == isolated_env["teacher_id"]
    assert pend["registered_by_name"] == "Mrs. Ada Okafor"
    assert conn.execute("SELECT 1 FROM students WHERE LOWER(username) = 'chinedu.eze'").fetchone() is None
    pending_id = pend["id"]
    conn.close()

    # 4. Review Focus #4: Admin pending page shows Teacher badge, and approving preserves registered_by_* in students
    _login_admin(client, isolated_env["admin_id"])
    r_pend_page = client.get("/admin/pending_students")
    assert r_pend_page.status_code == 200
    assert b"Mrs. Ada Okafor" in r_pend_page.data

    r_approve = client.get(f"/admin/approve_student/{pending_id}")
    assert r_approve.status_code in (200, 302)

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    approved_stu = conn.execute(
        "SELECT * FROM students WHERE LOWER(username) = 'chinedu.eze'"
    ).fetchone()
    assert approved_stu is not None
    assert approved_stu["status"] == "approved"
    assert approved_stu["registered_by_role"] == "teacher"
    assert approved_stu["registered_by_teacher_id"] == isolated_env["teacher_id"]
    assert approved_stu["registered_by_name"] == "Mrs. Ada Okafor"
    conn.close()

    r_stu_page = client.get("/admin/students")
    assert r_stu_page.status_code == 200
    assert b"Mrs. Ada Okafor" in r_stu_page.data

    # 5. Admin switches mode to 'direct_approve' -> teacher registers directly into students
    r_set2 = client.post(
        "/admin/school-settings/update",
        json={"teacher_student_registration_mode": "direct_approve"},
    )
    assert r_set2.status_code == 200

    _login_teacher(client, isolated_env["teacher_id"])
    r_direct = client.post(
        "/teacher/add-student",
        json={
            "full_name": "Amina Bello",
            "username": "amina.bello",
            "password": "PassWord123",
            "student_class": "JSS 2",
            "specialisation": "General",
        },
    )
    assert r_direct.status_code == 201
    direct_json = r_direct.get_json()
    assert direct_json["ok"] is True
    assert direct_json["status"] == "approved"

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    direct_stu = conn.execute(
        "SELECT * FROM students WHERE LOWER(username) = 'amina.bello'"
    ).fetchone()
    assert direct_stu is not None
    assert direct_stu["status"] == "approved"
    assert direct_stu["registered_by_role"] == "teacher"
    assert direct_stu["registered_by_teacher_id"] == isolated_env["teacher_id"]
    assert direct_stu["registered_by_name"] == "Mrs. Ada Okafor"

    recent = list_teacher_registered_students(conn, isolated_env["teacher_id"])
    usernames = {r["username"] for r in recent}
    assert "chinedu.eze" in usernames
    assert "amina.bello" in usernames
    conn.close()


def test_review_focus_4_duplicate_username_case_insensitive_and_class_restriction(isolated_env):
    app = isolated_env["app"]
    client = app.test_client()

    # Enable pending_approval
    _login_admin(client, isolated_env["admin_id"])
    client.post(
        "/admin/school-settings/update",
        json={"teacher_student_registration_mode": "pending_approval"},
    )

    _login_teacher(client, isolated_env["teacher_id"])

    # Teacher assigned to JSS 1 & JSS 2 CANNOT register into unassigned SS 3
    r_unassigned = client.post(
        "/teacher/add-student",
        json={
            "full_name": "Out Of Scope",
            "username": "oos.student",
            "password": "Password123",
            "student_class": "SS 3",
        },
    )
    assert r_unassigned.status_code == 403

    # Register student in JSS 1 -> goes to pending_registrations
    r1 = client.post(
        "/teacher/add-student",
        json={
            "full_name": "Jane Doe",
            "username": "Jane.Doe",
            "password": "Password123",
            "student_class": "JSS 1",
        },
    )
    assert r1.status_code == 201

    # Duplicate check against pending_registrations (case-insensitive)
    r_dup_pending = client.post(
        "/teacher/add-student",
        json={
            "full_name": "Jane Duplicate",
            "username": "jane.doe",
            "password": "Password123",
            "student_class": "JSS 1",
        },
    )
    assert r_dup_pending.status_code == 400
    assert "already" in str(r_dup_pending.get_json().get("error", "")).lower()

    # Switch to direct_approve, register student, then test case-insensitive duplicate against students table
    _login_admin(client, isolated_env["admin_id"])
    client.post(
        "/admin/school-settings/update",
        json={"teacher_student_registration_mode": "direct_approve"},
    )

    _login_teacher(client, isolated_env["teacher_id"])
    r2 = client.post(
        "/teacher/add-student",
        json={
            "full_name": "Tunde Bakare",
            "username": "Tunde.Bakare",
            "password": "Password123",
            "student_class": "JSS 2",
        },
    )
    assert r2.status_code == 201

    # Case-insensitive duplicate against students table
    r_dup_active = client.post(
        "/teacher/add-student",
        json={
            "full_name": "Tunde Duplicate",
            "username": "TUNDE.BAKARE",
            "password": "Password123",
            "student_class": "JSS 2",
        },
    )
    assert r_dup_active.status_code == 400
    assert "already" in str(r_dup_active.get_json().get("error", "")).lower()

    # Cross-table check: direct_approve STILL rejects username already sitting in pending_registrations!
    r_cross = client.post(
        "/teacher/add-student",
        json={
            "full_name": "Jane Cross",
            "username": "JANE.DOE",
            "password": "Password123",
            "student_class": "JSS 2",
        },
    )
    assert r_cross.status_code == 400
