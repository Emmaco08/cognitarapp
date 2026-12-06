import os
import sqlite3
from pathlib import Path

from cognitara.database.bootstrap import ensure_core_database_initialized
from cognitara.database.initialization import backfill_school_subjects

ROOT = Path(__file__).resolve().parent.parent


def _cols(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}


def _tables(conn: sqlite3.Connection) -> set[str]:
    return {
        row[0]
        for row in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        ).fetchall()
    }


def test_v221_fresh_sqlite_schema_tables_and_columns(tmp_path):
    db_path = str(tmp_path / "fresh_v221.db")
    ensure_core_database_initialized(db_path, seed_sample_users=False)

    conn = sqlite3.connect(db_path)
    try:
        tables = _tables(conn)
        for required in (
            "ce_teacher_permissions",
            "exam_collaborators",
            "subjects",
            "usage_feature_daily",
        ):
            assert required in tables, f"Missing table: {required}"

        ce_perm_cols = _cols(conn, "ce_teacher_permissions")
        assert {"id", "sync_uid", "teacher_id", "permission_level", "ce_exam_id", "granted_by", "deleted_at", "created_at", "updated_at"}.issubset(ce_perm_cols)

        collab_cols = _cols(conn, "exam_collaborators")
        assert {"id", "sync_uid", "exam_id", "teacher_id", "access_role", "granted_by", "deleted_at", "created_at", "updated_at"}.issubset(collab_cols)

        subj_cols = _cols(conn, "subjects")
        assert {"id", "sync_uid", "name", "code", "department", "active", "display_order", "deleted_at", "created_at", "updated_at"}.issubset(subj_cols)

        usage_cols = _cols(conn, "usage_feature_daily")
        assert {
            "day_bucket",
            "feature_key",
            "role",
            "surface",
            "source_instance_id",
            "device_class",
            "hit_count",
            "error_count",
            "total_duration_ms",
            "unique_actors_json",
            "hourly_hits_json",
            "last_used_at",
        }.issubset(usage_cols)

        assert "teacher_student_registration_mode" in _cols(conn, "school_settings")
        mode = conn.execute("SELECT teacher_student_registration_mode FROM school_settings WHERE id=1").fetchone()[0]
        assert mode == "disabled"

        for tbl in ("pending_registrations", "students"):
            cols = _cols(conn, tbl)
            assert {"registered_by_role", "registered_by_teacher_id", "registered_by_name", "updated_at"}.issubset(cols)

        assert "difficulty" in _cols(conn, "questions")
        assert "difficulty" in _cols(conn, "ce_questions")

        for tbl in ("exams", "ce_exams"):
            cols = _cols(conn, tbl)
            assert {"difficulty_balance_mode", "difficulty_mix_easy", "difficulty_mix_medium", "difficulty_mix_hard"}.issubset(cols)
        assert "subject_id" in _cols(conn, "exams")

        # Fresh install seeds "General" subject so dropdowns are never empty
        gen_row = conn.execute("SELECT name, code, department, active FROM subjects WHERE LOWER(name) = 'general' AND deleted_at IS NULL").fetchone()
        assert gen_row is not None
        assert gen_row[0] == "General"
        assert gen_row[3] == 1
    finally:
        conn.close()


def test_v221_legacy_upgrade_auto_backfills_subjects_idempotently(tmp_path):
    db_path = str(tmp_path / "legacy_v221.db")
    conn = sqlite3.connect(db_path)
    conn.execute(
        """
        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            class TEXT,
            duration INTEGER DEFAULT 30,
            active INTEGER DEFAULT 0,
            subject_tag TEXT DEFAULT 'General'
        )
        """
    )
    conn.execute("INSERT INTO exams (name, class, subject_tag) VALUES ('Midterm Phys', 'SS 1', 'Physics')")
    conn.execute("INSERT INTO exams (name, class, subject_tag) VALUES ('Term FMath', 'SS 2', 'Further Maths')")
    conn.execute("INSERT INTO exams (name, class, subject_tag) VALUES ('Second Phys', 'SS 2', 'physics')")
    conn.commit()
    conn.close()

    ensure_core_database_initialized(db_path, seed_sample_users=False)
    # Run twice to verify full idempotency
    ensure_core_database_initialized(db_path, seed_sample_users=False)

    conn = sqlite3.connect(db_path)
    try:
        subjs = conn.execute("SELECT id, name FROM subjects WHERE deleted_at IS NULL ORDER BY LOWER(name)").fetchall()
        names = [r[1].lower() for r in subjs]
        assert "physics" in names
        assert "further maths" in names
        assert names.count("physics") == 1

        exams = conn.execute("SELECT id, subject_tag, subject_id FROM exams ORDER BY id").fetchall()
        assert all(row[2] is not None for row in exams)
        # Both 'Physics' and 'physics' resolve to the same subject_id
        assert exams[0][2] == exams[2][2]
        assert exams[0][2] != exams[1][2]

        # Re-running backfill directly is also safe and idempotent
        backfill_school_subjects(conn)
        conn.commit()
        subjs_after = conn.execute("SELECT COUNT(*) FROM subjects WHERE deleted_at IS NULL").fetchone()[0]
        assert subjs_after == len(subjs)
    finally:
        conn.close()


def test_v221_postgres_schema_declarations_exist():
    portal_schema_ts = (ROOT / "web" / "lib" / "portal-schema.ts").read_text(encoding="utf-8")
    schema_sql = (ROOT / "web" / "db" / "schema.sql").read_text(encoding="utf-8")

    for src_name, txt in (("portal-schema.ts", portal_schema_ts), ("schema.sql", schema_sql)):
        for required in (
            "portal_ce_teacher_permissions",
            "portal_exam_collaborators",
            "portal_subjects",
            "portal_usage_feature_daily",
            "teacher_student_registration_mode",
            "difficulty_balance_mode",
            "source_instance_id",
            "registered_by_teacher_id",
            "deleted_at",
        ):
            assert required in txt, f"{required} missing from {src_name}"
