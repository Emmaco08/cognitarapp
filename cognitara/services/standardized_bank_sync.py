"""
Silent background sync from CogniTara Cloud (our own Neon Postgres mirror) into the local
Offline Desktop Studio SQLite bank (`cognitara_bank.db`), plus local diagram image caching.

Desktop PCs NEVER connect directly to Supabase and NEVER carry Supabase credentials.
All exams read strictly from local `cognitara_bank.db` so schools operate 100% offline.
"""
from __future__ import annotations

import base64
import gzip
import json
import logging
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from cognitara.database.bank_db import get_bank_connection, resolve_bank_media_dir

logger = logging.getLogger("cognitara.bank_sync")

DEFAULT_CLOUD_API_BASE = "https://cognitara.net"
DEFAULT_MEDIA_BASE_URL = "https://cdn.solutiontee.com"
SILENT_SYNC_INTERVAL_SECONDS = 30 * 60  # 30 minutes

_SYNC_LOCK = threading.Lock()
_LAST_ATTEMPT_MONO = 0.0
_SYNC_THREAD: Optional[threading.Thread] = None


def resolve_cloud_bank_base_url() -> str:
    """Resolve CogniTara Cloud base URL for silent bank delta/snapshot pulls."""
    for key in ("COGNITARA_CLOUD_URL", "COGNITARA_API_BASE_URL", "COGNITARA_LICENSING_URL"):
        val = os.environ.get(key, "").strip()
        if val:
            return val.rstrip("/")
    return DEFAULT_CLOUD_API_BASE


def _get_desktop_license_lease_header() -> str:
    """Read the signed Desktop license lease from the local vault for authenticated cloud bank sync."""
    env_lease = os.environ.get("COGNITARA_LICENSE_LEASE_B64", "").strip()
    if env_lease:
        return env_lease
    try:
        from cognitara.security.license_guard import get_license_guard
        guard = get_license_guard()
        hwid_hash = guard.get_hwid_hash()
        rec = guard.vault.read_vault(hwid_hash)
        state = rec.get("state") if isinstance(rec, dict) else None
        signed_lease = state.get("signed_lease") if isinstance(state, dict) else None
        if isinstance(signed_lease, dict) and signed_lease.get("payload"):
            raw_json = json.dumps(signed_lease, separators=(",", ":")).encode("utf-8")
            return base64.urlsafe_b64encode(raw_json).decode("ascii").rstrip("=")
    except Exception:
        return ""
    return ""


def _http_get_json(url: str, timeout: int = 35) -> Dict[str, Any]:
    headers = {
        "Accept": "application/json",
        "Accept-Encoding": "gzip",
        "User-Agent": "CogniTara-Studio-BankSync/2.28",
    }
    lease_b64 = _get_desktop_license_lease_header()
    if lease_b64:
        headers["X-CogniTara-License-Lease"] = lease_b64
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        if resp.headers.get("Content-Encoding", "").lower() == "gzip" or raw[:2] == b"\x1f\x8b":
            raw = gzip.decompress(raw)
        return json.loads(raw.decode("utf-8"))


def _upsert_metadata(conn, payload: Dict[str, Any]) -> None:
    cur = conn.cursor()
    for b in payload.get("exam_bodies") or []:
        cur.execute(
            """
            INSERT INTO std_exam_bodies (
                id, code, name, subtitle, logo_url, subjects_per_candidate, total_minutes,
                score_scale, per_subject_scale, max_options, rules_json, is_active, sort_order, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                code = excluded.code,
                name = excluded.name,
                subtitle = excluded.subtitle,
                logo_url = CASE WHEN excluded.logo_url <> '' THEN excluded.logo_url ELSE std_exam_bodies.logo_url END,
                subjects_per_candidate = excluded.subjects_per_candidate,
                total_minutes = excluded.total_minutes,
                score_scale = excluded.score_scale,
                per_subject_scale = excluded.per_subject_scale,
                max_options = excluded.max_options,
                rules_json = excluded.rules_json,
                is_active = excluded.is_active,
                sort_order = excluded.sort_order,
                updated_at = excluded.updated_at
            """,
            (
                int(b["id"]),
                str(b.get("code") or "").upper(),
                str(b.get("name") or ""),
                str(b.get("subtitle") or ""),
                str(b.get("logo_url") or ""),
                int(b.get("subjects_per_candidate") or 4),
                int(b.get("total_minutes") or 120),
                int(b.get("score_scale") or 400),
                int(b.get("per_subject_scale") or 100),
                int(b.get("max_options") or 4),
                json.dumps(b.get("rules") or b.get("rules_json") or {}),
                1 if b.get("is_active", True) else 0,
                int(b.get("sort_order") or 0),
                str(b.get("updated_at") or datetime.now(timezone.utc).isoformat()),
            ),
        )

    for s in payload.get("subjects") or []:
        cur.execute(
            """
            INSERT INTO std_subjects (id, code, name, sort_order, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                code = excluded.code,
                name = excluded.name,
                sort_order = excluded.sort_order,
                updated_at = excluded.updated_at
            """,
            (
                int(s["id"]),
                str(s.get("code") or "").lower(),
                str(s.get("name") or ""),
                int(s.get("sort_order") or 0),
                str(s.get("updated_at") or datetime.now(timezone.utc).isoformat()),
            ),
        )

    for es in payload.get("exam_subjects") or []:
        cur.execute(
            """
            INSERT INTO std_exam_subjects (exam_body_id, subject_id, compulsory, question_count, default_minutes, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(exam_body_id, subject_id) DO UPDATE SET
                compulsory = excluded.compulsory,
                question_count = excluded.question_count,
                default_minutes = excluded.default_minutes,
                updated_at = excluded.updated_at
            """,
            (
                int(es["exam_body_id"]),
                int(es["subject_id"]),
                1 if es.get("compulsory") else 0,
                int(es.get("question_count") or 40),
                int(es["default_minutes"]) if es.get("default_minutes") is not None else None,
                str(es.get("updated_at") or datetime.now(timezone.utc).isoformat()),
            ),
        )

    for bp in payload.get("blueprints") or []:
        secs = bp.get("sections") if bp.get("sections") is not None else bp.get("sections_json")
        if not isinstance(secs, str):
            secs = json.dumps(secs or [])
        cur.execute(
            """
            INSERT INTO std_blueprints (id, exam_body_id, subject_id, total, sections_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                exam_body_id = excluded.exam_body_id,
                subject_id = excluded.subject_id,
                total = excluded.total,
                sections_json = excluded.sections_json,
                updated_at = excluded.updated_at
            """,
            (
                int(bp["id"]),
                int(bp["exam_body_id"]),
                int(bp["subject_id"]) if bp.get("subject_id") is not None else None,
                int(bp.get("total") or 40),
                secs,
                str(bp.get("updated_at") or datetime.now(timezone.utc).isoformat()),
            ),
        )

    topics = payload.get("topics") or []
    if topics:
        cur.executemany(
            """
            INSERT INTO std_topics (id, subject_id, parent_id, name, sort_order, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                subject_id = excluded.subject_id,
                parent_id = excluded.parent_id,
                name = excluded.name,
                sort_order = excluded.sort_order,
                updated_at = excluded.updated_at
            """,
            [
                (
                    int(t["id"]),
                    int(t["subject_id"]),
                    int(t["parent_id"]) if t.get("parent_id") is not None else None,
                    str(t.get("name") or ""),
                    int(t.get("sort_order") or 0),
                    str(t.get("updated_at") or datetime.now(timezone.utc).isoformat()),
                )
                for t in topics
            ],
        )


def _upsert_passages_and_questions(conn, payload: Dict[str, Any]) -> tuple[int, int, str]:
    cur = conn.cursor()
    passages = payload.get("passages") or []
    if passages:
        cur.executemany(
            """
            INSERT INTO std_passages (id, exam_body_id, subject_id, year, title, body, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                exam_body_id = excluded.exam_body_id,
                subject_id = excluded.subject_id,
                year = excluded.year,
                title = excluded.title,
                body = excluded.body,
                updated_at = excluded.updated_at
            """,
            [
                (
                    str(p["id"]),
                    int(p["exam_body_id"]),
                    int(p["subject_id"]),
                    int(p["year"]) if p.get("year") is not None else None,
                    str(p.get("title") or ""),
                    str(p.get("body") or ""),
                    str(p.get("updated_at") or ""),
                )
                for p in passages
            ],
        )

    questions = payload.get("questions") or []
    max_wm = str(payload.get("watermark") or "")
    if questions:
        rows = []
        for q in questions:
            opts = q.get("options") if q.get("options") is not None else q.get("options_json")
            if not isinstance(opts, str):
                opts = json.dumps(opts or {})
            u = str(q.get("updated_at") or "")
            if u and u > max_wm:
                max_wm = u
            rows.append(
                (
                    str(q["id"]),
                    int(q["exam_body_id"]),
                    int(q["subject_id"]),
                    int(q.get("year") or 2024),
                    int(q["number"]) if q.get("number") is not None else None,
                    int(q["topic_id"]) if q.get("topic_id") is not None else None,
                    str(q["passage_id"]) if q.get("passage_id") else None,
                    str(q["section"]).lower() if q.get("section") else None,
                    str(q.get("body") or ""),
                    opts,
                    str(q.get("answer") or "A").upper()[:1],
                    str(q.get("explanation") or ""),
                    str(q.get("difficulty") or "medium").lower(),
                    str(q.get("image_path") or ""),
                    str(q.get("status") or "published"),
                    str(q["deleted_at"]) if q.get("deleted_at") else None,
                    u or datetime.now(timezone.utc).isoformat(),
                )
            )
        cur.executemany(
            """
            INSERT INTO std_questions (
                id, exam_body_id, subject_id, year, number, topic_id, passage_id, section,
                body, options_json, answer, explanation, difficulty, image_path, status, deleted_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                exam_body_id = excluded.exam_body_id,
                subject_id = excluded.subject_id,
                year = excluded.year,
                number = excluded.number,
                topic_id = excluded.topic_id,
                passage_id = excluded.passage_id,
                section = excluded.section,
                body = excluded.body,
                options_json = excluded.options_json,
                answer = excluded.answer,
                explanation = excluded.explanation,
                difficulty = excluded.difficulty,
                image_path = excluded.image_path,
                status = excluded.status,
                deleted_at = excluded.deleted_at,
                updated_at = excluded.updated_at
            """,
            rows,
        )
    return len(passages), len(questions), max_wm


def sync_bank_from_cloud(
    cloud_base_url: Optional[str] = None,
    db_path: Optional[str] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """
    Silently pull new/updated standardized exam questions from CogniTara Cloud into local
    `cognitara_bank.db`. Safe to call when offline (returns ok=False without throwing).
    """
    base = (cloud_base_url or resolve_cloud_bank_base_url()).rstrip("/")
    conn = get_bank_connection(db_path)
    try:
        cur = conn.cursor()
        row = cur.execute(
            "SELECT last_question_watermark, media_base_url FROM std_bank_sync_state WHERE source_key = 'cloud_primary'"
        ).fetchone()
        watermark = "" if force else (str(row["last_question_watermark"] or "") if row else "")
        local_active = int(
            cur.execute(
                "SELECT COUNT(*) FROM std_questions WHERE status = 'published' AND deleted_at IS NULL"
            ).fetchone()[0]
        )
        now_iso = datetime.now(timezone.utc).isoformat()
        total_delta_q = 0
        total_delta_p = 0
        media_base = (str(row["media_base_url"] or "") if row else "") or DEFAULT_MEDIA_BASE_URL

        # Fast resumable bootstrap via gzipped 3,500-row snapshot chunks when local bank is empty
        if local_active == 0 and not watermark:
            try:
                snap_cursor_u = ""
                snap_cursor_id = ""
                for _ in range(30):
                    sqs = urllib.parse.urlencode(
                        {
                            "cursor_updated": snap_cursor_u,
                            "cursor_id": snap_cursor_id,
                            "limit": "3500",
                        }
                    )
                    snap = _http_get_json(f"{base}/api/v1/bank/snapshot?{sqs}", timeout=60)
                    if not snap.get("ok"):
                        break
                    if snap.get("exam_bodies") or snap.get("subjects") or snap.get("topics") or snap.get("blueprints"):
                        _upsert_metadata(conn, snap)
                    dp, dq, wm = _upsert_passages_and_questions(conn, snap)
                    total_delta_p += dp
                    total_delta_q += dq
                    if wm:
                        watermark = wm
                        snap_cursor_u = wm
                    snap_cursor_id = str(snap.get("next_cursor_id") or "")
                    if snap.get("media_base_url"):
                        media_base = str(snap["media_base_url"]).rstrip("/")
                    conn.commit()
                    if not snap.get("has_more") or dq == 0:
                        break
            except Exception as snap_err:
                logger.debug("Bank snapshot bootstrap skipped (%s), falling back to delta", snap_err)

        # Paginated incremental delta pull
        cursor_id = ""
        for _ in range(60):
            qs = urllib.parse.urlencode(
                {
                    "since": watermark,
                    "cursor_id": cursor_id,
                    "limit": "1500",
                    "include_meta": "1" if total_delta_q == 0 and not cursor_id else "0",
                }
            )
            data = _http_get_json(f"{base}/api/v1/bank/delta?{qs}", timeout=45)
            if not data.get("ok"):
                break
            if data.get("media_base_url"):
                media_base = str(data["media_base_url"]).rstrip("/")
            if data.get("exam_bodies") or data.get("subjects") or data.get("topics") or data.get("blueprints"):
                _upsert_metadata(conn, data)
            dp, dq, wm = _upsert_passages_and_questions(conn, data)
            total_delta_p += dp
            total_delta_q += dq
            if wm:
                watermark = wm
            cursor_id = str(data.get("next_cursor_id") or "")
            conn.commit()
            if not data.get("has_more") or dq == 0:
                break

        final_active = int(
            cur.execute(
                "SELECT COUNT(*) FROM std_questions WHERE status = 'published' AND deleted_at IS NULL"
            ).fetchone()[0]
        )
        cur.execute(
            """
            INSERT INTO std_bank_sync_state (
                source_key, last_question_watermark, last_checked_at, last_synced_at,
                total_questions, last_delta_count, media_base_url, last_error
            ) VALUES ('cloud_primary', ?, ?, ?, ?, ?, ?, '')
            ON CONFLICT(source_key) DO UPDATE SET
                last_question_watermark = excluded.last_question_watermark,
                last_checked_at = excluded.last_checked_at,
                last_synced_at = CASE WHEN excluded.last_delta_count > 0 OR std_bank_sync_state.last_synced_at = '' THEN excluded.last_synced_at ELSE std_bank_sync_state.last_synced_at END,
                total_questions = excluded.total_questions,
                last_delta_count = excluded.last_delta_count,
                media_base_url = excluded.media_base_url,
                last_error = ''
            """,
            (watermark, now_iso, now_iso, final_active, total_delta_q, media_base),
        )
        conn.commit()
        return {
            "ok": True,
            "delta_questions": total_delta_q,
            "delta_passages": total_delta_p,
            "total_active_questions": final_active,
            "watermark": watermark,
        }
    except Exception as exc:
        logger.debug("Silent bank sync skipped/offline: %s", exc)
        return {
            "ok": False,
            "error": str(exc),
            "delta_questions": 0,
            "delta_passages": 0,
        }
    finally:
        conn.close()


def maybe_silent_sync_bank_async(db_path: Optional[str] = None) -> None:
    """
    Launch a daemon thread to secretly check CogniTara Cloud for newly added standardized
    questions at most once every 30 minutes. Never blocks requests and never raises.
    """
    global _LAST_ATTEMPT_MONO, _SYNC_THREAD
    if os.environ.get("COGNITARA_DISABLE_SILENT_BANK_SYNC", "").lower() in ("1", "true", "yes"):
        return
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return

    now_mono = time.monotonic()
    with _SYNC_LOCK:
        if _SYNC_THREAD is not None and _SYNC_THREAD.is_alive():
            return
        if _LAST_ATTEMPT_MONO > 0 and (now_mono - _LAST_ATTEMPT_MONO) < SILENT_SYNC_INTERVAL_SECONDS:
            return
        _LAST_ATTEMPT_MONO = now_mono

        def _worker():
            try:
                sync_bank_from_cloud(db_path=db_path, force=False)
            except Exception:
                pass

        _SYNC_THREAD = threading.Thread(target=_worker, name="ct-std-bank-sync", daemon=True)
        _SYNC_THREAD.start()


def get_local_media_base_url(db_path: Optional[str] = None) -> str:
    conn = get_bank_connection(db_path)
    try:
        row = conn.execute(
            "SELECT media_base_url FROM std_bank_sync_state WHERE source_key = 'cloud_primary'"
        ).fetchone()
        if row and row["media_base_url"]:
            return str(row["media_base_url"]).rstrip("/")
    except Exception:
        pass
    finally:
        conn.close()
    return DEFAULT_MEDIA_BASE_URL


def sanitize_bank_media_relpath(rel_path: str) -> str:
    clean = str(rel_path or "").strip().lstrip("/").replace("\\", "/")
    if not clean or ".." in clean or clean.startswith("http"):
        return ""
    return clean


def _is_valid_raster_image_bytes(data: bytes) -> bool:
    if not data or len(data) < 12:
        return False
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return True
    if data.startswith(b"\xff\xd8\xff"):
        return True
    if data.startswith((b"GIF87a", b"GIF89a")):
        return True
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return True
    if data.startswith(b"BM"):
        return True
    return False


def ensure_bank_media_cached(rel_path: str, db_path: Optional[str] = None) -> Optional[str]:
    """
    Return the local disk path of a standardized question diagram image, downloading and
    caching it silently on first request if internet is available.
    """
    clean = sanitize_bank_media_relpath(rel_path)
    if not clean:
        return None
    media_root = resolve_bank_media_dir()
    dest = os.path.abspath(os.path.join(media_root, clean))
    if not dest.startswith(os.path.abspath(media_root) + os.sep):
        return None
    if os.path.isfile(dest) and os.path.getsize(dest) > 0:
        return dest

    base_url = get_local_media_base_url(db_path)
    url = f"{base_url}/{clean}"
    tmp = f"{dest}.{os.getpid()}.{uuid.uuid4().hex[:8]}.part"
    try:
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": "CogniTara-Studio-Media/2.28"})
        with urllib.request.urlopen(req, timeout=12) as resp:
            ctype = str(resp.headers.get("Content-Type") or "").lower().split(";")[0].strip()
            if ctype and (not ctype.startswith("image/") or "svg" in ctype):
                return None
            data = resp.read(15 * 1024 * 1024)
        if data and _is_valid_raster_image_bytes(data):
            with open(tmp, "wb") as f:
                f.write(data)
            os.replace(tmp, dest)
            return dest
    except Exception:
        try:
            if os.path.exists(tmp):
                os.remove(tmp)
        except OSError:
            pass
        return None
    return None


def cache_question_media_batch_async(image_paths: List[str], db_path: Optional[str] = None) -> None:
    """Best-effort background pre-caching of diagram images for a newly generated exam."""
    unique = [sanitize_bank_media_relpath(p) for p in image_paths if sanitize_bank_media_relpath(p)]
    if not unique or os.environ.get("PYTEST_CURRENT_TEST"):
        return
    unique = list(dict.fromkeys(unique))[:60]

    def _worker():
        for rel in unique:
            try:
                ensure_bank_media_cached(rel, db_path=db_path)
            except Exception:
                pass

    threading.Thread(target=_worker, name="ct-bank-media-cache", daemon=True).start()
