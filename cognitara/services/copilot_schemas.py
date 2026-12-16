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
    "Creating, editing, deleting, or resetting passwords for students or teachers",
    "Promoting students who are NOT in the teacher's assigned Form Class (class_teacher_of)",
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
        "label": "Checking Common Entrance exams...",
        "description": "Admin-only: lists Common Entrance (ce_exam) exams with target class, duration, passing score, active status, section, question, candidate, attempt, and pending admission counts.",
        "parameters": {"type": "object", "properties": {}},
    },
    "get_ce_exam_summary": {
        "roles": ("admin",),
        "label": "Analyzing Common Entrance exam...",
        "description": "Admin-only: detailed summary, pass rate, top/borderline/struggling candidates, pending admissions, and section breakdown for a Common Entrance exam.",
        "parameters": {
            "type": "object",
            "properties": {
                "ce_exam_id": {"type": "integer", "description": "Common Entrance exam ID."},
                "ce_exam_name": {"type": "string", "description": "Common Entrance exam title if ID is unknown."},
            },
        },
    },
    "get_student_exam_script": {
        "roles": ("admin", "teacher"),
        "label": "Inspecting student exam script...",
        "description": (
            "Loads a student's question-by-question answers, missed questions, chosen wrong options, correct keys, "
            "and time spent on an accessible exam."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "student_id": {"type": "integer", "description": "Optional numeric student ID."},
                "student_name": {"type": "string", "description": "Student full name or username."},
                "exam_id": {"type": "integer", "description": "Optional numeric exam ID."},
                "exam_name": {"type": "string", "description": "Exam title if exam_id is unknown."},
            },
        },
    },
    "get_exam_integrity_forensics": {
        "roles": ("admin", "teacher"),
        "label": "Running Exam Integrity Forensics...",
        "description": (
            "Non-invasive post-exam integrity analysis: scans identical wrong-answer collusion pairs (>= 3 cohort, >= 60% overlap), "
            "rapid guessing, speed anomalies, prior-exam score spikes, and integrity warnings to produce composite 0-100 risk scores."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Target exam ID."},
                "exam_name": {"type": "string", "description": "Target exam title if ID is unknown."},
            },
        },
    },
    "get_class_remediation_plan": {
        "roles": ("admin", "teacher"),
        "label": "Building class remediation & reteach plan...",
        "description": (
            "Segments graded students into mastery tiers (Needs Reteach <50%, Borderline 50-69%, Extension >=70%), "
            "diagnoses top missed questions and dominant wrong distractors, and prepares a 1-click Printable Reteach Sheet."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Target exam ID."},
                "exam_name": {"type": "string", "description": "Target exam title if ID is unknown."},
            },
        },
    },
    "get_principal_executive_digest": {
        "roles": ("admin",),
        "label": "Preparing Principal Executive Digest...",
        "description": (
            "Admin-only (/principal): school-wide executive digest covering total students, pending approvals, "
            "active/total exams, class pass-rate rankings, and integrity warning totals."
        ),
        "parameters": {"type": "object", "properties": {}},
    },
    "search_question_bank": {
        "roles": ("admin", "teacher"),
        "label": "Searching cross-exam question bank...",
        "description": (
            "Searches questions across the user's accessible exams by keyword, subject, exam_id, or historical difficulty_band "
            "('easy' >75%, 'medium' 45-75%, 'hard' <45%, 'unrated'). Returns stems, options, answers, historical accuracy, and remix-ready items."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Keyword or topic phrase to search across stems, options, and subjects."},
                "subject": {"type": "string", "description": "Optional subject filter."},
                "exam_id": {"type": "integer", "description": "Optional single exam ID filter."},
                "difficulty_band": {"type": "string", "enum": ["easy", "medium", "hard", "unrated"], "description": "Optional historical difficulty band filter."},
                "limit": {"type": "integer", "description": "Max questions to return (1-25, default 12)."},
            },
        },
    },
    "analyze_syllabus_coverage": {
        "roles": ("admin", "teacher"),
        "label": "Mapping syllabus topic coverage...",
        "description": (
            "Compares an exam's questions against a list of curriculum/syllabus topics to identify covered vs uncovered topics and topic balance."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Target exam ID."},
                "exam_name": {"type": "string", "description": "Target exam title if exam_id is unknown."},
                "topics": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "List of syllabus/curriculum topics to audit against the exam questions (2-20 topics).",
                },
            },
        },
    },
    "get_grading_scales": {
        "roles": ("admin",),
        "label": "Checking school grading scales...",
        "description": "Admin-only: reads the school's active grading scale rules and available presets (WAEC 9-Point, Standard A-F, IGCSE).",
        "parameters": {"type": "object", "properties": {}},
    },
    "generate_stem_diagram": {
        "roles": ("admin", "teacher"),
        "label": "Drawing monochrome STEM diagram...",
        "description": (
            "Generates a deterministic monochrome 720x440 STEM diagram preview (coordinate_graph, geometry_triangle, "
            "geometry_circle, venn_diagram, number_line, supply_demand, bar_histogram, circuit_series_parallel) "
            "that can be attached to any question as a crisp PNG."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "diagram_type": {
                    "type": "string",
                    "enum": [
                        "coordinate_graph",
                        "geometry_triangle",
                        "geometry_circle",
                        "venn_diagram",
                        "number_line",
                        "supply_demand",
                        "bar_histogram",
                        "circuit_series_parallel",
                    ],
                    "description": "Diagram family to render.",
                },
                "title": {"type": "string", "description": "Diagram title/caption."},
                "spec": {
                    "type": "object",
                    "description": (
                        "Structured numeric/label parameters for the diagram. "
                        "For geometry_triangle pass sides as ['6 cm', '8 cm', '10 cm'] (or a/b/c) and vertices ['A', 'B', 'C'] and right_angle: true."
                    ),
                },
            },
            "required": ["diagram_type", "title"],
        },
    },
    "web_search": {
        "roles": ("admin", "teacher"),
        "label": "Searching the web...",
        "description": (
            "Free live internet web search (no API key required) blending current news, live web search, and encyclopedic reference with recency-first ranking. "
            "Use whenever the user asks about live/recent information, news, external exam board syllabi (WAEC, JAMB, NECO, IGCSE, SAT), current events, world facts, "
            "or research material to build lesson notes or exam questions. Set freshness='week' or 'day' for breaking news/recent results. "
            "Do NOT use web_search for internal CogniTara school/exam/student records (use CogniTara database tools for those)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Concise web search query (supports exclusions like -term)."},
                "max_results": {"type": "integer", "description": "Number of results to return (1-8, default 5)."},
                "freshness": {
                    "type": "string",
                    "enum": ["day", "week", "month", "year", "any"],
                    "description": "Optional recency window: 'day' (24-48h), 'week' (last 7 days), 'month' (last 30 days), 'year', or 'any' (auto).",
                },
            },
            "required": ["query"],
        },
    },
    "read_webpage": {
        "roles": ("admin", "teacher"),
        "label": "Reading webpage...",
        "description": (
            "Fetches and extracts clean readable article text from a direct public https:// or http:// publisher webpage URL (strict SSRF protection). "
            "Use after web_search when deeper article details are needed, or when the user pastes a web URL. Never call on news.google.com/rss/articles/ redirect wrappers."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "url": {"type": "string", "description": "Direct public http:// or https:// publisher webpage URL to read."},
            },
            "required": ["url"],
        },
    },
    "get_ce_questions": {
        "roles": ("admin",),
        "label": "Reading Common Entrance questions...",
        "description": "Admin-only: loads sections, comprehension groups, questions, options A-D, answers, and explanations for a Common Entrance (ce_exam) exam.",
        "parameters": {
            "type": "object",
            "properties": {
                "ce_exam_id": {"type": "integer", "description": "Common Entrance exam ID."},
                "ce_exam_name": {"type": "string", "description": "Common Entrance exam title if ID is unknown."},
                "section_id": {"type": "integer", "description": "Optional CE section ID."},
                "limit": {"type": "integer", "description": "Max questions to load (1-50, default 30)."},
            },
        },
    },
    "list_ce_candidates": {
        "roles": ("admin",),
        "label": "Checking Common Entrance candidates...",
        "description": "Admin-only: lists Common Entrance registered candidates and attempt statuses (pending, approved, rejected, in_progress, unattempted) with scores and target classes.",
        "parameters": {
            "type": "object",
            "properties": {
                "ce_exam_id": {"type": "integer", "description": "Optional Common Entrance exam ID."},
                "ce_exam_name": {"type": "string", "description": "Optional Common Entrance exam title."},
                "status": {"type": "string", "enum": ["pending", "approved", "rejected", "in_progress", "unattempted"], "description": "Optional candidate/attempt status filter."},
                "query": {"type": "string", "description": "Optional candidate name or username filter."},
                "limit": {"type": "integer", "description": "Max candidates to return (1-50, default 30)."},
            },
        },
    },
    "simulate_ce_admissions": {
        "roles": ("admin",),
        "label": "Simulating Common Entrance cutoff & merit list...",
        "description": (
            "Admin-only (/cutoff): simulates Common Entrance admission cutoffs or top-N intake. Computes exact qualified count, "
            "pass rate, side-by-side cutoff comparisons (e.g. 50% vs 60% vs 70%), borderline candidates within 3% of cutoff, and merit rankings."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "ce_exam_id": {"type": "integer", "description": "Common Entrance exam ID."},
                "ce_exam_name": {"type": "string", "description": "Common Entrance exam title if ID is unknown."},
                "cutoff_pct": {"type": "number", "description": "Proposed admission cutoff percentage (0-100; defaults to exam passing_score)."},
                "compare_cutoffs": {
                    "type": "array",
                    "items": {"type": "number"},
                    "description": "Optional list of cutoffs to compare side-by-side, e.g. [50, 60, 70].",
                },
                "top_n": {"type": "integer", "description": "Optional cap on top N merit qualifiers to simulate."},
            },
        },
    },
    "get_ce_settings": {
        "roles": ("admin",),
        "label": "Checking Common Entrance settings...",
        "description": "Admin-only: reads global Common Entrance portal settings (portal_title, institution_name, admission_session, admission_batch, registration_open, result_visibility, default_passing_score, anti_cheating_profile).",
        "parameters": {"type": "object", "properties": {}},
    },
    "run_school_operations_audit": {
        "roles": ("admin",),
        "label": "Running 360-degree School Operations Audit...",
        "description": (
            "Admin-only (/audit-school): comprehensive executive diagnostic computing a 0-100 School Operational Health Score and scanning "
            "classes with 0 teachers, classes missing a Form Teacher, unassigned/zero-exam teachers, regular & CE exams with 0 questions, "
            "unreleased graded exams, pending student registrations, and pending Common Entrance admissions."
        ),
        "parameters": {"type": "object", "properties": {}},
    },
    "get_curriculum_coverage_matrix": {
        "roles": ("admin",),
        "label": "Analyzing class & teacher curriculum coverage...",
        "description": "Admin-only (/coverage): cross-tabulates every school class against enrolled student count, Form Teacher, assigned teachers, subjects with exams this term, and uncovered gaps.",
        "parameters": {"type": "object", "properties": {}},
    },
    "export_executive_report": {
        "roles": ("admin",),
        "label": "Preparing printable executive report...",
        "description": (
            "Admin-only: builds a 1-click Printable A4 Executive Card ('principal_board_report' for Principal/PTA/Board summary, "
            "'class_broadsheet' for a ranked multi-subject Class Master Broadsheet, 'ce_merit_list' for Common Entrance admission merit list, "
            "or 'ce_exam_paper' for a printable Common Entrance paper & marking scheme)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "report_type": {
                    "type": "string",
                    "enum": ["principal_board_report", "class_broadsheet", "ce_merit_list", "ce_exam_paper"],
                    "description": "Executive printable document type.",
                },
                "class_name": {"type": "string", "description": "Required when report_type is 'class_broadsheet'."},
                "ce_exam_id": {"type": "integer", "description": "Optional CE exam ID for 'ce_merit_list' or 'ce_exam_paper'."},
                "ce_exam_name": {"type": "string", "description": "Optional CE exam name for 'ce_merit_list' or 'ce_exam_paper'."},
                "cutoff_pct": {"type": "number", "description": "Optional cutoff override for 'ce_merit_list'."},
            },
            "required": ["report_type"],
        },
    },
    "list_admins": {
        "roles": ("admin",),
        "label": "Listing administrator accounts...",
        "description": "Admin-only (/admins): lists all school administrator accounts.",
        "parameters": {"type": "object", "properties": {}},
    },
    "list_exam_attempts": {
        "roles": ("admin",),
        "label": "Searching school exam attempts...",
        "description": "Admin-only: searches completed and live student exam attempts across the school by exam, student, class, or status.",
        "parameters": {
            "type": "object",
            "properties": {
                "exam_name": {"type": "string", "description": "Optional exam title filter."},
                "student_name": {"type": "string", "description": "Optional student name or username filter."},
                "class_name": {"type": "string", "description": "Optional class filter."},
                "status": {"type": "string", "description": "Optional status filter ('completed', 'in_progress')."},
                "limit": {"type": "integer", "description": "Max rows (1-40, default 25)."},
            },
        },
    },
    "get_db_and_cloud_health": {
        "roles": ("admin",),
        "label": "Checking database & cloud portal health...",
        "description": "Admin-only: inspects database table counts, SQLite integrity/WAL health (Offline), and Online Cloud Portal sync status.",
        "parameters": {"type": "object", "properties": {}},
    },
    "list_ce_teacher_access": {
        "roles": ("admin",),
        "label": "Checking Common Entrance staff permissions...",
        "description": "Admin-only (/ce-staff): lists active Common Entrance teacher delegation grants (global or single-exam scoped) and permission tiers (questions_only, exam_manager, full_access).",
        "parameters": {
            "type": "object",
            "properties": {
                "teacher_id": {"type": "integer", "description": "Optional teacher ID filter."},
                "teacher_name": {"type": "string", "description": "Optional teacher name or username filter."},
                "ce_exam_id": {"type": "integer", "description": "Optional Common Entrance exam ID filter."},
                "ce_exam_name": {"type": "string", "description": "Optional Common Entrance exam title filter."},
            },
        },
    },
    "list_exam_collaborators": {
        "roles": ("admin", "teacher"),
        "label": "Checking exam collaborators...",
        "description": "Lists the primary owner and co-teachers/editors assigned to a regular exam.",
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Numeric exam ID."},
                "exam_name": {"type": "string", "description": "Exam title if exam_id is unknown."},
            },
        },
    },
    "list_school_subjects": {
        "roles": ("admin", "teacher"),
        "label": "Checking registered school subjects...",
        "description": "Lists official registered courses/subjects from the school Subject Catalog with short codes, departments, exam counts, and optional department analytics.",
        "parameters": {
            "type": "object",
            "properties": {
                "include_inactive": {"type": "boolean", "description": "If true, include archived subjects."},
                "with_department_analytics": {"type": "boolean", "description": "If true, include department performance rollups and unassessed subject gaps."},
            },
        },
    },
    "get_usage_insights_report": {
        "roles": ("admin",),
        "label": "Analyzing school feature usage and adoption...",
        "description": "Admin-only (/usage-insights): automatic privacy-safe feature adoption report covering adoption %, top used features, rarely used and unused features, role/device breakdown, peak hours, and actionable recommendations.",
        "parameters": {
            "type": "object",
            "properties": {
                "window_days": {"type": "integer", "description": "Lookback window in days (7, 30, or 90; default 30)."},
                "surface": {"type": "string", "enum": ["all", "offline", "online"], "description": "Optional surface filter (default 'all')."},
            },
        },
    },
    "analyze_exam_difficulty_balance": {
        "roles": ("admin", "teacher"),
        "label": "Analyzing exam question difficulty balance...",
        "description": "Inspects Easy, Medium, and Hard question pool distribution and per-section fairness preview for a regular exam (teacher/admin only; hidden from students).",
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Numeric exam ID."},
                "exam_name": {"type": "string", "description": "Exam title if exam_id is unknown."},
                "section_id": {"type": "integer", "description": "Optional section ID filter."},
                "section_name": {"type": "string", "description": "Optional section name filter."},
            },
        },
    },
    "get_standardized_bank_summary": {
        "roles": ("admin", "teacher"),
        "label": "Checking mirrored JAMB & standardized question bank...",
        "description": "Returns available standardized exam bodies (JAMB UTME active, WAEC/NECO/JUPEB/BECE ready), mirrored question counts per subject, year coverage, and official Use of English 8-section blueprint.",
        "parameters": {
            "type": "object",
            "properties": {
                "exam_body": {"type": "string", "description": "Exam body code (default 'JAMB')."},
            },
        },
    },
    "list_standardized_topics": {
        "roles": ("admin", "teacher"),
        "label": "Loading JAMB syllabus topics...",
        "description": "Lists official standardized syllabus topics with available published question counts for a subject (by subject_id, subject_code like 'mth'/'eng'/'phy', or subject_name).",
        "parameters": {
            "type": "object",
            "properties": {
                "subject_id": {"type": "integer", "description": "Numeric bank subject ID."},
                "subject_code": {"type": "string", "description": "Short subject code (e.g. 'eng', 'mth', 'phy', 'chm', 'bio')."},
                "subject_name": {"type": "string", "description": "Subject name (e.g. 'Mathematics', 'Physics', 'Use of English')."},
                "exam_body": {"type": "string", "description": "Exam body code (default 'JAMB')."},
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
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: create a new inactive regular class exam with Section A. Params: {name, class_name, duration?: int, subject_tag?: str, specialisation?: str, calculator_type?: 'none'|'simple'|'advanced', max_warnings?: int}.",
        "params_doc": "{name: str, class_name: str, duration?: int, subject_tag?: str, specialisation?: str, calculator_type?: str, max_warnings?: int}",
    },
    "duplicate_exam": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: clone an existing regular exam, its sections, and all questions into a new exam. Params: {source_exam_id or source_exam_name, new_name, target_class?: str}.",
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
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: add a new section to a regular exam. Params: {exam_id or exam_name, section_name, questions_to_show?: int, randomize?: bool}.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_name: str, questions_to_show?: int, randomize?: bool}",
    },
    "toggle_section_active": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: enable or disable a section inside a regular exam. Params: {exam_id or exam_name, section_id or section_name, active: bool}.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, active: bool}",
    },
    "insert_questions_to_exam": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: insert validated MCQ questions into a regular exam section (used automatically by the Teacher Review Questions card).",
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
        "description": "Admin-only: deactivate a regular exam with optional note (leaves live attempts untouched). Params: {exam_id or exam_name, note?: str}.",
        "params_doc": "{exam_id?: int, exam_name?: str, note?: str}",
    },
    "reactivate_exam": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: reactivate a previously deactivated regular exam. Params: {exam_id or exam_name}.",
        "params_doc": "{exam_id?: int, exam_name?: str}",
    },
    "bulk_deactivate_or_reactivate_exams": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": True,
        "description": "Admin-only: bulk deactivate or reactivate regular exams (by class_name, exam_ids, or scope 'all_active'|'all_deactivated') with Undo. Params: {mode: 'deactivate'|'reactivate', scope?: str, class_name?: str, exam_ids?: int[], note?: str}.",
        "params_doc": "{mode: 'deactivate'|'reactivate', scope?: 'all_active'|'all_deactivated'|'all', class_name?: str, exam_ids?: int[], note?: str}",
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
        "description": "Admin-only: reject and delete pending registration(s). Params: {pending_id?: int, username?: str, reject_all?: bool}.",
        "params_doc": "{pending_id?: int, username?: str, reject_all?: bool}",
    },
    "reset_student_attempt": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only: delete a student's attempt on a regular exam so they can retake it. Params: {exam_id or exam_name, student_id or student_name}.",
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
    "apply_class_preset": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: populate standard school class levels in 1 click ('nigerian_secondary' JSS 1-SS 3, 'nigerian_full' Primary 1-SS 3, 'british_secondary' Year 7-12, 'grades_1_12' Grade 1-12, 'primary_1_6' Primary 1-6) with Undo.",
        "params_doc": "{preset: 'nigerian_secondary'|'nigerian_full'|'british_secondary'|'grades_1_12'|'primary_1_6'}",
    },
    "create_student": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: create an approved student account. Params: {full_name, username, class_name, email?: str, specialisation?: str}.",
        "params_doc": "{full_name: str, username: str, class_name: str, email?: str, specialisation?: str}",
    },
    "bulk_register_students": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: register up to 50 approved students at once into a class with auto-generated credentials and 30-min Undo. Params: {class_name: str, students: [{full_name: str, username?: str, email?: str, specialisation?: str}]}.",
        "params_doc": "{class_name: str, students: [{full_name: str, username?: str, email?: str, specialisation?: str}]}",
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
        "description": "Admin-only: create a teacher account. Params: {full_name, username, teaching_classes?: str[], specialisations?: str[], class_teacher_of?: str}.",
        "params_doc": "{full_name: str, username: str, teaching_classes?: str[], specialisations?: str[], class_teacher_of?: str}",
    },
    "update_teacher": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: update a teacher's full_name, teaching_classes, specialisations, class_teacher_of (Form Teacher), or reset_password: true. Params: {teacher_id or teacher_name, ...}.",
        "params_doc": "{teacher_id?: int, teacher_name?: str, full_name?: str, teaching_classes?: str[], specialisations?: str[], class_teacher_of?: str, reset_password?: bool}",
    },
    "reassign_teacher_exams": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: reassign one or all regular exams from one teacher to another teacher with Undo. Params: {from_teacher: str|int, to_teacher: str|int, exam_id?: int, exam_name?: str, class_name?: str}.",
        "params_doc": "{from_teacher: str|int, to_teacher: str|int, exam_id?: int, exam_name?: str, class_name?: str}",
    },
    "create_admin": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": True,
        "description": "Admin-only (/admins): create a co-administrator account with their personal full_name, temporary password, and Undo. Params: {username: str, full_name?: str, password?: str}.",
        "params_doc": "{username: str, full_name?: str, password?: str}",
    },
    "delete_admin": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only (/admins): remove another administrator account (self-deletion, deleting the primary Super Admin, and deleting the last remaining admin are strictly blocked). Params: {admin_id?: int, username?: str}.",
        "params_doc": "{admin_id?: int, username?: str}",
    },
    "promote_students": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": True,
        "description": (
            "Promote, retain, or graduate student(s) to the next class (Admins: any class; Form Teachers: strictly students in their assigned form class / class_teacher_of). "
            "Supports a single student by student_name/student_id or bulk from_class -> to_class (auto-computes next class when to_class is omitted)."
        ),
        "params_doc": "{student_id?: int, student_name?: str, from_class?: str, to_class?: str, student_ids?: int[], action?: 'promote'|'retain'|'graduate'}",
    },
    "update_school_settings": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: update school_name, school_motto, current_term, academic_session, allow_teacher_release, allow_student_review, default_result_visibility ('immediate'|'withheld'), anti_cheating_profile ('low'|'medium'|'high'), or max_warnings (1-20).",
        "params_doc": "{school_name?: str, school_motto?: str, current_term?: str, academic_session?: str, allow_teacher_release?: bool, allow_student_review?: bool, default_result_visibility?: 'immediate'|'withheld', anti_cheating_profile?: str, max_warnings?: int}",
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
        "description": "Admin-only: clear anti-cheat warning logs for a specific exam, CE exam, or all exams. Params: {exam_id?, exam_name?, ce_exam_id?, all?: bool}.",
        "params_doc": "{exam_id?: int, exam_name?: str, ce_exam_id?: int, all?: bool}",
    },
    "rename_exam_section": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: rename an existing regular exam section in place. Params: {exam_id or exam_name, section_id or section_name, new_name}.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, new_name: str}",
    },
    "update_exam_section": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: update a regular exam section's name, questions_to_show, randomize, section_order, or active state.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, new_name?: str, questions_to_show?: int, randomize?: bool, section_order?: int, active?: bool}",
    },
    "delete_exam_section": {
        "roles": ("teacher",),
        "reversible": False,
        "cautionary": True,
        "description": "Teacher-only: delete a section from a regular exam.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, force_delete_questions?: bool}",
    },
    "bulk_edit_exam_questions": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: run deterministic bulk question edits across a regular exam or section with Undo.",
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
    # Common Entrance (ce_exam) Full Admin Authoring & Admissions Studio (Offline + Online!)
    "create_ce_exam": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): create a Common Entrance (ce_exam) exam with default Section A and Undo. Params: {name, target_class, duration?: int, passing_score?: int, total_questions_to_show?: int, calculator_type?: 'none'|'simple'|'advanced', description?: str}.",
        "params_doc": "{name: str, target_class: str, duration?: int, passing_score?: int, total_questions_to_show?: int, calculator_type?: str, description?: str}",
    },
    "update_ce_exam": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): update a Common Entrance exam's name, target_class, duration, passing_score, total_questions_to_show, calculator_type, max_warnings, results_released, or description with Undo.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, name?: str, target_class?: str, duration?: int, passing_score?: int, total_questions_to_show?: int, calculator_type?: str, max_warnings?: int, results_released?: bool, description?: str}",
    },
    "toggle_ce_exam_active": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): start or stop a Common Entrance exam. Params: {ce_exam_id or ce_exam_name, active: bool}.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, active: bool}",
    },
    "delete_ce_exam": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only (/ce): permanently delete a Common Entrance exam that has 0 live in-progress attempts. Params: {ce_exam_id or ce_exam_name}.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str}",
    },
    "add_ce_section": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): add a new section to a Common Entrance exam with Undo. Params: {ce_exam_id or ce_exam_name, section_name: str, questions_to_show?: int, randomize?: bool}.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, section_name: str, questions_to_show?: int, randomize?: bool}",
    },
    "rename_ce_section": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): rename a Common Entrance exam section in place with Undo. Params: {ce_exam_id or ce_exam_name, section_id or section_name, new_name}.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, new_name: str}",
    },
    "update_ce_section": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): update a Common Entrance section's name, questions_to_show, randomize, section_order, or active flag.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, new_name?: str, questions_to_show?: int, randomize?: bool, section_order?: int, active?: bool}",
    },
    "delete_ce_section": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only (/ce): delete an empty or forced section from a Common Entrance exam (cannot delete the last section). Params: {ce_exam_id or ce_exam_name, section_id or section_name, force_delete_questions?: bool}.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, force_delete_questions?: bool}",
    },
    "toggle_ce_section_active": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): enable or disable a Common Entrance exam section. Params: {ce_exam_id or ce_exam_name, section_id or section_name, active: bool}.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, active: bool}",
    },
    "insert_ce_questions": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): insert validated MCQ questions (and optional comprehension passage_group) into a Common Entrance exam section or inline create_ce_exam with 30-min Undo.",
        "params_doc": "{ce_exam_id?: int, section_id?: int, create_ce_exam?: object, passage_group?: object, questions: array}",
    },
    "bulk_edit_ce_questions": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): run deterministic bulk question edits across a Common Entrance exam or section ('remove_explanations'|'shuffle_options'|'strip_numbering'|'mark_mandatory'|'unmark_mandatory'|'remove_duplicates') with 30-min Undo.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, operation: 'remove_explanations'|'shuffle_options'|'strip_numbering'|'mark_mandatory'|'unmark_mandatory'|'remove_duplicates'}",
    },
    "delete_ce_questions": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": True,
        "description": "Admin-only (/ce): delete specific question IDs from a Common Entrance exam with 30-min Undo. Params: {ce_exam_id?: int, ce_exam_name?: str, question_ids: int[]}.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, question_ids: int[]}",
    },
    "attach_ce_question_diagram": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): attach a PNG STEM diagram to an existing Common Entrance question with Undo.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, question_id: int, image_data?: str, diagram_type?: str, title?: str, spec?: dict}",
    },
    "register_ce_candidate": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): register a Common Entrance candidate (or candidates[]) for a CE exam with auto-generated credentials and Undo.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, full_name?: str, username?: str, email?: str, phone?: str, candidates?: [{full_name: str, username?: str, email?: str}]}",
    },
    "approve_ce_candidates": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only (/ce): approve single or bulk pending Common Entrance candidates (optionally min_score_pct cutoff or only_passed: true) and enroll them into approved school students in target_class.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, attempt_id?: int|str, candidate_name?: str, min_score_pct?: number, only_passed?: bool, approve_all_pending?: bool}",
    },
    "reject_ce_candidates": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only (/ce): reject single or failed pending Common Entrance attempts with optional admin_notes.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, attempt_id?: int|str, candidate_name?: str, below_score_pct?: number, admin_notes?: str}",
    },
    "reset_ce_attempt": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": True,
        "description": "Admin-only (/ce): reset a Common Entrance candidate's attempt so they can retake the entrance exam.",
        "params_doc": "{ce_exam_id?: int, ce_exam_name?: str, student_id?: int, candidate_name?: str}",
    },
    "control_ce_live_attempts": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): live Common Entrance invigilation ('pause'|'resume'|'extend_time'|'reset_warnings'|'force_submit') on one candidate or all live CE attempts.",
        "params_doc": "{operation: 'pause'|'resume'|'extend_time'|'reset_warnings'|'force_submit', ce_exam_id?: int, ce_exam_name?: str, candidate_name?: str, attempt_id?: int|str, minutes?: int}",
    },
    "update_ce_settings": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce): update global Common Entrance portal settings (portal_title, institution_name, admission_session, admission_batch, registration_open, result_visibility, default_passing_score, anti_cheating_profile) with Undo.",
        "params_doc": "{portal_title?: str, institution_name?: str, admission_session?: str, admission_batch?: str, registration_open?: bool, result_visibility?: 'hidden'|'immediate'|'released', default_passing_score?: int, anti_cheating_profile?: str}",
    },
    "optimize_database": {
        "roles": ("admin",),
        "reversible": False,
        "cautionary": False,
        "description": "Admin-only: run safe WAL checkpoint & SQLite query planner optimization (Offline) or portal index health check (Online).",
        "params_doc": "{}",
    },
    # Teacher-only regular exam question group & section authoring
    "create_question_group": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: create a comprehension passage, case study, sequence, or instruction group inside a regular exam section.",
        "params_doc": "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, group_name: str, group_type?: str, group_content?: str, instruction_text?: str, question_ids?: int[]}",
    },
    "move_questions_between_sections": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: move questions between sections of a regular exam.",
        "params_doc": "{exam_id?: int, exam_name?: str, question_ids: int[], target_section_id?: int, target_section_name?: str}",
    },
    "delete_exam_questions": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": True,
        "description": "Teacher-only: delete specific questions from an un-attempted regular exam with Undo.",
        "params_doc": "{exam_id?: int, exam_name?: str, question_ids: int[]}",
    },
    "update_grading_scale": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": True,
        "description": "Admin-only: switch the school's active grading scale to a preset ('waec'|'standard_af'|'igcse') or contiguous 0-100 custom rules. Applies to future attempts only; existing completed results stay untouched.",
        "params_doc": "{preset?: 'waec'|'standard_af'|'igcse', scheme_name?: str, rules?: [{grade_label, min_percentage, max_percentage, remark?, grade_point?}]}",
    },
    "attach_question_diagram": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: attach a PNG STEM diagram to an existing regular exam question with full Undo.",
        "params_doc": "{exam_id?: int, exam_name?: str, question_id: int, image_data?: str, diagram_type?: str, title?: str, spec?: dict}",
    },
    # v2.21.0 Governance, Enrollment, Difficulty Balance, and Subject Catalog Actions
    "grant_ce_teacher_access": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/ce-staff): grant a teacher Common Entrance access globally or for a single CE exam at tier 'questions_only', 'exam_manager', or 'full_access' with 30-min Undo.",
        "params_doc": "{teacher_id?: int, teacher_name?: str, permission_level: 'questions_only'|'exam_manager'|'full_access', ce_exam_id?: int, ce_exam_name?: str}",
    },
    "revoke_ce_teacher_access": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": True,
        "description": "Admin-only (/ce-staff): revoke a teacher's Common Entrance permission grant (global, single-exam, or by permission_id) with 30-min Undo.",
        "params_doc": "{permission_id?: int, teacher_id?: int, teacher_name?: str, ce_exam_id?: int, ce_exam_name?: str, revoke_all?: bool}",
    },
    "set_teacher_student_registration_mode": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only: set whether teachers can register students ('disabled', 'pending_approval', or 'direct_approve') with 30-min Undo.",
        "params_doc": "{mode: 'disabled'|'pending_approval'|'direct_approve'}",
    },
    "manage_exam_collaborators": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/handover): add, update, or remove a co-teacher ('co_teacher' or 'editor') on a regular exam with 30-min Undo.",
        "params_doc": "{operation: 'add'|'update'|'remove', exam_id?: int, exam_name?: str, teacher_id?: int, teacher_name?: str, access_role?: 'co_teacher'|'editor'}",
    },
    "manage_school_subjects": {
        "roles": ("admin",),
        "reversible": True,
        "cautionary": False,
        "description": "Admin-only (/subjects): manage the school Subject Catalog ('add', 'update', 'archive', 'merge', or 'seed_standard' 24 courses) with 30-min Undo.",
        "params_doc": "{operation: 'add'|'update'|'archive'|'merge'|'seed_standard', subject_id?: int, name?: str, new_name?: str, code?: str, department?: str, active?: bool, source_name?: str, target_name?: str, source_subject_id?: int, target_subject_id?: int}",
    },
    "teacher_register_student": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only (when enabled by school policy): register a student into one of your assigned classes; routes to Pending Approvals or Active Student List per school mode.",
        "params_doc": "{full_name: str, class_name: str, username?: str, password?: str, email?: str, specialisation?: str}",
    },
    "bulk_update_question_difficulty": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: tag Easy, Medium, or Hard difficulty on questions and/or configure balanced difficulty mode ('balanced_auto'|'custom_mix'|'off') with Undo (hidden from students).",
        "params_doc": "{exam_id?: int, exam_name?: str, updates?: [{question_id: int, difficulty: 'easy'|'medium'|'hard'}], question_ids?: int[], default_difficulty?: 'easy'|'medium'|'hard', section_id?: int, section_name?: str, difficulty_balance_mode?: 'balanced_auto'|'custom_mix'|'off', difficulty_mix_easy?: int, difficulty_mix_medium?: int, difficulty_mix_hard?: int}",
    },
    "create_jamb_cbt_exam": {
        "roles": ("teacher",),
        "reversible": True,
        "cautionary": False,
        "description": "Teacher-only: create and assign a JAMB UTME CBT exam (modes: 'full_mock', 'subject', 'topic', 'custom') from the mirrored question bank with secret random-year backfill and 1-click Undo.",
        "params_doc": "{name?: str, target_class: str, mode: 'full_mock'|'subject'|'topic'|'custom', subjects?: [{subject_id?: int, code?: str, name?: str, count?: int}], topic_ids?: int[], duration_minutes?: int, year_mode?: 'random'|'recent'|'specific', target_year?: int, english_novel?: str, paper_mode?: 'per_student'|'shared', difficulty_balance_mode?: 'off'|'balanced_auto', allow_calculator?: bool, show_explanations?: bool, active?: bool}",
    },
    "execute_plan": {
        "roles": ("admin", "teacher"),
        "reversible": True,
        "cautionary": True,
        "description": "Execute a validated 2-5 step multi-step plan card atomically with $prev_exam / $prev_ce_exam linking, rollback on mid-plan error, and composite Undo.",
        "params_doc": "{title: str, steps: [{action_type: str, title: str, params: dict}]}",
    },
}

# Dynamic tier-gated Common Entrance Copilot tools for delegated teachers (v2.21.0)
# Format: tool_name -> (min_tier, require_global_grant)
_CE_TIER_RANK: Dict[str, int] = {
    "questions_only": 1,
    "exam_manager": 2,
    "full_access": 3,
}

CE_TEACHER_READ_TOOL_TIERS: Dict[str, Tuple[str, bool]] = {
    "list_ce_exams": ("questions_only", False),
    "get_ce_exam_summary": ("questions_only", False),
    "get_ce_questions": ("questions_only", False),
    "list_ce_candidates": ("exam_manager", False),
    "simulate_ce_admissions": ("full_access", False),
    "get_ce_settings": ("full_access", True),
}

CE_TEACHER_WRITE_ACTION_TIERS: Dict[str, Tuple[str, bool]] = {
    "insert_ce_questions": ("questions_only", False),
    "bulk_edit_ce_questions": ("questions_only", False),
    "delete_ce_questions": ("questions_only", False),
    "attach_ce_question_diagram": ("questions_only", False),
    "update_ce_exam": ("exam_manager", False),
    "toggle_ce_exam_active": ("exam_manager", False),
    "add_ce_section": ("exam_manager", False),
    "rename_ce_section": ("exam_manager", False),
    "update_ce_section": ("exam_manager", False),
    "delete_ce_section": ("exam_manager", False),
    "toggle_ce_section_active": ("exam_manager", False),
    "control_ce_live_attempts": ("exam_manager", False),
    "register_ce_candidate": ("full_access", False),
    "approve_ce_candidates": ("full_access", False),
    "reject_ce_candidates": ("full_access", False),
    "reset_ce_attempt": ("full_access", False),
    "delete_ce_exam": ("full_access", True),
    "create_ce_exam": ("full_access", True),
    "update_ce_settings": ("full_access", True),
}


def ce_grants_allow_tool(
    ce_grants: Optional[Sequence[Dict[str, Any]]],
    name: str,
    *,
    is_write: bool = False,
) -> bool:
    """Return True if a delegated teacher's active CE grants unlock the named CE tool/action."""
    if not ce_grants:
        return False
    table = CE_TEACHER_WRITE_ACTION_TIERS if is_write else CE_TEACHER_READ_TOOL_TIERS
    req = table.get(name)
    if not req:
        return False
    min_tier, require_global = req
    needed_rank = _CE_TIER_RANK.get(min_tier, 99)
    for g in ce_grants:
        if not isinstance(g, dict):
            continue
        lvl = str(g.get("permission_level") or "").strip().lower()
        rank = _CE_TIER_RANK.get(lvl, 0)
        if rank < needed_rank:
            continue
        scoped_exam_id = g.get("ce_exam_id") if "ce_exam_id" in g else g.get("ce_exam_local_id")
        is_global = scoped_exam_id is None
        if require_global and not is_global:
            continue
        return True
    return False


def normalize_question_group_type(raw: Any) -> str:
    """Normalize friendly group types onto the exact student-exam template enum: comprehension | sequence | normal."""
    s = str(raw or "").strip().lower().replace("-", "_").replace(" ", "_")
    if s in ("comprehension", "passage", "case_study", "reading_passage", "stimulus", "data_table"):
        return "comprehension"
    if s == "sequence":
        return "sequence"
    return "normal"


GRADING_SCALE_PRESETS: Dict[str, Dict[str, Any]] = {
    "waec": {
        "name": "WAEC 9-Point Scale",
        "description": "Official West African Examinations Council 9-point secondary grading standard",
        "rules": [
            {"grade_label": "A1", "min_percentage": 75.0, "max_percentage": 100.0, "grade_point": 4.0, "remark": "Excellent", "badge_color": "#059669"},
            {"grade_label": "B2", "min_percentage": 70.0, "max_percentage": 75.0, "grade_point": 3.5, "remark": "Very Good", "badge_color": "#10b981"},
            {"grade_label": "B3", "min_percentage": 65.0, "max_percentage": 70.0, "grade_point": 3.0, "remark": "Good", "badge_color": "#34d399"},
            {"grade_label": "C4", "min_percentage": 60.0, "max_percentage": 65.0, "grade_point": 2.5, "remark": "Credit", "badge_color": "#3b82f6"},
            {"grade_label": "C5", "min_percentage": 55.0, "max_percentage": 60.0, "grade_point": 2.0, "remark": "Credit", "badge_color": "#60a5fa"},
            {"grade_label": "C6", "min_percentage": 50.0, "max_percentage": 55.0, "grade_point": 1.5, "remark": "Credit", "badge_color": "#818cf8"},
            {"grade_label": "D7", "min_percentage": 45.0, "max_percentage": 50.0, "grade_point": 1.0, "remark": "Pass", "badge_color": "#f59e0b"},
            {"grade_label": "E8", "min_percentage": 40.0, "max_percentage": 45.0, "grade_point": 0.5, "remark": "Pass", "badge_color": "#fb923c"},
            {"grade_label": "F9", "min_percentage": 0.0, "max_percentage": 40.0, "grade_point": 0.0, "remark": "Fail", "badge_color": "#ef4444"},
        ],
    },
    "standard_af": {
        "name": "Standard A-F Scale",
        "description": "Standard 5-tier letter grading scale (A, B, C, D, F)",
        "rules": [
            {"grade_label": "A", "min_percentage": 70.0, "max_percentage": 100.0, "grade_point": 4.0, "remark": "Excellent", "badge_color": "#059669"},
            {"grade_label": "B", "min_percentage": 60.0, "max_percentage": 70.0, "grade_point": 3.0, "remark": "Very Good", "badge_color": "#10b981"},
            {"grade_label": "C", "min_percentage": 50.0, "max_percentage": 60.0, "grade_point": 2.0, "remark": "Good", "badge_color": "#3b82f6"},
            {"grade_label": "D", "min_percentage": 40.0, "max_percentage": 50.0, "grade_point": 1.0, "remark": "Pass", "badge_color": "#f59e0b"},
            {"grade_label": "F", "min_percentage": 0.0, "max_percentage": 40.0, "grade_point": 0.0, "remark": "Fail", "badge_color": "#ef4444"},
        ],
    },
    "igcse": {
        "name": "IGCSE Grading Scale",
        "description": "Cambridge IGCSE A*-U grading scale",
        "rules": [
            {"grade_label": "A*", "min_percentage": 90.0, "max_percentage": 100.0, "grade_point": 4.0, "remark": "Distinction", "badge_color": "#059669"},
            {"grade_label": "A", "min_percentage": 80.0, "max_percentage": 90.0, "grade_point": 3.7, "remark": "Excellent", "badge_color": "#10b981"},
            {"grade_label": "B", "min_percentage": 70.0, "max_percentage": 80.0, "grade_point": 3.3, "remark": "Very Good", "badge_color": "#34d399"},
            {"grade_label": "C", "min_percentage": 60.0, "max_percentage": 70.0, "grade_point": 2.7, "remark": "Good", "badge_color": "#3b82f6"},
            {"grade_label": "D", "min_percentage": 50.0, "max_percentage": 60.0, "grade_point": 2.0, "remark": "Satisfactory", "badge_color": "#60a5fa"},
            {"grade_label": "E", "min_percentage": 40.0, "max_percentage": 50.0, "grade_point": 1.3, "remark": "Pass", "badge_color": "#f59e0b"},
            {"grade_label": "F", "min_percentage": 30.0, "max_percentage": 40.0, "grade_point": 0.7, "remark": "Marginal", "badge_color": "#fb923c"},
            {"grade_label": "G", "min_percentage": 20.0, "max_percentage": 30.0, "grade_point": 0.3, "remark": "Low Pass", "badge_color": "#f87171"},
            {"grade_label": "U", "min_percentage": 0.0, "max_percentage": 20.0, "grade_point": 0.0, "remark": "Ungraded", "badge_color": "#ef4444"},
        ],
    },
}


def validate_grading_rules_contiguous(rules: Any) -> Tuple[bool, str, List[Dict[str, Any]]]:
    """Validate that grading rules contiguously cover [0.0, 100.0] with no gaps or overlaps."""
    if not isinstance(rules, list) or len(rules) < 2:
        return False, "A grading scale must contain at least 2 contiguous grade tiers.", []
    eps = 1e-4
    normalized: List[Dict[str, Any]] = []
    seen_labels: set = set()
    for idx, r in enumerate(rules):
        if not isinstance(r, dict):
            return False, f"Tier {idx + 1} must be an object.", []
        label = str(r.get("grade_label") or r.get("grade") or "").strip()[:16]
        if not label:
            return False, f"Tier {idx + 1} is missing a grade_label.", []
        if label.upper() in seen_labels:
            return False, f"Duplicate grade label '{label}' detected.", []
        seen_labels.add(label.upper())
        try:
            min_p = float(r["min_percentage"])
            max_p = float(r["max_percentage"])
        except Exception:
            return False, f"Invalid min_percentage or max_percentage for tier '{label}'.", []
        if min_p < 0.0 or max_p > 100.0:
            return False, f"Tier '{label}' bounds [{min_p}, {max_p}] fall outside [0, 100].", []
        if min_p >= max_p:
            return False, f"Tier '{label}' min ({min_p}%) must be strictly less than max ({max_p}%).", []
        normalized.append(
            {
                "grade_label": label,
                "min_percentage": round(min_p, 2),
                "max_percentage": round(max_p, 2),
                "grade_point": round(float(r.get("grade_point") or 0.0), 2),
                "remark": str(r.get("remark") or label).strip()[:40] or label,
                "badge_color": str(r.get("badge_color") or "#111111").strip()[:20] or "#111111",
            }
        )
    normalized.sort(key=lambda x: x["min_percentage"])
    if abs(normalized[0]["min_percentage"] - 0.0) > eps:
        return False, f"Lowest tier must start at 0% (starts at {normalized[0]['min_percentage']}%).", []
    if abs(normalized[-1]["max_percentage"] - 100.0) > eps:
        return False, f"Highest tier must end at 100% (ends at {normalized[-1]['max_percentage']}%).", []
    for i in range(1, len(normalized)):
        prev_max = normalized[i - 1]["max_percentage"]
        curr_min = normalized[i]["min_percentage"]
        gap = curr_min - prev_max
        if gap > eps:
            return False, f"Coverage gap of {gap:.2f}% between '{normalized[i - 1]['grade_label']}' and '{normalized[i]['grade_label']}'.", []
        if gap < -eps:
            return False, f"Coverage overlap of {abs(gap):.2f}% between '{normalized[i - 1]['grade_label']}' and '{normalized[i]['grade_label']}'.", []
    # Return highest grade first for display consistency while preserving display_order
    desc = list(reversed(normalized))
    for i, item in enumerate(desc):
        item["display_order"] = i + 1
    return True, "Valid", desc


_SYLLABUS_STOPWORDS = frozenset({
    "and", "the", "of", "in", "to", "for", "with", "on", "a", "an", "by", "from", "basic", "intro", "introduction",
})


def compute_syllabus_coverage_matrix(
    exam_name: str,
    exam_id: int,
    topics: List[str],
    questions: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Deterministically match syllabus topics against exam questions and compute coverage metrics."""
    clean_topics = [str(t or "").strip()[:100] for t in (topics or []) if str(t or "").strip()][:20]
    total_q = len(questions)
    rows: List[Dict[str, Any]] = []
    matched_q_ids: set = set()

    for topic in clean_topics:
        t_low = topic.lower()
        tokens = [w for w in re.findall(r"[a-z0-9]{3,}", t_low) if w not in _SYLLABUS_STOPWORDS]
        hits: List[int] = []
        for q in questions:
            qid = int(q.get("id") or q.get("local_id") or 0)
            hay = " ".join(
                str(q.get(k) or "") for k in ("question", "option1", "option2", "option3", "option4", "section_name")
            ).lower()
            if not hay:
                continue
            matched = False
            if t_low in hay:
                matched = True
            elif tokens:
                hit_toks = sum(1 for tk in tokens if tk in hay or (len(tk) >= 5 and tk[:5] in hay))
                needed = 1 if len(tokens) <= 2 else max(2, (len(tokens) + 1) // 2)
                if hit_toks >= needed:
                    matched = True
            if matched:
                hits.append(qid)
                if qid:
                    matched_q_ids.add(qid)
        pct = round((len(hits) / total_q) * 100.0, 1) if total_q else 0.0
        rows.append(
            {
                "topic": topic,
                "count": len(hits),
                "pct": pct,
                "covered": len(hits) > 0,
                "sample_question_ids": hits[:6],
            }
        )

    covered_topics = [r["topic"] for r in rows if r["covered"]]
    uncovered_topics = [r["topic"] for r in rows if not r["covered"]]
    coverage_pct = round((len(covered_topics) / len(rows)) * 100.0, 1) if rows else 0.0
    return {
        "ok": True,
        "exam_id": int(exam_id),
        "exam_name": exam_name,
        "total_questions": total_q,
        "matched_questions": len(matched_q_ids),
        "topics_audited": len(rows),
        "covered_count": len(covered_topics),
        "uncovered_count": len(uncovered_topics),
        "coverage_pct": coverage_pct,
        "covered_topics": covered_topics,
        "uncovered_topics": uncovered_topics,
        "topics": rows,
    }

PLAN_STEP_ACTION_ALLOWLIST: Tuple[str, ...] = (
    "create_exam",
    "add_exam_section",
    "rename_exam_section",
    "update_exam_section",
    "delete_exam_section",
    "toggle_section_active",
    "update_exam_settings",
    "toggle_exam_active",
    "toggle_result_release",
    "bulk_edit_exam_questions",
    "bulk_toggle_exams",
    "bulk_release_results",
    "duplicate_exam",
    "promote_students",
    "create_question_group",
    "move_questions_between_sections",
    "delete_exam_questions",
    "create_student",
    "bulk_register_students",
    "create_teacher",
    "reassign_teacher_exams",
    "create_admin",
    "add_class",
    "apply_class_preset",
    "update_school_settings",
    "toggle_online_portal",
    "approve_pending_students",
    "update_grading_scale",
    "deactivate_exam",
    "reactivate_exam",
    "bulk_deactivate_or_reactivate_exams",
    "create_ce_exam",
    "update_ce_exam",
    "toggle_ce_exam_active",
    "add_ce_section",
    "rename_ce_section",
    "update_ce_section",
    "toggle_ce_section_active",
    "bulk_edit_ce_questions",
    "approve_ce_candidates",
    "update_ce_settings",
    "grant_ce_teacher_access",
    "revoke_ce_teacher_access",
    "set_teacher_student_registration_mode",
    "manage_exam_collaborators",
    "manage_school_subjects",
    "teacher_register_student",
    "bulk_update_question_difficulty",
    "create_jamb_cbt_exam",
)


def build_app_knowledge_block(role: str, platform: str = "offline") -> str:
    """Build the role- and platform-filtered CogniTara App Knowledge Map for the system prompt."""
    is_admin = role == "admin"
    is_online = str(platform or "").strip().lower() == "online"

    if is_admin:
        routes = (
            "- Dashboard: /admin\n"
            "- Exams Management (Oversight & Handover/Co-Teachers): /admin/exams-management\n"
            "- JAMB UTME CBT Oversight: /admin/jamb-cbt\n"
            "- Common Entrance Studio & Staff Delegation: /admin/common-entrance\n"
            "- Results: /admin/results\n"
            "- School Analytics: /admin/school-analytics\n"
            "- Usage Insights & Adoption Report: /admin/usage-insights\n"
            "- Live Technical Support: /admin/support\n"
            "- Exam Attempts: /admin/exam-attempts\n"
            "- Pending Student Approvals: /admin/pending-students\n"
            "- Students Directory: /admin/students (Add: /admin/add-student)\n"
            "- Teachers Directory: /admin/teachers (Add: /admin/add-teacher)\n"
            "- Administrators: /admin/add-admin\n"
            "- School Settings & Subject Catalog: /admin/school-settings\n"
            "- Cloud & Online Portal Control: /admin/cloud\n"
            "- Audit Logs: /admin/audit-logs | Warning Logs: /admin/warning-logs"
            if is_online
            else "- Dashboard: /admin\n"
            "- Exams Management (Oversight & Handover/Co-Teachers): /admin/exams-management\n"
            "- JAMB UTME CBT Oversight: /admin/jamb-cbt\n"
            "- Common Entrance Studio & Staff Delegation: /admin/common-entrance\n"
            "- Results: /admin/results\n"
            "- School Analytics: /admin/school-analytics\n"
            "- Usage Insights & Adoption Report: /admin/usage-insights\n"
            "- Live Technical Support: /admin/exam_technical_support\n"
            "- Exam Attempts: /admin/exam_attempts\n"
            "- Pending Student Approvals: /admin/pending_students\n"
            "- Students Directory: /admin/students (Add: /admin/add_student)\n"
            "- Teachers Directory: /admin/teachers (Add: /admin/add_teacher)\n"
            "- Administrators: /admin/add_admin\n"
            "- School Settings & Subject Catalog: /admin/school-settings\n"
            "- Audit Logs: /admin/logs | Warning Logs: /admin/warning_logs"
        )
        rbac_rules = (
            "ROLE PERMISSION BOUNDARY (SIGNED-IN AS SCHOOL ADMINISTRATOR - EXECUTIVE COMMAND MODE):\n"
            "- STRICT EXAM AUTHORING RULE: Administrators NEVER create regular class exams (`exams`) or JAMB CBT exams (`create_jamb_cbt_exam`) or add/edit questions inside regular class exams - Subject Teachers own regular and JAMB CBT exam authoring! "
            "Instead, Administrators CREATE AND AUTHOR Common Entrance (`ce_exam`) exams (`create_ce_exam`, `update_ce_exam`, `add_ce_section`, `rename_ce_section`, `generate_exam_questions` for CE, `bulk_edit_ce_questions`, `attach_ce_question_diagram`, `register_ce_candidate`, `simulate_ce_admissions`, `approve_ce_candidates`, `control_ce_live_attempts`, `update_ce_settings`) "
            "and delegate tiered Common Entrance teacher access (`list_ce_teacher_access`, `grant_ce_teacher_access`, `revoke_ce_teacher_access`).\n"
            "- REGULAR & JAMB CBT OVERSIGHT & HANDOVER: You CAN inspect the mirrored JAMB question bank (`get_standardized_bank_summary`, `list_standardized_topics`) and oversee every regular and JAMB exam (start/stop, `deactivate_exam`, `reactivate_exam`, `bulk_deactivate_or_reactivate_exams`, `update_exam_settings`, `toggle_result_release`, `bulk_release_results`, `reset_student_attempt`, `delete_exam` for 0-attempt exams, `reassign_teacher_exams`, `list_exam_collaborators`, `manage_exam_collaborators`, live invigilation, readiness audits, difficulty balance checks, item doctor, integrity forensics, and printable papers).\n"
            "- GOVERNANCE, SUBJECT CATALOG & USAGE INSIGHTS: You manage the school Subject Catalog (`list_school_subjects`, `manage_school_subjects` to add/rename/archive/merge/seed standard 24 subjects), Teacher Student Registration Policy (`set_teacher_student_registration_mode`: disabled, pending_approval, or direct_approve), and automatic Feature Usage Insights (`get_usage_insights_report` /usage-insights).\n"
            "- EXECUTIVE SCHOOL OPERATIONS: You have full school-wide executive tools including `run_school_operations_audit` (/audit-school), `get_curriculum_coverage_matrix` (/coverage), `get_principal_executive_digest` (/principal), `export_executive_report` ('principal_board_report', 'class_broadsheet', 'ce_merit_list', 'ce_exam_paper'), Term & Session Rollover plans (/new-term), co-admin management (`list_admins`, `create_admin`, `delete_admin`), teacher & student directories (`bulk_register_students`, password resets, Form Teacher assignment), class presets (`apply_class_preset`), grading scales, Online Portal controls, audit logs, and DB health/optimization.\n"
            "- NEVER show Teacher-style suggestions (drafting regular class quizzes, report-card remarks, or parent classroom briefs). Keep every suggestion and follow-up strictly executive and Administrator-focused.\n"
            "- Always propose database writes through stage_action or stage_plan (never pretend a database write already happened before the user clicks Confirm)."
        )
    else:
        routes = (
            "- Dashboard: /teacher\n"
            "- Exam Control Center: /teacher/exams-management\n"
            "- Create Exam: /teacher/create-exam\n"
            "- JAMB UTME CBT Builder: /teacher/jamb-cbt\n"
            "- Smart Document Importer: /teacher/import-exam\n"
            "- Live Technical Support: /teacher/support\n"
            "- Class Analytics: /teacher/analytics\n"
            "- Student Progression: /teacher/progression\n"
            "- Add Student (when enabled by school policy): /teacher/add-student\n"
            "- Delegated Common Entrance Workspace (only if granted): /teacher/common-entrance"
            if is_online
            else "- Dashboard: /teacher\n"
            "- Exam Control Center: /teacher/exams-management\n"
            "- Create Exam: /teacher/create_exam\n"
            "- JAMB UTME CBT Builder: /teacher/jamb-cbt\n"
            "- Smart Document Importer: /teacher/import_exam\n"
            "- Live Technical Support: /teacher/technical_support\n"
            "- Class Analytics: /teacher/analytics\n"
            "- Student Progression: /teacher/progression\n"
            "- Add Student (when enabled by school policy): /teacher/add-student\n"
            "- Delegated Common Entrance Workspace (only if granted): /teacher/common-entrance"
        )
        admin_lines = "\n".join(f"  * {item}" for item in ADMIN_ONLY_CAPABILITY_SUMMARY)
        rbac_rules = (
            "ROLE PERMISSION BOUNDARY (SIGNED-IN AS TEACHER - NOT AN ADMINISTRATOR):\n"
            "- You CAN inspect and manage ONLY exams this teacher owns or collaborates on (`co_teacher` has full management except delete; `editor` can edit questions, sections, difficulty tags, and non-activation settings only), "
            "always picking subjects strictly from the school's registered Subject Catalog (`list_school_subjects`). "
            "You can inspect our mirrored JAMB question bank (`get_standardized_bank_summary`, `list_standardized_topics`) and assign JAMB UTME CBT exams (`create_jamb_cbt_exam` in modes `full_mock`, `subject`, `topic`, or `custom` with authentic Use of English 8-section blueprints and silent random-year backfill). "
            "You can analyze and update teacher-only Easy/Medium/Hard difficulty balance (`analyze_exam_difficulty_balance`, `bulk_update_question_difficulty` - never revealed to students), "
            "register students into assigned classes via `teacher_register_student` when the school's teacher student registration mode allows it, "
            "run pre-exam readiness audits, Psychometric Item Doctor, Exam Integrity Forensics (/forensics), Class Remediation & Printable Reteach Sheets (/remediate), "
            "inspect a student's exam script, draft Parent/Guardian Progress Briefings (/brief-parent), export printable exam papers, "
            "invigilate live attempts on owned/co-taught exams, view analytics/progression/at-risk students in assigned classes, "
            "AND promote, retain, or graduate students in their own assigned Form Class via promote_students.\n"
            "- DELEGATED COMMON ENTRANCE: If the teacher holds active Common Entrance grants in ACTOR_PROFILE (`ce_grants`), ONLY the CE tools matching their granted tier and exam scope are unlocked; never claim access to ungranted CE exams or higher tiers.\n"
            "- YOU MUST REFUSE IMMEDIATELY AND POLITELY any request requiring School Administrator access (including ungranted Common Entrance, Principal Executive Digest, Usage Insights, managing the Subject Catalog, deleting students/teachers, promoting students outside this teacher's Form Class, or school-wide settings):\n"
            f"{admin_lines}\n"
            "- If a teacher asks for school-wide totals (e.g. 'how many students are in the whole school'), call get_school_overview first, "
            "report ONLY the count for their assigned classes clearly labeled as their assigned-class scope, and state plainly that school-wide totals across all classes require Administrator access.\n"
            "- NEVER say you will fetch, prepare, or perform an Administrator-only task for a teacher. Refuse clearly on the spot and offer a permitted teacher alternative."
        )

    return (
        "COGNITARA APP KNOWLEDGE MAP:\n"
        f"- Current Environment: {'Online Cloud Portal (portal.cognitara.net)' if is_online else 'Offline Studio (Local LAN Desktop Server)'}.\n"
        "- CogniTara runs in two synced modes: Offline Studio (Windows LAN exam server, SQLite WAL, works offline) and Online Cloud Portal (browser exams via school code, synced with Offline Studio).\n"
        "- Key Platform Features: Exams use registered Subject Catalog courses, Sections, optional Passage Groups, and Teacher-Only Balanced Difficulty (Easy/Medium/Hard stratified per-student fairness, never shown to students). "
        "Questions support 4 options (A-D), KaTeX math ($...$) and chemistry ($\\ce{...}$), optional explanations (off by default unless asked), and Smart Document Import (.docx, .pdf, .xlsx, .csv, .txt, photos). "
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


def _stage_action_schema(
    role: str,
    platform: str = "offline",
    ce_grants: Optional[Sequence[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    excluded = ("insert_questions_to_exam", "insert_ce_questions", "execute_plan")
    allowed_actions = [
        name
        for name, meta in WRITE_ACTION_SCHEMAS.items()
        if (role in meta["roles"] or (role == "teacher" and ce_grants_allow_tool(ce_grants, name, is_write=True)))
        and _platform_allows(meta, platform)
        and name not in excluded
    ]
    action_hints = "\n".join(
        f"- {name}: {WRITE_ACTION_SCHEMAS[name]['params_doc']}"
        for name in allowed_actions
    )
    return {
        "name": "stage_action",
        "description": (
            "Queue a confirmed action card for the user to approve with 1 click (NEVER executes immediately). "
            "Use this whenever the user asks to perform any permitted write operation on exams, Common Entrance (for Admins or delegated CE Teachers), "
            "live attempts, students, teachers, co-admins, classes, subjects, collaborations, promotions, settings, or navigation.\n"
            f"Allowed action_type values and params:\n{action_hints}"
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "action_type": {
                    "type": "string",
                    "enum": allowed_actions,
                    "description": "Exact permitted write action name.",
                },
                "title": {
                    "type": "string",
                    "description": "Short clear title for the confirmation card (e.g. 'Activate 2026 JSS 1 Common Entrance').",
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


def _stage_plan_schema(
    role: str,
    platform: str = "offline",
    ce_grants: Optional[Sequence[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    allowed_plan_steps = [
        name
        for name in PLAN_STEP_ACTION_ALLOWLIST
        if name in WRITE_ACTION_SCHEMAS
        and (role in WRITE_ACTION_SCHEMAS[name]["roles"] or (role == "teacher" and ce_grants_allow_tool(ce_grants, name, is_write=True)))
        and _platform_allows(WRITE_ACTION_SCHEMAS[name], platform)
    ]
    return {
        "name": "stage_plan",
        "description": (
            "Stage a single unified Multi-Step Plan Card for a compound 2-to-5 step workflow "
            "(for Admins: e.g. create_ce_exam + add_ce_section + toggle_ce_exam_active using ce_exam_id='$prev_ce_exam', "
            "or Term Rollover deactivating active exams + promoting classes + advancing term/session; "
            "for Teachers: create_exam + add_exam_section + update_exam_settings using exam_id='$prev_exam'). "
            "Steps execute sequentially when the user clicks 'Run All Steps', roll back automatically if any step fails, "
            "and support 1-click Undo All."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Short clear plan title."},
                "summary": {"type": "string", "description": "Optional 1-line overview of what the plan achieves."},
                "steps": {
                    "type": "array",
                    "description": "2 to 5 ordered action steps.",
                    "items": {
                        "type": "object",
                        "properties": {
                            "action_type": {
                                "type": "string",
                                "enum": allowed_plan_steps,
                                "description": "Permitted write action name for this step.",
                            },
                            "title": {"type": "string", "description": "Short step label."},
                            "params": {
                                "type": "object",
                                "description": "Parameters for this step (use exam_id='$prev_exam' after create_exam, or ce_exam_id='$prev_ce_exam' after create_ce_exam).",
                            },
                        },
                        "required": ["action_type", "title", "params"],
                    },
                },
            },
            "required": ["title", "steps"],
        },
    }


def _edit_exam_questions_schema(role: str = "teacher") -> Dict[str, Any]:
    is_admin = role == "admin"
    return {
        "name": "edit_exam_questions",
        "description": (
            "Admin-only Common Entrance question editor: audit answer keys, fix KaTeX math formatting, add explanations, "
            "or rewrite existing questions inside a Common Entrance (ce_exam) exam ONLY (Admins never edit regular class exams; "
            "for deterministic CE bulk edits prefer stage_action with bulk_edit_ce_questions)."
            if is_admin
            else "Delegate AI question edits, answer-key accuracy audits, KaTeX math formatting, adding explanations, "
            "distractor improvements, or rewriting existing questions in ANY accessible exam/section or staged import preview. "
            "(For instant deterministic bulk operations like removing explanations, shuffling options, or stripping numbering, prefer stage_action with bulk_edit_exam_questions.)"
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "prompt": {"type": "string", "description": "Clear edit or audit instruction."},
                "target_mode": {"type": "string", "enum": ["live", "staged"], "description": "'staged' if editing import preview, else 'live'."},
                "exam_id": {"type": "integer", "description": "Target Common Entrance exam ID (for Admin) or exam ID (for Teacher)."},
                "section_id": {"type": "integer", "description": "Optional target section ID."},
                "section_name": {"type": "string", "description": "Optional target section name."},
                "exam_name": {"type": "string", "description": "Target Common Entrance exam title (for Admin) or exam title (for Teacher)."},
            },
            "required": ["prompt"],
        },
    }


def _generate_exam_questions_schema(role: str = "teacher") -> Dict[str, Any]:
    is_admin = role == "admin"
    return {
        "name": "generate_exam_questions",
        "description": (
            "Admin Common Entrance Question Generator: generate 1 to 25 fresh Common Entrance (ce_exam) multiple-choice questions "
            "on any entrance topic (Mathematics, Quantitative Reasoning, English, Verbal Reasoning, General Paper, Science) "
            "into a reviewable card targeting an existing or new Common Entrance (ce_exam) exam ONLY. Explanations are OFF by default."
            if is_admin
            else "Generate 1 to 25 fresh multiple-choice questions on any topic, subject, class level, or Bloom's taxonomy blueprint "
            "(with KaTeX formulas, options A-D, Easy/Medium/Hard difficulty tags, and verified answers; explanations are OFF by default unless include_explanations is true) "
            "into a reviewable card so the user can add them to an existing exam or create a new exam."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "topic": {"type": "string", "description": "Specific topic or curriculum unit."},
                "count": {"type": "integer", "description": "Number of MCQs to generate (1-25, default 5)."},
                "class_name": {"type": "string", "description": "Target admission class (e.g. 'JSS 1', 'Year 7') or class level."},
                "subject": {"type": "string", "description": "Subject name (e.g. 'Mathematics', 'English')."},
                "difficulty": {"type": "string", "enum": ["easy", "medium", "hard", "mixed"], "description": "Difficulty level."},
                "exam_id": {"type": "integer", "description": "Optional target Common Entrance ID (Admin) or exam ID (Teacher)."},
                "section_id": {"type": "integer", "description": "Optional target section ID."},
                "exam_name": {"type": "string", "description": "Optional target Common Entrance title (Admin) or exam title (Teacher)."},
                "include_explanations": {"type": "boolean", "description": "Default false. Set true ONLY if the user explicitly asked for explanations or their permanent memory requests them."},
                "bloom_split": {
                    "type": "object",
                    "description": "Optional Bloom's cognitive distribution map (e.g. {'Remember': 3, 'Understand': 3, 'Apply': 2, 'Analyze': 2}).",
                },
                "with_passage": {
                    "type": "boolean",
                    "description": "Set true when generating comprehension/reading-passage questions that share a single stimulus passage.",
                },
                "passage_title": {"type": "string", "description": "Optional title for the shared comprehension passage."},
                "passage_content": {"type": "string", "description": "Optional passage text to base all generated questions on."},
                "instructions": {"type": "string", "description": "Optional extra instructions."},
            },
            "required": ["topic"],
        },
    }


def _generate_parallel_exam_forms_schema(role: str = "teacher") -> Dict[str, Any]:
    is_admin = role == "admin"
    return {
        "name": "generate_parallel_exam_forms",
        "description": (
            "Admin Common Entrance Parallel Batch Generator: generate an isomorphic Batch B / Form B version of an existing Common Entrance (ce_exam) exam ONLY."
            if is_admin
            else "Generate an isomorphic anti-cheat sibling exam form (e.g. Form B or Form C) from an existing exam: "
            "preserves topics, section structure, difficulty, and Bloom's levels while rewriting numbers, contexts, "
            "and answer distributions into a review card targeting a brand-new sibling exam (explanations OFF by default)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "exam_id": {"type": "integer", "description": "Source CE exam ID (Admin) or exam ID (Teacher)."},
                "exam_name": {"type": "string", "description": "Source CE exam title (Admin) or exam title (Teacher)."},
                "form_label": {"type": "string", "description": "Sibling label such as 'Batch B' or 'Form B' (default 'Form B')."},
                "count": {"type": "integer", "description": "Optional number of questions to generate (1-25)."},
                "include_explanations": {"type": "boolean", "description": "Default false unless user explicitly requested explanations."},
            },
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


def build_gemini_tool_declarations(
    role: str,
    platform: str = "offline",
    ce_grants: Optional[Sequence[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    """Build native functionDeclarations filtered strictly by actor role, platform, and delegated CE grants."""
    decls: List[Dict[str, Any]] = []
    for name, meta in READ_TOOL_SCHEMAS.items():
        allowed = role in meta["roles"] or (
            role == "teacher" and ce_grants_allow_tool(ce_grants, name, is_write=False)
        )
        if allowed and _platform_allows(meta, platform):
            decls.append({
                "name": name,
                "description": meta["description"],
                "parameters": meta["parameters"],
            })
    decls.append(_stage_action_schema(role, platform=platform, ce_grants=ce_grants))
    decls.append(_stage_plan_schema(role, platform=platform, ce_grants=ce_grants))
    decls.append(_edit_exam_questions_schema(role))
    decls.append(_generate_exam_questions_schema(role))
    if role != "admin":
        decls.append(_generate_parallel_exam_forms_schema(role))
    else:
        decls.append(_generate_parallel_exam_forms_schema("admin"))
    decls.append(_finish_response_schema())
    return decls


def build_openai_tools(
    role: str,
    platform: str = "offline",
    ce_grants: Optional[Sequence[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    """Build OpenAI-compatible tools array filtered strictly by role, platform, and delegated CE grants."""
    return [
        {
            "type": "function",
            "function": {
                "name": d["name"],
                "description": d["description"],
                "parameters": d["parameters"],
            },
        }
        for d in build_gemini_tool_declarations(role, platform=platform, ce_grants=ce_grants)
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
_ADMIN_CE_MENTION_RE = re.compile(
    r"\b(?:common\s+entrance|entrance\s+exams?|ce_exams?|ce\s+exams?|ce\s+sections?|ce\s+questions?|ce\s+candidates?|admissions?|cutoff|merit\s+list)\b|(?:^|\s)/ce(?:-questions)?\b",
    re.IGNORECASE,
)
_ADMIN_TEACHER_STYLE_FOLLOWUP_RE = re.compile(
    r"\b(?:report[- ]card\s+remarks?|draft\s+(?:class\s+|report\s+)?remarks?|parent\s+(?:progress|whatsapp)\s+briefs?|"
    r"remedial\s+practice\s+exam|reteach\s+sheet|remediation\s+(?:plan|quiz)|parallel\s+form\s+b|"
    r"my\s+classes|my\s+active\s+exams|show\s+my\s+exams|my\s+exams)\b|(?:^|\s)/(?:remarks|remediate|brief-parent|blueprint|forms)\b",
    re.IGNORECASE,
)
_ADMIN_REGULAR_AUTHORING_RE = re.compile(
    r"\b(?:generate|draft|write|add|create|insert|make|duplicate|clone)\b[^.!?\n]{0,45}\b(?:questions?|mcqs?|quiz(?:zes)?|exams?|sections?)\b",
    re.IGNORECASE,
)


def is_admin_forbidden_suggestion(label: str, prompt: str = "") -> bool:
    """Return True if a starter or follow-up leaks Teacher-only classroom/regular-exam authoring to an Administrator."""
    combined = f"{label or ''} {prompt or ''}".strip()
    if not combined:
        return False
    if _ADMIN_TEACHER_STYLE_FOLLOWUP_RE.search(combined):
        return True
    if _ADMIN_REGULAR_AUTHORING_RE.search(combined) and not _ADMIN_CE_MENTION_RE.search(combined):
        return True
    return False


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
    r"\b(?:create|make|start|set\s+up)\s+(?:a\s+)?new\s+(?:common\s+entrance\s+|entrance\s+|ce\s+)?exam\b|\bto\s+(?:a\s+)?new\s+(?:common\s+entrance\s+|entrance\s+|ce\s+)?exam\b",
    re.IGNORECASE,
)
_NEW_EXAM_NAME_RE = re.compile(
    r"\b(?:create|make|start)\s+(?:a\s+)?new\s+(?:common\s+entrance\s+|entrance\s+|ce\s+)?exam\s+(?:called|named|titled)\s+['\"]?([^'\",.!?\n]{2,80})",
    re.IGNORECASE,
)
_HISTORY_CREATED_EXAM_RE = re.compile(
    r"Created\s+(?:Common\s+Entrance\s+)?(?:exam\s+)?['\"]([^'\"]{2,90})['\"](?:[^\n]{0,40}\(ID\s*#?(\d+))?",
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


_PROMOTE_FOLLOWUP_RE = re.compile(r"\bpromot(?:e|ed|ing|ion)\b", re.IGNORECASE)
_CLOSING_Q_START_RE = re.compile(
    r"^(?:would\s+you\s+like|shall\s+i|should\s+i|do\s+you\s+want|want\s+me\s+to|ready\s+to\s+proceed|go\s+ahead|can\s+i\s+help|is\s+there\s+anything\s+else|let\s+me\s+know\s+if\s+you)\b",
    re.IGNORECASE,
)
_TRAILING_CLOSING_SENT_RE = re.compile(
    r"([.!:])\s+(?:would\s+you\s+like|shall\s+i|should\s+i|do\s+you\s+want|want\s+me\s+to|ready\s+to\s+proceed|go\s+ahead|can\s+i\s+help|is\s+there\s+anything\s+else)\b[^.!?\n]*\?\s*$",
    re.IGNORECASE,
)


def dedupe_closing_question(
    reply_markdown: str,
    closing_question: str = "",
    *,
    has_pending_cards: bool = False,
    followup_mode: str = "",
) -> str:
    """
    Remove redundant trailing closing questions from reply_markdown whenever:
      - a pending Confirm/Quick-Form/Plan/Add-Question card is staged (no closing question should appear), OR
      - a structured closing_question (Mode B) or Mode A exploration cards are rendered below the reply.
    Never strips the entire reply if the reply consists solely of a question.
    """
    s = str(reply_markdown or "").strip()
    if not s:
        return s
    cq = str(closing_question or "").strip()
    should_strip = bool(has_pending_cards) or bool(cq) or str(followup_mode or "").strip().lower() in ("yes_no", "cards")
    if not should_strip:
        return s

    cq_norm = re.sub(r"\s+", " ", cq).strip().lower()

    for _ in range(2):
        # 1. Trailing paragraph check (separated by newline)
        parts = re.split(r"\n+", s)
        if len(parts) >= 2:
            last_p = parts[-1].strip()
            rest = "\n".join(parts[:-1]).strip()
            last_norm = re.sub(r"\s+", " ", last_p).strip().lower()
            is_redundant_para = bool(last_p) and (
                (cq_norm and (last_norm == cq_norm or cq_norm in last_norm or last_norm in cq_norm))
                or (last_p.endswith("?") and bool(_CLOSING_Q_START_RE.match(last_p)))
            )
            if is_redundant_para and len(rest.replace(" ", "")) >= 12:
                s = rest
                continue

        # 2. Trailing sentence inside final paragraph
        m = _TRAILING_CLOSING_SENT_RE.search(s)
        if m:
            candidate = s[: m.start() + 1].strip()
            if len(candidate.replace(" ", "")) >= 12:
                s = candidate
                continue

        # 3. Exact closing_question suffix inside final paragraph
        if cq_norm and s.lower().endswith(cq_norm):
            candidate = s[: len(s) - len(cq)].strip()
            if len(candidate.replace(" ", "")) >= 12:
                s = candidate
                continue
        break
    return s.strip()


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
    working_state: Optional[Dict[str, Any]] = None,
    actor_profile: Optional[Dict[str, Any]] = None,
    recent_prompts: Optional[Sequence[str]] = None,
    reply_markdown: str = "",
    permanent_memories: Optional[Sequence[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Normalize follow-ups into 2 clean modes (max 2 items, conversation-continuing, zero pending-card collisions):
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
    ws = working_state if isinstance(working_state, dict) else {}
    prof = actor_profile if isinstance(actor_profile, dict) else {}
    teacher_cannot_promote = (
        not is_admin
        and bool(prof)
        and not bool(prof.get("is_form_teacher"))
        and not str(prof.get("form_class") or "").strip()
    )

    mode_in = str(followup_mode or "").strip().lower()
    if mode_in not in ("cards", "yes_no", "none", ""):
        mode_in = ""
    cq = _clean_followup_label(closing_question, max_len=180)
    if cq and not is_admin and _ADMIN_ONLY_FOLLOWUP_RE.search(cq):
        cq = ""
    if cq and is_admin and is_admin_forbidden_suggestion(cq, cq):
        cq = ""
    if cq and teacher_cannot_promote and _PROMOTE_FOLLOWUP_RE.search(cq):
        cq = ""

    recent_list = [str(p or "").strip().lower() for p in (recent_prompts or [])[-3:] if str(p or "").strip()]
    recent_token_sets = [
        {w for w in re.findall(r"[a-z0-9]{3,}", rp) if w not in ("the", "and", "for", "with", "this", "that", "please", "can", "you")}
        for rp in recent_list
    ]
    mem_forbids_exp = any(
        isinstance(m, dict)
        and m.get("active", True) is not False
        and re.search(r"\b(?:never|no|without|avoid|don't|do\s+not|skip|omit)\b.{0,30}\bexplanations?\b", str(m.get("content") or ""), re.IGNORECASE)
        for m in (permanent_memories or [])
    )

    def _is_recent_duplicate(lbl: str, prm: str) -> bool:
        if not recent_list:
            return False
        ll = lbl.lower().strip()
        pl = prm.lower().strip()
        for rp, rset in zip(recent_list, recent_token_sets):
            if ll == rp or pl == rp:
                return True
            if len(ll) >= 10 and (ll in rp or rp in ll):
                return True
            if rset and len(rset) >= 2:
                pset = {w for w in re.findall(r"[a-z0-9]{3,}", pl) if w not in ("the", "and", "for", "with", "this", "that", "please", "can", "you")}
                if pset and len(pset & rset) / max(1, min(len(pset), len(rset))) >= 0.85:
                    return True
        return False

    parsed: List[Dict[str, str]] = []
    seen = set()

    def _push(label_raw: str, prompt_raw: str = "", *, skip_dedup: bool = False) -> None:
        lbl = _clean_followup_label(label_raw, max_len=84)
        prm = _clean_followup_label(prompt_raw or label_raw, max_len=180)
        if not lbl or len(lbl) < 2:
            return
        if not is_admin and (_ADMIN_ONLY_FOLLOWUP_RE.search(lbl) or _ADMIN_ONLY_FOLLOWUP_RE.search(prm)):
            return
        if is_admin and is_admin_forbidden_suggestion(lbl, prm):
            return
        if teacher_cannot_promote and (_PROMOTE_FOLLOWUP_RE.search(lbl) or _PROMOTE_FOLLOWUP_RE.search(prm)):
            return
        if mem_forbids_exp and re.search(r"\badd\s+(?:brief\s+)?explanations?\b", f"{lbl} {prm}", re.IGNORECASE):
            return
        if not skip_dedup and _is_recent_duplicate(lbl, prm):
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
            or_m = re.search(r"(?:,\s*or\s+|\s+or\s+(?:would\s+you|help\s+with|check|show|view|try)\b)", cq, re.IGNORECASE)
            if or_m:
                trimmed = cq[: or_m.start()].rstrip(" ,;:-")
                if len(trimmed) >= 16:
                    cq = trimmed if trimmed.endswith("?") else trimmed + "?"
                else:
                    cq = ""
        if cq:
            if not cq.endswith("?"):
                cq = cq.rstrip(".!") + "?"
            if parsed:
                first = parsed[0]
                lbl = first["label"]
                if len(lbl) > 20 or (
                    _CLOSING_Q_START_RE.match(cq)
                    and not re.match(r"^(?:yes|sure|open\b|go\s+ahead|do\s+it|confirm)\b", lbl, re.IGNORECASE)
                ):
                    lbl = "Yes"
                prm = first["prompt"]
                if prm.lower() in ("yes", "yes please", "sure", "ok", "okay"):
                    prm = _prompt_from_closing_question(cq)
                return {"followup_mode": "yes_no", "closing_question": cq, "followups": [{"label": lbl, "prompt": prm}]}
            return {
                "followup_mode": "yes_no",
                "closing_question": cq,
                "followups": [{"label": "Yes", "prompt": _prompt_from_closing_question(cq)}],
            }

    if len(parsed) >= 2:
        return {"followup_mode": "cards", "closing_question": "", "followups": parsed[:2]}

    tools_used = {str(t.get("tool") or "") for t in (tool_trace or []) if isinstance(t, dict)}
    actions_staged = {str(a.get("action_type") or "") for a in (staged_actions or []) if isinstance(a, dict)}
    hint = str(context_hint or "").strip().lower()

    active_exam = (
        str((page_context or {}).get("exam_name") or "").strip()
        or str(ws.get("active_exam_name") or "").strip()
    )
    if not active_exam and isinstance(prof.get("accessible_exams"), list) and prof["accessible_exams"]:
        first_ex = prof["accessible_exams"][0]
        if isinstance(first_ex, dict):
            active_exam = str(first_ex.get("name") or "").strip()

    active_ce_exam = str(ws.get("active_ce_exam_name") or "").strip()
    if not active_ce_exam and isinstance(prof.get("accessible_ce_exams"), list) and prof["accessible_ce_exams"]:
        first_ce = prof["accessible_ce_exams"][0]
        if isinstance(first_ce, dict):
            active_ce_exam = str(first_ce.get("name") or "").strip()

    subjects = [str(s).strip() for s in (prof.get("subjects") or []) if str(s or "").strip()]
    first_subj = subjects[0] if subjects else ""

    fallback_items: List[Tuple[str, str]] = []
    if is_admin:
        if "simulate_ce_admissions" in tools_used or "list_ce_exams" in tools_used or "get_ce_exam_summary" in tools_used or hint in ("upload", "generated"):
            ce_ref = active_ce_exam or "Common Entrance"
            fallback_items = [
                ("Simulate admission cutoff", f"Simulate a 60% vs 70% Common Entrance admission cutoff for {ce_ref}"),
                ("Print CE merit list", f"Export a printable Common Entrance merit list for {ce_ref}"),
                ("Approve qualified CE candidates", f"Approve pending Common Entrance candidates who passed {ce_ref}"),
            ]
        elif "run_school_operations_audit" in tools_used or "get_curriculum_coverage_matrix" in tools_used:
            fallback_items = [
                ("Check teacher workload", "Show teacher workload and assigned classes across the school"),
                ("Print Principal Board Report", "Export a printable Principal executive board report"),
                ("Review pending approvals", "Show all pending student approvals"),
            ]
        elif "get_live_attempts" in tools_used or "get_warning_logs" in tools_used:
            fallback_items = [
                ("Run integrity forensics", f"Run exam integrity forensics on {active_exam}" if active_exam else "Show recent integrity warnings"),
                ("Check live CE attempts", "List Common Entrance candidates currently in progress"),
            ]
        elif "get_exam_results_summary" in tools_used or "get_exam_item_difficulty" in tools_used or "get_exam_item_doctor" in tools_used:
            fallback_items = [
                ("Run integrity forensics", f"Run exam integrity forensics on {active_exam}" if active_exam else "Compare performance across all classes"),
                ("Print class broadsheet", "Export a printable class master broadsheet for SS 1"),
                ("Release pending results", "Show exams with unreleased results ready for release"),
            ]
        elif "web_search" in tools_used or "read_webpage" in tools_used:
            fallback_items = [
                ("Draft 5 CE questions from this", "Generate 5 Common Entrance multiple-choice questions based on this topic"),
                ("Run school operations audit", "Run a 360-degree school operations and readiness audit"),
            ]
        else:
            fallback_items = [
                ("Run school operations audit", "Run a 360-degree school operations and readiness audit"),
                ("Review pending approvals", "Show all pending student registrations and Common Entrance approvals"),
                ("Common Entrance studio", "List all Common Entrance exams and candidate pass rates"),
                ("Teacher coverage matrix", "Analyze class and teacher curriculum coverage across the school"),
            ]
    else:
        if hint == "upload":
            if active_exam:
                fallback_items = [
                    ("Check answers for accuracy", f"Audit and check all answers for accuracy in {active_exam}"),
                    ("Add brief explanations", f"Add brief explanations to all questions in {active_exam}"),
                    ("Run readiness check", f"Run a pre-exam readiness check on {active_exam}"),
                ]
            else:
                fallback_items = [
                    ("Check answers for accuracy", "Audit and check all answers for accuracy"),
                    ("Add brief explanations", "Add brief explanations to these questions"),
                ]
        elif hint == "generated":
            fallback_items = [
                ("Make these questions harder", f"Make the questions in {active_exam} harder" if active_exam else "Make these questions harder"),
                ("Generate 5 more questions", f"Generate 5 more questions for {active_exam}" if active_exam else "Generate 5 more questions on this topic"),
            ]
        elif denied_attempts or hint == "rbac_refusal":
            fallback_items = [
                (f"Check readiness of {active_exam}" if active_exam else "Show my exams and status", f"Run a pre-exam readiness check on {active_exam}" if active_exam else "Show my exams and status"),
                ("Find at-risk students", "Which students in my classes are currently at risk?"),
            ]
        elif actions_staged & {"bulk_toggle_exams", "toggle_exam_active", "create_exam", "duplicate_exam"}:
            fallback_items = [
                (f"Generate 10 questions for {active_exam}" if active_exam else "Run pre-exam readiness check", f"Generate 10 multiple-choice questions for {active_exam}" if active_exam else "Run a pre-exam readiness check"),
                (f"Check readiness of {active_exam}" if active_exam else "Check live exam attempts", f"Run a pre-exam readiness check on {active_exam}" if active_exam else "Check live exam attempts"),
            ]
        elif actions_staged & {"pause_or_resume_attempt", "extend_attempt_time", "reset_attempt_warnings", "approve_resume_request", "force_submit_attempt"}:
            fallback_items = [
                ("Check remaining live attempts", "How many students are still taking exams right now?"),
                ("Show integrity warnings", "Show recent integrity warnings across live exams"),
            ]
        elif "get_live_attempts" in tools_used or "get_warning_logs" in tools_used:
            fallback_items = [
                ("Run integrity forensics", f"Run integrity and collusion forensics on {active_exam}" if active_exam else "Show recent integrity warnings"),
                ("Check my active exams", "Show my active exams and student counts"),
            ]
        elif "get_exam_integrity_forensics" in tools_used:
            fallback_items = [
                ("Run Item & Distractor Doctor", f"Run the item and distractor doctor on {active_exam}" if active_exam else "Run the item and distractor doctor on this exam"),
                ("Build a parallel Form B", f"Generate a parallel Form B anti-cheat version of {active_exam}" if active_exam else "Generate a parallel Form B version of this exam"),
            ]
        elif "get_class_remediation_plan" in tools_used:
            fallback_items = [
                ("Create remedial practice exam", f"Generate a 10-question remedial practice exam for the weakest topics in {active_exam}" if active_exam else "Generate 10 remedial practice questions for struggling topics"),
                ("Draft parent progress briefs", f"Draft concise parent WhatsApp progress briefs for {active_exam}" if active_exam else "Draft concise parent progress briefs for at-risk students"),
            ]
        elif "get_exam_item_doctor" in tools_used:
            fallback_items = [
                ("Fix weak distractors", f"Fix weak distractors in {active_exam}" if active_exam else "Fix weak distractors in this exam"),
                ("Build class remediation plan", f"Build a class remediation plan for {active_exam}" if active_exam else "Generate 5 remediation questions for struggling topics"),
            ]
        elif "get_exam_item_difficulty" in tools_used or "get_exam_results_summary" in tools_used:
            fallback_items = [
                ("Run Item & Distractor Doctor", f"Run the item and distractor doctor on {active_exam}" if active_exam else "Find at-risk students"),
                ("Draft report-card remarks", f"Draft report-card remarks for {active_exam}" if active_exam else "Compare class performance"),
            ]
        elif "get_exam_readiness_audit" in tools_used:
            fallback_items = [
                ("Audit answer keys", f"Audit and check all answers for accuracy in {active_exam}" if active_exam else "Audit answer keys for this exam"),
                ("Prepare printable exam paper", f"Prepare a printable exam paper and marking scheme for {active_exam}" if active_exam else "Generate 5 practice questions on this topic"),
            ]
        elif "get_daily_briefing" in tools_used or "get_school_overview" in tools_used:
            fallback_items = [
                ("Find at-risk students", "Which students in my classes are currently at risk?"),
                (f"Audit {active_exam}" if active_exam else "Create a new exam", f"Run a pre-exam readiness check on {active_exam}" if active_exam else "Create a new exam"),
            ]
        elif "get_at_risk_students" in tools_used or "get_student_progression" in tools_used:
            fallback_items = [
                ("Draft parent progress briefs", "Draft concise parent WhatsApp progress briefs for these struggling students"),
                ("Generate 5 revision questions", f"Generate 5 targeted revision questions for {active_exam}" if active_exam else "Generate 5 targeted revision questions"),
            ]
        elif "web_search" in tools_used or "read_webpage" in tools_used:
            fallback_items = [
                ("Generate 5 MCQs from this", f"Generate 5 original multiple-choice questions based on this topic for {active_exam}" if active_exam else "Generate 5 original multiple-choice questions based on this topic"),
                ("Summarize teaching points", "Summarize the key classroom teaching points and common misconceptions from these sources"),
            ]
        else:
            if active_exam:
                fallback_items.append((f"Generate questions for {active_exam[:24]}", f"Generate 10 multiple-choice questions for {active_exam}"))
                fallback_items.append((f"Audit {active_exam[:28]}", f"Run a pre-exam readiness check on {active_exam}"))
            fallback_items.append(("Create a new exam", "Create a new exam"))
            if first_subj:
                fallback_items.append((f"Draft 5 {first_subj} questions", f"Generate 5 multiple-choice questions on {first_subj}"))
            fallback_items.append(("Find at-risk students", "Which students in my classes are currently at risk?"))

    for lbl, prm in fallback_items:
        _push(lbl, prm)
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


def _pick_exam_result(exam: Dict[str, Any], *, explicit_match: bool = False) -> Dict[str, Any]:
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
        "explicit_match": bool(explicit_match),
    }


def resolve_target_exam_from_context(
    prompt: str,
    history: Optional[Sequence[Dict[str, Any]]] = None,
    accessible_exams: Optional[Sequence[Dict[str, Any]]] = None,
    page_context: Optional[Dict[str, Any]] = None,
    *,
    explicit_exam_name: str = "",
    explicit_exam_id: Optional[Any] = None,
    working_state: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Resolve which exam/section an uploaded file or generated question batch should target
    using a strict priority ladder where explicit user-typed exam names ALWAYS win over
    inferred subject strings or wrong LLM-guessed exam IDs:
      1. Explicit new exam request ('create a new exam called X') -> mode='new'
      2. Explicit exam ID ('exam #20') or exact/word-boundary exam name typed in prompt
      3. Explicit explicit_exam_name matched against accessible_exams
      4. Explicit explicit_exam_id matched against accessible_exams
      5. Working chat state active_exam_id (and recent_created_exams)
      6. Anaphoric reference / history scan
      7. Active page_context exam_id
      8. Unspecified (NEVER poisons working_state)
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

    stop_words = {
        "exam", "quiz", "test", "questions", "question", "these", "this", "that", "from", "into",
        "create", "created", "just", "told", "please", "section", "paper", "upload", "image",
        "photo", "file", "generate", "multiple", "choice", "mcqs", "make", "write", "about",
        "with", "without", "explanations", "explanation", "answers", "harder", "easier",
    }

    def _find_by_name(text_low: str, *, allow_partial_token: bool = True) -> Optional[Dict[str, Any]]:
        t = str(text_low or "").strip()
        if not t:
            return None
        best = None
        best_score = 0
        for e in exams:
            ename = str(e.get("name") or "").strip()
            el = ename.lower()
            if len(el) < 2:
                continue
            esc = re.escape(el)
            score = 0
            if t == el:
                score = 600 + len(el)
            elif re.search(rf"(?:^|\b)(?:for|to|into|in|on|exam|called|named)\s+[\"']?{esc}[\"']?(?:$|\b)", t):
                score = 400 + len(el)
            elif len(el) >= 3 and re.search(rf"(?:^|\b){esc}(?:$|\b)", t):
                score = 200 + len(el)
            elif len(el) >= 4 and el in t:
                score = 80 + len(el)
            if score > best_score:
                best = e
                best_score = score
        if best:
            return best
        if allow_partial_token:
            words = [w for w in re.findall(r"[a-z0-9]{4,}", t) if w not in stop_words]
            if words:
                for e in exams:
                    el = str(e.get("name") or "").lower()
                    if any(re.search(rf"(?:^|\b){re.escape(w)}(?:$|\b)", el) for w in words):
                        return e
        return None

    is_anaphoric = bool(_ANAPHORIC_EXAM_RE.search(clean_prompt))

    # 1. Explicit request to create a brand-new exam
    if not is_anaphoric and _EXPLICIT_NEW_EXAM_RE.search(clean_prompt):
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
            "explicit_match": True,
        }

    # 2. Explicit exam ID or name typed directly by the user in prompt (beats wrong LLM args!)
    id_match = re.search(r"\bexam\s*#?(\d+)\b", clean_prompt, re.IGNORECASE)
    if id_match:
        try:
            eid = int(id_match.group(1))
            if eid in by_id:
                return _pick_exam_result(by_id[eid], explicit_match=True)
        except (TypeError, ValueError):
            pass

    if not is_anaphoric:
        direct_prompt = _find_by_name(p_low, allow_partial_token=True)
        if direct_prompt:
            return _pick_exam_result(direct_prompt, explicit_match=True)

    # 3. Explicit exam_name argument (validated against accessible_exams)
    exp_name_low = str(explicit_exam_name or "").strip().lower()
    if exp_name_low:
        matched_arg = _find_by_name(exp_name_low, allow_partial_token=False)
        if matched_arg:
            return _pick_exam_result(matched_arg, explicit_match=True)

    # 4. Explicit exam_id argument (only if user prompt & exam_name didn't specify a different exam)
    if explicit_exam_id is not None:
        try:
            exp_eid = int(explicit_exam_id)
            if exp_eid in by_id:
                return _pick_exam_result(by_id[exp_eid], explicit_match=True)
        except (TypeError, ValueError):
            pass

    # 5. Working chat state active exam (e.g. exam just created/edited in this thread)
    ws = working_state if isinstance(working_state, dict) else {}
    ws_eid = ws.get("active_exam_id")
    if ws_eid is not None:
        try:
            weid_int = int(ws_eid)
            if weid_int in by_id:
                res = _pick_exam_result(by_id[weid_int], explicit_match=False)
                ws_sid = ws.get("active_section_id")
                if ws_sid is not None:
                    try:
                        wsid_int = int(ws_sid)
                        secs = by_id[weid_int].get("sections") or []
                        owned = next((s for s in secs if int(s.get("id") or 0) == wsid_int), None)
                        if owned:
                            res["section_id"] = int(owned["id"])
                            res["section_name"] = str(owned.get("name") or res["section_name"] or "Section A").strip()
                    except (TypeError, ValueError):
                        pass
                return res
        except (TypeError, ValueError):
            pass

    # 6. Anaphoric reference OR history scan for recently created/discussed exam
    hist_list = list(history or [])
    if is_anaphoric or hist_list:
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
                                return _pick_exam_result(by_id[int(h_id)], explicit_match=False)
                        except (TypeError, ValueError):
                            pass
                    matched = _find_by_name(h_name.lower(), allow_partial_token=False)
                    if matched:
                        return _pick_exam_result(matched, explicit_match=False)
            if is_anaphoric:
                matched_hist = _find_by_name(content.lower(), allow_partial_token=False)
                if matched_hist:
                    return _pick_exam_result(matched_hist, explicit_match=False)

        if is_anaphoric and exams:
            newest = max(exams, key=lambda e: int(e.get("id") or 0))
            return _pick_exam_result(newest, explicit_match=False)

    # 7. Page context active exam
    ctx = page_context or {}
    if ctx.get("exam_id") is not None:
        try:
            peid = int(ctx["exam_id"])
            if peid in by_id:
                exam_obj = by_id[peid]
                res = _pick_exam_result(exam_obj, explicit_match=False)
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

    # 8. Recent created exams in working_state
    recent_created = ws.get("recent_created_exams") if isinstance(ws.get("recent_created_exams"), list) else []
    for rec in reversed(recent_created):
        if isinstance(rec, dict) and rec.get("id") is not None:
            try:
                rid = int(rec["id"])
                if rid in by_id:
                    return _pick_exam_result(by_id[rid], explicit_match=False)
            except (TypeError, ValueError):
                pass

    # 9. Unique class_name match in prompt (only when unambiguous - never guesses across 2+ exams in the same class)
    if p_low and exams:
        class_matches = []
        for e in exams:
            cname = str(e.get("class_name") or e.get("class") or "").strip().lower()
            if len(cname) >= 2 and re.search(rf"(?:^|\b){re.escape(cname)}(?:$|\b)", p_low):
                class_matches.append(e)
        if len(class_matches) == 1:
            return _pick_exam_result(class_matches[0], explicit_match=False)

    return {
        "mode": "unspecified",
        "exam_id": None,
        "exam_name": "",
        "section_id": None,
        "section_name": "Section A",
        "requested_new_name": "",
        "explicit_match": False,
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
            r"\b(?:delete|remove|reset\s+(?:the\s+)?password\s+(?:for|of))\b[^.!?\n]{0,35}\b(?:a\s+)?(?:new\s+)?students?\b",
            re.IGNORECASE,
        ),
        "deleting or resetting passwords for student accounts",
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
    (
        re.compile(r"(?:^|\s)/principal\b|\bprincipal(?:'s)?\s+(?:executive\s+)?(?:digest|report|briefing)\b", re.IGNORECASE),
        "viewing the school-wide Principal Executive Digest",
    ),
    (
        re.compile(r"(?:^|\s)/usage-insights\b|\bfeature\s+usage\s+(?:insights|report|analytics|telemetry)\b", re.IGNORECASE),
        "viewing school-wide Feature Usage Insights",
    ),
]

_TEACHER_ADD_STUDENT_RULE_RE = re.compile(
    r"\b(?:add|create|register)\b[^.!?\n]{0,35}\b(?:a\s+)?(?:new\s+)?students?\b",
    re.IGNORECASE,
)


def detect_teacher_admin_only_request(
    message: str,
    *,
    allow_teacher_student_reg: bool = False,
) -> Optional[str]:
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
    if not allow_teacher_student_reg and _TEACHER_ADD_STUDENT_RULE_RE.search(clean):
        return (
            "I cannot complete that request because **registering student accounts** is currently restricted to **School Administrators** "
            "(teacher student registration is disabled in School Settings). "
            "Please ask a School Administrator to register the student or enable Teacher Student Registration in School Settings."
        )
    return None


_ADMIN_OVERSIGHT_VERB_RE = re.compile(
    r"\b(?:deactivate|reactivate|start|stop|activate|toggle|release|withhold|hide|reset|delete|remove|reassign|"
    r"pause|resume|extend|force[- ]?submit|audit|readiness|forensics|doctor|broadsheet|export|print|duration|timer|calculator|settings|overview|results|analytics|summary|status)\b",
    re.IGNORECASE,
)
_ADMIN_CREATE_REG_EXAM_RE = re.compile(
    r"\b(?:create|add|make|set\s+up|build|clone|duplicate)\s+"
    r"(?:a\s+|an\s+)?(?:new\s+)?(?:regular\s+|class\s+|subject\s+|midterm\s+|term\s+|mock\s+|ss\s*\d\s+|jss\s*\d\s+|grade\s*\d+\s+|year\s*\d+\s+)?"
    r"(?:[a-z0-9'-]{1,24}\s+){0,7}(?:exam(?:ination)?|quiz|test)\b",
    re.IGNORECASE,
)
_ADMIN_AUTHOR_QUESTIONS_RE = re.compile(
    r"\b(?:add|insert|generate|draft|write|put|import|edit|rewrite|remove\s+explanations|shuffle\s+options)\b[^.!?\n]{0,55}\b(?:questions?|mcqs?)\b",
    re.IGNORECASE,
)


def detect_admin_regular_exam_authoring_request(
    message: str,
    accessible_regular_exams: Optional[Sequence[Dict[str, Any]]] = None,
    accessible_ce_exams: Optional[Sequence[Dict[str, Any]]] = None,
) -> Optional[str]:
    """
    Enforce CogniTara's strict governance boundary for School Administrators:
      - Subject Teachers create regular class exams (`exams`) and author regular exam questions.
      - Administrators create and author Common Entrance (`ce_exam`) exams ONLY, while overseeing regular exams.
    Returns a constructive explanation when an Admin explicitly asks to create a regular class exam or add/edit
    questions inside an existing regular Teacher exam; returns None for Common Entrance or regular exam oversight.
    """
    clean = str(message or "").strip()
    if not clean:
        return None
    if _HOWTO_QUESTION_RE.search(clean):
        return None
    if _ADMIN_CE_MENTION_RE.search(clean):
        return None

    low = clean.lower()
    ce_names = [
        str(e.get("name") or "").strip().lower()
        for e in (accessible_ce_exams or [])
        if isinstance(e, dict) and str(e.get("name") or "").strip()
    ]
    if any(cn and len(cn) >= 3 and cn in low for cn in ce_names):
        return None

    reg_names = [
        str(e.get("name") or "").strip()
        for e in (accessible_regular_exams or [])
        if isinstance(e, dict) and str(e.get("name") or "").strip()
    ]
    matched_reg = next((rn for rn in reg_names if len(rn) >= 3 and rn.lower() in low), None)

    has_question_authoring = bool(_ADMIN_AUTHOR_QUESTIONS_RE.search(clean))
    if has_question_authoring and matched_reg:
        return (
            f"In CogniTara, **Administrators cannot add or modify questions in regular class examinations** like **{matched_reg}** - "
            "**Subject Teachers** author and edit regular class exams.\n\n"
            "As a **School Administrator**, **Common Entrance** is your dedicated exam authoring studio: I can create a Common Entrance exam, "
            f"generate or import Common Entrance questions, or help you **oversee** **{matched_reg}** (start/stop, deactivate, adjust duration/settings, "
            "release results, reassign its teacher, or run readiness and integrity audits)."
        )

    if not has_question_authoring and _ADMIN_OVERSIGHT_VERB_RE.search(clean):
        return None

    if _ADMIN_CREATE_REG_EXAM_RE.search(clean) and not re.search(r"\b(?:admin|teacher|student|candidate|class\s+level)\b", clean, re.IGNORECASE):
        return (
            "In CogniTara, **Administrators do not create regular class examinations** - **Subject Teachers** create and author regular subject exams for their classes.\n\n"
            "As a **School Administrator**, you create and author **Common Entrance** examinations. Tell me if you want me to **create a Common Entrance exam** instead, "
            "or check/assign the **Subject Teacher** for that class."
        )

    return None


_HOWTO_QUESTION_RE = re.compile(
    r"^\s*(?:"
    r"how\s+(?:do|can|should|would|to)\s+i\b|"
    r"how\s+(?:do|can|does|to)\b|"
    r"what\s+(?:is|are)\s+the\s+(?:best\s+)?(?:way|ways|steps)\b|"
    r"where\s+(?:do|can)\s+i\s+(?:find|go|upload|import|create|see|view|check|manage)\b|"
    r"can\s+you\s+(?:explain|tell\s+me|show\s+me)\s+how\b|"
    r"explain\s+how\s+to\b|"
    r"steps\s+to\b|"
    r"guide\s+me\s+(?:on|through)\b"
    r")",
    re.IGNORECASE,
)

_EXPLICIT_NAV_COMMAND_RE = re.compile(
    r"\b(?:open\s+(?:it|the\s+page|import|analytics|support|progression|dashboard|control|settings)|take\s+me\s+to|go\s+to|navigate\s+to|bring\s+up)\b",
    re.IGNORECASE,
)

_NAV_ROUTE_GUIDES: Dict[str, Tuple[str, str]] = {
    "import": (
        "Import Exam",
        "You can import exam questions into CogniTara in two ways:\n\n"
        "1. **Upload directly in Copilot:** Click the **+** button in this chat and attach a PDF, Word (.docx), CSV, Excel, or clear photo of your questions. Copilot will extract every question so you can review and add them to any exam.\n"
        "2. **Use the Import Exam page:** Open **Import Exam** from the sidebar, upload your Word, PDF, CSV, or JSON file (or download the sample CSV template), preview the parsed questions, and save them into a new or existing exam.",
    ),
    "create": (
        "Create Exam",
        "You can create a new exam in two ways:\n\n"
        "1. **Right here in Copilot:** Tell me the exam name, class, and timer (for example: *Create SS 2 Chemistry with 45 minutes*), or ask me to open the quick exam form.\n"
        "2. **Use the Create Exam page:** Open **Create Exam** from the sidebar, enter the exam title, target class, duration, calculator mode, and sections, then save.",
    ),
    "progression": (
        "Student Progression",
        "Form teachers can promote, retain, or graduate students in their form class:\n\n"
        "1. **Right here in Copilot:** Ask me directly to promote a student or your form class to the next level.\n"
        "2. **Use the Student Progression page:** Open **Student Progression** under Insights in the sidebar, choose each student's decision (Promote, Retain, or Graduate) and target session, then submit.",
    ),
    "support": (
        "Live Support",
        "You can monitor and assist students during live exams from **Live Support**:\n\n"
        "1. **Right here in Copilot:** Ask me to check live attempts, pause/resume a student, approve a resume request, add extra minutes, or reset integrity warnings.\n"
        "2. **Use the Live Support page:** Open **Live Support** from the sidebar to see every active student's live timer, connection status, warnings, and 1-click proctoring controls.",
    ),
    "analytics": (
        "Class Analytics",
        "You can inspect student and class performance in **Class Analytics**:\n\n"
        "1. **Right here in Copilot:** Ask about any class, exam, or student, or run `/remediate` for mastery tiers and a printable reteach sheet.\n"
        "2. **Use the Class Analytics page:** Open **Class Analytics** under Insights in the sidebar to view average scores, pass rates, and exam comparisons.",
    ),
    "exams-management": (
        "Exam Control Center",
        "Manage all your exams from the **Exam Control Center**:\n\n"
        "1. **Right here in Copilot:** Tell me to start/stop exams, rename sections, edit settings, or release results.\n"
        "2. **Use the Exam Control Center page:** Open **Exam Control Center** from the sidebar to toggle exams active/inactive, edit questions, manage sections, or inspect results.",
    ),
}


def is_howto_question(message: str) -> bool:
    """True when the user is asking how to do something rather than commanding immediate navigation."""
    clean = str(message or "").strip()
    if not clean:
        return False
    if _EXPLICIT_NAV_COMMAND_RE.search(clean):
        return False
    return bool(_HOWTO_QUESTION_RE.search(clean))


def _page_guide_for_nav(href: str, title: str) -> Tuple[str, str]:
    low_h = str(href or "").lower()
    low_t = str(title or "").lower()
    for key, (label, guide) in _NAV_ROUTE_GUIDES.items():
        if key in low_h or key in low_t:
            return label, guide
    clean_title = re.sub(r"^(?:open|go\s+to|view|visit)\s+", "", str(title or "").strip(), flags=re.IGNORECASE).strip()
    return clean_title or "that", ""


def convert_unasked_howto_navigate(
    user_message: str,
    staged_actions: Sequence[Dict[str, Any]],
    reply_markdown: str,
) -> Tuple[List[Dict[str, Any]], str, Optional[Dict[str, Any]]]:
    """If the user asked a how-to question and the model prematurely staged only a navigate card,
    strip the unasked navigate card, ensure a real step-by-step explanation, and offer a Mode B 'Yes' follow-up."""
    actions = list(staged_actions or [])
    if not actions or not is_howto_question(user_message):
        return actions, reply_markdown, None
    non_nav = [a for a in actions if str((a or {}).get("action_type") or "") != "navigate"]
    if non_nav:
        return actions, reply_markdown, None

    nav = actions[0]
    href = str(((nav.get("params") or {}).get("href")) or "")
    title = str(nav.get("title") or "")
    page_label, fallback_guide = _page_guide_for_nav(href, title)

    reply = str(reply_markdown or "").strip()
    looks_like_nav_stub = (
        len(reply) < 150
        or bool(re.search(r"\b(?:staged\s+a\s+navigation|ready\s+to\s+open|click\s+(?:open|below)|open\s+the\s+importer)\b", reply, re.IGNORECASE))
    )
    has_steps = bool(re.search(r"(?:^|\n)\s*(?:\d+\.|[-*])\s+", reply))
    if fallback_guide and (looks_like_nav_stub or not has_steps):
        reply = fallback_guide

    yes_followup = {
        "followup_mode": "yes_no",
        "closing_question": f"Would you like me to open the {page_label} page for you?",
        "followups": [{"label": "Yes", "prompt": f"Open the {page_label} page"}],
    }
    return [], reply, yes_followup


PROGRESSION_LADDER: Dict[str, str] = {
    "Primary 1": "Primary 2",
    "Primary 2": "Primary 3",
    "Primary 3": "Primary 4",
    "Primary 4": "Primary 5",
    "Primary 5": "Primary 6",
    "Primary 6": "JSS 1",
    "JSS 1": "JSS 2",
    "JSS 2": "JSS 3",
    "JSS 3": "SSS 1",
    "JS 1": "JS 2",
    "JS 2": "JS 3",
    "JS 3": "SS 1",
    "SS 1": "SS 2",
    "SS 2": "SS 3",
    "SS 3": "Graduated",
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
    "Year 7": "Year 8",
    "Year 8": "Year 9",
    "Year 9": "Year 10",
    "Year 10": "Year 11",
    "Year 11": "Year 12",
    "Year 12": "Graduated",
}


def next_progression_class(current_class: str) -> str:
    """Resolve the next academic class along CogniTara's progression ladder."""
    cur = str(current_class or "").strip()
    if not cur:
        return ""
    if cur in PROGRESSION_LADDER:
        return PROGRESSION_LADDER[cur]
    cur_low = cur.lower()
    for k, v in PROGRESSION_LADDER.items():
        if k.lower() == cur_low:
            return v
    m = re.match(r"^([A-Za-z ]+?)\s*(\d+)$", cur)
    if m:
        prefix = m.group(1).strip()
        num = int(m.group(2))
        return f"{prefix} {num + 1}"
    return ""



