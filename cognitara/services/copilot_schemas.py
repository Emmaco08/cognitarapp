"""
CogniTara Copilot Harness v2 - Shared Read Tool & Write Action Schemas,
Full-App Knowledge Base, Native Tool Declarations, Anti-Narration Guard,
and Guaranteed Role-Safe Follow-Up Synthesizer.

Mirrored 1-to-1 in TypeScript at `web/lib/copilot-schemas.ts`.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Sequence, Tuple

ADMIN_ONLY_CAPABILITY_SUMMARY: Tuple[str, ...] = (
    "Viewing school-wide totals across classes you are not assigned to",
    "Listing all teachers or inspecting teacher workload across the school",
    "Viewing or approving/rejecting pending student registrations",
    "Creating, editing, promoting, or resetting passwords for students or teachers",
    "Adding or deleting school classes",
    "Changing school settings (school name, term, session, result release policy, max warnings)",
    "Toggling Online Cloud Portal access flags",
    "Deactivating or reactivating exams, resetting completed student attempts, or clearing warning logs",
    "Viewing school administrative audit logs",
    "Accessing or editing another teacher's exams",
)

READ_TOOL_SCHEMAS: Dict[str, Dict[str, Any]] = {
    "get_daily_briefing": {
        "roles": ("admin", "teacher"),
        "label": "Preparing your daily briefing...",
        "description": (
            "Single-call executive summary tailored to your role: active and inactive exams, live exam attempts, "
            "pending resume requests, recent warnings, unreleased graded exams, at-risk student count, "
            "and for admins: pending student approvals and Online Portal status."
        ),
        "parameters": {"type": "object", "properties": {}},
    },
    "get_school_overview": {
        "roles": ("admin", "teacher"),
        "label": "Checking school overview...",
        "description": (
            "Counts of exams, approved students, completed and live attempts, average score, and recent warnings. "
            "For teachers this is strictly scoped to their assigned classes and exams (not school-wide)."
        ),
        "parameters": {"type": "object", "properties": {}},
    },
    "list_exams": {
        "roles": ("admin", "teacher"),
        "label": "Listing exams...",
        "description": (
            "Lists accessible exams with id, name, class, subject_tag, duration, active, deactivated, "
            "results_released, question_count, completed_attempts, avg_score_pct, and sections[]."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "class_name": {"type": "string", "description": "Optional class filter, e.g. 'Grade 11' or 'SS 2'."},
                "query": {"type": "string", "description": "Optional search keyword matching exam name or subject."},
                "active_only": {"type": "boolean", "description": "If true, return only active exams."},
                "inactive_only": {"type": "boolean", "description": "If true, return only inactive (not active, not deactivated) exams."},
            },
        },
    },
    "get_exam_sections": {
        "roles": ("admin", "teacher"),
        "label": "Checking exam sections...",
        "description": "Lists sections for an exam with id, name, active status, question count, questions_to_show, and randomize flag.",
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Numeric exam ID."},
                "exam_name": {"type": "string", "description": "Exam title if exam_id is unknown."},
            },
        },
    },
    "get_exam_readiness_audit": {
        "roles": ("admin", "teacher"),
        "label": "Auditing exam readiness...",
        "description": (
            "Pre-exam health check scanning question count, empty sections, missing options or answers, "
            "duplicate question stems, time-per-question pacing, enrolled class students, and active status."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Numeric exam ID."},
                "exam_name": {"type": "string", "description": "Exam title if exam_id is unknown."},
            },
        },
    },
    "get_exam_results_summary": {
        "roles": ("admin", "teacher"),
        "label": "Checking exam results...",
        "description": "Exam-level stats: attempt count, average, median, high, low, pass rate, grade distribution, top 5 and struggling 5 students.",
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Numeric exam ID."},
                "exam_name": {"type": "string", "description": "Exam title if exam_id is unknown."},
            },
        },
    },
    "get_exam_item_difficulty": {
        "roles": ("admin", "teacher"),
        "label": "Analyzing per-question difficulty...",
        "description": "Per-question accuracy, wrong rate, and most common wrong option sorted hardest-first or easiest-first.",
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Numeric exam ID."},
                "exam_name": {"type": "string", "description": "Exam title if exam_id is unknown."},
                "order": {"type": "string", "enum": ["hardest", "easiest"], "description": "Sort order (default 'hardest')."},
            },
        },
    },
    "get_exam_questions": {
        "roles": ("admin", "teacher"),
        "label": "Reading exam questions...",
        "description": "Loads questions, options A-D, correct answer letter, and explanations for an exam or section.",
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Numeric exam ID."},
                "exam_name": {"type": "string", "description": "Exam title if exam_id is unknown."},
                "section_id": {"type": "integer", "description": "Optional section ID."},
                "limit": {"type": "integer", "description": "Max questions to load (1-30, default 30)."},
            },
        },
    },
    "search_students": {
        "roles": ("admin", "teacher"),
        "label": "Searching students...",
        "description": "Searches accessible students by name/username query, class_name, or status.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Student name or username fragment."},
                "class_name": {"type": "string", "description": "Class filter."},
                "status": {"type": "string", "description": "Optional status filter (e.g. 'approved')."},
            },
        },
    },
    "get_student_performance": {
        "roles": ("admin", "teacher"),
        "label": "Checking student performance...",
        "description": "Detailed exam history, average vs class average, best/lowest score, and warnings for one student.",
        "parameters": {
            "type": "object",
            "properties": {
                "student_id": {"type": "integer", "description": "Numeric student ID."},
                "student_name": {"type": "string", "description": "Student full name or username."},
            },
        },
    },
    "get_student_progression": {
        "roles": ("admin", "teacher"),
        "label": "Analyzing student progression...",
        "description": "Chronological score trajectory (improving, steady, declining) for one student or top movers in a class.",
        "parameters": {
            "type": "object",
            "properties": {
                "student_id": {"type": "integer", "description": "Optional numeric student ID."},
                "student_name": {"type": "string", "description": "Optional student name or username."},
                "class_name": {"type": "string", "description": "Optional class name for class-wide progression."},
            },
        },
    },
    "get_at_risk_students": {
        "roles": ("admin", "teacher"),
        "label": "Finding at-risk students...",
        "description": "Finds struggling students scoring below threshold_pct (default 50%) or with >= 3 integrity warnings across accessible exams/classes.",
        "parameters": {
            "type": "object",
            "properties": {
                "class_name": {"type": "string", "description": "Optional class filter."},
                "exam_id": {"type": "integer", "description": "Optional exam ID filter."},
                "exam_name": {"type": "string", "description": "Optional exam title filter."},
                "threshold_pct": {"type": "number", "description": "Pass percentage threshold (default 50)."},
            },
        },
    },
    "get_class_analytics": {
        "roles": ("admin", "teacher"),
        "label": "Analyzing class performance...",
        "description": "Class-level average score, pass rate, and weakest exams.",
        "parameters": {
            "type": "object",
            "properties": {
                "class_name": {"type": "string", "description": "Optional class filter."},
            },
        },
    },
    "compare_classes": {
        "roles": ("admin", "teacher"),
        "label": "Comparing classes...",
        "description": "Compares average score, pass rate, and attempt counts across accessible classes.",
        "parameters": {"type": "object", "properties": {}},
    },
    "get_live_attempts": {
        "roles": ("admin", "teacher"),
        "label": "Checking live exam attempts...",
        "description": "Lists currently in-progress or paused student exam attempts, remaining seconds, warnings, and pending resume requests.",
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Optional exam ID filter."},
                "exam_name": {"type": "string", "description": "Optional exam name filter."},
                "paused_only": {"type": "boolean", "description": "If true, return only paused attempts."},
                "resume_requested_only": {"type": "boolean", "description": "If true, return only attempts requesting resume."},
            },
        },
    },
    "get_warning_logs": {
        "roles": ("admin", "teacher"),
        "label": "Reviewing integrity warning logs...",
        "description": "Recent anti-cheat integrity warnings across accessible exams.",
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Optional exam ID."},
                "exam_name": {"type": "string", "description": "Optional exam title."},
                "student_name": {"type": "string", "description": "Optional student name fragment."},
                "limit": {"type": "integer", "description": "Max warning entries (1-30, default 20)."},
            },
        },
    },
    "get_school_settings": {
        "roles": ("admin", "teacher"),
        "label": "Checking school settings...",
        "description": (
            "Reads non-secret school calendar and policy settings (school_name, current_term, academic_session, "
            "allow_teacher_release, allow_student_review; admins also see classes, default_result_visibility, "
            "max_warnings, anti_cheating_profile, and online portal flags)."
        ),
        "parameters": {"type": "object", "properties": {}},
    },
    "list_pending_students": {
        "roles": ("admin",),
        "label": "Checking pending student approvals...",
        "description": "Admin-only: lists pending student registrations awaiting approval.",
        "parameters": {
            "type": "object",
            "properties": {
                "class_name": {"type": "string", "description": "Optional class filter."},
            },
        },
    },
    "list_teachers": {
        "roles": ("admin",),
        "label": "Checking teachers directory...",
        "description": "Admin-only: lists all teachers, assigned classes, form class, and exam counts.",
        "parameters": {"type": "object", "properties": {}},
    },
    "get_teacher_workload": {
        "roles": ("admin",),
        "label": "Analyzing teacher workload...",
        "description": "Admin-only: summarizes exams created, active exams, total questions authored, and graded attempts per teacher.",
        "parameters": {"type": "object", "properties": {}},
    },
    "get_audit_logs": {
        "roles": ("admin",),
        "label": "Checking audit logs...",
        "description": "Admin-only: lists recent administrative audit log entries.",
        "parameters": {
            "type": "object",
            "properties": {
                "limit": {"type": "integer", "description": "Max log rows (1-30, default 20)."},
            },
        },
    },
    "get_exam_item_doctor": {
        "roles": ("admin", "teacher"),
        "label": "Running Psychometric Item & Distractor Doctor...",
        "description": (
            "Psychometric item analysis for a graded exam: computes per-question accuracy, top-vs-bottom quartile "
            "discrimination index, A/B/C/D distractor selection breakdown, dead distractors (0% chosen when attempts >= 5), "
            "broken/miskeyed questions, and too-easy giveaway items."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Target exam ID."},
                "exam_name": {"type": "string", "description": "Target exam title if ID is unknown."},
            },
        },
    },
    "export_exam_paper": {
        "roles": ("admin", "teacher"),
        "label": "Preparing printable exam paper...",
        "description": (
            "Loads an accessible exam's real sections, questions, options, and answer keys to build a 1-click "
            "Printable Exam Paper & Marking Scheme card with KaTeX math support."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Target exam ID."},
                "exam_name": {"type": "string", "description": "Target exam title if ID is unknown."},
                "include_answers": {"type": "boolean", "description": "Set true if the teacher specifically asked for the marking scheme / answer key."},
            },
        },
    },
    "save_user_memory": {
        "roles": ("admin", "teacher"),
        "label": "Saving preference to memory...",
        "description": (
            "Saves a standing cross-chat user preference to Permanent Memory (private to this teacher/admin) when they "
            "express an ongoing rule like 'never add explanations', 'my exams are always 45 minutes', or 'use WAEC objective style'. "
            "No confirmation card required."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "category": {
                    "type": "string",
                    "enum": ["question_style", "exam_defaults", "tone_format", "teaching_profile", "general"],
                    "description": "Category for the standing preference.",
                },
                "content": {
                    "type": "string",
                    "description": "Concise 3 to 180 character preference statement (no secrets or PII).",
                },
            },
            "required": ["category", "content"],
        },
    },
    "delete_user_memory": {
        "roles": ("admin", "teacher"),
        "label": "Updating saved memory...",
        "description": "Deletes a matching saved Permanent Memory preference when the user asks to forget or undo a standing rule.",
        "parameters": {
            "type": "object",
            "properties": {
                "query_or_id": {
                    "type": "string",
                    "description": "Memory ID or short keyword phrase matching the saved preference to remove.",
                },
            },
            "required": ["query_or_id"],
        },
    },
    "list_ce_exams": {
        "roles": ("admin",),
        "platform": "offline",
        "label": "Checking Common Entrance exams...",
        "description": "Admin-only (Offline Studio): lists Common Entrance exams with candidate, attempt, section, and question counts.",
        "parameters": {"type": "object", "properties": {}},
    },
    "get_ce_exam_summary": {
        "roles": ("admin",),
        "platform": "offline",
        "label": "Analyzing Common Entrance exam...",
        "description": "Admin-only (Offline Studio): detailed summary, pass rate, top/struggling candidates, and section breakdown for a Common Entrance exam.",
        "parameters": {
            "type": "object",
            "properties": {
                "ce_exam_id": {"type": "integer", "description": "Common Entrance exam ID."},
                "ce_exam_name": {"type": "string", "description": "Common Entrance exam title if ID is unknown."},
            },
        },
    },
}

WRITE_ACTION_SCHEMAS: Dict[str, Dict[str, Any]] = {
    "toggle_exam_active": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Start or stop a single exam. Params: {exam_id or exam_name, active: true|false}.",
        "params_doc": "{exam_id?: int, exam_name?: str, active: bool}",
    },
    "bulk_toggle_exams": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Start or stop multiple accessible exams at once (max 30). Params: {active: true|false, exam_ids?: int[], class_name?: str, scope?: 'all_inactive'|'all_active'|'all'}.",
        "params_doc": "{active: bool, exam_ids?: int[], class_name?: str, scope?: 'all_inactive'|'all_active'|'all'}",
    },
    "toggle_result_release": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Release or hide student results for one exam (teachers require allow_teacher_release). Params: {exam_id or exam_name, released: true|false}.",
        "params_doc": "{exam_id?: int, exam_name?: str, released: bool}",
    },
    "bulk_release_results": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Release or hide results across multiple accessible exams or a class. Params: {released: true|false, exam_ids?: int[], class_name?: str, scope?: 'all_unreleased'|'all_released'|'all'}.",
        "params_doc": "{released: bool, exam_ids?: int[], class_name?: str, scope?: 'all_unreleased'|'all_released'|'all'}",
    },
    "create_exam": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Create a new inactive exam with Section A. Params: {name, class_name, duration?: int, subject_tag?: str, specialisation?: str, calculator_type?: 'none'|'simple'|'advanced', max_warnings?: int}.",
        "params_doc": "{name: str, class_name: str, duration?: int, subject_tag?: str, specialisation?: str, calculator_type?: str, max_warnings?: int}",
    },
    "duplicate_exam": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Clone an existing exam, its sections, and all questions into a new exam. Params: {source_exam_id or source_exam_name, new_name, target_class?: str}.",
        "params_doc": "{source_exam_id?: int, source_exam_name?: str, new_name: str, target_class?: str}",
    },
    "update_exam_settings": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Update an exam's name, duration (5-360 min), calculator_type ('none'|'simple'|'advanced'), max_warnings (1-20), subject_tag, or specialisation.",
        "params_doc": "{exam_id?: int, exam_name?: str, name?: str, duration?: int, calculator_type?: str, max_warnings?: int, subject_tag?: str, specialisation?: str}",
    },
    "add_exam_section": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Add a new section to an exam. Params: {exam_id or exam_name, section_name, questions_to_show?: int, randomize?: bool}.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_name: str, questions_to_show?: int, randomize?: bool}",
    },
    "toggle_section_active": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Enable or disable a section inside an exam. Params: {exam_id or exam_name, section_id or section_name, active: bool}.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, active: bool}",
    },
    "insert_questions_to_exam": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Insert validated MCQ questions into an exam section (used automatically by the Review Extracted/Generated Questions card).",
        "params_doc": "{exam_id?: int, section_id?: int, create_exam?: object, questions: array}",
    },
    "delete_exam": {
        "roles": ("admin", "teacher"),
        "reversible": False,
        "cautionary": True,
        "description": "Permanently delete an exam that has 0 student attempts (teachers can only delete exams they own). Params: {exam_id or exam_name}.",
        "params_doc": "{exam_id?: int, exam_name?: str}",
    },
    "pause_or_resume_attempt": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Pause or resume live student exam attempt(s). Params: {mode: 'pause'|'resume', attempt_id?, student_name?, exam_id?, exam_name?, all_live?: bool}.",
        "params_doc": "{mode: 'pause'|'resume', attempt_id?: int|str, student_name?: str, exam_id?: int, exam_name?: str, all_live?: bool}",
    },
    "extend_attempt_time": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Add or subtract minutes (-60..120, non-zero) on live student attempt(s). Params: {minutes: int, attempt_id?, student_name?, exam_id?, exam_name?}.",
        "params_doc": "{minutes: int, attempt_id?: int|str, student_name?: str, exam_id?: int, exam_name?: str}",
    },
    "reset_attempt_warnings": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Reset integrity warnings count to 0 on live attempt(s). Params: {attempt_id?, student_name?, exam_id?, exam_name?}.",
        "params_doc": "{attempt_id?: int|str, student_name?: str, exam_id?: int, exam_name?: str}",
    },
    "approve_resume_request": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Approve a paused student's unlock/resume request and resume their timer. Params: {attempt_id?, student_name?, exam_id?, exam_name?}.",
        "params_doc": "{attempt_id?: int|str, student_name?: str, exam_id?: int, exam_name?: str}",
    },
    "force_submit_attempt": {
        "roles": ("admin", "teacher"),
        "reversible": False,
        "cautionary": True,
        "description": "Force-submit and finalize live student attempt(s). Params: {attempt_id?, student_name?, exam_id?, exam_name?}.",
        "params_doc": "{attempt_id?: int|str, student_name?: str, exam_id?: int, exam_name?: str}",
    },
    "navigate": {
        "roles": ("admin", "teacher"),
        "reversible": False,
        "cautionary": False,
        "description": "Open a CogniTara page for the user (must match user's role; never /admin/* for teachers). Params: {href: '/teacher/...' or '/admin/...'}.",
        "params_doc": "{href: str}",
    },
    # Strictly Admin-only write actions
    "deactivate_exam": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": True,
        "description": "Admin-only: deactivate an exam with optional note (leaves live attempts untouched). Params: {exam_id or exam_name, note?: str}.",
        "params_doc": "{exam_id?: int, exam_name?: str, note?: str}",
    },
    "reactivate_exam": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: reactivate a previously deactivated exam. Params: {exam_id or exam_name}.",
        "params_doc": "{exam_id?: int, exam_name?: str}",
    },
    "approve_pending_students": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only: approve pending student registrations. Params: {approve_all?: bool, class_name?: str, pending_ids?: int[]}.",
        "params_doc": "{approve_all?: bool, class_name?: str, pending_ids?: int[]}",
    },
    "reject_pending_student": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only: reject and delete a pending registration. Params: {pending_id?: int, username?: str}.",
        "params_doc": "{pending_id?: int, username?: str}",
    },
    "reset_student_attempt": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only: delete a student's attempt on an exam so they can retake it. Params: {exam_id or exam_name, student_id or student_name}.",
        "params_doc": "{exam_id?: int, exam_name?: str, student_id?: int, student_name?: str}",
    },
    "add_class": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: add a new class level to school settings. Params: {class_name: str}.",
        "params_doc": "{class_name: str}",
    },
    "delete_class": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": True,
        "description": "Admin-only: remove an empty class level (blocked if any students are enrolled). Params: {class_name: str}.",
        "params_doc": "{class_name: str}",
    },
    "create_student": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: create an approved student account. Params: {full_name, username, class_name, email?: str, specialisation?: str}.",
        "params_doc": "{full_name: str, username: str, class_name: str, email?: str, specialisation?: str}",
    },
    "update_student": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: update a student's full_name, class_name, specialisation, or reset_password: true. Params: {student_id or student_name, ...}.",
        "params_doc": "{student_id?: int, student_name?: str, full_name?: str, class_name?: str, specialisation?: str, reset_password?: bool}",
    },
    "create_teacher": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: create a teacher account. Params: {full_name, username, teaching_classes?: str[], class_teacher_of?: str}.",
        "params_doc": "{full_name: str, username: str, teaching_classes?: str[], class_teacher_of?: str}",
    },
    "update_teacher": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: update a teacher's full_name, teaching_classes, class_teacher_of, or reset_password: true. Params: {teacher_id or teacher_name, ...}.",
        "params_doc": "{teacher_id?: int, teacher_name?: str, full_name?: str, teaching_classes?: str[], class_teacher_of?: str, reset_password?: bool}",
    },
    "promote_students": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": True,
        "description": "Admin-only: bulk promote approved students from one class to the next. Params: {from_class: str, to_class: str, student_ids?: int[]}.",
        "params_doc": "{from_class: str, to_class: str, student_ids?: int[]}",
    },
    "update_school_settings": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: update school_name, current_term, academic_session, allow_teacher_release, allow_student_review, default_result_visibility ('immediate'|'withheld'), or max_warnings (1-20).",
        "params_doc": "{school_name?: str, current_term?: str, academic_session?: str, allow_teacher_release?: bool, allow_student_review?: bool, default_result_visibility?: 'immediate'|'withheld', max_warnings?: int}",
    },
    "toggle_online_portal": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": True,
        "description": "Admin-only: enable or disable Online Portal access flags and portal notice. Params: {online_portal_enabled?, online_teachers_enabled?, online_students_enabled?, online_portal_notice?}.",
        "params_doc": "{online_portal_enabled?: bool, online_teachers_enabled?: bool, online_students_enabled?: bool, online_portal_notice?: str}",
    },
    "clear_warning_logs": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only: clear anti-cheat warning logs for a specific exam or all exams. Params: {exam_id?, exam_name?, all?: bool}.",
        "params_doc": "{exam_id?: int, exam_name?: str, all?: bool}",
    },
    "rename_exam_section": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Rename an existing exam section in place without adding a duplicate section or moving questions. Params: {exam_id or exam_name, section_id or section_name, new_name}.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, new_name: str}",
    },
    "update_exam_section": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": "Update an exam section's name, questions_to_show, randomize, section_order, or active state. Params: {exam_id or exam_name, section_id or section_name, new_name?, questions_to_show?, randomize?, section_order?, active?}.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, new_name?: str, questions_to_show?: int, randomize?: bool, section_order?: int, active?: bool}",
    },
    "delete_exam_section": {
        "roles": ("admin", "teacher"),
        "reversible": False,
        "cautionary": True,
        "description": "Delete a section from an exam (blocked if it is the only section or if the exam has student attempts; requires force_delete_questions: true if section still holds questions). Params: {exam_id or exam_name, section_id or section_name, force_delete_questions?: bool}.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, force_delete_questions?: bool}",
    },
    "bulk_edit_exam_questions": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": False,
        "description": (
            "Run deterministic bulk question edits across an exam or section from ANY page with instant Undo: "
            "operation in ['remove_explanations', 'shuffle_options', 'strip_numbering', 'mark_mandatory', 'unmark_mandatory', 'remove_duplicates']. "
            "Params: {exam_id or exam_name, operation, section_id?, section_name?}."
        ),
        "params_doc": "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, operation: 'remove_explanations'|'shuffle_options'|'strip_numbering'|'mark_mandatory'|'unmark_mandatory'|'remove_duplicates'}",
    },
    "delete_student": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only: delete a student account with 0 exam attempts (refuses if the student has recorded attempts so gradebook history stays safe). Params: {student_id?, student_name?, username?}.",
        "params_doc": "{student_id?: int, student_name?: str, username?: str}",
    },
    "delete_teacher": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only: delete a teacher account (refuses if they have live in-progress attempts; optionally reassigns owned exams to another teacher or unlinks them cleanly). Params: {teacher_id?, teacher_name?, username?, reassign_to_teacher_id?, reassign_to_teacher_name?}.",
        "params_doc": "{teacher_id?: int, teacher_name?: str, username?: str, reassign_to_teacher_id?: int, reassign_to_teacher_name?: str}",
    },
    "create_ce_exam": {
        "roles": ("admin",),
        "platform": "offline",
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (Offline Studio): create a Common Entrance exam with default Section A. Params: {name, target_class, duration?, passing_score?, description?}.",
        "params_doc": "{name: str, target_class: str, duration?: int, passing_score?: int, description?: str}",
    },
    "toggle_ce_exam_active": {
        "roles": ("admin",),
        "platform": "offline",
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (Offline Studio): start or stop a Common Entrance exam. Params: {ce_exam_id or ce_exam_name, active: bool}.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, active: bool}",
    },
    "rename_ce_section": {
        "roles": ("admin",),
        "platform": "offline",
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (Offline Studio): rename a Common Entrance exam section in place. Params: {ce_exam_id or ce_exam_name, section_id or section_name, new_name}.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, new_name: str}",
    },
}


def build_app_knowledge_block(role: str, platform: str = "offline") -> str:
    """Build the role- and platform-filtered CogniTara App Knowledge Map for the system prompt."""
    is_admin = role == "admin"
    is_online = str(platform or "").strip().lower() == "online"

    if is_admin:
        routes = (
            "- Dashboard: /admin\n"
            "- Exams Management: /admin/exams-management\n"
            "- Create Exam: /admin/add-exam\n"
            "- Results: /admin/results\n"
            "- School Analytics: /admin/school-analytics\n"
            "- Live Technical Support: /admin/support\n"
            "- Exam Attempts: /admin/exam-attempts\n"
            "- Pending Student Approvals: /admin/pending-students\n"
            "- Students Directory: /admin/students (Add: /admin/add-student)\n"
            "- Teachers Directory: /admin/teachers (Add: /admin/add-teacher)\n"
            "- School Settings: /admin/school-settings\n"
            "- Cloud & Online Portal Control: /admin/cloud\n"
            "- Audit Logs: /admin/audit-logs | Warning Logs: /admin/warning-logs"
            if is_online
            else "- Dashboard: /admin\n"
            "- Exams Management: /admin/exams-management\n"
            "- Create Exam: /admin/add_exam\n"
            "- Results: /admin/results\n"
            "- School Analytics: /admin/school-analytics\n"
            "- Live Technical Support: /admin/exam_technical_support\n"
            "- Exam Attempts: /admin/exam_attempts\n"
            "- Pending Student Approvals: /admin/pending_students\n"
            "- Students Directory: /admin/students (Add: /admin/add_student)\n"
            "- Teachers Directory: /admin/teachers (Add: /admin/add_teacher)\n"
            "- School Settings: /admin/school-settings\n"
            "- Common Entrance Portal: /admin/common-entrance\n"
            "- Audit Logs: /admin/logs | Warning Logs: /admin/warning_logs"
        )
        ce_note = (
            "- Common Entrance tables are Offline Studio only and are not hosted in Online Cloud Portal; say so politely if asked."
            if is_online
            else "- Common Entrance (Offline Studio Admin-only): you can inspect CE exams via list_ce_exams / get_ce_exam_summary and stage create_ce_exam, toggle_ce_exam_active, or rename_ce_section."
        )
        rbac_rules = (
            "ROLE PERMISSION BOUNDARY (SIGNED-IN AS SCHOOL ADMINISTRATOR):\n"
            "- You have full school-wide read access and confirmed write access across exams, students, teachers, "
            "classes, live invigilation, results, warnings, audit logs, and school settings.\n"
            "- Always propose changes through stage_action (never pretend a database write already happened before the user clicks Confirm).\n"
            f"{ce_note}"
        )
    else:
        routes = (
            "- Dashboard: /teacher\n"
            "- Exam Control Center: /teacher/exams-management\n"
            "- Create Exam: /teacher/create-exam\n"
            "- Smart Document Importer: /teacher/import-exam\n"
            "- Live Technical Support: /teacher/support\n"
            "- Class Analytics: /teacher/analytics\n"
            "- Student Progression: /teacher/progression"
            if is_online
            else "- Dashboard: /teacher\n"
            "- Exam Control Center: /teacher/exams-management\n"
            "- Create Exam: /teacher/create_exam\n"
            "- Live Technical Support: /teacher/technical_support\n"
            "- Class Analytics: /teacher/analytics\n"
            "- Student Progression: /teacher/progression"
        )
        admin_lines = "\n".join(f"  * {item}" for item in ADMIN_ONLY_CAPABILITY_SUMMARY)
        rbac_rules = (
            "ROLE PERMISSION BOUNDARY (SIGNED-IN AS TEACHER - NOT AN ADMINISTRATOR):\n"
            "- You CAN inspect and manage ONLY this teacher's own exams (and unassigned exams in their assigned classes), "
            "including starting/stopping single or multiple exams (bulk_toggle_exams), releasing results if allowed by school policy, "
            "editing exam settings, adding/renaming/updating/deleting sections, running bulk question edits, duplicating or deleting empty exams they own, "
            "auditing/editing/generating questions, running Psychometric Item Doctor, exporting printable exam papers, "
            "invigilating live attempts on their exams (pause, resume, approve resume, extend time, reset warnings, force-submit), "
            "and viewing analytics, progression, and at-risk students in their assigned classes.\n"
            "- YOU MUST REFUSE IMMEDIATELY AND POLITELY any request requiring School Administrator access (including Common Entrance, deleting students/teachers, or school-wide settings):\n"
            f"{admin_lines}\n"
            "- If a teacher asks for school-wide totals (e.g. 'how many students are in the whole school'), call get_school_overview first, "
            "report ONLY the count for their assigned classes clearly labeled as their assigned-class scope, and state plainly that school-wide totals across all classes require Administrator access.\n"
            "- NEVER say you will fetch, prepare, or perform an Administrator-only task for a teacher. Refuse clearly on the spot and offer a permitted teacher alternative."
        )

    return (
        "COGNITARA APP KNOWLEDGE MAP:\n"
        f"- Current Environment: {'Online Cloud Portal (portal.cognitara.net)' if is_online else 'Offline Studio (Local LAN Desktop Server)'}.\n"
        "- CogniTara runs in two synced modes: Offline Studio (Windows LAN exam server, SQLite WAL, works offline) and Online Cloud Portal (browser exams via school code, synced with Offline Studio).\n"
        "- Key Platform Features: Exams have Sections and optional Passage Groups; Questions support 4 options (A-D), KaTeX math ($...$) and chemistry ($\\ce{...}$), optional explanations (off by default unless asked), and Smart Document Import (.docx, .pdf, .xlsx, .csv, .txt, photos). "
        "Live exams support auto-save, anti-cheat tab-switch warnings, auto-pause with student resume requests, calculator modes (none, simple, advanced), printable exam papers/marking schemes, psychometric item doctor, and configurable result release policies.\n"
        f"- Key Pages for this user:\n{routes}\n\n"
        f"{rbac_rules}"
    )


def _platform_allows(meta: Dict[str, Any], platform: str) -> bool:
    req_plat = str(meta.get("platform") or "").strip().lower()
    if not req_plat:
        return True
    cur_plat = "online" if str(platform or "").strip().lower() == "online" else "offline"
    return req_plat == cur_plat


def _stage_action_schema(role: str, platform: str = "offline") -> Dict[str, Any]:
    allowed_actions = [
        name
        for name, meta in WRITE_ACTION_SCHEMAS.items()
        if role in meta["roles"] and _platform_allows(meta, platform)
    ]
    action_hints = "\n".join(
        f"- {name}: {WRITE_ACTION_SCHEMAS[name]['params_doc']}"
        for name in allowed_actions
        if name != "insert_questions_to_exam"
    )
    return {
        "name": "stage_action",
        "description": (
            "Queue a confirmed action card for the user to approve with 1 click (NEVER executes immediately). "
            "Use this whenever the user asks to start/stop/toggle/bulk-toggle exams, release results, create/duplicate/update/delete exams, "
            "add/rename/update/delete/toggle sections, bulk-edit questions (remove explanations, shuffle options, strip numbering, remove duplicates), "
            "invigilate live attempts, navigate to a page, or (admins only) manage students, teachers, classes, promotions, Common Entrance (Offline Studio), or school settings.\n"
            f"Allowed action_type values and params:\n{action_hints}"
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "action_type": {
                    "type": "string",
                    "enum": [a for a in allowed_actions if a != "insert_questions_to_exam"],
                    "description": "Exact permitted write action name.",
                },
                "title": {
                    "type": "string",
                    "description": "Short clear title for the confirmation card (e.g. 'Rename Section A to Math Blitz').",
                },
                "details": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "2 to 5 concise bullet strings describing exactly what will change.",
                },
                "cautionary": {
                    "type": "boolean",
                    "description": "Set true for irreversible or high-impact changes.",
                },
                "params": {
                    "type": "object",
                    "description": "Exact JSON object of parameters required by action_type.",
                },
            },
            "required": ["action_type", "title", "params"],
        },
    }


def _edit_exam_questions_schema() -> Dict[str, Any]:
    return {
        "name": "edit_exam_questions",
        "description": (
            "Delegate AI question edits, answer-key accuracy audits, KaTeX math formatting, adding explanations, "
            "distractor improvements, or rewriting existing questions in ANY accessible exam/section or staged import preview. "
            "(For instant deterministic bulk operations like removing explanations, shuffling options, or stripping numbering, prefer stage_action with bulk_edit_exam_questions.)"
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "prompt": {"type": "string", "description": "Clear edit or audit instruction."},
                "target_mode": {"type": "string", "enum": ["live", "staged"], "description": "'staged' if editing import preview, else 'live'."},
                "exam_id": {"type": "integer", "description": "Optional target exam ID."},
                "section_id": {"type": "integer", "description": "Optional target section ID."},
                "section_name": {"type": "string", "description": "Optional target section name."},
                "exam_name": {"type": "string", "description": "Optional target exam title."},
            },
            "required": ["prompt"],
        },
    }


def _generate_exam_questions_schema() -> Dict[str, Any]:
    return {
        "name": "generate_exam_questions",
        "description": (
            "Generate 1 to 25 fresh multiple-choice questions on any topic, subject, class level, or Bloom's taxonomy blueprint "
            "(with KaTeX formulas, options A-D, and verified answers; explanations are OFF by default unless include_explanations is true) "
            "into a reviewable card so the user can add them to an existing exam or create a new exam."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "topic": {"type": "string", "description": "Specific topic or curriculum unit."},
                "count": {"type": "integer", "description": "Number of MCQs to generate (1-25, default 5)."},
                "class_name": {"type": "string", "description": "Target class level (e.g. 'Grade 11', 'SS 2')."},
                "subject": {"type": "string", "description": "Subject name (e.g. 'Chemistry', 'Mathematics')."},
                "difficulty": {"type": "string", "enum": ["easy", "medium", "hard", "mixed"], "description": "Difficulty level."},
                "exam_id": {"type": "integer", "description": "Optional target exam ID if user named an existing exam."},
                "section_id": {"type": "integer", "description": "Optional target section ID."},
                "exam_name": {"type": "string", "description": "Optional target exam title."},
                "include_explanations": {"type": "boolean", "description": "Default false. Set true ONLY if the user explicitly asked for explanations or their permanent memory requests them."},
                "bloom_split": {
                    "type": "object",
                    "description": "Optional Bloom's cognitive distribution map (e.g. {'Remember': 3, 'Understand': 3, 'Apply': 2, 'Analyze': 2}) for /blueprint generation.",
                },
                "instructions": {"type": "string", "description": "Optional extra instructions (e.g. WAEC style, named sections, calculations)."},
            },
            "required": ["topic"],
        },
    }


def _finish_response_schema() -> Dict[str, Any]:
    return {
        "name": "finish_response",
        "description": (
            "Deliver the final polished response to the user (call this IMMEDIATELY without school read tools for greetings, casual chat, "
            "or general-knowledge questions, OR after completing any needed data lookup/stage_action). Includes clean Markdown (no emojis, no leaked metadata), "
            "a concise descriptive 3-6 word chat title, and strictly 1 or 2 genuinely contextual follow-ups ('cards' with 2 next explorations, "
            "'yes_no' with 1 closing question + 1 short affirmative pill, or 'none' when a confirmation/form/review card is pending)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "reply_markdown": {
                    "type": "string",
                    "description": "Clear, concise Markdown reply (supports $KaTeX$ and compact tables; no emojis; no long dashes; no internal tool names or metadata headers).",
                },
                "thread_title": {
                    "type": "string",
                    "description": "Concise 3 to 6 word descriptive title summarizing the overall conversation topic (never verbatim 'hi' or filler).",
                },
                "followup_mode": {
                    "type": "string",
                    "enum": ["cards", "yes_no", "none"],
                    "description": "'cards' for 2 distinct contextual explorations, 'yes_no' for 1 closing question + single Yes/action pill, or 'none' (use 'none' whenever a confirm card is staged).",
                },
                "closing_question": {
                    "type": "string",
                    "description": "Used ONLY when followup_mode is 'yes_no': one crisp conversational next-step question.",
                },
                "followups": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "label": {"type": "string", "description": "Short button/card text (e.g. 'Yes' for yes_no mode, or a concise exploration prompt for cards mode)."},
                            "prompt": {"type": "string", "description": "Concrete self-contained prompt sent when clicked."},
                        },
                        "required": ["label", "prompt"],
                    },
                    "description": "Strictly 1 item for 'yes_no' mode or 2 items for 'cards' mode (empty [] when followup_mode is 'none'), derived strictly from what the user just asked and permitted for their role.",
                },
            },
            "required": ["reply_markdown", "followup_mode", "followups"],
        },
    }


def build_gemini_tool_declarations(role: str, platform: str = "offline") -> List[Dict[str, Any]]:
    """Build native functionDeclarations filtered strictly by actor role and platform."""
    decls: List[Dict[str, Any]] = []
    for name, meta in READ_TOOL_SCHEMAS.items():
        if role in meta["roles"] and _platform_allows(meta, platform):
            decls.append({
                "name": name,
                "description": meta["description"],
                "parameters": meta["parameters"],
            })
    decls.append(_stage_action_schema(role, platform=platform))
    decls.append(_edit_exam_questions_schema())
    decls.append(_generate_exam_questions_schema())
    decls.append(_finish_response_schema())
    return decls


def build_openai_tools(role: str, platform: str = "offline") -> List[Dict[str, Any]]:
    """Build OpenAI-compatible tools array filtered strictly by role and platform."""
    return [
        {
            "type": "function",
            "function": {
                "name": d["name"],
                "description": d["description"],
                "parameters": d["parameters"],
            },
        }
        for d in build_gemini_tool_declarations(role, platform=platform)
    ]


_NARRATION_PROMISE_RE = re.compile(
    r"\b(?:let me|i(?:'ll| will| need to| am going to| can go ahead and))\s+"
    r"(?:check|fetch|look\s*up|pull|retrieve|inspect|gather|query|find\s+out|verify|get\s+that|check\s+the)\b",
    re.IGNORECASE,
)
_REFUSAL_HINT_RE = re.compile(
    r"\b(?:administrator|admin\s+access|admin\s+only|permission|not\s+authorized|cannot\s+access|restricted\s+to)\b",
    re.IGNORECASE,
)


def is_empty_lookup_narration(text: str) -> bool:
    """
    Detect when a model narrates an unfulfilled promise ('I need to check... Let me fetch that data')
    without executing any tool, answering with real data, asking a clarifying question, or refusing.
    """
    s = str(text or "").strip()
    if not s or len(s) > 360:
        return False
    if "?" in s:
        return False
    if _REFUSAL_HINT_RE.search(s):
        return False
    if "|" in s or re.search(r"\b\d+(?:\.\d+)?%", s):
        return False
    if re.search(r"\*\*\d+\*\*", s):
        return False
    return bool(_NARRATION_PROMISE_RE.search(s))


_ADMIN_ONLY_FOLLOWUP_RE = re.compile(
    r"\b(?:pending\s+students?|pending\s+approvals?|approve\s+(?:all\s+)?(?:pending\s+)?students?|audit\s+logs?|all\s+teachers|"
    r"teacher\s+workload|add\s+(?:a\s+)?teachers?|add\s+(?:a\s+)?students?|promote\s+students?|"
    r"school\s+settings|online\s+portal|deactivate\s+exams?|reset\s+(?:student\s+)?attempts?|delete\s+class(?:es)?)\b",
    re.IGNORECASE,
)
_VENDOR_CLEAN_RE = re.compile(
    r"\b(?:NVIDIA(?:\s*NIM)?|Google\s+Gemini|Gemini(?:\s+\d[\d.]*)?|OpenRouter|Groq|OpenAI|Meta\s+Llama|Nemotron)\b",
    re.IGNORECASE,
)

ALLOWED_FEEDBACK_REASONS: Tuple[str, ...] = (
    "wrong_answer",
    "ignored_instructions",
    "forgot_context",
    "tool_action_issue",
    "incomplete",
    "formatting_math",
)

_GENERIC_TITLE_RE = re.compile(
    r"^(?:new\s+conversation|new\s+chat|general\s+conversation|hi+|hey+|hello+|yo+|sup|good\s+(?:morning|afternoon|evening)|greetings|test(?:ing)?|help|copilot)[!.,?\s]*$",
    re.IGNORECASE,
)
_LEADING_POLITE_RE = re.compile(
    r"^(?:hi+|hey+|hello+|please|pls|kindly|can\s+you|could\s+you|would\s+you|i\s+want\s+(?:you\s+)?to|help\s+me(?:\s+to)?)\b[,:\s-]*",
    re.IGNORECASE,
)
_CLOSING_Q_LEAD_RE = re.compile(
    r"^(?:would\s+you\s+like(?:\s+me)?\s+to|want(?:\s+me)?\s+to|do\s+you\s+want(?:\s+me)?\s+to|should\s+i|shall\s+i)\s+",
    re.IGNORECASE,
)
_ANAPHORIC_EXAM_RE = re.compile(
    r"\b(?:the\s+exam\s+(?:i|we)\s+(?:just\s+)?(?:told\s+you\s+to\s+create|created|made|set\s+up|asked\s+(?:you\s+)?to\s+create)|"
    r"(?:recently|newly|just)\s+created\s+exam|that\s+(?:new\s+)?exam|this\s+(?:new\s+)?exam|"
    r"the\s+new\s+exam\s+(?:i|we)\s+(?:just\s+)?(?:created|made)|"
    r"(?:add|put|save|insert)\s+(?:them|these|it|the\s+questions?)\s+(?:into|to|in)\s+it\b|"
    r"(?:add|put|save|insert)\s+(?:them|these|it|the\s+questions?)\s+there\b)",
    re.IGNORECASE,
)
_EXPLICIT_NEW_EXAM_RE = re.compile(
    r"\b(?:create|make|start|set\s+up)\s+(?:a\s+)?new\s+exam\b|\bto\s+(?:a\s+)?new\s+exam\b",
    re.IGNORECASE,
)
_NEW_EXAM_NAME_RE = re.compile(
    r"\b(?:create|make|start)\s+(?:a\s+)?new\s+exam\s+(?:called|named|titled)\s+['\"]?([^'\",.!?\n]{2,80})",
    re.IGNORECASE,
)
_HISTORY_CREATED_EXAM_RE = re.compile(
    r"Created\s+(?:exam\s+)?['\"]([^'\"]{2,90})['\"](?:[^\n]{0,40}\(ID\s*#?(\d+))?",
    re.IGNORECASE,
)
_HISTORY_DUPLICATED_EXAM_RE = re.compile(
    r"Duplicated\s+(?:exam\s+)?[^\n]{0,80}?(?:as|into)\s+['\"]([^'\"]{2,90})['\"](?:[^\n]{0,40}\(ID\s*#?(\d+))?",
    re.IGNORECASE,
)
_SECRET_PATTERNS: Tuple[Tuple[re.Pattern, str], ...] = (
    (re.compile(r"data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=\s]{16,}", re.IGNORECASE), "[attachment-redacted]"),
    (re.compile(r"\bBearer\s+[A-Za-z0-9._~+/=-]{12,}", re.IGNORECASE), "Bearer [redacted]"),
    (re.compile(r"\b(?:sk-or-v1-|sk-|gsk_|nvapi-|AIza)[A-Za-z0-9._-]{8,}"), "[key-redacted]"),
    (re.compile(r"\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{12,}"), "[key-redacted]"),
    (re.compile(r"\bct_[A-Za-z0-9_-]{20,}\b"), "[token-redacted]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b"), "[jwt-redacted]"),
    (re.compile(r"\b(password|passwd|pwd|secret|api_key|token)\s*[:=]\s*['\"]?[^\s'\",;]{4,}['\"]?", re.IGNORECASE), r"\1=[redacted]"),
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "[email-redacted]"),
    (re.compile(r"<(?:script|iframe|style|object|embed)\b[^>]*>[\s\S]*?</(?:script|iframe|style|object|embed)>", re.IGNORECASE), ""),
    (re.compile(r"</?(?:script|iframe|style|object|embed)\b[^>]*>", re.IGNORECASE), ""),
)


def _clean_followup_label(raw: str, max_len: int = 84) -> str:
    s = str(raw or "").strip()
    s = _VENDOR_CLEAN_RE.sub("CogniTara", s)
    s = s.replace("\u2014", " - ").replace("\u2013", "-")
    s = re.sub(r"^[\-\*\u2022\u21b3\u21aa>\s]+", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s[:max_len]


def _prompt_from_closing_question(closing_q: str) -> str:
    base = _clean_followup_label(closing_q, max_len=160).rstrip("?").strip()
    if not base:
        return "Yes, please proceed"
    stripped = _CLOSING_Q_LEAD_RE.sub("", base).strip()
    if stripped and len(stripped) >= 4:
        return stripped[0].upper() + stripped[1:]
    return f"Yes, {base}"


def normalize_followups_v2(
    *,
    role: str,
    followup_mode: str = "",
    closing_question: str = "",
    raw_followups: Any = None,
    context_hint: str = "",
    page_context: Optional[Dict[str, Any]] = None,
    tool_trace: Optional[Sequence[Dict[str, Any]]] = None,
    staged_actions: Optional[Sequence[Dict[str, Any]]] = None,
    denied_attempts: Optional[Sequence[Dict[str, Any]]] = None,
    has_pending_cards: bool = False,
) -> Dict[str, Any]:
    """
    Normalize follow-ups into 2 clean modes (max 2 items, zero unrelated hardcoded filler):
      - 'cards': 2 side-by-side exploration cards under 'To explore this further:' (closing_question cleared)
      - 'yes_no': 1 closing question + 1 right-aligned affirmative pill (label + concrete prompt)
      - 'none': no follow-up block (ALWAYS returned when has_pending_cards is True or non-navigate actions are staged)
    """
    non_nav_staged = [
        a for a in (staged_actions or [])
        if isinstance(a, dict) and str(a.get("action_type") or "").strip() != "navigate"
    ]
    if has_pending_cards or non_nav_staged:
        return {"followup_mode": "none", "closing_question": "", "followups": []}

    is_admin = role == "admin"
    mode_in = str(followup_mode or "").strip().lower()
    if mode_in not in ("cards", "yes_no", "none", ""):
        mode_in = ""
    cq = _clean_followup_label(closing_question, max_len=180)
    if cq and not is_admin and _ADMIN_ONLY_FOLLOWUP_RE.search(cq):
        cq = ""

    parsed: List[Dict[str, str]] = []
    seen = set()

    def _push(label_raw: str, prompt_raw: str = "") -> None:
        lbl = _clean_followup_label(label_raw, max_len=84)
        prm = _clean_followup_label(prompt_raw or label_raw, max_len=180)
        if not lbl or len(lbl) < 2:
            return
        if not is_admin and (_ADMIN_ONLY_FOLLOWUP_RE.search(lbl) or _ADMIN_ONLY_FOLLOWUP_RE.search(prm)):
            return
        key = lbl.lower()
        if key in seen:
            return
        seen.add(key)
        parsed.append({"label": lbl, "prompt": prm or lbl})

    if isinstance(raw_followups, (list, tuple)):
        for item in raw_followups:
            if isinstance(item, dict):
                _push(str(item.get("label") or item.get("text") or item.get("prompt") or ""), str(item.get("prompt") or item.get("label") or ""))
            else:
                _push(str(item or ""))
            if len(parsed) >= 2:
                break

    if mode_in == "none":
        return {"followup_mode": "none", "closing_question": "", "followups": []}

    # Mode B: explicit yes_no or 1 closing question with <= 1 follow-up
    if mode_in == "yes_no" or (mode_in == "" and cq and len(parsed) <= 1):
        if cq:
            if parsed:
                first = parsed[0]
                lbl = first["label"] if len(first["label"]) <= 28 else "Yes"
                prm = first["prompt"]
                if prm.lower() in ("yes", "yes please", "sure", "ok", "okay"):
                    prm = _prompt_from_closing_question(cq)
                return {"followup_mode": "yes_no", "closing_question": cq, "followups": [{"label": lbl, "prompt": prm}]}
            return {
                "followup_mode": "yes_no",
                "closing_question": cq,
                "followups": [{"label": "Yes", "prompt": _prompt_from_closing_question(cq)}],
            }

    # Mode A: model supplied 2 valid follow-ups -> cards mode (strictly max 2, clear closing_question)
    if len(parsed) >= 2:
        return {"followup_mode": "cards", "closing_question": "", "followups": parsed[:2]}

    # Model supplied 1 valid follow-up without closing_question
    tools_used = {str(t.get("tool") or "") for t in (tool_trace or []) if isinstance(t, dict)}
    actions_staged = {str(a.get("action_type") or "") for a in (staged_actions or []) if isinstance(a, dict)}
    hint = str(context_hint or "").strip().lower()
    if len(parsed) == 1 and not (tools_used or actions_staged or denied_attempts or hint in ("upload", "generated", "rbac_refusal")):
        if cq:
            return {"followup_mode": "yes_no", "closing_question": cq, "followups": [parsed[0]]}
        return {"followup_mode": "cards", "closing_question": "", "followups": [parsed[0]]}

    # Deterministic strictly topic-matched fallback ONLY when AI supplied 0 follow-ups (or 1 on a school tool turn)
    exam_name = str((page_context or {}).get("exam_name") or "").strip()

    fallback_pairs: List[str] = []
    if hint == "upload":
        fallback_pairs = ["Check answers for accuracy", "Add explanations to these questions"]
    elif hint == "generated":
        fallback_pairs = ["Make these questions harder", "Generate 5 more on this topic"]
    elif denied_attempts or hint == "rbac_refusal":
        fallback_pairs = ["Show my exams and status", "Find at-risk students in my classes"]
    elif actions_staged & {"bulk_toggle_exams", "toggle_exam_active", "create_exam", "duplicate_exam"}:
        fallback_pairs = ["Run pre-exam readiness check", "Check live exam attempts"]
    elif actions_staged & {"pause_or_resume_attempt", "extend_attempt_time", "reset_attempt_warnings", "approve_resume_request", "force_submit_attempt"}:
        fallback_pairs = ["Check remaining live attempts", "Show recent integrity warnings"]
    elif "get_live_attempts" in tools_used or "get_warning_logs" in tools_used:
        fallback_pairs = ["Show recent integrity warnings", "Check my active exams"]
    elif "get_exam_item_doctor" in tools_used:
        fallback_pairs = [
            f"Fix weak distractors in {exam_name}" if exam_name else "Fix weak distractors in this exam",
            "Generate 5 remediation questions for struggling topics",
        ]
    elif "get_exam_item_difficulty" in tools_used or "get_exam_results_summary" in tools_used:
        fallback_pairs = [
            "Find at-risk students",
            f"Audit answers in {exam_name}" if exam_name else "Compare class performance",
        ]
    elif "get_exam_readiness_audit" in tools_used:
        fallback_pairs = ["Audit answer keys for this exam", "Generate 5 practice questions on this topic"]
    elif "get_daily_briefing" in tools_used or "get_school_overview" in tools_used:
        fallback_pairs = (
            ["Review pending student approvals", "Find at-risk students"]
            if is_admin
            else ["Find at-risk students in my classes", "Check live exam attempts"]
        )
    elif "get_at_risk_students" in tools_used or "get_student_progression" in tools_used:
        fallback_pairs = ["Compare class averages", "Generate 5 revision questions"]
    elif hint == "general" and not tools_used and not actions_staged:
        return {"followup_mode": "none", "closing_question": "", "followups": []}
    elif tools_used or actions_staged:
        fallback_pairs = (
            ["Show pending student approvals", "Compare all classes"]
            if is_admin
            else ["Show my exams and status", "Check live exam attempts"]
        )

    for c in fallback_pairs:
        _push(c)
        if len(parsed) >= 2:
            break

    if not parsed:
        return {"followup_mode": "none", "closing_question": "", "followups": []}
    return {"followup_mode": "cards", "closing_question": "", "followups": parsed[:2]}


def ensure_followups(
    role: str,
    page_context: Optional[Dict[str, Any]] = None,
    tool_trace: Optional[Sequence[Dict[str, Any]]] = None,
    staged_actions: Optional[Sequence[Dict[str, Any]]] = None,
    denied_attempts: Optional[Sequence[Dict[str, Any]]] = None,
    reply_markdown: str = "",
    model_followups: Optional[Sequence[Any]] = None,
    context_hint: str = "",
) -> List[str]:
    """Backwards-compatible wrapper returning max 2 role-safe follow-up prompt strings."""
    res = normalize_followups_v2(
        role=role,
        raw_followups=list(model_followups or []),
        context_hint=context_hint,
        page_context=page_context,
        tool_trace=tool_trace,
        staged_actions=staged_actions,
        denied_attempts=denied_attempts,
    )
    return [f["label"] for f in res["followups"]][:2]


def is_generic_thread_title(title: str) -> bool:
    """Return True if a thread title is blank, default, or a bare greeting that should auto-upgrade."""
    s = str(title or "").strip()
    if not s or len(s) <= 2:
        return True
    return bool(_GENERIC_TITLE_RE.match(s))


def normalize_thread_title(raw_title: str, fallback_prompt: str = "") -> str:
    """Produce a clean, descriptive 3-60 char chat history title with zero vendor names or long dashes."""
    s = str(raw_title or "").strip().strip('"\'`')
    s = _VENDOR_CLEAN_RE.sub("CogniTara", s)
    s = s.replace("\u2014", " - ").replace("\u2013", "-")
    s = re.sub(r"[\r\n\t]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"[.!?;:,]+$", "", s).strip()
    if s and not is_generic_thread_title(s):
        return s[:60]

    fb = str(fallback_prompt or "").strip()
    fb = _VENDOR_CLEAN_RE.sub("CogniTara", fb)
    fb = fb.replace("\u2014", " - ").replace("\u2013", "-")
    fb = re.sub(r"[\r\n\t]+", " ", fb)
    fb = re.sub(r"\s+", " ", fb).strip()
    if not fb or is_generic_thread_title(fb):
        return "General conversation"
    stripped = _LEADING_POLITE_RE.sub("", fb).strip()
    cand = stripped if len(stripped) >= 4 else fb
    cand = re.sub(r"[.!?;:,]+$", "", cand).strip()
    if not cand or is_generic_thread_title(cand):
        return "General conversation"
    cand = cand[0].upper() + cand[1:]
    if len(cand) > 56:
        cand = cand[:53].rsplit(" ", 1)[0].strip() + "..."
    return cand[:60]


def _pick_exam_result(exam: Dict[str, Any]) -> Dict[str, Any]:
    secs = exam.get("sections") if isinstance(exam.get("sections"), list) else []
    first_sec = secs[0] if secs and isinstance(secs[0], dict) else {}
    sec_id = first_sec.get("id")
    try:
        sec_id_int = int(sec_id) if sec_id is not None else None
    except (TypeError, ValueError):
        sec_id_int = None
    return {
        "mode": "existing",
        "exam_id": int(exam["id"]),
        "exam_name": str(exam.get("name") or "").strip(),
        "section_id": sec_id_int,
        "section_name": str(first_sec.get("name") or "Section A").strip(),
        "requested_new_name": "",
    }


def resolve_target_exam_from_context(
    prompt: str,
    history: Optional[Sequence[Dict[str, Any]]] = None,
    accessible_exams: Optional[Sequence[Dict[str, Any]]] = None,
    page_context: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Resolve which exam/section an uploaded file or generated question batch should target:
      1. Explicit new exam request ('create a new exam called X') -> mode='new'
      2. Explicit exam name or ID mentioned in prompt -> matched against accessible_exams
      3. Anaphoric reference ('the exam i just told you to create', 'that exam', 'into it') ->
         resolved from recent history created/duplicated exam or most recently created accessible exam
      4. Active exam page context (page_context.exam_id)
    """
    clean_prompt = str(prompt or "").strip()
    p_low = clean_prompt.lower()
    exams = [e for e in (accessible_exams or []) if isinstance(e, dict) and e.get("id") is not None]
    by_id: Dict[int, Dict[str, Any]] = {}
    for e in exams:
        try:
            by_id[int(e["id"])] = e
        except (TypeError, ValueError):
            pass

    def _find_by_name(text_low: str) -> Optional[Dict[str, Any]]:
        best = None
        best_len = 0
        for e in exams:
            ename = str(e.get("name") or "").strip()
            el = ename.lower()
            if len(el) >= 3 and el in text_low and len(el) > best_len:
                best = e
                best_len = len(el)
        if best:
            return best
        # Token overlap fallback for partial exam names (e.g. 'cognitara' matching 'CogniTara Entrance Exam')
        words = [w for w in re.findall(r"[a-z0-9]{4,}", text_low) if w not in ("exam", "quiz", "test", "questions", "question", "these", "this", "that", "from", "into", "create", "created", "just", "told", "please", "section", "paper", "upload", "image", "photo", "file")]
        if words:
            for e in exams:
                el = str(e.get("name") or "").lower()
                if any(w in el for w in words):
                    return e
        return None

    # 1. Explicit request to create a brand-new exam (guard against 'the exam i just told you to create')
    if not _ANAPHORIC_EXAM_RE.search(clean_prompt) and _EXPLICIT_NEW_EXAM_RE.search(clean_prompt):
        nm = _NEW_EXAM_NAME_RE.search(clean_prompt)
        req_name = ""
        if nm:
            req_name = re.sub(r"\s+(?:and\s+add|with\s+these|for\s+my).*$", "", nm.group(1), flags=re.IGNORECASE).strip()
        return {
            "mode": "new",
            "exam_id": None,
            "exam_name": "",
            "section_id": None,
            "section_name": "Section A",
            "requested_new_name": req_name[:90],
        }

    # 2. Explicit exam ID or name in prompt
    id_match = re.search(r"\bexam\s*#?(\d+)\b", clean_prompt, re.IGNORECASE)
    if id_match:
        try:
            eid = int(id_match.group(1))
            if eid in by_id:
                return _pick_exam_result(by_id[eid])
        except (TypeError, ValueError):
            pass

    if not _ANAPHORIC_EXAM_RE.search(clean_prompt):
        direct = _find_by_name(p_low)
        if direct:
            return _pick_exam_result(direct)

    # 3. Anaphoric reference OR history scan for recently created/discussed exam
    hist_list = list(history or [])
    if _ANAPHORIC_EXAM_RE.search(clean_prompt) or hist_list:
        for msg in reversed(hist_list[-12:]):
            content = str((msg or {}).get("content") or "")
            if not content:
                continue
            for pat in (_HISTORY_CREATED_EXAM_RE, _HISTORY_DUPLICATED_EXAM_RE):
                m = pat.search(content)
                if m:
                    h_name = m.group(1).strip()
                    h_id = m.group(2)
                    if h_id:
                        try:
                            if int(h_id) in by_id:
                                return _pick_exam_result(by_id[int(h_id)])
                        except (TypeError, ValueError):
                            pass
                    matched = _find_by_name(h_name.lower())
                    if matched:
                        return _pick_exam_result(matched)
            if _ANAPHORIC_EXAM_RE.search(clean_prompt):
                matched_hist = _find_by_name(content.lower())
                if matched_hist:
                    return _pick_exam_result(matched_hist)

        if _ANAPHORIC_EXAM_RE.search(clean_prompt) and exams:
            newest = max(exams, key=lambda e: int(e.get("id") or 0))
            return _pick_exam_result(newest)

    # 4. Page context active exam
    ctx = page_context or {}
    if ctx.get("exam_id") is not None:
        try:
            peid = int(ctx["exam_id"])
            if peid in by_id:
                exam_obj = by_id[peid]
                res = _pick_exam_result(exam_obj)
                if ctx.get("section_id") is not None:
                    psid = int(ctx["section_id"])
                    secs = exam_obj.get("sections") or []
                    owned = next((s for s in secs if int(s.get("id") or 0) == psid), None)
                    if owned:
                        res["section_id"] = int(owned["id"])
                        res["section_name"] = str(owned.get("name") or res["section_name"] or "Section A").strip()
                return res
        except (TypeError, ValueError):
            pass

    return {
        "mode": "unspecified",
        "exam_id": None,
        "exam_name": "",
        "section_id": None,
        "section_name": "Section A",
        "requested_new_name": "",
    }


def sanitize_feedback_text(raw: str, max_len: int = 1200) -> str:
    """Strip base64 blobs, auth tokens, API keys, passwords, and banned long dashes before HQ feedback storage."""
    s = str(raw or "").strip()
    if not s:
        return ""
    for pat, repl in _SECRET_PATTERNS:
        s = pat.sub(repl, s)
    s = _VENDOR_CLEAN_RE.sub("CogniTara", s)
    s = s.replace("\u2014", " - ").replace("\u2013", "-")
    return s[:max(1, int(max_len))].strip()


_TEACHER_ADMIN_ONLY_RULES: List[Tuple[re.Pattern, str]] = [
    (
        re.compile(
            r"\b(?:approve|reject|decline|review|show|list|view)\b[^.!?\n]{0,40}\bpending\s+(?:student|registration)s?\b"
            r"|\bpending\s+(?:student|registration)s?\b[^.!?\n]{0,30}\b(?:approv|reject|decline)",
            re.IGNORECASE,
        ),
        "reviewing, approving, or rejecting pending student registrations",
    ),
    (
        re.compile(
            r"\b(?:add|create|register|hire|delete|remove|edit|update|reset\s+(?:the\s+)?password\s+(?:for|of))\b[^.!?\n]{0,35}\b(?:a\s+)?(?:new\s+)?teachers?\b"
            r"|\b(?:list|show|view)\s+(?:all\s+)?teachers\b",
            re.IGNORECASE,
        ),
        "creating, editing, listing, or managing teacher accounts",
    ),
    (
        re.compile(
            r"\bpromote\b[^.!?\n]{0,40}\b(?:student|students|class|grade|ss\s*\d|jss\s*\d|primary\s*\d|year\s*\d)\b",
            re.IGNORECASE,
        ),
        "promoting students across classes",
    ),
    (
        re.compile(
            r"\b(?:change|update|edit|set|modify|rename)\b[^.!?\n]{0,35}\b(?:school\s+(?:name|settings?|term|session|motto)|academic\s+session|current\s+term|result\s+release\s+policy|max\s+warnings?)\b"
            r"|\b(?:enable|disable|turn\s+(?:on|off)|toggle)\b[^.!?\n]{0,35}\b(?:online\s+(?:cloud\s+)?portal|teacher\s+portal|student\s+portal)\b",
            re.IGNORECASE,
        ),
        "updating school settings or Online Portal access",
    ),
    (
        re.compile(
            r"\b(?:add|create|delete|remove)\b[^.!?\n]{0,25}\b(?:a\s+)?(?:new\s+)?(?:school\s+)?class(?:es)?\b(?!\s+(?:exam|quiz|test|question|result))",
            re.IGNORECASE,
        ),
        "adding or deleting school classes",
    ),
    (
        re.compile(
            r"\b(?:add|create|register|delete|remove|reset\s+(?:the\s+)?password\s+(?:for|of))\b[^.!?\n]{0,35}\b(?:a\s+)?(?:new\s+)?students?\b",
            re.IGNORECASE,
        ),
        "creating, deleting, or resetting passwords for student accounts",
    ),
    (
        re.compile(r"\b(?:audit\s+logs?|admin(?:istrator)?\s+logs?)\b", re.IGNORECASE),
        "viewing school administrative audit logs",
    ),
    (
        re.compile(r"\b(?:clear|delete|wipe|purge)\b[^.!?\n]{0,25}\bwarning\s+logs?\b", re.IGNORECASE),
        "clearing school warning logs",
    ),
    (
        re.compile(r"\b(?:deactivate|reactivate|archive|restore)\b[^.!?\n]{0,35}\bexams?\b", re.IGNORECASE),
        "deactivating or reactivating exams",
    ),
    (
        re.compile(r"\breset\b[^.!?\n]{0,35}\b(?:completed\s+)?(?:exam\s+)?attempts?\b", re.IGNORECASE),
        "resetting completed student exam attempts",
    ),
]


def detect_teacher_admin_only_request(message: str) -> Optional[str]:
    """Return a clear, polite Administrator-required refusal if a Teacher explicitly requests an Admin-only operation."""
    clean = str(message or "").strip()
    if not clean:
        return None
    for pat, capability in _TEACHER_ADMIN_ONLY_RULES:
        if pat.search(clean):
            return (
                f"I cannot complete that request because **{capability}** requires **School Administrator** access. "
                "Please ask a School Administrator to perform this action from the Admin portal.\n\n"
                "As a Teacher, I can help you with your assigned classes and exams (for example: activating or pausing your exams, "
                "running pre-exam readiness checks, finding at-risk students, generating multiple-choice questions, or checking live attempts)."
            )
    return None

