"""
CogniTara v2 - Authenticated Localhost-Only Desktop Control API
(cognitara/routes/internal_desktop.py)

Communicates exclusively with the Electron main process over loopback using a
per-launch cryptographically random bearer token (`COGNITARA_DESKTOP_TOKEN`).
Never reachable from the school LAN or without the launch token.
"""

from __future__ import annotations

import base64
import gzip
import ipaddress
import threading
from collections import Counter
from functools import lru_cache
from pathlib import Path
import hashlib
import hmac
import json
import logging
import os
import re
import sqlite3
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

from flask import Blueprint, current_app, jsonify, request
from werkzeug.security import generate_password_hash

from cognitara.config import Config
from cognitara.database.connection import get_db_connection
from cognitara.database.initialization import ensure_admin_identity_schema, init_license_tables
from cognitara.extensions import csrf
from cognitara.routes.preview import _collect_live_telemetry
from cognitara.security.license_guard import get_license_guard
from cognitara.services.legacy_db_import import (
    import_legacy_database,
    inspect_legacy_database,
    restore_database_with_vault_preservation,
)

logger = logging.getLogger("cognitara.routes.internal_desktop")

internal_desktop_bp = Blueprint("internal_desktop", __name__, url_prefix="/api/internal")
csrf.exempt(internal_desktop_bp)

_PROCESS_START_MONO = time.monotonic()
_PROCESS_START_UTC = int(time.time())
_LOOPBACK_ADDRS = frozenset({"127.0.0.1", "::1", "::ffff:127.0.0.1"})


def _extract_request_token() -> str:
    header_tok = request.headers.get("X-CogniTara-Desktop-Token", "").strip()
    if header_tok:
        return header_tok
    auth_header = request.headers.get("Authorization", "").strip()
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return ""


@internal_desktop_bp.before_request
def _authenticate_desktop_request():
    remote = (request.remote_addr or "").strip()
    if remote and remote not in _LOOPBACK_ADDRS:
        logger.warning("Blocked non-loopback internal API request from %s", remote)
        return jsonify({"ok": False, "error": "loopback_only"}), 403

    expected_token = (
        current_app.config.get("DESKTOP_CONTROL_TOKEN")
        or os.environ.get("COGNITARA_DESKTOP_TOKEN")
        or ""
    ).strip()
    if not expected_token:
        return jsonify({"ok": False, "error": "desktop_control_disabled"}), 503

    provided_token = _extract_request_token()
    if not provided_token or not hmac.compare_digest(provided_token, expected_token):
        return jsonify({"ok": False, "error": "invalid_desktop_token"}), 401
    return None


# Keep a bounded, process-local window of actual LAN requests. No address
# leaves this process and Studio polling is excluded from the measurements.
_activity_lock = threading.Lock()
_activity_seconds = Counter()
_last_seen = {}


def _expire_activity(now):
    for t in tuple(_activity_seconds):
        if t <= now - 60:
            del _activity_seconds[t]
    for addr, seen in tuple(_last_seen.items()):
        if seen <= now - 60:
            del _last_seen[addr]


@internal_desktop_bp.before_app_request
def _restrict_managed_lan():
    if os.environ.get("COGNITARA_DESKTOP_MANAGED") != "1":
        return
    remote = request.remote_addr or ""
    if os.environ.get("COGNITARA_LAN_ONLY") == "1":
        try:
            addr = ipaddress.ip_address(remote)
            addr = getattr(addr, "ipv4_mapped", None) or addr
            if not (addr.is_private or addr.is_loopback or addr.is_link_local):
                return jsonify(ok=False, error="school_network_only"), 403
        except ValueError:
            return jsonify(ok=False, error="unknown_client"), 403
    if remote in _LOOPBACK_ADDRS or request.path.startswith(("/api/internal/", "/static/", "/health")):
        return
    now = int(time.monotonic())
    with _activity_lock:
        if now not in _activity_seconds:
            _expire_activity(now)
        _activity_seconds[now] += 1
        if len(_last_seen) < 4096 or remote in _last_seen:
            _last_seen[remote] = now


@internal_desktop_bp.route("/activity", methods=["GET"])
def api_internal_activity():
    now = int(time.monotonic())
    with _activity_lock:
        _expire_activity(now)
        return jsonify(ok=True, clients=len(_last_seen), requests=sum(_activity_seconds.values()),
                       samples=[_activity_seconds[t] for t in range(now - 59, now + 1)])


@internal_desktop_bp.route("/maintenance-status", methods=["GET"])
def api_internal_maintenance_status():
    # Unlike the monitor, never treat a degraded query as an empty exam hall.
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute("""
            SELECT (SELECT COUNT(*) FROM scores WHERE status='in_progress') +
                   (SELECT COUNT(*) FROM ce_attempts WHERE status='in_progress')
        """).fetchone()
        return jsonify(ok=True, attempts=int(row[0]))
    except sqlite3.Error:
        return jsonify(ok=False, message="Cannot verify active exams. Check the school database."), 503
    finally:
        if conn is not None:
            conn.close()


def _get_guard():
    return current_app.extensions.get("license_guard") or get_license_guard()


def _resolve_active_db_path() -> str:
    db_name = current_app.config.get("DATABASE_NAME") or os.environ.get("COGNITARA_DB_NAME") or Config.DATABASE_NAME
    if os.path.isabs(db_name):
        return os.path.abspath(db_name)
    return os.path.abspath(os.path.join(Config.ROOT_DIR, db_name))


def _resolve_backup_dir() -> str:
    env_dir = current_app.config.get("BACKUP_DIR") or os.environ.get("COGNITARA_BACKUP_DIR")
    if env_dir:
        os.makedirs(env_dir, exist_ok=True)
        return os.path.abspath(env_dir)
    if sys.platform == "win32":
        program_data = os.environ.get("PROGRAMDATA") or r"C:\ProgramData"
        candidate = os.path.join(program_data, "CogniTara", "Backups")
        try:
            os.makedirs(candidate, exist_ok=True)
            return candidate
        except OSError:
            local_app = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
            fallback = os.path.join(local_app, "CogniTara", "Backups")
            os.makedirs(fallback, exist_ok=True)
            return fallback
    fallback = os.path.join(Config.ROOT_DIR, "backups")
    os.makedirs(fallback, exist_ok=True)
    return os.path.abspath(fallback)


def _format_size(num_bytes: int) -> str:
    if num_bytes < 1024:
        return f"{num_bytes} B"
    if num_bytes < 1024 * 1024:
        return f"{num_bytes / 1024:.0f} KB"
    return f"{num_bytes / (1024 * 1024):.2f} MB"


def _verify_sqlite_integrity(path: str) -> bool:
    conn = None
    try:
        conn = sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro&immutable=1", uri=True, timeout=10.0)
        row = conn.execute("PRAGMA integrity_check").fetchone()
        return bool(row and str(row[0]).strip().lower() == "ok")
    except Exception:
        return False
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass


# =============================================================================
# License Control Routes
# =============================================================================

@internal_desktop_bp.route("/license-status", methods=["GET"])
def api_internal_license_status():
    guard = _get_guard()
    status = guard.evaluate(advance_monotonic=False)
    return jsonify({"ok": True, "license": status}), 200


@internal_desktop_bp.route("/license/activate", methods=["POST"])
def api_internal_license_activate():
    data = request.get_json(silent=True) or {}
    guard = _get_guard()

    lease_obj = data.get("lease")
    if isinstance(lease_obj, str):
        try:
            lease_obj = json.loads(lease_obj)
        except Exception:
            return jsonify({"ok": False, "error": "invalid_lease_json"}), 400

    if isinstance(lease_obj, dict):
        res = guard.activate_lease(lease_obj)
        code = 200 if res.get("ok") else 400
        return jsonify(res), code

    license_key = str(data.get("license_key") or "").strip()
    if license_key:
        res = guard.activate_online(license_key, cloud_base_url=data.get("cloud_url"))
        code = 200 if res.get("ok") else 400
        return jsonify(res), code

    return jsonify({"ok": False, "error": "missing_lease_or_license_key"}), 400


@internal_desktop_bp.route("/license/checkin", methods=["POST"])
def api_internal_license_checkin():
    data = request.get_json(silent=True) or {}
    guard = _get_guard()
    res = guard.perform_heartbeat(cloud_base_url=data.get("cloud_url"))
    code = 200 if res.get("ok") else (403 if res.get("revoked") else 502)
    return jsonify(res), code


@internal_desktop_bp.route("/license/recheck", methods=["POST"])
def api_internal_license_recheck():
    guard = _get_guard()
    status = guard.evaluate(advance_monotonic=False)
    return jsonify({"ok": True, "license": status}), 200


@internal_desktop_bp.route("/license/start-trial", methods=["POST"])
def api_internal_license_start_trial():
    data = request.get_json(silent=True) or {}
    guard = _get_guard()
    res = guard.activate_trial(
        school_name=data.get("school_name"),
        duration_days=data.get("duration_days"),
    )
    code = 200 if res.get("ok") else 400
    return jsonify(res), code


@internal_desktop_bp.route("/license/repair-vault", methods=["POST"])
def api_internal_license_repair_vault():
    guard = _get_guard()
    res = guard.repair_or_reset_corrupt_vault()
    code = 200 if res.get("ok") else 403
    return jsonify(res), code


# =============================================================================
# Live Telemetry & Active Exam Proctor Controls
# =============================================================================

def _collect_live_exams_payload() -> Dict[str, Any]:
    active_exams: List[Dict[str, Any]] = []
    attention: List[Dict[str, Any]] = []

    conn = None
    try:
        conn = get_db_connection()
        now_utc = datetime.now(timezone.utc)

        # Regular in-progress exams
        try:
            reg_rows = conn.execute("""
                SELECT e.id AS exam_id, e.name, e.class AS target_class, e.duration,
                       COUNT(s.id) AS writing_count,
                       SUM(COALESCE(s.warnings_count, 0)) AS total_warnings,
                       MIN(COALESCE(s.remaining_time, e.duration * 60)) AS min_remaining
                FROM scores s
                JOIN exams e ON e.id = s.exam_id
                WHERE s.status = 'in_progress'
                GROUP BY e.id, e.name, e.class, e.duration
                ORDER BY writing_count DESC, e.id DESC
            """).fetchall()
            for r in reg_rows:
                cls_name = r["target_class"] or "General"
                total_cls = conn.execute(
                    "SELECT COUNT(*) FROM students WHERE class = ? AND status = 'approved'",
                    (cls_name,),
                ).fetchone()[0]
                writing = int(r["writing_count"] or 0)
                total = max(writing, int(total_cls or 0))
                dur_sec = max(60, int(r["duration"] or 30) * 60)
                min_rem = max(0, int(r["min_remaining"] or 0))
                progress = min(100.0, max(0.0, ((dur_sec - min_rem) / dur_sec) * 100.0))
                active_exams.append({
                    "exam_id": int(r["exam_id"]),
                    "exam_type": "regular",
                    "name": r["name"] or "School Examination",
                    "class": cls_name,
                    "writing": writing,
                    "total": total,
                    "progress": round(progress, 1),
                    "warnings": int(r["total_warnings"] or 0),
                    "left_seconds": min_rem,
                })
        except Exception as exc:
            logger.debug("Live regular exams query degraded: %s", exc)

        # Common Entrance in-progress exams
        try:
            ce_rows = conn.execute("""
                SELECT e.id AS exam_id, e.name, e.target_class, e.duration,
                       COUNT(a.id) AS writing_count,
                       SUM(COALESCE(a.warnings_count, 0)) AS total_warnings,
                       MIN(COALESCE(a.remaining_time, e.duration * 60)) AS min_remaining
                FROM ce_attempts a
                JOIN ce_exams e ON e.id = a.exam_id
                WHERE a.status = 'in_progress'
                GROUP BY e.id, e.name, e.target_class, e.duration
                ORDER BY writing_count DESC, e.id DESC
            """).fetchall()
            for r in ce_rows:
                total_ce = conn.execute(
                    "SELECT COUNT(*) FROM ce_students WHERE exam_id = ?",
                    (r["exam_id"],),
                ).fetchone()[0]
                writing = int(r["writing_count"] or 0)
                total = max(writing, int(total_ce or 0))
                dur_sec = max(60, int(r["duration"] or 60) * 60)
                min_rem = max(0, int(r["min_remaining"] or 0))
                progress = min(100.0, max(0.0, ((dur_sec - min_rem) / dur_sec) * 100.0))
                active_exams.append({
                    "exam_id": int(r["exam_id"]),
                    "exam_type": "common_entrance",
                    "name": r["name"] or "Common Entrance",
                    "class": r["target_class"] or "Entrance",
                    "writing": writing,
                    "total": total,
                    "progress": round(progress, 1),
                    "warnings": int(r["total_warnings"] or 0),
                    "left_seconds": min_rem,
                })
        except Exception as exc:
            logger.debug("Live CE exams query degraded: %s", exc)

        # Attention queue: paused or high-warning regular candidates
        try:
            paused_reg = conn.execute("""
                SELECT s.id AS attempt_id, st.full_name, st.username, st.class AS cls,
                       s.is_paused, s.pause_reason, s.warnings_count, e.name AS exam_name
                FROM scores s
                JOIN students st ON st.id = s.student_id
                JOIN exams e ON e.id = s.exam_id
                WHERE s.status = 'in_progress' AND (COALESCE(s.is_paused, 0) = 1 OR COALESCE(s.warnings_count, 0) >= 2)
                ORDER BY s.is_paused DESC, s.warnings_count DESC
                LIMIT 12
            """).fetchall()
            for p in paused_reg:
                name = p["full_name"] or p["username"] or "Student"
                reason = p["pause_reason"] or (
                    f"Paused during {p['exam_name']}"
                    if p["is_paused"]
                    else f"Recorded {p['warnings_count']} tab-switch warnings in {p['exam_name']}"
                )
                attention.append({
                    "attempt_id": int(p["attempt_id"]),
                    "exam_type": "regular",
                    "student_name": name,
                    "detail": f"{p['cls'] or 'Class'} · {reason}",
                    "can_resume": bool(p["is_paused"]),
                })
        except Exception as exc:
            logger.debug("Attention regular query degraded: %s", exc)

        # Attention queue: paused or high-warning CE candidates
        try:
            paused_ce = conn.execute("""
                SELECT a.id AS attempt_id, cs.full_name, cs.username, e.target_class AS cls,
                       a.is_paused, a.pause_reason, a.warnings_count, e.name AS exam_name
                FROM ce_attempts a
                JOIN ce_students cs ON cs.id = a.student_id
                JOIN ce_exams e ON e.id = a.exam_id
                WHERE a.status = 'in_progress' AND (COALESCE(a.is_paused, 0) = 1 OR COALESCE(a.warnings_count, 0) >= 2)
                ORDER BY a.is_paused DESC, a.warnings_count DESC
                LIMIT 12
            """).fetchall()
            for p in paused_ce:
                name = p["full_name"] or p["username"] or "Candidate"
                reason = p["pause_reason"] or (
                    f"Paused during {p['exam_name']}"
                    if p["is_paused"]
                    else f"Recorded {p['warnings_count']} warnings in {p['exam_name']}"
                )
                attention.append({
                    "attempt_id": int(p["attempt_id"]),
                    "exam_type": "common_entrance",
                    "student_name": name,
                    "detail": f"{p['cls'] or 'Common Entrance'} · {reason}",
                    "can_resume": bool(p["is_paused"]),
                })
        except Exception as exc:
            logger.debug("Attention CE query degraded: %s", exc)

        _ = now_utc
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass

    total_writing = sum(e["writing"] for e in active_exams)
    return {
        "active_exams": active_exams,
        "attention": attention,
        "total_writing": total_writing,
    }


@internal_desktop_bp.route("/telemetry", methods=["GET"])
def api_internal_telemetry():
    telemetry = _collect_live_telemetry()
    live = _collect_live_exams_payload()
    guard = _get_guard()
    lic = guard.evaluate(advance_monotonic=False)
    uptime_seconds = max(0, int(time.monotonic() - _PROCESS_START_MONO))

    return jsonify({
        "ok": True,
        "telemetry": telemetry,
        "live": live,
        "license": lic,
        "uptime_seconds": uptime_seconds,
        "started_at_utc": _PROCESS_START_UTC,
        "backup_dir": current_app.config.get("BACKUP_DIR") or os.environ.get("COGNITARA_BACKUP_DIR") or "",
    }), 200


@internal_desktop_bp.route("/live-exams", methods=["GET"])
def api_internal_live_exams():
    return jsonify({"ok": True, **_collect_live_exams_payload()}), 200


@internal_desktop_bp.route("/live-exams/extend", methods=["POST"])
def api_internal_live_exams_extend():
    data = request.get_json(silent=True) or {}
    exam_id = data.get("exam_id")
    exam_type = str(data.get("exam_type") or "regular").lower()
    try:
        minutes = max(1, min(120, int(data.get("minutes", 5))))
    except (TypeError, ValueError):
        minutes = 5
    delta_sec = minutes * 60

    if not exam_id:
        return jsonify({"ok": False, "error": "missing_exam_id"}), 400

    conn = get_db_connection()
    try:
        table = "ce_attempts" if exam_type == "common_entrance" else "scores"
        cur = conn.execute(
            f"""
            UPDATE {table}
            SET remaining_time = COALESCE(remaining_time, 0) + ?,
                time_adjust_delta = COALESCE(time_adjust_delta, 0) + ?,
                authoritative_deadline = CASE
                    WHEN authoritative_deadline IS NOT NULL
                    THEN DATETIME(authoritative_deadline, '+' || ? || ' seconds')
                    ELSE authoritative_deadline
                END,
                time_adjusted_at = CURRENT_TIMESTAMP
            WHERE exam_id = ? AND status = 'in_progress'
            """,
            (delta_sec, delta_sec, delta_sec, int(exam_id)),
        )
        conn.commit()
        return jsonify({"ok": True, "updated": cur.rowcount, "minutes_added": minutes}), 200
    finally:
        conn.close()


@internal_desktop_bp.route("/live-exams/pause-all", methods=["POST"])
def api_internal_live_exams_pause_all():
    from cognitara.services.timing_service import calculate_authoritative_remaining_time

    conn = get_db_connection()
    try:
        reason = "Paused by Super Admin from CogniTara Studio"
        r1 = 0
        reg_rows = conn.execute(
            """
            SELECT s.*, e.duration FROM scores s
            JOIN exams e ON s.exam_id = e.id
            WHERE s.status = 'in_progress' AND COALESCE(s.is_paused, 0) = 0
            """
        ).fetchall()
        for row in reg_rows:
            rem = calculate_authoritative_remaining_time(row, row["duration"])
            conn.execute(
                """
                UPDATE scores
                SET is_paused = 1, paused_at = CURRENT_TIMESTAMP,
                    paused_by = 'SuperAdmin', pause_reason = ?, remaining_time = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (reason, rem, row["id"]),
            )
            r1 += 1

        r2 = 0
        ce_rows = conn.execute(
            """
            SELECT a.*, e.duration FROM ce_attempts a
            JOIN ce_exams e ON a.exam_id = e.id
            WHERE a.status = 'in_progress' AND COALESCE(a.is_paused, 0) = 0
            """
        ).fetchall()
        for row in ce_rows:
            rem = calculate_authoritative_remaining_time(row, row["duration"])
            conn.execute(
                """
                UPDATE ce_attempts
                SET is_paused = 1, paused_at = CURRENT_TIMESTAMP,
                    paused_by = 'SuperAdmin', pause_reason = ?, remaining_time = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (reason, rem, row["id"]),
            )
            r2 += 1
        conn.commit()
        return jsonify({"ok": True, "paused_regular": r1, "paused_ce": r2, "total_paused": r1 + r2}), 200
    finally:
        conn.close()


@internal_desktop_bp.route("/live-exams/resume", methods=["POST"])
def api_internal_live_exams_resume():
    from cognitara.services.session_service import resume_ce_attempt, resume_regular_attempt

    data = request.get_json(silent=True) or {}
    attempt_id = data.get("attempt_id")
    exam_type = str(data.get("exam_type") or "regular").lower()
    if not attempt_id:
        return jsonify({"ok": False, "error": "missing_attempt_id"}), 400

    conn = get_db_connection()
    try:
        if exam_type == "common_entrance":
            res = resume_ce_attempt(int(attempt_id), actor_name="SuperAdmin", role="Admin", conn=conn)
        else:
            res = resume_regular_attempt(int(attempt_id), actor_name="SuperAdmin", role="Admin", conn=conn)
        conn.commit()
        return jsonify({"ok": True, "resumed": bool(isinstance(res, dict) and res.get("success"))}), 200
    finally:
        conn.close()


# =============================================================================
# Hot SQLite Backups (`sqlite3.backup()`) & Verified Restore
# =============================================================================

def _backup_candidate(folder, name):
    if (not name.endswith(".db") or "/" in name or "\\" in name or ":" in name
            or not name.startswith("exam_")):
        return None
    path = os.path.join(folder, name)
    if not os.path.isfile(path) or os.path.islink(path):
        return None
    active = _resolve_active_db_path()
    if os.path.exists(active) and os.path.samefile(path, active):
        return None
    return path


@lru_cache(maxsize=256)
def _verified_snapshot(path, size, modified_ns, changed_ns):
    # Cache only the exact file revision. Restore performs its own inspection.
    if not size or not _verify_sqlite_integrity(path):
        return False
    try:
        conn = sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro&immutable=1", uri=True, timeout=2)
        try:
            tables = {x[0] for x in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            return {"exams", "students"}.issubset(tables)
        finally:
            conn.close()
    except sqlite3.Error:
        return False


@internal_desktop_bp.route("/backups", methods=["GET"])
def api_internal_list_backups():
    items: List[Dict[str, Any]] = []
    try:
        backup_dir = _resolve_backup_dir()
        for name in os.listdir(backup_dir):
            full = _backup_candidate(backup_dir, name)
            if not full:
                continue
            try:
                st = os.stat(full)
            except FileNotFoundError:
                continue
            kind = "Manual"
            lower = name.lower()
            if "auto" in lower:
                kind = "Automatic"
            elif "pre_update" in lower:
                kind = "Before update"
            elif "pre_legacy_import" in lower or "pre_cloud_import" in lower:
                kind = "Pre-import"
            elif "pre_restore" in lower or "pre_cloud_restore" in lower:
                kind = "Pre-restore"
            elif "pre_exam" in lower:
                kind = "Before exam"
            items.append({
                "filename": name,
                "type": kind,
                "size_bytes": st.st_size,
                "size_label": _format_size(st.st_size),
                "created_at_utc": int(st.st_mtime),
                "created_label": datetime.fromtimestamp(st.st_mtime).strftime("%d %b %Y, %H:%M"),
                "verified": _verified_snapshot(full, st.st_size, st.st_mtime_ns, st.st_ctime_ns),
            })
        items.sort(key=lambda x: x["created_at_utc"], reverse=True)
    except OSError as exc:
        logger.warning("Backup directory listing error: %s", exc)
        return jsonify(ok=False, message="Cannot read your backup folder."), 503
    return jsonify({"ok": True, "backup_dir": backup_dir, "backups": items}), 200


@internal_desktop_bp.route("/hot-backup", methods=["POST"])
def api_internal_hot_backup():
    data = request.get_json(silent=True) or {}
    kind = re.sub(r"[^a-z_]", "", str(data.get("type") or "manual").lower()) or "manual"
    src_path = _resolve_active_db_path()
    try:
        backup_dir = _resolve_backup_dir()
    except OSError:
        return jsonify(ok=False, message="Cannot open the backup folder. Choose a writable folder."), 503
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    filename = f"exam_{kind}_{stamp}_{os.urandom(3).hex()}.db"
    dst_path = os.path.join(backup_dir, filename)
    temp_path = dst_path + ".partial"
    try:
        # Online backup reads committed WAL transactions without a blocking
        # checkpoint on the school's live database.
        src = sqlite3.connect(Path(src_path).resolve().as_uri() + "?mode=ro", uri=True, timeout=10)
        try:
            dest = sqlite3.connect(temp_path, timeout=10)
            try:
                src.backup(dest, pages=256)
                # A standalone snapshot must not require adjacent WAL/SHM files.
                dest.execute("PRAGMA journal_mode=DELETE").fetchone()
            finally:
                dest.close()
        finally:
            src.close()
        st = os.stat(temp_path)
        if not _verified_snapshot(temp_path, st.st_size, st.st_mtime_ns, st.st_ctime_ns):
            return jsonify(ok=False, error="backup_integrity_failed", message="Backup verification failed."), 500
        os.replace(temp_path, dst_path)
        st = os.stat(dst_path)
    except (OSError, sqlite3.Error) as exc:
        logger.error("Hot backup failed: %s", exc)
        return jsonify(ok=False, error="backup_failed", message="Could not save a backup. Check folder permissions and free space."), 500
    finally:
        try:
            os.unlink(temp_path)
        except FileNotFoundError:
            pass
    return jsonify({
        "ok": True,
        "backup": {
            "filename": filename,
            "path": dst_path,
            "type": {"auto": "Automatic", "pre_update": "Before update", "pre_cloud_import": "Pre-import"}.get(kind, "Manual"),
            "size_bytes": st.st_size,
            "size_label": _format_size(st.st_size),
            "created_at_utc": int(st.st_mtime),
            "created_label": datetime.fromtimestamp(st.st_mtime).strftime("%d %b %Y, %H:%M"),
            "verified": True,
        },
    }), 200


@internal_desktop_bp.route("/backups/set-dir", methods=["POST"])
def api_internal_set_backup_dir():
    data = request.get_json(silent=True) or {}
    new_dir = str(data.get("backup_dir") or "").strip()
    if not new_dir:
        return jsonify({"ok": False, "error": "missing_backup_dir"}), 400
    try:
        os.makedirs(new_dir, exist_ok=True)
        abs_dir = os.path.abspath(new_dir)
        with tempfile.NamedTemporaryFile(dir=abs_dir, prefix=".studio-write-test-") as probe:
            probe.write(b"ok")
            probe.flush()
        os.environ["COGNITARA_BACKUP_DIR"] = abs_dir
        current_app.config["BACKUP_DIR"] = abs_dir
        return jsonify({"ok": True, "backup_dir": abs_dir}), 200
    except OSError as exc:
        return jsonify({"ok": False, "error": "invalid_dir", "message": str(exc)}), 400


@internal_desktop_bp.route("/backups/delete", methods=["POST"])
def api_internal_delete_backup():
    data = request.get_json(silent=True) or {}
    filename = str(data.get("filename") or "").strip()
    if not filename or not filename.endswith(".db") or "/" in filename or "\\" in filename:
        return jsonify({"ok": False, "error": "invalid_backup_filename"}), 400
    backup_dir = _resolve_backup_dir()
    candidate = _backup_candidate(backup_dir, filename)
    if not candidate:
        return jsonify({"ok": False, "error": "backup_not_found"}), 404
    try:
        os.remove(candidate)
        return jsonify({"ok": True, "deleted": filename}), 200
    except OSError as exc:
        return jsonify({"ok": False, "error": "delete_failed", "message": str(exc)}), 500


@internal_desktop_bp.route("/backups/export-cloud-snapshot", methods=["POST"])
def api_internal_export_cloud_snapshot():
    """Creates an integrity-verified, gzipped exam DB snapshot for encrypted CogniTara Cloud upload."""
    src_path = _resolve_active_db_path()
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"cognitara_exam_db_{stamp}.db.gz"

    stats: Dict[str, int] = {}
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_db = os.path.join(tmpdir, "snapshot.db")
        src_conn = None
        dst_conn = None
        try:
            src_conn = sqlite3.connect(Path(src_path).resolve().as_uri() + "?mode=ro", uri=True, timeout=30.0)
            dst_conn = sqlite3.connect(tmp_db, timeout=30.0)
            src_conn.backup(dst_conn)
            dst_conn.commit()
            for tbl, key in [("exams", "exams"), ("questions", "questions"), ("students", "students"), ("scores", "scores")]:
                try:
                    stats[key] = int(dst_conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0])
                except Exception:
                    stats[key] = 0
        except Exception as exc:
            logger.error("Cloud snapshot creation failed: %s", exc)
            return jsonify({"ok": False, "error": "snapshot_failed", "message": str(exc)}), 500
        finally:
            if dst_conn:
                dst_conn.close()
            if src_conn:
                src_conn.close()

        if not _verify_sqlite_integrity(tmp_db):
            return jsonify({"ok": False, "error": "snapshot_integrity_failed"}), 500

        with open(tmp_db, "rb") as fh:
            raw_bytes = fh.read()

    compressed = gzip.compress(raw_bytes, compresslevel=6)
    sha256 = hashlib.sha256(compressed).hexdigest()
    payload_b64 = base64.b64encode(compressed).decode("ascii")

    return jsonify({
        "ok": True,
        "filename": filename,
        "raw_size_bytes": len(raw_bytes),
        "compressed_bytes": len(compressed),
        "sha256": sha256,
        "stats": stats,
        "payload_b64": payload_b64,
    }), 200


@internal_desktop_bp.route("/backups/restore-cloud-snapshot", methods=["POST"])
def api_internal_restore_cloud_snapshot():
    """Restores exam.db atomically from a gzipped CogniTara Cloud snapshot with safety backup."""
    data = request.get_json(silent=True) or {}
    payload_b64 = str(data.get("payload_b64") or "").strip()
    expected_sha = str(data.get("sha256") or "").strip().lower()
    if not payload_b64:
        return jsonify({"ok": False, "error": "empty_snapshot"}), 400

    try:
        compressed = base64.b64decode(payload_b64)
    except Exception:
        return jsonify({"ok": False, "error": "invalid_base64"}), 400

    if expected_sha and hashlib.sha256(compressed).hexdigest().lower() != expected_sha:
        return jsonify({"ok": False, "error": "checksum_mismatch", "message": "Backup checksum verification failed."}), 400

    try:
        raw_db = gzip.decompress(compressed)
    except Exception:
        return jsonify({"ok": False, "error": "corrupt_gzip", "message": "Could not decompress cloud backup."}), 400

    backup_dir = _resolve_backup_dir()
    active_db = _resolve_active_db_path()

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_db = os.path.join(tmpdir, "cloud_restore.db")
        with open(tmp_db, "wb") as fh:
            fh.write(raw_db)

        res = restore_database_with_vault_preservation(
            source_path=tmp_db,
            active_db_path=active_db,
            backup_dir=backup_dir,
            safety_prefix="exam_pre_cloud_restore",
            preserve_current_admin=False,
            hash_legacy_passwords=False,
            allow_during_active_exam=False,
        )

    if not res.get("ok"):
        return jsonify(res), 400
    return jsonify({
        "ok": True,
        "safety_snapshot": res.get("safety_snapshot"),
        "counts": res.get("counts"),
    }), 200


@internal_desktop_bp.route("/backups/restore", methods=["POST"])
def api_internal_restore_backup():
    data = request.get_json(silent=True) or {}
    filename = str(data.get("filename") or "").strip()
    if not filename or not filename.endswith(".db") or "/" in filename or "\\" in filename:
        return jsonify({"ok": False, "error": "invalid_backup_filename"}), 400

    backup_dir = _resolve_backup_dir()
    candidate = _backup_candidate(backup_dir, filename)
    if not candidate:
        return jsonify({"ok": False, "error": "backup_not_found"}), 404

    active_db = _resolve_active_db_path()
    res = restore_database_with_vault_preservation(
        source_path=candidate,
        active_db_path=active_db,
        backup_dir=backup_dir,
        safety_prefix="exam_pre_restore",
        preserve_current_admin=False,
        hash_legacy_passwords=False,
        allow_during_active_exam=False,
    )
    if not res.get("ok"):
        return jsonify(res), 400

    return jsonify({
        "ok": True,
        "restored_from": filename,
        "safety_snapshot": res.get("safety_snapshot"),
        "counts": res.get("counts"),
    }), 200


@internal_desktop_bp.route("/backups/inspect-legacy", methods=["POST"])
def api_internal_inspect_legacy():
    """Inspect a school's former exam.db file from disk before importing."""
    data = request.get_json(silent=True) or {}
    file_path = str(data.get("file_path") or "").strip()
    if not file_path:
        return jsonify({"ok": False, "error": "missing_file_path", "message": "No database file was selected."}), 400
    res = inspect_legacy_database(file_path)
    return jsonify(res), (200 if res.get("ok") else 400)


@internal_desktop_bp.route("/backups/import-legacy", methods=["POST"])
def api_internal_import_legacy():
    """Import & automatically migrate a former CogniTara exam.db into the active school server."""
    data = request.get_json(silent=True) or {}
    file_path = str(data.get("file_path") or "").strip()
    if not file_path:
        return jsonify({"ok": False, "error": "missing_file_path", "message": "No database file was selected."}), 400

    preserve_current_admin = bool(data.get("preserve_current_admin", True))
    allow_during_active = bool(data.get("force", False))

    active_db = _resolve_active_db_path()
    backup_dir = _resolve_backup_dir()
    res = import_legacy_database(
        source_path=file_path,
        active_db_path=active_db,
        backup_dir=backup_dir,
        preserve_current_admin=preserve_current_admin,
        allow_during_active_exam=allow_during_active,
    )
    if not res.get("ok"):
        code = 409 if res.get("error") == "active_exams_in_progress" else 400
        return jsonify(res), code

    return jsonify(res), 200


# =============================================================================
# Onboarding Setup Routes (School Profile + Super Admin Creation)
# =============================================================================

def _read_logo_as_data_url(logo_filename: str | None) -> str | None:
    if not logo_filename:
        return None
    safe_name = os.path.basename(str(logo_filename).strip())
    if not safe_name:
        return None
    upload_dir = current_app.config.get("UPLOAD_FOLDER") or Config.UPLOAD_FOLDER
    candidates = [
        os.path.join(upload_dir, safe_name),
        os.path.join(current_app.root_path, "static", "images", safe_name),
    ]
    for fp in candidates:
        if os.path.isfile(fp):
            try:
                ext = os.path.splitext(safe_name)[1].lower().lstrip(".")
                mime = {
                    "png": "image/png",
                    "jpg": "image/jpeg",
                    "jpeg": "image/jpeg",
                    "webp": "image/webp",
                    "gif": "image/gif",
                    "svg": "image/svg+xml",
                }.get(ext, "image/png")
                with open(fp, "rb") as f:
                    b64 = base64.b64encode(f.read()).decode("ascii")
                return f"data:{mime};base64,{b64}"
            except OSError:
                return None
    return None


@internal_desktop_bp.route("/setup/status", methods=["GET"])
def api_internal_setup_status():
    telemetry = _collect_live_telemetry()
    guard = _get_guard()
    lic = guard.evaluate(advance_monotonic=False)

    has_superadmin = False
    has_recovery_codes = False
    school_motto = "Knowledge, Discipline, Excellence"
    school_logo = ""
    conn = get_db_connection()
    try:
        init_license_tables(conn)
        row = conn.execute(
            "SELECT school_motto, school_logo FROM school_settings WHERE id = 1"
        ).fetchone()
        if row:
            if row.get("school_motto"):
                school_motto = str(row["school_motto"])
            if row.get("school_logo"):
                school_logo = str(row["school_logo"]).strip()
        has_superadmin = conn.execute("SELECT COUNT(*) FROM admin").fetchone()[0] > 0
        has_recovery_codes = conn.execute("SELECT COUNT(*) FROM admin_recovery_codes").fetchone()[0] > 0
    finally:
        conn.close()

    logo_data_url = _read_logo_as_data_url(school_logo)
    onboarding_complete = bool(lic.get("is_licensed") and has_superadmin and has_recovery_codes)
    return jsonify({
        "ok": True,
        "onboarding_complete": onboarding_complete,
        "school": {
            "school_name": telemetry["school_name"],
            "school_motto": school_motto,
            "academic_session": telemetry["academic_session"],
            "current_term": telemetry["current_term"],
            "school_logo": school_logo or None,
            "school_logo_url": f"/uploads/images/{school_logo}" if school_logo else None,
            "logo_data_url": logo_data_url,
        },
        "network": {
            "hostname": telemetry["hostname"],
            "lan_ips": telemetry["lan_ips"],
            "primary_lan_ip": telemetry["primary_lan_ip"],
            "port": telemetry["port"],
        },
        "license": lic,
        "has_superadmin": has_superadmin,
    }), 200


@internal_desktop_bp.route("/setup/school", methods=["POST"])
def api_internal_setup_school():
    data = request.get_json(silent=True) or {}
    school_name = str(data.get("school_name") or "").strip()
    if len(school_name) < 2:
        return jsonify({"ok": False, "error": "invalid_school_name"}), 400

    school_motto = str(data.get("school_motto") or "").strip()[:200]
    academic_session = str(data.get("academic_session") or "2026/2027").strip()[:40]
    current_term = str(data.get("current_term") or "First Term").strip()[:40]
    remove_logo = bool(data.get("remove_logo"))

    logo_filename = None
    logo_b64 = data.get("logo_data_url")
    if not remove_logo and isinstance(logo_b64, str) and logo_b64.startswith("data:image/"):
        match = re.match(r"^data:image/([a-zA-Z0-9.+-]+);base64,(.+)$", logo_b64, re.DOTALL)
        if match:
            raw_fmt = match.group(1).lower()
            ext_map = {
                "png": "png",
                "jpeg": "jpg",
                "jpg": "jpg",
                "webp": "webp",
                "gif": "gif",
                "svg+xml": "svg",
                "x-icon": "ico",
                "vnd.microsoft.icon": "ico",
            }
            ext = ext_map.get(raw_fmt, "png")
            raw_bytes = base64.b64decode(match.group(2))
            if raw_bytes:
                logo_filename = f"school_logo_{int(time.time())}.{ext}"
                upload_dir = current_app.config.get("UPLOAD_FOLDER") or Config.UPLOAD_FOLDER
                os.makedirs(upload_dir, exist_ok=True)
                with open(os.path.join(upload_dir, logo_filename), "wb") as f:
                    f.write(raw_bytes)

    conn = get_db_connection()
    final_logo = ""
    try:
        conn.execute(
            """
            INSERT OR IGNORE INTO school_settings (id, school_name, academic_session, current_term)
            VALUES (1, ?, ?, ?)
            """,
            (school_name, academic_session, current_term),
        )
        if remove_logo:
            conn.execute(
                """
                UPDATE school_settings
                SET school_name = ?, school_motto = ?, academic_session = ?,
                    current_term = ?, school_logo = '', updated_at = CURRENT_TIMESTAMP
                WHERE id = 1
                """,
                (school_name, school_motto, academic_session, current_term),
            )
            final_logo = ""
        elif logo_filename:
            conn.execute(
                """
                UPDATE school_settings
                SET school_name = ?, school_motto = ?, academic_session = ?,
                    current_term = ?, school_logo = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = 1
                """,
                (school_name, school_motto, academic_session, current_term, logo_filename),
            )
            final_logo = logo_filename
        else:
            conn.execute(
                """
                UPDATE school_settings
                SET school_name = ?, school_motto = ?, academic_session = ?,
                    current_term = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = 1
                """,
                (school_name, school_motto, academic_session, current_term),
            )
            existing_row = conn.execute("SELECT school_logo FROM school_settings WHERE id = 1").fetchone()
            final_logo = str(existing_row["school_logo"] or "").strip() if existing_row else ""
        conn.execute("UPDATE academic_sessions SET is_current = 0")
        conn.execute(
            "INSERT OR IGNORE INTO academic_sessions (name, is_current) VALUES (?, 1)",
            (academic_session,),
        )
        conn.execute("UPDATE academic_sessions SET is_current = 1 WHERE name = ?", (academic_session,))
        conn.commit()
    finally:
        conn.close()

    return jsonify({
        "ok": True,
        "school": {
            "school_name": school_name,
            "school_motto": school_motto,
            "academic_session": academic_session,
            "current_term": current_term,
            "school_logo": final_logo or None,
            "school_logo_url": f"/uploads/images/{final_logo}" if final_logo else None,
            "logo_data_url": _read_logo_as_data_url(final_logo),
        },
    }), 200


@internal_desktop_bp.route("/setup/superadmin", methods=["POST"])
def api_internal_setup_superadmin():
    data = request.get_json(silent=True) or {}
    username = str(data.get("username") or "").strip()
    password = str(data.get("password") or "")
    full_name = str(data.get("full_name") or "").strip()[:140]
    recovery_codes = data.get("recovery_codes") or []

    if len(username) < 3 or len(username) > 64:
        return jsonify({"ok": False, "error": "invalid_username"}), 400
    if len(password) < 10:
        return jsonify({"ok": False, "error": "password_too_short"}), 400

    pwd_hash = generate_password_hash(password)
    conn = get_db_connection()
    try:
        init_license_tables(conn)
        ensure_admin_identity_schema(conn)
        existing = conn.execute(
            "SELECT id FROM admin WHERE LOWER(username) = LOWER(?) LIMIT 1",
            (username,),
        ).fetchone()
        if existing:
            admin_id = int(existing["id"])
            conn.execute(
                """
                UPDATE admin
                SET username = ?,
                    password = ?,
                    full_name = CASE WHEN ? != '' THEN ? ELSE full_name END,
                    is_superadmin = 1,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (username, pwd_hash, full_name, full_name, admin_id),
            )
        else:
            cur = conn.execute(
                """
                INSERT INTO admin (username, password, full_name, is_superadmin, updated_at)
                VALUES (?, ?, ?, 1, CURRENT_TIMESTAMP)
                """,
                (username, pwd_hash, full_name),
            )
            admin_id = int(cur.lastrowid)

        conn.execute("UPDATE admin SET is_superadmin = 0 WHERE id != ?", (admin_id,))

        if isinstance(recovery_codes, list) and recovery_codes:
            conn.execute("DELETE FROM admin_recovery_codes WHERE admin_id = ?", (admin_id,))
            for code in recovery_codes[:16]:
                cleaned = str(code).strip().upper()
                if cleaned:
                    conn.execute(
                        "INSERT INTO admin_recovery_codes (admin_id, code_hash, used) VALUES (?, ?, 0)",
                        (admin_id, generate_password_hash(cleaned)),
                    )
        conn.commit()
    finally:
        conn.close()

    return jsonify({
        "ok": True,
        "admin_id": admin_id,
        "username": username,
        "is_superadmin": True,
        "recovery_codes_saved": len(recovery_codes) if isinstance(recovery_codes, list) else 0,
    }), 200


@internal_desktop_bp.route("/portal/merge-online", methods=["POST"])
def api_internal_portal_merge_online():
    """
    Merges delta exported from CogniTara Online Exam Portal (portal.cognitara.net)
    into this PC's local SQLite exam.db without duplicating or clobbering offline rows.
    Handles admins, teachers, students, exams, sections, reading passages/groups, questions,
    and submitted student attempts/responses.
    """
    payload = request.get_json(silent=True) or {}
    delta = payload.get("delta") if isinstance(payload.get("delta"), dict) else payload
    if not isinstance(delta, dict):
        return jsonify({"ok": False, "error": "invalid_payload", "message": "Invalid online delta payload."}), 400

    admins_in = delta.get("admins") or []
    teachers_in = delta.get("teachers") or []
    students_in = delta.get("students") or []
    exams_in = delta.get("exams") or []
    sections_in = delta.get("sections") or []
    groups_in = delta.get("groups") or []
    questions_in = delta.get("questions") or []
    attempts_in = delta.get("attempts") or []

    conn = get_db_connection()
    merged_admins = 0
    merged_teachers = 0
    merged_students = 0
    merged_exams = 0
    updated_exams = 0
    merged_sections = 0
    merged_groups = 0
    merged_questions = 0
    updated_questions = 0
    merged_scores = 0
    ack_attempt_ids: List[str] = []

    admin_map: Dict[int, int] = {}
    teacher_map: Dict[int, int] = {}
    student_map: Dict[int, int] = {}
    exam_map: Dict[int, int] = {}
    section_map: Dict[int, int] = {}
    group_map: Dict[int, int] = {}
    question_map: Dict[int, int] = {}

    def _table_cols(tbl: str) -> set:
        try:
            rows = conn.execute(f"PRAGMA table_info({tbl})").fetchall()
            return {str(r[1]) for r in rows}
        except Exception:
            return set()

    try:
        ensure_admin_identity_schema(conn)
        admin_cols = _table_cols("admin")
        exam_cols = _table_cols("exams")
        question_cols = _table_cols("questions")
        section_cols = _table_cols("exam_sections")
        group_cols = _table_cols("exam_question_groups")
        score_cols = _table_cols("scores")
        teacher_cols = _table_cols("teachers")
        student_cols = _table_cols("students")

        # 0. Merge online-created or updated administrators
        if admin_cols and isinstance(admins_in, list):
            for adm in admins_in:
                if not isinstance(adm, dict):
                    continue
                uname = str(adm.get("username") or "").strip()
                if not uname:
                    continue
                online_aid = int(adm.get("local_id") or adm.get("id") or 0)
                in_full_name = str(adm.get("full_name") or "").strip()[:140]
                in_pw_hash = str(adm.get("password_hash") or adm.get("password") or "").strip()
                in_is_super = 1 if adm.get("is_superadmin") or adm.get("is_super_admin") else 0

                existing_adm = None
                if in_is_super and "is_superadmin" in admin_cols:
                    existing_adm = conn.execute(
                        "SELECT id, username, is_superadmin FROM admin WHERE is_superadmin = 1 ORDER BY id ASC LIMIT 1"
                    ).fetchone()
                if not existing_adm and 0 < online_aid < 100000:
                    existing_adm = conn.execute(
                        "SELECT id, username, COALESCE(is_superadmin, 0) AS is_superadmin FROM admin WHERE id = ?",
                        (online_aid,),
                    ).fetchone()
                if not existing_adm:
                    existing_adm = conn.execute(
                        "SELECT id, username, COALESCE(is_superadmin, 0) AS is_superadmin FROM admin WHERE LOWER(username) = LOWER(?)",
                        (uname,),
                    ).fetchone()

                if existing_adm:
                    local_aid = int(existing_adm["id"])
                    if online_aid:
                        admin_map[online_aid] = local_aid
                    row_is_super = int(existing_adm["is_superadmin"] or 0) == 1
                    upd_fields_a: List[str] = []
                    upd_vals_a: List[Any] = []

                    # Update username only if it doesn't collide with a different local admin
                    clash = conn.execute(
                        "SELECT id FROM admin WHERE LOWER(username) = LOWER(?) AND id != ?",
                        (uname, local_aid),
                    ).fetchone()
                    if not clash:
                        upd_fields_a.append("username = ?")
                        upd_vals_a.append(uname)

                    if in_pw_hash:
                        upd_fields_a.append("password = ?")
                        upd_vals_a.append(in_pw_hash)

                    if "full_name" in admin_cols and not row_is_super and in_full_name:
                        upd_fields_a.append("full_name = ?")
                        upd_vals_a.append(in_full_name)

                    if "updated_at" in admin_cols:
                        upd_fields_a.append("updated_at = CURRENT_TIMESTAMP")

                    if upd_fields_a:
                        upd_vals_a.append(local_aid)
                        conn.execute(
                            f"UPDATE admin SET {', '.join(upd_fields_a)} WHERE id = ?",
                            tuple(upd_vals_a),
                        )
                        merged_admins += 1
                    continue

                if not in_pw_hash:
                    continue
                has_any_super = (
                    int(conn.execute("SELECT COUNT(*) FROM admin WHERE is_superadmin = 1").fetchone()[0] or 0) > 0
                    if "is_superadmin" in admin_cols
                    else True
                )
                ins_cols_a = ["username", "password"]
                ins_vals_a: List[Any] = [uname, in_pw_hash]
                if "full_name" in admin_cols:
                    ins_cols_a.append("full_name")
                    ins_vals_a.append(in_full_name or uname)
                if "is_superadmin" in admin_cols:
                    ins_cols_a.append("is_superadmin")
                    ins_vals_a.append(1 if (in_is_super and not has_any_super) else 0)
                if "updated_at" in admin_cols:
                    ins_cols_a.append("updated_at")
                    ins_vals_a.append(datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"))
                cur_a = conn.execute(
                    f"INSERT INTO admin ({', '.join(ins_cols_a)}) VALUES ({', '.join(['?'] * len(ins_cols_a))})",
                    tuple(ins_vals_a),
                )
                if online_aid:
                    admin_map[online_aid] = int(cur_a.lastrowid)
                merged_admins += 1

        # 1. Merge online-created or updated teachers by username
        for tc in teachers_in:
            if not isinstance(tc, dict):
                continue
            uname = str(tc.get("username") or "").strip()
            if not uname:
                continue
            online_id = int(tc.get("local_id") or 0)
            classes_list = tc.get("classes_json") if isinstance(tc.get("classes_json"), list) else []
            classes_str = json.dumps(classes_list) if classes_list else ""
            specs_list = tc.get("specialisations_json") if isinstance(tc.get("specialisations_json"), list) else []
            specs_str = json.dumps(specs_list) if specs_list else ""
            row = conn.execute("SELECT id FROM teachers WHERE LOWER(username) = LOWER(?)", (uname,)).fetchone()
            if row:
                local_tid = int(row["id"])
                if online_id:
                    teacher_map[online_id] = local_tid
                upd_fields = []
                upd_vals: List[Any] = []
                if "full_name" in teacher_cols and tc.get("full_name"):
                    upd_fields.append("full_name = ?")
                    upd_vals.append(str(tc.get("full_name")))
                if "class" in teacher_cols and tc.get("primary_class"):
                    upd_fields.append("class = ?")
                    upd_vals.append(str(tc.get("primary_class")))
                if "teaching_classes" in teacher_cols and classes_list:
                    upd_fields.append("teaching_classes = ?")
                    upd_vals.append(",".join(str(c).strip() for c in classes_list if str(c).strip()))
                elif "classes" in teacher_cols and classes_str:
                    upd_fields.append("classes = ?")
                    upd_vals.append(classes_str)
                if "specialisations" in teacher_cols and specs_str:
                    upd_fields.append("specialisations = ?")
                    upd_vals.append(specs_str)
                if "class_teacher_of" in teacher_cols and tc.get("class_teacher_of") is not None:
                    upd_fields.append("class_teacher_of = ?")
                    upd_vals.append(str(tc.get("class_teacher_of") or ""))
                if upd_fields:
                    upd_vals.append(local_tid)
                    conn.execute(f"UPDATE teachers SET {', '.join(upd_fields)} WHERE id = ?", tuple(upd_vals))
                if classes_list and _table_cols("teacher_class_assignments"):
                    for cname in classes_list:
                        cstr = str(cname or "").strip()
                        if not cstr:
                            continue
                        spec_targets = [str(sp).strip() for sp in specs_list if str(sp).strip()] or ["General"]
                        for sp_name in spec_targets:
                            try:
                                conn.execute(
                                    "INSERT OR IGNORE INTO teacher_class_assignments (teacher_id, class_name, specialisation) VALUES (?, ?, ?)",
                                    (local_tid, cstr, sp_name),
                                )
                            except sqlite3.Error:
                                pass
                continue

            ins_cols = ["username", "password", "class"]
            ins_vals: List[Any] = [
                uname,
                str(tc.get("password_hash") or ""),
                str(tc.get("primary_class") or ""),
            ]
            teaching_csv = ",".join(str(c).strip() for c in classes_list if str(c).strip())
            for col_name, val in [
                ("teaching_classes", teaching_csv),
                ("classes", classes_str),
                ("specialisations", specs_str),
                ("class_teacher_of", str(tc.get("class_teacher_of") or "")),
                ("full_name", str(tc.get("full_name") or uname)),
            ]:
                if col_name in teacher_cols:
                    ins_cols.append(col_name)
                    ins_vals.append(val)
            placeholders = ", ".join(["?"] * len(ins_cols))
            cur = conn.execute(
                f"INSERT INTO teachers ({', '.join(ins_cols)}) VALUES ({placeholders})",
                tuple(ins_vals),
            )
            new_tid = int(cur.lastrowid)
            if online_id:
                teacher_map[online_id] = new_tid
            if classes_list and _table_cols("teacher_class_assignments"):
                for cname in classes_list:
                    cstr = str(cname or "").strip()
                    if not cstr:
                        continue
                    spec_targets = [str(sp).strip() for sp in specs_list if str(sp).strip()] or ["General"]
                    for sp_name in spec_targets:
                        try:
                            conn.execute(
                                "INSERT OR IGNORE INTO teacher_class_assignments (teacher_id, class_name, specialisation) VALUES (?, ?, ?)",
                                (new_tid, cstr, sp_name),
                            )
                        except sqlite3.Error:
                            pass
            merged_teachers += 1

        # 2. Merge online-created or updated students by username (bridging pending -> pending_registrations)
        pending_cols = _table_cols("pending_registrations")
        for st in students_in:
            if not isinstance(st, dict):
                continue
            uname = str(st.get("username") or "").strip()
            if not uname:
                continue
            online_id = int(st.get("local_id") or 0)
            st_status = str(st.get("status") or "approved").strip().lower() or "approved"
            reg_role = str(st.get("registered_by_role") or "self").strip().lower() or "self"
            raw_reg_tid = st.get("registered_by_teacher_id")
            reg_tid = (
                teacher_map.get(int(raw_reg_tid), int(raw_reg_tid))
                if raw_reg_tid is not None and str(raw_reg_tid).strip() != ""
                else None
            )
            reg_name = str(st.get("registered_by_name") or "").strip()

            row = conn.execute("SELECT id FROM students WHERE LOWER(username) = LOWER(?)", (uname,)).fetchone()
            if st_status == "pending" and not row and pending_cols:
                pend_row = conn.execute(
                    "SELECT id FROM pending_registrations WHERE LOWER(username) = LOWER(?)",
                    (uname,),
                ).fetchone()
                if pend_row:
                    p_upd_pairs = [
                        ("full_name", str(st.get("full_name") or uname)),
                        ("email", str(st.get("email") or "")),
                        ("class", str(st.get("student_class") or "")),
                        ("specialisation", str(st.get("specialisation") or "General")),
                        ("status", "pending"),
                        ("registered_by_role", reg_role),
                        ("registered_by_teacher_id", reg_tid),
                        ("registered_by_name", reg_name),
                    ]
                    pu_cols = [f"{c} = ?" for c, _ in p_upd_pairs if c in pending_cols]
                    pu_vals = [v for c, v in p_upd_pairs if c in pending_cols]
                    if pu_cols:
                        pu_vals.append(int(pend_row["id"]))
                        conn.execute(f"UPDATE pending_registrations SET {', '.join(pu_cols)} WHERE id = ?", tuple(pu_vals))
                else:
                    p_ins_pairs = [
                        ("full_name", str(st.get("full_name") or uname)),
                        ("username", uname),
                        ("email", str(st.get("email") or "")),
                        ("password", str(st.get("password_hash") or "")),
                        ("class", str(st.get("student_class") or "")),
                        ("specialisation", str(st.get("specialisation") or "General")),
                        ("status", "pending"),
                        ("registered_by_role", reg_role),
                        ("registered_by_teacher_id", reg_tid),
                        ("registered_by_name", reg_name),
                    ]
                    pi_cols = [c for c, _ in p_ins_pairs if c in pending_cols]
                    pi_vals = [v for c, v in p_ins_pairs if c in pending_cols]
                    conn.execute(
                        f"INSERT INTO pending_registrations ({', '.join(pi_cols)}) VALUES ({', '.join(['?'] * len(pi_cols))})",
                        tuple(pi_vals),
                    )
                    merged_students += 1
                continue

            if row:
                local_sid = int(row["id"])
                if online_id:
                    student_map[online_id] = local_sid
                upd_fields = []
                upd_vals = []
                for col_name, val in [
                    ("class", str(st.get("student_class") or "")),
                    ("status", st_status),
                    ("email", str(st.get("email") or "")),
                    ("full_name", str(st.get("full_name") or "")),
                    ("specialisation", str(st.get("specialisation") or "")),
                    ("registered_by_role", reg_role if st.get("registered_by_role") else ""),
                    ("registered_by_name", reg_name),
                ]:
                    if col_name in student_cols and val:
                        upd_fields.append(f"{col_name} = ?")
                        upd_vals.append(val)
                if "registered_by_teacher_id" in student_cols and reg_tid is not None:
                    upd_fields.append("registered_by_teacher_id = ?")
                    upd_vals.append(reg_tid)
                if upd_fields:
                    upd_vals.append(local_sid)
                    conn.execute(f"UPDATE students SET {', '.join(upd_fields)} WHERE id = ?", tuple(upd_vals))
                if st_status == "approved" and pending_cols:
                    conn.execute("DELETE FROM pending_registrations WHERE LOWER(username) = LOWER(?)", (uname,))
                continue

            ins_cols = ["username", "password", "class"]
            ins_vals = [
                uname,
                str(st.get("password_hash") or ""),
                str(st.get("student_class") or ""),
            ]
            for col_name, val in [
                ("status", st_status),
                ("email", str(st.get("email") or "")),
                ("full_name", str(st.get("full_name") or uname)),
                ("specialisation", str(st.get("specialisation") or "General")),
                ("registered_by_role", reg_role),
                ("registered_by_teacher_id", reg_tid),
                ("registered_by_name", reg_name),
            ]:
                if col_name in student_cols:
                    ins_cols.append(col_name)
                    ins_vals.append(val)
            placeholders = ", ".join(["?"] * len(ins_cols))
            cur = conn.execute(
                f"INSERT INTO students ({', '.join(ins_cols)}) VALUES ({placeholders})",
                tuple(ins_vals),
            )
            if online_id:
                student_map[online_id] = int(cur.lastrowid)
            if st_status == "approved" and pending_cols:
                conn.execute("DELETE FROM pending_registrations WHERE LOWER(username) = LOWER(?)", (uname,))
            merged_students += 1

        # Shared UTC timestamp helpers for v2.21 LWW merges
        def _parse_ts_epoch(raw_ts: Any) -> float:
            if not raw_ts:
                return 0.0
            s = str(raw_ts).strip()
            if not s:
                return 0.0
            try:
                if s.endswith("Z"):
                    s = s[:-1] + "+00:00"
                dt = datetime.fromisoformat(s)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                return dt.timestamp()
            except Exception:
                return 0.0

        def _norm_ts_str(raw_ts: Any) -> Optional[str]:
            if raw_ts is None:
                return None
            s = str(raw_ts).strip()
            return s or None

        # 2c. Merge online subjects BEFORE exams so subject_id & renamed subject_tag resolve accurately
        merged_subjects = 0
        subject_map: Dict[int, int] = {}
        subject_name_by_local_id: Dict[int, str] = {}
        subjects_in = delta.get("subjects") or []
        subject_cols = _table_cols("subjects")
        if subject_cols and isinstance(subjects_in, list):
            for sj in subjects_in:
                if not isinstance(sj, dict):
                    continue
                online_sid = int(sj.get("local_id") or 0)
                suid = str(sj.get("sync_uid") or "").strip()
                sname = " ".join(str(sj.get("name") or "").split())
                if not suid and not sname:
                    continue
                if not suid:
                    suid = "subj_" + hashlib.sha256(sname.lower().encode("utf-8")).hexdigest()[:12]
                in_upd = _norm_ts_str(sj.get("updated_at")) or datetime.now(timezone.utc).isoformat()
                in_del = _norm_ts_str(sj.get("deleted_at"))
                in_code = str(sj.get("code") or "").strip().upper()[:16]
                in_dept = str(sj.get("department") or "General").strip()[:40] or "General"
                in_active = 0 if in_del else (1 if sj.get("active", True) else 0)
                in_ord = int(sj.get("display_order") or 0)

                existing_s = conn.execute(
                    "SELECT id, name, updated_at FROM subjects WHERE sync_uid = ?",
                    (suid,),
                ).fetchone()
                if not existing_s and sname:
                    existing_s = conn.execute(
                        "SELECT id, name, updated_at FROM subjects WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1",
                        (sname,),
                    ).fetchone()
                if existing_s:
                    sid = int(existing_s["id"])
                    old_name = str(existing_s["name"] or "")
                    if online_sid > 0:
                        subject_map[online_sid] = sid
                    if _parse_ts_epoch(in_upd) < _parse_ts_epoch(existing_s["updated_at"]):
                        subject_name_by_local_id[sid] = old_name
                        continue
                    final_name = sname or old_name
                    conn.execute(
                        """
                        UPDATE subjects
                        SET sync_uid = ?, name = ?, code = ?, department = ?, active = ?,
                            display_order = ?, deleted_at = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (suid, final_name, in_code, in_dept, in_active, in_ord, in_del, in_upd, sid),
                    )
                    subject_name_by_local_id[sid] = final_name
                    if sname and old_name and old_name.lower() != sname.lower() and not in_del:
                        if "subject_id" in exam_cols:
                            conn.execute(
                                "UPDATE exams SET subject_tag = ?, subject_id = ? WHERE subject_id = ? OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(TRIM(?))",
                                (sname, sid, sid, old_name),
                            )
                        else:
                            conn.execute(
                                "UPDATE exams SET subject_tag = ? WHERE LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(TRIM(?))",
                                (sname, old_name),
                            )
                    merged_subjects += 1
                elif sname:
                    cur_s = conn.execute(
                        """
                        INSERT INTO subjects (sync_uid, name, code, department, active, display_order, deleted_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (suid, sname, in_code, in_dept, in_active, in_ord, in_del, in_upd),
                    )
                    sid = int(cur_s.lastrowid)
                    if online_sid > 0:
                        subject_map[online_sid] = sid
                    subject_name_by_local_id[sid] = sname
                    merged_subjects += 1

        # 3. Merge online-authored or modified exams
        for ex in exams_in:
            if not isinstance(ex, dict):
                continue
            online_id = int(ex.get("local_id") or 0)
            ex_name = str(ex.get("name") or "").strip()
            ex_class = str(ex.get("exam_class") or "").strip()
            if not ex_name:
                continue

            local_ex_id = None
            if 0 < online_id < 100000:
                existing = conn.execute("SELECT id FROM exams WHERE id = ?", (online_id,)).fetchone()
                if existing:
                    local_ex_id = int(existing["id"])
            if local_ex_id is None:
                existing_by_name = conn.execute(
                    "SELECT id FROM exams WHERE LOWER(name) = LOWER(?) AND LOWER(COALESCE(class, '')) = LOWER(?)",
                    (ex_name, ex_class),
                ).fetchone()
                if existing_by_name:
                    local_ex_id = int(existing_by_name["id"])

            raw_tid = ex.get("teacher_local_id")
            mapped_tid = teacher_map.get(int(raw_tid), int(raw_tid)) if raw_tid is not None else None
            if mapped_tid is not None:
                has_t = conn.execute("SELECT id FROM teachers WHERE id = ?", (mapped_tid,)).fetchone()
                if not has_t:
                    mapped_tid = None

            spec_val = str(ex.get("specialisation") or ex.get("specialisation_tag") or "General")
            subj_val = str(ex.get("subject_tag") or "General").strip() or "General"
            mapped_subj_id: Optional[int] = None
            raw_subj_lid = ex.get("subject_local_id")
            if raw_subj_lid is not None and int(raw_subj_lid) in subject_map:
                mapped_subj_id = subject_map[int(raw_subj_lid)]
            elif subject_cols:
                if raw_subj_lid is not None and 0 < int(raw_subj_lid) < 500000:
                    s_row = conn.execute("SELECT id, name FROM subjects WHERE id = ?", (int(raw_subj_lid),)).fetchone()
                    if s_row:
                        mapped_subj_id = int(s_row["id"])
                        subject_name_by_local_id.setdefault(mapped_subj_id, str(s_row["name"] or subj_val))
                if mapped_subj_id is None and subj_val:
                    s_row = conn.execute(
                        "SELECT id, name FROM subjects WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1",
                        (subj_val,),
                    ).fetchone()
                    if s_row:
                        mapped_subj_id = int(s_row["id"])
                        subject_name_by_local_id.setdefault(mapped_subj_id, str(s_row["name"] or subj_val))
            if mapped_subj_id is not None and mapped_subj_id in subject_name_by_local_id:
                subj_val = subject_name_by_local_id[mapped_subj_id]

            diff_mode = str(ex.get("difficulty_balance_mode") or "balanced_auto").strip().lower()
            if diff_mode not in ("balanced_auto", "custom_mix", "off"):
                diff_mode = "balanced_auto"
            diff_e = max(0, min(100, int(ex.get("difficulty_mix_easy") if ex.get("difficulty_mix_easy") is not None else 30)))
            diff_m = max(0, min(100, int(ex.get("difficulty_mix_medium") if ex.get("difficulty_mix_medium") is not None else 50)))
            diff_h = max(0, min(100, int(ex.get("difficulty_mix_hard") if ex.get("difficulty_mix_hard") is not None else 20)))

            if local_ex_id is not None:
                upd_pairs: List[Tuple[str, Any]] = [
                    ("name", ex_name),
                    ("class", ex_class),
                    ("duration", int(ex.get("duration") or 30)),
                    ("active", 1 if ex.get("active") else 0),
                    ("calculator_type", str(ex.get("calculator_type") or "none")),
                    ("max_warnings", int(ex.get("max_warnings") or 5)),
                    ("deactivated", 1 if ex.get("deactivated") else 0),
                    ("subject_tag", subj_val),
                    ("specialisation_tag", spec_val),
                    ("specialisation", spec_val),
                    ("result_release_policy", str(ex.get("result_release_policy") or "immediate")),
                    ("results_released", 1 if ex.get("results_released", True) else 0),
                    ("anti_cheating_profile", str(ex.get("anti_cheating_profile") or "medium")),
                    ("difficulty_balance_mode", diff_mode),
                    ("difficulty_mix_easy", diff_e),
                    ("difficulty_mix_medium", diff_m),
                    ("difficulty_mix_hard", diff_h),
                    ("exam_body", str(ex.get("exam_body") or "").strip().lower()),
                    (
                        "std_config_json",
                        json.dumps(ex.get("std_config_json"))
                        if isinstance(ex.get("std_config_json"), dict)
                        else (str(ex.get("std_config_json")) if ex.get("std_config_json") else "{}"),
                    ),
                ]
                if mapped_tid is not None:
                    upd_pairs.append(("teacher_id", mapped_tid))
                if mapped_subj_id is not None:
                    upd_pairs.append(("subject_id", mapped_subj_id))
                upd_fields = []
                upd_vals = []
                for col_name, val in upd_pairs:
                    if col_name in exam_cols:
                        upd_fields.append(f"{col_name} = ?")
                        upd_vals.append(val)
                if upd_fields:
                    upd_vals.append(local_ex_id)
                    conn.execute(f"UPDATE exams SET {', '.join(upd_fields)} WHERE id = ?", tuple(upd_vals))
                updated_exams += 1
            else:
                ins_pairs: List[Tuple[str, Any]] = [
                    ("name", ex_name),
                    ("class", ex_class),
                    ("duration", int(ex.get("duration") or 30)),
                    ("active", 1 if ex.get("active") else 0),
                    ("teacher_id", mapped_tid),
                    ("specialisation_tag", spec_val),
                    ("specialisation", spec_val),
                    ("subject_tag", subj_val),
                    ("max_warnings", int(ex.get("max_warnings") or 5)),
                    ("calculator_type", str(ex.get("calculator_type") or "none")),
                    ("deactivated", 1 if ex.get("deactivated") else 0),
                    ("result_release_policy", str(ex.get("result_release_policy") or "immediate")),
                    ("results_released", 1 if ex.get("results_released", True) else 0),
                    ("anti_cheating_profile", str(ex.get("anti_cheating_profile") or "medium")),
                    ("difficulty_balance_mode", diff_mode),
                    ("difficulty_mix_easy", diff_e),
                    ("difficulty_mix_medium", diff_m),
                    ("difficulty_mix_hard", diff_h),
                    ("exam_body", str(ex.get("exam_body") or "").strip().lower()),
                    (
                        "std_config_json",
                        json.dumps(ex.get("std_config_json"))
                        if isinstance(ex.get("std_config_json"), dict)
                        else (str(ex.get("std_config_json")) if ex.get("std_config_json") else "{}"),
                    ),
                ]
                if mapped_subj_id is not None:
                    ins_pairs.append(("subject_id", mapped_subj_id))
                ins_cols = []
                ins_vals = []
                for col_name, val in ins_pairs:
                    if col_name in exam_cols:
                        ins_cols.append(col_name)
                        ins_vals.append(val)
                placeholders = ", ".join(["?"] * len(ins_cols))
                cur = conn.execute(
                    f"INSERT INTO exams ({', '.join(ins_cols)}) VALUES ({placeholders})",
                    tuple(ins_vals),
                )
                local_ex_id = int(cur.lastrowid)
                merged_exams += 1

            if online_id:
                exam_map[online_id] = local_ex_id

        # 3b. Merge exam sections (exam_sections)
        if section_cols:
            for sec in sections_in:
                if not isinstance(sec, dict):
                    continue
                online_sec_id = int(sec.get("local_id") or 0)
                online_ex_id = int(sec.get("exam_local_id") or 0)
                local_ex_id = exam_map.get(online_ex_id, online_ex_id)
                if not conn.execute("SELECT id FROM exams WHERE id = ?", (local_ex_id,)).fetchone():
                    continue
                sec_name = str(sec.get("section_name") or "Section A").strip() or "Section A"
                local_sec_id = None
                if 0 < online_sec_id < 100000:
                    existing_sec = conn.execute(
                        "SELECT id FROM exam_sections WHERE id = ? AND exam_id = ?",
                        (online_sec_id, local_ex_id),
                    ).fetchone()
                    if existing_sec:
                        local_sec_id = int(existing_sec["id"])
                if local_sec_id is None:
                    existing_sec = conn.execute(
                        "SELECT id FROM exam_sections WHERE exam_id = ? AND LOWER(section_name) = LOWER(?)",
                        (local_ex_id, sec_name),
                    ).fetchone()
                    if existing_sec:
                        local_sec_id = int(existing_sec["id"])

                if local_sec_id is not None:
                    conn.execute(
                        """
                        UPDATE exam_sections
                        SET section_name = ?, questions_to_show = ?, randomize = ?, section_order = ?, active = ?
                        WHERE id = ?
                        """,
                        (
                            sec_name,
                            int(sec.get("questions_to_show") or 0),
                            1 if sec.get("randomize") else 0,
                            int(sec.get("section_order") or 1),
                            1 if sec.get("active", True) else 0,
                            local_sec_id,
                        ),
                    )
                else:
                    cur = conn.execute(
                        """
                        INSERT INTO exam_sections (exam_id, section_name, questions_to_show, randomize, section_order, active)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (
                            local_ex_id,
                            sec_name,
                            int(sec.get("questions_to_show") or 0),
                            1 if sec.get("randomize") else 0,
                            int(sec.get("section_order") or 1),
                            1 if sec.get("active", True) else 0,
                        ),
                    )
                    local_sec_id = int(cur.lastrowid)
                    merged_sections += 1

                if online_sec_id:
                    section_map[online_sec_id] = local_sec_id

        def _save_online_image_data(raw_data, prefix):
            if not raw_data or not isinstance(raw_data, str) or not raw_data.startswith("data:image/"):
                return None
            try:
                import base64 as _b64
                import hashlib as _hl
                from cognitara.config import get_upload_path
                header, b64_part = raw_data.split(",", 1)
                ext = "jpg"
                if "image/png" in header:
                    ext = "png"
                elif "image/webp" in header:
                    ext = "webp"
                elif "image/gif" in header:
                    ext = "gif"
                img_bytes = _b64.b64decode(b64_part)
                if not img_bytes or len(img_bytes) > 1024 * 1024:
                    return None
                digest = _hl.sha256(img_bytes).hexdigest()[:14]
                fname = f"online_{prefix}_{digest}.{ext}"
                out_path = get_upload_path(fname)
                os.makedirs(os.path.dirname(out_path), exist_ok=True)
                if not os.path.exists(out_path):
                    with open(out_path, "wb") as fp:
                        fp.write(img_bytes)
                return fname
            except Exception:
                return None

        # 3c. Merge reading passages / comprehension groups (exam_question_groups)
        if group_cols:
            for grp in groups_in:
                if not isinstance(grp, dict):
                    continue
                online_gid = int(grp.get("local_id") or 0)
                online_ex_id = int(grp.get("exam_local_id") or 0)
                local_ex_id = exam_map.get(online_ex_id, online_ex_id)
                if not conn.execute("SELECT id FROM exams WHERE id = ?", (local_ex_id,)).fetchone():
                    continue
                raw_sec = grp.get("section_local_id")
                local_sec_id = section_map.get(int(raw_sec)) if raw_sec is not None else None
                if local_sec_id is None and raw_sec is not None:
                    r_sec = conn.execute(
                        "SELECT id FROM exam_sections WHERE id = ? AND exam_id = ?",
                        (int(raw_sec), local_ex_id),
                    ).fetchone()
                    if r_sec:
                        local_sec_id = int(r_sec["id"])
                if local_sec_id is None:
                    r_first = conn.execute(
                        "SELECT id FROM exam_sections WHERE exam_id = ? ORDER BY section_order ASC, id ASC LIMIT 1",
                        (local_ex_id,),
                    ).fetchone()
                    if r_first:
                        local_sec_id = int(r_first["id"])
                    elif section_cols:
                        cur_s = conn.execute(
                            "INSERT INTO exam_sections (exam_id, section_name, questions_to_show, randomize, section_order, active) VALUES (?, 'Section A', 0, 0, 1, 1)",
                            (local_ex_id,),
                        )
                        local_sec_id = int(cur_s.lastrowid)
                        merged_sections += 1
                    else:
                        local_sec_id = 0

                g_name = str(grp.get("group_name") or "Reading Passage").strip() or "Reading Passage"
                g_type = str(grp.get("group_type") or "passage")
                g_content = str(grp.get("group_content") or "")
                g_instr = str(grp.get("instruction_text") or "")
                g_ord = int(grp.get("display_order") or 0)
                g_img_file = _save_online_image_data(grp.get("group_image_data"), f"grp_{local_ex_id}")

                local_gid = None
                if 0 < online_gid < 100000:
                    existing_g = conn.execute(
                        "SELECT id FROM exam_question_groups WHERE id = ? AND exam_id = ?",
                        (online_gid, local_ex_id),
                    ).fetchone()
                    if existing_g:
                        local_gid = int(existing_g["id"])
                if local_gid is None:
                    existing_g = conn.execute(
                        "SELECT id FROM exam_question_groups WHERE exam_id = ? AND LOWER(group_name) = LOWER(?)",
                        (local_ex_id, g_name),
                    ).fetchone()
                    if existing_g:
                        local_gid = int(existing_g["id"])

                if local_gid is not None:
                    if g_img_file and "group_image" in group_cols:
                        conn.execute(
                            """
                            UPDATE exam_question_groups
                            SET section_id = ?, group_name = ?, group_type = ?, group_content = ?, instruction_text = ?, group_image = ?, display_order = ?
                            WHERE id = ?
                            """,
                            (local_sec_id, g_name, g_type, g_content, g_instr, g_img_file, g_ord, local_gid),
                        )
                    else:
                        conn.execute(
                            """
                            UPDATE exam_question_groups
                            SET section_id = ?, group_name = ?, group_type = ?, group_content = ?, instruction_text = ?, display_order = ?
                            WHERE id = ?
                            """,
                            (local_sec_id, g_name, g_type, g_content, g_instr, g_ord, local_gid),
                        )
                else:
                    if g_img_file and "group_image" in group_cols:
                        cur = conn.execute(
                            """
                            INSERT INTO exam_question_groups (exam_id, section_id, group_name, group_type, group_content, instruction_text, group_image, display_order)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (local_ex_id, local_sec_id, g_name, g_type, g_content, g_instr, g_img_file, g_ord),
                        )
                    else:
                        cur = conn.execute(
                            """
                            INSERT INTO exam_question_groups (exam_id, section_id, group_name, group_type, group_content, instruction_text, display_order)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                            """,
                            (local_ex_id, local_sec_id, g_name, g_type, g_content, g_instr, g_ord),
                        )
                    local_gid = int(cur.lastrowid)
                    merged_groups += 1

                if online_gid:
                    group_map[online_gid] = local_gid

        # 4. Merge online-authored or modified questions (into new OR existing offline exams)
        for q in questions_in:
            if not isinstance(q, dict):
                continue
            online_qid = int(q.get("local_id") or 0)
            online_ex_id = int(q.get("exam_local_id") or 0)
            local_ex_id = exam_map.get(online_ex_id, online_ex_id)
            has_ex = conn.execute("SELECT id FROM exams WHERE id = ?", (local_ex_id,)).fetchone()
            if not has_ex:
                continue

            q_text = str(q.get("question") or "").strip()
            if not q_text:
                continue

            raw_sec_id = q.get("section_local_id")
            local_sec_id = section_map.get(int(raw_sec_id)) if raw_sec_id is not None else None
            if local_sec_id is None and raw_sec_id is not None and section_cols:
                r_s = conn.execute(
                    "SELECT id FROM exam_sections WHERE id = ? AND exam_id = ?",
                    (int(raw_sec_id), local_ex_id),
                ).fetchone()
                if r_s:
                    local_sec_id = int(r_s["id"])

            raw_grp_id = q.get("group_local_id")
            local_grp_id = group_map.get(int(raw_grp_id)) if raw_grp_id is not None else None
            if local_grp_id is None and raw_grp_id is not None and group_cols:
                r_g = conn.execute(
                    "SELECT id FROM exam_question_groups WHERE id = ? AND exam_id = ?",
                    (int(raw_grp_id), local_ex_id),
                ).fetchone()
                if r_g:
                    local_grp_id = int(r_g["id"])

            q_img_file = _save_online_image_data(q.get("image_data"), f"q_{local_ex_id}")

            existing_q = None
            if 0 < online_qid < 100000:
                existing_q = conn.execute(
                    "SELECT id FROM questions WHERE id = ? AND exam_id = ?",
                    (online_qid, local_ex_id),
                ).fetchone()
            if not existing_q:
                existing_q = conn.execute(
                    "SELECT id FROM questions WHERE exam_id = ? AND question = ?",
                    (local_ex_id, q_text),
                ).fetchone()

            q_diff = str(q.get("difficulty") or "medium").strip().lower()
            if q_diff not in ("easy", "medium", "hard"):
                q_diff = "medium"

            if existing_q:
                local_qid = int(existing_q["id"])
                q_upd_pairs = [
                    ("question", q_text),
                    ("option1", str(q.get("option1") or "")),
                    ("option2", str(q.get("option2") or "")),
                    ("option3", str(q.get("option3") or "")),
                    ("option4", str(q.get("option4") or "")),
                    ("answer", str(q.get("answer") or "")),
                    ("explanation", str(q.get("explanation") or "")),
                    ("display_order", int(q.get("display_order") or 0)),
                    ("mandatory", 1 if q.get("mandatory") else 0),
                    ("difficulty", q_diff),
                ]
                if q_img_file:
                    q_upd_pairs.append(("image", q_img_file))
                if local_sec_id is not None:
                    q_upd_pairs.append(("section_id", local_sec_id))
                if local_grp_id is not None:
                    q_upd_pairs.append(("group_id", local_grp_id))
                u_cols = []
                u_vals = []
                for col_name, val in q_upd_pairs:
                    if col_name in question_cols:
                        u_cols.append(f"{col_name} = ?")
                        u_vals.append(val)
                u_vals.append(local_qid)
                conn.execute(f"UPDATE questions SET {', '.join(u_cols)} WHERE id = ?", tuple(u_vals))
                updated_questions += 1
            else:
                q_ins_pairs = [
                    ("exam_id", local_ex_id),
                    ("question", q_text),
                    ("option1", str(q.get("option1") or "")),
                    ("option2", str(q.get("option2") or "")),
                    ("option3", str(q.get("option3") or "")),
                    ("option4", str(q.get("option4") or "")),
                    ("answer", str(q.get("answer") or "")),
                    ("section_id", local_sec_id),
                    ("group_id", local_grp_id),
                    ("display_order", int(q.get("display_order") or 0)),
                    ("mandatory", 1 if q.get("mandatory") else 0),
                    ("explanation", str(q.get("explanation") or "")),
                    ("difficulty", q_diff),
                ]
                if q_img_file:
                    q_ins_pairs.append(("image", q_img_file))
                i_cols = []
                i_vals = []
                for col_name, val in q_ins_pairs:
                    if col_name in question_cols:
                        i_cols.append(col_name)
                        i_vals.append(val)
                placeholders = ", ".join(["?"] * len(i_cols))
                cur = conn.execute(
                    f"INSERT INTO questions ({', '.join(i_cols)}) VALUES ({placeholders})",
                    tuple(i_vals),
                )
                local_qid = int(cur.lastrowid)
                merged_questions += 1

            if online_qid:
                question_map[online_qid] = local_qid

        # 5. Merge submitted online attempts -> scores & exam_question_responses
        for att in attempts_in:
            if not isinstance(att, dict):
                continue
            att_uuid = str(att.get("id") or "").strip()
            online_sid = int(att.get("student_local_id") or 0)
            online_ex_id = int(att.get("exam_local_id") or 0)
            st_uname = str(att.get("student_username") or "").strip()
            ex_name = str(att.get("exam_name") or "").strip()

            local_sid = student_map.get(online_sid)
            if local_sid is None and st_uname:
                r = conn.execute("SELECT id FROM students WHERE LOWER(username) = LOWER(?)", (st_uname,)).fetchone()
                if r:
                    local_sid = int(r["id"])
            if local_sid is None and online_sid:
                r = conn.execute("SELECT id FROM students WHERE id = ?", (online_sid,)).fetchone()
                if r:
                    local_sid = int(r["id"])

            local_ex_id = exam_map.get(online_ex_id)
            if local_ex_id is None and online_ex_id:
                r = conn.execute("SELECT id FROM exams WHERE id = ?", (online_ex_id,)).fetchone()
                if r:
                    local_ex_id = int(r["id"])
            if local_ex_id is None and ex_name:
                r = conn.execute("SELECT id FROM exams WHERE LOWER(name) = LOWER(?)", (ex_name,)).fetchone()
                if r:
                    local_ex_id = int(r["id"])

            if local_sid is None or local_ex_id is None:
                continue

            existing_score = conn.execute(
                "SELECT id, submitted, status FROM scores WHERE student_id = ? AND exam_id = ? ORDER BY id DESC LIMIT 1",
                (local_sid, local_ex_id),
            ).fetchone()
            if existing_score and (
                str(existing_score["status"] or "") == "completed"
                or (int(existing_score["submitted"] or 0) == 1 and str(existing_score["status"] or "") != "in_progress")
            ):
                if att_uuid:
                    ack_attempt_ids.append(att_uuid)
                continue

            score_val = int(att.get("score") or 0)
            total_val = int(att.get("total") or 0)
            pct_val = float(att.get("percentage") or 0.0)
            grade_lbl = str(att.get("grade_label") or "")
            grade_rmk = str(att.get("grade_remark") or "")
            start_ts = str(att.get("started_at") or datetime.now(timezone.utc).isoformat())
            end_ts = str(att.get("completed_at") or datetime.now(timezone.utc).isoformat())
            warnings = int(att.get("warnings_count") or 0)
            released = 1 if att.get("results_released", True) else 0

            std_paper_val = (
                json.dumps(att.get("std_paper_json"))
                if isinstance(att.get("std_paper_json"), dict)
                else (str(att.get("std_paper_json")) if att.get("std_paper_json") else None)
            )
            std_result_val = (
                json.dumps(att.get("std_result_json"))
                if isinstance(att.get("std_result_json"), dict)
                else (str(att.get("std_result_json")) if att.get("std_result_json") else None)
            )

            if existing_score:
                score_row_id = int(existing_score["id"])
                s_upd_pairs = [
                    ("score", score_val),
                    ("total", total_val),
                    ("percentage", pct_val),
                    ("grade_label", grade_lbl),
                    ("grade_remark", grade_rmk),
                    ("submitted", 1),
                    ("status", "completed"),
                    ("end_time", end_ts),
                    ("warnings_count", warnings),
                    ("results_released", released),
                ]
                if std_paper_val is not None:
                    s_upd_pairs.append(("std_paper_json", std_paper_val))
                if std_result_val is not None:
                    s_upd_pairs.append(("std_result_json", std_result_val))
                su_cols = [f"{col} = ?" for col, _ in s_upd_pairs if col in score_cols]
                su_vals = [val for col, val in s_upd_pairs if col in score_cols]
                if "updated_at" in score_cols:
                    su_cols.append("updated_at = CURRENT_TIMESTAMP")
                su_vals.append(score_row_id)
                conn.execute(f"UPDATE scores SET {', '.join(su_cols)} WHERE id = ?", tuple(su_vals))
            else:
                s_ins_pairs = [
                    ("student_id", local_sid),
                    ("exam_id", local_ex_id),
                    ("score", score_val),
                    ("total", total_val),
                    ("submitted", 1),
                    ("status", "completed"),
                    ("start_time", start_ts),
                    ("end_time", end_ts),
                    ("warnings_count", warnings),
                    ("remaining_time", 0),
                    ("percentage", pct_val),
                    ("grade_label", grade_lbl),
                    ("grade_remark", grade_rmk),
                    ("results_released", released),
                    ("std_paper_json", std_paper_val),
                    ("std_result_json", std_result_val),
                ]
                si_cols = [col for col, _ in s_ins_pairs if col in score_cols]
                si_vals = [val for col, val in s_ins_pairs if col in score_cols]
                placeholders = ", ".join(["?"] * len(si_cols))
                cur = conn.execute(
                    f"INSERT INTO scores ({', '.join(si_cols)}) VALUES ({placeholders})",
                    tuple(si_vals),
                )
                score_row_id = int(cur.lastrowid)

            # Save individual question responses when provided
            ans_dict = att.get("answers_json")
            if isinstance(ans_dict, dict):
                q_ans_rows = conn.execute(
                    "SELECT id, answer FROM questions WHERE exam_id = ?",
                    (local_ex_id,),
                ).fetchall()
                q_ans_lookup = {int(r["id"]): str(r["answer"] or "").strip().lower() for r in q_ans_rows}
                for qk, user_ans in ans_dict.items():
                    try:
                        qk_clean = str(qk).strip()
                        if qk_clean.lower().startswith("q"):
                            qk_clean = qk_clean[1:]
                        oqid = int(qk_clean)
                    except (TypeError, ValueError):
                        continue
                    lqid = question_map.get(oqid, oqid)
                    if lqid not in q_ans_lookup:
                        continue
                    u_str = str(user_ans or "").strip()
                    is_corr = 1 if u_str.lower() == q_ans_lookup[lqid] else 0
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO exam_question_responses (
                            attempt_id, question_id, student_id, exam_id, user_answer, is_correct, answered_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (score_row_id, lqid, local_sid, local_ex_id, u_str, is_corr, end_ts),
                    )

            merged_scores += 1
            if att_uuid:
                ack_attempt_ids.append(att_uuid)

        from cognitara.services.copilot_memory import merge_copilot_sync_delta_into_sqlite

        copilot_sync_stats = merge_copilot_sync_delta_into_sqlite(
            conn,
            delta,
            teacher_map=teacher_map,
        )

        # 8. Merge Online Common Entrance (ce_exams, ce_sections, ce_groups, ce_questions, ce_students, ce_attempts)
        ce_exams_in = delta.get("ce_exams") or []
        ce_sections_in = delta.get("ce_sections") or []
        ce_groups_in = delta.get("ce_groups") or []
        ce_questions_in = delta.get("ce_questions") or []
        ce_students_in = delta.get("ce_students") or []
        ce_attempts_in = delta.get("ce_attempts") or []

        merged_ce_exams = 0
        merged_ce_questions = 0
        merged_ce_students = 0
        merged_ce_attempts = 0
        ack_ce_attempt_ids: List[str] = []
        ce_exam_map: Dict[int, int] = {}
        ce_sec_map: Dict[int, int] = {}
        ce_grp_map: Dict[int, int] = {}
        ce_stu_map: Dict[int, int] = {}

        ce_ex_cols = _table_cols("ce_exams")
        ce_sec_cols = _table_cols("ce_sections")
        ce_grp_cols = _table_cols("ce_question_groups")
        ce_q_cols = _table_cols("ce_questions")
        ce_st_cols = _table_cols("ce_students")
        ce_at_cols = _table_cols("ce_attempts")

        if ce_ex_cols:
            for cex in ce_exams_in:
                if not isinstance(cex, dict):
                    continue
                oid = int(cex.get("local_id") or 0)
                cname = str(cex.get("name") or "").strip()
                if not cname:
                    continue
                tcls = str(cex.get("target_class") or "JSS 1").strip()
                row = None
                if oid and oid < 100000:
                    row = conn.execute("SELECT id FROM ce_exams WHERE id = ?", (oid,)).fetchone()
                if not row:
                    row = conn.execute(
                        "SELECT id FROM ce_exams WHERE LOWER(name) = LOWER(?) AND LOWER(COALESCE(target_class, '')) = LOWER(?)",
                        (cname, tcls),
                    ).fetchone()
                ce_dmode = str(cex.get("difficulty_balance_mode") or "balanced_auto").strip().lower()
                if ce_dmode not in ("balanced_auto", "custom_mix", "off"):
                    ce_dmode = "balanced_auto"
                ce_de = max(0, min(100, int(cex.get("difficulty_mix_easy") if cex.get("difficulty_mix_easy") is not None else 30)))
                ce_dm = max(0, min(100, int(cex.get("difficulty_mix_medium") if cex.get("difficulty_mix_medium") is not None else 50)))
                ce_dh = max(0, min(100, int(cex.get("difficulty_mix_hard") if cex.get("difficulty_mix_hard") is not None else 20)))
                if row:
                    lid = int(row["id"])
                    if oid:
                        ce_exam_map[oid] = lid
                    upd_p = [
                        ("name", cname),
                        ("description", str(cex.get("description") or "")),
                        ("target_class", tcls),
                        ("duration", int(cex.get("duration") or 60)),
                        ("passing_score", int(cex.get("passing_score") or 50)),
                        ("total_questions_to_show", int(cex.get("total_questions_to_show") or 0)),
                        ("active", 1 if cex.get("active") else 0),
                        ("calculator_type", str(cex.get("calculator_type") or "none")),
                        ("max_warnings", int(cex.get("max_warnings") or 5)),
                        ("results_released", 1 if cex.get("results_released") else 0),
                        ("anti_cheating_profile", str(cex.get("anti_cheating_profile") or "strict")),
                        ("difficulty_balance_mode", ce_dmode),
                        ("difficulty_mix_easy", ce_de),
                        ("difficulty_mix_medium", ce_dm),
                        ("difficulty_mix_hard", ce_dh),
                    ]
                    ucols = [f"{c} = ?" for c, _ in upd_p if c in ce_ex_cols]
                    uvals = [v for c, v in upd_p if c in ce_ex_cols]
                    if ucols:
                        conn.execute(f"UPDATE ce_exams SET {', '.join(ucols)} WHERE id = ?", tuple(uvals + [lid]))
                else:
                    ins_p = [
                        ("name", cname),
                        ("description", str(cex.get("description") or "")),
                        ("target_class", tcls),
                        ("duration", int(cex.get("duration") or 60)),
                        ("passing_score", int(cex.get("passing_score") or 50)),
                        ("total_questions_to_show", int(cex.get("total_questions_to_show") or 0)),
                        ("active", 1 if cex.get("active") else 0),
                        ("calculator_type", str(cex.get("calculator_type") or "none")),
                        ("max_warnings", int(cex.get("max_warnings") or 5)),
                        ("results_released", 1 if cex.get("results_released") else 0),
                        ("anti_cheating_profile", str(cex.get("anti_cheating_profile") or "strict")),
                        ("difficulty_balance_mode", ce_dmode),
                        ("difficulty_mix_easy", ce_de),
                        ("difficulty_mix_medium", ce_dm),
                        ("difficulty_mix_hard", ce_dh),
                    ]
                    icols = [c for c, _ in ins_p if c in ce_ex_cols]
                    ivals = [v for c, v in ins_p if c in ce_ex_cols]
                    cur = conn.execute(f"INSERT INTO ce_exams ({', '.join(icols)}) VALUES ({', '.join('?' for _ in icols)})", tuple(ivals))
                    lid = int(cur.lastrowid)
                    if oid:
                        ce_exam_map[oid] = lid
                merged_ce_exams += 1

        if ce_sec_cols:
            for csec in ce_sections_in:
                if not isinstance(csec, dict):
                    continue
                osid = int(csec.get("local_id") or 0)
                oeid = int(csec.get("exam_local_id") or 0)
                leid = ce_exam_map.get(oeid, oeid)
                sname = str(csec.get("section_name") or "").strip()
                if not sname or not leid:
                    continue
                srow = conn.execute(
                    "SELECT id FROM ce_sections WHERE exam_id = ? AND LOWER(section_name) = LOWER(?)",
                    (leid, sname),
                ).fetchone()
                if srow:
                    lsid = int(srow["id"])
                else:
                    sp = [
                        ("exam_id", leid),
                        ("section_name", sname),
                        ("section_order", int(csec.get("section_order") or 1)),
                        ("questions_to_show", int(csec.get("questions_to_show") or 0)),
                        ("randomize", 1 if csec.get("randomize", True) else 0),
                        ("active", 1 if csec.get("active", True) else 0),
                    ]
                    scols = [c for c, _ in sp if c in ce_sec_cols]
                    svals = [v for c, v in sp if c in ce_sec_cols]
                    scur = conn.execute(f"INSERT INTO ce_sections ({', '.join(scols)}) VALUES ({', '.join('?' for _ in scols)})", tuple(svals))
                    lsid = int(scur.lastrowid)
                if osid:
                    ce_sec_map[osid] = lsid

        if ce_grp_cols:
            for cgrp in ce_groups_in:
                if not isinstance(cgrp, dict):
                    continue
                ogid = int(cgrp.get("local_id") or 0)
                oeid = int(cgrp.get("exam_local_id") or 0)
                leid = ce_exam_map.get(oeid, oeid)
                osid = int(cgrp.get("section_local_id") or 0) if cgrp.get("section_local_id") else 0
                lsid = ce_sec_map.get(osid, osid) if osid else None
                gname = str(cgrp.get("group_name") or "").strip()
                if not gname or not leid:
                    continue
                grow = conn.execute(
                    "SELECT id FROM ce_question_groups WHERE exam_id = ? AND LOWER(group_name) = LOWER(?)",
                    (leid, gname),
                ).fetchone()
                if grow:
                    lgid = int(grow["id"])
                else:
                    gp = [
                        ("exam_id", leid),
                        ("section_id", lsid),
                        ("group_name", gname),
                        ("group_type", str(cgrp.get("group_type") or "passage")),
                        ("group_content", str(cgrp.get("group_content") or "")),
                        ("display_order", int(cgrp.get("display_order") or 0)),
                    ]
                    gcols = [c for c, _ in gp if c in ce_grp_cols]
                    gvals = [v for c, v in gp if c in ce_grp_cols]
                    gcur = conn.execute(f"INSERT INTO ce_question_groups ({', '.join(gcols)}) VALUES ({', '.join('?' for _ in gcols)})", tuple(gvals))
                    lgid = int(gcur.lastrowid)
                if ogid:
                    ce_grp_map[ogid] = lgid

        if ce_q_cols:
            for cq in ce_questions_in:
                if not isinstance(cq, dict):
                    continue
                oqid = int(cq.get("local_id") or 0)
                oeid = int(cq.get("exam_local_id") or 0)
                leid = ce_exam_map.get(oeid, oeid)
                qtxt = str(cq.get("question") or "").strip()
                if not qtxt or not leid:
                    continue
                osid = int(cq.get("section_local_id") or 0) if cq.get("section_local_id") else 0
                lsid = ce_sec_map.get(osid, osid) if osid else None
                ogid = int(cq.get("group_local_id") or 0) if cq.get("group_local_id") else 0
                lgid = ce_grp_map.get(ogid, ogid) if ogid else None
                qrow = None
                if oqid and oqid < 500000:
                    qrow = conn.execute("SELECT id FROM ce_questions WHERE id = ? AND exam_id = ?", (oqid, leid)).fetchone()
                if not qrow:
                    qrow = conn.execute(
                        "SELECT id FROM ce_questions WHERE exam_id = ? AND LOWER(TRIM(question)) = LOWER(TRIM(?))",
                        (leid, qtxt),
                    ).fetchone()
                cq_diff = str(cq.get("difficulty") or "medium").strip().lower()
                if cq_diff not in ("easy", "medium", "hard"):
                    cq_diff = "medium"
                qp = [
                    ("exam_id", leid),
                    ("section_id", lsid),
                    ("group_id", lgid),
                    ("question", qtxt),
                    ("option1", str(cq.get("option1") or "")),
                    ("option2", str(cq.get("option2") or "")),
                    ("option3", str(cq.get("option3") or "")),
                    ("option4", str(cq.get("option4") or "")),
                    ("answer", str(cq.get("answer") or "")),
                    ("explanation", str(cq.get("explanation") or "")),
                    ("mandatory", 1 if cq.get("mandatory") else 0),
                    ("points", int(cq.get("points") or 1)),
                    ("display_order", int(cq.get("display_order") or 0)),
                    ("difficulty", cq_diff),
                ]
                if qrow:
                    ucols = [f"{c} = ?" for c, _ in qp if c in ce_q_cols and c != "exam_id"]
                    uvals = [v for c, v in qp if c in ce_q_cols and c != "exam_id"]
                    if ucols:
                        conn.execute(f"UPDATE ce_questions SET {', '.join(ucols)} WHERE id = ?", tuple(uvals + [int(qrow["id"])]))
                else:
                    icols = [c for c, _ in qp if c in ce_q_cols]
                    ivals = [v for c, v in qp if c in ce_q_cols]
                    conn.execute(f"INSERT INTO ce_questions ({', '.join(icols)}) VALUES ({', '.join('?' for _ in icols)})", tuple(ivals))
                merged_ce_questions += 1

        if ce_st_cols:
            for cs in ce_students_in:
                if not isinstance(cs, dict):
                    continue
                ocsid = int(cs.get("local_id") or 0)
                uname = str(cs.get("username") or "").strip()
                if not uname:
                    continue
                oeid = int(cs.get("exam_local_id") or 0) if cs.get("exam_local_id") else 0
                leid = ce_exam_map.get(oeid, oeid) if oeid else None
                srow = conn.execute("SELECT id FROM ce_students WHERE LOWER(username) = LOWER(?)", (uname,)).fetchone()
                if srow:
                    lcsid = int(srow["id"])
                else:
                    csp = [
                        ("full_name", str(cs.get("full_name") or uname)),
                        ("username", uname),
                        ("email", str(cs.get("email") or "")),
                        ("password", str(cs.get("password_hash") or "synced")),
                        ("phone", str(cs.get("phone") or "")),
                        ("address", str(cs.get("address") or "")),
                        ("photo", str(cs.get("photo") or "default.png")),
                        ("exam_id", leid),
                    ]
                    ccols = [c for c, _ in csp if c in ce_st_cols]
                    cvals = [v for c, v in csp if c in ce_st_cols]
                    ccur = conn.execute(f"INSERT INTO ce_students ({', '.join(ccols)}) VALUES ({', '.join('?' for _ in ccols)})", tuple(cvals))
                    lcsid = int(ccur.lastrowid)
                if ocsid:
                    ce_stu_map[ocsid] = lcsid
                merged_ce_students += 1

        if ce_at_cols:
            for cat in ce_attempts_in:
                if not isinstance(cat, dict):
                    continue
                cuuid = str(cat.get("id") or "").strip()
                ocsid = int(cat.get("student_local_id") or 0)
                oeid = int(cat.get("exam_local_id") or 0)
                leid = ce_exam_map.get(oeid, oeid)
                lcsid = ce_stu_map.get(ocsid, 0)
                if not lcsid and cat.get("student_username"):
                    sr = conn.execute("SELECT id FROM ce_students WHERE LOWER(username) = LOWER(?)", (str(cat["student_username"]),)).fetchone()
                    if sr:
                        lcsid = int(sr["id"])
                if not lcsid or not leid:
                    continue
                arow = conn.execute("SELECT id FROM ce_attempts WHERE student_id = ? AND exam_id = ? ORDER BY id DESC LIMIT 1", (lcsid, leid)).fetchone()
                cap = [
                    ("student_id", lcsid),
                    ("exam_id", leid),
                    ("score", int(cat.get("score") or 0)),
                    ("total", int(cat.get("total") or 0)),
                    ("percentage", float(cat.get("percentage") or 0.0)),
                    ("passed", 1 if cat.get("passed") else 0),
                    ("status", str(cat.get("status") or "pending")),
                    ("reviewed_by", str(cat.get("reviewed_by") or "")),
                    ("admin_notes", str(cat.get("admin_notes") or "")),
                    ("warnings_count", int(cat.get("warnings_count") or 0)),
                    ("completed_at", cat.get("completed_at")),
                ]
                if arow:
                    ucols = [f"{c} = ?" for c, _ in cap if c in ce_at_cols and c not in ("student_id", "exam_id")]
                    uvals = [v for c, v in cap if c in ce_at_cols and c not in ("student_id", "exam_id")]
                    if ucols:
                        conn.execute(f"UPDATE ce_attempts SET {', '.join(ucols)} WHERE id = ?", tuple(uvals + [int(arow["id"])]))
                else:
                    icols = [c for c, _ in cap if c in ce_at_cols]
                    ivals = [v for c, v in cap if c in ce_at_cols]
                    conn.execute(f"INSERT INTO ce_attempts ({', '.join(icols)}) VALUES ({', '.join('?' for _ in icols)})", tuple(ivals))
                merged_ce_attempts += 1
                if cuuid:
                    ack_ce_attempt_ids.append(cuuid)

        # 9. v2.21 Governance, Settings LWW & Online Surface Telemetry
        # Note: subjects catalog already merged in Step 2c before exams so subject_id resolves cleanly.
        merged_ce_perms = 0
        merged_collabs = 0
        merged_usage_rows = 0

        # 9b. Common Entrance teacher permissions (LWW + deleted_at tombstones + natural-key reconciliation)
        ce_perms_in = delta.get("ce_teacher_permissions") or []
        ce_perm_cols = _table_cols("ce_teacher_permissions")
        if ce_perm_cols and isinstance(ce_perms_in, list):
            for perm in ce_perms_in:
                if not isinstance(perm, dict):
                    continue
                puid = str(perm.get("sync_uid") or "").strip()
                raw_tid = perm.get("teacher_local_id") if perm.get("teacher_local_id") is not None else perm.get("teacher_id")
                if raw_tid is None:
                    continue
                local_tid = teacher_map.get(int(raw_tid), int(raw_tid))
                raw_ce_id = perm.get("ce_exam_local_id") if "ce_exam_local_id" in perm else perm.get("ce_exam_id")
                local_ce_id = ce_exam_map.get(int(raw_ce_id), int(raw_ce_id)) if raw_ce_id is not None else None
                lvl = str(perm.get("permission_level") or "questions_only").strip().lower()
                if lvl not in ("questions_only", "exam_manager", "full_access"):
                    lvl = "questions_only"
                gby = str(perm.get("granted_by") or "Admin").strip() or "Admin"
                in_upd = _norm_ts_str(perm.get("updated_at")) or datetime.now(timezone.utc).isoformat()
                in_del = _norm_ts_str(perm.get("deleted_at"))
                if not puid:
                    puid = f"ceperm:t{local_tid}:e{local_ce_id if local_ce_id is not None else 'all'}"

                matches_p = conn.execute(
                    """
                    SELECT id, updated_at
                    FROM ce_teacher_permissions
                    WHERE sync_uid = ? OR (teacher_id = ? AND COALESCE(ce_exam_id, 0) = ?)
                    ORDER BY CASE WHEN sync_uid = ? THEN 0 ELSE 1 END, id ASC
                    """,
                    (puid, local_tid, int(local_ce_id or 0), puid),
                ).fetchall()
                if matches_p:
                    existing_p = matches_p[0]
                    if _parse_ts_epoch(in_upd) < _parse_ts_epoch(existing_p["updated_at"]):
                        continue
                    for dup in matches_p[1:]:
                        conn.execute("DELETE FROM ce_teacher_permissions WHERE id = ?", (int(dup["id"]),))
                    conn.execute(
                        """
                        UPDATE ce_teacher_permissions
                        SET sync_uid = ?, teacher_id = ?, permission_level = ?, ce_exam_id = ?,
                            granted_by = ?, deleted_at = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (puid, local_tid, lvl, local_ce_id, gby, in_del, in_upd, int(existing_p["id"])),
                    )
                    merged_ce_perms += 1
                else:
                    if not conn.execute("SELECT id FROM teachers WHERE id = ?", (local_tid,)).fetchone():
                        continue
                    conn.execute(
                        """
                        INSERT INTO ce_teacher_permissions (
                            sync_uid, teacher_id, permission_level, ce_exam_id, granted_by, deleted_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (puid, local_tid, lvl, local_ce_id, gby, in_del, in_upd),
                    )
                    merged_ce_perms += 1

        # 9c. Exam collaborators (LWW + deleted_at tombstones + natural-key reconciliation)
        collabs_in = delta.get("exam_collaborators") or []
        collab_cols = _table_cols("exam_collaborators")
        if collab_cols and isinstance(collabs_in, list):
            for col in collabs_in:
                if not isinstance(col, dict):
                    continue
                cuid = str(col.get("sync_uid") or "").strip()
                raw_eid = col.get("exam_local_id") if col.get("exam_local_id") is not None else col.get("exam_id")
                raw_tid = col.get("teacher_local_id") if col.get("teacher_local_id") is not None else col.get("teacher_id")
                if raw_eid is None or raw_tid is None:
                    continue
                local_eid = exam_map.get(int(raw_eid), int(raw_eid))
                local_tid = teacher_map.get(int(raw_tid), int(raw_tid))
                arole = str(col.get("access_role") or "co_teacher").strip().lower()
                if arole not in ("co_teacher", "editor"):
                    arole = "co_teacher"
                gby = str(col.get("granted_by") or "Admin").strip() or "Admin"
                in_upd = _norm_ts_str(col.get("updated_at")) or datetime.now(timezone.utc).isoformat()
                in_del = _norm_ts_str(col.get("deleted_at"))
                if not cuid:
                    cuid = f"collab:e{local_eid}:t{local_tid}"

                matches_c = conn.execute(
                    """
                    SELECT id, updated_at
                    FROM exam_collaborators
                    WHERE sync_uid = ? OR (exam_id = ? AND teacher_id = ?)
                    ORDER BY CASE WHEN sync_uid = ? THEN 0 ELSE 1 END, id ASC
                    """,
                    (cuid, local_eid, local_tid, cuid),
                ).fetchall()
                if matches_c:
                    existing_c = matches_c[0]
                    if _parse_ts_epoch(in_upd) < _parse_ts_epoch(existing_c["updated_at"]):
                        continue
                    for dup in matches_c[1:]:
                        conn.execute("DELETE FROM exam_collaborators WHERE id = ?", (int(dup["id"]),))
                    conn.execute(
                        """
                        UPDATE exam_collaborators
                        SET sync_uid = ?, exam_id = ?, teacher_id = ?, access_role = ?,
                            granted_by = ?, deleted_at = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (cuid, local_eid, local_tid, arole, gby, in_del, in_upd, int(existing_c["id"])),
                    )
                    merged_collabs += 1
                else:
                    if not conn.execute("SELECT id FROM exams WHERE id = ?", (local_eid,)).fetchone():
                        continue
                    if not conn.execute("SELECT id FROM teachers WHERE id = ?", (local_tid,)).fetchone():
                        continue
                    conn.execute(
                        """
                        INSERT INTO exam_collaborators (
                            sync_uid, exam_id, teacher_id, access_role, granted_by, deleted_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (cuid, local_eid, local_tid, arole, gby, in_del, in_upd),
                    )
                    merged_collabs += 1

        # 9d. School settings LWW (`school_name`, `allow_student_review`, `teacher_student_registration_mode`)
        ss_in = delta.get("school_settings")
        ss_cols = _table_cols("school_settings")
        if isinstance(ss_in, dict) and ss_cols:
            in_upd = _norm_ts_str(ss_in.get("updated_at")) or datetime.now(timezone.utc).isoformat()
            cur_ss = conn.execute("SELECT updated_at FROM school_settings WHERE id = 1").fetchone()
            cur_upd = cur_ss["updated_at"] if (cur_ss and "updated_at" in cur_ss.keys()) else None
            if _parse_ts_epoch(in_upd) >= _parse_ts_epoch(cur_upd):
                ss_upd_cols: List[str] = []
                ss_upd_vals: List[Any] = []
                in_school_name = str(ss_in.get("school_name") or "").strip()[:160]
                if in_school_name and "school_name" in ss_cols:
                    ss_upd_cols.append("school_name = ?")
                    ss_upd_vals.append(in_school_name)
                if "allow_student_review" in ss_in and "allow_student_review" in ss_cols:
                    ss_upd_cols.append("allow_student_review = ?")
                    ss_upd_vals.append(1 if ss_in.get("allow_student_review") else 0)
                in_mode = str(ss_in.get("teacher_student_registration_mode") or "").strip().lower()
                if in_mode in ("disabled", "pending_approval", "direct_approve") and "teacher_student_registration_mode" in ss_cols:
                    ss_upd_cols.append("teacher_student_registration_mode = ?")
                    ss_upd_vals.append(in_mode)
                if ss_upd_cols:
                    if "updated_at" in ss_cols:
                        ss_upd_cols.append("updated_at = ?")
                        ss_upd_vals.append(in_upd)
                    conn.execute(
                        f"UPDATE school_settings SET {', '.join(ss_upd_cols)} WHERE id = 1",
                        tuple(ss_upd_vals),
                    )

        # 9e. Online surface usage telemetry rollups (`surface='online'`)
        usage_in = delta.get("usage_feature_daily") or []
        if isinstance(usage_in, list) and usage_in:
            from cognitara.services.usage_telemetry import merge_usage_daily_rows

            merged_usage_rows = merge_usage_daily_rows(conn, usage_in)

        conn.commit()
    finally:
        conn.close()

    merged_memories = int(copilot_sync_stats.get("merged_memories") or 0)
    merged_actor_prefs = int(copilot_sync_stats.get("merged_actor_prefs") or 0)
    merged_playbooks = int(copilot_sync_stats.get("merged_playbooks") or 0)
    merged_saved_prompts = int(copilot_sync_stats.get("merged_saved_prompts") or 0)

    total_changes = (
        merged_admins
        + merged_exams
        + updated_exams
        + merged_sections
        + merged_groups
        + merged_questions
        + updated_questions
        + merged_teachers
        + merged_students
        + merged_scores
        + merged_ce_exams
        + merged_ce_questions
        + merged_ce_students
        + merged_ce_attempts
        + merged_memories
        + merged_playbooks
        + merged_saved_prompts
        + merged_subjects
        + merged_ce_perms
        + merged_collabs
        + merged_usage_rows
    )
    parts: List[str] = []
    if merged_exams or updated_exams:
        parts.append(f"{merged_exams + updated_exams} exam(s)")
    if merged_questions or updated_questions:
        parts.append(f"{merged_questions + updated_questions} question(s)")
    if merged_groups:
        parts.append(f"{merged_groups} passage(s)")
    if merged_scores:
        parts.append(f"{merged_scores} result(s)")
    if merged_ce_exams or merged_ce_questions or merged_ce_students or merged_ce_attempts:
        parts.append(f"{merged_ce_exams + merged_ce_attempts} Common Entrance record(s)")
    if merged_admins or merged_teachers or merged_students:
        parts.append(f"{merged_admins + merged_teachers + merged_students} account(s)")
    if merged_subjects or merged_ce_perms or merged_collabs:
        parts.append(f"{merged_subjects + merged_ce_perms + merged_collabs} governance record(s)")
    if merged_usage_rows:
        parts.append(f"{merged_usage_rows} usage rollup(s)")
    if merged_memories or merged_playbooks or merged_saved_prompts:
        parts.append(
            f"{merged_memories + merged_playbooks + merged_saved_prompts} Copilot setting(s)"
        )

    summary_msg = (
        f"Imported {', '.join(parts)} from CogniTara Cloud into this PC."
        if parts
        else "This PC is already up to date with CogniTara Cloud."
    )

    return jsonify({
        "ok": True,
        "merged_admins": merged_admins,
        "merged_teachers": merged_teachers,
        "merged_students": merged_students,
        "merged_exams": merged_exams,
        "updated_exams": updated_exams,
        "merged_sections": merged_sections,
        "merged_groups": merged_groups,
        "merged_questions": merged_questions,
        "updated_questions": updated_questions,
        "merged_scores": merged_scores,
        "merged_ce_exams": merged_ce_exams,
        "merged_ce_questions": merged_ce_questions,
        "merged_ce_students": merged_ce_students,
        "merged_ce_attempts": merged_ce_attempts,
        "merged_memories": merged_memories,
        "merged_actor_prefs": merged_actor_prefs,
        "merged_playbooks": merged_playbooks,
        "merged_saved_prompts": merged_saved_prompts,
        "merged_subjects": merged_subjects,
        "merged_ce_permissions": merged_ce_perms,
        "merged_exam_collaborators": merged_collabs,
        "merged_usage_rows": merged_usage_rows,
        "total_changes": total_changes,
        "acknowledged_attempt_ids": ack_attempt_ids,
        "acknowledged_ce_attempt_ids": ack_ce_attempt_ids,
        "acknowledged_admin_ids": sorted(admin_map.keys()),
        "acknowledged_exam_ids": sorted(exam_map.keys()),
        "acknowledged_question_ids": sorted(question_map.keys()),
        "acknowledged_teacher_ids": sorted(teacher_map.keys()),
        "acknowledged_student_ids": sorted(student_map.keys()),
        "acknowledged_ce_exam_ids": sorted(ce_exam_map.keys()),
        "acknowledged_ce_student_ids": sorted(ce_stu_map.keys()),
        "message": summary_msg,
    }), 200


@internal_desktop_bp.route("/usage-telemetry-export", methods=["GET"])
def api_internal_usage_telemetry_export():
    """Exports the last 30 days of offline feature usage rollups for authenticated Cloud HQ push."""
    try:
        days = max(1, min(90, int(request.args.get("days", 30))))
    except (TypeError, ValueError):
        days = 30
    from cognitara.services.usage_telemetry import export_offline_usage_rows, get_source_instance_id

    conn = get_db_connection()
    try:
        rows = export_offline_usage_rows(conn, days=days)
    finally:
        conn.close()
    return jsonify({
        "ok": True,
        "source_instance_id": get_source_instance_id(),
        "rows": rows,
        "count": len(rows),
    }), 200


@internal_desktop_bp.route("/cloud-context", methods=["POST"])
def api_internal_cloud_context():
    """Updates in-memory CogniTara Cloud session token for managed AI Copilot relay (never written to disk)."""
    data = request.get_json(silent=True) or {}
    if "cloud_bearer" in data:
        bearer = str(data.get("cloud_bearer") or "").strip()
        if bearer:
            os.environ["COGNITARA_CLOUD_BEARER"] = bearer
        else:
            os.environ.pop("COGNITARA_CLOUD_BEARER", None)
    if "cloud_url" in data:
        url = str(data.get("cloud_url") or "").strip().rstrip("/")
        if url.startswith(("https://", "http://")):
            os.environ["COGNITARA_CLOUD_URL"] = url
    return jsonify({
        "ok": True,
        "has_cloud_bearer": bool((os.environ.get("COGNITARA_CLOUD_BEARER") or "").strip()),
    }), 200




