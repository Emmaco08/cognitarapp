/**
 * CogniTara Copilot Harness v2 - Shared Read Tool & Write Action Schemas,
 * Full-App Knowledge Base, Native Tool Declarations, Anti-Narration Guard,
 * and Guaranteed Role-Safe Follow-Up Synthesizer.
 *
 * Mirrors Python `cognitara/services/copilot_schemas.py` 1-to-1.
 */

export type AgentRole = "admin" | "teacher";

export interface ReadToolSchema {
  roles: AgentRole[];
  platform?: "offline" | "online";
  label: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface WriteActionSchema {
  roles: AgentRole[];
  platform?: "offline" | "online";
  reversible: boolean;
  cautionary: boolean;
  description: string;
  params_doc: string;
}

export const ADMIN_ONLY_CAPABILITY_SUMMARY: readonly string[] = [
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
];

export const READ_TOOL_SCHEMAS: Record<string, ReadToolSchema> = {
  get_daily_briefing: {
    roles: ["admin", "teacher"],
    label: "Preparing your daily briefing...",
    description:
      "Single-call executive summary tailored to your role: active and inactive exams, live exam attempts, pending resume requests, recent warnings, unreleased graded exams, at-risk student count, and for admins: pending student approvals and Online Portal status.",
    parameters: { type: "object", properties: {} },
  },
  get_school_overview: {
    roles: ["admin", "teacher"],
    label: "Checking school overview...",
    description:
      "Counts of exams, approved students, completed and live attempts, average score, and recent warnings. For teachers this is strictly scoped to their assigned classes and exams (not school-wide).",
    parameters: { type: "object", properties: {} },
  },
  list_exams: {
    roles: ["admin", "teacher"],
    label: "Listing exams...",
    description:
      "Lists accessible exams with id, name, class, subject_tag, duration, active, deactivated, results_released, question_count, completed_attempts, avg_score_pct, and sections[].",
    parameters: {
      type: "object",
      properties: {
        class_name: { type: "string", description: "Optional class filter, e.g. 'Grade 11' or 'SS 2'." },
        query: { type: "string", description: "Optional search keyword matching exam name or subject." },
        active_only: { type: "boolean", description: "If true, return only active exams." },
        inactive_only: { type: "boolean", description: "If true, return only inactive (not active, not deactivated) exams." },
      },
    },
  },
  get_exam_sections: {
    roles: ["admin", "teacher"],
    label: "Checking exam sections...",
    description:
      "Lists sections for an exam with id, name, active status, question count, questions_to_show, and randomize flag.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Numeric exam ID." },
        exam_name: { type: "string", description: "Exam title if exam_id is unknown." },
      },
    },
  },
  get_exam_readiness_audit: {
    roles: ["admin", "teacher"],
    label: "Auditing exam readiness...",
    description:
      "Pre-exam health check scanning question count, empty sections, missing options or answers, duplicate question stems, time-per-question pacing, enrolled class students, and active status.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Numeric exam ID." },
        exam_name: { type: "string", description: "Exam title if exam_id is unknown." },
      },
    },
  },
  get_exam_results_summary: {
    roles: ["admin", "teacher"],
    label: "Checking exam results...",
    description:
      "Exam-level stats: attempt count, average, median, high, low, pass rate, grade distribution, top 5 and struggling 5 students.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Numeric exam ID." },
        exam_name: { type: "string", description: "Exam title if exam_id is unknown." },
      },
    },
  },
  get_exam_item_difficulty: {
    roles: ["admin", "teacher"],
    label: "Analyzing per-question difficulty...",
    description:
      "Per-question accuracy, wrong rate, and most common wrong option sorted hardest-first or easiest-first.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Numeric exam ID." },
        exam_name: { type: "string", description: "Exam title if exam_id is unknown." },
        order: { type: "string", enum: ["hardest", "easiest"], description: "Sort order (default 'hardest')." },
      },
    },
  },
  get_exam_questions: {
    roles: ["admin", "teacher"],
    label: "Reading exam questions...",
    description: "Loads questions, options A-D, correct answer letter, and explanations for an exam or section.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Numeric exam ID." },
        exam_name: { type: "string", description: "Exam title if exam_id is unknown." },
        section_id: { type: "integer", description: "Optional section ID." },
        limit: { type: "integer", description: "Max questions to load (1-30, default 30)." },
      },
    },
  },
  search_students: {
    roles: ["admin", "teacher"],
    label: "Searching students...",
    description: "Searches accessible students by name/username query, class_name, or status.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Student name or username fragment." },
        class_name: { type: "string", description: "Class filter." },
        status: { type: "string", description: "Optional status filter (e.g. 'approved')." },
      },
    },
  },
  get_student_performance: {
    roles: ["admin", "teacher"],
    label: "Checking student performance...",
    description: "Detailed exam history, average vs class average, best/lowest score, and warnings for one student.",
    parameters: {
      type: "object",
      properties: {
        student_id: { type: "integer", description: "Numeric student ID." },
        student_name: { type: "string", description: "Student full name or username." },
      },
    },
  },
  get_student_progression: {
    roles: ["admin", "teacher"],
    label: "Analyzing student progression...",
    description: "Chronological score trajectory (improving, steady, declining) for one student or top movers in a class.",
    parameters: {
      type: "object",
      properties: {
        student_id: { type: "integer", description: "Optional numeric student ID." },
        student_name: { type: "string", description: "Optional student name or username." },
        class_name: { type: "string", description: "Optional class name for class-wide progression." },
      },
    },
  },
  get_at_risk_students: {
    roles: ["admin", "teacher"],
    label: "Finding at-risk students...",
    description:
      "Finds struggling students scoring below threshold_pct (default 50%) or with >= 3 integrity warnings across accessible exams/classes.",
    parameters: {
      type: "object",
      properties: {
        class_name: { type: "string", description: "Optional class filter." },
        exam_id: { type: "integer", description: "Optional exam ID filter." },
        exam_name: { type: "string", description: "Optional exam title filter." },
        threshold_pct: { type: "number", description: "Pass percentage threshold (default 50)." },
      },
    },
  },
  get_class_analytics: {
    roles: ["admin", "teacher"],
    label: "Analyzing class performance...",
    description: "Class-level average score, pass rate, and weakest exams.",
    parameters: {
      type: "object",
      properties: {
        class_name: { type: "string", description: "Optional class filter." },
      },
    },
  },
  compare_classes: {
    roles: ["admin", "teacher"],
    label: "Comparing classes...",
    description: "Compares average score, pass rate, and attempt counts across accessible classes.",
    parameters: { type: "object", properties: {} },
  },
  get_live_attempts: {
    roles: ["admin", "teacher"],
    label: "Checking live exam attempts...",
    description:
      "Lists currently in-progress or paused student exam attempts, remaining seconds, warnings, and pending resume requests.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Optional exam ID filter." },
        exam_name: { type: "string", description: "Optional exam name filter." },
        paused_only: { type: "boolean", description: "If true, return only paused attempts." },
        resume_requested_only: { type: "boolean", description: "If true, return only attempts requesting resume." },
      },
    },
  },
  get_warning_logs: {
    roles: ["admin", "teacher"],
    label: "Reviewing integrity warning logs...",
    description: "Recent anti-cheat integrity warnings across accessible exams.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Optional exam ID." },
        exam_name: { type: "string", description: "Optional exam title." },
        student_name: { type: "string", description: "Optional student name fragment." },
        limit: { type: "integer", description: "Max warning entries (1-30, default 20)." },
      },
    },
  },
  get_school_settings: {
    roles: ["admin", "teacher"],
    label: "Checking school settings...",
    description:
      "Reads non-secret school calendar and policy settings (school_name, current_term, academic_session, allow_teacher_release, allow_student_review; admins also see classes, default_result_visibility, max_warnings, anti_cheating_profile, and online portal flags).",
    parameters: { type: "object", properties: {} },
  },
  list_pending_students: {
    roles: ["admin"],
    label: "Checking pending student approvals...",
    description: "Admin-only: lists pending student registrations awaiting approval.",
    parameters: {
      type: "object",
      properties: {
        class_name: { type: "string", description: "Optional class filter." },
      },
    },
  },
  list_teachers: {
    roles: ["admin"],
    label: "Checking teachers directory...",
    description: "Admin-only: lists all teachers, assigned classes, form class, and exam counts.",
    parameters: { type: "object", properties: {} },
  },
  get_teacher_workload: {
    roles: ["admin"],
    label: "Analyzing teacher workload...",
    description: "Admin-only: summarizes exams created, active exams, total questions authored, and graded attempts per teacher.",
    parameters: { type: "object", properties: {} },
  },
  get_audit_logs: {
    roles: ["admin"],
    label: "Checking audit logs...",
    description: "Admin-only: lists recent administrative audit log entries.",
    parameters: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "Max log rows (1-30, default 20)." },
      },
    },
  },
  get_exam_item_doctor: {
    roles: ["admin", "teacher"],
    label: "Running Psychometric Item & Distractor Doctor...",
    description:
      "Psychometric item analysis for a graded exam: computes per-question accuracy, top-vs-bottom quartile discrimination index, A/B/C/D distractor selection breakdown, dead distractors (0% chosen when attempts >= 5), broken/miskeyed questions, and too-easy giveaway items.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Target exam ID." },
        exam_name: { type: "string", description: "Target exam title if ID is unknown." },
      },
    },
  },
  export_exam_paper: {
    roles: ["admin", "teacher"],
    label: "Preparing printable exam paper...",
    description:
      "Loads an accessible exam's real sections, questions, options, and answer keys to build a 1-click Printable Exam Paper & Marking Scheme card with KaTeX math support.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Target exam ID." },
        exam_name: { type: "string", description: "Target exam title if ID is unknown." },
        include_answers: {
          type: "boolean",
          description: "Set true if the teacher specifically asked for the marking scheme / answer key.",
        },
      },
    },
  },
  save_user_memory: {
    roles: ["admin", "teacher"],
    label: "Saving preference to memory...",
    description:
      "Saves a standing cross-chat user preference to Permanent Memory (private to this teacher/admin) when they express an ongoing rule like 'never add explanations', 'my exams are always 45 minutes', or 'use WAEC objective style'. No confirmation card required.",
    parameters: {
      type: "object",
      properties: {
        category: {
          type: "string",
          enum: ["question_style", "exam_defaults", "tone_format", "teaching_profile", "general"],
          description: "Category for the standing preference.",
        },
        content: {
          type: "string",
          description: "Concise 3 to 180 character preference statement (no secrets or PII).",
        },
      },
      required: ["category", "content"],
    },
  },
  delete_user_memory: {
    roles: ["admin", "teacher"],
    label: "Updating saved memory...",
    description:
      "Deletes a matching saved Permanent Memory preference when the user asks to forget or undo a standing rule.",
    parameters: {
      type: "object",
      properties: {
        query_or_id: {
          type: "string",
          description: "Memory ID or short keyword phrase matching the saved preference to remove.",
        },
      },
      required: ["query_or_id"],
    },
  },
  list_ce_exams: {
    roles: ["admin"],
    label: "Checking Common Entrance exams...",
    description:
      "Admin-only (/ce): lists Common Entrance (ce_exam) exams with candidate, attempt, section, and question counts.",
    parameters: { type: "object", properties: {} },
  },
  get_ce_exam_summary: {
    roles: ["admin"],
    label: "Analyzing Common Entrance exam...",
    description:
      "Admin-only (/ce): detailed summary, pass rate, top/struggling candidates, and section breakdown for a Common Entrance exam.",
    parameters: {
      type: "object",
      properties: {
        ce_exam_id: { type: "integer", description: "Common Entrance exam ID." },
        ce_exam_name: { type: "string", description: "Common Entrance exam title if ID is unknown." },
      },
    },
  },
  get_student_exam_script: {
    roles: ["admin", "teacher"],
    label: "Inspecting student exam script...",
    description:
      "Loads a student's question-by-question answers, missed questions, chosen wrong options, and correct keys on an accessible exam.",
    parameters: {
      type: "object",
      properties: {
        student_id: { type: "integer", description: "Optional numeric student ID." },
        student_name: { type: "string", description: "Student full name or username." },
        exam_id: { type: "integer", description: "Optional numeric exam ID." },
        exam_name: { type: "string", description: "Exam title if exam_id is unknown." },
      },
    },
  },
  get_exam_integrity_forensics: {
    roles: ["admin", "teacher"],
    label: "Running Exam Integrity Forensics...",
    description:
      "Non-invasive post-exam integrity analysis: scans identical wrong-answer collusion pairs (>= 3 cohort, >= 60% overlap), rapid guessing, speed anomalies, prior-exam score spikes, and integrity warnings to produce composite 0-100 risk scores.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Target exam ID." },
        exam_name: { type: "string", description: "Target exam title if ID is unknown." },
      },
    },
  },
  get_class_remediation_plan: {
    roles: ["admin", "teacher"],
    label: "Building class remediation & reteach plan...",
    description:
      "Segments graded students into mastery tiers (Needs Reteach <50%, Borderline 50-69%, Extension >=70%), diagnoses top missed questions and dominant wrong distractors, and prepares a 1-click Printable Reteach Sheet.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Target exam ID." },
        exam_name: { type: "string", description: "Target exam title if ID is unknown." },
      },
    },
  },
  get_principal_executive_digest: {
    roles: ["admin"],
    label: "Preparing Principal Executive Digest...",
    description:
      "Admin-only (/principal): school-wide executive digest covering total students, pending approvals, active/total exams, class pass-rate rankings, and integrity warning totals.",
    parameters: { type: "object", properties: {} },
  },
  search_question_bank: {
    roles: ["admin", "teacher"],
    label: "Searching cross-exam question bank...",
    description:
      "Searches questions across the user's accessible exams by keyword, subject, exam_id, or historical difficulty_band ('easy' >75%, 'medium' 45-75%, 'hard' <45%, 'unrated'). Returns stems, options, answers, historical accuracy, and remix-ready items.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Keyword or topic phrase to search across stems, options, and subjects." },
        subject: { type: "string", description: "Optional subject filter." },
        exam_id: { type: "integer", description: "Optional single exam ID filter." },
        difficulty_band: {
          type: "string",
          enum: ["easy", "medium", "hard", "unrated"],
          description: "Optional historical difficulty band filter.",
        },
        limit: { type: "integer", description: "Max questions to return (1-25, default 12)." },
      },
    },
  },
  analyze_syllabus_coverage: {
    roles: ["admin", "teacher"],
    label: "Mapping syllabus topic coverage...",
    description:
      "Compares an exam's questions against a list of curriculum/syllabus topics to identify covered vs uncovered topics and topic balance.",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Target exam ID." },
        exam_name: { type: "string", description: "Target exam title if exam_id is unknown." },
        topics: {
          type: "array",
          items: { type: "string" },
          description: "List of syllabus/curriculum topics to audit against the exam questions (2-20 topics).",
        },
      },
    },
  },
  get_grading_scales: {
    roles: ["admin"],
    label: "Checking school grading scales...",
    description: "Admin-only: reads the school's active grading scale rules and available presets (WAEC 9-Point, Standard A-F, IGCSE).",
    parameters: { type: "object", properties: {} },
  },
  generate_stem_diagram: {
    roles: ["admin", "teacher"],
    label: "Drawing monochrome STEM diagram...",
    description:
      "Generates a deterministic monochrome 720x440 STEM diagram preview (coordinate_graph, geometry_triangle, geometry_circle, venn_diagram, number_line, supply_demand, bar_histogram, circuit_series_parallel) that can be attached to any question as a crisp PNG.",
    parameters: {
      type: "object",
      properties: {
        diagram_type: {
          type: "string",
          enum: [
            "coordinate_graph",
            "geometry_triangle",
            "geometry_circle",
            "venn_diagram",
            "number_line",
            "supply_demand",
            "bar_histogram",
            "circuit_series_parallel",
          ],
          description: "Diagram family to render.",
        },
        title: { type: "string", description: "Diagram title/caption." },
        spec: {
          type: "object",
          description:
            "Structured numeric/label parameters for the diagram. For geometry_triangle pass sides as ['6 cm', '8 cm', '10 cm'] (or a/b/c) and vertices ['A', 'B', 'C'] and right_angle: true.",
        },
      },
      required: ["diagram_type", "title"],
    },
  },
  web_search: {
    roles: ["admin", "teacher"],
    label: "Searching the web...",
    description:
      "Free live internet web search (no API key required) blending current news, live web search, and encyclopedic reference with recency-first ranking. Use whenever the user asks about live/recent information, news, external exam board syllabi (WAEC, JAMB, NECO, IGCSE, SAT), current events, world facts, or research material to build lesson notes or exam questions. Set freshness='week' or 'day' for breaking news/recent results. Do NOT use web_search for internal CogniTara school/exam/student records (use CogniTara database tools for those).",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Concise web search query (supports exclusions like -term)." },
        max_results: { type: "integer", description: "Number of results to return (1-8, default 5)." },
        freshness: {
          type: "string",
          enum: ["day", "week", "month", "year", "any"],
          description: "Optional recency window: 'day' (24-48h), 'week' (last 7 days), 'month' (last 30 days), 'year', or 'any' (auto).",
        },
      },
      required: ["query"],
    },
  },
  read_webpage: {
    roles: ["admin", "teacher"],
    label: "Reading webpage...",
    description:
      "Fetches and extracts clean readable article text from a direct public https:// or http:// publisher webpage URL (strict SSRF protection). Use after web_search when deeper article details are needed, or when the user pastes a web URL. Never call on news.google.com/rss/articles/ redirect wrappers.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "Direct public http:// or https:// publisher webpage URL to read." },
      },
      required: ["url"],
    },
  },
  get_ce_questions: {
    roles: ["admin"],
    label: "Reading Common Entrance questions...",
    description:
      "Admin-only (/ce): loads sections, comprehension groups, questions, options A-D, answers, and explanations for a Common Entrance (ce_exam) exam.",
    parameters: {
      type: "object",
      properties: {
        ce_exam_id: { type: "integer", description: "Common Entrance exam ID." },
        ce_exam_name: { type: "string", description: "Common Entrance exam title if ID is unknown." },
        section_id: { type: "integer", description: "Optional CE section ID." },
        limit: { type: "integer", description: "Max questions to load (1-50, default 30)." },
      },
    },
  },
  list_ce_candidates: {
    roles: ["admin"],
    label: "Checking Common Entrance candidates...",
    description:
      "Admin-only (/ce): lists Common Entrance registered candidates and attempt statuses (pending, approved, rejected, in_progress, unattempted) with scores and target classes.",
    parameters: {
      type: "object",
      properties: {
        ce_exam_id: { type: "integer", description: "Optional Common Entrance exam ID." },
        ce_exam_name: { type: "string", description: "Optional Common Entrance exam title." },
        status: {
          type: "string",
          enum: ["pending", "approved", "rejected", "in_progress", "unattempted"],
          description: "Optional candidate/attempt status filter.",
        },
        query: { type: "string", description: "Optional candidate name or username filter." },
        limit: { type: "integer", description: "Max candidates to return (1-50, default 30)." },
      },
    },
  },
  simulate_ce_admissions: {
    roles: ["admin"],
    label: "Simulating Common Entrance cutoff & merit list...",
    description:
      "Admin-only (/cutoff): simulates Common Entrance admission cutoffs or top-N intake. Computes exact qualified count, pass rate, side-by-side cutoff comparisons (e.g. 50% vs 60% vs 70%), borderline candidates within 3% of cutoff, and merit rankings.",
    parameters: {
      type: "object",
      properties: {
        ce_exam_id: { type: "integer", description: "Common Entrance exam ID." },
        ce_exam_name: { type: "string", description: "Common Entrance exam title if ID is unknown." },
        cutoff_pct: { type: "number", description: "Proposed admission cutoff percentage (0-100; defaults to exam passing_score)." },
        compare_cutoffs: {
          type: "array",
          items: { type: "number" },
          description: "Optional list of cutoffs to compare side-by-side, e.g. [50, 60, 70].",
        },
        capacity: { type: "integer", description: "Optional seat capacity to simulate." },
      },
    },
  },
  get_ce_settings: {
    roles: ["admin"],
    label: "Checking Common Entrance settings...",
    description:
      "Admin-only: reads global Common Entrance portal settings (portal_title, institution_name, admission_session, admission_batch, registration_open, result_visibility, default_passing_score, anti_cheating_profile).",
    parameters: { type: "object", properties: {} },
  },
  run_school_operations_audit: {
    roles: ["admin"],
    label: "Running 360-degree School Operations Audit...",
    description:
      "Admin-only (/audit-school): comprehensive executive diagnostic computing a 0-100 School Operational Health Score and scanning classes with 0 teachers, classes missing a Form Teacher, unassigned/zero-exam teachers, regular & CE exams with 0 questions, unreleased graded exams, pending student registrations, and pending Common Entrance admissions.",
    parameters: { type: "object", properties: {} },
  },
  get_curriculum_coverage_matrix: {
    roles: ["admin"],
    label: "Analyzing class & teacher curriculum coverage...",
    description:
      "Admin-only (/coverage): cross-tabulates every school class against enrolled student count, Form Teacher, assigned teachers, subjects with exams this term, and uncovered gaps.",
    parameters: { type: "object", properties: {} },
  },
  export_executive_report: {
    roles: ["admin"],
    label: "Preparing printable executive report...",
    description:
      "Admin-only: builds a 1-click Printable A4 Executive Card ('principal_board_report' for Principal/PTA/Board summary, 'class_broadsheet' for a ranked multi-subject Class Master Broadsheet, 'ce_merit_list' for Common Entrance admission merit list, or 'ce_exam_paper' for a printable Common Entrance paper & marking scheme).",
    parameters: {
      type: "object",
      properties: {
        report_type: {
          type: "string",
          enum: ["principal_board_report", "class_broadsheet", "ce_merit_list", "ce_exam_paper"],
          description: "Executive printable document type.",
        },
        class_name: { type: "string", description: "Required when report_type is 'class_broadsheet'." },
        ce_exam_id: { type: "integer", description: "Optional CE exam ID for 'ce_merit_list' or 'ce_exam_paper'." },
        ce_exam_name: { type: "string", description: "Optional CE exam name for 'ce_merit_list' or 'ce_exam_paper'." },
        cutoff_pct: { type: "number", description: "Optional cutoff override for 'ce_merit_list'." },
      },
      required: ["report_type"],
    },
  },
  list_admins: {
    roles: ["admin"],
    label: "Listing administrator accounts...",
    description: "Admin-only (/admins): lists all school administrator accounts.",
    parameters: { type: "object", properties: {} },
  },
  list_exam_attempts: {
    roles: ["admin"],
    label: "Searching school exam attempts...",
    description:
      "Admin-only: searches completed and live student exam attempts across the school by exam, student, class, or status.",
    parameters: {
      type: "object",
      properties: {
        exam_name: { type: "string", description: "Optional exam title filter." },
        student_name: { type: "string", description: "Optional student name or username filter." },
        class_name: { type: "string", description: "Optional class filter." },
        status: { type: "string", description: "Optional status filter ('completed', 'in_progress')." },
        limit: { type: "integer", description: "Max rows (1-40, default 25)." },
      },
    },
  },
  get_db_and_cloud_health: {
    roles: ["admin"],
    label: "Checking database & cloud portal health...",
    description:
      "Admin-only: inspects database table counts, SQLite integrity/WAL health (Offline), and Online Cloud Portal sync status.",
    parameters: { type: "object", properties: {} },
  },
  list_ce_teacher_access: {
    roles: ["admin"],
    label: "Listing Common Entrance teacher permissions...",
    description:
      "Admin-only (/ce-staff): lists teachers delegated to Common Entrance exams globally or per-exam along with their tier ('questions_only', 'exam_manager', 'full_access').",
    parameters: {
      type: "object",
      properties: {
        teacher_id: { type: "integer", description: "Optional teacher ID filter." },
        teacher_name: { type: "string", description: "Optional teacher name or username filter." },
        ce_exam_id: { type: "integer", description: "Optional Common Entrance exam ID filter." },
      },
    },
  },
  list_exam_collaborators: {
    roles: ["admin", "teacher"],
    label: "Listing exam co-teachers & collaborators...",
    description:
      "Lists primary owner and delegated co-teachers/editors assigned to a regular exam (or all exams for an admin).",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Optional exam ID filter." },
        exam_name: { type: "string", description: "Optional exam title filter." },
        teacher_id: { type: "integer", description: "Optional teacher ID filter." },
      },
    },
  },
  list_school_subjects: {
    roles: ["admin", "teacher"],
    label: "Loading registered school subject catalog...",
    description:
      "Lists official registered school subjects/courses with short codes, departments, exam counts, and optional department analytics.",
    parameters: {
      type: "object",
      properties: {
        include_inactive: { type: "boolean", description: "Include archived subjects (default false)." },
        with_department_analytics: { type: "boolean", description: "Include department coverage and unassessed subjects." },
      },
    },
  },
  get_usage_insights_report: {
    roles: ["admin"],
    label: "Analyzing school feature usage insights...",
    description:
      "Admin-only (/usage-insights): returns automatic feature adoption score, most-used features, unused features, role/device breakdown, and zero-survey recommendations.",
    parameters: {
      type: "object",
      properties: {
        window_days: { type: "integer", description: "Analysis window in days (7, 30, or 90; default 30)." },
        surface: { type: "string", description: "Optional surface filter ('all', 'offline', 'online')." },
      },
    },
  },
  analyze_exam_difficulty_balance: {
    roles: ["admin", "teacher"],
    label: "Analyzing exam difficulty balance...",
    description:
      "Teacher/Admin: audits Easy/Medium/Hard question pools and per-student stratified delivery fairness per section (never visible to students).",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Exam ID." },
        exam_name: { type: "string", description: "Exam title." },
      },
    },
  },
  get_standardized_bank_summary: {
    roles: ["admin", "teacher"],
    label: "Checking mirrored JAMB & standardized question bank...",
    description:
      "Returns available standardized exam bodies (JAMB UTME active, WAEC/NECO/JUPEB/BECE ready), mirrored question counts per subject, year coverage, and official Use of English 8-section blueprint.",
    parameters: {
      type: "object",
      properties: {
        exam_body: { type: "string", description: "Exam body code (default 'JAMB')." },
      },
    },
  },
  list_standardized_topics: {
    roles: ["admin", "teacher"],
    label: "Loading JAMB syllabus topics...",
    description:
      "Lists official standardized syllabus topics with available published question counts for a subject (by subject_id, subject_code like 'mth'/'eng'/'phy', or subject_name).",
    parameters: {
      type: "object",
      properties: {
        subject_id: { type: "integer", description: "Numeric bank subject ID." },
        subject_code: { type: "string", description: "Short subject code (e.g. 'eng', 'mth', 'phy', 'chm', 'bio')." },
        subject_name: { type: "string", description: "Subject name (e.g. 'Mathematics', 'Physics', 'Use of English')." },
        exam_body: { type: "string", description: "Exam body code (default 'JAMB')." },
      },
    },
  },
};

export const WRITE_ACTION_SCHEMAS: Record<string, WriteActionSchema> = {
  toggle_exam_active: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description: "Start or stop a single exam. Params: {exam_id or exam_name, active: true|false}.",
    params_doc: "{exam_id?: int, exam_name?: str, active: bool}",
  },
  bulk_toggle_exams: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Start or stop multiple accessible exams at once (max 30). Params: {active: true|false, exam_ids?: int[], class_name?: str, scope?: 'all_inactive'|'all_active'|'all'}.",
    params_doc: "{active: bool, exam_ids?: int[], class_name?: str, scope?: 'all_inactive'|'all_active'|'all'}",
  },
  toggle_result_release: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Release or hide student results for one exam (teachers require allow_teacher_release). Params: {exam_id or exam_name, released: true|false}.",
    params_doc: "{exam_id?: int, exam_name?: str, released: bool}",
  },
  bulk_release_results: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Release or hide results across multiple accessible exams or a class. Params: {released: true|false, exam_ids?: int[], class_name?: str, scope?: 'all_unreleased'|'all_released'|'all'}.",
    params_doc: "{released: bool, exam_ids?: int[], class_name?: str, scope?: 'all_unreleased'|'all_released'|'all'}",
  },
  create_exam: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Teacher-only: create a new inactive regular class exam with Section A. Params: {name, class_name, duration?: int, subject_tag?: str, specialisation?: str, calculator_type?: 'none'|'simple'|'advanced', max_warnings?: int}.",
    params_doc:
      "{name: str, class_name: str, duration?: int, subject_tag?: str, specialisation?: str, calculator_type?: str, max_warnings?: int}",
  },
  duplicate_exam: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Teacher-only: clone an existing regular exam, its sections, and all questions into a new exam. Params: {source_exam_id or source_exam_name, new_name, target_class?: str}.",
    params_doc: "{source_exam_id?: int, source_exam_name?: str, new_name: str, target_class?: str}",
  },
  update_exam_settings: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Update an exam's name, duration (5-360 min), calculator_type ('none'|'simple'|'advanced'), max_warnings (1-20), subject_tag, or specialisation.",
    params_doc:
      "{exam_id?: int, exam_name?: str, name?: str, duration?: int, calculator_type?: str, max_warnings?: int, subject_tag?: str, specialisation?: str}",
  },
  add_exam_section: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description: "Teacher-only: add a new section to a regular exam. Params: {exam_id or exam_name, section_name, questions_to_show?: int, randomize?: bool}.",
    params_doc: "{exam_id?: int, exam_name?: str, section_name: str, questions_to_show?: int, randomize?: bool}",
  },
  toggle_section_active: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description: "Teacher-only: enable or disable a section inside a regular exam. Params: {exam_id or exam_name, section_id or section_name, active: bool}.",
    params_doc: "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, active: bool}",
  },
  insert_questions_to_exam: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description: "Teacher-only: insert validated MCQ questions into a regular exam section (used automatically by the Teacher Review Questions card).",
    params_doc: "{exam_id?: int, section_id?: int, create_exam?: object, questions: array}",
  },
  delete_exam: {
    roles: ["admin", "teacher"],
    reversible: false,
    cautionary: true,
    description: "Permanently delete an exam that has 0 student attempts (teachers can only delete exams they own). Params: {exam_id or exam_name}.",
    params_doc: "{exam_id?: int, exam_name?: str}",
  },
  pause_or_resume_attempt: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description: "Pause or resume live student exam attempt(s). Params: {mode: 'pause'|'resume', attempt_id?, student_name?, exam_id?, exam_name?, all_live?: bool}.",
    params_doc: "{mode: 'pause'|'resume', attempt_id?: str, student_name?: str, exam_id?: int, exam_name?: str, all_live?: bool}",
  },
  extend_attempt_time: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description: "Add or subtract minutes (-60..120, non-zero) on live student attempt(s). Params: {minutes: int, attempt_id?, student_name?, exam_id?, exam_name?}.",
    params_doc: "{minutes: int, attempt_id?: str, student_name?: str, exam_id?: int, exam_name?: str}",
  },
  reset_attempt_warnings: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description: "Reset integrity warnings count to 0 on live attempt(s). Params: {attempt_id?, student_name?, exam_id?, exam_name?}.",
    params_doc: "{attempt_id?: str, student_name?: str, exam_id?: int, exam_name?: str}",
  },
  approve_resume_request: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description: "Approve a paused student's unlock/resume request and resume their timer. Params: {attempt_id?, student_name?, exam_id?, exam_name?}.",
    params_doc: "{attempt_id?: str, student_name?: str, exam_id?: int, exam_name?: str}",
  },
  force_submit_attempt: {
    roles: ["admin", "teacher"],
    reversible: false,
    cautionary: true,
    description: "Force-submit and finalize live student attempt(s). Params: {attempt_id?, student_name?, exam_id?, exam_name?}.",
    params_doc: "{attempt_id?: str, student_name?: str, exam_id?: int, exam_name?: str}",
  },
  navigate: {
    roles: ["admin", "teacher"],
    reversible: false,
    cautionary: false,
    description: "Open a CogniTara page for the user (must match user's role; never /admin/* for teachers). Params: {href: '/teacher/...' or '/admin/...'}.",
    params_doc: "{href: str}",
  },
  deactivate_exam: {
    roles: ["admin"],
    reversible: true,
    cautionary: true,
    description: "Admin-only: deactivate a regular exam with optional note (leaves live attempts untouched). Params: {exam_id or exam_name, note?: str}.",
    params_doc: "{exam_id?: int, exam_name?: str, note?: str}",
  },
  reactivate_exam: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: reactivate a previously deactivated regular exam. Params: {exam_id or exam_name}.",
    params_doc: "{exam_id?: int, exam_name?: str}",
  },
  bulk_deactivate_or_reactivate_exams: {
    roles: ["admin"],
    reversible: true,
    cautionary: true,
    description: "Admin-only: bulk deactivate or reactivate regular exams (by class_name, exam_ids, or scope 'all_active'|'all_deactivated') with Undo.",
    params_doc: "{mode: 'deactivate'|'reactivate', scope?: 'all_active'|'all_deactivated'|'all', class_name?: str, exam_ids?: int[], note?: str}",
  },
  approve_pending_students: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description: "Admin-only: approve pending student registrations. Params: {approve_all?: bool, class_name?: str, pending_ids?: int[]}.",
    params_doc: "{approve_all?: bool, class_name?: str, pending_ids?: int[]}",
  },
  reject_pending_student: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description: "Admin-only: reject and delete a pending registration. Params: {pending_id?: int, username?: str, reject_all?: bool}.",
    params_doc: "{pending_id?: int, username?: str, reject_all?: bool}",
  },
  reset_student_attempt: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description: "Admin-only: delete a student's attempt on an exam so they can retake it. Params: {exam_id or exam_name, student_id or student_name}.",
    params_doc: "{exam_id?: int, exam_name?: str, student_id?: int, student_name?: str}",
  },
  add_class: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: add a new class level to school settings. Params: {class_name: str}.",
    params_doc: "{class_name: str}",
  },
  delete_class: {
    roles: ["admin"],
    reversible: true,
    cautionary: true,
    description: "Admin-only: remove an empty class level (blocked if any students are enrolled). Params: {class_name: str}.",
    params_doc: "{class_name: str}",
  },
  apply_class_preset: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: populate standard school class levels in 1 click ('nigerian_secondary' JSS 1-SS 3, 'nigerian_full' Primary 1-SS 3, 'british_secondary' Year 7-12, 'grades_1_12' Grade 1-12, 'primary_1_6' Primary 1-6) with Undo.",
    params_doc: "{preset: 'nigerian_secondary'|'nigerian_full'|'british_secondary'|'grades_1_12'|'primary_1_6'}",
  },
  create_student: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: create an approved student account. Params: {full_name, username, class_name, email?: str, specialisation?: str}.",
    params_doc: "{full_name: str, username: str, class_name: str, email?: str, specialisation?: str}",
  },
  bulk_register_students: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: register up to 50 approved students at once into a class with auto-generated credentials and 30-min Undo. Params: {class_name: str, students: [{full_name: str, username?: str, email?: str, specialisation?: str}]}.",
    params_doc: "{class_name: str, students: [{full_name: str, username?: str, email?: str, specialisation?: str}]}",
  },
  update_student: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: update a student's full_name, class_name, specialisation, or reset_password: true. Params: {student_id or student_name, ...}.",
    params_doc: "{student_id?: int, student_name?: str, full_name?: str, class_name?: str, specialisation?: str, reset_password?: bool}",
  },
  create_teacher: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: create a teacher account. Params: {full_name, username, teaching_classes?: str[], specialisations?: str[], class_teacher_of?: str}.",
    params_doc: "{full_name: str, username: str, teaching_classes?: str[], specialisations?: str[], class_teacher_of?: str}",
  },
  update_teacher: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: update a teacher's full_name, teaching_classes, specialisations, class_teacher_of, or reset_password: true. Params: {teacher_id or teacher_name, ...}.",
    params_doc: "{teacher_id?: int, teacher_name?: str, full_name?: str, teaching_classes?: str[], specialisations?: str[], class_teacher_of?: str, reset_password?: bool}",
  },
  reassign_teacher_exams: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: reassign one or all regular exams from one teacher to another teacher with Undo. Params: {from_teacher: str|int, to_teacher: str|int, exam_id?: int, exam_name?: str, class_name?: str}.",
    params_doc: "{from_teacher: str|int, to_teacher: str|int, exam_id?: int, exam_name?: str, class_name?: str}",
  },
  create_admin: {
    roles: ["admin"],
    reversible: true,
    cautionary: true,
    description: "Admin-only (/admins): create a co-administrator account with their personal full_name, temporary password, and Undo. Params: {username: str, full_name?: str, password?: str}.",
    params_doc: "{username: str, full_name?: str, password?: str}",
  },
  delete_admin: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description: "Admin-only (/admins): remove another administrator account (the primary desktop Super Admin, self-deletion, and deleting the last remaining admin are strictly blocked). Params: {admin_id?: int, username?: str}.",
    params_doc: "{admin_id?: int, username?: str}",
  },
  promote_students: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: true,
    description:
      "Promote, retain, or graduate student(s) to the next class (Admins: any class; Form Teachers: strictly students in their assigned form class / class_teacher_of). Supports a single student by student_name/student_id or bulk from_class -> to_class (auto-computes next class when to_class is omitted).",
    params_doc: "{student_id?: int, student_name?: str, from_class?: str, to_class?: str, student_ids?: int[], action?: 'promote'|'retain'|'graduate'}",
  },
  update_school_settings: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description:
      "Admin-only: update school_name, school_motto, current_term, academic_session, allow_teacher_release, allow_student_review, default_result_visibility ('immediate'|'withheld'), anti_cheating_profile ('low'|'medium'|'high'), or max_warnings (1-20).",
    params_doc:
      "{school_name?: str, school_motto?: str, current_term?: str, academic_session?: str, allow_teacher_release?: bool, allow_student_review?: bool, default_result_visibility?: 'immediate'|'withheld', anti_cheating_profile?: str, max_warnings?: int}",
  },
  toggle_online_portal: {
    roles: ["admin"],
    reversible: true,
    cautionary: true,
    description:
      "Admin-only: enable or disable Online Portal access flags and portal notice. Params: {online_portal_enabled?, online_teachers_enabled?, online_students_enabled?, online_portal_notice?}.",
    params_doc:
      "{online_portal_enabled?: bool, online_teachers_enabled?: bool, online_students_enabled?: bool, online_portal_notice?: str}",
  },
  clear_warning_logs: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description: "Admin-only: clear anti-cheat warning logs for a specific exam, CE exam, or all exams. Params: {exam_id?, exam_name?, ce_exam_id?, all?: bool}.",
    params_doc: "{exam_id?: int, exam_name?: str, ce_exam_id?: int, all?: bool}",
  },
  rename_exam_section: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description: "Teacher-only: rename an existing regular exam section in place. Params: {exam_id or exam_name, section_id or section_name, new_name}.",
    params_doc: "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, new_name: str}",
  },
  update_exam_section: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description: "Teacher-only: update a regular exam section's name, questions_to_show, randomize, section_order, or active state.",
    params_doc: "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, new_name?: str, questions_to_show?: int, randomize?: bool, section_order?: int, active?: bool}",
  },
  delete_exam_section: {
    roles: ["teacher"],
    reversible: false,
    cautionary: true,
    description: "Teacher-only: delete a section from a regular exam.",
    params_doc: "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, force_delete_questions?: bool}",
  },
  bulk_edit_exam_questions: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Teacher-only: run deterministic bulk question edits across a regular exam or section with Undo.",
    params_doc:
      "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, operation: 'remove_explanations'|'shuffle_options'|'strip_numbering'|'mark_mandatory'|'unmark_mandatory'|'remove_duplicates'}",
  },
  delete_student: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description:
      "Admin-only: delete a student account with 0 exam attempts (refuses if the student has recorded attempts so gradebook history stays safe). Params: {student_id?, student_name?, username?}.",
    params_doc: "{student_id?: int, student_name?: str, username?: str}",
  },
  delete_teacher: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description:
      "Admin-only: delete a teacher account (refuses if they have live in-progress attempts; optionally reassigns owned exams to another teacher or unlinks them cleanly). Params: {teacher_id?, teacher_name?, username?, reassign_to_teacher_id?, reassign_to_teacher_name?}.",
    params_doc:
      "{teacher_id?: int, teacher_name?: str, username?: str, reassign_to_teacher_id?: int, reassign_to_teacher_name?: str}",
  },
  create_ce_exam: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): create a Common Entrance (ce_exam) exam with default Section A and Undo. Params: {name, target_class, duration?: int, passing_score?: int, total_questions_to_show?: int, calculator_type?: 'none'|'simple'|'advanced', description?: str}.",
    params_doc: "{name: str, target_class: str, duration?: int, passing_score?: int, total_questions_to_show?: int, calculator_type?: str, description?: str}",
  },
  update_ce_exam: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): update a Common Entrance exam's name, target_class, duration, passing_score, total_questions_to_show, calculator_type, max_warnings, results_released, or description with Undo.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, name?: str, target_class?: str, duration?: int, passing_score?: int, total_questions_to_show?: int, calculator_type?: str, max_warnings?: int, results_released?: bool, description?: str}",
  },
  toggle_ce_exam_active: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): start or stop a Common Entrance exam. Params: {ce_exam_id or ce_exam_name, active: bool}.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, active: bool}",
  },
  delete_ce_exam: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description: "Admin-only (/ce): permanently delete a Common Entrance exam that has 0 live in-progress attempts. Params: {ce_exam_id or ce_exam_name}.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str}",
  },
  add_ce_section: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): add a new section to a Common Entrance exam with Undo. Params: {ce_exam_id or ce_exam_name, section_name: str, questions_to_show?: int, randomize?: bool}.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, section_name: str, questions_to_show?: int, randomize?: bool}",
  },
  rename_ce_section: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): rename a Common Entrance exam section in place with Undo. Params: {ce_exam_id or ce_exam_name, section_id or section_name, new_name}.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, new_name: str}",
  },
  update_ce_section: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): update a Common Entrance section's name, questions_to_show, randomize, section_order, or active flag.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, new_name?: str, questions_to_show?: int, randomize?: bool, section_order?: int, active?: bool}",
  },
  delete_ce_section: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description: "Admin-only (/ce): delete an empty or forced section from a Common Entrance exam (cannot delete the last section). Params: {ce_exam_id or ce_exam_name, section_id or section_name, force_delete_questions?: bool}.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, force_delete_questions?: bool}",
  },
  toggle_ce_section_active: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): enable or disable a Common Entrance exam section. Params: {ce_exam_id or ce_exam_name, section_id or section_name, active: bool}.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, active: bool}",
  },
  insert_ce_questions: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): insert validated MCQ questions (and optional comprehension passage_group) into a Common Entrance exam section or inline create_ce_exam with 30-min Undo.",
    params_doc: "{ce_exam_id?: int, section_id?: int, create_ce_exam?: object, passage_group?: object, questions: array}",
  },
  bulk_edit_ce_questions: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): run deterministic bulk question edits across a Common Entrance exam or section ('remove_explanations'|'shuffle_options'|'strip_numbering'|'mark_mandatory'|'unmark_mandatory'|'remove_duplicates') with 30-min Undo.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, section_id?: int, section_name?: str, operation: 'remove_explanations'|'shuffle_options'|'strip_numbering'|'mark_mandatory'|'unmark_mandatory'|'remove_duplicates'}",
  },
  delete_ce_questions: {
    roles: ["admin"],
    reversible: true,
    cautionary: true,
    description: "Admin-only (/ce): delete specific question IDs from a Common Entrance exam with 30-min Undo. Params: {ce_exam_id?: int, ce_exam_name?: str, question_ids: int[]}.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, question_ids: int[]}",
  },
  attach_ce_question_diagram: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): attach a PNG STEM diagram to an existing Common Entrance question with Undo.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, question_id: int, image_data?: str, diagram_type?: str, title?: str, spec?: dict}",
  },
  register_ce_candidate: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): register a Common Entrance candidate (or candidates[]) for a CE exam with auto-generated credentials and Undo.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, full_name?: str, username?: str, email?: str, phone?: str, candidates?: [{full_name: str, username?: str, email?: str}]}",
  },
  approve_ce_candidates: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description: "Admin-only (/ce): approve single or bulk pending Common Entrance candidates (optionally min_score_pct cutoff or approve_all_passed: true) and enroll them into approved school students in target_class.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, attempt_ids?: str[], min_score_pct?: number, approve_all_passed?: bool, target_class?: str}",
  },
  reject_ce_candidates: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description: "Admin-only (/ce): reject single or failed pending Common Entrance attempts with optional admin_notes.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, attempt_ids?: str[], max_score_pct?: number, reject_all_failed?: bool, admin_notes?: str}",
  },
  reset_ce_attempt: {
    roles: ["admin"],
    reversible: false,
    cautionary: true,
    description: "Admin-only (/ce): reset a Common Entrance candidate's attempt so they can retake the entrance exam.",
    params_doc: "{ce_exam_id?: int, ce_exam_name?: str, student_id?: int, candidate_name?: str}",
  },
  control_ce_live_attempts: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): live Common Entrance invigilation ('pause'|'resume'|'extend_time'|'reset_warnings'|'force_submit') on one candidate or all live CE attempts.",
    params_doc: "{operation: 'pause'|'resume'|'extend_time'|'reset_warnings'|'force_submit', ce_exam_id?: int, ce_exam_name?: str, candidate_name?: str, attempt_id?: str, minutes?: int}",
  },
  update_ce_settings: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only (/ce): update global Common Entrance portal settings (portal_title, institution_name, admission_session, admission_batch, registration_open, result_visibility, default_passing_score, anti_cheating_profile) with Undo.",
    params_doc: "{portal_title?: str, institution_name?: str, admission_session?: str, admission_batch?: str, registration_open?: bool, result_visibility?: 'hidden'|'immediate'|'after_review', default_passing_score?: int, anti_cheating_profile?: str}",
  },
  optimize_database: {
    roles: ["admin"],
    reversible: false,
    cautionary: false,
    description: "Admin-only: run safe WAL checkpoint & SQLite query planner optimization (Offline) or portal index health check (Online).",
    params_doc: "{}",
  },
  create_question_group: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Teacher-only: create a comprehension passage, case study, sequence, or instruction group inside a regular exam section.",
    params_doc:
      "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, group_name: str, group_type?: str, group_content?: str, instruction_text?: str, question_ids?: int[]}",
  },
  move_questions_between_sections: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description: "Teacher-only: move questions between sections of a regular exam.",
    params_doc: "{exam_id?: int, exam_name?: str, question_ids: int[], target_section_id?: int, target_section_name?: str}",
  },
  delete_exam_questions: {
    roles: ["teacher"],
    reversible: true,
    cautionary: true,
    description:
      "Teacher-only: delete specific questions from an un-attempted regular exam with Undo.",
    params_doc: "{exam_id?: int, exam_name?: str, question_ids: int[]}",
  },
  update_grading_scale: {
    roles: ["admin"],
    reversible: true,
    cautionary: true,
    description:
      "Admin-only: switch the school's active grading scale to a preset ('waec'|'standard_af'|'igcse') or contiguous 0-100 custom rules. Applies to future attempts only.",
    params_doc:
      "{preset?: 'waec'|'standard_af'|'igcse', scheme_name?: str, rules?: [{grade_label, min_percentage, max_percentage, remark?, grade_point?}]}",
  },
  attach_question_diagram: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description: "Teacher-only: attach a PNG STEM diagram to an existing regular exam question with full Undo.",
    params_doc: "{exam_id?: int, exam_name?: str, question_id: int, image_data?: str, diagram_type?: str, title?: str, spec?: dict}",
  },
  grant_ce_teacher_access: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description:
      "Admin-only (/ce-staff): grant a teacher Common Entrance access globally or for a single CE exam at tier 'questions_only', 'exam_manager', or 'full_access' with 30-min Undo.",
    params_doc:
      "{teacher_id?: int, teacher_name?: str, permission_level: 'questions_only'|'exam_manager'|'full_access', ce_exam_id?: int, ce_exam_name?: str}",
  },
  revoke_ce_teacher_access: {
    roles: ["admin"],
    reversible: true,
    cautionary: true,
    description:
      "Admin-only (/ce-staff): revoke a teacher's Common Entrance permission grant (global, single-exam, or by permission_id) with 30-min Undo.",
    params_doc:
      "{permission_id?: int, teacher_id?: int, teacher_name?: str, ce_exam_id?: int, ce_exam_name?: str, revoke_all?: bool}",
  },
  set_teacher_student_registration_mode: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description:
      "Admin-only: set whether teachers can register students ('disabled', 'pending_approval', or 'direct_approve') with 30-min Undo.",
    params_doc: "{mode: 'disabled'|'pending_approval'|'direct_approve'}",
  },
  manage_exam_collaborators: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description:
      "Admin-only (/handover): add, update, or remove a co-teacher ('co_teacher' or 'editor') on a regular exam with 30-min Undo.",
    params_doc:
      "{operation: 'add'|'update'|'remove', exam_id?: int, exam_name?: str, teacher_id?: int, teacher_name?: str, access_role?: 'co_teacher'|'editor'}",
  },
  manage_school_subjects: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description:
      "Admin-only (/subjects): manage the school Subject Catalog ('add', 'update', 'archive', 'merge', or 'seed_standard' 24 courses) with 30-min Undo.",
    params_doc:
      "{operation: 'add'|'update'|'archive'|'merge'|'seed_standard', subject_id?: int, name?: str, new_name?: str, code?: str, department?: str, active?: bool, source_name?: str, target_name?: str, source_subject_id?: int, target_subject_id?: int}",
  },
  teacher_register_student: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Teacher-only (when enabled by school policy): register a student into one of your assigned classes; routes to Pending Approvals or Active Student List per school mode.",
    params_doc: "{full_name: str, class_name: str, username?: str, password?: str, email?: str, specialisation?: str}",
  },
  bulk_update_question_difficulty: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Teacher-only: tag Easy, Medium, or Hard difficulty on questions and/or configure balanced difficulty mode ('balanced_auto'|'custom_mix'|'off') with Undo (hidden from students).",
    params_doc:
      "{exam_id?: int, exam_name?: str, updates?: [{question_id: int, difficulty: 'easy'|'medium'|'hard'}], question_ids?: int[], default_difficulty?: 'easy'|'medium'|'hard', section_id?: int, section_name?: str, difficulty_balance_mode?: 'balanced_auto'|'custom_mix'|'off', difficulty_mix_easy?: int, difficulty_mix_medium?: int, difficulty_mix_hard?: int}",
  },
  create_jamb_cbt_exam: {
    roles: ["teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Teacher-only: create and assign a JAMB UTME CBT exam (modes: 'full_mock', 'subject', 'topic', 'custom') from the mirrored question bank with secret random-year backfill and 1-click Undo.",
    params_doc:
      "{name?: str, target_class: str, mode: 'full_mock'|'subject'|'topic'|'custom', subjects?: [{subject_id?: int, code?: str, name?: str, count?: int}], topic_ids?: int[], duration_minutes?: int, year_mode?: 'random'|'recent'|'specific', target_year?: int, english_novel?: str, paper_mode?: 'per_student'|'shared', difficulty_balance_mode?: 'off'|'balanced_auto', allow_calculator?: bool, show_explanations?: bool, active?: bool}",
  },
  execute_plan: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: true,
    description: "Execute a validated 2-5 step multi-step plan card atomically with $prev_exam / $prev_ce_exam linking, rollback on mid-plan error, and composite Undo.",
    params_doc: "{title: str, steps: [{action_type: str, title: str, params: dict}]}",
  },
};

export interface CeTeacherGrantRef {
  ce_exam_id?: number | null;
  ce_exam_local_id?: number | null;
  permission_level?: string | null;
}

const CE_TIER_RANK: Record<string, number> = {
  questions_only: 1,
  exam_manager: 2,
  full_access: 3,
};

export const CE_TEACHER_READ_TOOL_TIERS: Record<string, [string, boolean]> = {
  list_ce_exams: ["questions_only", false],
  get_ce_exam_summary: ["questions_only", false],
  get_ce_questions: ["questions_only", false],
  list_ce_candidates: ["exam_manager", false],
  simulate_ce_admissions: ["full_access", false],
  get_ce_settings: ["full_access", true],
};

export const CE_TEACHER_WRITE_ACTION_TIERS: Record<string, [string, boolean]> = {
  insert_ce_questions: ["questions_only", false],
  bulk_edit_ce_questions: ["questions_only", false],
  delete_ce_questions: ["questions_only", false],
  attach_ce_question_diagram: ["questions_only", false],
  update_ce_exam: ["exam_manager", false],
  toggle_ce_exam_active: ["exam_manager", false],
  add_ce_section: ["exam_manager", false],
  rename_ce_section: ["exam_manager", false],
  update_ce_section: ["exam_manager", false],
  delete_ce_section: ["exam_manager", false],
  toggle_ce_section_active: ["exam_manager", false],
  control_ce_live_attempts: ["exam_manager", false],
  register_ce_candidate: ["full_access", false],
  approve_ce_candidates: ["full_access", false],
  reject_ce_candidates: ["full_access", false],
  reset_ce_attempt: ["full_access", false],
  delete_ce_exam: ["full_access", true],
  create_ce_exam: ["full_access", true],
  update_ce_settings: ["full_access", true],
};

export function ceGrantsAllowTool(
  ceGrants: ReadonlyArray<CeTeacherGrantRef> | null | undefined,
  toolName: string,
  isWrite = false
): boolean {
  if (!Array.isArray(ceGrants) || ceGrants.length === 0) return false;
  const spec = (isWrite ? CE_TEACHER_WRITE_ACTION_TIERS : CE_TEACHER_READ_TOOL_TIERS)[toolName];
  if (!spec) return false;
  const [minTier, requireGlobal] = spec;
  const minRank = CE_TIER_RANK[minTier] || 99;
  for (const g of ceGrants) {
    if (!g || typeof g !== "object") continue;
    const rank = CE_TIER_RANK[String(g.permission_level || "").trim().toLowerCase()] || 0;
    if (rank < minRank) continue;
    const scopedExamId = g.ce_exam_id !== undefined ? g.ce_exam_id : g.ce_exam_local_id;
    if (requireGlobal && scopedExamId != null) continue;
    return true;
  }
  return false;
}

export function normalizeQuestionGroupType(raw: unknown): "comprehension" | "sequence" | "normal" {
  const s = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
  if (["comprehension", "passage", "case_study", "reading_passage", "stimulus", "data_table"].includes(s)) {
    return "comprehension";
  }
  if (s === "sequence") return "sequence";
  return "normal";
}

export interface NormalizedGradingRule {
  grade_label: string;
  min_percentage: number;
  max_percentage: number;
  grade_point: number;
  remark: string;
  badge_color: string;
  display_order: number;
}

export const GRADING_SCALE_PRESETS: Record<string, { name: string; description: string; rules: Omit<NormalizedGradingRule, "display_order">[] }> = {
  waec: {
    name: "WAEC 9-Point Scale",
    description: "Official West African Examinations Council 9-point secondary grading standard",
    rules: [
      { grade_label: "A1", min_percentage: 75, max_percentage: 100, grade_point: 4.0, remark: "Excellent", badge_color: "#059669" },
      { grade_label: "B2", min_percentage: 70, max_percentage: 75, grade_point: 3.5, remark: "Very Good", badge_color: "#10b981" },
      { grade_label: "B3", min_percentage: 65, max_percentage: 70, grade_point: 3.0, remark: "Good", badge_color: "#34d399" },
      { grade_label: "C4", min_percentage: 60, max_percentage: 65, grade_point: 2.5, remark: "Credit", badge_color: "#3b82f6" },
      { grade_label: "C5", min_percentage: 55, max_percentage: 60, grade_point: 2.0, remark: "Credit", badge_color: "#60a5fa" },
      { grade_label: "C6", min_percentage: 50, max_percentage: 55, grade_point: 1.5, remark: "Credit", badge_color: "#818cf8" },
      { grade_label: "D7", min_percentage: 45, max_percentage: 50, grade_point: 1.0, remark: "Pass", badge_color: "#f59e0b" },
      { grade_label: "E8", min_percentage: 40, max_percentage: 45, grade_point: 0.5, remark: "Pass", badge_color: "#fb923c" },
      { grade_label: "F9", min_percentage: 0, max_percentage: 40, grade_point: 0.0, remark: "Fail", badge_color: "#ef4444" },
    ],
  },
  standard_af: {
    name: "Standard A-F Scale",
    description: "Standard 5-tier letter grading scale (A, B, C, D, F)",
    rules: [
      { grade_label: "A", min_percentage: 70, max_percentage: 100, grade_point: 4.0, remark: "Excellent", badge_color: "#059669" },
      { grade_label: "B", min_percentage: 60, max_percentage: 70, grade_point: 3.0, remark: "Very Good", badge_color: "#10b981" },
      { grade_label: "C", min_percentage: 50, max_percentage: 60, grade_point: 2.0, remark: "Good", badge_color: "#3b82f6" },
      { grade_label: "D", min_percentage: 40, max_percentage: 50, grade_point: 1.0, remark: "Pass", badge_color: "#f59e0b" },
      { grade_label: "F", min_percentage: 0, max_percentage: 40, grade_point: 0.0, remark: "Fail", badge_color: "#ef4444" },
    ],
  },
  igcse: {
    name: "IGCSE Grading Scale",
    description: "Cambridge IGCSE A*-U grading scale",
    rules: [
      { grade_label: "A*", min_percentage: 90, max_percentage: 100, grade_point: 4.0, remark: "Distinction", badge_color: "#059669" },
      { grade_label: "A", min_percentage: 80, max_percentage: 90, grade_point: 3.7, remark: "Excellent", badge_color: "#10b981" },
      { grade_label: "B", min_percentage: 70, max_percentage: 80, grade_point: 3.3, remark: "Very Good", badge_color: "#34d399" },
      { grade_label: "C", min_percentage: 60, max_percentage: 70, grade_point: 2.7, remark: "Good", badge_color: "#3b82f6" },
      { grade_label: "D", min_percentage: 50, max_percentage: 60, grade_point: 2.0, remark: "Satisfactory", badge_color: "#60a5fa" },
      { grade_label: "E", min_percentage: 40, max_percentage: 50, grade_point: 1.3, remark: "Pass", badge_color: "#f59e0b" },
      { grade_label: "F", min_percentage: 30, max_percentage: 40, grade_point: 0.7, remark: "Marginal", badge_color: "#fb923c" },
      { grade_label: "G", min_percentage: 20, max_percentage: 30, grade_point: 0.3, remark: "Low Pass", badge_color: "#f87171" },
      { grade_label: "U", min_percentage: 0, max_percentage: 20, grade_point: 0.0, remark: "Ungraded", badge_color: "#ef4444" },
    ],
  },
};

export function validateGradingRulesContiguous(
  rules: unknown
): { ok: boolean; message: string; rules: NormalizedGradingRule[] } {
  if (!Array.isArray(rules) || rules.length < 2) {
    return { ok: false, message: "A grading scale must contain at least 2 contiguous grade tiers.", rules: [] };
  }
  const eps = 1e-4;
  const normalized: NormalizedGradingRule[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i] as Record<string, unknown>;
    if (!r || typeof r !== "object") {
      return { ok: false, message: `Tier ${i + 1} must be an object.`, rules: [] };
    }
    const label = String(r.grade_label || r.grade || "").trim().slice(0, 16);
    if (!label) return { ok: false, message: `Tier ${i + 1} is missing a grade_label.`, rules: [] };
    if (seen.has(label.toUpperCase())) return { ok: false, message: `Duplicate grade label '${label}' detected.`, rules: [] };
    seen.add(label.toUpperCase());
    const minP = Number(r.min_percentage);
    const maxP = Number(r.max_percentage);
    if (!Number.isFinite(minP) || !Number.isFinite(maxP)) {
      return { ok: false, message: `Invalid min_percentage or max_percentage for tier '${label}'.`, rules: [] };
    }
    if (minP < 0 || maxP > 100) {
      return { ok: false, message: `Tier '${label}' bounds [${minP}, ${maxP}] fall outside [0, 100].`, rules: [] };
    }
    if (minP >= maxP) {
      return { ok: false, message: `Tier '${label}' min (${minP}%) must be strictly less than max (${maxP}%).`, rules: [] };
    }
    normalized.push({
      grade_label: label,
      min_percentage: Math.round(minP * 100) / 100,
      max_percentage: Math.round(maxP * 100) / 100,
      grade_point: Math.round((Number(r.grade_point) || 0) * 100) / 100,
      remark: String(r.remark || label).trim().slice(0, 40) || label,
      badge_color: String(r.badge_color || "#111111").trim().slice(0, 20) || "#111111",
      display_order: 0,
    });
  }
  normalized.sort((a, b) => a.min_percentage - b.min_percentage);
  if (Math.abs(normalized[0].min_percentage - 0) > eps) {
    return { ok: false, message: `Lowest tier must start at 0% (starts at ${normalized[0].min_percentage}%).`, rules: [] };
  }
  if (Math.abs(normalized[normalized.length - 1].max_percentage - 100) > eps) {
    return {
      ok: false,
      message: `Highest tier must end at 100% (ends at ${normalized[normalized.length - 1].max_percentage}%).`,
      rules: [],
    };
  }
  for (let i = 1; i < normalized.length; i++) {
    const gap = normalized[i].min_percentage - normalized[i - 1].max_percentage;
    if (gap > eps) {
      return {
        ok: false,
        message: `Coverage gap of ${gap.toFixed(2)}% between '${normalized[i - 1].grade_label}' and '${normalized[i].grade_label}'.`,
        rules: [],
      };
    }
    if (gap < -eps) {
      return {
        ok: false,
        message: `Coverage overlap of ${Math.abs(gap).toFixed(2)}% between '${normalized[i - 1].grade_label}' and '${normalized[i].grade_label}'.`,
        rules: [],
      };
    }
  }
  const desc = [...normalized].reverse().map((item, idx) => ({ ...item, display_order: idx + 1 }));
  return { ok: true, message: "Valid", rules: desc };
}

const SYLLABUS_STOPWORDS = new Set([
  "and", "the", "of", "in", "to", "for", "with", "on", "a", "an", "by", "from", "basic", "intro", "introduction",
]);

export function computeSyllabusCoverageMatrix(params: {
  examName: string;
  examId: number;
  topics: string[];
  questions: Array<Record<string, unknown>>;
}): Record<string, unknown> {
  const cleanTopics = (params.topics || [])
    .map((t) => String(t || "").trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 20);
  const questions = params.questions || [];
  const totalQ = questions.length;
  const rows: Array<{ topic: string; count: number; pct: number; covered: boolean; sample_question_ids: number[] }> = [];
  const matchedIds = new Set<number>();

  for (const topic of cleanTopics) {
    const tLow = topic.toLowerCase();
    const tokens = (tLow.match(/[a-z0-9]{3,}/g) || []).filter((w) => !SYLLABUS_STOPWORDS.has(w));
    const hits: number[] = [];
    for (const q of questions) {
      const qid = Number(q.id ?? q.local_id ?? 0);
      const hay = [q.question, q.option1, q.option2, q.option3, q.option4, q.section_name]
        .map((v) => String(v || ""))
        .join(" ")
        .toLowerCase();
      if (!hay) continue;
      let matched = false;
      if (hay.includes(tLow)) {
        matched = true;
      } else if (tokens.length) {
        const hitToks = tokens.filter((tk) => hay.includes(tk) || (tk.length >= 5 && hay.includes(tk.slice(0, 5)))).length;
        const needed = tokens.length <= 2 ? 1 : Math.max(2, Math.floor((tokens.length + 1) / 2));
        if (hitToks >= needed) matched = true;
      }
      if (matched) {
        hits.push(qid);
        if (qid) matchedIds.add(qid);
      }
    }
    const pct = totalQ ? Math.round((hits.length / totalQ) * 1000) / 10 : 0;
    rows.push({ topic, count: hits.length, pct, covered: hits.length > 0, sample_question_ids: hits.slice(0, 6) });
  }

  const coveredTopics = rows.filter((r) => r.covered).map((r) => r.topic);
  const uncoveredTopics = rows.filter((r) => !r.covered).map((r) => r.topic);
  const coveragePct = rows.length ? Math.round((coveredTopics.length / rows.length) * 1000) / 10 : 0;
  return {
    ok: true,
    exam_id: params.examId,
    exam_name: params.examName,
    total_questions: totalQ,
    matched_questions: matchedIds.size,
    topics_audited: rows.length,
    covered_count: coveredTopics.length,
    uncovered_count: uncoveredTopics.length,
    coverage_pct: coveragePct,
    covered_topics: coveredTopics,
    uncovered_topics: uncoveredTopics,
    topics: rows,
  };
}

export const PLAN_STEP_ACTION_ALLOWLIST = new Set<string>([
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
]);

function platformAllows(meta: { platform?: "offline" | "online" }, platform: string): boolean {
  const req = String(meta.platform || "").trim().toLowerCase();
  if (!req) return true;
  const cur = String(platform || "online").trim().toLowerCase() === "offline" ? "offline" : "online";
  return req === cur;
}

export function buildAppKnowledgeBlock(
  role: AgentRole,
  platform: string = "online",
  ceGrants?: ReadonlyArray<CeTeacherGrantRef> | null,
  surface?: string | null
): string {
  const isAdmin = role === "admin";
  const isOnline = String(platform || "online").trim().toLowerCase() === "online";
  const isMobile = String(surface || "").trim().toLowerCase() === "mobile";

  let routes: string;
  let rbacRules: string;

  if (isAdmin) {
    routes = isMobile
      ? [
          "- Home tab: Live school pulse, quick shortcuts (Live Support, Approvals, Results, Analytics), Needs Review queue, and school counts",
          "- Papers tab: Inspect, start/stop, activate/deactivate, release results, and manage exams (plus Common Entrance studio from Home/Profile)",
          "- Copilot tab: Full AI operations workspace (run audits, inspect results, release scores, add teachers/students/co-admins via inline Quick-Forms, generate reports)",
          "- People tab: Students, Teachers, Admins, Pending Approvals, and Student Progression",
          "- Profile tab: School Settings, Subject Catalog, Cloud Portal & Backups, Audit & Warning Logs, Usage Insights, and Appearance",
        ].join("\n")
      : isOnline
      ? [
          "- Dashboard: /admin",
          "- Exam Control Center & Handover: /admin/exams-management",
          "- JAMB UTME CBT Oversight: /admin/jamb-cbt",
          "- Common Entrance & Teacher Delegation: /admin/common-entrance",
          "- Results: /admin/results",
          "- School Analytics: /admin/school-analytics",
          "- Feature Usage Insights: /admin/usage-insights",
          "- Live Technical Support: /admin/support",
          "- Exam Attempts: /admin/exam-attempts",
          "- Pending Student Approvals: /admin/pending-students",
          "- Students Directory: /admin/students (Add: /admin/add-student)",
          "- Teachers Directory: /admin/teachers (Add: /admin/add-teacher)",
          "- Administrators: /admin/add-admin",
          "- School Settings, Student Enrollment Policy & Subject Catalog: /admin/school-settings",
          "- Cloud & Online Portal Control: /admin/cloud",
          "- Audit Logs: /admin/audit-logs | Warning Logs: /admin/warning-logs",
        ].join("\n")
      : [
          "- Dashboard: /admin",
          "- Exam Control Center & Handover: /admin/exams-management",
          "- JAMB UTME CBT Oversight: /admin/jamb-cbt",
          "- Common Entrance & Teacher Delegation: /admin/common-entrance",
          "- Results: /admin/results",
          "- School Analytics: /admin/school-analytics",
          "- Feature Usage Insights: /admin/usage-insights",
          "- Live Technical Support: /admin/exam_technical_support",
          "- Exam Attempts: /admin/exam_attempts",
          "- Pending Student Approvals: /admin/pending_students",
          "- Students Directory: /admin/students (Add: /admin/add-student)",
          "- Teachers Directory: /admin/teachers (Add: /admin/add-teacher)",
          "- Administrators: /admin/add-admin",
          "- School Settings, Student Enrollment Policy & Subject Catalog: /admin/school-settings",
          "- Audit Logs: /admin/logs | Warning Logs: /admin/warning_logs",
        ].join("\n");

    rbacRules = [
      "ROLE PERMISSION BOUNDARY (SIGNED-IN AS SCHOOL ADMINISTRATOR):",
      "- STRICT EXAM GOVERNANCE: Subject Teachers create regular class exams (`exams`) and JAMB CBT exams (`create_jamb_cbt_exam`) and author regular exam questions. Administrators NEVER create regular class exams or JAMB CBT exams or add/edit regular exam questions.",
      "- COMMON ENTRANCE (`ce_exam`) IS ADMIN'S AUTHORING STUDIO: Administrators create, section, generate/import/edit questions, simulate cutoffs, approve/enroll candidates, and delegate Common Entrance teacher access (`grant_ce_teacher_access` / `revoke_ce_teacher_access`) globally or per-exam at tier `questions_only`, `exam_manager`, or `full_access`.",
      "- REGULAR & JAMB CBT OVERSIGHT & HANDOVER: Administrators can inspect the mirrored JAMB question bank (`get_standardized_bank_summary`, `list_standardized_topics`) and oversee regular and JAMB exams (start/stop, deactivate/reactivate, duration/settings, result release, reset attempts, delete 0-attempt exams, transfer ownership via `reassign_teacher_exams`, add/remove co-teachers and editors via `manage_exam_collaborators`, live invigilation, readiness audits, item doctor, integrity forensics).",
      "- EXECUTIVE GOVERNANCE & CATALOG: You manage the official school Subject Catalog (`manage_school_subjects`, `list_school_subjects`), control the 3-mode teacher student registration policy (`set_teacher_student_registration_mode`: disabled, pending_approval, direct_approve), and inspect automatic Feature Usage Insights (`get_usage_insights_report`: adoption score, top features, unused features, recommendations) alongside students, teachers, administrators, classes, promotions, term rollovers, grading scales, Online Portal flags, and printable executive reports.",
      "- Always propose changes through stage_action or stage_plan (never pretend a database write already happened before the user clicks Confirm).",
    ].join("\n");
  } else {
    routes = isMobile
      ? [
          "- Home tab: Active papers overview, Live Support monitor, quick shortcuts (Create Exam, Results, Analytics, Question Bank, JAMB CBT)",
          "- Papers tab: All your assigned exams, question editing, AI Smart Import, readiness checks, and start/stop controls",
          "- Copilot tab: Full AI teaching assistant (generate/edit questions, inspect results and scripts, analyze difficulty, search the web, stage forms and updates directly)",
          "- Classes tab: Your assigned classes, student profiles, mistake scripts, Student Progression (for Form Teachers), and Add Student (when school policy allows)",
          "- Profile tab: Account preferences, School Style Playbook, Saved Prompts, and Appearance",
        ].join("\n")
      : isOnline
      ? [
          "- Dashboard: /teacher",
          "- Exam Control Center: /teacher/exams-management",
          "- Create Exam: /teacher/create-exam",
          "- JAMB UTME CBT Builder: /teacher/jamb-cbt",
          "- Smart Document Importer: /teacher/import-exam",
          "- Add Student (when school policy allows): /teacher/add-student",
          "- Delegated Common Entrance (when granted): /teacher/common-entrance",
          "- Live Technical Support: /teacher/support",
          "- Class Analytics: /teacher/analytics",
          "- Student Progression: /teacher/progression",
        ].join("\n")
      : [
          "- Dashboard: /teacher",
          "- Exam Control Center: /teacher/exams-management",
          "- Create Exam: /teacher/create_exam",
          "- JAMB UTME CBT Builder: /teacher/jamb-cbt",
          "- Smart Document Importer: /teacher/import_exam",
          "- Add Student (when school policy allows): /teacher/add-student",
          "- Delegated Common Entrance (when granted): /teacher/common-entrance",
          "- Live Technical Support: /teacher/technical_support",
          "- Class Analytics: /teacher/analytics",
          "- Student Progression: /teacher/progression",
        ].join("\n");

    const hasCeGrants = Array.isArray(ceGrants) && ceGrants.length > 0;
    const ceNote = hasCeGrants
      ? "- DELEGATED COMMON ENTRANCE ACCESS: This teacher holds explicit Common Entrance permission grants listed in ACTOR_PROFILE.ce_grants. Only use the CE tools included in your toolset, and strictly stay within the granted CE exam(s) and tier."
      : "- Common Entrance management requires Administrator access or an explicit CE permission grant from an Administrator.";

    const adminLines = ADMIN_ONLY_CAPABILITY_SUMMARY.map((item) => `  * ${item}`).join("\n");
    rbacRules = [
      "ROLE PERMISSION BOUNDARY (SIGNED-IN AS TEACHER - NOT AN ADMINISTRATOR):",
      "- You CAN inspect and manage ONLY exams this teacher owns or collaborates on (`co_teacher`: full except delete; `editor`: questions, sections, difficulty tags, and non-activation settings only). Unassigned exams are inaccessible unless handed over by an Admin.",
      "- JAMB UTME CBT SUITE: Use `get_standardized_bank_summary`, `list_standardized_topics`, and `create_jamb_cbt_exam` (modes `full_mock`, `subject`, `topic`, or `custom`) to assign authentic JAMB UTME CBT exams from our mirrored bank with official Use of English 8-section blueprints and silent random-year backfill.",
      "- SUBJECT CATALOG & BALANCED DIFFICULTY: Regular exams must use a registered Subject Catalog course (`list_school_subjects`). Use `analyze_exam_difficulty_balance` and `bulk_update_question_difficulty` to tag Easy/Medium/Hard items and configure `balanced_auto` or `custom_mix` stratified delivery (difficulty tags are strictly teacher-only and never shown to students).",
      "- TEACHER STUDENT REGISTRATION: When ACTOR_PROFILE.can_register_students is true, use `teacher_register_student` to enroll a student into one of this teacher's assigned classes (routes to Pending Approvals or Active Students per school policy).",
      ceNote,
      "- YOU MUST REFUSE IMMEDIATELY AND POLITELY any request requiring School Administrator access (including Principal Executive Digest, Feature Usage Insights, managing Subject Catalog, delegating CE access, deleting students/teachers, promoting students outside this teacher's Form Class, or school-wide settings):",
      adminLines,
      "- If a teacher asks for school-wide totals (e.g. 'how many students are in the whole school'), call get_school_overview first, report ONLY the count for their assigned classes clearly labeled as their assigned-class scope, and state plainly that school-wide totals across all classes require Administrator access.",
      "- NEVER say you will fetch, prepare, or perform an Administrator-only task for a teacher. Refuse clearly on the spot and offer a permitted teacher alternative.",
    ].join("\n");
  }

  return [
    "COGNITARA APP KNOWLEDGE MAP:",
    `- Current Environment: ${
      isMobile
        ? "CogniTara Mobile App (Android/iOS connected to Cloud Portal). NEVER output web URL routes like /admin/results or /teacher/create-exam, NEVER mention a 'left sidebar' or 'left navigation', and NEVER offer to open or move to a web page. Instead, guide users with the mobile tabs below or execute actions directly inside Copilot."
        : isOnline
          ? "Online Cloud Portal (portal.cognitara.net)"
          : "Offline Studio (Local LAN Desktop Server)"
    }.`,
    "- CogniTara runs seamlessly across Offline Studio (Windows LAN exam server), Online Cloud Portal, and the CogniTara Mobile App.",
    "- Key Platform Features: Official School Subject Catalog, Balanced Question Difficulty (teacher-only Easy/Medium/Hard stratified delivery hidden from students), Exam Handover and Co-Teacher Delegation, Admin-controlled Teacher Student Registration policies, Delegated Common Entrance tiers, Automatic Feature Usage Insights, Smart Document Import (.docx, .pdf, .xlsx, .csv, .txt, photos), KaTeX math and chemistry, anti-cheat proctoring, printable papers, and psychometric Item Doctor.",
    `- ${isMobile ? "Mobile App Navigation for this user" : "Key Pages for this user"}:\n${routes}`,
    "",
    rbacRules,
  ].join("\n");
}

function stageActionDeclaration(
  role: AgentRole,
  platform: string = "online",
  ceGrants?: ReadonlyArray<CeTeacherGrantRef> | null,
  surface?: string | null
): Record<string, unknown> {
  const isMobile = String(surface || "").trim().toLowerCase() === "mobile";
  const allowedActions = Object.entries(WRITE_ACTION_SCHEMAS)
    .filter(
      ([name, meta]) =>
        name !== "insert_questions_to_exam" &&
        name !== "insert_ce_questions" &&
        name !== "execute_plan" &&
        (!isMobile || name !== "navigate") &&
        (meta.roles.includes(role) || (role === "teacher" && ceGrantsAllowTool(ceGrants, name, true))) &&
        platformAllows(meta, platform)
    )
    .map(([name]) => name);

  const actionHints = allowedActions
    .map((name) => `- ${name}: ${WRITE_ACTION_SCHEMAS[name].params_doc}`)
    .join("\n");

  return {
    name: "stage_action",
    description:
      "Queue a confirmed action card for the user to approve with 1 click (NEVER executes immediately). " +
      "Use this whenever the user asks to start/stop/toggle/bulk-toggle exams, release results, update/delete exams, tag difficulty, register students (when permitted), " +
      `invigilate live attempts, ${isMobile ? "" : "navigate to a page, "}or manage Common Entrance, Subject Catalog, exam collaborators, students, teachers, co-admins, classes, promotions, or school settings.\n` +
      `Allowed action_type values and params:\n${actionHints}`,
    parameters: {
      type: "object",
      properties: {
        action_type: {
          type: "string",
          enum: allowedActions,
          description: "Exact permitted write action name.",
        },
        title: {
          type: "string",
          description: "Short clear title for the confirmation card.",
        },
        details: {
          type: "array",
          items: { type: "string" },
          description: "2 to 5 concise bullet strings describing exactly what will change.",
        },
        cautionary: {
          type: "boolean",
          description: "Set true for irreversible or high-impact changes.",
        },
        params: {
          type: "object",
          description: "Exact JSON object of parameters required by action_type.",
        },
      },
      required: ["action_type", "title", "params"],
    },
  };
}

function stagePlanDeclaration(
  role: AgentRole,
  platform: string = "online",
  ceGrants?: ReadonlyArray<CeTeacherGrantRef> | null
): Record<string, unknown> {
  const allowedPlanSteps = Array.from(PLAN_STEP_ACTION_ALLOWLIST).filter((name) => {
    const meta = WRITE_ACTION_SCHEMAS[name];
    return Boolean(
      meta &&
        (meta.roles.includes(role) || (role === "teacher" && ceGrantsAllowTool(ceGrants, name, true))) &&
        platformAllows(meta, platform)
    );
  });
  return {
    name: "stage_plan",
    description:
      "Stage a single unified Multi-Step Plan Card for a compound 2-to-5 step workflow " +
      "(for example: New Term Rollover updating session/term + promoting classes + deactivating old exams, OR creating a Common Entrance exam + adding sections + configuring settings). " +
      "Steps execute sequentially when the user clicks 'Run All Steps', roll back automatically if any step fails, " +
      "and support 1-click Undo All. Use exam_id='$prev_exam' after create_exam, or ce_exam_id='$prev_ce_exam' after create_ce_exam.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short clear plan title." },
        summary: { type: "string", description: "Optional 1-line overview of what the plan achieves." },
        steps: {
          type: "array",
          description: "2 to 5 ordered action steps.",
          items: {
            type: "object",
            properties: {
              action_type: {
                type: "string",
                enum: allowedPlanSteps,
                description: "Permitted write action name for this step.",
              },
              title: { type: "string", description: "Short step label." },
              params: {
                type: "object",
                description: "Parameters for this step (use exam_id='$prev_exam' after create_exam, or ce_exam_id='$prev_ce_exam' after create_ce_exam).",
              },
            },
            required: ["action_type", "title", "params"],
          },
        },
      },
      required: ["title", "steps"],
    },
  };
}

function editExamQuestionsDeclaration(role: AgentRole = "teacher"): Record<string, unknown> {
  const isAdmin = role === "admin";
  return {
    name: "edit_exam_questions",
    description: isAdmin
      ? "Admin-only Common Entrance question editor: audit answer keys, fix KaTeX math formatting, add explanations, or rewrite existing questions inside a Common Entrance (ce_exam) exam ONLY (Admins never edit regular class exams; for deterministic CE bulk edits prefer stage_action with bulk_edit_ce_questions)."
      : "Delegate AI question edits, answer-key accuracy audits, KaTeX math formatting, adding explanations, distractor improvements, or rewriting existing questions in ANY accessible exam/section or staged import preview. (For instant deterministic bulk operations like removing explanations, shuffling options, or stripping numbering, prefer stage_action with bulk_edit_exam_questions.)",
    parameters: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Clear edit or audit instruction." },
        target_mode: { type: "string", enum: ["live", "staged"], description: "'staged' if editing import preview, else 'live'." },
        exam_id: { type: "integer", description: "Optional target CE exam ID (Admin) or exam ID (Teacher)." },
        section_id: { type: "integer", description: "Optional target section ID." },
        section_name: { type: "string", description: "Optional target section name." },
        exam_name: { type: "string", description: "Optional target CE exam title (Admin) or exam title (Teacher)." },
      },
      required: ["prompt"],
    },
  };
}

function generateExamQuestionsDeclaration(role: AgentRole = "teacher"): Record<string, unknown> {
  const isAdmin = role === "admin";
  return {
    name: "generate_exam_questions",
    description: isAdmin
      ? "Admin Common Entrance Question Generator: generate 1 to 25 fresh Common Entrance (ce_exam) multiple-choice questions on any entrance topic (Mathematics, Quantitative Reasoning, English, Verbal Reasoning, General Paper, Science) into a reviewable card targeting an existing or new Common Entrance (ce_exam) exam ONLY. Explanations are OFF by default."
      : "Generate 1 to 25 fresh multiple-choice questions on any topic, subject, class level, or Bloom's taxonomy blueprint (with KaTeX formulas, options A-D, and verified answers; explanations are OFF by default unless include_explanations is true) into a reviewable card so the user can add them to an existing exam or create a new exam.",
    parameters: {
      type: "object",
      properties: {
        topic: { type: "string", description: "Specific topic or curriculum unit." },
        count: { type: "integer", description: "Number of MCQs to generate (1-25, default 5)." },
        class_name: { type: "string", description: "Target admission class (e.g. 'JSS 1') or class level." },
        subject: { type: "string", description: "Subject name (e.g. 'Mathematics', 'English')." },
        difficulty: { type: "string", enum: ["easy", "medium", "hard", "mixed"], description: "Difficulty level." },
        exam_id: { type: "integer", description: "Optional target CE exam ID (Admin) or exam ID (Teacher)." },
        section_id: { type: "integer", description: "Optional target section ID." },
        exam_name: { type: "string", description: "Optional target CE exam title (Admin) or exam title (Teacher)." },
        include_explanations: {
          type: "boolean",
          description: "Default false. Set true ONLY if the user explicitly asked for explanations or their permanent memory requests them.",
        },
        bloom_split: {
          type: "object",
          description: "Optional Bloom's cognitive distribution map (e.g. {'Remember': 3, 'Understand': 3, 'Apply': 2, 'Analyze': 2}).",
        },
        with_passage: {
          type: "boolean",
          description: "Set true when generating comprehension/reading-passage or case-study questions that share a single stimulus passage.",
        },
        passage_title: { type: "string", description: "Optional title for the shared comprehension passage or case study." },
        passage_content: { type: "string", description: "Optional passage text to base all generated questions on." },
        instructions: { type: "string", description: "Optional extra instructions." },
      },
      required: ["topic"],
    },
  };
}

function generateParallelExamFormsDeclaration(role: AgentRole = "teacher"): Record<string, unknown> {
  const isAdmin = role === "admin";
  return {
    name: "generate_parallel_exam_forms",
    description: isAdmin
      ? "Admin Common Entrance Parallel Batch Generator: generate an isomorphic Batch B / Form B version of an existing Common Entrance (ce_exam) exam ONLY."
      : "Generate an isomorphic anti-cheat sibling exam form (e.g. Form B or Form C) from an existing exam: preserves topics, section structure, difficulty, and Bloom's levels while rewriting numbers, contexts, and answer distributions into a review card targeting a brand-new sibling exam (explanations OFF by default).",
    parameters: {
      type: "object",
      properties: {
        exam_id: { type: "integer", description: "Source CE exam ID (Admin) or exam ID (Teacher)." },
        exam_name: { type: "string", description: "Source CE exam title (Admin) or exam title (Teacher)." },
        form_label: { type: "string", description: "Sibling label such as 'Batch B' or 'Form B' (default 'Form B')." },
        count: {
          type: "integer",
          description: "Optional number of questions to generate (1-25; defaults to source exam question count capped at 25).",
        },
        include_explanations: {
          type: "boolean",
          description: "Default false unless user explicitly requested explanations or Permanent Memory requests them.",
        },
      },
    },
  };
}

function finishResponseDeclaration(): Record<string, unknown> {
  return {
    name: "finish_response",
    description:
      "Deliver the final polished response to the user (call this IMMEDIATELY without school read tools for greetings, casual chat, or general-knowledge questions, OR after completing any needed data lookup/stage_action). Includes clean Markdown (no emojis, no leaked metadata), a concise 3-6 word chat title, and strictly 1 or 2 genuinely contextual follow-ups ('cards' with 2 next explorations, 'yes_no' with 1 closing question + 1 short affirmative pill, or 'none' when a confirmation/form/review card is pending).",
    parameters: {
      type: "object",
      properties: {
        reply_markdown: {
          type: "string",
          description:
            "Clear, concise Markdown reply (supports $KaTeX$ and compact tables; no emojis; no long dashes; no internal tool names or metadata headers).",
        },
        thread_title: {
          type: "string",
          description:
            "Concise 3 to 6 word descriptive title summarizing the overall conversation topic (never verbatim 'hi' or filler).",
        },
        followup_mode: {
          type: "string",
          enum: ["cards", "yes_no", "none"],
          description:
            "'cards' for 2 distinct contextual explorations, 'yes_no' for 1 closing question + single Yes/action pill, or 'none' (use 'none' whenever a confirm card is staged).",
        },
        closing_question: {
          type: "string",
          description: "Used ONLY when followup_mode is 'yes_no': one crisp conversational next-step question.",
        },
        followups: {
          type: "array",
          items: {
            type: "object",
            properties: {
              label: {
                type: "string",
                description:
                  "Short button/card text (e.g. 'Yes' for yes_no mode, or a concise exploration prompt for cards mode).",
              },
              prompt: {
                type: "string",
                description: "Concrete self-contained prompt sent when clicked.",
              },
            },
            required: ["label", "prompt"],
          },
          description:
            "Strictly 1 item for 'yes_no' mode or 2 items for 'cards' mode (empty [] when followup_mode is 'none'), derived strictly from what the user just asked and permitted for their role.",
        },
      },
      required: ["reply_markdown", "followup_mode", "followups"],
    },
  };
}

export function buildGeminiToolDeclarations(
  role: AgentRole,
  platform: string = "online",
  ceGrants?: ReadonlyArray<CeTeacherGrantRef> | null,
  surface?: string | null
): Array<Record<string, unknown>> {
  const decls: Array<Record<string, unknown>> = [];
  for (const [name, meta] of Object.entries(READ_TOOL_SCHEMAS)) {
    const allowedRole =
      meta.roles.includes(role) || (role === "teacher" && ceGrantsAllowTool(ceGrants, name, false));
    if (allowedRole && platformAllows(meta, platform)) {
      decls.push({
        name,
        description: meta.description,
        parameters: meta.parameters,
      });
    }
  }
  decls.push(stageActionDeclaration(role, platform, ceGrants, surface));
  decls.push(stagePlanDeclaration(role, platform, ceGrants));
  decls.push(editExamQuestionsDeclaration(role));
  decls.push(generateExamQuestionsDeclaration(role));
  decls.push(generateParallelExamFormsDeclaration(role));
  decls.push(finishResponseDeclaration());
  return decls;
}

export function buildOpenAiTools(
  role: AgentRole,
  platform: string = "online",
  ceGrants?: ReadonlyArray<CeTeacherGrantRef> | null,
  surface?: string | null
): Array<Record<string, unknown>> {
  return buildGeminiToolDeclarations(role, platform, ceGrants, surface).map((d) => ({
    type: "function",
    function: {
      name: d.name,
      description: d.description,
      parameters: d.parameters,
    },
  }));
}

const NARRATION_PROMISE_RE =
  /\b(?:let me|i(?:'ll| will| need to| am going to| can go ahead and))\s+(?:check|fetch|look\s*up|pull|retrieve|inspect|gather|query|find\s+out|verify|get\s+that|check\s+the)\b/i;

const REFUSAL_HINT_RE =
  /\b(?:administrator|admin\s+access|admin\s+only|permission|not\s+authorized|cannot\s+access|restricted\s+to)\b/i;

export function isEmptyLookupNarration(text: string): boolean {
  const s = String(text || "").trim();
  if (!s || s.length > 360) return false;
  if (s.includes("?")) return false;
  if (REFUSAL_HINT_RE.test(s)) return false;
  if (s.includes("|") || /\b\d+(?:\.\d+)?%/.test(s)) return false;
  if (/\*\*\d+\*\*/.test(s)) return false;
  return NARRATION_PROMISE_RE.test(s);
}

const ADMIN_ONLY_FOLLOWUP_RE =
  /\b(?:pending\s+students?|pending\s+approvals?|approve\s+(?:all\s+)?(?:pending\s+)?students?|audit\s+logs?|all\s+teachers|teacher\s+workload|add\s+(?:a\s+)?teachers?|add\s+(?:a\s+)?students?|promote\s+students?|school\s+settings|online\s+portal|deactivate\s+exams?|reset\s+(?:student\s+)?attempts?|delete\s+class(?:es)?)\b/i;

const ADMIN_CE_MENTION_RE =
  /\b(?:common\s+entrance|entrance\s+exams?|ce_exams?|ce\s+exams?|ce\s+sections?|ce\s+questions?|ce\s+candidates?|admissions?|cutoff|merit\s+list)\b|(?:^|\s)\/ce(?:-questions)?\b/i;

const ADMIN_TEACHER_STYLE_FOLLOWUP_RE =
  /\b(?:report[- ]card\s+remarks?|draft\s+(?:class\s+|report\s+)?remarks?|parent\s+(?:progress|whatsapp)\s+briefs?|remedial\s+practice\s+exam|reteach\s+sheet|remediation\s+(?:plan|quiz)|parallel\s+form\s+b|my\s+classes|my\s+active\s+exams|show\s+my\s+exams|my\s+exams)\b|(?:^|\s)\/(?:remarks|remediate|brief-parent|blueprint|forms)\b/i;

const ADMIN_REGULAR_AUTHORING_RE =
  /\b(?:generate|draft|write|add|create|insert|make|duplicate|clone)\b[^.!?\n]{0,45}\b(?:questions?|mcqs?|quiz(?:zes)?|exams?|sections?)\b/i;

export function isAdminForbiddenSuggestion(label: string, prompt = ""): boolean {
  const combined = `${label || ""} ${prompt || ""}`.trim();
  if (!combined) return false;
  if (ADMIN_TEACHER_STYLE_FOLLOWUP_RE.test(combined)) return true;
  if (ADMIN_REGULAR_AUTHORING_RE.test(combined) && !ADMIN_CE_MENTION_RE.test(combined)) return true;
  return false;
}

const VENDOR_CLEAN_RE =
  /\b(?:NVIDIA(?:\s*NIM)?|Google\s+Gemini|Gemini(?:\s+\d[\d.]*)?|OpenRouter|Groq|OpenAI|Meta\s+Llama|Nemotron)\b/gi;

export const ALLOWED_FEEDBACK_REASONS = [
  "wrong_answer",
  "ignored_instructions",
  "forgot_context",
  "tool_action_issue",
  "incomplete",
  "formatting_math",
] as const;

export type FeedbackReasonCode = (typeof ALLOWED_FEEDBACK_REASONS)[number];
export type FollowupMode = "cards" | "yes_no" | "none";
export interface FollowupItem {
  label: string;
  prompt: string;
}

const GENERIC_TITLE_RE =
  /^(?:new\s+conversation|new\s+chat|general\s+conversation|hi+|hey+|hello+|yo+|sup|good\s+(?:morning|afternoon|evening)|greetings|test(?:ing)?|help|copilot)[!.,?\s]*$/i;
const LEADING_POLITE_RE =
  /^(?:hi+|hey+|hello+|please|pls|kindly|can\s+you|could\s+you|would\s+you|i\s+want\s+(?:you\s+)?to|help\s+me(?:\s+to)?)\b[,:\s-]*/i;
const CLOSING_Q_LEAD_RE =
  /^(?:would\s+you\s+like(?:\s+me)?\s+to|want(?:\s+me)?\s+to|do\s+you\s+want(?:\s+me)?\s+to|should\s+i|shall\s+i)\s+/i;
const ANAPHORIC_EXAM_RE =
  /\b(?:the\s+exam\s+(?:i|we)\s+(?:just\s+)?(?:told\s+you\s+to\s+create|created|made|set\s+up|asked\s+(?:you\s+)?to\s+create)|(?:recently|newly|just)\s+created\s+exam|that\s+(?:new\s+)?exam|this\s+(?:new\s+)?exam|the\s+new\s+exam\s+(?:i|we)\s+(?:just\s+)?(?:created|made)|(?:add|put|save|insert)\s+(?:them|these|it|the\s+questions?)\s+(?:into|to|in)\s+it\b|(?:add|put|save|insert)\s+(?:them|these|it|the\s+questions?)\s+there\b)/i;
const EXPLICIT_NEW_EXAM_RE =
  /\b(?:create|make|start|set\s+up|build|draft)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:(?:common\s+entrance|entrance|ce)\s+)?(?:exam|paper|test|quiz)\b|\b(?:create|make|start|set\s+up|build|draft)\s+(?:a\s+|an\s+)?(?:new\s+)?(?!(?:questions?|mcqs?|items?|for|to|into|in|from|on|the|this|that)\b)[a-z][a-z0-9&/'-]*(?:\s+(?!(?:for|to|into|in|from|on|with|and)\b)[a-z0-9&/'-]+){0,3}\s+(?:common\s+entrance\s+|entrance\s+|ce\s+)?(?:exam|paper|test|quiz)\b|\badd\s+(?:a\s+|an\s+)?(?:new\s+)?(?:(?:common\s+entrance|entrance|ce)\s+)?(?:exam|paper)\b|\badd\s+(?:a\s+|an\s+)?(?:new\s+)?(?!(?:questions?|mcqs?|items?|these|them|this|it|to|into|in|for|from)\b)[a-z][a-z0-9&/'-]*(?:\s+(?!(?:to|into|in|for|from|with|and)\b)[a-z0-9&/'-]+){0,2}\s+(?:common\s+entrance\s+|entrance\s+|ce\s+)?(?:exam|paper)\b|\b(?:turn|convert|transform)\s+(?:this|these|it|them|the\s+(?:file|doc|document|image|photo|pdf|sheet))\s+into\s+(?:a\s+|an\s+)?(?:new\s+)?(?:[a-z0-9&/'-]+\s+){0,4}(?:common\s+entrance\s+|entrance\s+|ce\s+)?(?:exam|paper|test|quiz)\b|\b(?:to|into)\s+(?:a\s+|an\s+)?new\s+(?:common\s+entrance\s+|entrance\s+|ce\s+)?(?:exam|paper|test|quiz)\b/i;
const NEW_EXAM_NAME_RE =
  /\b(?:create|make|start|set\s+up|build|add|draft)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:common\s+entrance\s+|entrance\s+|ce\s+)?(?:exam|paper|test|quiz)\s+(?:called|named|titled)\s+['"]?([^'",.!?\n]{2,80})/i;
const NEW_EXAM_MODIFIER_NAME_RE =
  /\b(?:create|make|start|set\s+up|build|add|draft|into)\s+(?:a\s+|an\s+)?(?:new\s+)?([a-z][a-z0-9&/'-]*(?:\s+[a-z0-9&/'-]+){0,3})\s+(?:common\s+entrance\s+|entrance\s+|ce\s+)?(exam|paper|test|quiz)\b/i;
const HISTORY_CREATED_EXAM_RE =
  /Created\s+(?:Common\s+Entrance\s+)?(?:exam\s+)?['"]([^'"]{2,90})['"](?:[^\n]{0,40}\(ID\s*#?(\d+))?/i;
const HISTORY_DUPLICATED_EXAM_RE = /Duplicated\s+(?:exam\s+)?[^\n]{0,80}?(?:as|into)\s+['"]([^'"]{2,90})['"](?:[^\n]{0,40}\(ID\s*#?(\d+))?/i;

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=\s]{16,}/gi, "[attachment-redacted]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, "Bearer [redacted]"],
  [/\b(?:sk-or-v1-|sk-|gsk_|nvapi-|AIza)[A-Za-z0-9._-]{8,}/g, "[key-redacted]"],
  [/\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{12,}/g, "[key-redacted]"],
  [/\bct_[A-Za-z0-9_-]{20,}\b/g, "[token-redacted]"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b/g, "[jwt-redacted]"],
  [/\b(password|passwd|pwd|secret|api_key|token)\s*[:=]\s*['"]?[^\s'",;]{4,}['"]?/gi, "$1=[redacted]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email-redacted]"],
  [/<(?:script|iframe|style|object|embed)\b[^>]*>[\s\S]*?<\/(?:script|iframe|style|object|embed)>/gi, ""],
  [/<\/?(?:script|iframe|style|object|embed)\b[^>]*>/gi, ""],
];

function cleanFollowupLabel(raw: string, maxLen = 84): string {
  return String(raw || "")
    .trim()
    .replace(VENDOR_CLEAN_RE, "CogniTara")
    .replace(/\u2014/g, " - ")
    .replace(/\u2013/g, "-")
    .replace(/^[\-*\u2022\u21b3\u21aa>\s]+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function promptFromClosingQuestion(closingQ: string): string {
  const base = cleanFollowupLabel(closingQ, 160).replace(/\?+$/, "").trim();
  if (!base) return "Yes, please proceed";
  const stripped = base.replace(CLOSING_Q_LEAD_RE, "").trim();
  if (stripped.length >= 4) return stripped[0].toUpperCase() + stripped.slice(1);
  return `Yes, ${base}`;
}

const PROMOTE_FOLLOWUP_RE = /\bpromot(?:e|ed|ing|ion)\b/i;
const CLOSING_Q_START_RE =
  /^(?:would\s+you\s+like|shall\s+i|should\s+i|do\s+you\s+want|want\s+me\s+to|ready\s+to\s+proceed|go\s+ahead|can\s+i\s+help|is\s+there\s+anything\s+else|let\s+me\s+know\s+if\s+you)\b/i;
const TRAILING_CLOSING_SENT_RE =
  /([.!:])\s+(?:would\s+you\s+like|shall\s+i|should\s+i|do\s+you\s+want|want\s+me\s+to|ready\s+to\s+proceed|go\s+ahead|can\s+i\s+help|is\s+there\s+anything\s+else)\b[^.!?\n]*\?\s*$/i;

export function dedupeClosingQuestion(
  replyMarkdown: string,
  closingQuestion = "",
  opts?: { hasPendingCards?: boolean; followupMode?: string }
): string {
  let s = String(replyMarkdown || "").trim();
  if (!s) return s;
  const cq = String(closingQuestion || "").trim();
  const mode = String(opts?.followupMode || "").trim().toLowerCase();
  const shouldStrip = Boolean(opts?.hasPendingCards) || Boolean(cq) || mode === "yes_no" || mode === "cards";
  if (!shouldStrip) return s;

  const cqNorm = cq.replace(/\s+/g, " ").trim().toLowerCase();
  for (let pass = 0; pass < 2; pass++) {
    const parts = s.split(/\n+/);
    if (parts.length >= 2) {
      const lastP = parts[parts.length - 1].trim();
      const rest = parts.slice(0, -1).join("\n").trim();
      const lastNorm = lastP.replace(/\s+/g, " ").trim().toLowerCase();
      const isRedundantPara =
        Boolean(lastP) &&
        ((Boolean(cqNorm) && (lastNorm === cqNorm || lastNorm.includes(cqNorm) || cqNorm.includes(lastNorm))) ||
          (lastP.endsWith("?") && CLOSING_Q_START_RE.test(lastP)));
      if (isRedundantPara && rest.replace(/\s+/g, "").length >= 12) {
        s = rest;
        continue;
      }
    }
    const m = TRAILING_CLOSING_SENT_RE.exec(s);
    if (m) {
      const candidate = s.slice(0, m.index + 1).trim();
      if (candidate.replace(/\s+/g, "").length >= 12) {
        s = candidate;
        continue;
      }
    }
    if (cqNorm && s.toLowerCase().endsWith(cqNorm)) {
      const candidate = s.slice(0, s.length - cq.length).trim();
      if (candidate.replace(/\s+/g, "").length >= 12) {
        s = candidate;
        continue;
      }
    }
    break;
  }
  return s.trim();
}

export function normalizeFollowupsV2(params: {
  role: AgentRole;
  followupMode?: string;
  closingQuestion?: string;
  rawFollowups?: unknown;
  contextHint?: string;
  pageContext?: Record<string, unknown> | null;
  toolTrace?: Array<{ tool?: string; label?: string }>;
  stagedActions?: Array<{ action_type?: string; title?: string }>;
  deniedAttempts?: Array<{ name?: string; reason?: string }>;
  hasPendingCards?: boolean;
  workingState?: Record<string, unknown> | null;
  actorProfile?: Record<string, any> | null;
  recentPrompts?: string[];
  replyMarkdown?: string;
  permanentMemories?: Array<{ content?: string; active?: boolean }>;
}): { followup_mode: FollowupMode; closing_question: string; followups: FollowupItem[] } {
  const hasNonNavStaged = (params.stagedActions || []).some(
    (a) => a && String(a.action_type || "").trim() !== "navigate"
  );
  if (params.hasPendingCards || hasNonNavStaged) {
    return { followup_mode: "none", closing_question: "", followups: [] };
  }

  const isAdmin = params.role === "admin";
  const isMobileSurface =
    String(params.pageContext?.surface || params.pageContext?.platform || "")
      .trim()
      .toLowerCase() === "mobile";
  const MOBILE_WEB_NAV_FOLLOWUP_RE =
    /(?:\/(?:admin|teacher|student)\/[a-z0-9/_-]+|\b(?:left\s+(?:sidebar|nav|navigation|menu)|navigation\s+bar)\b|\b(?:open|take\s+(?:me|you)\s+to|go\s+to|move\s+to|navigate\s+to|switch\s+to|jump\s+to|visit)\s+(?:the\s+)?[a-z0-9 &/'-]{1,42}\s+(?:page|dashboard|portal|screen|tab|view|section)\b|\bwould\s+you\s+like\s+me\s+to\s+open\s+(?:the\s+)?[a-z0-9 &/'-]{1,42}\s+(?:page|tab|section|view)\b)/i;
  const ws = (params.workingState && typeof params.workingState === "object" ? params.workingState : {}) as Record<string, any>;
  const prof = (params.actorProfile && typeof params.actorProfile === "object" ? params.actorProfile : {}) as Record<string, any>;
  const hasProfile = Object.keys(prof).length > 0;
  const teacherCannotPromote =
    !isAdmin && hasProfile && !Boolean(prof.is_form_teacher) && !String(prof.form_class || "").trim();

  const rawMode = String(params.followupMode || "").trim().toLowerCase();
  const modeIn: FollowupMode | "" =
    rawMode === "cards" || rawMode === "yes_no" || rawMode === "none" ? rawMode : "";
  let cq = cleanFollowupLabel(params.closingQuestion || "", 180);
  if (cq && !isAdmin && ADMIN_ONLY_FOLLOWUP_RE.test(cq)) cq = "";
  if (cq && isAdmin && isAdminForbiddenSuggestion(cq, cq)) cq = "";
  if (cq && teacherCannotPromote && PROMOTE_FOLLOWUP_RE.test(cq)) cq = "";
  if (cq && isMobileSurface && MOBILE_WEB_NAV_FOLLOWUP_RE.test(cq)) cq = "";

  const stopToks = new Set(["the", "and", "for", "with", "this", "that", "please", "can", "you"]);
  const recentList = (params.recentPrompts || [])
    .slice(-3)
    .map((p) => String(p || "").trim().toLowerCase())
    .filter(Boolean);
  const recentTokenSets = recentList.map(
    (rp) => new Set((rp.match(/[a-z0-9]{3,}/g) || []).filter((w) => !stopToks.has(w)))
  );
  const memForbidsExp = (params.permanentMemories || []).some(
    (m) =>
      m &&
      m.active !== false &&
      /\b(?:never|no|without|avoid|don't|do\s+not|skip|omit)\b.{0,30}\bexplanations?\b/i.test(String(m.content || ""))
  );

  const isRecentDuplicate = (lbl: string, prm: string): boolean => {
    if (!recentList.length) return false;
    const ll = lbl.toLowerCase().trim();
    const pl = prm.toLowerCase().trim();
    for (let i = 0; i < recentList.length; i++) {
      const rp = recentList[i];
      const rset = recentTokenSets[i];
      if (ll === rp || pl === rp) return true;
      if (ll.length >= 10 && (rp.includes(ll) || ll.includes(rp))) return true;
      if (rset.size >= 2) {
        const pset = new Set((pl.match(/[a-z0-9]{3,}/g) || []).filter((w) => !stopToks.has(w)));
        if (pset.size > 0) {
          let overlap = 0;
          for (const w of pset) if (rset.has(w)) overlap++;
          if (overlap / Math.max(1, Math.min(pset.size, rset.size)) >= 0.85) return true;
        }
      }
    }
    return false;
  };

  const parsed: FollowupItem[] = [];
  const seen = new Set<string>();

  const push = (labelRaw: string, promptRaw = "", skipDedup = false) => {
    const lbl = cleanFollowupLabel(labelRaw, 84);
    const prm = cleanFollowupLabel(promptRaw || labelRaw, 180);
    if (!lbl || lbl.length < 2) return;
    if (!isAdmin && (ADMIN_ONLY_FOLLOWUP_RE.test(lbl) || ADMIN_ONLY_FOLLOWUP_RE.test(prm))) return;
    if (isAdmin && isAdminForbiddenSuggestion(lbl, prm)) return;
    if (teacherCannotPromote && (PROMOTE_FOLLOWUP_RE.test(lbl) || PROMOTE_FOLLOWUP_RE.test(prm))) return;
    if (isMobileSurface && (MOBILE_WEB_NAV_FOLLOWUP_RE.test(lbl) || MOBILE_WEB_NAV_FOLLOWUP_RE.test(prm))) return;
    if (memForbidsExp && /\badd\s+(?:brief\s+)?explanations?\b/i.test(`${lbl} ${prm}`)) return;
    if (!skipDedup && isRecentDuplicate(lbl, prm)) return;
    const key = lbl.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    parsed.push({ label: lbl, prompt: prm || lbl });
  };

  if (Array.isArray(params.rawFollowups)) {
    for (const item of params.rawFollowups) {
      if (item && typeof item === "object") {
        const obj = item as Record<string, unknown>;
        push(String(obj.label || obj.text || obj.prompt || ""), String(obj.prompt || obj.label || ""));
      } else {
        push(String(item || ""));
      }
      if (parsed.length >= 2) break;
    }
  }

  if (modeIn === "none") {
    return { followup_mode: "none", closing_question: "", followups: [] };
  }

  if (modeIn === "yes_no" || (modeIn === "" && cq && parsed.length <= 1)) {
    if (cq) {
      const orM = /(?:,\s*or\s+|\s+or\s+(?:would\s+you|help\s+with|check|show|view|try)\b)/i.exec(cq);
      if (orM) {
        const trimmed = cq.slice(0, orM.index).replace(/[\s,;:-]+$/, "");
        if (trimmed.length >= 16) {
          cq = trimmed.endsWith("?") ? trimmed : `${trimmed}?`;
        } else {
          cq = "";
        }
      }
    }
    if (cq) {
      if (!cq.endsWith("?")) cq = `${cq.replace(/[.!]+$/, "")}?`;
      if (parsed.length) {
        const first = parsed[0];
        let lbl = first.label;
        if (
          lbl.length > 20 ||
          (CLOSING_Q_START_RE.test(cq) && !/^(?:yes|sure|open\b|go\s+ahead|do\s+it|confirm)\b/i.test(lbl))
        ) {
          lbl = "Yes";
        }
        let prm = first.prompt;
        if (["yes", "yes please", "sure", "ok", "okay"].includes(prm.toLowerCase())) {
          prm = promptFromClosingQuestion(cq);
        }
        return { followup_mode: "yes_no", closing_question: cq, followups: [{ label: lbl, prompt: prm }] };
      }
      return {
        followup_mode: "yes_no",
        closing_question: cq,
        followups: [{ label: "Yes", prompt: promptFromClosingQuestion(cq) }],
      };
    }
  }

  if (parsed.length >= 2) {
    return { followup_mode: "cards", closing_question: "", followups: parsed.slice(0, 2) };
  }

  // Prefer model choices. Only derive alternatives from the subject of this reply.
  if (isMobileSurface) {
    const evidence = [params.replyMarkdown, ...(params.toolTrace || []).map(t=>t.tool)].join(" ").replace(/_/g," ");
    if (!parsed.length && !params.deniedAttempts?.length) {
      if (/\b(?:at[- ]risk|struggling students|below (?:the )?pass)\b/i.test(evidence)) {
        push("Group by learning gap","Group these students by the skills they need to practise, using available results.");
        push("Plan a catch-up lesson","Draft a short catch-up lesson for the weakest area in those results.");
      } else if (/\b(?:live attempts|live sittings|active exams|daily briefing)\b/i.test(evidence)) {
        push("Check live sittings","Which current sittings are paused or need assistance?");
        push("Review warnings","Summarize unresolved exam warnings for these papers.");
      } else if (/\b(?:registrations?|approvals?|admissions?)\b/i.test(evidence) && isAdmin) {
        push("Check registration access","Which roles can register students under the current school policy?");
        push("Compare admission stages","Compare confirmed and pending Common Entrance registrations using current counts.");
      } else if (/\b(?:results|scores|pass rate|class average)\b/i.test(evidence)) {
        push("Find difficult questions","Which questions had the lowest success rates in these results?");
        push("Compare classes","Compare these results by class with sample sizes.");
      } else if (/\b(?:exam readiness|answer key|exam questions)\b/i.test(evidence)) {
        push("Check for duplicates","Check this paper for repeated questions without changing it.");
        push("Review answer keys","Which answer keys on this paper need review?");
      }
    }
    return {followup_mode: parsed.length ? "cards" : "none", closing_question: "", followups: parsed};
  }
  const toolsUsed = new Set((params.toolTrace || []).map((t) => String(t?.tool || "")));
  const actionsStaged = new Set((params.stagedActions || []).map((a) => String(a?.action_type || "")));
  const hint = String(params.contextHint || "").trim().toLowerCase();

  let activeExam =
    String(params.pageContext?.exam_name || "").trim() ||
    String(ws.active_exam_name || "").trim();
  if (!activeExam && Array.isArray(prof.accessible_exams) && prof.accessible_exams.length > 0) {
    activeExam = String(prof.accessible_exams[0]?.name || "").trim();
  }
  let activeCeExam = String(ws.active_ce_exam_name || "").trim();
  if (!activeCeExam && Array.isArray(prof.accessible_ce_exams) && prof.accessible_ce_exams.length > 0) {
    activeCeExam = String(prof.accessible_ce_exams[0]?.name || "").trim();
  }
  const firstSubj = Array.isArray(prof.subjects)
    ? String(prof.subjects.find((s: any) => String(s || "").trim()) || "").trim()
    : "";

  let fallbackItems: Array<[string, string]> = [];
  if (isAdmin) {
    if (
      toolsUsed.has("simulate_ce_admissions") ||
      toolsUsed.has("list_ce_exams") ||
      toolsUsed.has("get_ce_exam_summary") ||
      hint === "upload" ||
      hint === "generated"
    ) {
      const ceRef = activeCeExam || "Common Entrance";
      fallbackItems = [
        ["Simulate admission cutoff", `Simulate a 60% vs 70% Common Entrance admission cutoff for ${ceRef}`],
        ["Print CE merit list", `Export a printable Common Entrance merit list for ${ceRef}`],
        ["Approve qualified CE candidates", `Approve pending Common Entrance candidates who passed ${ceRef}`],
      ];
    } else if (toolsUsed.has("run_school_operations_audit") || toolsUsed.has("get_curriculum_coverage_matrix")) {
      fallbackItems = [
        ["Check teacher workload", "Show teacher workload and assigned classes across the school"],
        ["Print Principal Board Report", "Export a printable Principal executive board report"],
        ["Review pending approvals", "Show all pending student approvals"],
      ];
    } else if (toolsUsed.has("get_live_attempts") || toolsUsed.has("get_warning_logs")) {
      fallbackItems = [
        ["Run integrity forensics", activeExam ? `Run exam integrity forensics on ${activeExam}` : "Show recent integrity warnings"],
        ["Check live CE attempts", "List Common Entrance candidates currently in progress"],
      ];
    } else if (
      toolsUsed.has("get_exam_results_summary") ||
      toolsUsed.has("get_exam_item_difficulty") ||
      toolsUsed.has("get_exam_item_doctor")
    ) {
      fallbackItems = [
        ["Run integrity forensics", activeExam ? `Run exam integrity forensics on ${activeExam}` : "Compare performance across all classes"],
        ["Print class broadsheet", "Export a printable class master broadsheet for SS 1"],
        ["Release pending results", "Show exams with unreleased results ready for release"],
      ];
    } else if (toolsUsed.has("web_search") || toolsUsed.has("read_webpage")) {
      fallbackItems = [
        ["Draft 5 CE questions from this", "Generate 5 Common Entrance multiple-choice questions based on this topic"],
        ["Run school operations audit", "Run a 360-degree school operations and readiness audit"],
      ];
    } else {
      fallbackItems = [
        ["Run school operations audit", "Run a 360-degree school operations and readiness audit"],
        ["Review pending approvals", "Show all pending student registrations and Common Entrance approvals"],
        ["Common Entrance studio", "List all Common Entrance exams and candidate pass rates"],
        ["Teacher coverage matrix", "Analyze class and teacher curriculum coverage across the school"],
      ];
    }
  } else if (hint === "upload") {
    fallbackItems = activeExam
      ? [
          ["Check answers for accuracy", `Audit and check all answers for accuracy in ${activeExam}`],
          ["Add brief explanations", `Add brief explanations to all questions in ${activeExam}`],
          ["Run readiness check", `Run a pre-exam readiness check on ${activeExam}`],
        ]
      : [
          ["Check answers for accuracy", "Audit and check all answers for accuracy"],
          ["Add brief explanations", "Add brief explanations to these questions"],
        ];
  } else if (hint === "generated") {
    fallbackItems = [
      ["Make these questions harder", activeExam ? `Make the questions in ${activeExam} harder` : "Make these questions harder"],
      ["Generate 5 more questions", activeExam ? `Generate 5 more questions for ${activeExam}` : "Generate 5 more questions on this topic"],
    ];
  } else if ((params.deniedAttempts || []).length > 0 || hint === "rbac_refusal") {
    fallbackItems = [
      [activeExam ? `Check readiness of ${activeExam}` : "Show my exams and status", activeExam ? `Run a pre-exam readiness check on ${activeExam}` : "Show my exams and status"],
      ["Find at-risk students", "Which students in my classes are currently at risk?"],
    ];
  } else if (
    actionsStaged.has("bulk_toggle_exams") ||
    actionsStaged.has("toggle_exam_active") ||
    actionsStaged.has("create_exam") ||
    actionsStaged.has("duplicate_exam")
  ) {
    fallbackItems = [
      [activeExam ? `Generate 10 questions for ${activeExam}` : "Run pre-exam readiness check", activeExam ? `Generate 10 multiple-choice questions for ${activeExam}` : "Run a pre-exam readiness check"],
      [activeExam ? `Check readiness of ${activeExam}` : "Check live exam attempts", activeExam ? `Run a pre-exam readiness check on ${activeExam}` : "Check live exam attempts"],
    ];
  } else if (
    actionsStaged.has("pause_or_resume_attempt") ||
    actionsStaged.has("extend_attempt_time") ||
    actionsStaged.has("reset_attempt_warnings") ||
    actionsStaged.has("approve_resume_request") ||
    actionsStaged.has("force_submit_attempt")
  ) {
    fallbackItems = [
      ["Check remaining live attempts", "How many students are still taking exams right now?"],
      ["Show integrity warnings", "Show recent integrity warnings across live exams"],
    ];
  } else if (toolsUsed.has("get_live_attempts") || toolsUsed.has("get_warning_logs")) {
    fallbackItems = [
      ["Run integrity forensics", activeExam ? `Run integrity and collusion forensics on ${activeExam}` : "Show recent integrity warnings"],
      ["Check my active exams", "Show my active exams and student counts"],
    ];
  } else if (toolsUsed.has("get_exam_integrity_forensics")) {
    fallbackItems = [
      ["Run Item & Distractor Doctor", activeExam ? `Run the item and distractor doctor on ${activeExam}` : "Run the item and distractor doctor on this exam"],
      ["Build a parallel Form B", activeExam ? `Generate a parallel Form B anti-cheat version of ${activeExam}` : "Generate a parallel Form B version of this exam"],
    ];
  } else if (toolsUsed.has("get_class_remediation_plan")) {
    fallbackItems = [
      ["Create remedial practice exam", activeExam ? `Generate a 10-question remedial practice exam for the weakest topics in ${activeExam}` : "Generate 10 remedial practice questions for struggling topics"],
      ["Draft parent progress briefs", activeExam ? `Draft concise parent WhatsApp progress briefs for ${activeExam}` : "Draft concise parent progress briefs for at-risk students"],
    ];
  } else if (toolsUsed.has("get_exam_item_doctor")) {
    fallbackItems = [
      ["Fix weak distractors", activeExam ? `Fix weak distractors in ${activeExam}` : "Fix weak distractors in this exam"],
      ["Build class remediation plan", activeExam ? `Build a class remediation plan for ${activeExam}` : "Generate 5 remediation questions for struggling topics"],
    ];
  } else if (toolsUsed.has("get_exam_item_difficulty") || toolsUsed.has("get_exam_results_summary")) {
    fallbackItems = [
      ["Run Item & Distractor Doctor", activeExam ? `Run the item and distractor doctor on ${activeExam}` : "Find at-risk students"],
      ["Draft report-card remarks", activeExam ? `Draft report-card remarks for ${activeExam}` : "Compare class performance"],
    ];
  } else if (toolsUsed.has("get_exam_readiness_audit")) {
    fallbackItems = [
      ["Audit answer keys", activeExam ? `Audit and check all answers for accuracy in ${activeExam}` : "Audit answer keys for this exam"],
      ["Prepare printable exam paper", activeExam ? `Prepare a printable exam paper and marking scheme for ${activeExam}` : "Generate 5 practice questions on this topic"],
    ];
  } else if (toolsUsed.has("get_daily_briefing") || toolsUsed.has("get_school_overview")) {
    fallbackItems = [
      ["Find at-risk students", "Which students in my classes are currently at risk?"],
      [activeExam ? `Audit ${activeExam}` : "Create a new exam", activeExam ? `Run a pre-exam readiness check on ${activeExam}` : "Create a new exam"],
    ];
  } else if (toolsUsed.has("get_at_risk_students") || toolsUsed.has("get_student_progression")) {
    fallbackItems = [
      ["Draft parent progress briefs", "Draft concise parent WhatsApp progress briefs for these struggling students"],
      ["Generate 5 revision questions", activeExam ? `Generate 5 targeted revision questions for ${activeExam}` : "Generate 5 targeted revision questions"],
    ];
  } else if (toolsUsed.has("web_search") || toolsUsed.has("read_webpage")) {
    fallbackItems = [
      ["Generate 5 MCQs from this", activeExam ? `Generate 5 original multiple-choice questions based on this topic for ${activeExam}` : "Generate 5 original multiple-choice questions based on this topic"],
      ["Summarize teaching points", "Summarize the key classroom teaching points and common misconceptions from these sources"],
    ];
  } else {
    if (activeExam) {
      fallbackItems.push([`Generate questions for ${activeExam.slice(0, 24)}`, `Generate 10 multiple-choice questions for ${activeExam}`]);
      fallbackItems.push([`Audit ${activeExam.slice(0, 28)}`, `Run a pre-exam readiness check on ${activeExam}`]);
    }
    fallbackItems.push(["Create a new exam", "Create a new exam"]);
    if (firstSubj) {
      fallbackItems.push([`Draft 5 ${firstSubj} questions`, `Generate 5 multiple-choice questions on ${firstSubj}`]);
    }
    fallbackItems.push(["Find at-risk students", "Which students in my classes are currently at risk?"]);
  }

  for (const [lbl, prm] of fallbackItems) {
    push(lbl, prm);
    if (parsed.length >= 2) break;
  }

  if (!parsed.length) {
    return { followup_mode: "none", closing_question: "", followups: [] };
  }
  return { followup_mode: "cards", closing_question: "", followups: parsed.slice(0, 2) };
}

export function ensureFollowups(params: {
  role: AgentRole;
  pageContext?: Record<string, unknown> | null;
  toolTrace?: Array<{ tool?: string; label?: string }>;
  stagedActions?: Array<{ action_type?: string }>;
  deniedAttempts?: Array<{ name?: string; reason?: string }>;
  replyMarkdown?: string;
  modelFollowups?: Array<string | FollowupItem>;
  contextHint?: string;
}): string[] {
  return normalizeFollowupsV2({
    role: params.role,
    rawFollowups: params.modelFollowups || [],
    contextHint: params.contextHint,
    pageContext: params.pageContext,
    toolTrace: params.toolTrace,
    stagedActions: params.stagedActions,
    deniedAttempts: params.deniedAttempts,
  }).followups.map((f) => f.label);
}

export function isGenericThreadTitle(title: string): boolean {
  const s = String(title || "").trim();
  if (!s || s.length <= 2) return true;
  return GENERIC_TITLE_RE.test(s);
}

export function normalizeThreadTitle(rawTitle: string, fallbackPrompt = ""): string {
  let s = String(rawTitle || "").trim().replace(/^["'`]+|["'`]+$/g, "");
  s = s.replace(VENDOR_CLEAN_RE, "CogniTara").replace(/\u2014/g, " - ").replace(/\u2013/g, "-");
  s = s.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().replace(/[.!?;:,]+$/, "").trim();
  if (s && !isGenericThreadTitle(s)) {
    return s.slice(0, 60);
  }
  let fb = String(fallbackPrompt || "")
    .trim()
    .replace(VENDOR_CLEAN_RE, "CogniTara")
    .replace(/\u2014/g, " - ")
    .replace(/\u2013/g, "-")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!fb || isGenericThreadTitle(fb)) return "General conversation";
  const stripped = fb.replace(LEADING_POLITE_RE, "").trim();
  let cand = (stripped.length >= 4 ? stripped : fb).replace(/[.!?;:,]+$/, "").trim();
  if (!cand || isGenericThreadTitle(cand)) return "General conversation";
  cand = cand[0].toUpperCase() + cand.slice(1);
  if (cand.length > 56) {
    const cut = cand.slice(0, 53);
    const sp = cut.lastIndexOf(" ");
    cand = (sp > 20 ? cut.slice(0, sp) : cut).trim() + "...";
  }
  return cand.slice(0, 60);
}

export interface TargetExamResolution {
  mode: "existing" | "new" | "unspecified";
  exam_id: number | null;
  exam_name: string;
  section_id: number | null;
  section_name: string;
  requested_new_name: string;
  explicit_match?: boolean;
}

function pickExamResult(exam: Record<string, any>, explicitMatch = false): TargetExamResolution {
  const secs = Array.isArray(exam.sections) ? exam.sections : [];
  const firstSec = secs.length && typeof secs[0] === "object" ? secs[0] : {};
  const secId = Number(firstSec?.id);
  return {
    mode: "existing",
    exam_id: Number(exam.id),
    exam_name: String(exam.name || "").trim(),
    section_id: Number.isInteger(secId) && secId > 0 ? secId : null,
    section_name: String(firstSec?.name || "Section A").trim(),
    requested_new_name: "",
    explicit_match: explicitMatch,
  };
}

export function resolveTargetExamFromContext(params: {
  prompt: string;
  history?: Array<{ role?: string; content?: string }>;
  accessibleExams?: Array<Record<string, any>>;
  pageContext?: Record<string, unknown> | null;
  explicitExamName?: string;
  explicitExamId?: number | null;
  workingState?: Record<string, unknown> | null;
}): TargetExamResolution {
  const cleanPrompt = String(params.prompt || "").trim();
  const pLow = cleanPrompt.toLowerCase();
  const exams = (params.accessibleExams || []).filter((e) => e && typeof e === "object" && Number.isInteger(Number(e.id)));
  const byId = new Map<number, Record<string, any>>();
  for (const e of exams) byId.set(Number(e.id), e);

  const stopWords = new Set([
    "exam", "quiz", "test", "questions", "question", "these", "this", "that", "from", "into",
    "create", "created", "just", "told", "please", "section", "paper", "upload", "image",
    "photo", "file", "generate", "multiple", "choice", "mcqs", "make", "write", "about",
    "with", "without", "explanations", "explanation", "answers", "harder", "easier",
  ]);
  const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const findByName = (textLow: string, allowPartialToken = true): Record<string, any> | null => {
    const t = String(textLow || "").trim();
    if (!t) return null;
    let best: Record<string, any> | null = null;
    let bestScore = 0;
    for (const e of exams) {
      const el = String(e.name || "").trim().toLowerCase();
      if (el.length < 2) continue;
      const esc = escRe(el);
      let score = 0;
      if (t === el) {
        score = 600 + el.length;
      } else if (new RegExp(`(?:^|\\b)(?:for|to|into|in|on|exam|called|named)\\s+["']?${esc}["']?(?:$|\\b)`).test(t)) {
        score = 400 + el.length;
      } else if (el.length >= 3 && new RegExp(`(?:^|\\b)${esc}(?:$|\\b)`).test(t)) {
        score = 200 + el.length;
      } else if (el.length >= 4 && t.includes(el)) {
        score = 80 + el.length;
      }
      if (score > bestScore) {
        best = e;
        bestScore = score;
      }
    }
    if (best) return best;
    if (allowPartialToken) {
      const words = (t.match(/[a-z0-9]{4,}/g) || []).filter((w) => !stopWords.has(w));
      if (words.length) {
        for (const e of exams) {
          const el = String(e.name || "").toLowerCase();
          if (words.some((w) => new RegExp(`(?:^|\\b)${escRe(w)}(?:$|\\b)`).test(el))) return e;
        }
      }
    }
    return null;
  };

  const isAnaphoric = ANAPHORIC_EXAM_RE.test(cleanPrompt) || /\b(?:exam|paper) (?:that )?(?:we|you|i) (?:just )?created|(?:to|into|for) it\b/i.test(cleanPrompt);
  if (isAnaphoric && !/\bexam\s*#?\d+\b/i.test(cleanPrompt)) {
    const state = params.workingState;
    const created = Array.isArray(state?.recent_created_exams) ? state.recent_created_exams.at(-1) : null;
    const id = Number((/\bcreated\b/i.test(cleanPrompt) && created?.id) || state?.active_exam_id);
    if (byId.has(id)) return pickExamResult(byId.get(id)!,false);
  }
  if (!isAnaphoric && EXPLICIT_NEW_EXAM_RE.test(cleanPrompt)) {
    const nm = NEW_EXAM_NAME_RE.exec(cleanPrompt);
    let reqName = nm
      ? nm[1].replace(/\s+(?:and\s+add|with\s+these|for\s+my).*$/i, "").trim().slice(0, 90)
      : "";
    if (!reqName) {
      const mm = NEW_EXAM_MODIFIER_NAME_RE.exec(cleanPrompt);
      if (mm) {
        const mod = mm[1]
          .replace(/^(?:a|an|the|my|this|that|new|common\s+entrance|entrance|ce)\s+/i, "")
          .trim();
        const noun = mm[2] ? mm[2][0].toUpperCase() + mm[2].slice(1).toLowerCase() : "Exam";
        const modLow = mod.toLowerCase();
        if (
          mod &&
          mod.length >= 2 &&
          !["new", "this", "that", "these", "them", "it", "one", "some", "my", "the", "a", "an"].includes(modLow)
        ) {
          reqName = `${mod} ${noun}`.slice(0, 90);
        }
      }
    }
    return {
      mode: "new",
      exam_id: null,
      exam_name: "",
      section_id: null,
      section_name: "Section A",
      requested_new_name: reqName,
      explicit_match: true,
    };
  }

  const idMatch = /\bexam\s*#?(\d+)\b/i.exec(cleanPrompt);
  if (idMatch) {
    const eid = Number(idMatch[1]);
    if (byId.has(eid)) return pickExamResult(byId.get(eid)!, true);
  }

  if (!isAnaphoric) {
    const direct = findByName(pLow, true);
    if (direct) return pickExamResult(direct, true);
  }

  const expNameLow = String(params.explicitExamName || "").trim().toLowerCase();
  if (expNameLow) {
    const matchedArg = findByName(expNameLow, false);
    if (matchedArg) return pickExamResult(matchedArg, true);
  }

  const expEid = Number(params.explicitExamId);
  if (Number.isInteger(expEid) && byId.has(expEid)) {
    return pickExamResult(byId.get(expEid)!, true);
  }

  const ws = (params.workingState && typeof params.workingState === "object" ? params.workingState : {}) as Record<string, any>;
  const wsEid = Number(ws.active_exam_id);
  if (Number.isInteger(wsEid) && byId.has(wsEid)) {
    const examObj = byId.get(wsEid)!;
    const res = pickExamResult(examObj, false);
    const wsSid = Number(ws.active_section_id);
    if (Number.isInteger(wsSid) && wsSid > 0 && Array.isArray(examObj.sections)) {
      const ownedSec = examObj.sections.find((s: any) => Number(s.id) === wsSid);
      if (ownedSec) {
        res.section_id = Number(ownedSec.id);
        res.section_name = String(ownedSec.name || res.section_name || "Section A").trim();
      }
    }
    return res;
  }

  const hist = params.history || [];
  if (isAnaphoric || hist.length) {
    for (let i = hist.length - 1; i >= Math.max(0, hist.length - 12); i--) {
      const content = String(hist[i]?.content || "");
      if (!content) continue;
      for (const pat of [HISTORY_CREATED_EXAM_RE, HISTORY_DUPLICATED_EXAM_RE]) {
        const m = pat.exec(content);
        if (m) {
          const hName = m[1].trim();
          const hId = m[2] ? Number(m[2]) : NaN;
          if (Number.isInteger(hId) && byId.has(hId)) return pickExamResult(byId.get(hId)!, false);
          const matched = findByName(hName.toLowerCase(), false);
          if (matched) return pickExamResult(matched, false);
        }
      }
      if (isAnaphoric) {
        const matchedHist = findByName(content.toLowerCase(), false);
        if (matchedHist) return pickExamResult(matchedHist, false);
      }
    }

  }

  const ctx = params.pageContext || {};
  const peid = Number(ctx.exam_id);
  if (Number.isInteger(peid) && byId.has(peid)) {
    const examObj = byId.get(peid)!;
    const res = pickExamResult(examObj, false);
    const psid = Number(ctx.section_id);
    if (Number.isInteger(psid) && psid > 0 && Array.isArray(examObj.sections)) {
      const ownedSec = examObj.sections.find((s: any) => Number(s.id) === psid);
      if (ownedSec) {
        res.section_id = Number(ownedSec.id);
        res.section_name = String(ownedSec.name || res.section_name || "Section A").trim();
      }
    }
    return res;
  }

  const recentCreated = Array.isArray(ws.recent_created_exams) ? ws.recent_created_exams : [];
  for (let i = recentCreated.length - 1; i >= 0; i--) {
    const rid = Number(recentCreated[i]?.id);
    if (Number.isInteger(rid) && byId.has(rid)) return pickExamResult(byId.get(rid)!, false);
  }

  if (pLow && exams.length) {
    const classMatches = exams.filter((e) => {
      const cname = String(e.class_name || e.class || "").trim().toLowerCase();
      return cname.length >= 2 && new RegExp(`(?:^|\\b)${escRe(cname)}(?:$|\\b)`).test(pLow);
    });
    if (classMatches.length === 1) {
      return pickExamResult(classMatches[0], false);
    }
  }

  return {
    mode: "unspecified",
    exam_id: null,
    exam_name: "",
    section_id: null,
    section_name: "Section A",
    requested_new_name: "",
    explicit_match: false,
  };
}

export function sanitizeFeedbackText(raw: string, maxLen = 1200): string {
  let s = String(raw || "").trim();
  if (!s) return "";
  for (const [pat, repl] of SECRET_PATTERNS) {
    s = s.replace(pat, repl);
  }
  s = s.replace(VENDOR_CLEAN_RE, "CogniTara").replace(/\u2014/g, " - ").replace(/\u2013/g, "-");
  return s.slice(0, Math.max(1, maxLen)).trim();
}

const TEACHER_STUDENT_REGISTER_RULE_RE =
  /\b(?:add|create|register)\b[^.!?\n]{0,35}\b(?:a\s+)?(?:new\s+)?students?\b/i;

const TEACHER_ADMIN_ONLY_RULES: Array<[RegExp, string]> = [
  [
    /\b(?:approve|reject|decline|review|show|list|view)\b[^.!?\n]{0,40}\bpending\s+(?:student|registration)s?\b|\bpending\s+(?:student|registration)s?\b[^.!?\n]{0,30}\b(?:approv|reject|decline)/i,
    "reviewing, approving, or rejecting pending student registrations",
  ],
  [
    /\b(?:add|create|register|hire|delete|remove|edit|update|reset\s+(?:the\s+)?password\s+(?:for|of))\b[^.!?\n]{0,35}\b(?:a\s+)?(?:new\s+)?teachers?\b|\b(?:list|show|view)\s+(?:all\s+)?teachers\b/i,
    "creating, editing, listing, or managing teacher accounts",
  ],
  [
    /\b(?:change|update|edit|set|modify|rename)\b[^.!?\n]{0,35}\b(?:school\s+(?:name|settings?|term|session|motto)|academic\s+session|current\s+term|result\s+release\s+policy|max\s+warnings?)\b|\b(?:enable|disable|turn\s+(?:on|off)|toggle)\b[^.!?\n]{0,35}\b(?:online\s+(?:cloud\s+)?portal|teacher\s+portal|student\s+portal)\b/i,
    "updating school settings or Online Portal access",
  ],
  [
    /\b(?:add|create|delete|remove)\b[^.!?\n]{0,25}\b(?:a\s+)?(?:new\s+)?(?:school\s+)?class(?:es)?\b(?!\s+(?:exam|quiz|test|question|result))/i,
    "adding or deleting school classes",
  ],
  [
    /\b(?:delete|remove|reset\s+(?:the\s+)?password\s+(?:for|of))\b[^.!?\n]{0,35}\b(?:a\s+)?(?:new\s+)?students?\b/i,
    "deleting or resetting passwords for student accounts",
  ],
  [/\b(?:audit\s+logs?|admin(?:istrator)?\s+logs?)\b/i, "viewing school administrative audit logs"],
  [/\b(?:clear|delete|wipe|purge)\b[^.!?\n]{0,25}\bwarning\s+logs?\b/i, "clearing school warning logs"],
  [/\b(?:deactivate|reactivate|archive|restore)\b[^.!?\n]{0,35}\bexams?\b/i, "deactivating or reactivating exams"],
  [/\breset\b[^.!?\n]{0,35}\b(?:completed\s+)?(?:exam\s+)?attempts?\b/i, "resetting completed student exam attempts"],
  [
    /(?:^|\s)\/principal\b|\bprincipal(?:'s)?\s+(?:executive\s+)?(?:digest|report|briefing)\b/i,
    "viewing the school-wide Principal Executive Digest",
  ],
  [
    /(?:^|\s)\/usage-insights\b|\b(?:feature\s+)?usage\s+insights?\b/i,
    "viewing school-wide Feature Usage Insights",
  ],
];

export function detectTeacherAdminOnlyRequest(
  message: string,
  opts?: { allowTeacherStudentReg?: boolean }
): string | null {
  const clean = String(message || "").trim();
  if (!clean) return null;
  const allowStudentReg = Boolean(opts?.allowTeacherStudentReg);
  for (const [pat, capability] of TEACHER_ADMIN_ONLY_RULES) {
    if (pat.test(clean)) {
      return (
        `I cannot complete that request because **${capability}** requires **School Administrator** access. ` +
        `Please ask a School Administrator to perform this action from the Admin portal.\n\n` +
        `As a Teacher, I can help you with your assigned classes and exams (for example: activating or pausing your exams, ` +
        `running pre-exam readiness checks, finding at-risk students, generating multiple-choice questions, or checking live attempts).`
      );
    }
  }
  if (!allowStudentReg && TEACHER_STUDENT_REGISTER_RULE_RE.test(clean)) {
    return (
      `I cannot complete that request because **registering student accounts** is currently disabled for Teachers by your **School Administrator**. ` +
      `Ask an Administrator to enable Teacher Student Registration in School Settings or register the student directly.\n\n` +
      `As a Teacher, I can help you manage your exams, analyze difficulty balance, find at-risk students, or generate multiple-choice questions.`
    );
  }
  return null;
}

const ADMIN_OVERSIGHT_VERB_RE =
  /\b(?:deactivate|reactivate|start|stop|activate|toggle|release|withhold|hide|reset|delete|remove|reassign|pause|resume|extend|force[- ]?submit|audit|readiness|forensics|doctor|broadsheet|export|print|duration|timer|calculator|settings|overview|results|analytics|summary|status)\b/i;

const ADMIN_CREATE_REG_EXAM_RE =
  /\b(?:create|add|make|set\s+up|build|clone|duplicate)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:regular\s+|class\s+|subject\s+|midterm\s+|term\s+|mock\s+|ss\s*\d\s+|jss\s*\d\s+|grade\s*\d+\s+|year\s*\d+\s+)?(?:[a-z0-9'-]{1,24}\s+){0,7}(?:exam(?:ination)?|quiz|test)\b/i;

const ADMIN_AUTHOR_QUESTIONS_RE =
  /\b(?:add|insert|generate|draft|write|put|import|edit|rewrite|remove\s+explanations|shuffle\s+options)\b[^.!?\n]{0,55}\b(?:questions?|mcqs?)\b/i;

export function detectAdminRegularExamAuthoringRequest(
  message: string,
  accessibleRegularExams?: Array<Record<string, any>>,
  accessibleCeExams?: Array<Record<string, any>>
): string | null {
  const clean = String(message || "").trim();
  if (!clean) return null;
  if (HOWTO_QUESTION_RE.test(clean)) return null;
  if (ADMIN_CE_MENTION_RE.test(clean)) return null;

  const low = clean.toLowerCase();
  const ceNames = (accessibleCeExams || [])
    .map((e) => String(e?.name || "").trim().toLowerCase())
    .filter((n) => n.length >= 3);
  if (ceNames.some((cn) => low.includes(cn))) return null;

  const regNames = (accessibleRegularExams || [])
    .map((e) => String(e?.name || "").trim())
    .filter((n) => n.length >= 3);
  const matchedReg = regNames.find((rn) => low.includes(rn.toLowerCase())) || null;

  const hasQuestionAuthoring = ADMIN_AUTHOR_QUESTIONS_RE.test(clean);
  if (hasQuestionAuthoring && matchedReg) {
    return (
      `In CogniTara, **Administrators cannot add or modify questions in regular class examinations** like **${matchedReg}** - ` +
      `**Subject Teachers** author and edit regular class exams.\n\n` +
      `As a **School Administrator**, **Common Entrance** is your dedicated exam authoring studio: I can create a Common Entrance exam, ` +
      `generate or import Common Entrance questions, or help you **oversee** **${matchedReg}** (start/stop, deactivate, adjust duration/settings, ` +
      `release results, reassign its teacher, or run readiness and integrity audits).`
    );
  }

  if (!hasQuestionAuthoring && ADMIN_OVERSIGHT_VERB_RE.test(clean)) {
    return null;
  }

  if (ADMIN_CREATE_REG_EXAM_RE.test(clean) && !/\b(?:admin|teacher|student|candidate|class\s+level)\b/i.test(clean)) {
    return (
      "In CogniTara, **Administrators do not create regular class examinations** - **Subject Teachers** create and author regular subject exams for their classes.\n\n" +
      "As a **School Administrator**, you create and author **Common Entrance** examinations. Tell me if you want me to **create a Common Entrance exam** instead, " +
      "or check/assign the **Subject Teacher** for that class."
    );
  }

  return null;
}

const HOWTO_QUESTION_RE =
  /^\s*(?:how\s+(?:do|can|should|would|to)\s+i\b|how\s+(?:do|can|does|to)\b|what\s+(?:is|are)\s+the\s+(?:best\s+)?(?:way|ways|steps)\b|where\s+(?:do|can)\s+i\s+(?:find|go|upload|import|create|see|view|check|manage)\b|can\s+you\s+(?:explain|tell\s+me|show\s+me)\s+how\b|explain\s+how\s+to\b|steps\s+to\b|guide\s+me\s+(?:on|through)\b)/i;

const EXPLICIT_NAV_COMMAND_RE =
  /\b(?:open\s+(?:it|the\s+page|import|analytics|support|progression|dashboard|control|settings)|take\s+me\s+to|go\s+to|navigate\s+to|bring\s+up)\b/i;

const NAV_ROUTE_GUIDES: Record<string, [string, string]> = {
  import: [
    "Import Exam",
    "You can import exam questions into CogniTara in two ways:\n\n" +
      "1. **Upload directly in Copilot:** Click the **+** button in this chat and attach a PDF, Word (.docx), CSV, Excel, or clear photo of your questions. Copilot will extract every question so you can review and add them to any exam.\n" +
      "2. **Use the Import Exam page:** Open **Import Exam** from the sidebar, upload your Word, PDF, CSV, or JSON file (or download the sample CSV template), preview the parsed questions, and save them into a new or existing exam.",
  ],
  create: [
    "Create Exam",
    "You can create a new exam in two ways:\n\n" +
      "1. **Right here in Copilot:** Tell me the exam name, class, and timer (for example: *Create SS 2 Chemistry with 45 minutes*), or ask me to open the quick exam form.\n" +
      "2. **Use the Create Exam page:** Open **Create Exam** from the sidebar, enter the exam title, target class, duration, calculator mode, and sections, then save.",
  ],
  progression: [
    "Student Progression",
    "Form teachers can promote, retain, or graduate students in their form class:\n\n" +
      "1. **Right here in Copilot:** Ask me directly to promote a student or your form class to the next level.\n" +
      "2. **Use the Student Progression page:** Open **Student Progression** under Insights in the sidebar, choose each student's decision (Promote, Retain, or Graduate) and target session, then submit.",
  ],
  support: [
    "Live Support",
    "You can monitor and assist students during live exams from **Live Support**:\n\n" +
      "1. **Right here in Copilot:** Ask me to check live attempts, pause/resume a student, approve a resume request, add extra minutes, or reset integrity warnings.\n" +
      "2. **Use the Live Support page:** Open **Live Support** from the sidebar to see every active student's live timer, connection status, warnings, and 1-click proctoring controls.",
  ],
  analytics: [
    "Class Analytics",
    "You can inspect student and class performance in **Class Analytics**:\n\n" +
      "1. **Right here in Copilot:** Ask about any class, exam, or student, or run `/remediate` for mastery tiers and a printable reteach sheet.\n" +
      "2. **Use the Class Analytics page:** Open **Class Analytics** under Insights in the sidebar to view average scores, pass rates, and exam comparisons.",
  ],
  "exams-management": [
    "Exam Control Center",
    "Manage all your exams from the **Exam Control Center**:\n\n" +
      "1. **Right here in Copilot:** Tell me to start/stop exams, rename sections, edit settings, or release results.\n" +
      "2. **Use the Exam Control Center page:** Open **Exam Control Center** from the sidebar to toggle exams active/inactive, edit questions, manage sections, or inspect results.",
  ],
};

export function isHowToQuestion(message: string): boolean {
  const clean = String(message || "").trim();
  if (!clean) return false;
  if (EXPLICIT_NAV_COMMAND_RE.test(clean)) return false;
  return HOWTO_QUESTION_RE.test(clean);
}

export function convertUnaskedHowToNavigate<T extends { action_type?: string; title?: string; params?: Record<string, unknown> }>(
  userMessage: string,
  stagedActions: T[],
  replyMarkdown: string,
  isMobileSurface = false
): {
  stagedActions: T[];
  replyMarkdown: string;
  yesFollowup: { followup_mode: "yes_no"; closing_question: string; followups: Array<{ label: string; prompt: string }> } | null;
} {
  const actions = Array.isArray(stagedActions) ? [...stagedActions] : [];
  if (isMobileSurface) {
    const nonNavMobile = actions.filter((a) => String(a?.action_type || "") !== "navigate");
    return { stagedActions: nonNavMobile, replyMarkdown, yesFollowup: null };
  }
  if (!actions.length || !isHowToQuestion(userMessage)) {
    return { stagedActions: actions, replyMarkdown, yesFollowup: null };
  }
  const nonNav = actions.filter((a) => String(a?.action_type || "") !== "navigate");
  if (nonNav.length > 0) {
    return { stagedActions: actions, replyMarkdown, yesFollowup: null };
  }

  const nav = actions[0];
  const href = String((nav?.params || {}).href || "");
  const title = String(nav?.title || "");
  const lowH = href.toLowerCase();
  const lowT = title.toLowerCase();
  let pageLabel = title.replace(/^(?:open|go\s+to|view|visit)\s+/i, "").trim() || "that";
  let fallbackGuide = "";
  for (const [key, [lbl, guide]] of Object.entries(NAV_ROUTE_GUIDES)) {
    if (lowH.includes(key) || lowT.includes(key)) {
      pageLabel = lbl;
      fallbackGuide = guide;
      break;
    }
  }

  let reply = String(replyMarkdown || "").trim();
  const looksLikeNavStub =
    reply.length < 150 ||
    /\b(?:staged\s+a\s+navigation|ready\s+to\s+open|click\s+(?:open|below)|open\s+the\s+importer)\b/i.test(reply);
  const hasSteps = /(?:^|\n)\s*(?:\d+\.|[-*])\s+/.test(reply);
  if (fallbackGuide && (looksLikeNavStub || !hasSteps)) {
    reply = fallbackGuide;
  }

  return {
    stagedActions: [],
    replyMarkdown: reply,
    yesFollowup: {
      followup_mode: "yes_no",
      closing_question: `Would you like me to open the ${pageLabel} page for you?`,
      followups: [{ label: "Yes", prompt: `Open the ${pageLabel} page` }],
    },
  };
}

export const PROGRESSION_LADDER: Record<string, string> = {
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
};

export function nextProgressionClass(currentClass: string): string {
  const cur = String(currentClass || "").trim();
  if (!cur) return "";
  if (PROGRESSION_LADDER[cur]) return PROGRESSION_LADDER[cur];
  const low = cur.toLowerCase();
  for (const [k, v] of Object.entries(PROGRESSION_LADDER)) {
    if (k.toLowerCase() === low) return v;
  }
  const m = /^([A-Za-z ]+?)\s*(\d+)$/.exec(cur);
  if (m) return `${m[1].trim()} ${Number(m[2]) + 1}`;
  return "";
}



