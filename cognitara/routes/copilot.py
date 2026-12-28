"""
Flask Blueprint for the CogniTara Global Agentic Copilot (Offline Studio).

Routes:
  - GET  /api/copilot/profile              (Personalized actor profile, Teacher & Admin only)
  - GET  /api/copilot/threads              (List/search user's own Copilot threads)
  - POST /api/copilot/threads              (Create a new Copilot thread)
  - GET  /api/copilot/threads/<thread_id>  (Load owned thread + messages)
  - PATCH /api/copilot/threads/<thread_id> (Rename / pin owned thread)
  - DELETE /api/copilot/threads/<thread_id>(Delete owned thread)
  - POST /api/copilot/feedback             (Save thumbs up/down on owned message)
  - POST /api/copilot/chat                 (NDJSON live status stream or plain JSON, Teacher & Admin only)
  - POST /api/copilot/execute              (Executes confirmed write actions or Undo, Teacher & Admin only)
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from flask import send_from_directory, abort
from flask_wtf.csrf import generate_csrf
import time
from collections import defaultdict
from typing import Dict, List, Optional
from urllib.parse import urlparse

from flask import Blueprint, Response, current_app, jsonify, request, session, stream_with_context

from cognitara.database.connection import get_db_connection
from cognitara.services.ai_agent_copilot import run_agent_copilot_stream, sanitize_copilot_error
from cognitara.services.copilot_history import (
    append_or_replace_message,
    create_thread,
    delete_thread,
    enqueue_feedback_outbox,
    flush_feedback_outbox_async,
    get_thread_with_messages,
    list_threads,
    load_thread_history_for_agent,
    update_message_card_state,
    update_message_feedback,
    update_thread,
    verify_thread_owner,
)
from cognitara.services.copilot_memory import (
    delete_memory,
    delete_saved_prompt,
    delete_school_playbook,
    get_memory_enabled,
    actor_controls,
    get_thread_working_state,
    list_memories,
    list_saved_prompts,
    list_school_playbooks,
    merge_thread_working_state,
    save_memory,
    save_saved_prompt,
    save_school_playbook,
    set_memory_enabled,
    update_memory,
    update_saved_prompt,
    update_school_playbook,
)
from cognitara.services.copilot_tools import ActorContext, build_actor_profile, execute_write_action
from cognitara.services.copilot_uploads import (
    validate_and_process_upload,
    validate_attachment_payloads,
    validate_client_pdf_upload,
)

copilot_bp = Blueprint("copilot", __name__)

_WRITE_RATE_BUCKETS: Dict[str, List[float]] = defaultdict(list)
_MAX_JSON_BODY_BYTES = 12 * 1024 * 1024


def _client_ip() -> str:
    xff = str(request.headers.get("X-Forwarded-For") or "").strip()
    if xff:
        return xff.split(",")[0].strip()[:64] or "local"
    return str(request.remote_addr or "local").strip()[:64] or "local"


def _check_same_origin() -> bool:
    """Reject cross-origin mutating requests checking Origin first, then Referer, and rejecting Origin: null."""
    req_host = str(request.headers.get("X-Forwarded-Host") or request.host or "").split(",")[0].strip().lower()
    if "Origin" in request.headers:
        origin = str(request.headers.get("Origin") or "").strip()
        if not origin or origin.lower() == "null":
            return False
        try:
            orig_host = str(urlparse(origin).netloc or "").lower()
            return bool(orig_host) and bool(req_host) and orig_host == req_host
        except Exception:
            return False
    if "Referer" in request.headers:
        referer = str(request.headers.get("Referer") or "").strip()
        if not referer:
            return False
        try:
            ref_host = str(urlparse(referer).netloc or "").lower()
            return bool(ref_host) and bool(req_host) and ref_host == req_host
        except Exception:
            return False
    return True


def _read_bounded_json(max_bytes: int = _MAX_JSON_BODY_BYTES):
    """Parse JSON body enforcing a strict byte ceiling before decoding."""
    cl = request.content_length
    if cl is not None and cl > max_bytes:
        return None, (jsonify({"ok": False, "error": "payload_too_large", "message": "Request payload exceeds the maximum size limit."}), 413)
    raw = request.get_data(cache=True, as_text=False) or b""
    if len(raw) > max_bytes:
        return None, (jsonify({"ok": False, "error": "payload_too_large", "message": "Request payload exceeds the maximum size limit."}), 413)
    if not raw.strip():
        return {}, None
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except Exception:
        return {}, None
    return (parsed if isinstance(parsed, dict) else {}), None


def _allow_rate(bucket_key: str, limit: int, window_sec: int = 60) -> bool:
    now = time.monotonic()
    hits = [t for t in _WRITE_RATE_BUCKETS[bucket_key] if now - t < window_sec]
    if len(hits) >= limit:
        _WRITE_RATE_BUCKETS[bucket_key] = hits
        return False
    hits.append(now)
    _WRITE_RATE_BUCKETS[bucket_key] = hits
    return True


def _resolve_session_actor(conn) -> Optional[ActorContext]:
    """Resolve authenticated Admin or Teacher from Flask session; never allow Students or guests."""
    if "admin_id" in session and session.get("admin_id") is not None:
        aid = int(session["admin_id"])
        uname = str(session.get("username") or session.get("user") or "Administrator")
        return ActorContext(role="admin", user_id=aid, username=uname, display_name=uname)

    if "teacher_id" in session and session.get("teacher_id") is not None:
        tid = int(session["teacher_id"])
        uname = str(session.get("username") or session.get("user") or "Teacher")
        display = uname
        try:
            row = conn.execute("SELECT full_name, username FROM teachers WHERE id = ?", (tid,)).fetchone()
            if row:
                display = str(row["full_name"] or row["username"] or uname)
                uname = str(row["username"] or uname)
        except Exception:
            pass
        return ActorContext(role="teacher", user_id=tid, username=uname, display_name=display)

    return None


def _is_student_session() -> bool:
    role_low = str(session.get("role") or "").strip().lower()
    return (
        ("student_id" in session or "ce_student_id" in session or role_low == "student")
        and "admin_id" not in session
        and "teacher_id" not in session
    )


def _require_copilot_actor(conn, *, check_origin: bool = False):
    if _is_student_session():
        return None, (jsonify({"ok": False, "error": "forbidden", "message": "Copilot is only available to teachers and administrators."}), 403)
    if check_origin and not _check_same_origin():
        return None, (jsonify({"ok": False, "error": "forbidden", "message": "Cross-origin Copilot request blocked."}), 403)
    actor = _resolve_session_actor(conn)
    if not actor:
        return None, (jsonify({"ok": False, "error": "unauthorized", "message": "Sign in as a teacher or administrator."}), 401)
    return actor, None


def _campus_root():
    if getattr(sys, "frozen", False):
        return Path(sys._MEIPASS) / "static" / "campus"
    return Path(__file__).resolve().parents[2] / "web" / "public" / "campus"


@copilot_bp.get("/campus/<path:resource>")
def studio_assistant(resource):
    root = _campus_root()
    if resource.startswith(("assets/", "_expo/")) or resource == "favicon.ico":
        return send_from_directory(root, resource)
    if resource != "assistant":
        abort(404)
    conn = get_db_connection()
    try:
        _, err = _require_copilot_actor(conn)
        if err:
            return err
    finally:
        conn.close()
    html = (root / "index.html").read_text(encoding="utf-8")
    return Response(html.replace("</head>", f'<meta name="ct-studio"><meta name="csrf-token" content="{generate_csrf()}"></head>'),
                    headers={"Cache-Control": "private, no-store"}, mimetype="text/html")


@copilot_bp.route("/api/copilot/profile", methods=["GET"])
def api_copilot_profile():
    conn = get_db_connection()
    try:
        actor, err = _require_copilot_actor(conn)
        if err:
            return err
        profile = build_actor_profile(conn, actor)
        return jsonify({"ok": True, "profile": {**profile, "user_id": actor.user_id}}), 200
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/welcome", methods=["GET"])
def api_copilot_welcome():
    conn = get_db_connection()
    try:
        actor, err = _require_copilot_actor(conn)
        if err:
            return err
        try:
            local_hour = int(request.args.get("local_hour")) if request.args.get("local_hour") is not None else time.localtime().tm_hour
        except Exception:
            local_hour = time.localtime().tm_hour
        page_type = str(request.args.get("page_type") or "dashboard").strip()[:32]
        raw_eid = request.args.get("exam_id")
        try:
            exam_id = int(raw_eid) if raw_eid and str(raw_eid).strip().isdigit() else None
        except Exception:
            exam_id = None
        force_refresh = str(request.args.get("refresh") or "").strip().lower() in ("1", "true", "yes")

        from cognitara.routes.teacher import _get_offline_ai_context
        from cognitara.services.copilot_welcome import build_welcome_payload

        ai_ctx = _get_offline_ai_context(conn)
        payload = build_welcome_payload(
            conn,
            actor,
            local_hour=local_hour,
            page_type=page_type,
            exam_id=exam_id,
            force_refresh=force_refresh,
            ai_ctx=ai_ctx,
        )
        return jsonify(payload), 200
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/threads", methods=["GET", "POST"])
def api_copilot_threads():
    conn = get_db_connection()
    try:
        actor, err = _require_copilot_actor(conn, check_origin=(request.method == "POST"))
        if err:
            return err
        if request.method == "GET":
            q = str(request.args.get("q") or "").strip()
            threads = list_threads(conn, actor, query=q)
            out = {"ok": True, "threads": threads}
            if str(request.args.get("include_profile") or "").strip() in ("1", "true", "yes"):
                out["profile"] = build_actor_profile(conn, actor)
            return jsonify(out), 200

        if not _allow_rate(f"th_write:{actor.role}:{actor.user_id}:{_client_ip()}", limit=60, window_sec=60):
            return jsonify({"ok": False, "error": "rate_limited", "message": "Too many thread requests. Wait a moment."}), 429
        body = request.get_json(silent=True) or {}
        title = str(body.get("title") or "").strip()
        thread = create_thread(conn, actor, title=title)
        return jsonify({"ok": True, "thread": thread}), 200
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/threads/<thread_id>", methods=["GET", "PATCH", "DELETE"])
def api_copilot_thread_detail(thread_id: str):
    conn = get_db_connection()
    try:
        actor, err = _require_copilot_actor(conn, check_origin=(request.method != "GET"))
        if err:
            return err
        if request.method == "GET":
            data = get_thread_with_messages(conn, actor, thread_id)
            if not data:
                return jsonify({"ok": False, "error": "not_found", "message": "Conversation not found."}), 404
            return jsonify({"ok": True, "thread": data["thread"], "messages": data["messages"]}), 200

        if not _allow_rate(f"th_write:{actor.role}:{actor.user_id}:{_client_ip()}", limit=60, window_sec=60):
            return jsonify({"ok": False, "error": "rate_limited", "message": "Too many thread requests. Wait a moment."}), 429

        if request.method == "PATCH":
            body = request.get_json(silent=True) or {}
            title = body.get("title") if "title" in body else None
            pinned = body.get("pinned") if "pinned" in body else None
            updated = update_thread(conn, actor, thread_id, title=title, pinned=pinned)
            if not updated:
                return jsonify({"ok": False, "error": "not_found", "message": "Conversation not found."}), 404
            return jsonify({"ok": True, "thread": updated}), 200

        deleted = delete_thread(conn, actor, thread_id)
        if not deleted:
            return jsonify({"ok": False, "error": "not_found", "message": "Conversation not found."}), 404
        return jsonify({"ok": True}), 200
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/feedback", methods=["POST"])
def api_copilot_feedback():
    conn = get_db_connection()
    try:
        actor, err = _require_copilot_actor(conn, check_origin=True)
        if err:
            return err
        if not _allow_rate(f"fb:{actor.role}:{actor.user_id}:{_client_ip()}", limit=120, window_sec=60):
            return jsonify({"ok": False, "error": "rate_limited", "message": "Too many feedback updates."}), 429
        body = request.get_json(silent=True) or {}
        message_id = str(body.get("message_id") or "").strip()
        if isinstance(body.get("card_state"), dict):
            cs = body["card_state"]
            raw_idx = cs.get("action_index")
            if isinstance(raw_idx, bool):
                return jsonify({"ok": False, "message": "Invalid action_index."}), 400
            try:
                action_idx = int(raw_idx) if raw_idx is not None and str(raw_idx).strip() != "" else 0
            except (TypeError, ValueError):
                return jsonify({"ok": False, "message": "Invalid action_index."}), 400
            if action_idx < 0 or action_idx > 20:
                return jsonify({"ok": False, "message": "Invalid action_index."}), 400
            raw_ck = str(cs.get("card_kind") or "").strip().lower()
            if raw_ck == "plan_card":
                raw_ck = "plan"
            ck = raw_ck if raw_ck in ("patch", "input_card", "plan") else "action"
            ok = update_message_card_state(
                conn,
                actor,
                message_id,
                card_kind=ck,
                state=str(cs.get("state") or "").strip().lower(),
                action_index=action_idx,
                message=str(cs.get("message") or ""),
                result_meta=cs.get("result_meta") if isinstance(cs.get("result_meta"), dict) else None,
                post_followups=cs.get("post_followups") if isinstance(cs.get("post_followups"), list) else None,
            )
            if not ok:
                return jsonify({"ok": False, "error": "not_found", "message": "Message card not found."}), 404
            return jsonify({"ok": True}), 200
        feedback = str(body.get("feedback") or "").strip().lower()
        reasons = body.get("reasons") if isinstance(body.get("reasons"), list) else []
        comment = str(body.get("comment") or "")
        page_type = str(body.get("page_type") or "")[:32]
        try:
            ok = update_message_feedback(conn, actor, message_id, feedback, reasons=reasons, comment=comment)
        except ValueError as ve:
            return jsonify({"ok": False, "message": str(ve)}), 400
        if not ok:
            return jsonify({"ok": False, "error": "not_found", "message": "Message not found."}), 404
        try:
            enqueue_feedback_outbox(
                conn,
                actor,
                message_id,
                feedback,
                reasons,
                comment,
                page_type=page_type,
            )
            from cognitara.config import Config
            from cognitara.routes.teacher import _get_offline_ai_context

            ai_ctx = _get_offline_ai_context(conn)
            db_path = (
                current_app.config.get("DATABASE_NAME")
                or os.environ.get("COGNITARA_DB_NAME")
                or getattr(Config, "DATABASE_NAME", "")
            )
            flush_feedback_outbox_async(
                db_path=str(db_path or ""),
                cloud_base=str(ai_ctx.get("cloud_base") or ""),
                lease_b64=str(ai_ctx.get("lease_b64") or ""),
            )
        except Exception:
            pass
        return jsonify({"ok": True}), 200
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/upload", methods=["POST"])
def api_copilot_upload():
    conn = get_db_connection()
    try:
        actor, err = _require_copilot_actor(conn, check_origin=True)
        if err:
            return err
        if not _allow_rate(f"upload:{actor.role}:{actor.user_id}:{_client_ip()}", limit=30, window_sec=60):
            return jsonify({"ok": False, "error": "rate_limited", "message": "Too many file uploads. Wait a moment."}), 429

        # Mode 1: Multipart file upload (Photo, DOCX, XLSX, CSV, TXT)
        if "file" in request.files:
            up = request.files["file"]
            fname = str(up.filename or "upload").strip()
            raw = up.read(10 * 1024 * 1024 + 1024)
            try:
                att = validate_and_process_upload(fname, raw, content_type=str(up.mimetype or ""))
                return jsonify({"ok": True, "attachment": att}), 200
            except ValueError as ve:
                return jsonify({"ok": False, "error": "invalid_upload", "message": str(ve)}), 400
            except Exception as exc:
                return jsonify({"ok": False, "error": "parse_failed", "message": f"Could not read file: {sanitize_copilot_error(exc)}"}), 400

        # Mode 2: JSON payload from client-side vendored pdf.js extractor
        body, size_err = _read_bounded_json(_MAX_JSON_BODY_BYTES)
        if size_err:
            return size_err
        if body.get("kind") == "pdf" or "page_images" in body or "extracted_text" in body:
            try:
                att = validate_client_pdf_upload(body)
                return jsonify({"ok": True, "attachment": att}), 200
            except ValueError as ve:
                return jsonify({"ok": False, "error": "invalid_upload", "message": str(ve)}), 400

        return jsonify({"ok": False, "error": "missing_file", "message": "Attach a photo or supported document."}), 400
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/memories", methods=["GET", "POST", "PATCH", "DELETE"])
def api_copilot_memories():
    conn = get_db_connection()
    try:
        actor, err = _require_copilot_actor(conn, check_origin=(request.method != "GET"))
        if err:
            return err

        if request.method == "GET":
            return jsonify({
                "ok": True,
                **actor_controls(conn, actor),
                "memories": list_memories(conn, actor, active_only=False),
            }), 200

        if not _allow_rate(f"mem_write:{actor.role}:{actor.user_id}:{_client_ip()}", limit=60, window_sec=60):
            return jsonify({"ok": False, "error": "rate_limited", "message": "Too many memory updates. Wait a moment."}), 429

        if request.method == "POST":
            body = request.get_json(silent=True) or {}
            res = save_memory(
                conn,
                actor,
                category=str(body.get("category") or "general"),
                content=str(body.get("content") or ""),
                source="manual",
            )
            if not res.get("ok"):
                return jsonify({"ok": False, "error": "invalid_memory", "message": str(res.get("error") or "Invalid memory.")}), 400
            return jsonify({
                "ok": True,
                "memory": res["memory"],
                "deduped": bool(res.get("deduped")),
                "memory_enabled": get_memory_enabled(conn, actor),
            }), 200

        if request.method == "PATCH":
            body = request.get_json(silent=True) or {}
            flags = ("allow_recall", "allow_learning", "allow_recent_context", "memory_enabled")
            if not body.get("id") and any(k in body for k in flags):
                if any(type(body[k]) is not bool for k in flags if k in body):
                    return jsonify(ok=False, message="Choose on or off."), 400
                return jsonify(ok=True, **actor_controls(conn, actor, body)), 200
            mid = str(body.get("id") or "").strip()
            updated, uerr = update_memory(
                conn,
                actor,
                mid,
                content=body.get("content") if "content" in body else None,
                category=body.get("category") if "category" in body else None,
                active=bool(body.get("active")) if "active" in body else None,
            )
            if uerr or not updated:
                status = 404 if uerr == "Memory not found." else 400
                return jsonify({"ok": False, "message": uerr or "Could not update memory."}), status
            out: dict = {"ok": True, "memory": updated}
            if "memory_enabled" in body:
                out["memory_enabled"] = set_memory_enabled(conn, actor, bool(body.get("memory_enabled")))
            return jsonify(out), 200

        # DELETE
        body = request.get_json(silent=True) or {}
        delete_all = str(request.args.get("all") or "").strip().lower() in ("1", "true", "yes") or bool(body.get("all"))
        mid = str(request.args.get("id") or body.get("id") or "").strip()
        query = str(request.args.get("q") or body.get("query") or "").strip()
        dres = delete_memory(conn, actor, memory_id=mid, query=query, delete_all=delete_all)
        if not dres.get("ok"):
            return jsonify({"ok": False, "message": str(dres.get("error") or "Memory not found.")}), 404
        return jsonify({"ok": True, "deleted_count": dres.get("deleted_count", 0)}), 200
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/playbooks", methods=["GET", "POST", "PATCH", "DELETE"])
def api_copilot_playbooks():
    conn = get_db_connection()
    try:
        actor, err = _require_copilot_actor(conn, check_origin=(request.method != "GET"))
        if err:
            return err

        if request.method == "GET":
            return jsonify({
                "ok": True,
                "can_edit": actor.role == "admin",
                "playbooks": list_school_playbooks(conn, active_only=False),
            }), 200

        if actor.role != "admin":
            return jsonify({
                "ok": False,
                "error": "forbidden",
                "message": "Only School Administrators can edit the School Style Playbook.",
            }), 403

        if not _allow_rate(f"pb_write:{actor.role}:{actor.user_id}:{_client_ip()}", limit=60, window_sec=60):
            return jsonify({"ok": False, "error": "rate_limited", "message": "Too many playbook updates. Wait a moment."}), 429

        if request.method == "POST":
            body = request.get_json(silent=True) or {}
            res = save_school_playbook(
                conn,
                category=str(body.get("category") or "general"),
                content=str(body.get("content") or ""),
            )
            if not res.get("ok"):
                return jsonify({"ok": False, "error": "invalid_playbook", "message": str(res.get("error") or "Invalid playbook rule.")}), 400
            return jsonify({
                "ok": True,
                "playbook": res["playbook"],
                "deduped": bool(res.get("deduped")),
                "can_edit": True,
            }), 200

        if request.method == "PATCH":
            body = request.get_json(silent=True) or {}
            pid = str(body.get("id") or "").strip()
            updated, uerr = update_school_playbook(
                conn,
                pid,
                content=body.get("content") if "content" in body else None,
                category=body.get("category") if "category" in body else None,
                active=bool(body.get("active")) if "active" in body else None,
            )
            if uerr or not updated:
                status = 404 if uerr == "Playbook rule not found." else 400
                return jsonify({"ok": False, "message": uerr or "Could not update playbook rule."}), status
            return jsonify({"ok": True, "playbook": updated, "can_edit": True}), 200

        # DELETE
        body = request.get_json(silent=True) or {}
        pid = str(request.args.get("id") or body.get("id") or "").strip()
        dres = delete_school_playbook(conn, pid)
        if not dres.get("ok"):
            return jsonify({"ok": False, "message": str(dres.get("error") or "Playbook rule not found.")}), 404
        return jsonify({"ok": True, "deleted_count": dres.get("deleted_count", 0)}), 200
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/saved-prompts", methods=["GET", "POST", "PATCH", "DELETE"])
def api_copilot_saved_prompts():
    conn = get_db_connection()
    try:
        actor, err = _require_copilot_actor(conn, check_origin=(request.method != "GET"))
        if err:
            return err

        if request.method == "GET":
            return jsonify({
                "ok": True,
                "saved_prompts": list_saved_prompts(conn, actor),
            }), 200

        if not _allow_rate(f"sp_write:{actor.role}:{actor.user_id}:{_client_ip()}", limit=60, window_sec=60):
            return jsonify({"ok": False, "error": "rate_limited", "message": "Too many saved prompt updates. Wait a moment."}), 429

        if request.method == "POST":
            body = request.get_json(silent=True) or {}
            res = save_saved_prompt(
                conn,
                actor,
                title=str(body.get("title") or ""),
                prompt=str(body.get("prompt") or ""),
            )
            if not res.get("ok"):
                return jsonify({"ok": False, "error": "invalid_saved_prompt", "message": str(res.get("error") or "Invalid saved prompt.")}), 400
            return jsonify({
                "ok": True,
                "saved_prompt": res["saved_prompt"],
                "deduped": bool(res.get("deduped")),
            }), 200

        if request.method == "PATCH":
            body = request.get_json(silent=True) or {}
            sp_id = str(body.get("id") or "").strip()
            updated, uerr = update_saved_prompt(
                conn,
                actor,
                sp_id,
                title=body.get("title") if "title" in body else None,
                prompt=body.get("prompt") if "prompt" in body else None,
            )
            if uerr or not updated:
                status = 404 if uerr == "Saved prompt not found." else 400
                return jsonify({"ok": False, "message": uerr or "Could not update saved prompt."}), status
            return jsonify({"ok": True, "saved_prompt": updated}), 200

        # DELETE
        body = request.get_json(silent=True) or {}
        sp_id = str(request.args.get("id") or body.get("id") or "").strip()
        dres = delete_saved_prompt(conn, actor, sp_id)
        if not dres.get("ok"):
            return jsonify({"ok": False, "message": str(dres.get("error") or "Saved prompt not found.")}), 404
        return jsonify({"ok": True, "deleted_count": dres.get("deleted_count", 0)}), 200
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/chat", methods=["POST"])
def api_copilot_chat():
    conn = get_db_connection()
    actor, err = _require_copilot_actor(conn, check_origin=True)
    if err:
        try:
            conn.close()
        except Exception:
            pass
        return err

    if not _allow_rate(f"chat:{actor.role}:{actor.user_id}:{_client_ip()}", limit=120, window_sec=3600):
        conn.close()
        return jsonify({"ok": False, "error": "rate_limited", "message": "Hourly Copilot limit reached. Please try again later."}), 429

    body, size_err = _read_bounded_json(_MAX_JSON_BODY_BYTES)
    if size_err:
        conn.close()
        return size_err
    raw_attachments = body.get("attachments")
    try:
        validated_atts = validate_attachment_payloads(raw_attachments)
    except ValueError as ve:
        conn.close()
        return jsonify({"ok": False, "error": "invalid_attachment", "message": str(ve)}), 400

    message = str(body.get("message") or "").strip()[:1500]
    if not message and validated_atts["attachments"]:
        message = "Extract questions from the attached file."
    client_history = body.get("history") if isinstance(body.get("history"), list) else []
    page_context = dict(body.get("page_context")) if isinstance(body.get("page_context"), dict) else {}
    page_context["platform"] = "offline"
    req_thread_id = str(body.get("thread_id") or "").strip()
    regenerate_message_id = str(body.get("regenerate_message_id") or "").strip() or None

    if not message:
        conn.close()
        return jsonify({"ok": False, "message": "Enter a message for Copilot."}), 400

    private = body.get("privacy") == "private"
    page_context["private"] = private
    if private:
        req_thread_id = ""
        regenerate_message_id = None
    # Strict ownership check before invoking the agent if thread_id is provided
    verified_thread = None
    history = client_history[-20:]
    working_state = {}
    if req_thread_id:
        verified_thread = verify_thread_owner(conn, actor, req_thread_id)
        if not verified_thread:
            conn.close()
            return jsonify({"ok": False, "error": "not_found", "message": "Conversation thread not found."}), 404
        try:
            server_hist = load_thread_history_for_agent(conn, actor, verified_thread["id"], limit=10)
            if server_hist:
                history = server_hist
        except Exception:
            pass
        try:
            working_state = get_thread_working_state(conn, actor, verified_thread["id"])
        except Exception:
            working_state = {}

    from cognitara.routes.teacher import _get_offline_ai_context

    ai_ctx = _get_offline_ai_context(conn)
    wants_ndjson = "application/x-ndjson" in str(request.headers.get("Accept") or "").lower()

    def _persist_done_payload(payload: dict) -> dict:
        if private:
            if isinstance(payload, dict):
                payload.pop("working_state_patch", None)
            return payload
        if not isinstance(payload, dict) or not payload.get("ok"):
            return payload
        ws_patch = payload.pop("working_state_patch", None)
        try:
            th_id = verified_thread["id"] if verified_thread else create_thread(conn, actor, title="")["id"]
            if isinstance(ws_patch, dict) and ws_patch:
                try:
                    merge_thread_working_state(conn, actor, th_id, ws_patch)
                except Exception:
                    pass
            saved = append_or_replace_message(
                conn,
                actor,
                th_id,
                prompt=message,
                payload=payload,
                attachments_meta=validated_atts["meta"],
                replace_message_id=regenerate_message_id,
            )
            payload["thread_id"] = saved["thread_id"]
            payload["thread_title"] = saved["thread_title"]
            payload["message_id"] = saved["id"]
            payload["revision"] = saved.get("revision", 1)
        except Exception:
            pass
        return payload

    if wants_ndjson:
        def _generate():
            try:
                for ev in run_agent_copilot_stream(
                    conn=conn,
                    actor=actor,
                    message=message,
                    history=history,
                    page_context=page_context,
                    ai_ctx=ai_ctx,
                    validated_attachments=validated_atts,
                    thread_id=verified_thread["id"] if verified_thread else None,
                    working_state=working_state,
                ):
                    if ev.get("event") == "done" and isinstance(ev.get("payload"), dict):
                        ev["payload"] = _persist_done_payload(ev["payload"])
                    yield json.dumps(ev, ensure_ascii=False) + "\n"
            except Exception as exc:
                yield json.dumps({"event": "error", "message": sanitize_copilot_error(exc)}, ensure_ascii=False) + "\n"
            finally:
                try:
                    conn.close()
                except Exception:
                    pass

        return Response(
            stream_with_context(_generate()),
            mimetype="application/x-ndjson",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    try:
        final_payload = None
        for ev in run_agent_copilot_stream(
            conn=conn,
            actor=actor,
            message=message,
            history=history,
            page_context=page_context,
            ai_ctx=ai_ctx,
            validated_attachments=validated_atts,
            thread_id=verified_thread["id"] if verified_thread else None,
            working_state=working_state,
        ):
            if ev.get("event") == "done":
                final_payload = _persist_done_payload(ev.get("payload"))
        if not final_payload:
            return jsonify({"ok": False, "message": "Copilot did not return a response."}), 500
        status_code = 200 if final_payload.get("ok") else 502
        return jsonify(final_payload), status_code
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/execute", methods=["POST"])
def api_copilot_execute():
    conn = get_db_connection()
    actor, err = _require_copilot_actor(conn, check_origin=True)
    if err:
        try:
            conn.close()
        except Exception:
            pass
        return err

    if not _allow_rate(f"exec:{actor.role}:{actor.user_id}:{_client_ip()}", limit=60, window_sec=60):
        conn.close()
        return jsonify({"ok": False, "error": "rate_limited", "message": "Too many action requests. Wait a moment."}), 429

    body = request.get_json(silent=True) or {}
    action_type = str(body.get("action_type") or "").strip()
    params = body.get("params") if isinstance(body.get("params"), dict) else {}
    undo = bool(body.get("undo"))
    undo_payload = body.get("undo_payload") if isinstance(body.get("undo_payload"), dict) else {}
    message_id = str(body.get("message_id") or "").strip()
    thread_id = str(body.get("thread_id") or "").strip()
    default_ck = "patch" if action_type == "insert_questions_to_exam" else ("plan" if action_type == "execute_plan" else "action")
    card_kind = str(body.get("card_kind") or default_ck).strip().lower()
    if card_kind == "plan_card":
        card_kind = "plan"
    if card_kind not in ("patch", "input_card", "plan", "action"):
        card_kind = "action"
    try:
        action_index = int(body.get("action_index") or 0)
    except Exception:
        action_index = 0

    if not action_type:
        conn.close()
        return jsonify({"ok": False, "message": "action_type is required."}), 400

    try:
        result = execute_write_action(conn, actor, action_type, params, undo=undo, undo_payload=undo_payload)
        if isinstance(result, dict) and result.get("ok"):
            post_followups: list = []
            if not undo:
                try:
                    from cognitara.services.copilot_tools_v2 import build_post_confirm_followups
                    post_followups = build_post_confirm_followups(action_type, result)
                    if post_followups:
                        result["post_followups"] = post_followups
                except Exception:
                    post_followups = []
            result_meta = {
                k: result[k]
                for k in (
                    "created_exam_id",
                    "created_exam_name",
                    "created_section_id",
                    "created_section_name",
                    "exam_id",
                    "exam_name",
                    "section_id",
                    "section_name",
                    "updated_section_id",
                    "updated_section_name",
                    "href",
                )
                if result.get(k) not in (None, "")
            }
            if message_id:
                try:
                    update_message_card_state(
                        conn,
                        actor,
                        message_id,
                        card_kind=card_kind,
                        state="undone" if undo else "applied",
                        action_index=action_index,
                        message=str(result.get("message") or ""),
                        result_meta=result_meta or None,
                        post_followups=post_followups or None,
                    )
                except Exception:
                    pass
            elif thread_id and not undo:
                try:
                    from cognitara.services.copilot_memory import merge_thread_working_state
                    ws_patch = {}
                    eid = result_meta.get("created_exam_id") or result_meta.get("exam_id")
                    ename = result_meta.get("created_exam_name") or result_meta.get("exam_name")
                    sid = result_meta.get("created_section_id") or result_meta.get("updated_section_id") or result_meta.get("section_id")
                    sname = result_meta.get("created_section_name") or result_meta.get("updated_section_name") or result_meta.get("section_name")
                    if eid:
                        ws_patch["active_exam_id"] = eid
                    if ename:
                        ws_patch["active_exam_name"] = str(ename)[:120]
                    if sid:
                        ws_patch["active_section_id"] = sid
                    if sname:
                        ws_patch["active_section_name"] = str(sname)[:80]
                    if ws_patch:
                        merge_thread_working_state(conn, actor, thread_id, ws_patch)
                except Exception:
                    pass
        operation_id = str(body.get("operation_id") or "")[:80]
        if operation_id and result.get("ok"):
            result["receipt"] = {
                "operation_id": operation_id,
                "status": "succeeded",
                "public_summary": result.get("summary") or result.get("message") or "Saved",
                "counts": {"applied": result.get("inserted_count", 1), "failed": 0},
            }
        return jsonify(result), 200
    except PermissionError as pe:
        return jsonify({"ok": False, "error": "forbidden", "message": str(pe)}), 403
    except ValueError as ve:
        return jsonify({"ok": False, "message": str(ve)}), 400
    except Exception as exc:
        return jsonify({"ok": False, "message": f"Action failed: {sanitize_copilot_error(exc)}"}), 500
    finally:
        try:
            conn.close()
        except Exception:
            pass

