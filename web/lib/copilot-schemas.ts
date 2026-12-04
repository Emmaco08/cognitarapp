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
  label: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface WriteActionSchema {
  roles: AgentRole[];
  reversible: boolean;
  cautionary: boolean;
  description: string;
  params_doc: string;
}

export const ADMIN_ONLY_CAPABILITY_SUMMARY: readonly string[] = [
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
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Create a new inactive exam with Section A. Params: {name, class_name, duration?: int, subject_tag?: str, specialisation?: str, calculator_type?: 'none'|'simple'|'advanced', max_warnings?: int}.",
    params_doc:
      "{name: str, class_name: str, duration?: int, subject_tag?: str, specialisation?: str, calculator_type?: str, max_warnings?: int}",
  },
  duplicate_exam: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description:
      "Clone an existing exam, its sections, and all questions into a new exam. Params: {source_exam_id or source_exam_name, new_name, target_class?: str}.",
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
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description: "Add a new section to an exam. Params: {exam_id or exam_name, section_name, questions_to_show?: int, randomize?: bool}.",
    params_doc: "{exam_id?: int, exam_name?: str, section_name: str, questions_to_show?: int, randomize?: bool}",
  },
  toggle_section_active: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description: "Enable or disable a section inside an exam. Params: {exam_id or exam_name, section_id or section_name, active: bool}.",
    params_doc: "{exam_id?: int, exam_name?: str, section_id?: int, section_name?: str, active: bool}",
  },
  insert_questions_to_exam: {
    roles: ["admin", "teacher"],
    reversible: true,
    cautionary: false,
    description: "Insert validated MCQ questions into an exam section (used automatically by the Review Extracted/Generated Questions card).",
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
    description: "Admin-only: deactivate an exam with optional note (leaves live attempts untouched). Params: {exam_id or exam_name, note?: str}.",
    params_doc: "{exam_id?: int, exam_name?: str, note?: str}",
  },
  reactivate_exam: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: reactivate a previously deactivated exam. Params: {exam_id or exam_name}.",
    params_doc: "{exam_id?: int, exam_name?: str}",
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
    description: "Admin-only: reject and delete a pending registration. Params: {pending_id?: int, username?: str}.",
    params_doc: "{pending_id?: int, username?: str}",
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
  create_student: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: create an approved student account. Params: {full_name, username, class_name, email?: str, specialisation?: str}.",
    params_doc: "{full_name: str, username: str, class_name: str, email?: str, specialisation?: str}",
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
    description: "Admin-only: create a teacher account. Params: {full_name, username, teaching_classes?: str[], class_teacher_of?: str}.",
    params_doc: "{full_name: str, username: str, teaching_classes?: str[], class_teacher_of?: str}",
  },
  update_teacher: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description: "Admin-only: update a teacher's full_name, teaching_classes, class_teacher_of, or reset_password: true. Params: {teacher_id or teacher_name, ...}.",
    params_doc: "{teacher_id?: int, teacher_name?: str, full_name?: str, teaching_classes?: str[], class_teacher_of?: str, reset_password?: bool}",
  },
  promote_students: {
    roles: ["admin"],
    reversible: true,
    cautionary: true,
    description: "Admin-only: bulk promote approved students from one class to the next. Params: {from_class: str, to_class: str, student_ids?: int[]}.",
    params_doc: "{from_class: str, to_class: str, student_ids?: int[]}",
  },
  update_school_settings: {
    roles: ["admin"],
    reversible: true,
    cautionary: false,
    description:
      "Admin-only: update school_name, current_term, academic_session, allow_teacher_release, allow_student_review, default_result_visibility ('immediate'|'withheld'), or max_warnings (1-20).",
    params_doc:
      "{school_name?: str, current_term?: str, academic_session?: str, allow_teacher_release?: bool, allow_student_review?: bool, default_result_visibility?: 'immediate'|'withheld', max_warnings?: int}",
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
    description: "Admin-only: clear anti-cheat warning logs for a specific exam or all exams. Params: {exam_id?, exam_name?, all?: bool}.",
    params_doc: "{exam_id?: int, exam_name?: str, all?: bool}",
  },
};

export function buildAppKnowledgeBlock(role: AgentRole, platform: string = "online"): string {
  const isAdmin = role === "admin";
  const isOnline = String(platform || "online").trim().toLowerCase() === "online";

  let routes: string;
  let rbacRules: string;

  if (isAdmin) {
    routes = isOnline
      ? [
          "- Dashboard: /admin",
          "- Exams Management: /admin/exams-management",
          "- Create Exam: /admin/add-exam",
          "- Results: /admin/results",
          "- School Analytics: /admin/school-analytics",
          "- Live Technical Support: /admin/support",
          "- Exam Attempts: /admin/exam-attempts",
          "- Pending Student Approvals: /admin/pending-students",
          "- Students Directory: /admin/students (Add: /admin/add-student)",
          "- Teachers Directory: /admin/teachers (Add: /admin/add-teacher)",
          "- School Settings: /admin/school-settings",
          "- Cloud & Online Portal Control: /admin/cloud",
          "- Audit Logs: /admin/audit-logs | Warning Logs: /admin/warning-logs",
        ].join("\n")
      : [
          "- Dashboard: /admin",
          "- Exams Management: /admin/exams-management",
          "- Create Exam: /admin/add_exam",
          "- Results: /admin/results",
          "- School Analytics: /admin/school_analytics",
          "- Live Technical Support: /admin/technical_support",
          "- Pending Student Approvals: /admin/pending_students",
          "- Students Directory: /admin/students (Add: /admin/add_student)",
          "- Teachers Directory: /admin/teachers (Add: /admin/add_teacher)",
          "- School Settings: /admin/school-settings",
          "- Audit Logs: /admin/audit_logs | Warning Logs: /admin/warning_logs",
        ].join("\n");

    rbacRules = [
      "ROLE PERMISSION BOUNDARY (SIGNED-IN AS SCHOOL ADMINISTRATOR):",
      "- You have full school-wide read access and confirmed write access across exams, students, teachers, classes, live invigilation, results, warnings, audit logs, and school settings.",
      "- Always propose changes through stage_action (never pretend a database write already happened before the user clicks Confirm).",
      "- Common Entrance tables are outside Copilot's scope; say so politely if asked.",
    ].join("\n");
  } else {
    routes = isOnline
      ? [
          "- Dashboard: /teacher",
          "- Exam Control Center: /teacher/exams-management",
          "- Create Exam: /teacher/create-exam",
          "- Smart Document Importer: /teacher/import-exam",
          "- Live Technical Support: /teacher/support",
          "- Class Analytics: /teacher/analytics",
          "- Student Progression: /teacher/progression",
        ].join("\n")
      : [
          "- Dashboard: /teacher",
          "- Exam Control Center: /teacher/exams-management",
          "- Create Exam: /teacher/create_exam",
          "- Live Technical Support: /teacher/technical_support",
          "- Class Analytics: /teacher/analytics",
          "- Student Progression: /teacher/progression",
        ].join("\n");

    const adminLines = ADMIN_ONLY_CAPABILITY_SUMMARY.map((item) => `  * ${item}`).join("\n");
    rbacRules = [
      "ROLE PERMISSION BOUNDARY (SIGNED-IN AS TEACHER - NOT AN ADMINISTRATOR):",
      "- You CAN inspect and manage ONLY this teacher's own exams (and unassigned exams in their assigned classes), including starting/stopping single or multiple exams (bulk_toggle_exams), releasing results if allowed by school policy, editing exam settings, managing sections, duplicating or deleting empty exams they own, auditing/editing/generating questions, invigilating live attempts on their exams (pause, resume, approve resume, extend time, reset warnings, force-submit), and viewing analytics, progression, and at-risk students in their assigned classes.",
      "- YOU MUST REFUSE IMMEDIATELY AND POLITELY any request requiring School Administrator access, including:",
      adminLines,
      "- If a teacher asks for school-wide totals (e.g. 'how many students are in the whole school'), call get_school_overview first, report ONLY the count for their assigned classes clearly labeled as their assigned-class scope, and state plainly that school-wide totals across all classes require Administrator access.",
      "- NEVER say you will fetch, prepare, or perform an Administrator-only task for a teacher. Refuse clearly on the spot and offer a permitted teacher alternative.",
    ].join("\n");
  }

  return [
    "COGNITARA APP KNOWLEDGE MAP:",
    `- Current Environment: ${isOnline ? "Online Cloud Portal (portal.cognitara.net)" : "Offline Studio (Local LAN Desktop Server)"}.`,
    "- CogniTara runs in two synced modes: Offline Studio (Windows LAN exam server, SQLite WAL, works offline) and Online Cloud Portal (browser exams via school code, synced with Offline Studio).",
    "- Key Platform Features: Exams have Sections and optional Passage Groups; Questions support 4 options (A-D), KaTeX math ($...$) and chemistry ($\\ce{...}$), explanations, and Smart Document Import (.docx, .pdf, .xlsx, .csv, .txt, photos). Live exams support auto-save, anti-cheat tab-switch warnings, auto-pause with student resume requests, calculator modes (none, simple, advanced), and configurable result release policies.",
    `- Key Pages for this user:\n${routes}`,
    "",
    rbacRules,
  ].join("\n");
}

function stageActionDeclaration(role: AgentRole): Record<string, unknown> {
  const allowedActions = Object.entries(WRITE_ACTION_SCHEMAS)
    .filter(([name, meta]) => name !== "insert_questions_to_exam" && meta.roles.includes(role))
    .map(([name]) => name);

  const actionHints = allowedActions
    .map((name) => `- ${name}: ${WRITE_ACTION_SCHEMAS[name].params_doc}`)
    .join("\n");

  return {
    name: "stage_action",
    description:
      "Queue a confirmed action card for the user to approve with 1 click (NEVER executes immediately). " +
      "Use this whenever the user asks to start/stop/toggle/bulk-toggle exams, release results, create/duplicate/update/delete exams, " +
      "add/toggle sections, invigilate live attempts, navigate to a page, or (admins only) manage students, teachers, classes, promotions, or school settings.\n" +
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
          description: "Short clear title for the confirmation card (e.g. 'Activate 4 inactive exams').",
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

function editExamQuestionsDeclaration(): Record<string, unknown> {
  return {
    name: "edit_exam_questions",
    description:
      "Delegate bulk edits, answer-key verification/audit, KaTeX math formatting, distractor cleanup, or rewriting existing questions in a saved exam section or staged import preview.",
    parameters: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Clear edit or audit instruction." },
        target_mode: { type: "string", enum: ["live", "staged"], description: "'staged' if editing import preview, else 'live'." },
        exam_id: { type: "integer", description: "Optional target exam ID." },
        section_id: { type: "integer", description: "Optional target section ID." },
        exam_name: { type: "string", description: "Optional target exam title." },
      },
      required: ["prompt"],
    },
  };
}

function generateExamQuestionsDeclaration(): Record<string, unknown> {
  return {
    name: "generate_exam_questions",
    description:
      "Generate 1 to 25 fresh multiple-choice questions on any topic, subject, or class level (with KaTeX formulas, options A-D, verified answer, and explanation) into a reviewable card so the user can add them to an existing exam or create a new exam.",
    parameters: {
      type: "object",
      properties: {
        topic: { type: "string", description: "Specific topic or curriculum unit." },
        count: { type: "integer", description: "Number of MCQs to generate (1-25, default 5)." },
        class_name: { type: "string", description: "Target class level (e.g. 'Grade 11', 'SS 2')." },
        subject: { type: "string", description: "Subject name (e.g. 'Chemistry', 'Mathematics')." },
        difficulty: { type: "string", enum: ["easy", "medium", "hard", "mixed"], description: "Difficulty level." },
        exam_id: { type: "integer", description: "Optional target exam ID if user named an existing exam." },
        section_id: { type: "integer", description: "Optional target section ID." },
        exam_name: { type: "string", description: "Optional target exam title." },
        instructions: { type: "string", description: "Optional extra instructions (e.g. WAEC style, include calculations)." },
      },
      required: ["topic"],
    },
  };
}

function finishResponseDeclaration(): Record<string, unknown> {
  return {
    name: "finish_response",
    description:
      "Deliver the final polished response to the user with clean Markdown, an optional short closing question, and 2 to 3 crisp, role-safe follow-up suggestions.",
    parameters: {
      type: "object",
      properties: {
        reply_markdown: {
          type: "string",
          description:
            "Clear, concise Markdown reply (supports $KaTeX$ and compact tables; no long dashes; no internal tool names).",
        },
        closing_question: {
          type: "string",
          description: "Optional short conversational next-step question.",
        },
        followups: {
          type: "array",
          items: { type: "string" },
          description: "2 to 3 short, specific, clickable next-step prompts permitted for this user's role.",
        },
      },
      required: ["reply_markdown", "followups"],
    },
  };
}

export function buildGeminiToolDeclarations(role: AgentRole): Array<Record<string, unknown>> {
  const decls: Array<Record<string, unknown>> = [];
  for (const [name, meta] of Object.entries(READ_TOOL_SCHEMAS)) {
    if (meta.roles.includes(role)) {
      decls.push({
        name,
        description: meta.description,
        parameters: meta.parameters,
      });
    }
  }
  decls.push(stageActionDeclaration(role));
  decls.push(editExamQuestionsDeclaration());
  decls.push(generateExamQuestionsDeclaration());
  decls.push(finishResponseDeclaration());
  return decls;
}

export function buildOpenAiTools(role: AgentRole): Array<Record<string, unknown>> {
  return buildGeminiToolDeclarations(role).map((d) => ({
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

const VENDOR_CLEAN_RE =
  /\b(?:NVIDIA(?:\s*NIM)?|Google\s+Gemini|Gemini\s+\d[\d.]*|OpenRouter|Groq|OpenAI|Meta\s+Llama|Nemotron)\b/gi;

function cleanFollowupLabel(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(VENDOR_CLEAN_RE, "CogniTara")
    .replace(/\u2014/g, " - ")
    .replace(/\u2013/g, "-")
    .replace(/^[\-*\u2022\u21b3>\s]+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 84);
}

export function ensureFollowups(params: {
  role: AgentRole;
  pageContext?: Record<string, unknown> | null;
  toolTrace?: Array<{ tool?: string; label?: string }>;
  stagedActions?: Array<{ action_type?: string }>;
  deniedAttempts?: Array<{ name?: string; reason?: string }>;
  replyMarkdown?: string;
  modelFollowups?: string[];
}): string[] {
  const isAdmin = params.role === "admin";
  const out: string[] = [];
  const seen = new Set<string>();

  const add = (item: string) => {
    const cleaned = cleanFollowupLabel(item);
    if (!cleaned || cleaned.length < 4) return;
    if (!isAdmin && ADMIN_ONLY_FOLLOWUP_RE.test(cleaned)) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(cleaned);
  };

  for (const raw of params.modelFollowups || []) {
    add(String(raw || ""));
    if (out.length >= 3) return out.slice(0, 3);
  }

  const toolsUsed = new Set((params.toolTrace || []).map((t) => String(t?.tool || "")));
  const actionsStaged = new Set((params.stagedActions || []).map((a) => String(a?.action_type || "")));
  const examName = String(params.pageContext?.exam_name || "").trim();

  const candidates: string[] = [];
  if ((params.deniedAttempts || []).length > 0) {
    candidates.push(
      "Give me my daily briefing",
      "Show my exams and status",
      "Find at-risk students in my classes"
    );
  }
  if (
    actionsStaged.has("bulk_toggle_exams") ||
    actionsStaged.has("toggle_exam_active") ||
    actionsStaged.has("create_exam") ||
    actionsStaged.has("duplicate_exam")
  ) {
    candidates.push("Run pre-exam readiness check", "Check live exam attempts", "Compare my class averages");
  }
  if (
    actionsStaged.has("pause_or_resume_attempt") ||
    actionsStaged.has("extend_attempt_time") ||
    actionsStaged.has("reset_attempt_warnings") ||
    actionsStaged.has("approve_resume_request") ||
    actionsStaged.has("force_submit_attempt")
  ) {
    candidates.push("Check remaining live attempts", "Show recent integrity warnings", "Give me my daily briefing");
  }
  if (toolsUsed.has("get_live_attempts") || toolsUsed.has("get_warning_logs")) {
    candidates.push("Show recent integrity warnings", "Check my active exams", "Run pre-exam readiness check");
  }
  if (toolsUsed.has("get_exam_item_difficulty") || toolsUsed.has("get_exam_results_summary")) {
    candidates.push(
      "Find at-risk students",
      "Compare class performance",
      examName ? `Audit answers in ${examName}` : "Show hardest questions across my exams"
    );
  }
  if (toolsUsed.has("get_exam_readiness_audit")) {
    candidates.push("Audit answer keys for this exam", "Generate 5 practice questions on this topic", "Check live exam attempts");
  }
  if (toolsUsed.has("get_daily_briefing") || toolsUsed.has("get_school_overview")) {
    if (isAdmin) {
      candidates.push("Review pending student approvals", "Find at-risk students", "Compare all classes");
    } else {
      candidates.push("Find at-risk students in my classes", "Check live exam attempts", "Compare my classes");
    }
  }
  if (toolsUsed.has("get_at_risk_students") || toolsUsed.has("get_student_progression")) {
    candidates.push("Compare class averages", "Show the hardest exam questions", "Generate 5 revision questions");
  }

  if (isAdmin) {
    candidates.push(
      "Give me today's school briefing",
      "Show pending student approvals",
      "Compare all classes",
      "Check live exam attempts"
    );
  } else {
    candidates.push(
      "Give me my daily briefing",
      "Show my exams and status",
      "Check live exam attempts",
      "Find at-risk students in my classes"
    );
  }

  for (const c of candidates) {
    add(c);
    if (out.length >= 3) break;
  }

  return out.slice(0, 3);
}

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
    /\bpromote\b[^.!?\n]{0,40}\b(?:student|students|class|grade|ss\s*\d|jss\s*\d|primary\s*\d|year\s*\d)\b/i,
    "promoting students across classes",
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
    /\b(?:add|create|register|delete|remove|reset\s+(?:the\s+)?password\s+(?:for|of))\b[^.!?\n]{0,35}\b(?:a\s+)?(?:new\s+)?students?\b/i,
    "creating, deleting, or resetting passwords for student accounts",
  ],
  [/\b(?:audit\s+logs?|admin(?:istrator)?\s+logs?)\b/i, "viewing school administrative audit logs"],
  [/\b(?:clear|delete|wipe|purge)\b[^.!?\n]{0,25}\bwarning\s+logs?\b/i, "clearing school warning logs"],
  [/\b(?:deactivate|reactivate|archive|restore)\b[^.!?\n]{0,35}\bexams?\b/i, "deactivating or reactivating exams"],
  [/\breset\b[^.!?\n]{0,35}\b(?:completed\s+)?(?:exam\s+)?attempts?\b/i, "resetting completed student exam attempts"],
];

export function detectTeacherAdminOnlyRequest(message: string): string | null {
  const clean = String(message || "").trim();
  if (!clean) return null;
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
  return null;
}

