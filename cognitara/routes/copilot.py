"""
Flask Blueprint for the CogniTara Global Agentic Copilot (Offline Studio).

Routes:
  - POST /api/copilot/chat     (NDJSON live status stream or plain JSON, Teacher & Admin only)
  - POST /api/copilot/execute  (Executes confirmed write actions or Undo, Teacher & Admin only)
"""

from __future__ import annotations

import json
from typing import Optional

from flask import Blueprint, Response, jsonify, request, session, stream_with_context

from cognitara.database.connection import get_db_connection
from cognitara.services.ai_agent_copilot import run_agent_copilot_stream
from cognitara.services.copilot_tools import ActorContext, build_actor_profile, execute_write_action

copilot_bp = Blueprint("copilot", __name__)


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


@copilot_bp.route("/api/copilot/profile", methods=["GET"])
def api_copilot_profile():
    if _is_student_session():
        return jsonify({"ok": False, "error": "forbidden", "message": "Copilot is only available to teachers and administrators."}), 403
    conn = get_db_connection()
    try:
        actor = _resolve_session_actor(conn)
        if not actor:
            return jsonify({"ok": False, "error": "unauthorized", "message": "Sign in as a teacher or administrator."}), 401
        profile = build_actor_profile(conn, actor)
        return jsonify({"ok": True, "profile": profile}), 200
    finally:
        try:
            conn.close()
        except Exception:
            pass


@copilot_bp.route("/api/copilot/chat", methods=["POST"])
def api_copilot_chat():
    if _is_student_session():
        return jsonify({"ok": False, "error": "forbidden", "message": "Copilot is only available to teachers and administrators."}), 403

    conn = get_db_connection()
    actor = _resolve_session_actor(conn)
    if not actor:
        conn.close()
        return jsonify({"ok": False, "error": "unauthorized", "message": "Sign in as a teacher or administrator to use Copilot."}), 401

    body = request.get_json(silent=True) or {}
    message = str(body.get("message") or "").strip()[:1500]
    history = body.get("history") if isinstance(body.get("history"), list) else []
    page_context = body.get("page_context") if isinstance(body.get("page_context"), dict) else {}

    if not message:
        conn.close()
        return jsonify({"ok": False, "message": "Enter a message for Copilot."}), 400

    from cognitara.routes.teacher import _get_offline_ai_context

    ai_ctx = _get_offline_ai_context(conn)
    wants_ndjson = "application/x-ndjson" in str(request.headers.get("Accept") or "").lower()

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
                ):
                    yield json.dumps(ev, ensure_ascii=False) + "\n"
            except Exception as exc:
                yield json.dumps({"event": "error", "message": str(exc)}, ensure_ascii=False) + "\n"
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
        ):
            if ev.get("event") == "done":
                final_payload = ev.get("payload")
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
    if _is_student_session():
        return jsonify({"ok": False, "error": "forbidden", "message": "Copilot actions are not available to students."}), 403

    conn = get_db_connection()
    actor = _resolve_session_actor(conn)
    if not actor:
        conn.close()
        return jsonify({"ok": False, "error": "unauthorized", "message": "Sign in as a teacher or administrator."}), 401

    body = request.get_json(silent=True) or {}
    action_type = str(body.get("action_type") or "").strip()
    params = body.get("params") if isinstance(body.get("params"), dict) else {}
    undo = bool(body.get("undo"))
    undo_payload = body.get("undo_payload") if isinstance(body.get("undo_payload"), dict) else {}

    if not action_type:
        conn.close()
        return jsonify({"ok": False, "message": "action_type is required."}), 400

    try:
        result = execute_write_action(conn, actor, action_type, params, undo=undo, undo_payload=undo_payload)
        return jsonify(result), 200
    except PermissionError as pe:
        return jsonify({"ok": False, "error": "forbidden", "message": str(pe)}), 403
    except ValueError as ve:
        return jsonify({"ok": False, "message": str(ve)}), 400
    except Exception as exc:
        return jsonify({"ok": False, "message": f"Action failed: {str(exc)}"}), 500
    finally:
        try:
            conn.close()
        except Exception:
            pass
