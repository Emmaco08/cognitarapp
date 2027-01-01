"""
Offline Desktop Studio routes for Standardized CBT Examinations (JAMB UTME today,
extensible to WAEC WASSCE, NECO SSCE, JUPEB, BECE).

All exam generation and live candidate sessions read strictly from our local SQLite
`cognitara_bank.db` mirror so schools operate 100% offline, while silent background
delta syncs keep `cognitara_bank.db` updated automatically whenever online.
"""
from __future__ import annotations

import json
import mimetypes
import os
import sqlite3
from datetime import timedelta
from typing import Any, Dict, List

from flask import Blueprint, jsonify, redirect, render_template, request, send_file, session

from cognitara.database.connection import get_db_connection
from cognitara.security.permissions import is_admin, is_teacher, require_admin, require_teacher
from cognitara.services.grading_service import finalize_regular_exam_attempt
from cognitara.services.standardized_bank_sync import (
    cache_question_media_batch_async,
    ensure_bank_media_cached,
    maybe_silent_sync_bank_async,
    sync_bank_from_cloud,
)
from cognitara.services.standardized_exam_engine import (
    assemble_standardized_paper,
    get_bank_catalog,
    get_bank_topics_for_subject,
    grade_standardized_paper,
    normalize_std_config,
)
from cognitara.services.timing_service import calculate_authoritative_remaining_time
from cognitara.services.usage_telemetry import record_feature_usage
from cognitara.utils.helpers import get_utc_now, log_action

standardized_bp = Blueprint("standardized", __name__)


def record_feature_hit(feature_key: str, role: str = "system", actor_id: Any = "") -> None:
    try:
        conn = get_db_connection()
        try:
            record_feature_usage(
                conn,
                feature_key=feature_key,
                role=role,
                actor_key=str(actor_id or ""),
            )
        finally:
            conn.close()
    except Exception:
        pass


def _parse_json(raw: Any, default: Any) -> Any:
    if isinstance(raw, (dict, list)):
        return raw
    if not raw:
        return default
    try:
        return json.loads(str(raw))
    except Exception:
        return default


def _get_teacher_classes_and_specs(conn, teacher_id: int) -> tuple[List[str], Dict[str, List[str]]]:
    t_row = conn.execute("SELECT * FROM teachers WHERE id=?", (teacher_id,)).fetchone()
    t_dict = dict(t_row) if t_row else {}
    classes: List[str] = []
    for col in ("teaching_classes", "classes", "class"):
        raw_val = t_dict.get(col)
        if not raw_val:
            continue
        parsed = _parse_json(raw_val, None)
        if isinstance(parsed, list):
            classes = [str(c).strip() for c in parsed if str(c).strip()]
        else:
            classes = [c.strip() for c in str(raw_val).split(",") if c.strip()]
        if classes:
            break
    if not classes:
        classes = [
            str(r["name"]).strip()
            for r in conn.execute("SELECT name FROM classes ORDER BY id").fetchall()
            if r["name"]
        ]
    if not classes:
        classes = ["SS 3", "SS 2", "SS 1"]

    spec_by_class = _parse_json(t_dict.get("specialisations_by_class") or "{}", {})
    fallback_raw = t_dict.get("specialisations") or ""
    parsed_fb = _parse_json(fallback_raw, None)
    if isinstance(parsed_fb, list):
        fallback_specs = [str(s).strip() for s in parsed_fb if str(s).strip()]
    else:
        fallback_specs = [s.strip() for s in str(fallback_raw).split(",") if s.strip()]
    out_specs: Dict[str, List[str]] = {}
    for cls in classes:
        raw_list = spec_by_class.get(cls) if isinstance(spec_by_class, dict) else None
        vals: List[str] = []
        if isinstance(raw_list, list) and raw_list:
            vals = [str(x).strip() for x in raw_list if str(x).strip()]
        else:
            vals = list(fallback_specs)
        if "General" not in vals:
            vals.insert(0, "General")
        out_specs[cls] = vals
    return classes, out_specs


def _materialize_shared_paper(conn, exam_id: int, paper: Dict[str, Any]) -> None:
    """
    Materialize a shared JAMB paper into standard `exam_sections`, `question_groups`,
    and `questions` rows so CogniTara Question Manager, Preview, and Analytics work natively.
    """
    cur = conn.cursor()
    section_id_by_subj: Dict[int, int] = {}
    for idx, subj in enumerate(paper.get("subjects") or [], start=1):
        sid = int(subj["subject_id"])
        cur.execute(
            """
            INSERT INTO exam_sections (exam_id, section_name, section_order, questions_to_show, randomize, active)
            VALUES (?, ?, ?, ?, 0, 1)
            """,
            (exam_id, str(subj["name"]), idx, int(subj["question_count"])),
        )
        section_id_by_subj[sid] = int(cur.lastrowid)

    group_id_by_passage: Dict[str, int] = {}
    grp_order = 0
    for q_idx, q in enumerate(paper.get("questions") or [], start=1):
        sid = int(q["subject_id"])
        sec_id = section_id_by_subj.get(sid)
        grp_id = None
        passage = q.get("passage")
        if isinstance(passage, dict) and passage.get("id"):
            pkey = f"{sid}:{passage['id']}"
            if pkey not in group_id_by_passage:
                grp_order += 1
                cur.execute(
                    """
                    INSERT INTO exam_question_groups (
                        exam_id, section_id, group_name, group_type,
                        group_content, instruction_text, display_order
                    )
                    VALUES (?, ?, ?, 'passage', ?, ?, ?)
                    """,
                    (
                        exam_id,
                        sec_id,
                        str(passage.get("title") or q.get("section_label") or "Passage")[:180],
                        str(passage.get("body") or ""),
                        str(q.get("section_instruction") or ""),
                        grp_order,
                    ),
                )
                group_id_by_passage[pkey] = int(cur.lastrowid)
            grp_id = group_id_by_passage[pkey]

        opts = {o["key"]: o["text"] for o in (q.get("options") or [])}
        ans_letter = str(q.get("answer") or "A").upper()[:1]
        ans_text = opts.get(ans_letter) or opts.get("A") or ans_letter
        cur.execute(
            """
            INSERT INTO questions (
                exam_id, section_id, group_id, question,
                option1, option2, option3, option4, answer,
                display_order, mandatory, difficulty, explanation,
                bank_question_id, bank_section, bank_year, bank_image_path
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
            """,
            (
                exam_id,
                sec_id,
                grp_id,
                str(q["body"]),
                str(opts.get("A") or ""),
                str(opts.get("B") or ""),
                str(opts.get("C") or ""),
                str(opts.get("D") or ""),
                str(ans_text),
                int(q.get("subject_number") or q_idx),
                str(q.get("difficulty") or "medium"),
                str(q.get("explanation") or ""),
                str(q["question_id"]),
                str(q.get("section_key") or ""),
                int(q.get("source_year") or 2024),
                str(q.get("image_path") or ""),
            ),
        )


@standardized_bp.route("/teacher/jamb-cbt")
@standardized_bp.route("/teacher/standardized-cbt")
def teacher_jamb_cbt_page():
    if not is_teacher():
        return redirect("/login")
    maybe_silent_sync_bank_async()
    record_feature_hit("jamb_cbt_builder", role="teacher", actor_id=session.get("teacher_id"))

    conn = get_db_connection()
    try:
        teacher_id = int(session["teacher_id"])
        classes, specs_by_class = _get_teacher_classes_and_specs(conn, teacher_id)
        catalog = get_bank_catalog()
    finally:
        conn.close()

    return render_template(
        "teacher_jamb_cbt.html",
        classes=classes,
        specs_by_class=specs_by_class,
        catalog=catalog,
        is_admin_view=False,
    )


@standardized_bp.route("/admin/jamb-cbt")
@standardized_bp.route("/admin/standardized-cbt")
def admin_jamb_cbt_page():
    if not is_admin():
        return redirect("/login")
    maybe_silent_sync_bank_async()
    record_feature_hit("jamb_cbt_builder", role="admin", actor_id=session.get("admin_id"))
    catalog = get_bank_catalog()
    return render_template(
        "teacher_jamb_cbt.html",
        classes=[],
        specs_by_class={},
        catalog=catalog,
        is_admin_view=True,
    )


@standardized_bp.route("/api/bank/catalog", methods=["GET"])
def api_bank_catalog():
    if not (is_teacher() or is_admin()):
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    maybe_silent_sync_bank_async()
    body_code = request.args.get("exam_body", "JAMB")
    return jsonify({"ok": True, **get_bank_catalog(exam_body_code=body_code)})


@standardized_bp.route("/api/bank/topics", methods=["GET"])
def api_bank_topics():
    if not (is_teacher() or is_admin()):
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    subject_id = request.args.get("subject_id", type=int)
    exam_body_id = request.args.get("exam_body_id", default=1, type=int)
    if not subject_id:
        return jsonify({"ok": False, "error": "subject_id is required"}), 400
    topics = get_bank_topics_for_subject(subject_id=subject_id, exam_body_id=exam_body_id)
    return jsonify({"ok": True, "topics": topics})


@standardized_bp.route("/api/bank/preview", methods=["POST"])
def api_bank_preview():
    if not (is_teacher() or is_admin()):
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    payload = request.get_json(silent=True) or {}
    try:
        cfg = normalize_std_config(payload)
    except ValueError as ve:
        return jsonify({"ok": False, "error": str(ve)}), 400
    total_q = sum(int(s["count"]) for s in cfg["subjects"])
    return jsonify(
        {
            "ok": True,
            "config": cfg,
            "total_questions": total_q,
            "score_scale": cfg["score_scale"],
            "duration_minutes": cfg["duration_minutes"],
        }
    )


@standardized_bp.route("/api/bank/sync-now", methods=["POST"])
def api_bank_sync_now():
    if not (is_teacher() or is_admin()):
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    res = sync_bank_from_cloud(force=False)
    return jsonify(res)


@standardized_bp.route("/api/bank/media/<path:rel_path>", methods=["GET"])
def api_bank_media(rel_path: str):
    if not ("student_id" in session or is_teacher() or is_admin()):
        return ("", 401)
    from cognitara.database.bank_db import get_bank_connection
    from cognitara.services.standardized_bank_sync import sanitize_bank_media_relpath

    clean_rel = sanitize_bank_media_relpath(rel_path)
    if not clean_rel:
        return ("", 404)
    bconn = get_bank_connection()
    try:
        exists = bconn.execute(
            "SELECT 1 FROM std_questions WHERE image_path = ? OR image_path = ? LIMIT 1",
            (clean_rel, "/" + clean_rel),
        ).fetchone()
    finally:
        bconn.close()
    if not exists:
        return ("", 404)
    local_path = ensure_bank_media_cached(clean_rel)
    if not local_path or not os.path.isfile(local_path):
        return ("", 404)
    mime = mimetypes.guess_type(local_path)[0] or "image/jpeg"
    resp = send_file(local_path, mimetype=mime)
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp


@standardized_bp.route("/api/teacher/jamb-cbt/exams", methods=["GET"])
def api_list_jamb_exams():
    if not (is_teacher() or is_admin()):
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    conn = get_db_connection()
    try:
        if is_admin():
            rows = conn.execute(
                """
                SELECT e.id, e.name, e.class, e.duration, e.active, e.subject_tag,
                       e.specialisation_tag, e.exam_body, e.std_config_json,
                       e.teacher_id, COALESCE(t.username, 'Teacher') AS teacher_name,
                       (SELECT COUNT(*) FROM scores s WHERE s.exam_id = e.id AND s.status = 'completed') AS completed_count,
                       (SELECT COUNT(*) FROM scores s WHERE s.exam_id = e.id AND s.status = 'in_progress') AS live_count,
                       (SELECT ROUND(AVG(s.score), 1) FROM scores s WHERE s.exam_id = e.id AND s.status = 'completed') AS avg_score,
                       (SELECT ROUND(AVG(s.percentage), 1) FROM scores s WHERE s.exam_id = e.id AND s.status = 'completed') AS avg_pct
                FROM exams e
                LEFT JOIN teachers t ON t.id = e.teacher_id
                WHERE LOWER(COALESCE(e.exam_body, '')) <> ''
                ORDER BY e.id DESC
                """
            ).fetchall()
        else:
            tid = int(session["teacher_id"])
            rows = conn.execute(
                """
                SELECT e.id, e.name, e.class, e.duration, e.active, e.subject_tag,
                       e.specialisation_tag, e.exam_body, e.std_config_json,
                       e.teacher_id, COALESCE(t.username, 'Teacher') AS teacher_name,
                       (SELECT COUNT(*) FROM scores s WHERE s.exam_id = e.id AND s.status = 'completed') AS completed_count,
                       (SELECT COUNT(*) FROM scores s WHERE s.exam_id = e.id AND s.status = 'in_progress') AS live_count,
                       (SELECT ROUND(AVG(s.score), 1) FROM scores s WHERE s.exam_id = e.id AND s.status = 'completed') AS avg_score,
                       (SELECT ROUND(AVG(s.percentage), 1) FROM scores s WHERE s.exam_id = e.id AND s.status = 'completed') AS avg_pct
                FROM exams e
                LEFT JOIN teachers t ON t.id = e.teacher_id
                LEFT JOIN exam_collaborators ec
                    ON ec.exam_id = e.id AND ec.teacher_id = ? AND ec.deleted_at IS NULL
                WHERE LOWER(COALESCE(e.exam_body, '')) <> ''
                  AND (e.teacher_id = ? OR ec.id IS NOT NULL)
                ORDER BY e.id DESC
                """,
                (tid, tid),
            ).fetchall()

        exams = []
        for r in rows:
            d = dict(r)
            cfg = _parse_json(d.pop("std_config_json", "{}"), {})
            if "_shared_paper" in cfg:
                cfg = {k: v for k, v in cfg.items() if k != "_shared_paper"}
            d["std_config"] = cfg
            d["active"] = bool(d.get("active"))
            exams.append(d)
        return jsonify({"ok": True, "exams": exams})
    finally:
        conn.close()


@standardized_bp.route("/api/teacher/jamb-cbt/create", methods=["POST"])
def api_teacher_create_jamb_exam():
    if not is_teacher():
        return jsonify({"ok": False, "error": "Only teachers can create JAMB CBT exams for students."}), 403

    payload = request.get_json(silent=True) or {}
    teacher_id = int(session["teacher_id"])
    conn = get_db_connection()
    try:
        classes, _ = _get_teacher_classes_and_specs(conn, teacher_id)
        target_class = str(payload.get("target_class") or payload.get("class") or (classes[0] if classes else "")).strip()
        if not target_class:
            return jsonify({"ok": False, "error": "Target class is required."}), 400
        if classes and target_class not in classes:
            return jsonify({"ok": False, "error": f"You are not assigned to class '{target_class}'."}), 403

        specialisation_tag = str(payload.get("specialisation_tag") or payload.get("specialisation") or "General").strip() or "General"
        active = 1 if payload.get("active", True) else 0
        max_warnings = max(1, min(20, int(payload.get("max_warnings") or 5)))
        result_policy = str(payload.get("result_release_policy") or "immediate").strip().lower()
        if result_policy not in ("immediate", "withheld"):
            result_policy = "immediate"
        results_released = 1 if result_policy == "immediate" else 0

        try:
            cfg = normalize_std_config(payload)
        except ValueError as ve:
            return jsonify({"ok": False, "error": str(ve)}), 400

        mode_labels = {
            "full_mock": "JAMB UTME Full Mock",
            "subject": f"JAMB {cfg['subjects'][0]['name']} Practice",
            "topic": f"JAMB {cfg['subjects'][0]['name']} Topic Test",
            "custom": "JAMB Custom CBT",
        }
        exam_name = str(payload.get("name") or "").strip() or f"{mode_labels.get(cfg['mode'], 'JAMB CBT')} ({target_class})"
        subject_tag = (
            "JAMB UTME (4 Subjects)"
            if len(cfg["subjects"]) > 1
            else str(cfg["subjects"][0]["name"])
        )

        # Assemble shared paper immediately if teacher chose shared paper mode
        shared_paper = None
        if cfg["paper_mode"] == "shared":
            shared_paper = assemble_standardized_paper(cfg)
            if shared_paper["total_questions"] == 0:
                return jsonify({"ok": False, "error": "No published JAMB questions matched this selection in the local bank."}), 400
            cfg_to_store = {**cfg, "_shared_paper": shared_paper}
        else:
            # Verify bank has questions for this selection via quick dry-run
            probe = assemble_standardized_paper(cfg, seed="probe")
            if probe["total_questions"] == 0:
                return jsonify({"ok": False, "error": "No published JAMB questions matched this selection in the local bank."}), 400
            cfg_to_store = cfg

        cur = conn.cursor()
        calc_type = "basic" if cfg["allow_calculator"] else "none"
        diff_mix = cfg["difficulty_mix"]

        exam_cols = {c[1] for c in cur.execute("PRAGMA table_info(exams)").fetchall()}
        col_vals: Dict[str, Any] = {
            "name": exam_name,
            "class": target_class,
            "duration": int(cfg["duration_minutes"]),
            "teacher_id": teacher_id,
            "subject_tag": subject_tag,
            "specialisation_tag": specialisation_tag,
            "max_warnings": max_warnings,
            "calculator_type": calc_type,
            "active": active,
            "exam_body": cfg["exam_body"],
            "std_config_json": json.dumps(cfg_to_store),
            "difficulty_balance_mode": cfg["difficulty_balance_mode"],
            "difficulty_mix_easy": int(diff_mix["easy"]),
            "difficulty_mix_medium": int(diff_mix["medium"]),
            "difficulty_mix_hard": int(diff_mix["hard"]),
            "result_release_policy": result_policy,
            "results_released": results_released,
        }
        valid_items = [(k, v) for k, v in col_vals.items() if k in exam_cols]
        cols_sql = ", ".join(k for k, _ in valid_items)
        qmarks = ", ".join("?" for _ in valid_items)
        cur.execute(f"INSERT INTO exams ({cols_sql}) VALUES ({qmarks})", [v for _, v in valid_items])
        exam_id = int(cur.lastrowid)

        if shared_paper is not None:
            _materialize_shared_paper(conn, exam_id, shared_paper)
            cache_question_media_batch_async([q.get("image_path", "") for q in shared_paper["questions"]])
        else:
            # Create clean subject sections for Exam Control Center visibility
            for idx, subj in enumerate(cfg["subjects"], start=1):
                cur.execute(
                    """
                    INSERT INTO exam_sections (exam_id, section_name, section_order, questions_to_show, randomize, active)
                    VALUES (?, ?, ?, ?, 1, 1)
                    """,
                    (exam_id, str(subj["name"]), idx, int(subj["count"])),
                )

        log_action(
            "Teacher",
            session.get("username", "teacher"),
            f"Created JAMB CBT exam '{exam_name}' ({cfg['mode']}, {sum(s['count'] for s in cfg['subjects'])} Qs) for {target_class}",
            conn=conn,
        )
        conn.commit()
        record_feature_hit("jamb_cbt_builder", role="teacher", actor_id=teacher_id)
        return jsonify(
            {
                "ok": True,
                "exam_id": exam_id,
                "name": exam_name,
                "class": target_class,
                "duration": int(cfg["duration_minutes"]),
                "total_questions": sum(int(s["count"]) for s in cfg["subjects"]),
                "score_scale": int(cfg["score_scale"]),
                "mode": cfg["mode"],
                "paper_mode": cfg["paper_mode"],
            }
        )
    except Exception as exc:
        conn.rollback()
        return jsonify({"ok": False, "error": str(exc)}), 500
    finally:
        conn.close()


@standardized_bp.route("/api/std-exam/save-answer", methods=["POST"])
def api_std_exam_save_answer():
    if "student_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    data = request.get_json(silent=True) or {}
    attempt_id = data.get("attempt_id")
    question_id = str(data.get("question_id") or "").strip()
    answer = str(data.get("answer") or "").strip().upper()[:1]
    session_key = str(data.get("session_key") or "").strip()
    flagged = data.get("flagged")

    if not attempt_id or not question_id:
        return jsonify({"ok": False, "error": "attempt_id and question_id required"}), 400

    conn = get_db_connection()
    try:
        att = conn.execute(
            "SELECT * FROM scores WHERE id=? AND student_id=?",
            (int(attempt_id), int(session["student_id"])),
        ).fetchone()
        if not att:
            return jsonify({"ok": False, "error": "Attempt not found"}), 404
        if att["status"] != "in_progress":
            return jsonify({"ok": False, "error": "Attempt already completed", "completed": True}), 409
        if att["is_paused"] == 1:
            return jsonify({"ok": False, "error": "Exam is paused", "is_paused": True}), 423
        effective_key = session_key or str(session.get(f"std_attempt_key_{int(attempt_id)}") or "").strip()
        if att["session_key"] and (not effective_key or effective_key != att["session_key"]):
            return jsonify({"ok": False, "superseded": True, "error": "Session replaced on another device"}), 409

        exam = conn.execute("SELECT duration FROM exams WHERE id=?", (att["exam_id"],)).fetchone()
        rem = calculate_authoritative_remaining_time(att, exam["duration"] if exam else 120)
        if rem <= 0:
            finalize_regular_exam_attempt(int(attempt_id), conn=conn, auto_submitted_reason="Time expired")
            conn.commit()
            return jsonify({"ok": False, "expired": True, "error": "Time expired"}), 410

        prog = _parse_json(att["current_progress"], {})
        if not isinstance(prog, dict):
            prog = {}
        ans_map = prog.get("answers")
        if not isinstance(ans_map, dict):
            ans_map = {}
        if answer in ("A", "B", "C", "D", "E"):
            ans_map[question_id] = answer
        elif answer == "" and "answer" in data and data.get("clear"):
            ans_map.pop(question_id, None)
        prog["answers"] = ans_map

        if flagged is not None:
            flag_list = set(str(x) for x in (prog.get("flagged") or []))
            if flagged:
                flag_list.add(question_id)
            else:
                flag_list.discard(question_id)
            prog["flagged"] = sorted(flag_list)

        if data.get("current_index") is not None:
            try:
                prog["current_index"] = int(data["current_index"])
            except Exception:
                pass

        conn.execute(
            "UPDATE scores SET current_progress=?, remaining_time=?, last_heartbeat=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=?",
            (json.dumps(prog), int(rem), int(attempt_id)),
        )
        conn.commit()
        return jsonify({"ok": True, "remaining_seconds": int(rem), "answered_count": len(ans_map)})
    finally:
        conn.close()


@standardized_bp.route("/api/std-exam/submit", methods=["POST"])
def api_std_exam_submit():
    if "student_id" not in session:
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    data = request.get_json(silent=True) or {}
    attempt_id = data.get("attempt_id")
    submitted_answers = data.get("answers") if isinstance(data.get("answers"), dict) else {}
    warning_count = int(data.get("warning_count") or 0)
    reason = str(data.get("reason") or "").strip() or None
    session_key = str(data.get("session_key") or "").strip()

    if not attempt_id:
        return jsonify({"ok": False, "error": "attempt_id required"}), 400

    conn = get_db_connection()
    try:
        att = conn.execute(
            "SELECT * FROM scores WHERE id=? AND student_id=?",
            (int(attempt_id), int(session["student_id"])),
        ).fetchone()
        if not att:
            return jsonify({"ok": False, "error": "Attempt not found"}), 404

        exam = conn.execute("SELECT * FROM exams WHERE id=?", (att["exam_id"],)).fetchone()
        if not exam:
            return jsonify({"ok": False, "error": "Exam not found"}), 404

        if att["status"] == "in_progress":
            if att["is_paused"] == 1:
                return jsonify({"ok": False, "is_paused": True, "error": "Exam is currently paused by invigilator"}), 423
            effective_key = session_key or str(session.get(f"std_attempt_key_{int(attempt_id)}") or "").strip()
            if att["session_key"] and (not effective_key or effective_key != att["session_key"]):
                return jsonify({"ok": False, "superseded": True, "error": "Session replaced on another device"}), 409

            rem = calculate_authoritative_remaining_time(att, exam["duration"] if exam else 120)
            if rem <= 0 and not reason:
                reason = "Time expired"

            finalize_regular_exam_attempt(
                int(attempt_id),
                conn=conn,
                auto_submitted_reason=reason,
                answers=submitted_answers,
            )
            if warning_count > 0:
                try:
                    conn.execute(
                        """
                        INSERT INTO warning_logs (student_id, student_name, exam_id, exam_name, warning_message, warning_count)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (
                            int(session["student_id"]),
                            session.get("username", "student"),
                            int(exam["id"]),
                            str(exam["name"]),
                            f"JAMB CBT submitted with {warning_count} warnings",
                            warning_count,
                        ),
                    )
                except sqlite3.Error:
                    pass
            conn.commit()

        fresh = conn.execute("SELECT * FROM scores WHERE id=?", (int(attempt_id),)).fetchone()
        exam_dict = dict(exam)
        is_withheld = (
            (fresh["results_released"] == 0 if "results_released" in fresh.keys() and fresh["results_released"] is not None else False)
            or (exam_dict.get("result_release_policy") == "withheld" and not exam_dict.get("results_released"))
        )
        if is_withheld:
            return jsonify(
                {
                    "ok": True,
                    "attempt_id": int(attempt_id),
                    "results_withheld": True,
                    "exam_name": exam["name"],
                    "message": "Your JAMB CBT examination has been submitted. Results will appear once released by your school.",
                }
            )

        std_res = _parse_json(fresh["std_result_json"] if "std_result_json" in fresh.keys() else None, None)
        std_cfg = _parse_json(exam_dict.get("std_config_json"), {})
        if std_res and not std_cfg.get("show_explanations", True):
            std_res = {k: v for k, v in std_res.items() if k != "review"}

        return jsonify(
            {
                "ok": True,
                "attempt_id": int(attempt_id),
                "exam_name": exam["name"],
                "score": int(fresh["score"] or 0),
                "total": int(fresh["total"] or 400),
                "percentage": float(fresh["percentage"] or 0),
                "jamb_result": std_res,
            }
        )
    finally:
        conn.close()


@standardized_bp.route("/api/std-exam/result/<int:attempt_id>", methods=["GET"])
def api_std_exam_result(attempt_id: int):
    if not ("student_id" in session or is_teacher() or is_admin()):
        return jsonify({"ok": False, "error": "Unauthorized"}), 401
    conn = get_db_connection()
    try:
        row = conn.execute("SELECT * FROM scores WHERE id=?", (attempt_id,)).fetchone()
        if not row:
            return jsonify({"ok": False, "error": "Result not found"}), 404
        if "student_id" in session and not (is_teacher() or is_admin()):
            if int(row["student_id"]) != int(session["student_id"]):
                return jsonify({"ok": False, "error": "Forbidden"}), 403
        exam = conn.execute("SELECT * FROM exams WHERE id=?", (row["exam_id"],)).fetchone()
        if is_teacher() and not is_admin():
            tid = int(session["teacher_id"])
            owner_id = exam["teacher_id"] if (exam and "teacher_id" in exam.keys()) else None
            has_access = (owner_id is not None and int(owner_id) == tid)
            if not has_access and exam:
                try:
                    collab = conn.execute(
                        "SELECT 1 FROM exam_collaborators WHERE exam_id=? AND teacher_id=? AND deleted_at IS NULL LIMIT 1",
                        (int(exam["id"]), tid),
                    ).fetchone()
                    has_access = collab is not None
                except sqlite3.Error:
                    has_access = False
            if not has_access:
                return jsonify({"ok": False, "error": "Forbidden"}), 403
        std_res = _parse_json(row["std_result_json"] if "std_result_json" in row.keys() else None, None)
        if "student_id" in session and not (is_teacher() or is_admin()):
            if not exam or row["status"] != "completed":
                return jsonify({"ok": False, "error": "Result not available"}), 404
            if row["results_released"] == 0 or (exam["result_release_policy"] == "withheld" and not exam["results_released"]):
                return jsonify({"ok": True, "results_withheld": True, "attempt_id": attempt_id})
            config = _parse_json(exam["std_config_json"], {})
            if isinstance(std_res, dict) and not config.get("show_explanations", True):
                std_res.pop("review", None)
        return jsonify(
            {
                "ok": True,
                "attempt_id": attempt_id,
                "exam_name": exam["name"] if exam else "JAMB UTME",
                "score": int(row["score"] or 0),
                "total": int(row["total"] or 400),
                "percentage": float(row["percentage"] or 0),
                "jamb_result": std_res,
            }
        )
    finally:
        conn.close()
