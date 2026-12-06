import json
import os
import sqlite3
from datetime import datetime, timezone

import pytest
from werkzeug.security import generate_password_hash


def _setup_isolated_app(tmp_path, monkeypatch):
    db_path = str(tmp_path / "telemetry_sync_test.db")
    monkeypatch.setenv("COGNITARA_TESTING_BYPASS_LICENSE", "1")
    monkeypatch.setenv("COGNITARA_DB_NAME", db_path)
    monkeypatch.setenv("COGNITARA_DB_PATH", db_path)
    monkeypatch.setenv("COGNITARA_DESKTOP_TOKEN", "test-desktop-secret-token")

    import cognitara.config as cfg_mod
    import cognitara.database.connection as conn_mod
    from cognitara.database.bootstrap import ensure_core_database_initialized

    monkeypatch.setattr(cfg_mod.Config, "DATABASE_NAME", db_path)
    monkeypatch.setattr(conn_mod.Config, "DATABASE_NAME", db_path)
    ensure_core_database_initialized(db_path, seed_sample_users=False)

    from cognitara import create_app

    app = create_app(
        {
            "TESTING": True,
            "WTF_CSRF_ENABLED": False,
            "SECRET_KEY": "test-secret-v221-telemetry",
            "DATABASE_NAME": db_path,
            "DESKTOP_CONTROL_TOKEN": "test-desktop-secret-token",
        }
    )

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute(
        "INSERT INTO admin (username, password) VALUES (?, ?)",
        ("principal_ada", generate_password_hash("AdminPass123!")),
    )
    conn.execute(
        "INSERT INTO teachers (username, password, class, full_name) VALUES (?, ?, ?, ?)",
        ("teacher_bello", generate_password_hash("TeacherPass123!"), "JSS 1", "Mr. Bello"),
    )
    conn.execute(
        "INSERT INTO students (username, password, class, full_name, status) VALUES (?, ?, ?, ?, 'approved')",
        ("student_chidi", generate_password_hash("StudentPass123!"), "JSS 1", "Chidi Okafor"),
    )
    conn.commit()
    admin_id = conn.execute("SELECT id FROM admin WHERE username = 'principal_ada'").fetchone()["id"]
    teacher_id = conn.execute("SELECT id FROM teachers WHERE username = 'teacher_bello'").fetchone()["id"]
    student_id = conn.execute("SELECT id FROM students WHERE username = 'student_chidi'").fetchone()["id"]
    conn.close()
    return app, db_path, int(admin_id), int(teacher_id), int(student_id)


def test_passive_flask_middleware_records_real_features_ignores_noise_and_hashes_actors(tmp_path, monkeypatch):
    from cognitara.services.usage_telemetry import (
        FEATURE_CATALOG,
        build_usage_insights_report,
    )

    app, db_path, admin_id, teacher_id, _student_id = _setup_isolated_app(tmp_path, monkeypatch)

    client = app.test_client()
    # Admin session hits
    with client.session_transaction() as sess:
        sess["admin_id"] = admin_id
        sess["username"] = "principal_ada"
    assert client.get("/admin").status_code == 200
    assert client.get("/admin/school-settings").status_code == 200
    assert client.get("/admin/school-analytics").status_code == 200
    assert client.get("/admin/usage-insights").status_code == 200
    # Noise endpoints that must NEVER pollute usage_feature_daily
    client.get("/health")
    client.get("/favicon.ico")
    client.get("/static/icons/cognitara-icons.svg")
    client.post("/heartbeat", json={})
    client.post("/ce_heartbeat", json={})

    # Teacher session hits
    t_client = app.test_client()
    with t_client.session_transaction() as sess:
        sess["teacher_id"] = teacher_id
        sess["username"] = "teacher_bello"
    assert t_client.get("/teacher").status_code == 200

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    rows = conn.execute("SELECT * FROM usage_feature_daily").fetchall()
    recorded_keys = {r["feature_key"] for r in rows}
    assert "admin_dashboard" in recorded_keys
    assert "school_settings" in recorded_keys
    assert "school_analytics" in recorded_keys
    assert "usage_insights_view" in recorded_keys
    assert "teacher_exam_authoring" in recorded_keys

    # Zero PII in DB rows
    for r in rows:
        raw_actors = str(r["unique_actors_json"] or "")
        assert "principal_ada" not in raw_actors
        assert "teacher_bello" not in raw_actors
        actors = json.loads(raw_actors)
        for h in actors:
            assert len(h) == 8
            assert all(ch in "0123456789abcdef" for ch in h)

    report = build_usage_insights_report(conn, window_days=30)
    conn.close()

    assert report["total_features"] == len(FEATURE_CATALOG)
    assert report["total_features"] >= 28
    assert report["active_features_count"] >= 5
    assert report["unused_features_count"] == report["total_features"] - report["active_features_count"]
    assert 0 < report["adoption_pct"] < 100
    assert len(report["top_features"]) >= 5
    assert len(report["unused_features"]) == report["unused_features_count"]
    assert len(report["peak_hours"]) == 24
    assert isinstance(report["recommendations"], list) and len(report["recommendations"]) >= 1
    for rec in report["recommendations"]:
        assert "\u2014" not in rec and "\u2013" not in rec

    # JSON endpoint returns identical structure
    res_json = client.get("/admin/usage-insights?format=json")
    assert res_json.status_code == 200
    payload = res_json.get_json()
    assert payload["ok"] is True
    assert payload["report"]["active_features_count"] >= 5


def test_multi_pc_source_instance_id_merge_sums_without_double_counting(tmp_path, monkeypatch):
    from cognitara.services.usage_telemetry import (
        build_usage_insights_report,
        merge_usage_daily_rows,
        record_feature_usage,
    )

    _app, db_path, _admin_id, _teacher_id, _student_id = _setup_isolated_app(tmp_path, monkeypatch)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    # PC Lab A records 3 hits locally
    for i in range(3):
        record_feature_usage(
            conn,
            feature_key="student_exam_taking",
            role="student",
            device_class="desktop",
            actor_key=f"student:10{i}",
            duration_ms=120,
            is_error=(i == 2),
            surface="offline",
            source_instance_id="pc_lab_a",
            day_bucket=today,
            hour_bucket="09",
        )

    # PC Lab B syncs 7 hits (and re-syncs the exact same batch a second time!)
    batch_b = [
        {
            "day_bucket": today,
            "feature_key": "student_exam_taking",
            "role": "student",
            "surface": "offline",
            "source_instance_id": "pc_lab_b",
            "device_class": "mobile",
            "hit_count": 7,
            "error_count": 2,
            "total_duration_ms": 1400,
            "unique_actors_json": ["a1b2c3d4", "e5f60718"],
            "hourly_hits_json": {"10": 7},
        },
        {
            "day_bucket": today,
            "feature_key": "student_exam_taking",
            "role": "student",
            "surface": "online",
            "source_instance_id": "portal",
            "device_class": "mobile",
            "hit_count": 5,
            "error_count": 0,
            "total_duration_ms": 500,
            "unique_actors_json": ["99aabbcc"],
            "hourly_hits_json": {"14": 5},
        },
    ]
    merge_usage_daily_rows(conn, batch_b)
    merge_usage_daily_rows(conn, batch_b)  # Idempotent re-sync must NOT double-count!
    conn.commit()

    report = build_usage_insights_report(conn, window_days=30)
    conn.close()

    top_map = {f["feature_key"]: f for f in report["top_features"]}
    assert top_map["student_exam_taking"]["hit_count"] == 15  # 3 + 7 + 5
    assert top_map["student_exam_taking"]["error_count"] == 3  # 1 + 2 + 0
    assert report["surface_breakdown"]["offline"] == 10
    assert report["surface_breakdown"]["online"] == 5
    assert report["device_mix"]["mobile"] == 12
    assert report["device_mix"]["desktop"] == 3
    # 3 / 15 = 20% error rate -> must trigger a reliability alert
    assert any(a["feature_key"] == "student_exam_taking" for a in report["reliability_alerts"])


def test_review_focus_1_portal_merge_online_v221_tombstones_lww_pending_and_telemetry(tmp_path, monkeypatch):
    app, db_path, _admin_id, teacher_id, _student_id = _setup_isolated_app(tmp_path, monkeypatch)

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    # Seed subject "Maths", linked exam, CE permission, exam collaborator, and old school_settings timestamp
    conn.execute(
        """
        INSERT INTO subjects (sync_uid, name, code, department, active, display_order, updated_at)
        VALUES ('subj-maths', 'Maths', 'MTH', 'STEM', 1, 10, '2026-12-01 10:00:00')
        """
    )
    subj_id = conn.execute("SELECT id FROM subjects WHERE sync_uid = 'subj-maths'").fetchone()["id"]
    conn.execute(
        """
        INSERT INTO exams (name, class, duration, active, teacher_id, subject_tag, subject_id)
        VALUES ('JSS1 Algebra Test', 'JSS 1', 30, 1, ?, 'Maths', ?)
        """,
        (teacher_id, subj_id),
    )
    exam_id = conn.execute("SELECT id FROM exams WHERE name = 'JSS1 Algebra Test'").fetchone()["id"]
    conn.execute(
        """
        INSERT INTO ce_teacher_permissions (sync_uid, teacher_id, permission_level, ce_exam_id, granted_by, updated_at)
        VALUES ('ce-perm-1', ?, 'exam_manager', NULL, 'Admin', '2026-12-01 10:00:00')
        """,
        (teacher_id,),
    )
    conn.execute(
        """
        INSERT INTO exam_collaborators (sync_uid, exam_id, teacher_id, access_role, granted_by, updated_at)
        VALUES ('collab-1', ?, ?, 'co_teacher', 'Admin', '2026-12-01 10:00:00')
        """,
        (exam_id, teacher_id),
    )
    conn.execute(
        """
        UPDATE school_settings
        SET teacher_student_registration_mode = 'disabled', updated_at = '2026-12-01 10:00:00'
        WHERE id = 1
        """
    )
    conn.commit()
    conn.close()

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    client = app.test_client()
    headers = {"X-CogniTara-Desktop-Token": "test-desktop-secret-token"}

    delta_payload = {
        "delta": {
            "subjects": [
                {
                    "sync_uid": "subj-maths",
                    "name": "Mathematics",
                    "code": "MTH",
                    "department": "STEM",
                    "active": True,
                    "display_order": 10,
                    "deleted_at": None,
                    "updated_at": "2026-12-05T12:00:00Z",
                },
                {
                    "sync_uid": "subj-fm",
                    "name": "Further Mathematics",
                    "code": "FMTH",
                    "department": "STEM",
                    "active": True,
                    "display_order": 20,
                    "deleted_at": None,
                    "updated_at": "2026-12-05T12:00:00Z",
                },
            ],
            "ce_teacher_permissions": [
                {
                    "sync_uid": "ce-perm-1",
                    "teacher_local_id": teacher_id,
                    "permission_level": "exam_manager",
                    "ce_exam_local_id": None,
                    "granted_by": "Admin",
                    "deleted_at": "2026-12-05T12:00:00Z",
                    "updated_at": "2026-12-05T12:00:00Z",
                }
            ],
            "exam_collaborators": [
                {
                    "sync_uid": "collab-1",
                    "exam_local_id": exam_id,
                    "teacher_local_id": teacher_id,
                    "access_role": "co_teacher",
                    "granted_by": "Admin",
                    "deleted_at": "2026-12-05T12:00:00Z",
                    "updated_at": "2026-12-05T12:00:00Z",
                }
            ],
            "school_settings": {
                "teacher_student_registration_mode": "pending_approval",
                "updated_at": "2026-12-05T12:00:00Z",
            },
            "students": [
                {
                    "local_id": 9001,
                    "username": "online_pending_zara",
                    "password_hash": generate_password_hash("Pass123!"),
                    "full_name": "Zara Musa",
                    "email": "zara@school.test",
                    "student_class": "JSS 1",
                    "specialisation": "General",
                    "status": "pending",
                    "registered_by_role": "teacher",
                    "registered_by_teacher_id": teacher_id,
                    "registered_by_name": "Mr. Bello",
                }
            ],
            "exams": [
                {
                    "local_id": exam_id,
                    "name": "JSS1 Algebra Test",
                    "exam_class": "JSS 1",
                    "duration": 30,
                    "active": True,
                    "teacher_local_id": teacher_id,
                    "subject_tag": "Mathematics",
                    "difficulty_balance_mode": "custom_mix",
                    "difficulty_mix_easy": 40,
                    "difficulty_mix_medium": 40,
                    "difficulty_mix_hard": 20,
                }
            ],
            "questions": [
                {
                    "local_id": 8801,
                    "exam_local_id": exam_id,
                    "question": "Solve 3x - 7 = 14",
                    "option1": "5",
                    "option2": "7",
                    "option3": "9",
                    "option4": "11",
                    "answer": "7",
                    "difficulty": "hard",
                }
            ],
            "usage_feature_daily": [
                {
                    "day_bucket": today,
                    "feature_key": "student_exam_taking",
                    "role": "student",
                    "surface": "online",
                    "source_instance_id": "portal",
                    "device_class": "mobile",
                    "hit_count": 25,
                    "error_count": 0,
                    "total_duration_ms": 2500,
                    "unique_actors_json": ["11223344", "55667788"],
                    "hourly_hits_json": {"15": 25},
                }
            ],
        }
    }

    res = client.post("/api/internal/portal/merge-online", json=delta_payload, headers=headers)
    assert res.status_code == 200
    body = res.get_json()
    assert body["ok"] is True

    # Send a stale older delta trying to resurrect the revoked CE grant and overwrite settings
    stale_payload = {
        "delta": {
            "ce_teacher_permissions": [
                {
                    "sync_uid": "ce-perm-1",
                    "teacher_local_id": teacher_id,
                    "permission_level": "full_access",
                    "ce_exam_local_id": None,
                    "deleted_at": None,
                    "updated_at": "2026-12-02T00:00:00Z",
                }
            ],
            "school_settings": {
                "teacher_student_registration_mode": "direct_approve",
                "updated_at": "2026-12-02T00:00:00Z",
            },
        }
    }
    res2 = client.post("/api/internal/portal/merge-online", json=stale_payload, headers=headers)
    assert res2.status_code == 200

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row

    # 1. Subject renamed + linked exam updated + new subject added
    sub_maths = conn.execute("SELECT name FROM subjects WHERE sync_uid = 'subj-maths'").fetchone()
    assert sub_maths["name"] == "Mathematics"
    sub_fm = conn.execute("SELECT name FROM subjects WHERE sync_uid = 'subj-fm'").fetchone()
    assert sub_fm["name"] == "Further Mathematics"
    ex_row = conn.execute("SELECT * FROM exams WHERE id = ?", (exam_id,)).fetchone()
    assert ex_row["subject_tag"] == "Mathematics"
    assert ex_row["difficulty_balance_mode"] == "custom_mix"
    assert ex_row["difficulty_mix_easy"] == 40
    assert ex_row["difficulty_mix_hard"] == 20

    # 2. Question difficulty preserved
    q_row = conn.execute("SELECT difficulty FROM questions WHERE exam_id = ? AND question = ?", (exam_id, "Solve 3x - 7 = 14")).fetchone()
    assert q_row is not None and q_row["difficulty"] == "hard"

    # 3. Revocation tombstones stay revoked even after stale non-deleted sync
    ce_perm = conn.execute("SELECT deleted_at, permission_level FROM ce_teacher_permissions WHERE sync_uid = 'ce-perm-1'").fetchone()
    assert ce_perm["deleted_at"] is not None
    collab = conn.execute("SELECT deleted_at FROM exam_collaborators WHERE sync_uid = 'collab-1'").fetchone()
    assert collab["deleted_at"] is not None

    # 4. LWW school_settings won and stayed 'pending_approval'
    ss = conn.execute("SELECT teacher_student_registration_mode FROM school_settings WHERE id = 1").fetchone()
    assert ss["teacher_student_registration_mode"] == "pending_approval"

    # 5. Online pending student bridged into pending_registrations (NOT approved in students)
    pend = conn.execute("SELECT * FROM pending_registrations WHERE LOWER(username) = 'online_pending_zara'").fetchone()
    assert pend is not None
    assert pend["registered_by_role"] == "teacher"
    assert pend["registered_by_name"] == "Mr. Bello"
    assert conn.execute("SELECT id FROM students WHERE LOWER(username) = 'online_pending_zara'").fetchone() is None

    # 6. Online surface usage telemetry merged cleanly
    u_row = conn.execute(
        "SELECT hit_count FROM usage_feature_daily WHERE feature_key = 'student_exam_taking' AND surface = 'online' AND source_instance_id = 'portal'"
    ).fetchone()
    assert u_row is not None and int(u_row["hit_count"]) == 25
    conn.close()


def test_hardening_online_subjects_before_exams_and_ownership_transfer_sync(tmp_path, monkeypatch):
    app, db_path, _admin_id, teacher_id, _student_id = _setup_isolated_app(tmp_path, monkeypatch)

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    # Add a second teacher to receive an online exam ownership transfer
    conn.execute(
        "INSERT INTO teachers (username, password, class, full_name) VALUES (?, ?, ?, ?)",
        ("teacher_amara", generate_password_hash("TeacherPass123!"), "JSS 1", "Ms. Amara"),
    )
    conn.commit()
    teacher2_id = int(conn.execute("SELECT id FROM teachers WHERE username = 'teacher_amara'").fetchone()["id"])
    # Existing desktop exam owned by teacher_id=1
    conn.execute(
        "INSERT INTO exams (name, class, duration, active, teacher_id, subject_tag) VALUES ('JSS1 Transfer Exam', 'JSS 1', 40, 1, ?, 'General')",
        (teacher_id,),
    )
    conn.commit()
    existing_exam_id = int(conn.execute("SELECT id FROM exams WHERE name = 'JSS1 Transfer Exam'").fetchone()["id"])
    conn.close()

    client = app.test_client()
    headers = {"X-CogniTara-Desktop-Token": "test-desktop-secret-token"}

    # Delta brings a brand-new Online subject (local_id=500001) + a brand-new Online exam linked to it + ownership transfer of existing_exam_id to teacher2_id!
    delta_payload = {
        "delta": {
            "subjects": [
                {
                    "local_id": 500001,
                    "sync_uid": "subj:robotics",
                    "name": "Robotics & AI",
                    "code": "ROB",
                    "department": "STEM",
                    "active": True,
                    "display_order": 50,
                    "deleted_at": None,
                    "updated_at": "2026-12-06T12:00:00Z",
                }
            ],
            "exams": [
                {
                    "local_id": 100555,
                    "name": "JSS1 Robotics Quiz",
                    "exam_class": "JSS 1",
                    "duration": 30,
                    "active": True,
                    "teacher_local_id": teacher2_id,
                    "subject_local_id": 500001,
                    "subject_tag": "Robotics & AI",
                },
                {
                    "local_id": existing_exam_id,
                    "name": "JSS1 Transfer Exam",
                    "exam_class": "JSS 1",
                    "duration": 40,
                    "active": True,
                    "teacher_local_id": teacher2_id,
                    "subject_local_id": 500001,
                    "subject_tag": "Robotics & AI",
                },
            ],
        }
    }

    res = client.post("/api/internal/portal/merge-online", json=delta_payload, headers=headers)
    assert res.status_code == 200
    body = res.get_json()
    assert body["ok"] is True

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    rob_sub = conn.execute("SELECT id, name FROM subjects WHERE sync_uid = 'subj:robotics'").fetchone()
    assert rob_sub is not None and rob_sub["name"] == "Robotics & AI"
    rob_sid = int(rob_sub["id"])

    # New online exam resolved subject_id to the newly created Desktop subject row (NOT stale 500001!)
    new_ex = conn.execute("SELECT teacher_id, subject_id, subject_tag FROM exams WHERE name = 'JSS1 Robotics Quiz'").fetchone()
    assert new_ex is not None
    assert int(new_ex["teacher_id"]) == teacher2_id
    assert int(new_ex["subject_id"]) == rob_sid
    assert new_ex["subject_tag"] == "Robotics & AI"

    # Existing exam picked up BOTH the ownership transfer (teacher_id -> teacher2_id) AND new subject_id!
    upd_ex = conn.execute("SELECT teacher_id, subject_id, subject_tag FROM exams WHERE id = ?", (existing_exam_id,)).fetchone()
    assert int(upd_ex["teacher_id"]) == teacher2_id
    assert int(upd_ex["subject_id"]) == rob_sid
    assert upd_ex["subject_tag"] == "Robotics & AI"
    conn.close()

