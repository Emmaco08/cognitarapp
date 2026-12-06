import sqlite3
from pathlib import Path

from cognitara import create_app
from cognitara.database.bootstrap import ensure_core_database_initialized
from cognitara.services.subject_service import (
    STANDARD_SCHOOL_SUBJECTS,
    archive_or_delete_subject,
    create_subject,
    get_department_analytics_summary,
    list_subjects,
    merge_subjects,
    resolve_registered_subject,
    seed_standard_subjects,
    update_subject,
)

ROOT = Path(__file__).resolve().parent.parent


def _setup_school_db(tmp_path):
    db_path = str(tmp_path / "subjects_v221.db")
    ensure_core_database_initialized(db_path, seed_sample_users=False)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("INSERT INTO admin (username, password) VALUES ('admin1', 'pass')")
    conn.execute(
        "INSERT INTO teachers (username, full_name, password, class, teaching_classes) VALUES ('t1', 'Mrs Bello', 'pass', 'SS 1', 'SS 1')"
    )
    conn.execute(
        "INSERT INTO teacher_class_assignments (teacher_id, class_name, specialisation) VALUES (1, 'SS 1', 'General')"
    )
    conn.commit()
    return db_path, conn


def test_subject_crud_seed_resolve_merge_and_archived_resilience(tmp_path):
    _, conn = _setup_school_db(tmp_path)
    try:
        assert len(STANDARD_SCHOOL_SUBJECTS) >= 18
        seeded = seed_standard_subjects(conn)
        conn.commit()
        assert seeded["added"] >= 18

        all_active = list_subjects(conn, include_inactive=False)
        assert any(s["name"] == "Mathematics" and s["department"] == "STEM" for s in all_active)

        # Case-insensitive & code resolution
        m1 = resolve_registered_subject(conn, "mathematics")
        m2 = resolve_registered_subject(conn, "MTH")
        assert m1 is not None and m2 is not None
        assert m1["id"] == m2["id"]
        assert m1["name"] == "Mathematics"

        # Unregistered subject returns None
        assert resolve_registered_subject(conn, "Quantum Astrobiology 999") is None

        # Create alias "Maths" and link an exam to it, then merge into "Mathematics"
        alias = create_subject(conn, name="Maths", code="MTH2", department="STEM")
        conn.execute(
            "INSERT INTO exams (name, class, duration, teacher_id, subject_tag, subject_id, active) VALUES ('Term Test', 'SS 1', 45, 1, 'Maths', ?, 1)",
            (alias["id"],),
        )
        conn.commit()

        merged = merge_subjects(conn, source_id=alias["id"], target_id=m1["id"])
        conn.commit()
        assert merged["moved_exams"] == 1
        ex_row = conn.execute("SELECT subject_tag, subject_id FROM exams WHERE name='Term Test'").fetchone()
        assert ex_row["subject_tag"] == "Mathematics"
        assert ex_row["subject_id"] == m1["id"]
        # Source alias is soft-deleted (tombstoned for sync)
        alias_row = conn.execute("SELECT deleted_at FROM subjects WHERE id=?", (alias["id"],)).fetchone()
        assert alias_row["deleted_at"] is not None

        # Rename propagates to linked exams
        update_subject(conn, m1["id"], name="Core Mathematics", code="CMTH", department="STEM")
        conn.commit()
        ex_row2 = conn.execute("SELECT subject_tag FROM exams WHERE name='Term Test'").fetchone()
        assert ex_row2["subject_tag"] == "Core Mathematics"

        # Archiving a subject used by an exam still allows editing that existing exam (Review Focus #5)
        art = create_subject(conn, name="Music Theory", code="MUS", department="Vocational")
        conn.execute(
            "INSERT INTO exams (name, class, duration, teacher_id, subject_tag, subject_id, active) VALUES ('Music Practical', 'SS 1', 30, 1, 'Music Theory', ?, 1)",
            (art["id"],),
        )
        conn.commit()
        archive_or_delete_subject(conn, art["id"])
        conn.commit()
        # Blocked for new exams
        assert resolve_registered_subject(conn, "Music Theory") is None
        # Allowed when editing the existing exam that already owns it
        kept = resolve_registered_subject(conn, "Music Theory", allow_archived_id=art["id"])
        assert kept is not None and kept["id"] == art["id"]

        # Department analytics + curriculum coverage gaps
        summary = get_department_analytics_summary(conn)
        assert "departments" in summary
        assert "unassessed_subjects" in summary
        assert any(u["name"] == "Biology" for u in summary["unassessed_subjects"])
    finally:
        conn.close()


def test_offline_admin_subject_endpoints_and_strict_teacher_enforcement(tmp_path, monkeypatch):
    db_path, conn = _setup_school_db(tmp_path)
    conn.close()

    monkeypatch.setenv("COGNITARA_BYPASS_LICENSE", "1")
    app = create_app()
    app.config["TESTING"] = True
    app.config["WTF_CSRF_ENABLED"] = False
    app.config["DATABASE_NAME"] = db_path

    client = app.test_client()

    # Admin seeds standard subjects and adds custom subject
    with client.session_transaction() as sess:
        sess["admin_id"] = 1
        sess["role"] = "Admin"
        sess["username"] = "admin1"

    r_seed = client.post("/admin/subjects/seed_standard")
    assert r_seed.status_code == 200
    assert r_seed.get_json()["ok"] is True

    r_add = client.post("/admin/subjects/add", json={"name": "Robotics", "code": "ROB", "department": "STEM"})
    assert r_add.status_code == 200
    assert r_add.get_json()["subject"]["name"] == "Robotics"

    # Switch to teacher and test strict enforcement on create_exam
    with client.session_transaction() as sess:
        sess.clear()
        sess["teacher_id"] = 1
        sess["role"] = "Teacher"
        sess["username"] = "t1"

    # Unregistered subject rejected with 400
    r_bad = client.post(
        "/teacher/create_exam",
        data={
            "name": "Bad Subject Exam",
            "target_class": "SS 1",
            "duration": "40",
            "subject_tag": "Unregistered Rocket Science",
            "specialisation_tag": "General",
        },
    )
    assert r_bad.status_code == 400
    assert "registered" in (r_bad.get_json().get("error") or r_bad.get_json().get("message") or "").lower()

    # Registered subject (by code 'ROB' or canonical name) succeeds and stores canonical name + subject_id
    r_ok = client.post(
        "/teacher/create_exam",
        data={
            "name": "Robotics Midterm",
            "target_class": "SS 1",
            "duration": "40",
            "subject_tag": "ROB",
            "specialisation_tag": "General",
        },
    )
    assert r_ok.status_code == 200
    payload = r_ok.get_json()
    assert payload.get("success") is True

    conn2 = sqlite3.connect(db_path)
    row = conn2.execute("SELECT id, subject_tag, subject_id FROM exams WHERE name='Robotics Midterm'").fetchone()
    conn2.close()
    assert row[1] == "Robotics"
    assert row[2] is not None
    exam_id = row[0]
    rob_subject_id = row[2]

    # Admin archives Robotics (has linked exam, so archive_or_delete archives it)
    with client.session_transaction() as sess:
        sess.clear()
        sess["admin_id"] = 1
        sess["role"] = "Admin"
        sess["username"] = "admin1"
    r_arch = client.post(f"/admin/subjects/{rob_subject_id}/delete")
    assert r_arch.status_code == 200
    assert r_arch.get_json()["archived"] is True

    # Teacher editing the existing Robotics exam can still save it without error
    with client.session_transaction() as sess:
        sess.clear()
        sess["teacher_id"] = 1
        sess["role"] = "Teacher"
        sess["username"] = "t1"
    r_edit = client.post(
        f"/teacher/exam/{exam_id}/settings",
        data={
            "name": "Robotics Midterm Updated",
            "target_class": "SS 1",
            "duration": "45",
            "subject_tag": "Robotics",
            "specialisation_tag": "General",
        },
    )
    assert r_edit.status_code == 200
    assert r_edit.get_json()["success"] is True
