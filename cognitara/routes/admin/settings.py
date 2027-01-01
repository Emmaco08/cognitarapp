import os
import sqlite3
import json
import logging
from flask import Blueprint, render_template, request, session, redirect, jsonify, url_for, current_app
from werkzeug.utils import secure_filename

from cognitara.config import Config, get_upload_path
from cognitara.database.connection import get_db_connection
from cognitara.security.csrf_ratelimit import get_csrf_token
from cognitara.security.permissions import require_admin
from cognitara.utils.helpers import log_action, get_utc_now
from cognitara.services.grading_service import GradingSchemeValidator, get_active_grading_rules

logger = logging.getLogger("cognitara.routes.admin.settings")
admin_settings_bp = Blueprint('admin_settings', __name__)


def _recompute_completed_grades(conn, scheme_type="school"):
    """Re-apply the active grading scheme rules to completed attempts so grading changes take immediate effect."""
    rules = get_active_grading_rules(conn, scheme_type=scheme_type)
    if not rules:
        return 0
    updated = 0
    if scheme_type == "school":
        exam_cols = {r[1] for r in conn.execute("PRAGMA table_info(exams)").fetchall()}
        where_clauses = ["s.status = 'completed'", "s.percentage IS NOT NULL"]
        if "exam_body" in exam_cols:
            where_clauses.append("COALESCE(TRIM(e.exam_body), '') = ''")
        if "grading_scheme_id" in exam_cols:
            where_clauses.append("e.grading_scheme_id IS NULL")
        rows = conn.execute(
            f"""
            SELECT s.id, s.percentage
            FROM scores s
            JOIN exams e ON e.id = s.exam_id
            WHERE {' AND '.join(where_clauses)}
            """
        ).fetchall()
        for r in rows:
            g = GradingSchemeValidator.resolve_grade(r["percentage"], rules)
            conn.execute(
                "UPDATE scores SET grade_label = ?, grade_remark = ? WHERE id = ?",
                (g.get("grade_label", "F9"), g.get("remark", "Completed"), r["id"]),
            )
            updated += 1
    else:
        ce_cols = {r[1] for r in conn.execute("PRAGMA table_info(ce_exams)").fetchall()}
        where_clauses = ["a.status != 'in_progress'", "a.percentage IS NOT NULL"]
        if "grading_scheme_id" in ce_cols:
            where_clauses.append("e.grading_scheme_id IS NULL")
        rows = conn.execute(
            f"""
            SELECT a.id, a.percentage
            FROM ce_attempts a
            JOIN ce_exams e ON e.id = a.exam_id
            WHERE {' AND '.join(where_clauses)}
            """
        ).fetchall()
        for r in rows:
            g = GradingSchemeValidator.resolve_grade(r["percentage"], rules)
            conn.execute(
                "UPDATE ce_attempts SET grade_label = ?, grade_remark = ? WHERE id = ?",
                (g.get("grade_label", "P"), g.get("remark", "Completed"), r["id"]),
            )
            updated += 1
    return updated


@admin_settings_bp.route("/admin/settings", methods=["GET"])
def admin_settings_redirect():
    """Compatibility redirect so /admin/settings always lands cleanly on School Settings."""
    if "admin_id" not in session:
        return redirect("/")
    return redirect("/admin/school-settings")


@admin_settings_bp.route("/admin/school-settings", methods=["GET"])
def admin_school_settings():
    """School Settings Management Dashboard"""
    if "admin_id" not in session:
        return redirect("/")

    conn = get_db_connection()
    school_set = conn.execute("SELECT * FROM school_settings WHERE id=1").fetchone()
    if not school_set:
        conn.execute("""
            INSERT OR IGNORE INTO school_settings (id, school_name, academic_session, current_term)
            VALUES (1, 'CogniTara High School', '2026/2027', 'First Term')
        """)
        conn.commit()
        school_set = conn.execute("SELECT * FROM school_settings WHERE id=1").fetchone()

    classes = conn.execute("SELECT * FROM classes ORDER BY active DESC, display_order ASC, name ASC").fetchall()
    schemes = conn.execute("SELECT * FROM grading_schemes ORDER BY is_default DESC, id ASC").fetchall()
    
    # Load rules for each scheme
    schemes_data = []
    for s in schemes:
        rules = conn.execute("""
            SELECT * FROM grading_scheme_rules WHERE scheme_id=? ORDER BY min_percentage ASC
        """, (s["id"],)).fetchall()
        schemes_data.append({
            "id": s["id"],
            "name": s["name"],
            "description": s["description"],
            "scheme_type": s["scheme_type"],
            "is_default": bool(s["is_default"]),
            "rules": [dict(r) for r in rules]
        })

    # Load exams for results release management
    exams = conn.execute("""
        SELECT e.id, e.name, e.class, e.subject_tag, e.results_released, e.result_release_policy,
               COUNT(s.id) as total_completed
        FROM exams e
        LEFT JOIN scores s ON e.id = s.exam_id AND s.status = 'completed'
        GROUP BY e.id
        ORDER BY e.class ASC, e.name ASC
    """).fetchall()

    sessions = conn.execute("SELECT * FROM academic_sessions ORDER BY is_current DESC, id DESC").fetchall()
    from cognitara.services.subject_service import DEPARTMENTS as SUBJECT_DEPARTMENTS, list_subjects
    try:
        subjects_list = list_subjects(conn, include_inactive=True, with_exam_counts=True)
    except Exception:
        subjects_list = []

    conn.close()

    from flask import current_app
    from cognitara.services.document_parser import decrypt_local_api_key, mask_api_key

    school_dict = dict(school_set) if school_set else {}
    raw_enc_key = str(school_dict.pop("ai_api_key_enc", "") or "")
    plain_ai_key = decrypt_local_api_key(raw_enc_key, str(current_app.secret_key or ""))
    school_dict["ai_provider"] = str(school_dict.get("ai_provider") or "")
    school_dict["ai_model_override"] = str(school_dict.get("ai_model_override") or "")
    school_dict["ai_key_configured"] = bool(plain_ai_key)
    school_dict["ai_key_masked"] = mask_api_key(plain_ai_key)

    return render_template(
        "admin_school_settings.html",
        school_settings=school_dict,
        classes=[dict(c) for c in classes],
        schemes=schemes_data,
        exams=[dict(e) for e in exams],
        academic_sessions=[dict(sess) for sess in sessions],
        subjects=subjects_list,
        subject_departments=list(SUBJECT_DEPARTMENTS),
    )


@admin_settings_bp.route("/admin/school-settings/logo", methods=["POST"])
def admin_update_school_logo():
    """Upload or remove the school crest/logo with zero file-size cap."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    if str(request.form.get("remove_logo", "")).lower() in ("1", "true", "yes"):
        conn = get_db_connection()
        try:
            conn.execute(
                "UPDATE school_settings SET school_logo = '', updated_at = CURRENT_TIMESTAMP WHERE id = 1"
            )
            log_action("Admin", session.get("username", "admin"), "Removed school logo", conn=conn)
            conn.commit()
        finally:
            conn.close()
        return jsonify({"ok": True, "success": True, "logo_url": "", "message": "School logo removed."}), 200

    file = request.files.get("school_logo")
    if not file or not file.filename:
        return jsonify({"ok": False, "error": "Please select an image file for the school logo."}), 400

    ext = os.path.splitext(file.filename)[1].lower().lstrip(".")
    if ext not in ("png", "jpg", "jpeg", "webp", "gif"):
        return jsonify({"ok": False, "error": "Unsupported image format. Use PNG, JPG, WebP, or GIF."}), 400
    if ext == "jpeg":
        ext = "jpg"

    from io import BytesIO
    from PIL import Image

    raw_bytes = file.read()
    if not raw_bytes:
        return jsonify({"ok": False, "error": "Uploaded logo image is empty."}), 400
    try:
        with Image.open(BytesIO(raw_bytes)) as img:
            img.verify()
    except Exception:
        return jsonify({"ok": False, "error": "Invalid or corrupted image file."}), 400

    logo_filename = f"school_logo.{ext}"
    save_path = get_upload_path(logo_filename)
    os.makedirs(os.path.dirname(save_path), exist_ok=True)
    with open(save_path, "wb") as fh:
        fh.write(raw_bytes)

    conn = get_db_connection()
    try:
        conn.execute("""
            INSERT OR IGNORE INTO school_settings (id, school_name, academic_session, current_term)
            VALUES (1, 'CogniTara High School', '2026/2027', 'First Term')
        """)
        conn.execute(
            "UPDATE school_settings SET school_logo = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1",
            (logo_filename,),
        )
        log_action("Admin", session.get("username", "admin"), f"Updated school logo ({logo_filename})", conn=conn)
        conn.commit()
    finally:
        conn.close()

    try:
        ver = int(os.path.getmtime(save_path))
    except OSError:
        ver = 1

    return jsonify({
        "ok": True,
        "success": True,
        "school_logo": logo_filename,
        "logo_url": f"/uploads/images/{logo_filename}?v={ver}",
        "message": "School logo updated across all portals.",
    }), 200


@admin_settings_bp.route("/admin/school-settings/update", methods=["POST"])
def admin_update_school_settings():
    """Update primary school settings and academic calendar, propagating policies across the portal."""
    if "admin_id" not in session:
        return {"ok": False, "error": "Unauthorized"}, 401

    data = request.get_json(silent=True)
    if data is None:
        data = request.form

    conn = get_db_connection()
    existing_row = conn.execute("SELECT * FROM school_settings WHERE id = 1").fetchone()
    cur = dict(existing_row) if existing_row else {}

    def _pick_str(key, default):
        if key in data and data.get(key) is not None:
            return str(data.get(key)).strip()
        if cur.get(key) is not None:
            return str(cur.get(key)).strip()
        return default

    school_name = _pick_str("school_name", "CogniTara High School") or "CogniTara High School"
    school_motto = _pick_str("school_motto", "")
    school_address = _pick_str("school_address", "")
    school_phone = _pick_str("school_phone", "")
    school_email = _pick_str("school_email", "")
    academic_session = _pick_str("academic_session", "2026/2027") or "2026/2027"
    current_term = _pick_str("current_term", "First Term") or "First Term"
    default_result_visibility = _pick_str("default_result_visibility", "immediate")
    if default_result_visibility not in ("immediate", "withheld"):
        default_result_visibility = "immediate"
    teacher_student_registration_mode = _pick_str("teacher_student_registration_mode", "disabled").lower()
    if teacher_student_registration_mode not in ("disabled", "pending_approval", "direct_approve"):
        teacher_student_registration_mode = "disabled"
    if "allow_teacher_release" in data:
        allow_teacher_release = 1 if str(data.get("allow_teacher_release")).lower() in ("1", "true", "on") else 0
    else:
        allow_teacher_release = int(cur.get("allow_teacher_release") or 0)
    if "allow_student_review" in data:
        allow_student_review = 1 if str(data.get("allow_student_review")).lower() in ("1", "true", "on") else 0
    else:
        allow_student_review = int(cur["allow_student_review"]) if cur.get("allow_student_review") is not None else 1

    active_scheme_id = data.get("active_grading_scheme_id") if "active_grading_scheme_id" in data else cur.get("active_grading_scheme_id")
    anti_cheating_profile = _pick_str("anti_cheating_profile", "medium").lower()
    if anti_cheating_profile not in ("low", "medium", "high"):
        anti_cheating_profile = "medium"
    try:
        raw_mw = data.get("max_warnings") if "max_warnings" in data else cur.get("max_warnings", 5)
        max_warnings = max(1, min(20, int(raw_mw if raw_mw is not None else 5)))
    except (ValueError, TypeError):
        max_warnings = 5

    try:
        active_scheme_id = int(active_scheme_id) if active_scheme_id else None
    except (ValueError, TypeError):
        active_scheme_id = None

    conn.execute("""
        INSERT OR IGNORE INTO school_settings (id, school_name, academic_session, current_term)
        VALUES (1, ?, ?, ?)
    """, (school_name, academic_session, current_term))
    if active_scheme_id is None:
        cur_row = conn.execute("SELECT active_grading_scheme_id FROM school_settings WHERE id=1").fetchone()
        if cur_row:
            active_scheme_id = cur_row["active_grading_scheme_id"]

    from flask import current_app
    from cognitara.services.document_parser import (
        AI_PROVIDER_DEFAULTS,
        call_byok_provider_directly,
        decrypt_local_api_key,
        encrypt_local_api_key,
        mask_api_key,
    )

    ai_provider = _pick_str("ai_provider", "").lower()
    if ai_provider and ai_provider not in AI_PROVIDER_DEFAULTS:
        ai_provider = ""
    ai_model_override = _pick_str("ai_model_override", "")
    ai_api_key_enc = str(cur.get("ai_api_key_enc") or "")
    if str(data.get("ai_clear_key") or "").lower() in ("1", "true", "yes"):
        ai_api_key_enc = ""
        ai_provider = ""
        ai_model_override = ""
    elif "ai_api_key" in data and str(data.get("ai_api_key") or "").strip():
        ai_api_key_enc = encrypt_local_api_key(str(data.get("ai_api_key") or "").strip(), str(current_app.secret_key or ""))

    try:
        conn.execute("""
            UPDATE school_settings SET
                school_name=?, school_motto=?, school_address=?, school_phone=?, school_email=?,
                academic_session=?, current_term=?, default_result_visibility=?,
                allow_teacher_release=?, allow_student_review=?, active_grading_scheme_id=?,
                anti_cheating_profile=?, max_warnings=?,
                ai_provider=?, ai_api_key_enc=?, ai_model_override=?,
                teacher_student_registration_mode=?,
                updated_at=CURRENT_TIMESTAMP
            WHERE id=1
        """, (
            school_name, school_motto, school_address, school_phone, school_email,
            academic_session, current_term, default_result_visibility,
            allow_teacher_release, allow_student_review, active_scheme_id,
            anti_cheating_profile, max_warnings,
            ai_provider, ai_api_key_enc, ai_model_override,
            teacher_student_registration_mode,
        ))
    except Exception:
        conn.execute("""
            UPDATE school_settings SET
                school_name=?, school_motto=?, school_address=?, school_phone=?, school_email=?,
                academic_session=?, current_term=?, default_result_visibility=?,
                allow_teacher_release=?, allow_student_review=?, active_grading_scheme_id=?,
                anti_cheating_profile=?, max_warnings=?, updated_at=CURRENT_TIMESTAMP
            WHERE id=1
        """, (
            school_name, school_motto, school_address, school_phone, school_email,
            academic_session, current_term, default_result_visibility,
            allow_teacher_release, allow_student_review, active_scheme_id,
            anti_cheating_profile, max_warnings
        ))

    # Propagate default result release mode to inheriting exams so change takes immediate live effect
    try:
        rel_val = 1 if default_result_visibility == "immediate" else 0
        conn.execute(
            "UPDATE exams SET results_released = ? WHERE result_release_policy IS NULL OR result_release_policy = 'inherit'",
            (rel_val,),
        )
    except Exception:
        pass

    # Also keep academic_sessions table in sync
    conn.execute("UPDATE academic_sessions SET is_current=0")
    conn.execute("""
        INSERT INTO academic_sessions (name, is_current) VALUES (?, 1)
        ON CONFLICT(name) DO UPDATE SET is_current=1
    """, (academic_session,))

    log_action("Admin", session.get("username", "admin"), "Updated school settings and academic calendar", conn=conn)
    conn.commit()
    conn.close()

    plain_ai_key = decrypt_local_api_key(ai_api_key_enc, str(current_app.secret_key or ""))
    return {
        "ok": True,
        "success": True,
        "ai_key_configured": bool(plain_ai_key),
        "ai_key_masked": mask_api_key(plain_ai_key),
        "message": "School settings saved and applied across the portal.",
        "branding": {
            "school_name": school_name,
            "school_motto": school_motto,
            "academic_session": academic_session,
            "current_term": current_term,
            "max_warnings": max_warnings,
            "anti_cheating_profile": anti_cheating_profile,
            "default_result_visibility": default_result_visibility,
        },
    }


@admin_settings_bp.route("/admin/school-settings/test-ai", methods=["POST"])
def admin_test_school_ai():
    """Verify the school's optional BYOK free AI API key with a quick 1-question check."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "message": "Unauthorized"}), 401

    from flask import current_app
    from cognitara.services.document_parser import (
        AI_PROVIDER_DEFAULTS,
        call_byok_provider_directly,
        decrypt_local_api_key,
    )

    body = request.get_json(silent=True) or {}
    provider = str(body.get("ai_provider") or "").strip().lower()
    api_key = str(body.get("ai_api_key") or "").strip()
    model_override = str(body.get("ai_model_override") or "").strip()

    if not api_key or not provider:
        conn = get_db_connection()
        row = conn.execute("SELECT * FROM school_settings WHERE id = 1").fetchone()
        conn.close()
        cur = dict(row) if row else {}
        if not provider:
            provider = str(cur.get("ai_provider") or "").strip().lower()
        if not api_key:
            api_key = decrypt_local_api_key(str(cur.get("ai_api_key_enc") or ""), str(current_app.secret_key or ""))
        if not model_override:
            model_override = str(cur.get("ai_model_override") or "").strip()

    if provider not in AI_PROVIDER_DEFAULTS:
        return jsonify({"ok": False, "message": "Select an AI provider (Gemini, Groq, NVIDIA NIM, or OpenRouter)."}), 400
    if not api_key:
        return jsonify({"ok": False, "message": "Enter an API key first to run a live connection test."}), 400

    try:
        res = call_byok_provider_directly(
            provider=provider,
            api_key=api_key,
            raw_text="1. What is 2 + 2?\nA. 3\nB. 4\nC. 5\nD. 6\nAnswer: B",
            model_override=model_override,
        )
        return jsonify({
            "ok": True,
            "provider": res.get("provider"),
            "model": res.get("model"),
            "parsed_count": len(res.get("questions") or []),
            "message": f"Connected to {AI_PROVIDER_DEFAULTS[provider]['label']} ({res.get('model')}).",
        })
    except Exception as exc:
        return jsonify({"ok": False, "message": f"Connection failed: {str(exc)}"}), 400

@admin_settings_bp.route("/admin/school-settings/classes/preset", methods=["POST"])
def admin_apply_class_preset():
    """Apply standardized class naming preset (NERDC, British, American)"""
    if "admin_id" not in session:
        return {"ok": False, "error": "Unauthorized"}, 401

    data = request.get_json(silent=True) or {}
    preset = data.get("preset", "nerdc").lower()

    conn = get_db_connection()

    if preset == "nerdc":
        classes_data = [
            ("Primary 1", 10, "Primary"), ("Primary 2", 20, "Primary"), ("Primary 3", 30, "Primary"),
            ("Primary 4", 40, "Primary"), ("Primary 5", 50, "Primary"), ("Primary 6", 60, "Primary"),
            ("JSS 1", 70, "Junior Secondary"), ("JSS 2", 80, "Junior Secondary"), ("JSS 3", 90, "Junior Secondary"),
            ("SSS 1", 100, "Senior Secondary"), ("SSS 2", 110, "Senior Secondary"), ("SSS 3", 120, "Senior Secondary")
        ]
    elif preset == "british":
        classes_data = [
            (f"Year {i}", i * 10, "Primary" if i <= 6 else "Secondary" if i <= 11 else "Sixth Form")
            for i in range(1, 14)
        ]
    else: # American K-12
        classes_data = [
            (f"Grade {i}", i * 10, "Elementary" if i <= 5 else "Middle School" if i <= 8 else "High School")
            for i in range(1, 13)
        ]

    # Deactivate classes from previous presets cleanly without breaking historical student/exam rows
    conn.execute("UPDATE classes SET active = 0")

    for c_name, order_idx, category in classes_data:
        conn.execute("""
            INSERT INTO classes (name, display_order, level_category, active)
            VALUES (?, ?, ?, 1)
            ON CONFLICT(name) DO UPDATE SET display_order=?, level_category=?, active=1
        """, (c_name, order_idx, category, order_idx, category))

    log_action("Admin", session.get("username", "admin"), f"Applied {preset.upper()} class preset", conn=conn)
    conn.commit()

    all_classes = conn.execute("SELECT * FROM classes ORDER BY active DESC, display_order ASC, name ASC").fetchall()
    conn.close()

    return {
        "ok": True,
        "success": True,
        "message": f"Successfully applied {preset.upper()} class naming convention.",
        "classes": [dict(c) for c in all_classes]
    }

@admin_settings_bp.route("/admin/school-settings/classes/add", methods=["POST"])
def admin_add_class():
    """Add a custom class"""
    if "admin_id" not in session:
        return {"ok": False, "error": "Unauthorized"}, 401

    data = request.get_json(silent=True) or request.form
    name = (data.get("name") or "").strip()
    level_category = (data.get("level_category") or "Secondary").strip()
    try:
        display_order = int(data.get("display_order", 100))
    except (ValueError, TypeError):
        display_order = 100

    if not name:
        return {"ok": False, "error": "Class name is required"}, 400

    conn = get_db_connection()
    try:
        conn.execute("""
            INSERT INTO classes (name, display_order, level_category, active)
            VALUES (?, ?, ?, 1)
        """, (name, display_order, level_category))
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        return {"ok": False, "error": f"Class '{name}' already exists."}, 400

    conn.close()
    return {"ok": True, "success": True, "message": f"Class '{name}' added successfully."}

@admin_settings_bp.route("/admin/school-settings/classes/<int:class_id>/delete", methods=["POST"])
def admin_delete_class(class_id):
    """Delete or deactivate class"""
    if "admin_id" not in session:
        return {"ok": False, "error": "Unauthorized"}, 401

    conn = get_db_connection()
    cls_row = conn.execute("SELECT name FROM classes WHERE id=?", (class_id,)).fetchone()
    if not cls_row:
        conn.close()
        return {"ok": False, "error": "Class not found"}, 404

    class_name = cls_row["name"]

    # Safety check: does any student or exam currently reference this class?
    st_count = conn.execute("SELECT COUNT(*) FROM students WHERE class=?", (class_name,)).fetchone()[0]
    ex_count = conn.execute("SELECT COUNT(*) FROM exams WHERE class=?", (class_name,)).fetchone()[0]

    if st_count > 0 or ex_count > 0:
        # Soft deactivate instead of hard delete
        conn.execute("UPDATE classes SET active=0 WHERE id=?", (class_id,))
        conn.commit()
        conn.close()
        return {
            "ok": True,
            "success": True,
            "message": f"Class '{class_name}' is referenced by {st_count} students / {ex_count} exams. It has been deactivated."
        }

    conn.execute("DELETE FROM classes WHERE id=?", (class_id,))
    conn.commit()
    conn.close()
    return {"ok": True, "success": True, "message": f"Class '{class_name}' removed."}

@admin_settings_bp.route("/admin/school-settings/grading/save", methods=["POST"])
def admin_save_grading_scheme():
    """Save or update grading scheme with contiguous [0, 100] validation"""
    if "admin_id" not in session:
        return {"ok": False, "error": "Unauthorized"}, 401

    data = request.get_json(silent=True) or {}
    scheme_id = data.get("scheme_id")
    scheme_name = (data.get("name") or "").strip()
    description = (data.get("description") or "").strip()
    scheme_type = (data.get("scheme_type") or "school").strip()
    rules = data.get("rules", [])

    if not scheme_name:
        return {"ok": False, "error": "Scheme name is required."}, 400

    # Mathematical Contiguity Validation
    is_valid, val_msg = GradingSchemeValidator.validate_rules(rules)
    if not is_valid:
        return {"ok": False, "error": val_msg}, 400

    conn = get_db_connection()
    try:
        if scheme_id:
            conn.execute("""
                UPDATE grading_schemes SET name=?, description=?, scheme_type=?, updated_at=CURRENT_TIMESTAMP
                WHERE id=?
            """, (scheme_name, description, scheme_type, scheme_id))
            conn.execute("DELETE FROM grading_scheme_rules WHERE scheme_id=?", (scheme_id,))
        else:
            conn.execute("""
                INSERT INTO grading_schemes (name, description, scheme_type, is_default)
                VALUES (?, ?, ?, 0)
            """, (scheme_name, description, scheme_type))
            scheme_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]

        sorted_rules = sorted(rules, key=lambda x: float(x["min_percentage"]))
        for idx, r in enumerate(sorted_rules):
            conn.execute("""
                INSERT INTO grading_scheme_rules 
                (scheme_id, grade_label, min_percentage, max_percentage, grade_point, remark, badge_color, display_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                scheme_id,
                r.get("grade_label", "").strip(),
                float(r.get("min_percentage", 0)),
                float(r.get("max_percentage", 100)),
                float(r.get("grade_point", 0.0)),
                r.get("remark", "").strip(),
                r.get("badge_color", "#10b981"),
                idx + 1
            ))

        if scheme_type == "school":
            conn.execute("UPDATE school_settings SET active_grading_scheme_id=? WHERE id=1", (scheme_id,))
        else:
            conn.execute("UPDATE ce_settings SET active_ce_grading_scheme_id=? WHERE id=1", (scheme_id,))

        recomputed = _recompute_completed_grades(conn, scheme_type=scheme_type)
        log_action("Admin", session.get("username", "admin"), f"Saved and activated grading scheme '{scheme_name}' ({recomputed} scores refreshed)", conn=conn)
        conn.commit()
    except Exception as e:
        conn.rollback()
        conn.close()
        logger.error(f"Error saving grading scheme: {e}")
        return {"ok": False, "error": str(e)}, 500

    conn.close()
    return {
        "ok": True,
        "success": True,
        "scheme_id": scheme_id,
        "recomputed": recomputed,
        "message": f"Grading scheme '{scheme_name}' activated and applied across {recomputed} recorded score(s)."
    }

@admin_settings_bp.route("/admin/school-settings/grading/set-active", methods=["POST"])
def admin_set_active_grading_scheme():
    """Set the system-wide active grading scheme for school or CE"""
    if "admin_id" not in session:
        return {"ok": False, "error": "Unauthorized"}, 401

    data = request.get_json(silent=True) or {}
    scheme_id = data.get("scheme_id")
    scheme_type = data.get("scheme_type", "school")

    if not scheme_id:
        return {"ok": False, "error": "Scheme ID required"}, 400

    conn = get_db_connection()
    if scheme_type == "school":
        conn.execute("UPDATE school_settings SET active_grading_scheme_id=? WHERE id=1", (scheme_id,))
    else:
        conn.execute("UPDATE ce_settings SET active_ce_grading_scheme_id=? WHERE id=1", (scheme_id,))
    recomputed = _recompute_completed_grades(conn, scheme_type=scheme_type)
    conn.commit()
    conn.close()

    return {"ok": True, "success": True, "recomputed": recomputed, "message": f"Active {scheme_type} grading scheme updated."}

@admin_settings_bp.route("/admin/school-settings/release-results", methods=["POST"])
def admin_batch_release_results():
    """Batch release or withhold results for specific exams or class"""
    if "admin_id" not in session:
        return {"ok": False, "error": "Unauthorized"}, 401

    data = request.get_json(silent=True) or {}
    exam_ids = data.get("exam_ids", [])
    action = data.get("action", "release") # 'release' or 'withhold'
    released_val = 1 if action == "release" else 0
    policy_val = "immediate" if released_val == 1 else "withheld"

    conn = get_db_connection()
    if exam_ids:
        placeholders = ",".join("?" * len(exam_ids))
        conn.execute(f"UPDATE exams SET results_released=?, result_release_policy=? WHERE id IN ({placeholders})", [released_val, policy_val] + exam_ids)
        conn.execute(f"UPDATE scores SET results_released=? WHERE exam_id IN ({placeholders})", [released_val] + exam_ids)
    elif data.get("release_all"):
        conn.execute("UPDATE exams SET results_released=?, result_release_policy=?", (released_val, policy_val))
        conn.execute("UPDATE scores SET results_released=?", (released_val,))

    log_action("Admin", session.get("username", "admin"), f"{action.capitalize()}d results for {len(exam_ids)} exams", conn=conn)
    conn.commit()
    conn.close()

    return {
        "ok": True,
        "success": True,
        "message": f"Results successfully {'released' if released_val == 1 else 'withheld'}."
    }

# ==========================================
# COMMON ENTRANCE (CE) SETTINGS
# ==========================================

from cognitara.security.permissions import require_ce_access

@admin_settings_bp.route("/admin/ce-settings", methods=["GET"])
@require_ce_access("full_access", require_global=True)
def admin_ce_settings():
    """Common Entrance Settings Dashboard"""

    conn = get_db_connection()
    ce_set = conn.execute("SELECT * FROM ce_settings WHERE id=1").fetchone()
    if not ce_set:
        conn.execute("""
            INSERT OR IGNORE INTO ce_settings (id, portal_title, institution_name, admission_session)
            VALUES (1, 'Entrance Examination Portal', 'CogniTara Academy', '2026/2027')
        """)
        conn.commit()
        ce_set = conn.execute("SELECT * FROM ce_settings WHERE id=1").fetchone()

    ce_exams = conn.execute("SELECT * FROM ce_exams ORDER BY id DESC").fetchall()
    conn.close()

    return render_template(
        "admin_ce_settings.html",
        ce_settings=dict(ce_set) if ce_set else {},
        ce_exams=[dict(e) for e in ce_exams]
    )

@admin_settings_bp.route("/admin/ce-settings/update", methods=["POST"])
@admin_settings_bp.route("/admin/ce_settings/update", methods=["POST"])
@require_ce_access("full_access", require_global=True)
def admin_update_ce_settings():
    """Update Common Entrance admissions settings (Zero Crosstalk with School Settings)"""

    data = request.get_json(silent=True)
    if data is None:
        data = request.form

    conn = get_db_connection()
    existing_row = conn.execute("SELECT * FROM ce_settings WHERE id = 1").fetchone()
    cur = dict(existing_row) if existing_row else {}

    def _pick_ce(key, default):
        if key in data and data.get(key) is not None:
            return str(data.get(key)).strip()
        if cur.get(key) is not None:
            return str(cur.get(key)).strip()
        return default

    portal_title = _pick_ce("portal_title", "Entrance Examination Portal") or "Entrance Examination Portal"
    institution_name = _pick_ce("institution_name", "CogniTara Academy") or "CogniTara Academy"
    admission_session = _pick_ce("admission_session", "2026/2027") or "2026/2027"
    admission_batch = _pick_ce("admission_batch", "Batch A") or "Batch A"
    if "registration_open" in data:
        registration_open = 1 if str(data.get("registration_open")).lower() in ("1", "true", "on") else 0
    else:
        registration_open = int(cur["registration_open"]) if cur.get("registration_open") is not None else 1

    result_visibility = _pick_ce("result_visibility", "hidden")
    if result_visibility not in ("hidden", "decision_only", "score_and_decision", "immediate"):
        result_visibility = "hidden"

    if "direct_submit" in data:
        direct_submit = 1 if str(data.get("direct_submit")).lower() in ("1", "true", "on") else 0
    else:
        direct_submit = int(cur.get("direct_submit") or 0)

    try:
        raw_pass = data.get("default_passing_score") if "default_passing_score" in data else cur.get("default_passing_score", 50)
        default_passing_score = max(1, min(100, int(raw_pass if raw_pass is not None else 50)))
    except (ValueError, TypeError):
        default_passing_score = 50

    pending_msg = _pick_ce("pending_message", "Your examination has been completed and is currently under administrative review.")
    approved_msg = _pick_ce("approved_message", "Congratulations! Your application has been approved for admission.")
    rejected_msg = _pick_ce("rejected_message", "We regret to inform you that your application was unsuccessful for this session.")
    anti_cheating_profile = _pick_ce("anti_cheating_profile", "medium").lower()
    if anti_cheating_profile not in ("low", "medium", "high"):
        anti_cheating_profile = "medium"

    conn.execute("""
        INSERT OR IGNORE INTO ce_settings (id, portal_title, institution_name, admission_session)
        VALUES (1, ?, ?, ?)
    """, (portal_title, institution_name, admission_session))
    conn.execute("""
        UPDATE ce_settings SET
            portal_title=?, institution_name=?, admission_session=?, admission_batch=?,
            registration_open=?, direct_submit=?, result_visibility=?, default_passing_score=?,
            pending_message=?, approved_message=?, rejected_message=?,
            anti_cheating_profile=?, updated_at=CURRENT_TIMESTAMP
        WHERE id=1
    """, (
        portal_title, institution_name, admission_session, admission_batch,
        registration_open, direct_submit, result_visibility, default_passing_score,
        pending_msg, approved_msg, rejected_msg,
        anti_cheating_profile
    ))

    log_action("Admin", session.get("username", "admin"), "Updated Common Entrance settings", conn=conn)
    conn.commit()
    conn.close()

    return {
        "ok": True,
        "success": True,
        "message": "Common Entrance settings saved and applied across the candidate portal."
    }


def _resolve_active_db_path_for_admin() -> str:
    from flask import current_app
    from cognitara.config import Config
    db_name = current_app.config.get("DATABASE_NAME") or os.environ.get("COGNITARA_DB_NAME") or Config.DATABASE_NAME
    if os.path.isabs(db_name):
        return os.path.abspath(db_name)
    return os.path.abspath(os.path.join(Config.ROOT_DIR, db_name))


def _resolve_backup_dir_for_admin() -> str:
    from flask import current_app
    from cognitara.config import Config
    env_dir = current_app.config.get("BACKUP_DIR") or os.environ.get("COGNITARA_BACKUP_DIR")
    if env_dir:
        os.makedirs(env_dir, exist_ok=True)
        return os.path.abspath(env_dir)
    fallback = os.path.join(Config.ROOT_DIR, "backups")
    os.makedirs(fallback, exist_ok=True)
    return os.path.abspath(fallback)


@admin_settings_bp.route("/admin/school-settings/inspect-legacy-db", methods=["POST"])
def admin_inspect_legacy_db():
    """Inspect an uploaded former CogniTara exam.db file without altering the active database."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    uploaded = request.files.get("db_file")
    if not uploaded or not uploaded.filename:
        return jsonify({"ok": False, "error": "missing_file", "message": "Please select an exam.db file to inspect."}), 400

    ext = os.path.splitext(uploaded.filename)[1].lower()
    if ext not in (".db", ".sqlite", ".sqlite3"):
        return jsonify({"ok": False, "error": "invalid_extension", "message": "Please choose a valid SQLite database file (.db, .sqlite, or .sqlite3)."}), 400

    import tempfile
    from cognitara.services.legacy_db_import import inspect_legacy_database

    with tempfile.TemporaryDirectory(prefix="ct_admin_inspect_") as tmpdir:
        safe_name = secure_filename(uploaded.filename) or "legacy_exam.db"
        tmp_path = os.path.join(tmpdir, safe_name)
        uploaded.save(tmp_path)
        res = inspect_legacy_database(tmp_path)
        res.pop("file_path", None)
        res["file_name"] = uploaded.filename

    return jsonify(res), (200 if res.get("ok") else 400)


@admin_settings_bp.route("/admin/school-settings/import-legacy-db", methods=["POST"])
def admin_import_legacy_db():
    """Atomically import & upgrade an uploaded former CogniTara exam.db into the active school server."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    uploaded = request.files.get("db_file")
    if not uploaded or not uploaded.filename:
        return jsonify({"ok": False, "error": "missing_file", "message": "Please select an exam.db file to import."}), 400

    ext = os.path.splitext(uploaded.filename)[1].lower()
    if ext not in (".db", ".sqlite", ".sqlite3"):
        return jsonify({"ok": False, "error": "invalid_extension", "message": "Please choose a valid SQLite database file (.db, .sqlite, or .sqlite3)."}), 400

    preserve_admin = str(request.form.get("preserve_current_admin", "true")).lower() in ("1", "true", "yes", "on")

    import tempfile
    from cognitara.services.legacy_db_import import import_legacy_database

    active_db = _resolve_active_db_path_for_admin()
    backup_dir = _resolve_backup_dir_for_admin()

    with tempfile.TemporaryDirectory(prefix="ct_admin_import_") as tmpdir:
        safe_name = secure_filename(uploaded.filename) or "legacy_exam.db"
        tmp_path = os.path.join(tmpdir, safe_name)
        uploaded.save(tmp_path)
        res = import_legacy_database(
            source_path=tmp_path,
            active_db_path=active_db,
            backup_dir=backup_dir,
            preserve_current_admin=preserve_admin,
            allow_during_active_exam=False,
        )

    if not res.get("ok"):
        status_code = 409 if res.get("error") == "active_exams_in_progress" else 400
        return jsonify(res), status_code

    # Keep the currently signed-in admin's session admin_id aligned with the imported DB
    try:
        conn = get_db_connection()
        try:
            cur_uname = session.get("username", "")
            row = conn.execute(
                "SELECT id, username FROM admin WHERE LOWER(username) = LOWER(?) LIMIT 1",
                (cur_uname,),
            ).fetchone()
            if row:
                session["admin_id"] = row["id"]
                session["username"] = row["username"]
            log_action(
                "Admin",
                session.get("username", "admin"),
                f"Imported legacy database '{uploaded.filename}' (safety backup: {res.get('safety_snapshot')})",
                conn=conn,
            )
            conn.commit()
        finally:
            conn.close()
    except Exception as exc:
        logger.warning("Post-legacy-import session sync note: %s", exc)

    return jsonify(res), 200


@admin_settings_bp.route("/admin/school-settings/db-health", methods=["GET"])
def admin_db_health():
    """Return live SQLite database size, WAL status, integrity check, and table counts."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    db_path = _resolve_active_db_path_for_admin()
    size_bytes = os.path.getsize(db_path) if os.path.isfile(db_path) else 0
    conn = get_db_connection()
    try:
        jmode = conn.execute("PRAGMA journal_mode").fetchone()[0]
        ic = conn.execute("PRAGMA quick_check").fetchone()[0]
        table_cnt = conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchone()[0]
        idx_cnt = conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='index'").fetchone()[0]
        counts = {}
        for tbl in ("students", "teachers", "exams", "questions", "scores", "exam_question_responses"):
            try:
                counts[tbl] = int(conn.execute(f'SELECT COUNT(*) FROM "{tbl}"').fetchone()[0] or 0)
            except Exception:
                counts[tbl] = 0
    finally:
        conn.close()

    return jsonify({
        "ok": True,
        "size_bytes": size_bytes,
        "journal_mode": str(jmode),
        "integrity": str(ic),
        "tables": int(table_cnt),
        "indexes": int(idx_cnt),
        "table_count": int(table_cnt),
        "index_count": int(idx_cnt),
        "counts": counts,
    }), 200


@admin_settings_bp.route("/admin/school-settings/db-optimize", methods=["POST"])
def admin_db_optimize():
    """Run safe online SQLite WAL checkpoint, ANALYZE, PRAGMA optimize, and integrity check."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    db_path = _resolve_active_db_path_for_admin()
    before_bytes = os.path.getsize(db_path) if os.path.isfile(db_path) else 0
    conn = get_db_connection()
    try:
        conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        conn.execute("ANALYZE")
        conn.execute("PRAGMA optimize")
        ic = conn.execute("PRAGMA integrity_check").fetchone()[0]
        log_action("Admin", session.get("username", "admin"), f"Optimized database (integrity: {ic})", conn=conn)
        conn.commit()
    finally:
        conn.close()
    after_bytes = os.path.getsize(db_path) if os.path.isfile(db_path) else 0

    return jsonify({
        "ok": True,
        "integrity": str(ic),
        "before_bytes": before_bytes,
        "after_bytes": after_bytes,
        "message": f"Database optimized and verified ({ic}). Query planner statistics refreshed.",
    }), 200


@admin_settings_bp.route("/admin/subjects", methods=["GET"])
def admin_list_subjects():
    """List registered school subjects for Admin or Teachers (read-only for teachers)."""
    if "admin_id" not in session and "teacher_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    include_inactive = bool("admin_id" in session) and str(request.args.get("include_inactive", "1")).lower() in ("1", "true", "yes")
    from cognitara.services.subject_service import DEPARTMENTS as SUBJECT_DEPARTMENTS, list_subjects
    conn = get_db_connection()
    try:
        items = list_subjects(conn, include_inactive=include_inactive, with_exam_counts=True)
    finally:
        conn.close()
    return jsonify({"ok": True, "subjects": items, "departments": list(SUBJECT_DEPARTMENTS)}), 200


@admin_settings_bp.route("/admin/subjects/add", methods=["POST"])
def admin_add_subject():
    """Register a new official subject in the school catalog."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    data = request.get_json(silent=True) or request.form
    name = str(data.get("name") or "").strip()
    code = str(data.get("code") or "").strip()
    department = str(data.get("department") or "General").strip()

    from cognitara.services.subject_service import create_subject
    conn = get_db_connection()
    try:
        subj = create_subject(conn, name=name, code=code, department=department)
        log_action("Admin", session.get("username", "admin"), f"Registered subject '{subj['name']}' ({subj['code']})", conn=conn)
        conn.commit()
    except ValueError as exc:
        conn.close()
        return jsonify({"ok": False, "error": str(exc)}), 400
    finally:
        try:
            conn.close()
        except Exception:
            pass
    return jsonify({"ok": True, "subject": subj, "message": f"Registered '{subj['name']}'."}), 200


@admin_settings_bp.route("/admin/subjects/<int:subject_id>/update", methods=["POST"])
def admin_update_subject(subject_id):
    """Rename, re-code, change department, or archive/unarchive a registered subject."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    data = request.get_json(silent=True) or request.form
    name = data.get("name") if "name" in data else None
    code = data.get("code") if "code" in data else None
    department = data.get("department") if "department" in data else None
    active = None
    if "active" in data:
        active = str(data.get("active")).lower() in ("1", "true", "yes", "on")

    from cognitara.services.subject_service import update_subject
    conn = get_db_connection()
    try:
        subj = update_subject(conn, subject_id, name=name, code=code, department=department, active=active)
        log_action("Admin", session.get("username", "admin"), f"Updated subject '{subj['name']}' ({subj['code']})", conn=conn)
        conn.commit()
    except ValueError as exc:
        conn.close()
        return jsonify({"ok": False, "error": str(exc)}), 400
    finally:
        try:
            conn.close()
        except Exception:
            pass
    return jsonify({"ok": True, "subject": subj, "message": f"Updated '{subj['name']}'."}), 200


@admin_settings_bp.route("/admin/subjects/merge", methods=["POST"])
def admin_merge_subjects():
    """Merge duplicate/alias subject into a canonical target subject."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    data = request.get_json(silent=True) or request.form
    try:
        source_id = int(data.get("source_id") or 0)
        target_id = int(data.get("target_id") or 0)
    except (ValueError, TypeError):
        return jsonify({"ok": False, "error": "Valid source_id and target_id are required."}), 400

    from cognitara.services.subject_service import merge_subjects
    conn = get_db_connection()
    try:
        res = merge_subjects(conn, source_id=source_id, target_id=target_id)
        log_action(
            "Admin",
            session.get("username", "admin"),
            f"Merged subject '{res['source_name']}' into '{res['target_name']}' ({res['moved_exams']} exam(s))",
            conn=conn,
        )
        conn.commit()
    except ValueError as exc:
        conn.close()
        return jsonify({"ok": False, "error": str(exc)}), 400
    finally:
        try:
            conn.close()
        except Exception:
            pass
    return jsonify({"ok": True, **res, "message": f"Merged '{res['source_name']}' into '{res['target_name']}' ({res['moved_exams']} exam(s) updated)."}), 200


@admin_settings_bp.route("/admin/subjects/<int:subject_id>/delete", methods=["POST"])
def admin_delete_subject(subject_id):
    """Archive subject if exams reference it, or soft-delete if unused."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    from cognitara.services.subject_service import archive_or_delete_subject
    conn = get_db_connection()
    try:
        res = archive_or_delete_subject(conn, subject_id)
        is_archived = res.get("action") == "archived"
        verb = "Archived" if is_archived else "Removed"
        log_action("Admin", session.get("username", "admin"), f"{verb} subject '{res['name']}'", conn=conn)
        conn.commit()
    except ValueError as exc:
        conn.close()
        return jsonify({"ok": False, "error": str(exc)}), 400
    finally:
        try:
            conn.close()
        except Exception:
            pass
    msg = (
        f"Archived '{res['name']}' ({res['exam_count']} linked exam(s) preserved)."
        if is_archived
        else f"Removed unused subject '{res['name']}'."
    )
    return jsonify({"ok": True, "archived": is_archived, **res, "message": msg}), 200


@admin_settings_bp.route("/admin/subjects/seed_standard", methods=["POST"])
def admin_seed_standard_subjects():
    """One-click seed standard school subjects without duplicating existing entries."""
    if "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    from cognitara.services.subject_service import seed_standard_subjects, list_subjects
    conn = get_db_connection()
    try:
        res = seed_standard_subjects(conn)
        log_action("Admin", session.get("username", "admin"), f"Seeded standard subject catalog (+{res['added']} added)", conn=conn)
        conn.commit()
        items = list_subjects(conn, include_inactive=True, with_exam_counts=True)
    finally:
        conn.close()
    skipped_cnt = int(res.get("skipped", res.get("existing", 0)))
    return jsonify({
        "ok": True,
        **res,
        "skipped": skipped_cnt,
        "subjects": items,
        "message": f"Added {res['added']} standard subject(s) ({skipped_cnt} already registered).",
    }), 200



