/**
 * CogniTara Copilot Harness v2 - Online Cloud Portal Extended Neon Postgres Read Tools,
 * Confirmed Write Actions, Unified HMAC-SHA256 Undo Verification, and Action Pre-Validator.
 *
 * Mirrors Offline Studio (`cognitara/services/copilot_tools_v2.py`) 1-to-1 against `portal_*` tables.
 */

import crypto from "node:crypto";
import { getSql } from "./db";
import { finalizePortalAttempt } from "./portal-grading";
import { hashWerkzeugPassword } from "./werkzeug-password";
import { createProtectedHandover, generateSecureTemporaryPassword } from "./copilot-v12";
import {
  GRADING_SCALE_PRESETS,
  PLAN_STEP_ACTION_ALLOWLIST,
  WRITE_ACTION_SCHEMAS,
  CE_TEACHER_WRITE_ACTION_TIERS,
  ceGrantsAllowTool,
  computeSyllabusCoverageMatrix,
  nextProgressionClass,
  normalizeQuestionGroupType,
  validateGradingRulesContiguous,
} from "./copilot-schemas";
import { ensurePortalAuthoringSchema, ensurePortalV221Schema } from "./portal-schema";
import { getTeacherCeGrants } from "./portal-auth";
import {
  normalizeBalanceMode,
  normalizeDifficulty,
  normalizeMix,
  previewSectionDifficultyBalance,
} from "./question-balancer";
import { consumePortalUndoSnapshot, savePortalUndoSnapshot } from "./copilot-memory";
import { renderStemDiagramSvg, validatePngDataUri } from "./copilot-diagrams";
import { runPortalReadWebpage, runPortalWebSearch } from "./copilot-web";
import {
  runPortalClassRemediationPlan,
  runPortalExamIntegrityForensics,
  runPortalPrincipalExecutiveDigest,
  runPortalStudentExamScript,
} from "./copilot-forensics";
import {
  PORTAL_ADMIN_V219_READ_TOOLS,
  PORTAL_ADMIN_V219_WRITE_ACTIONS,
  buildAdminV219PostConfirmFollowups,
  buildPortalAdminV219InputCard,
  executePortalAdminV219WriteAction,
  runPortalAdminV219ReadTool,
  validatePortalAdminV219StagedAction,
} from "./copilot-admin-v219";
import type { PortalActor } from "./copilot-tools";

const UNDO_TTL_SECONDS = 1800;

export interface InputCardField {
  name: string;
  label: string;
  type: "text" | "number" | "select";
  required?: boolean;
  value?: string | number;
  placeholder?: string;
  options?: string[];
  min?: number;
  max?: number;
}

export interface InputCardPayload {
  action_type: string;
  title: string;
  subtitle?: string;
  submit_label: string;
  fields: InputCardField[];
  preset_params?: Record<string, unknown>;
  hidden_params?: Record<string, unknown>;
}

export class CopilotInputCardError extends Error {
  status = 400;
  inputCard: InputCardPayload;
  missingFields: string[];
  constructor(message: string, inputCard: InputCardPayload, missingFields: string[] = []) {
    super(message);
    this.inputCard = inputCard;
    this.missingFields = missingFields;
  }
}

function extractMemoryDurationDefault(memories?: Array<{ content?: string }> | null): number {
  for (const m of memories || []) {
    const txt = String(m?.content || "");
    const mt = /\b(\d{2,3})\s*(?:min|mins|minutes)\b/i.exec(txt);
    if (mt) {
      const n = Number(mt[1]);
      if (Number.isInteger(n) && n >= 5 && n <= 360) return n;
    }
  }
  return 45;
}

export function buildPostConfirmFollowups(
  actionType: string,
  result: Record<string, unknown> = {}
): Array<{ label: string; prompt: string }> {
  const adminFups = buildAdminV219PostConfirmFollowups(actionType, result);
  if (adminFups !== null) return adminFups;

  const res = result || {};
  const examName = String(res.created_exam_name || res.exam_name || "").trim();
  const secName = String(res.updated_section_name || res.created_section_name || res.section_name || "").trim();

  if (actionType === "create_exam" || actionType === "duplicate_exam" || actionType === "execute_plan") {
    const target = examName || "this exam";
    return [
      { label: `Generate 10 questions for ${target}`, prompt: `Generate 10 multiple-choice questions for ${target}` },
      { label: `Run readiness audit on ${target}`, prompt: `Run a pre-exam readiness audit on ${target}` },
    ];
  }
  if (actionType === "insert_questions_to_exam") {
    const target = examName || "this exam";
    const hasExp = Boolean(res.has_explanations);
    if (!hasExp) {
      return [
        { label: "Add explanations to these", prompt: `Add concise explanations to all questions in ${target}` },
        { label: `Audit ${target} readiness`, prompt: `Audit exam readiness for ${target}` },
      ];
    }
    return [
      { label: `Audit ${target} readiness`, prompt: `Audit exam readiness for ${target}` },
      { label: "Export printable exam paper", prompt: `Export printable exam paper for ${target}` },
    ];
  }
  if (actionType === "rename_exam_section" || actionType === "add_exam_section") {
    const target = examName || "this exam";
    const secLabel = secName || "this section";
    return [
      { label: `Generate questions for ${secLabel}`, prompt: `Generate 10 questions for ${secLabel} in ${target}` },
      { label: `Audit ${target} readiness`, prompt: `Audit exam readiness for ${target}` },
    ];
  }
  if (actionType === "bulk_edit_exam_questions") {
    const target = examName || "this exam";
    return [
      { label: `Audit ${target} readiness`, prompt: `Audit exam readiness for ${target}` },
      { label: "Export printable exam paper", prompt: `Export printable exam paper for ${target}` },
    ];
  }
  if (actionType === "toggle_exam_active" && result.active === false && examName) {
    return [{label:"Review results",prompt:"Summarize the results for "+examName},
      {label:"Check unfinished attempts",prompt:"Which attempts are unfinished for "+examName+"?"}];
  }
  if (actionType === "toggle_exam_active" && examName) {
    return [{ label: "Check live attempts", prompt: `Show live exam attempts for ${examName}` }];
  }
  return [];
}

async function loadPortalClassOptions(
  actor: PortalActor,
  h: PortalV2Helpers,
  override?: string[]
): Promise<string[]> {
  if (Array.isArray(override) && override.length) return override.slice(0, 30);
  try {
    if (actor.role === "teacher") {
      const assigned = await h.getTeacherAssignedClasses(actor);
      if (assigned.length) return assigned.slice(0, 30);
    }
    const sql = getSql();
    const rows = (await sql`
      SELECT classes_json FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1
    `) as Array<Record<string, any>>;
    const clsArr = Array.isArray(rows[0]?.classes_json) ? rows[0].classes_json : [];
    const names = clsArr.map((x: unknown) => String(x || "").trim()).filter(Boolean);
    if (names.length) return names.slice(0, 30);
    const exams = await h.getAccessibleExams(actor);
    const fromExams = Array.from(new Set(exams.map((e) => String(e.exam_class || "").trim()).filter(Boolean)));
    return fromExams.slice(0, 30);
  } catch {
    return [];
  }
}

export async function buildPortalInputCardForAction(
  actor: PortalActor,
  actionType: string,
  partialParams: Record<string, unknown>,
  h: PortalV2Helpers,
  opts?: {
    workingState?: Record<string, unknown> | null;
    memories?: Array<{ content?: string }> | null;
    classOptionsOverride?: string[];
  }
): Promise<InputCardPayload | null> {
  const p = partialParams || {};
  const ws = opts?.workingState || {};
  const classOptions = await loadPortalClassOptions(actor, h, opts?.classOptionsOverride);
  const defaultDur = extractMemoryDurationDefault(opts?.memories);

  const adminCard = await buildPortalAdminV219InputCard(actor, actionType, p, classOptions);
  if (adminCard) return adminCard;

  if (actionType === "create_exam") {
    const defaultClass = String(p.class_name || p.class || ws.active_class || (classOptions.length === 1 ? classOptions[0] : "")).trim();
    return {
      action_type: "create_exam",
      title: "Create New Exam",
      subtitle: "Fill in the exam details below and click Create Exam.",
      submit_label: "Create Exam",
      fields: [
        { name: "name", label: "Exam Name", type: "text", required: true, value: String(p.name || "").trim(), placeholder: "e.g. Chemistry Midterm Exam" },
        { name: "class_name", label: "Class", type: classOptions.length ? "select" : "text", required: true, value: defaultClass, options: classOptions, placeholder: "e.g. Grade 11" },
        { name: "duration", label: "Duration (minutes)", type: "number", required: false, value: Number(p.duration || defaultDur), min: 5, max: 360 },
        { name: "subject_tag", label: "Subject (optional)", type: "text", required: false, value: String(p.subject_tag || "").trim(), placeholder: "e.g. Chemistry" },
      ],
    };
  }
  if (actionType === "rename_exam_section") {
    const exName = String(p.exam_name || ws.active_exam_name || "").trim();
    return {
      action_type: "rename_exam_section",
      title: "Rename Exam Section",
      subtitle: "Choose the section to rename and enter its new title.",
      submit_label: "Rename Section",
      fields: [
        { name: "exam_name", label: "Exam Name", type: "text", required: true, value: exName, placeholder: "e.g. Cognitara" },
        { name: "section_name", label: "Current Section", type: "text", required: true, value: String(p.section_name || ws.active_section_name || "Section A").trim() },
        { name: "new_name", label: "New Section Name", type: "text", required: true, value: String(p.new_name || "").trim(), placeholder: "e.g. Math Blitz" },
      ],
      preset_params: p.exam_id ? { exam_id: p.exam_id } : undefined,
    };
  }
  if (actionType === "add_exam_section") {
    const exName = String(p.exam_name || ws.active_exam_name || "").trim();
    return {
      action_type: "add_exam_section",
      title: "Add Exam Section",
      subtitle: "Enter the name for the new section.",
      submit_label: "Add Section",
      fields: [
        { name: "exam_name", label: "Exam Name", type: "text", required: true, value: exName, placeholder: "e.g. Cognitara" },
        { name: "section_name", label: "New Section Name", type: "text", required: true, value: String(p.section_name || "").trim(), placeholder: "e.g. Section B" },
      ],
      preset_params: p.exam_id ? { exam_id: p.exam_id } : undefined,
    };
  }
  if (actionType === "duplicate_exam") {
    return {
      action_type: "duplicate_exam",
      title: "Duplicate Exam",
      subtitle: "Pick the source exam and the title for the copy.",
      submit_label: "Duplicate Exam",
      fields: [
        { name: "source_exam_name", label: "Source Exam", type: "text", required: true, value: String(p.source_exam_name || p.exam_name || ws.active_exam_name || "").trim() },
        { name: "new_name", label: "New Exam Name", type: "text", required: true, value: String(p.new_name || "").trim(), placeholder: "e.g. Chemistry Resit Exam" },
        { name: "target_class", label: "Target Class (optional)", type: classOptions.length ? "select" : "text", required: false, value: String(p.target_class || "").trim(), options: classOptions },
      ],
    };
  }
  if (actionType === "create_student") {
    return {
      action_type: "create_student",
      title: "Add Student",
      subtitle: "Enter the student's details below.",
      submit_label: "Create Student",
      fields: [
        { name: "full_name", label: "Full Name", type: "text", required: true, value: String(p.full_name || "").trim(), placeholder: "e.g. Ada Okafor" },
        { name: "username", label: "Username", type: "text", required: true, value: String(p.username || "").trim(), placeholder: "e.g. ada_okafor" },
        { name: "class_name", label: "Class", type: classOptions.length ? "select" : "text", required: true, value: String(p.class_name || p.class || "").trim(), options: classOptions },
      ],
    };
  }
  if (actionType === "create_teacher") {
    const clsPrefill = Array.isArray(p.teaching_classes)
      ? p.teaching_classes.map((x) => String(x || "").trim()).filter(Boolean).join(", ")
      : String(p.teaching_classes || p.classes || p.assigned_classes || "").trim();
    return {
      action_type: "create_teacher",
      title: "Add Teacher",
      subtitle: "Enter the teacher's name, login username, and classes.",
      submit_label: "Create Teacher",
      fields: [
        { name: "full_name", label: "Full Name", type: "text", required: true, value: String(p.full_name || "").trim(), placeholder: "e.g. Mr. Chidi Obi" },
        { name: "username", label: "Username", type: "text", required: true, value: String(p.username || "").trim(), placeholder: "e.g. chidi_obi" },
        { name: "teaching_classes", label: "Teaching Classes (optional)", type: "text", required: false, value: clsPrefill, placeholder: "e.g. Grade 10, Grade 11" },
      ],
    };
  }
  return null;
}

function canonicalJson(obj: Record<string, unknown>): string {
  const sortDeep = (val: unknown): unknown => {
    if (Array.isArray(val)) return val.map(sortDeep);
    if (val && typeof val === "object") {
      const rec = val as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(rec).sort()) {
        out[k] = sortDeep(rec[k]);
      }
      return out;
    }
    return val;
  };
  return JSON.stringify(sortDeep(obj));
}

export function signV2UndoPayload(
  secret: Buffer,
  actor: PortalActor,
  actionType: string,
  payload: Record<string, unknown>
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload || {})) {
    if (k !== "undo_sig" && k !== "undo_exp") clean[k] = v;
  }
  const exp = Math.floor(Date.now() / 1000) + UNDO_TTL_SECONDS;
  const msg = `${actor.schoolId}|${actor.role}|${actor.localId}|${actionType}|${canonicalJson(clean)}|${exp}`;
  const sig = crypto.createHmac("sha256", secret).update(msg, "utf8").digest("hex");
  return { ...clean, undo_exp: exp, undo_sig: sig };
}

export function verifyV2UndoPayload(
  secret: Buffer,
  actor: PortalActor,
  actionType: string,
  undoPayload: Record<string, unknown>,
  ForbiddenErr: new (msg: string) => Error
): void {
  if (!undoPayload || typeof undoPayload !== "object") {
    throw new ForbiddenErr("Invalid or missing undo payload.");
  }
  const rawSig = String(undoPayload.undo_sig || "").trim();
  const rawExp = undoPayload.undo_exp;
  if (!rawSig || rawExp === undefined || rawExp === null || typeof rawExp === "boolean") {
    throw new ForbiddenErr("Invalid or missing undo signature.");
  }
  const exp = Number(rawExp);
  if (!Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) {
    throw new ForbiddenErr("This undo token has expired.");
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(undoPayload)) {
    if (k !== "undo_sig" && k !== "undo_exp") clean[k] = v;
  }
  const msg = `${actor.schoolId}|${actor.role}|${actor.localId}|${actionType}|${canonicalJson(clean)}|${exp}`;
  const expected = crypto.createHmac("sha256", secret).update(msg, "utf8").digest("hex");
  const sigBuf = Buffer.from(rawSig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new ForbiddenErr("Invalid or tampered undo token.");
  }
}

export interface PortalV2Helpers {
  getAccessibleExams: (
    actor: PortalActor,
    minRole?: "editor" | "co_teacher" | "owner"
  ) => Promise<Array<Record<string, any>>>;
  getAccessibleStudents: (actor: PortalActor) => Promise<Array<Record<string, any>>>;
  getTeacherAssignedClasses: (actor: PortalActor) => Promise<string[]>;
  resolvePortalExamForActor: (
    actor: PortalActor,
    examId?: unknown,
    examName?: unknown,
    minRole?: "editor" | "co_teacher" | "owner"
  ) => Promise<Record<string, any>>;
  audit: (action: string, details?: string) => Promise<void>;
  parseBool: (val: unknown, def?: boolean) => boolean;
  requirePositiveInt: (val: unknown, label: string) => number;
  requireUuid: (val: unknown, label: string) => string;
  safeRelativeHref: (raw: unknown) => string | null;
  getUndoSecret: () => Buffer;
  ForbiddenError: new (msg: string) => Error;
  BadRequestError: new (msg: string) => Error;
}

// ---------------------------------------------------------------------------
// 7 New Read Tools (Neon Postgres)
// ---------------------------------------------------------------------------

export const V2_READ_TOOL_NAMES = new Set([
  "get_daily_briefing",
  "get_exam_readiness_audit",
  "get_at_risk_students",
  "get_unreleased_results",
  "get_exam_sections",
  "get_student_progression",
  "get_school_settings",
  "get_teacher_workload",
  "get_exam_item_doctor",
  "export_exam_paper",
  "get_student_exam_script",
  "get_exam_integrity_forensics",
  "get_class_remediation_plan",
  "get_principal_executive_digest",
  "search_question_bank",
  "analyze_syllabus_coverage",
  "get_grading_scales",
  "generate_stem_diagram",
  "web_search",
  "read_webpage",
  "analyze_exam_difficulty_balance",
  "get_standardized_bank_summary",
  "list_standardized_topics",
  ...PORTAL_ADMIN_V219_READ_TOOLS,
]);

export async function runPortalV2ReadTool(
  actor: PortalActor,
  toolName: string,
  args: Record<string, unknown>,
  h: PortalV2Helpers
): Promise<Record<string, unknown> | null> {
  if (!V2_READ_TOOL_NAMES.has(toolName)) return null;
  if (PORTAL_ADMIN_V219_READ_TOOLS.has(toolName)) {
    return runPortalAdminV219ReadTool(actor, toolName, args, h);
  }
  if (toolName === "get_exam_item_doctor" || toolName === "export_exam_paper") {
    const { runPortalExamItemDoctor, runPortalExportExamPaper } = await import("./copilot-edtech");
    return toolName === "get_exam_item_doctor"
      ? runPortalExamItemDoctor(actor, args, h)
      : runPortalExportExamPaper(actor, args, h);
  }
  const sql = getSql();

  if (toolName === "get_daily_briefing") {
    const [exams, students] = await Promise.all([h.getAccessibleExams(actor), h.getAccessibleStudents(actor)]);
    const examIds = exams.map((e) => Number(e.local_id));
    const activeExams = exams.filter((e) => Boolean(e.active) && !Boolean(e.deactivated));
    const inactiveExams = exams.filter((e) => !Boolean(e.active) && !Boolean(e.deactivated));

    let liveCnt = 0;
    let pausedCnt = 0;
    let resumeReqCnt = 0;
    let unreleasedGraded = 0;
    let atRiskCnt = 0;
    let warningsTotal = 0;

    if (examIds.length) {
      const [liveRows, riskRows, warnAgg] = await Promise.all([
        sql`
          SELECT is_paused, resume_requested FROM portal_attempts
          WHERE school_id = ${actor.schoolId}::uuid AND submitted = FALSE AND status = 'in_progress'
            AND exam_local_id = ANY(${examIds}::int[])
        `,
        sql`
          SELECT student_local_id, AVG(percentage) AS avg_pct, SUM(COALESCE(warnings_count, 0))::int AS warns
          FROM portal_attempts
          WHERE school_id = ${actor.schoolId}::uuid AND submitted = TRUE AND exam_local_id = ANY(${examIds}::int[])
          GROUP BY student_local_id
        `,
        sql`
          SELECT COUNT(*)::int AS cnt FROM portal_warning_logs
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${examIds}::int[])
        `,
      ]);
      liveCnt = (liveRows as any[]).length;
      pausedCnt = (liveRows as any[]).filter((r) => Boolean(r.is_paused)).length;
      resumeReqCnt = (liveRows as any[]).filter((r) => Boolean(r.resume_requested)).length;
      atRiskCnt = (riskRows as any[]).filter((r) => Number(r.avg_pct || 0) < 50 || Number(r.warns || 0) >= 3).length;
      warningsTotal = Number((warnAgg as any[])[0]?.cnt || 0);

      const unrelIds = exams.filter((e) => e.results_released === false).map((e) => Number(e.local_id));
      if (unrelIds.length) {
        const uRow = await sql`
          SELECT COUNT(DISTINCT exam_local_id)::int AS cnt FROM portal_attempts
          WHERE school_id = ${actor.schoolId}::uuid AND submitted = TRUE AND exam_local_id = ANY(${unrelIds}::int[])
        `;
        unreleasedGraded = Number((uRow as any[])[0]?.cnt || 0);
      }
    }

    const approvedStudents = students.filter((s) => String(s.status || "approved") === "approved").length;
    const out: Record<string, unknown> = {
      scope: actor.role === "admin" ? "school" : "teacher",
      school_wide_access: actor.role === "admin",
      total_exams: exams.length,
      active_exams_count: activeExams.length,
      inactive_exams_count: inactiveExams.length,
      active_exam_names: activeExams.slice(0, 8).map((e) => String(e.name || "")),
      students_in_scope: approvedStudents,
      live_attempts_count: liveCnt,
      paused_attempts_count: pausedCnt,
      resume_requests_count: resumeReqCnt,
      unreleased_graded_exams: unreleasedGraded,
      at_risk_students_count: atRiskCnt,
      warnings_total: warningsTotal,
    };
    if (actor.role === "admin") {
      const [tCnt, sRow] = await Promise.all([
        sql`SELECT COUNT(*)::int AS cnt FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid`,
        sql`SELECT online_portal_enabled, online_teachers_enabled, online_students_enabled FROM schools WHERE id = ${actor.schoolId}::uuid LIMIT 1`,
      ]);
      out.pending_student_approvals = students.filter((s) => String(s.status || "") === "pending").length;
      out.total_teachers = Number((tCnt as any[])[0]?.cnt || 0);
      if (sRow.length) {
        out.online_portal_enabled = Boolean((sRow[0] as any).online_portal_enabled);
      }
    } else {
      out.assigned_classes = await h.getTeacherAssignedClasses(actor);
    }
    return out;
  }

  if (toolName === "get_exam_sections") {
    const exam = await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name);
    const eid = Number(exam.local_id);
    const [secs, qCounts] = await Promise.all([
      sql`
        SELECT local_id, section_name, questions_to_show, randomize, section_order, active
        FROM portal_exam_sections
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
        ORDER BY section_order ASC, local_id ASC
      `,
      sql`
        SELECT section_local_id, COUNT(*)::int AS cnt FROM portal_questions
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
        GROUP BY section_local_id
      `,
    ]);
    const qMap = new Map<number, number>();
    for (const r of qCounts as Array<Record<string, any>>) {
      qMap.set(Number(r.section_local_id || 0), Number(r.cnt || 0));
    }
    const sections = (secs as Array<Record<string, any>>).map((s) => {
      const sid = Number(s.local_id);
      return {
        id: sid,
        name: String(s.section_name || "Section A"),
        active: s.active !== false,
        question_count: qMap.get(sid) || 0,
        questions_to_show: Number(s.questions_to_show || 0),
        randomize: s.randomize !== false,
        section_order: Number(s.section_order || 0),
      };
    });
    return { exam_id: eid, exam_name: String(exam.name || ""), sections, count: sections.length };
  }

  if (toolName === "get_exam_readiness_audit") {
    const exam = await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name);
    const eid = Number(exam.local_id);
    const examName = String(exam.name || "");
    const examCls = String(exam.exam_class || "");
    const duration = Number(exam.duration || 30);
    const isActive = Boolean(exam.active);
    const isDeact = Boolean(exam.deactivated);

    const [qRows, secRows, stuCntRows] = await Promise.all([
      sql`
        SELECT local_id, section_local_id, question, option1, option2, option3, option4, answer
        FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
      `,
      sql`
        SELECT local_id, section_name, active FROM portal_exam_sections
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
      `,
      examCls
        ? sql`
            SELECT COUNT(*)::int AS cnt FROM portal_students
            WHERE school_id = ${actor.schoolId}::uuid AND LOWER(student_class) = LOWER(${examCls}) AND COALESCE(status, 'approved') = 'approved'
          `
        : Promise.resolve([{ cnt: 0 }]),
    ]);

    const totalQ = (qRows as any[]).length;
    const blocking: string[] = [];
    const issues: string[] = [];
    if (isDeact) blocking.push("Exam is currently deactivated by an Administrator.");
    if (totalQ === 0) blocking.push("Exam has 0 questions.");

    let missingAns = 0;
    let missingOpts = 0;
    let dupCount = 0;
    const seenStems = new Map<string, number>();
    const qBySec = new Map<number, number>();
    for (const q of qRows as Array<Record<string, any>>) {
      const sid = Number(q.section_local_id || 0);
      qBySec.set(sid, (qBySec.get(sid) || 0) + 1);
      const stem = String(q.question || "").trim().replace(/\s+/g, " ").toLowerCase();
      if (stem) {
        const next = (seenStems.get(stem) || 0) + 1;
        seenStems.set(stem, next);
        if (next === 2) dupCount++;
      }
      if (!String(q.option1 || "").trim() || !String(q.option2 || "").trim()) missingOpts++;
      if (!String(q.answer || "").trim()) missingAns++;
    }
    if (missingAns) blocking.push(`${missingAns} question(s) have no answer key set.`);
    if (missingOpts) blocking.push(`${missingOpts} question(s) are missing options A or B.`);
    if (dupCount) issues.push(`${dupCount} duplicate question stem(s) detected.`);

    const emptySecs: string[] = [];
    if (!(secRows as any[]).length) {
      issues.push("Exam has no sections configured.");
    } else {
      for (const s of secRows as Array<Record<string, any>>) {
        if ((qBySec.get(Number(s.local_id)) || 0) === 0) {
          emptySecs.push(String(s.section_name || `Section #${s.local_id}`));
        }
      }
      if (emptySecs.length) issues.push(`Empty section(s) with 0 questions: ${emptySecs.join(", ")}.`);
    }

    const enrolled = Number((stuCntRows as any[])[0]?.cnt || 0);
    if (examCls && enrolled === 0) issues.push(`No approved students are currently enrolled in '${examCls}'.`);

    const secPerQ = totalQ ? Math.round(((duration * 60) / totalQ) * 10) / 10 : 0;
    if (totalQ && secPerQ < 20) issues.push(`Tight pacing: ${duration} min for ${totalQ} questions (${secPerQ}s per question).`);
    if (!isActive && !isDeact) issues.push("Exam is currently inactive (students cannot start until activated).");

    const status = blocking.length ? "blocked" : issues.length ? "needs_attention" : "ready";
    return {
      exam_id: eid,
      exam_name: examName,
      class: examCls,
      duration_min: duration,
      active: isActive,
      deactivated: isDeact,
      total_questions: totalQ,
      enrolled_students_in_class: enrolled,
      seconds_per_question: secPerQ,
      duplicate_questions_count: dupCount,
      missing_answers_count: missingAns,
      missing_options_count: missingOpts,
      empty_sections: emptySecs,
      readiness_status: status,
      blocking_issues: blocking,
      issues: [...blocking, ...issues],
    };
  }

  if (toolName === "get_at_risk_students") {
    const threshold = Math.max(10, Math.min(95, Number(args.threshold_pct || 50)));
    const clsFilter = String(args.class_name || "").trim().toLowerCase();
    let exams = await h.getAccessibleExams(actor, "co_teacher");
    if (args.exam_id || args.exam_name) {
      exams = [await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name, "co_teacher")];
    }
    const examIds = exams.map((e) => Number(e.local_id));
    if (!examIds.length) return { threshold_pct: threshold, at_risk_students: [], count: 0 };

    const [students, rows] = await Promise.all([
      h.getAccessibleStudents(actor),
      sql`
        SELECT student_local_id, COUNT(*)::int AS exams_taken, AVG(percentage) AS avg_pct,
               MIN(percentage) AS lowest_pct, SUM(COALESCE(warnings_count, 0))::int AS total_warnings
        FROM portal_attempts
        WHERE school_id = ${actor.schoolId}::uuid AND submitted = TRUE AND exam_local_id = ANY(${examIds}::int[])
        GROUP BY student_local_id
      `,
    ]);
    const stuMap = new Map<number, Record<string, any>>();
    for (const s of students) stuMap.set(Number(s.local_id), s);

    const out: Array<Record<string, any>> = [];
    for (const r of rows as Array<Record<string, any>>) {
      const sid = Number(r.student_local_id);
      const stu = stuMap.get(sid);
      if (!stu) continue;
      const sCls = String(stu.student_class || "").trim();
      if (clsFilter && sCls.toLowerCase() !== clsFilter) continue;
      const avgPct = Math.round(Number(r.avg_pct || 0) * 10) / 10;
      const warns = Number(r.total_warnings || 0);
      if (avgPct < threshold || warns >= 3) {
        const reasons: string[] = [];
        if (avgPct < threshold) reasons.push(`Average ${avgPct}% (< ${Math.round(threshold)}%)`);
        if (warns >= 3) reasons.push(`${warns} integrity warning(s)`);
        out.push({
          student_id: sid,
          full_name: String(stu.full_name || stu.username || `Student #${sid}`),
          username: String(stu.username || ""),
          class: sCls,
          exams_taken: Number(r.exams_taken || 0),
          average_pct: avgPct,
          lowest_pct: Math.round(Number(r.lowest_pct || 0) * 10) / 10,
          total_warnings: warns,
          reasons,
        });
      }
    }
    out.sort((a, b) => a.average_pct - b.average_pct || b.total_warnings - a.total_warnings || a.full_name.localeCompare(b.full_name));
    return { threshold_pct: threshold, at_risk_students: out.slice(0, 25), count: out.length };
  }

  if (toolName === "get_student_progression") {
    const [exams, students] = await Promise.all([h.getAccessibleExams(actor, "co_teacher"), h.getAccessibleStudents(actor)]);
    const examIds = exams.map((e) => Number(e.local_id));
    if (!examIds.length) return { timeline: [], trend: "insufficient_data", students: [] };

    if (args.student_id || args.student_name) {
      let target: Record<string, any> | undefined;
      if (args.student_id) {
        const sidQ = h.requirePositiveInt(args.student_id, "student_id");
        target = students.find((s) => Number(s.local_id) === sidQ);
        if (!target && actor.role === "teacher") {
          const ex = await sql`SELECT 1 FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sidQ} LIMIT 1`;
          if (ex.length) throw new h.ForbiddenError("You do not have permission to view this student.");
        }
      } else {
        const q = String(args.student_name || "").trim().toLowerCase();
        target = students.find((s) => `${s.full_name || ""} ${s.username || ""}`.toLowerCase().includes(q));
      }
      if (!target) throw new h.BadRequestError("Student not found in your accessible scope.");
      const sid = Number(target.local_id);
      const rows = (await sql`
        SELECT a.exam_local_id, a.percentage, a.score, a.total,
               COALESCE(a.completed_at, a.started_at) AS taken_at, e.name AS exam_name
        FROM portal_attempts a
        LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
        WHERE a.school_id = ${actor.schoolId}::uuid AND a.student_local_id = ${sid}
          AND a.exam_local_id = ANY(${examIds}::int[]) AND a.submitted = TRUE
        ORDER BY COALESCE(a.completed_at, a.started_at) ASC
      `) as Array<Record<string, any>>;
      const timeline = rows.map((r) => ({
        exam_id: Number(r.exam_local_id),
        exam_name: String(r.exam_name || `Exam #${r.exam_local_id}`),
        percentage: Math.round(Number(r.percentage || 0) * 10) / 10,
        score: Number(r.score || 0),
        total: Number(r.total || 0),
        taken_at: String(r.taken_at || ""),
      }));
      const delta = timeline.length >= 2 ? Math.round((timeline[timeline.length - 1].percentage - timeline[0].percentage) * 10) / 10 : 0;
      const trend = timeline.length < 2 ? "insufficient_data" : delta >= 5 ? "improving" : delta <= -5 ? "declining" : "steady";
      const studentCls = String(target.student_class || "").trim();
      let actorFormCls = "";
      if (actor.role === "teacher") {
        const tRows = (await sql`
          SELECT class_teacher_of FROM portal_teachers
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${actor.localId} LIMIT 1
        `) as Array<{ class_teacher_of?: string | null }>;
        actorFormCls = String(tRows[0]?.class_teacher_of || "").trim();
      }
      const canPromote =
        actor.role === "admin" ||
        (Boolean(actorFormCls) && actorFormCls.toLowerCase() === studentCls.toLowerCase());
      return {
        student_id: sid,
        full_name: String(target.full_name || target.username || ""),
        class: studentCls,
        delta_pct: delta,
        trend,
        timeline: timeline.slice(-20),
        actor_is_form_teacher: Boolean(actorFormCls),
        actor_form_class: actorFormCls,
        can_promote_this_student: canPromote,
      };
    }

    const clsFilter = String(args.class_name || "").trim().toLowerCase();
    const stuMap = new Map<number, Record<string, any>>();
    for (const s of students) {
      if (clsFilter && String(s.student_class || "").trim().toLowerCase() !== clsFilter) continue;
      stuMap.set(Number(s.local_id), s);
    }
    const rows = (await sql`
      SELECT student_local_id, percentage FROM portal_attempts
      WHERE school_id = ${actor.schoolId}::uuid AND submitted = TRUE AND exam_local_id = ANY(${examIds}::int[])
      ORDER BY student_local_id ASC, COALESCE(completed_at, started_at) ASC
    `) as Array<Record<string, any>>;
    const byStu = new Map<number, number[]>();
    for (const r of rows) {
      const sid = Number(r.student_local_id);
      if (!stuMap.has(sid)) continue;
      const arr = byStu.get(sid) || [];
      arr.push(Math.round(Number(r.percentage || 0) * 10) / 10);
      byStu.set(sid, arr);
    }
    const summary: Array<Record<string, any>> = [];
    for (const [sid, pcts] of byStu.entries()) {
      if (pcts.length < 2) continue;
      const delta = Math.round((pcts[pcts.length - 1] - pcts[0]) * 10) / 10;
      const stu = stuMap.get(sid)!;
      summary.push({
        student_id: sid,
        full_name: String(stu.full_name || stu.username || ""),
        class: String(stu.student_class || ""),
        attempts: pcts.length,
        first_pct: pcts[0],
        latest_pct: pcts[pcts.length - 1],
        delta_pct: delta,
        trend: delta >= 5 ? "improving" : delta <= -5 ? "declining" : "steady",
      });
    }
    summary.sort((a, b) => a.delta_pct - b.delta_pct);
    return { students: summary.slice(0, 25), count: summary.length };
  }

  if (toolName === "get_school_settings") {
    const [psetRows, schoolRows] = await Promise.all([
      sql`SELECT * FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`,
      sql`SELECT school_name, online_portal_enabled, online_teachers_enabled, online_students_enabled, online_portal_notice FROM schools WHERE id = ${actor.schoolId}::uuid LIMIT 1`,
    ]);
    const pset = (psetRows[0] || {}) as Record<string, any>;
    const sch = (schoolRows[0] || {}) as Record<string, any>;
    const base: Record<string, unknown> = {
      school_name: String(pset.school_name || sch.school_name || "CogniTara School"),
      current_term: String(pset.current_term || ""),
      academic_session: String(pset.academic_session || ""),
      allow_teacher_release: pset.allow_teacher_release !== false,
      allow_student_review: pset.allow_student_review !== false,
    };
    if (actor.role === "admin") {
      base.classes = Array.isArray(pset.classes_json) ? pset.classes_json.map(String) : [];
      base.default_result_visibility = String(pset.default_result_visibility || "immediate");
      base.max_warnings = Number(pset.max_warnings || 5);
      base.anti_cheating_profile = String(pset.anti_cheating_profile || "standard");
      base.online_portal_enabled = Boolean(sch.online_portal_enabled);
      base.online_teachers_enabled = Boolean(sch.online_teachers_enabled);
      base.online_students_enabled = Boolean(sch.online_students_enabled);
      base.online_portal_notice = String(sch.online_portal_notice || "");
    }
    return base;
  }

  if (toolName === "get_teacher_workload") {
    const [tRows, exRows, qRows, aRows] = await Promise.all([
      sql`
        SELECT local_id, username, full_name, primary_class, classes_json, class_teacher_of
        FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid ORDER BY local_id ASC LIMIT 40
      `,
      sql`
        SELECT local_id, teacher_local_id, active, deactivated FROM portal_exams
        WHERE school_id = ${actor.schoolId}::uuid AND teacher_local_id IS NOT NULL
      `,
      sql`
        SELECT e.teacher_local_id, COUNT(*)::int AS cnt
        FROM portal_questions q
        JOIN portal_exams e ON e.school_id = q.school_id AND e.local_id = q.exam_local_id
        WHERE q.school_id = ${actor.schoolId}::uuid AND e.teacher_local_id IS NOT NULL
        GROUP BY e.teacher_local_id
      `,
      sql`
        SELECT e.teacher_local_id, COUNT(*)::int AS cnt
        FROM portal_attempts a
        JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
        WHERE a.school_id = ${actor.schoolId}::uuid AND a.submitted = TRUE AND e.teacher_local_id IS NOT NULL
        GROUP BY e.teacher_local_id
      `,
    ]);
    const qMap = new Map<number, number>();
    const aMap = new Map<number, number>();
    for (const r of qRows as Array<Record<string, any>>) qMap.set(Number(r.teacher_local_id), Number(r.cnt || 0));
    for (const r of aRows as Array<Record<string, any>>) aMap.set(Number(r.teacher_local_id), Number(r.cnt || 0));
    const exByT = new Map<number, { total: number; active: number }>();
    for (const e of exRows as Array<Record<string, any>>) {
      const tid = Number(e.teacher_local_id);
      const cur = exByT.get(tid) || { total: 0, active: 0 };
      cur.total++;
      if (Boolean(e.active) && !Boolean(e.deactivated)) cur.active++;
      exByT.set(tid, cur);
    }
    const teachers = (tRows as Array<Record<string, any>>).map((t) => {
      const tid = Number(t.local_id);
      const ec = exByT.get(tid) || { total: 0, active: 0 };
      return {
        id: tid,
        full_name: String(t.full_name || t.username || ""),
        username: String(t.username || ""),
        teaching_classes: Array.isArray(t.classes_json) ? t.classes_json : [t.primary_class].filter(Boolean),
        class_teacher_of: String(t.class_teacher_of || ""),
        exams_created: ec.total,
        active_exams: ec.active,
        questions_authored: qMap.get(tid) || 0,
        graded_attempts: aMap.get(tid) || 0,
      };
    });
    teachers.sort((a, b) => b.exams_created - a.exams_created || b.questions_authored - a.questions_authored);
    return { teachers, count: teachers.length };
  }

  if (toolName === "get_student_exam_script") {
    const ex = await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name, "co_teacher");
    const students = await h.getAccessibleStudents(actor);
    let targetStu: Record<string, any> | undefined;
    if (args.student_id) {
      const sid = Number(args.student_id);
      targetStu = students.find((s) => Number(s.local_id) === sid);
    } else if (args.student_name) {
      const q = String(args.student_name).trim().toLowerCase();
      targetStu =
        students.find(
          (s) =>
            String(s.full_name || "").trim().toLowerCase() === q ||
            String(s.username || "").trim().toLowerCase() === q
        ) || undefined;
      if (!targetStu) {
        const hits = students.filter((s) => `${s.full_name || ""} ${s.username || ""}`.toLowerCase().includes(q));
        if (hits.length === 1) targetStu = hits[0];
        else if (hits.length > 1) {
          throw new h.BadRequestError(
            `Multiple students match '${String(args.student_name)}': ${hits.slice(0, 5).map((s) => s.full_name || s.username).join(", ")}. Specify the full name.`
          );
        }
      }
    }
    if (!targetStu) throw new h.BadRequestError("Student not found in your accessible classes.");
    return runPortalStudentExamScript(actor, targetStu, ex);
  }

  if (toolName === "get_exam_integrity_forensics") {
    const ex = await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name, "co_teacher");
    return runPortalExamIntegrityForensics(actor, ex);
  }

  if (toolName === "get_class_remediation_plan") {
    const ex = await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name, "co_teacher");
    return runPortalClassRemediationPlan(actor, ex);
  }

  if (toolName === "get_principal_executive_digest") {
    if (actor.role !== "admin") {
      throw new h.ForbiddenError("Principal Executive Digest requires School Administrator access.");
    }
    return runPortalPrincipalExecutiveDigest(actor);
  }

  if (toolName === "search_question_bank") {
    const exams = await h.getAccessibleExams(actor);
    if (!exams.length) return { ok: true, total_matches: 0, questions: [] };
    const examById = new Map<number, Record<string, any>>();
    for (const e of exams) examById.set(Number(e.local_id), e);
    let targetEids: number[];
    if (args.exam_id !== undefined && args.exam_id !== null && args.exam_id !== "") {
      const ex = await h.resolvePortalExamForActor(actor, args.exam_id);
      targetEids = [Number(ex.local_id)];
    } else {
      targetEids = Array.from(examById.keys());
    }
    const subjFilter = String(args.subject || "").trim().toLowerCase();
    if (subjFilter) {
      targetEids = targetEids.filter((eid) => {
        const ex = examById.get(eid) || {};
        return (
          String(ex.subject_tag || "").toLowerCase().includes(subjFilter) ||
          String(ex.name || "").toLowerCase().includes(subjFilter)
        );
      });
    }
    if (!targetEids.length) return { ok: true, total_matches: 0, questions: [] };

    const qStr = String(args.query || "").trim().toLowerCase();
    const bandFilter = String(args.difficulty_band || "").trim().toLowerCase();
    const limit = Math.max(1, Math.min(25, Number(args.limit) || 12));

    const qRows = (await sql`
      SELECT q.local_id, q.exam_local_id, q.question, q.option1, q.option2, q.option3, q.option4, q.answer,
             COALESCE(q.explanation, '') AS explanation,
             COALESCE(es.section_name, 'Section A') AS section_name
      FROM portal_questions q
      LEFT JOIN portal_exam_sections es ON es.school_id = q.school_id AND es.local_id = q.section_local_id
      WHERE q.school_id = ${actor.schoolId}::uuid AND q.exam_local_id = ANY(${targetEids}::int[])
      ORDER BY q.local_id DESC LIMIT 400
    `) as Array<Record<string, any>>;

    const attRows = (await sql`
      SELECT exam_local_id, answers_json
      FROM portal_attempts
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${targetEids}::int[]) AND submitted = TRUE
      LIMIT 300
    `) as Array<Record<string, any>>;

    const { isStudentAnswerCorrect } = await import("./portal-grading");
    const statsByQid = new Map<number, { att: number; ok: number }>();
    const qById = new Map<number, Record<string, any>>();
    for (const q of qRows) qById.set(Number(q.local_id), q);
    for (const att of attRows) {
      const ansObj = att.answers_json && typeof att.answers_json === "object" ? (att.answers_json as Record<string, unknown>) : {};
      for (const [k, v] of Object.entries(ansObj)) {
        const qid = Number(String(k).replace(/^q/i, ""));
        const q = qById.get(qid);
        if (!q || !v) continue;
        const cur = statsByQid.get(qid) || { att: 0, ok: 0 };
        cur.att += 1;
        if (
          isStudentAnswerCorrect(v, {
            answer: String(q.answer || ""),
            option1: String(q.option1 || ""),
            option2: String(q.option2 || ""),
            option3: String(q.option3 || ""),
            option4: String(q.option4 || ""),
          })
        ) {
          cur.ok += 1;
        }
        statsByQid.set(qid, cur);
      }
    }

    const matches: Array<Record<string, unknown>> = [];
    for (const r of qRows) {
      const qid = Number(r.local_id);
      const eid = Number(r.exam_local_id);
      const ex = examById.get(eid) || {};
      const hay = `${r.question || ""} ${r.option1 || ""} ${r.option2 || ""} ${r.option3 || ""} ${r.option4 || ""} ${ex.name || ""} ${ex.subject_tag || ""}`.toLowerCase();
      if (qStr && !hay.includes(qStr)) continue;
      const st = statsByQid.get(qid) || { att: 0, ok: 0 };
      let acc: number | null = null;
      let band = "unrated";
      if (st.att > 0) {
        acc = Math.round((st.ok / st.att) * 1000) / 10;
        band = acc < 45 ? "hard" : acc <= 75 ? "medium" : "easy";
      }
      if (bandFilter && band !== bandFilter) continue;
      matches.push({
        question_id: qid,
        exam_id: eid,
        exam_name: String(ex.name || `Exam #${eid}`),
        subject: String(ex.subject_tag || "General"),
        class_name: String(ex.exam_class || ""),
        section: String(r.section_name || "Section A"),
        question: String(r.question || ""),
        option1: String(r.option1 || ""),
        option2: String(r.option2 || ""),
        option3: String(r.option3 || ""),
        option4: String(r.option4 || ""),
        answer: String(r.answer || ""),
        explanation: String(r.explanation || ""),
        attempts_count: st.att,
        accuracy_pct: acc,
        difficulty_band: band,
      });
      if (matches.length >= limit) break;
    }
    return {
      ok: true,
      query: qStr,
      difficulty_band: bandFilter || "all",
      total_matches: matches.length,
      questions: matches,
    };
  }

  if (toolName === "analyze_syllabus_coverage") {
    const ex = await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name);
    const eid = Number(ex.local_id);
    let rawTopics: string[] = [];
    if (Array.isArray(args.topics)) {
      rawTopics = args.topics.map((t) => String(t || "").trim()).filter(Boolean);
    } else if (typeof args.topics === "string") {
      rawTopics = args.topics.split(/[,;\n]+/).map((t) => t.trim()).filter(Boolean);
    }
    if (!rawTopics.length) throw new h.BadRequestError("Provide a list of syllabus topics to audit against the exam.");
    const qRows = (await sql`
      SELECT q.local_id, q.question, q.option1, q.option2, q.option3, q.option4,
             COALESCE(es.section_name, '') AS section_name
      FROM portal_questions q
      LEFT JOIN portal_exam_sections es ON es.school_id = q.school_id AND es.local_id = q.section_local_id
      WHERE q.school_id = ${actor.schoolId}::uuid AND q.exam_local_id = ${eid}
    `) as Array<Record<string, any>>;
    return computeSyllabusCoverageMatrix({
      examName: String(ex.name || `Exam #${eid}`),
      examId: eid,
      topics: rawTopics,
      questions: qRows,
    });
  }

  if (toolName === "get_grading_scales") {
    if (actor.role !== "admin") {
      throw new h.ForbiddenError("Grading scale management requires School Administrator access.");
    }
    const rows = (await sql`
      SELECT grading_rules_json FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1
    `) as Array<Record<string, any>>;
    const rawRules = Array.isArray(rows[0]?.grading_rules_json) && rows[0].grading_rules_json.length
      ? rows[0].grading_rules_json
      : GRADING_SCALE_PRESETS.waec.rules;
    return {
      ok: true,
      active_scheme: { name: Array.isArray(rows[0]?.grading_rules_json) && rows[0].grading_rules_json.length ? "Active School Grading Scale" : "WAEC 9-Point Scale" },
      active_rules: rawRules,
      presets: Object.keys(GRADING_SCALE_PRESETS),
    };
  }

  if (toolName === "generate_stem_diagram") {
    const dtype = String(args.diagram_type || "coordinate_graph").trim();
    const title = String(args.title || "STEM Diagram").trim().slice(0, 90);
    const spec = args.spec && typeof args.spec === "object" && !Array.isArray(args.spec) ? (args.spec as Record<string, unknown>) : {};
    const rendered = renderStemDiagramSvg(dtype, title, spec);
    return {
      ...rendered,
      visual_blocks: [
        {
          type: "diagram_preview",
          title: rendered.title,
          caption: rendered.caption,
          diagram_type: rendered.diagram_type,
          svg: rendered.svg,
          spec: rendered.spec,
        },
      ],
    };
  }

  if (toolName === "web_search") {
    const q = String(args.query || "").trim();
    const mx = Number.isFinite(Number(args.max_results)) && Number(args.max_results) > 0 ? Number(args.max_results) : 5;
    const fresh = String(args.freshness || "").trim().toLowerCase();
    return runPortalWebSearch(q, mx, fresh);
  }

  if (toolName === "read_webpage") {
    const targetUrl = String(args.url || "").trim();
    return runPortalReadWebpage(targetUrl);
  }

  if (toolName === "analyze_exam_difficulty_balance") {
    await ensurePortalV221Schema();
    const ex = await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name, "editor");
    const eid = Number(ex.local_id);
    const mode = normalizeBalanceMode(ex.difficulty_balance_mode);
    const mix = normalizeMix(
      Number(ex.difficulty_mix_easy ?? 30),
      Number(ex.difficulty_mix_medium ?? 50),
      Number(ex.difficulty_mix_hard ?? 20)
    );
    const [secRows, qRows] = await Promise.all([
      sql`
        SELECT local_id, section_name, questions_to_show, active
        FROM portal_exam_sections
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
        ORDER BY section_order ASC, local_id ASC
      `,
      sql`
        SELECT local_id, section_local_id, difficulty, mandatory
        FROM portal_questions
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
        ORDER BY display_order ASC, local_id ASC
      `,
    ]);
    const poolTotals = { easy: 0, medium: 0, hard: 0 };
    const bySec = new Map<number, Array<{ difficulty: string; mandatory: boolean }>>();
    for (const q of qRows as Array<Record<string, any>>) {
      const d = normalizeDifficulty(q.difficulty);
      poolTotals[d] += 1;
      const sid = Number(q.section_local_id || 0);
      const arr = bySec.get(sid) || [];
      arr.push({ difficulty: d, mandatory: Boolean(q.mandatory) });
      bySec.set(sid, arr);
    }
    const sectionsOut: Array<Record<string, unknown>> = [];
    if ((secRows as Array<Record<string, any>>).length) {
      for (const s of secRows as Array<Record<string, any>>) {
        const sid = Number(s.local_id);
        const sqs = bySec.get(sid) || [];
        const target = Number(s.questions_to_show || 0);
        const prev = previewSectionDifficultyBalance(sqs, target, mode, mix);
        sectionsOut.push({
          section_id: sid,
          section_name: String(s.section_name || "Section A"),
          active: Boolean(s.active),
          ...prev,
        });
      }
    } else {
      const allQs = (qRows as Array<Record<string, any>>).map((q) => ({
        difficulty: normalizeDifficulty(q.difficulty),
        mandatory: Boolean(q.mandatory),
      }));
      const prev = previewSectionDifficultyBalance(allQs, allQs.length, mode, mix);
      sectionsOut.push({ section_id: null, section_name: "All Questions", active: true, ...prev });
    }
    return {
      ok: true,
      exam_id: eid,
      exam_name: String(ex.name || ""),
      difficulty_balance_mode: mode,
      difficulty_mix: { easy: mix[0], medium: mix[1], hard: mix[2] },
      total_questions: (qRows as any[]).length,
      pool_totals: poolTotals,
      sections: sectionsOut,
      student_visible: false,
    };
  }

  if (toolName === "get_standardized_bank_summary") {
    const { getStandardizedBankCatalog } = await import("./standardized-exam-engine");
    const bodyCode = String(args.exam_body || "JAMB").trim().toUpperCase();
    const cat = await getStandardizedBankCatalog(bodyCode);
    const years = Array.isArray(cat.years) ? cat.years : [];
    return {
      ok: true,
      exam_body: bodyCode,
      total_questions: Number(cat.total_questions || 0),
      years_count: years.length,
      min_year: years.length ? Math.min(...years) : null,
      max_year: years.length ? Math.max(...years) : null,
      exam_bodies: (cat.exam_bodies || []).map((b: any) => ({
        code: b.code,
        name: b.name,
        question_count: Number(b.question_count || 0),
      })),
      subjects: (cat.subjects || []).map((s: any) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        available_questions: Number(s.available_questions || 0),
        default_questions: Number(s.default_questions || 40),
      })),
      english_blueprint: (cat.english_blueprint || []).map((sec: any) => ({
        key: sec.key,
        label: sec.label,
        count: Number(sec.count || 0),
      })),
    };
  }

  if (toolName === "list_standardized_topics") {
    const { getStandardizedBankCatalog, getStandardizedTopics } = await import("./standardized-exam-engine");
    const bodyCode = String(args.exam_body || "JAMB").trim().toUpperCase();
    const cat = await getStandardizedBankCatalog(bodyCode);
    const subjs = (cat.subjects || []) as Array<Record<string, any>>;
    const targetSid = Number(args.subject_id || 0);
    const codeQ = String(args.subject_code || "").trim().toLowerCase();
    const nameQ = String(args.subject_name || "").trim().toLowerCase();
    const matched = subjs.find((s) => {
      if (targetSid && Number(s.id) === targetSid) return true;
      if (codeQ && String(s.code || "").trim().toLowerCase() === codeQ) return true;
      if (nameQ && String(s.name || "").trim().toLowerCase().includes(nameQ)) return true;
      return false;
    });
    if (!matched) {
      return {
        ok: false,
        error: "Matching standardized subject not found.",
        available_subjects: subjs.map((s) => ({ id: s.id, code: s.code, name: s.name })),
      };
    }
    const topics = await getStandardizedTopics(Number(matched.id));
    return {
      ok: true,
      exam_body: bodyCode,
      subject: {
        id: matched.id,
        code: matched.code,
        name: matched.name,
        available_questions: Number(matched.available_questions || 0),
      },
      topics_count: topics.length,
      topics: topics.slice(0, 60),
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Live Attempt Resolver (Postgres)
// ---------------------------------------------------------------------------

async function resolvePortalLiveAttempts(
  actor: PortalActor,
  params: Record<string, unknown>,
  h: PortalV2Helpers,
  onlyResumeRequested = false
): Promise<Array<Record<string, any>>> {
  const sql = getSql();
  let allowedIds = new Set((await h.getAccessibleExams(actor, "co_teacher")).map((e) => Number(e.local_id)));

  if (params.attempt_id) {
    const attUuid = h.requireUuid(params.attempt_id, "attempt_id");
    const rows = (await sql`
      SELECT a.*, s.full_name, s.username, e.name AS exam_name
      FROM portal_attempts a
      LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
      LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
      WHERE a.school_id = ${actor.schoolId}::uuid AND a.id = ${attUuid}::uuid AND a.submitted = FALSE
      LIMIT 1
    `) as Array<Record<string, any>>;
    if (!rows.length) throw new h.BadRequestError("Live attempt not found.");
    await h.resolvePortalExamForActor(actor, rows[0].exam_local_id, undefined, "co_teacher");
    return rows;
  }

  if (params.exam_id || params.exam_name) {
    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name, "co_teacher");
    allowedIds = new Set([Number(ex.local_id)]);
  }

  const studentQ = String(params.student_name || "").trim().toLowerCase();
  const allLive = h.parseBool(params.all_live, false);
  if (!studentQ && !params.exam_id && !params.exam_name && !allLive && !onlyResumeRequested) {
    throw new h.BadRequestError("Specify attempt_id, student_name, exam_id/exam_name, or all_live=true.");
  }

  const rows = (await sql`
    SELECT a.*, s.full_name, s.username, e.name AS exam_name
    FROM portal_attempts a
    LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
    LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
    WHERE a.school_id = ${actor.schoolId}::uuid AND a.submitted = FALSE AND a.status = 'in_progress'
    ORDER BY a.started_at DESC LIMIT 100
  `) as Array<Record<string, any>>;

  return rows.filter((r) => {
    if (!allowedIds.has(Number(r.exam_local_id))) return false;
    if (onlyResumeRequested && !Boolean(r.resume_requested)) return false;
    if (studentQ && !`${r.full_name || ""} ${r.username || ""}`.toLowerCase().includes(studentQ)) return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// Confirmed Write Actions + Unified HMAC Undo (Neon Postgres)
// ---------------------------------------------------------------------------

export const V2_WRITE_ACTION_NAMES = new Set([
  "bulk_toggle_exams",
  "bulk_release_results",
  "duplicate_exam",
  "delete_exam",
  "add_exam_section",
  "rename_exam_section",
  "update_exam_section",
  "delete_exam_section",
  "toggle_section_active",
  "bulk_edit_exam_questions",
  "extend_attempt_time",
  "approve_resume_request",
  "force_submit_attempt",
  "reset_attempt_warnings",
  "reset_student_password",
  "update_student",
  "delete_student",
  "promote_students",
  "update_teacher",
  "delete_teacher",
  "update_school_settings",
  "delete_class",
  "clear_warning_logs",
  "create_question_group",
  "move_questions_between_sections",
  "delete_exam_questions",
  "update_grading_scale",
  "attach_question_diagram",
  "teacher_register_student",
  "bulk_update_question_difficulty",
  "create_jamb_cbt_exam",
  ...PORTAL_ADMIN_V219_WRITE_ACTIONS,
]);

export async function executePortalV2WriteAction(
  actor: PortalActor,
  actionType: string,
  params: Record<string, unknown>,
  undo: boolean,
  undoPayload: Record<string, unknown>,
  h: PortalV2Helpers
): Promise<Record<string, unknown> | null> {
  if (!V2_WRITE_ACTION_NAMES.has(actionType)) return null;
  if (PORTAL_ADMIN_V219_WRITE_ACTIONS.has(actionType)) {
    return executePortalAdminV219WriteAction(actor, actionType, params, undo, undoPayload, h);
  }
  const sql = getSql();
  const secret = h.getUndoSecret();

  if (actionType === "bulk_toggle_exams") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, "bulk_toggle_exams", undoPayload, h.ForbiddenError);
      const snaps = Array.isArray(undoPayload.snapshots) ? (undoPayload.snapshots as Array<Record<string, unknown>>) : [];
      let restored = 0;
      for (const s of snaps.slice(0, 30)) {
        const eid = h.requirePositiveInt(s.exam_id, "exam_id");
        const prev = h.parseBool(s.prev_active, false);
        await h.resolvePortalExamForActor(actor, eid, undefined, "co_teacher");
        await sql`UPDATE portal_exams SET active = ${prev}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}`;
        restored++;
      }
      await h.audit(`Undid bulk exam toggle on ${restored} exam(s)`);
      return { ok: true, message: `Restored previous active state on ${restored} exam(s).`, refresh_hint: "exams" };
    }

    const targetActive = h.parseBool(params.active, true);
    const scope = String(params.scope || "").trim().toLowerCase();
    const clsFilter = String(params.class_name || "").trim().toLowerCase();
    const rawIds = Array.isArray(params.exam_ids) ? params.exam_ids : [];
    const targets: Array<Record<string, any>> = [];
    if (rawIds.length) {
      for (const rid of rawIds.slice(0, 30)) {
        const ex = await h.resolvePortalExamForActor(actor, rid, undefined, "co_teacher");
        if (!Boolean(ex.deactivated)) targets.push(ex);
      }
    } else {
      const accessible = await h.getAccessibleExams(actor, "co_teacher");
      for (const ex of accessible) {
        if (Boolean(ex.deactivated)) continue;
        if (clsFilter && String(ex.exam_class || "").trim().toLowerCase() !== clsFilter) continue;
        const isAct = Boolean(ex.active);
        if (scope === "all_inactive" && isAct) continue;
        if (scope === "all_active" && !isAct) continue;
        if (isAct === targetActive && (scope === "" || scope === "all")) continue;
        targets.push(ex);
        if (targets.length >= 30) break;
      }
    }
    if (!targets.length) {
      return { ok: true, updated_count: 0, message: "No matching exams needed to be changed.", refresh_hint: "exams" };
    }
    const snaps = targets.map((ex) => ({ exam_id: Number(ex.local_id), prev_active: Boolean(ex.active) }));
    const ids = targets.map((ex) => Number(ex.local_id));
    await sql`
      UPDATE portal_exams SET active = ${targetActive}, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${ids}::int[])
    `;
    const verb = targetActive ? "Activated" : "Stopped";
    const names = targets.map((ex) => String(ex.name || ""));
    await h.audit(`${verb} ${targets.length} exam(s) via bulk toggle`);
    return {
      ok: true,
      updated_count: targets.length,
      exam_names: names,
      message: `${verb} ${targets.length} exam(s): ${names.slice(0, 4).join(", ")}${names.length > 4 ? "..." : ""}.`,
      undo_payload: signV2UndoPayload(secret, actor, "bulk_toggle_exams", { snapshots: snaps }),
      refresh_hint: "exams",
    };
  }

  if (actionType === "bulk_release_results") {
    if (actor.role === "teacher") {
      const st = await sql`SELECT allow_teacher_release FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`;
      if (st.length && st[0].allow_teacher_release === false) {
        throw new h.ForbiddenError("School settings do not allow teachers to toggle result release.");
      }
    }
    if (undo) {
      verifyV2UndoPayload(secret, actor, "bulk_release_results", undoPayload, h.ForbiddenError);
      const snaps = Array.isArray(undoPayload.snapshots) ? (undoPayload.snapshots as Array<Record<string, unknown>>) : [];
      for (const s of snaps.slice(0, 30)) {
        const eid = h.requirePositiveInt(s.exam_id, "exam_id");
        const prev = h.parseBool(s.prev_released, false);
        await h.resolvePortalExamForActor(actor, eid, undefined, "co_teacher");
        await sql`UPDATE portal_exams SET results_released = ${prev}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}`;
        await sql`UPDATE portal_attempts SET results_released = ${prev}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND submitted = TRUE`;
      }
      await h.audit(`Undid bulk result release on ${snaps.length} exam(s)`);
      return { ok: true, message: `Restored result visibility on ${snaps.length} exam(s).`, refresh_hint: "results" };
    }

    const targetRel = h.parseBool(params.released, true);
    const scope = String(params.scope || "").trim().toLowerCase();
    const clsFilter = String(params.class_name || "").trim().toLowerCase();
    const rawIds = Array.isArray(params.exam_ids) ? params.exam_ids : [];
    const targets: Array<Record<string, any>> = [];
    if (rawIds.length) {
      for (const rid of rawIds.slice(0, 30)) targets.push(await h.resolvePortalExamForActor(actor, rid, undefined, "co_teacher"));
    } else {
      for (const ex of await h.getAccessibleExams(actor, "co_teacher")) {
        if (clsFilter && String(ex.exam_class || "").trim().toLowerCase() !== clsFilter) continue;
        const curRel = ex.results_released !== false;
        if (scope === "all_unreleased" && curRel) continue;
        if (scope === "all_released" && !curRel) continue;
        if (curRel === targetRel && (scope === "" || scope === "all")) continue;
        targets.push(ex);
        if (targets.length >= 30) break;
      }
    }
    if (!targets.length) {
      return { ok: true, updated_count: 0, message: "No matching exams needed result visibility changes.", refresh_hint: "results" };
    }
    const snaps = targets.map((ex) => ({ exam_id: Number(ex.local_id), prev_released: ex.results_released !== false }));
    const ids = targets.map((ex) => Number(ex.local_id));
    await sql`UPDATE portal_exams SET results_released = ${targetRel}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${ids}::int[])`;
    await sql`UPDATE portal_attempts SET results_released = ${targetRel}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${ids}::int[]) AND submitted = TRUE`;
    const verb = targetRel ? "Released" : "Hid";
    await h.audit(`${verb} results for ${targets.length} exam(s)`);
    return {
      ok: true,
      updated_count: targets.length,
      message: `${verb} results for ${targets.length} exam(s).`,
      undo_payload: signV2UndoPayload(secret, actor, "bulk_release_results", { snapshots: snaps }),
      refresh_hint: "results",
    };
  }

  if (actionType === "duplicate_exam") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, "duplicate_exam", undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      const ex = await h.resolvePortalExamForActor(actor, eid);
      if (actor.role === "teacher" && Number(ex.teacher_local_id) !== actor.localId) {
        throw new h.ForbiddenError("Teachers can only undo exams they created themselves.");
      }
      const att = await sql`SELECT COUNT(*)::int AS cnt FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
      if (Number(att[0]?.cnt || 0) > 0) {
        return { ok: false, message: "Cannot undo exam duplication because students already attempted it." };
      }
      await sql`DELETE FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
      await sql`DELETE FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
      await sql`DELETE FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}`;
      await h.audit(`Undid duplication of exam '${ex.name}' (#${eid})`);
      return { ok: true, message: `Removed cloned exam '${ex.name}'.`, refresh_hint: "exams" };
    }

    const src = await h.resolvePortalExamForActor(
      actor,
      params.source_exam_id ?? params.exam_id,
      params.source_exam_name ?? params.exam_name
    );
    const srcId = Number(src.local_id);
    const newName = String(params.new_name || `${src.name} (Copy)`).trim().slice(0, 140);
    const targetCls = String(params.target_class || params.class_name || src.exam_class || "").trim().slice(0, 60);
    if (actor.role === "teacher") {
      const assigned = new Set((await h.getTeacherAssignedClasses(actor)).map((c) => c.trim().toLowerCase()));
      if (!assigned.has(targetCls.toLowerCase())) {
        throw new h.ForbiddenError(`You are not assigned to create exams for '${targetCls}'.`);
      }
    }

    const [maxEx, maxSec, maxQ, srcSecs, srcQs] = await Promise.all([
      sql`SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS m FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT GREATEST(300000, COALESCE(MAX(local_id), 300000))::int AS m FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT GREATEST(500000, COALESCE(MAX(local_id), 500000))::int AS m FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT * FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${srcId} ORDER BY section_order ASC, local_id ASC`,
      sql`SELECT * FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${srcId} ORDER BY display_order ASC, local_id ASC LIMIT 250`,
    ]);

    const newEid = Number(maxEx[0]?.m || 100000) + 1;
    let nextSec = Number(maxSec[0]?.m || 300000);
    let nextQ = Number(maxQ[0]?.m || 500000);
    const ownerTid = actor.role === "teacher" ? actor.localId : src.teacher_local_id ?? null;

    await sql`
      INSERT INTO portal_exams (
        school_id, local_id, name, exam_class, duration, active, teacher_local_id,
        specialisation, subject_tag, max_warnings, calculator_type, created_online
      ) VALUES (
        ${actor.schoolId}::uuid, ${newEid}, ${newName}, ${targetCls}, ${Number(src.duration || 30)}, FALSE, ${ownerTid},
        ${String(src.specialisation || "General")}, ${String(src.subject_tag || "General")},
        ${Number(src.max_warnings || 5)}, ${String(src.calculator_type || "none")}, TRUE
      )
    `;

    const secMap = new Map<number, number>();
    if ((srcSecs as any[]).length) {
      for (const s of srcSecs as Array<Record<string, any>>) {
        nextSec++;
        await sql`
          INSERT INTO portal_exam_sections (school_id, local_id, exam_local_id, section_name, questions_to_show, randomize, section_order, active)
          VALUES (${actor.schoolId}::uuid, ${nextSec}, ${newEid}, ${String(s.section_name || "Section A")}, ${Number(s.questions_to_show || 0)}, ${s.randomize !== false}, ${Number(s.section_order || 1)}, ${s.active !== false})
        `;
        secMap.set(Number(s.local_id), nextSec);
      }
    } else {
      nextSec++;
      await sql`
        INSERT INTO portal_exam_sections (school_id, local_id, exam_local_id, section_name, section_order, active)
        VALUES (${actor.schoolId}::uuid, ${nextSec}, ${newEid}, 'Section A', 1, TRUE)
      `;
      secMap.set(0, nextSec);
    }

    const defaultSec = Array.from(secMap.values())[0];
    if ((srcQs as any[]).length) {
      const prepared = (srcQs as Array<Record<string, any>>).map((q, idx) => {
        nextQ++;
        return {
          local_id: nextQ,
          section_local_id: secMap.get(Number(q.section_local_id || 0)) || defaultSec,
          question: String(q.question || ""),
          option1: String(q.option1 || ""),
          option2: String(q.option2 || ""),
          option3: String(q.option3 || ""),
          option4: String(q.option4 || ""),
          answer: String(q.answer || ""),
          explanation: String(q.explanation || ""),
          image_data: String(q.image_data || ""),
          display_order: idx + 1,
          mandatory: Boolean(q.mandatory),
        };
      });
      await sql`
        INSERT INTO portal_questions (
          school_id, local_id, exam_local_id, section_local_id,
          question, option1, option2, option3, option4,
          answer, explanation, image_data, display_order, mandatory, created_online, updated_at
        )
        SELECT
          ${actor.schoolId}::uuid, x.local_id, ${newEid}, x.section_local_id,
          x.question, x.option1, x.option2, x.option3, x.option4,
          x.answer, x.explanation, x.image_data, x.display_order, x.mandatory, TRUE, NOW()
        FROM jsonb_to_recordset(${JSON.stringify(prepared)}::jsonb)
          AS x(local_id int, section_local_id int, question text, option1 text, option2 text, option3 text, option4 text, answer text, explanation text, image_data text, display_order int, mandatory boolean)
      `;
    }

    await h.audit(`Duplicated exam '${src.name}' as '${newName}' (#${newEid}, ${(srcQs as any[]).length} Qs)`);
    return {
      ok: true,
      exam_id: newEid,
      section_id: defaultSec ?? null,
      created_exam_id: newEid,
      created_exam_name: newName,
      created_section_id: defaultSec ?? null,
      created_section_name: "Section A",
      copied_questions: (srcQs as any[]).length,
      href: actor.role === "admin" ? "/admin/exams-management" : `/teacher/exam/${newEid}/questions`,
      message: `Duplicated '${src.name}' as '${newName}' (${targetCls}, ${(srcQs as any[]).length} question(s), inactive).`,
      undo_payload: signV2UndoPayload(secret, actor, "duplicate_exam", { exam_id: newEid }),
      refresh_hint: "exams",
    };
  }

  if (actionType === "add_exam_section") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, "add_exam_section", undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      const sid = h.requirePositiveInt(undoPayload.section_id, "section_id");
      await h.resolvePortalExamForActor(actor, eid);
      const qCnt = await sql`SELECT COUNT(*)::int AS cnt FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND section_local_id = ${sid}`;
      if (Number(qCnt[0]?.cnt || 0) > 0) {
        return { ok: false, message: "Cannot undo section creation because it already contains questions." };
      }
      await sql`DELETE FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${sid}`;
      await h.audit(`Undid adding section #${sid} on exam #${eid}`);
      return { ok: true, message: "Removed newly added section.", refresh_hint: "questions" };
    }
    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const secName = String(params.section_name || "").trim().slice(0, 80);
    if (!secName) throw new h.BadRequestError("section_name is required.");
    const qShow = Math.max(0, Math.min(500, Number(params.questions_to_show || 0)));
    const rand = h.parseBool(params.randomize, true);
    const [maxSec, maxOrd] = await Promise.all([
      sql`SELECT GREATEST(300000, COALESCE(MAX(local_id), 300000))::int AS m FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT COALESCE(MAX(section_order), 0)::int AS m FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`,
    ]);
    const sid = Number(maxSec[0]?.m || 300000) + 1;
    await sql`
      INSERT INTO portal_exam_sections (school_id, local_id, exam_local_id, section_name, questions_to_show, randomize, section_order, active)
      VALUES (${actor.schoolId}::uuid, ${sid}, ${eid}, ${secName}, ${qShow}, ${rand}, ${Number(maxOrd[0]?.m || 0) + 1}, TRUE)
    `;
    await h.audit(`Added section '${secName}' to exam '${ex.name}' (#${eid})`);
    return {
      ok: true,
      exam_id: eid,
      section_id: sid,
      message: `Added section '${secName}' to '${ex.name}'.`,
      undo_payload: signV2UndoPayload(secret, actor, "add_exam_section", { exam_id: eid, section_id: sid }),
      refresh_hint: "questions",
    };
  }

  if (actionType === "toggle_section_active") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, "toggle_section_active", undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      const sid = h.requirePositiveInt(undoPayload.section_id, "section_id");
      const prev = h.parseBool(undoPayload.prev_active, true);
      await h.resolvePortalExamForActor(actor, eid);
      await sql`UPDATE portal_exam_sections SET active = ${prev} WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${sid}`;
      await h.audit(`Restored section #${sid} active=${prev}`);
      return { ok: true, message: "Restored section status.", refresh_hint: "questions" };
    }
    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const sRows = params.section_id
      ? await sql`SELECT local_id, section_name, active FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${h.requirePositiveInt(params.section_id, "section_id")} LIMIT 1`
      : await sql`SELECT local_id, section_name, active FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND LOWER(section_name) = LOWER(${String(params.section_name || "").trim()}) LIMIT 1`;
    if (!sRows.length) throw new h.BadRequestError("Target section was not found in this exam.");
    const sec = sRows[0] as Record<string, any>;
    const sid = Number(sec.local_id);
    const prev = sec.active !== false;
    const nxt = h.parseBool(params.active, !prev);
    await sql`UPDATE portal_exam_sections SET active = ${nxt} WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${sid}`;
    await h.audit(`${nxt ? "Enabled" : "Disabled"} section '${sec.section_name}' on '${ex.name}'`);
    return {
      ok: true,
      message: `${nxt ? "Enabled" : "Disabled"} section '${sec.section_name}' in '${ex.name}'.`,
      undo_payload: signV2UndoPayload(secret, actor, "toggle_section_active", { exam_id: eid, section_id: sid, prev_active: prev }),
      refresh_hint: "questions",
    };
  }

  if (actionType === "delete_exam") {
    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name, "owner");
    const eid = Number(ex.local_id);
    if (actor.role === "teacher" && Number(ex.teacher_local_id) !== actor.localId) {
      throw new h.ForbiddenError("Teachers can only delete exams they created themselves.");
    }
    const att = await sql`SELECT COUNT(*)::int AS cnt FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
    const attCnt = Number(att[0]?.cnt || 0);
    if (attCnt > 0) {
      throw new h.BadRequestError(`Cannot delete '${ex.name}' because it already has ${attCnt} student attempt(s).`);
    }
    await sql`DELETE FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
    await sql`DELETE FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
    await sql`DELETE FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}`;
    await h.audit(`Deleted empty exam '${ex.name}' (#${eid})`);
    return { ok: true, message: `Deleted '${ex.name}'.`, refresh_hint: "exams" };
  }

  if (actionType === "extend_attempt_time") {
    const nowMs = Date.now();
    if (undo) {
      verifyV2UndoPayload(secret, actor, "extend_attempt_time", undoPayload, h.ForbiddenError);
      const snaps = Array.isArray(undoPayload.snapshots) ? (undoPayload.snapshots as Array<Record<string, unknown>>) : [];
      let restored = 0;
      for (const s of snaps.slice(0, 50)) {
        const aid = h.requireUuid(s.attempt_id, "attempt_id");
        const prevRem = Math.max(30, Number(s.prev_remaining_time || 60));
        const rows = (await sql`SELECT exam_local_id, is_paused FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND id = ${aid}::uuid AND submitted = FALSE LIMIT 1`) as any[];
        if (!rows.length) continue;
        await h.resolvePortalExamForActor(actor, Number(rows[0].exam_local_id), undefined, "co_teacher");
        const nextDl = new Date(nowMs + prevRem * 1000).toISOString();
        await sql`
          UPDATE portal_attempts
          SET remaining_time = ${prevRem},
              authoritative_deadline = CASE WHEN is_paused THEN authoritative_deadline ELSE ${nextDl}::timestamptz END,
              updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND id = ${aid}::uuid AND submitted = FALSE
        `;
        restored++;
      }
      await h.audit(`Undid time adjustment on ${restored} live attempt(s)`);
      return { ok: true, message: `Restored previous timer on ${restored} live attempt(s).`, refresh_hint: "support" };
    }

    const mins = Math.trunc(Number(params.minutes));
    if (!Number.isFinite(mins) || mins === 0 || mins < -60 || mins > 120) {
      throw new h.BadRequestError("minutes must be a non-zero integer between -60 and 120.");
    }
    const targets = await resolvePortalLiveAttempts(actor, params, h);
    if (!targets.length) return { ok: true, message: "No matching live attempts found.", refresh_hint: "support" };

    const snaps: Array<{ attempt_id: string; prev_remaining_time: number }> = [];
    for (const t of targets.slice(0, 50)) {
      const aid = String(t.id);
      const dlMs = t.authoritative_deadline ? new Date(t.authoritative_deadline).getTime() : nowMs;
      const curRem = t.is_paused ? Math.max(0, Number(t.remaining_time || 0)) : Math.max(0, Math.floor((dlMs - nowMs) / 1000));
      const nxtRem = Math.max(30, curRem + mins * 60);
      const nextDl = new Date(nowMs + nxtRem * 1000).toISOString();
      snaps.push({ attempt_id: aid, prev_remaining_time: curRem });
      await sql`
        UPDATE portal_attempts
        SET remaining_time = ${nxtRem},
            authoritative_deadline = CASE WHEN is_paused THEN authoritative_deadline ELSE ${nextDl}::timestamptz END,
            updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND id = ${aid}::uuid AND submitted = FALSE
      `;
    }
    const verb = mins > 0 ? `Added ${mins} min` : `Subtracted ${Math.abs(mins)} min`;
    await h.audit(`${verb} on ${snaps.length} live attempt(s)`);
    return {
      ok: true,
      updated_count: snaps.length,
      message: `${verb} for ${snaps.length} live attempt(s).`,
      undo_payload: signV2UndoPayload(secret, actor, "extend_attempt_time", { snapshots: snaps }),
      refresh_hint: "support",
    };
  }

  if (actionType === "reset_attempt_warnings") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, "reset_attempt_warnings", undoPayload, h.ForbiddenError);
      const snaps = Array.isArray(undoPayload.snapshots) ? (undoPayload.snapshots as Array<Record<string, unknown>>) : [];
      for (const s of snaps.slice(0, 50)) {
        const aid = h.requireUuid(s.attempt_id, "attempt_id");
        const prevW = Math.max(0, Number(s.prev_warnings || 0));
        const rows = (await sql`SELECT exam_local_id FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND id = ${aid}::uuid AND submitted = FALSE LIMIT 1`) as any[];
        if (!rows.length) continue;
        await h.resolvePortalExamForActor(actor, Number(rows[0].exam_local_id), undefined, "co_teacher");
        await sql`UPDATE portal_attempts SET warnings_count = ${prevW}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND id = ${aid}::uuid`;
      }
      await h.audit(`Undid warning reset on ${snaps.length} attempt(s)`);
      return { ok: true, message: `Restored warning counts on ${snaps.length} attempt(s).`, refresh_hint: "support" };
    }
    const targets = await resolvePortalLiveAttempts(actor, params, h);
    if (!targets.length) return { ok: true, message: "No matching live attempts found.", refresh_hint: "support" };
    const snaps = targets.slice(0, 50).map((t) => ({ attempt_id: String(t.id), prev_warnings: Number(t.warnings_count || 0) }));
    for (const s of snaps) {
      await sql`UPDATE portal_attempts SET warnings_count = 0, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND id = ${s.attempt_id}::uuid`;
    }
    await h.audit(`Reset warnings to 0 on ${snaps.length} live attempt(s)`);
    return {
      ok: true,
      updated_count: snaps.length,
      message: `Reset warnings to 0 on ${snaps.length} live attempt(s).`,
      undo_payload: signV2UndoPayload(secret, actor, "reset_attempt_warnings", { snapshots: snaps }),
      refresh_hint: "support",
    };
  }

  if (actionType === "approve_resume_request") {
    const nowMs = Date.now();
    if (undo) {
      verifyV2UndoPayload(secret, actor, "approve_resume_request", undoPayload, h.ForbiddenError);
      const snaps = Array.isArray(undoPayload.snapshots) ? (undoPayload.snapshots as Array<Record<string, unknown>>) : [];
      for (const s of snaps.slice(0, 50)) {
        const aid = h.requireUuid(s.attempt_id, "attempt_id");
        const rows = (await sql`SELECT exam_local_id FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND id = ${aid}::uuid AND submitted = FALSE LIMIT 1`) as any[];
        if (!rows.length) continue;
        await h.resolvePortalExamForActor(actor, Number(rows[0].exam_local_id), undefined, "co_teacher");
        await sql`UPDATE portal_attempts SET is_paused = TRUE, resume_requested = TRUE, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND id = ${aid}::uuid`;
      }
      await h.audit(`Undid resume approval on ${snaps.length} attempt(s)`);
      return { ok: true, message: `Re-paused ${snaps.length} attempt(s).`, refresh_hint: "support" };
    }
    const targets = await resolvePortalLiveAttempts(
      actor,
      params,
      h,
      !(params.attempt_id || params.student_name)
    );
    if (!targets.length) return { ok: true, message: "No live attempts awaiting resume approval were found.", refresh_hint: "support" };
    const snaps: Array<{ attempt_id: string }> = [];
    for (const t of targets.slice(0, 50)) {
      const aid = String(t.id);
      const rem = Math.max(60, Number(t.remaining_time || 60));
      const nextDl = new Date(nowMs + rem * 1000).toISOString();
      snaps.push({ attempt_id: aid });
      await sql`
        UPDATE portal_attempts
        SET is_paused = FALSE, resume_requested = FALSE, resume_reason = '',
            remaining_time = ${rem}, authoritative_deadline = ${nextDl}::timestamptz, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND id = ${aid}::uuid AND submitted = FALSE
      `;
    }
    await h.audit(`Approved resume request on ${snaps.length} live attempt(s)`);
    return {
      ok: true,
      updated_count: snaps.length,
      message: `Approved unlock and resumed ${snaps.length} live attempt(s).`,
      undo_payload: signV2UndoPayload(secret, actor, "approve_resume_request", { snapshots: snaps }),
      refresh_hint: "support",
    };
  }

  if (actionType === "force_submit_attempt") {
    const targets = await resolvePortalLiveAttempts(actor, params, h);
    if (!targets.length) return { ok: true, message: "No matching live attempts found to force-submit.", refresh_hint: "support" };
    for (const t of targets.slice(0, 50)) {
      await finalizePortalAttempt({
        schoolId: actor.schoolId,
        attemptId: String(t.id),
        finalAnswers: (t.answers_json || {}) as Record<string, string>,
        warningsCount: Number(t.warnings_count || 0),
        autoSubmitted: true,
      });
    }
    await h.audit(`Force-submitted ${targets.length} live attempt(s)`);
    return { ok: true, updated_count: targets.length, message: `Force-submitted ${targets.length} live attempt(s).`, refresh_hint: "support" };
  }

  if (actionType === "delete_class") {
    const row = await sql`SELECT classes_json FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`;
    if (!row.length) throw new h.BadRequestError("School settings have not been synced yet.");
    const curClasses: string[] = Array.isArray(row[0]?.classes_json) ? (row[0].classes_json as any[]).map(String) : [];
    if (undo) {
      verifyV2UndoPayload(secret, actor, "delete_class", undoPayload, h.ForbiddenError);
      const cname = String(undoPayload.class_name || "").trim().slice(0, 50);
      if (!cname) throw new h.BadRequestError("class_name is required to undo.");
      const next = curClasses.some((c) => c.toLowerCase() === cname.toLowerCase()) ? curClasses : [...curClasses, cname];
      await sql`UPDATE portal_school_settings SET classes_json = ${JSON.stringify(next)}::jsonb, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid`;
      await h.audit(`Restored deleted class '${cname}'`);
      return { ok: true, message: `Restored class '${cname}'.`, refresh_hint: "settings" };
    }
    const cname = String(params.class_name || "").trim().slice(0, 50);
    if (!cname) throw new h.BadRequestError("class_name is required.");
    const enrolled = await sql`SELECT COUNT(*)::int AS cnt FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND LOWER(student_class) = LOWER(${cname})`;
    const cnt = Number(enrolled[0]?.cnt || 0);
    if (cnt > 0) throw new h.BadRequestError(`Cannot delete class '${cname}' because ${cnt} student(s) are enrolled in it.`);
    const next = curClasses.filter((c) => c.toLowerCase() !== cname.toLowerCase());
    if (next.length === curClasses.length) throw new h.BadRequestError(`Class '${cname}' was not found.`);
    await sql`UPDATE portal_school_settings SET classes_json = ${JSON.stringify(next)}::jsonb, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid`;
    await h.audit(`Deleted empty class '${cname}'`);
    return {
      ok: true,
      message: `Deleted empty class '${cname}'.`,
      undo_payload: signV2UndoPayload(secret, actor, "delete_class", { class_name: cname }),
      refresh_hint: "settings",
    };
  }

  if (actionType === "update_student") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, "update_student", undoPayload, h.ForbiddenError);
      const sid = h.requirePositiveInt(undoPayload.student_id, "student_id");
      await sql`
        UPDATE portal_students
        SET full_name = ${String(undoPayload.prev_full_name || "")},
            student_class = ${String(undoPayload.prev_class || "")},
            specialisation = ${String(undoPayload.prev_specialisation || "General")},
            updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}
      `;
      await h.audit(`Restored student #${sid} profile fields`);
      return { ok: true, message: "Restored student profile details.", refresh_hint: "students" };
    }
    const rows = params.student_id
      ? await sql`SELECT * FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${h.requirePositiveInt(params.student_id, "student_id")} LIMIT 1`
      : await sql`SELECT * FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND (full_name ILIKE ${`%${String(params.student_name || "").trim()}%`} OR username ILIKE ${`%${String(params.student_name || "").trim()}%`}) LIMIT 1`;
    if (!rows.length) throw new h.BadRequestError("Student was not found.");
    const d = rows[0] as Record<string, any>;
    const sid = Number(d.local_id);
    const nextName = String(params.full_name || d.full_name || "").trim().slice(0, 120);
    const nextCls = String(params.class_name || params.class || d.student_class || "").trim().slice(0, 60);
    const nextSpec = String(params.specialisation || d.specialisation || "General").trim().slice(0, 60);
    const resetPw = h.parseBool(params.reset_password, false);
    const tempPw = resetPw ? generateSecureTemporaryPassword() : "";
    let handover: Awaited<ReturnType<typeof createProtectedHandover>> | null = null;
    if (resetPw) {
      await sql`
        UPDATE portal_students
        SET full_name = ${nextName}, student_class = ${nextCls}, specialisation = ${nextSpec},
            password_hash = ${hashWerkzeugPassword(tempPw)}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}
      `;
      handover = await createProtectedHandover({
        actor,
        operationId: `update_student_reset:${sid}:${Date.now()}`,
        accountKind: "student",
        accountLocalId: sid,
        username: String(d.username || ""),
        fullName: nextName,
        className: nextCls,
        policy: "auto",
        plaintextPassword: tempPw,
      });
    } else {
      await sql`
        UPDATE portal_students
        SET full_name = ${nextName}, student_class = ${nextCls}, specialisation = ${nextSpec}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}
      `;
    }
    await h.audit(`Updated student '${nextName}' (#${sid})${resetPw ? " + password reset" : ""}`);
    return {
      ok: true,
      status: "succeeded",
      student_id: sid,
      ...(handover
        ? {
            handover_id: handover.handover_id,
            handover_policy: handover.policy,
            handover_expires_at: handover.expires_at,
            handover_subject: {
              account_kind: "student" as const,
              username: String(d.username || ""),
              full_name: nextName,
              class_name: nextCls,
            },
          }
        : {}),
      message: `Updated student ${nextName} (${nextCls}).${handover ? " Open Sign-in details to view the new temporary password privately." : ""}`,
      undo_payload: signV2UndoPayload(secret, actor, "update_student", {
        student_id: sid,
        prev_full_name: String(d.full_name || ""),
        prev_class: String(d.student_class || ""),
        prev_specialisation: String(d.specialisation || "General"),
      }),
      refresh_hint: "students",
    };
  }

  if (actionType === "update_teacher") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, "update_teacher", undoPayload, h.ForbiddenError);
      const tid = h.requirePositiveInt(undoPayload.teacher_id, "teacher_id");
      const prevClasses = Array.isArray(undoPayload.prev_classes) ? undoPayload.prev_classes.map(String) : [];
      await sql`
        UPDATE portal_teachers
        SET full_name = ${String(undoPayload.prev_full_name || "")},
            primary_class = ${prevClasses[0] || ""},
            classes_json = ${JSON.stringify(prevClasses)}::jsonb,
            class_teacher_of = ${String(undoPayload.prev_form_class || "")},
            updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${tid}
      `;
      await h.audit(`Restored teacher #${tid} profile fields`);
      return { ok: true, message: "Restored teacher profile details.", refresh_hint: "teachers" };
    }
    const rows = params.teacher_id
      ? await sql`SELECT * FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${h.requirePositiveInt(params.teacher_id, "teacher_id")} LIMIT 1`
      : await sql`SELECT * FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid AND (full_name ILIKE ${`%${String(params.teacher_name || "").trim()}%`} OR username ILIKE ${`%${String(params.teacher_name || "").trim()}%`}) LIMIT 1`;
    if (!rows.length) throw new h.BadRequestError("Teacher was not found.");
    const d = rows[0] as Record<string, any>;
    const tid = Number(d.local_id);
    const prevClasses = Array.isArray(d.classes_json) ? d.classes_json.map(String) : [d.primary_class].filter(Boolean).map(String);
    const nextName = String(params.full_name || d.full_name || d.username || "").trim().slice(0, 120);
    const nextForm = params.class_teacher_of !== undefined ? String(params.class_teacher_of).trim().slice(0, 60) : String(d.class_teacher_of || "");
    const nextClasses = Array.isArray(params.teaching_classes)
      ? params.teaching_classes.map((c) => String(c || "").trim().slice(0, 50)).filter(Boolean)
      : typeof params.teaching_classes === "string" && params.teaching_classes.trim()
        ? params.teaching_classes.split(",").map((c) => c.trim().slice(0, 50)).filter(Boolean)
        : prevClasses;
    const resetPw = h.parseBool(params.reset_password, false);
    const tempPw = resetPw ? generateSecureTemporaryPassword() : "";
    let handover: Awaited<ReturnType<typeof createProtectedHandover>> | null = null;
    if (resetPw) {
      await sql`
        UPDATE portal_teachers
        SET full_name = ${nextName}, primary_class = ${nextClasses[0] || ""},
            classes_json = ${JSON.stringify(nextClasses)}::jsonb,
            class_teacher_of = ${nextForm}, password_hash = ${hashWerkzeugPassword(tempPw)}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${tid}
      `;
      handover = await createProtectedHandover({
        actor,
        operationId: `update_teacher_reset:${tid}:${Date.now()}`,
        accountKind: "teacher",
        accountLocalId: tid,
        username: String(d.username || ""),
        fullName: nextName,
        className: nextClasses[0] || "",
        policy: "auto",
        plaintextPassword: tempPw,
      });
    } else {
      await sql`
        UPDATE portal_teachers
        SET full_name = ${nextName}, primary_class = ${nextClasses[0] || ""},
            classes_json = ${JSON.stringify(nextClasses)}::jsonb,
            class_teacher_of = ${nextForm}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${tid}
      `;
    }
    await h.audit(`Updated teacher '${nextName}' (#${tid})${resetPw ? " + password reset" : ""}`);
    return {
      ok: true,
      status: "succeeded",
      teacher_id: tid,
      ...(handover
        ? {
            handover_id: handover.handover_id,
            handover_policy: handover.policy,
            handover_expires_at: handover.expires_at,
            handover_subject: {
              account_kind: "teacher" as const,
              username: String(d.username || ""),
              full_name: nextName,
              class_name: nextClasses[0] || "",
            },
          }
        : {}),
      message: `Updated teacher ${nextName}.${handover ? " Open Sign-in details to view the new temporary password privately." : ""}`,
      undo_payload: signV2UndoPayload(secret, actor, "update_teacher", {
        teacher_id: tid,
        prev_full_name: String(d.full_name || ""),
        prev_classes: prevClasses,
        prev_form_class: String(d.class_teacher_of || ""),
      }),
      refresh_hint: "teachers",
    };
  }

  if (actionType === "promote_students") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, "promote_students", undoPayload, h.ForbiddenError);
      const fromCls = String(undoPayload.from_class || "").trim();
      const prevStatus = String(undoPayload.prev_status || "approved").trim() || "approved";
      const sids = Array.isArray(undoPayload.student_ids)
        ? undoPayload.student_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
        : [];
      if (sids.length && fromCls) {
        await sql`
          UPDATE portal_students SET student_class = ${fromCls}, status = ${prevStatus}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${sids}::int[])
        `;
      }
      await h.audit(`Undid promoting ${sids.length} student(s) back to '${fromCls}'`);
      return { ok: true, message: `Restored ${sids.length} student(s) back to '${fromCls}'.`, refresh_hint: "students" };
    }

    let rawSids = Array.isArray(params.student_ids)
      ? params.student_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 200)
      : [];
    let fromCls = String(params.from_class || "").trim().slice(0, 60);
    let toCls = String(params.to_class || "").trim().slice(0, 60);
    const rawAction = String(params.action || "promote").trim().toLowerCase();
    const actionKind = rawAction === "retain" || rawAction === "graduate" ? rawAction : "promote";

    if ((params.student_id || params.student_name) && !rawSids.length) {
      const allStus = await h.getAccessibleStudents(actor);
      let found: Record<string, any> | undefined;
      if (params.student_id) {
        const sidReq = Number(params.student_id);
        if (!Number.isInteger(sidReq) || sidReq <= 0) throw new h.BadRequestError("Invalid student_id.");
        found = allStus.find((s) => Number(s.local_id ?? s.id) === sidReq);
      } else {
        const qStu = String(params.student_name || "").trim().toLowerCase();
        const exact = allStus.filter((s) => {
          const fn = String(s.full_name || "").trim().toLowerCase();
          const un = String(s.username || "").trim().toLowerCase();
          return qStu === fn || qStu === un;
        });
        if (exact.length) {
          found = exact[0];
        } else {
          const hits = allStus.filter((s) =>
            `${s.full_name || ""} ${s.username || ""}`.toLowerCase().includes(qStu)
          );
          if (hits.length === 1) {
            found = hits[0];
          } else if (hits.length > 1) {
            const names = hits.slice(0, 5).map((s) => String(s.full_name || s.username)).join(", ");
            throw new h.BadRequestError(`Multiple students match '${params.student_name}': ${names}. Specify the full name.`);
          }
        }
      }
      if (!found) throw new h.BadRequestError("Student not found in your accessible classes.");
      rawSids = [Number(found.local_id ?? found.id)];
      if (!fromCls) fromCls = String(found.student_class || found.class || "").trim().slice(0, 60);
    }

    if (actor.role === "teacher") {
      const tRows = (await sql`
        SELECT class_teacher_of FROM portal_teachers
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${actor.localId}
        LIMIT 1
      `) as Array<{ class_teacher_of?: string | null }>;
      const formCls = String(tRows[0]?.class_teacher_of || "").trim();
      if (!formCls) {
        throw new h.ForbiddenError(
          "You are not currently assigned as a Form/Class Teacher, so promoting students requires their Form Teacher or a School Administrator."
        );
      }
      if (!fromCls) fromCls = formCls;
      if (fromCls.toLowerCase() !== formCls.toLowerCase()) {
        throw new h.ForbiddenError(
          `You are the Form Teacher for '${formCls}', not '${fromCls}'. Only '${fromCls}'s Form Teacher or a School Administrator can promote these students.`
        );
      }
    }

    if (actionKind === "graduate") {
      toCls = "Graduated";
    } else if (actionKind === "retain") {
      toCls = fromCls;
    } else if (!toCls || ["next", "next class", "next level"].includes(toCls.toLowerCase())) {
      toCls = nextProgressionClass(fromCls);
    }

    if (!fromCls || !toCls) throw new h.BadRequestError("Specify both the student's current class and target next class.");
    if (actionKind === "promote" && fromCls.toLowerCase() === toCls.toLowerCase()) {
      throw new h.BadRequestError("from_class and to_class must be different classes.");
    }

    const candidates = rawSids.length
      ? ((await sql`
          SELECT local_id, full_name FROM portal_students
          WHERE school_id = ${actor.schoolId}::uuid AND LOWER(student_class) = LOWER(${fromCls})
            AND COALESCE(status, 'approved') = 'approved' AND local_id = ANY(${rawSids}::int[])
          LIMIT 200
        `) as Array<{ local_id: number; full_name: string }>)
      : ((await sql`
          SELECT local_id, full_name FROM portal_students
          WHERE school_id = ${actor.schoolId}::uuid AND LOWER(student_class) = LOWER(${fromCls})
            AND COALESCE(status, 'approved') = 'approved'
          LIMIT 200
        `) as Array<{ local_id: number; full_name: string }>);

    const movedIds = candidates.map((r) => Number(r.local_id));
    if (!movedIds.length) {
      return { ok: true, promoted_count: 0, message: `No approved students found in '${fromCls}'.`, refresh_hint: "students" };
    }

    if (actionKind === "graduate" || toCls.toLowerCase() === "graduated") {
      await sql`
        UPDATE portal_students SET student_class = 'Graduated', status = 'alumni', updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${movedIds}::int[])
      `;
    } else if (actionKind === "promote") {
      await sql`
        UPDATE portal_students SET student_class = ${toCls}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${movedIds}::int[])
      `;
    }

    const verb =
      actionKind === "graduate" || toCls.toLowerCase() === "graduated"
        ? "Graduated"
        : actionKind === "retain"
          ? "Retained"
          : "Promoted";
    const msgOut =
      candidates.length === 1
        ? verb === "Retained"
          ? `Retained **${candidates[0].full_name}** in '${fromCls}'.`
          : `${verb} **${candidates[0].full_name}** from '${fromCls}' to '${toCls}'.`
        : verb === "Retained"
          ? `Retained ${movedIds.length} student(s) in '${fromCls}'.`
          : `${verb} ${movedIds.length} student(s) from '${fromCls}' to '${toCls}'.`;
    await h.audit(msgOut.replace(/\*\*/g, ""));
    return {
      ok: true,
      promoted_count: movedIds.length,
      message: msgOut,
      undo_payload: signV2UndoPayload(secret, actor, "promote_students", {
        from_class: fromCls,
        to_class: toCls,
        student_ids: movedIds,
        prev_status: "approved",
      }),
      refresh_hint: "students",
    };
  }

  if (actionType === "update_school_settings") {
    const curRows = await sql`SELECT * FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`;
    if (!curRows.length) throw new h.BadRequestError("School settings row is not initialized yet.");
    const cur = curRows[0] as Record<string, any>;
    const normVis = (raw: unknown, fb: string) => {
      const v = String(raw ?? fb).trim().toLowerCase();
      if (v === "manual" || v === "hidden" || v === "withheld") return "withheld";
      return v === "immediate" ? "immediate" : fb;
    };

    if (undo) {
      verifyV2UndoPayload(secret, actor, "update_school_settings", undoPayload, h.ForbiddenError);
      await sql`
        UPDATE portal_school_settings
        SET school_name = ${String(undoPayload.school_name ?? cur.school_name ?? "")},
            current_term = ${String(undoPayload.current_term ?? cur.current_term ?? "")},
            academic_session = ${String(undoPayload.academic_session ?? cur.academic_session ?? "")},
            default_result_visibility = ${normVis(undoPayload.default_result_visibility, String(cur.default_result_visibility || "immediate"))},
            allow_teacher_release = ${h.parseBool(undoPayload.allow_teacher_release, cur.allow_teacher_release !== false)},
            allow_student_review = ${h.parseBool(undoPayload.allow_student_review, cur.allow_student_review !== false)},
            max_warnings = ${Math.max(1, Math.min(20, Number(undoPayload.max_warnings ?? cur.max_warnings ?? 5)))},
            updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid
      `;
      await h.audit("Restored previous school settings");
      return { ok: true, message: "Restored previous school settings.", refresh_hint: "settings" };
    }

    const nextName = params.school_name !== undefined ? String(params.school_name).trim().slice(0, 120) : String(cur.school_name || "");
    const nextTerm = params.current_term !== undefined ? String(params.current_term).trim().slice(0, 60) : String(cur.current_term || "");
    const nextSess = params.academic_session !== undefined ? String(params.academic_session).trim().slice(0, 40) : String(cur.academic_session || "");
    const nextVis = params.default_result_visibility !== undefined ? normVis(params.default_result_visibility, String(cur.default_result_visibility || "immediate")) : String(cur.default_result_visibility || "immediate");
    const nextAllowT = params.allow_teacher_release !== undefined ? h.parseBool(params.allow_teacher_release, true) : cur.allow_teacher_release !== false;
    const nextAllowS = params.allow_student_review !== undefined ? h.parseBool(params.allow_student_review, true) : cur.allow_student_review !== false;
    const nextWarn = params.max_warnings !== undefined ? Math.max(1, Math.min(20, Math.round(Number(params.max_warnings) || 5))) : Number(cur.max_warnings || 5);

    await sql`
      UPDATE portal_school_settings
      SET school_name = ${nextName}, current_term = ${nextTerm}, academic_session = ${nextSess},
          default_result_visibility = ${nextVis}, allow_teacher_release = ${nextAllowT},
          allow_student_review = ${nextAllowS}, max_warnings = ${nextWarn}, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid
    `;
    await h.audit("Updated school settings via Copilot");
    return {
      ok: true,
      message: `Updated school settings (${nextName || "School"}, ${nextTerm || "Term"}, visibility: ${nextVis}).`,
      undo_payload: signV2UndoPayload(secret, actor, "update_school_settings", {
        school_name: String(cur.school_name || ""),
        current_term: String(cur.current_term || ""),
        academic_session: String(cur.academic_session || ""),
        default_result_visibility: String(cur.default_result_visibility || "immediate"),
        allow_teacher_release: cur.allow_teacher_release !== false,
        allow_student_review: cur.allow_student_review !== false,
        max_warnings: Number(cur.max_warnings || 5),
      }),
      refresh_hint: "settings",
    };
  }

  if (actionType === "clear_warning_logs") {
    if (params.exam_id || params.exam_name) {
      const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name, "co_teacher");
      const del = (await sql`
        DELETE FROM portal_warning_logs WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${Number(ex.local_id)} RETURNING id
      `) as any[];
      await h.audit(`Cleared ${del.length} warning log(s) for '${ex.name}'`);
      return { ok: true, deleted_count: del.length, message: `Cleared ${del.length} warning log(s) for '${ex.name}'.`, refresh_hint: "logs" };
    }
    if (h.parseBool(params.all, false)) {
      if (actor.role !== "admin") {
        throw new h.ForbiddenError("Clearing all school warning logs requires School Administrator access.");
      }
      const del = (await sql`DELETE FROM portal_warning_logs WHERE school_id = ${actor.schoolId}::uuid RETURNING id`) as any[];
      await h.audit(`Cleared all ${del.length} warning log(s)`);
      return { ok: true, deleted_count: del.length, message: `Cleared ${del.length} warning log(s).`, refresh_hint: "logs" };
    }
    throw new h.BadRequestError("Specify exam_id/exam_name or all=true to clear warning logs.");
  }

  // ------------------------------------------------------------------
  // v2.16.0: Section Management (rename, update, delete)
  // ------------------------------------------------------------------
  const resolvePortalExamSection = async (eid: number, secIdVal: unknown, secNameVal: unknown) => {
    const secs = (await sql`
      SELECT local_id, section_name, section_order, questions_to_show, randomize, active
      FROM portal_exam_sections
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
      ORDER BY section_order ASC, local_id ASC
    `) as Array<Record<string, any>>;
    if (!secs.length) throw new h.BadRequestError("This exam does not have any sections yet.");
    if (secIdVal !== undefined && secIdVal !== null && secIdVal !== "") {
      const sid = h.requirePositiveInt(secIdVal, "section_id");
      const found = secs.find((s) => Number(s.local_id) === sid);
      if (!found) throw new h.BadRequestError(`Section #${sid} does not belong to this exam.`);
      return found;
    }
    const sn = String(secNameVal || "").trim().toLowerCase();
    if (sn) {
      const exact = secs.find((s) => String(s.section_name || "").trim().toLowerCase() === sn);
      if (exact) return exact;
      const partial = secs.find((s) => String(s.section_name || "").trim().toLowerCase().includes(sn));
      if (partial) return partial;
      const avail = secs.slice(0, 6).map((s) => String(s.section_name || "")).join(", ");
      throw new h.BadRequestError(`Section '${String(secNameVal)}' was not found. Available sections: ${avail}.`);
    }
    if (secs.length === 1) return secs[0];
    const avail = secs.slice(0, 6).map((s) => String(s.section_name || "")).join(", ");
    throw new h.BadRequestError(`Specify which section to update. Available sections: ${avail}.`);
  };

  if (actionType === "rename_exam_section") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, actionType, undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      const sid = h.requirePositiveInt(undoPayload.section_id, "section_id");
      const prevName = String(undoPayload.prev_name || "").trim();
      const ex = await h.resolvePortalExamForActor(actor, eid);
      await sql`
        UPDATE portal_exam_sections SET section_name = ${prevName}
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid} AND exam_local_id = ${eid}
      `;
      await sql`
        UPDATE portal_exams SET updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
      `;
      await h.audit(`Undid section rename in '${ex.name}' back to '${prevName}'`);
      return {
        ok: true,
        exam_id: eid,
        exam_name: String(ex.name || ""),
        updated_section_id: sid,
        updated_section_name: prevName,
        message: `Restored section name to '${prevName}' in '${ex.name}'.`,
        refresh_hint: "exams",
      };
    }
    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const sec = await resolvePortalExamSection(eid, params.section_id, params.section_name);
    const newName = String(params.new_name || "").trim().slice(0, 100);
    if (!newName) throw new h.BadRequestError("Provide a new section name.");
    const oldName = String(sec.section_name || "");
    const sid = Number(sec.local_id);
    const dupSec = (await sql`
      SELECT local_id FROM portal_exam_sections
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
        AND LOWER(section_name) = LOWER(${newName}) AND local_id <> ${sid}
      LIMIT 1
    `) as Array<Record<string, any>>;
    if (dupSec.length) {
      throw new h.BadRequestError(`Another section named '${newName}' already exists in '${ex.name}'.`);
    }
    await sql`
      UPDATE portal_exam_sections SET section_name = ${newName}
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid} AND exam_local_id = ${eid}
    `;
    await sql`
      UPDATE portal_exams SET updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
    `;
    await h.audit(`Renamed section '${oldName}' to '${newName}' in '${ex.name}' (#${eid})`);
    return {
      ok: true,
      exam_id: eid,
      exam_name: String(ex.name || ""),
      updated_section_id: sid,
      updated_section_name: newName,
      href: actor.role === "teacher" ? `/teacher/exam/${eid}/questions` : "/admin/exams-management",
      message: `Renamed section '${oldName}' to '${newName}' in '${ex.name}'.`,
      undo_payload: signV2UndoPayload(secret, actor, actionType, { exam_id: eid, section_id: sid, prev_name: oldName }),
      refresh_hint: "exams",
    };
  }

  if (actionType === "update_exam_section") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, actionType, undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      const sid = h.requirePositiveInt(undoPayload.section_id, "section_id");
      const ex = await h.resolvePortalExamForActor(actor, eid);
      const prevName = String(undoPayload.prev_name || "").trim().slice(0, 100);
      const prevOrder = undoPayload.prev_section_order !== undefined ? Number(undoPayload.prev_section_order) : null;
      if (prevName && prevOrder !== null) {
        await sql`
          UPDATE portal_exam_sections
          SET section_name = ${prevName},
              section_order = ${prevOrder},
              questions_to_show = ${Number(undoPayload.prev_questions_to_show ?? 0)},
              randomize = ${Boolean(undoPayload.prev_randomize)},
              active = ${undoPayload.prev_active !== false}
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid} AND exam_local_id = ${eid}
        `;
      } else {
        await sql`
          UPDATE portal_exam_sections
          SET questions_to_show = ${Number(undoPayload.prev_questions_to_show ?? 0)},
              randomize = ${Boolean(undoPayload.prev_randomize)},
              active = ${undoPayload.prev_active !== false}
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid} AND exam_local_id = ${eid}
        `;
      }
      await sql`
        UPDATE portal_exams SET updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
      `;
      await h.audit(`Restored section #${sid} settings in '${ex.name}'`);
      return { ok: true, exam_id: eid, exam_name: String(ex.name || ""), message: `Restored previous section settings in '${ex.name}'.`, refresh_hint: "exams" };
    }
    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const sec = await resolvePortalExamSection(eid, params.section_id, params.section_name);
    const sid = Number(sec.local_id);
    const prevName = String(sec.section_name || "").trim();
    const prevOrder = Number(sec.section_order || 1);
    const prevQts = Number(sec.questions_to_show || 0);
    const prevRand = Boolean(sec.randomize);
    const prevAct = sec.active !== false;
    const candName = String(params.new_name || "").trim().slice(0, 100);
    const nextName = candName || prevName;
    if (candName && candName.toLowerCase() !== prevName.toLowerCase()) {
      const dupSec = (await sql`
        SELECT local_id FROM portal_exam_sections
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
          AND LOWER(section_name) = LOWER(${candName}) AND local_id <> ${sid}
        LIMIT 1
      `) as Array<Record<string, any>>;
      if (dupSec.length) {
        throw new h.BadRequestError(`Another section named '${candName}' already exists in '${ex.name}'.`);
      }
    }
    const nextOrder =
      params.section_order !== undefined && params.section_order !== null && params.section_order !== ""
        ? Math.max(1, Math.min(100, Math.round(Number(params.section_order))))
        : prevOrder;
    const nextQts = params.questions_to_show !== undefined && params.questions_to_show !== null && params.questions_to_show !== ""
      ? Math.max(0, Math.min(500, Math.round(Number(params.questions_to_show))))
      : prevQts;
    const nextRand = params.randomize !== undefined ? h.parseBool(params.randomize, prevRand) : prevRand;
    const nextAct = params.active !== undefined ? h.parseBool(params.active, prevAct) : prevAct;
    await sql`
      UPDATE portal_exam_sections
      SET section_name = ${nextName}, section_order = ${nextOrder}, questions_to_show = ${nextQts}, randomize = ${nextRand}, active = ${nextAct}
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid} AND exam_local_id = ${eid}
    `;
    await sql`
      UPDATE portal_exams SET updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
    `;
    await h.audit(`Updated section '${nextName}' in '${ex.name}' (#${eid})`);
    return {
      ok: true,
      exam_id: eid,
      exam_name: String(ex.name || ""),
      updated_section_id: sid,
      updated_section_name: nextName,
      message: `Updated section '${nextName}' in '${ex.name}' (show: ${nextQts || "all"}, randomize: ${nextRand ? "on" : "off"}).`,
      undo_payload: signV2UndoPayload(secret, actor, actionType, {
        exam_id: eid,
        section_id: sid,
        prev_name: prevName,
        prev_section_order: prevOrder,
        prev_questions_to_show: prevQts,
        prev_randomize: prevRand,
        prev_active: prevAct,
      }),
      refresh_hint: "exams",
    };
  }

  if (actionType === "delete_exam_section") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, actionType, undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      const ex = await h.resolvePortalExamForActor(actor, eid);
      const maxSec = await sql`
        SELECT GREATEST(300000, COALESCE(MAX(local_id), 300000))::int AS m
        FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid
      `;
      const restoredSid = Number(maxSec[0]?.m || 300000) + 1;
      const sname = String(undoPayload.section_name || "Restored Section").slice(0, 100);
      await sql`
        INSERT INTO portal_exam_sections (school_id, local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active)
        VALUES (
          ${actor.schoolId}::uuid, ${restoredSid}, ${eid}, ${sname},
          ${Number(undoPayload.section_order || 1)}, ${Number(undoPayload.questions_to_show || 0)},
          ${Boolean(undoPayload.randomize)}, ${undoPayload.active !== false}
        )
      `;
      await sql`
        UPDATE portal_exams SET updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
      `;
      await h.audit(`Restored deleted empty section '${sname}' in '${ex.name}'`);
      return { ok: true, exam_id: eid, exam_name: String(ex.name || ""), message: `Restored section '${sname}' in '${ex.name}'.`, refresh_hint: "exams" };
    }
    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const allSecs = (await sql`
      SELECT local_id FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
    `) as Array<Record<string, any>>;
    if (allSecs.length <= 1) {
      throw new h.BadRequestError(`Cannot delete the only section of '${ex.name}'. Rename it instead or add another section first.`);
    }
    const attRows = (await sql`
      SELECT COUNT(*)::int AS cnt FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
    `) as Array<Record<string, any>>;
    if (Number(attRows[0]?.cnt || 0) > 0) {
      throw new h.BadRequestError(`Cannot delete sections from '${ex.name}' because student attempt(s) already exist.`);
    }
    const sec = await resolvePortalExamSection(eid, params.section_id, params.section_name);
    const sid = Number(sec.local_id);
    const qRows = (await sql`
      SELECT COUNT(*)::int AS cnt FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND section_local_id = ${sid}
    `) as Array<Record<string, any>>;
    const qCnt = Number(qRows[0]?.cnt || 0);
    const forceDel = h.parseBool(params.force_delete_questions, false);
    if (qCnt > 0 && !forceDel) {
      throw new h.BadRequestError(`Section '${sec.section_name}' still has ${qCnt} question(s). Confirm with force_delete_questions=true or move them first.`);
    }
    if (qCnt > 0) {
      await sql`DELETE FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND section_local_id = ${sid}`;
    }
    await sql`DELETE FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid} AND exam_local_id = ${eid}`;
    await h.audit(`Deleted section '${sec.section_name}' from '${ex.name}' (${qCnt} question(s) removed)`);
    const out: Record<string, unknown> = {
      ok: true,
      exam_id: eid,
      exam_name: String(ex.name || ""),
      deleted_section_id: sid,
      deleted_questions: qCnt,
      message: `Deleted section '${sec.section_name}' from '${ex.name}'.`,
      refresh_hint: "exams",
    };
    if (qCnt === 0) {
      out.undo_payload = signV2UndoPayload(secret, actor, actionType, {
        exam_id: eid,
        section_name: String(sec.section_name || ""),
        section_order: Number(sec.section_order || 1),
        questions_to_show: Number(sec.questions_to_show || 0),
        randomize: Boolean(sec.randomize),
        active: sec.active !== false,
      });
    }
    return out;
  }

  // ------------------------------------------------------------------
  // v2.16.0: Bulk Question Bank Maintenance (with Snapshot Undo)
  // ------------------------------------------------------------------
  if (actionType === "bulk_edit_exam_questions") {
    const { savePortalUndoSnapshot, consumePortalUndoSnapshot } = await import("./copilot-memory");
    if (undo) {
      verifyV2UndoPayload(secret, actor, actionType, undoPayload, h.ForbiddenError);
      const snapId = String(undoPayload.snapshot_id || "").trim();
      if (!snapId) throw new h.ForbiddenError("Missing undo snapshot reference.");
      const snap = await consumePortalUndoSnapshot(actor, snapId, actionType);
      if (!snap) throw new h.ForbiddenError("This undo snapshot has expired or was already used.");
      const eid = h.requirePositiveInt(snap.exam_id, "exam_id");
      const ex = await h.resolvePortalExamForActor(actor, eid);
      const op = String(snap.operation || "");
      const rowsSnap = Array.isArray(snap.rows) ? (snap.rows as Array<Record<string, any>>) : [];
      let restored = 0;
      if (op === "remove_duplicates") {
        const maxQ = await sql`
          SELECT GREATEST(500000, COALESCE(MAX(local_id), 500000))::int AS max_id
          FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid
        `;
        let nextId = Number(maxQ[0]?.max_id || 500000);
        for (const r of rowsSnap) {
          nextId += 1;
          await sql`
            INSERT INTO portal_questions (
              school_id, local_id, exam_local_id, section_local_id,
              question, option1, option2, option3, option4,
              answer, explanation, image_data, display_order, mandatory, created_online, updated_at
            ) VALUES (
              ${actor.schoolId}::uuid, ${nextId}, ${eid}, ${r.section_local_id ? Number(r.section_local_id) : null},
              ${String(r.question || "")}, ${String(r.option1 || "")}, ${String(r.option2 || "")},
              ${String(r.option3 || "")}, ${String(r.option4 || "")}, ${String(r.answer || "")},
              ${String(r.explanation || "")}, ${String(r.image_data || "")},
              ${Number(r.display_order || restored + 1)}, ${Boolean(r.mandatory)}, TRUE, NOW()
            )
          `;
          restored += 1;
        }
      } else {
        for (const r of rowsSnap) {
          if (!r || !r.local_id) continue;
          await sql`
            UPDATE portal_questions
            SET question = ${String(r.question ?? "")},
                option1 = ${String(r.option1 ?? "")},
                option2 = ${String(r.option2 ?? "")},
                option3 = ${String(r.option3 ?? "")},
                option4 = ${String(r.option4 ?? "")},
                answer = ${String(r.answer ?? "")},
                explanation = ${String(r.explanation ?? "")},
                mandatory = ${Boolean(r.mandatory)},
                updated_at = NOW()
            WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(r.local_id)} AND exam_local_id = ${eid}
          `;
          restored += 1;
        }
      }
      await h.audit(`Undid bulk question operation (${op}) on '${ex.name}' (${restored} restored)`);
      return {
        ok: true,
        exam_id: eid,
        exam_name: String(ex.name || ""),
        restored_count: restored,
        message: `Restored ${restored} question(s) in '${ex.name}'.`,
        refresh_hint: "questions",
      };
    }

    const op = String(params.operation || "").trim().toLowerCase();
    const validOps = new Set(["remove_explanations", "shuffle_options", "strip_numbering", "mark_mandatory", "unmark_mandatory", "remove_duplicates"]);
    if (!validOps.has(op)) throw new h.BadRequestError("Specify a valid operation (remove_explanations, shuffle_options, strip_numbering, mark_mandatory, unmark_mandatory, remove_duplicates).");
    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    let secFilterId: number | null = null;
    if (params.section_id || params.section_name) {
      const sec = await resolvePortalExamSection(eid, params.section_id, params.section_name);
      secFilterId = Number(sec.local_id);
    }
    const qRows = (secFilterId
      ? await sql`
          SELECT local_id, section_local_id, question, option1, option2, option3, option4, answer, explanation, image_data, display_order, mandatory
          FROM portal_questions
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND section_local_id = ${secFilterId}
          ORDER BY display_order ASC, local_id ASC
        `
      : await sql`
          SELECT local_id, section_local_id, question, option1, option2, option3, option4, answer, explanation, image_data, display_order, mandatory
          FROM portal_questions
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
          ORDER BY display_order ASC, local_id ASC
        `) as Array<Record<string, any>>;

    const pickLightSnap = (r: Record<string, any>) => ({
      local_id: Number(r.local_id),
      question: String(r.question || ""),
      option1: String(r.option1 || ""),
      option2: String(r.option2 || ""),
      option3: String(r.option3 || ""),
      option4: String(r.option4 || ""),
      answer: String(r.answer || ""),
      explanation: String(r.explanation || ""),
      mandatory: Boolean(r.mandatory),
    });

    const snapRows: Array<Record<string, any>> = [];
    let affected = 0;

    if (op === "remove_explanations") {
      for (const r of qRows) {
        const exp = String(r.explanation || "");
        if (!exp.trim()) continue;
        snapRows.push(pickLightSnap(r));
        await sql`
          UPDATE portal_questions SET explanation = '', updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(r.local_id)} AND exam_local_id = ${eid}
        `;
        affected += 1;
      }
    } else if (op === "strip_numbering") {
      for (const r of qRows) {
        const orig = String(r.question || "");
        const cleaned = orig.replace(/^\s*(?:Q(?:uestion)?\s*)?\d{1,3}\s*[.)\]:-]\s+/i, "").trim();
        if (!cleaned || cleaned === orig) continue;
        snapRows.push(pickLightSnap(r));
        await sql`
          UPDATE portal_questions SET question = ${cleaned}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(r.local_id)} AND exam_local_id = ${eid}
        `;
        affected += 1;
      }
    } else if (op === "shuffle_options") {
      for (const r of qRows) {
        const resShuf = shuffleOptionsPreservingAnswer({
          option1: String(r.option1 || ""),
          option2: String(r.option2 || ""),
          option3: String(r.option3 || ""),
          option4: String(r.option4 || ""),
          answer: String(r.answer || ""),
        });
        if (!resShuf.changed) continue;
        snapRows.push(pickLightSnap(r));
        await sql`
          UPDATE portal_questions
          SET option1 = ${resShuf.option1}, option2 = ${resShuf.option2}, option3 = ${resShuf.option3}, option4 = ${resShuf.option4}, answer = ${resShuf.answer}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(r.local_id)} AND exam_local_id = ${eid}
        `;
        affected += 1;
      }
    } else if (op === "mark_mandatory" || op === "unmark_mandatory") {
      const targetVal = op === "mark_mandatory";
      for (const r of qRows) {
        if (Boolean(r.mandatory) === targetVal) continue;
        snapRows.push(pickLightSnap(r));
        await sql`
          UPDATE portal_questions SET mandatory = ${targetVal}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(r.local_id)} AND exam_local_id = ${eid}
        `;
        affected += 1;
      }
    } else if (op === "remove_duplicates") {
      const seen = new Set<string>();
      for (const r of qRows) {
        const key = String(r.question || "").trim().toLowerCase().replace(/\s+/g, " ");
        if (!key) continue;
        if (seen.has(key)) {
          snapRows.push(r);
          await sql`
            DELETE FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(r.local_id)} AND exam_local_id = ${eid}
          `;
          affected += 1;
        } else {
          seen.add(key);
        }
      }
    }

    if (affected === 0) {
      return {
        ok: true,
        exam_id: eid,
        exam_name: String(ex.name || ""),
        affected_count: 0,
        message: `No questions in '${ex.name}' needed changes for '${op.replace(/_/g, " ")}'.`,
        refresh_hint: "questions",
      };
    }

    const snapId = await savePortalUndoSnapshot(actor, actionType, { exam_id: eid, operation: op, rows: snapRows });
    await h.audit(`Bulk question edit (${op}) affected ${affected} question(s) in '${ex.name}' (#${eid})`);
    return {
      ok: true,
      exam_id: eid,
      exam_name: String(ex.name || ""),
      affected_count: affected,
      href: actor.role === "teacher" ? `/teacher/exam/${eid}/questions` : "/admin/exams-management",
      message: `Updated ${affected} question(s) in '${ex.name}' (${op.replace(/_/g, " ")}).`,
      undo_payload: signV2UndoPayload(secret, actor, actionType, { snapshot_id: snapId, exam_id: eid, operation: op, count: affected }),
      refresh_hint: "questions",
    };
  }

  // ------------------------------------------------------------------
  // v2.16.0: Admin-only Student & Teacher Deletion
  // ------------------------------------------------------------------
  const resolveUniquePortalPerson = async (
    kind: "student" | "teacher",
    pid: unknown,
    uname: unknown,
    nameQ: unknown
  ): Promise<Record<string, any> | undefined> => {
    const labelPlural = kind === "student" ? "students" : "teachers";
    if (pid) {
      const idNum = h.requirePositiveInt(pid, `${kind}_id`);
      const rows = (kind === "student"
        ? await sql`SELECT local_id, full_name, username FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${idNum} LIMIT 1`
        : await sql`SELECT local_id, full_name, username FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${idNum} LIMIT 1`) as Array<Record<string, any>>;
      return rows[0];
    }
    const uClean = String(uname || "").trim();
    if (uClean) {
      const rows = (kind === "student"
        ? await sql`SELECT local_id, full_name, username FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND LOWER(username) = LOWER(${uClean}) LIMIT 1`
        : await sql`SELECT local_id, full_name, username FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid AND LOWER(username) = LOWER(${uClean}) LIMIT 1`) as Array<Record<string, any>>;
      return rows[0];
    }
    const nClean = String(nameQ || "").trim();
    if (!nClean) return undefined;
    const exact = (kind === "student"
      ? await sql`SELECT local_id, full_name, username FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND LOWER(full_name) = LOWER(${nClean})`
      : await sql`SELECT local_id, full_name, username FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid AND LOWER(full_name) = LOWER(${nClean})`) as Array<Record<string, any>>;
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) {
      const cands = exact.slice(0, 5).map((r) => `${r.full_name} (@${r.username}, #${r.local_id})`).join(", ");
      throw new h.BadRequestError(`Multiple ${labelPlural} match '${nClean}': ${cands}. Specify the exact username or ID.`);
    }
    const q = `%${nClean}%`;
    const partial = (kind === "student"
      ? await sql`SELECT local_id, full_name, username FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND (full_name ILIKE ${q} OR LOWER(username) = LOWER(${nClean})) LIMIT 6`
      : await sql`SELECT local_id, full_name, username FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid AND (full_name ILIKE ${q} OR LOWER(username) = LOWER(${nClean})) LIMIT 6`) as Array<Record<string, any>>;
    if (partial.length === 1) return partial[0];
    if (partial.length > 1) {
      const cands = partial.slice(0, 5).map((r) => `${r.full_name} (@${r.username}, #${r.local_id})`).join(", ");
      throw new h.BadRequestError(`Multiple ${labelPlural} match '${nClean}': ${cands}. Specify the exact username or ID.`);
    }
    return undefined;
  };

  if (actionType === "delete_student") {
    if (actor.role !== "admin") throw new h.ForbiddenError("Deleting student accounts requires School Administrator access.");
    const stuRow = await resolveUniquePortalPerson("student", params.student_id, params.username, params.student_name);
    if (!stuRow) throw new h.BadRequestError("Student was not found.");
    const sid = Number(stuRow.local_id);
    const attRows = (await sql`
      SELECT COUNT(*)::int AS cnt FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND student_local_id = ${sid}
    `) as Array<Record<string, any>>;
    const attCnt = Number(attRows[0]?.cnt || 0);
    if (attCnt > 0) {
      throw new h.BadRequestError(
        `Cannot delete '${stuRow.full_name}' via Copilot because ${attCnt} recorded exam attempt(s) exist. Manage this account from /admin/students instead.`
      );
    }
    await sql`DELETE FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}`;
    await h.audit(`Deleted student '${stuRow.full_name}' (#${sid})`);
    return {
      ok: true,
      deleted_student_id: sid,
      message: `Deleted student '${stuRow.full_name}' (0 exam attempts).`,
      refresh_hint: "students",
    };
  }

  if (actionType === "delete_teacher") {
    if (actor.role !== "admin") throw new h.ForbiddenError("Deleting teacher accounts requires School Administrator access.");
    const tcRow = await resolveUniquePortalPerson("teacher", params.teacher_id, params.username, params.teacher_name);
    if (!tcRow) throw new h.BadRequestError("Teacher was not found.");
    const tid = Number(tcRow.local_id);
    const owned = (await sql`
      SELECT local_id FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid AND teacher_local_id = ${tid}
    `) as Array<Record<string, any>>;
    const ownedIds = owned.map((r) => Number(r.local_id));
    if (ownedIds.length) {
      const liveRows = (await sql`
        SELECT COUNT(*)::int AS cnt FROM portal_attempts
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${ownedIds}::int[])
          AND submitted = FALSE AND status = 'in_progress'
      `) as Array<Record<string, any>>;
      const liveCnt = Number(liveRows[0]?.cnt || 0);
      if (liveCnt > 0) {
        throw new h.BadRequestError(`Cannot delete '${tcRow.full_name}' while ${liveCnt} live exam attempt(s) are active on their exams.`);
      }
    }
    let reassignId: number | null = null;
    if (params.reassign_to_teacher_id || params.reassign_to_teacher_name) {
      const rtRow = await resolveUniquePortalPerson("teacher", params.reassign_to_teacher_id, undefined, params.reassign_to_teacher_name);
      if (!rtRow) throw new h.BadRequestError("Reassignment target teacher was not found.");
      if (Number(rtRow.local_id) === tid) throw new h.BadRequestError("Cannot reassign exams to the teacher being deleted.");
      reassignId = Number(rtRow.local_id);
      await sql`
        UPDATE portal_exams SET teacher_local_id = ${reassignId}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND teacher_local_id = ${tid}
      `;
    } else {
      await sql`
        UPDATE portal_exams SET teacher_local_id = NULL, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND teacher_local_id = ${tid}
      `;
    }
    await sql`DELETE FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${tid}`;
    await h.audit(`Deleted teacher '${tcRow.full_name}' (#${tid}); exams ${reassignId ? `reassigned to #${reassignId}` : "unlinked to NULL"}`);
    return {
      ok: true,
      deleted_teacher_id: tid,
      reassigned_exam_count: ownedIds.length,
      message: reassignId
        ? `Deleted teacher '${tcRow.full_name}' and reassigned ${ownedIds.length} exam(s).`
        : `Deleted teacher '${tcRow.full_name}' and preserved ${ownedIds.length} exam(s) under School Admin ownership.`,
      refresh_hint: "teachers",
    };
  }

  if (actionType === "create_question_group") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, actionType, undoPayload, h.ForbiddenError);
      const gid = h.requirePositiveInt(undoPayload.group_id, "group_id");
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      await h.resolvePortalExamForActor(actor, eid);
      const prevLinks = Array.isArray(undoPayload.prev_links) ? (undoPayload.prev_links as Array<Record<string, any>>) : [];
      for (const lnk of prevLinks.slice(0, 100)) {
        const qid = h.requirePositiveInt(lnk.question_id, "question_id");
        const prevG = lnk.prev_group_id ?? null;
        await sql`
          UPDATE portal_questions SET group_local_id = ${prevG}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid}
        `;
      }
      await sql`
        UPDATE portal_questions SET group_local_id = NULL, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND group_local_id = ${gid}
      `;
      await sql`DELETE FROM portal_exam_groups WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${gid}`;
      await h.audit(`Undid question group #${gid} in exam #${eid}`);
      return { ok: true, message: "Removed question group and unlinked its questions.", refresh_hint: "questions" };
    }

    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const ename = String(ex.name || `Exam #${eid}`);
    let sec: Record<string, any> | null = null;
    if (params.section_id) {
      const sidQ = h.requirePositiveInt(params.section_id, "section_id");
      const sr = (await sql`SELECT local_id, section_name FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${sidQ} LIMIT 1`) as Array<Record<string, any>>;
      sec = sr[0] || null;
    } else if (params.section_name) {
      const snQ = String(params.section_name || "").trim().toLowerCase();
      const srs = (await sql`SELECT local_id, section_name FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} ORDER BY section_order ASC, local_id ASC`) as Array<Record<string, any>>;
      sec = srs.find((s) => String(s.section_name || "").trim().toLowerCase() === snQ) || null;
    } else {
      const sr = (await sql`SELECT local_id, section_name FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} ORDER BY section_order ASC, local_id ASC LIMIT 1`) as Array<Record<string, any>>;
      sec = sr[0] || null;
    }
    if (!sec) throw new h.BadRequestError(`Could not find target section inside '${ename}'.`);
    const sid = Number(sec.local_id);
    const sname = String(sec.section_name || "Section A");

    const gname = String(params.group_name || "").trim().slice(0, 140);
    if (!gname) throw new h.BadRequestError("Provide a group_name for the comprehension passage or question group.");
    const gtype = normalizeQuestionGroupType(params.group_type || "comprehension");
    const gcontent = String(params.group_content || "").trim().slice(0, 8000);
    const ginstr = String(params.instruction_text || "").trim().slice(0, 1000);

    const maxG = await sql`
      SELECT GREATEST(400000, COALESCE(MAX(local_id), 400000))::int AS max_id,
             COALESCE(MAX(display_order), 0)::int AS max_ord
      FROM portal_exam_groups WHERE school_id = ${actor.schoolId}::uuid
    `;
    const gid = Number(maxG[0]?.max_id || 400000) + 1;
    const gord = Number(maxG[0]?.max_ord || 0) + 1;

    await sql`
      INSERT INTO portal_exam_groups (school_id, local_id, exam_local_id, section_local_id, group_name, group_type, group_content, instruction_text, display_order)
      VALUES (${actor.schoolId}::uuid, ${gid}, ${eid}, ${sid}, ${gname}, ${gtype}, ${gcontent}, ${ginstr}, ${gord})
    `;

    const rawQids = Array.isArray(params.question_ids) ? params.question_ids : [];
    const prevLinks: Array<{ question_id: number; prev_group_id: number | null }> = [];
    let linkedCnt = 0;
    for (const rqid of rawQids.slice(0, 100)) {
      const qid = h.requirePositiveInt(rqid, "question_id");
      const qr = (await sql`
        SELECT local_id, group_local_id FROM portal_questions
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid} LIMIT 1
      `) as Array<Record<string, any>>;
      if (!qr.length) continue;
      prevLinks.push({ question_id: qid, prev_group_id: qr[0].group_local_id ?? null });
      await sql`
        UPDATE portal_questions SET group_local_id = ${gid}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid}
      `;
      linkedCnt += 1;
    }

    await h.audit(`Created ${gtype} group '${gname}' (#${gid}) in '${ename}' (linked ${linkedCnt} question(s))`);
    return {
      ok: true,
      exam_id: eid,
      exam_name: ename,
      section_id: sid,
      section_name: sname,
      created_group_id: gid,
      group_name: gname,
      group_type: gtype,
      linked_count: linkedCnt,
      message: `Created ${gtype} group '${gname}' in '${ename}' (${sname})${linkedCnt ? ` and linked ${linkedCnt} question(s).` : "."}`,
      undo_payload: signV2UndoPayload(secret, actor, actionType, { exam_id: eid, group_id: gid, prev_links: prevLinks }),
      refresh_hint: "questions",
    };
  }

  if (actionType === "move_questions_between_sections") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, actionType, undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      await h.resolvePortalExamForActor(actor, eid);
      const prevSections = Array.isArray(undoPayload.prev_sections) ? (undoPayload.prev_sections as Array<Record<string, any>>) : [];
      let restored = 0;
      for (const it of prevSections.slice(0, 100)) {
        const qid = h.requirePositiveInt(it.question_id, "question_id");
        const prevSid = h.requirePositiveInt(it.prev_section_id, "prev_section_id");
        await sql`
          UPDATE portal_questions SET section_local_id = ${prevSid}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid}
        `;
        restored += 1;
      }
      await h.audit(`Undid moving ${restored} question(s) in exam #${eid}`);
      return { ok: true, restored_count: restored, message: `Moved ${restored} question(s) back to their original section(s).`, refresh_hint: "questions" };
    }

    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const ename = String(ex.name || `Exam #${eid}`);
    let targetSec: Record<string, any> | null = null;
    if (params.target_section_id) {
      const tsid = h.requirePositiveInt(params.target_section_id, "target_section_id");
      const sr = (await sql`SELECT local_id, section_name FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${tsid} LIMIT 1`) as Array<Record<string, any>>;
      targetSec = sr[0] || null;
    } else if (params.target_section_name) {
      const tsn = String(params.target_section_name || "").trim().toLowerCase();
      const srs = (await sql`SELECT local_id, section_name FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`) as Array<Record<string, any>>;
      targetSec = srs.find((s) => String(s.section_name || "").trim().toLowerCase() === tsn) || null;
    }
    if (!targetSec) throw new h.BadRequestError(`Target section not found inside '${ename}'.`);
    const destSid = Number(targetSec.local_id);
    const destSname = String(targetSec.section_name || "Section");

    const rawQids = Array.isArray(params.question_ids) ? params.question_ids : [];
    if (!rawQids.length) throw new h.BadRequestError("Specify at least one question_id to move.");
    const prevSections: Array<{ question_id: number; prev_section_id: number }> = [];
    let moved = 0;
    for (const rqid of rawQids.slice(0, 100)) {
      const qid = h.requirePositiveInt(rqid, "question_id");
      const qr = (await sql`SELECT local_id, section_local_id FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid} LIMIT 1`) as Array<Record<string, any>>;
      if (!qr.length) continue;
      const prevSid = Number(qr[0].section_local_id || 0);
      if (prevSid === destSid) continue;
      prevSections.push({ question_id: qid, prev_section_id: prevSid });
      await sql`UPDATE portal_questions SET section_local_id = ${destSid}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid}`;
      moved += 1;
    }
    if (!moved) throw new h.BadRequestError("No matching questions needed to be moved to that section.");
    await h.audit(`Moved ${moved} question(s) to '${destSname}' in '${ename}' (#${eid})`);
    return {
      ok: true,
      exam_id: eid,
      exam_name: ename,
      section_id: destSid,
      section_name: destSname,
      moved_count: moved,
      message: `Moved ${moved} question(s) to '${destSname}' in '${ename}'.`,
      undo_payload: signV2UndoPayload(secret, actor, actionType, { exam_id: eid, prev_sections: prevSections }),
      refresh_hint: "questions",
    };
  }

  if (actionType === "delete_exam_questions") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, actionType, undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      const snapId = String(undoPayload.snapshot_id || "").trim();
      const ex = await h.resolvePortalExamForActor(actor, eid);
      const snap = snapId ? await consumePortalUndoSnapshot(actor, snapId, actionType) : null;
      const rowsToRestore = Array.isArray((snap as any)?.rows) ? ((snap as any).rows as Array<Record<string, any>>) : [];
      if (!rowsToRestore.length) throw new h.BadRequestError("Undo snapshot expired or was already restored.");
      for (const r of rowsToRestore) {
        await sql`
          INSERT INTO portal_questions (
            school_id, local_id, exam_local_id, section_local_id, group_local_id,
            question, option1, option2, option3, option4, answer, explanation, image_data, display_order, mandatory, created_online, updated_at
          ) VALUES (
            ${actor.schoolId}::uuid, ${Number(r.local_id)}, ${eid}, ${r.section_local_id ?? null}, ${r.group_local_id ?? null},
            ${String(r.question || "")}, ${String(r.option1 || "")}, ${String(r.option2 || "")}, ${String(r.option3 || "")}, ${String(r.option4 || "")},
            ${String(r.answer || "")}, ${String(r.explanation || "")}, ${String(r.image_data || "")}, ${Number(r.display_order || 0)}, ${Boolean(r.mandatory)}, TRUE, NOW()
          ) ON CONFLICT (school_id, local_id) DO NOTHING
        `;
      }
      await h.audit(`Restored ${rowsToRestore.length} deleted question(s) into '${ex.name}' (#${eid})`);
      return {
        ok: true,
        exam_id: eid,
        exam_name: String(ex.name || ""),
        restored_count: rowsToRestore.length,
        message: `Restored ${rowsToRestore.length} deleted question(s) into '${ex.name}'.`,
        refresh_hint: "questions",
      };
    }

    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const ename = String(ex.name || `Exam #${eid}`);
    // Builder Check #2: strictly block if ANY attempt (live OR completed) exists!
    const attCntRows = await sql`SELECT COUNT(*)::int AS cnt FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
    const attCnt = Number(attCntRows[0]?.cnt || 0);
    if (attCnt > 0) {
      throw new h.BadRequestError(
        `Cannot delete questions from '${ename}' because ${attCnt} student attempt(s) already exist. Duplicate the exam instead to edit a clean copy.`
      );
    }
    const rawQids = Array.isArray(params.question_ids) ? params.question_ids : [];
    const qids = rawQids.slice(0, 100).map((x) => h.requirePositiveInt(x, "question_id"));
    if (!qids.length) throw new h.BadRequestError("Specify at least one question_id to delete.");
    const rows = (await sql`
      SELECT * FROM portal_questions
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ANY(${qids}::int[])
    `) as Array<Record<string, any>>;
    if (!rows.length) throw new h.BadRequestError(`None of those question IDs belong to '${ename}'.`);
    const delIds = rows.map((r) => Number(r.local_id));
    const snapId = await savePortalUndoSnapshot(actor, actionType, { exam_id: eid, rows });
    await sql`DELETE FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ANY(${delIds}::int[])`;
    await h.audit(`Deleted ${delIds.length} question(s) from un-attempted exam '${ename}' (#${eid})`);
    return {
      ok: true,
      exam_id: eid,
      exam_name: ename,
      deleted_count: delIds.length,
      message: `Deleted ${delIds.length} question(s) from '${ename}'. You can Undo within 30 minutes.`,
      undo_payload: signV2UndoPayload(secret, actor, actionType, { exam_id: eid, snapshot_id: snapId, count: delIds.length }),
      refresh_hint: "questions",
    };
  }

  if (actionType === "update_grading_scale") {
    if (actor.role !== "admin") {
      throw new h.ForbiddenError("Updating grading scales requires School Administrator access.");
    }
    if (undo) {
      verifyV2UndoPayload(secret, actor, actionType, undoPayload, h.ForbiddenError);
      const snapId = String(undoPayload.snapshot_id || "").trim();
      const snap = snapId ? await consumePortalUndoSnapshot(actor, snapId, actionType) : null;
      const prevRules = Array.isArray((snap as any)?.prev_rules) ? (snap as any).prev_rules : [];
      await sql`
        UPDATE portal_school_settings
        SET grading_rules_json = ${JSON.stringify(prevRules)}::jsonb, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid
      `;
      await h.audit("Undid grading scale update on Online Cloud Portal");
      return { ok: true, message: "Restored the previous active school grading scale.", refresh_hint: "settings" };
    }

    const presetKey = String(params.preset || "").trim().toLowerCase().replace(/-/g, "_");
    let schemeName = String(params.scheme_name || "Custom Grading Scale").trim().slice(0, 100);
    let rawRules: unknown = params.rules;
    if (presetKey) {
      const preset = GRADING_SCALE_PRESETS[presetKey];
      if (!preset) throw new h.BadRequestError(`Unknown grading preset '${presetKey}'. Choose one of: waec, standard_af, igcse.`);
      schemeName = String(params.scheme_name || preset.name).trim().slice(0, 100);
      rawRules = preset.rules;
    }
    const val = validateGradingRulesContiguous(rawRules);
    if (!val.ok) throw new h.BadRequestError(val.message);

    const prevRows = (await sql`SELECT grading_rules_json FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`) as Array<Record<string, any>>;
    const prevRules = Array.isArray(prevRows[0]?.grading_rules_json) ? prevRows[0].grading_rules_json : [];
    const snapId = await savePortalUndoSnapshot(actor, actionType, { prev_rules: prevRules });
    await sql`
      UPDATE portal_school_settings
      SET grading_rules_json = ${JSON.stringify(val.rules)}::jsonb, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid
    `;
    await h.audit(`Updated active school grading scale to '${schemeName}' (future attempts only)`);
    return {
      ok: true,
      scheme_name: schemeName,
      tier_count: val.rules.length,
      message: `Switched active grading scale to '${schemeName}' (${val.rules.length} tiers). Applies to future exam attempts only.`,
      undo_payload: signV2UndoPayload(secret, actor, actionType, { snapshot_id: snapId }),
      refresh_hint: "settings",
    };
  }

  if (actionType === "attach_question_diagram") {
    if (undo) {
      verifyV2UndoPayload(secret, actor, actionType, undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      const qid = h.requirePositiveInt(undoPayload.question_id, "question_id");
      const snapId = String(undoPayload.snapshot_id || "").trim();
      await h.resolvePortalExamForActor(actor, eid);
      const snap = snapId ? await consumePortalUndoSnapshot(actor, snapId, actionType) : null;
      const prevImageData = String((snap as any)?.prev_image_data || "");
      await sql`
        UPDATE portal_questions SET image_data = ${prevImageData}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid}
      `;
      await h.audit(`Undid diagram attachment on question #${qid} in exam #${eid}`);
      return { ok: true, message: `Restored previous image on question #${qid}.`, refresh_hint: "questions" };
    }

    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const ename = String(ex.name || `Exam #${eid}`);
    const qid = h.requirePositiveInt(params.question_id, "question_id");
    const qRows = (await sql`
      SELECT local_id, COALESCE(image_data, '') AS image_data FROM portal_questions
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid} LIMIT 1
    `) as Array<Record<string, any>>;
    if (!qRows.length) throw new h.BadRequestError(`Question #${qid} does not belong to '${ename}'.`);
    const prevImageData = String(qRows[0].image_data || "");

    let cleanPng: string;
    try {
      cleanPng = validatePngDataUri(params.image_data);
    } catch (e: any) {
      throw new h.BadRequestError(e?.message || "Valid PNG image_data (<= 350 KB) is required.");
    }
    const snapId = await savePortalUndoSnapshot(actor, actionType, { prev_image_data: prevImageData });
    await sql`
      UPDATE portal_questions SET image_data = ${cleanPng}, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid}
    `;
    await h.audit(`Attached PNG STEM diagram to question #${qid} in '${ename}'`);
    return {
      ok: true,
      exam_id: eid,
      exam_name: ename,
      question_id: qid,
      message: `Attached PNG diagram to question #${qid} in '${ename}'.`,
      undo_payload: signV2UndoPayload(secret, actor, actionType, { exam_id: eid, question_id: qid, snapshot_id: snapId }),
      refresh_hint: "questions",
    };
  }

  if (actionType === "teacher_register_student") {
    await ensurePortalV221Schema();
    if (actor.role !== "teacher") {
      throw new h.ForbiddenError(
        "teacher_register_student is a Teacher workflow. Administrators should use create_student."
      );
    }
    if (undo) {
      verifyV2UndoPayload(secret, actor, "teacher_register_student", undoPayload, h.ForbiddenError);
      const recId = h.requirePositiveInt(undoPayload.student_id ?? undoPayload.record_id, "student_id");
      const uname = String(undoPayload.username || "").trim();
      const attRows = (await sql`
        SELECT COUNT(*)::int AS cnt FROM portal_attempts
        WHERE school_id = ${actor.schoolId}::uuid AND student_local_id = ${recId}
      `) as Array<Record<string, any>>;
      if (Number(attRows[0]?.cnt || 0) > 0) {
        throw new h.BadRequestError(
          "Cannot undo student registration because this student already has exam attempts."
        );
      }
      await sql`
        DELETE FROM portal_students
        WHERE school_id = ${actor.schoolId}::uuid
          AND local_id = ${recId}
          AND registered_by_teacher_id = ${actor.localId}
      `;
      await h.audit(`Undid teacher student registration '@${uname}' (#${recId})`);
      return {
        ok: true,
        undone: true,
        message: `Removed registered student @${uname}.`,
        refresh_hint: "students",
      };
    }

    const [setRows, teacherRows] = await Promise.all([
      sql`
        SELECT classes_json, COALESCE(teacher_student_registration_mode, 'disabled') AS mode
        FROM portal_school_settings
        WHERE school_id = ${actor.schoolId}::uuid
        LIMIT 1
      `,
      sql`
        SELECT local_id, username, full_name, primary_class, classes_json, class_teacher_of
        FROM portal_teachers
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${actor.localId}
        LIMIT 1
      `,
    ]);
    const pset = (setRows[0] || {}) as Record<string, any>;
    const teacher = (teacherRows[0] || null) as Record<string, any> | null;
    if (!teacher) throw new h.ForbiddenError("Teacher account not found.");
    const rawMode = String(pset.mode || "disabled").trim().toLowerCase();
    const mode = rawMode === "pending_approval" || rawMode === "direct_approve" ? rawMode : "disabled";
    if (mode === "disabled") {
      throw new h.ForbiddenError(
        "Teacher student registration is currently disabled by your school administrator."
      );
    }

    const fullName = String(params.full_name || "").trim().slice(0, 120);
    const rawUsername = String(params.username || "").trim().slice(0, 60);
    const policy: "auto" | "custom" =
      String(params.password_policy || "").trim().toLowerCase() === "custom" ? "custom" : "auto";
    const password = generateSecureTemporaryPassword();
    const studentClass = String(params.class_name || params.student_class || params.class || "").trim().slice(0, 60);
    const specialisation = String(params.specialisation || "General").trim().slice(0, 60) || "General";
    const email = String(params.email || "").trim().slice(0, 120);

    if (fullName.length < 2) {
      throw new h.BadRequestError("Enter the student's full name (at least 2 characters).");
    }
    const username =
      rawUsername.toLowerCase() ||
      fullName
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, ".")
        .replace(/^[._-]+|[._-]+$/g, "");
    if (username.length < 2 || /\s/.test(username)) {
      throw new h.BadRequestError("Enter a valid username with no spaces.");
    }
    if (!studentClass) {
      throw new h.BadRequestError("Select a class for the student.");
    }

    const assigned: string[] = [];
    const seenCls = new Set<string>();
    const addCls = (v: unknown) => {
      const clean = String(v || "").trim();
      if (clean && !seenCls.has(clean.toLowerCase())) {
        seenCls.add(clean.toLowerCase());
        assigned.push(clean);
      }
    };
    if (Array.isArray(teacher.classes_json)) {
      for (const c of teacher.classes_json) addCls(c);
    }
    addCls(teacher.primary_class);
    addCls(teacher.class_teacher_of);
    const schoolClasses: string[] = Array.isArray(pset.classes_json) ? pset.classes_json : [];
    const isRestricted = assigned.length > 0;
    const allowedClasses = isRestricted
      ? assigned
      : schoolClasses.length
        ? schoolClasses
        : ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"];
    const allowedMap = new Map(allowedClasses.map((c) => [c.toLowerCase(), c]));
    if (isRestricted && !allowedMap.has(studentClass.toLowerCase())) {
      throw new h.ForbiddenError(
        `You can only register students into your assigned classes (${allowedClasses.join(", ")}).`
      );
    }
    const canonicalClass = allowedMap.get(studentClass.toLowerCase()) || studentClass;

    const dup = await sql`
      SELECT 1 FROM portal_students
      WHERE school_id = ${actor.schoolId}::uuid AND LOWER(username) = LOWER(${username})
      LIMIT 1
    `;
    if (dup.length) {
      throw new h.BadRequestError(`Username '${username}' is already taken.`);
    }

    const maxRows = (await sql`
      SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id
      FROM portal_students
      WHERE school_id = ${actor.schoolId}::uuid AND local_id < 900000
    `) as Array<Record<string, any>>;
    const nextLocalId = Number(maxRows[0]?.max_id || 100000) + 1;
    const status = mode === "direct_approve" ? "approved" : "pending";
    const teacherName = String(teacher.full_name || actor.username);

    await sql`
      INSERT INTO portal_students (
        school_id, local_id, username, password_hash, full_name, email,
        student_class, specialisation, status, photo,
        registered_by_role, registered_by_teacher_id, registered_by_name,
        created_online, updated_at
      ) VALUES (
        ${actor.schoolId}::uuid, ${nextLocalId}, ${username}, ${hashWerkzeugPassword(password)},
        ${fullName}, ${email}, ${canonicalClass}, ${specialisation}, ${status}, 'default.png',
        'teacher', ${actor.localId}, ${teacherName}, TRUE, NOW()
      )
    `;

    // Strictly issue a one-time handover ONLY when directly approved; pending requests have NO active credentials!
    const handover =
      status === "approved"
        ? await createProtectedHandover({
            actor,
            operationId: `teacher_register_student:${nextLocalId}`,
            accountKind: "student",
            accountLocalId: nextLocalId,
            username,
            fullName,
            className: canonicalClass,
            policy,
            plaintextPassword: policy === "auto" ? password : undefined,
          })
        : null;

    await h.audit(
      status === "approved"
        ? `Registered student '${fullName}' (@${username}) directly into ${canonicalClass}`
        : `Submitted student '${fullName}' (@${username}) in ${canonicalClass} for Admin approval`
    );
    return {
      ok: true,
      mode,
      status: status === "approved" ? "succeeded" : "pending_approval",
      account_status: status,
      student_id: nextLocalId,
      username,
      full_name: fullName,
      student_class: canonicalClass,
      ...(handover
        ? {
            handover_id: handover.handover_id,
            handover_policy: handover.policy,
            handover_expires_at: handover.expires_at,
            handover_subject: {
              account_kind: "student" as const,
              username,
              full_name: fullName,
              class_name: canonicalClass,
            },
          }
        : { handover_available: false }),
      message:
        status === "approved"
          ? `Registered ${fullName} (@${username}) into ${canonicalClass}. Open Sign-in details to share credentials privately.`
          : `Submitted ${fullName} (@${username}, ${canonicalClass}) for Administrator approval. Sign-in details will be available after approval.`,
      undo_payload: signV2UndoPayload(secret, actor, "teacher_register_student", {
        student_id: nextLocalId,
        username,
      }),
      refresh_hint: "students",
    };
  }

  if (actionType === "bulk_update_question_difficulty") {
    await ensurePortalV221Schema();
    if (undo) {
      verifyV2UndoPayload(secret, actor, "bulk_update_question_difficulty", undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      const ex = await h.resolvePortalExamForActor(actor, eid, undefined, "editor");
      let prevQs: Array<{ id: number; difficulty: string }> = [];
      if (undoPayload.snapshot_id) {
        const snap = await consumePortalUndoSnapshot(
          actor,
          String(undoPayload.snapshot_id),
          "bulk_update_question_difficulty"
        );
        if (snap && Array.isArray(snap.prev_questions)) {
          prevQs = snap.prev_questions as Array<{ id: number; difficulty: string }>;
        }
      } else if (Array.isArray(undoPayload.prev_questions)) {
        prevQs = undoPayload.prev_questions as Array<{ id: number; difficulty: string }>;
      }
      let restored = 0;
      for (const item of prevQs) {
        if (item && item.id != null) {
          const d = normalizeDifficulty(item.difficulty);
          await sql`
            UPDATE portal_questions SET difficulty = ${d}, updated_at = NOW()
            WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${Number(item.id)}
          `;
          restored += 1;
        }
      }
      const prevBal = undoPayload.prev_exam_balance as Record<string, any> | null | undefined;
      if (prevBal && typeof prevBal === "object") {
        const pm = normalizeBalanceMode(prevBal.mode);
        const [pe, pmd, ph] = normalizeMix(
          Number(prevBal.easy ?? 30),
          Number(prevBal.medium ?? 50),
          Number(prevBal.hard ?? 20)
        );
        await sql`
          UPDATE portal_exams
          SET difficulty_balance_mode = ${pm},
              difficulty_mix_easy = ${pe},
              difficulty_mix_medium = ${pmd},
              difficulty_mix_hard = ${ph},
              updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
        `;
      }
      await h.audit(`Undid difficulty update on '${String(ex.name)}' (${restored} question(s))`);
      return {
        ok: true,
        undone: true,
        exam_id: eid,
        restored_questions: restored,
        message: `Restored previous difficulty tags and balance settings on '${String(ex.name)}'.`,
        refresh_hint: "questions",
      };
    }

    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name, "editor");
    const eid = Number(ex.local_id);
    const ename = String(ex.name || `Exam #${eid}`);
    const prevQs: Array<{ id: number; difficulty: string }> = [];
    const targetUpdates: Array<[number, "easy" | "medium" | "hard"]> = [];

    const rawUpdates = Array.isArray(params.updates) ? params.updates : [];
    if (rawUpdates.length) {
      for (const item of rawUpdates.slice(0, 300)) {
        if (!item || typeof item !== "object") continue;
        const obj = item as Record<string, unknown>;
        const qid = h.requirePositiveInt(obj.question_id ?? obj.id, "question_id");
        const rawDiff = String(obj.difficulty || "").trim().toLowerCase();
        if (rawDiff !== "easy" && rawDiff !== "medium" && rawDiff !== "hard") {
          throw new h.BadRequestError(`Invalid difficulty '${rawDiff}'. Choose 'easy', 'medium', or 'hard'.`);
        }
        targetUpdates.push([qid, normalizeDifficulty(rawDiff)]);
      }
    } else if (params.default_difficulty !== undefined && params.default_difficulty !== null) {
      const rawDef = String(params.default_difficulty || "").trim().toLowerCase();
      if (rawDef !== "easy" && rawDef !== "medium" && rawDef !== "hard") {
        throw new h.BadRequestError(`Invalid default_difficulty '${rawDef}'. Choose 'easy', 'medium', or 'hard'.`);
      }
      const normDef = normalizeDifficulty(rawDef);
      if (Array.isArray(params.question_ids) && params.question_ids.length) {
        for (const rid of params.question_ids.slice(0, 300)) {
          targetUpdates.push([h.requirePositiveInt(rid, "question_id"), normDef]);
        }
      } else if (params.section_id || params.section_name) {
        let secId: number;
        if (params.section_id) {
          secId = h.requirePositiveInt(params.section_id, "section_id");
        } else {
          const srows = (await sql`
            SELECT local_id FROM portal_exam_sections
            WHERE school_id = ${actor.schoolId}::uuid
              AND exam_local_id = ${eid}
              AND LOWER(section_name) = LOWER(${String(params.section_name || "").trim()})
            LIMIT 1
          `) as Array<Record<string, any>>;
          if (!srows.length) throw new h.BadRequestError("Target section was not found in this exam.");
          secId = Number(srows[0].local_id);
        }
        const qrows = (await sql`
          SELECT local_id FROM portal_questions
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND section_local_id = ${secId}
        `) as Array<Record<string, any>>;
        for (const qr of qrows) targetUpdates.push([Number(qr.local_id), normDef]);
      } else {
        const qrows = (await sql`
          SELECT local_id FROM portal_questions
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
        `) as Array<Record<string, any>>;
        for (const qr of qrows) targetUpdates.push([Number(qr.local_id), normDef]);
      }
    }

    const hasBalUpdate =
      params.difficulty_balance_mode !== undefined ||
      params.difficulty_mix_easy !== undefined ||
      params.difficulty_mix_medium !== undefined ||
      params.difficulty_mix_hard !== undefined;

    if (!targetUpdates.length && !hasBalUpdate) {
      throw new h.BadRequestError("Provide question difficulty updates or exam difficulty_balance_mode settings.");
    }

    if (targetUpdates.length) {
      const dedup = new Map<number, "easy" | "medium" | "hard">();
      for (const [qid, diff] of targetUpdates) dedup.set(qid, diff);
      for (const [qid, diff] of dedup.entries()) {
        const qrows = (await sql`
          SELECT local_id, difficulty FROM portal_questions
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid}
          LIMIT 1
        `) as Array<Record<string, any>>;
        if (!qrows.length) throw new h.BadRequestError(`Question #${qid} does not belong to '${ename}'.`);
        prevQs.push({ id: qid, difficulty: normalizeDifficulty(qrows[0].difficulty) });
        await sql`
          UPDATE portal_questions SET difficulty = ${diff}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${qid}
        `;
      }
    }

    const curMode = normalizeBalanceMode(ex.difficulty_balance_mode);
    const curE = Number(ex.difficulty_mix_easy ?? 30);
    const curM = Number(ex.difficulty_mix_medium ?? 50);
    const curH = Number(ex.difficulty_mix_hard ?? 20);
    let newMode = curMode;
    let newE = curE;
    let newM = curM;
    let newH = curH;
    let prevExamBalance: Record<string, unknown> | null = null;

    if (hasBalUpdate) {
      prevExamBalance = { mode: curMode, easy: curE, medium: curM, hard: curH };
      if (params.difficulty_balance_mode !== undefined) {
        const rawM = String(params.difficulty_balance_mode || "").trim().toLowerCase();
        if (rawM !== "balanced_auto" && rawM !== "custom_mix" && rawM !== "off") {
          throw new h.BadRequestError("difficulty_balance_mode must be 'balanced_auto', 'custom_mix', or 'off'.");
        }
        newMode = normalizeBalanceMode(rawM);
      }
      const eIn = params.difficulty_mix_easy !== undefined ? Number(params.difficulty_mix_easy) : curE;
      const mIn = params.difficulty_mix_medium !== undefined ? Number(params.difficulty_mix_medium) : curM;
      const hIn = params.difficulty_mix_hard !== undefined ? Number(params.difficulty_mix_hard) : curH;
      if (newMode === "custom_mix" && eIn + mIn + hIn !== 100) {
        throw new h.BadRequestError("Custom difficulty mix percentages (easy + medium + hard) must total 100%.");
      }
      [newE, newM, newH] = normalizeMix(eIn, mIn, hIn);
      await sql`
        UPDATE portal_exams
        SET difficulty_balance_mode = ${newMode},
            difficulty_mix_easy = ${newE},
            difficulty_mix_medium = ${newM},
            difficulty_mix_hard = ${newH},
            updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
      `;
    }

    const undoData: Record<string, unknown> = { exam_id: eid, prev_exam_balance: prevExamBalance };
    if (prevQs.length > 40) {
      undoData.snapshot_id = await savePortalUndoSnapshot(actor, actionType, { prev_questions: prevQs });
    } else {
      undoData.prev_questions = prevQs;
    }

    await h.audit(`Updated difficulty tags on ${prevQs.length} question(s) in '${ename}' (mode=${newMode})`);
    return {
      ok: true,
      exam_id: eid,
      exam_name: ename,
      updated_questions: prevQs.length,
      difficulty_balance_mode: newMode,
      difficulty_mix: { easy: newE, medium: newM, hard: newH },
      message: `Updated ${prevQs.length} question difficulty tag(s) on '${ename}' (balance mode: ${newMode}).`,
      undo_payload: signV2UndoPayload(secret, actor, "bulk_update_question_difficulty", undoData),
      refresh_hint: "questions",
    };
  }

  if (actionType === "create_jamb_cbt_exam") {
    await ensurePortalAuthoringSchema();
    if (undo) {
      verifyV2UndoPayload(secret, actor, "create_jamb_cbt_exam", undoPayload, h.ForbiddenError);
      const eid = h.requirePositiveInt(undoPayload.exam_id, "exam_id");
      const ename = String(undoPayload.exam_name || `Exam #${eid}`);
      const cntRows = (await sql`
        SELECT COUNT(*)::int AS cnt FROM portal_attempts
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
      `) as Array<{ cnt?: number }>;
      if (Number(cntRows[0]?.cnt || 0) === 0) {
        await sql`DELETE FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
        await sql`DELETE FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}`;
        await h.audit(`Undid JAMB CBT exam creation '${ename}' (deleted)`);
        return {
          ok: true,
          message: `Removed newly created JAMB CBT exam '${ename}'.`,
          refresh_hint: "exams",
        };
      }
      await sql`
        UPDATE portal_exams SET active = FALSE, deactivated = TRUE, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
      `;
      await h.audit(`Undid JAMB CBT exam creation '${ename}' (deactivated due to active attempts)`);
      return {
        ok: true,
        message: `Deactivated JAMB CBT exam '${ename}' because student attempts already started.`,
        refresh_hint: "exams",
      };
    }

    if (actor.role !== "teacher") {
      throw new h.ForbiddenError("Only Teachers can create and assign JAMB CBT exams.");
    }

    const { assembleStandardizedPaper, normalizeStandardizedConfig } = await import("./standardized-exam-engine");

    const tRows = (await sql`
      SELECT classes_json FROM portal_teachers
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${actor.localId}
      LIMIT 1
    `) as Array<{ classes_json?: unknown }>;
    const assignedClasses: string[] = Array.isArray(tRows[0]?.classes_json)
      ? (tRows[0].classes_json as unknown[]).map((c) => String(c || "").trim()).filter(Boolean)
      : [];

    let targetClass = String(params.target_class || params.class_name || params.class || "").trim();
    if (!targetClass && assignedClasses.length) targetClass = assignedClasses[0];
    if (!targetClass) throw new h.BadRequestError("Target class is required to assign a JAMB CBT exam.");
    if (assignedClasses.length) {
      const lookup = new Map(assignedClasses.map((c) => [c.toLowerCase(), c]));
      const matched = lookup.get(targetClass.toLowerCase());
      if (!matched) {
        throw new h.ForbiddenError(`You are not assigned to class '${targetClass}'.`);
      }
      targetClass = matched;
    }

    const cfg = await normalizeStandardizedConfig(params);
    const modeLabels: Record<string, string> = {
      full_mock: "JAMB UTME Full Mock",
      subject: `JAMB ${cfg.subjects[0].name} Practice`,
      topic: `JAMB ${cfg.subjects[0].name} Topic Test`,
      custom: "JAMB Custom CBT",
    };
    const examName =
      String(params.name || "").trim() || `${modeLabels[cfg.mode] || "JAMB CBT"} (${targetClass})`;
    const subjectTag =
      cfg.subjects.length > 1 ? `JAMB UTME (${cfg.subjects.length} Subjects)` : cfg.subjects[0].name;
    const specialisation =
      String(params.specialisation_tag || params.specialisation || "General").trim().slice(0, 80) || "General";
    const active = h.parseBool(params.active, true);
    const maxWarnings = Math.max(1, Math.min(20, Number(params.max_warnings || 5)));
    const resultPolicy =
      String(params.result_release_policy || "immediate").toLowerCase() === "withheld" ? "withheld" : "immediate";
    const resultsReleased = resultPolicy === "immediate";

    let cfgToStore: Record<string, unknown> = { ...cfg };
    if (cfg.paper_mode === "shared") {
      const sharedPaper = await assembleStandardizedPaper(cfg as unknown as Record<string, unknown>);
      if (!sharedPaper.total_questions) {
        throw new h.BadRequestError("No published JAMB questions matched this configuration.");
      }
      cfgToStore = { ...cfg, _shared_paper: sharedPaper };
    } else {
      const probe = await assembleStandardizedPaper(cfg as unknown as Record<string, unknown>, "copilot_probe");
      if (!probe.total_questions) {
        throw new h.BadRequestError("No published JAMB questions matched this configuration.");
      }
    }

    const maxRows = (await sql`
      SELECT COALESCE(MAX(local_id), 0)::int AS mx FROM portal_exams
      WHERE school_id = ${actor.schoolId}::uuid
    `) as Array<{ mx?: number }>;
    const nextExamId = Math.max(100001, Number(maxRows[0]?.mx || 0) + 1);

    await sql`
      INSERT INTO portal_exams (
        school_id, local_id, name, exam_class, duration, active, deactivated,
        teacher_local_id, subject_tag, specialisation, max_warnings, calculator_type,
        result_release_policy, results_released,
        difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard,
        exam_body, std_config_json, created_online, updated_at
      ) VALUES (
        ${actor.schoolId}::uuid, ${nextExamId}, ${examName}, ${targetClass},
        ${cfg.duration_minutes}, ${active}, FALSE,
        ${actor.localId}, ${subjectTag}, ${specialisation}, ${maxWarnings},
        ${cfg.allow_calculator ? "basic" : "none"},
        ${resultPolicy}, ${resultsReleased},
        ${cfg.difficulty_balance_mode}, ${cfg.difficulty_mix.easy}, ${cfg.difficulty_mix.medium}, ${cfg.difficulty_mix.hard},
        ${cfg.exam_body}, ${JSON.stringify(cfgToStore)}::jsonb, TRUE, NOW()
      )
    `;

    const maxSecRows = (await sql`
      SELECT COALESCE(MAX(local_id), 0)::int AS mx FROM portal_exam_sections
      WHERE school_id = ${actor.schoolId}::uuid
    `) as Array<{ mx?: number }>;
    let nextSecId = Math.max(100001, Number(maxSecRows[0]?.mx || 0) + 1);
    for (let i = 0; i < cfg.subjects.length; i++) {
      const s = cfg.subjects[i];
      await sql`
        INSERT INTO portal_exam_sections (
          school_id, local_id, exam_local_id, section_name, section_order,
          questions_to_show, randomize, active
        ) VALUES (
          ${actor.schoolId}::uuid, ${nextSecId++}, ${nextExamId}, ${s.name}, ${i + 1},
          ${s.count}, ${cfg.paper_mode !== "shared"}, TRUE
        )
      `;
    }

    const totalQ = cfg.subjects.reduce((acc, s) => acc + s.count, 0);
    await h.audit(`Created JAMB CBT exam '${examName}' (${cfg.mode}, ${totalQ} Qs) for ${targetClass}`);
    return {
      ok: true,
      exam_id: nextExamId,
      exam_name: examName,
      class_name: targetClass,
      mode: cfg.mode,
      duration_minutes: cfg.duration_minutes,
      total_questions: totalQ,
      score_scale: cfg.score_scale,
      message: `Created JAMB CBT exam '${examName}' for ${targetClass} (${totalQ} questions, ${cfg.duration_minutes} min, /${cfg.score_scale} UTME scale).`,
      undo_payload: signV2UndoPayload(secret, actor, "create_jamb_cbt_exam", {
        exam_id: nextExamId,
        exam_name: examName,
      }),
      refresh_hint: "exams",
    };
  }

  return null;
}

export function shuffleOptionsPreservingAnswer(q: {
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  answer: string;
}): { option1: string; option2: string; option3: string; option4: string; answer: string; changed: boolean } {
  const origSlots = [
    String(q.option1 || ""),
    String(q.option2 || ""),
    String(q.option3 || ""),
    String(q.option4 || ""),
  ];
  const nonEmpty = origSlots.filter((o) => o.trim().length > 0);
  if (nonEmpty.length < 2) {
    return { option1: origSlots[0], option2: origSlots[1], option3: origSlots[2], option4: origSlots[3], answer: String(q.answer || ""), changed: false };
  }
  const ansTrim = String(q.answer || "").trim();
  const ansUp = ansTrim.toUpperCase();
  const letterMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
  const optMap: Record<string, number> = { OPTION1: 0, OPTION2: 1, OPTION3: 2, OPTION4: 3 };
  let keyKind: "letter" | "optionN" | "text" = "text";
  let origAnsText = ansTrim;
  if (ansUp in letterMap) {
    keyKind = "letter";
    origAnsText = origSlots[letterMap[ansUp]] || "";
  } else if (ansUp in optMap) {
    keyKind = "optionN";
    origAnsText = origSlots[optMap[ansUp]] || "";
  }

  const distinct = new Set(nonEmpty.map((o) => o.trim().toLowerCase()));
  const shuffled = [...nonEmpty];
  for (let attempt = 0; attempt < 5; attempt++) {
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const differs = shuffled.some((v, idx) => v !== nonEmpty[idx]);
    if (differs || distinct.size < 2) break;
  }
  while (shuffled.length < 4) shuffled.push("");

  let newAns = ansTrim;
  if (keyKind !== "text" && origAnsText.trim()) {
    let newIdx = shuffled.findIndex((o) => o === origAnsText);
    if (newIdx < 0) {
      const norm = origAnsText.trim().toLowerCase();
      newIdx = shuffled.findIndex((o) => o.trim().toLowerCase() === norm);
    }
    if (newIdx >= 0 && newIdx < 4) {
      newAns = keyKind === "letter" ? ["A", "B", "C", "D"][newIdx] : `option${newIdx + 1}`;
    }
  }
  const changed =
    shuffled[0] !== origSlots[0] ||
    shuffled[1] !== origSlots[1] ||
    shuffled[2] !== origSlots[2] ||
    shuffled[3] !== origSlots[3] ||
    newAns !== ansTrim;
  return {
    option1: shuffled[0],
    option2: shuffled[1],
    option3: shuffled[2],
    option4: shuffled[3],
    answer: newAns,
    changed,
  };
}

// ---------------------------------------------------------------------------
// Pre-Confirmation Staged Action Validator (Postgres)
// ---------------------------------------------------------------------------

export async function validatePortalV2StagedAction(
  actor: PortalActor,
  actionType: string,
  params: Record<string, unknown>,
  h: PortalV2Helpers,
  opts?: {
    workingState?: Record<string, unknown> | null;
    memories?: Array<{ content?: string }> | null;
    classOptionsOverride?: string[];
  }
): Promise<{ params: Record<string, unknown>; details: string[] }> {
  const meta = WRITE_ACTION_SCHEMAS[actionType];
  if (!meta) throw new h.BadRequestError(`Unsupported action: ${actionType}`);
  if (!meta.roles.includes(actor.role)) {
    let allowedViaCe = false;
    if (actor.role === "teacher") {
      try {
        const grants = await getTeacherCeGrants(getSql(), actor.schoolId, actor.localId);
        if (ceGrantsAllowTool(grants, actionType, true)) {
          allowedViaCe = true;
        }
      } catch {
        allowedViaCe = false;
      }
    }
    if (!allowedViaCe) {
      if (actor.role === "admin") {
        throw new h.ForbiddenError(
          `Administrators cannot run '${actionType}' on regular school exams. Subject Teachers author regular exams; Administrators create and author Common Entrance exams.`
        );
      }
      throw new h.ForbiddenError(`'${actionType}' requires School Administrator access.`);
    }
  }

  if (PORTAL_ADMIN_V219_WRITE_ACTIONS.has(actionType)) {
    const cOpts = await loadPortalClassOptions(actor, h, opts?.classOptionsOverride);
    const adminVal = await validatePortalAdminV219StagedAction(actor, actionType, params, h, cOpts);
    if (adminVal) return adminVal;
  }

  const p: Record<string, unknown> = { ...(params || {}) };
  const ws = opts?.workingState || {};
  const details: string[] = [];

  if (actionType === "navigate") {
    const href = h.safeRelativeHref(p.href);
    if (!href) throw new h.BadRequestError("Invalid navigation target.");
    if (actor.role === "teacher" && href.toLowerCase().startsWith("/admin")) {
      throw new h.ForbiddenError("Administrator pages require School Administrator access.");
    }
    p.href = href;
    details.push(`Open ${href}`);
    return { params: p, details };
  }

  if (actionType === "create_exam") {
    const nameVal = String(p.name || "").trim();
    let clsVal = String(p.class_name || p.class || "").trim();
    const missing: string[] = [];
    if (!nameVal) missing.push("name");
    if (!clsVal) {
      const cOpts = await loadPortalClassOptions(actor, h).catch(() => []);
      if (cOpts.length === 1) {
        clsVal = cOpts[0];
        p.class_name = clsVal;
      } else {
        missing.push("class_name");
      }
    }
    if (missing.length) {
      const icard = await buildPortalInputCardForAction(actor, "create_exam", p, h, opts);
      if (icard) throw new CopilotInputCardError("Provide an exam name and class to create this exam.", icard, missing);
      throw new h.BadRequestError("Provide an exam name and class to create this exam.");
    }
    p.name = nameVal.slice(0, 140);
    p.class_name = clsVal.slice(0, 60);
    if (!p.duration) p.duration = extractMemoryDurationDefault(opts?.memories);
    details.push(`Exam: ${p.name} (${p.class_name})`);
    details.push(`Duration: ${p.duration} min`);
    if (p.subject_tag) details.push(`Subject: ${String(p.subject_tag)}`);
    return { params: p, details };
  }

  if (actionType === "create_student") {
    const missingS: string[] = [];
    if (!String(p.full_name || "").trim()) missingS.push("full_name");
    if (!String(p.username || "").trim()) missingS.push("username");
    if (!String(p.class_name || p.class || "").trim()) missingS.push("class_name");
    if (missingS.length) {
      const icard = await buildPortalInputCardForAction(actor, "create_student", p, h, opts);
      if (icard) throw new CopilotInputCardError("Provide the student's full name, username, and class.", icard, missingS);
      throw new h.BadRequestError("Provide the student's full name, username, and class.");
    }
    p.full_name = String(p.full_name).trim().slice(0, 120);
    p.username = String(p.username).trim().toLowerCase().slice(0, 60);
    p.class_name = String(p.class_name || p.class).trim().slice(0, 60);
    details.push(`Student: ${String(p.full_name)} (@${String(p.username)}, ${String(p.class_name)})`);
    return { params: p, details };
  }

  if (actionType === "create_teacher") {
    const missingT: string[] = [];
    if (!String(p.full_name || "").trim()) missingT.push("full_name");
    if (!String(p.username || "").trim()) missingT.push("username");
    if (missingT.length) {
      const icard = await buildPortalInputCardForAction(actor, "create_teacher", p, h, opts);
      if (icard) throw new CopilotInputCardError("Provide the teacher's full name and username.", icard, missingT);
      throw new h.BadRequestError("Provide the teacher's full name and username.");
    }
    p.full_name = String(p.full_name).trim().slice(0, 120);
    p.username = String(p.username).trim().toLowerCase().slice(0, 60);
    const clsRaw = p.teaching_classes ?? p.classes ?? p.assigned_classes;
    if (clsRaw) p.teaching_classes = clsRaw;
    const clsDisp = Array.isArray(clsRaw) ? clsRaw.join(", ") : String(clsRaw || "").trim();
    details.push(`Teacher: ${String(p.full_name)} (@${String(p.username)}${clsDisp ? `, ${clsDisp}` : ""})`);
    return { params: p, details };
  }

  const singleExamActions = [
    "toggle_exam_active",
    "toggle_result_release",
    "update_exam_settings",
    "add_exam_section",
    "rename_exam_section",
    "update_exam_section",
    "delete_exam_section",
    "toggle_section_active",
    "bulk_edit_exam_questions",
    "delete_exam",
    "deactivate_exam",
    "reactivate_exam",
    "reset_student_attempt",
  ];

  if (singleExamActions.includes(actionType)) {
    const reqMinRole: "owner" | "co_teacher" | "editor" =
      actionType === "delete_exam"
        ? "owner"
        : actionType === "toggle_exam_active" ||
            actionType === "toggle_result_release" ||
            actionType === "deactivate_exam" ||
            actionType === "reactivate_exam" ||
            actionType === "reset_student_attempt"
          ? "co_teacher"
          : "editor";
    if (!p.exam_id && !p.exam_name && ws.active_exam_id) {
      p.exam_id = ws.active_exam_id;
      if (ws.active_exam_name) p.exam_name = ws.active_exam_name;
    }
    if (p.exam_id || p.exam_name) {
      const ex = await h.resolvePortalExamForActor(actor, p.exam_id, p.exam_name, reqMinRole);
      p.exam_id = Number(ex.local_id);
      p.exam_name = String(ex.name || "");
      details.push(`Exam: ${ex.name} (${ex.exam_class || ""})`);
    } else if (actionType === "rename_exam_section" || actionType === "add_exam_section") {
      const icard = await buildPortalInputCardForAction(actor, actionType, p, h, opts);
      if (icard) throw new CopilotInputCardError("Specify which exam to update.", icard, ["exam_name"]);
      throw new h.BadRequestError("Specify which exam to update.");
    } else {
      throw new h.BadRequestError("Specify which exam to update.");
    }

    if (actionType === "rename_exam_section") {
      if (!String(p.new_name || "").trim()) {
        const icard = await buildPortalInputCardForAction(actor, "rename_exam_section", p, h, opts);
        if (icard) throw new CopilotInputCardError("Specify the new section name.", icard, ["new_name"]);
        throw new h.BadRequestError("Specify the new section name.");
      }
      details.push(`Section: ${String(p.section_name || "Section A")} -> ${String(p.new_name)}`);
    }

    if (actionType === "add_exam_section") {
      if (!String(p.section_name || "").trim()) {
        const icard = await buildPortalInputCardForAction(actor, "add_exam_section", p, h, opts);
        if (icard) throw new CopilotInputCardError("Specify the new section name.", icard, ["section_name"]);
        throw new h.BadRequestError("Specify the new section name.");
      }
      details.push(`New section: ${String(p.section_name)}`);
    }

    if (actionType === "delete_exam") {
      const sql = getSql();
      const attRows = (await sql`
        SELECT COUNT(*)::int AS cnt FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${Number(p.exam_id)}
      `) as Array<Record<string, any>>;
      const att = Number(attRows[0]?.cnt || 0);
      if (att > 0) {
        throw new h.BadRequestError(`Cannot delete '${String(p.exam_name)}' because ${att} student attempt(s) exist. Deactivate it instead.`);
      }
    }

    if (actionType === "bulk_edit_exam_questions") {
      const op = String(p.operation || "").trim().toLowerCase();
      if (!["remove_explanations", "shuffle_options", "strip_numbering", "mark_mandatory", "unmark_mandatory", "remove_duplicates"].includes(op)) {
        throw new h.BadRequestError("Specify a valid bulk question operation.");
      }
      p.operation = op;
      details.push(`Operation: ${op.replace(/_/g, " ")}`);
    }
  }

  if (actionType === "bulk_toggle_exams") {
    const targetActive = h.parseBool(p.active, true);
    p.active = targetActive;
    const rawIds = Array.isArray(p.exam_ids) ? p.exam_ids : [];
    const scope = String(p.scope || "").trim().toLowerCase();
    const clsFilter = String(p.class_name || "").trim().toLowerCase();
    const matched: Array<Record<string, any>> = [];
    if (rawIds.length) {
      for (const rid of rawIds.slice(0, 30)) {
        const ex = await h.resolvePortalExamForActor(actor, rid, undefined, "co_teacher");
        if (!Boolean(ex.deactivated)) matched.push(ex);
      }
    } else {
      for (const ex of await h.getAccessibleExams(actor, "co_teacher")) {
        if (Boolean(ex.deactivated)) continue;
        if (clsFilter && String(ex.exam_class || "").trim().toLowerCase() !== clsFilter) continue;
        const isAct = Boolean(ex.active);
        if (scope === "all_inactive" && isAct) continue;
        if (scope === "all_active" && !isAct) continue;
        if (isAct === targetActive && (scope === "" || scope === "all")) continue;
        matched.push(ex);
        if (matched.length >= 30) break;
      }
    }
    if (!matched.length) {
      const stateLbl = targetActive ? "active" : "inactive";
      throw new h.BadRequestError(`No matching exams need to be changed (all matching exams are already ${stateLbl}).`);
    }
    p.exam_ids = matched.map((x) => Number(x.local_id));
    details.push(`${targetActive ? "Activate" : "Stop"} ${matched.length} exam(s)`);
    for (const ex of matched.slice(0, 4)) details.push(`${ex.name} (${ex.exam_class || ""})`);
    if (matched.length > 4) details.push(`...and ${matched.length - 4} more`);
  }

  if (actionType === "duplicate_exam") {
    const srcId = p.source_exam_id ?? p.exam_id ?? ws.active_exam_id;
    const srcName = p.source_exam_name ?? p.exam_name ?? ws.active_exam_name;
    if (!srcId && !srcName) {
      const icard = await buildPortalInputCardForAction(actor, "duplicate_exam", p, h, opts);
      if (icard) throw new CopilotInputCardError("Specify which exam to duplicate.", icard, ["source_exam_name", "new_name"]);
      throw new h.BadRequestError("Specify which exam to duplicate.");
    }
    const src = await h.resolvePortalExamForActor(actor, srcId, srcName);
    p.source_exam_id = Number(src.local_id);
    p.source_exam_name = String(src.name || "");
    details.push(`Source: ${src.name}`);
    if (p.new_name) details.push(`New copy: ${String(p.new_name)}`);
  }

  if (actionType === "promote_students") {
    let rawSids = Array.isArray(p.student_ids)
      ? p.student_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 200)
      : [];
    let fromCls = String(p.from_class || "").trim().slice(0, 60);
    let toCls = String(p.to_class || "").trim().slice(0, 60);
    const rawAction = String(p.action || "promote").trim().toLowerCase();
    const actionKind = rawAction === "retain" || rawAction === "graduate" ? rawAction : "promote";
    p.action = actionKind;

    let matchedStuName = "";
    if ((p.student_id || p.student_name) && !rawSids.length) {
      const allStus = await h.getAccessibleStudents(actor);
      let found: Record<string, any> | undefined;
      if (p.student_id) {
        const sidReq = Number(p.student_id);
        if (!Number.isInteger(sidReq) || sidReq <= 0) throw new h.BadRequestError("Invalid student_id.");
        found = allStus.find((s) => Number(s.local_id ?? s.id) === sidReq);
      } else {
        const qStu = String(p.student_name || "").trim().toLowerCase();
        const exact = allStus.filter((s) => {
          const fn = String(s.full_name || "").trim().toLowerCase();
          const un = String(s.username || "").trim().toLowerCase();
          return qStu === fn || qStu === un;
        });
        if (exact.length) {
          found = exact[0];
        } else {
          const hits = allStus.filter((s) =>
            `${s.full_name || ""} ${s.username || ""}`.toLowerCase().includes(qStu)
          );
          if (hits.length === 1) {
            found = hits[0];
          } else if (hits.length > 1) {
            const names = hits.slice(0, 5).map((s) => String(s.full_name || s.username)).join(", ");
            throw new h.BadRequestError(`Multiple students match '${p.student_name}': ${names}. Specify the full name.`);
          }
        }
      }
      if (!found) throw new h.BadRequestError("Student not found in your accessible classes.");
      rawSids = [Number(found.local_id ?? found.id)];
      matchedStuName = String(found.full_name || found.username || "");
      if (!fromCls) fromCls = String(found.student_class || found.class || "").trim().slice(0, 60);
    }

    if (actor.role === "teacher") {
      const sql = getSql();
      const tRows = (await sql`
        SELECT class_teacher_of FROM portal_teachers
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${actor.localId}
        LIMIT 1
      `) as Array<{ class_teacher_of?: string | null }>;
      const formCls = String(tRows[0]?.class_teacher_of || "").trim();
      if (!formCls) {
        throw new h.ForbiddenError(
          "You are not currently assigned as a Form/Class Teacher, so promoting students requires their Form Teacher or a School Administrator."
        );
      }
      if (!fromCls) fromCls = formCls;
      if (fromCls.toLowerCase() !== formCls.toLowerCase()) {
        throw new h.ForbiddenError(
          `You are the Form Teacher for '${formCls}', not '${fromCls}'. Only '${fromCls}'s Form Teacher or a School Administrator can promote these students.`
        );
      }
    }

    if (actionKind === "graduate") {
      toCls = "Graduated";
    } else if (actionKind === "retain") {
      toCls = fromCls;
    } else if (!toCls || ["next", "next class", "next level"].includes(toCls.toLowerCase())) {
      toCls = nextProgressionClass(fromCls);
    }

    if (!fromCls || !toCls) throw new h.BadRequestError("Specify both the student's current class and target next class.");
    if (actionKind === "promote" && fromCls.toLowerCase() === toCls.toLowerCase()) {
      throw new h.BadRequestError("from_class and to_class must be different classes.");
    }

    p.from_class = fromCls;
    p.to_class = toCls;
    if (rawSids.length) p.student_ids = rawSids;
    if (matchedStuName) {
      details.push(`Student: ${matchedStuName}`);
    } else if (rawSids.length) {
      details.push(`Students: ${rawSids.length} selected`);
    } else {
      details.push(`Scope: All approved students in ${fromCls}`);
    }
    details.push(`Progression: ${fromCls} -> ${toCls}`);
  } else if (actionType === "create_question_group") {
    const ex = await h.resolvePortalExamForActor(actor, p.exam_id, p.exam_name);
    p.exam_id = Number(ex.local_id);
    p.exam_name = String(ex.name);
    const gname = String(p.group_name || "").trim().slice(0, 140);
    if (!gname) throw new h.BadRequestError("Provide a group_name for the comprehension passage or question group.");
    const gtype = normalizeQuestionGroupType(p.group_type || "comprehension");
    p.group_name = gname;
    p.group_type = gtype;
    details.push(`Exam: ${ex.name}`, `Group: ${gname} (${gtype})`);
    if (Array.isArray(p.question_ids) && p.question_ids.length) {
      details.push(`Link questions: ${p.question_ids.length}`);
    }
  } else if (actionType === "move_questions_between_sections") {
    const ex = await h.resolvePortalExamForActor(actor, p.exam_id, p.exam_name);
    const eid = Number(ex.local_id);
    p.exam_id = eid;
    p.exam_name = String(ex.name);
    const rawQids = Array.isArray(p.question_ids) ? p.question_ids : [];
    const qids = rawQids.slice(0, 100).map((x) => h.requirePositiveInt(x, "question_id"));
    if (!qids.length) throw new h.BadRequestError("Specify at least one question_id to move.");
    p.question_ids = qids;
    details.push(`Exam: ${ex.name}`, `Move ${qids.length} question(s) -> ${String(p.target_section_name || p.target_section_id || "Target Section")}`);
  } else if (actionType === "delete_exam_questions") {
    const ex = await h.resolvePortalExamForActor(actor, p.exam_id, p.exam_name);
    const eid = Number(ex.local_id);
    const sql = getSql();
    const attRows = await sql`SELECT COUNT(*)::int AS cnt FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
    const attCnt = Number(attRows[0]?.cnt || 0);
    if (attCnt > 0) {
      throw new h.BadRequestError(
        `Cannot delete questions from '${ex.name}' because ${attCnt} student attempt(s) already exist. Duplicate the exam instead to edit a clean copy.`
      );
    }
    // Resolve a bounded snapshot before confirmation. Execution only receives explicit IDs.
    if(p.all_questions===true){
      const rows=await sql`SELECT local_id FROM portal_questions WHERE school_id=${actor.schoolId}::uuid AND exam_local_id=${eid} ORDER BY local_id LIMIT 101`;
      if(!rows.length)throw new h.BadRequestError("This exam has no questions to remove.");
      if(rows.length>100)throw new h.BadRequestError("This exam has more than 100 questions. Choose a smaller group to review first.");
      p.question_ids=rows.map(row=>Number(row.local_id));
      delete p.all_questions;
    }
    const rawQids = Array.isArray(p.question_ids) ? p.question_ids : [];
    const qids = rawQids.slice(0, 100).map((x) => h.requirePositiveInt(x, "question_id"));
    if (!qids.length) throw new h.BadRequestError("Specify at least one question_id to delete.");
    p.exam_id = eid;
    p.exam_name = String(ex.name);
    p.question_ids = qids;
    details.push(`Exam: ${ex.name}`, `Delete: ${qids.length} question(s) (Undo available for 30 min)`);
  } else if (actionType === "update_grading_scale") {
    if (actor.role !== "admin") {
      throw new h.ForbiddenError("Updating grading scales requires School Administrator access.");
    }
    const presetKey = String(p.preset || "").trim().toLowerCase().replace(/-/g, "_");
    let rawRules: unknown = p.rules;
    let sname = String(p.scheme_name || "Custom Grading Scale");
    if (presetKey) {
      const preset = GRADING_SCALE_PRESETS[presetKey];
      if (!preset) throw new h.BadRequestError(`Unknown grading preset '${presetKey}'. Choose one of: waec, standard_af, igcse.`);
      rawRules = preset.rules;
      sname = String(p.scheme_name || preset.name);
    }
    const val = validateGradingRulesContiguous(rawRules);
    if (!val.ok) throw new h.BadRequestError(val.message);
    details.push(`Scale: ${sname} (${val.rules.length} contiguous tiers)`, "Policy: Future attempts only (completed scores preserved)");
  } else if (actionType === "attach_question_diagram") {
    const ex = await h.resolvePortalExamForActor(actor, p.exam_id, p.exam_name);
    const eid = Number(ex.local_id);
    const qid = h.requirePositiveInt(p.question_id, "question_id");
    if (String(p.image_data || "").trim()) {
      try {
        validatePngDataUri(p.image_data);
      } catch (e: any) {
        throw new h.BadRequestError(e?.message || "Invalid PNG diagram payload.");
      }
    } else if (String(p.diagram_type || "").trim()) {
      const rendered = renderStemDiagramSvg(
        String(p.diagram_type || "coordinate_graph"),
        String(p.title || "STEM Diagram"),
        p.spec && typeof p.spec === "object" && !Array.isArray(p.spec) ? (p.spec as Record<string, unknown>) : {}
      );
      p.diagram_svg = rendered.svg;
    } else {
      throw new h.BadRequestError("Provide a PNG image_data URI or diagram_type to attach.");
    }
    p.exam_id = eid;
    p.exam_name = String(ex.name);
    p.question_id = qid;
    details.push(`Exam: ${ex.name}`, `Question: #${qid}`, "Format: Monochrome PNG (<= 350 KB)");
  } else if (actionType === "teacher_register_student") {
    await ensurePortalV221Schema();
    const sql = getSql();
    const [setRows, teacherRows] = await Promise.all([
      sql`
        SELECT classes_json, COALESCE(teacher_student_registration_mode, 'disabled') AS mode
        FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1
      `,
      sql`
        SELECT primary_class, classes_json, class_teacher_of
        FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${actor.localId} LIMIT 1
      `,
    ]);
    const pset = (setRows[0] || {}) as Record<string, any>;
    const teacher = (teacherRows[0] || null) as Record<string, any> | null;
    const rawMode = String(pset.mode || "disabled").trim().toLowerCase();
    const mode = rawMode === "pending_approval" || rawMode === "direct_approve" ? rawMode : "disabled";
    if (mode === "disabled") {
      throw new h.ForbiddenError(
        "Teacher student registration is currently disabled by your school administrator."
      );
    }
    const fullName = String(p.full_name || "").trim().slice(0, 120);
    let clsVal = String(p.class_name || p.student_class || p.class || "").trim().slice(0, 60);
    if (fullName.length < 2) {
      throw new h.BadRequestError("Provide the student's full_name (at least 2 characters).");
    }
    const assigned: string[] = [];
    const seenCls = new Set<string>();
    const addCls = (v: unknown) => {
      const clean = String(v || "").trim();
      if (clean && !seenCls.has(clean.toLowerCase())) {
        seenCls.add(clean.toLowerCase());
        assigned.push(clean);
      }
    };
    if (teacher) {
      if (Array.isArray(teacher.classes_json)) {
        for (const c of teacher.classes_json) addCls(c);
      }
      addCls(teacher.primary_class);
      addCls(teacher.class_teacher_of);
    }
    const schoolClasses: string[] = Array.isArray(pset.classes_json) ? pset.classes_json : [];
    const isRestricted = assigned.length > 0;
    const allowedClasses = isRestricted
      ? assigned
      : schoolClasses.length
        ? schoolClasses
        : ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"];
    if (!clsVal) {
      if (allowedClasses.length === 1) {
        clsVal = allowedClasses[0];
      } else {
        throw new h.BadRequestError("Specify the student's class_name.");
      }
    }
    const allowedMap = new Map(allowedClasses.map((c) => [c.toLowerCase(), c]));
    if (isRestricted && !allowedMap.has(clsVal.toLowerCase())) {
      throw new h.ForbiddenError(
        `You can only register students into your assigned classes (${allowedClasses.join(", ")}).`
      );
    }
    p.full_name = fullName;
    p.class_name = allowedMap.get(clsVal.toLowerCase()) || clsVal;
    const dest = mode === "pending_approval" ? "Pending Approvals queue" : "Active Students roster";
    details.push(`Student: ${String(p.full_name)} (${String(p.class_name)})`, `Policy route: ${dest}`);
  } else if (actionType === "bulk_update_question_difficulty") {
    if (!p.exam_id && !p.exam_name && ws.active_exam_id) {
      p.exam_id = ws.active_exam_id;
      if (ws.active_exam_name) p.exam_name = ws.active_exam_name;
    }
    const ex = await h.resolvePortalExamForActor(actor, p.exam_id, p.exam_name, "editor");
    p.exam_id = Number(ex.local_id);
    p.exam_name = String(ex.name);
    if (p.difficulty_balance_mode !== undefined && p.difficulty_balance_mode !== null) {
      const rawM = String(p.difficulty_balance_mode).trim().toLowerCase();
      if (rawM !== "balanced_auto" && rawM !== "custom_mix" && rawM !== "off") {
        throw new h.BadRequestError("difficulty_balance_mode must be 'balanced_auto', 'custom_mix', or 'off'.");
      }
      if (rawM === "custom_mix") {
        const eV = p.difficulty_mix_easy !== undefined ? Number(p.difficulty_mix_easy) : 30;
        const mV = p.difficulty_mix_medium !== undefined ? Number(p.difficulty_mix_medium) : 50;
        const hV = p.difficulty_mix_hard !== undefined ? Number(p.difficulty_mix_hard) : 20;
        if (eV + mV + hV !== 100) {
          throw new h.BadRequestError("Custom difficulty mix percentages (easy + medium + hard) must total 100%.");
        }
      }
    }
    details.push(`Exam: ${String(ex.name)}`);
    if (Array.isArray(p.updates) && p.updates.length) {
      details.push(`Tag ${p.updates.length} question(s) (hidden from students)`);
    } else if (p.default_difficulty) {
      details.push(`Set difficulty: ${String(p.default_difficulty).toLowerCase()} (hidden from students)`);
    }
    if (p.difficulty_balance_mode !== undefined && p.difficulty_balance_mode !== null) {
      details.push(`Balance mode: ${String(p.difficulty_balance_mode).toLowerCase()}`);
    }
  } else if (actionType === "create_jamb_cbt_exam") {
    if (actor.role !== "teacher") {
      throw new h.ForbiddenError("Only Teachers can create and assign JAMB CBT exams.");
    }
    const { normalizeStandardizedConfig } = await import("./standardized-exam-engine");
    const cOpts = await loadPortalClassOptions(actor, h, opts?.classOptionsOverride);
    let clsVal = String(p.target_class || p.class_name || p.class || "").trim();
    if (!clsVal && cOpts.length) clsVal = cOpts[0];
    if (!clsVal) {
      throw new h.BadRequestError("Specify target_class (e.g. 'SS 3') for this JAMB CBT exam.");
    }
    if (cOpts.length) {
      const lookup = new Map(cOpts.map((c) => [c.toLowerCase(), c]));
      const matched = lookup.get(clsVal.toLowerCase());
      if (!matched) {
        throw new h.ForbiddenError(`You are not assigned to class '${clsVal}'.`);
      }
      clsVal = matched;
    }
    p.target_class = clsVal;
    const cfg = await normalizeStandardizedConfig(p);
    const subjSummary = cfg.subjects.map((s) => `${s.name} (${s.count})`).join(", ");
    details.push(
      `Class: ${clsVal}`,
      `Mode: ${cfg.mode.replace("_", " ")} (${cfg.duration_minutes} min)`,
      `Subjects: ${subjSummary}`,
      `Scale: /${cfg.score_scale} UTME`
    );
  }

  return { params: p, details };
}

function usesPrevExamRef(params: Record<string, unknown>): boolean {
  for (const k of ["exam_id", "exam_name", "source_exam_id", "source_exam_name"]) {
    if (String(params[k] ?? "").trim() === "$prev_exam") return true;
  }
  return false;
}

function usesPrevCeExamRef(params: Record<string, unknown>): boolean {
  for (const k of ["ce_exam_id", "ce_exam_name", "exam_id", "exam_name"]) {
    if (String(params[k] ?? "").trim() === "$prev_ce_exam") return true;
  }
  return false;
}

export interface StagedPlanStep {
  index: number;
  action_type: string;
  title: string;
  details: string[];
  params: Record<string, unknown>;
  reversible: boolean;
  cautionary: boolean;
}

export interface StagedPlanCard {
  plan_id: string;
  title: string;
  summary: string;
  steps: StagedPlanStep[];
  reversible: boolean;
  cautionary: boolean;
  state: "pending" | "applied" | "undone" | "cancelled";
}

export async function validatePortalStagedPlan(
  actor: PortalActor,
  planSpec: Record<string, unknown>,
  h: PortalV2Helpers,
  opts?: { workingState?: Record<string, unknown> | null; memories?: Array<Record<string, unknown>> | null }
): Promise<StagedPlanCard> {
  const rawSteps = Array.isArray(planSpec?.steps) ? planSpec.steps : [];
  if (rawSteps.length < 2 || rawSteps.length > 5) {
    throw new h.BadRequestError("A multi-step plan must contain between 2 and 5 steps.");
  }
  const planTitle = String(planSpec?.title || "Multi-Step Plan").trim().slice(0, 120) || "Multi-Step Plan";
  const planSummary = String(planSpec?.summary || "").trim().slice(0, 260);

  const validatedSteps: StagedPlanStep[] = [];
  let hasPriorCreateExam = false;
  let hasPriorCreateCeExam = false;
  let allReversible = true;
  let anyCautionary = false;

  const teacherCeGrants =
    actor.role === "teacher" && rawSteps.some(s => Object.hasOwn(CE_TEACHER_WRITE_ACTION_TIERS, String((s as any)?.action_type || "")))
      ? await getTeacherCeGrants(getSql(), actor.schoolId, actor.localId).catch(() => []) : [];

  for (let idx = 0; idx < rawSteps.length; idx++) {
    const rawSt = rawSteps[idx] as Record<string, unknown>;
    if (!rawSt || typeof rawSt !== "object") {
      throw new h.BadRequestError(`Step ${idx + 1} must be an object.`);
    }
    const atype = String(rawSt.action_type || "").trim();
    const stitle = String(rawSt.title || atype.replace(/_/g, " ")).trim().slice(0, 100);
    const sparams =
      rawSt.params && typeof rawSt.params === "object" && !Array.isArray(rawSt.params)
        ? { ...(rawSt.params as Record<string, unknown>) }
        : {};

    if (!PLAN_STEP_ACTION_ALLOWLIST.has(atype)) {
      throw new h.ForbiddenError(`Action '${atype}' is not permitted inside a multi-step plan.`);
    }
    const meta = WRITE_ACTION_SCHEMAS[atype];
    if (!meta) throw new h.BadRequestError(`Unsupported plan step action: ${atype}`);
    if (!meta.roles.includes(actor.role)) {
      const allowedViaCe = actor.role === "teacher" && ceGrantsAllowTool(teacherCeGrants, atype, true);
      if (!allowedViaCe) {
        if (actor.role === "admin") {
          throw new h.ForbiddenError(
            `Step ${idx + 1} ('${atype}') targets regular exam authoring. Administrators author Common Entrance exams only.`
          );
        }
        throw new h.ForbiddenError(`Step ${idx + 1} ('${atype}') requires School Administrator access.`);
      }
    }

    let cleanP: Record<string, unknown>;
    let stepDetails: string[];
    if (usesPrevCeExamRef(sparams)) {
      if (!hasPriorCreateCeExam) {
        throw new h.BadRequestError(`Step ${idx + 1} references '$prev_ce_exam' without an earlier create_ce_exam step.`);
      }
      stepDetails = ["Target: Newly created Common Entrance exam from previous step"];
      if (atype === "add_ce_section") {
        const sname = String(sparams.section_name || "").trim();
        if (!sname) throw new h.BadRequestError(`Step ${idx + 1} (add_ce_section) requires a non-empty section_name.`);
        stepDetails.push(`New section: ${sname}`);
      } else if (atype === "rename_ce_section") {
        const nname = String(sparams.new_name || "").trim();
        if (!nname) throw new h.BadRequestError(`Step ${idx + 1} (rename_ce_section) requires a non-empty new_name.`);
        stepDetails.push(`Rename: ${String(sparams.section_name || "Section A")} -> ${nname}`);
      } else if (atype === "update_ce_exam") {
        if (sparams.duration !== undefined) stepDetails.push(`Duration: ${sparams.duration} min`);
        if (sparams.pass_mark !== undefined) stepDetails.push(`Cutoff: ${sparams.pass_mark}%`);
      } else if (atype === "toggle_ce_exam_active") {
        stepDetails.push(`Status: ${h.parseBool(sparams.active, true) ? "Active" : "Inactive"}`);
      }
      cleanP = sparams;
    } else if (usesPrevExamRef(sparams)) {
      if (!hasPriorCreateExam) {
        throw new h.BadRequestError(`Step ${idx + 1} references '$prev_exam' without an earlier exam creation step.`);
      }
      stepDetails = ["Target: Newly created exam from previous step"];
      if (atype === "add_exam_section") {
        const sname = String(sparams.section_name || "").trim();
        if (!sname) throw new h.BadRequestError(`Step ${idx + 1} (add_exam_section) requires a non-empty section_name.`);
        stepDetails.push(`New section: ${sname}`);
      } else if (atype === "rename_exam_section") {
        const nname = String(sparams.new_name || "").trim();
        if (!nname) throw new h.BadRequestError(`Step ${idx + 1} (rename_exam_section) requires a non-empty new_name.`);
        stepDetails.push(`Rename: ${String(sparams.section_name || "Section A")} -> ${nname}`);
      } else if (atype === "update_exam_settings") {
        if (sparams.duration !== undefined) stepDetails.push(`Duration: ${sparams.duration} min`);
        if (sparams.calculator_type) stepDetails.push(`Calculator: ${String(sparams.calculator_type)}`);
      } else if (atype === "bulk_edit_exam_questions") {
        const op = String(sparams.operation || "").trim().toLowerCase();
        if (!["remove_explanations", "shuffle_options", "strip_numbering", "mark_mandatory", "unmark_mandatory", "remove_duplicates"].includes(op)) {
          throw new h.BadRequestError(`Step ${idx + 1} has invalid bulk operation '${op}'.`);
        }
        stepDetails.push(`Operation: ${op.replace(/_/g, " ")}`);
      }
      cleanP = sparams;
    } else {
      const v = await validatePortalV2StagedAction(actor, atype, sparams, h, opts);
      cleanP = v.params;
      stepDetails = v.details;
    }

    if (atype === "create_exam" || atype === "duplicate_exam") hasPriorCreateExam = true;
    if (atype === "create_ce_exam") hasPriorCreateCeExam = true;
    if (!meta.reversible) allReversible = false;
    if (meta.cautionary) anyCautionary = true;

    validatedSteps.push({
      index: idx,
      action_type: atype,
      title: stitle,
      details: stepDetails.slice(0, 5),
      params: cleanP,
      reversible: Boolean(meta.reversible),
      cautionary: Boolean(meta.cautionary),
    });
  }

  return {
    plan_id: `plan_${crypto.randomBytes(6).toString("hex")}`,
    title: planTitle,
    summary: planSummary,
    steps: validatedSteps,
    reversible: allReversible,
    cautionary: anyCautionary,
    state: "pending",
  };
}

export async function executePortalPlanAction(params: {
  actor: PortalActor;
  actionParams: Record<string, unknown>;
  undo: boolean;
  undoPayload: Record<string, unknown>;
  helpers: PortalV2Helpers;
  execStepFn: (
    actor: PortalActor,
    actionType: string,
    stepParams: Record<string, unknown>,
    undo: boolean,
    undoPayload: Record<string, unknown>
  ) => Promise<Record<string, unknown>>;
  saveSnapshotFn?: typeof savePortalUndoSnapshot;
  consumeSnapshotFn?: typeof consumePortalUndoSnapshot;
}): Promise<Record<string, unknown>> {
  const {
    actor,
    actionParams,
    undo,
    undoPayload,
    helpers: h,
    execStepFn,
    saveSnapshotFn = savePortalUndoSnapshot,
    consumeSnapshotFn = consumePortalUndoSnapshot,
  } = params;
  const secret = h.getUndoSecret();

  if (undo) {
    verifyV2UndoPayload(secret, actor, "execute_plan", undoPayload, h.ForbiddenError);
    const snapId = String(undoPayload.snapshot_id || "").trim();
    const planTitle = String(undoPayload.title || "Multi-Step Plan").trim();
    const snap = snapId ? await consumeSnapshotFn(actor, snapId, "execute_plan") : null;
    const stepsToUndo = Array.isArray((snap as any)?.steps) ? ((snap as any).steps as Array<Record<string, any>>) : [];
    if (!stepsToUndo.length) {
      throw new h.BadRequestError("Composite Undo snapshot expired or was already undone.");
    }
    let undoneCnt = 0;
    for (let i = stepsToUndo.length - 1; i >= 0; i--) {
      const item = stepsToUndo[i];
      const stAtype = String(item.action_type || "").trim();
      const stUp = item.undo_payload && typeof item.undo_payload === "object" ? (item.undo_payload as Record<string, unknown>) : {};
      if (!stAtype || !Object.keys(stUp).length) continue;
      const ures = await execStepFn(actor, stAtype, {}, true, stUp);
      if (ures && ures.ok) undoneCnt += 1;
    }
    await h.audit(`Undid multi-step plan '${planTitle}' (${undoneCnt} step(s))`);
    return {
      ok: true,
      undone_count: undoneCnt,
      message: `Undid all ${undoneCnt} step(s) in '${planTitle}'.`,
      refresh_hint: "exams",
    };
  }

  const planTitle = String(actionParams.title || "Multi-Step Plan").trim().slice(0, 120) || "Multi-Step Plan";
  const rawSteps = Array.isArray(actionParams.steps) ? actionParams.steps : [];
  if (rawSteps.length < 2 || rawSteps.length > 5) {
    throw new h.BadRequestError("A multi-step plan must contain between 2 and 5 steps.");
  }

  for (let idx = 0; idx < rawSteps.length; idx++) {
    const st = rawSteps[idx] as Record<string, unknown>;
    if (!st || typeof st !== "object") throw new h.BadRequestError(`Step ${idx + 1} must be an object.`);
    const atype = String(st.action_type || "").trim();
    if (!PLAN_STEP_ACTION_ALLOWLIST.has(atype)) {
      throw new h.ForbiddenError(`Action '${atype}' is not permitted inside a multi-step plan.`);
    }
    const meta = WRITE_ACTION_SCHEMAS[atype];
    if (!meta || !meta.roles.includes(actor.role)) {
      if (actor.role === "admin") {
        throw new h.ForbiddenError(
          `Step ${idx + 1} ('${atype}') targets regular exam authoring. Administrators author Common Entrance exams only.`
        );
      }
      throw new h.ForbiddenError(`Step ${idx + 1} ('${atype}') requires School Administrator access.`);
    }
  }

  const completedUndos: Array<{ action_type: string; title: string; undo_payload: Record<string, unknown> }> = [];
  const stepResults: Array<{ index: number; action_type: string; title: string; message: string }> = [];
  let lastExamId: number | null = null;
  let lastExamName = "";
  let lastCeExamId: number | null = null;
  let lastCeExamName = "";
  let lastSectionId: number | null = null;
  let lastSectionName = "";

  for (let idx = 0; idx < rawSteps.length; idx++) {
    const st = rawSteps[idx] as Record<string, unknown>;
    const atype = String(st.action_type || "").trim();
    const stitle = String(st.title || atype.replace(/_/g, " ")).trim();
    const sp =
      st.params && typeof st.params === "object" && !Array.isArray(st.params)
        ? { ...(st.params as Record<string, unknown>) }
        : {};

    let res: Record<string, unknown>;
    try {
      for (const ck of ["ce_exam_id", "exam_id"]) {
        if (String(sp[ck] ?? "").trim() === "$prev_ce_exam") {
          if (!lastCeExamId) throw new Error(`Step ${idx + 1} requires a prior created Common Entrance exam.`);
          sp[ck] = lastCeExamId;
        }
      }
      for (const cnk of ["ce_exam_name", "exam_name"]) {
        if (String(sp[cnk] ?? "").trim() === "$prev_ce_exam") {
          if (!lastCeExamId && !lastCeExamName) {
            throw new Error(`Step ${idx + 1} requires a prior created Common Entrance exam.`);
          }
          if (lastCeExamId && !sp.ce_exam_id) sp.ce_exam_id = lastCeExamId;
          if (lastCeExamName) sp[cnk] = lastCeExamName;
        }
      }
      for (const ek of ["exam_id", "source_exam_id"]) {
        if (String(sp[ek] ?? "").trim() === "$prev_exam") {
          if (!lastExamId) throw new Error(`Step ${idx + 1} requires a prior created exam.`);
          sp[ek] = lastExamId;
        }
      }
      for (const nk of ["exam_name", "source_exam_name"]) {
        if (String(sp[nk] ?? "").trim() === "$prev_exam") {
          if (!lastExamId && !lastExamName) throw new Error(`Step ${idx + 1} requires a prior created exam.`);
          const idKey = nk === "source_exam_name" ? "source_exam_id" : "exam_id";
          if (lastExamId && !sp[idKey]) sp[idKey] = lastExamId;
          if (lastExamName) sp[nk] = lastExamName;
        }
      }
      if (String(sp.section_id ?? "").trim() === "$prev_section") {
        if (!lastSectionId) throw new Error(`Step ${idx + 1} requires a prior created section.`);
        sp.section_id = lastSectionId;
      }

      res = await execStepFn(actor, atype, sp, false, {});
      if (!res || !res.ok) {
        throw new Error(String(res?.message || `Step ${idx + 1} failed.`));
      }
    } catch (exc: any) {
      let rolledBack = 0;
      for (let rIdx = completedUndos.length - 1; rIdx >= 0; rIdx--) {
        const prev = completedUndos[rIdx];
        try {
          if (prev.undo_payload && Object.keys(prev.undo_payload).length) {
            const rres = await execStepFn(actor, prev.action_type, {}, true, prev.undo_payload);
            if (rres && rres.ok) rolledBack += 1;
          }
        } catch {
          // best-effort rollback of remaining prior steps
        }
      }
      throw new h.BadRequestError(
        `Plan stopped at step ${idx + 1} (${stitle}): ${exc?.message || "Step failed"}. Rolled back ${rolledBack} completed step(s).`
      );
    }

    stepResults.push({
      index: idx,
      action_type: atype,
      title: stitle,
      message: String(res.message || "Done."),
    });
    if (res.undo_payload && typeof res.undo_payload === "object") {
      completedUndos.push({
        action_type: atype,
        title: stitle,
        undo_payload: res.undo_payload as Record<string, unknown>,
      });
    }

    const candCeId = res.created_ce_exam_id ?? res.ce_exam_id;
    const candCeName = res.created_ce_exam_name ?? res.ce_exam_name;
    if (candCeId != null && Number.isFinite(Number(candCeId))) lastCeExamId = Number(candCeId);
    if (candCeName) lastCeExamName = String(candCeName);

    const candEid = res.created_exam_id ?? res.exam_id;
    const candEname = res.created_exam_name ?? res.exam_name;
    if (candEid != null && Number.isFinite(Number(candEid))) lastExamId = Number(candEid);
    if (candEname) lastExamName = String(candEname);
    const candSid = res.created_section_id ?? res.updated_section_id ?? res.section_id;
    const candSname = res.created_section_name ?? res.updated_section_name ?? res.section_name;
    if (candSid != null && Number.isFinite(Number(candSid))) lastSectionId = Number(candSid);
    if (candSname) lastSectionName = String(candSname);
  }

  let undoTok: Record<string, unknown> | undefined;
  if (completedUndos.length) {
    const snapId = await saveSnapshotFn(actor, "execute_plan", { title: planTitle, steps: completedUndos });
    undoTok = signV2UndoPayload(secret, actor, "execute_plan", {
      snapshot_id: snapId,
      step_count: completedUndos.length,
      title: planTitle,
    });
  }

  await h.audit(`Executed multi-step plan '${planTitle}' (${stepResults.length} step(s))`);
  return {
    ok: true,
    completed_count: stepResults.length,
    executed_steps: stepResults,
    message: `Completed all ${stepResults.length} step(s) in '${planTitle}'.`,
    ...(lastCeExamId ? { ce_exam_id: lastCeExamId } : {}),
    ...(lastExamId ? { exam_id: lastExamId, created_exam_id: lastExamId } : {}),
    ...(lastExamName ? { exam_name: lastExamName, created_exam_name: lastExamName } : {}),
    ...(lastSectionId ? { section_id: lastSectionId } : {}),
    ...(lastSectionName ? { section_name: lastSectionName } : {}),
    ...(undoTok ? { undo_payload: undoTok } : {}),
    refresh_hint: lastCeExamId ? "common_entrance" : "exams",
  };
}


