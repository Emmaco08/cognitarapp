"""
Dynamic Time-of-Day & Page-Aware AI Welcome Personalizer (Offline Studio).

Security & quota invariants:
- Zero student PII ever leaves the school DB (only aggregate counts, exam titles, actor role/subjects, and recent thread titles).
- 15-minute TTL cache keyed by (actor_key, state_fingerprint) + 90-second refresh throttle + dedicated 12/hr AI bucket.
- Strict sanitization removes any third-party AI vendor names, long dashes, unallowlisted icons, or Admin-only starters for Teachers.
- Never blocks or raises on AI failure/offline mode: falls back seamlessly to deterministic time-of-day + live-state personalization.
"""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import time
from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

from cognitara.services.ai_agent_copilot import sanitize_copilot_markdown
from cognitara.services.copilot_schemas import _ADMIN_ONLY_FOLLOWUP_RE, is_admin_forbidden_suggestion
from cognitara.services.copilot_tools import ActorContext, build_actor_profile
from cognitara.services.document_parser import (
    AI_PROVIDER_DEFAULTS,
    _http_post_json,
    normalize_nvidia_model,
)

ALLOWED_STARTER_ICONS: Tuple[str, ...] = (
    "spark",
    "shield",
    "users",
    "edit",
    "clock",
    "chart",
    "bolt",
    "check",
    "layers",
)
_ALLOWED_ICON_SET = set(ALLOWED_STARTER_ICONS)

_CACHE_TTL_SEC = 15 * 60
_REFRESH_THROTTLE_SEC = 90
_AI_HOURLY_LIMIT = 12
_AI_TIMEOUT_SEC = 4.5

_WELCOME_CACHE: Dict[str, Dict[str, Any]] = {}
_LAST_AI_REFRESH_TS: Dict[str, float] = {}
_WELCOME_AI_HITS: Dict[str, List[float]] = defaultdict(list)
_ROTATION_COUNTER: Dict[str, int] = defaultdict(int)

_TIME_GREETINGS: Dict[str, Tuple[str, ...]] = {
    "early_bird": (
        "Early bird mode,",
        "Fresh morning start,",
        "Up before the bell,",
        "Good morning,",
    ),
    "morning": (
        "Good morning,",
        "Morning focus,",
        "Ready for today,",
        "What can I help with,",
    ),
    "afternoon": (
        "Good afternoon,",
        "Afternoon check-in,",
        "How can I help,",
        "Midday momentum,",
    ),
    "evening": (
        "Good evening,",
        "Evening prep,",
        "Wrapping up today,",
        "Planning ahead,",
    ),
    "late_night": (
        "Burning the midnight oil,",
        "Late-night prep,",
        "Quiet hours focus,",
        "Still at it,",
    ),
}

_WELCOME_SYSTEM_PROMPT = "\n".join([
    "You craft short, warm, personalized welcome headers and 4 smart starter actions for a school Teacher or Administrator opening CogniTara CBT Copilot.",
    "Return ONLY valid JSON (no markdown fences, no commentary) with this exact shape:",
    '{"greeting_lead":"<2-5 word greeting ending with comma or nothing, e.g. Good afternoon,>","starters":[{"icon":"<one of: spark,shield,users,edit,clock,chart,bolt,check,layers>","label":"<concise 2-6 word button label>","prompt":"<complete self-contained action prompt>"}]}',
    "Rules:",
    "1. Vary greeting_lead naturally using local_hour and time_bucket (e.g. 'Early bird mode,', 'Good afternoon,', 'Evening prep,', 'Ready to teach,'). Do NOT include the user's name inside greeting_lead.",
    "2. Generate 3 or 4 starters tailored to the user's CURRENT live needs (empty exams needing questions, active exams or live attempts, unreleased results, current page_type, or their subjects/classes).",
    "3. STRICT RBAC: If role is 'teacher', NEVER suggest Admin-only tasks (pending student approvals, audit logs, teacher lists, school settings, promoting students, or deactivating exams). If role is 'admin', NEVER suggest Teacher-only classroom tasks (creating regular class exams, adding/drafting questions for regular class exams, report-card remarks, parent classroom briefs, or remediation quizzes) - Admins only author Common Entrance (ce_exam) exams and run executive school oversight.",
    "4. Never mention any AI vendor names. Never use long dashes (em-dash or en-dash); use commas or ASCII hyphens.",
    "5. Keep each starter label <= 44 characters and each prompt <= 150 characters.",
])


def clear_welcome_cache() -> None:
    _WELCOME_CACHE.clear()
    _LAST_AI_REFRESH_TS.clear()
    _WELCOME_AI_HITS.clear()
    _ROTATION_COUNTER.clear()


def _time_bucket(local_hour: int) -> str:
    h = int(local_hour) % 24
    if 4 <= h <= 7:
        return "early_bird"
    if 8 <= h <= 11:
        return "morning"
    if 12 <= h <= 16:
        return "afternoon"
    if 17 <= h <= 20:
        return "evening"
    return "late_night"


def _allow_welcome_ai_quota(actor_key: str) -> bool:
    now = time.monotonic()
    hits = [t for t in _WELCOME_AI_HITS[actor_key] if now - t < 3600]
    if len(hits) >= _AI_HOURLY_LIMIT:
        _WELCOME_AI_HITS[actor_key] = hits
        return False
    hits.append(now)
    _WELCOME_AI_HITS[actor_key] = hits
    return True


def _table_exists(conn: sqlite3.Connection, table_name: str) -> bool:
    try:
        row = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1",
            (table_name,),
        ).fetchone()
        return row is not None
    except Exception:
        return False


def _collect_live_snapshot(
    conn: sqlite3.Connection,
    actor: ActorContext,
    *,
    local_hour: int,
    page_type: str,
    exam_id: Optional[int],
) -> Dict[str, Any]:
    """Build a strictly PII-free aggregate state snapshot for personalization."""
    profile = build_actor_profile(conn, actor)
    accessible = profile.get("accessible_exams") or []
    accessible_ids = [int(e["id"]) for e in accessible if e.get("id")]

    current_exam_name = ""
    if exam_id:
        for e in accessible:
            if int(e.get("id") or 0) == int(exam_id):
                current_exam_name = str(e.get("name") or "").strip()[:80]
                break

    empty_exams: List[str] = []
    unreleased_exams: List[str] = []
    active_exam_names: List[str] = []
    live_attempts_count = 0
    paused_attempts_count = 0

    if accessible_ids:
        ph = ",".join("?" for _ in accessible_ids)
        q_counts: Dict[int, int] = {}
        if _table_exists(conn, "questions"):
            for r in conn.execute(
                f"SELECT exam_id, COUNT(*) AS cnt FROM questions WHERE exam_id IN ({ph}) GROUP BY exam_id",
                accessible_ids,
            ).fetchall():
                q_counts[int(r[0])] = int(r[1] or 0)

        _TECH_EXAM_RE = re.compile(r"^(?:ce_|test_|tmp_|debug_|sample_)", re.I)

        def _rank_exam_for_welcome(ex: Dict[str, Any]) -> Tuple[int, int]:
            nm = str(ex.get("name") or "").strip()
            is_tech = 1 if _TECH_EXAM_RE.match(nm) else 0
            not_owned = 0 if ex.get("owned_by_actor", True) else 1
            return (is_tech, not_owned)

        ordered_accessible = sorted(accessible[:25], key=_rank_exam_for_welcome)
        for e in ordered_accessible:
            eid = int(e.get("id") or 0)
            ename = str(e.get("name") or "").strip()[:70]
            if not ename:
                continue
            if _TECH_EXAM_RE.match(ename) and any(not _TECH_EXAM_RE.match(str(x.get("name") or "").strip()) for x in ordered_accessible):
                continue
            if e.get("active"):
                active_exam_names.append(ename)
            if q_counts.get(eid, 0) == 0 and len(empty_exams) < 3:
                empty_exams.append(ename)

        if _table_exists(conn, "scores"):
            try:
                cols = {str(r[1]) for r in conn.execute("PRAGMA table_info(scores)").fetchall()}
                if "submitted" in cols and "status" in cols:
                    row = conn.execute(
                        f"SELECT COUNT(*), SUM(CASE WHEN COALESCE(is_paused, 0) = 1 THEN 1 ELSE 0 END) "
                        f"FROM scores WHERE exam_id IN ({ph}) AND submitted = 0 AND status = 'in_progress'",
                        accessible_ids,
                    ).fetchone()
                    if row:
                        live_attempts_count = int(row[0] or 0)
                        paused_attempts_count = int(row[1] or 0)
            except Exception:
                pass

        try:
            ecols = {str(r[1]) for r in conn.execute("PRAGMA table_info(exams)").fetchall()}
            if "results_released" in ecols and _table_exists(conn, "scores"):
                rows = conn.execute(
                    f"""
                    SELECT DISTINCT e.name
                    FROM exams e
                    JOIN scores sc ON sc.exam_id = e.id AND sc.submitted = 1
                    WHERE e.id IN ({ph}) AND COALESCE(e.results_released, 1) = 0
                    LIMIT 2
                    """,
                    accessible_ids,
                ).fetchall()
                unreleased_exams = [str(r[0] or "").strip()[:70] for r in rows if str(r[0] or "").strip()]
        except Exception:
            pass

    recent_titles: List[str] = []
    if _table_exists(conn, "copilot_threads"):
        try:
            trows = conn.execute(
                """
                SELECT title FROM copilot_threads
                WHERE actor_role = ? AND actor_id = ?
                ORDER BY updated_at DESC LIMIT 3
                """,
                (actor.role, int(actor.user_id)),
            ).fetchall()
            recent_titles = [
                str(r[0] or "").strip()[:60]
                for r in trows
                if str(r[0] or "").strip() and str(r[0] or "").strip().lower() not in ("new conversation", "general conversation")
            ]
        except Exception:
            pass

    bucket = _time_bucket(local_hour)
    clean_page = re.sub(r"[^a-z0-9_]", "", str(page_type or "dashboard").strip().lower())[:32] or "dashboard"
    return {
        "role": actor.role,
        "display_name": str(profile.get("display_name") or actor.display_name or actor.username).strip()[:60],
        "local_hour": int(local_hour) % 24,
        "time_bucket": bucket,
        "page_type": clean_page,
        "current_exam_name": current_exam_name,
        "subjects": [str(s).strip()[:40] for s in (profile.get("subjects") or [])[:4] if str(s).strip()],
        "assigned_classes": [str(c).strip()[:32] for c in (profile.get("assigned_classes") or [])[:6] if str(c).strip()],
        "total_exams": int(profile.get("exam_count") or len(accessible)),
        "active_exams": int(profile.get("active_exam_count") or len(active_exam_names)),
        "active_exam_names": active_exam_names[:2],
        "empty_exams": empty_exams,
        "live_attempts_count": live_attempts_count,
        "paused_attempts_count": paused_attempts_count,
        "unreleased_exams": unreleased_exams,
        "pending_approvals_count": int(profile.get("pending_approvals_count") or 0) if actor.role == "admin" else 0,
        "recent_thread_titles": recent_titles,
    }


def _state_fingerprint(snapshot: Dict[str, Any]) -> str:
    key_obj = {
        "r": snapshot.get("role"),
        "tb": snapshot.get("time_bucket"),
        "titles": snapshot.get("recent_thread_titles", []),
        "pt": snapshot.get("page_type"),
        "ex": snapshot.get("current_exam_name"),
        "te": snapshot.get("total_exams"),
        "ae": snapshot.get("active_exams"),
        "ee": snapshot.get("empty_exams"),
        "la": snapshot.get("live_attempts_count"),
        "ue": snapshot.get("unreleased_exams"),
        "pa": snapshot.get("pending_approvals_count"),
    }
    raw = json.dumps(key_obj, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


_WELCOME_VENDOR_RE = re.compile(
    r"\b(?:google\s+gemini|gemini(?:\s+\d+(?:\.\d+)*)?|nvidia(?:\s*nim)?|openrouter|groq|openai|meta\s+llama|llama\s*\d*|nemotron|anthropic|claude)\b",
    re.IGNORECASE,
)


def _scrub_welcome_text(raw: str) -> str:
    s = sanitize_copilot_markdown(str(raw or ""))
    s = _WELCOME_VENDOR_RE.sub("", s)
    s = re.sub(r"[\r\n]+", " ", s)
    s = re.sub(r"\s{2,}", " ", s)
    s = re.sub(r"\s+([,.;:!?])", r"\1", s)
    s = re.sub(r"^[\s,;:.\-]+", "", s).strip()
    return s


def _clean_lead(raw: str, display_name: str, fallback: str) -> str:
    s = _scrub_welcome_text(raw)
    if display_name:
        dn_esc = re.escape(display_name.strip())
        s = re.sub(rf"[,\s]*{dn_esc}[!.\s]*$", "", s, flags=re.IGNORECASE).strip()
    s = s[:52].strip()
    if not s or len(s) < 3:
        return fallback
    return s


def _build_deterministic_welcome(snapshot: Dict[str, Any], rotation_idx: int = 0) -> Dict[str, Any]:
    role = str(snapshot.get("role") or "teacher")
    is_admin = role == "admin"
    bucket = str(snapshot.get("time_bucket") or "morning")
    leads = _TIME_GREETINGS.get(bucket) or _TIME_GREETINGS["morning"]
    greeting_lead = leads[rotation_idx % len(leads)]
    greeting_name = _scrub_welcome_text(str(snapshot.get("display_name") or "")) or ("Administrator" if is_admin else "Teacher")

    page_type = str(snapshot.get("page_type") or "dashboard")
    cur_exam = str(snapshot.get("current_exam_name") or "").strip()
    _tech_re = re.compile(r"^(?:ce_|test_|tmp_|debug_|sample_)", re.IGNORECASE)
    raw_empty = [str(s or "").strip() for s in (snapshot.get("empty_exams") or []) if str(s or "").strip()]
    raw_active = [str(s or "").strip() for s in (snapshot.get("active_exam_names") or []) if str(s or "").strip()]
    raw_unrel = [str(s or "").strip() for s in (snapshot.get("unreleased_exams") or []) if str(s or "").strip()]
    has_real_any = any(not _tech_re.match(n) for n in (raw_empty + raw_active + raw_unrel))
    empty_exams = [n for n in raw_empty if not _tech_re.match(n)] if has_real_any else raw_empty
    active_names = [n for n in raw_active if not _tech_re.match(n)] if has_real_any else raw_active
    unreleased = [n for n in raw_unrel if not _tech_re.match(n)] if has_real_any else raw_unrel
    subjects = list(snapshot.get("subjects") or [])
    classes = list(snapshot.get("assigned_classes") or [])
    live_cnt = int(snapshot.get("live_attempts_count") or 0)
    pending_cnt = int(snapshot.get("pending_approvals_count") or 0) if is_admin else 0

    starters: List[Dict[str, str]] = []
    seen_labels = set()

    def _add(icon: str, label: str, prompt: str) -> None:
        ic = icon if icon in _ALLOWED_ICON_SET else "spark"
        lbl = _scrub_welcome_text(label)[:46]
        prm = _scrub_welcome_text(prompt)[:160]
        if not lbl or not prm:
            return
        if not is_admin and (_ADMIN_ONLY_FOLLOWUP_RE.search(lbl) or _ADMIN_ONLY_FOLLOWUP_RE.search(prm)):
            return
        if is_admin and is_admin_forbidden_suggestion(lbl, prm):
            return
        key = lbl.lower()
        if key in seen_labels:
            return
        seen_labels.add(key)
        starters.append({"icon": ic, "label": lbl, "prompt": prm})

    cur_student = str(snapshot.get("current_student_name") or snapshot.get("page_student_name") or "").strip()
    cur_class = str(snapshot.get("current_class") or snapshot.get("page_class") or "").strip()

    if is_admin:
        # Dedicated School Administrator & Principal Executive Starters (ZERO Teacher classroom/regular-exam authoring!)
        if page_type == "common_entrance":
            _add("chart", "Common Entrance overview", "List all Common Entrance exams and candidate pass rates")
            _add("users", "CE teacher permissions", "List teachers delegated to Common Entrance exams")
            _add("spark", "Simulate admission cutoff", "Simulate a 50% vs 60% vs 70% Common Entrance admission cutoff")
            _add("edit", "Create Common Entrance exam", "Create a new Common Entrance exam for JSS 1")
        elif page_type == "teachers":
            _add("users", "Teacher workload & classes", "Show teacher workload and assigned classes across the school")
            _add("layers", "Curriculum coverage matrix", "Analyze class and teacher curriculum coverage across all classes")
            _add("edit", "Add a new teacher", "Create a new teacher account")
            _add("shield", "School operations audit", "Run a 360-degree school operations and readiness audit")
        elif page_type in ("students", "pending_students"):
            _add("users", "Pending student approvals", "Show pending student registrations ready for approval")
            _add("edit", "Bulk-register students", "Help me bulk-register new students into a class")
            _add("bolt", "Promote a class", "Promote students in SS 1 to SS 2")
            _add("chart", "Find at-risk students", "Find students scoring below 50% across all classes")
        elif page_type == "school_settings":
            _add("layers", "Registered subject catalog", "List all registered school subjects and department coverage")
            _add("chart", "App usage insights", "Show the school feature usage insights report for the last 30 days")
            _add("bolt", "Term rollover wizard", "Prepare our end-of-term rollover plan")
            _add("check", "Check grading scales", "Show the active school grading scale and available presets")
        elif page_type in ("exam_results", "results", "school_analytics", "class_analytics", "exam_analytics", "analytics"):
            _add("spark", "Principal executive digest", "Give me the Principal executive digest")
            _add("chart", "App usage insights", "Show the school feature usage insights report for the last 30 days")
            _add("layers", "Print class broadsheet", f"Export a printable class master broadsheet for {cur_class or (classes[0] if classes else 'SS 1')}")
            if unreleased:
                _add("bolt", f"Release {unreleased[0][:24]} results", f"Release results for {unreleased[0]}")
            else:
                _add("shield", "Exam integrity forensics", f"Run exam integrity forensics on {cur_exam}" if cur_exam else "Compare exam performance across all classes")
        elif page_type == "live_support":
            _add("clock", "Live exam & CE hall radar", "Show all live exam attempts, paused timers, and Common Entrance candidates in progress")
            _add("shield", "Check integrity warnings", "Show recent warning logs across active exams")
            _add("bolt", "Manage active exams", "List currently active regular and Common Entrance exams")
            _add("chart", "Executive daily briefing", "Give me today's school-wide daily briefing")
        elif page_type == "logs":
            _add("shield", "Recent admin audit logs", "Show the latest administrative audit log entries")
            _add("clock", "Integrity warning logs", "Show recent anti-cheat warning logs across exams")
            _add("check", "Database & cloud health", "Check database health and Online Cloud Portal sync status")
            _add("chart", "App usage insights", "Show the school feature usage insights report for the last 30 days")

        if pending_cnt > 0:
            _add("users", f"Review {pending_cnt} pending approval{'s' if pending_cnt != 1 else ''}", "Show pending student registrations ready for approval")
        if live_cnt > 0:
            _add("clock", f"Monitor {live_cnt} live attempt{'s' if live_cnt != 1 else ''}", "Check live in-progress exam attempts and any paused students")
        if unreleased:
            ex_u = unreleased[0]
            short_u = ex_u if len(ex_u) <= 20 else ex_u[:17].rstrip() + "..."
            _add("bolt", f"Release {short_u} results", f"Release results for {ex_u}")
        if empty_exams:
            ex_e = empty_exams[0]
            short_e = ex_e if len(ex_e) <= 20 else ex_e[:17].rstrip() + "..."
            _add("shield", f"Audit empty exam {short_e}", f"Run a pre-exam readiness check on {ex_e}")

        _add("shield", "School operations audit", "Run a 360-degree school operations and readiness audit")
        _add("chart", "App usage insights", "Show the school feature usage insights report for the last 30 days")
        _add("layers", "Subject catalog & courses", "List all registered school subjects and department coverage")
        _add("edit", "Common Entrance studio", "List all Common Entrance exams and candidate pass rates")
    else:
        # Subject & Form Teacher Starters
        if page_type in ("exam_questions", "questions"):
            ex_ref = cur_exam or "this exam"
            _add("check", f"Audit {ex_ref[:26]}", f"Audit answer keys and formatting in {ex_ref}")
            _add("edit", "Remove explanations", f"Remove explanations from all questions in {ex_ref}")
            _add("spark", "Draft 5 new MCQs", f"Generate 5 original multiple-choice questions for {ex_ref}")
            _add("layers", "Export printable paper", f"Export printable exam paper for {ex_ref}")
        elif page_type in ("import", "import_exam"):
            _add("check", "Verify staged answer keys", "Check all staged questions for answer accuracy and formatting")
            _add("layers", "Fix math and LaTeX", "Clean up math formulas with KaTeX across all staged questions")
            _add("edit", "Strip numbering", "Remove manual numbering prefixes from all staged questions")
            _add("spark", "Draft 5 extra questions", "Generate 5 additional MCQs matching these staged questions")
        elif page_type in ("exam_results", "results"):
            ex_ref = cur_exam or "my latest exam"
            _add("shield", "Run Item Doctor", f"/doctor on {ex_ref}")
            _add("edit", "Draft report remarks", f"/remarks for top and struggling students in {ex_ref}")
            _add("layers", "Export marking scheme", f"Export printable exam paper with marking scheme for {ex_ref}")
            if unreleased:
                _add("bolt", f"Release {unreleased[0][:24]} results", f"Release results for {unreleased[0]}")
            else:
                _add("users", "Find at-risk students", f"Find students who scored below 50% in {ex_ref}")
        elif page_type in ("exam_analytics", "analytics"):
            ex_ref = cur_exam or "my latest exam"
            _add("shield", "Diagnose weak items", f"/doctor on {ex_ref}")
            _add("chart", "Hardest exam questions", f"Which questions were missed most in {ex_ref}?")
            _add("users", "Find at-risk students", "Find students who scored below 50% or had integrity warnings")
            _add("spark", "Compare class averages", "Compare class average scores across my exams")
        elif page_type == "live_support":
            _add("clock", "Check paused & live exams", "Show all live in-progress exam attempts, paused timers, and resume requests")
            _add("shield", "Check integrity warnings", "Show recent warning logs across active exams")
            _add("bolt", "Manage active exams", "List currently active exams and live student counts")
            _add("chart", "Today's briefing", "Give me today's daily briefing")
        elif page_type == "student_profile":
            st_ref = cur_student or "this student"
            _add("edit", "Draft report-card remark", f"/remarks for {st_ref}")
            _add("chart", "Analyze score trend", f"Summarize exam performance and weak topics for {st_ref}")
            _add("spark", "Draft remediation quiz", f"Generate 5 targeted practice questions for {st_ref}'s weakest topics")
            _add("users", "Compare class average", "Compare class average scores across my exams")
        elif page_type == "exam_settings":
            ex_ref = cur_exam or "this exam"
            _add("shield", "Run readiness audit", f"Run a pre-exam readiness check on {ex_ref}")
            _add("layers", "Build Bloom's blueprint", f"/blueprint for {ex_ref}")
            _add("edit", "Manage sections", f"Show sections for {ex_ref}")
            _add("bolt", "Duplicate exam", f"Duplicate {ex_ref} for a makeup session")
        elif page_type == "class_analytics":
            cls_ref = cur_class or (classes[0] if classes else "my class")
            _add("chart", f"Summarize {cls_ref[:22]}", f"Show class analytics for {cls_ref}")
            _add("users", "Find at-risk students", f"Find students scoring below 50% in {cls_ref}")
            _add("spark", "Compare all classes", "Compare exam performance across classes")
            _add("edit", "Draft class remarks", f"/remarks for students in {cls_ref}")

        if live_cnt > 0:
            _add("clock", f"Monitor {live_cnt} live attempt{'s' if live_cnt != 1 else ''}", "Check live in-progress exam attempts and any paused students")
        if empty_exams:
            ex0 = empty_exams[0]
            short_ex = ex0 if len(ex0) <= 22 else ex0[:19].rstrip() + "..."
            _add("edit", f"Add questions to {short_ex}", f"Generate 5 original multiple-choice questions for {ex0}")
        if unreleased:
            ex_u = unreleased[0]
            short_u = ex_u if len(ex_u) <= 20 else ex_u[:17].rstrip() + "..."
            _add("bolt", f"Release {short_u} results", f"Release results for {ex_u}")
        if active_names:
            ex_a = active_names[0]
            short_a = ex_a if len(ex_a) <= 22 else ex_a[:19].rstrip() + "..."
            _add("shield", f"Check {short_a} status", f"Summarize live attempts and results for {ex_a}")

        subj = subjects[0] if subjects else ""
        cls = classes[0] if classes else ""
        if subj and cls:
            _add("spark", f"Draft {cls} {subj} quiz", f"Generate 5 multiple-choice questions on {subj} for {cls}")
        elif subj:
            _add("spark", f"Draft 5 {subj} MCQs", f"Generate 5 original {subj} multiple-choice questions")
        elif cls:
            _add("edit", f"Create exam for {cls}", f"Create a new 30-minute exam for {cls}")

        _add("chart", "My daily class briefing", "Give me my daily briefing for my assigned classes")
        _add("users", "Find at-risk students", "Find at-risk students in my classes who need support")
        _add("shield", "Audit exam readiness", "Check which of my exams need questions or fixes before going live")
        _add("bolt", "Manage my exams", "Show my exams and which ones are currently active")

    return {
        "ok": True,
        "greeting_lead": greeting_lead,
        "greeting_name": greeting_name,
        "starters": starters[:4],
        "source": "local",
        "cached": False,
    }


def _call_welcome_ai(snapshot: Dict[str, Any], ai_ctx: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Call BYOK directly or relay sanitized snapshot to Cloud Lease /api/v1/ai/copilot-welcome (4.5s timeout)."""
    provider = str(ai_ctx.get("byok_provider") or "").strip().lower()
    api_key = str(ai_ctx.get("byok_key") or "").strip()
    model_override = str(ai_ctx.get("byok_model") or "").strip()
    lease_b64 = str(ai_ctx.get("lease_b64") or "").strip()
    cloud_bearer = str(ai_ctx.get("cloud_bearer") or "").strip()

    user_msg = "Personalize the greeting and 4 starters for this live workspace snapshot:\n" + json.dumps(
        snapshot, ensure_ascii=False
    )

    if provider and api_key:
        try:
            if provider == "gemini":
                m = model_override or AI_PROVIDER_DEFAULTS["gemini"]["text_model"]
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent"
                resp = _http_post_json(
                    url,
                    {
                        "system_instruction": {"parts": [{"text": _WELCOME_SYSTEM_PROMPT}]},
                        "contents": [{"role": "user", "parts": [{"text": user_msg}]}],
                        "generationConfig": {
                            "temperature": 0.6,
                            "maxOutputTokens": 320,
                            "responseMimeType": "application/json",
                        },
                    },
                    headers={"x-goog-api-key": api_key},
                    timeout=_AI_TIMEOUT_SEC,
                )
                parts = (resp.get("candidates") or [{}])[0].get("content", {}).get("parts", [])
                raw = "".join(str(p.get("text") or "") for p in parts if isinstance(p, dict))
                parsed_byok = _parse_welcome_json(raw)
                if parsed_byok:
                    return parsed_byok

            endpoints = {
                "nvidia": "https://integrate.api.nvidia.com/v1/chat/completions",
                "groq": "https://api.groq.com/openai/v1/chat/completions",
                "openrouter": "https://openrouter.ai/api/v1/chat/completions",
            }
            if provider in endpoints:
                raw_m = model_override or AI_PROVIDER_DEFAULTS.get(provider, {}).get("text_model", "")
                cand_m = normalize_nvidia_model(raw_m, has_vision=False) if provider == "nvidia" else raw_m
                headers = {"Authorization": f"Bearer {api_key}"}
                if provider == "openrouter":
                    headers["HTTP-Referer"] = "https://cognitara.net"
                    headers["X-Title"] = "CogniTara Copilot"
                payload: Dict[str, Any] = {
                    "model": cand_m,
                    "messages": [
                        {"role": "system", "content": _WELCOME_SYSTEM_PROMPT},
                        {"role": "user", "content": user_msg},
                    ],
                    "temperature": 0.6,
                    "max_tokens": 320,
                }
                if provider == "nvidia":
                    payload["chat_template_kwargs"] = {"enable_thinking": False}
                resp = _http_post_json(endpoints[provider], payload, headers=headers, timeout=_AI_TIMEOUT_SEC)
                choices = resp.get("choices") or []
                raw = str((choices[0].get("message") or {}).get("content") or "") if choices else ""
                parsed_byok = _parse_welcome_json(raw)
                if parsed_byok:
                    return parsed_byok
        except Exception:
            if not (lease_b64 or cloud_bearer):
                raise

    if lease_b64 or cloud_bearer:
        from cognitara.services.document_parser import post_cloud_ai_json

        resp = post_cloud_ai_json(
            ai_ctx,
            "/api/v1/ai/copilot-welcome",
            {"snapshot": snapshot},
            timeout=_AI_TIMEOUT_SEC,
        )
        if isinstance(resp, dict) and resp.get("ok") and resp.get("starters"):
            return {
                "greeting_lead": resp.get("greeting_lead"),
                "starters": resp.get("starters"),
            }
    return None


def _parse_welcome_json(raw: str) -> Optional[Dict[str, Any]]:
    txt = re.sub(r"<think>[\s\S]*?</think>", "", str(raw or ""), flags=re.IGNORECASE).strip()
    m = re.search(r"\{[\s\S]*\}", txt)
    if not m:
        return None
    try:
        obj = json.loads(m.group(0))
        return obj if isinstance(obj, dict) else None
    except Exception:
        return None


def _sanitize_ai_welcome(raw_ai: Dict[str, Any], snapshot: Dict[str, Any], fallback: Dict[str, Any]) -> Dict[str, Any]:
    is_admin = snapshot.get("role") == "admin"
    display_name = str(snapshot.get("display_name") or fallback["greeting_name"])
    lead = _clean_lead(str(raw_ai.get("greeting_lead") or ""), display_name, fallback["greeting_lead"])

    cleaned: List[Dict[str, str]] = []
    seen = set()
    raw_starters = raw_ai.get("starters") if isinstance(raw_ai.get("starters"), list) else []
    for item in raw_starters:
        if not isinstance(item, dict):
            continue
        icon = str(item.get("icon") or "spark").strip().lower()
        if icon not in _ALLOWED_ICON_SET:
            icon = "spark"
        lbl = _scrub_welcome_text(str(item.get("label") or ""))[:46]
        prm = _scrub_welcome_text(str(item.get("prompt") or lbl))[:160]
        if not lbl or len(lbl) < 3 or not prm:
            continue
        if not is_admin and (_ADMIN_ONLY_FOLLOWUP_RE.search(lbl) or _ADMIN_ONLY_FOLLOWUP_RE.search(prm)):
            continue
        if is_admin and is_admin_forbidden_suggestion(lbl, prm):
            continue
        key = lbl.lower()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append({"icon": icon, "label": lbl, "prompt": prm})
        if len(cleaned) >= 4:
            break

    ai_count = len(cleaned)
    # Top up to at least 3 starters from deterministic live-state fallback if AI returned fewer
    for fb_s in fallback["starters"]:
        if len(cleaned) >= 3:
            break
        if fb_s["label"].lower() not in seen:
            seen.add(fb_s["label"].lower())
            cleaned.append(fb_s)

    return {
        "ok": True,
        "greeting_lead": lead,
        "greeting_name": display_name,
        "starters": cleaned[:4],
        "ai_count": ai_count,
        "source": "ai",
        "cached": False,
    }


def build_welcome_payload(
    conn: sqlite3.Connection,
    actor: ActorContext,
    *,
    local_hour: int,
    page_type: str = "dashboard",
    exam_id: Optional[int] = None,
    force_refresh: bool = False,
    ai_ctx: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Build cached, page-aware, time-of-day personalized welcome payload (AI + deterministic fallback)."""
    snapshot = _collect_live_snapshot(conn, actor, local_hour=local_hour, page_type=page_type, exam_id=exam_id)
    from cognitara.services.copilot_memory import actor_controls
    controls = actor_controls(conn, actor)
    if not controls["allow_recall"] or not controls["allow_recent_context"]:
        snapshot["recent_thread_titles"] = []
    actor_key = f"{actor.role}:{actor.user_id}"
    fp = _state_fingerprint(snapshot)
    cache_key = f"{actor_key}:{fp}"
    now = time.monotonic()

    if len(_WELCOME_CACHE) > 500:
        expired = [k for k, v in _WELCOME_CACHE.items() if float(v.get("expires_at") or 0) <= now]
        for k in expired:
            _WELCOME_CACHE.pop(k, None)

    cached_entry = _WELCOME_CACHE.get(cache_key)
    if cached_entry and float(cached_entry.get("expires_at") or 0) > now:
        if not force_refresh:
            out = dict(cached_entry["payload"])
            out["cached"] = True
            return out
        last_ts = _LAST_AI_REFRESH_TS.get(actor_key, 0.0)
        if now - last_ts < _REFRESH_THROTTLE_SEC:
            # Within 90s refresh throttle: rotate greeting lead gently without burning AI quota
            _ROTATION_COUNTER[actor_key] += 1
            leads = _TIME_GREETINGS.get(snapshot["time_bucket"]) or _TIME_GREETINGS["morning"]
            out = dict(cached_entry["payload"])
            out["greeting_lead"] = leads[_ROTATION_COUNTER[actor_key] % len(leads)]
            out["cached"] = True
            return out

    rot = _ROTATION_COUNTER[actor_key]
    if force_refresh:
        rot += 1
        _ROTATION_COUNTER[actor_key] = rot
    fallback = _build_deterministic_welcome(snapshot, rotation_idx=rot)

    ctx_ai = ai_ctx or {}
    has_ai_route = bool(
        (ctx_ai.get("byok_provider") and ctx_ai.get("byok_key"))
        or ctx_ai.get("lease_b64")
        or ctx_ai.get("cloud_bearer")
    )
    result = fallback
    if has_ai_route and _allow_welcome_ai_quota(actor_key):
        _LAST_AI_REFRESH_TS[actor_key] = now
        try:
            raw_ai = _call_welcome_ai(snapshot, ctx_ai)
            if isinstance(raw_ai, dict) and (raw_ai.get("greeting_lead") or raw_ai.get("starters")):
                result = _sanitize_ai_welcome(raw_ai, snapshot, fallback)
        except Exception:
            result = fallback
    else:
        _LAST_AI_REFRESH_TS[actor_key] = now

    _WELCOME_CACHE[cache_key] = {
        "expires_at": now + _CACHE_TTL_SEC,
        "payload": dict(result),
    }
    return result
