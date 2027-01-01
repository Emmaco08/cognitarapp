/**
 * CogniTara Global Agentic Copilot - Online Cloud Portal Postgres Read Tools & Confirmed Write Executors.
 *
 * Mirrors Offline Studio (`cognitara/services/copilot_tools.py`) 1-to-1 against Neon Postgres `portal_*` tables
 * with strict `school_id` isolation, strict Teacher RBAC (Spec Section 6.3), `portal_audit_logs` auditing,
 * and safe non-destructive `deactivate_exam` Undo parity.
 */

import crypto from "node:crypto";
import { getSql } from "./db";
import { logPortalAudit } from "./portal-audit";
import { isStudentAnswerCorrect } from "./portal-grading";
import { hashWerkzeugPassword } from "./werkzeug-password";
import { createProtectedHandover, generateSecureTemporaryPassword } from "./copilot-v12";
import { resolveStoredAnswerLetter } from "./ai-question-copilot";
import { AgentRole, READ_TOOL_CATALOG, WRITE_ACTION_CATALOG } from "./copilot-agent-prompt";
import { CE_TEACHER_READ_TOOL_TIERS, CE_TEACHER_WRITE_ACTION_TIERS, ceGrantsAllowTool, READ_TOOL_SCHEMAS, WRITE_ACTION_SCHEMAS } from "./copilot-schemas";
import {
  executePortalPlanAction,
  executePortalV2WriteAction,
  PortalV2Helpers,
  runPortalV2ReadTool,
  signV2UndoPayload,
  validatePortalStagedPlan as validatePortalStagedPlanV2,
  validatePortalV2StagedAction,
  verifyV2UndoPayload,
} from "./copilot-tools-v2";
import {
  ensurePortalCeSchema,
  ensurePortalV221Schema,
  resolveCanonicalAnswer,
  sanitizePortalImageData,
} from "./portal-schema";
import {
  getAccessiblePortalExamIds,
  getTeacherCeGrants,
  getTeacherExamAccess,
  hasPortalExamRole,
  type ExamAccessRole,
} from "./portal-auth";
import { listPortalSubjects, resolvePortalSubject } from "./subject-catalog";
import { normalizeBalanceMode, normalizeDifficulty, normalizeMix } from "./question-balancer";

const SAFE_HREF_RE = /^\/(?![\/\\])[^\x00-\x1f\x7f]*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function safeRelativeHref(raw: unknown): string | null {
  const s = String(raw || "").trim();
  if (!s || !SAFE_HREF_RE.test(s)) return null;
  return s;
}

export function parseBool(val: unknown, defaultVal = false): boolean {
  if (val === undefined || val === null) return defaultVal;
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  const s = String(val).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "yes" || s === "on") return true;
  if (s === "false" || s === "0" || s === "no" || s === "off" || s === "") return false;
  return defaultVal;
}

function requirePositiveInt(val: unknown, label: string): number {
  if (typeof val === "boolean" || val === null || val === undefined || String(val).trim() === "") {
    throw new CopilotBadRequestError(`Invalid or missing ${label}.`);
  }
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) {
    throw new CopilotBadRequestError(`Invalid or missing ${label}.`);
  }
  return n;
}

function requireUuid(val: unknown, label: string): string {
  const s = String(val || "").trim();
  if (!UUID_RE.test(s)) {
    throw new CopilotBadRequestError(`Invalid ${label}.`);
  }
  return s;
}

export interface PortalActor {
  schoolId: string;
  role: AgentRole;
  localId: number;
  username: string;
  displayName: string;
}

export class CopilotForbiddenError extends Error {
  status = 403;
}

export class CopilotBadRequestError extends Error {
  status = 400;
}

const EPHEMERAL_UNDO_SECRET = crypto.randomBytes(32);
const UNDO_TTL_SECONDS = 1800;

function getUndoHmacSecret(): Buffer {
  const envSecret =
    process.env.PORTAL_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.ADMIN_API_KEY ||
    process.env.SECRET_KEY ||
    "";
  return envSecret ? Buffer.from(envSecret, "utf8") : EPHEMERAL_UNDO_SECRET;
}

export function signCopilotUndoPayload(
  actor: PortalActor,
  actionType: string,
  payload: Record<string, unknown>
): Record<string, unknown> {
  return signV2UndoPayload(getUndoHmacSecret(), actor, actionType, payload);
}

export function verifyCopilotUndoPayload(
  actor: PortalActor,
  actionType: string,
  undoPayload: Record<string, unknown>
): void {
  verifyV2UndoPayload(getUndoHmacSecret(), actor, actionType, undoPayload, CopilotForbiddenError);
}

function signInsertUndoPayload(
  actor: PortalActor,
  examId: number,
  insertedIds: number[],
  createdExamId: number | null,
  createdSectionId: number | null,
  createdSectionIds: number[] = [],
  createdGroupId: number | null = null
): Record<string, unknown> {
  const exp = Math.floor(Date.now() / 1000) + UNDO_TTL_SECONDS;
  const idsCsv = insertedIds.map((x) => String(Math.trunc(x))).join(",");
  const csecIds = createdSectionIds.map((x) => Math.trunc(x)).filter((x) => x > 0);
  const csecCsv = csecIds.join(",");
  const cgPart = createdGroupId ? `|g:${Math.trunc(createdGroupId)}` : "";
  const msg = csecIds.length
    ? `${actor.schoolId}|${actor.role}|${actor.localId}|insert_questions_to_exam|${examId}|${createdExamId || 0}|${idsCsv}|${csecCsv}${cgPart}|${exp}`
    : `${actor.schoolId}|${actor.role}|${actor.localId}|insert_questions_to_exam|${examId}|${createdExamId || 0}|${idsCsv}${cgPart}|${exp}`;
  const sig = crypto.createHmac("sha256", getUndoHmacSecret()).update(msg, "utf8").digest("hex");
  return {
    exam_id: examId,
    inserted_ids: insertedIds,
    created_exam_id: createdExamId,
    created_section_id: createdSectionId,
    created_section_ids: csecIds,
    created_group_id: createdGroupId,
    undo_exp: exp,
    undo_sig: sig,
  };
}

function verifyInsertUndoPayload(
  actor: PortalActor,
  examId: number,
  insertedIds: number[],
  createdExamId: number | null,
  up: Record<string, unknown>,
  createdSectionIds: number[] = [],
  createdGroupId: number | null = null
): void {
  const rawSig = String(up.undo_sig || "").trim();
  const rawExp = up.undo_exp;
  if (!rawSig || rawExp === undefined || rawExp === null || typeof rawExp === "boolean") {
    throw new CopilotForbiddenError("Invalid or missing undo signature.");
  }
  const exp = Number(rawExp);
  if (!Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) {
    throw new CopilotForbiddenError("This undo token has expired.");
  }
  const idsCsv = insertedIds.map((x) => String(Math.trunc(x))).join(",");
  const csecIds = createdSectionIds.map((x) => Math.trunc(x)).filter((x) => x > 0);
  const csecCsv = csecIds.join(",");
  const cgPart = createdGroupId ? `|g:${Math.trunc(createdGroupId)}` : "";
  const msg = csecIds.length
    ? `${actor.schoolId}|${actor.role}|${actor.localId}|insert_questions_to_exam|${examId}|${createdExamId || 0}|${idsCsv}|${csecCsv}${cgPart}|${exp}`
    : `${actor.schoolId}|${actor.role}|${actor.localId}|insert_questions_to_exam|${examId}|${createdExamId || 0}|${idsCsv}${cgPart}|${exp}`;
  const expected = crypto.createHmac("sha256", getUndoHmacSecret()).update(msg, "utf8").digest("hex");
  const sigBuf = Buffer.from(rawSig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new CopilotForbiddenError("Invalid or tampered undo token.");
  }
}

/**
 * Pure RBAC predicate (Spec Section 6.3):
 *   - Admin: always allowed.
 *   - Teacher: exam.teacher_local_id === localId OR (exam.teacher_local_id == null AND exam_class in assignedClasses).
 *   - Another teacher's exam is strictly denied.
 */
export function canTeacherAccessPortalExam(
  role: AgentRole,
  teacherLocalId: number,
  assignedClasses: string[],
  exam: { teacher_local_id?: number | null; exam_class?: string | null }
): boolean {
  if (role === "admin") return true;
  const ownerId = exam.teacher_local_id;
  if (ownerId !== null && ownerId !== undefined) {
    return Number(ownerId) === Number(teacherLocalId);
  }
  const cls = String(exam.exam_class || "").trim().toLowerCase();
  if (!cls) return false;
  const set = new Set(assignedClasses.map((c) => c.trim().toLowerCase()).filter(Boolean));
  return set.has(cls);
}

/**
 * Pure item-difficulty computation over `portal_attempts.answers_json` (pins Review Focus #2).
 * Never alters `portal-sync.ts`; handles offline-synced attempts with empty `answers_json` gracefully.
 */
export function computePortalItemDifficulty(params: {
  examId: number;
  examName: string;
  examClass: string;
  order?: string;
  questions: Array<{
    local_id: number;
    section_local_id?: number | null;
    question: string;
    option1?: string;
    option2?: string;
    option3?: string;
    option4?: string;
    answer: string;
  }>;
  attempts: Array<{
    answers_json?: Record<string, unknown> | null;
    percentage?: number | string | null;
    origin?: string | null;
  }>;
}): Record<string, unknown> {
  const order = String(params.order || "hardest").trim().toLowerCase();
  const completedAttempts = params.attempts.length;
  const pcts = params.attempts.map((a) => Number(a.percentage || 0)).filter((n) => Number.isFinite(n));
  const overallAvg = pcts.length ? Math.round((pcts.reduce((x, y) => x + y, 0) / pcts.length) * 10) / 10 : 0;

  let attemptsWithItemData = 0;
  const countsByQ = new Map<number, { attempts: number; correct: number; wrongChoices: Map<string, number> }>();

  for (const att of params.attempts) {
    const ansObj = att.answers_json && typeof att.answers_json === "object" && !Array.isArray(att.answers_json)
      ? (att.answers_json as Record<string, unknown>)
      : null;
    if (!ansObj || Object.keys(ansObj).length === 0) continue;
    attemptsWithItemData += 1;

    for (const q of params.questions) {
      const qid = Number(q.local_id);
      const rawGiven = ansObj[String(qid)];
      if (rawGiven === undefined || rawGiven === null) continue;
      const given = String(rawGiven).trim();
      const o1 = String(q.option1 || "");
      const o2 = String(q.option2 || "");
      const o3 = String(q.option3 || "");
      const o4 = String(q.option4 || "");
      const correctText = String(q.answer || "").trim();
      const correctLetter = resolveStoredAnswerLetter(correctText, o1, o2, o3, o4);
      const isRight =
        Boolean(given) &&
        (isStudentAnswerCorrect(given, {
          answer: correctText,
          option1: o1,
          option2: o2,
          option3: o3,
          option4: o4,
        }) ||
          given.toUpperCase() === correctLetter);

      let entry = countsByQ.get(qid);
      if (!entry) {
        entry = { attempts: 0, correct: 0, wrongChoices: new Map() };
        countsByQ.set(qid, entry);
      }
      entry.attempts += 1;
      if (isRight) {
        entry.correct += 1;
      } else {
        const key = given || "(Blank)";
        entry.wrongChoices.set(key, (entry.wrongChoices.get(key) || 0) + 1);
      }
    }
  }

  const items: Array<Record<string, unknown>> = [];
  params.questions.forEach((q, i) => {
    const qid = Number(q.local_id);
    const stat = countsByQ.get(qid);
    if (!stat || stat.attempts === 0) return;
    const wrongCnt = stat.attempts - stat.correct;
    const accPct = Math.round((stat.correct / stat.attempts) * 1000) / 10;
    const wrongPct = Math.round((wrongCnt / stat.attempts) * 1000) / 10;

    let topWrong: string | null = null;
    let topWrongN = 0;
    for (const [choice, n] of stat.wrongChoices.entries()) {
      if (n > topWrongN) {
        topWrongN = n;
        topWrong = choice;
      }
    }

    const o1 = String(q.option1 || "");
    const o2 = String(q.option2 || "");
    const o3 = String(q.option3 || "");
    const o4 = String(q.option4 || "");
    items.push({
      question_index: i + 1,
      question_id: qid,
      section_id: q.section_local_id ?? null,
      question_text: String(q.question || "").slice(0, 240),
      correct_answer_letter: resolveStoredAnswerLetter(String(q.answer || ""), o1, o2, o3, o4),
      correct_answer_text: String(q.answer || ""),
      attempts: stat.attempts,
      correct_count: stat.correct,
      wrong_count: wrongCnt,
      accuracy_pct: accPct,
      wrong_pct: wrongPct,
      most_common_wrong_option: topWrong,
      avg_time_sec: null,
    });
  });

  if (order === "easiest") {
    items.sort(
      (a, b) =>
        Number(b.accuracy_pct) - Number(a.accuracy_pct) ||
        Number(b.attempts) - Number(a.attempts) ||
        Number(a.question_index) - Number(b.question_index)
    );
  } else {
    items.sort(
      (a, b) =>
        Number(a.accuracy_pct) - Number(b.accuracy_pct) ||
        Number(b.attempts) - Number(a.attempts) ||
        Number(a.question_index) - Number(b.question_index)
    );
  }

  const out: Record<string, unknown> = {
    exam_id: params.examId,
    exam_name: params.examName,
    class: params.examClass,
    completed_attempts: completedAttempts,
    attempts_with_item_data: attemptsWithItemData,
    overall_average_pct: overallAvg,
    analyzed_questions: items.length,
    items: items.slice(0, 30),
  };

  if (items.length === 0) {
    const hasOfflineOnly = completedAttempts > 0 && params.attempts.some((a) => String(a.origin || "") === "offline");
    out.item_data_unavailable_reason =
      completedAttempts === 0
        ? "No completed student attempts are recorded for this exam yet."
        : hasOfflineOnly
          ? `This exam has ${completedAttempts} completed attempt(s) synced from Offline Studio as summary scores (average ${overallAvg}%), without per-question response details. Run item-difficulty analysis in Offline Studio or on exams taken online.`
          : `This exam has ${completedAttempts} completed attempt(s) (average ${overallAvg}%), but per-question response details are not available.`;
  }

  return out;
}

async function getTeacherAssignedClasses(actor: PortalActor): Promise<string[]> {
  if (actor.role !== "teacher") return [];
  const sql = getSql();
  const rows = await sql`
    SELECT primary_class, classes_json, class_teacher_of
    FROM portal_teachers
    WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${actor.localId}
    LIMIT 1
  `;
  if (!rows.length) return [];
  const r = rows[0] as Record<string, any>;
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (val: unknown) => {
    const s = String(val || "").trim();
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s);
    }
  };
  push(r.primary_class);
  push(r.class_teacher_of);
  if (Array.isArray(r.classes_json)) {
    for (const c of r.classes_json) push(c);
  }
  if (out.length === 0) {
    const settingsRows = await sql`
      SELECT classes_json
      FROM portal_school_settings
      WHERE school_id = ${actor.schoolId}::uuid
      LIMIT 1
    `.catch(() => []);
    const schoolClasses = settingsRows[0]?.classes_json;
    if (Array.isArray(schoolClasses)) {
      for (const c of schoolClasses) push(c);
    }
  }
  return out;
}

async function getAccessibleExams(
  actor: PortalActor,
  minRole: ExamAccessRole = "editor"
): Promise<Array<Record<string, any>>> {
  await ensurePortalV221Schema();
  const sql = getSql();
  const rows = (await sql`
    SELECT local_id, name, exam_class, duration, active, teacher_local_id, specialisation,
           subject_tag, subject_local_id, max_warnings, calculator_type, deactivated, results_released,
           is_paused_all, difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard
    FROM portal_exams
    WHERE school_id = ${actor.schoolId}::uuid
    ORDER BY local_id DESC
  `) as Array<Record<string, any>>;
  if (actor.role === "admin") return rows;
  const [allowedIds, collabRows] = await Promise.all([
    getAccessiblePortalExamIds(sql, actor.schoolId, actor.localId, minRole),
    sql`
      SELECT exam_local_id, access_role FROM portal_exam_collaborators
      WHERE school_id = ${actor.schoolId}::uuid AND teacher_local_id = ${actor.localId} AND deleted_at IS NULL
    `.catch(() => []),
  ]);
  const allowedSet = new Set<number>(allowedIds);
  const roleMap = new Map<number, string>();
  for (const r of collabRows as Array<Record<string, any>>) {
    roleMap.set(Number(r.exam_local_id), String(r.access_role || "co_teacher"));
  }
  return rows
    .filter((e) => allowedSet.has(Number(e.local_id)))
    .map((e) => {
      const eid = Number(e.local_id);
      const accessRole =
        e.teacher_local_id != null && Number(e.teacher_local_id) === Number(actor.localId)
          ? "owner"
          : roleMap.get(eid) || "editor";
      return { ...e, access_role: accessRole };
    });
}

export async function resolvePortalExamForActor(
  actor: PortalActor,
  examId?: unknown,
  examName?: unknown,
  minRole: ExamAccessRole = "editor"
): Promise<Record<string, any>> {
  await ensurePortalV221Schema();
  const sql = getSql();

  if (examId !== undefined && examId !== null && String(examId).trim() !== "") {
    const eid = Number(examId);
    if (!Number.isFinite(eid) || eid <= 0) throw new CopilotBadRequestError("Invalid exam_id.");
    const rows = await sql`
      SELECT * FROM portal_exams
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Math.floor(eid)}
      LIMIT 1
    `;
    if (!rows.length) throw new CopilotBadRequestError(`Exam #${eid} was not found.`);
    const exam = rows[0] as Record<string, any>;
    if (actor.role !== "admin") {
      const role = await getTeacherExamAccess(sql, actor.schoolId, actor.localId, Math.floor(eid));
      if (!hasPortalExamRole(role, minRole)) {
        throw new CopilotForbiddenError(
          minRole === "owner"
            ? "Only the primary exam owner or a School Administrator can perform this action."
            : minRole === "co_teacher"
              ? "This action requires Exam Owner, Co-Teacher, or School Administrator access."
              : "You do not have permission to access this exam."
        );
      }
      return { ...exam, access_role: role };
    }
    return exam;
  }

  const accessible = await getAccessibleExams(actor, minRole);
  if (!accessible.length) throw new CopilotBadRequestError("No accessible exams found.");
  const q = String(examName || "").trim().toLowerCase();
  if (!q) return accessible[0];

  const exact = accessible.find((e) => String(e.name || "").trim().toLowerCase() === q);
  if (exact) return exact;
  const partial = accessible.find((e) =>
    `${e.name || ""} ${e.exam_class || ""} ${e.subject_tag || ""}`.toLowerCase().includes(q)
  );
  if (partial) return partial;

  if (actor.role === "teacher") {
    const other = await sql`
      SELECT local_id FROM portal_exams
      WHERE school_id = ${actor.schoolId}::uuid AND LOWER(name) LIKE ${`%${q}%`}
      LIMIT 1
    `;
    if (other.length) {
      const role = await getTeacherExamAccess(sql, actor.schoolId, actor.localId, Number(other[0].local_id));
      if (!hasPortalExamRole(role, minRole)) {
        throw new CopilotForbiddenError("You do not have permission to access that exam.");
      }
    }
  }
  throw new CopilotBadRequestError(`No accessible exam matching '${String(examName)}' was found.`);
}

async function getAccessibleStudents(actor: PortalActor): Promise<Array<Record<string, any>>> {
  const sql = getSql();
  const rows = (await sql`
    SELECT local_id, username, full_name, email, student_class, specialisation, status
    FROM portal_students
    WHERE school_id = ${actor.schoolId}::uuid
    ORDER BY student_class ASC, full_name ASC, username ASC
  `) as Array<Record<string, any>>;

  if (actor.role === "admin") return rows;

  const [assigned, exams] = await Promise.all([getTeacherAssignedClasses(actor), getAccessibleExams(actor)]);
  const assignedSet = new Set(assigned.map((c) => c.toLowerCase()));
  const examIds = exams.map((e) => Number(e.local_id));
  const attemptedSet = new Set<number>();

  if (examIds.length) {
    const attRows = await sql`
      SELECT DISTINCT student_local_id FROM portal_attempts
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${examIds}::int[])
    `;
    for (const r of attRows as Array<Record<string, any>>) {
      attemptedSet.add(Number(r.student_local_id));
    }
  }

  return rows.filter((s) => {
    const cls = String(s.student_class || "").trim().toLowerCase();
    return (cls && assignedSet.has(cls)) || attemptedSet.has(Number(s.local_id));
  });
}

function makePortalV2Helpers(
  auditFn?: (action: string, details?: string) => Promise<void>
): PortalV2Helpers {
  return {
    getAccessibleExams,
    getAccessibleStudents,
    getTeacherAssignedClasses,
    resolvePortalExamForActor,
    audit: auditFn || (async () => {}),
    parseBool,
    requirePositiveInt,
    requireUuid,
    safeRelativeHref,
    getUndoSecret: getUndoHmacSecret,
    ForbiddenError: CopilotForbiddenError,
    BadRequestError: CopilotBadRequestError,
  };
}

export async function validatePortalStagedAction(
  actor: PortalActor,
  actionType: string,
  params: Record<string, unknown> = {},
  opts?: { workingState?: Record<string, unknown> | null; memories?: Array<{ content?: string }> | null }
): Promise<{ params: Record<string, unknown>; details: string[] }> {
  return validatePortalV2StagedAction(actor, actionType, params, makePortalV2Helpers(), opts);
}

export async function validatePortalStagedPlan(
  actor: PortalActor,
  planSpec: Record<string, unknown> = {},
  opts?: { workingState?: Record<string, unknown> | null; memories?: Array<{ content?: string }> | null }
) {
  return validatePortalStagedPlanV2(actor, planSpec, makePortalV2Helpers(), opts);
}

// ---------------------------------------------------------------------------
// Read Tools (Postgres)
// ---------------------------------------------------------------------------

export async function runPortalReadTool(
  actor: PortalActor,
  toolName: string,
  args: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
  const meta = READ_TOOL_SCHEMAS[toolName] || READ_TOOL_CATALOG[toolName];
  if (!meta) throw new CopilotBadRequestError(`Unknown read tool: ${toolName}`);
  if (!meta.roles.includes(actor.role)) {
    let ceAllowed = false;
    if (actor.role === "teacher" && Object.hasOwn(CE_TEACHER_READ_TOOL_TIERS, toolName)) {
      await ensurePortalV221Schema();
      const grants = await getTeacherCeGrants(getSql(), actor.schoolId, actor.localId);
      ceAllowed = ceGrantsAllowTool(
        grants.map((g) => ({ ce_exam_id: g.ce_exam_local_id, permission_level: g.permission_level })),
        toolName,
        false
      );
    }
    if (!ceAllowed) {
      throw new CopilotForbiddenError(`Tool '${toolName}' requires admin access.`);
    }
  }

  const v2Res = await runPortalV2ReadTool(actor, toolName, args, makePortalV2Helpers());
  if (v2Res !== null) return v2Res;

  const sql = getSql();

  if (toolName === "get_school_overview") {
    const [exams, students] = await Promise.all([getAccessibleExams(actor), getAccessibleStudents(actor)]);
    const examIds = exams.map((e) => Number(e.local_id));
    let completedAttempts = 0;
    let liveAttempts = 0;
    let avgScore = 0;
    let warningsCount = 0;

    if (examIds.length) {
      const [attAgg, warnAgg] = await Promise.all([
        sql`
          SELECT
            COUNT(*) FILTER (WHERE submitted = TRUE)::int AS comp,
            COUNT(*) FILTER (WHERE submitted = FALSE AND status = 'in_progress')::int AS live,
            AVG(percentage) FILTER (WHERE submitted = TRUE) AS avg_pct
          FROM portal_attempts
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${examIds}::int[])
        `,
        sql`
          SELECT COUNT(*)::int AS cnt FROM portal_warning_logs
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${examIds}::int[])
        `,
      ]);
      completedAttempts = Number(attAgg[0]?.comp || 0);
      liveAttempts = Number(attAgg[0]?.live || 0);
      avgScore = Math.round(Number(attAgg[0]?.avg_pct || 0) * 10) / 10;
      warningsCount = Number(warnAgg[0]?.cnt || 0);
    }

    const activeExams = exams.filter((e) => Boolean(e.active) && !Boolean(e.deactivated)).length;
    const deactivatedExams = exams.filter((e) => Boolean(e.deactivated)).length;
    const approvedInScope = students.filter((s) => String(s.status || "approved") === "approved").length;

    const out: Record<string, unknown> = {
      scope: actor.role === "admin" ? "school" : "teacher",
      school_wide_access: actor.role === "admin",
      total_exams: exams.length,
      active_exams: activeExams,
      inactive_exams: Math.max(0, exams.length - activeExams - deactivatedExams),
      deactivated_exams: deactivatedExams,
      approved_students: approvedInScope,
      students_in_scope: approvedInScope,
      completed_attempts: completedAttempts,
      live_in_progress_attempts: liveAttempts,
      average_score_pct: avgScore,
      warnings_logged: warningsCount,
    };

    if (actor.role === "admin") {
      const tCnt = await sql`SELECT COUNT(*)::int AS cnt FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid`;
      out.pending_student_approvals = students.filter((s) => String(s.status || "") === "pending").length;
      out.total_teachers = Number(tCnt[0]?.cnt || 0);
    } else {
      const assigned = await getTeacherAssignedClasses(actor);
      out.assigned_classes = assigned;
      out.scope_note =
        "Teacher accounts only see students and exams in their assigned classes. Viewing the total student population across the entire school requires a School Administrator account.";
    }
    return out;
  }

  if (toolName === "list_exams") {
    const clsFilter = String(args.class_name || "").trim().toLowerCase();
    const query = String(args.query || "").trim().toLowerCase();
    const activeOnly = parseBool(args.active_only, false);
    const inactiveOnly = parseBool(args.inactive_only, false);

    const exams = await getAccessibleExams(actor);
    const filtered = exams
      .filter((e) => {
        if (clsFilter && String(e.exam_class || "").trim().toLowerCase() !== clsFilter) return false;
        if (activeOnly && !(Boolean(e.active) && !Boolean(e.deactivated))) return false;
        if (inactiveOnly && (Boolean(e.active) || Boolean(e.deactivated))) return false;
        if (query && !`${e.name || ""} ${e.exam_class || ""} ${e.subject_tag || ""}`.toLowerCase().includes(query)) {
          return false;
        }
        return true;
      })
      .slice(0, 30);

    const ids = filtered.map((e) => Number(e.local_id));
    const qMap = new Map<number, number>();
    const aMap = new Map<number, { cnt: number; avg: number | null }>();
    const sMap = new Map<number, Array<{ id: number; name: string; active: boolean }>>();
    if (ids.length) {
      const [qRows, aRows, sRows] = await Promise.all([
        sql`
          SELECT exam_local_id, COUNT(*)::int AS cnt FROM portal_questions
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${ids}::int[])
          GROUP BY exam_local_id
        `,
        sql`
          SELECT exam_local_id, COUNT(*)::int AS cnt, AVG(percentage) AS avg_pct FROM portal_attempts
          WHERE school_id = ${actor.schoolId}::uuid AND submitted = TRUE AND exam_local_id = ANY(${ids}::int[])
          GROUP BY exam_local_id
        `,
        sql`
          SELECT local_id, exam_local_id, section_name, active FROM portal_exam_sections
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${ids}::int[])
          ORDER BY section_order ASC, local_id ASC
        `,
      ]);
      for (const r of qRows as Array<Record<string, any>>) qMap.set(Number(r.exam_local_id), Number(r.cnt || 0));
      for (const r of aRows as Array<Record<string, any>>) {
        aMap.set(Number(r.exam_local_id), {
          cnt: Number(r.cnt || 0),
          avg: r.avg_pct !== null ? Math.round(Number(r.avg_pct) * 10) / 10 : null,
        });
      }
      for (const r of sRows as Array<Record<string, any>>) {
        const eid = Number(r.exam_local_id);
        const arr = sMap.get(eid) || [];
        arr.push({
          id: Number(r.local_id),
          name: String(r.section_name || "Section A"),
          active: r.active !== false,
        });
        sMap.set(eid, arr);
      }
    }

    return {
      exams: filtered.map((e) => {
        const id = Number(e.local_id);
        const att = aMap.get(id);
        return {
          id,
          name: String(e.name || ""),
          class: String(e.exam_class || ""),
          subject_tag: String(e.subject_tag || "General"),
          duration: Number(e.duration || 30),
          active: Boolean(e.active),
          deactivated: Boolean(e.deactivated),
          results_released: Boolean(e.results_released),
          question_count: qMap.get(id) || 0,
          completed_attempts: att?.cnt || 0,
          avg_score_pct: att?.avg ?? null,
          sections: sMap.get(id) || [],
        };
      }),
      total_matched: filtered.length,
    };
  }

  if (toolName === "get_exam_results_summary") {
    const exam = await resolvePortalExamForActor(actor, args.exam_id, args.exam_name, "co_teacher");
    const eid = Number(exam.local_id);
    const rows = (await sql`
      SELECT a.student_local_id, a.score, a.total, a.percentage, a.warnings_count,
             s.full_name, s.username, s.student_class
      FROM portal_attempts a
      LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
      WHERE a.school_id = ${actor.schoolId}::uuid AND a.exam_local_id = ${eid} AND a.submitted = TRUE
      ORDER BY a.percentage DESC, a.score DESC
    `) as Array<Record<string, any>>;

    const pcts = rows.map((r) => Number(r.percentage || 0));
    const sortedPcts = [...pcts].sort((x, y) => x - y);
    const mid = Math.floor(sortedPcts.length / 2);
    const median = sortedPcts.length
      ? sortedPcts.length % 2 === 1
        ? sortedPcts[mid]
        : (sortedPcts[mid - 1] + sortedPcts[mid]) / 2
      : 0;
    const passed = pcts.filter((p) => p >= 50).length;
    const dist = { "A (75+)": 0, "B (65-74)": 0, "C (55-64)": 0, "D (45-54)": 0, "F (<45)": 0 };
    for (const p of pcts) {
      if (p >= 75) dist["A (75+)"]++;
      else if (p >= 65) dist["B (65-74)"]++;
      else if (p >= 55) dist["C (55-64)"]++;
      else if (p >= 45) dist["D (45-54)"]++;
      else dist["F (<45)"]++;
    }
    const fmt = (r: Record<string, any>) => ({
      student_id: Number(r.student_local_id),
      name: String(r.full_name || r.username || `Student #${r.student_local_id}`),
      class: String(r.student_class || ""),
      score: Number(r.score || 0),
      total: Number(r.total || 0),
      percentage: Math.round(Number(r.percentage || 0) * 10) / 10,
      warnings: Number(r.warnings_count || 0),
    });
    return {
      exam_id: eid,
      exam_name: String(exam.name || ""),
      class: String(exam.exam_class || ""),
      completed_attempts: rows.length,
      average_pct: pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : 0,
      median_pct: Math.round(median * 10) / 10,
      highest_pct: pcts.length ? Math.round(Math.max(...pcts) * 10) / 10 : 0,
      lowest_pct: pcts.length ? Math.round(Math.min(...pcts) * 10) / 10 : 0,
      pass_rate_pct: pcts.length ? Math.round((passed / pcts.length) * 1000) / 10 : 0,
      grade_distribution: dist,
      top_students: rows.slice(0, 5).map(fmt),
      struggling_students: rows.slice(-5).reverse().map(fmt),
    };
  }

  if (toolName === "get_exam_item_difficulty") {
    const exam = await resolvePortalExamForActor(actor, args.exam_id, args.exam_name, "co_teacher");
    const eid = Number(exam.local_id);
    const [qRows, attRows] = await Promise.all([
      sql`
        SELECT local_id, section_local_id, question, option1, option2, option3, option4, answer
        FROM portal_questions
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
        ORDER BY COALESCE(section_local_id, 0) ASC, display_order ASC, local_id ASC
      `,
      sql`
        SELECT answers_json, percentage, origin
        FROM portal_attempts
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND submitted = TRUE
      `,
    ]);
    return computePortalItemDifficulty({
      examId: eid,
      examName: String(exam.name || ""),
      examClass: String(exam.exam_class || ""),
      order: String(args.order || "hardest"),
      questions: qRows as any[],
      attempts: attRows as any[],
    });
  }

  if (toolName === "get_exam_questions") {
    const exam = await resolvePortalExamForActor(actor, args.exam_id, args.exam_name);
    const eid = Number(exam.local_id);
    const limit = Math.max(1, Math.min(30, Number(args.limit || 30)));
    const secId = args.section_id ? Number(args.section_id) : null;
    const rows = secId
      ? await sql`
          SELECT local_id, section_local_id, question, option1, option2, option3, option4, answer, explanation
          FROM portal_questions
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND section_local_id = ${secId}
          ORDER BY display_order ASC, local_id ASC LIMIT ${limit}
        `
      : await sql`
          SELECT local_id, section_local_id, question, option1, option2, option3, option4, answer, explanation
          FROM portal_questions
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
          ORDER BY COALESCE(section_local_id, 0) ASC, display_order ASC, local_id ASC LIMIT ${limit}
        `;
    return {
      exam_id: eid,
      exam_name: String(exam.name || ""),
      questions: (rows as Array<Record<string, any>>).map((r, idx) => {
        const o1 = String(r.option1 || "");
        const o2 = String(r.option2 || "");
        const o3 = String(r.option3 || "");
        const o4 = String(r.option4 || "");
        return {
          index: idx + 1,
          id: Number(r.local_id),
          section_id: r.section_local_id ?? null,
          question: String(r.question || "").slice(0, 280),
          A: o1.slice(0, 120),
          B: o2.slice(0, 120),
          C: o3.slice(0, 120),
          D: o4.slice(0, 120),
          answer: resolveStoredAnswerLetter(String(r.answer || ""), o1, o2, o3, o4),
          explanation: String(r.explanation || "").slice(0, 180),
        };
      }),
    };
  }

  if (toolName === "search_students") {
    const q = String(args.query || "").trim().toLowerCase();
    const cls = String(args.class_name || "").trim().toLowerCase();
    const st = String(args.status || "").trim().toLowerCase();
    const accessible = await getAccessibleStudents(actor);
    const matched = accessible
      .filter((s) => {
        if (cls && String(s.student_class || "").trim().toLowerCase() !== cls) return false;
        if (st && String(s.status || "approved").trim().toLowerCase() !== st) return false;
        if (q && !`${s.full_name || ""} ${s.username || ""} ${s.student_class || ""}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .slice(0, 30);

    const sids = matched.map((s) => Number(s.local_id));
    const teacherExamIds =
      actor.role === "teacher" ? (await getAccessibleExams(actor)).map((e) => Number(e.local_id)) : null;
    const avgMap = new Map<number, { cnt: number; avg: number | null }>();
    if (sids.length && (teacherExamIds === null || teacherExamIds.length > 0)) {
      const aRows =
        teacherExamIds !== null
          ? await sql`
              SELECT student_local_id, COUNT(*)::int AS cnt, AVG(percentage) AS avg_pct
              FROM portal_attempts
              WHERE school_id = ${actor.schoolId}::uuid AND submitted = TRUE
                AND student_local_id = ANY(${sids}::int[])
                AND exam_local_id = ANY(${teacherExamIds}::int[])
              GROUP BY student_local_id
            `
          : await sql`
              SELECT student_local_id, COUNT(*)::int AS cnt, AVG(percentage) AS avg_pct
              FROM portal_attempts
              WHERE school_id = ${actor.schoolId}::uuid AND submitted = TRUE AND student_local_id = ANY(${sids}::int[])
              GROUP BY student_local_id
            `;
      for (const r of aRows as Array<Record<string, any>>) {
        avgMap.set(Number(r.student_local_id), {
          cnt: Number(r.cnt || 0),
          avg: r.avg_pct !== null ? Math.round(Number(r.avg_pct) * 10) / 10 : null,
        });
      }
    }
    return {
      students: matched.map((s) => {
        const id = Number(s.local_id);
        const stAvg = avgMap.get(id);
        return {
          id,
          full_name: String(s.full_name || s.username || ""),
          username: String(s.username || ""),
          class: String(s.student_class || ""),
          specialisation: String(s.specialisation || "General"),
          status: String(s.status || "approved"),
          exams_taken: stAvg?.cnt || 0,
          average_pct: stAvg?.avg ?? null,
        };
      }),
      count: matched.length,
    };
  }

  if (toolName === "get_student_performance") {
    const accessible = await getAccessibleStudents(actor);
    let target: Record<string, any> | undefined;
    if (args.student_id !== undefined && args.student_id !== null && String(args.student_id).trim() !== "") {
      const targetSid = requirePositiveInt(args.student_id, "student_id");
      target = accessible.find((s) => Number(s.local_id) === targetSid);
      if (!target && actor.role === "teacher") {
        const exists = await sql`
          SELECT 1 FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${targetSid} LIMIT 1
        `;
        if (exists.length) throw new CopilotForbiddenError("You do not have permission to view this student.");
      }
    } else if (args.student_name) {
      const q = String(args.student_name).trim().toLowerCase();
      target = accessible.find((s) => `${s.full_name || ""} ${s.username || ""}`.toLowerCase().includes(q));
    }
    if (!target) throw new CopilotBadRequestError("Student not found in your accessible scope.");

    const sid = Number(target.local_id);
    const accessibleExamIdList = (await getAccessibleExams(actor, "co_teacher")).map((e) => Number(e.local_id));
    const accessibleExamIds = new Set(accessibleExamIdList);
    const rows = (await sql`
      SELECT a.exam_local_id, a.score, a.total, a.percentage, a.warnings_count, e.name AS exam_name, e.subject_tag
      FROM portal_attempts a
      LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
      WHERE a.school_id = ${actor.schoolId}::uuid AND a.student_local_id = ${sid} AND a.submitted = TRUE
      ORDER BY a.completed_at DESC
    `) as Array<Record<string, any>>;

    const history = rows
      .filter((r) => actor.role === "admin" || accessibleExamIds.has(Number(r.exam_local_id)))
      .slice(0, 20)
      .map((r) => ({
        exam_id: Number(r.exam_local_id),
        exam_name: String(r.exam_name || `Exam #${r.exam_local_id}`),
        subject: String(r.subject_tag || "General"),
        score: Number(r.score || 0),
        total: Number(r.total || 0),
        percentage: Math.round(Number(r.percentage || 0) * 10) / 10,
        warnings: Number(r.warnings_count || 0),
      }));
    const pcts = history.map((h) => h.percentage);
    const cAvgRow =
      actor.role === "teacher"
        ? accessibleExamIdList.length
          ? await sql`
              SELECT AVG(a.percentage) AS avg_pct
              FROM portal_attempts a
              JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
              WHERE a.school_id = ${actor.schoolId}::uuid AND a.submitted = TRUE
                AND s.student_class = ${String(target.student_class || "")}
                AND a.exam_local_id = ANY(${accessibleExamIdList}::int[])
            `
          : [{ avg_pct: null }]
        : await sql`
            SELECT AVG(a.percentage) AS avg_pct
            FROM portal_attempts a
            JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
            WHERE a.school_id = ${actor.schoolId}::uuid AND a.submitted = TRUE AND s.student_class = ${String(target.student_class || "")}
          `;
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
      username: String(target.username || ""),
      class: studentCls,
      exams_taken: history.length,
      average_pct: pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : 0,
      class_average_pct: cAvgRow[0]?.avg_pct != null ? Math.round(Number(cAvgRow[0].avg_pct) * 10) / 10 : null,
      best_pct: pcts.length ? Math.max(...pcts) : null,
      lowest_pct: pcts.length ? Math.min(...pcts) : null,
      history,
      actor_is_form_teacher: Boolean(actorFormCls),
      actor_form_class: actorFormCls,
      can_promote_this_student: canPromote,
    };
  }

  if (toolName === "get_class_analytics") {
    const clsFilter = String(args.class_name || "").trim().toLowerCase();
    const exams = await getAccessibleExams(actor, "co_teacher");
    const examIds = exams.map((e) => Number(e.local_id));
    const attRows = examIds.length
      ? ((await sql`
          SELECT exam_local_id, percentage FROM portal_attempts
          WHERE school_id = ${actor.schoolId}::uuid AND submitted = TRUE AND exam_local_id = ANY(${examIds}::int[])
        `) as Array<Record<string, any>>)
      : [];

    const pctsByExam = new Map<number, number[]>();
    for (const r of attRows) {
      const id = Number(r.exam_local_id);
      const arr = pctsByExam.get(id) || [];
      arr.push(Number(r.percentage || 0));
      pctsByExam.set(id, arr);
    }

    const byClass = new Map<string, { exams: Array<{ exam_id: number; name: string; attempts: number; avg_pct: number | null }>; allPcts: number[] }>();
    for (const e of exams) {
      const cname = String(e.exam_class || "Unassigned").trim() || "Unassigned";
      if (clsFilter && cname.toLowerCase() !== clsFilter) continue;
      const eid = Number(e.local_id);
      const ep = pctsByExam.get(eid) || [];
      const avgE = ep.length ? Math.round((ep.reduce((a, b) => a + b, 0) / ep.length) * 10) / 10 : null;
      const b = byClass.get(cname) || { exams: [], allPcts: [] };
      b.exams.push({ exam_id: eid, name: String(e.name || ""), attempts: ep.length, avg_pct: avgE });
      b.allPcts.push(...ep);
      byClass.set(cname, b);
    }

    const classes = Array.from(byClass.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, 20)
      .map(([cname, b]) => {
        const passed = b.allPcts.filter((p) => p >= 50).length;
        const weakest = b.exams
          .filter((x) => x.avg_pct !== null)
          .sort((a, b2) => Number(a.avg_pct) - Number(b2.avg_pct))
          .slice(0, 3);
        return {
          class: cname,
          exam_count: b.exams.length,
          completed_attempts: b.allPcts.length,
          average_pct: b.allPcts.length ? Math.round((b.allPcts.reduce((x, y) => x + y, 0) / b.allPcts.length) * 10) / 10 : 0,
          pass_rate_pct: b.allPcts.length ? Math.round((passed / b.allPcts.length) * 1000) / 10 : 0,
          weakest_exams: weakest,
        };
      });
    return { classes };
  }

  if (toolName === "compare_classes") {
    const exams = await getAccessibleExams(actor, "co_teacher");
    const examIds = exams.map((e) => Number(e.local_id));
    const attRows = examIds.length
      ? ((await sql`
          SELECT exam_local_id, percentage
          FROM portal_attempts
          WHERE school_id = ${actor.schoolId}::uuid
            AND submitted = TRUE
            AND exam_local_id = ANY(${examIds}::int[])
        `) as Array<Record<string, any>>)
      : [];
    const pctsByExam = new Map<number, number[]>();
    for (const r of attRows) {
      const id = Number(r.exam_local_id);
      const arr = pctsByExam.get(id) || [];
      arr.push(Number(r.percentage || 0));
      pctsByExam.set(id, arr);
    }
    const byClass = new Map<string, { exams: number; pcts: number[] }>();
    for (const e of exams) {
      const cname = String(e.exam_class || "Unassigned").trim() || "Unassigned";
      const cur = byClass.get(cname) || { exams: 0, pcts: [] };
      cur.exams += 1;
      cur.pcts.push(...(pctsByExam.get(Number(e.local_id)) || []));
      byClass.set(cname, cur);
    }
    const classes = Array.from(byClass.entries())
      .map(([class_name, b]) => {
        const attempts = b.pcts.length;
        const avg = attempts ? Math.round((b.pcts.reduce((x, y) => x + y, 0) / attempts) * 10) / 10 : 0;
        const pass = attempts ? Math.round((b.pcts.filter((p) => p >= 50).length / attempts) * 1000) / 10 : 0;
        return { class_name, exams: b.exams, attempts, average_pct: avg, pass_rate_pct: pass };
      })
      .sort((a, b) => b.average_pct - a.average_pct || a.class_name.localeCompare(b.class_name))
      .slice(0, 25);
    return { classes };
  }

  if (toolName === "list_pending_students") {
    const clsFilter = String(args.class_name || "").trim().toLowerCase();
    const rows = (await sql`
      SELECT local_id, username, full_name, email, student_class, specialisation, updated_at
      FROM portal_students
      WHERE school_id = ${actor.schoolId}::uuid AND status = 'pending'
      ORDER BY local_id DESC LIMIT 30
    `) as Array<Record<string, any>>;
    const out = rows
      .filter((r) => !clsFilter || String(r.student_class || "").trim().toLowerCase() === clsFilter)
      .map((r) => ({
        id: Number(r.local_id),
        username: String(r.username || ""),
        full_name: String(r.full_name || r.username || ""),
        email: String(r.email || ""),
        class: String(r.student_class || ""),
        specialisation: String(r.specialisation || "General"),
      }));
    return { pending_students: out, count: out.length };
  }

  if (toolName === "list_teachers") {
    const [tRows, eRows] = await Promise.all([
      sql`
        SELECT local_id, username, full_name, primary_class, classes_json, class_teacher_of
        FROM portal_teachers
        WHERE school_id = ${actor.schoolId}::uuid
        ORDER BY local_id ASC LIMIT 30
      `,
      sql`
        SELECT teacher_local_id, COUNT(*)::int AS cnt FROM portal_exams
        WHERE school_id = ${actor.schoolId}::uuid AND teacher_local_id IS NOT NULL
        GROUP BY teacher_local_id
      `,
    ]);
    const cntMap = new Map<number, number>();
    for (const r of eRows as Array<Record<string, any>>) cntMap.set(Number(r.teacher_local_id), Number(r.cnt || 0));
    const teachers = (tRows as Array<Record<string, any>>).map((t) => ({
      id: Number(t.local_id),
      username: String(t.username || ""),
      full_name: String(t.full_name || t.username || ""),
      teaching_classes: Array.isArray(t.classes_json) ? t.classes_json : [t.primary_class].filter(Boolean),
      class_teacher_of: String(t.class_teacher_of || ""),
      exam_count: cntMap.get(Number(t.local_id)) || 0,
    }));
    return { teachers, count: teachers.length };
  }

  if (toolName === "get_warning_logs") {
    const limit = Math.max(1, Math.min(30, Number(args.limit || 20)));
    let allowedExamIds = new Set((await getAccessibleExams(actor, "co_teacher")).map((e) => Number(e.local_id)));
    if (args.exam_id) {
      const ex = await resolvePortalExamForActor(actor, args.exam_id, undefined, "co_teacher");
      allowedExamIds = new Set([Number(ex.local_id)]);
    }
    const studentQ = String(args.student_name || "").trim().toLowerCase();
    const rows = (await sql`
      SELECT id, student_name, exam_local_id, exam_name, warning_type, message, created_at
      FROM portal_warning_logs
      WHERE school_id = ${actor.schoolId}::uuid
      ORDER BY created_at DESC LIMIT 100
    `) as Array<Record<string, any>>;

    const out = rows
      .filter((r) => {
        if ((actor.role === "teacher" || args.exam_id) && !allowedExamIds.has(Number(r.exam_local_id))) return false;
        if (studentQ && !String(r.student_name || "").toLowerCase().includes(studentQ)) return false;
        return true;
      })
      .slice(0, limit)
      .map((r) => ({
        id: Number(r.id),
        student_name: String(r.student_name || ""),
        exam_id: Number(r.exam_local_id),
        exam_name: String(r.exam_name || ""),
        message: String(r.message || r.warning_type || ""),
        timestamp: String(r.created_at || ""),
      }));
    return { warnings: out, count: out.length };
  }

  if (toolName === "get_audit_logs") {
    const limit = Math.max(1, Math.min(30, Number(args.limit || 20)));
    const rows = (await sql`
      SELECT id, actor_role, actor_username, action, details, created_at
      FROM portal_audit_logs
      WHERE school_id = ${actor.schoolId}::uuid
      ORDER BY created_at DESC LIMIT ${limit}
    `) as Array<Record<string, any>>;
    return {
      logs: rows.map((r) => ({
        id: Number(r.id),
        user_role: String(r.actor_role || ""),
        username: String(r.actor_username || ""),
        action: String(r.action || ""),
        details: String(r.details || ""),
        timestamp: String(r.created_at || ""),
      })),
      count: rows.length,
    };
  }

  if (toolName === "get_live_attempts") {
    let allowedExamIds = new Set((await getAccessibleExams(actor, "co_teacher")).map((e) => Number(e.local_id)));
    if (args.exam_id || args.exam_name) {
      const ex = await resolvePortalExamForActor(actor, args.exam_id, args.exam_name, "co_teacher");
      allowedExamIds = new Set([Number(ex.local_id)]);
    }
    const pausedOnly = parseBool(args.paused_only, false);
    const resumeReqOnly = parseBool(args.resume_requested_only, false);
    const rows = (await sql`
      SELECT a.id, a.student_local_id, a.exam_local_id, a.warnings_count, a.is_paused,
             a.resume_requested, a.remaining_time, s.full_name, s.username, e.name AS exam_name
      FROM portal_attempts a
      LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
      LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
      WHERE a.school_id = ${actor.schoolId}::uuid AND a.submitted = FALSE AND a.status = 'in_progress'
      ORDER BY a.started_at DESC LIMIT 80
    `) as Array<Record<string, any>>;

    const scoped = rows.filter((r) => allowedExamIds.has(Number(r.exam_local_id)));
    const pausedCount = scoped.filter((r) => Boolean(r.is_paused)).length;
    const resumeRequestsCount = scoped.filter((r) => Boolean(r.resume_requested)).length;

    const out = scoped
      .filter((r) => {
        if (pausedOnly && !Boolean(r.is_paused)) return false;
        if (resumeReqOnly && !Boolean(r.resume_requested)) return false;
        return true;
      })
      .slice(0, 30)
      .map((r) => ({
        attempt_id: String(r.id),
        student_id: Number(r.student_local_id),
        student_name: String(r.full_name || r.username || ""),
        exam_id: Number(r.exam_local_id),
        exam_name: String(r.exam_name || ""),
        warnings_count: Number(r.warnings_count || 0),
        is_paused: Boolean(r.is_paused),
        resume_requested: Boolean(r.resume_requested),
        remaining_time_sec: Number(r.remaining_time || 0),
      }));
    return {
      scope: actor.role === "admin" ? "school" : "teacher",
      live_attempts: out,
      count: out.length,
      paused_count: pausedCount,
      resume_requests_count: resumeRequestsCount,
    };
  }

  throw new CopilotBadRequestError(`Unhandled read tool: ${toolName}`);
}

// ---------------------------------------------------------------------------
// Confirmed Write Actions + Unified HMAC Undo (Postgres)
// ---------------------------------------------------------------------------

export async function executePortalWriteAction(
  actor: PortalActor,
  actionType: string,
  params: Record<string, unknown> = {},
  undo = false,
  undoPayload: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
  const meta = WRITE_ACTION_SCHEMAS[actionType] || WRITE_ACTION_CATALOG[actionType];
  if (!meta) throw new CopilotBadRequestError(`Unsupported action: ${actionType}`);
  if (!meta.roles.includes(actor.role)) {
    if (actor.role === "admin") {
      throw new CopilotForbiddenError(
        `Administrators cannot perform '${actionType}' on regular school exams. Subject Teachers author regular exams; Administrators create and author Common Entrance exams.`
      );
    }
    let ceAllowed = false;
    if (actor.role === "teacher" && Object.hasOwn(CE_TEACHER_WRITE_ACTION_TIERS, actionType)) {
      await ensurePortalV221Schema();
      const grants = await getTeacherCeGrants(getSql(), actor.schoolId, actor.localId);
      ceAllowed = ceGrantsAllowTool(
        grants.map((g) => ({ ce_exam_id: g.ce_exam_local_id, permission_level: g.permission_level })),
        actionType,
        true
      );
    }
    if (!ceAllowed) {
      throw new CopilotForbiddenError(`Action '${actionType}' requires admin permissions.`);
    }
  }

  if (actionType === "navigate") {
    const href = safeRelativeHref(params.href);
    if (!href) throw new CopilotBadRequestError("Invalid navigation target.");
    if (actor.role === "teacher" && href.toLowerCase().startsWith("/admin")) {
      throw new CopilotForbiddenError("Administrator pages require School Administrator access.");
    }
    return { ok: true, message: "Ready to navigate.", href };
  }

  const audit = (action: string, details = "") =>
    logPortalAudit({
      schoolId: actor.schoolId,
      actorRole: actor.role,
      actorUsername: actor.username,
      action: `[Copilot] ${action}`,
      details,
    });

  if (actionType === "execute_plan") {
    return executePortalPlanAction({
      actor,
      actionParams: params,
      undo,
      undoPayload,
      helpers: makePortalV2Helpers(audit),
      execStepFn: executePortalWriteAction,
    });
  }

  const v2Res = await executePortalV2WriteAction(
    actor,
    actionType,
    params,
    undo,
    undoPayload,
    makePortalV2Helpers(audit)
  );
  if (v2Res !== null) return v2Res;

  if (undo && actionType !== "insert_questions_to_exam") {
    verifyCopilotUndoPayload(actor, actionType, undoPayload);
  }

  const res = await runLegacyPortalWriteAction(actor, actionType, params, undo, undoPayload, audit);
  if (
    !undo &&
    actionType !== "insert_questions_to_exam" &&
    res.undo_payload &&
    typeof res.undo_payload === "object" &&
    !Array.isArray(res.undo_payload)
  ) {
    res.undo_payload = signCopilotUndoPayload(
      actor,
      actionType,
      res.undo_payload as Record<string, unknown>
    );
  }
  return res;
}

async function runLegacyPortalWriteAction(
  actor: PortalActor,
  actionType: string,
  params: Record<string, unknown>,
  undo: boolean,
  undoPayload: Record<string, unknown>,
  audit: (action: string, details?: string) => Promise<void>
): Promise<Record<string, unknown>> {
  const sql = getSql();

  if (actionType === "toggle_exam_active") {
    if (undo) {
      const eid = requirePositiveInt(undoPayload.exam_id, "exam_id");
      const prev = parseBool(undoPayload.prev_active, false);
      const ex = await resolvePortalExamForActor(actor, eid, undefined, "co_teacher");
      await sql`
        UPDATE portal_exams SET active = ${prev}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
      `;
      await audit(`Restored exam '${ex.name}' active=${prev}`);
      return { ok: true, message: `Restored '${ex.name}' to ${prev ? "active" : "inactive"}.`, refresh_hint: "exams" };
    }
    const ex = await resolvePortalExamForActor(actor, params.exam_id, params.exam_name, "co_teacher");
    const eid = Number(ex.local_id);
    const prev = Boolean(ex.active);
    const next = params.active !== undefined ? parseBool(params.active, !prev) : !prev;
    await sql`
      UPDATE portal_exams SET active = ${next}, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
    `;
    await audit(`${next ? "Activated" : "Stopped"} exam '${ex.name}' (#${eid})`);
    return {
      ok: true,
      exam_name: ex.name, exam_id: eid, active: next,
      message: `${next ? "Activated" : "Stopped"} '${ex.name}'.`,
      undo_payload: { exam_id: eid, prev_active: prev },
      refresh_hint: "exams",
    };
  }

  if (actionType === "deactivate_exam" || actionType === "reactivate_exam") {
    if (undo) {
      const eid = requirePositiveInt(undoPayload.exam_id, "exam_id");
      const prevActive = parseBool(undoPayload.prev_active, false);
      const prevDeact = parseBool(undoPayload.prev_deactivated, false);
      const ex = await resolvePortalExamForActor(actor, eid, undefined, "co_teacher");
      if (!prevDeact) {
        await sql`
          UPDATE portal_exams
          SET active = ${prevActive}, deactivated = FALSE, deactivation_note = '', deactivated_at = NULL, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
        `;
      } else {
        await sql`
          UPDATE portal_exams SET active = ${prevActive}, deactivated = ${prevDeact}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
        `;
      }
      await audit(`Undid deactivate/reactivate on '${ex.name}'`);
      return { ok: true, message: `Restored '${ex.name}' to its previous status.`, refresh_hint: "exams" };
    }
    const ex = await resolvePortalExamForActor(actor, params.exam_id, params.exam_name, "co_teacher");
    const eid = Number(ex.local_id);
    const prevActive = Boolean(ex.active);
    const prevDeact = Boolean(ex.deactivated);
    const liveRow = await sql`
      SELECT COUNT(*)::int AS cnt FROM portal_attempts
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
        AND submitted = FALSE AND status = 'in_progress'
    `;
    const liveCnt = Number(liveRow[0]?.cnt || 0);

    if (actionType === "deactivate_exam") {
      const note = String(params.note || params.reason || "").trim().slice(0, 240);
      await sql`
        UPDATE portal_exams
        SET active = FALSE, deactivated = TRUE, deactivation_note = ${note}, deactivated_at = NOW(), updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
      `;
      await audit(`Deactivated exam '${ex.name}' (#${eid})`, `live untouched=${liveCnt}`);
      return {
        ok: true,
        message: liveCnt
          ? `Deactivated '${ex.name}'. ${liveCnt} live attempt(s) were left untouched.`
          : `Deactivated '${ex.name}'.`,
        live_attempts_untouched: liveCnt,
        undo_payload: { exam_id: eid, prev_active: prevActive, prev_deactivated: prevDeact },
        refresh_hint: "exams",
      };
    }

    await sql`
      UPDATE portal_exams SET deactivated = FALSE, deactivation_note = '', deactivated_at = NULL, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
    `;
    await audit(`Reactivated exam '${ex.name}' (#${eid})`);
    return {
      ok: true,
      message: `Reactivated '${ex.name}'.`,
      undo_payload: { exam_id: eid, prev_active: prevActive, prev_deactivated: prevDeact },
      refresh_hint: "exams",
    };
  }

  if (actionType === "toggle_result_release") {
    if (actor.role === "teacher") {
      const st = await sql`SELECT allow_teacher_release FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`;
      if (st.length && st[0].allow_teacher_release === false) {
        throw new CopilotForbiddenError("School settings do not allow teachers to toggle result release.");
      }
    }
    if (undo) {
      const eid = requirePositiveInt(undoPayload.exam_id, "exam_id");
      const prev = parseBool(undoPayload.prev_released, false);
      const ex = await resolvePortalExamForActor(actor, eid, undefined, "co_teacher");
      await sql`UPDATE portal_exams SET results_released = ${prev}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}`;
      await sql`UPDATE portal_attempts SET results_released = ${prev}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND submitted = TRUE`;
      await audit(`Restored result visibility for '${ex.name}'`);
      return { ok: true, message: `Restored result visibility for '${ex.name}'.`, refresh_hint: "results" };
    }
    const ex = await resolvePortalExamForActor(actor, params.exam_id, params.exam_name, "co_teacher");
    const eid = Number(ex.local_id);
    const prev = Boolean(ex.results_released);
    const next = params.released !== undefined ? parseBool(params.released, !prev) : !prev;
    await sql`UPDATE portal_exams SET results_released = ${next}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}`;
    await sql`UPDATE portal_attempts SET results_released = ${next}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND submitted = TRUE`;
    await audit(`${next ? "Released" : "Hid"} results for '${ex.name}'`);
    return {
      ok: true,
      message: `${next ? "Released" : "Hid"} results for '${ex.name}'.`,
      undo_payload: { exam_id: eid, prev_released: prev },
      refresh_hint: "results",
    };
  }

  if (actionType === "create_exam") {
    await ensurePortalV221Schema();
    if (undo) {
      const eid = requirePositiveInt(undoPayload.exam_id, "exam_id");
      const ex = await resolvePortalExamForActor(actor, eid, undefined, "owner");
      if (actor.role === "teacher") {
        if (ex.teacher_local_id === null || ex.teacher_local_id === undefined || Number(ex.teacher_local_id) !== Number(actor.localId)) {
          throw new CopilotForbiddenError("Teachers can only undo exams they created themselves.");
        }
      }
      const [attCnt, qCnt] = await Promise.all([
        sql`SELECT COUNT(*)::int AS cnt FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`,
        sql`SELECT COUNT(*)::int AS cnt FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`,
      ]);
      if (Number(attCnt[0]?.cnt || 0) > 0) {
        return { ok: false, message: "Cannot undo exam creation because students already attempted it." };
      }
      if (Number(qCnt[0]?.cnt || 0) > 0) {
        return { ok: false, message: "Cannot undo exam creation because this exam already contains questions." };
      }
      await sql`DELETE FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
      await sql`DELETE FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}`;
      await audit(`Undid creation of empty exam '${ex.name}'`);
      return { ok: true, message: `Removed newly created exam '${ex.name}'.`, refresh_hint: "exams" };
    }
    const name = String(params.name || "").trim().slice(0, 140);
    let className = String(params.class_name || params.class || "").trim().slice(0, 60);
    if (!name) throw new CopilotBadRequestError("Exam name and class_name are required.");
    if (actor.role === "teacher") {
      const assignedList = await getTeacherAssignedClasses(actor);
      const assigned = new Set(assignedList.map((c) => c.trim().toLowerCase()));
      if ((!className || className.toLowerCase() === "general") && !assigned.has("general") && assignedList.length > 0) {
        className = assignedList[0];
      }
      if (!className) throw new CopilotBadRequestError("Exam name and class_name are required.");
      if (!assigned.has(className.toLowerCase())) {
        throw new CopilotForbiddenError(`You are not assigned to create exams for '${className}'.`);
      }
    } else if (!className) {
      throw new CopilotBadRequestError("Exam name and class_name are required.");
    }
    const duration = Math.max(5, Math.min(360, Number(params.duration || 30)));
    const rawSubjInput = String(params.subject_tag || "").trim().slice(0, 60);
    const rawSubj = rawSubjInput || "General";
    const reqSubjId = params.subject_id ? requirePositiveInt(params.subject_id, "subject_id") : null;
    let resolvedSubj = await resolvePortalSubject(actor.schoolId, rawSubj, { subjectLocalId: reqSubjId });
    if (!resolvedSubj && (!rawSubjInput || rawSubj.toLowerCase() === "general")) {
      const catalog = await listPortalSubjects(actor.schoolId, false, false);
      const nameLow = name.toLowerCase();
      const matchedFromTitle = catalog.find(
        (s) => s.name && s.name.length >= 3 && nameLow.includes(s.name.toLowerCase())
      );
      resolvedSubj = matchedFromTitle || catalog[0] || null;
    }
    if (!resolvedSubj) {
      const catalog = await listPortalSubjects(actor.schoolId, false, false);
      const sample = catalog.slice(0, 12).map((s) => s.name).join(", ");
      throw new CopilotBadRequestError(
        `'${rawSubj}' is not a registered subject in your school catalog. Pick a registered subject (e.g. ${sample || "General"}) or ask a School Administrator to register it.`
      );
    }
    const subjectTag = resolvedSubj.name;
    const subjectLocalId = resolvedSubj.local_id;
    const spec = String(params.specialisation || "General").trim().slice(0, 60) || "General";
    const calc = ["none", "simple", "advanced"].includes(String(params.calculator_type || "").toLowerCase())
      ? String(params.calculator_type).toLowerCase()
      : "none";
    const maxWarn = Math.max(1, Math.min(20, Number(params.max_warnings || 5)));
    const balMode = normalizeBalanceMode(params.difficulty_balance_mode || "balanced_auto");
    const [mixE, mixM, mixH] = normalizeMix(
      params.difficulty_mix_easy !== undefined ? Number(params.difficulty_mix_easy) : 30,
      params.difficulty_mix_medium !== undefined ? Number(params.difficulty_mix_medium) : 50,
      params.difficulty_mix_hard !== undefined ? Number(params.difficulty_mix_hard) : 20
    );
    const teacherLocalId =
      actor.role === "teacher" ? actor.localId : params.teacher_id ? requirePositiveInt(params.teacher_id, "teacher_id") : null;

    // Match portal authoring routes: exams >= 100001, sections >= 300001 so offline SQLite IDs never collide on sync.
    const [maxEx, maxSec] = await Promise.all([
      sql`SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS m FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT GREATEST(300000, COALESCE(MAX(local_id), 300000))::int AS m FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid`,
    ]);
    const newEid = Number(maxEx[0]?.m || 100000) + 1;
    const newSecId = Number(maxSec[0]?.m || 300000) + 1;

    await sql`
      INSERT INTO portal_exams (
        school_id, local_id, name, exam_class, duration, active, teacher_local_id,
        specialisation, subject_tag, subject_local_id, max_warnings, calculator_type,
        difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard, created_online
      ) VALUES (
        ${actor.schoolId}::uuid, ${newEid}, ${name}, ${className}, ${duration}, FALSE, ${teacherLocalId},
        ${spec}, ${subjectTag}, ${subjectLocalId}, ${maxWarn}, ${calc},
        ${balMode}, ${mixE}, ${mixM}, ${mixH}, TRUE
      )
    `;
    await sql`
      INSERT INTO portal_exam_sections (school_id, local_id, exam_local_id, section_name, section_order, active)
      VALUES (${actor.schoolId}::uuid, ${newSecId}, ${newEid}, 'Section A', 1, TRUE)
    `;
    await audit(`Created exam '${name}' (#${newEid}) for ${className}`);
    const href = actor.role === "admin" ? `/admin/exams-management` : `/teacher/exam/${newEid}/questions`;
    return {
      ok: true,
      exam_id: newEid,
      section_id: newSecId,
      created_exam_id: newEid,
      created_exam_name: name,
      created_section_id: newSecId,
      created_section_name: "Section A",
      subject_tag: subjectTag,
      subject_id: subjectLocalId,
      href,
      message: `Created '${name}' (${className}, ${subjectTag}, ${duration} min) with Section A.`,
      undo_payload: { exam_id: newEid },
      refresh_hint: "exams",
    };
  }

  if (actionType === "pause_or_resume_attempt") {
    if (undo) {
      if (!Array.isArray(undoPayload.snapshots)) {
        throw new CopilotBadRequestError("Invalid undo snapshots payload.");
      }
      const verified: Array<{ id: string; prevPaused: boolean }> = [];
      for (const s of undoPayload.snapshots as Array<Record<string, unknown>>) {
        const attUuid = requireUuid(s?.id, "attempt_id");
        const prevPaused = parseBool(s?.prev_paused, false);
        const rows = (await sql`
          SELECT id, exam_local_id FROM portal_attempts
          WHERE school_id = ${actor.schoolId}::uuid AND id = ${attUuid}::uuid AND submitted = FALSE
          LIMIT 1
        `) as Array<Record<string, any>>;
        if (!rows.length) continue;
        await resolvePortalExamForActor(actor, Number(rows[0].exam_local_id), undefined, "co_teacher");
        verified.push({ id: attUuid, prevPaused });
      }
      for (const item of verified) {
        if (item.prevPaused) {
          await sql`
            UPDATE portal_attempts
            SET is_paused = TRUE,
                remaining_time = GREATEST(0, EXTRACT(EPOCH FROM (authoritative_deadline - NOW()))::int),
                updated_at = NOW()
            WHERE school_id = ${actor.schoolId}::uuid AND id = ${item.id}::uuid AND submitted = FALSE AND is_paused = FALSE
          `;
        } else {
          await sql`
            UPDATE portal_attempts
            SET is_paused = FALSE,
                resume_requested = FALSE,
                authoritative_deadline = NOW() + (GREATEST(60, COALESCE(remaining_time, 60)) * INTERVAL '1 second'),
                updated_at = NOW()
            WHERE school_id = ${actor.schoolId}::uuid AND id = ${item.id}::uuid AND submitted = FALSE AND is_paused = TRUE
          `;
        }
      }
      await audit(`Undid pause/resume on ${verified.length} attempt(s)`);
      return { ok: true, message: `Restored pause state on ${verified.length} attempt(s).`, refresh_hint: "support" };
    }
    const pauseFlag = String(params.mode || "pause").trim().toLowerCase() === "pause";
    let targets: Array<Record<string, any>> = [];
    if (params.attempt_id) {
      const attUuid = requireUuid(params.attempt_id, "attempt_id");
      const rows = (await sql`
        SELECT id, exam_local_id, is_paused FROM portal_attempts
        WHERE school_id = ${actor.schoolId}::uuid AND id = ${attUuid}::uuid AND submitted = FALSE
      `) as Array<Record<string, any>>;
      if (!rows.length) throw new CopilotBadRequestError("Live attempt not found.");
      await resolvePortalExamForActor(actor, rows[0].exam_local_id, undefined, "co_teacher");
      targets = rows;
    } else {
      const ex = await resolvePortalExamForActor(actor, params.exam_id, params.exam_name, "co_teacher");
      targets = (await sql`
        SELECT id, exam_local_id, is_paused FROM portal_attempts
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${Number(ex.local_id)}
          AND submitted = FALSE AND status = 'in_progress'
      `) as Array<Record<string, any>>;
    }
    if (!targets.length) return { ok: true, message: "No live in-progress attempts matched.", undo_payload: { snapshots: [] } };
    const snaps = targets.map((t) => ({ id: String(t.id), prev_paused: Boolean(t.is_paused) }));
    for (const t of targets) {
      if (pauseFlag) {
        await sql`
          UPDATE portal_attempts
          SET is_paused = TRUE,
              remaining_time = GREATEST(0, EXTRACT(EPOCH FROM (authoritative_deadline - NOW()))::int),
              updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND id = ${String(t.id)}::uuid AND submitted = FALSE AND is_paused = FALSE
        `;
      } else {
        await sql`
          UPDATE portal_attempts
          SET is_paused = FALSE,
              resume_requested = FALSE,
              authoritative_deadline = NOW() + (GREATEST(60, COALESCE(remaining_time, 60)) * INTERVAL '1 second'),
              updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND id = ${String(t.id)}::uuid AND submitted = FALSE AND is_paused = TRUE
        `;
      }
    }
    await audit(`${pauseFlag ? "Paused" : "Resumed"} ${targets.length} live attempt(s)`);
    return {
      ok: true,
      message: `${pauseFlag ? "Paused" : "Resumed"} ${targets.length} live attempt(s).`,
      undo_payload: { snapshots: snaps },
      refresh_hint: "support",
    };
  }

  if (actionType === "approve_pending_students") {
    const approveAll = parseBool(params.approve_all, false);
    const rawIdsSupplied = params.pending_ids !== undefined || params.pending_id !== undefined;
    const rawList = Array.isArray(params.pending_ids)
      ? params.pending_ids
      : params.pending_id !== undefined && params.pending_id !== null
        ? [params.pending_id]
        : [];
    const ids = rawList
      .filter((x) => typeof x !== "boolean" && String(x).trim() !== "")
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    const clsFilter = String(params.class_name || "").trim();

    if (rawIdsSupplied && !ids.length) {
      throw new CopilotBadRequestError("No valid numeric pending student IDs were provided.");
    }
    if (!approveAll && !clsFilter && !ids.length) {
      throw new CopilotBadRequestError("Specify pending_id/pending_ids, class_name, or approve_all=true.");
    }

    let updated: Array<Record<string, any>> = [];
    if (ids.length) {
      updated = (await sql`
        UPDATE portal_students SET status = 'approved', updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND status = 'pending' AND local_id = ANY(${ids}::int[])
        RETURNING local_id
      `) as any[];
    } else if (clsFilter) {
      updated = (await sql`
        UPDATE portal_students SET status = 'approved', updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND status = 'pending' AND LOWER(student_class) = LOWER(${clsFilter})
        RETURNING local_id
      `) as any[];
    } else {
      updated = (await sql`
        UPDATE portal_students SET status = 'approved', updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND status = 'pending'
        RETURNING local_id
      `) as any[];
    }
    await audit(`Approved ${updated.length} pending student(s)`);
    return {
      ok: true,
      approved_count: updated.length,
      message: updated.length ? `Approved ${updated.length} pending student(s).` : "No matching pending students found.",
      refresh_hint: "approvals",
    };
  }

  if (actionType === "reject_pending_student") {
    const pid =
      params.pending_id !== undefined && params.pending_id !== null && String(params.pending_id).trim() !== ""
        ? requirePositiveInt(params.pending_id, "pending_id")
        : null;
    const uname = String(params.username || "").trim();
    const deleted = pid
      ? ((await sql`
          DELETE FROM portal_students
          WHERE school_id = ${actor.schoolId}::uuid AND status = 'pending' AND local_id = ${pid}
          RETURNING username, full_name
        `) as any[])
      : uname
        ? ((await sql`
            DELETE FROM portal_students
            WHERE school_id = ${actor.schoolId}::uuid AND status = 'pending' AND LOWER(username) = LOWER(${uname})
            RETURNING username, full_name
          `) as any[])
        : [];
    if (!deleted.length) throw new CopilotBadRequestError("Pending student registration not found.");
    await audit(`Rejected pending registration '${deleted[0].username}'`);
    return {
      ok: true,
      message: `Rejected pending registration for ${deleted[0].full_name || deleted[0].username}.`,
      refresh_hint: "approvals",
    };
  }

  if (actionType === "reset_student_attempt") {
    const ex = await resolvePortalExamForActor(actor, params.exam_id, params.exam_name, "co_teacher");
    const eid = Number(ex.local_id);
    let sid =
      params.student_id !== undefined && params.student_id !== null && String(params.student_id).trim() !== ""
        ? requirePositiveInt(params.student_id, "student_id")
        : 0;
    if (!sid && params.student_name) {
      const q = `%${String(params.student_name).trim()}%`;
      const srow = await sql`
        SELECT local_id FROM portal_students
        WHERE school_id = ${actor.schoolId}::uuid AND (full_name ILIKE ${q} OR username ILIKE ${q})
        LIMIT 1
      `;
      if (srow.length) sid = Number(srow[0].local_id);
    }
    if (!sid) throw new CopilotBadRequestError("Specify student_id or student_name to reset an attempt.");
    const del = (await sql`
      DELETE FROM portal_attempts
      WHERE school_id = ${actor.schoolId}::uuid AND student_local_id = ${sid} AND exam_local_id = ${eid}
      RETURNING id
    `) as any[];
    if (!del.length) throw new CopilotBadRequestError("No attempt found for that student and exam.");
    await audit(`Reset attempt for student #${sid} on '${ex.name}' (#${eid})`);
    return { ok: true, message: `Reset attempt on '${ex.name}'. The student can retake it now.`, refresh_hint: "attempts" };
  }

  if (actionType === "add_class") {
    const row = await sql`SELECT classes_json FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`;
    if (!row.length) {
      throw new CopilotBadRequestError("School settings have not been synced to the portal yet.");
    }
    const curClasses: string[] = Array.isArray(row[0]?.classes_json) ? (row[0].classes_json as string[]).map(String) : [];
    if (undo) {
      const cname = String(undoPayload.class_name || "").trim();
      if (!cname) throw new CopilotBadRequestError("class_name is required to undo.");
      const enrolled = await sql`
        SELECT COUNT(*)::int AS cnt FROM portal_students
        WHERE school_id = ${actor.schoolId}::uuid AND LOWER(student_class) = LOWER(${cname})
      `;
      const stuCnt = Number(enrolled[0]?.cnt || 0);
      if (stuCnt > 0) {
        return { ok: false, message: `Cannot undo removing '${cname}' because ${stuCnt} student(s) are enrolled in it.` };
      }
      const next = curClasses.filter((c) => c.toLowerCase() !== cname.toLowerCase());
      await sql`
        UPDATE portal_school_settings SET classes_json = ${JSON.stringify(next)}::jsonb, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid
      `;
      await audit(`Undid adding class '${cname}'`);
      return { ok: true, message: `Removed class '${cname}'.`, refresh_hint: "settings" };
    }
    const cname = String(params.class_name || "").trim().slice(0, 50);
    if (!cname) throw new CopilotBadRequestError("class_name is required.");
    if (curClasses.some((c) => c.toLowerCase() === cname.toLowerCase())) {
      return { ok: true, message: `Class '${cname}' already exists.` };
    }
    const next = [...curClasses, cname];
    await sql`
      UPDATE portal_school_settings SET classes_json = ${JSON.stringify(next)}::jsonb, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid
    `;
    await audit(`Added class '${cname}'`);
    return { ok: true, message: `Added class '${cname}'.`, undo_payload: { class_name: cname }, refresh_hint: "settings" };
  }

  if (actionType === "create_student") {
    if (undo) {
      const sid = requirePositiveInt(undoPayload.student_id, "student_id");
      const att = await sql`SELECT COUNT(*)::int AS cnt FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND student_local_id = ${sid}`;
      if (Number(att[0]?.cnt || 0) > 0) {
        return { ok: false, message: "Cannot undo student creation because they already have exam attempts." };
      }
      await sql`DELETE FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}`;
      await audit(`Undid creating student #${sid}`);
      return { ok: true, message: "Removed newly created student.", refresh_hint: "students" };
    }
    const fullName = String(params.full_name || "").trim().slice(0, 120);
    const username = String(params.username || "").trim().toLowerCase().slice(0, 60);
    const className = String(params.class_name || params.class || "").trim().slice(0, 60);
    if (!fullName || !username || !className) throw new CopilotBadRequestError("full_name, username, and class_name are required.");
    const dup = await sql`SELECT 1 FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND LOWER(username) = ${username} LIMIT 1`;
    if (dup.length) throw new CopilotBadRequestError(`Student username '${username}' already exists.`);
    const policy: "auto" | "custom" =
      String(params.password_policy || "").trim().toLowerCase() === "custom" ? "custom" : "auto";
    const tempPw = generateSecureTemporaryPassword();
    const maxS = await sql`SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS m FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND local_id < 900000`;
    const newSid = Number(maxS[0]?.m || 100000) + 1;
    await sql`
      INSERT INTO portal_students (
        school_id, local_id, username, password_hash, full_name, email, student_class, specialisation, status, created_online
      ) VALUES (
        ${actor.schoolId}::uuid, ${newSid}, ${username}, ${hashWerkzeugPassword(tempPw)},
        ${fullName}, ${String(params.email || "").trim().slice(0, 120)},
        ${className}, ${String(params.specialisation || "General").trim().slice(0, 60)}, 'approved', TRUE
      )
    `;
    const handover = await createProtectedHandover({
      actor,
      operationId: `create_student:${newSid}`,
      accountKind: "student",
      accountLocalId: newSid,
      username,
      fullName,
      className,
      policy,
      plaintextPassword: policy === "auto" ? tempPw : undefined,
    });
    await audit(`Created student '${fullName}' (@${username}) in ${className}`);
    return {
      ok: true,
      status: "succeeded",
      student_id: newSid,
      username,
      full_name: fullName,
      student_class: className,
      handover_id: handover.handover_id,
      handover_policy: handover.policy,
      handover_expires_at: handover.expires_at,
      handover_subject: {
        account_kind: "student" as const,
        username,
        full_name: fullName,
        class_name: className,
      },
      message: `Registered ${fullName} (@${username}, ${className}). Open Sign-in details to share credentials privately.`,
      undo_payload: { student_id: newSid },
      refresh_hint: "students",
    };
  }

  if (actionType === "create_teacher") {
    if (undo) {
      const tid = requirePositiveInt(undoPayload.teacher_id, "teacher_id");
      const ex = await sql`SELECT COUNT(*)::int AS cnt FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid AND teacher_local_id = ${tid}`;
      if (Number(ex[0]?.cnt || 0) > 0) {
        return { ok: false, message: "Cannot undo teacher creation because they already own exams." };
      }
      await sql`DELETE FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${tid}`;
      await audit(`Undid creating teacher #${tid}`);
      return { ok: true, message: "Removed newly created teacher.", refresh_hint: "teachers" };
    }
    const fullName = String(params.full_name || "").trim().slice(0, 120);
    const username = String(params.username || "").trim().toLowerCase().slice(0, 60);
    if (!fullName || !username) throw new CopilotBadRequestError("full_name and username are required.");
    const dup = await sql`SELECT 1 FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid AND LOWER(username) = ${username} LIMIT 1`;
    if (dup.length) throw new CopilotBadRequestError(`Teacher username '${username}' already exists.`);
    const classesArr = Array.isArray(params.teaching_classes)
      ? params.teaching_classes.map((c) => String(c || "").trim()).filter(Boolean)
      : String(params.teaching_classes || params.classes || params.assigned_classes || "")
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean);
    const policy: "auto" | "custom" =
      String(params.password_policy || "").trim().toLowerCase() === "custom" ? "custom" : "auto";
    const tempPw = generateSecureTemporaryPassword();
    const maxT = await sql`SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS m FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid`;
    const newTid = Number(maxT[0]?.m || 100000) + 1;
    await sql`
      INSERT INTO portal_teachers (
        school_id, local_id, username, password_hash, full_name, primary_class, classes_json, class_teacher_of, created_online
      ) VALUES (
        ${actor.schoolId}::uuid, ${newTid}, ${username}, ${hashWerkzeugPassword(tempPw)},
        ${fullName}, ${classesArr[0] || ""}, ${JSON.stringify(classesArr)}::jsonb,
        ${String(params.class_teacher_of || "").trim().slice(0, 60)}, TRUE
      )
    `;
    const handover = await createProtectedHandover({
      actor,
      operationId: `create_teacher:${newTid}`,
      accountKind: "teacher",
      accountLocalId: newTid,
      username,
      fullName,
      className: classesArr[0] || "",
      policy,
      plaintextPassword: policy === "auto" ? tempPw : undefined,
    });
    await audit(`Created teacher '${fullName}' (@${username})`);
    return {
      ok: true,
      status: "succeeded",
      teacher_id: newTid,
      username,
      full_name: fullName,
      handover_id: handover.handover_id,
      handover_policy: handover.policy,
      handover_expires_at: handover.expires_at,
      handover_subject: {
        account_kind: "teacher" as const,
        username,
        full_name: fullName,
        class_name: classesArr[0] || "",
      },
      message: `Created teacher ${fullName} (@${username}). Open Sign-in details to share credentials privately.`,
      undo_payload: { teacher_id: newTid },
      refresh_hint: "teachers",
    };
  }

  if (actionType === "toggle_online_portal") {
    const curRow = await sql`
      SELECT online_portal_enabled, online_teachers_enabled, online_students_enabled, online_portal_notice
      FROM schools WHERE id = ${actor.schoolId}::uuid LIMIT 1
    `;
    const prev = (curRow[0] || {}) as Record<string, any>;
    const src = undo ? undoPayload : params;
    const nextPortal = src.online_portal_enabled !== undefined ? parseBool(src.online_portal_enabled, Boolean(prev.online_portal_enabled)) : Boolean(prev.online_portal_enabled);
    const nextTeachers = src.online_teachers_enabled !== undefined ? parseBool(src.online_teachers_enabled, Boolean(prev.online_teachers_enabled)) : Boolean(prev.online_teachers_enabled);
    const nextStudents = src.online_students_enabled !== undefined ? parseBool(src.online_students_enabled, Boolean(prev.online_students_enabled)) : Boolean(prev.online_students_enabled);
    const nextNotice = src.online_portal_notice !== undefined ? String(src.online_portal_notice).trim().slice(0, 280) : String(prev.online_portal_notice || "");

    await sql`
      UPDATE schools
      SET online_portal_enabled = ${nextPortal},
          online_teachers_enabled = ${nextTeachers},
          online_students_enabled = ${nextStudents},
          online_portal_notice = ${nextNotice}
      WHERE id = ${actor.schoolId}::uuid
    `;
    await audit(undo ? "Restored Online Portal access flags" : `Updated Online Portal access (enabled=${nextPortal})`);
    return {
      ok: true,
      message: undo
        ? "Restored previous Online Portal access settings."
        : `Updated Online Portal access (Portal: ${nextPortal ? "On" : "Off"}, Teachers: ${nextTeachers ? "On" : "Off"}, Students: ${nextStudents ? "On" : "Off"}).`,
      undo_payload: undo
        ? undefined
        : {
            online_portal_enabled: Boolean(prev.online_portal_enabled),
            online_teachers_enabled: Boolean(prev.online_teachers_enabled),
            online_students_enabled: Boolean(prev.online_students_enabled),
            online_portal_notice: String(prev.online_portal_notice || ""),
          },
      refresh_hint: "control",
    };
  }

  if (actionType === "update_exam_settings") {
    await ensurePortalV221Schema();
    if (undo) {
      const eid = requirePositiveInt(undoPayload.exam_id, "exam_id");
      const ex = await resolvePortalExamForActor(actor, eid);
      const curCalcRaw = String(ex.calculator_type || "none").trim().toLowerCase();
      const curCalc = ["none", "simple", "advanced"].includes(curCalcRaw) ? curCalcRaw : "none";
      const rawDur = Number(undoPayload.prev_duration ?? ex.duration ?? 30);
      const prevDur = Math.max(5, Math.min(360, Number.isFinite(rawDur) ? Math.round(rawDur) : Number(ex.duration || 30)));
      let prevCalc = String(undoPayload.prev_calculator_type || curCalc).trim().toLowerCase();
      if (prevCalc === "basic") prevCalc = "simple";
      if (prevCalc === "scientific") prevCalc = "advanced";
      if (!["none", "simple", "advanced"].includes(prevCalc)) prevCalc = curCalc;
      const rawWarn = Number(undoPayload.prev_max_warnings ?? ex.max_warnings ?? 5);
      const prevWarn = Math.max(1, Math.min(20, Number.isFinite(rawWarn) ? Math.round(rawWarn) : Number(ex.max_warnings || 5)));
      const prevName = String(undoPayload.prev_name || ex.name || "").trim().slice(0, 140) || String(ex.name || "");
      const prevSubject = String(undoPayload.prev_subject_tag ?? ex.subject_tag ?? "General").trim().slice(0, 60) || "General";
      const prevSubjId = undoPayload.prev_subject_id !== undefined ? (undoPayload.prev_subject_id ? Number(undoPayload.prev_subject_id) : null) : (ex.subject_local_id ?? null);
      const prevSpec = String(undoPayload.prev_specialisation ?? ex.specialisation ?? "General").trim().slice(0, 60) || "General";
      const prevBalMode = normalizeBalanceMode(undoPayload.prev_difficulty_balance_mode ?? ex.difficulty_balance_mode);
      const [prevE, prevM, prevH] = normalizeMix(
        Number(undoPayload.prev_difficulty_mix_easy ?? ex.difficulty_mix_easy ?? 30),
        Number(undoPayload.prev_difficulty_mix_medium ?? ex.difficulty_mix_medium ?? 50),
        Number(undoPayload.prev_difficulty_mix_hard ?? ex.difficulty_mix_hard ?? 20)
      );
      await sql`
        UPDATE portal_exams
        SET name = ${prevName},
            subject_tag = ${prevSubject},
            subject_local_id = ${prevSubjId},
            specialisation = ${prevSpec},
            duration = ${prevDur},
            calculator_type = ${prevCalc},
            max_warnings = ${prevWarn},
            difficulty_balance_mode = ${prevBalMode},
            difficulty_mix_easy = ${prevE},
            difficulty_mix_medium = ${prevM},
            difficulty_mix_hard = ${prevH},
            updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
      `;
      await audit(`Restored settings on exam '${prevName}' (#${eid})`);
      return { ok: true, message: `Restored previous settings for '${prevName}'.`, refresh_hint: "exams" };
    }
    const ex = await resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const prevName = String(ex.name || "");
    const prevSubject = String(ex.subject_tag || "General");
    const prevSubjId = ex.subject_local_id != null ? Number(ex.subject_local_id) : null;
    const prevSpec = String(ex.specialisation || "General");
    const prevDur = Number(ex.duration || 30);
    const prevCalc = String(ex.calculator_type || "none").toLowerCase();
    const prevWarn = Number(ex.max_warnings || 5);
    const prevBalMode = normalizeBalanceMode(ex.difficulty_balance_mode);
    const prevMixE = Number(ex.difficulty_mix_easy ?? 30);
    const prevMixM = Number(ex.difficulty_mix_medium ?? 50);
    const prevMixH = Number(ex.difficulty_mix_hard ?? 20);
    const nextName = params.name !== undefined && String(params.name).trim()
      ? String(params.name).trim().slice(0, 140)
      : prevName;
    let nextSubject = prevSubject;
    let nextSubjId = prevSubjId;
    if ((params.subject_tag !== undefined && String(params.subject_tag).trim()) || params.subject_id) {
      const rawS = String(params.subject_tag || "").trim().slice(0, 60);
      const reqSid = params.subject_id ? requirePositiveInt(params.subject_id, "subject_id") : null;
      const resolvedSubj = await resolvePortalSubject(actor.schoolId, rawS, {
        subjectLocalId: reqSid,
        allowArchivedLocalId: prevSubjId,
      });
      if (!resolvedSubj) {
        const catalog = await listPortalSubjects(actor.schoolId, false, false);
        const sample = catalog.slice(0, 12).map((s) => s.name).join(", ");
        throw new CopilotBadRequestError(
          `'${rawS || reqSid}' is not a registered subject in your school catalog. Pick a registered subject (e.g. ${sample || "General"}).`
        );
      }
      nextSubject = resolvedSubj.name;
      nextSubjId = resolvedSubj.local_id;
    }
    const nextSpec = params.specialisation !== undefined && String(params.specialisation).trim()
      ? String(params.specialisation).trim().slice(0, 60)
      : prevSpec;
    const nextDur = params.duration !== undefined ? Math.max(5, Math.min(360, Number(params.duration) || prevDur)) : prevDur;
    let nextCalc = String(params.calculator_type || prevCalc).trim().toLowerCase();
    if (nextCalc === "basic") nextCalc = "simple";
    if (nextCalc === "scientific") nextCalc = "advanced";
    if (!["none", "simple", "advanced"].includes(nextCalc)) nextCalc = prevCalc;
    const nextWarn = params.max_warnings !== undefined ? Math.max(1, Math.min(20, Number(params.max_warnings) || prevWarn)) : prevWarn;
    const nextBalMode = params.difficulty_balance_mode !== undefined ? normalizeBalanceMode(params.difficulty_balance_mode) : prevBalMode;
    const eIn = params.difficulty_mix_easy !== undefined ? Number(params.difficulty_mix_easy) : prevMixE;
    const mIn = params.difficulty_mix_medium !== undefined ? Number(params.difficulty_mix_medium) : prevMixM;
    const hIn = params.difficulty_mix_hard !== undefined ? Number(params.difficulty_mix_hard) : prevMixH;
    if (nextBalMode === "custom_mix" && eIn + mIn + hIn !== 100) {
      throw new CopilotBadRequestError("Custom difficulty mix percentages (easy + medium + hard) must total 100%.");
    }
    const [nextMixE, nextMixM, nextMixH] = normalizeMix(eIn, mIn, hIn);
    await sql`
      UPDATE portal_exams
      SET name = ${nextName},
          subject_tag = ${nextSubject},
          subject_local_id = ${nextSubjId},
          specialisation = ${nextSpec},
          duration = ${nextDur},
          calculator_type = ${nextCalc},
          max_warnings = ${nextWarn},
          difficulty_balance_mode = ${nextBalMode},
          difficulty_mix_easy = ${nextMixE},
          difficulty_mix_medium = ${nextMixM},
          difficulty_mix_hard = ${nextMixH},
          updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}
    `;
    await audit(`Updated settings on '${nextName}' (#${eid}): ${nextDur}m, calc=${nextCalc}, warn=${nextWarn}, subject=${nextSubject}`);
    return {
      ok: true,
      message: `Updated '${nextName}': ${nextDur} min, subject ${nextSubject}, calculator ${nextCalc}, max warnings ${nextWarn}.`,
      undo_payload: {
        exam_id: eid,
        prev_name: prevName,
        prev_subject_tag: prevSubject,
        prev_subject_id: prevSubjId,
        prev_specialisation: prevSpec,
        prev_duration: prevDur,
        prev_calculator_type: prevCalc,
        prev_max_warnings: prevWarn,
        prev_difficulty_balance_mode: prevBalMode,
        prev_difficulty_mix_easy: prevMixE,
        prev_difficulty_mix_medium: prevMixM,
        prev_difficulty_mix_hard: prevMixH,
      },
      refresh_hint: "exams",
    };
  }

  if (actionType === "insert_questions_to_exam") {
    if (undo) {
      const rawIds = Array.isArray(undoPayload.inserted_ids) ? undoPayload.inserted_ids : [];
      if (rawIds.length > 100) {
        throw new CopilotBadRequestError("Undo payload exceeds the 100-question batch limit.");
      }
      const ids = rawIds
        .filter((x) => typeof x !== "boolean")
        .map((x) => Number(x))
        .filter((n) => Number.isInteger(n) && n > 0);
      const rawCsec = Array.isArray(undoPayload.created_section_ids) ? undoPayload.created_section_ids : [];
      const createdSecIds = rawCsec
        .filter((x) => typeof x !== "boolean")
        .map((x) => Number(x))
        .filter((n) => Number.isInteger(n) && n > 0);
      const rawCreatedGid = undoPayload.created_group_id;
      const createdGid =
        rawCreatedGid !== undefined && rawCreatedGid !== null && rawCreatedGid !== "" && Number(rawCreatedGid) !== 0
          ? requirePositiveInt(rawCreatedGid, "created_group_id")
          : null;
      const eid = requirePositiveInt(undoPayload.exam_id || undoPayload.created_exam_id, "exam_id");
      const rawCreatedEid = undoPayload.created_exam_id;
      const createdEid =
        rawCreatedEid !== undefined && rawCreatedEid !== null && rawCreatedEid !== "" && Number(rawCreatedEid) !== 0
          ? requirePositiveInt(rawCreatedEid, "created_exam_id")
          : null;

      // Verify server-signed HMAC undo token binding school, actor, exam, created_exam_id, inserted_ids, created_section_ids, and created_group_id
      verifyInsertUndoPayload(actor, eid, ids, createdEid, undoPayload, createdSecIds, createdGid);

      const ex = await resolvePortalExamForActor(actor, eid);
      if (actor.role === "teacher" && createdEid !== null && createdEid === eid) {
        if (ex.teacher_local_id === null || ex.teacher_local_id === undefined || Number(ex.teacher_local_id) !== actor.localId) {
          throw new CopilotForbiddenError("Teachers can only undo exams they created themselves.");
        }
      }

      if (ids.length) {
        await sql`
          DELETE FROM portal_questions
          WHERE school_id = ${actor.schoolId}::uuid
            AND exam_local_id = ${eid}
            AND local_id = ANY(${ids}::int[])
        `;
      }
      if (createdGid !== null) {
        await sql`
          DELETE FROM portal_exam_groups
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${createdGid}
        `;
      }
      let removedExam = false;
      let removedSections = 0;
      if (createdEid !== null && createdEid === eid) {
        const [attCnt, qCnt] = await Promise.all([
          sql`SELECT COUNT(*)::int AS cnt FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`,
          sql`SELECT COUNT(*)::int AS cnt FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`,
        ]);
        if (Number(attCnt[0]?.cnt || 0) === 0 && Number(qCnt[0]?.cnt || 0) === 0) {
          await sql`DELETE FROM portal_exam_groups WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
          await sql`DELETE FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}`;
          await sql`DELETE FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${eid}`;
          removedExam = true;
        }
      } else if (createdSecIds.length) {
        for (const csid of createdSecIds) {
          const remRows = (await sql`
            SELECT COUNT(*)::int AS cnt FROM portal_questions
            WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND section_local_id = ${csid}
          `) as Array<Record<string, any>>;
          if (Number(remRows[0]?.cnt || 0) === 0) {
            await sql`
              DELETE FROM portal_exam_sections
              WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${csid}
            `;
            removedSections += 1;
          }
        }
      }
      await audit(`Undid Copilot import of ${ids.length} question(s) from '${ex.name}' (#${eid})`);
      return {
        ok: true,
        removed_sections: removedSections,
        message: removedExam
          ? `Removed ${ids.length} imported question(s) and newly created exam '${ex.name}'.`
          : `Removed ${ids.length} imported question(s) from '${ex.name}'.`,
        refresh_hint: "questions",
      };
    }

    const rawQs = Array.isArray(params.questions) ? params.questions : [];
    if (!rawQs.length) throw new CopilotBadRequestError("Provide at least one question to insert.");
    if (rawQs.length > 100) throw new CopilotBadRequestError("You can insert at most 100 questions in a single batch.");

    // Pre-validate and normalize ALL questions BEFORE creating any exam or section
    const normalizedQs: Array<{
      question: string;
      option1: string;
      option2: string;
      option3: string;
      option4: string;
      answer: string;
      difficulty: string;
      explanation: string;
      image_data: string;
      section: string;
    }> = [];
    for (const raw of rawQs.slice(0, 100)) {
      if (!raw || typeof raw !== "object") continue;
      const outer = raw as Record<string, unknown>;
      const item =
        outer.question && typeof outer.question === "object" && !Array.isArray(outer.question)
          ? (outer.question as Record<string, unknown>)
          : outer;
      const optsArr = Array.isArray(item.options) ? (item.options as unknown[]) : [];
      const qText = String(item.question ?? item.question_text ?? item.text ?? "").trim().slice(0, 4000);
      const o1 = String(item.option1 ?? item.option_a ?? optsArr[0] ?? "").trim().slice(0, 1000);
      const o2 = String(item.option2 ?? item.option_b ?? optsArr[1] ?? "").trim().slice(0, 1000);
      const o3 = String(item.option3 ?? item.option_c ?? optsArr[2] ?? "").trim().slice(0, 1000);
      const o4 = String(item.option4 ?? item.option_d ?? optsArr[3] ?? "").trim().slice(0, 1000);
      if (!qText || !o1 || !o2) continue;
      normalizedQs.push({
        question: qText,
        option1: o1,
        option2: o2,
        option3: o3,
        option4: o4,
        answer: resolveCanonicalAnswer(item.answer ?? item.correct_option, o1, o2, o3, o4),
        difficulty: normalizeDifficulty(item.difficulty),
        explanation: String(item.explanation || "").trim().slice(0, 2000),
        image_data: sanitizePortalImageData(item.image_data),
        section: String(item.section || item.section_name || outer.section || outer.section_name || "").trim().slice(0, 100),
      });
    }
    if (rawQs.length !== normalizedQs.length) {
      throw new CopilotBadRequestError("Some selected questions are invalid. Review the full selection before saving. Nothing was added.");
    }
    if (!normalizedQs.length) {
      throw new CopilotBadRequestError("No valid questions with a stem and at least 2 options were provided.");
    }

    let eid = 0;
    let secId = 0;
    let defaultSecName = "Section A";
    let examName = "";
    let createdExamId: number | null = null;
    let createdSectionId: number | null = null;
    let createdGroupId: number | null = null;
    const createdSectionIds: number[] = [];

    const createSpec =
      params.create_exam && typeof params.create_exam === "object" && !Array.isArray(params.create_exam)
        ? (params.create_exam as Record<string, unknown>)
        : params.create_new_exam
          ? {
              name: String(params.new_exam_name || "Draft Exam").trim(),
              class_name: String(params.new_exam_class || params.class_name || "").trim(),
              duration: Number(params.new_exam_duration || 45),
              section_name: String(params.section_name || "Section A").trim(),
            }
          : null;
    const passageSpec =
      params.passage_group && typeof params.passage_group === "object" && !Array.isArray(params.passage_group)
        ? (params.passage_group as Record<string, unknown>)
        : null;

    if (createSpec) {
      const created = await executePortalWriteAction(actor, "create_exam", createSpec, false, {});
      eid = Number(created.exam_id || 0);
      secId = Number(created.section_id || 0);
      examName = String(createSpec.name || `Exam #${eid}`).trim();
      createdExamId = eid;
      createdSectionId = secId;
    } else {
      const ex = await resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
      eid = Number(ex.local_id);
      examName = String(ex.name || `Exam #${eid}`);
      if (params.section_id) {
        const sNum = requirePositiveInt(params.section_id, "section_id");
        const sRows = await sql`
          SELECT local_id, section_name FROM portal_exam_sections
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${sNum}
          LIMIT 1
        `;
        if (!sRows.length) throw new CopilotBadRequestError(`Section #${sNum} does not belong to '${examName}'.`);
        secId = sNum;
        defaultSecName = String(sRows[0].section_name || "Section A");
      } else {
        const sRows = await sql`
          SELECT local_id, section_name FROM portal_exam_sections
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
          ORDER BY section_order ASC, local_id ASC LIMIT 1
        `;
        if (sRows.length) {
          secId = Number(sRows[0].local_id);
          defaultSecName = String(sRows[0].section_name || "Section A");
        } else {
          const maxSec = await sql`
            SELECT GREATEST(300000, COALESCE(MAX(local_id), 300000))::int AS m
            FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid
          `;
          secId = Number(maxSec[0]?.m || 300000) + 1;
          await sql`
            INSERT INTO portal_exam_sections (school_id, local_id, exam_local_id, section_name, section_order, active)
            VALUES (${actor.schoolId}::uuid, ${secId}, ${eid}, 'Section A', 1, TRUE)
          `;
          createdSectionIds.push(secId);
        }
      }
    }

    let insertedIds: number[] = [];
    try {
      // Optional atomic comprehension passage / case-study group
      if (passageSpec && String(passageSpec.group_name || "").trim()) {
        const { normalizeQuestionGroupType } = await import("./copilot-schemas");
        const gname = String(passageSpec.group_name || "").trim().slice(0, 140);
        const gtype = normalizeQuestionGroupType(passageSpec.group_type || "comprehension");
        const gcontent = String(passageSpec.group_content || "").trim().slice(0, 8000);
        const ginstr = String(passageSpec.instruction_text || "").trim().slice(0, 1000);
        const maxG = await sql`
          SELECT GREATEST(400000, COALESCE(MAX(local_id), 400000))::int AS max_id,
                 COALESCE(MAX(display_order), 0)::int AS max_ord
          FROM portal_exam_groups WHERE school_id = ${actor.schoolId}::uuid
        `;
        createdGroupId = Number(maxG[0]?.max_id || 400000) + 1;
        const gord = Number(maxG[0]?.max_ord || 0) + 1;
        await sql`
          INSERT INTO portal_exam_groups (school_id, local_id, exam_local_id, section_local_id, group_name, group_type, group_content, instruction_text, display_order)
          VALUES (${actor.schoolId}::uuid, ${createdGroupId}, ${eid}, ${secId}, ${gname}, ${gtype}, ${gcontent}, ${ginstr}, ${gord})
        `;
      }

      // Build section lookup map so multi-section batches atomically create missing sections
      const existingSecs = (await sql`
        SELECT local_id, section_name, section_order FROM portal_exam_sections
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
        ORDER BY section_order ASC, local_id ASC
      `) as Array<Record<string, any>>;
      const secMap = new Map<string, number>();
      let maxSecOrder = 0;
      for (const sItem of existingSecs) {
        const k = String(sItem.section_name || "").trim().toLowerCase();
        if (k) secMap.set(k, Number(sItem.local_id));
        maxSecOrder = Math.max(maxSecOrder, Number(sItem.section_order || 0));
      }
      const maxSecGlobal = await sql`
        SELECT GREATEST(300000, COALESCE(MAX(local_id), 300000))::int AS m
        FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid
      `;
      let nextSecLocalId = Number(maxSecGlobal[0]?.m || 300000);

      for (const item of normalizedQs) {
        if (!item.section) continue;
        const sKey = item.section.toLowerCase();
        if (!secMap.has(sKey)) {
          nextSecLocalId += 1;
          maxSecOrder += 1;
          await sql`
            INSERT INTO portal_exam_sections (school_id, local_id, exam_local_id, section_name, section_order, active)
            VALUES (${actor.schoolId}::uuid, ${nextSecLocalId}, ${eid}, ${item.section}, ${maxSecOrder}, TRUE)
          `;
          secMap.set(sKey, nextSecLocalId);
          createdSectionIds.push(nextSecLocalId);
        }
      }

      const maxQ = await sql`
        SELECT GREATEST(500000, COALESCE(MAX(local_id), 500000))::int AS max_id,
               COALESCE(MAX(display_order), 0)::int AS max_ord
        FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid
      `;
      let nextQid = Number(maxQ[0]?.max_id || 500000);
      let nextOrd = Number(maxQ[0]?.max_ord || 0);

      const prepared = normalizedQs.map((item) => {
        nextQid += 1;
        nextOrd += 1;
        const targetSec = item.section ? (secMap.get(item.section.toLowerCase()) ?? secId) : secId;
        return {
          local_id: nextQid,
          section_local_id: targetSec,
          group_local_id: createdGroupId,
          question: item.question,
          option1: item.option1,
          option2: item.option2,
          option3: item.option3,
          option4: item.option4,
          answer: item.answer,
          difficulty: item.difficulty,
          explanation: item.explanation,
          image_data: item.image_data,
          display_order: nextOrd,
          mandatory: false,
        };
      });

      await sql`
        INSERT INTO portal_questions (
          school_id, local_id, exam_local_id, section_local_id, group_local_id,
          question, option1, option2, option3, option4,
          answer, difficulty, explanation, image_data, display_order, mandatory, created_online, updated_at
        )
        SELECT
          ${actor.schoolId}::uuid, x.local_id, ${eid}, x.section_local_id, x.group_local_id,
          x.question, x.option1, x.option2, x.option3, x.option4,
          x.answer, x.difficulty, x.explanation, x.image_data, x.display_order, x.mandatory, TRUE, NOW()
        FROM jsonb_to_recordset(${JSON.stringify(prepared)}::jsonb)
          AS x(
            local_id int, section_local_id int, group_local_id int, question text,
            option1 text, option2 text, option3 text, option4 text,
            answer text, difficulty text, explanation text, image_data text, display_order int, mandatory boolean
          )
      `;
      insertedIds = prepared.map((p) => p.local_id);
    } catch (insertErr) {
      if (createdGroupId !== null) {
        await sql`DELETE FROM portal_exam_groups WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ${createdGroupId}`.catch(() => {});
      }
      if (createdExamId !== null) {
        await sql`DELETE FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${createdExamId}`.catch(() => {});
        await sql`DELETE FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${createdExamId}`.catch(() => {});
      } else if (createdSectionIds.length) {
        await sql`DELETE FROM portal_exam_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND local_id = ANY(${createdSectionIds}::int[])`.catch(() => {});
      }
      throw insertErr;
    }

    const hasExplanations = normalizedQs.some((q) => Boolean(q.explanation));
    await audit(`Inserted ${insertedIds.length} question(s) into '${examName}' (#${eid})`);
    const href = actor.role === "admin" ? `/admin/exams-management` : `/teacher/exam/${eid}/questions`;
    return {
      ok: true,
      exam_id: eid,
      exam_name: examName,
      ...(createdExamId ? { created_exam_id: createdExamId, created_exam_name: examName } : {}),
      section_id: secId,
      section_name: defaultSecName,
      created_section_ids: createdSectionIds,
      created_group_id: createdGroupId,
      has_explanations: hasExplanations,
      inserted_count: insertedIds.length,
      href,
      message: createdExamId
        ? `Created '${examName}' and added ${insertedIds.length} question(s).`
        : `Added ${insertedIds.length} question(s) to '${examName}'.`,
      undo_payload: signInsertUndoPayload(actor, eid, insertedIds, createdExamId, createdSectionId, createdSectionIds, createdGroupId),
      refresh_hint: "questions",
    };
  }

  if (actionType === "navigate") {
    const href = safeRelativeHref(params.href);
    if (!href) throw new CopilotBadRequestError("Invalid navigation target.");
    if (actor.role === "teacher" && href.toLowerCase().startsWith("/admin")) {
      throw new CopilotForbiddenError("Administrator pages require School Administrator access.");
    }
    return { ok: true, message: "Ready to navigate.", href };
  }

  throw new CopilotBadRequestError(`Unhandled action: ${actionType}`);
}

export interface PortalActorProfile {
  display_name: string;
  username: string;
  role: AgentRole;
  school_name: string;
  current_term: string;
  academic_session: string;
  assigned_classes: string[];
  form_class: string;
  is_form_teacher?: boolean;
  can_promote_students?: boolean;
  teacher_student_registration_mode?: string;
  can_register_students?: boolean;
  subjects: string[];
  registered_subjects?: Array<{ id: number; name: string; code: string; department: string }>;
  ce_grants?: Array<{ ce_exam_id: number | null; permission_level: string }>;
  exam_count: number;
  active_exam_count: number;
  pending_approvals_count: number;
  ce_exam_count?: number;
  ce_pending_admissions_count?: number;
  accessible_exams: Array<{
    id: number;
    name: string;
    class_name: string;
    subject_tag: string;
    active: boolean;
    owned_by_actor?: boolean;
    access_role?: string;
    sections: Array<{ id: number; name: string }>;
  }>;
  accessible_ce_exams?: Array<{
    id: number;
    name: string;
    target_class: string;
    class_name: string;
    active: boolean;
    pass_mark: number;
    sections: Array<{ id: number; name: string }>;
  }>;
}

export async function buildPortalActorProfile(actor: PortalActor): Promise<PortalActorProfile> {
  await ensurePortalV221Schema();
  const sql = getSql();
  const [schoolRows, psetRows, exams, regSubjs] = await Promise.all([
    sql`SELECT school_name FROM schools WHERE id = ${actor.schoolId}::uuid LIMIT 1`,
    sql`SELECT school_name, academic_session, current_term, classes_json, teacher_student_registration_mode FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`,
    getAccessibleExams(actor),
    listPortalSubjects(actor.schoolId, false, false).catch(() => []),
  ]);

  const schoolRec = (schoolRows[0] || {}) as Record<string, any>;
  const pset = (psetRows[0] || {}) as Record<string, any>;
  const schoolName = String(pset.school_name || schoolRec.school_name || "CogniTara School").trim().slice(0, 120);
  const currentTerm = String(pset.current_term || "").trim().slice(0, 60);
  const academicSession = String(pset.academic_session || "").trim().slice(0, 40);
  const teacherRegMode = String(pset.teacher_student_registration_mode || "disabled").trim().toLowerCase();

  let assignedClasses: string[] = [];
  let formClass = "";
  let teacherCeGrants: Array<{ ce_exam_id: number | null; permission_level: string }> = [];
  if (actor.role === "teacher") {
    const [clsList, tRows, rawGrants] = await Promise.all([
      getTeacherAssignedClasses(actor),
      sql`
        SELECT class_teacher_of FROM portal_teachers
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${actor.localId} LIMIT 1
      `,
      getTeacherCeGrants(sql, actor.schoolId, actor.localId),
    ]);
    assignedClasses = clsList;
    if (tRows.length) {
      formClass = String((tRows[0] as Record<string, any>).class_teacher_of || "").trim().slice(0, 60);
    }
    teacherCeGrants = rawGrants.map((g) => ({
      ce_exam_id: g.ce_exam_local_id,
      permission_level: g.permission_level,
    }));
  } else if (Array.isArray(pset.classes_json)) {
    assignedClasses = (pset.classes_json as any[])
      .map((c) => (typeof c === "string" ? c : String(c?.name || "")).trim())
      .filter(Boolean);
  }

  if (!assignedClasses.length) {
    const seen = new Set<string>();
    for (const e of exams) {
      const cn = String(e.exam_class || "").trim();
      if (cn && !seen.has(cn.toLowerCase())) {
        seen.add(cn.toLowerCase());
        assignedClasses.push(cn);
      }
    }
  }

  const subjects: string[] = [];
  const seenSub = new Set<string>();
  for (const e of exams) {
    const st = String(e.subject_tag || "").trim();
    if (st && st.toLowerCase() !== "general" && !seenSub.has(st.toLowerCase())) {
      seenSub.add(st.toLowerCase());
      subjects.push(st);
    }
  }

  const examIds = exams.slice(0, 40).map((e) => Number(e.local_id));
  const secMap = new Map<number, Array<{ id: number; name: string }>>();
  if (examIds.length) {
    const secRows = (await sql`
      SELECT local_id, exam_local_id, section_name
      FROM portal_exam_sections
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${examIds}::int[])
      ORDER BY section_order ASC, local_id ASC
    `) as Array<Record<string, any>>;
    for (const sr of secRows) {
      const eid = Number(sr.exam_local_id);
      const arr = secMap.get(eid) || [];
      arr.push({ id: Number(sr.local_id), name: String(sr.section_name || "Section A") });
      secMap.set(eid, arr);
    }
  }

  let activeCount = 0;
  const accessibleExams = exams.slice(0, 40).map((e) => {
    const eid = Number(e.local_id);
    const isAct = Boolean(e.active) && !Boolean(e.deactivated);
    if (isAct) activeCount += 1;
    const ownedByActor =
      actor.role === "admin" ||
      (e.teacher_local_id != null && Number(e.teacher_local_id) === Number(actor.localId));
    return {
      id: eid,
      name: String(e.name || `Exam #${eid}`),
      class_name: String(e.exam_class || ""),
      subject_tag: String(e.subject_tag || "General"),
      active: isAct,
      owned_by_actor: ownedByActor,
      access_role: actor.role === "admin" ? "admin" : String(e.access_role || (ownedByActor ? "owner" : "editor")),
      sections: secMap.get(eid) || [],
    };
  });

  let pendingCount = 0;
  let ceExamCount = 0;
  let cePendingAdmissions = 0;
  let accessibleCeExams: NonNullable<PortalActorProfile["accessible_ce_exams"]> = [];
  if (actor.role === "admin" || teacherCeGrants.length > 0) {
    await ensurePortalCeSchema().catch(() => {});
    const [pend, allCeRows, cePend] = await Promise.all([
      actor.role === "admin"
        ? sql`SELECT COUNT(*)::int AS cnt FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND status = 'pending'`
        : Promise.resolve([{ cnt: 0 }]),
      sql`SELECT local_id, name, target_class, active, passing_score FROM portal_ce_exams WHERE school_id = ${actor.schoolId}::uuid ORDER BY active DESC, local_id DESC LIMIT 30`.catch(
        () => []
      ),
      actor.role === "admin"
        ? sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_attempts WHERE school_id = ${actor.schoolId}::uuid AND COALESCE(status, 'pending') = 'pending' AND completed_at IS NOT NULL`.catch(
            () => [{ cnt: 0 }]
          )
        : Promise.resolve([{ cnt: 0 }]),
    ]);
    let ceRows = allCeRows as Array<Record<string, any>>;
    if (actor.role === "teacher") {
      const hasGlobal = teacherCeGrants.some((g) => g.ce_exam_id === null);
      if (!hasGlobal) {
        const allowCe = new Set(teacherCeGrants.map((g) => g.ce_exam_id).filter((id): id is number => id != null));
        ceRows = ceRows.filter((c) => allowCe.has(Number(c.local_id)));
      }
    }
    pendingCount = Number((pend as any[])[0]?.cnt || 0);
    ceExamCount = ceRows.length;
    cePendingAdmissions = Number((cePend as any[])[0]?.cnt || 0);
    const ceIds = ceRows.map((c) => Number(c.local_id));
    const ceSecMap = new Map<number, Array<{ id: number; name: string }>>();
    if (ceIds.length) {
      const ceSecs = (await sql`
        SELECT local_id, exam_local_id, section_name
        FROM portal_ce_sections
        WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ANY(${ceIds}::int[])
        ORDER BY section_order ASC, local_id ASC
      `.catch(() => [])) as Array<Record<string, any>>;
      for (const cs of ceSecs) {
        const cid = Number(cs.exam_local_id);
        const arr = ceSecMap.get(cid) || [];
        arr.push({ id: Number(cs.local_id), name: String(cs.section_name || "Section A") });
        ceSecMap.set(cid, arr);
      }
    }
    accessibleCeExams = ceRows.map((c) => {
      const cid = Number(c.local_id);
      const tCls = String(c.target_class || "JSS 1");
      return {
        id: cid,
        name: String(c.name || `Entrance #${cid}`),
        target_class: tCls,
        class_name: tCls,
        active: Boolean(c.active),
        pass_mark: Number(c.passing_score || 50),
        sections: ceSecMap.get(cid) || [],
      };
    });
  }

  const isFormTeacher = actor.role === "teacher" && Boolean(formClass);
  return {
    display_name: actor.displayName,
    username: actor.username,
    role: actor.role,
    school_name: schoolName,
    current_term: currentTerm,
    academic_session: academicSession,
    assigned_classes: assignedClasses.slice(0, 20),
    form_class: formClass,
    is_form_teacher: isFormTeacher,
    can_promote_students: actor.role === "admin" || isFormTeacher,
    teacher_student_registration_mode: teacherRegMode,
    can_register_students: actor.role === "admin" || teacherRegMode !== "disabled",
    subjects: subjects.slice(0, 12),
    registered_subjects: regSubjs.slice(0, 40).map((s) => ({
      id: s.local_id,
      name: s.name,
      code: s.code,
      department: s.department,
    })),
    ce_grants: teacherCeGrants,
    exam_count: exams.length,
    active_exam_count: activeCount,
    pending_approvals_count: pendingCount,
    ce_exam_count: ceExamCount,
    ce_pending_admissions_count: cePendingAdmissions,
    accessible_exams: accessibleExams,
    accessible_ce_exams: accessibleCeExams,
  };
}
