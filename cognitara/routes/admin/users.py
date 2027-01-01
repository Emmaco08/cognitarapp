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
    is_admin, is_teacher, is_student, require_admin, require_teacher, require_student
)
from cognitara.utils.helpers import (
    SafeMathEvaluator, sanitize_html, get_utc_now, log_action, compress_image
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
admin_users_bp = Blueprint('admin_users', __name__)


@admin_users_bp.route("/admin/teachers")
def admin_teachers():
    if "admin_id" not in session:
        return redirect("/")

    conn = get_db_connection()
    try:
        rows = conn.execute("SELECT * FROM teachers ORDER BY id DESC").fetchall()

        assignments_by_teacher = {}
        try:
            a_rows = conn.execute("""
                SELECT teacher_id, class_name, specialisation
                FROM teacher_class_assignments
                ORDER BY class_name ASC, specialisation ASC
            """).fetchall()
            for ar in a_rows:
                tid = ar["teacher_id"]
                assignments_by_teacher.setdefault(tid, []).append({
                    "class_name": (ar["class_name"] or "").strip(),
                    "specialisation": (ar["specialisation"] or "General").strip() or "General",
                })
        except sqlite3.OperationalError:
            pass

        exams_by_teacher = {}
        try:
            e_rows = conn.execute("""
                SELECT teacher_id, COUNT(*) AS cnt
                FROM exams
                WHERE teacher_id IS NOT NULL
                GROUP BY teacher_id
            """).fetchall()
            for er in e_rows:
                exams_by_teacher[er["teacher_id"]] = int(er["cnt"] or 0)
        except sqlite3.OperationalError:
            pass

        teachers = []
        all_classes = set()
        form_teachers_count = 0
        total_authored_exams = 0

        for r in rows:
            td = dict(r)
            tid = td["id"]
            if not td.get("photo"):
                td["photo"] = "default.png"
            t_assigns = assignments_by_teacher.get(tid, [])
            cls_list = []
            spec_list = []
            for a in t_assigns:
                if a["class_name"] and a["class_name"] not in cls_list:
                    cls_list.append(a["class_name"])
                if a["specialisation"] and a["specialisation"] not in spec_list:
                    spec_list.append(a["specialisation"])
            primary_cls = (td.get("class") or "").strip()
            if not cls_list and primary_cls:
                cls_list = [primary_cls]
            if not spec_list:
                spec_list = ["General"]

            for c in cls_list:
                all_classes.add(c)
            form_cls = (td.get("class_teacher_of") or "").strip()
            if form_cls:
                form_teachers_count += 1
                all_classes.add(form_cls)

            authored = exams_by_teacher.get(tid, 0)
            total_authored_exams += authored

            td["display_name"] = (td.get("full_name") or "").strip() or td.get("username") or "Teacher"
            td["assigned_classes"] = cls_list
            td["assigned_specs"] = spec_list
            td["class_teacher_of"] = form_cls
            td["exams_count"] = authored
            teachers.append(td)

        teacher_classes = sorted(all_classes)
        return render_template(
            "admin_teachers.html",
            teachers=teachers,
            teacher_classes=teacher_classes,
            total_teachers=len(teachers),
            form_teachers_count=form_teachers_count,
            classes_covered=len(teacher_classes),
            total_authored_exams=total_authored_exams,
        )
    finally:
        conn.close()


@admin_users_bp.route("/admin/students")
def admin_students():
    if "admin_id" not in session:
        return redirect("/")

    conn = get_db_connection()
    try:
        students = conn.execute(
            "SELECT * FROM students WHERE status='approved' ORDER BY id DESC"
        ).fetchall()

        pending_row = conn.execute(
            "SELECT COUNT(*) AS count FROM pending_registrations WHERE status='pending'"
        ).fetchone()
        pending_count = int(pending_row["count"] or 0) if pending_row else 0

        try:
            attempts_row = conn.execute(
                "SELECT COUNT(*) AS count FROM scores WHERE submitted = 1"
            ).fetchone()
            total_attempts_count = int(attempts_row["count"] or 0) if attempts_row else 0
        except sqlite3.OperationalError:
            attempts_row = conn.execute("SELECT COUNT(*) AS count FROM scores").fetchone()
            total_attempts_count = int(attempts_row["count"] or 0) if attempts_row else 0

        student_classes = sorted({
            (s["class"] or "").strip()
            for s in students
            if s["class"] and str(s["class"]).strip()
        })
        student_specs = sorted({
            (s["specialisation"] or "General").strip() or "General"
            for s in students
            if "specialisation" in s.keys()
        })

        return render_template(
            "admin_students.html",
            students=students,
            student_classes=student_classes,
            student_specs=student_specs,
            total_students=len(students),
            pending_count=pending_count,
            classes_count=len(student_classes),
            total_attempts_count=total_attempts_count,
        )
    finally:
        conn.close()


@admin_users_bp.route("/admin/pending_students")
def pending_students():
    if "admin_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    pending = conn.execute("SELECT * FROM pending_registrations WHERE status='pending' ORDER BY registered_at DESC").fetchall()
    conn.close()
    return render_template("pending_students.html", pending=pending)


@admin_users_bp.route("/admin/approve_student/<int:student_id>")
def approve_student(student_id):
    if "admin_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    
    pending = conn.execute("SELECT * FROM pending_registrations WHERE id=?", (student_id,)).fetchone()
    
    if pending:
        pending_dict = dict(pending)
        uname = str(pending_dict.get("username") or "").strip()
        collision = False
        for tbl in ("students", "teachers", "admins", "ce_students"):
            try:
                if conn.execute(f"SELECT 1 FROM {tbl} WHERE LOWER(username)=LOWER(?) LIMIT 1", (uname,)).fetchone():
                    collision = True
                    break
            except sqlite3.OperationalError:
                pass
        if collision:
            conn.close()
            return "Cannot approve: username is already in use by an existing account.", 409

        specialisation = pending_dict.get('specialisation', 'General')
        reg_role = pending_dict.get('registered_by_role') or 'self'
        reg_id = pending_dict.get('registered_by_teacher_id')
        reg_name = pending_dict.get('registered_by_name') or ''
        
        pwd = pending_dict['password']
        if pwd and not (pwd.startswith("scrypt:") or pwd.startswith("pbkdf2:")):
            pwd = generate_password_hash(pwd)
            
        try:
            conn.execute("""
                INSERT INTO students (
                    username, password, full_name, email, class, specialisation,
                    photo, status, approved_at, registered_by_role, registered_by_teacher_id, registered_by_name
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', CURRENT_TIMESTAMP, ?, ?, ?)
            """, (pending_dict['username'], pwd, pending_dict['full_name'], 
                  pending_dict['email'], pending_dict['class'], specialisation, pending_dict['photo'],
                  reg_role, reg_id, reg_name))
        except sqlite3.OperationalError:
            # Fallback for older schema without provenance or specialisation
            try:
                conn.execute("""
                    INSERT INTO students (username, password, full_name, email, class, specialisation, photo, status, approved_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', CURRENT_TIMESTAMP)
                """, (pending_dict['username'], pwd, pending_dict['full_name'], 
                      pending_dict['email'], pending_dict['class'], specialisation, pending_dict['photo']))
            except sqlite3.OperationalError:
                conn.execute("""
                    INSERT INTO students (username, password, full_name, email, class, photo, status, approved_at)
                    VALUES (?, ?, ?, ?, ?, ?, 'approved', CURRENT_TIMESTAMP)
                """, (pending_dict['username'], pwd, pending_dict['full_name'], 
                      pending_dict['email'], pending_dict['class'], pending_dict['photo']))
        
        conn.execute("DELETE FROM pending_registrations WHERE id=?", (student_id,))
        
        log_action("Admin", session["username"], f"Approved student '{pending_dict['username']}'", conn=conn)
        conn.commit()
    
    conn.close()
    return redirect("/admin/pending_students")


@admin_users_bp.route("/admin/reject_student/<int:student_id>")
def reject_student(student_id):
    if "admin_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    
    pending = conn.execute("SELECT * FROM pending_registrations WHERE id=?", (student_id,)).fetchone()
    
    if pending:
        if pending['photo'] and pending['photo'] != 'default.png':
            photo_path = get_upload_path(pending['photo'])
            if os.path.exists(photo_path):
                try:
                    os.remove(photo_path)
                except OSError:
                    pass
        
        conn.execute("DELETE FROM pending_registrations WHERE id=?", (student_id,))
        
        log_action("Admin", session["username"], f"Rejected student '{pending['username']}'", conn=conn)
        conn.commit()
    
    conn.close()
    return redirect("/admin/pending_students")


@admin_users_bp.route("/admin/edit_teacher/<int:teacher_id>", methods=["GET", "POST"])
def edit_teacher(teacher_id):
    if "admin_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    try:
        teacher = conn.execute("SELECT * FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        
        if not teacher:
            return redirect("/admin")
        
        # Convert teacher to dict for template
        teacher_dict = dict(teacher)
        if not teacher_dict.get('photo'):
            teacher_dict['photo'] = 'default.png'
        
        # Get existing class assignments and convert to list of dicts
        teacher_assignments = []
        try:
            assignments_raw = conn.execute("""
                SELECT DISTINCT class_name, specialisation 
                FROM teacher_class_assignments 
                WHERE teacher_id=?
                ORDER BY class_name
            """, (teacher_id,)).fetchall()
            
            # Convert Row objects to dictionaries
            for assignment in assignments_raw:
                teacher_assignments.append({
                    "class_name": assignment["class_name"],
                    "specialisation": assignment["specialisation"]
                })
        except sqlite3.OperationalError:
            # Fallback to single class from teachers table
            if teacher_dict.get("class"):
                teacher_assignments = [{"class_name": teacher_dict["class"], "specialisation": "General"}]
        
        if request.method == "POST":
            full_name = request.form.get("full_name", "").strip()
            username = request.form["username"].strip()
            password = request.form.get("password", "")
            class_teacher_of = request.form.get("class_teacher_of", "")

            if not full_name:
                return render_template(
                    "edit_teacher.html",
                    teacher=teacher_dict,
                    teacher_assignments=teacher_assignments,
                    error="Teacher full name is required.",
                )

            # Ensure full_name column exists on legacy databases
            try:
                conn.execute("ALTER TABLE teachers ADD COLUMN full_name TEXT DEFAULT ''")
            except sqlite3.OperationalError:
                pass
            conn.execute("UPDATE teachers SET full_name=? WHERE id=?", (full_name, teacher_id))

            # Get multiple class assignments
            class_names = request.form.getlist("class_name")
            specialisations = request.form.getlist("specialisation")
            
            file = request.files.get('photo')
            
            # Update password if provided
            if password:
                conn.execute("UPDATE teachers SET password=? WHERE id=?", (generate_password_hash(password), teacher_id))
            
            # Update class_teacher_of
            try:
                conn.execute("UPDATE teachers SET class_teacher_of=? WHERE id=?", (class_teacher_of, teacher_id))
            except sqlite3.OperationalError:
                pass
            
            # Handle photo upload
            if file and file.filename != "":
                if teacher_dict.get('photo') and teacher_dict['photo'] != "default.png":
                    old_path = get_upload_path(teacher_dict['photo'])
                    if os.path.exists(old_path):
                        try:
                            os.remove(old_path)
                        except Exception:
                            pass
                
                safe_user = secure_filename(username) or f"user_{teacher_id}"
                filename = f"teacher_{safe_user}_{int(datetime.now().timestamp())}.jpg"
                save_path = get_upload_path(filename)
                success = compress_image(file, save_path, 50)
                if success:
                    conn.execute("UPDATE teachers SET photo=? WHERE id=?", (filename, teacher_id))
            
            # Update class assignments
            try:
                conn.execute("DELETE FROM teacher_class_assignments WHERE teacher_id=?", (teacher_id,))
                seen_assignments = set()
                for class_name, specialisation in zip(class_names, specialisations):
                    if class_name and specialisation:
                        assignment_key = (class_name.strip(), specialisation.strip())
                        if assignment_key not in seen_assignments:
                            conn.execute("""
                                INSERT INTO teacher_class_assignments (teacher_id, class_name, specialisation)
                                VALUES (?, ?, ?)
                            """, (teacher_id, assignment_key[0], assignment_key[1]))
                            seen_assignments.add(assignment_key)
                
                if class_names:
                    conn.execute("UPDATE teachers SET class=? WHERE id=?", (class_names[0], teacher_id))
            except sqlite3.OperationalError as e:
                print(f"Error updating assignments: {e}")
                if class_names:
                    conn.execute("UPDATE teachers SET class=? WHERE id=?", (class_names[0], teacher_id))
            
            log_action("Admin", session["username"], f"Updated teacher '{full_name}' (@{teacher_dict['username']})", conn=conn)
            conn.commit()
            return redirect("/admin/teachers")
        
        return render_template("edit_teacher.html", 
                               teacher=teacher_dict, 
                               teacher_assignments=teacher_assignments,
                               error=None)
    finally:
        conn.close()


@admin_users_bp.route("/admin/edit_student/<int:student_id>", methods=["GET", "POST"])
def edit_student(student_id):
    if "admin_id" not in session:
        return redirect("/")
    
    conn = get_db_connection()
    try:
        student = conn.execute("SELECT * FROM students WHERE id=?", (student_id,)).fetchone()
        
        if not student:
            return redirect("/admin")
        
        # Convert to dict for template
        student_dict = dict(student)
        if not student_dict.get('photo'):
            student_dict['photo'] = 'default.png'
        
        # Ensure specialisation has a default value
        if 'specialisation' not in student_dict or student_dict['specialisation'] is None:
            student_dict['specialisation'] = 'General'
        
        if request.method == "POST":
            username = request.form["username"].strip()
            password = request.form.get("password", "")
            class_name = request.form["class"].strip()
            full_name = request.form.get("full_name", "").strip()
            specialisation = request.form.get("specialisation", "General").strip() or "General"
            
            file = request.files.get('photo')
            
            # Update password if provided
            if password:
                conn.execute("UPDATE students SET password=? WHERE id=?", (generate_password_hash(password), student_id))
            
            # Update student details (email field removed from student records)
            try:
                conn.execute("""
                    UPDATE students 
                    SET full_name=?, class=?, specialisation=? 
                    WHERE id=?
                """, (full_name, class_name, specialisation, student_id))
            except sqlite3.OperationalError:
                conn.execute("UPDATE students SET class=? WHERE id=?", (class_name, student_id))
            
            # Handle photo upload
            if file and file.filename != "":
                if student_dict.get('photo') and student_dict['photo'] != "default.png":
                    old_path = get_upload_path(student_dict['photo'])
                    if os.path.exists(old_path):
                        try:
                            os.remove(old_path)
                        except Exception:
                            pass
                
                safe_user = secure_filename(username) or f"user_{student_id}"
                filename = f"student_{safe_user}_{int(datetime.now().timestamp())}.jpg"
                save_path = get_upload_path(filename)
                success = compress_image(file, save_path, 50)
                if success:
                    conn.execute("UPDATE students SET photo=? WHERE id=?", (filename, student_id))
            
            log_action("Admin", session.get("username", "admin"), f"Updated student '{username}'", conn=conn)
            conn.commit()
            return redirect("/admin/students")
        
        return render_template("edit_student.html", student=student_dict)
    finally:
        conn.close()


@admin_users_bp.route("/admin/add_student", methods=["GET","POST"])
def add_student():
    if "admin_id" not in session:
        return redirect("/")
    if request.method == "POST":
        full_name = request.form.get("full_name", "").strip()
        username = request.form["username"].strip()
        password = generate_password_hash(request.form["password"])
        class_name = request.form["class"].strip()
        specialisation = request.form.get("specialisation", "General").strip() or "General"

        if not full_name:
            return render_template("add_student.html", error="Student full name is required.")

        file = request.files.get('photo')
        
        conn = get_db_connection()
        existing = conn.execute("SELECT id FROM students WHERE LOWER(username) = LOWER(?)", (username,)).fetchone()
        
        if existing:
            conn.close()
            return render_template("add_student.html", error="Username already exists!")
        
        filename = "default.png"
        if file and file.filename != "":
            safe_user = secure_filename(username) or "new_student"
            cand_name = f"student_{safe_user}_{int(datetime.now().timestamp())}.jpg"
            save_path = get_upload_path(cand_name)
            if compress_image(file, save_path, 50):
                filename = cand_name
        
        conn.execute("""INSERT INTO students (full_name, username, password, class, specialisation, email, photo, status, approved_at) 
                       VALUES (?, ?, ?, ?, ?, '', ?, 'approved', CURRENT_TIMESTAMP)""",
                     (full_name, username, password, class_name, specialisation, filename))
        log_action("Admin", session.get("username", "admin"), f"Created student '{full_name}' (@{username}, {class_name})", conn=conn)
        conn.commit()
        conn.close()
        return redirect("/admin/students")
    return render_template("add_student.html", error=None)


@admin_users_bp.route("/check_student_username")
def check_student_username():
    username = request.args.get("username", "").strip()
    conn = get_db_connection()
    existing = conn.execute("SELECT id FROM students WHERE LOWER(username) = LOWER(?)", (username,)).fetchone()
    conn.close()
    return {"exists": existing is not None}


@admin_users_bp.route("/admin/add_teacher", methods=["GET", "POST"])
def add_teacher():
    if "admin_id" not in session:
        return redirect("/")
    
    if request.method == "POST":
        full_name = request.form.get("full_name", "").strip()
        username = request.form.get("username", "").strip()
        raw_password = request.form.get("password", "")
        class_teacher_of = request.form.get("class_teacher_of", "").strip()
        
        if not full_name:
            return render_template("add_teacher.html", error="Teacher full name is required.")
        if not username or len(username) < 3:
            return render_template("add_teacher.html", error="Username must be at least 3 characters.")
        if not raw_password or len(raw_password) < 6:
            return render_template("add_teacher.html", error="Password must be at least 6 characters.")

        password = generate_password_hash(raw_password)
        
        # Get multiple class assignments from form
        class_names = request.form.getlist("class_name")
        specialisations = request.form.getlist("specialisation")
        
        file = request.files.get('photo')
        
        conn = get_db_connection()
        try:
            conn.execute("ALTER TABLE teachers ADD COLUMN full_name TEXT DEFAULT ''")
        except sqlite3.OperationalError:
            pass
        
        existing = conn.execute("SELECT id FROM teachers WHERE LOWER(username) = LOWER(?)", (username,)).fetchone()
        if existing:
            conn.close()
            return render_template("add_teacher.html", error="Username already exists!")
        
        filename = "default.png"
        if file and file.filename != "":
            safe_user = secure_filename(username) or "new_teacher"
            cand_name = f"teacher_{safe_user}_{int(datetime.now().timestamp())}.jpg"
            save_path = get_upload_path(cand_name)
            if compress_image(file, save_path, 50):
                filename = cand_name
        
        # Insert teacher with primary class (for backward compatibility)
        primary_class = class_names[0] if class_names else ""
        
        cursor = conn.cursor()
        try:
            cursor.execute("""
                INSERT INTO teachers (username, full_name, password, class, photo, class_teacher_of) 
                VALUES (?, ?, ?, ?, ?, ?)
            """, (username, full_name, password, primary_class, filename, class_teacher_of))
        except sqlite3.OperationalError:
            cursor.execute("""
                INSERT INTO teachers (username, password, class, photo, class_teacher_of) 
                VALUES (?, ?, ?, ?, ?)
            """, (username, password, primary_class, filename, class_teacher_of))
        
        teacher_id = cursor.lastrowid
        
        seen_assignments = set()
        for class_name, specialisation in zip(class_names, specialisations):
            if class_name and specialisation:
                assignment_key = (class_name.strip(), specialisation.strip())
                if assignment_key not in seen_assignments:
                    conn.execute("""
                        INSERT INTO teacher_class_assignments (teacher_id, class_name, specialisation)
                        VALUES (?, ?, ?)
                    """, (teacher_id, assignment_key[0], assignment_key[1]))
                    seen_assignments.add(assignment_key)
        
        log_action("Admin", session.get("username", "admin"), f"Created teacher '{full_name}' (@{username})", conn=conn)
        conn.commit()
        conn.close()
        return redirect("/admin/teachers")
    
    return render_template("add_teacher.html", error=None)


@admin_users_bp.route("/check_teacher_username")
def check_teacher_username():
    username = request.args.get("username")
    conn = get_db_connection()
    existing = conn.execute("SELECT id FROM teachers WHERE username = ?", (username,)).fetchone()
    conn.close()
    return {"exists": existing is not None}


@admin_users_bp.route("/check_admin_username")
def check_admin_username():
    if "admin_id" not in session:
        return {"error": "Unauthorized"}, 401
    username = request.args.get("username", "").strip()
    exclude_id = request.args.get("exclude_id", type=int)
    if not username:
        return {"exists": False}
    conn = get_db_connection()
    if exclude_id:
        existing = conn.execute(
            "SELECT id FROM admin WHERE LOWER(username) = LOWER(?) AND id != ?",
            (username, exclude_id),
        ).fetchone()
    else:
        existing = conn.execute("SELECT id FROM admin WHERE LOWER(username) = LOWER(?)", (username,)).fetchone()
    conn.close()
    return {"exists": existing is not None}


def _fetch_existing_admins(conn):
    from cognitara.database.initialization import ensure_admin_identity_schema
    ensure_admin_identity_schema(conn)
    school_name = "CogniTara School"
    try:
        s_row = conn.execute("SELECT school_name FROM school_settings WHERE id = 1").fetchone()
        if s_row and str(s_row["school_name"] or "").strip():
            school_name = str(s_row["school_name"]).strip()
    except Exception:
        pass
    try:
        rows = conn.execute(
            """
            SELECT id, username,
                   COALESCE(full_name, '') AS full_name,
                   COALESCE(is_superadmin, 0) AS is_superadmin,
                   COALESCE(photo, '') AS photo,
                   updated_at
            FROM admin
            ORDER BY COALESCE(is_superadmin, 0) DESC, id ASC
            """
        ).fetchall()
        out = []
        for r in rows:
            is_sup = bool(int(r["is_superadmin"] or 0) == 1)
            raw_fn = str(r["full_name"] or "").strip()
            raw_un = str(r["username"] or "").strip()
            out.append({
                "id": int(r["id"]),
                "username": raw_un,
                "full_name": school_name if is_sup else (raw_fn or raw_un),
                "personal_full_name": raw_fn,
                "is_superadmin": is_sup,
                "photo": str(r["photo"] or "").strip(),
                "updated_at": r["updated_at"],
            })
        return out
    except sqlite3.OperationalError:
        return []


def _is_actor_superadmin(conn, admin_id):
    if not admin_id:
        return False
    try:
        from cognitara.database.initialization import ensure_admin_identity_schema
        ensure_admin_identity_schema(conn)
        row = conn.execute("SELECT COALESCE(is_superadmin, 0) AS is_superadmin FROM admin WHERE id = ?", (admin_id,)).fetchone()
        return bool(row and int(row["is_superadmin"] or 0) == 1)
    except Exception:
        return bool(session.get("is_superadmin"))


@admin_users_bp.route("/admin/add_admin", methods=["GET", "POST"])
def add_admin():
    if "admin_id" not in session:
        return redirect("/")

    conn = get_db_connection()
    current_admin_id = session.get("admin_id")
    current_admin_is_super = _is_actor_superadmin(conn, current_admin_id)

    if request.method == "POST":
        if not validate_csrf():
            admins = _fetch_existing_admins(conn)
            conn.close()
            return render_template(
                "add_admin.html",
                error="Security session expired. Please refresh and try again.",
                success=None,
                existing_admins=admins,
                current_admin_id=current_admin_id,
                current_admin_is_super=current_admin_is_super,
            )
        raw_full_name_present = "full_name" in request.form
        full_name = request.form.get("full_name", "").strip()[:140]
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")
        confirm_password = request.form.get("confirm_password", "")

        if raw_full_name_present and len(full_name) < 2:
            admins = _fetch_existing_admins(conn)
            conn.close()
            return render_template(
                "add_admin.html",
                error="Full name must be at least 2 characters.",
                success=None,
                existing_admins=admins,
                current_admin_id=current_admin_id,
                current_admin_is_super=current_admin_is_super,
            )
        if not username or len(username) < 3:
            admins = _fetch_existing_admins(conn)
            conn.close()
            return render_template(
                "add_admin.html",
                error="Username must be at least 3 characters.",
                success=None,
                existing_admins=admins,
                current_admin_id=current_admin_id,
                current_admin_is_super=current_admin_is_super,
            )
        if not password or len(password) < 6:
            admins = _fetch_existing_admins(conn)
            conn.close()
            return render_template(
                "add_admin.html",
                error="Password must be at least 6 characters.",
                success=None,
                existing_admins=admins,
                current_admin_id=current_admin_id,
                current_admin_is_super=current_admin_is_super,
            )
        if password != confirm_password:
            admins = _fetch_existing_admins(conn)
            conn.close()
            return render_template(
                "add_admin.html",
                error="Passwords do not match.",
                success=None,
                existing_admins=admins,
                current_admin_id=current_admin_id,
                current_admin_is_super=current_admin_is_super,
            )

        existing = conn.execute("SELECT id FROM admin WHERE LOWER(username) = LOWER(?)", (username,)).fetchone()
        if existing:
            admins = _fetch_existing_admins(conn)
            conn.close()
            return render_template(
                "add_admin.html",
                error=f"Administrator username '{username}' already exists.",
                success=None,
                existing_admins=admins,
                current_admin_id=current_admin_id,
                current_admin_is_super=current_admin_is_super,
            )

        effective_full_name = full_name or username
        hashed_pw = generate_password_hash(password)
        conn.execute(
            """
            INSERT INTO admin (username, password, full_name, is_superadmin, updated_at)
            VALUES (?, ?, ?, 0, CURRENT_TIMESTAMP)
            """,
            (username, hashed_pw, effective_full_name),
        )
        log_action("Admin", session.get("username", "admin"), f"Created new admin account '{effective_full_name}' (@{username})", conn=conn)
        conn.commit()
        admins = _fetch_existing_admins(conn)
        conn.close()
        return render_template(
            "add_admin.html",
            error=None,
            success=f"Administrator '{effective_full_name}' (@{username}) created successfully.",
            existing_admins=admins,
            current_admin_id=current_admin_id,
            current_admin_is_super=current_admin_is_super,
        )

    admins = _fetch_existing_admins(conn)
    conn.close()
    return render_template(
        "add_admin.html",
        error=None,
        success=None,
        existing_admins=admins,
        current_admin_id=current_admin_id,
        current_admin_is_super=current_admin_is_super,
    )


@admin_users_bp.route("/admin/edit_admin/<int:admin_id>", methods=["POST"])
def edit_admin(admin_id):
    if "admin_id" not in session:
        return {"error": "Unauthorized"}, 401
    if not validate_csrf():
        return {"error": "Invalid CSRF token"}, 403

    payload = request.get_json(silent=True) if request.is_json else None
    src = payload if isinstance(payload, dict) else request.form

    conn = get_db_connection()
    try:
        from cognitara.database.initialization import ensure_admin_identity_schema
        ensure_admin_identity_schema(conn)

        actor_id = session.get("admin_id")
        actor_is_super = _is_actor_superadmin(conn, actor_id)
        target = conn.execute(
            "SELECT id, username, COALESCE(full_name, '') AS full_name, COALESCE(is_superadmin, 0) AS is_superadmin FROM admin WHERE id = ?",
            (admin_id,),
        ).fetchone()
        if not target:
            return {"error": "Administrator not found."}, 404

        target_is_super = bool(int(target["is_superadmin"] or 0) == 1)
        if target_is_super and not actor_is_super:
            return {"error": "Only the primary Super Admin can edit or reset Super Admin credentials."}, 403

        new_username = str(src.get("username") if src.get("username") is not None else target["username"]).strip()
        new_full_name = str(src.get("full_name") if src.get("full_name") is not None else target["full_name"]).strip()[:140]
        new_password = str(src.get("password") or "")

        if len(new_username) < 3:
            return {"error": "Username must be at least 3 characters."}, 400
        clash = conn.execute(
            "SELECT id FROM admin WHERE LOWER(username) = LOWER(?) AND id != ?",
            (new_username, admin_id),
        ).fetchone()
        if clash:
            return {"error": f"Administrator username '{new_username}' is already taken."}, 409
        if new_password and len(new_password) < 6:
            return {"error": "New password must be at least 6 characters."}, 400

        if target_is_super:
            if new_full_name:
                if len(new_full_name) < 2:
                    return {"error": "School name must be at least 2 characters."}, 400
                conn.execute(
                    "UPDATE school_settings SET school_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1",
                    (new_full_name,),
                )
            if new_password:
                conn.execute(
                    "UPDATE admin SET username = ?, password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (new_username, generate_password_hash(new_password), admin_id),
                )
            else:
                conn.execute(
                    "UPDATE admin SET username = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (new_username, admin_id),
                )
            resolved_display = new_full_name or "CogniTara School"
            try:
                s_row = conn.execute("SELECT school_name FROM school_settings WHERE id = 1").fetchone()
                if s_row and str(s_row["school_name"] or "").strip():
                    resolved_display = str(s_row["school_name"]).strip()
            except Exception:
                pass
        else:
            effective_fn = new_full_name or new_username
            if new_password:
                conn.execute(
                    "UPDATE admin SET full_name = ?, username = ?, password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (effective_fn, new_username, generate_password_hash(new_password), admin_id),
                )
            else:
                conn.execute(
                    "UPDATE admin SET full_name = ?, username = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (effective_fn, new_username, admin_id),
                )
            resolved_display = effective_fn

        if int(admin_id) == int(actor_id or 0):
            session["username"] = new_username
            session["full_name"] = resolved_display

        log_action("Admin", session.get("username", "admin"), f"Updated administrator account '{new_username}' (#{admin_id})", conn=conn)
        conn.commit()

        if request.is_json or request.headers.get("X-Requested-With") == "XMLHttpRequest":
            return {
                "success": True,
                "message": f"Administrator '{resolved_display}' updated.",
                "admin": {
                    "id": admin_id,
                    "username": new_username,
                    "full_name": resolved_display,
                    "is_superadmin": target_is_super,
                },
            }
        return redirect("/admin/add_admin")
    finally:
        conn.close()


@admin_users_bp.route("/admin/delete_admin/<int:admin_id>", methods=["POST"])
def delete_admin(admin_id):
    if "admin_id" not in session:
        return {"error": "Unauthorized"}, 401
    if not validate_csrf():
        return {"error": "Invalid CSRF token"}, 403
    if admin_id == session.get("admin_id"):
        return {"error": "You cannot remove your own currently active administrator account."}, 400
    conn = get_db_connection()
    try:
        from cognitara.database.initialization import ensure_admin_identity_schema
        ensure_admin_identity_schema(conn)
        total = conn.execute("SELECT COUNT(*) FROM admin").fetchone()[0]
        if total <= 1:
            return {"error": "At least one administrator account must remain active."}, 400
        row = conn.execute(
            "SELECT id, username, COALESCE(is_superadmin, 0) AS is_superadmin FROM admin WHERE id=?",
            (admin_id,),
        ).fetchone()
        if not row:
            return {"error": "Administrator not found."}, 404
        if int(row["is_superadmin"] or 0) == 1:
            return {"error": "The primary desktop Super Admin account cannot be removed."}, 400
        conn.execute("DELETE FROM admin WHERE id=?", (admin_id,))
        log_action("Admin", session.get("username", "admin"), f"Removed administrator account '{row['username']}'", conn=conn)
        conn.commit()
        return {"success": True, "message": f"Administrator '{row['username']}' removed."}
    finally:
        conn.close()


@admin_users_bp.route("/admin/profile", methods=["GET", "POST"])
def admin_profile():
    if "admin_id" not in session:
        return redirect("/")

    conn = get_db_connection()
    try:
        from cognitara.database.initialization import ensure_admin_identity_schema
        ensure_admin_identity_schema(conn)

        admin_id = int(session["admin_id"])
        adm = conn.execute(
            "SELECT id, username, password, COALESCE(full_name, '') AS full_name, COALESCE(is_superadmin, 0) AS is_superadmin, COALESCE(photo, '') AS photo FROM admin WHERE id = ?",
            (admin_id,),
        ).fetchone()
        if not adm:
            session.clear()
            return redirect("/login")

        is_super = bool(int(adm["is_superadmin"] or 0) == 1)
        school_name = "CogniTara School"
        s_row = conn.execute("SELECT school_name FROM school_settings WHERE id = 1").fetchone()
        if s_row and str(s_row["school_name"] or "").strip():
            school_name = str(s_row["school_name"]).strip()

        def _build_profile_ctx():
            cur_adm = conn.execute(
                "SELECT id, username, COALESCE(full_name, '') AS full_name, COALESCE(is_superadmin, 0) AS is_superadmin, COALESCE(photo, '') AS photo FROM admin WHERE id = ?",
                (admin_id,),
            ).fetchone()
            cur_school = school_name
            sr = conn.execute("SELECT school_name FROM school_settings WHERE id = 1").fetchone()
            if sr and str(sr["school_name"] or "").strip():
                cur_school = str(sr["school_name"]).strip()
            sup = bool(int(cur_adm["is_superadmin"] or 0) == 1)
            fn = str(cur_adm["full_name"] or "").strip()
            un = str(cur_adm["username"] or "").strip()
            return {
                "id": int(cur_adm["id"]),
                "username": un,
                "full_name": cur_school if sup else (fn or un),
                "personal_full_name": fn or un,
                "school_name": cur_school,
                "is_superadmin": sup,
                "photo": str(cur_adm["photo"] or "").strip(),
            }

        if request.method == "POST":
            if not validate_csrf():
                return render_template(
                    "admin_profile.html",
                    admin_user=_build_profile_ctx(),
                    error="Security session expired. Please refresh and try again.",
                    success=None,
                )

            new_name = request.form.get("full_name", "").strip()[:140]
            new_username = request.form.get("username", "").strip()[:80]
            current_pw = request.form.get("current_password", "")
            new_pw = request.form.get("new_password", "")
            confirm_pw = request.form.get("confirm_password", "")
            photo_file = request.files.get("photo")

            if len(new_name) < 2:
                return render_template(
                    "admin_profile.html",
                    admin_user=_build_profile_ctx(),
                    error=("School name" if is_super else "Full name") + " must be at least 2 characters.",
                    success=None,
                )
            if len(new_username) < 3:
                return render_template(
                    "admin_profile.html",
                    admin_user=_build_profile_ctx(),
                    error="Username must be at least 3 characters.",
                    success=None,
                )

            clash = conn.execute(
                "SELECT id FROM admin WHERE LOWER(username) = LOWER(?) AND id != ?",
                (new_username, admin_id),
            ).fetchone()
            if clash:
                return render_template(
                    "admin_profile.html",
                    admin_user=_build_profile_ctx(),
                    error=f"Username '{new_username}' is already in use by another administrator.",
                    success=None,
                )

            next_pw_hash = None
            if new_pw or confirm_pw:
                if not current_pw or not verify_and_upgrade_password(conn, "admin", "id", admin_id, adm["password"], current_pw):
                    return render_template(
                        "admin_profile.html",
                        admin_user=_build_profile_ctx(),
                        error="Your current password is incorrect.",
                        success=None,
                    )
                if len(new_pw) < 6:
                    return render_template(
                        "admin_profile.html",
                        admin_user=_build_profile_ctx(),
                        error="New password must be at least 6 characters.",
                        success=None,
                    )
                if new_pw != confirm_pw:
                    return render_template(
                        "admin_profile.html",
                        admin_user=_build_profile_ctx(),
                        error="New passwords do not match.",
                        success=None,
                    )
                next_pw_hash = generate_password_hash(new_pw)

            next_photo = str(adm["photo"] or "").strip()
            if photo_file and getattr(photo_file, "filename", ""):
                safe_user = secure_filename(new_username) or f"admin_{admin_id}"
                cand_name = f"admin_{safe_user}_{int(datetime.now().timestamp())}.jpg"
                save_path = get_upload_path(cand_name)
                if compress_image(photo_file, save_path):
                    next_photo = cand_name
                else:
                    return render_template(
                        "admin_profile.html",
                        admin_user=_build_profile_ctx(),
                        error="Uploaded photo could not be processed. Please choose a valid JPG, PNG, or WEBP image.",
                        success=None,
                    )

            if is_super:
                conn.execute(
                    "UPDATE school_settings SET school_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1",
                    (new_name,),
                )
                if next_pw_hash:
                    conn.execute(
                        "UPDATE admin SET username = ?, password = ?, photo = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (new_username, next_pw_hash, next_photo, admin_id),
                    )
                else:
                    conn.execute(
                        "UPDATE admin SET username = ?, photo = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (new_username, next_photo, admin_id),
                    )
            else:
                if next_pw_hash:
                    conn.execute(
                        "UPDATE admin SET full_name = ?, username = ?, password = ?, photo = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (new_name, new_username, next_pw_hash, next_photo, admin_id),
                    )
                else:
                    conn.execute(
                        "UPDATE admin SET full_name = ?, username = ?, photo = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (new_name, new_username, next_photo, admin_id),
                    )

            session["username"] = new_username
            session["full_name"] = new_name
            session["is_superadmin"] = is_super
            session["photo"] = next_photo

            log_action("Admin", new_username, "Updated administrator profile", conn=conn)
            conn.commit()
            return render_template(
                "admin_profile.html",
                admin_user=_build_profile_ctx(),
                error=None,
                success="Your profile has been saved.",
            )

        return render_template(
            "admin_profile.html",
            admin_user=_build_profile_ctx(),
            error=None,
            success=None,
        )
    finally:
        conn.close()


@admin_users_bp.route("/admin/delete_teacher/<int:teacher_id>", methods=["POST"])
def delete_teacher(teacher_id):
    if "admin_id" not in session:
        return redirect("/") if not request.is_json else ({"error": "Unauthorized"}, 401)
    if not validate_csrf():
        return {"error": "Invalid CSRF token"}, 403
    conn = get_db_connection()
    try:
        teacher = conn.execute("SELECT username, photo FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        if not teacher:
            return {"error": "Teacher not found"}, 404
        
        conn.execute("BEGIN TRANSACTION")
        # Unlink any exams created by this teacher
        conn.execute("UPDATE exams SET teacher_id=NULL WHERE teacher_id=?", (teacher_id,))
        # Delete class assignments
        conn.execute("DELETE FROM teacher_class_assignments WHERE teacher_id=?", (teacher_id,))
        # Delete teacher
        conn.execute("DELETE FROM teachers WHERE id=?", (teacher_id,))
        log_action("Admin", session["username"], f"Deleted teacher '{teacher['username']}'", conn=conn)
        conn.commit()
        
        # Clean up photo
        if teacher["photo"] and teacher["photo"] != "default.png":
            photo_path = get_upload_path(teacher["photo"])
            if os.path.exists(photo_path):
                try:
                    os.remove(photo_path)
                except Exception:
                    pass
    except Exception as e:
        conn.rollback()
        return {"error": str(e)}, 500
    finally:
        conn.close()

    if request.is_json or 'fetch' in request.headers.get('Sec-Fetch-Mode', '') or request.headers.get('X-Requested-With') == 'XMLHttpRequest':
        return {"success": True, "message": f"Teacher '{teacher['username']}' deleted successfully"}
    return redirect("/admin")


@admin_users_bp.route("/admin/delete_student/<int:student_id>", methods=["POST"])
def delete_student(student_id):
    if "admin_id" not in session:
        return redirect("/") if not request.is_json else ({"error": "Unauthorized"}, 401)
    if not validate_csrf():
        return {"error": "Invalid CSRF token"}, 403
    conn = get_db_connection()
    try:
        student = conn.execute("SELECT username, photo FROM students WHERE id=?", (student_id,)).fetchone()
        if not student:
            return {"error": "Student not found"}, 404
        
        conn.execute("BEGIN TRANSACTION")
        # 1. Delete question responses FIRST to respect FK attempt_id -> scores.id and student_id -> students.id
        conn.execute("DELETE FROM exam_question_responses WHERE student_id=?", (student_id,))
        # 2. Delete warning logs
        conn.execute("DELETE FROM warning_logs WHERE student_id=?", (student_id,))
        # 3. Delete enrollment history if table exists
        if conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='student_enrollment_history'").fetchone():
            conn.execute("DELETE FROM student_enrollment_history WHERE student_id=?", (student_id,))
        # 4. Delete scores
        conn.execute("DELETE FROM scores WHERE student_id=?", (student_id,))
        # 5. Delete student (never touch ce_students - independent ID sequence!)
        conn.execute("DELETE FROM students WHERE id=?", (student_id,))
        log_action("Admin", session["username"], f"Deleted student '{student['username']}'", conn=conn)
        conn.commit()
        
        # Clean up photo
        if student["photo"] and student["photo"] != "default.png":
            photo_path = get_upload_path(student["photo"])
            if os.path.exists(photo_path):
                try:
                    os.remove(photo_path)
                except Exception:
                    pass
    except Exception as e:
        conn.rollback()
        return {"error": str(e)}, 500
    finally:
        conn.close()

    if request.is_json or 'fetch' in request.headers.get('Sec-Fetch-Mode', '') or request.headers.get('X-Requested-With') == 'XMLHttpRequest':
        return {"success": True, "message": f"Student '{student['username']}' deleted successfully"}
    return redirect("/admin")


