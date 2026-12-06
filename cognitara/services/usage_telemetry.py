"""
Automatic Feature Usage Intelligence Engine (Offline Studio).

Passively tracks privacy-safe daily rollups in `usage_feature_daily` keyed by
`(day_bucket, feature_key, role, surface, source_instance_id, device_class)`.
Zero surveys, zero PII (salted 8-char SHA-256 actor hashes only), and safe
multi-PC aggregation without double-counting on re-sync.
"""

from __future__ import annotations

import hashlib
import json
import os
import platform
import re
import socket
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple


FEATURE_CATALOG: List[Dict[str, str]] = [
    # Admin Operations (14)
    {
        "key": "admin_dashboard",
        "label": "Admin Overview",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Central command view of school exams, active students, staff, and pending approvals.",
        "href": "/admin",
    },
    {
        "key": "student_management",
        "label": "Student Directory",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Manage approved students, classes, credentials, and bulk roster updates.",
        "href": "/admin/students",
    },
    {
        "key": "pending_approvals",
        "label": "Pending Student Approvals",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Review and approve new self-registered or teacher-submitted student accounts.",
        "href": "/admin/pending_students",
    },
    {
        "key": "teacher_management",
        "label": "Teacher Accounts",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Create and manage teacher accounts, assigned classes, and form teacher roles.",
        "href": "/admin/teachers",
    },
    {
        "key": "exam_handover_delegation",
        "label": "Exam Handover & Co-Teachers",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Transfer exams when a teacher leaves or grant co-teacher and editor collaboration access.",
        "href": "/admin/exams-management",
    },
    {
        "key": "subject_catalog",
        "label": "Course & Subject Catalog",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Standardize official school subjects and departments for clean analytics and exam tagging.",
        "href": "/admin/school-settings",
    },
    {
        "key": "school_settings",
        "label": "School Settings & Policy",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Configure school profile, classes, grading scales, security profiles, and registration policies.",
        "href": "/admin/school-settings",
    },
    {
        "key": "school_analytics",
        "label": "School Analytics",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Inspect school-wide pass rates, department trends, and exam performance breakdowns.",
        "href": "/admin/school-analytics",
    },
    {
        "key": "class_analytics",
        "label": "Class Performance Analytics",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Compare subject mastery and top performers across individual classes.",
        "href": "/admin/school-analytics",
    },
    {
        "key": "results_export",
        "label": "Results & Score Sheets",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Review, filter, print, and export official examination score sheets and transcripts.",
        "href": "/admin/results",
    },
    {
        "key": "live_proctoring_support",
        "label": "Live Proctoring & Pause Support",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Monitor live exam rooms, pause or resume students, extend time, and clear warnings.",
        "href": "/admin/exam_technical_support",
    },
    {
        "key": "audit_logs",
        "label": "System Audit Logs",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Track administrative actions, policy changes, and account modifications for accountability.",
        "href": "/admin/logs",
    },
    {
        "key": "legacy_db_import",
        "label": "Database Migration & Backup",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Import historical exam databases or create verified hot SQLite backups.",
        "href": "/admin/school-settings",
    },
    {
        "key": "usage_insights_view",
        "label": "Usage & Adoption Insights",
        "category": "Admin Operations",
        "audience_role": "admin",
        "description": "Automatic feature adoption reporting showing top tools, dormant modules, and peak exam hours.",
        "href": "/admin/usage-insights",
    },
    # Common Entrance (5)
    {
        "key": "ce_studio_overview",
        "label": "Common Entrance Studio",
        "category": "Common Entrance",
        "audience_role": "admin",
        "description": "Manage entrance admissions portal settings, active entrance exams, and candidate queues.",
        "href": "/admin/common-entrance",
    },
    {
        "key": "ce_exam_authoring",
        "label": "Common Entrance Exam Authoring",
        "category": "Common Entrance",
        "audience_role": "admin",
        "description": "Build entrance exams, sections, comprehension passages, and entrance question banks.",
        "href": "/admin/common-entrance",
    },
    {
        "key": "ce_teacher_delegation",
        "label": "Common Entrance Staff Delegation",
        "category": "Common Entrance",
        "audience_role": "admin",
        "description": "Delegate tiered Common Entrance permissions to trusted teachers globally or per exam.",
        "href": "/admin/common-entrance",
    },
    {
        "key": "ce_applicant_admissions",
        "label": "Entrance Applicant Decisions",
        "category": "Common Entrance",
        "audience_role": "admin",
        "description": "Approve, reject, and review prospective student Common Entrance attempts and scores.",
        "href": "/admin/common-entrance",
    },
    {
        "key": "ce_cutoff_simulator",
        "label": "Admission Cutoff Simulator",
        "category": "Common Entrance",
        "audience_role": "admin",
        "description": "Model passing cutoff thresholds and batch admission outcomes before releasing results.",
        "href": "/admin/common-entrance",
    },
    # Teacher Workflows (7)
    {
        "key": "teacher_exam_authoring",
        "label": "Teacher Exam & Question Builder",
        "category": "Teacher Workflows",
        "audience_role": "teacher",
        "description": "Create exams, configure sections and passages, and author questions from the Teacher Studio.",
        "href": "/teacher",
    },
    {
        "key": "question_difficulty_balancing",
        "label": "Balanced Question Difficulty Engine",
        "category": "Teacher Workflows",
        "audience_role": "teacher",
        "description": "Tag question difficulty and preview fair Easy/Medium/Hard exam distribution per student.",
        "href": "/teacher",
    },
    {
        "key": "smart_document_importer",
        "label": "Smart Document Importer",
        "category": "Teacher Workflows",
        "audience_role": "teacher",
        "description": "Upload Word, PDF, or photo exam papers to automatically extract structured questions.",
        "href": "/teacher",
    },
    {
        "key": "bulk_csv_import",
        "label": "Bulk CSV & JSON Question Import",
        "category": "Teacher Workflows",
        "audience_role": "teacher",
        "description": "Import batches of exam questions from spreadsheets or JSON templates in seconds.",
        "href": "/teacher",
    },
    {
        "key": "teacher_student_registration",
        "label": "Teacher Student Registration",
        "category": "Teacher Workflows",
        "audience_role": "teacher",
        "description": "Allow teachers to enroll students into their assigned classes under Admin approval rules.",
        "href": "/teacher/add-student",
    },
    {
        "key": "teacher_live_support",
        "label": "Teacher Live Exam Control",
        "category": "Teacher Workflows",
        "audience_role": "teacher",
        "description": "Pause, resume, or assist students taking an active teacher exam in real time.",
        "href": "/teacher",
    },
    {
        "key": "teacher_analytics_progression",
        "label": "Teacher Analytics & Progression",
        "category": "Teacher Workflows",
        "audience_role": "teacher",
        "description": "Review item-level question difficulty, class score distributions, and student progress over time.",
        "href": "/teacher",
    },
    # Student Exam Experience (3)
    {
        "key": "student_exam_taking",
        "label": "Student CBT Examination Room",
        "category": "Student Exam Experience",
        "audience_role": "student",
        "description": "Students logging in, starting, navigating, and submitting timed school examinations.",
        "href": "/dashboard",
    },
    {
        "key": "student_result_review",
        "label": "Student Score & Answer Review",
        "category": "Student Exam Experience",
        "audience_role": "student",
        "description": "Students viewing released exam scores, grades, and question explanations.",
        "href": "/dashboard",
    },
    {
        "key": "ce_student_exam_taking",
        "label": "Common Entrance Candidate Exam",
        "category": "Student Exam Experience",
        "audience_role": "ce_student",
        "description": "Prospective applicants registering and sitting Common Entrance examinations.",
        "href": "/ce_login",
    },
    # AI Copilot (4)
    {
        "key": "admin_copilot",
        "label": "Admin Copilot Workspace",
        "category": "AI Copilot",
        "audience_role": "admin",
        "description": "Agentic administrative assistant for school audits, Common Entrance setup, staff handovers, and reporting.",
        "href": "/admin",
    },
    {
        "key": "teacher_copilot",
        "label": "Teacher Copilot Workspace",
        "category": "AI Copilot",
        "audience_role": "teacher",
        "description": "Agentic teaching assistant for drafting questions, reviewing exams, and analyzing student gaps.",
        "href": "/teacher",
    },
    {
        "key": "copilot_web_search",
        "label": "Copilot Web Research",
        "category": "AI Copilot",
        "audience_role": "teacher",
        "description": "Verified curriculum lookup and live educational web search inside Copilot.",
        "href": "/teacher_dashboard",
    },
    {
        "key": "copilot_diagram_studio",
        "label": "Copilot STEM Diagram Studio",
        "category": "AI Copilot",
        "audience_role": "teacher",
        "description": "Generate crisp geometric, science, and math diagrams directly inside exam questions.",
        "href": "/teacher_dashboard",
    },
    # Standardized Exams (2)
    {
        "key": "jamb_cbt_builder",
        "label": "JAMB CBT Exam Builder",
        "category": "Standardized Exams",
        "audience_role": "teacher",
        "description": "Assign authentic JAMB UTME full mocks, subject drills, topic tests, and custom papers from the mirrored question bank.",
        "href": "/teacher/jamb-cbt",
    },
    {
        "key": "jamb_cbt_exam_room",
        "label": "JAMB UTME CBT Exam Room",
        "category": "Standardized Exams",
        "audience_role": "student",
        "description": "Authentic JAMB UTME 4-subject tabbed exam room with 8-key navigation, basic calculator, and 400-point result slip.",
        "href": "/dashboard",
    },
    # Cloud & Sync (1)
    {
        "key": "cloud_portal_sync",
        "label": "Cloud Portal Bidirectional Sync",
        "category": "Cloud & Sync",
        "audience_role": "system",
        "description": "Synchronize exams, results, governance rules, and rosters between Desktop Studio and Online Portal.",
        "href": "/admin",
    },
]

FEATURE_CATALOG_BY_KEY: Dict[str, Dict[str, str]] = {item["key"]: item for item in FEATURE_CATALOG}

_CACHED_INSTANCE_ID: Optional[str] = None
_MAX_UNIQUE_ACTORS_PER_ROW = 500

_NOISE_EXACT_PATHS = frozenset({
    "/",
    "/favicon.ico",
    "/health",
    "/ping",
    "/login",
    "/logout",
    "/register",
    "/student_login",
    "/teacher_login",
    "/admin_login",
    "/heartbeat",
    "/ce_heartbeat",
    "/ce/heartbeat",
    "/api/heartbeat",
    "/api/ce_heartbeat",
    "/api/exam/heartbeat",
    "/api/ce/heartbeat",
    "/api/session/keepalive",
    "/api/internal/telemetry",
    "/api/internal/live-exams",
    "/api/internal/license-status",
})

_NOISE_PREFIXES = (
    "/static/",
    "/uploads/",
    "/avatar/",
    "/api/exam/heartbeat",
    "/api/ce/heartbeat",
    "/api/heartbeat",
    "/heartbeat",
    "/ce_heartbeat",
)


def get_source_instance_id() -> str:
    """Returns a stable, non-PII 12-char hash identifying this local Desktop PC."""
    global _CACHED_INSTANCE_ID
    override = os.environ.get("COGNITARA_SOURCE_INSTANCE_ID", "").strip()
    if override:
        return re.sub(r"[^a-zA-Z0-9_-]", "", override)[:32] or "local"
    if _CACHED_INSTANCE_ID:
        return _CACHED_INSTANCE_ID
    raw = "|".join([
        socket.gethostname() or "host",
        platform.system() or "os",
        platform.machine() or "arch",
        os.environ.get("COMPUTERNAME", ""),
    ])
    _CACHED_INSTANCE_ID = "pc_" + hashlib.sha256(raw.encode("utf-8")).hexdigest()[:12]
    return _CACHED_INSTANCE_ID


def hash_actor(role: str, actor_id: Any, salt: str = "") -> str:
    """Computes a privacy-safe 8-char salted hex hash for distinct active actor counts."""
    clean_id = str(actor_id or "").strip()
    if not clean_id:
        return ""
    effective_salt = (
        salt
        or os.environ.get("COGNITARA_TELEMETRY_SALT", "").strip()
        or "cognitara-v221-usage-salt"
    )
    digest = hashlib.sha256(f"{effective_salt}:{role}:{clean_id}".encode("utf-8")).hexdigest()
    return digest[:8]


def detect_device_class(user_agent: str) -> str:
    ua = str(user_agent or "").lower()
    if not ua:
        return "desktop"
    if any(tok in ua for tok in ("ipad", "tablet", "playbook", "silk")) or ("android" in ua and "mobile" not in ua):
        return "tablet"
    if any(tok in ua for tok in ("mobile", "iphone", "ipod", "android", "blackberry", "windows phone")):
        return "mobile"
    return "desktop"


def classify_request_feature(path: str, method: str = "GET", role: str = "system") -> Optional[str]:
    """
    O(1) deterministic route classifier mapping real CogniTara feature requests
    to one of the canonical FEATURE_CATALOG keys. Returns None for noise/polling.
    """
    p = (path or "").strip().lower()
    if not p:
        return None
    if len(p) > 1 and p.endswith("/"):
        p = p.rstrip("/")

    if p in _NOISE_EXACT_PATHS:
        return None
    for pref in _NOISE_PREFIXES:
        if p.startswith(pref):
            return None

    m = (method or "GET").upper()
    r = (role or "system").strip().lower()

    # Sync / internal bridge
    if p.startswith("/api/internal/portal/") or p.startswith("/api/portal/sync"):
        return "cloud_portal_sync"
    if p.startswith("/api/internal/backups") or p.startswith("/api/internal/legacy"):
        return "legacy_db_import"
    if p.startswith("/api/internal/"):
        return None

    # AI Copilot routes
    if p.startswith("/api/copilot") or p.startswith("/copilot"):
        if "web" in p and "search" in p:
            return "copilot_web_search"
        if "diagram" in p or "visual" in p:
            return "copilot_diagram_studio"
        if r == "admin":
            return "admin_copilot"
        return "teacher_copilot"

    # Standardized Exams / JAMB CBT
    if p.startswith("/teacher/jamb-cbt") or p.startswith("/admin/jamb-cbt") or p.startswith("/api/teacher/jamb-cbt"):
        return "jamb_cbt_builder"
    if p.startswith("/api/std-exam/"):
        return "jamb_cbt_exam_room"

    # Common Entrance (Admin + Delegated Teacher + Candidate)
    if p.startswith("/admin/common-entrance") or p.startswith("/admin/ce") or p.startswith("/api/admin/ce"):
        if "permission" in p or "staff" in p or "delegate" in p:
            return "ce_teacher_delegation"
        if "cutoff" in p or "simulat" in p:
            return "ce_cutoff_simulator"
        if any(k in p for k in ("applicant", "student", "approve", "reject", "attempt")):
            return "ce_applicant_admissions"
        if any(k in p for k in ("question", "section", "group", "create", "edit", "exam")):
            return "ce_exam_authoring"
        return "ce_studio_overview"

    if p.startswith("/teacher/common-entrance") or p.startswith("/teacher/ce"):
        if any(k in p for k in ("applicant", "approve", "reject", "attempt")):
            return "ce_applicant_admissions"
        return "ce_exam_authoring"

    if p.startswith("/ce_") or p.startswith("/ce/"):
        if p in ("/ce_login", "/ce_logout"):
            return None
        return "ce_student_exam_taking"

    # Admin Operations
    if p == "/admin" or p == "/admin/dashboard":
        return "admin_dashboard"
    if p.startswith("/admin/usage-insights") or p.startswith("/api/admin/usage-insights"):
        return "usage_insights_view"
    if p.startswith("/admin/subjects") or p.startswith("/api/admin/subjects"):
        return "subject_catalog"
    if p.startswith("/admin/school-settings") or p.startswith("/admin/settings") or p.startswith("/admin/classes") or p.startswith("/admin/grading"):
        return "school_settings"
    if p.startswith("/admin/pending_students") or p.startswith("/admin/approve_student") or p.startswith("/admin/reject_student"):
        return "pending_approvals"
    if p.startswith("/admin/students") or p.startswith("/admin/add_student") or p.startswith("/admin/edit_student") or p.startswith("/admin/delete_student"):
        return "student_management"
    if p.startswith("/admin/teachers") or p.startswith("/admin/add_teacher") or p.startswith("/admin/edit_teacher") or p.startswith("/admin/delete_teacher"):
        return "teacher_management"
    if (
        "transfer" in p
        or "collaborator" in p
        or "handover" in p
        or p.startswith("/api/admin/exams/") and ("transfer" in p or "collaborator" in p)
    ):
        return "exam_handover_delegation"
    if p.startswith("/admin/class-analytics") or p.startswith("/admin/class_analytics"):
        return "class_analytics"
    if p.startswith("/admin/school-analytics") or p.startswith("/admin/analytics"):
        return "school_analytics"
    if p.startswith("/admin/results") or p.startswith("/admin/export") or p.startswith("/admin/exam_attempts"):
        return "results_export"
    if p.startswith("/admin/exam_technical_support") or p.startswith("/admin/exams-management") or p.startswith("/admin/live"):
        return "live_proctoring_support"
    if p.startswith("/admin/logs") or p.startswith("/admin/audit"):
        return "audit_logs"
    if p.startswith("/admin/legacy") or p.startswith("/admin/import-db"):
        return "legacy_db_import"

    # Difficulty preview / balancing endpoints
    if "difficulty-preview" in p or "difficulty_preview" in p or "difficulty-balance" in p:
        return "question_difficulty_balancing"

    # Smart Document Importer & Bulk CSV
    if "smart_import" in p or "smart-import" in p or "ai_import" in p or "document-import" in p:
        return "smart_document_importer"
    if "bulk_import" in p or "import_csv" in p or "import_questions" in p or "import-csv" in p or "upload_csv" in p:
        return "bulk_csv_import"

    # Teacher Workflows
    if p.startswith("/teacher/add-student") or p.startswith("/teacher/add_student") or p.startswith("/api/teacher/students"):
        return "teacher_student_registration"
    if p.startswith("/teacher/technical_support") or p.startswith("/teacher/exam_technical_support") or p.startswith("/teacher/live") or "/pause" in p or "/resume" in p:
        if r == "teacher":
            return "teacher_live_support"
    if p.startswith("/teacher/analytics") or p.startswith("/teacher/progression") or p.startswith("/teacher/results") or "/analytics" in p:
        if r == "teacher":
            return "teacher_analytics_progression"
    if (
        p.startswith("/teacher")
        or p.startswith("/create_exam")
        or p.startswith("/edit_exam")
        or p.startswith("/add_question")
        or p.startswith("/edit_question")
        or p.startswith("/exam_settings")
        or p.startswith("/manage_sections")
        or p.startswith("/manage_groups")
    ):
        if m == "POST" and ("difficulty" in p):
            return "question_difficulty_balancing"
        return "teacher_exam_authoring"

    # Student Exam Experience
    if p.startswith("/result") or p.startswith("/student/result") or p.startswith("/view_result") or p.startswith("/review_exam"):
        return "student_result_review"
    if p.startswith("/exam") or p.startswith("/start_exam") or p.startswith("/take_exam") or p.startswith("/submit_exam") or p == "/dashboard":
        if r == "student":
            return "student_exam_taking"

    return None


def _ensure_usage_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS usage_feature_daily (
            day_bucket TEXT NOT NULL,
            feature_key TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'system',
            surface TEXT NOT NULL DEFAULT 'offline',
            source_instance_id TEXT NOT NULL DEFAULT 'local',
            device_class TEXT NOT NULL DEFAULT 'desktop',
            hit_count INTEGER NOT NULL DEFAULT 0,
            error_count INTEGER NOT NULL DEFAULT 0,
            total_duration_ms INTEGER NOT NULL DEFAULT 0,
            unique_actors_json TEXT NOT NULL DEFAULT '[]',
            hourly_hits_json TEXT NOT NULL DEFAULT '{}',
            last_used_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (day_bucket, feature_key, role, surface, source_instance_id, device_class)
        )
        """
    )


def _parse_json_list(raw: Any) -> List[str]:
    if isinstance(raw, list):
        return [str(x).strip()[:16] for x in raw if str(x).strip()]
    if not raw:
        return []
    try:
        parsed = json.loads(str(raw))
        if isinstance(parsed, list):
            return [str(x).strip()[:16] for x in parsed if str(x).strip()]
    except Exception:
        pass
    return []


def _parse_json_hour_map(raw: Any) -> Dict[str, int]:
    out: Dict[str, int] = {}
    obj = raw
    if isinstance(raw, str):
        try:
            obj = json.loads(raw)
        except Exception:
            return out
    if isinstance(obj, dict):
        for k, v in obj.items():
            try:
                hr = int(str(k).strip())
                cnt = int(v or 0)
                if 0 <= hr <= 23 and cnt > 0:
                    out[f"{hr:02d}"] = cnt
            except (TypeError, ValueError):
                continue
    return out


def record_feature_usage(
    conn: sqlite3.Connection,
    feature_key: str,
    role: str = "system",
    device_class: str = "desktop",
    actor_key: str = "",
    duration_ms: int = 0,
    is_error: bool = False,
    surface: str = "offline",
    source_instance_id: Optional[str] = None,
    day_bucket: Optional[str] = None,
    hour_bucket: Optional[str] = None,
    salt: str = "",
    commit: bool = True,
) -> bool:
    """
    Records a single feature interaction into `usage_feature_daily`.
    Never stores PII: `actor_key` is immediately reduced to an 8-char salted SHA-256 hash.
    """
    key = str(feature_key or "").strip()
    if key not in FEATURE_CATALOG_BY_KEY:
        return False

    now_utc = datetime.now(timezone.utc)
    day = day_bucket or now_utc.strftime("%Y-%m-%d")
    hour = hour_bucket if hour_bucket is not None else now_utc.strftime("%H")
    try:
        hour_int = max(0, min(23, int(str(hour).strip())))
        hour = f"{hour_int:02d}"
    except (TypeError, ValueError):
        hour = now_utc.strftime("%H")

    clean_role = str(role or "system").strip().lower()
    if clean_role not in ("admin", "teacher", "student", "ce_student", "system"):
        clean_role = "system"
    clean_surface = "online" if str(surface or "").strip().lower() == "online" else "offline"
    clean_device = str(device_class or "desktop").strip().lower()
    if clean_device not in ("desktop", "mobile", "tablet"):
        clean_device = "desktop"
    inst = str(source_instance_id or get_source_instance_id()).strip()[:40] or "local"
    dur = max(0, min(600_000, int(duration_ms or 0)))
    err_inc = 1 if is_error else 0

    actor_hash = ""
    if actor_key:
        if len(actor_key) == 8 and all(c in "0123456789abcdef" for c in actor_key.lower()):
            actor_hash = actor_key.lower()
        else:
            actor_hash = hash_actor(clean_role, actor_key, salt=salt)

    _ensure_usage_table(conn)
    row = conn.execute(
        """
        SELECT hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json
        FROM usage_feature_daily
        WHERE day_bucket = ? AND feature_key = ? AND role = ?
          AND surface = ? AND source_instance_id = ? AND device_class = ?
        """,
        (day, key, clean_role, clean_surface, inst, clean_device),
    ).fetchone()

    now_str = now_utc.strftime("%Y-%m-%d %H:%M:%S")
    if row is None:
        actors = [actor_hash] if actor_hash else []
        hourly = {hour: 1}
        conn.execute(
            """
            INSERT INTO usage_feature_daily (
                day_bucket, feature_key, role, surface, source_instance_id, device_class,
                hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json, last_used_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                day,
                key,
                clean_role,
                clean_surface,
                inst,
                clean_device,
                1,
                err_inc,
                dur,
                json.dumps(actors),
                json.dumps(hourly),
                now_str,
            ),
        )
    else:
        hit_count = int(row[0] or 0) + 1
        error_count = int(row[1] or 0) + err_inc
        total_dur = int(row[2] or 0) + dur
        actors = _parse_json_list(row[3])
        if actor_hash and actor_hash not in actors and len(actors) < _MAX_UNIQUE_ACTORS_PER_ROW:
            actors.append(actor_hash)
        hourly = _parse_json_hour_map(row[4])
        hourly[hour] = int(hourly.get(hour, 0)) + 1
        conn.execute(
            """
            UPDATE usage_feature_daily
            SET hit_count = ?, error_count = ?, total_duration_ms = ?,
                unique_actors_json = ?, hourly_hits_json = ?, last_used_at = ?
            WHERE day_bucket = ? AND feature_key = ? AND role = ?
              AND surface = ? AND source_instance_id = ? AND device_class = ?
            """,
            (
                hit_count,
                error_count,
                total_dur,
                json.dumps(actors),
                json.dumps(hourly),
                now_str,
                day,
                key,
                clean_role,
                clean_surface,
                inst,
                clean_device,
            ),
        )

    if commit:
        conn.commit()
    return True


def record_feature_hit(
    feature_key: str,
    role: str = "system",
    actor_id: Any = "",
    device_class: str = "desktop",
) -> bool:
    """Convenience fire-and-forget wrapper around record_feature_usage."""
    try:
        from cognitara.database.connection import get_db_connection
        conn = get_db_connection()
        try:
            return record_feature_usage(
                conn,
                feature_key=feature_key,
                role=role,
                device_class=device_class,
                actor_key=str(actor_id or ""),
                commit=True,
            )
        finally:
            conn.close()
    except Exception:
        return False


def merge_usage_daily_rows(conn: sqlite3.Connection, rows: Iterable[Dict[str, Any]]) -> int:
    """
    Idempotently merges synced daily usage rollup rows (from other PCs or Online Portal).
    Because PK includes `source_instance_id`, re-syncing the exact same instance uses
    monotonic MAX per metric and set-union of actors (zero double-counting), while
    different PCs/portal instances keep separate PK rows that SUM cleanly in reports.
    """
    _ensure_usage_table(conn)
    merged = 0
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    for item in rows or []:
        if not isinstance(item, dict):
            continue
        day = str(item.get("day_bucket") or "").strip()[:10]
        key = str(item.get("feature_key") or "").strip()
        if not day or key not in FEATURE_CATALOG_BY_KEY:
            continue
        role = str(item.get("role") or "system").strip().lower()
        if role not in ("admin", "teacher", "student", "ce_student", "system"):
            role = "system"
        surface = "online" if str(item.get("surface") or "").strip().lower() == "online" else "offline"
        inst = str(item.get("source_instance_id") or ("portal" if surface == "online" else "local")).strip()[:40] or "local"
        device = str(item.get("device_class") or "desktop").strip().lower()
        if device not in ("desktop", "mobile", "tablet"):
            device = "desktop"

        in_hits = max(0, int(item.get("hit_count") or 0))
        in_errs = max(0, int(item.get("error_count") or 0))
        in_dur = max(0, int(item.get("total_duration_ms") or 0))
        in_actors = [a for a in _parse_json_list(item.get("unique_actors_json")) if len(a) <= 16]
        in_hours = _parse_json_hour_map(item.get("hourly_hits_json"))
        in_last = str(item.get("last_used_at") or now_str)

        existing = conn.execute(
            """
            SELECT hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json, last_used_at
            FROM usage_feature_daily
            WHERE day_bucket = ? AND feature_key = ? AND role = ?
              AND surface = ? AND source_instance_id = ? AND device_class = ?
            """,
            (day, key, role, surface, inst, device),
        ).fetchone()

        if existing is None:
            conn.execute(
                """
                INSERT INTO usage_feature_daily (
                    day_bucket, feature_key, role, surface, source_instance_id, device_class,
                    hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json, last_used_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    day,
                    key,
                    role,
                    surface,
                    inst,
                    device,
                    in_hits,
                    in_errs,
                    in_dur,
                    json.dumps(in_actors[:_MAX_UNIQUE_ACTORS_PER_ROW]),
                    json.dumps(in_hours),
                    in_last,
                ),
            )
        else:
            merged_hits = max(int(existing[0] or 0), in_hits)
            merged_errs = max(int(existing[1] or 0), in_errs)
            merged_dur = max(int(existing[2] or 0), in_dur)
            ex_actors = _parse_json_list(existing[3])
            actor_set = list(dict.fromkeys(ex_actors + in_actors))[:_MAX_UNIQUE_ACTORS_PER_ROW]
            ex_hours = _parse_json_hour_map(existing[4])
            for h_key, h_val in in_hours.items():
                ex_hours[h_key] = max(int(ex_hours.get(h_key, 0)), int(h_val))
            last_ts = max(str(existing[5] or ""), in_last) or now_str
            conn.execute(
                """
                UPDATE usage_feature_daily
                SET hit_count = ?, error_count = ?, total_duration_ms = ?,
                    unique_actors_json = ?, hourly_hits_json = ?, last_used_at = ?
                WHERE day_bucket = ? AND feature_key = ? AND role = ?
                  AND surface = ? AND source_instance_id = ? AND device_class = ?
                """,
                (
                    merged_hits,
                    merged_errs,
                    merged_dur,
                    json.dumps(actor_set),
                    json.dumps(ex_hours),
                    last_ts,
                    day,
                    key,
                    role,
                    surface,
                    inst,
                    device,
                ),
            )
        merged += 1
    return merged


def export_offline_usage_rows(conn: sqlite3.Connection, days: int = 30) -> List[Dict[str, Any]]:
    """Returns last `days` of offline rollup rows ready to push to Cloud HQ."""
    _ensure_usage_table(conn)
    cutoff = (datetime.now(timezone.utc) - timedelta(days=max(1, int(days)))).strftime("%Y-%m-%d")
    rows = conn.execute(
        """
        SELECT day_bucket, feature_key, role, surface, source_instance_id, device_class,
               hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json, last_used_at
        FROM usage_feature_daily
        WHERE surface = 'offline' AND day_bucket >= ?
        ORDER BY day_bucket DESC, hit_count DESC
        """,
        (cutoff,),
    ).fetchall()
    out: List[Dict[str, Any]] = []
    for r in rows:
        out.append({
            "day_bucket": str(r[0]),
            "feature_key": str(r[1]),
            "role": str(r[2]),
            "surface": str(r[3]),
            "source_instance_id": str(r[4]),
            "device_class": str(r[5]),
            "hit_count": int(r[6] or 0),
            "error_count": int(r[7] or 0),
            "total_duration_ms": int(r[8] or 0),
            "unique_actors_json": _parse_json_list(r[9]),
            "hourly_hits_json": _parse_json_hour_map(r[10]),
            "last_used_at": str(r[11] or ""),
        })
    return out


def _format_hour_label(hour: int) -> str:
    if hour == 0:
        return "12 AM"
    if hour < 12:
        return f"{hour} AM"
    if hour == 12:
        return "12 PM"
    return f"{hour - 12} PM"


def build_usage_insights_report(
    conn: sqlite3.Connection,
    window_days: int = 30,
    surface_filter: str = "all",
) -> Dict[str, Any]:
    """
    Computes deterministic, automatic adoption intelligence for School Admins
    and Admin Copilot without requiring any manual user feedback or surveys.
    """
    _ensure_usage_table(conn)
    clean_window = int(window_days) if int(window_days or 0) in (0, 7, 30, 90) else 30
    clean_surface = str(surface_filter or "all").strip().lower()
    if clean_surface not in ("all", "offline", "online"):
        clean_surface = "all"

    clauses: List[str] = []
    params: List[Any] = []
    if clean_window > 0:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=clean_window - 1)).strftime("%Y-%m-%d")
        clauses.append("day_bucket >= ?")
        params.append(cutoff)
    if clean_surface != "all":
        clauses.append("surface = ?")
        params.append(clean_surface)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"""
        SELECT day_bucket, feature_key, role, surface, source_instance_id, device_class,
               hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json, last_used_at
        FROM usage_feature_daily
        {where_sql}
        """,
        tuple(params),
    ).fetchall()

    feat_agg: Dict[str, Dict[str, Any]] = {}
    role_hits: Dict[str, int] = {"admin": 0, "teacher": 0, "student": 0, "ce_student": 0, "system": 0}
    device_hits: Dict[str, int] = {"desktop": 0, "mobile": 0, "tablet": 0}
    surface_hits: Dict[str, int] = {"offline": 0, "online": 0}
    hourly_totals: Dict[int, int] = {h: 0 for h in range(24)}
    daily_totals: Dict[str, Dict[str, int]] = {}
    all_actors: set = set()
    active_days: set = set()
    instances: set = set()
    total_hits = 0
    total_errors = 0

    for r in rows:
        day = str(r[0] or "")
        key = str(r[1] or "")
        if key not in FEATURE_CATALOG_BY_KEY:
            continue
        role = str(r[2] or "system")
        surf = str(r[3] or "offline")
        inst = str(r[4] or "local")
        dev = str(r[5] or "desktop")
        hits = max(0, int(r[6] or 0))
        errs = max(0, int(r[7] or 0))
        dur = max(0, int(r[8] or 0))
        actors = _parse_json_list(r[9])
        hmap = _parse_json_hour_map(r[10])
        last_ts = str(r[11] or "")

        if hits <= 0 and errs <= 0:
            continue

        total_hits += hits
        total_errors += errs
        if day:
            active_days.add(day)
            d_entry = daily_totals.setdefault(day, {"hits": 0, "errors": 0})
            d_entry["hits"] += hits
            d_entry["errors"] += errs
        if inst:
            instances.add(inst)

        role_hits[role] = role_hits.get(role, 0) + hits
        device_hits[dev] = device_hits.get(dev, 0) + hits
        surface_hits[surf] = surface_hits.get(surf, 0) + hits
        for a in actors:
            all_actors.add(a)
        for hk, hv in hmap.items():
            try:
                hi = int(hk)
                if 0 <= hi <= 23:
                    hourly_totals[hi] += int(hv)
            except (TypeError, ValueError):
                pass

        entry = feat_agg.get(key)
        if entry is None:
            entry = {
                "hit_count": 0,
                "error_count": 0,
                "total_duration_ms": 0,
                "actors": set(),
                "last_used_at": last_ts,
                "surfaces": set(),
            }
            feat_agg[key] = entry
        entry["hit_count"] += hits
        entry["error_count"] += errs
        entry["total_duration_ms"] += dur
        entry["actors"].update(actors)
        entry["surfaces"].add(surf)
        if last_ts > entry["last_used_at"]:
            entry["last_used_at"] = last_ts

    used_features: List[Dict[str, Any]] = []
    rarely_used_features: List[Dict[str, Any]] = []
    unused_features: List[Dict[str, Any]] = []
    reliability_alerts: List[Dict[str, Any]] = []

    category_stats: Dict[str, Dict[str, Any]] = {}
    for meta in FEATURE_CATALOG:
        cat = meta["category"]
        c_entry = category_stats.setdefault(
            cat,
            {"category": cat, "total_features": 0, "active_features": 0, "total_hits": 0},
        )
        c_entry["total_features"] += 1

        agg = feat_agg.get(meta["key"])
        if agg and agg["hit_count"] > 0:
            hc = int(agg["hit_count"])
            ec = int(agg["error_count"])
            err_rate = round((ec / hc) * 100.0, 1) if hc > 0 else 0.0
            avg_ms = int(round(agg["total_duration_ms"] / hc)) if hc > 0 else 0
            share = round((hc / total_hits) * 100.0, 1) if total_hits > 0 else 0.0
            item = {
                "feature_key": meta["key"],
                "label": meta["label"],
                "category": cat,
                "audience_role": meta["audience_role"],
                "description": meta["description"],
                "href": meta["href"],
                "hit_count": hc,
                "error_count": ec,
                "error_rate_pct": err_rate,
                "avg_duration_ms": avg_ms,
                "unique_actors": len(agg["actors"]),
                "share_pct": share,
                "last_used_at": agg["last_used_at"],
                "surfaces": sorted(agg["surfaces"]),
            }
            used_features.append(item)
            c_entry["active_features"] += 1
            c_entry["total_hits"] += hc
            if hc <= 3:
                rarely_used_features.append(item)
            if (hc >= 3 and err_rate >= 10.0) or ec >= 5:
                reliability_alerts.append({
                    "feature_key": meta["key"],
                    "label": meta["label"],
                    "category": cat,
                    "hit_count": hc,
                    "error_count": ec,
                    "error_rate_pct": err_rate,
                    "detail": f"{meta['label']} recorded {ec} error(s) across {hc} actions ({err_rate}%).",
                })
        else:
            unused_features.append({
                "feature_key": meta["key"],
                "label": meta["label"],
                "category": cat,
                "audience_role": meta["audience_role"],
                "description": meta["description"],
                "href": meta["href"],
            })

    used_features.sort(key=lambda x: (-x["hit_count"], -x["unique_actors"], x["label"]))
    rarely_used_features.sort(key=lambda x: (x["hit_count"], x["label"]))
    reliability_alerts.sort(key=lambda x: (-x["error_rate_pct"], -x["error_count"]))

    unused_by_group: Dict[str, List[Dict[str, Any]]] = {}
    for uf in unused_features:
        unused_by_group.setdefault(uf["category"], []).append(uf)

    category_breakdown: List[Dict[str, Any]] = []
    for cat_item in category_stats.values():
        tf = cat_item["total_features"]
        af = cat_item["active_features"]
        cat_item["adoption_pct"] = round((af / tf) * 100.0, 1) if tf > 0 else 0.0
        category_breakdown.append(cat_item)
    category_breakdown.sort(key=lambda x: (-x["adoption_pct"], -x["total_hits"], x["category"]))

    total_features = len(FEATURE_CATALOG)
    active_features_count = len(used_features)
    unused_features_count = len(unused_features)
    adoption_pct = round((active_features_count / total_features) * 100.0, 1) if total_features > 0 else 0.0
    overall_error_rate_pct = round((total_errors / total_hits) * 100.0, 1) if total_hits > 0 else 0.0

    role_breakdown = {
        k: {
            "hits": v,
            "share_pct": round((v / total_hits) * 100.0, 1) if total_hits > 0 else 0.0,
        }
        for k, v in role_hits.items()
    }
    device_mix_pct = {
        k: round((v / total_hits) * 100.0, 1) if total_hits > 0 else 0.0
        for k, v in device_hits.items()
    }
    surface_pct = {
        k: round((v / total_hits) * 100.0, 1) if total_hits > 0 else 0.0
        for k, v in surface_hits.items()
    }
    peak_hours = [
        {"hour": f"{h:02d}", "label": _format_hour_label(h), "hits": hourly_totals[h]}
        for h in range(24)
    ]
    daily_trend = [
        {"day": d, "hits": daily_totals[d]["hits"], "errors": daily_totals[d]["errors"]}
        for d in sorted(daily_totals.keys())
    ]

    # Deterministic plain-English recommendations (zero banned long dashes, zero AI vendor names)
    recommendations: List[str] = []
    unused_keys = {u["feature_key"] for u in unused_features}
    window_phrase = f"in the last {clean_window} days" if clean_window > 0 else "so far"

    if total_hits == 0:
        recommendations.append(
            "Automatic usage tracking is active. As administrators, teachers, and students work in CogniTara, adoption trends and dormant feature insights will populate here automatically."
        )
    else:
        if "smart_document_importer" in unused_keys and "bulk_csv_import" in unused_keys:
            recommendations.append(
                f"Teachers have not used Smart Document Importer or Bulk CSV Import {window_phrase}. Sharing these upload tools can cut exam typing time significantly."
            )
        if "question_difficulty_balancing" in unused_keys:
            recommendations.append(
                f"Question Difficulty Balancing has not been configured {window_phrase}. Tagging Easy, Medium, and Hard items ensures every student receives a fair exam mix."
            )
        if "subject_catalog" in unused_keys:
            recommendations.append(
                "Standardizing your Course & Subject Catalog in School Settings unlocks cleaner department-level analytics and curriculum coverage reports."
            )
        if "admin_copilot" in unused_keys and "teacher_copilot" in unused_keys:
            recommendations.append(
                f"Neither Admin Copilot nor Teacher Copilot has been opened {window_phrase}. Staff can use Copilot to audit exams, draft questions, and run instant school health checks."
            )
        elif "teacher_copilot" in unused_keys:
            recommendations.append(
                f"Teachers have not tried Teacher Copilot {window_phrase}. Introducing Copilot helps staff import papers, check question quality, and review student gaps faster."
            )
        if "ce_teacher_delegation" in unused_keys and "ce_studio_overview" not in unused_keys:
            recommendations.append(
                "Common Entrance is active without teacher delegation. You can assign trusted teachers Questions Only or Exam Manager roles so exam preparation is shared safely."
            )
        mobile_pct = device_mix_pct.get("mobile", 0.0) + device_mix_pct.get("tablet", 0.0)
        if mobile_pct >= 40.0:
            recommendations.append(
                f"{round(mobile_pct)}% of tracked activity happened on mobile or tablet screens. Keep exam images compact so mobile candidates load pages quickly."
            )
        if surface_hits.get("online", 0) == 0 and surface_hits.get("offline", 0) > 0:
            recommendations.append(
                f"All activity {window_phrase} ran on Offline Desktop Studio. Syncing with Online Portal enables remote exams and merges online usage here automatically."
            )
        if reliability_alerts:
            top_err = reliability_alerts[0]
            recommendations.append(
                f"{top_err['label']} experienced a {top_err['error_rate_pct']}% error rate ({top_err['error_count']} errors). Review Audit Logs or Live Support to clear staff friction."
            )
        if rarely_used_features:
            names = ", ".join(r["label"] for r in rarely_used_features[:3])
            recommendations.append(
                f"Low-habit modules tried 1 to 3 times {window_phrase}: {names}. A quick 5-minute staff walkthrough can turn trial clicks into daily habits."
            )
        if not recommendations:
            recommendations.append(
                f"Strong adoption across the school ({adoption_pct}% of modules active {window_phrase}). Review the unused features list below to unlock remaining workflows."
            )

    top_hour = max(peak_hours, key=lambda h: h["hits"]) if peak_hours else {"hour": "09", "label": "9 AM", "hits": 0}

    return {
        "window_days": clean_window,
        "surface_filter": clean_surface,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_features": total_features,
        "active_features_count": active_features_count,
        "rarely_used_count": len(rarely_used_features),
        "unused_features_count": unused_features_count,
        "adoption_pct": adoption_pct,
        "total_hits": total_hits,
        "total_errors": total_errors,
        "overall_error_rate_pct": overall_error_rate_pct,
        "unique_actors_total": len(all_actors),
        "active_days": len(active_days),
        "instances_count": len(instances),
        "peak_hour": top_hour,
        "top_features": used_features,
        "rarely_used_features": rarely_used_features,
        "unused_features": unused_features,
        "unused_by_group": unused_by_group,
        "category_breakdown": category_breakdown,
        "role_breakdown": role_breakdown,
        "device_mix": device_hits,
        "device_mix_pct": device_mix_pct,
        "surface_breakdown": surface_hits,
        "surface_pct": surface_pct,
        "peak_hours": peak_hours,
        "daily_trend": daily_trend,
        "reliability_alerts": reliability_alerts,
        "recommendations": recommendations,
    }
