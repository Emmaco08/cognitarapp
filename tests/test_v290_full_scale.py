"""
CogniTara v2.9.0 - Full-Scale Automated Verification Suite:
1. CSV-first AI Exam Import (sample CSV download, multi-section CSV upload, markdown-fenced AI CSV paste).
2. Immediate Section & Question Delete JSON APIs (Teacher regular & Common Entrance) + redesigned Settings / Live Support checks.
3. Custom Precision Duration Ed25519 Licences (exact seconds, minutes, hours, days, years) in LicenseGuard.
4. Permanent Single-Use Trial Lock surviving vault repair/reset (anti-reinstall trial abuse).
"""

from __future__ import annotations

import io
import json
import os
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from cognitara import create_app
from cognitara.database import get_db_connection
from cognitara.database.connection import SafeRow
from cognitara.database.initialization import init_license_tables, init_phase4_6_schema
from cognitara.security.hwid import compute_fingerprint_from_components
from cognitara.security.license_guard import (
    LicenseGuard,
    export_ed25519_public_key_b64,
    sign_canonical_ed25519,
)
from cognitara.security.vault_store import RegistryAnchor, TripleAnchorVaultStore


def _make_disposable_db(db_path: str) -> None:
    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("CREATE TABLE IF NOT EXISTS exams (id INTEGER PRIMARY KEY, name TEXT, active INTEGER DEFAULT 1, deactivated INTEGER DEFAULT 0)")
    conn.execute("CREATE TABLE IF NOT EXISTS ce_exams (id INTEGER PRIMARY KEY, name TEXT, active INTEGER DEFAULT 1)")
    conn.execute("CREATE TABLE IF NOT EXISTS scores (id INTEGER PRIMARY KEY, student_id INTEGER, exam_id INTEGER, submitted INTEGER DEFAULT 0, status TEXT DEFAULT 'completed', remaining_time INTEGER DEFAULT 0)")
    conn.execute("CREATE TABLE IF NOT EXISTS ce_attempts (id INTEGER PRIMARY KEY, student_id INTEGER, exam_id INTEGER, status TEXT DEFAULT 'completed', remaining_time INTEGER DEFAULT 0)")
    conn.execute("CREATE TABLE IF NOT EXISTS exam_attempts (id INTEGER PRIMARY KEY, status TEXT DEFAULT 'completed')")
    init_phase4_6_schema(conn)
    init_license_tables(conn)
    conn.commit()
    conn.close()


class TestV290FullScale(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = create_app()
        cls.app.config["TESTING"] = True
        cls.app.config["WTF_CSRF_ENABLED"] = False

    def _get_teacher_context(self):
        conn = get_db_connection()
        try:
            teacher = conn.execute("SELECT id, username, class FROM teachers LIMIT 1").fetchone()
            self.assertIsNotNone(teacher, "Seeded database must contain at least one teacher")
            ca = conn.execute(
                "SELECT class_name, specialisation FROM teacher_class_assignments WHERE teacher_id = ? LIMIT 1",
                (teacher["id"],),
            ).fetchone()
            target_class = ca["class_name"] if ca else (teacher["class"] or "SS1")
            target_spec = ca["specialisation"] if ca else "General"
            return teacher["id"], teacher["username"], target_class, target_spec
        finally:
            conn.close()

    def _login_teacher(self):
        teacher_id, teacher_username, target_class, target_spec = self._get_teacher_context()
        client = self.app.test_client()
        with client.session_transaction() as sess:
            sess["teacher_id"] = teacher_id
            sess["teacher_username"] = teacher_username
            sess["role"] = "teacher"
            sess["class"] = target_class
        return client, teacher_id, target_class, target_spec

    def _cleanup_exam(self, exam_id: int) -> None:
        conn = get_db_connection()
        try:
            conn.execute("DELETE FROM questions WHERE exam_id = ?", (exam_id,))
            conn.execute("DELETE FROM exam_sections WHERE exam_id = ?", (exam_id,))
            conn.execute("DELETE FROM exams WHERE id = ?", (exam_id,))
            conn.commit()
        finally:
            conn.close()

    def test_01_csv_sample_download_and_file_upload_import(self):
        client, _tid, target_class, target_spec = self._login_teacher()

        # 1. Sample CSV download
        r_sample = client.get("/teacher/import_exam/sample.csv")
        self.assertEqual(r_sample.status_code, 200)
        self.assertIn("text/csv", r_sample.content_type)
        sample_text = r_sample.data.decode("utf-8")
        self.assertIn("section,question,option_a,option_b,option_c,option_d,correct_answer", sample_text)

        # 2. Upload multi-section CSV file
        csv_body = (
            "section,question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory\n"
            "Section A - Algebra,Solve for x: 2x + 4 = 12,2,4,6,8,B,Subtract 4 then divide by 2,yes\n"
            "Section A - Algebra,What is 7 * 8?,48,54,56,64,56,Multiplication table,no\n"
            "Section B - Geometry,Sum of angles in a triangle?,90,180,270,360,B,Euclidean geometry,yes\n"
        )
        exam_id = None
        try:
            r_post = client.post(
                "/teacher/import_exam",
                data={
                    "name": "V290 CSV File Import Verification",
                    "class": target_class,
                    "subject": "Mathematics",
                    "specialisation": target_spec,
                    "duration": "45",
                    "maxWarnings": "4",
                    "calculator": "scientific",
                    "csv_file": (io.BytesIO(csv_body.encode("utf-8")), "v290_math_test.csv"),
                },
                content_type="multipart/form-data",
            )
            self.assertEqual(r_post.status_code, 200, r_post.data.decode("utf-8", errors="replace"))
            payload = r_post.get_json()
            self.assertTrue(payload.get("success"), payload)
            exam_id = int(payload["exam_id"])

            conn = get_db_connection()
            try:
                sections = conn.execute(
                    "SELECT id, section_name FROM exam_sections WHERE exam_id = ? ORDER BY id",
                    (exam_id,),
                ).fetchall()
                self.assertEqual(len(sections), 2)
                self.assertEqual(sections[0]["section_name"], "Section A - Algebra")
                self.assertEqual(sections[1]["section_name"], "Section B - Geometry")

                qs = conn.execute(
                    "SELECT question, option1, option2, option3, option4, answer, explanation, mandatory FROM questions WHERE exam_id = ? ORDER BY id",
                    (exam_id,),
                ).fetchall()
                self.assertEqual(len(qs), 3)
                self.assertEqual(qs[0]["answer"], "4")
                self.assertEqual(qs[0]["mandatory"], 1)
                self.assertEqual(qs[1]["answer"], "56")
                self.assertEqual(qs[2]["answer"], "180")
            finally:
                conn.close()
        finally:
            if exam_id:
                self._cleanup_exam(exam_id)

    def test_02_ai_markdown_fenced_csv_paste_import(self):
        client, _tid, target_class, target_spec = self._login_teacher()
        ai_pasted = (
            "```csv\n"
            "section,question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory\n"
            "Section 1,What is the chemical symbol for Water?,O2,H2O,CO2,NaCl,B,Two hydrogen atoms bonded to oxygen,yes\n"
            "Section 1,Which planet is closest to the Sun?,Venus,Mercury,Mars,Earth,Mercury,Innermost planet,no\n"
            "```\n"
        )
        exam_id = None
        try:
            r_post = client.post(
                "/teacher/import_exam",
                data={
                    "name": "V290 AI Pasted CSV Exam",
                    "class": target_class,
                    "subject": "Chemistry",
                    "specialisation": target_spec,
                    "duration": "30",
                    "csv_text": ai_pasted,
                },
            )
            self.assertEqual(r_post.status_code, 200, r_post.data.decode("utf-8", errors="replace"))
            payload = r_post.get_json()
            self.assertTrue(payload.get("success"), payload)
            exam_id = int(payload["exam_id"])

            conn = get_db_connection()
            try:
                qs = conn.execute("SELECT question, answer FROM questions WHERE exam_id = ? ORDER BY id", (exam_id,)).fetchall()
                self.assertEqual(len(qs), 2)
                self.assertEqual(qs[0]["answer"], "H2O")
                self.assertEqual(qs[1]["answer"], "Mercury")
            finally:
                conn.close()
        finally:
            if exam_id:
                self._cleanup_exam(exam_id)

    def test_03_settings_no_smart_override_and_immediate_delete_apis(self):
        client, _tid, target_class, target_spec = self._login_teacher()
        csv_body = (
            "section,question,option_a,option_b,option_c,option_d,correct_answer\n"
            "Part One,Q1 text,A1,B1,C1,D1,A\n"
            "Part One,Q2 text,A2,B2,C2,D2,B\n"
            "Part Two,Q3 text,A3,B3,C3,D3,C\n"
        )
        exam_id = None
        try:
            r_imp = client.post(
                "/teacher/import_exam",
                data={
                    "name": "V290 Delete Verification Exam",
                    "class": target_class,
                    "subject": "Physics",
                    "specialisation": target_spec,
                    "duration": "25",
                    "csv_text": csv_body,
                },
            )
            self.assertEqual(r_imp.status_code, 200)
            exam_id = int(r_imp.get_json()["exam_id"])

            # Verify Exam Settings HTML has NO Smart Override System card
            r_settings = client.get(f"/teacher/exam/{exam_id}/settings")
            self.assertEqual(r_settings.status_code, 200)
            html = r_settings.data.decode("utf-8", errors="replace")
            self.assertNotIn("Smart Override System Active", html)
            self.assertNotIn("Smart Override", html)

            # Verify redesigned Teacher Live Technical Support renders cleanly
            r_sup = client.get("/teacher/technical_support")
            self.assertEqual(r_sup.status_code, 200)

            conn = get_db_connection()
            try:
                sections = conn.execute("SELECT id FROM exam_sections WHERE exam_id = ? ORDER BY id", (exam_id,)).fetchall()
                qs = conn.execute("SELECT id FROM questions WHERE exam_id = ? ORDER BY id", (exam_id,)).fetchall()
                self.assertEqual(len(sections), 2)
                self.assertEqual(len(qs), 3)
                q1_id = qs[0]["id"]
                sec2_id = sections[1]["id"]
            finally:
                conn.close()

            # Immediate JSON question delete
            r_del_q = client.post(
                f"/teacher/exam_question/{q1_id}/delete",
                headers={"X-Requested-With": "XMLHttpRequest", "Accept": "application/json"},
            )
            self.assertEqual(r_del_q.status_code, 200)
            self.assertTrue(r_del_q.get_json().get("success"))

            # Immediate JSON section delete
            r_del_sec = client.post(
                f"/teacher/exam_section/{sec2_id}/delete",
                headers={"X-Requested-With": "XMLHttpRequest", "Accept": "application/json"},
            )
            self.assertEqual(r_del_sec.status_code, 200)
            self.assertTrue(r_del_sec.get_json().get("success"))

            conn = get_db_connection()
            try:
                rem_sec = conn.execute("SELECT COUNT(*) FROM exam_sections WHERE exam_id = ?", (exam_id,)).fetchone()[0]
                rem_qs = conn.execute("SELECT COUNT(*) FROM questions WHERE exam_id = ?", (exam_id,)).fetchone()[0]
                self.assertEqual(rem_sec, 1)
                self.assertEqual(rem_qs, 1)
            finally:
                conn.close()
        finally:
            if exam_id:
                self._cleanup_exam(exam_id)

    def test_04_custom_precision_duration_licences_and_exact_expiry(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = os.path.join(tmpdir, "precision_test.db")
            _make_disposable_db(db_path)

            def db_factory():
                conn = sqlite3.connect(db_path)
                conn.row_factory = SafeRow
                return conn

            priv = Ed25519PrivateKey.generate()
            pub_b64 = export_ed25519_public_key_b64(priv.public_key())
            fake_hw = compute_fingerprint_from_components({
                "smbios_uuid": "PRECISION-UUID-01",
                "cpu_id": "CPU-001",
                "disk_serial": "DISK-001",
                "machine_guid": "PRECISION-MACHINE-01",
            })

            base_now = float(int(datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc).timestamp()))
            clock = {"utc": base_now, "mono": 1000.0}
            reg = RegistryAnchor(fallback_file=os.path.join(tmpdir, "reg.json"), force_file_backend=True)
            vault = TripleAnchorVaultStore(
                db_conn_factory=db_factory,
                vault_path=os.path.join(tmpdir, "vault", "license_vault.bin"),
                registry_anchor=reg,
            )
            guard = LicenseGuard(
                vault_store=vault,
                db_conn_factory=db_factory,
                public_key_b64=pub_b64,
                hwid_provider=lambda: fake_hw,
                clock_utc=lambda: clock["utc"],
                clock_monotonic=lambda: clock["mono"],
            )

            # Test exact 90-second, 15-minute, and 2-hour Ed25519 signed licences
            for label, secs in [("90s", 90), ("15m", 900), ("2h", 7200)]:
                now_ts = int(clock["utc"])
                exp_ts = now_ts + secs
                payload = {
                    "license_id": f"lic_prec_{label}_{now_ts}",
                    "license_key": f"CGNT-PREC-{label.upper().ljust(4, '0')}-2026-0001",
                    "school_id": "sch_prec_01",
                    "school_name": "Precision Test School",
                    "plan_tier": "custom",
                    "hwid_hash": fake_hw["hwid_hash"],
                    "hw_component_hashes": fake_hw["component_hashes"],
                    "issued_at": datetime.fromtimestamp(now_ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "expires_at": datetime.fromtimestamp(exp_ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "paid_duration_seconds": secs,
                    "bonus_days_applied": 0,
                    "lease_seconds": max(secs, 3600),
                }
                lease = {
                    "schema_version": 2,
                    "key_id": "ct-ed25519-test-01",
                    "payload": payload,
                    "ed25519_sig": sign_canonical_ed25519(payload, priv),
                }
                res = guard.activate_lease(lease)
                self.assertTrue(res.get("ok"), f"{label} should activate: {res}")
                st = res["status"]
                self.assertEqual(st["lock_state"], "ACTIVE", f"{label} should be ACTIVE: {st}")
                self.assertEqual(st["total_seconds"], secs)
                self.assertGreaterEqual(st["remaining_seconds"], secs - 2)
                self.assertLessEqual(st["remaining_seconds"], secs)

                # Advance halfway: still ACTIVE with exact remaining seconds
                half = secs // 2
                clock["utc"] += half
                clock["mono"] += half
                mid = guard.evaluate()
                self.assertEqual(mid["lock_state"], "ACTIVE")
                self.assertEqual(mid["remaining_seconds"], secs - half)

                # Advance past expiry: must immediately expire (not clamped to 1 day!)
                step_past = (secs - half) + 5
                clock["utc"] += step_past
                clock["mono"] += step_past
                expired = guard.evaluate()
                self.assertEqual(expired["lock_state"], "EXPIRED_LOCK")
                self.assertFalse(expired["is_licensed"])
                self.assertEqual(expired["remaining_seconds"], 0)

                # Step forward cleanly for next test case
                clock["utc"] += 60
                clock["mono"] += 60

    def test_05_single_use_local_trial_lock_survives_vault_reset(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = os.path.join(tmpdir, "trial_lock.db")
            _make_disposable_db(db_path)

            def db_factory():
                conn = sqlite3.connect(db_path)
                conn.row_factory = SafeRow
                return conn

            fake_hw = compute_fingerprint_from_components({
                "smbios_uuid": "TRIAL-UUID-99",
                "cpu_id": "CPU-99",
                "disk_serial": "DISK-99",
                "machine_guid": "TRIAL-LOCK-MACHINE-99",
            })
            now_ts = float(int(datetime(2026, 11, 28, 15, 0, 0, tzinfo=timezone.utc).timestamp()))
            reg = RegistryAnchor(fallback_file=os.path.join(tmpdir, "t_reg.json"), force_file_backend=True)
            vault = TripleAnchorVaultStore(
                db_conn_factory=db_factory,
                vault_path=os.path.join(tmpdir, "vault", "license_vault.bin"),
                registry_anchor=reg,
            )
            guard = LicenseGuard(
                vault_store=vault,
                db_conn_factory=db_factory,
                hwid_provider=lambda: fake_hw,
                clock_utc=lambda: now_ts,
                clock_monotonic=lambda: 1000.0,
            )

            self.assertFalse(guard.has_used_trial_locally())
            first = guard.activate_trial("First Trial School", duration_days=7)
            self.assertTrue(first.get("ok"), first)
            first_st = first["status"]
            self.assertEqual(first_st["lock_state"], "ACTIVE")
            self.assertEqual(first_st["plan_tier"], "trial")
            self.assertTrue(guard.has_used_trial_locally())

            # Second trial attempt directly fails
            second = guard.activate_trial("Second Attempt School", duration_days=7)
            self.assertFalse(second.get("ok"), f"Second trial must fail: {second}")

            # Even after full vault wipe / repair (simulating uninstall + reinstall on same machine),
            # the permanent signed trial marker remains intact and blocks another trial!
            guard.repair_or_reset_corrupt_vault()
            self.assertTrue(guard.has_used_trial_locally())
            third = guard.activate_trial("Reinstalled App School", duration_days=7)
            self.assertFalse(third.get("ok"), f"Reinstalled trial must fail: {third}")


if __name__ == "__main__":
    unittest.main()
