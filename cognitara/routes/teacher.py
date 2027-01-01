import os
import sqlite3
import random
import secrets
import math
import re
import json
import io
import csv
from datetime import datetime, timedelta, timezone
from flask import Blueprint, render_template, request, redirect, session, url_for, send_file, Response, jsonify
from werkzeug.utils import secure_filename
from werkzeug.security import generate_password_hash, check_password_hash

from cognitara.config import get_upload_path
from cognitara.database.connection import get_db_connection
from cognitara.security.csrf_ratelimit import validate_csrf, get_csrf_token
from cognitara.security.passwords import verify_and_upgrade_password
from cognitara.security.permissions import (
    is_admin, is_teacher, is_student, require_admin, require_teacher, require_student,
    teacher_exam_access, has_exam_role, get_accessible_exam_ids, require_ce_access,
)
from cognitara.utils.helpers import (
    SafeMathEvaluator, sanitize_html, safe_json_dumps, get_utc_now, log_action, compress_image
)
from cognitara.services.timing_service import calculate_authoritative_remaining_time
from cognitara.services.grading_service import (
    finalize_regular_exam_attempt, finalize_ce_exam_attempt
)
from cognitara.services.answer_service import save_regular_answer, save_ce_answer
from cognitara.services.session_service import (
    process_regular_heartbeat, process_ce_heartbeat, resume_regular_attempt, resume_ce_attempt
)
from cognitara.services.violation_service import (
    log_regular_warning, log_ce_warning, reset_warnings
)
from cognitara.database.repositories.results import (
    get_scores, get_score_details, get_student_average, get_class_average,
    get_highest_score_in_class, get_total_passed_exams, get_highest_average_in_class
)
from cognitara.extensions import limiter
from flask_limiter.util import get_remote_address
teacher_bp = Blueprint('teacher', __name__)

from cognitara.utils.offline_builder import generate_offline_builder_html

@teacher_bp.route("/teacher/technical_support")
def teacher_technical_support():
    """Teacher technical support page - manage active exams"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    
    # Get all in-progress attempts for this teacher's exams
    co_ids = get_accessible_exam_ids(conn, int(session["teacher_id"]), min_role="co_teacher")
    if co_ids:
        ph = ",".join("?" for _ in co_ids)
        active_attempts = conn.execute(f"""
            SELECT s.id, s.student_id, s.warnings_count, s.remaining_time,
                   s.is_paused, s.resume_requested, s.start_time as started_at,
                   st.full_name, st.username, st.class as student_class,
                   e.name as exam_name, e.class as target_class, e.duration
            FROM scores s
            JOIN students st ON s.student_id = st.id
            JOIN exams e ON s.exam_id = e.id
            WHERE s.status = 'in_progress' AND e.id IN ({ph})
            ORDER BY s.resume_requested DESC, s.start_time DESC
        """, tuple(co_ids)).fetchall()
    else:
        active_attempts = []
    
    attempts_list = [dict(a) for a in active_attempts]
    total_active = len(attempts_list)
    total_running = len([a for a in attempts_list if not a.get("is_paused")])
    total_paused = len([a for a in attempts_list if a.get("is_paused")])
    total_requests = len([a for a in attempts_list if a.get("resume_requested")])
    conn.close()
    
    return render_template(
        "teacher_technical_support.html",
        active_attempts=attempts_list,
        total_active=total_active,
        total_running=total_running,
        total_paused=total_paused,
        total_requests=total_requests
    )


@teacher_bp.route('/teacher/exam_pause/<int:attempt_id>', methods=['POST'])
def teacher_exam_pause(attempt_id):
    if "teacher_id" not in session and "admin_id" not in session:
        return {"error": "Unauthorized"}, 401
    paused_by = session.get('username', 'teacher')
    conn = get_db_connection()
    attempt = conn.execute("SELECT * FROM scores WHERE id=?", (attempt_id,)).fetchone()
    if not attempt:
        conn.close()
        return {"error": "Attempt not found"}, 404
    if "admin_id" not in session and not has_exam_role(teacher_exam_access(conn, int(session.get("teacher_id") or 0), int(attempt["exam_id"])), "co_teacher"):
        conn.close()
        return {"error": "Forbidden: Exam not assigned to you"}, 403
    if attempt["status"] == "in_progress":
        exam = conn.execute("SELECT duration FROM exams WHERE id=?", (attempt["exam_id"],)).fetchone()
        server_rem = calculate_authoritative_remaining_time(attempt, exam["duration"] if exam else 30)
        conn.execute("UPDATE scores SET is_paused=1, paused_at=CURRENT_TIMESTAMP, paused_by=?, remaining_time=? WHERE id=?", (paused_by, server_rem, attempt_id))
        conn.commit()
    conn.close()
    return {"success": True, "message": "Exam paused"}


@teacher_bp.route('/teacher/exam_resume/<int:attempt_id>', methods=['POST'])
def teacher_exam_resume(attempt_id):
    if "teacher_id" not in session and "admin_id" not in session:
        return {"error": "Unauthorized"}, 401
    conn = get_db_connection()
    attempt = conn.execute("""
        SELECT s.*, e.teacher_id FROM scores s 
        JOIN exams e ON s.exam_id = e.id 
        WHERE s.id=?
    """, (attempt_id,)).fetchone()
    if not attempt:
        conn.close()
        return {"error": "Attempt not found"}, 404
    if "admin_id" not in session and not has_exam_role(teacher_exam_access(conn, int(session.get("teacher_id") or 0), int(attempt["exam_id"])), "co_teacher"):
        conn.close()
        return {"error": "Forbidden: Exam not assigned to you"}, 403
    if attempt["status"] != "in_progress":
        conn.close()
        return {"error": "Cannot resume an attempt that is not in progress or already submitted"}, 400
    rem = int(attempt['remaining_time'] or 0)
    if rem <= 0:
        conn.close()
        return {"error": "Cannot resume: remaining time is expired"}, 400
    new_dl = (get_utc_now() + timedelta(seconds=rem)).strftime('%Y-%m-%d %H:%M:%S')
    new_session_key = secrets.token_hex(16)
    conn.execute("""
        UPDATE scores 
        SET is_paused=0, paused_at=NULL, paused_by=NULL, pause_reason=NULL,
            resume_requested=0, authoritative_deadline=?, session_key=?, last_heartbeat=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
        WHERE id=?
    """, (new_dl, new_session_key, attempt_id))
    role_str = "Admin" if "admin_id" in session else "Teacher"
    log_action(role_str, session.get("username", role_str.lower()), f"Resumed exam attempt {attempt_id}", conn=conn)
    conn.commit()
    conn.close()
    return {"success": True, "message": "Exam resumed", "session_key": new_session_key}


@teacher_bp.route('/teacher/exam_add_time/<int:attempt_id>/<int:minutes>', methods=['POST'])
def teacher_exam_add_time(attempt_id, minutes):
    if "teacher_id" not in session and "admin_id" not in session:
        return {"error": "Unauthorized"}, 401
    conn = get_db_connection()
    attempt = conn.execute("SELECT * FROM scores WHERE id=?", (attempt_id,)).fetchone()
    if not attempt:
        conn.close()
        return {"error": "Attempt not found"}, 404
    if "admin_id" not in session and not has_exam_role(teacher_exam_access(conn, int(session.get("teacher_id") or 0), int(attempt["exam_id"])), "co_teacher"):
        conn.close()
        return {"error": "Forbidden: Exam not assigned to you"}, 403
    if attempt["status"] == "in_progress":
        if attempt["is_paused"] == 1:
            new_time = (attempt['remaining_time'] or 0) + (minutes * 60)
            conn.execute("UPDATE scores SET remaining_time=? WHERE id=?", (new_time, attempt_id))
        else:
            exam = conn.execute("SELECT duration FROM exams WHERE id=?", (attempt["exam_id"],)).fetchone()
            cur_rem = calculate_authoritative_remaining_time(attempt, exam["duration"] if exam else 30)
            new_rem = cur_rem + (minutes * 60)
            new_dl = (get_utc_now() + timedelta(seconds=new_rem)).strftime('%Y-%m-%d %H:%M:%S')
            conn.execute("UPDATE scores SET remaining_time=?, authoritative_deadline=? WHERE id=?", (new_rem, new_dl, attempt_id))
        conn.commit()
    conn.close()
    return {"success": True, "message": f"{minutes} minutes added"}


@teacher_bp.route('/teacher/exam_subtract_time/<int:attempt_id>/<int:minutes>', methods=['POST'])
def teacher_exam_subtract_time(attempt_id, minutes):
    if "teacher_id" not in session and "admin_id" not in session:
        return {"error": "Unauthorized"}, 401
    conn = get_db_connection()
    attempt = conn.execute("SELECT * FROM scores WHERE id=?", (attempt_id,)).fetchone()
    if not attempt:
        conn.close()
        return {"error": "Attempt not found"}, 404
    if "admin_id" not in session and not has_exam_role(teacher_exam_access(conn, int(session.get("teacher_id") or 0), int(attempt["exam_id"])), "co_teacher"):
        conn.close()
        return {"error": "Forbidden: Exam not assigned to you"}, 403
    if attempt["status"] == "in_progress":
        if attempt["is_paused"] == 1:
            new_time = max(0, (attempt['remaining_time'] or 0) - (minutes * 60))
            conn.execute("UPDATE scores SET remaining_time=? WHERE id=?", (new_time, attempt_id))
        else:
            exam = conn.execute("SELECT duration FROM exams WHERE id=?", (attempt["exam_id"],)).fetchone()
            cur_rem = calculate_authoritative_remaining_time(attempt, exam["duration"] if exam else 30)
            new_rem = max(0, cur_rem - (minutes * 60))
            new_dl = (get_utc_now() + timedelta(seconds=new_rem)).strftime('%Y-%m-%d %H:%M:%S')
            conn.execute("UPDATE scores SET remaining_time=?, authoritative_deadline=? WHERE id=?", (new_rem, new_dl, attempt_id))
        conn.commit()
    conn.close()
    return {"success": True, "message": f"{minutes} minutes removed"}


@teacher_bp.route('/teacher/exam_force_submit/<int:attempt_id>', methods=['POST'])
def teacher_exam_force_submit(attempt_id):
    if "teacher_id" not in session and "admin_id" not in session:
        return {"error": "Unauthorized"}, 401
    
    conn = get_db_connection()
    attempt = conn.execute("SELECT * FROM scores WHERE id=?", (attempt_id,)).fetchone()
    if not attempt:
        conn.close()
        return {"error": "Attempt not found"}, 404
    if "admin_id" not in session and not has_exam_role(teacher_exam_access(conn, int(session.get("teacher_id") or 0), int(attempt["exam_id"])), "co_teacher"):
        conn.close()
        return {"error": "Forbidden: Exam not assigned to you"}, 403
    
    finalize_regular_exam_attempt(attempt_id, conn=conn)
    conn.commit()
    conn.close()
    return {"success": True, "message": "Exam force submitted"}


@teacher_bp.route('/teacher/exam_reset_warnings/<int:attempt_id>', methods=['POST'])
def teacher_exam_reset_warnings(attempt_id):
    if "teacher_id" not in session and "admin_id" not in session:
        return {"error": "Unauthorized"}, 401
    data = request.get_json(silent=True) or {}
    new_count = int(data.get("new_count", 0))
    reason = data.get("reason", "Teacher manual reset")
    
    conn = get_db_connection()
    attempt = conn.execute("""
        SELECT s.*, e.teacher_id FROM scores s 
        JOIN exams e ON s.exam_id = e.id 
        WHERE s.id=?
    """, (attempt_id,)).fetchone()
    if not attempt:
        conn.close()
        return {"error": "Attempt not found"}, 404
    if "admin_id" not in session and not has_exam_role(teacher_exam_access(conn, int(session.get("teacher_id") or 0), int(attempt["exam_id"])), "co_teacher"):
        conn.close()
        return {"error": "Forbidden: Exam not assigned to you"}, 403
        
    prev_count = attempt["warnings_count"] or 0
    conn.execute("UPDATE scores SET warnings_count=?, updated_at=CURRENT_TIMESTAMP WHERE id=?", (new_count, attempt_id))
    role_str = "admin" if "admin_id" in session else "teacher"
    conn.execute("""
        INSERT INTO warning_reset_audit (attempt_id, exam_type, student_id, exam_id, reset_by, role, previous_count, new_count, reason, timestamp)
        VALUES (?, 'regular', ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    """, (attempt_id, attempt["student_id"], attempt["exam_id"], session.get("username", role_str), role_str, prev_count, new_count, reason))
    log_action(role_str.capitalize(), session.get("username", role_str), f"Reset warnings from {prev_count} to {new_count} for attempt {attempt_id}", conn=conn)
    conn.commit()
    conn.close()
    return {"success": True, "message": f"Warnings reset to {new_count}", "previous_count": prev_count, "new_count": new_count}


@teacher_bp.route('/teacher/exam_pause_all', methods=['POST'])
def teacher_exam_pause_all():
    if "teacher_id" not in session:
        return {"error": "Unauthorized"}, 401
    conn = get_db_connection()
    co_eids = get_accessible_exam_ids(conn, int(session["teacher_id"]), min_role="co_teacher")
    if co_eids:
        ph = ",".join("?" for _ in co_eids)
        active = conn.execute(f"""
            SELECT s.*, e.duration FROM scores s
            JOIN exams e ON s.exam_id = e.id
            WHERE s.status='in_progress' AND s.is_paused=0 AND e.id IN ({ph})
        """, tuple(co_eids)).fetchall()
    else:
        active = []
    paused_by = session.get("username", "teacher")
    for a in active:
        server_rem = calculate_authoritative_remaining_time(a, a["duration"])
        conn.execute("""
            UPDATE scores SET is_paused=1, paused_at=CURRENT_TIMESTAMP, paused_by=?, remaining_time=?
            WHERE id=?
        """, (paused_by, server_rem, a["id"]))
    conn.commit()
    conn.close()
    return {"success": True, "message": "All exams paused"}


@teacher_bp.route('/teacher/exam_resume_all', methods=['POST'])
def teacher_exam_resume_all():
    if "teacher_id" not in session:
        return {"error": "Unauthorized"}, 401
    conn = get_db_connection()
    co_eids = get_accessible_exam_ids(conn, int(session["teacher_id"]), min_role="co_teacher")
    if co_eids:
        ph = ",".join("?" for _ in co_eids)
        paused = conn.execute(f"""
            SELECT s.id, s.remaining_time FROM scores s
            JOIN exams e ON s.exam_id = e.id
            WHERE s.status='in_progress' AND s.is_paused=1 AND e.id IN ({ph})
        """, tuple(co_eids)).fetchall()
    else:
        paused = []
    for p in paused:
        rem = int(p['remaining_time'] or 0)
        new_dl = (get_utc_now() + timedelta(seconds=rem)).strftime('%Y-%m-%d %H:%M:%S')
        new_key = secrets.token_hex(16)
        conn.execute("""
            UPDATE scores SET is_paused=0, paused_at=NULL, paused_by=NULL, pause_reason=NULL, resume_requested=0,
                authoritative_deadline=?, session_key=?, last_heartbeat=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
            WHERE id=?
        """, (new_dl, new_key, p["id"]))
    conn.commit()
    conn.close()
    return {"success": True, "message": "All exams resumed"}


@teacher_bp.route('/teacher/exam_force_submit_all', methods=['POST'])
def teacher_exam_force_submit_all():
    if "teacher_id" not in session:
        return {"error": "Unauthorized"}, 401
    
    conn = get_db_connection()
    co_eids = get_accessible_exam_ids(conn, int(session["teacher_id"]), min_role="co_teacher")
    if co_eids:
        ph = ",".join("?" for _ in co_eids)
        active = conn.execute(f"""
            SELECT s.id FROM scores s
            JOIN exams e ON s.exam_id = e.id
            WHERE s.status='in_progress' AND e.id IN ({ph})
        """, tuple(co_eids)).fetchall()
    else:
        active = []
    for a in active:
        finalize_regular_exam_attempt(a["id"], conn=conn)
    conn.commit()
    conn.close()
    return {"success": True, "message": "All exams force submitted"}


@teacher_bp.route('/teacher/exam_live_data')
def teacher_exam_live_data():
    """Live data for teacher technical support page with full metadata and heartbeat age"""
    if "teacher_id" not in session:
        return {"error": "Unauthorized"}, 401
    
    from cognitara.services.session_service import sweep_disconnected_attempts
    conn = get_db_connection()
    sweep_disconnected_attempts(conn)
    
    now_dt = get_utc_now()
    co_eids = get_accessible_exam_ids(conn, int(session["teacher_id"]), min_role="co_teacher")
    if co_eids:
        ph = ",".join("?" for _ in co_eids)
        active = conn.execute(f"""
            SELECT s.id, s.student_id, s.exam_id, s.remaining_time, s.warnings_count, s.is_paused, 
                   s.paused_by, s.pause_reason, s.resume_requested, s.last_heartbeat, s.start_time,
                   st.full_name, st.username, st.class as student_class,
                   e.name as exam_name, e.duration
            FROM scores s
            JOIN exams e ON s.exam_id = e.id
            JOIN students st ON s.student_id = st.id
            WHERE s.status = 'in_progress' AND e.id IN ({ph})
            ORDER BY s.resume_requested DESC, s.start_time DESC
        """, tuple(co_eids)).fetchall()
    else:
        active = []
    
    sessions = []
    total_running = 0
    total_paused = 0
    total_resume_req = 0
    
    for row in active:
        r = dict(row)
        secs_since_hb = 999
        hb_str = r.get("last_heartbeat") or r.get("start_time")
        if hb_str:
            try:
                hb_dt = datetime.strptime(str(hb_str).split('.')[0], '%Y-%m-%d %H:%M:%S')
                secs_since_hb = max(0, int((now_dt - hb_dt).total_seconds()))
            except Exception:
                secs_since_hb = 999
        
        if secs_since_hb <= 15:
            conn_state = "active"
        elif secs_since_hb <= 25:
            conn_state = "lagging"
        else:
            conn_state = "disconnected"
        
        r["student_name"] = r.get("full_name") or r.get("username") or "Student"
        r["seconds_since_heartbeat"] = secs_since_hb
        r["connection_state"] = conn_state
        
        if r.get("is_paused"):
            total_paused += 1
        else:
            total_running += 1
        if r.get("resume_requested"):
            total_resume_req += 1
            
        sessions.append(r)
        
    conn.close()
    
    return {
        "success": True,
        "ok": True,
        "total_active": len(sessions),
        "summary": {
            "total_active": len(sessions),
            "total_running": total_running,
            "total_paused": total_paused,
            "total_resume_requested": total_resume_req
        },
        "sessions": sessions
    }


@teacher_bp.route("/teacher/exams-management")
def teacher_exams_management():
    """Teacher-scoped Exam Control Center (prevents teachers from hitting admin-only /admin/exams-management)."""
    if "teacher_id" not in session and "admin_id" not in session:
        return redirect("/")
    if "admin_id" in session and "teacher_id" not in session:
        return redirect("/admin/exams-management")

    conn = get_db_connection()
    teacher_id = session["teacher_id"]
    acc_ids = get_accessible_exam_ids(conn, int(teacher_id), min_role="editor")
    if acc_ids:
        ph = ",".join("?" for _ in acc_ids)
        exams = conn.execute(f"""
            SELECT e.*,
                   t.full_name AS owner_name,
                   (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) AS question_count,
                   (SELECT COUNT(*) FROM exam_sections s WHERE s.exam_id = e.id) AS section_count,
                   (SELECT COUNT(*) FROM scores sc WHERE sc.exam_id = e.id) AS student_count,
                   (SELECT COUNT(*) FROM scores sc WHERE sc.exam_id = e.id AND sc.status = 'completed') AS completed_count,
                   (SELECT COUNT(*) FROM scores sc WHERE sc.exam_id = e.id AND sc.status = 'in_progress') AS in_progress_count,
                   (SELECT ROUND(AVG(percentage), 1) FROM scores sc WHERE sc.exam_id = e.id AND sc.status = 'completed') AS avg_score
            FROM exams e
            LEFT JOIN teachers t ON t.id = e.teacher_id
            WHERE e.id IN ({ph})
            ORDER BY e.id DESC
        """, tuple(acc_ids)).fetchall()
    else:
        exams = []
    exams_list = []
    for e in exams:
        ed = dict(e)
        ed["access_role"] = teacher_exam_access(conn, int(teacher_id), int(ed["id"])) or "editor"
        exams_list.append(ed)
    conn.close()
    total_exams = len(exams_list)
    active_exams = sum(1 for e in exams_list if e.get("active") == 1)
    inactive_exams = total_exams - active_exams
    total_questions = sum(int(e.get("question_count") or 0) for e in exams_list)
    classes = sorted({e.get("class") for e in exams_list if e.get("class")})

    return render_template(
        "teacher_exams_management.html",
        exams=exams_list,
        total_exams=total_exams,
        active_exams=active_exams,
        inactive_exams=inactive_exams,
        total_questions=total_questions,
        classes=classes,
    )


@teacher_bp.route("/teacher/exam/<int:exam_id>/questions")
def teacher_exam_quick_questions(exam_id):
    """One-click jump from an exam card directly to its question manager (auto-creates a default section if empty)."""
    if "teacher_id" not in session:
        if "admin_id" in session:
            return redirect(f"/admin/exam/{exam_id}/preview")
        return redirect("/")

    conn = get_db_connection()
    exam = conn.execute("SELECT * FROM exams WHERE id=?", (exam_id,)).fetchone() if has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), exam_id), "editor") else None

    if not exam:
        conn.close()
        return redirect("/teacher" if "teacher_id" in session else "/admin")

    first_section = conn.execute(
        "SELECT id FROM exam_sections WHERE exam_id=? ORDER BY section_order ASC, id ASC LIMIT 1",
        (exam_id,),
    ).fetchone()

    if not first_section:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO exam_sections (exam_id, section_name, section_order, questions_to_show, randomize, active) VALUES (?, ?, 1, 0, 1, 1)",
            (exam_id, f"{exam['subject_tag'] or 'General'} Questions"),
        )
        section_id = cur.lastrowid
        # Attach any orphan questions created via /teacher/add_exam to this default section
        conn.execute("UPDATE questions SET section_id=? WHERE exam_id=? AND section_id IS NULL", (section_id, exam_id))
        conn.commit()
    else:
        section_id = first_section["id"]

    conn.close()
    return redirect(f"/teacher/exam_section/{section_id}/questions")


@teacher_bp.route("/teacher/exam/<int:exam_id>/settings")
def teacher_exam_settings(exam_id):
    """Teacher view/edit exam settings (Admins use read-only exam preview)"""
    if "admin_id" in session and "teacher_id" not in session:
        return redirect(f"/admin/exam/{exam_id}/preview")
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    is_admin_viewer = False
    teacher_id = session.get("teacher_id")
    
    exam_access_role = teacher_exam_access(conn, int(teacher_id), exam_id)
    exam = conn.execute("SELECT * FROM exams WHERE id=?", (exam_id,)).fetchone() if has_exam_role(exam_access_role, "editor") else None
    
    if not exam:
        conn.close()
        return redirect("/teacher")
    
    # Get assigned classes for the dropdown
    teaching_classes = []
    specialisations_by_class = {}
    
    if is_admin_viewer:
        try:
            class_rows = conn.execute("SELECT name FROM classes ORDER BY display_order ASC, name ASC").fetchall()
            teaching_classes = [r["name"] for r in class_rows]
        except sqlite3.OperationalError:
            teaching_classes = [f"Grade {i}" for i in range(1, 13)]
        if exam["class"] and exam["class"] not in teaching_classes:
            teaching_classes.insert(0, exam["class"])
        for c in teaching_classes:
            specialisations_by_class[c] = ["General", "Science", "Art", "Commercial"]
    else:
        try:
            class_assignments = conn.execute("""
                SELECT DISTINCT class_name, specialisation 
                FROM teacher_class_assignments 
                WHERE teacher_id=?
                ORDER BY class_name
            """, (teacher_id,)).fetchall()
            
            if class_assignments:
                for ca in class_assignments:
                    if ca["class_name"] not in specialisations_by_class:
                        specialisations_by_class[ca["class_name"]] = []
                        teaching_classes.append(ca["class_name"])
                    specialisations_by_class[ca["class_name"]].append(ca["specialisation"])
        except sqlite3.OperationalError:
            pass
        if not teaching_classes and exam["class"]:
            teaching_classes = [exam["class"]]
            specialisations_by_class[exam["class"]] = [exam["specialisation_tag"] or "General"]
    
    # Get sections
    sections = conn.execute("""
        SELECT * FROM exam_sections 
        WHERE exam_id=? 
        ORDER BY section_order ASC, id ASC
    """, (exam_id,)).fetchall()

    # Auto-create a default section if none exist yet so teachers can add questions immediately
    if not sections:
        try:
            cur = conn.cursor()
            cur.execute(
                "INSERT INTO exam_sections (exam_id, section_name, section_order, questions_to_show, randomize, active) VALUES (?, ?, 1, 0, 1, 1)",
                (exam_id, f"{exam['subject_tag'] or 'General'} Questions"),
            )
            default_sec_id = cur.lastrowid
            conn.execute("UPDATE questions SET section_id=? WHERE exam_id=? AND section_id IS NULL", (default_sec_id, exam_id))
            conn.commit()
            sections = conn.execute(
                "SELECT * FROM exam_sections WHERE exam_id=? ORDER BY section_order ASC, id ASC",
                (exam_id,),
            ).fetchall()
        except sqlite3.OperationalError:
            pass
    
    sections_with_counts = []
    for section in sections:
        section_dict = dict(section)
        count = conn.execute(
            "SELECT COUNT(*) as count FROM questions WHERE section_id=?", 
            (section["id"],)
        ).fetchone()["count"]
        section_dict["question_count"] = count
        sections_with_counts.append(section_dict)
    
    from cognitara.services.subject_service import list_subjects
    try:
        active_subjects = list_subjects(conn, include_inactive=False)
        current_archived_subject = None
        exam_sid = exam["subject_id"] if "subject_id" in exam.keys() else None
        if exam_sid and not any(s["id"] == int(exam_sid) for s in active_subjects):
            all_subjs = list_subjects(conn, include_inactive=True)
            current_archived_subject = next((s for s in all_subjs if s["id"] == int(exam_sid)), None)
    except Exception:
        active_subjects = []
        current_archived_subject = None

    conn.close()
    
    return render_template("teacher_exam_settings.html",
                           exam=exam,
                           teaching_classes=teaching_classes,
                           specialisations_by_class=specialisations_by_class,
                           sections=sections_with_counts,
                           subjects=active_subjects,
                           current_archived_subject=current_archived_subject)


@teacher_bp.route("/teacher/exam/<int:exam_id>/settings", methods=["POST"])
def teacher_exam_settings_update(exam_id):
    """Teacher updates exam settings (Admins cannot edit regular exams)"""
    if "admin_id" in session and "teacher_id" not in session:
        return {"error": "Administrators have read-only access to exam content and settings."}, 403
    if "teacher_id" not in session:
        return {"error": "Unauthorized"}, 401
    
    conn = get_db_connection()
    is_admin_viewer = False
    exam_role = teacher_exam_access(conn, int(session["teacher_id"]), exam_id)
    exam = conn.execute("SELECT id, subject_id, subject_tag, active FROM exams WHERE id=?", (exam_id,)).fetchone() if has_exam_role(exam_role, "editor") else None
    if not exam:
        conn.close()
        return {"error": "Unauthorized"}, 403
    
    name = request.form.get("name")
    target_class = request.form.get("target_class")
    duration = max(1, int(request.form.get("duration", 60)))
    specialisation_tag = request.form.get("specialisation_tag", "General")
    raw_subject_tag = (request.form.get("subject_tag") or "").strip()
    raw_subject_id = request.form.get("subject_id")
    existing_subject_id = exam["subject_id"] if "subject_id" in exam.keys() else None

    from cognitara.services.subject_service import list_subjects, resolve_registered_subject
    registered_catalog = list_subjects(conn, include_inactive=False)
    has_custom_catalog = any(str(s.get("name") or "").strip().lower() != "general" for s in registered_catalog)
    resolved_subject = resolve_registered_subject(
        conn,
        raw_subject_tag or (exam["subject_tag"] or "General"),
        subject_id=int(raw_subject_id) if raw_subject_id and str(raw_subject_id).isdigit() else None,
        allow_archived_id=existing_subject_id,
    )
    if has_custom_catalog and not resolved_subject:
        conn.close()
        return {
            "success": False,
            "error": "Subject must be picked from the school's registered course catalog. Ask your Admin to add it in School Settings.",
        }, 400
    subject_tag = resolved_subject["name"] if resolved_subject else (raw_subject_tag or "General")
    subject_id = resolved_subject["id"] if resolved_subject else existing_subject_id

    try:
        school_setting_row = conn.execute("SELECT max_warnings FROM school_settings WHERE id=1").fetchone()
        max_warnings = int(school_setting_row["max_warnings"]) if school_setting_row and school_setting_row["max_warnings"] else 5
    except Exception:
        max_warnings = 5
    calculator_type = request.form.get("calculator_type", "none")
    cur_active = int(exam["active"] or 0)
    if "active" in request.form:
        active = 1 if str(request.form.get("active")).lower() in ("1", "true", "on", "yes") else 0
    else:
        active = cur_active if exam_role == "editor" else 0
    if exam_role == "editor" and active != cur_active:
        conn.close()
        return {"success": False, "error": "Editors cannot activate or deactivate an examination."}, 403
    from cognitara.services.question_balancer import normalize_balance_mode, normalize_mix
    diff_mode = normalize_balance_mode(request.form.get("difficulty_balance_mode", "balanced_auto"))
    mix_e, mix_m, mix_h = normalize_mix(
        request.form.get("difficulty_mix_easy", 30),
        request.form.get("difficulty_mix_medium", 50),
        request.form.get("difficulty_mix_hard", 20),
    )
    
    try:
        conn.execute("""
            UPDATE exams SET 
            name=?, class=?, duration=?, specialisation_tag=?, subject_tag=?, subject_id=?, max_warnings=?, calculator_type=?, active=?,
            difficulty_balance_mode=?, difficulty_mix_easy=?, difficulty_mix_medium=?, difficulty_mix_hard=?
            WHERE id=?
        """, (name, target_class, duration, specialisation_tag, subject_tag, subject_id, max_warnings, calculator_type, active, diff_mode, mix_e, mix_m, mix_h, exam_id))
    except sqlite3.OperationalError:
        conn.execute("""
            UPDATE exams SET 
            name=?, class=?, duration=?, specialisation_tag=?, subject_tag=?, active=?
            WHERE id=?
        """, (name, target_class, duration, specialisation_tag, subject_tag, active, exam_id))
    
    actor_role = "Admin" if is_admin_viewer else "Teacher"
    log_action(actor_role, session.get("username", actor_role), f"Updated exam settings for '{name}'", conn=conn)
    conn.commit()
    conn.close()
    
    return {"success": True, "message": "Exam settings saved successfully"}


@teacher_bp.route("/teacher/create_exam")
def teacher_create_exam():
    """Teacher creates a new exam - CE style settings page"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    teacher_id = session["teacher_id"]
    
    # Get teacher's assigned classes and specialisations
    teaching_classes = []
    specialisations_by_class = {}
    
    try:
        class_assignments = conn.execute("""
            SELECT DISTINCT class_name, specialisation 
            FROM teacher_class_assignments 
            WHERE teacher_id=?
            ORDER BY class_name
        """, (teacher_id,)).fetchall()
        
        if class_assignments:
            for ca in class_assignments:
                if ca["class_name"] not in specialisations_by_class:
                    specialisations_by_class[ca["class_name"]] = []
                    teaching_classes.append(ca["class_name"])
                specialisations_by_class[ca["class_name"]].append(ca["specialisation"])
        else:
            teacher = conn.execute("SELECT class FROM teachers WHERE id=?", (teacher_id,)).fetchone()
            if teacher and teacher["class"]:
                teaching_classes = [teacher["class"]]
                specialisations_by_class[teacher["class"]] = ["General"]
    except sqlite3.OperationalError:
        teacher = conn.execute("SELECT class FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        if teacher and teacher["class"]:
            teaching_classes = [teacher["class"]]
            specialisations_by_class[teacher["class"]] = ["General"]
    
    from cognitara.services.subject_service import list_subjects
    try:
        active_subjects = list_subjects(conn, include_inactive=False)
    except Exception:
        active_subjects = []

    conn.close()
    
    return render_template("teacher_create_exam.html",
                           teaching_classes=teaching_classes,
                           specialisations_by_class=specialisations_by_class,
                           subjects=active_subjects)


@teacher_bp.route("/teacher/create_exam", methods=["POST"])
def teacher_create_exam_post():
    """Handle exam creation and auto-provision a ready default section so teachers can add questions right away"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    teacher_id = session["teacher_id"]
    
    name = request.form.get("name")
    target_class = request.form.get("target_class")
    duration = max(1, int(request.form.get("duration", 60)))
    specialisation_tag = request.form.get("specialisation_tag", "General")
    raw_subject_tag = (request.form.get("subject_tag") or "").strip()
    raw_subject_id = request.form.get("subject_id")

    from cognitara.services.subject_service import list_subjects, resolve_registered_subject
    registered_catalog = list_subjects(conn, include_inactive=False)
    has_custom_catalog = any(str(s.get("name") or "").strip().lower() != "general" for s in registered_catalog)
    resolved_subject = resolve_registered_subject(
        conn,
        raw_subject_tag,
        subject_id=int(raw_subject_id) if raw_subject_id and str(raw_subject_id).isdigit() else None,
    )
    if has_custom_catalog and not resolved_subject:
        conn.close()
        return {
            "success": False,
            "error": "Subject must be picked from the school's registered course catalog. Ask your Admin to register it in School Settings.",
        }, 400
    subject_tag = resolved_subject["name"] if resolved_subject else (raw_subject_tag or "General")
    subject_id = resolved_subject["id"] if resolved_subject else None

    try:
        school_setting_row = conn.execute("SELECT max_warnings FROM school_settings WHERE id=1").fetchone()
        max_warnings = int(school_setting_row["max_warnings"]) if school_setting_row and school_setting_row["max_warnings"] else 5
    except Exception:
        max_warnings = 5
    calculator_type = request.form.get("calculator_type", "none")
    active = 1 if request.form.get("active") else 0
    
    # Verify teacher is authorized for this class/specialisation
    allowed = False
    try:
        allowed = conn.execute("""
            SELECT id FROM teacher_class_assignments 
            WHERE teacher_id=? AND class_name=? AND specialisation=?
        """, (teacher_id, target_class, specialisation_tag)).fetchone()
        
        if not allowed and specialisation_tag != "General":
            allowed = conn.execute("""
                SELECT id FROM teacher_class_assignments 
                WHERE teacher_id=? AND class_name=?
            """, (teacher_id, target_class)).fetchone()
        if not allowed:
            teacher_row = conn.execute("SELECT class FROM teachers WHERE id=?", (teacher_id,)).fetchone()
            allowed = teacher_row and teacher_row["class"] == target_class
    except sqlite3.OperationalError:
        teacher = conn.execute("SELECT class FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        allowed = teacher and teacher["class"] == target_class
    
    if not allowed:
        conn.close()
        return {"success": False, "error": "You are not authorized to create exams for this class/specialisation."}, 403
    
    try:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO exams (name, class, duration, teacher_id, subject_tag, subject_id, specialisation_tag, max_warnings, calculator_type, active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (name, target_class, duration, teacher_id, subject_tag, subject_id, specialisation_tag, max_warnings, calculator_type, active))
    except sqlite3.OperationalError:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO exams (name, class, duration, teacher_id, subject_tag, specialisation_tag, active)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (name, target_class, duration, teacher_id, subject_tag, specialisation_tag, active))
    
    exam_id = cursor.lastrowid

    # Auto-create a ready default section so teachers can immediately add questions
    try:
        conn.execute("""
            INSERT INTO exam_sections (exam_id, section_name, section_order, questions_to_show, randomize, active)
            VALUES (?, ?, 1, 0, 1, 1)
        """, (exam_id, f"{subject_tag or 'General'} Questions"))
    except sqlite3.OperationalError:
        pass
    
    log_action("Teacher", session["username"], f"Created exam '{name}' for {target_class}", conn=conn)
    
    conn.commit()
    conn.close()
    
    return {
        "success": True,
        "message": f"Exam '{name}' created successfully!",
        "redirect": f"/teacher/exam/{exam_id}/settings"
    }


@teacher_bp.route("/teacher/exam/<int:exam_id>/sections", methods=["POST"])
def add_exam_section(exam_id):
    """Add a new section to regular exam (teachers only)"""
    if "admin_id" in session and "teacher_id" not in session:
        return {"error": "Administrators cannot add or modify exam sections."}, 403
    if "teacher_id" not in session:
        return {"error": "Unauthorized"}, 401
    
    conn = get_db_connection()
    if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(exam_id)), "editor"):
        conn.close()
        return {"error": "Forbidden: You do not have permission to add sections to this exam."}, 403
    
    section_name = request.form.get("section_name")
    questions_to_show = int(request.form.get("questions_to_show", 0))
    randomize = int(request.form.get("randomize", 1))
    
    max_order = conn.execute(
        "SELECT COALESCE(MAX(section_order), 0) as max FROM exam_sections WHERE exam_id=?", 
        (exam_id,)
    ).fetchone()["max"]
    
    cursor = conn.execute("""
        INSERT INTO exam_sections (exam_id, section_name, questions_to_show, randomize, section_order)
        VALUES (?, ?, ?, ?, ?)
    """, (exam_id, section_name, questions_to_show, randomize, max_order + 1))
    
    section_id = cursor.lastrowid
    conn.commit()
    conn.close()
    
    return {
        "success": True,
        "message": f"Section '{section_name}' added successfully!",
        "section": {
            "id": section_id,
            "section_name": section_name,
            "questions_to_show": questions_to_show,
            "randomize": randomize
        }
    }


@teacher_bp.route("/teacher/exam_section/<int:section_id>/update", methods=["POST"])
def update_exam_section(section_id):
    """Update regular exam section"""
    if "teacher_id" not in session:
        return {"error": "Unauthorized"}, 401
    
    conn = get_db_connection()
    sec_row = conn.execute("SELECT exam_id FROM exam_sections WHERE id=?", (section_id,)).fetchone()
    if not sec_row:
        conn.close()
        return {"error": "Section not found"}, 404
    if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(sec_row["exam_id"])), "editor"):
        conn.close()
        return {"error": "Forbidden: You do not have permission to update sections on this exam."}, 403
    
    section_name = request.form.get("section_name")
    questions_to_show = int(request.form.get("questions_to_show", 0))
    randomize = int(request.form.get("randomize", 1))
    
    conn.execute("""
        UPDATE exam_sections SET 
        section_name=?, questions_to_show=?, randomize=?
        WHERE id=?
    """, (section_name, questions_to_show, randomize, section_id))
    
    conn.commit()
    conn.close()
    
    return {"success": True, "message": "Section updated successfully"}


@teacher_bp.route("/teacher/exam_section/<int:section_id>/delete", methods=["POST"])
def delete_exam_section(section_id):
    """Delete regular exam section and all its questions/groups"""
    if "teacher_id" not in session:
        return {"error": "Unauthorized"}, 401
    
    conn = get_db_connection()
    try:
        section = conn.execute("SELECT exam_id, section_name FROM exam_sections WHERE id=?", (section_id,)).fetchone()
        
        if section:
            if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(section["exam_id"])), "editor"):
                return {"error": "Forbidden: You do not have permission to delete sections on this exam."}, 403
            # 1. Delete student responses for questions in this section
            conn.execute("""
                DELETE FROM exam_question_responses 
                WHERE section_id=? OR question_id IN (SELECT id FROM questions WHERE section_id=?)
            """, (section_id, section_id))
            
            # 2. Delete questions in this section and their images
            questions = conn.execute("SELECT image FROM questions WHERE section_id=?", (section_id,)).fetchall()
            for q in questions:
                if q["image"] and q["image"] != "default.png":
                    img_path = get_upload_path(q["image"])
                    if os.path.exists(img_path):
                        try:
                            os.remove(img_path)
                        except Exception:
                            pass
            conn.execute("DELETE FROM questions WHERE section_id=?", (section_id,))
            
            # 3. Delete groups in this section and group images
            groups = conn.execute("SELECT group_image FROM exam_question_groups WHERE section_id=?", (section_id,)).fetchall()
            for g in groups:
                if g["group_image"] and g["group_image"] != "default.png":
                    img_path = get_upload_path(g["group_image"])
                    if os.path.exists(img_path):
                        try:
                            os.remove(img_path)
                        except Exception:
                            pass
            conn.execute("DELETE FROM exam_question_groups WHERE section_id=?", (section_id,))
            
            # 4. Delete the section
            conn.execute("DELETE FROM exam_sections WHERE id=?", (section_id,))
            conn.commit()
            
            return {"success": True, "message": f"Section '{section['section_name']}' deleted successfully"}
        return {"error": "Section not found"}, 404
    except Exception as e:
        conn.rollback()
        return {"error": str(e)}, 500
    finally:
        conn.close()


@teacher_bp.route("/teacher/exam_section/<int:section_id>/questions")
def exam_section_questions(section_id):
    """View/edit questions in a regular exam section (teachers only; admins use read-only preview)"""
    if "teacher_id" not in session and "admin_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    section = conn.execute("""
        SELECT s.*, e.teacher_id, e.name as exam_name
        FROM exam_sections s
        JOIN exams e ON s.exam_id = e.id
        WHERE s.id=?
    """, (section_id,)).fetchone()
    
    if not section:
        conn.close()
        return redirect("/teacher" if "teacher_id" in session else "/admin/exams-management")
    if "admin_id" in session and "teacher_id" not in session:
        exam_id = section["exam_id"]
        conn.close()
        return redirect(f"/admin/exam/{exam_id}/preview")
    if not has_exam_role(teacher_exam_access(conn, int(session.get("teacher_id") or 0), int(section["exam_id"])), "editor"):
        conn.close()
        return redirect("/teacher")
    
    questions = conn.execute("""
        SELECT * FROM questions 
        WHERE section_id=? 
        ORDER BY COALESCE(display_order, id)
    """, (section_id,)).fetchall()
    
    conn.close()
    
    return render_template("exam_questions.html", section=section, questions=questions)


@teacher_bp.route("/teacher/exam_section/<int:section_id>/questions", methods=["POST"])
def add_exam_question(section_id):
    """Add a question to regular exam section (teachers only)"""
    if "admin_id" in session and "teacher_id" not in session:
        return {"error": "Administrators cannot add or modify exam questions."}, 403
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    section = conn.execute("""
        SELECT s.exam_id, e.teacher_id
        FROM exam_sections s
        JOIN exams e ON s.exam_id = e.id
        WHERE s.id=?
    """, (section_id,)).fetchone()
    
    if not section:
        conn.close()
        return redirect("/teacher")
    if not has_exam_role(teacher_exam_access(conn, int(session.get("teacher_id") or 0), int(section["exam_id"])), "editor"):
        conn.close()
        if request.headers.get("X-Requested-With") == "XMLHttpRequest" or request.is_json:
            return jsonify({"error": "Access denied."}), 403
        return redirect("/teacher")
    
    exam_id = section["exam_id"]
    
    question_text = request.form.get("question")
    option1 = request.form.get("option1")
    option2 = request.form.get("option2")
    option3 = request.form.get("option3")
    option4 = request.form.get("option4")
    answer_index = request.form.get("answer")
    mandatory = 1 if request.form.get("mandatory") else 0
    explanation = request.form.get("explanation", "").strip()
    from cognitara.services.question_balancer import normalize_difficulty
    difficulty = normalize_difficulty(request.form.get("difficulty", "medium"))
    
    # Convert answer index to actual answer text
    if answer_index == "1":
        answer = option1
    elif answer_index == "2":
        answer = option2
    elif answer_index == "3":
        answer = option3
    elif answer_index == "4":
        answer = option4
    else:
        answer = answer_index
    
    file = request.files.get("image")
    image_filename = None
    if file and file.filename != "":
        cand = f"exam_{exam_id}_{section_id}_{int(datetime.now().timestamp())}.jpg"
        save_path = get_upload_path(cand)
        if compress_image(file, save_path):
            image_filename = cand
    
    # Get max display order
    max_order = conn.execute(
        "SELECT COALESCE(MAX(display_order), 0) as max FROM questions WHERE section_id=?", 
        (section_id,)
    ).fetchone()["max"]
    
    conn.execute("""
        INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order, explanation, difficulty)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (exam_id, section_id, question_text, option1, option2, option3, option4, answer, image_filename, mandatory, max_order + 1, explanation, difficulty))
    
    conn.commit()
    conn.close()
    
    return redirect(f"/teacher/exam_section/{section_id}/questions")


_LATEX_CMD_DOUBLE_BS_RE = re.compile(
    r"\\\\(frac|dfrac|tfrac|sqrt|ce|times|div|pm|mp|cdot|sum|int|lim|sin|cos|tan|sec|csc|cot|log|ln|pi|theta|alpha|beta|gamma|delta|lambda|mu|sigma|omega|infty|le|leq|ge|geq|ne|neq|approx|equiv|implies|Rightarrow|Leftarrow|rightarrow|leftarrow|leftrightarrow|to|left|right|text|mathbf|mathrm|vec|hat|bar|overline|underline|binom|begin|end|matrix|pmatrix|bmatrix|vmatrix|cases|quad|qquad|circ|angle|triangle|perp|parallel)"
)


def _normalize_csv_latex(val: str) -> str:
    if not val:
        return ""
    return _LATEX_CMD_DOUBLE_BS_RE.sub(r"\\\1", str(val))


@teacher_bp.route("/teacher/exam_section/<int:section_id>/import_csv", methods=["POST"])
def import_section_csv(section_id):
    """Import questions from AI-ready or standard CSV into an exam section (supports KaTeX formulas, code fences, and mandatory flags)."""
    if "teacher_id" not in session:
        return jsonify({"success": False, "error": "Unauthorized"}), 401

    if not validate_csrf():
        return jsonify({"success": False, "error": "Invalid CSRF token"}), 403

    conn = get_db_connection()
    section = conn.execute(
        "SELECT s.*, e.teacher_id, e.name as exam_name FROM exam_sections s JOIN exams e ON s.exam_id = e.id WHERE s.id=?",
        (section_id,),
    ).fetchone()
    if not section:
        conn.close()
        return jsonify({"success": False, "error": "Section not found"}), 404

    teacher_id = session["teacher_id"]
    if not has_exam_role(teacher_exam_access(conn, int(teacher_id), int(section["exam_id"])), "editor"):
        conn.close()
        return jsonify({"success": False, "error": "Unauthorized to modify this exam"}), 403

    exam_id = section["exam_id"]
    csv_file = request.files.get("csv_file") or request.files.get("file")
    csv_text = (request.form.get("csv_text") or "").strip()

    raw_data = ""
    if csv_text:
        raw_data = csv_text
    elif csv_file and csv_file.filename != "":
        try:
            raw_data = csv_file.read().decode("utf-8-sig", errors="replace")
        except Exception as e:
            conn.close()
            return jsonify({"success": False, "error": f"Failed to read CSV file: {str(e)}"}), 400
    else:
        conn.close()
        return jsonify({"success": False, "error": "Please upload a CSV file or paste CSV rows."}), 400

    parsed_sections = _parse_exam_csv_to_sections(raw_data)
    parsed_questions = [q for sec in parsed_sections for q in sec.get("questions", [])]
    if not parsed_questions:
        conn.close()
        return jsonify({
            "success": False,
            "error": "No valid questions detected. Ensure each row has question, option_a, option_b, option_c, option_d, and correct_answer.",
        }), 400

    max_order_res = conn.execute(
        "SELECT COALESCE(MAX(display_order), 0) as max FROM questions WHERE section_id=?",
        (section_id,),
    ).fetchone()
    current_order = max_order_res["max"] if max_order_res else 0

    inserted_count = 0
    for q in parsed_questions:
        q_text = _normalize_csv_latex(q.get("text", "")).strip()
        if not q_text:
            continue
        opt1 = _normalize_csv_latex(q.get("opt1", "")).strip()
        opt2 = _normalize_csv_latex(q.get("opt2", "")).strip()
        opt3 = _normalize_csv_latex(q.get("opt3", "")).strip()
        opt4 = _normalize_csv_latex(q.get("opt4", "")).strip()
        explanation = _normalize_csv_latex(q.get("explanation", "")).strip()
        mandatory_flag = 1 if q.get("mandatory") else 0

        ans_num = int(q.get("answer") or 1)
        opts_by_num = {1: opt1, 2: opt2, 3: opt3, 4: opt4}
        answer = opts_by_num.get(ans_num) or opt1

        current_order += 1
        conn.execute(
            """
            INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, mandatory, display_order, explanation)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (exam_id, section_id, q_text, opt1, opt2, opt3, opt4, answer, mandatory_flag, current_order, explanation),
        )
        inserted_count += 1

    log_action(
        "Teacher",
        session["username"],
        f"Imported {inserted_count} questions via CSV into '{section['exam_name']}' - '{section['section_name']}'",
        conn=conn,
    )
    conn.commit()
    conn.close()

    return jsonify({
        "success": True,
        "count": inserted_count,
        "message": f"Successfully imported {inserted_count} question{'s' if inserted_count != 1 else ''} into {section['section_name']}.",
    })


def _save_data_url_question_image(data_url: str, prefix: str) -> str | None:
    if not data_url or not isinstance(data_url, str) or not data_url.startswith("data:image/"):
        return None
    try:
        import base64
        import io
        from PIL import Image

        header, _, b64_part = data_url.partition(",")
        if not b64_part:
            return None
        raw = base64.b64decode(b64_part)
        if len(raw) < 32 or len(raw) > 8 * 1024 * 1024:
            return None
        ext = "png" if "image/png" in header.lower() else "jpg"
        filename = f"{prefix}_{int(datetime.now().timestamp())}_{os.urandom(3).hex()}.{ext}"
        save_path = get_upload_path(filename)
        with Image.open(io.BytesIO(raw)) as img:
            if max(img.size) > 1280:
                img.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
            if ext == "png":
                img.convert("RGBA").save(save_path, format="PNG", optimize=True)
            else:
                img.convert("RGB").save(save_path, format="JPEG", quality=85, optimize=True)
        return filename
    except Exception:
        return None


def _get_offline_ai_context(conn):
    """Load optional School BYOK key, local Ed25519/trial licence lease envelope, and active Cloud Bearer token."""
    import time as _time
    from flask import current_app
    from cognitara.services.document_parser import decrypt_local_api_key

    byok_provider = ""
    byok_key = ""
    byok_model = ""
    try:
        row = conn.execute("SELECT * FROM school_settings WHERE id = 1").fetchone()
        if row:
            d = dict(row)
            byok_provider = str(d.get("ai_provider") or "").strip().lower()
            byok_key = decrypt_local_api_key(str(d.get("ai_api_key_enc") or ""), str(current_app.secret_key or ""))
            byok_model = str(d.get("ai_model_override") or "").strip()
    except Exception:
        pass

    lease_b64 = ""
    try:
        import base64
        from cognitara.security.license_guard import get_license_guard

        guard = get_license_guard()
        fp = guard.get_fingerprint()
        hwid_hash = str((fp or {}).get("hwid_hash") or "").strip()
        st = None
        if hwid_hash:
            try:
                res = guard.vault.load_and_reconcile(
                    hwid_hash,
                    now_utc=int(_time.time()),
                    current_fp=fp,
                )
                if isinstance(res, dict) and isinstance(res.get("state"), dict):
                    st = res["state"]
            except Exception:
                st = None
            if not isinstance(st, dict) or not st.get("signed_lease"):
                try:
                    anchor_a, _err_a = guard.vault.read_anchor_a(hwid_hash, current_fp=fp)
                    if isinstance(anchor_a, dict) and anchor_a.get("signed_lease"):
                        st = anchor_a
                except Exception:
                    pass
        signed_lease = st.get("signed_lease") if isinstance(st, dict) else None
        if isinstance(signed_lease, dict) and isinstance(signed_lease.get("payload"), dict):
            has_sig = bool(signed_lease.get("ed25519_sig") or signed_lease.get("trial_mac"))
            if has_sig:
                lease_b64 = base64.urlsafe_b64encode(
                    json.dumps(signed_lease, separators=(",", ":")).encode("utf-8")
                ).decode("ascii")
    except Exception:
        pass

    cloud_bearer = (os.environ.get("COGNITARA_CLOUD_BEARER") or "").strip()
    raw_cloud = (os.environ.get("COGNITARA_CLOUD_URL") or "https://cognitara.net").strip().rstrip("/")
    if raw_cloud.lower().startswith("https://www.cognitara.net") or raw_cloud.lower().startswith("http://www.cognitara.net"):
        raw_cloud = "https://cognitara.net"
    cloud_base = raw_cloud or "https://cognitara.net"
    return {
        "byok_provider": byok_provider,
        "byok_key": byok_key,
        "byok_model": byok_model,
        "lease_b64": lease_b64,
        "cloud_bearer": cloud_bearer,
        "cloud_base": cloud_base,
    }


@teacher_bp.route("/teacher/api/parse_document", methods=["POST"])
def api_parse_document():
    """
    Parse any teacher exam document (Word .docx, Excel .xlsx, CSV, TXT, RTF, PDF text/images,
    or phone photo) into structured CogniTara MCQ questions.
    Layer 1 runs 100% locally offline at $0; Layer 2 triggers free AI rescue only for
    scanned PDFs, photos, messy layouts, or explicit AI Clean-Up requests.
    """
    if "teacher_id" not in session and "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    from cognitara.services.document_parser import (
        call_byok_provider_directly,
        call_cloud_ai_rescue_proxy,
        parse_exam_text,
        parse_uploaded_file_locally,
    )

    use_ai_requested = False
    instruction_hint = ""
    default_section = "Section A"
    local_res = None
    images_for_ai = []
    raw_text_for_ai = ""
    filename = ""

    if request.is_json:
        body = request.get_json(silent=True) or {}
        raw_text = str(body.get("text") or "")
        images_for_ai = [img for img in (body.get("images") or []) if isinstance(img, str) and img.startswith("data:image/")][:6]
        filename = str(body.get("filename") or "document.txt")
        default_section = str(body.get("default_section") or "Section A").strip() or "Section A"
        use_ai_requested = bool(body.get("use_ai"))
        instruction_hint = str(body.get("instruction_hint") or "").strip()[:300]

        if raw_text.strip():
            # Check CSV format first if user pasted CSV
            local_res = parse_uploaded_file_locally(
                filename if filename.lower().endswith(".csv") else "pasted.txt",
                raw_text.encode("utf-8"),
                default_section=default_section,
            )
            if filename.lower().endswith(".pdf"):
                local_res["source_mode"] = "local_pdf"
            raw_text_for_ai = raw_text[:24000]
        elif images_for_ai:
            local_res = {
                "questions": [],
                "sections": [default_section],
                "confidence": 0,
                "needs_ai_rescue": True,
                "missing_answers_count": 0,
                "raw_text": "",
                "source_mode": "scan_needs_ai",
            }
        else:
            return jsonify({"ok": False, "message": "Upload a document or paste question text first."}), 400
    else:
        up_file = request.files.get("file") or request.files.get("document")
        use_ai_requested = str(request.form.get("use_ai") or "").lower() in ("1", "true", "yes")
        instruction_hint = str(request.form.get("instruction_hint") or "").strip()[:300]
        default_section = str(request.form.get("default_section") or "Section A").strip() or "Section A"
        if not up_file or not up_file.filename:
            return jsonify({"ok": False, "message": "Please select a file to upload."}), 400
        filename = up_file.filename
        file_bytes = up_file.read()
        if not file_bytes:
            return jsonify({"ok": False, "message": "Uploaded file is empty."}), 400
        if len(file_bytes) > 25 * 1024 * 1024:
            return jsonify({"ok": False, "message": "File is too large (max 25 MB)."}), 400
        try:
            local_res = parse_uploaded_file_locally(filename, file_bytes, default_section=default_section)
        except ValueError as ve:
            return jsonify({"ok": False, "message": str(ve)}), 400
        except Exception as exc:
            return jsonify({"ok": False, "message": f"Could not read document: {str(exc)}"}), 400
        raw_text_for_ai = str(local_res.get("raw_text") or "")[:24000]
        images_for_ai = list(local_res.get("images") or [])[:6]

    questions = list(local_res.get("questions") or [])
    confidence = int(local_res.get("confidence") or 0)
    needs_ai = bool(local_res.get("needs_ai_rescue"))
    source_mode = str(local_res.get("source_mode") or "local_text")
    ai_used = False
    ai_provider = ""
    ai_model = ""
    ai_error = ""

    should_run_ai = use_ai_requested or (needs_ai and (bool(raw_text_for_ai.strip()) or bool(images_for_ai)))
    if should_run_ai:
        conn = get_db_connection()
        ai_ctx = _get_offline_ai_context(conn)
        conn.close()

        ai_questions = []
        has_cloud_auth = bool(ai_ctx.get("lease_b64") or ai_ctx.get("cloud_bearer"))
        try:
            if ai_ctx["byok_provider"] and ai_ctx["byok_key"]:
                try:
                    ai_res = call_byok_provider_directly(
                        provider=ai_ctx["byok_provider"],
                        api_key=ai_ctx["byok_key"],
                        raw_text=raw_text_for_ai,
                        images=images_for_ai,
                        model_override=ai_ctx["byok_model"],
                        instruction_hint=instruction_hint,
                    )
                    ai_questions = list(ai_res.get("questions") or [])
                    ai_provider = str(ai_res.get("provider") or ai_ctx["byok_provider"]) + " (School Key)"
                    ai_model = str(ai_res.get("model") or "")
                except Exception:
                    if not has_cloud_auth:
                        raise
                    ai_res = call_cloud_ai_rescue_proxy(
                        cloud_base_url=ai_ctx["cloud_base"],
                        lease_token=ai_ctx["lease_b64"],
                        raw_text=raw_text_for_ai,
                        images=images_for_ai,
                        instruction_hint=instruction_hint,
                        cloud_bearer=ai_ctx.get("cloud_bearer", ""),
                    )
                    ai_questions = list(ai_res.get("questions") or [])
                    ai_provider = str(ai_res.get("provider") or "cloud_ai")
                    ai_model = str(ai_res.get("model") or "")
            elif has_cloud_auth:
                ai_res = call_cloud_ai_rescue_proxy(
                    cloud_base_url=ai_ctx["cloud_base"],
                    lease_token=ai_ctx["lease_b64"],
                    raw_text=raw_text_for_ai,
                    images=images_for_ai,
                    instruction_hint=instruction_hint,
                    cloud_bearer=ai_ctx.get("cloud_bearer", ""),
                )
                ai_questions = list(ai_res.get("questions") or [])
                ai_provider = str(ai_res.get("provider") or "cloud_ai")
                ai_model = str(ai_res.get("model") or "")
            else:
                ai_error = (
                    "Offline mode: connect to the internet with an active licence or CogniTara Cloud sign-in, "
                    "or add a free School AI key in Admin -> School Settings to scan photos and unstructured PDFs."
                )
        except Exception as exc:
            ai_error = str(exc)

        if ai_questions:
            # Preserve any locally extracted diagrams from .docx if question counts match
            if questions and any(q.get("image_data") for q in questions):
                for i, aq in enumerate(ai_questions):
                    if i < len(questions) and questions[i].get("image_data") and not aq.get("image_data"):
                        aq["image_data"] = questions[i]["image_data"]
            questions = ai_questions
            confidence = 95
            ai_used = True
            source_mode = "ai_rescue"

    sections_out = []
    for q in questions:
        sec = str(q.get("section") or default_section).strip() or default_section
        q["section"] = sec
        if sec not in sections_out:
            sections_out.append(sec)

    return jsonify({
        "ok": True,
        "filename": filename,
        "questions": questions,
        "sections": sections_out or [default_section],
        "confidence": confidence,
        "source_mode": source_mode,
        "ai_used": ai_used,
        "ai_provider": ai_provider,
        "ai_model": ai_model,
        "ai_error": ai_error,
        "missing_answers_count": sum(1 for q in questions if not q.get("answer_detected", True)),
        "diagrams_count": sum(1 for q in questions if q.get("image_data")),
        "raw_text": raw_text_for_ai,
    })


@teacher_bp.route("/teacher/exam_section/<int:section_id>/import_questions_json", methods=["POST"])
def import_section_questions_json(section_id):
    """Bulk-import reviewed & edited questions (including extracted diagrams) directly into a section."""
    if "teacher_id" not in session:
        return jsonify({"success": False, "error": "Unauthorized"}), 401

    conn = get_db_connection()
    section = conn.execute(
        """
        SELECT s.*, e.teacher_id, e.name as exam_name
        FROM exam_sections s
        JOIN exams e ON s.exam_id = e.id
        WHERE s.id = ?
        """,
        (section_id,),
    ).fetchone()
    if not section:
        conn.close()
        return jsonify({"success": False, "error": "Section not found"}), 404

    teacher_id = session["teacher_id"]
    if not has_exam_role(teacher_exam_access(conn, int(teacher_id), int(section["exam_id"])), "editor"):
        conn.close()
        return jsonify({"success": False, "error": "Unauthorized to modify this exam"}), 403

    body = request.get_json(silent=True) or {}
    items = body.get("questions") if isinstance(body, dict) else None
    if not isinstance(items, list) or not items:
        conn.close()
        return jsonify({"success": False, "error": "No questions provided to import."}), 400

    from cognitara.services.document_parser import resolve_answer_letter

    exam_id = section["exam_id"]
    max_order_res = conn.execute(
        "SELECT COALESCE(MAX(display_order), 0) as max FROM questions WHERE section_id=?",
        (section_id,),
    ).fetchone()
    current_order = max_order_res["max"] if max_order_res else 0

    inserted_count = 0
    for q in items:
        if not isinstance(q, dict):
            continue
        q_text = _normalize_csv_latex(str(q.get("question") or q.get("text") or "")).strip()
        opt1 = _normalize_csv_latex(str(q.get("option1") or q.get("opt1") or "")).strip()
        opt2 = _normalize_csv_latex(str(q.get("option2") or q.get("opt2") or "")).strip()
        opt3 = _normalize_csv_latex(str(q.get("option3") or q.get("opt3") or "")).strip()
        opt4 = _normalize_csv_latex(str(q.get("option4") or q.get("opt4") or "")).strip()
        explanation = _normalize_csv_latex(str(q.get("explanation") or "")).strip()
        mandatory_flag = 1 if q.get("mandatory") else 0
        if not q_text or (not opt1 and not opt2):
            continue

        ans_letter = resolve_answer_letter(str(q.get("answer") or "A"), opt1, opt2, opt3, opt4) or "A"
        ans_map = {"A": opt1, "B": opt2, "C": opt3, "D": opt4}
        answer_text = ans_map.get(ans_letter) or opt1

        image_filename = _save_data_url_question_image(
            str(q.get("image_data") or ""),
            f"exam_{exam_id}_{section_id}_doc",
        )

        current_order += 1
        conn.execute(
            """
            INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order, explanation)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (exam_id, section_id, q_text, opt1, opt2, opt3, opt4, answer_text, image_filename, mandatory_flag, current_order, explanation),
        )
        inserted_count += 1

    if inserted_count == 0:
        conn.close()
        return jsonify({"success": False, "error": "No valid questions with options found to import."}), 400

    log_action(
        "Teacher",
        session["username"],
        f"Imported {inserted_count} questions via Smart Document Importer into '{section['exam_name']}' - '{section['section_name']}'",
        conn=conn,
    )
    conn.commit()
    conn.close()

    return jsonify({
        "success": True,
        "count": inserted_count,
        "message": f"Successfully added {inserted_count} question{'s' if inserted_count != 1 else ''} into {section['section_name']}.",
    })


@teacher_bp.route("/teacher/api/ai_copilot_questions", methods=["POST"])
def api_ai_copilot_questions():
    """
    Hybrid AI Question Copilot endpoint for Offline Studio.
    Executes deterministic commands locally in <5 ms at $0 quota, and routes semantic
    instructions (answer auditing, rewriting, LaTeX cleanup, generating new questions)
    to School BYOK direct or CogniTara Cloud proxy.
    """
    if "teacher_id" not in session and "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    body = request.get_json(silent=True) or {}
    prompt = str(body.get("prompt") or "").strip()[:1200]
    raw_questions = body.get("questions") if isinstance(body.get("questions"), list) else []
    context = body.get("context") if isinstance(body.get("context"), dict) else {}

    if not prompt:
        return jsonify({"ok": False, "message": "Enter an instruction for the AI Copilot."}), 400

    from cognitara.services.ai_question_copilot import run_question_copilot

    conn = get_db_connection()
    ai_ctx = _get_offline_ai_context(conn)
    conn.close()

    try:
        result = run_question_copilot(
            prompt=prompt,
            raw_questions=raw_questions,
            ai_ctx=ai_ctx,
            context=context,
        )
        return jsonify(result)
    except ValueError as ve:
        return jsonify({"ok": False, "message": str(ve)}), 400
    except Exception as exc:
        return jsonify({"ok": False, "message": f"AI Copilot could not finish: {str(exc)}"}), 502


@teacher_bp.route("/teacher/exam_section/<int:section_id>/questions_json", methods=["GET"])
def section_questions_json(section_id):
    """Return live saved questions for a section in clean JSON for the AI Question Copilot."""
    if "teacher_id" not in session and "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    conn = get_db_connection()
    section = conn.execute(
        """
        SELECT s.*, e.teacher_id, e.name as exam_name
        FROM exam_sections s
        JOIN exams e ON s.exam_id = e.id
        WHERE s.id = ?
        """,
        (section_id,),
    ).fetchone()
    if not section:
        conn.close()
        return jsonify({"ok": False, "message": "Section not found."}), 404

    if "teacher_id" in session and "admin_id" not in session:
        if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(section["exam_id"])), "editor"):
            conn.close()
            return jsonify({"ok": False, "message": "Unauthorized to view this exam."}), 403

    rows = conn.execute(
        """
        SELECT id, question, option1, option2, option3, option4, answer, explanation, image, mandatory, display_order
        FROM questions
        WHERE section_id = ?
        ORDER BY display_order ASC, id ASC
        """,
        (section_id,),
    ).fetchall()
    conn.close()

    from cognitara.services.ai_question_copilot import resolve_stored_answer_letter

    items = []
    for idx, r in enumerate(rows, start=1):
        o1 = str(r["option1"] or "")
        o2 = str(r["option2"] or "")
        o3 = str(r["option3"] or "")
        o4 = str(r["option4"] or "")
        ans_letter = resolve_stored_answer_letter(str(r["answer"] or ""), o1, o2, o3, o4)
        items.append({
            "index": idx,
            "id": r["id"],
            "section": section["section_name"],
            "question": str(r["question"] or ""),
            "option1": o1,
            "option2": o2,
            "option3": o3,
            "option4": o4,
            "answer": ans_letter,
            "explanation": str(r["explanation"] or ""),
            "mandatory": bool(r["mandatory"]),
            "image": str(r["image"] or ""),
            "has_image": bool(r["image"]),
            "display_order": r["display_order"] or idx,
        })

    return jsonify({
        "ok": True,
        "section_id": section_id,
        "section_name": section["section_name"],
        "exam_name": section["exam_name"],
        "questions": items,
    })


@teacher_bp.route("/teacher/exam_section/<int:section_id>/apply_ai_ops", methods=["POST"])
def apply_section_ai_ops(section_id):
    """
    Atomically apply reviewed AI Copilot operations (updates, removals, additions) or
    an Undo restore payload onto a saved exam section while preserving all attached diagrams.
    """
    if "teacher_id" not in session and "admin_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401

    conn = get_db_connection()
    section = conn.execute(
        """
        SELECT s.*, e.teacher_id, e.name as exam_name
        FROM exam_sections s
        JOIN exams e ON s.exam_id = e.id
        WHERE s.id = ?
        """,
        (section_id,),
    ).fetchone()
    if not section:
        conn.close()
        return jsonify({"ok": False, "message": "Section not found."}), 404

    if "teacher_id" in session and "admin_id" not in session:
        if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(section["exam_id"])), "editor"):
            conn.close()
            return jsonify({"ok": False, "message": "Unauthorized to modify this exam."}), 403

    body = request.get_json(silent=True) or {}
    exam_id = section["exam_id"]
    actor_role = "Admin" if "admin_id" in session and "teacher_id" not in session else "Teacher"
    actor_name = session.get("username") or "Teacher"

    # Undo restore mode (requires valid server-generated HMAC signature)
    import hmac as _hmac
    import hashlib as _hashlib
    from flask import current_app as _current_app

    def _sign_section_undo(sec_id: int, del_ids: list, rest_rows: list) -> str:
        secret_bytes = str(_current_app.secret_key or "cognitara-fallback-undo").encode("utf-8")
        canonical = json.dumps(
            {"section_id": int(sec_id), "delete_ids": del_ids, "restore_rows": rest_rows},
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
        return _hmac.new(secret_bytes, canonical, _hashlib.sha256).hexdigest()

    undo_restore = body.get("undo_restore")
    if isinstance(undo_restore, dict):
        delete_ids = [int(x) for x in (undo_restore.get("delete_ids") or []) if str(x).isdigit()]
        restore_rows = undo_restore.get("restore_rows") if isinstance(undo_restore.get("restore_rows"), list) else []
        provided_sig = str(undo_restore.get("undo_sig") or "").strip()
        expected_sig = _sign_section_undo(section_id, delete_ids, restore_rows)
        if not provided_sig or not _hmac.compare_digest(provided_sig, expected_sig):
            conn.close()
            return jsonify({"ok": False, "message": "Invalid or expired undo token."}), 403

        has_eqr = conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='exam_question_responses'").fetchone() is not None
        for qid in delete_ids:
            if has_eqr:
                conn.execute("DELETE FROM exam_question_responses WHERE question_id = ?", (qid,))
            conn.execute("DELETE FROM questions WHERE id = ? AND section_id = ?", (qid, section_id))

        for row in restore_rows:
            if not isinstance(row, dict):
                continue
            qid = row.get("id")
            raw_img = row.get("image")
            safe_img = os.path.basename(str(raw_img).strip()) if raw_img and not any(sep in str(raw_img) for sep in ("/", "\\", "..")) else None
            exists = conn.execute(
                "SELECT id FROM questions WHERE id = ? AND section_id = ?",
                (qid, section_id),
            ).fetchone() if qid is not None else None
            if exists:
                conn.execute(
                    """
                    UPDATE questions
                    SET question = ?, option1 = ?, option2 = ?, option3 = ?, option4 = ?,
                        answer = ?, explanation = ?, image = ?, mandatory = ?, display_order = ?
                    WHERE id = ? AND section_id = ?
                    """,
                    (
                        str(row.get("question") or ""),
                        str(row.get("option1") or ""),
                        str(row.get("option2") or ""),
                        str(row.get("option3") or ""),
                        str(row.get("option4") or ""),
                        str(row.get("answer") or ""),
                        str(row.get("explanation") or ""),
                        safe_img,
                        1 if row.get("mandatory") else 0,
                        int(row.get("display_order") or 0),
                        qid,
                        section_id,
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order, explanation)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        exam_id,
                        section_id,
                        str(row.get("question") or ""),
                        str(row.get("option1") or ""),
                        str(row.get("option2") or ""),
                        str(row.get("option3") or ""),
                        str(row.get("option4") or ""),
                        str(row.get("answer") or ""),
                        safe_img,
                        1 if row.get("mandatory") else 0,
                        int(row.get("display_order") or 0),
                        str(row.get("explanation") or ""),
                    ),
                )

        log_action(actor_role, actor_name, f"Undid last AI Copilot changes on '{section['exam_name']}' - '{section['section_name']}'", conn=conn)
        conn.commit()
        conn.close()
        return jsonify({"ok": True, "undone": True, "message": "Reverted last AI Copilot changes."})

    from cognitara.services.ai_question_copilot import resolve_stored_answer_letter
    from cognitara.services.document_parser import resolve_answer_letter
    from cognitara.services.question_balancer import normalize_difficulty

    q_cols = {r["name"] for r in conn.execute("PRAGMA table_info(questions)").fetchall()}
    has_difficulty_col = "difficulty" in q_cols

    updates = body.get("updates") if isinstance(body.get("updates"), list) else []
    remove_ids = body.get("remove_ids") if isinstance(body.get("remove_ids"), list) else []
    additions = body.get("additions") if isinstance(body.get("additions"), list) else []

    diff_sel = ", difficulty" if has_difficulty_col else ""
    existing_rows = conn.execute(
        f"""
        SELECT id, question, option1, option2, option3, option4, answer, explanation, image, mandatory, display_order{diff_sel}
        FROM questions
        WHERE section_id = ?
        ORDER BY display_order ASC, id ASC
        """,
        (section_id,),
    ).fetchall()
    by_id = {int(r["id"]): dict(r) for r in existing_rows}

    restore_rows = []
    captured_restore_ids = set()

    def _capture_before(qid):
        if qid in by_id and qid not in captured_restore_ids:
            captured_restore_ids.add(qid)
            restore_rows.append(dict(by_id[qid]))

    removed_count = 0
    removed_set = set()
    has_eqr = conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='exam_question_responses'").fetchone() is not None
    for raw_id in remove_ids:
        try:
            qid = int(raw_id)
        except Exception:
            continue
        if qid in by_id and qid not in removed_set:
            _capture_before(qid)
            if has_eqr:
                conn.execute("DELETE FROM exam_question_responses WHERE question_id = ?", (qid,))
            conn.execute("DELETE FROM questions WHERE id = ? AND section_id = ?", (qid, section_id))
            removed_set.add(qid)
            removed_count += 1

    updated_count = 0
    for upd in updates:
        if not isinstance(upd, dict):
            continue
        try:
            qid = int(upd.get("id"))
        except Exception:
            continue
        if qid not in by_id or qid in removed_set:
            continue
        patch = upd.get("patch") if isinstance(upd.get("patch"), dict) else upd
        row = by_id[qid]
        _capture_before(qid)

        old_o1 = str(row["option1"] or "")
        old_o2 = str(row["option2"] or "")
        old_o3 = str(row["option3"] or "")
        old_o4 = str(row["option4"] or "")
        old_letter = resolve_stored_answer_letter(str(row["answer"] or ""), old_o1, old_o2, old_o3, old_o4)

        new_q = _normalize_csv_latex(str(patch["question"])).strip() if "question" in patch and str(patch["question"] or "").strip() else str(row["question"] or "")
        new_o1 = _normalize_csv_latex(str(patch["option1"])).strip() if "option1" in patch and str(patch["option1"] or "").strip() else old_o1
        new_o2 = _normalize_csv_latex(str(patch["option2"])).strip() if "option2" in patch and str(patch["option2"] or "").strip() else old_o2
        new_o3 = _normalize_csv_latex(str(patch["option3"])).strip() if "option3" in patch else old_o3
        new_o4 = _normalize_csv_latex(str(patch["option4"])).strip() if "option4" in patch else old_o4
        new_exp = _normalize_csv_latex(str(patch["explanation"] or "")).strip() if "explanation" in patch else str(row["explanation"] or "")
        new_mand = (1 if patch["mandatory"] else 0) if "mandatory" in patch else (1 if row["mandatory"] else 0)

        if "answer" in patch:
            new_letter = resolve_answer_letter(str(patch["answer"] or ""), new_o1, new_o2, new_o3, new_o4) or old_letter
        else:
            new_letter = old_letter
        ans_map = {"A": new_o1, "B": new_o2, "C": new_o3, "D": new_o4}
        new_ans_text = ans_map.get(new_letter) or new_o1

        # Image column is intentionally preserved untouched!
        if has_difficulty_col and "difficulty" in patch:
            new_diff = normalize_difficulty(patch.get("difficulty", row.get("difficulty") or "medium"))
            conn.execute(
                """
                UPDATE questions
                SET question = ?, option1 = ?, option2 = ?, option3 = ?, option4 = ?,
                    answer = ?, explanation = ?, mandatory = ?, difficulty = ?
                WHERE id = ? AND section_id = ?
                """,
                (new_q, new_o1, new_o2, new_o3, new_o4, new_ans_text, new_exp, new_mand, new_diff, qid, section_id),
            )
        else:
            conn.execute(
                """
                UPDATE questions
                SET question = ?, option1 = ?, option2 = ?, option3 = ?, option4 = ?,
                    answer = ?, explanation = ?, mandatory = ?
                WHERE id = ? AND section_id = ?
                """,
                (new_q, new_o1, new_o2, new_o3, new_o4, new_ans_text, new_exp, new_mand, qid, section_id),
            )
        updated_count += 1

    max_order_row = conn.execute(
        "SELECT COALESCE(MAX(display_order), 0) as max FROM questions WHERE section_id = ?",
        (section_id,),
    ).fetchone()
    current_order = int(max_order_row["max"] or 0) if max_order_row else 0
    added_ids = []
    for item in additions:
        if not isinstance(item, dict):
            continue
        q_txt = _normalize_csv_latex(str(item.get("question") or "")).strip()
        o1 = _normalize_csv_latex(str(item.get("option1") or "")).strip()
        o2 = _normalize_csv_latex(str(item.get("option2") or "")).strip()
        o3 = _normalize_csv_latex(str(item.get("option3") or "")).strip()
        o4 = _normalize_csv_latex(str(item.get("option4") or "")).strip()
        if not q_txt or (not o1 and not o2):
            continue
        exp = _normalize_csv_latex(str(item.get("explanation") or "")).strip()
        mand = 1 if item.get("mandatory") else 0
        diff = normalize_difficulty(item.get("difficulty", "medium"))
        ans_letter = resolve_answer_letter(str(item.get("answer") or "A"), o1, o2, o3, o4) or "A"
        ans_text = {"A": o1, "B": o2, "C": o3, "D": o4}.get(ans_letter) or o1
        img_name = _save_data_url_question_image(
            str(item.get("image_data") or ""),
            f"exam_{exam_id}_{section_id}_ai",
        )
        current_order += 1
        if has_difficulty_col:
            cur = conn.execute(
                """
                INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order, explanation, difficulty)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (exam_id, section_id, q_txt, o1, o2, o3, o4, ans_text, img_name, mand, current_order, exp, diff),
            )
        else:
            cur = conn.execute(
                """
                INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order, explanation)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (exam_id, section_id, q_txt, o1, o2, o3, o4, ans_text, img_name, mand, current_order, exp),
            )
        if cur.lastrowid:
            added_ids.append(int(cur.lastrowid))

    log_action(
        actor_role,
        actor_name,
        f"Applied AI Copilot changes ({updated_count} updated, {removed_count} removed, {len(added_ids)} added) on '{section['exam_name']}' - '{section['section_name']}'",
        conn=conn,
    )
    conn.commit()
    conn.close()

    undo_sig = _sign_section_undo(section_id, added_ids, restore_rows)
    return jsonify({
        "ok": True,
        "updated": updated_count,
        "removed": removed_count,
        "added": len(added_ids),
        "added_ids": added_ids,
        "undo_payload": {
            "restore_rows": restore_rows,
            "delete_ids": added_ids,
            "undo_sig": undo_sig,
        },
        "message": f"Applied {updated_count} update{'s' if updated_count != 1 else ''}, {removed_count} removal{'s' if removed_count != 1 else ''}, {len(added_ids)} addition{'s' if len(added_ids) != 1 else ''}.",
    })


@teacher_bp.route("/teacher/exam_question/<int:question_id>/edit", methods=["GET", "POST"])
def edit_exam_question(question_id):
    """Edit a regular exam question"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    question = conn.execute("SELECT * FROM questions WHERE id=?", (question_id,)).fetchone()
    
    if not question:
        conn.close()
        return redirect("/teacher")
    if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(question["exam_id"])), "editor"):
        conn.close()
        return "Forbidden: You do not have permission to edit questions on this exam.", 403
    
    if request.method == "POST":
        question_text = request.form.get("question")
        option1 = request.form.get("option1")
        option2 = request.form.get("option2")
        option3 = request.form.get("option3")
        option4 = request.form.get("option4")
        answer_index = request.form.get("answer")
        mandatory = 1 if request.form.get("mandatory") else 0
        explanation = request.form.get("explanation", "").strip()
        from cognitara.services.question_balancer import normalize_difficulty
        difficulty = normalize_difficulty(request.form.get("difficulty", dict(question).get("difficulty", "medium")))
        
        if answer_index == "1":
            answer = option1
        elif answer_index == "2":
            answer = option2
        elif answer_index == "3":
            answer = option3
        elif answer_index == "4":
            answer = option4
        else:
            answer = answer_index
        
        file = request.files.get("image")
        image_filename = question["image"]
        
        if file and file.filename != "":
            if image_filename:
                old_path = get_upload_path(image_filename)
                if os.path.exists(old_path):
                    os.remove(old_path)
            
            image_filename = f"exam_q_{question_id}_{int(datetime.now().timestamp())}.jpg"
            save_path = get_upload_path(image_filename)
            compress_image(file, save_path, 50)
        
        conn.execute("""
            UPDATE questions SET
            question=?, option1=?, option2=?, option3=?, option4=?, answer=?, image=?, mandatory=?, explanation=?, difficulty=?
            WHERE id=?
        """, (question_text, option1, option2, option3, option4, answer, image_filename, mandatory, explanation, difficulty, question_id))
        
        conn.commit()
        conn.close()
        return redirect(f"/teacher/exam_section/{question['section_id']}/questions")
    
    conn.close()
    return render_template("exam_edit_question.html", question=question)


@teacher_bp.route("/teacher/exam_question/<int:question_id>/delete", methods=["GET", "POST"])
def delete_exam_question(question_id):
    """Delete a regular exam question"""
    if "teacher_id" not in session:
        return redirect("/") if not request.is_json else ({"error": "Unauthorized"}, 401)
    
    conn = get_db_connection()
    try:
        question = conn.execute("SELECT exam_id, section_id, image FROM questions WHERE id=?", (question_id,)).fetchone()
        
        if question:
            if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(question["exam_id"])), "editor"):
                if request.is_json or 'fetch' in request.headers.get('Sec-Fetch-Mode', '') or request.headers.get('X-Requested-With') == 'XMLHttpRequest':
                    return {"error": "Forbidden: You do not have permission to delete questions on this exam."}, 403
                return "Forbidden: You do not have permission to delete questions on this exam.", 403
            # Delete responses for this question first
            conn.execute("DELETE FROM exam_question_responses WHERE question_id=?", (question_id,))
            
            if question["image"] and question["image"] != "default.png":
                img_path = get_upload_path(question["image"])
                if os.path.exists(img_path):
                    try:
                        os.remove(img_path)
                    except Exception:
                        pass
            
            section_id = question["section_id"]
            conn.execute("DELETE FROM questions WHERE id=?", (question_id,))
            conn.commit()
            
            if request.is_json or 'fetch' in request.headers.get('Sec-Fetch-Mode', '') or request.headers.get('X-Requested-With') == 'XMLHttpRequest':
                return {"success": True, "message": "Question deleted successfully"}
            return redirect(f"/teacher/exam_section/{section_id}/questions")
        
        if request.is_json:
            return {"error": "Question not found"}, 404
        return redirect("/teacher")
    except Exception as e:
        conn.rollback()
        return {"error": str(e)}, 500
    finally:
        conn.close()


@teacher_bp.route("/teacher/exam_question/<int:question_id>/data")
def exam_question_data(question_id):
    """Get question data for preview (AJAX)"""
    if "teacher_id" not in session:
        return {"success": False, "error": "Unauthorized"}, 401
    
    conn = get_db_connection()
    question = conn.execute("SELECT * FROM questions WHERE id=?", (question_id,)).fetchone()
    if not question:
        conn.close()
        return {"success": False, "error": "Question not found"}, 404
    if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(question["exam_id"])), "editor"):
        conn.close()
        return {"success": False, "error": "Forbidden: You do not have permission to view this exam question."}, 403
    conn.close()
    
    question_dict = {
        "id": question["id"],
        "question": question["question"] or "",
        "option1": question["option1"] or "",
        "option2": question["option2"] or "",
        "option3": question["option3"] or "",
        "option4": question["option4"] or "",
        "answer": question["answer"] or "",
        "image": question["image"] if question["image"] else None,
        "mandatory": question["mandatory"] if "mandatory" in question.keys() else 0,
        "explanation": question["explanation"] if ("explanation" in question.keys() and question["explanation"]) else "",
        "difficulty": question["difficulty"] if ("difficulty" in question.keys() and question["difficulty"]) else "medium",
    }
    
    return {"success": True, "question": question_dict}


@teacher_bp.route("/teacher/exam_section/<int:section_id>/groups")
def exam_section_groups(section_id):
    """View groups in a regular exam section"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    section = conn.execute("SELECT * FROM exam_sections WHERE id=?", (section_id,)).fetchone()
    
    if not section:
        conn.close()
        return redirect("/teacher")
    if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(section["exam_id"])), "editor"):
        conn.close()
        return "Forbidden: You do not have permission to view groups on this exam.", 403
    
    groups = conn.execute("""
        SELECT * FROM exam_question_groups 
        WHERE section_id=? 
        ORDER BY display_order
    """, (section_id,)).fetchall()
    
    groups_list = []
    for group in groups:
        group_dict = dict(group)
        questions = conn.execute("""
            SELECT * FROM questions 
            WHERE group_id=? 
            ORDER BY display_order
        """, (group["id"],)).fetchall()
        group_dict["questions"] = questions
        groups_list.append(group_dict)
    
    conn.close()
    
    return render_template("exam_groups.html", section=section, groups=groups_list)


@teacher_bp.route("/teacher/exam_section/<int:section_id>/groups", methods=["POST"])
def add_exam_group(section_id):
    """Add a new group to regular exam section"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    section = conn.execute("SELECT exam_id FROM exam_sections WHERE id=?", (section_id,)).fetchone()
    
    if not section:
        conn.close()
        return redirect("/teacher")
    
    exam_id = section["exam_id"]
    if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(exam_id)), "editor"):
        conn.close()
        return "Forbidden: You do not have permission to modify groups on this exam.", 403
    
    group_name = request.form.get("group_name")
    group_type = request.form.get("group_type", "normal")
    group_content = request.form.get("group_content", "")
    instruction_text = request.form.get("instruction_text", "")
    
    file = request.files.get("group_image")
    image_filename = None
    if file and file.filename != "":
        image_filename = f"exam_group_{exam_id}_{section_id}_{int(datetime.now().timestamp())}.jpg"
        save_path = get_upload_path(image_filename)
        compress_image(file, save_path, 50)
    
    max_order = conn.execute(
        "SELECT COALESCE(MAX(display_order), 0) as max FROM exam_question_groups WHERE section_id=?", 
        (section_id,)
    ).fetchone()["max"]
    
    conn.execute("""
        INSERT INTO exam_question_groups (exam_id, section_id, group_name, group_type, group_content, group_image, instruction_text, display_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (exam_id, section_id, group_name, group_type, group_content, image_filename, instruction_text, max_order + 1))
    
    conn.commit()
    conn.close()
    
    return redirect(f"/teacher/exam_section/{section_id}/groups")


@teacher_bp.route("/teacher/exam_group/<int:group_id>/edit", methods=["GET", "POST"])
def edit_exam_group(group_id):
    """Edit a regular exam group"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    group = conn.execute("SELECT * FROM exam_question_groups WHERE id=?", (group_id,)).fetchone()
    
    if not group:
        conn.close()
        return redirect("/teacher")
    if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(group["exam_id"])), "editor"):
        conn.close()
        return "Forbidden: You do not have permission to edit groups on this exam.", 403
    
    if request.method == "POST":
        group_name = request.form.get("group_name")
        group_type = request.form.get("group_type")
        group_content = request.form.get("group_content")
        instruction_text = request.form.get("instruction_text")
        
        file = request.files.get("group_image")
        image_filename = group["group_image"]
        
        if file and file.filename != "":
            if image_filename:
                old_path = get_upload_path(image_filename)
                if os.path.exists(old_path):
                    os.remove(old_path)
            
            image_filename = f"exam_group_{group_id}_{int(datetime.now().timestamp())}.jpg"
            save_path = get_upload_path(image_filename)
            compress_image(file, save_path, 50)
        
        conn.execute("""
            UPDATE exam_question_groups SET
            group_name=?, group_type=?, group_content=?, group_image=?, instruction_text=?
            WHERE id=?
        """, (group_name, group_type, group_content, image_filename, instruction_text, group_id))
        
        conn.commit()
        conn.close()
        return redirect(f"/teacher/exam_section/{group['section_id']}/groups")
    
    conn.close()
    return render_template("exam_edit_group.html", group=group)


@teacher_bp.route("/teacher/exam_group/<int:group_id>/delete")
def delete_exam_group(group_id):
    """Delete a regular exam group"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    group = conn.execute("SELECT exam_id, section_id, group_image FROM exam_question_groups WHERE id=?", (group_id,)).fetchone()
    
    if group:
        if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(group["exam_id"])), "editor"):
            conn.close()
            return "Forbidden: You do not have permission to delete groups on this exam.", 403
        if group["group_image"]:
            img_path = get_upload_path(group["group_image"])
            if os.path.exists(img_path):
                os.remove(img_path)
        
        section_id = group["section_id"]
        # Unlink questions from this group
        conn.execute("UPDATE questions SET group_id=NULL WHERE group_id=?", (group_id,))
        conn.execute("DELETE FROM exam_question_groups WHERE id=?", (group_id,))
        conn.commit()
        conn.close()
        return redirect(f"/teacher/exam_section/{section_id}/groups")
    
    conn.close()
    return redirect("/teacher")


@teacher_bp.route("/teacher/exam_group/<int:group_id>/add_question", methods=["POST"])
def add_question_to_exam_group(group_id):
    """Add a question to a regular exam group"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    group = conn.execute("SELECT * FROM exam_question_groups WHERE id=?", (group_id,)).fetchone()
    
    if not group:
        conn.close()
        return redirect("/teacher")
    if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(group["exam_id"])), "editor"):
        conn.close()
        return "Forbidden: You do not have permission to add questions to this exam.", 403
    
    question_text = request.form.get("question")
    option1 = request.form.get("option1")
    option2 = request.form.get("option2")
    option3 = request.form.get("option3")
    option4 = request.form.get("option4")
    answer_index = request.form.get("answer")
    mandatory = 1 if request.form.get("mandatory") else 0
    from cognitara.services.question_balancer import normalize_difficulty
    difficulty = normalize_difficulty(request.form.get("difficulty", "medium"))
    
    if answer_index == "1":
        answer = option1
    elif answer_index == "2":
        answer = option2
    elif answer_index == "3":
        answer = option3
    elif answer_index == "4":
        answer = option4
    else:
        answer = answer_index
    
    file = request.files.get("image")
    image_filename = None
    if file and file.filename != "":
        image_filename = f"exam_group_q_{group_id}_{int(datetime.now().timestamp())}.jpg"
        save_path = get_upload_path(image_filename)
        compress_image(file, save_path, 50)
    
    max_order = conn.execute(
        "SELECT COALESCE(MAX(display_order), 0) as max FROM questions WHERE group_id=?", 
        (group_id,)
    ).fetchone()["max"]
    
    conn.execute("""
        INSERT INTO questions (exam_id, section_id, group_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order, difficulty)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (group["exam_id"], group["section_id"], group_id, question_text, option1, option2, option3, option4, answer, image_filename, mandatory, max_order + 1, difficulty))
    
    conn.commit()
    conn.close()
    
    return redirect(f"/teacher/exam_section/{group['section_id']}/groups")


@teacher_bp.route("/teacher/exam_question/<int:question_id>/remove_from_group")
def remove_question_from_exam_group(question_id):
    """Remove a question from its group"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    question = conn.execute("SELECT exam_id, section_id FROM questions WHERE id=?", (question_id,)).fetchone()
    
    if question:
        if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(question["exam_id"])), "editor"):
            conn.close()
            return "Forbidden: You do not have permission to edit questions on this exam.", 403
        conn.execute("UPDATE questions SET group_id=NULL WHERE id=?", (question_id,))
        conn.commit()
        conn.close()
        return redirect(f"/teacher/exam_section/{question['section_id']}/groups")
    
    conn.close()
    return redirect("/teacher")


@teacher_bp.route("/teacher/exam_group_question/<int:question_id>/edit", methods=["GET", "POST"])
def edit_exam_group_question(question_id):
    """Edit a question that belongs to a group"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    question = conn.execute("SELECT * FROM questions WHERE id=?", (question_id,)).fetchone()
    
    if not question:
        conn.close()
        return redirect("/teacher")
    if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(question["exam_id"])), "editor"):
        conn.close()
        return "Forbidden: You do not have permission to edit questions on this exam.", 403
    
    group = None
    if question['group_id']:
        group = conn.execute("SELECT group_name FROM exam_question_groups WHERE id=?", (question['group_id'],)).fetchone()
    
    if request.method == "POST":
        question_text = request.form.get("question")
        option1 = request.form.get("option1")
        option2 = request.form.get("option2")
        option3 = request.form.get("option3")
        option4 = request.form.get("option4")
        answer_index = request.form.get("answer")
        mandatory = 1 if request.form.get("mandatory") else 0
        from cognitara.services.question_balancer import normalize_difficulty
        difficulty = normalize_difficulty(request.form.get("difficulty", dict(question).get("difficulty", "medium")))
        
        if answer_index == "1":
            answer = option1
        elif answer_index == "2":
            answer = option2
        elif answer_index == "3":
            answer = option3
        elif answer_index == "4":
            answer = option4
        else:
            answer = answer_index
        
        file = request.files.get("image")
        image_filename = question["image"]
        
        if file and file.filename != "":
            if image_filename and image_filename != "default.png":
                old_path = get_upload_path(image_filename)
                if os.path.exists(old_path):
                    os.remove(old_path)
            
            image_filename = f"exam_group_q_{question_id}_{int(datetime.now().timestamp())}.jpg"
            save_path = get_upload_path(image_filename)
            compress_image(file, save_path, 50)
        
        conn.execute("""
            UPDATE questions SET
            question=?, option1=?, option2=?, option3=?, option4=?, answer=?, image=?, mandatory=?, difficulty=?
            WHERE id=?
        """, (question_text, option1, option2, option3, option4, answer, image_filename, mandatory, difficulty, question_id))
        
        conn.commit()
        conn.close()
        return redirect(f"/teacher/exam_section/{question['section_id']}/groups")
    
    conn.close()
    return render_template("exam_edit_group_question.html", 
                         question=question, 
                         section_id=question['section_id'], 
                         group_name=group['group_name'] if group else None)


@teacher_bp.route("/teacher")
def teacher_dashboard():
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    teacher_id = session["teacher_id"]
    
    # Get teacher details
    try:
        teacher = conn.execute("""
            SELECT username, class, photo, 
                   COALESCE(class_teacher_of, '') as class_teacher_of 
            FROM teachers WHERE id=?
        """, (teacher_id,)).fetchone()
    except sqlite3.OperationalError:
        teacher = conn.execute("""
            SELECT username, class, photo, '' as class_teacher_of 
            FROM teachers WHERE id=?
        """, (teacher_id,)).fetchone()
    if not teacher:
        conn.close()
        session.clear()
        return redirect("/login")
    
    # FIXED: Build teaching classes from assignments ONLY
    teaching_classes = []
    specialisations_by_class = {}
    
    try:
        class_assignments = conn.execute("""
            SELECT class_name, specialisation 
            FROM teacher_class_assignments 
            WHERE teacher_id=?
            ORDER BY class_name
        """, (teacher_id,)).fetchall()
        
        if class_assignments:
            for ca in class_assignments:
                if ca["class_name"] not in specialisations_by_class:
                    specialisations_by_class[ca["class_name"]] = []
                    teaching_classes.append(ca["class_name"])
                # FIX: Only append if not already present
                if ca["specialisation"] not in specialisations_by_class[ca["class_name"]]:
                    specialisations_by_class[ca["class_name"]].append(ca["specialisation"])
        else:
            # Fallback only if no assignments exist
            if teacher and teacher["class"]:
                teaching_classes = [teacher["class"]]
                specialisations_by_class[teacher["class"]] = ["General"]
    except sqlite3.OperationalError:
        # Table doesn't exist - use legacy
        if teacher and teacher["class"]:
            teaching_classes = [teacher["class"]]
            specialisations_by_class[teacher["class"]] = ["General"]
    
    is_form_tutor = bool(teacher and teacher["class_teacher_of"])
    
    # Get owned & delegated exams for this teacher
    acc_ids = get_accessible_exam_ids(conn, int(teacher_id), min_role="editor")
    if acc_ids:
        ph = ",".join("?" for _ in acc_ids)
        try:
            my_exams = conn.execute(f"""
                SELECT e.*,
                       t.full_name AS owner_name,
                       (SELECT COUNT(*) FROM scores WHERE exam_id = e.id) as attempt_count,
                       (SELECT AVG(CAST(score AS FLOAT) / CAST(total AS FLOAT) * 100)
                        FROM scores WHERE exam_id = e.id AND total > 0) as avg_score
                FROM exams e
                LEFT JOIN teachers t ON t.id = e.teacher_id
                WHERE e.id IN ({ph}) AND (e.deactivated IS NULL OR e.deactivated = 0)
                ORDER BY e.id DESC
            """, tuple(acc_ids)).fetchall()
        except sqlite3.OperationalError:
            my_exams = conn.execute(f"""
                SELECT e.*,
                       (SELECT COUNT(*) FROM scores WHERE exam_id = e.id) as attempt_count,
                       0 as avg_score
                FROM exams e
                WHERE e.id IN ({ph})
                ORDER BY e.id DESC
            """, tuple(acc_ids)).fetchall()
    else:
        my_exams = []
    
    # Group exams by class
    exams_by_class = {}
    my_exams_list = []
    for exam in my_exams:
        exam_dict = dict(exam)
        exam_dict["access_role"] = teacher_exam_access(conn, int(teacher_id), int(exam_dict["id"])) or "editor"
        my_exams_list.append(exam_dict)
        class_name = exam_dict.get("class", "Unknown")
        if class_name not in exams_by_class:
            exams_by_class[class_name] = []
        exams_by_class[class_name].append(exam_dict)
    
    # Get students in teacher's classes
    my_students = []
    if teaching_classes:
        seen_ids = set()
        student_rows = []
        for class_name in teaching_classes:
            specs = specialisations_by_class.get(class_name, ["General"])
            try:
                if "General" in specs:
                    rows = conn.execute("""
                        SELECT DISTINCT s.* FROM students s
                        WHERE s.class=? AND s.status='approved'
                        ORDER BY s.username
                    """, (class_name,)).fetchall()
                else:
                    # Build query for specific specialisations
                    placeholders = ",".join("?" * len(specs))
                    rows = conn.execute(f"""
                        SELECT DISTINCT s.* FROM students s
                        WHERE s.class=? AND s.specialisation IN ({placeholders}) AND s.status='approved'
                        ORDER BY s.username
                    """, [class_name] + specs).fetchall()
                
                for row in rows:
                    if row["id"] not in seen_ids:
                        seen_ids.add(row["id"])
                        student_rows.append(row)
            except sqlite3.OperationalError:
                rows = conn.execute("""
                    SELECT DISTINCT s.* FROM students s
                    WHERE s.class=? AND s.status='approved'
                    ORDER BY s.username
                """, (class_name,)).fetchall()
                for row in rows:
                    if row["id"] not in seen_ids:
                        seen_ids.add(row["id"])
                        student_rows.append(row)
        my_students = student_rows
    
    # Get results
    my_results = []
    all_subject_results = []
    
    if my_exams_list:
        my_exam_ids = [e["id"] for e in my_exams_list]
        placeholders = ",".join("?" * len(my_exam_ids))
        
        try:
            my_results = conn.execute(f"""
                SELECT s.id as student_id, s.username as student_name, s.class as student_class,
                       e.id as exam_id, e.name as exam_name,
                       sc.score, sc.total, sc.percentage, sc.status
                FROM scores sc
                JOIN students s ON sc.student_id = s.id
                JOIN exams e ON sc.exam_id = e.id
                WHERE sc.exam_id IN ({placeholders}) AND sc.status='completed'
                ORDER BY s.class, s.username, e.name
            """, my_exam_ids).fetchall()
        except sqlite3.OperationalError:
            my_results_raw = conn.execute(f"""
                SELECT s.id as student_id, s.username as student_name, s.class as student_class,
                       e.id as exam_id, e.name as exam_name,
                       sc.score, sc.total, sc.status
                FROM scores sc
                JOIN students s ON sc.student_id = s.id
                JOIN exams e ON sc.exam_id = e.id
                WHERE sc.exam_id IN ({placeholders}) AND sc.status='completed'
                ORDER BY s.class, s.username, e.name
            """, my_exam_ids).fetchall()
            my_results = []
            for r in my_results_raw:
                r_dict = dict(r)
                if r_dict.get("total") and r_dict["total"] > 0:
                    r_dict["percentage"] = (r_dict["score"] / r_dict["total"]) * 100
                else:
                    r_dict["percentage"] = 0
                my_results.append(r_dict)
    
    # Form tutor section
    form_class_students = []
    if is_form_tutor:
        form_class = teacher["class_teacher_of"]
        try:
            form_class_students = conn.execute("""
                SELECT * FROM students WHERE class=? AND status='approved' ORDER BY username
            """, (form_class,)).fetchall()
        except:
            form_class_students = conn.execute("""
                SELECT * FROM students WHERE class=? ORDER BY username
            """, (form_class,)).fetchall()
        
        try:
            all_subject_results = conn.execute("""
                SELECT s.id as student_id, s.username as student_name, 
                       e.id as exam_id, e.name as exam_name, 
                       sc.score, sc.total, sc.percentage,
                       t.username as teacher_name
                FROM scores sc
                JOIN students s ON sc.student_id = s.id
                JOIN exams e ON sc.exam_id = e.id
                JOIN teachers t ON e.teacher_id = t.id
                WHERE s.class=? AND sc.status='completed'
                ORDER BY s.username, e.name
            """, (form_class,)).fetchall()
        except:
            results_raw = conn.execute("""
                SELECT s.id as student_id, s.username as student_name, 
                       e.id as exam_id, e.name as exam_name, 
                       sc.score, sc.total,
                       t.username as teacher_name
                FROM scores sc
                JOIN students s ON sc.student_id = s.id
                JOIN exams e ON sc.exam_id = e.id
                JOIN teachers t ON e.teacher_id = t.id
                WHERE s.class=? AND sc.status='completed'
                ORDER BY s.username, e.name
            """, (form_class,)).fetchall()
            all_subject_results = []
            for r in results_raw:
                r_dict = dict(r)
                if r_dict["total"] and r_dict["total"] > 0:
                    r_dict["percentage"] = (r_dict["score"] / r_dict["total"]) * 100
                else:
                    r_dict["percentage"] = 0
                all_subject_results.append(r_dict)
    
    conn.close()
    
    return render_template("teacher_dashboard.html",
                         teacher=teacher,
                         teaching_classes=teaching_classes,
                         specialisations_by_class=specialisations_by_class,
                         is_form_tutor=is_form_tutor,
                         my_exams=my_exams_list,
                         exams_by_class=exams_by_class,
                         my_students=my_students,
                         my_results=my_results,
                         form_class_students=form_class_students,
                         all_subject_results=all_subject_results,
                         username=session.get("username", teacher["username"] if teacher and "username" in teacher.keys() else "Teacher"),
                         photo=session.get("photo", teacher["photo"] if teacher and "photo" in teacher.keys() else "default.png"))


@teacher_bp.route("/teacher/analytics")
def teacher_analytics():
    """Overall analytics dashboard for a teacher across all their classes"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    teacher_id = session["teacher_id"]
    
    # Get filter parameters
    filter_class = request.args.get('class', 'all')
    filter_exam = request.args.get('exam_id', 'all')
    
    # Get teacher's classes
    teaching_classes = []
    try:
        class_assignments = conn.execute("""
            SELECT DISTINCT class_name FROM teacher_class_assignments WHERE teacher_id=?
        """, (teacher_id,)).fetchall()
        teaching_classes = [c["class_name"] for c in class_assignments]
    except:
        teacher = conn.execute("SELECT class FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        if teacher and teacher["class"]:
            teaching_classes = [teacher["class"]]
    
    co_exam_ids = get_accessible_exam_ids(conn, int(teacher_id), min_role="co_teacher")
    if not co_exam_ids:
        conn.close()
        return render_template(
            "teacher_analytics.html",
            teacher_name=session["username"],
            teaching_classes=teaching_classes,
            exams=[],
            all_exams=[],
            filter_class=filter_class,
            filter_exam=filter_exam,
            grade_labels=json.dumps([]),
            grade_counts=json.dumps([]),
            top_students=[],
            bottom_students=[],
            section_performance=[],
            class_avg=0,
            total_students=0,
            total_exams=0,
        )

    ph = ",".join("?" for _ in co_exam_ids)
    # Build class filter
    class_condition = ""
    params = list(co_exam_ids)
    if filter_class != 'all' and filter_class in teaching_classes:
        class_condition = " AND e.class = ?"
        params.append(filter_class)
    
    # Get all exams accessible to this teacher at co_teacher level
    exams = conn.execute(f"""
        SELECT e.*, 
               COUNT(DISTINCT sc.student_id) as student_count,
               AVG(sc.percentage) as avg_score,
               COUNT(sc.id) as attempt_count
        FROM exams e
        LEFT JOIN scores sc ON e.id = sc.exam_id AND sc.status = 'completed'
        WHERE e.id IN ({ph}) {class_condition}
        GROUP BY e.id
        ORDER BY e.id DESC
    """, params).fetchall()
    
    # Grade Distribution (across all accessible completed exams)
    grade_dist = conn.execute(f"""
        SELECT 
            CASE 
                WHEN sc.percentage >= 90 THEN 'A'
                WHEN sc.percentage >= 80 THEN 'B'
                WHEN sc.percentage >= 70 THEN 'C'
                WHEN sc.percentage >= 65 THEN 'D'
                ELSE 'F'
            END as grade,
            COUNT(*) as count
        FROM scores sc
        JOIN exams e ON sc.exam_id = e.id
        WHERE e.id IN ({ph}) {class_condition}
        AND sc.status = 'completed' AND sc.percentage IS NOT NULL
        GROUP BY grade
        ORDER BY 
            CASE grade WHEN 'A' THEN 1 WHEN 'B' THEN 2 WHEN 'C' THEN 3 WHEN 'D' THEN 4 ELSE 5 END
    """, params).fetchall()
    
    grade_labels = [g["grade"] for g in grade_dist] if grade_dist else []
    grade_counts = [g["count"] for g in grade_dist] if grade_dist else []
    
    # Top 10 Students by average
    top_students = conn.execute(f"""
        SELECT s.id, s.username, s.full_name, s.class, s.photo,
               AVG(sc.percentage) as avg_score,
               COUNT(sc.id) as exam_count
        FROM scores sc
        JOIN students s ON sc.student_id = s.id
        JOIN exams e ON sc.exam_id = e.id
        WHERE e.id IN ({ph}) {class_condition}
        AND sc.status = 'completed' AND sc.percentage IS NOT NULL
        GROUP BY s.id
        HAVING exam_count >= 1
        ORDER BY avg_score DESC
        LIMIT 10
    """, params).fetchall()
    
    # Bottom 5 Students
    bottom_students = conn.execute(f"""
        SELECT s.id, s.username, s.full_name, s.class, s.photo,
               AVG(sc.percentage) as avg_score,
               COUNT(sc.id) as exam_count
        FROM scores sc
        JOIN students s ON sc.student_id = s.id
        JOIN exams e ON sc.exam_id = e.id
        WHERE e.id IN ({ph}) {class_condition}
        AND sc.status = 'completed' AND sc.percentage IS NOT NULL
        GROUP BY s.id
        HAVING exam_count >= 1
        ORDER BY avg_score ASC
        LIMIT 5
    """, params).fetchall()
    
    # Section Performance Analysis - with fallback for empty data
    try:
        section_performance = conn.execute(f"""
            SELECT es.section_name, e.name as exam_name, e.id as exam_id,
                   AVG(CASE WHEN eqr.is_correct = 1 THEN 1.0 ELSE 0.0 END) * 100 as accuracy,
                   COUNT(DISTINCT eqr.question_id) as question_count,
                   COUNT(eqr.id) as total_responses
            FROM exam_question_responses eqr
            JOIN exam_sections es ON eqr.section_id = es.id
            JOIN exams e ON eqr.exam_id = e.id
            WHERE e.id IN ({ph}) {class_condition}
            AND eqr.is_correct IS NOT NULL
            GROUP BY es.id, e.id
            ORDER BY accuracy ASC
            LIMIT 15
        """, params).fetchall()
    except sqlite3.OperationalError:
        section_performance = []
    
    # Overall class average
    overall_avg = conn.execute(f"""
        SELECT AVG(sc.percentage) as overall_average
        FROM scores sc
        JOIN exams e ON sc.exam_id = e.id
        WHERE e.id IN ({ph}) {class_condition}
        AND sc.status = 'completed' AND sc.percentage IS NOT NULL
    """, params).fetchone()
    
    class_avg = round(overall_avg["overall_average"] or 0, 1) if overall_avg else 0
    
    # Total unique students taught
    total_students_result = conn.execute(f"""
        SELECT COUNT(DISTINCT sc.student_id) as count
        FROM scores sc
        JOIN exams e ON sc.exam_id = e.id
        WHERE e.id IN ({ph}) {class_condition}
    """, params).fetchone()
    total_students = total_students_result["count"] if total_students_result else 0
    
    # Get all exams for filter dropdown
    all_exams = conn.execute(f"""
        SELECT id, name FROM exams WHERE id IN ({ph}) ORDER BY name
    """, tuple(co_exam_ids)).fetchall()
    
    conn.close()
    
    return render_template("teacher_analytics.html",
                         teacher_name=session["username"],
                         teaching_classes=teaching_classes,
                         exams=exams,
                         all_exams=all_exams,
                         filter_class=filter_class,
                         filter_exam=filter_exam,
                         grade_labels=safe_json_dumps(grade_labels),
                         grade_counts=safe_json_dumps(grade_counts),
                         top_students=top_students,
                         bottom_students=bottom_students,
                         section_performance=section_performance,
                         class_avg=class_avg,
                         total_students=total_students,
                         total_exams=len(exams))


@teacher_bp.route("/teacher/exam/<int:exam_id>/analytics")
def exam_analytics(exam_id):
    """Detailed analytics for a specific exam"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    teacher_id = session["teacher_id"]
    
    # Verify owner or co_teacher access (editors cannot view results/analytics)
    exam = conn.execute("SELECT * FROM exams WHERE id=?", (exam_id,)).fetchone() if has_exam_role(teacher_exam_access(conn, int(teacher_id), exam_id), "co_teacher") else None
    
    if not exam:
        conn.close()
        return "Exam not found or unauthorized", 403
    
    # Grade distribution for this exam
    grade_dist = conn.execute("""
        SELECT 
            CASE 
                WHEN percentage >= 90 THEN 'A'
                WHEN percentage >= 80 THEN 'B'
                WHEN percentage >= 70 THEN 'C'
                WHEN percentage >= 65 THEN 'D'
                ELSE 'F'
            END as grade,
            COUNT(*) as count
        FROM scores 
        WHERE exam_id = ? AND status = 'completed' AND percentage IS NOT NULL
        GROUP BY grade
        ORDER BY 
            CASE grade WHEN 'A' THEN 1 WHEN 'B' THEN 2 WHEN 'C' THEN 3 WHEN 'D' THEN 4 ELSE 5 END
    """, (exam_id,)).fetchall()
    
    grade_labels = [g["grade"] for g in grade_dist] if grade_dist else []
    grade_counts = [g["count"] for g in grade_dist] if grade_dist else []
    
    # Score statistics
    score_stats = conn.execute("""
        SELECT 
            COUNT(*) as total_attempts,
            AVG(percentage) as avg_score,
            MAX(percentage) as highest_score,
            MIN(percentage) as lowest_score,
            AVG(score) as avg_raw,
            SUM(CASE WHEN percentage >= 50 THEN 1 ELSE 0 END) as passed_count
        FROM scores 
        WHERE exam_id = ? AND status = 'completed' AND percentage IS NOT NULL
    """, (exam_id,)).fetchone()
    
    # Most missed questions - with fallback
    try:
        most_missed = conn.execute("""
            SELECT q.id, q.question, q.section_id, es.section_name,
                   COUNT(CASE WHEN eqr.is_correct = 0 THEN 1 END) as wrong_count,
                   COUNT(eqr.id) as total_attempts,
                   ROUND(COUNT(CASE WHEN eqr.is_correct = 0 THEN 1 END) * 100.0 / MAX(1, COUNT(eqr.id)), 1) as error_rate
            FROM questions q
            LEFT JOIN exam_question_responses eqr ON q.id = eqr.question_id AND eqr.exam_id = ?
            LEFT JOIN exam_sections es ON q.section_id = es.id
            WHERE q.exam_id = ?
            GROUP BY q.id
            HAVING COUNT(eqr.id) > 0
            ORDER BY error_rate DESC
            LIMIT 10
        """, (exam_id, exam_id)).fetchall()
    except sqlite3.OperationalError:
        most_missed = []
    
    # Most correct questions
    try:
        most_correct = conn.execute("""
            SELECT q.id, q.question, q.section_id, es.section_name,
                   COUNT(CASE WHEN eqr.is_correct = 1 THEN 1 END) as correct_count,
                   COUNT(eqr.id) as total_attempts,
                   ROUND(COUNT(CASE WHEN eqr.is_correct = 1 THEN 1 END) * 100.0 / MAX(1, COUNT(eqr.id)), 1) as success_rate
            FROM questions q
            LEFT JOIN exam_question_responses eqr ON q.id = eqr.question_id AND eqr.exam_id = ?
            LEFT JOIN exam_sections es ON q.section_id = es.id
            WHERE q.exam_id = ?
            GROUP BY q.id
            HAVING COUNT(eqr.id) > 0
            ORDER BY success_rate DESC
            LIMIT 5
        """, (exam_id, exam_id)).fetchall()
    except sqlite3.OperationalError:
        most_correct = []
    
    # Section performance - with fallback
    try:
        section_perf = conn.execute("""
            SELECT es.id, es.section_name,
                   COUNT(DISTINCT q.id) as question_count,
                   AVG(CASE WHEN eqr.is_correct = 1 THEN 1.0 ELSE 0.0 END) * 100 as accuracy,
                   COUNT(DISTINCT eqr.student_id) as students_attempted
            FROM exam_sections es
            LEFT JOIN questions q ON es.id = q.section_id
            LEFT JOIN exam_question_responses eqr ON q.id = eqr.question_id AND eqr.exam_id = ?
            WHERE es.exam_id = ?
            GROUP BY es.id
            ORDER BY accuracy ASC
        """, (exam_id, exam_id)).fetchall()
    except sqlite3.OperationalError:
        section_perf = []
    
    # Student rankings for this exam
    rankings = conn.execute("""
        SELECT s.id, s.username, s.full_name, s.class, s.photo,
               sc.score, sc.total, sc.percentage, sc.end_time, sc.start_time,
               (strftime('%s', sc.end_time) - strftime('%s', sc.start_time)) as time_spent_seconds
        FROM scores sc
        JOIN students s ON sc.student_id = s.id
        WHERE sc.exam_id = ? AND sc.status = 'completed'
        ORDER BY sc.percentage DESC, time_spent_seconds ASC
    """, (exam_id,)).fetchall()
    
    # Fastest completions
    fastest = sorted(
        [r for r in rankings if r["time_spent_seconds"] and r["time_spent_seconds"] > 0],
        key=lambda x: x["time_spent_seconds"]
    )[:5]
    
    conn.close()
    
    return render_template("exam_analytics.html",
                         exam=exam,
                         grade_labels=safe_json_dumps(grade_labels),
                         grade_counts=safe_json_dumps(grade_counts),
                         score_stats=score_stats,
                         most_missed=most_missed,
                         most_correct=most_correct,
                         section_perf=section_perf,
                         rankings=rankings,
                         fastest=fastest,
                         total_students=len(rankings))


@teacher_bp.route("/teacher/student/<int:student_id>")
def student_profile(student_id):
    """Complete student profile with all exam results and analysis"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    teacher_id = session["teacher_id"]
    
    # Get student info
    student = conn.execute("""
        SELECT * FROM students WHERE id=?
    """, (student_id,)).fetchone()
    
    if not student:
        conn.close()
        return "Student not found", 404
    
    # Try to verify teacher teaches this student's class
    try:
        authorized = conn.execute("""
            SELECT id FROM teacher_class_assignments 
            WHERE teacher_id=? AND class_name=?
        """, (teacher_id, student["class"])).fetchone()
        if not authorized:
            # Check if teacher is form tutor of this class
            teacher_info = conn.execute("SELECT class_teacher_of FROM teachers WHERE id=?", (teacher_id,)).fetchone()
            if not (teacher_info and teacher_info["class_teacher_of"] == student["class"]):
                # Still allow access - just warn in logs
                pass
    except:
        pass  # Allow access if table doesn't exist
    
    # Get all exam results for this student from exams this teacher owns or co-teaches
    co_exam_ids = get_accessible_exam_ids(conn, int(teacher_id), min_role="co_teacher")
    if co_exam_ids:
        ph = ",".join("?" for _ in co_exam_ids)
        results = conn.execute(f"""
            SELECT sc.*, e.name as exam_name, e.subject_tag, e.specialisation_tag,
                   (strftime('%s', sc.end_time) - strftime('%s', sc.start_time)) as time_spent_seconds
            FROM scores sc
            JOIN exams e ON sc.exam_id = e.id
            WHERE sc.student_id = ? AND e.id IN ({ph}) AND sc.status = 'completed'
            ORDER BY sc.end_time DESC
        """, (student_id, *co_exam_ids)).fetchall()
    else:
        results = []
    
    # Calculate overall stats
    total_exams = len(results)
    if total_exams > 0:
        valid_results = [r for r in results if r["percentage"] is not None]
        if valid_results:
            avg_score = sum(r["percentage"] for r in valid_results) / len(valid_results)
            best_exam = max(valid_results, key=lambda r: r["percentage"] if r["percentage"] is not None else 0)
            worst_exam = min(valid_results, key=lambda r: r["percentage"] if r["percentage"] is not None else 0)
        else:
            avg_score = 0
            best_exam = None
            worst_exam = None
    else:
        avg_score = 0
        best_exam = None
        worst_exam = None
    
    # Class average
    if co_exam_ids:
        ph = ",".join("?" for _ in co_exam_ids)
        class_avg_result = conn.execute(f"""
            SELECT AVG(sc.percentage) as avg FROM scores sc
            JOIN exams e ON sc.exam_id = e.id
            JOIN students s ON sc.student_id = s.id
            WHERE s.class = ? AND e.id IN ({ph}) AND sc.status = 'completed' AND sc.percentage IS NOT NULL
        """, (student["class"], *co_exam_ids)).fetchone()
    else:
        class_avg_result = None
    
    class_average = round(class_avg_result["avg"] or 0, 1) if class_avg_result else 0
    
    conn.close()
    
    return render_template("student_profile.html",
                         student=student,
                         results=results,
                         total_exams=total_exams,
                         avg_score=round(avg_score, 1),
                         best_exam=best_exam,
                         worst_exam=worst_exam,
                         class_average=class_average)


@teacher_bp.route("/teacher/student/<int:student_id>/exam/<int:exam_id>")
def student_exam_detail(student_id, exam_id):
    """Detailed view of a single student's exam attempt with per-question breakdown"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    teacher_id = session["teacher_id"]
    
    # Get student info
    student = conn.execute("SELECT * FROM students WHERE id=?", (student_id,)).fetchone()
    if not student:
        conn.close()
        return "Student not found", 404
    
    # Get exam info (allow form tutors to view too)
    exam = conn.execute("SELECT * FROM exams WHERE id=?", (exam_id,)).fetchone()
    if not exam:
        conn.close()
        return "Exam not found", 404
    
    # Check authorization - teacher owns/co-teaches exam OR is form tutor of student's class
    authorized = False
    if has_exam_role(teacher_exam_access(conn, int(teacher_id), int(exam_id)), "co_teacher"):
        authorized = True
    else:
        # Check if form tutor
        teacher_info = conn.execute("SELECT class_teacher_of FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        if teacher_info and teacher_info["class_teacher_of"] == student["class"]:
            authorized = True
    
    if not authorized:
        conn.close()
        return "Unauthorized to view this student's exam details", 403
    
    # Get score
    score = conn.execute("""
        SELECT *, (strftime('%s', end_time) - strftime('%s', start_time)) as time_spent_seconds
        FROM scores 
        WHERE student_id=? AND exam_id=? AND status='completed'
        ORDER BY id DESC LIMIT 1
    """, (student_id, exam_id)).fetchone()
    
    if not score:
        conn.close()
        return "No completed attempt found for this student in this exam", 404
    
    # Try to get per-question responses
    questions_detail = []
    missed_questions = []
    correct_questions = []
    section_performance = {}
    
    try:
        questions_detail = conn.execute("""
            SELECT q.*, es.section_name,
                   eqr.user_answer, eqr.is_correct, eqr.time_spent
            FROM exam_question_responses eqr
            JOIN questions q ON eqr.question_id = q.id
            LEFT JOIN exam_sections es ON q.section_id = es.id
            WHERE eqr.student_id = ? AND eqr.exam_id = ? AND eqr.attempt_id = ?
            ORDER BY es.section_order, q.display_order, q.id
        """, (student_id, exam_id, score["id"])).fetchall()
    except sqlite3.OperationalError:
        questions_detail = []
    
    # Process question details - FIXED: Use dictionary-style access with fallbacks
    for q_row in questions_detail:
        # Convert Row to plain dict to avoid .get() issues
        q = dict(q_row)
        
        options = [
            q.get('option1') or '',
            q.get('option2') or '',
            q.get('option3') or '',
            q.get('option4') or ''
        ]
        letters = ['A', 'B', 'C', 'D']
        
        # Determine chosen letter
        chosen_letter = '-'
        user_answer = q.get('user_answer')
        if user_answer:
            for i, opt in enumerate(options):
                if opt and opt == user_answer:
                    chosen_letter = letters[i]
                    break
        
        # Determine correct letter
        correct_letter = '-'
        correct_answer = q.get('answer')
        if correct_answer:
            for i, opt in enumerate(options):
                if opt and opt == correct_answer:
                    correct_letter = letters[i]
                    break
        
        q['chosen_letter'] = chosen_letter
        q['correct_letter'] = correct_letter
        
        is_correct_val = q.get('is_correct', 0)
        if is_correct_val:
            correct_questions.append(q)
        else:
            missed_questions.append(q)
        
        # Section performance
        section_name = q.get('section_name') or 'General'
        if section_name not in section_performance:
            section_performance[section_name] = {"correct": 0, "total": 0}
        section_performance[section_name]["total"] += 1
        if is_correct_val:
            section_performance[section_name]["correct"] += 1
    
    # Calculate rank for this exam
    score_pct = score["percentage"] if score["percentage"] is not None else 0
    score_id = score["id"] if score["id"] is not None else 0
    
    rank_data = conn.execute("""
        SELECT COUNT(*) + 1 as rank 
        FROM scores 
        WHERE exam_id = ? AND status = 'completed' 
        AND (percentage > ? OR (percentage = ? AND id < ?))
    """, (exam_id, score_pct, score_pct, score_id)).fetchone()
    
    rank = rank_data["rank"] if rank_data else 1
    
    total_students_result = conn.execute("""
        SELECT COUNT(*) as count FROM scores WHERE exam_id=? AND status='completed'
    """, (exam_id,)).fetchone()
    total_students_in_exam = total_students_result["count"] if total_students_result else 0
    
    # Speed comparison
    speed_rank = 1
    fastest_time = 0
    avg_time = 0
    time_spent = score["time_spent_seconds"] if score["time_spent_seconds"] else 0
    
    if time_spent and time_spent > 0:
        speed_result = conn.execute("""
            SELECT COUNT(*) + 1 as rank FROM scores 
            WHERE exam_id = ? AND status = 'completed'
            AND (strftime('%s', end_time) - strftime('%s', start_time)) < ?
            AND (strftime('%s', end_time) - strftime('%s', start_time)) > 0
        """, (exam_id, time_spent)).fetchone()
        speed_rank = speed_result["rank"] if speed_result else 1
        
        fastest_result = conn.execute("""
            SELECT MIN(strftime('%s', end_time) - strftime('%s', start_time)) as min_time
            FROM scores WHERE exam_id=? AND status='completed'
            AND (strftime('%s', end_time) - strftime('%s', start_time)) > 0
        """, (exam_id,)).fetchone()
        fastest_time = fastest_result["min_time"] if fastest_result else 0
        
        avg_result = conn.execute("""
            SELECT AVG(strftime('%s', end_time) - strftime('%s', start_time)) as avg_time
            FROM scores WHERE exam_id=? AND status='completed'
            AND (strftime('%s', end_time) - strftime('%s', start_time)) > 0
        """, (exam_id,)).fetchone()
        avg_time = avg_result["avg_time"] if avg_result else 0
    
    # Determine grade
    percentage = score_pct
    if percentage >= 90:
        grade = 'A'
    elif percentage >= 80:
        grade = 'B'
    elif percentage >= 70:
        grade = 'C'
    elif percentage >= 65:
        grade = 'D'
    else:
        grade = 'F'
    
    conn.close()
    
    return render_template("student_exam_detail.html",
                         student=student,
                         exam=exam,
                         score=score,
                         missed_questions=missed_questions,
                         correct_questions=correct_questions,
                         section_performance=section_performance,
                         rank=rank,
                         total_students_in_exam=total_students_in_exam,
                         speed_rank=speed_rank,
                         fastest_time=fastest_time,
                         avg_time=avg_time,
                         grade=grade,
                         percentage=percentage)


@teacher_bp.route("/teacher/promote_student/<int:student_id>", methods=["GET", "POST"])
def promote_student(student_id):
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    student = conn.execute("SELECT * FROM students WHERE id=?", (student_id,)).fetchone()
    
    if student:
        tid = int(session["teacher_id"])
        current_class = str(student["class"] or "").strip()
        allowed = False
        t_row = conn.execute("SELECT class, class_teacher_of FROM teachers WHERE id=?", (tid,)).fetchone()
        if t_row and current_class and (
            str(t_row["class_teacher_of"] or "").strip().lower() == current_class.lower()
            or str(t_row["class"] or "").strip().lower() == current_class.lower()
        ):
            allowed = True
        if not allowed and current_class:
            try:
                ca = conn.execute(
                    "SELECT 1 FROM teacher_class_assignments WHERE teacher_id=? AND LOWER(class_name)=LOWER(?) LIMIT 1",
                    (tid, current_class),
                ).fetchone()
                if ca:
                    allowed = True
            except sqlite3.OperationalError:
                pass
        if not allowed:
            conn.close()
            return "Forbidden: You are not assigned to this student's class.", 403

        parts = current_class.split()
        if len(parts) == 2 and parts[0].lower() == "grade" and parts[1].isdigit():
            cur_grade = int(parts[1])
            if cur_grade < 12:
                new_class = f"Grade {cur_grade + 1}"
                conn.execute("UPDATE students SET class=? WHERE id=?", (new_class, student_id))
                log_action("Teacher", session["username"], f"Promoted student '{student['username']}' from {current_class} to {new_class}", conn=conn)
                conn.commit()
    
    conn.close()
    return redirect("/teacher")


@teacher_bp.route("/teacher/delete_exam/<int:exam_id>", methods=["POST"])
@teacher_bp.route("/teacher/exam/<int:exam_id>/delete", methods=["POST"])
def teacher_delete_exam(exam_id):
    is_ajax = request.is_json or request.headers.get("X-Requested-With") == "XMLHttpRequest"
    if "teacher_id" not in session:
        return ({"error": "Unauthorized"}, 401) if is_ajax else redirect("/")
    
    if not validate_csrf():
        return {"error": "Invalid CSRF token"}, 403
    
    conn = get_db_connection()
    try:
        exam = conn.execute("SELECT * FROM exams WHERE id=?", (exam_id,)).fetchone()
        if not exam:
            return ({"error": "Exam not found"}, 404) if is_ajax else ("Exam not found", 404)
        
        if teacher_exam_access(conn, int(session["teacher_id"]), exam_id) != "owner":
            return ({"error": "Forbidden: Only the primary exam owner can delete an exam."}, 403) if is_ajax else ("Forbidden: Only the primary exam owner can delete an exam.", 403)
        
        conn.execute("BEGIN TRANSACTION")
        # 1. Responses
        conn.execute("DELETE FROM exam_question_responses WHERE exam_id=?", (exam_id,))
        # 2. Warning logs
        conn.execute("DELETE FROM warning_logs WHERE exam_id=?", (exam_id,))
        # 3. Notes & versions
        try:
            conn.execute("DELETE FROM exam_deactivation_notes WHERE exam_id=?", (exam_id,))
        except Exception:
            pass
        try:
            conn.execute("DELETE FROM exam_versions WHERE exam_id=?", (exam_id,))
        except Exception:
            pass
        # 4. Scores
        conn.execute("DELETE FROM scores WHERE exam_id=?", (exam_id,))
        # 5. Questions and question images
        questions = conn.execute("SELECT image FROM questions WHERE exam_id=?", (exam_id,)).fetchall()
        for q in questions:
            if q["image"] and q["image"] != "default.png":
                img_path = get_upload_path(q["image"])
                if os.path.exists(img_path):
                    try:
                        os.remove(img_path)
                    except Exception:
                        pass
        conn.execute("DELETE FROM questions WHERE exam_id=?", (exam_id,))
        # 6. Sections and groups
        conn.execute("DELETE FROM exam_sections WHERE exam_id=?", (exam_id,))
        conn.execute("DELETE FROM exam_question_groups WHERE exam_id=?", (exam_id,))
        # 7. Exam
        conn.execute(
            "DELETE FROM exams WHERE id=? AND teacher_id=?",
            (exam_id, session["teacher_id"])
        )
        log_action("Teacher", session["username"], f"Deleted exam '{exam['name']}'", conn=conn)
        conn.commit()
    except Exception as e:
        conn.rollback()
        return {"error": str(e)}, 500
    finally:
        conn.close()

    if request.is_json or 'fetch' in request.headers.get('Sec-Fetch-Mode', '') or request.headers.get('X-Requested-With') == 'XMLHttpRequest':
        return {"success": True, "message": f"Exam '{exam['name']}' deleted"}
    return redirect("/teacher")


@teacher_bp.route("/teacher/toggle_exam/<int:exam_id>", methods=["GET", "POST"])
@teacher_bp.route("/teacher/exam/<int:exam_id>/toggle-status", methods=["GET", "POST"])
def teacher_toggle_exam(exam_id):
    is_ajax = request.is_json or request.headers.get("X-Requested-With") == "XMLHttpRequest"
    if "teacher_id" not in session:
        return ({"error": "Unauthorized"}, 401) if is_ajax else redirect("/")
    
    conn = get_db_connection()
    role = teacher_exam_access(conn, int(session["teacher_id"]), exam_id)
    if not has_exam_role(role, "co_teacher"):
        conn.close()
        return ({"error": "Forbidden: Only the primary owner or a co-teacher can start or stop an exam."}, 403) if is_ajax else ("Forbidden", 403)

    exam = conn.execute("SELECT * FROM exams WHERE id=?", (exam_id,)).fetchone()
    if not exam:
        conn.close()
        return ({"error": "Exam not found"}, 404) if is_ajax else ("Exam not found", 404)

    if "deactivated" in exam.keys() and exam["deactivated"] == 1:
        conn.close()
        msg = "This exam has been deactivated by an administrator and cannot be started by a teacher."
        return ({"error": msg}, 403) if is_ajax else (msg, 403)
    
    new_status = 0 if exam["active"] == 1 else 1
    conn.execute("UPDATE exams SET active=? WHERE id=?", (new_status, exam_id))
    
    status_text = "started" if new_status == 1 else "stopped"
    log_action("Teacher", session["username"], f"{status_text.capitalize()} exam '{exam['name']}'", conn=conn)
    
    conn.commit()
    conn.close()
    if is_ajax:
        return {"success": True, "active": new_status, "message": f"Exam {status_text}."}
    return redirect("/teacher")


@teacher_bp.route("/teacher/add_exam", methods=["GET", "POST"])
def teacher_add_exam():
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    
    # Get teacher's class assignments (with fallback to teachers.class)
    class_assignments = conn.execute("""
        SELECT DISTINCT class_name, specialisation 
        FROM teacher_class_assignments 
        WHERE teacher_id=?
        ORDER BY class_name
    """, (session["teacher_id"],)).fetchall()
    
    classes_taught = {}
    for ca in class_assignments:
        if ca["class_name"] not in classes_taught:
            classes_taught[ca["class_name"]] = []
        classes_taught[ca["class_name"]].append(ca["specialisation"])
    if not classes_taught:
        t_row = conn.execute("SELECT class FROM teachers WHERE id=?", (session["teacher_id"],)).fetchone()
        if t_row and t_row["class"]:
            classes_taught[t_row["class"]] = ["General"]
    
    if request.method == "POST":
        name = request.form["exam_name"]
        duration = max(1, int(request.form.get("duration", 60)))
        target_class = request.form["target_class"]
        subject_tag = request.form.get("subject_tag", "General")
        specialisation_tag = request.form.get("specialisation_tag", "General")
        
        allowed = conn.execute("""
            SELECT id FROM teacher_class_assignments 
            WHERE teacher_id=? AND class_name=? AND specialisation=?
        """, (session["teacher_id"], target_class, specialisation_tag)).fetchone()
        if not allowed:
            allowed = conn.execute("""
                SELECT id FROM teacher_class_assignments 
                WHERE teacher_id=? AND class_name=?
            """, (session["teacher_id"], target_class)).fetchone()
        if not allowed:
            t_row = conn.execute("SELECT class FROM teachers WHERE id=?", (session["teacher_id"],)).fetchone()
            allowed = t_row and t_row["class"] == target_class
        
        if not allowed:
            conn.close()
            return "You are not authorized to create exams for this class/specialisation.", 403
        
        from cognitara.services.subject_service import list_subjects, resolve_registered_subject
        from cognitara.services.question_balancer import normalize_difficulty

        raw_subject_id = request.form.get("subject_id")
        subj_id_arg = int(raw_subject_id) if (raw_subject_id and str(raw_subject_id).isdigit()) else None
        active_catalog = list_subjects(conn, include_inactive=False)
        has_custom_catalog = any(str(s.get("name") or "").strip().lower() != "general" for s in active_catalog)
        resolved_subj = resolve_registered_subject(
            conn,
            subject_tag,
            subject_id=subj_id_arg,
        )
        if has_custom_catalog and not resolved_subj:
            conn.close()
            return "Subject must be selected from your school's registered Subject Catalog.", 400
        subject_id = resolved_subj["id"] if resolved_subj else None
        subject_tag = resolved_subj["name"] if resolved_subj else (subject_tag or "General")

        teacher_id = session["teacher_id"]
        
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO exams (name, class, duration, teacher_id, subject_tag, subject_id, specialisation_tag) 
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (name, target_class, duration, teacher_id, subject_tag, subject_id, specialisation_tag))
        
        exam_id = cursor.lastrowid
        cursor.execute("""
            INSERT INTO exam_sections (exam_id, section_name, section_order, questions_to_show, randomize, active)
            VALUES (?, ?, 1, 0, 1, 1)
        """, (exam_id, f"{subject_tag or 'General'} Questions"))
        default_section_id = cursor.lastrowid
        
        question_num = 1
        while f"question{question_num}" in request.form:
            q = request.form[f"question{question_num}"]
            op1 = request.form[f"option{question_num}_1"]
            op2 = request.form[f"option{question_num}_2"]
            op3 = request.form[f"option{question_num}_3"]
            op4 = request.form[f"option{question_num}_4"]
            q_diff = normalize_difficulty(request.form.get(f"difficulty{question_num}", "medium"))
            
            file = request.files.get(f"image{question_num}")
            image_filename = None
            if file and file.filename != "":
                cand = f"q_{exam_id}_{question_num}_{int(datetime.now().timestamp())}.jpg"
                save_path = get_upload_path(cand)
                if compress_image(file, save_path):
                    image_filename = cand
            
            ans_index = int(request.form[f"answer{question_num}"])
            ans = [op1, op2, op3, op4][ans_index - 1]
            
            cursor.execute("""
                INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, image, display_order, difficulty)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (exam_id, default_section_id, q, op1, op2, op3, op4, ans, image_filename, question_num, q_diff))
            
            question_num += 1
        
        conn.commit()
        conn.close()
        return redirect(f"/teacher/exam/{exam_id}/settings")
    
    from cognitara.services.subject_service import list_subjects
    registered_subjects = list_subjects(conn, active_only=True)
    conn.close()
    return render_template("teacher_add_exam.html", 
                           classes_taught=classes_taught,
                           registered_subjects=registered_subjects)


@teacher_bp.route("/teacher/results/<int:exam_id>")
def teacher_results(exam_id):
    if "teacher_id" not in session: 
        return redirect("/")
    
    conn = get_db_connection()
    exam = conn.execute("SELECT * FROM exams WHERE id=?", (exam_id,)).fetchone() if has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), exam_id), "co_teacher") else None
    
    if not exam:
        conn.close()
        return "Exam not found or not authorized.", 403
    
    exam_class = exam["class"]
    
    # FIXED: Use specialisation_tag instead of specialisation
    try:
        exam_spec = exam["specialisation_tag"]
    except (IndexError, KeyError):
        exam_spec = "General"
    
    try:
        if exam_spec and exam_spec != "General":
            # Specialist exam: only show students from that specific department
            students = conn.execute(
                "SELECT * FROM students WHERE class=? AND specialisation=? AND status='approved'",
                (exam_class, exam_spec)
            ).fetchall()
        else:
            # General exam (Smart Override): show ALL students in this class
            students = conn.execute(
                "SELECT * FROM students WHERE class=? AND status='approved'",
                (exam_class,)
            ).fetchall()
    except sqlite3.OperationalError:
        # Fallback if specialisation column doesn't exist
        students = conn.execute(
            "SELECT * FROM students WHERE class=?", 
            (exam_class,)
        ).fetchall()
    
    results = []
    for student in students:
        score = conn.execute(
            "SELECT score, total FROM scores WHERE student_id=? AND exam_id=?",
            (student["id"], exam_id)
        ).fetchone()
        
        display_name = student["full_name"] if "full_name" in student.keys() and student["full_name"] else student["username"]
        results.append({
            "student": display_name,
            "score": score["score"] if score else 0,
            "total": score["total"] if score else 0
        })
    
    conn.close()
    return render_template("teacher_results.html", results=results, exam=exam)


SAMPLE_IMPORT_CSV = (
    "section,question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory\n"
    "\"Section A: Algebra\",\"Solve for $x$: $2x + 6 = 14$\",\"3\",\"4\",\"5\",\"6\",\"B\",\"Subtract 6 to get $2x = 8$, then divide by 2.\",\"no\"\n"
    "\"Section A: Algebra\",\"Factorize $x^2 - 9$ completely.\",\"$(x - 3)(x + 3)$\",\"$(x - 3)^2$\",\"$(x + 3)^2$\",\"$x(x - 9)$\",\"A\",\"Difference of two squares: $a^2 - b^2 = (a - b)(a + b)$.\",\"yes\"\n"
    "\"Section B: Science\",\"What is the chemical formula for water?\",\"$\\ce{CO2}$\",\"$\\ce{H2O}$\",\"$\\ce{NaCl}$\",\"$\\ce{O2}$\",\"B\",\"Water consists of two hydrogen atoms and one oxygen atom.\",\"no\"\n"
    "\"Section B: Science\",\"What is the SI unit of Force?\",\"Joule\",\"Watt\",\"Newton\",\"Pascal\",\"C\",\"Force is measured in Newtons ($1\\,\\text{N} = 1\\,\\text{kg}\\cdot\\text{m/s}^2$).\",\"no\"\n"
)


@teacher_bp.route("/teacher/import_exam/sample.csv", methods=["GET"])
def download_sample_import_csv():
    if "teacher_id" not in session:
        return redirect("/")
    return Response(
        SAMPLE_IMPORT_CSV,
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=cognitara_exam_template.csv"},
    )


def _parse_exam_csv_to_sections(raw_csv: str):
    """Parse AI-friendly or standard CSV exam text into ordered sections."""
    import csv as _csv
    import io as _io

    text = (raw_csv or "").strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].strip().startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()

    reader = _csv.reader(_io.StringIO(text))
    csv_rows = [r for r in reader if r and any(str(c).strip() for c in r)]
    if not csv_rows:
        return []

    hdr = [h.strip().lower().replace(" ", "_") for h in csv_rows[0]]
    has_hdr = any("question" in h or h == "q" for h in hdr)
    data_rows = csv_rows[1:] if has_hdr else csv_rows

    col_map = {
        "section": None,
        "question": 0,
        "option1": 1,
        "option2": 2,
        "option3": 3,
        "option4": 4,
        "answer": 5,
        "explanation": 6,
        "mandatory": None,
    }
    if has_hdr:
        for idx, h in enumerate(hdr):
            if "section" in h or "part" in h or "topic" in h:
                col_map["section"] = idx
            elif "question" in h or h == "q":
                col_map["question"] = idx
            elif h in ("option_a", "option1", "opt_a", "opt1", "a") or "option_1" in h or "optiona" in h:
                col_map["option1"] = idx
            elif h in ("option_b", "option2", "opt_b", "opt2", "b") or "option_2" in h or "optionb" in h:
                col_map["option2"] = idx
            elif h in ("option_c", "option3", "opt_c", "opt3", "c") or "option_3" in h or "optionc" in h:
                col_map["option3"] = idx
            elif h in ("option_d", "option4", "opt_d", "opt4", "d") or "option_4" in h or "optiond" in h:
                col_map["option4"] = idx
            elif "answer" in h or "ans" in h or "correct" in h:
                col_map["answer"] = idx
            elif "explanation" in h or "exp" in h or "hint" in h:
                col_map["explanation"] = idx
            elif "mandatory" in h or "required" in h:
                col_map["mandatory"] = idx

    grouped = {}
    section_order = []

    def gv(row, key, default=""):
        idx = col_map.get(key)
        return row[idx].strip() if idx is not None and idx < len(row) else default

    for r in data_rows:
        q_text = _normalize_csv_latex(gv(r, "question"))
        if not q_text:
            continue
        o1 = _normalize_csv_latex(gv(r, "option1"))
        o2 = _normalize_csv_latex(gv(r, "option2"))
        o3 = _normalize_csv_latex(gv(r, "option3"))
        o4 = _normalize_csv_latex(gv(r, "option4"))
        if not o1 and not o2:
            continue
        ans_raw = _normalize_csv_latex(gv(r, "answer"))
        ans_clean = ans_raw.strip().upper().replace("OPTION ", "").replace("OPT ", "").strip()
        ans_num = 1
        if ans_clean in ("2", "B") or (o2 and ans_raw.strip().lower() == o2.strip().lower()):
            ans_num = 2
        elif ans_clean in ("3", "C") or (o3 and ans_raw.strip().lower() == o3.strip().lower()):
            ans_num = 3
        elif ans_clean in ("4", "D") or (o4 and ans_raw.strip().lower() == o4.strip().lower()):
            ans_num = 4

        sec_name = gv(r, "section") or "Section A"
        mand_raw = gv(r, "mandatory").lower()
        mandatory = mand_raw in ("1", "true", "yes", "y", "mandatory")

        if sec_name not in grouped:
            grouped[sec_name] = []
            section_order.append(sec_name)

        grouped[sec_name].append({
            "text": q_text,
            "opt1": o1,
            "opt2": o2,
            "opt3": o3,
            "opt4": o4,
            "answer": ans_num,
            "explanation": _normalize_csv_latex(gv(r, "explanation")),
            "mandatory": mandatory,
        })

    return [
        {
            "name": sec_name,
            "questionsToShow": len(grouped[sec_name]),
            "randomize": 1,
            "questions": grouped[sec_name],
        }
        for sec_name in section_order
    ]


@teacher_bp.route("/teacher/import_exam", methods=["GET", "POST"])
def import_exam():
    if "teacher_id" not in session:
        return redirect("/")

    teacher_id = session["teacher_id"]

    if request.method == "POST":
        file = request.files.get('csv_file') or request.files.get('file') or request.files.get('json_file')
        pasted_csv = (request.form.get('csv_text') or '').strip()
        questions_json_raw = (request.form.get('questions_json') or '').strip()
        json_body = request.get_json(silent=True) if request.is_json else None

        if json_body and isinstance(json_body.get("questions"), list):
            questions_json_raw = json.dumps(json_body.get("questions"))

        if (not file or file.filename == '') and not pasted_csv and not questions_json_raw:
            return Response(json.dumps({"success": False, "error": "Please upload a document or CSV file, or paste questions first."}), status=400, mimetype="application/json")

        fname = (file.filename or "").lower() if file else ""
        exam_data = None

        if questions_json_raw:
            try:
                from cognitara.services.document_parser import resolve_answer_letter
                raw_qs = json.loads(questions_json_raw)
                if not isinstance(raw_qs, list) or not raw_qs:
                    return Response(json.dumps({"success": False, "error": "No valid questions found to import."}), status=400, mimetype="application/json")
                sec_buckets = {}
                sec_order_keys = []
                for q in raw_qs:
                    if not isinstance(q, dict):
                        continue
                    q_text = _normalize_csv_latex(str(q.get("question") or q.get("text") or "")).strip()
                    opt1 = _normalize_csv_latex(str(q.get("option1") or q.get("opt1") or "")).strip()
                    opt2 = _normalize_csv_latex(str(q.get("option2") or q.get("opt2") or "")).strip()
                    opt3 = _normalize_csv_latex(str(q.get("option3") or q.get("opt3") or "")).strip()
                    opt4 = _normalize_csv_latex(str(q.get("option4") or q.get("opt4") or "")).strip()
                    if not q_text or (not opt1 and not opt2):
                        continue
                    sec_name = str(q.get("section") or q.get("section_name") or "Section A").strip() or "Section A"
                    if sec_name not in sec_buckets:
                        sec_buckets[sec_name] = []
                        sec_order_keys.append(sec_name)
                    ans_letter = resolve_answer_letter(str(q.get("answer") or "A"), opt1, opt2, opt3, opt4) or "A"
                    ans_num = {"A": 1, "B": 2, "C": 3, "D": 4}.get(ans_letter, 1)
                    sec_buckets[sec_name].append({
                        "text": q_text,
                        "opt1": opt1,
                        "opt2": opt2,
                        "opt3": opt3,
                        "opt4": opt4,
                        "answer": ans_num,
                        "explanation": _normalize_csv_latex(str(q.get("explanation") or "")).strip(),
                        "mandatory": bool(q.get("mandatory")),
                        "img": str(q.get("image_data") or q.get("img") or "") or None,
                    })
                parsed_sections = [
                    {"name": sn, "questionsToShow": 0, "randomize": 1, "questions": sec_buckets[sn], "groups": []}
                    for sn in sec_order_keys if sec_buckets[sn]
                ]
                if not parsed_sections:
                    return Response(json.dumps({"success": False, "error": "No valid questions with options were provided."}), status=400, mimetype="application/json")
                src = json_body if isinstance(json_body, dict) else request.form
                exam_title = str(src.get("name") or "").strip() or "Imported Exam"
                exam_data = {
                    "name": exam_title,
                    "class": str(src.get("class") or "").strip() or session.get("class", ""),
                    "subject": str(src.get("subject") or "").strip() or "General",
                    "specialisation": str(src.get("specialisation") or "").strip() or "General",
                    "duration": max(1, int(src.get("duration") or 60)),
                    "maxWarnings": max(1, int(src.get("maxWarnings") or 5)),
                    "calculator": str(src.get("calculator") or "none").strip(),
                    "sections": parsed_sections,
                }
            except Exception as e:
                return Response(json.dumps({"success": False, "error": f"Invalid questions payload: {str(e)}"}), status=400, mimetype="application/json")
        elif pasted_csv or fname.endswith('.csv') or (file and not fname.endswith('.json')):
            try:
                raw_csv = pasted_csv if pasted_csv else file.read().decode('utf-8-sig', errors='replace')
                parsed_sections = _parse_exam_csv_to_sections(raw_csv)
                if not parsed_sections:
                    return Response(json.dumps({"success": False, "error": "No valid questions found in CSV. Check that each row has question, option_a, option_b, option_c, option_d, and correct_answer."}), status=400, mimetype="application/json")

                default_title = os.path.splitext(file.filename)[0].replace('_', ' ').replace('-', ' ').title() if (file and file.filename) else "Imported CSV Exam"
                exam_title = (request.form.get("name") or "").strip() or default_title
                exam_data = {
                    "name": exam_title,
                    "class": (request.form.get("class") or "").strip() or session.get("class", ""),
                    "subject": (request.form.get("subject") or "").strip() or "General",
                    "specialisation": (request.form.get("specialisation") or "").strip() or "General",
                    "duration": max(1, int(request.form.get("duration") or 60)),
                    "maxWarnings": max(1, int(request.form.get("maxWarnings") or 5)),
                    "calculator": (request.form.get("calculator") or "none").strip(),
                    "sections": parsed_sections,
                }
            except Exception as e:
                return Response(json.dumps({"success": False, "error": f"Invalid CSV file format: {str(e)}"}), status=400, mimetype="application/json")
        else:
            try:
                exam_data = json.loads(file.read().decode('utf-8'))
            except Exception:
                return Response(json.dumps({"success": False, "error": "Invalid JSON file"}), status=400, mimetype="application/json")

        conn = get_db_connection()

        name = (exam_data.get("name") or "Imported Exam").strip()
        target_class = (exam_data.get("class") or "").strip()
        specialisation_tag = (exam_data.get("specialisation") or "General").strip()
        raw_subject_tag = (exam_data.get("subject") or request.form.get("subject") or "General").strip()
        from cognitara.services.subject_service import list_subjects, resolve_registered_subject
        active_catalog = list_subjects(conn, include_inactive=False)
        has_custom_catalog = any(str(s.get("name") or "").strip().lower() != "general" for s in active_catalog)
        resolved_subj = resolve_registered_subject(conn, raw_subject_tag)
        if has_custom_catalog and not resolved_subj:
            conn.close()
            return Response(json.dumps({
                "success": False,
                "error": f"Subject '{raw_subject_tag}' is not in the school's registered course catalog. Pick a registered subject from the dropdown.",
            }), status=400, mimetype="application/json")
        subject_tag = resolved_subj["name"] if resolved_subj else (raw_subject_tag or "General")
        subject_id = resolved_subj["id"] if resolved_subj else None
        duration = max(1, int(exam_data.get("duration", 60)))
        max_warnings = max(1, int(exam_data.get("maxWarnings", 5)))
        calculator_type = (exam_data.get("calculator") or "none").strip()

        # Fallback target_class to teacher's first assigned class if omitted
        if not target_class:
            try:
                first_row = conn.execute(
                    "SELECT class_name FROM teacher_class_assignments WHERE teacher_id=? ORDER BY id LIMIT 1",
                    (teacher_id,),
                ).fetchone()
                if first_row:
                    target_class = first_row["class_name"]
            except sqlite3.OperationalError:
                pass
        if not target_class:
            t_row = conn.execute("SELECT class FROM teachers WHERE id=?", (teacher_id,)).fetchone()
            target_class = (t_row["class"] if t_row and t_row["class"] else "SS 1")

        # Verify teacher is authorized for this class/specialisation
        allowed = False
        try:
            allowed = conn.execute("""
                SELECT id FROM teacher_class_assignments
                WHERE teacher_id=? AND class_name=? AND specialisation=?
            """, (teacher_id, target_class, specialisation_tag)).fetchone()

            if not allowed:
                allowed = conn.execute("""
                    SELECT id FROM teacher_class_assignments
                    WHERE teacher_id=? AND class_name=?
                """, (teacher_id, target_class)).fetchone()
        except sqlite3.OperationalError:
            teacher = conn.execute("SELECT class FROM teachers WHERE id=?", (teacher_id,)).fetchone()
            allowed = teacher and teacher["class"] == target_class

        if not allowed:
            conn.close()
            return Response(json.dumps({
                "success": False,
                "error": f"You are not authorized to create exams for {target_class} ({specialisation_tag}). Select one of your assigned classes."
            }), status=403, mimetype="application/json")

        cursor = conn.cursor()
        try:
            cursor.execute("""
                INSERT INTO exams (name, class, duration, teacher_id, subject_tag, subject_id, specialisation_tag, max_warnings, calculator_type, active)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
            """, (name, target_class, duration, teacher_id, subject_tag, subject_id, specialisation_tag, max_warnings, calculator_type))
        except sqlite3.OperationalError:
            cursor.execute("""
                INSERT INTO exams (name, class, duration, teacher_id, subject_tag, specialisation_tag, active)
                VALUES (?, ?, ?, ?, ?, ?, 0)
            """, (name, target_class, duration, teacher_id, subject_tag, specialisation_tag))

        exam_id = cursor.lastrowid
        sections = exam_data.get("sections", [])
        total_questions = 0

        def _save_b64_image(raw_b64, prefix_name):
            try:
                import base64 as _b64
                from io import BytesIO as _BytesIO
                from PIL import Image as _Image

                if not raw_b64 or not isinstance(raw_b64, str):
                    return None
                payload = raw_b64.split(",", 1)[1] if "," in raw_b64 else raw_b64
                raw_bytes = _b64.b64decode(payload, validate=False)
                if not raw_bytes or len(raw_bytes) > 15 * 1024 * 1024:
                    return None
                _Image.MAX_IMAGE_PIXELS = 40_000_000
                with _Image.open(_BytesIO(raw_bytes)) as _im:
                    _im.verify()
                fname = f"{prefix_name}.jpg"
                save_path = get_upload_path(fname)
                os.makedirs(os.path.dirname(save_path), exist_ok=True)
                with open(save_path, "wb") as _f:
                    _f.write(raw_bytes)
                return fname
            except Exception:
                return None

        for sec_order, section in enumerate(sections):
            section_name = section.get("name", f"Section {sec_order + 1}")
            try:
                questions_to_show = max(0, int(section.get("questionsToShow", 0) or 0))
            except (TypeError, ValueError):
                questions_to_show = 0
            try:
                randomize = 1 if int(section.get("randomize", 1)) else 0
            except (TypeError, ValueError):
                randomize = 1

            cursor.execute("""
                INSERT INTO exam_sections (exam_id, section_name, questions_to_show, randomize, section_order, active)
                VALUES (?, ?, ?, ?, ?, 1)
            """, (exam_id, section_name, questions_to_show, randomize, sec_order))
            section_id = cursor.lastrowid

            for q_order, q in enumerate(section.get("questions", [])):
                question_text = q.get("text", "")
                opt1 = q.get("opt1", "")
                opt2 = q.get("opt2", "")
                opt3 = q.get("opt3", "")
                opt4 = q.get("opt4", "")
                answer_num = q.get("answer", 1)
                explanation = q.get("explanation", "")
                mandatory = 1 if q.get("mandatory") else 0

                answer_text = opt1
                if answer_num == 2: answer_text = opt2
                elif answer_num == 3: answer_text = opt3
                elif answer_num == 4: answer_text = opt4

                image_filename = (
                    _save_b64_image(q.get("img"), f"exam_{exam_id}_{section_id}_{q_order}_{int(datetime.now().timestamp())}")
                    if q.get("img") else None
                )

                try:
                    cursor.execute("""
                        INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order, explanation)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, (exam_id, section_id, question_text, opt1, opt2, opt3, opt4, answer_text, image_filename, mandatory, q_order, explanation))
                except sqlite3.OperationalError:
                    cursor.execute("""
                        INSERT INTO questions (exam_id, section_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, (exam_id, section_id, question_text, opt1, opt2, opt3, opt4, answer_text, image_filename, mandatory, q_order))
                total_questions += 1

            for grp_order, group in enumerate(section.get("groups", [])):
                group_name = group.get("name", f"Group {grp_order + 1}")
                group_type = group.get("type", "normal")
                group_content = group.get("content", "")
                instruction_text = group.get("instruction", "")

                group_image = (
                    _save_b64_image(group.get("img"), f"exam_grp_{exam_id}_{section_id}_{grp_order}_{int(datetime.now().timestamp())}")
                    if group.get("img") else None
                )

                cursor.execute("""
                    INSERT INTO exam_question_groups (exam_id, section_id, group_name, group_type, group_content, group_image, instruction_text, display_order)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, (exam_id, section_id, group_name, group_type, group_content, group_image, instruction_text, grp_order))
                group_id = cursor.lastrowid

                for gq_order, gq in enumerate(group.get("questions", [])):
                    question_text = gq.get("text", "")
                    opt1 = gq.get("opt1", "")
                    opt2 = gq.get("opt2", "")
                    opt3 = gq.get("opt3", "")
                    opt4 = gq.get("opt4", "")
                    answer_num = gq.get("answer", 1)
                    explanation = gq.get("explanation", "")
                    mandatory = 1 if gq.get("mandatory") else 0

                    answer_text = opt1
                    if answer_num == 2: answer_text = opt2
                    elif answer_num == 3: answer_text = opt3
                    elif answer_num == 4: answer_text = opt4

                    gq_image = (
                        _save_b64_image(gq.get("img"), f"exam_{exam_id}_{section_id}_g{group_id}_{gq_order}_{int(datetime.now().timestamp())}")
                        if gq.get("img") else None
                    )

                    try:
                        cursor.execute("""
                            INSERT INTO questions (exam_id, section_id, group_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order, explanation)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """, (exam_id, section_id, group_id, question_text, opt1, opt2, opt3, opt4, answer_text, gq_image, mandatory, gq_order, explanation))
                    except sqlite3.OperationalError:
                        cursor.execute("""
                            INSERT INTO questions (exam_id, section_id, group_id, question, option1, option2, option3, option4, answer, image, mandatory, display_order)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """, (exam_id, section_id, group_id, question_text, opt1, opt2, opt3, opt4, answer_text, gq_image, mandatory, gq_order))
                    total_questions += 1

        log_action("Teacher", session.get("username") or session.get("teacher_username") or "teacher", f"Imported exam '{name}' with {total_questions} questions", conn=conn)
        conn.commit()
        conn.close()

        return Response(json.dumps({
            "success": True,
            "exam_id": exam_id,
            "questions_count": total_questions,
            "sections_count": len(sections),
            "message": f"Exam '{name}' imported with {total_questions} questions across {len(sections)} section(s)!",
            "redirect": f"/teacher/exam/{exam_id}/settings"
        }), status=200, mimetype="application/json")

    conn = get_db_connection()
    assigned_classes = []
    assigned_specs = ["General"]
    try:
        rows = conn.execute(
            "SELECT DISTINCT class_name, specialisation FROM teacher_class_assignments WHERE teacher_id=? ORDER BY class_name",
            (teacher_id,),
        ).fetchall()
        for r in rows:
            if r["class_name"] and r["class_name"] not in assigned_classes:
                assigned_classes.append(r["class_name"])
            if r["specialisation"] and r["specialisation"] not in assigned_specs:
                assigned_specs.append(r["specialisation"])
    except sqlite3.OperationalError:
        pass
    if not assigned_classes:
        t_row = conn.execute("SELECT class FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        if t_row and t_row["class"]:
            assigned_classes.append(t_row["class"])
    for default_spec in ("Science", "Art", "Commercial"):
        if default_spec not in assigned_specs:
            assigned_specs.append(default_spec)
    from cognitara.services.subject_service import list_subjects
    try:
        active_subjects = list_subjects(conn, include_inactive=False)
    except Exception:
        active_subjects = []
    conn.close()

    return render_template(
        "import_exam.html",
        assigned_classes=assigned_classes,
        assigned_specs=assigned_specs,
        subjects=active_subjects,
    )


@teacher_bp.route("/teacher/download_builder")
def teacher_download_builder():
    """Generate a teacher-specific offline exam builder HTML"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    teacher_id = session["teacher_id"]
    
    # Get teacher's assigned classes and specialisations
    teaching_classes = []
    specialisations_by_class = {}
    
    try:
        class_assignments = conn.execute("""
            SELECT DISTINCT class_name, specialisation 
            FROM teacher_class_assignments 
            WHERE teacher_id=?
            ORDER BY class_name
        """, (teacher_id,)).fetchall()
        
        if class_assignments:
            for ca in class_assignments:
                if ca["class_name"] not in specialisations_by_class:
                    specialisations_by_class[ca["class_name"]] = []
                    teaching_classes.append(ca["class_name"])
                specialisations_by_class[ca["class_name"]].append(ca["specialisation"])
    except sqlite3.OperationalError:
        teacher = conn.execute("SELECT class FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        if teacher and teacher["class"]:
            teaching_classes = [teacher["class"]]
            specialisations_by_class[teacher["class"]] = ["General"]
    
    teacher_name = session["username"]
    conn.close()
    
    # Convert to JSON for embedding in HTML
    import json
    teacher_data = {
        "name": teacher_name,
        "classes": teaching_classes,
        "specialisations": specialisations_by_class
    }
    
    teacher_json = json.dumps(teacher_data)
    
    # Generate the HTML
    html_content = generate_offline_builder_html(teacher_json)
    
    # Create response
    from flask import Response
    return Response(
        html_content,
        mimetype='text/html',
        headers={
            'Content-Disposition': f'attachment; filename=exam_builder_{teacher_name}.html'
        }
    )


@teacher_bp.route('/teacher/pause_exam/<int:attempt_id>', methods=['POST'])
@require_ce_access("exam_manager", attempt_param="attempt_id")
def pause_exam(attempt_id):
    paused_by = session.get('username') or session.get('teacher_id') or 'teacher'
    conn = get_db_connection()
    attempt = conn.execute("SELECT a.*, e.duration FROM ce_attempts a JOIN ce_exams e ON a.exam_id = e.id WHERE a.id=?", (attempt_id,)).fetchone()
    if attempt and attempt["status"] == "in_progress":
        server_rem = calculate_authoritative_remaining_time(attempt, attempt["duration"])
        conn.execute("UPDATE ce_attempts SET is_paused=1, paused_at=CURRENT_TIMESTAMP, paused_by=?, remaining_time=? WHERE id=?", (paused_by, server_rem, attempt_id))
        conn.commit()
    conn.close()
    return {"success": True, "message": "Exam paused"}


@teacher_bp.route('/teacher/resume_exam/<int:attempt_id>', methods=['POST'])
@require_ce_access("exam_manager", attempt_param="attempt_id")
def resume_exam(attempt_id):
    conn = get_db_connection()
    attempt = conn.execute("SELECT status, remaining_time FROM ce_attempts WHERE id=?", (attempt_id,)).fetchone()
    if not attempt:
        conn.close()
        return {"error": "Attempt not found"}, 404
    if attempt["status"] != "in_progress":
        conn.close()
        return {"error": "Attempt is already completed"}, 409
    rem = int(attempt['remaining_time'] or 0)
    if rem <= 0:
        finalize_ce_exam_attempt(attempt_id, conn=conn, auto_submitted_reason="Time expired")
        conn.commit()
        conn.close()
        return {"success": True, "message": "Attempt had 0 seconds remaining and was finalized."}
    new_dl = (get_utc_now() + timedelta(seconds=rem)).strftime('%Y-%m-%d %H:%M:%S')
    conn.execute(
        """
        UPDATE ce_attempts
        SET is_paused=0, paused_at=NULL, paused_by=NULL, resume_requested=0,
            authoritative_deadline=?, last_heartbeat=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
        WHERE id=?
        """,
        (new_dl, attempt_id),
    )
    conn.commit()
    conn.close()
    return {"success": True, "message": "Exam resumed"}


@teacher_bp.route('/teacher/add_time/<int:attempt_id>/<int:extra_minutes>', methods=['POST'])
@require_ce_access("exam_manager", attempt_param="attempt_id")
def add_exam_time(attempt_id, extra_minutes):
    conn = get_db_connection()
    attempt = conn.execute("SELECT a.*, e.duration FROM ce_attempts a JOIN ce_exams e ON a.exam_id = e.id WHERE a.id=?", (attempt_id,)).fetchone()
    if attempt and attempt["status"] == "in_progress":
        if attempt["is_paused"] == 1:
            new_time = (attempt['remaining_time'] or 0) + (extra_minutes * 60)
            conn.execute("UPDATE ce_attempts SET remaining_time=? WHERE id=?", (new_time, attempt_id))
        else:
            cur_rem = calculate_authoritative_remaining_time(attempt, attempt["duration"])
            new_rem = cur_rem + (extra_minutes * 60)
            new_dl = (get_utc_now() + timedelta(seconds=new_rem)).strftime('%Y-%m-%d %H:%M:%S')
            conn.execute("UPDATE ce_attempts SET remaining_time=?, authoritative_deadline=? WHERE id=?", (new_rem, new_dl, attempt_id))
        conn.commit()
    conn.close()
    return {"success": True, "message": f"{extra_minutes} minutes added"}


@teacher_bp.route("/teacher/exam_section/<int:section_id>/toggle_active", methods=["POST"])
def toggle_exam_section_active(section_id):
    """Toggle a regular exam section active/inactive"""
    if "teacher_id" not in session:
        return {"error": "Unauthorized"}, 401
    
    conn = get_db_connection()
    
    section = conn.execute("SELECT exam_id, active, section_name FROM exam_sections WHERE id=?", (section_id,)).fetchone()
    
    if not section:
        conn.close()
        return {"error": "Section not found"}, 404
    if not has_exam_role(teacher_exam_access(conn, int(session["teacher_id"]), int(section["exam_id"])), "editor"):
        conn.close()
        return {"error": "Forbidden: You do not have permission to modify sections on this exam."}, 403
    
    new_status = 0 if section["active"] == 1 else 1
    conn.execute("UPDATE exam_sections SET active=? WHERE id=?", (new_status, section_id))
    conn.commit()
    conn.close()
    
    status_text = "activated" if new_status == 1 else "deactivated"
    return {
        "success": True, 
        "message": f"Section '{section['section_name']}' {status_text}",
        "active": new_status == 1
    }


PROGRESSION_LADDER = {
    "Primary 1": "Primary 2",
    "Primary 2": "Primary 3",
    "Primary 3": "Primary 4",
    "Primary 4": "Primary 5",
    "Primary 5": "Primary 6",
    "Primary 6": "JSS 1",
    "JSS 1": "JSS 2",
    "JSS 2": "JSS 3",
    "JSS 3": "SSS 1",
    "SSS 1": "SSS 2",
    "SSS 2": "SSS 3",
    "SSS 3": "Graduated",
    "Grade 1": "Grade 2",
    "Grade 2": "Grade 3",
    "Grade 3": "Grade 4",
    "Grade 4": "Grade 5",
    "Grade 5": "Grade 6",
    "Grade 6": "Grade 7",
    "Grade 7": "Grade 8",
    "Grade 8": "Grade 9",
    "Grade 9": "Grade 10",
    "Grade 10": "Grade 11",
    "Grade 11": "Grade 12",
    "Grade 12": "Graduated",
}


@teacher_bp.route("/teacher/progression")
def teacher_progression():
    """Class teacher student academic progression workspace"""
    if "teacher_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    teacher = conn.execute("SELECT * FROM teachers WHERE id=?", (session["teacher_id"],)).fetchone()
    if not teacher:
        conn.close()
        return redirect("/teacher")
    
    assigned_class = teacher["class_teacher_of"] if ("class_teacher_of" in teacher.keys() and teacher["class_teacher_of"]) else None
    if not assigned_class or not str(assigned_class).strip():
        conn.close()
        return redirect("/teacher")
    assigned_class = str(assigned_class).strip()
    
    current_session = conn.execute("SELECT name FROM academic_sessions WHERE is_current=1 LIMIT 1").fetchone()
    current_session_name = current_session["name"] if current_session else "2026/2027"
    
    all_classes_rows = conn.execute("SELECT name FROM classes ORDER BY id ASC").fetchall()
    all_classes = [r["name"] for r in all_classes_rows] if all_classes_rows else list(PROGRESSION_LADDER.keys())
    
    students = []
    next_class = ""
    is_specialisation_stage = False
    is_graduation_stage = False
    
    if assigned_class:
        students = conn.execute("""
            SELECT id, username, full_name, class, specialisation, status, photo
            FROM students
            WHERE class = ? AND status = 'approved'
            ORDER BY full_name ASC, username ASC
        """, (assigned_class,)).fetchall()
        
        next_class = PROGRESSION_LADDER.get(assigned_class, "")
        is_specialisation_stage = (assigned_class in ["JSS 3", "Grade 9"])
        is_graduation_stage = (assigned_class in ["SSS 3", "Grade 12"] or next_class == "Graduated")
        
    conn.close()
    return render_template(
        "teacher_progression.html",
        assigned_class=assigned_class,
        students=students,
        next_class=next_class,
        is_specialisation_stage=is_specialisation_stage,
        is_graduation_stage=is_graduation_stage,
        available_classes=all_classes,
        current_session=current_session_name
    )


@teacher_bp.route("/teacher/api/promote_students", methods=["POST"])
def api_teacher_promote_students():
    """Process student academic progression batch transactionally"""
    if "teacher_id" not in session:
        return {"success": False, "error": "Unauthorized"}, 401
    
    data = request.get_json(silent=True) or {}
    students_data = data.get("students", [])
    target_session = (data.get("target_session") or "").strip() or "2027/2028"
    
    if not students_data:
        return {"success": False, "error": "No students provided"}, 400
        
    conn = get_db_connection()
    try:
        teacher = conn.execute("SELECT * FROM teachers WHERE id=?", (session["teacher_id"],)).fetchone()
        assigned_class = teacher["class_teacher_of"] if ("class_teacher_of" in teacher.keys() and teacher["class_teacher_of"]) else None
        
        if not assigned_class:
            conn.close()
            return {"success": False, "error": "Only assigned class teachers can execute progression"}, 403
            
        current_session = conn.execute("SELECT name FROM academic_sessions WHERE is_current=1 LIMIT 1").fetchone()
        from_session_name = current_session["name"] if current_session else "2026/2027"
        
        processed_count = 0
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        
        for item in students_data:
            sid = item.get("student_id")
            action = item.get("action", "promote")
            target_cls = item.get("target_class", "")
            spec = item.get("specialisation")
            
            st = conn.execute("SELECT * FROM students WHERE id=? AND class=?", (sid, assigned_class)).fetchone()
            if not st:
                continue
                
            from_class = st["class"]
            
            # 1. Archive historical snapshot
            conn.execute("""
                INSERT INTO student_enrollment_history (student_id, session_name, class_name, status, specialisation, recorded_at)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (sid, from_session_name, from_class, action, st["specialisation"], now_str))
            
            # 2. Record promotion log
            conn.execute("""
                INSERT INTO student_promotions (student_id, from_class, to_class, from_session, to_session, promoted_by, role, promotion_type, specialisation, timestamp)
                VALUES (?, ?, ?, ?, ?, ?, 'teacher', ?, ?, ?)
            """, (sid, from_class, target_cls, from_session_name, target_session, teacher["username"], action, spec, now_str))
            
            # 3. Update student current record
            if action == "graduate":
                conn.execute("UPDATE students SET class='Graduated', status='alumni' WHERE id=?", (sid,))
            elif action == "promote":
                if spec:
                    conn.execute("UPDATE students SET class=?, specialisation=? WHERE id=?", (target_cls, spec, sid))
                else:
                    conn.execute("UPDATE students SET class=? WHERE id=?", (target_cls, sid))
            elif action == "retain":
                pass
                
            processed_count += 1
            
        conn.commit()
        conn.close()
        return {"success": True, "message": f"Successfully processed progression for {processed_count} students."}
    except Exception as e:
        conn.rollback()
        conn.close()
        return {"success": False, "error": str(e)}, 500


@teacher_bp.route("/teacher/add-student", methods=["GET", "POST"])
@teacher_bp.route("/teacher/add_student", methods=["GET", "POST"])
def teacher_add_student():
    if "teacher_id" not in session:
        if request.is_json or request.headers.get("X-Requested-With") == "XMLHttpRequest":
            return jsonify({"ok": False, "error": "Unauthorized"}), 401
        return redirect("/")

    from cognitara.services.teacher_enrollment import (
        get_teacher_allowed_classes,
        get_teacher_student_reg_mode,
        list_teacher_registered_students,
        register_student_as_teacher,
    )

    conn = get_db_connection()
    try:
        teacher_row = conn.execute(
            "SELECT * FROM teachers WHERE id = ?",
            (session["teacher_id"],),
        ).fetchone()
        if not teacher_row:
            return redirect("/")

        mode = get_teacher_student_reg_mode(conn)
        allowed_classes, is_restricted = get_teacher_allowed_classes(conn, teacher_row["id"])
        wants_json = (
            request.is_json
            or request.headers.get("X-Requested-With") == "XMLHttpRequest"
            or "application/json" in str(request.headers.get("Accept") or "")
        )

        if mode == "disabled":
            if wants_json or request.method == "POST":
                return (
                    jsonify(
                        {
                            "ok": False,
                            "error": "Teacher student registration is currently disabled by your school administrator.",
                        }
                    ),
                    403,
                )
            return (
                render_template(
                    "teacher_add_student.html",
                    mode="disabled",
                    allowed_classes=allowed_classes,
                    is_restricted=is_restricted,
                    recent_students=[],
                    teacher=dict(teacher_row),
                ),
                403,
            )

        if request.method == "POST":
            payload = request.get_json(silent=True)
            if payload is None:
                payload = dict(request.form)
            photo_filename = "default.png"
            photo_file = request.files.get("photo")
            if photo_file and photo_file.filename:
                safe_user = secure_filename(str(payload.get("username") or "student")) or "student"
                photo_filename = f"stu_{safe_user}_{int(datetime.now().timestamp())}.jpg"
                save_path = get_upload_path(photo_filename)
                compress_image(photo_file, save_path, 50)
            payload["photo"] = photo_filename

            res = register_student_as_teacher(conn, teacher_row, payload)
            if res.get("ok"):
                conn.commit()
            status_code = int(res.get("status_code") or (201 if res.get("ok") else 400))
            if wants_json:
                return jsonify(res), status_code

            recent_students = list_teacher_registered_students(conn, teacher_row["id"])
            return (
                render_template(
                    "teacher_add_student.html",
                    mode=mode,
                    allowed_classes=allowed_classes,
                    is_restricted=is_restricted,
                    recent_students=recent_students,
                    teacher=dict(teacher_row),
                    result=res,
                ),
                200 if res.get("ok") else status_code,
            )

        recent_students = list_teacher_registered_students(conn, teacher_row["id"])
        return render_template(
            "teacher_add_student.html",
            mode=mode,
            allowed_classes=allowed_classes,
            is_restricted=is_restricted,
            recent_students=recent_students,
            teacher=dict(teacher_row),
        )
    finally:
        conn.close()




