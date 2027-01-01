/**
 * CogniTara Copilot v2.19.0 - Executive Admin Copilot & Full Common Entrance Engine (Online Neon Postgres).
 *
 * Mirrors Offline Studio (`cognitara/services/copilot_admin_v219.py`) 1-to-1 against `portal_*` and `portal_ce_*` tables:
 *   - 12 Online Admin/Common Entrance Read Tools
 *   - 26 Confirmed Admin/Common Entrance Write Actions + 30-min HMAC-SHA256 Undo
 *   - Quick-Form Input Card builders, Post-Confirm Follow-ups, and Pre-Stage Validators
 */

import crypto from "node:crypto";
import { getSql } from "./db";
import { hashWerkzeugPassword } from "./werkzeug-password";
import { createProtectedHandover, generateSecureTemporaryPassword } from "./copilot-v12";
import { resolveStoredAnswerLetter } from "./ai-question-copilot";
import {
  ensurePortalCeSchema,
  ensurePortalV221Schema,
  resolveCanonicalAnswer,
  sanitizePortalImageData,
} from "./portal-schema";
import { consumePortalUndoSnapshot, savePortalUndoSnapshot } from "./copilot-memory";
import { isStudentAnswerCorrect } from "./portal-grading";
import { renderStemDiagramSvg, validatePngDataUri } from "./copilot-diagrams";
import {
  CE_TEACHER_READ_TOOL_TIERS,
  CE_TEACHER_WRITE_ACTION_TIERS,
  normalizeQuestionGroupType,
} from "./copilot-schemas";
import {
  getAccessiblePortalExamIds,
  getTeacherCeGrants,
  type CePermissionLevel,
  type PortalCeGrant,
} from "./portal-auth";
import {
  listPortalSubjects,
  normalizeDepartment,
  normalizeSubjectCode,
  slugSubjectUid,
  STANDARD_SCHOOL_SUBJECTS,
} from "./subject-catalog";
import { normalizeDifficulty } from "./question-balancer";
import { buildPortalUsageInsightsReport } from "./usage-telemetry";
import type { PortalActor } from "./copilot-tools";
import {
  CopilotInputCardError,
  signV2UndoPayload,
  verifyV2UndoPayload,
  type InputCardPayload,
  type PortalV2Helpers,
} from "./copilot-tools-v2";

export const PORTAL_ADMIN_V219_READ_TOOLS = new Set([
  "list_ce_exams",
  "get_ce_exam_summary",
  "get_ce_questions",
  "list_ce_candidates",
  "simulate_ce_admissions",
  "get_ce_settings",
  "run_school_operations_audit",
  "get_curriculum_coverage_matrix",
  "export_executive_report",
  "list_admins",
  "list_exam_attempts",
  "get_db_and_cloud_health",
  "list_ce_teacher_access",
  "list_exam_collaborators",
  "list_school_subjects",
  "get_usage_insights_report",
]);

export const PORTAL_ADMIN_V219_WRITE_ACTIONS = new Set([
  "create_ce_exam",
  "update_ce_exam",
  "toggle_ce_exam_active",
  "delete_ce_exam",
  "add_ce_section",
  "rename_ce_section",
  "update_ce_section",
  "delete_ce_section",
  "toggle_ce_section_active",
  "insert_ce_questions",
  "bulk_edit_ce_questions",
  "delete_ce_questions",
  "attach_ce_question_diagram",
  "register_ce_candidate",
  "approve_ce_candidates",
  "reject_ce_candidates",
  "reset_ce_attempt",
  "control_ce_live_attempts",
  "update_ce_settings",
  "create_admin",
  "delete_admin",
  "bulk_register_students",
  "reassign_teacher_exams",
  "apply_class_preset",
  "bulk_deactivate_or_reactivate_exams",
  "optimize_database",
  "grant_ce_teacher_access",
  "revoke_ce_teacher_access",
  "set_teacher_student_registration_mode",
  "manage_exam_collaborators",
  "manage_school_subjects",
]);

const CE_TIER_RANK_MAP: Record<string, number> = {
  questions_only: 1,
  exam_manager: 2,
  full_access: 3,
};

function grantsSatisfyCeScope(
  grants: PortalCeGrant[],
  minTier: string,
  ceExamId: number | null,
  requireGlobal: boolean
): boolean {
  const needed = CE_TIER_RANK_MAP[minTier] || 99;
  for (const g of grants) {
    const rank = CE_TIER_RANK_MAP[String(g.permission_level || "").toLowerCase()] || 0;
    if (rank < needed) continue;
    if (requireGlobal) {
      if (g.ce_exam_local_id === null) return true;
    } else if (ceExamId != null) {
      if (g.ce_exam_local_id === null || Number(g.ce_exam_local_id) === Number(ceExamId)) return true;
    } else {
      return true;
    }
  }
  return false;
}

async function enforcePortalTeacherCeGate(
  actor: PortalActor,
  name: string,
  isWrite: boolean,
  params: Record<string, unknown>,
  h: PortalV2Helpers,
  resolvedCeExamId?: number | null,
  requireGlobalOverride = false
): Promise<PortalCeGrant[] | null> {
  if (actor.role === "admin") return null;
  const spec = (isWrite ? CE_TEACHER_WRITE_ACTION_TIERS : CE_TEACHER_READ_TOOL_TIERS)[name];
  if (!spec || actor.role !== "teacher") {
    throw new h.ForbiddenError(`'${name}' requires School Administrator access.`);
  }
  const [minTier, requireGlobalSpec] = spec;
  const requireGlobal = requireGlobalSpec || requireGlobalOverride;
  await ensurePortalV221Schema();
  const sql = getSql();
  const grants = await getTeacherCeGrants(sql, actor.schoolId, actor.localId);
  if (!grants.length) {
    throw new h.ForbiddenError(`'${name}' requires School Administrator or delegated Common Entrance access.`);
  }
  if (requireGlobal) {
    if (!grantsSatisfyCeScope(grants, minTier, null, true)) {
      throw new h.ForbiddenError(`'${name}' requires School Administrator or global full_access Common Entrance delegation.`);
    }
    return grants;
  }
  let targetCid: number | null = resolvedCeExamId ?? null;
  if (targetCid == null) {
    const rawCids = Array.isArray(params?.ce_exam_ids) ? params.ce_exam_ids : [];
    const cleanCids = rawCids.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (cleanCids.length) {
      for (const ecid of cleanCids) {
        if (!grantsSatisfyCeScope(grants, minTier, ecid, false)) {
          throw new h.ForbiddenError(`Your Common Entrance permission does not cover '${name}' on CE exam #${ecid}.`);
        }
      }
      return grants;
    }
    const rawCid = params?.ce_exam_id ?? params?.exam_id;
    const rawName = params?.ce_exam_name ?? params?.exam_name;
    if (rawCid !== undefined && rawCid !== null && String(rawCid).trim() !== "" && String(rawCid) !== "$prev_ce_exam") {
      targetCid = h.requirePositiveInt(rawCid, "ce_exam_id");
    } else if (rawName && String(rawName).trim() && String(rawName) !== "$prev_ce_exam") {
      const ce = await resolvePortalCeExam(actor.schoolId, h, undefined, rawName, false);
      targetCid = Number(ce.local_id);
    } else if (params?.section_id !== undefined && params?.section_id !== null && String(params.section_id).trim() !== "") {
      const secId = h.requirePositiveInt(params.section_id, "section_id");
      const sRows = await sql`
        SELECT exam_local_id FROM portal_ce_sections
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${secId}
        LIMIT 1
      `;
      if (sRows.length && sRows[0].exam_local_id != null) {
        targetCid = Number(sRows[0].exam_local_id);
      }
    }
  }
  const checkAttemptIds: number[] = [];
  if (params?.attempt_id !== undefined && params?.attempt_id !== null && String(params.attempt_id).trim() !== "") {
    const aid = Number(params.attempt_id);
    if (Number.isInteger(aid) && aid > 0) checkAttemptIds.push(aid);
  }
  if (Array.isArray(params?.attempt_ids)) {
    for (const rawAid of params.attempt_ids.slice(0, 100)) {
      const aid = Number(rawAid);
      if (Number.isInteger(aid) && aid > 0) checkAttemptIds.push(aid);
    }
  }
  if (checkAttemptIds.length) {
    const aRows = (await sql`
      SELECT DISTINCT exam_local_id FROM portal_ce_attempts
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${checkAttemptIds}::int[])
    `) as Array<Record<string, any>>;
    for (const row of aRows) {
      if (row.exam_local_id == null) continue;
      const attCid = Number(row.exam_local_id);
      if (targetCid != null && attCid !== targetCid) {
        throw new h.ForbiddenError(`Attempt belongs to a different Common Entrance exam (#${attCid}).`);
      }
      if (!grantsSatisfyCeScope(grants, minTier, attCid, false)) {
        throw new h.ForbiddenError(`Your Common Entrance permission does not cover '${name}' on CE exam #${attCid}.`);
      }
      if (targetCid == null) targetCid = attCid;
    }
  }
  if (!grantsSatisfyCeScope(grants, minTier, targetCid, false)) {
    throw new h.ForbiddenError(
      `Your Common Entrance permission does not cover '${name}'${targetCid != null ? ` on CE exam #${targetCid}` : ""}.`
    );
  }
  return grants;
}

const CLASS_PRESETS: Record<string, { category: string; classes: string[] }> = {
  nigerian_secondary: { category: "Secondary", classes: ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"] },
  nigerian_primary: {
    category: "Primary",
    classes: ["Primary 1", "Primary 2", "Primary 3", "Primary 4", "Primary 5", "Primary 6"],
  },
  british_igcse: { category: "Secondary", classes: ["Year 7", "Year 8", "Year 9", "Year 10", "Year 11", "Year 12"] },
  american_k12: {
    category: "High School",
    classes: ["Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"],
  },
};

function slugUsername(prefix: string, fullName: string): string {
  const cleaned = String(fullName || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const base = cleaned.slice(0, 24) || "user";
  return prefix ? `${prefix}_${base}` : base;
}

export async function resolvePortalCeExam(
  schoolId: string,
  h: PortalV2Helpers,
  ceExamId?: unknown,
  ceExamName?: unknown,
  allowDefaultFirst = true
): Promise<Record<string, any>> {
  await ensurePortalCeSchema();
  const sql = getSql();
  if (ceExamId !== undefined && ceExamId !== null && String(ceExamId).trim() !== "") {
    const cid = h.requirePositiveInt(ceExamId, "ce_exam_id");
    const rows = (await sql`
      SELECT * FROM portal_ce_exams
      WHERE school_id = ${schoolId}::uuid AND local_id = ${cid}
      LIMIT 1
    `) as Array<Record<string, any>>;
    if (!rows.length) throw new h.BadRequestError(`Common Entrance exam #${cid} was not found.`);
    return rows[0];
  }

  const query = String(ceExamName || "").trim();
  const rows = (await sql`
    SELECT * FROM portal_ce_exams
    WHERE school_id = ${schoolId}::uuid
    ORDER BY active DESC, local_id DESC
  `) as Array<Record<string, any>>;
  if (!rows.length) {
    throw new h.BadRequestError("No Common Entrance exams exist yet. Create one first.");
  }
  if (!query) {
    if (allowDefaultFirst) return rows[0];
    throw new h.BadRequestError("Specify which Common Entrance exam to target.");
  }
  const qLow = query.toLowerCase();
  const exact = rows.find((r) => String(r.name || "").trim().toLowerCase() === qLow);
  if (exact) return exact;
  const partial = rows.find(
    (r) =>
      String(r.name || "").toLowerCase().includes(qLow) ||
      `${r.target_class || ""} ${r.name || ""}`.toLowerCase().includes(qLow)
  );
  if (partial) return partial;
  throw new h.BadRequestError(`Common Entrance exam matching '${query}' was not found.`);
}

export async function resolvePortalCeSection(
  schoolId: string,
  h: PortalV2Helpers,
  ceExamLocalId: number,
  sectionId?: unknown,
  sectionName?: unknown,
  allowDefaultFirst = false
): Promise<Record<string, any>> {
  await ensurePortalCeSchema();
  const sql = getSql();
  const secs = (await sql`
    SELECT * FROM portal_ce_sections
    WHERE school_id = ${schoolId}::uuid AND exam_local_id = ${ceExamLocalId}
    ORDER BY section_order ASC, local_id ASC
  `) as Array<Record<string, any>>;
  if (!secs.length) throw new h.BadRequestError("This Common Entrance exam has no sections yet.");
  if (sectionId !== undefined && sectionId !== null && String(sectionId).trim() !== "") {
    const sid = h.requirePositiveInt(sectionId, "section_id");
    const found = secs.find((s) => Number(s.local_id) === sid);
    if (!found) throw new h.BadRequestError(`Section #${sid} does not belong to Common Entrance exam #${ceExamLocalId}.`);
    return found;
  }
  const sname = String(sectionName || "").trim().toLowerCase();
  if (sname) {
    const exact = secs.find((s) => String(s.section_name || "").trim().toLowerCase() === sname);
    if (exact) return exact;
    const partial = secs.find((s) => String(s.section_name || "").trim().toLowerCase().includes(sname));
    if (partial) return partial;
    throw new h.BadRequestError(`Section '${String(sectionName)}' was not found in this Common Entrance exam.`);
  }
  if (allowDefaultFirst || secs.length === 1) return secs[0];
  throw new h.BadRequestError("Specify section_id or section_name.");
}

async function resolvePortalTeacher(
  schoolId: string,
  h: PortalV2Helpers,
  refId: unknown,
  refName: unknown,
  label: string
): Promise<Record<string, any>> {
  const sql = getSql();
  if (refId !== undefined && refId !== null && String(refId).trim() !== "") {
    const tid = h.requirePositiveInt(refId, label);
    const rows = (await sql`
      SELECT * FROM portal_teachers WHERE school_id = ${schoolId}::uuid AND local_id = ${tid} LIMIT 1
    `) as Array<Record<string, any>>;
    if (!rows.length) throw new h.BadRequestError(`Teacher #${tid} was not found.`);
    return rows[0];
  }
  const q = String(refName || "").trim();
  if (!q) throw new h.BadRequestError(`Specify ${label}.`);
  const rows = (await sql`
    SELECT * FROM portal_teachers WHERE school_id = ${schoolId}::uuid ORDER BY local_id ASC
  `) as Array<Record<string, any>>;
  const qLow = q.toLowerCase();
  const exact = rows.find(
    (t) =>
      String(t.username || "").trim().toLowerCase() === qLow ||
      String(t.full_name || "").trim().toLowerCase() === qLow
  );
  if (exact) return exact;
  const partial = rows.find((t) => `${t.full_name || ""} ${t.username || ""}`.toLowerCase().includes(qLow));
  if (partial) return partial;
  throw new h.BadRequestError(`Teacher '${q}' was not found.`);
}

// ---------------------------------------------------------------------------
// Quick-Form Input Cards & Post-Confirm Follow-ups
// ---------------------------------------------------------------------------

export function buildAdminV219PostConfirmFollowups(
  actionType: string,
  result: Record<string, unknown> = {}
): Array<{ label: string; prompt: string }> | null {
  const ceName = String(result.created_exam_name || result.ce_exam_name || result.exam_name || "").trim();
  const secName = String(result.updated_section_name || result.created_section_name || result.section_name || "").trim();

  if (actionType === "create_ce_exam") {
    const target = ceName || "this Common Entrance exam";
    return [
      {
        label: `Generate 10 questions for ${target}`.slice(0, 46),
        prompt: `Generate 10 Common Entrance multiple-choice questions for ${target}`,
      },
      {
        label: `Add Verbal Reasoning section`,
        prompt: `Add a section named Verbal Reasoning to ${target}`,
      },
    ];
  }
  if (actionType === "insert_ce_questions") {
    const target = ceName || "this Common Entrance exam";
    return [
      { label: `Simulate admissions cutoff`, prompt: `Simulate Common Entrance admissions cutoff at 60% for ${target}` },
      { label: `Activate ${target}`.slice(0, 46), prompt: `Activate Common Entrance exam ${target}` },
    ];
  }
  if (actionType === "add_ce_section" || actionType === "rename_ce_section") {
    const target = ceName || "this Common Entrance exam";
    const secLabel = secName || "this section";
    return [
      {
        label: `Generate questions for ${secLabel}`.slice(0, 46),
        prompt: `Generate 10 Common Entrance questions for ${secLabel} in ${target}`,
      },
      { label: `Summarize ${target}`.slice(0, 46), prompt: `Summarize Common Entrance exam ${target}` },
    ];
  }
  if (actionType === "approve_ce_candidates" || actionType === "reject_ce_candidates") {
    return [
      { label: "Export CE Merit List", prompt: `Export printable Common Entrance Merit List` },
      { label: "Run school operations audit", prompt: "Run a full 360 school operations audit" },
    ];
  }
  if (PORTAL_ADMIN_V219_WRITE_ACTIONS.has(actionType)) {
    return [{ label: "Run school operations audit", prompt: "Run a full 360 school operations audit" }];
  }
  return null;
}

export async function buildPortalAdminV219InputCard(
  actor: PortalActor,
  actionType: string,
  partialParams: Record<string, unknown>,
  classOptions: string[]
): Promise<InputCardPayload | null> {
  if (actor.role !== "admin") return null;
  const p = partialParams || {};

  if (actionType === "create_ce_exam") {
    const defCls = String(p.target_class || classOptions[0] || "JSS 1").trim();
    return {
      action_type: "create_ce_exam",
      title: "Create Common Entrance Exam",
      subtitle: "Enter the entrance exam title, target admission class, duration, and cutoff.",
      submit_label: "Create Entrance Exam",
      fields: [
        {
          name: "name",
          label: "Entrance Exam Name",
          type: "text",
          required: true,
          value: String(p.name || "").trim(),
          placeholder: "e.g. 2026 JSS 1 Common Entrance",
        },
        {
          name: "target_class",
          label: "Target Admission Class",
          type: classOptions.length ? "select" : "text",
          required: true,
          value: defCls,
          options: classOptions.length ? classOptions : undefined,
          placeholder: "e.g. JSS 1",
        },
        {
          name: "duration",
          label: "Duration (minutes)",
          type: "number",
          required: true,
          value: Number(p.duration || 60),
          min: 10,
          max: 360,
        },
        {
          name: "pass_mark",
          label: "Pass Cutoff (%)",
          type: "number",
          required: false,
          value: Number(p.pass_mark ?? p.passing_score ?? 50),
          min: 1,
          max: 100,
        },
      ],
    };
  }

  if (actionType === "add_ce_section") {
    return {
      action_type: "add_ce_section",
      title: "Add Common Entrance Section",
      subtitle: "Enter the entrance exam and section title.",
      submit_label: "Add Section",
      fields: [
        {
          name: "ce_exam_name",
          label: "Common Entrance Exam",
          type: "text",
          required: true,
          value: String(p.ce_exam_name || p.exam_name || "").trim(),
          placeholder: "e.g. 2026 JSS 1 Common Entrance",
        },
        {
          name: "section_name",
          label: "New Section Name",
          type: "text",
          required: true,
          value: String(p.section_name || "").trim(),
          placeholder: "e.g. Quantitative Reasoning",
        },
      ],
      preset_params: p.ce_exam_id ? { ce_exam_id: p.ce_exam_id } : undefined,
    };
  }

  if (actionType === "register_ce_candidate") {
    return {
      action_type: "register_ce_candidate",
      title: "Register Common Entrance Candidate",
      subtitle: "Create a candidate login account for Common Entrance.",
      submit_label: "Register Candidate",
      fields: [
        {
          name: "full_name",
          label: "Candidate Full Name",
          type: "text",
          required: true,
          value: String(p.full_name || "").trim(),
          placeholder: "e.g. Chinedu Okeke",
        },
        {
          name: "username",
          label: "Candidate Username (optional)",
          type: "text",
          required: false,
          value: String(p.username || "").trim(),
          placeholder: "Auto-generated if left blank",
        },
        {
          name: "email",
          label: "Parent/Candidate Email (optional)",
          type: "text",
          required: false,
          value: String(p.email || "").trim(),
          placeholder: "e.g. parent@example.com",
        },
      ],
    };
  }

  if (actionType === "create_admin") {
    return {
      action_type: "create_admin",
      title: "Create Co-Administrator Account",
      subtitle: "Provision an additional School Administrator account with their own personal name.",
      submit_label: "Create Co-Admin",
      fields: [
        {
          name: "full_name",
          label: "Full Name",
          type: "text",
          required: true,
          value: String(p.full_name || "").trim(),
          placeholder: "e.g. Mrs. Ngozi Adeyemi",
        },
        {
          name: "username",
          label: "Admin Username",
          type: "text",
          required: true,
          value: String(p.username || "").trim(),
          placeholder: "e.g. vp_academics",
        },
        {
          name: "password_policy",
          label: "Initial Password",
          type: "select",
          required: false,
          value: String(p.password_policy || "auto").trim() === "custom" ? "custom" : "auto",
          options: ["auto", "custom"],
          placeholder: "Generate automatically (recommended)",
        },
      ],
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Pre-Stage Validator for Admin v2.19 Actions
// ---------------------------------------------------------------------------

export async function validatePortalAdminV219StagedAction(
  actor: PortalActor,
  actionType: string,
  params: Record<string, unknown>,
  h: PortalV2Helpers,
  classOptions: string[]
): Promise<{ params: Record<string, unknown>; details: string[] } | null> {
  if (!PORTAL_ADMIN_V219_WRITE_ACTIONS.has(actionType)) return null;
  if (actor.role !== "admin") {
    await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h);
  }

  const p: Record<string, unknown> = { ...(params || {}) };
  const details: string[] = [];

  if (actionType === "create_ce_exam") {
    const name = String(p.name || "").trim();
    if (!name) {
      const card = await buildPortalAdminV219InputCard(actor, actionType, p, classOptions);
      if (card) throw new CopilotInputCardError("Enter the Common Entrance exam details.", card, ["name"]);
      throw new h.BadRequestError("Common Entrance exam name is required.");
    }
    const targetCls = String(p.target_class || classOptions[0] || "JSS 1").trim() || "JSS 1";
    const dur = Math.max(10, Math.min(360, Math.floor(Number(p.duration || 60))));
    const passMark = Math.max(1, Math.min(100, Math.floor(Number(p.pass_mark ?? p.passing_score ?? 50))));
    const totalShow = Math.max(0, Math.min(500, Math.floor(Number(p.total_questions_to_show ?? 100))));
    p.name = name.slice(0, 140);
    p.target_class = targetCls.slice(0, 60);
    p.duration = dur;
    p.pass_mark = passMark;
    p.total_questions_to_show = totalShow;
    details.push(`Entrance Exam: ${p.name}`, `Target Class: ${p.target_class}`, `Duration: ${dur} min | Cutoff: ${passMark}%`);
    return { params: p, details };
  }

  if (actionType === "update_ce_exam" || actionType === "toggle_ce_exam_active" || actionType === "delete_ce_exam") {
    const ce = await resolvePortalCeExam(actor.schoolId, h, p.ce_exam_id ?? p.exam_id, p.ce_exam_name ?? p.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
    }
    p.ce_exam_id = cid;
    p.ce_exam_name = String(ce.name);
    if (actionType === "delete_ce_exam") {
      const sql = getSql();
      const att = await sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`;
      const cnt = Number(att[0]?.cnt || 0);
      if (cnt > 0) {
        throw new h.BadRequestError(
          `Cannot delete Common Entrance '${ce.name}' because ${cnt} candidate attempt(s) already exist. Deactivate it instead.`
        );
      }
      details.push(`Delete Common Entrance: ${ce.name}`, "0 candidate attempts verified");
    } else if (actionType === "toggle_ce_exam_active") {
      const nextAct = p.active !== undefined ? h.parseBool(p.active, !ce.active) : !Boolean(ce.active);
      p.active = nextAct;
      details.push(`Entrance Exam: ${ce.name}`, `New Status: ${nextAct ? "Active" : "Inactive"}`);
    } else {
      details.push(`Entrance Exam: ${ce.name}`);
      if (p.duration !== undefined) details.push(`Duration: ${p.duration} min`);
      if (p.pass_mark !== undefined || p.passing_score !== undefined) {
        details.push(`Cutoff: ${p.pass_mark ?? p.passing_score}%`);
      }
    }
    return { params: p, details };
  }

  if (actionType === "add_ce_section") {
    const sname = String(p.section_name || "").trim();
    if (!sname) {
      const card = await buildPortalAdminV219InputCard(actor, actionType, p, classOptions);
      if (card) throw new CopilotInputCardError("Enter the new Common Entrance section name.", card, ["section_name"]);
      throw new h.BadRequestError("section_name is required.");
    }
    const ce = await resolvePortalCeExam(actor.schoolId, h, p.ce_exam_id ?? p.exam_id, p.ce_exam_name ?? p.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
    }
    p.ce_exam_id = cid;
    p.ce_exam_name = String(ce.name);
    p.section_name = sname.slice(0, 100);
    details.push(`Entrance Exam: ${ce.name}`, `New Section: ${p.section_name}`);
    return { params: p, details };
  }

  if (
    actionType === "rename_ce_section" ||
    actionType === "update_ce_section" ||
    actionType === "delete_ce_section" ||
    actionType === "toggle_ce_section_active"
  ) {
    let inferredCeId: unknown = p.ce_exam_id ?? p.exam_id;
    if ((inferredCeId === undefined || inferredCeId === null || String(inferredCeId).trim() === "") && !p.ce_exam_name && !p.exam_name && p.section_id) {
      const sql = getSql();
      const sRows = (await sql`SELECT exam_local_id FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(p.section_id)} LIMIT 1`) as Array<Record<string, any>>;
      if (sRows[0]?.exam_local_id != null) inferredCeId = Number(sRows[0].exam_local_id);
    }
    const ce = await resolvePortalCeExam(actor.schoolId, h, inferredCeId, p.ce_exam_name ?? p.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
    }
    const sec = await resolvePortalCeSection(actor.schoolId, h, cid, p.section_id, p.section_name, true);
    p.ce_exam_id = cid;
    p.ce_exam_name = String(ce.name);
    p.section_id = Number(sec.local_id);
    p.section_name = String(sec.section_name);
    if (actionType === "rename_ce_section") {
      const nn = String(p.new_name || "").trim();
      if (!nn) throw new h.BadRequestError("new_name is required to rename a Common Entrance section.");
      p.new_name = nn.slice(0, 100);
      details.push(`Entrance Exam: ${ce.name}`, `Rename: ${sec.section_name} -> ${nn}`);
    } else if (actionType === "toggle_ce_section_active") {
      const nxt = p.active !== undefined ? h.parseBool(p.active, !sec.active) : !Boolean(sec.active);
      p.active = nxt;
      details.push(`Entrance Exam: ${ce.name}`, `Section '${sec.section_name}' -> ${nxt ? "Active" : "Inactive"}`);
    } else if (actionType === "delete_ce_section") {
      const sql = getSql();
      const att = await sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`;
      if (Number(att[0]?.cnt || 0) > 0) {
        throw new h.BadRequestError(`Cannot delete section '${sec.section_name}' because candidate attempts already exist.`);
      }
      details.push(`Entrance Exam: ${ce.name}`, `Delete Section: ${sec.section_name} (Undo available for 30 min)`);
    } else {
      details.push(`Entrance Exam: ${ce.name}`, `Section: ${sec.section_name}`);
    }
    return { params: p, details };
  }

  if (actionType === "insert_ce_questions") {
    const qs = Array.isArray(p.questions) ? p.questions : [];
    if (!qs.length) throw new h.BadRequestError("Provide at least 1 question to insert.");
    if (p.create_ce_exam && typeof p.create_ce_exam === "object") {
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, "create_ce_exam", true, p, h);
      }
      const cSpec = p.create_ce_exam as Record<string, unknown>;
      const cname = String(cSpec.name || "").trim();
      if (!cname) throw new h.BadRequestError("New Common Entrance exam name is required.");
      details.push(`Create Entrance Exam: ${cname}`, `Insert: ${qs.length} question(s)`);
    } else {
      const ce = await resolvePortalCeExam(actor.schoolId, h, p.ce_exam_id ?? p.exam_id, p.ce_exam_name ?? p.exam_name);
      const cid = Number(ce.local_id);
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
      }
      p.ce_exam_id = cid;
      p.ce_exam_name = String(ce.name);
      details.push(`Entrance Exam: ${ce.name}`, `Insert: ${qs.length} question(s)`);
    }
    return { params: p, details };
  }

  if (actionType === "bulk_edit_ce_questions") {
    const ce = await resolvePortalCeExam(actor.schoolId, h, p.ce_exam_id ?? p.exam_id, p.ce_exam_name ?? p.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
    }
    const op = String(p.operation || "").trim().toLowerCase();
    if (
      ![
        "remove_explanations",
        "shuffle_options",
        "strip_numbering",
        "mark_mandatory",
        "unmark_mandatory",
        "remove_duplicates",
        "apply_patch",
      ].includes(op)
    ) {
      throw new h.BadRequestError("Specify a valid Common Entrance bulk question operation.");
    }
    p.ce_exam_id = cid;
    p.ce_exam_name = String(ce.name);
    p.operation = op;
    details.push(`Entrance Exam: ${ce.name}`, `Operation: ${op.replace(/_/g, " ")}`);
    return { params: p, details };
  }

  if (actionType === "delete_ce_questions") {
    const ce = await resolvePortalCeExam(actor.schoolId, h, p.ce_exam_id ?? p.exam_id, p.ce_exam_name ?? p.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
    }
    const sql = getSql();
    const att = await sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`;
    if (Number(att[0]?.cnt || 0) > 0) {
      throw new h.BadRequestError(`Cannot delete questions from '${ce.name}' because candidate attempts already exist.`);
    }
    const qids = (Array.isArray(p.question_ids) ? p.question_ids : []).slice(0, 100).map((x) => h.requirePositiveInt(x, "question_id"));
    if (!qids.length) throw new h.BadRequestError("Specify at least one question_id to delete.");
    p.ce_exam_id = cid;
    p.ce_exam_name = String(ce.name);
    p.question_ids = qids;
    details.push(`Entrance Exam: ${ce.name}`, `Delete: ${qids.length} question(s) (Undo available for 30 min)`);
    return { params: p, details };
  }

  if (actionType === "attach_ce_question_diagram") {
    const ce = await resolvePortalCeExam(actor.schoolId, h, p.ce_exam_id ?? p.exam_id, p.ce_exam_name ?? p.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
    }
    const qid = h.requirePositiveInt(p.question_id, "question_id");
    if (String(p.image_data || "").trim()) {
      validatePngDataUri(p.image_data);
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
    p.ce_exam_id = cid;
    p.ce_exam_name = String(ce.name);
    p.question_id = qid;
    details.push(`Entrance Exam: ${ce.name}`, `Question: #${qid}`);
    return { params: p, details };
  }

  if (actionType === "register_ce_candidate") {
    const fullName = String(p.full_name || "").trim();
    if (!fullName) {
      const card = await buildPortalAdminV219InputCard(actor, actionType, p, classOptions);
      if (card) throw new CopilotInputCardError("Enter the Common Entrance candidate's full name.", card, ["full_name"]);
      throw new h.BadRequestError("Candidate full_name is required.");
    }
    if (p.ce_exam_id || p.ce_exam_name || p.exam_id || p.exam_name) {
      const ce = await resolvePortalCeExam(actor.schoolId, h, p.ce_exam_id ?? p.exam_id, p.ce_exam_name ?? p.exam_name);
      const cid = Number(ce.local_id);
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
      }
      p.ce_exam_id = cid;
      p.ce_exam_name = String(ce.name);
    } else if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, p, h, null, true);
    }
    p.full_name = fullName.slice(0, 120);
    details.push(`Candidate: ${p.full_name}`, `Username: ${String(p.username || "auto-generated")}`);
    return { params: p, details };
  }

  if (actionType === "approve_ce_candidates" || actionType === "reject_ce_candidates") {
    const verb = actionType === "approve_ce_candidates" ? "Approve" : "Reject";
    if (p.ce_exam_id || p.ce_exam_name || p.exam_id || p.exam_name) {
      const ce = await resolvePortalCeExam(actor.schoolId, h, p.ce_exam_id ?? p.exam_id, p.ce_exam_name ?? p.exam_name);
      const cid = Number(ce.local_id);
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
      }
      p.ce_exam_id = cid;
      p.ce_exam_name = String(ce.name);
      details.push(`Entrance Exam: ${ce.name}`);
    } else if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, p, h, null, true);
    }
    if (p.min_score_pct !== undefined && p.min_score_pct !== null) {
      details.push(`${verb} Cutoff Threshold: ${Number(p.min_score_pct)}%`);
    } else {
      details.push(`${verb} selected Common Entrance candidate(s)`);
    }
    return { params: p, details };
  }

  if (actionType === "reset_ce_attempt") {
    const ce = await resolvePortalCeExam(actor.schoolId, h, p.ce_exam_id ?? p.exam_id, p.ce_exam_name ?? p.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
    }
    p.ce_exam_id = cid;
    p.ce_exam_name = String(ce.name);
    details.push(`Entrance Exam: ${ce.name}`, `Candidate: ${String(p.candidate_name || p.candidate_id || p.attempt_id || "")}`);
    return { params: p, details };
  }

  if (actionType === "control_ce_live_attempts") {
    const op = String(p.operation || "").trim().toLowerCase();
    if (!["pause", "resume", "extend_time", "approve_resume", "force_submit", "reset_warnings"].includes(op)) {
      throw new h.BadRequestError("Invalid live Common Entrance operation.");
    }
    if (p.ce_exam_id || p.ce_exam_name || p.exam_id || p.exam_name) {
      const ce = await resolvePortalCeExam(actor.schoolId, h, p.ce_exam_id ?? p.exam_id, p.ce_exam_name ?? p.exam_name);
      const cid = Number(ce.local_id);
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, p, h, cid);
      }
      p.ce_exam_id = cid;
      p.ce_exam_name = String(ce.name);
      details.push(`Entrance Exam: ${ce.name}`);
    } else if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, p, h, null, true);
    }
    p.operation = op;
    details.push(`Operation: ${op.replace(/_/g, " ")}`);
    if (op === "extend_time") details.push(`Extra Minutes: +${Number(p.minutes || 10)} min`);
    return { params: p, details };
  }

  if (actionType === "update_ce_settings") {
    details.push("Update Common Entrance Portal Settings");
    if (p.portal_title) details.push(`Portal Title: ${String(p.portal_title)}`);
    if (p.registration_open !== undefined) details.push(`Registration Open: ${h.parseBool(p.registration_open) ? "Yes" : "No"}`);
    if (p.default_passing_score !== undefined) details.push(`Default Cutoff: ${Number(p.default_passing_score)}%`);
    return { params: p, details };
  }

  if (actionType === "create_admin") {
    const uname = String(p.username || "").trim();
    if (!uname) {
      const card = await buildPortalAdminV219InputCard(actor, actionType, p, classOptions);
      if (card) throw new CopilotInputCardError("Enter details for the new Co-Administrator.", card, ["username"]);
      throw new h.BadRequestError("Admin username is required.");
    }
    p.username = uname.slice(0, 60);
    const fname = String(p.full_name || "").trim().slice(0, 140);
    p.full_name = fname || p.username;
    details.push(`New Co-Administrator: ${p.full_name} (@${p.username})`);
    return { params: p, details };
  }

  if (actionType === "delete_admin") {
    await ensurePortalCeSchema();
    const sql = getSql();
    const [rows, schoolRows] = await Promise.all([
      sql`SELECT local_id, username, full_name, is_superadmin FROM portal_admins WHERE school_id = ${actor.schoolId}::uuid ORDER BY local_id ASC`,
      sql`SELECT admin_username FROM schools WHERE id = ${actor.schoolId}::uuid LIMIT 1`,
    ]);
    if (rows.length <= 1) {
      throw new h.BadRequestError("Cannot delete the last remaining School Administrator account.");
    }
    const qName = String(p.username || "").trim().toLowerCase();
    const qId = p.admin_id ? Number(p.admin_id) : 0;
    const target = (rows as Array<Record<string, any>>).find(
      (r) => (qId && Number(r.local_id) === qId) || (qName && String(r.username || "").toLowerCase() === qName)
    );
    if (!target) throw new h.BadRequestError("Target administrator account was not found.");
    const primaryAdminUsername = String(schoolRows[0]?.admin_username || "").trim().toLowerCase();
    const targetIsSuper =
      Boolean(target.is_superadmin) ||
      (Boolean(primaryAdminUsername) && String(target.username || "").trim().toLowerCase() === primaryAdminUsername);
    if (targetIsSuper) {
      throw new h.BadRequestError("The primary desktop Super Admin account cannot be removed.");
    }
    if (
      Number(target.local_id) === Number(actor.localId) ||
      String(target.username || "").toLowerCase() === String(actor.username || "").toLowerCase()
    ) {
      throw new h.BadRequestError("You cannot delete your own active Administrator account.");
    }
    p.admin_id = Number(target.local_id);
    p.username = String(target.username);
    const label = String(target.full_name || "").trim()
      ? `${String(target.full_name).trim()} (@${p.username})`
      : `@${p.username}`;
    details.push(`Remove Co-Administrator: ${label}`);
    return { params: p, details };
  }

  if (actionType === "bulk_register_students") {
    const stuArr = Array.isArray(p.students) ? p.students : [];
    if (!stuArr.length) throw new h.BadRequestError("Provide a non-empty students array (1-50 students).");
    details.push(`Bulk Enroll: ${Math.min(50, stuArr.length)} student(s)`);
    if (p.default_class) details.push(`Default Class: ${String(p.default_class)}`);
    return { params: p, details };
  }

  if (actionType === "reassign_teacher_exams") {
    const fromT = await resolvePortalTeacher(actor.schoolId, h, p.from_teacher_id, p.from_teacher_name, "from_teacher");
    const toT = await resolvePortalTeacher(actor.schoolId, h, p.to_teacher_id, p.to_teacher_name, "to_teacher");
    if (Number(fromT.local_id) === Number(toT.local_id)) {
      throw new h.BadRequestError("Source and destination teachers must be different.");
    }
    p.from_teacher_id = Number(fromT.local_id);
    p.from_teacher_name = String(fromT.full_name || fromT.username);
    p.to_teacher_id = Number(toT.local_id);
    p.to_teacher_name = String(toT.full_name || toT.username);
    details.push(`From: ${p.from_teacher_name}`, `To: ${p.to_teacher_name}`);
    return { params: p, details };
  }

  if (actionType === "apply_class_preset") {
    const key = String(p.preset || "").trim().toLowerCase().replace(/-/g, "_");
    const preset = CLASS_PRESETS[key];
    if (!preset) {
      throw new h.BadRequestError(
        `Unknown class preset '${key}'. Choose: nigerian_secondary, nigerian_primary, british_igcse, or american_k12.`
      );
    }
    p.preset = key;
    details.push(`Preset: ${key.replace(/_/g, " ")}`, `Classes: ${preset.classes.join(", ")}`);
    return { params: p, details };
  }

  if (actionType === "bulk_deactivate_or_reactivate_exams") {
    const deact = p.deactivated !== undefined ? h.parseBool(p.deactivated, true) : true;
    p.deactivated = deact;
    details.push(`${deact ? "Bulk Deactivate" : "Bulk Reactivate"} regular school exams`);
    if (p.class_name) details.push(`Class Filter: ${String(p.class_name)}`);
    return { params: p, details };
  }

  if (actionType === "optimize_database") {
    details.push("Clean expired Copilot snapshots & verify cloud portal indexes");
    return { params: p, details };
  }

  if (actionType === "grant_ce_teacher_access") {
    const level = String(p.permission_level || "").trim().toLowerCase();
    if (!["questions_only", "exam_manager", "full_access"].includes(level)) {
      throw new h.BadRequestError("permission_level must be 'questions_only', 'exam_manager', or 'full_access'.");
    }
    p.permission_level = level;
    const scopeLbl = p.ce_exam_id || p.ce_exam_name ? String(p.ce_exam_name || `CE Exam #${p.ce_exam_id}`) : "All Common Entrance Exams (Global)";
    details.push(`Teacher: ${String(p.teacher_name || `#${p.teacher_id || "?"}`)}`, `Tier: ${level}`, `Scope: ${scopeLbl}`);
    return { params: p, details };
  }

  if (actionType === "revoke_ce_teacher_access") {
    if (!p.permission_id && !p.teacher_id && !p.teacher_name) {
      throw new h.BadRequestError("Specify permission_id, teacher_id, or teacher_name to revoke CE access.");
    }
    details.push(`Revoke CE access for ${String(p.teacher_name || p.teacher_id || `grant #${p.permission_id}`)}`);
    return { params: p, details };
  }

  if (actionType === "set_teacher_student_registration_mode") {
    const mode = String(p.mode || "").trim().toLowerCase();
    if (!["disabled", "pending_approval", "direct_approve"].includes(mode)) {
      throw new h.BadRequestError("mode must be 'disabled', 'pending_approval', or 'direct_approve'.");
    }
    p.mode = mode;
    details.push(`Teacher student registration mode: ${mode}`);
    return { params: p, details };
  }

  if (actionType === "manage_exam_collaborators") {
    const op = String(p.operation || "add").trim().toLowerCase();
    if (!["add", "update", "remove"].includes(op)) {
      throw new h.BadRequestError("operation must be 'add', 'update', or 'remove'.");
    }
    p.operation = op;
    const roleVal = String(p.access_role || "co_teacher").trim().toLowerCase();
    if (op !== "remove" && !["co_teacher", "editor"].includes(roleVal)) {
      throw new h.BadRequestError("access_role must be 'co_teacher' or 'editor'.");
    }
    p.access_role = roleVal;
    details.push(`Operation: ${op}`, `Collaborator: ${String(p.teacher_name || `#${p.teacher_id || "?"}`)} (${roleVal})`);
    return { params: p, details };
  }

  if (actionType === "manage_school_subjects") {
    const op = String(p.operation || "").trim().toLowerCase();
    if (!["add", "update", "archive", "merge", "seed_standard"].includes(op)) {
      throw new h.BadRequestError("operation must be 'add', 'update', 'archive', 'merge', or 'seed_standard'.");
    }
    p.operation = op;
    if (op === "add" && !String(p.name || "").trim()) {
      throw new h.BadRequestError("Provide a subject name to add.");
    }
    if (op === "merge" && (!p.source_name && !p.source_subject_id || !p.target_name && !p.target_subject_id)) {
      throw new h.BadRequestError("Provide both source and target subjects to merge.");
    }
    details.push(`Subject catalog operation: ${op}`);
    if (p.name) details.push(`Subject: ${String(p.name)}`);
    return { params: p, details };
  }

  return { params: p, details };
}

// ---------------------------------------------------------------------------
// Online Admin, Governance & Delegated Common Entrance Read Tools (Neon Postgres)
// ---------------------------------------------------------------------------

export async function runPortalAdminV219ReadTool(
  actor: PortalActor,
  toolName: string,
  args: Record<string, unknown>,
  h: PortalV2Helpers
): Promise<Record<string, unknown> | null> {
  if (!PORTAL_ADMIN_V219_READ_TOOLS.has(toolName)) return null;
  let teacherCeGrants: PortalCeGrant[] | null = null;
  if (actor.role !== "admin") {
    if (toolName === "list_exam_collaborators" || toolName === "list_school_subjects") {
      if (actor.role !== "teacher") {
        throw new h.ForbiddenError(`Tool '${toolName}' requires Teacher or Administrator access.`);
      }
    } else {
      teacherCeGrants = await enforcePortalTeacherCeGate(actor, toolName, false, args || {}, h);
    }
  }
  await ensurePortalCeSchema();
  await ensurePortalV221Schema();
  const sql = getSql();

  if (toolName === "list_ce_exams") {
    const activeOnly = h.parseBool(args.active_only, false);
    const rows = (await sql`
      SELECT ce.*,
             (SELECT COUNT(*)::int FROM portal_ce_sections cs WHERE cs.school_id = ce.school_id AND cs.exam_local_id = ce.local_id) AS section_count,
             (SELECT COUNT(*)::int FROM portal_ce_questions cq WHERE cq.school_id = ce.school_id AND cq.exam_local_id = ce.local_id) AS question_count,
             (SELECT COUNT(*)::int FROM portal_ce_attempts ca WHERE ca.school_id = ce.school_id AND ca.exam_local_id = ce.local_id) AS attempt_count
      FROM portal_ce_exams ce
      WHERE ce.school_id = ${actor.schoolId}::uuid
      ORDER BY ce.active DESC, ce.local_id DESC
      LIMIT 40
    `) as Array<Record<string, any>>;
    let filtered = activeOnly ? rows.filter((r) => Boolean(r.active)) : rows;
    if (actor.role === "teacher" && teacherCeGrants) {
      const hasGlobal = teacherCeGrants.some((g) => g.ce_exam_local_id === null);
      if (!hasGlobal) {
        const allowedIds = new Set(
          teacherCeGrants.map((g) => g.ce_exam_local_id).filter((id): id is number => id != null)
        );
        filtered = filtered.filter((r) => allowedIds.has(Number(r.local_id)));
      }
    }
    return {
      ce_exams: filtered.map((r) => ({
        id: Number(r.local_id),
        name: String(r.name || ""),
        target_class: String(r.target_class || "JSS 1"),
        duration: Number(r.duration || 60),
        pass_mark: Number(r.passing_score || 50),
        active: Boolean(r.active),
        results_released: Boolean(r.results_released),
        section_count: Number(r.section_count || 0),
        question_count: Number(r.question_count || 0),
        attempt_count: Number(r.attempt_count || 0),
      })),
      count: filtered.length,
    };
  }

  if (toolName === "get_ce_exam_summary") {
    const ce = await resolvePortalCeExam(actor.schoolId, h, args.ce_exam_id ?? args.exam_id, args.ce_exam_name ?? args.exam_name);
    const cid = Number(ce.local_id);
    let summaryGrants: PortalCeGrant[] | null = null;
    if (actor.role === "teacher") {
      summaryGrants = await enforcePortalTeacherCeGate(actor, toolName, false, args || {}, h, cid);
    }
    const canViewCandidates =
      actor.role === "admin" || grantsSatisfyCeScope(summaryGrants || [], "exam_manager", cid, false);
    const [secRows, qCntRows, attRows] = await Promise.all([
      sql`
        SELECT s.local_id, s.section_name, s.active, s.questions_to_show,
               (SELECT COUNT(*)::int FROM portal_ce_questions q WHERE q.school_id = s.school_id AND q.section_local_id = s.local_id) AS question_count
        FROM portal_ce_sections s
        WHERE s.school_id = ${actor.schoolId}::uuid AND s.exam_local_id = ${cid}
        ORDER BY s.section_order ASC, s.local_id ASC
      `,
      sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`,
      sql`
        SELECT ca.percentage, ca.passed, ca.status, ca.completed_at, cs.full_name, cs.username
        FROM portal_ce_attempts ca
        LEFT JOIN portal_ce_students cs ON cs.school_id = ca.school_id AND cs.local_id = ca.student_local_id
        WHERE ca.school_id = ${actor.schoolId}::uuid AND ca.exam_local_id = ${cid}
        ORDER BY COALESCE(ca.percentage, 0) DESC
      `,
    ]);
    const completed = (attRows as Array<Record<string, any>>).filter((a) => a.completed_at !== null || Number(a.percentage || 0) > 0);
    const pcts = completed.map((a) => Number(a.percentage || 0));
    const avgPct = pcts.length ? Math.round((pcts.reduce((x, y) => x + y, 0) / pcts.length) * 10) / 10 : 0;
    const passMark = Number(ce.passing_score || 50);
    const qualified = completed.filter((a) => Number(a.percentage || 0) >= passMark).length;
    return {
      ce_exam_id: cid,
      name: String(ce.name || ""),
      target_class: String(ce.target_class || "JSS 1"),
      duration: Number(ce.duration || 60),
      pass_mark: passMark,
      active: Boolean(ce.active),
      total_questions: Number(qCntRows[0]?.cnt || 0),
      sections: (secRows as Array<Record<string, any>>).map((s) => ({
        id: Number(s.local_id),
        name: String(s.section_name || ""),
        active: Boolean(s.active),
        question_count: Number(s.question_count || 0),
      })),
      total_attempts: attRows.length,
      completed_attempts: completed.length,
      average_pct: avgPct,
      qualified_count: qualified,
      pending_review_count: completed.filter((a) => String(a.status || "pending") === "pending").length,
      approved_count: completed.filter((a) => String(a.status || "") === "approved").length,
      rejected_count: completed.filter((a) => String(a.status || "") === "rejected").length,
      top_candidates: canViewCandidates
        ? completed.slice(0, 8).map((a) => ({
            full_name: String(a.full_name || a.username || ""),
            percentage: Math.round(Number(a.percentage || 0) * 10) / 10,
            status: String(a.status || "pending"),
          }))
        : [],
    };
  }

  if (toolName === "get_ce_questions") {
    const ce = await resolvePortalCeExam(actor.schoolId, h, args.ce_exam_id ?? args.exam_id, args.ce_exam_name ?? args.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, toolName, false, args || {}, h, cid);
    }
    const limit = Math.max(1, Math.min(60, Number(args.limit || 40)));
    let secFilterId: number | null = null;
    if (args.section_id || args.section_name) {
      const sec = await resolvePortalCeSection(actor.schoolId, h, cid, args.section_id, args.section_name, false);
      secFilterId = Number(sec.local_id);
    }
    const secRows = (await sql`
      SELECT local_id, section_name, active, questions_to_show, randomize
      FROM portal_ce_sections
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}
      ORDER BY section_order ASC, local_id ASC
    `) as Array<Record<string, any>>;
    const qRows = secFilterId
      ? ((await sql`
          SELECT q.*, COALESCE(s.section_name, 'Section A') AS section_name
          FROM portal_ce_questions q
          LEFT JOIN portal_ce_sections s ON s.school_id = q.school_id AND s.local_id = q.section_local_id
          WHERE q.school_id = ${actor.schoolId}::uuid AND q.exam_local_id = ${cid} AND q.section_local_id = ${secFilterId}
          ORDER BY q.display_order ASC, q.local_id ASC LIMIT ${limit}
        `) as Array<Record<string, any>>)
      : ((await sql`
          SELECT q.*, COALESCE(s.section_name, 'Section A') AS section_name
          FROM portal_ce_questions q
          LEFT JOIN portal_ce_sections s ON s.school_id = q.school_id AND s.local_id = q.section_local_id
          WHERE q.school_id = ${actor.schoolId}::uuid AND q.exam_local_id = ${cid}
          ORDER BY COALESCE(q.section_local_id, 0) ASC, q.display_order ASC, q.local_id ASC LIMIT ${limit}
        `) as Array<Record<string, any>>);
    return {
      ce_exam_id: cid,
      ce_exam_name: String(ce.name || ""),
      target_class: String(ce.target_class || "JSS 1"),
      sections: secRows.map((s) => ({
        id: Number(s.local_id),
        name: String(s.section_name || ""),
        active: Boolean(s.active),
        questions_to_show: Number(s.questions_to_show || 0),
      })),
      questions: qRows.map((q, idx) => {
        const o1 = String(q.option1 || "");
        const o2 = String(q.option2 || "");
        const o3 = String(q.option3 || "");
        const o4 = String(q.option4 || "");
        return {
          index: idx + 1,
          id: Number(q.local_id),
          section_id: q.section_local_id ?? null,
          section: String(q.section_name || "Section A"),
          question: String(q.question || ""),
          option1: o1,
          option2: o2,
          option3: o3,
          option4: o4,
          answer: resolveStoredAnswerLetter(String(q.answer || ""), o1, o2, o3, o4),
          explanation: String(q.explanation || ""),
          mandatory: Boolean(q.mandatory),
          has_diagram: Boolean(q.image_data),
        };
      }),
      count: qRows.length,
    };
  }

  if (toolName === "list_ce_candidates") {
    const statusFilter = String(args.status || "").trim().toLowerCase();
    const qFilter = String(args.query || "").trim().toLowerCase();
    const limit = Math.max(1, Math.min(60, Number(args.limit || 40)));
    let examFilterId: number | null = null;
    if (args.ce_exam_id || args.ce_exam_name) {
      const ce = await resolvePortalCeExam(actor.schoolId, h, args.ce_exam_id, args.ce_exam_name);
      examFilterId = Number(ce.local_id);
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, toolName, false, args || {}, h, examFilterId);
      }
    }
    let allowedTeacherCeIds: Set<number> | null = null;
    if (actor.role === "teacher" && teacherCeGrants) {
      const hasGlobalMgr = teacherCeGrants.some(
        (g) => g.ce_exam_local_id === null && (CE_TIER_RANK_MAP[g.permission_level] || 0) >= 2
      );
      if (!hasGlobalMgr) {
        allowedTeacherCeIds = new Set(
          teacherCeGrants
            .filter((g) => (CE_TIER_RANK_MAP[g.permission_level] || 0) >= 2 && g.ce_exam_local_id != null)
            .map((g) => Number(g.ce_exam_local_id))
        );
      }
    }
    const [cands, atts] = await Promise.all([
      sql`SELECT * FROM portal_ce_students WHERE school_id = ${actor.schoolId}::uuid ORDER BY local_id DESC LIMIT 200`,
      sql`
        SELECT ca.*, ce.name AS exam_name
        FROM portal_ce_attempts ca
        LEFT JOIN portal_ce_exams ce ON ce.school_id = ca.school_id AND ce.local_id = ca.exam_local_id
        WHERE ca.school_id = ${actor.schoolId}::uuid
        ORDER BY ca.updated_at DESC
      `,
    ]);
    const attByStu = new Map<number, Record<string, any>>();
    for (const a of atts as Array<Record<string, any>>) {
      const sid = Number(a.student_local_id);
      const aeid = Number(a.exam_local_id || 0);
      if (examFilterId && aeid !== examFilterId) continue;
      if (allowedTeacherCeIds && !allowedTeacherCeIds.has(aeid)) continue;
      if (!attByStu.has(sid)) attByStu.set(sid, a);
    }
    const out: Array<Record<string, unknown>> = [];
    for (const c of cands as Array<Record<string, any>>) {
      const sid = Number(c.local_id);
      const att = attByStu.get(sid);
      const ceid = Number(att?.exam_local_id || c.exam_local_id || 0);
      if (examFilterId && !att && Number(c.exam_local_id || 0) !== examFilterId) continue;
      if (allowedTeacherCeIds && !allowedTeacherCeIds.has(ceid)) continue;
      const st = String(att?.status || "registered").toLowerCase();
      if (statusFilter && statusFilter !== "all" && st !== statusFilter) continue;
      if (qFilter && !`${c.full_name || ""} ${c.username || ""} ${c.email || ""}`.toLowerCase().includes(qFilter)) {
        continue;
      }
      out.push({
        candidate_id: sid,
        attempt_id: att ? String(att.id) : null,
        full_name: String(c.full_name || c.username || ""),
        username: String(c.username || ""),
        email: String(c.email || ""),
        exam_name: String(att?.exam_name || ""),
        score: att ? Number(att.score || 0) : null,
        total: att ? Number(att.total || 0) : null,
        percentage: att ? Math.round(Number(att.percentage || 0) * 10) / 10 : null,
        status: st,
      });
      if (out.length >= limit) break;
    }
    return { candidates: out, count: out.length };
  }

  if (toolName === "simulate_ce_admissions") {
    const ce = await resolvePortalCeExam(actor.schoolId, h, args.ce_exam_id ?? args.exam_id, args.ce_exam_name ?? args.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, toolName, false, args || {}, h, cid);
    }
    const cutoff = Math.max(1, Math.min(100, Number(args.cutoff_pct ?? ce.passing_score ?? 50)));
    const cap = args.seat_capacity ? Math.max(1, Number(args.seat_capacity)) : null;
    const rows = (await sql`
      SELECT ca.id, ca.student_local_id, ca.score, ca.total, ca.percentage, ca.status, cs.full_name, cs.username
      FROM portal_ce_attempts ca
      LEFT JOIN portal_ce_students cs ON cs.school_id = ca.school_id AND cs.local_id = ca.student_local_id
      WHERE ca.school_id = ${actor.schoolId}::uuid AND ca.exam_local_id = ${cid}
        AND (ca.completed_at IS NOT NULL OR ca.total > 0)
      ORDER BY ca.percentage DESC, ca.score DESC
    `) as Array<Record<string, any>>;
    const pcts = rows.map((r) => Number(r.percentage || 0));
    const qualified = rows.filter((r) => Number(r.percentage || 0) >= cutoff);
    const admitted = cap ? qualified.slice(0, cap) : qualified;
    const borderline = rows.filter((r) => {
      const p = Number(r.percentage || 0);
      return p >= cutoff - 5 && p < cutoff;
    });
    const comparison = [40, 50, 60, 70, 75].map((c) => ({
      cutoff_pct: c,
      qualified_count: pcts.filter((p) => p >= c).length,
    }));
    return {
      ok: true,
      ce_exam_id: cid,
      ce_exam_name: String(ce.name || ""),
      target_class: String(ce.target_class || "JSS 1"),
      cutoff_pct: cutoff,
      seat_capacity: cap,
      total_completed: rows.length,
      qualified_count: qualified.length,
      admitted_count: admitted.length,
      borderline_count: borderline.length,
      pass_rate_pct: rows.length ? Math.round((qualified.length / rows.length) * 1000) / 10 : 0,
      cutoff_comparison: comparison,
      merit_preview: admitted.slice(0, 15).map((r, idx) => ({
        rank: idx + 1,
        candidate_id: Number(r.student_local_id),
        attempt_id: String(r.id),
        full_name: String(r.full_name || r.username || ""),
        percentage: Math.round(Number(r.percentage || 0) * 10) / 10,
        status: String(r.status || "pending"),
      })),
    };
  }

  if (toolName === "get_ce_settings") {
    const rows = (await sql`SELECT * FROM portal_ce_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`) as Array<Record<string, any>>;
    const st = rows[0] || {};
    return {
      portal_title: String(st.portal_title || "Entrance Examination Portal"),
      institution_name: String(st.institution_name || "CogniTara School"),
      admission_session: String(st.admission_session || "2026/2027"),
      admission_batch: String(st.admission_batch || "Batch A"),
      registration_open: st.registration_open !== false,
      result_visibility: String(st.result_visibility || "hidden"),
      default_passing_score: Number(st.default_passing_score || 50),
      anti_cheating_profile: String(st.anti_cheating_profile || "medium"),
    };
  }

  if (toolName === "run_school_operations_audit") {
    const [exams, qCounts, stuRows, tRows, ceExams, ceQCounts, liveRows, psetRows] = await Promise.all([
      sql`SELECT local_id, name, exam_class, active, deactivated, results_released, teacher_local_id FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT exam_local_id, COUNT(*)::int AS cnt FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid GROUP BY exam_local_id`,
      sql`SELECT local_id, student_class, status FROM portal_students WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT local_id, full_name, username, classes_json, primary_class, class_teacher_of FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT local_id, name, active FROM portal_ce_exams WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT exam_local_id, COUNT(*)::int AS cnt FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid GROUP BY exam_local_id`,
      sql`SELECT is_paused, resume_requested FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND submitted = FALSE AND status = 'in_progress'`,
      sql`SELECT classes_json FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`,
    ]);
    const qMap = new Map<number, number>();
    for (const r of qCounts as Array<Record<string, any>>) qMap.set(Number(r.exam_local_id), Number(r.cnt || 0));
    const ceQMap = new Map<number, number>();
    for (const r of ceQCounts as Array<Record<string, any>>) ceQMap.set(Number(r.exam_local_id), Number(r.cnt || 0));

    const emptyActiveExams = (exams as Array<Record<string, any>>).filter(
      (e) => Boolean(e.active) && !Boolean(e.deactivated) && (qMap.get(Number(e.local_id)) || 0) === 0
    );
    const orphanExams = (exams as Array<Record<string, any>>).filter((e) => !e.teacher_local_id);
    const pendingStudents = (stuRows as Array<Record<string, any>>).filter((s) => String(s.status || "") === "pending");
    const emptyCeExams = (ceExams as Array<Record<string, any>>).filter(
      (c) => Boolean(c.active) && (ceQMap.get(Number(c.local_id)) || 0) === 0
    );
    const resumeReqs = (liveRows as Array<Record<string, any>>).filter((l) => Boolean(l.resume_requested)).length;

    const classesList: string[] = Array.isArray((psetRows[0] as any)?.classes_json)
      ? ((psetRows[0] as any).classes_json as any[]).map((x) => String(x || "").trim()).filter(Boolean)
      : [];
    const formCovered = new Set(
      (tRows as Array<Record<string, any>>).map((t) => String(t.class_teacher_of || "").trim().toLowerCase()).filter(Boolean)
    );
    const classesWithoutFormTeacher = classesList.filter((c) => !formCovered.has(c.toLowerCase()));

    let score = 100;
    if (emptyActiveExams.length) score -= 25;
    if (emptyCeExams.length) score -= 15;
    if (pendingStudents.length) score -= Math.min(15, pendingStudents.length * 3);
    if (resumeReqs) score -= 15;
    if (classesWithoutFormTeacher.length) score -= Math.min(15, classesWithoutFormTeacher.length * 5);
    if (orphanExams.length) score -= 5;
    score = Math.max(15, score);

    const checks = [
      {
        ok: emptyActiveExams.length === 0,
        label: emptyActiveExams.length
          ? `${emptyActiveExams.length} active regular exam(s) have 0 questions`
          : "All active regular exams contain questions",
      },
      {
        ok: emptyCeExams.length === 0,
        label: emptyCeExams.length
          ? `${emptyCeExams.length} active Common Entrance exam(s) have 0 questions`
          : "Common Entrance exams ready",
      },
      {
        ok: pendingStudents.length === 0,
        label: pendingStudents.length
          ? `${pendingStudents.length} student registration(s) awaiting approval`
          : "Zero pending student registrations",
      },
      {
        ok: resumeReqs === 0,
        label: resumeReqs ? `${resumeReqs} live student resume request(s) waiting` : "Zero blocked live exam attempts",
      },
      {
        ok: classesWithoutFormTeacher.length === 0,
        label: classesWithoutFormTeacher.length
          ? `${classesWithoutFormTeacher.length} class(es) without a Form Teacher`
          : "All configured classes have a Form Teacher",
      },
    ];

    return {
      ok: true,
      health_score: score,
      ready: score >= 80,
      total_students: stuRows.length,
      approved_students: (stuRows as Array<Record<string, any>>).filter((s) => String(s.status || "approved") === "approved").length,
      pending_students_count: pendingStudents.length,
      total_teachers: tRows.length,
      total_regular_exams: exams.length,
      total_ce_exams: ceExams.length,
      live_attempts_count: liveRows.length,
      resume_requests_count: resumeReqs,
      empty_active_exams: emptyActiveExams.map((e) => String(e.name || "")),
      unassigned_teacher_exams_count: orphanExams.length,
      classes_without_form_teacher: classesWithoutFormTeacher,
      checks,
    };
  }

  if (toolName === "get_curriculum_coverage_matrix") {
    const clsFilter = String(args.class_name || "").trim().toLowerCase();
    const [psetRows, stuRows, tRows, exRows, qRows] = await Promise.all([
      sql`SELECT classes_json FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`,
      sql`SELECT student_class, COUNT(*)::int AS cnt FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND COALESCE(status, 'approved') = 'approved' GROUP BY student_class`,
      sql`SELECT local_id, full_name, username, primary_class, classes_json, class_teacher_of FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT local_id, name, exam_class, subject_tag, active, deactivated FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT exam_local_id, COUNT(*)::int AS cnt FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid GROUP BY exam_local_id`,
    ]);
    const qMap = new Map<number, number>();
    for (const r of qRows as Array<Record<string, any>>) qMap.set(Number(r.exam_local_id), Number(r.cnt || 0));
    const stuByCls = new Map<string, number>();
    for (const r of stuRows as Array<Record<string, any>>) {
      stuByCls.set(String(r.student_class || "").trim().toLowerCase(), Number(r.cnt || 0));
    }

    const classSet = new Set<string>();
    const rawCls = Array.isArray((psetRows[0] as any)?.classes_json) ? (psetRows[0] as any).classes_json : [];
    for (const c of rawCls) if (String(c || "").trim()) classSet.add(String(c).trim());
    for (const e of exRows as Array<Record<string, any>>) if (String(e.exam_class || "").trim()) classSet.add(String(e.exam_class).trim());

    const matrix = Array.from(classSet)
      .filter((c) => !clsFilter || c.toLowerCase() === clsFilter)
      .sort((a, b) => a.localeCompare(b))
      .map((cname) => {
        const cLow = cname.toLowerCase();
        const formT = (tRows as Array<Record<string, any>>).find(
          (t) => String(t.class_teacher_of || "").trim().toLowerCase() === cLow
        );
        const assignedTeachers = (tRows as Array<Record<string, any>>).filter((t) => {
          const arr = Array.isArray(t.classes_json) ? t.classes_json : [t.primary_class].filter(Boolean);
          return arr.some((x: unknown) => String(x || "").trim().toLowerCase() === cLow);
        });
        const clsExams = (exRows as Array<Record<string, any>>).filter(
          (e) => String(e.exam_class || "").trim().toLowerCase() === cLow
        );
        const subjects = Array.from(
          new Set(clsExams.map((e) => String(e.subject_tag || e.name || "").trim()).filter(Boolean))
        );
        const totalQuestions = clsExams.reduce((acc, e) => acc + (qMap.get(Number(e.local_id)) || 0), 0);
        return {
          class_name: cname,
          enrolled_students: stuByCls.get(cLow) || 0,
          form_teacher: formT ? String(formT.full_name || formT.username) : "Unassigned",
          assigned_teachers_count: assignedTeachers.length,
          exam_count: clsExams.length,
          total_questions: totalQuestions,
          subjects_covered: subjects.slice(0, 10),
        };
      });
    return { ok: true, classes: matrix, count: matrix.length };
  }

  if (toolName === "export_executive_report") {
    const rType = String(args.report_type || "principal_board").trim().toLowerCase();
    const [schoolRows, psetRows] = await Promise.all([
      sql`SELECT school_name FROM schools WHERE id = ${actor.schoolId}::uuid LIMIT 1`,
      sql`SELECT school_name, academic_session, current_term FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`,
    ]);
    const schoolName = String(
      (psetRows[0] as any)?.school_name || (schoolRows[0] as any)?.school_name || "CogniTara School"
    );
    const sessionStr = String((psetRows[0] as any)?.academic_session || "2026/2027");
    const termStr = String((psetRows[0] as any)?.current_term || "Current Term");

    if (rType === "ce_merit_list") {
      const ce = await resolvePortalCeExam(actor.schoolId, h, args.ce_exam_id, args.ce_exam_name);
      const cid = Number(ce.local_id);
      const cutoff = Number(ce.passing_score || 50);
      const rows = (await sql`
        SELECT ca.score, ca.total, ca.percentage, ca.status, cs.full_name, cs.username
        FROM portal_ce_attempts ca
        LEFT JOIN portal_ce_students cs ON cs.school_id = ca.school_id AND cs.local_id = ca.student_local_id
        WHERE ca.school_id = ${actor.schoolId}::uuid AND ca.exam_local_id = ${cid}
          AND (ca.completed_at IS NOT NULL OR ca.total > 0)
        ORDER BY ca.percentage DESC, ca.score DESC LIMIT 100
      `) as Array<Record<string, any>>;
      const qualified = rows.filter((r) => Number(r.percentage || 0) >= cutoff).length;
      const printableCard = {
        kind: "executive_report",
        report_type: "ce_merit_list",
        school_name: schoolName,
        title: `Common Entrance Merit List: ${ce.name}`,
        subtitle: `Target Class: ${ce.target_class || "JSS 1"} | Session: ${sessionStr} | Cutoff: ${cutoff}%`,
        kpis: [
          { label: "Candidates Graded", value: String(rows.length) },
          { label: "Met Cutoff", value: String(qualified) },
          { label: "Cutoff Mark", value: `${cutoff}%` },
        ],
        columns: ["Rank", "Candidate Name", "Username", "Score", "Percentage", "Decision"],
        rows: rows.map((r, idx) => [
          String(idx + 1),
          String(r.full_name || r.username || ""),
          `@${String(r.username || "")}`,
          `${Number(r.score || 0)}/${Number(r.total || 0)}`,
          `${Math.round(Number(r.percentage || 0) * 10) / 10}%`,
          String(r.status || "pending").toUpperCase(),
        ]),
        footer_note: `Generated by CogniTara Executive Admin Copilot for ${schoolName}.`,
      };
      return { ok: true, report_type: "ce_merit_list", ce_exam_name: String(ce.name), candidate_count: rows.length, printable_card: printableCard };
    }

    if (rType === "class_broadsheet") {
      const clsName = String(args.class_name || "").trim();
      if (!clsName) throw new h.BadRequestError("Specify class_name for a Class Master Broadsheet.");
      const [stuRows, exRows] = await Promise.all([
        sql`
          SELECT local_id, full_name, username FROM portal_students
          WHERE school_id = ${actor.schoolId}::uuid AND LOWER(student_class) = LOWER(${clsName})
            AND COALESCE(status, 'approved') = 'approved'
          ORDER BY full_name ASC LIMIT 80
        `,
        sql`
          SELECT local_id, name, subject_tag FROM portal_exams
          WHERE school_id = ${actor.schoolId}::uuid AND LOWER(exam_class) = LOWER(${clsName})
          ORDER BY local_id ASC LIMIT 8
        `,
      ]);
      const eids = (exRows as Array<Record<string, any>>).map((e) => Number(e.local_id));
      const attRows = eids.length
        ? ((await sql`
            SELECT student_local_id, exam_local_id, percentage FROM portal_attempts
            WHERE school_id = ${actor.schoolId}::uuid AND submitted = TRUE AND exam_local_id = ANY(${eids}::int[])
          `) as Array<Record<string, any>>)
        : [];
      const scoreMap = new Map<string, number>();
      for (const a of attRows) {
        scoreMap.set(`${a.student_local_id}:${a.exam_local_id}`, Math.round(Number(a.percentage || 0) * 10) / 10);
      }
      const subjCols = (exRows as Array<Record<string, any>>).map((e) =>
        String(e.subject_tag && e.subject_tag !== "General" ? e.subject_tag : e.name).slice(0, 18)
      );
      const ranked = (stuRows as Array<Record<string, any>>).map((s) => {
        const sid = Number(s.local_id);
        const vals = (exRows as Array<Record<string, any>>).map((e) => scoreMap.get(`${sid}:${Number(e.local_id)}`) ?? null);
        const taken = vals.filter((v): v is number => v !== null);
        const avg = taken.length ? Math.round((taken.reduce((x, y) => x + y, 0) / taken.length) * 10) / 10 : 0;
        return { name: String(s.full_name || s.username), vals, avg };
      });
      ranked.sort((a, b) => b.avg - a.avg || a.name.localeCompare(b.name));
      const printableCard = {
        kind: "executive_report",
        report_type: "class_broadsheet",
        school_name: schoolName,
        title: `Class Master Broadsheet: ${clsName}`,
        subtitle: `${termStr} | ${sessionStr}`,
        kpis: [
          { label: "Students", value: String(ranked.length) },
          { label: "Exams Included", value: String(exRows.length) },
          {
            label: "Class Mean",
            value: `${ranked.length ? Math.round((ranked.reduce((x, y) => x + y.avg, 0) / ranked.length) * 10) / 10 : 0}%`,
          },
        ],
        columns: ["Pos", "Student Name", ...subjCols, "Average"],
        rows: ranked.map((r, idx) => [
          String(idx + 1),
          r.name,
          ...r.vals.map((v) => (v === null ? "-" : `${v}%`)),
          `${r.avg}%`,
        ]),
        footer_note: `Official Class Master Broadsheet - ${schoolName}.`,
      };
      return { ok: true, report_type: "class_broadsheet", class_name: clsName, student_count: ranked.length, printable_card: printableCard };
    }

    // Default: principal_board
    const [stuCnt, tCnt, exRows, attRows, ceCnt] = await Promise.all([
      sql`SELECT COUNT(*)::int AS cnt FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND COALESCE(status, 'approved') = 'approved'`,
      sql`SELECT COUNT(*)::int AS cnt FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT local_id, name, exam_class FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT exam_local_id, percentage FROM portal_attempts WHERE school_id = ${actor.schoolId}::uuid AND submitted = TRUE`,
      sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_exams WHERE school_id = ${actor.schoolId}::uuid`,
    ]);
    const pctsAll = (attRows as Array<Record<string, any>>).map((a) => Number(a.percentage || 0));
    const schoolMean = pctsAll.length ? Math.round((pctsAll.reduce((x, y) => x + y, 0) / pctsAll.length) * 10) / 10 : 0;
    const byClass = new Map<string, { exams: number; pcts: number[] }>();
    const clsByExam = new Map<number, string>();
    for (const e of exRows as Array<Record<string, any>>) {
      const cn = String(e.exam_class || "Unassigned");
      clsByExam.set(Number(e.local_id), cn);
      const b = byClass.get(cn) || { exams: 0, pcts: [] };
      b.exams += 1;
      byClass.set(cn, b);
    }
    for (const a of attRows as Array<Record<string, any>>) {
      const cn = clsByExam.get(Number(a.exam_local_id)) || "Unassigned";
      const b = byClass.get(cn) || { exams: 0, pcts: [] };
      b.pcts.push(Number(a.percentage || 0));
      byClass.set(cn, b);
    }
    const tableRows = Array.from(byClass.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([cn, b]) => {
        const avg = b.pcts.length ? Math.round((b.pcts.reduce((x, y) => x + y, 0) / b.pcts.length) * 10) / 10 : 0;
        const pass = b.pcts.length ? Math.round((b.pcts.filter((p) => p >= 50).length / b.pcts.length) * 1000) / 10 : 0;
        return [cn, String(b.exams), String(b.pcts.length), `${avg}%`, `${pass}%`];
      });
    const printableCard = {
      kind: "executive_report",
      report_type: "principal_board",
      school_name: schoolName,
      title: "Principal Executive Board Report",
      subtitle: `${termStr} | ${sessionStr}`,
      kpis: [
        { label: "Enrolled Students", value: String(stuCnt[0]?.cnt || 0) },
        { label: "Teaching Staff", value: String(tCnt[0]?.cnt || 0) },
        { label: "Regular / CE Exams", value: `${exRows.length} / ${ceCnt[0]?.cnt || 0}` },
        { label: "School Mean", value: `${schoolMean}%` },
      ],
      columns: ["Class", "Exams", "Graded Scripts", "Mean Score", "Pass Rate (>=50%)"],
      rows: tableRows,
      footer_note: `Prepared for the Board of Governors - ${schoolName}.`,
    };
    return { ok: true, report_type: "principal_board", school_mean_pct: schoolMean, printable_card: printableCard };
  }

  if (toolName === "list_admins") {
    const [rows, schoolRows, settingsRows] = await Promise.all([
      sql`
        SELECT local_id, username, full_name, is_superadmin, updated_at
        FROM portal_admins
        WHERE school_id = ${actor.schoolId}::uuid
        ORDER BY is_superadmin DESC, local_id ASC
      `,
      sql`SELECT school_name, admin_username FROM schools WHERE id = ${actor.schoolId}::uuid LIMIT 1`,
      sql`SELECT school_name FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`,
    ]);
    const liveSchoolName =
      String(settingsRows[0]?.school_name || "").trim() ||
      String(schoolRows[0]?.school_name || "").trim() ||
      "School";
    const primaryAdminUsername = String(schoolRows[0]?.admin_username || "").trim().toLowerCase();
    return {
      admins: (rows as Array<Record<string, any>>).map((r) => {
        const uname = String(r.username || "");
        const isSuper =
          Boolean(r.is_superadmin) ||
          (Boolean(primaryAdminUsername) && uname.trim().toLowerCase() === primaryAdminUsername);
        return {
          id: Number(r.local_id),
          username: uname,
          full_name: isSuper ? liveSchoolName : String(r.full_name || "").trim() || uname,
          is_super_admin: isSuper,
          is_current_actor:
            Number(r.local_id) === Number(actor.localId) ||
            uname.toLowerCase() === String(actor.username || "").toLowerCase(),
        };
      }),
      count: rows.length,
    };
  }

  if (toolName === "list_exam_attempts") {
    const limit = Math.max(1, Math.min(50, Number(args.limit || 25)));
    const studentQ = String(args.student_name || "").trim().toLowerCase();
    let examFilterId: number | null = null;
    if (args.exam_id || args.exam_name) {
      const ex = await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name);
      examFilterId = Number(ex.local_id);
    }
    const rows = examFilterId
      ? ((await sql`
          SELECT a.id, a.student_local_id, a.exam_local_id, a.score, a.total, a.percentage, a.submitted,
                 a.status, a.warnings_count, a.completed_at, s.full_name, s.username, s.student_class, e.name AS exam_name
          FROM portal_attempts a
          LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
          LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
          WHERE a.school_id = ${actor.schoolId}::uuid AND a.exam_local_id = ${examFilterId}
          ORDER BY COALESCE(a.completed_at, a.started_at) DESC LIMIT 120
        `) as Array<Record<string, any>>)
      : ((await sql`
          SELECT a.id, a.student_local_id, a.exam_local_id, a.score, a.total, a.percentage, a.submitted,
                 a.status, a.warnings_count, a.completed_at, s.full_name, s.username, s.student_class, e.name AS exam_name
          FROM portal_attempts a
          LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
          LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
          WHERE a.school_id = ${actor.schoolId}::uuid
          ORDER BY COALESCE(a.completed_at, a.started_at) DESC LIMIT 120
        `) as Array<Record<string, any>>);
    const filtered = rows
      .filter((r) => !studentQ || `${r.full_name || ""} ${r.username || ""}`.toLowerCase().includes(studentQ))
      .slice(0, limit);
    return {
      attempts: filtered.map((r) => ({
        attempt_id: String(r.id),
        student_id: Number(r.student_local_id),
        student_name: String(r.full_name || r.username || ""),
        class: String(r.student_class || ""),
        exam_id: Number(r.exam_local_id),
        exam_name: String(r.exam_name || ""),
        score: Number(r.score || 0),
        total: Number(r.total || 0),
        percentage: Math.round(Number(r.percentage || 0) * 10) / 10,
        status: Boolean(r.submitted) ? "completed" : String(r.status || "in_progress"),
        warnings: Number(r.warnings_count || 0),
      })),
      count: filtered.length,
    };
  }

  if (toolName === "get_db_and_cloud_health") {
    const [sRows, stuCnt, tCnt, exCnt, qCnt, ceCnt, ceQCnt] = await Promise.all([
      sql`SELECT school_code, online_portal_enabled, online_teachers_enabled, online_students_enabled, online_synced_at FROM schools WHERE id = ${actor.schoolId}::uuid LIMIT 1`,
      sql`SELECT COUNT(*)::int AS cnt FROM portal_students WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT COUNT(*)::int AS cnt FROM portal_teachers WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT COUNT(*)::int AS cnt FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT COUNT(*)::int AS cnt FROM portal_questions WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_exams WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid`,
    ]);
    const sc = (sRows[0] || {}) as Record<string, any>;
    return {
      ok: true,
      engine: "online_cloud_postgres",
      school_code: String(sc.school_code || ""),
      online_portal_enabled: Boolean(sc.online_portal_enabled),
      online_teachers_enabled: Boolean(sc.online_teachers_enabled),
      online_students_enabled: Boolean(sc.online_students_enabled),
      last_desktop_sync_at: sc.online_synced_at ? String(sc.online_synced_at) : null,
      counts: {
        students: Number(stuCnt[0]?.cnt || 0),
        teachers: Number(tCnt[0]?.cnt || 0),
        regular_exams: Number(exCnt[0]?.cnt || 0),
        regular_questions: Number(qCnt[0]?.cnt || 0),
        ce_exams: Number(ceCnt[0]?.cnt || 0),
        ce_questions: Number(ceQCnt[0]?.cnt || 0),
      },
    };
  }

  if (toolName === "list_ce_teacher_access") {
    const teacherIdFilter = args.teacher_id ? h.requirePositiveInt(args.teacher_id, "teacher_id") : null;
    const teacherNameFilter = String(args.teacher_name || "").trim().toLowerCase();
    const ceExamFilter = args.ce_exam_id ? h.requirePositiveInt(args.ce_exam_id, "ce_exam_id") : null;
    const rows = (await sql`
      SELECT p.id, p.sync_uid, p.teacher_local_id, p.permission_level, p.ce_exam_local_id, p.granted_by, p.updated_at,
             t.full_name AS teacher_name, t.username AS teacher_username,
             ce.name AS ce_exam_name
      FROM portal_ce_teacher_permissions p
      LEFT JOIN portal_teachers t ON t.school_id = p.school_id AND t.local_id = p.teacher_local_id
      LEFT JOIN portal_ce_exams ce ON ce.school_id = p.school_id AND ce.local_id = p.ce_exam_local_id
      WHERE p.school_id = ${actor.schoolId}::uuid AND p.deleted_at IS NULL
      ORDER BY p.updated_at DESC, p.id DESC
    `) as Array<Record<string, any>>;
    const grants = rows
      .filter((r) => {
        if (teacherIdFilter && Number(r.teacher_local_id) !== teacherIdFilter) return false;
        if (ceExamFilter && Number(r.ce_exam_local_id || 0) !== ceExamFilter) return false;
        if (teacherNameFilter && !`${r.teacher_name || ""} ${r.teacher_username || ""}`.toLowerCase().includes(teacherNameFilter)) {
          return false;
        }
        return true;
      })
      .map((r) => ({
        id: Number(r.id),
        sync_uid: String(r.sync_uid || ""),
        teacher_id: Number(r.teacher_local_id),
        teacher_name: String(r.teacher_name || r.teacher_username || `Teacher #${r.teacher_local_id}`),
        teacher_username: String(r.teacher_username || ""),
        ce_exam_id: r.ce_exam_local_id != null ? Number(r.ce_exam_local_id) : null,
        ce_exam_name: r.ce_exam_local_id != null ? String(r.ce_exam_name || `CE Exam #${r.ce_exam_local_id}`) : "All Common Entrance Exams",
        permission_level: String(r.permission_level || "questions_only"),
        granted_by: String(r.granted_by || "Admin"),
      }));
    return { ok: true, grants, count: grants.length };
  }

  if (toolName === "list_exam_collaborators") {
    let examIdFilter = args.exam_id ? h.requirePositiveInt(args.exam_id, "exam_id") : null;
    if (!examIdFilter && args.exam_name) {
      const ex = await h.resolvePortalExamForActor(actor, undefined, args.exam_name);
      examIdFilter = Number(ex.local_id);
    }
    const teacherIdFilter = args.teacher_id ? h.requirePositiveInt(args.teacher_id, "teacher_id") : null;
    let allowedExamSet: Set<number> | null = null;
    if (actor.role === "teacher") {
      const acc = await getAccessiblePortalExamIds(sql, actor.schoolId, actor.localId, "editor");
      allowedExamSet = new Set(acc);
      if (examIdFilter && !allowedExamSet.has(examIdFilter)) {
        throw new h.ForbiddenError("You do not have access to this exam.");
      }
    }
    const rows = (await sql`
      SELECT c.id, c.exam_local_id, c.teacher_local_id, c.access_role, c.granted_by,
             e.name AS exam_name, e.exam_class, e.teacher_local_id AS owner_teacher_id,
             t.full_name AS teacher_name, t.username AS teacher_username
      FROM portal_exam_collaborators c
      JOIN portal_exams e ON e.school_id = c.school_id AND e.local_id = c.exam_local_id
      LEFT JOIN portal_teachers t ON t.school_id = c.school_id AND t.local_id = c.teacher_local_id
      WHERE c.school_id = ${actor.schoolId}::uuid AND c.deleted_at IS NULL
      ORDER BY c.exam_local_id ASC, c.id ASC
    `) as Array<Record<string, any>>;
    const collaborators = rows
      .filter((r) => {
        if (examIdFilter && Number(r.exam_local_id) !== examIdFilter) return false;
        if (teacherIdFilter && Number(r.teacher_local_id) !== teacherIdFilter) return false;
        if (allowedExamSet && !allowedExamSet.has(Number(r.exam_local_id))) return false;
        return true;
      })
      .map((r) => ({
        id: Number(r.id),
        exam_id: Number(r.exam_local_id),
        exam_name: String(r.exam_name || ""),
        class_name: String(r.exam_class || ""),
        owner_teacher_id: r.owner_teacher_id != null ? Number(r.owner_teacher_id) : null,
        teacher_id: Number(r.teacher_local_id),
        teacher_name: String(r.teacher_name || r.teacher_username || `Teacher #${r.teacher_local_id}`),
        access_role: String(r.access_role || "co_teacher"),
        granted_by: String(r.granted_by || "Admin"),
      }));
    return { ok: true, collaborators, count: collaborators.length };
  }

  if (toolName === "list_school_subjects") {
    const incInact = h.parseBool(args.include_inactive, false);
    const subjs = await listPortalSubjects(actor.schoolId, incInact, true);
    const out: Record<string, unknown> = {
      ok: true,
      total: subjs.length,
      subjects: subjs.map((s) => ({
        id: s.local_id,
        name: s.name,
        code: s.code,
        department: s.department,
        active: s.active,
        exam_count: s.exam_count ?? 0,
      })),
    };
    if (h.parseBool(args.with_department_analytics, actor.role === "admin")) {
      const deptMap = new Map<string, { department: string; subject_count: number; exam_count: number }>();
      for (const s of subjs.filter((x) => x.active)) {
        const d = s.department || "General";
        const cur = deptMap.get(d) || { department: d, subject_count: 0, exam_count: 0 };
        cur.subject_count += 1;
        cur.exam_count += Number(s.exam_count || 0);
        deptMap.set(d, cur);
      }
      out.departments = Array.from(deptMap.values());
      out.unassessed_subjects = subjs.filter((s) => s.active && Number(s.exam_count || 0) === 0).map((s) => s.name);
    }
    return out;
  }

  if (toolName === "get_usage_insights_report") {
    const wRaw = Number(args.window_days || 30);
    const wDays = wRaw === 7 || wRaw === 30 || wRaw === 90 ? wRaw : wRaw <= 45 ? 30 : 90;
    const rawSurface = String(args.surface || "all").trim().toLowerCase();
    const surfaceF: "offline" | "online" | "all" =
      rawSurface === "offline" || rawSurface === "online" ? rawSurface : "all";
    const rep = (await buildPortalUsageInsightsReport(actor.schoolId, wDays, surfaceF)) as Record<string, any>;
    const recs = Array.isArray(rep.recommendations)
      ? rep.recommendations.map((r: unknown) => String(r).replace(/\u2014/g, " - ").replace(/\u2013/g, "-"))
      : [];
    return {
      ...rep,
      ok: true,
      recommendations: recs,
      used_features_count: Number(rep.active_features_count || 0),
      total_features_count: Number(rep.total_features || 0),
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Confirmed Online Admin, Governance & Delegated Common Entrance Write Actions
// ---------------------------------------------------------------------------

export async function executePortalAdminV219WriteAction(
  actor: PortalActor,
  actionType: string,
  params: Record<string, unknown>,
  undo: boolean,
  undoPayload: Record<string, unknown>,
  h: PortalV2Helpers
): Promise<Record<string, unknown> | null> {
  if (!PORTAL_ADMIN_V219_WRITE_ACTIONS.has(actionType)) return null;
  if (actor.role !== "admin") {
    const checkParams = undo ? { ...(params || {}), ...(undoPayload || {}) } : params || {};
    await enforcePortalTeacherCeGate(actor, actionType, true, checkParams, h);
  }
  await ensurePortalCeSchema();
  await ensurePortalV221Schema();
  const sql = getSql();
  const secret = h.getUndoSecret();
  const sign = (payload: Record<string, unknown>) => signV2UndoPayload(secret, actor, actionType, payload);
  const verify = () => verifyV2UndoPayload(secret, actor, actionType, undoPayload, h.ForbiddenError);

  if (actionType === "create_ce_exam") {
    if (undo) {
      verify();
      const cid = h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id");
      const [att, qCnt] = await Promise.all([
        sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`,
        sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`,
      ]);
      if (Number(att[0]?.cnt || 0) > 0 || Number(qCnt[0]?.cnt || 0) > 0) {
        return { ok: false, message: "Cannot undo Common Entrance creation because questions or attempts already exist." };
      }
      await sql`DELETE FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`;
      await sql`DELETE FROM portal_ce_exams WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${cid}`;
      await h.audit(`Undid Common Entrance creation (#${cid})`);
      return { ok: true, message: "Removed newly created Common Entrance exam.", refresh_hint: "common_entrance" };
    }
    const name = String(params.name || "").trim().slice(0, 140);
    if (!name) throw new h.BadRequestError("Common Entrance exam name is required.");
    const targetCls = String(params.target_class || "JSS 1").trim().slice(0, 60) || "JSS 1";
    const dur = Math.max(10, Math.min(360, Math.floor(Number(params.duration || 60))));
    const passMark = Math.max(1, Math.min(100, Math.floor(Number(params.pass_mark ?? params.passing_score ?? 50))));
    const totalShow = Math.max(0, Math.min(500, Math.floor(Number(params.total_questions_to_show ?? 100))));
    const calc = ["none", "basic", "scientific", "simple", "advanced"].includes(String(params.calculator_type || "none").toLowerCase())
      ? String(params.calculator_type).toLowerCase()
      : "none";
    const desc = String(params.description || "").trim().slice(0, 400);
    const active = params.active !== undefined ? h.parseBool(params.active, false) : false;

    const [maxEx, maxSec] = await Promise.all([
      sql`SELECT GREATEST(200000, COALESCE(MAX(local_id), 200000))::int AS m FROM portal_ce_exams WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT GREATEST(400000, COALESCE(MAX(local_id), 400000))::int AS m FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid`,
    ]);
    const cid = Number(maxEx[0]?.m || 200000) + 1;
    const sid = Number(maxSec[0]?.m || 400000) + 1;
    await sql`
      INSERT INTO portal_ce_exams (
        school_id, local_id, name, description, target_class, duration, passing_score,
        total_questions_to_show, active, calculator_type, max_warnings, results_released,
        anti_cheating_profile, created_online, updated_at
      ) VALUES (
        ${actor.schoolId}::uuid, ${cid}, ${name}, ${desc}, ${targetCls}, ${dur}, ${passMark},
        ${totalShow}, ${active}, ${calc}, 5, FALSE, 'strict', TRUE, NOW()
      )
    `;
    await sql`
      INSERT INTO portal_ce_sections (
        school_id, local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active, created_online, updated_at
      ) VALUES (
        ${actor.schoolId}::uuid, ${sid}, ${cid}, 'Section A', 1, 0, TRUE, TRUE, TRUE, NOW()
      )
    `;
    await h.audit(`Created Common Entrance '${name}' (#${cid})`);
    return {
      ok: true,
      ce_exam_id: cid,
      exam_id: cid,
      created_ce_exam_id: cid,
      created_ce_exam_name: name,
      created_exam_id: cid,
      created_exam_name: name,
      created_section_id: sid,
      created_section_name: "Section A",
      href: `/admin/common-entrance?exam_id=${cid}`,
      message: `Created Common Entrance '${name}' (Target: ${targetCls}, ${dur} min, cutoff ${passMark}%).`,
      undo_payload: sign({ ce_exam_id: cid }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "update_ce_exam") {
    if (undo) {
      verify();
      const cid = h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id");
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, cid);
      }
      const prev = (undoPayload.prev || {}) as Record<string, any>;
      await sql`
        UPDATE portal_ce_exams
        SET name = ${String(prev.name || "")},
            target_class = ${String(prev.target_class || "JSS 1")},
            duration = ${Number(prev.duration || 60)},
            passing_score = ${Number(prev.passing_score || 50)},
            total_questions_to_show = ${Number(prev.total_questions_to_show || 100)},
            calculator_type = ${String(prev.calculator_type || "none")},
            results_released = ${Boolean(prev.results_released)},
            created_online = TRUE,
            updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${cid}
      `;
      await h.audit(`Undid Common Entrance settings update (#${cid})`);
      return { ok: true, message: "Restored previous Common Entrance settings.", refresh_hint: "common_entrance" };
    }
    const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const nextName = params.name !== undefined ? String(params.name).trim().slice(0, 140) || String(ce.name) : String(ce.name);
    const nextCls = params.target_class !== undefined ? String(params.target_class).trim().slice(0, 60) || String(ce.target_class) : String(ce.target_class || "JSS 1");
    const nextDur = params.duration !== undefined ? Math.max(10, Math.min(360, Number(params.duration))) : Number(ce.duration || 60);
    const nextPass =
      params.pass_mark !== undefined || params.passing_score !== undefined
        ? Math.max(1, Math.min(100, Number(params.pass_mark ?? params.passing_score)))
        : Number(ce.passing_score || 50);
    const nextTotal =
      params.total_questions_to_show !== undefined
        ? Math.max(0, Math.min(500, Number(params.total_questions_to_show)))
        : Number(ce.total_questions_to_show || 100);
    const nextCalc = params.calculator_type !== undefined ? String(params.calculator_type).toLowerCase() : String(ce.calculator_type || "none");
    const nextRel = params.results_released !== undefined ? h.parseBool(params.results_released, Boolean(ce.results_released)) : Boolean(ce.results_released);

    await sql`
      UPDATE portal_ce_exams
      SET name = ${nextName}, target_class = ${nextCls}, duration = ${nextDur}, passing_score = ${nextPass},
          total_questions_to_show = ${nextTotal}, calculator_type = ${nextCalc}, results_released = ${nextRel},
          created_online = TRUE, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${cid}
    `;
    await h.audit(`Updated Common Entrance '${nextName}' (#${cid})`);
    return {
      ok: true,
      ce_exam_id: cid,
      ce_exam_name: nextName,
      message: `Updated Common Entrance '${nextName}'.`,
      undo_payload: sign({
        ce_exam_id: cid,
        prev: {
          name: ce.name,
          target_class: ce.target_class,
          duration: ce.duration,
          passing_score: ce.passing_score,
          total_questions_to_show: ce.total_questions_to_show,
          calculator_type: ce.calculator_type,
          results_released: ce.results_released,
        },
      }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "toggle_ce_exam_active") {
    if (undo) {
      verify();
      const cid = h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id");
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, cid);
      }
      const prev = h.parseBool(undoPayload.prev_active, false);
      await sql`
        UPDATE portal_ce_exams SET active = ${prev}, created_online = TRUE, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${cid}
      `;
      await h.audit(`Restored Common Entrance #${cid} active=${prev}`);
      return { ok: true, message: "Restored Common Entrance active state.", refresh_hint: "common_entrance" };
    }
    const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const prev = Boolean(ce.active);
    const nxt = params.active !== undefined ? h.parseBool(params.active, !prev) : !prev;
    await sql`
      UPDATE portal_ce_exams SET active = ${nxt}, created_online = TRUE, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${cid}
    `;
    await h.audit(`${nxt ? "Activated" : "Deactivated"} Common Entrance '${ce.name}'`);
    return {
      ok: true,
      ce_exam_id: cid,
      ce_exam_name: String(ce.name),
      message: `${nxt ? "Activated" : "Stopped"} Common Entrance '${ce.name}'.`,
      undo_payload: sign({ ce_exam_id: cid, prev_active: prev }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "delete_ce_exam") {
    const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const att = await sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_attempts WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`;
    if (Number(att[0]?.cnt || 0) > 0) {
      throw new h.BadRequestError("Cannot delete a Common Entrance exam that already has candidate attempts.");
    }
    await sql`DELETE FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`;
    await sql`DELETE FROM portal_ce_question_groups WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`;
    await sql`DELETE FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}`;
    await sql`DELETE FROM portal_ce_exams WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${cid}`;
    await h.audit(`Deleted Common Entrance '${ce.name}' (#${cid})`);
    return { ok: true, message: `Deleted Common Entrance '${ce.name}'.`, refresh_hint: "common_entrance" };
  }

  if (actionType === "add_ce_section") {
    if (undo) {
      verify();
      const sid = h.requirePositiveInt(undoPayload.section_id, "section_id");
      const undoCid = undoPayload.ce_exam_id ? h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id") : null;
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, undoCid);
      }
      const qCnt = await sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND section_local_id = ${sid}`;
      if (Number(qCnt[0]?.cnt || 0) > 0) {
        return { ok: false, message: "Cannot undo section creation because questions were already added to it." };
      }
      await sql`DELETE FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}`;
      return { ok: true, message: "Removed newly added Common Entrance section.", refresh_hint: "common_entrance" };
    }
    const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const sname = String(params.section_name || "").trim().slice(0, 100);
    if (!sname) throw new h.BadRequestError("section_name is required.");
    const maxRows = await sql`
      SELECT GREATEST(400000, COALESCE(MAX(local_id), 400000))::int AS max_id,
             COALESCE((SELECT MAX(section_order) FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}), 0)::int AS max_ord
      FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid
    `;
    const sid = Number(maxRows[0]?.max_id || 400000) + 1;
    const ord = Number(maxRows[0]?.max_ord || 0) + 1;
    const qShow = Math.max(0, Number(params.questions_to_show || 0));
    const rand = params.randomize !== undefined ? h.parseBool(params.randomize, true) : true;
    await sql`
      INSERT INTO portal_ce_sections (
        school_id, local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active, created_online, updated_at
      ) VALUES (
        ${actor.schoolId}::uuid, ${sid}, ${cid}, ${sname}, ${ord}, ${qShow}, ${rand}, TRUE, TRUE, NOW()
      )
    `;
    await h.audit(`Added section '${sname}' to Common Entrance '${ce.name}'`);
    return {
      ok: true,
      ce_exam_id: cid,
      ce_exam_name: String(ce.name),
      created_section_id: sid,
      created_section_name: sname,
      section_id: sid,
      section_name: sname,
      message: `Added section '${sname}' to Common Entrance '${ce.name}'.`,
      undo_payload: sign({ ce_exam_id: cid, section_id: sid }),
      refresh_hint: "common_entrance",
    };
  }

  const inferCeExamIdFromSection = async (): Promise<unknown> => {
    const explicit = params.ce_exam_id ?? params.exam_id;
    if (explicit !== undefined && explicit !== null && String(explicit).trim() !== "") return explicit;
    if (params.ce_exam_name || params.exam_name) return undefined;
    if (params.section_id !== undefined && params.section_id !== null && String(params.section_id).trim() !== "") {
      const sRows = (await sql`SELECT exam_local_id FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(params.section_id)} LIMIT 1`) as Array<Record<string, any>>;
      if (sRows[0]?.exam_local_id != null) return Number(sRows[0].exam_local_id);
    }
    return undefined;
  };

  if (actionType === "rename_ce_section") {
    if (undo) {
      verify();
      const sid = h.requirePositiveInt(undoPayload.section_id, "section_id");
      const undoCid = undoPayload.ce_exam_id ? h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id") : null;
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, undoCid);
      }
      const prevName = String(undoPayload.prev_name || "Section A");
      await sql`
        UPDATE portal_ce_sections SET section_name = ${prevName}, created_online = TRUE, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}
      `;
      return { ok: true, message: `Restored section name '${prevName}'.`, refresh_hint: "common_entrance" };
    }
    const ce = await resolvePortalCeExam(actor.schoolId, h, await inferCeExamIdFromSection(), params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const sec = await resolvePortalCeSection(actor.schoolId, h, cid, params.section_id, params.section_name, true);
    const sid = Number(sec.local_id);
    const nn = String(params.new_name || "").trim().slice(0, 100);
    if (!nn) throw new h.BadRequestError("new_name is required.");
    await sql`
      UPDATE portal_ce_sections SET section_name = ${nn}, created_online = TRUE, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}
    `;
    await h.audit(`Renamed Common Entrance section '${sec.section_name}' -> '${nn}'`);
    return {
      ok: true,
      ce_exam_id: cid,
      ce_exam_name: String(ce.name),
      updated_section_id: sid,
      updated_section_name: nn,
      message: `Renamed '${sec.section_name}' to '${nn}' in '${ce.name}'.`,
      undo_payload: sign({ ce_exam_id: cid, section_id: sid, prev_name: String(sec.section_name) }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "update_ce_section" || actionType === "toggle_ce_section_active") {
    if (undo) {
      verify();
      const sid = h.requirePositiveInt(undoPayload.section_id, "section_id");
      const undoCid = undoPayload.ce_exam_id ? h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id") : null;
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, undoCid);
      }
      const prev = (undoPayload.prev || {}) as Record<string, any>;
      await sql`
        UPDATE portal_ce_sections
        SET questions_to_show = ${Number(prev.questions_to_show || 0)},
            randomize = ${Boolean(prev.randomize)},
            active = ${Boolean(prev.active)},
            created_online = TRUE,
            updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}
      `;
      return { ok: true, message: "Restored Common Entrance section settings.", refresh_hint: "common_entrance" };
    }
    const ce = await resolvePortalCeExam(actor.schoolId, h, await inferCeExamIdFromSection(), params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const sec = await resolvePortalCeSection(actor.schoolId, h, cid, params.section_id, params.section_name, true);
    const sid = Number(sec.local_id);
    const nextQShow = params.questions_to_show !== undefined ? Math.max(0, Number(params.questions_to_show)) : Number(sec.questions_to_show || 0);
    const nextRand = params.randomize !== undefined ? h.parseBool(params.randomize, Boolean(sec.randomize)) : Boolean(sec.randomize);
    const nextAct =
      actionType === "toggle_ce_section_active"
        ? params.active !== undefined
          ? h.parseBool(params.active, !sec.active)
          : !Boolean(sec.active)
        : params.active !== undefined
          ? h.parseBool(params.active, Boolean(sec.active))
          : Boolean(sec.active);
    await sql`
      UPDATE portal_ce_sections
      SET questions_to_show = ${nextQShow}, randomize = ${nextRand}, active = ${nextAct}, created_online = TRUE, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}
    `;
    return {
      ok: true,
      ce_exam_id: cid,
      section_id: sid,
      message: `Updated section '${sec.section_name}' in '${ce.name}'.`,
      undo_payload: sign({
        ce_exam_id: cid,
        section_id: sid,
        prev: { questions_to_show: sec.questions_to_show, randomize: sec.randomize, active: sec.active },
      }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "delete_ce_section") {
    if (undo) {
      verify();
      const undoCid = undoPayload.ce_exam_id ? h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id") : null;
      if (actor.role === "teacher" && undoCid != null) {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, undoCid);
      }
      const snapId = String(undoPayload.snapshot_id || "").trim();
      const snap = snapId ? ((await consumePortalUndoSnapshot(actor, snapId, actionType)) as Record<string, any> | null) : null;
      if (!snap || !snap.section) throw new h.BadRequestError("Undo snapshot expired.");
      const s = snap.section;
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, Number(s.exam_local_id));
      }
      await sql`
        INSERT INTO portal_ce_sections (school_id, local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active, created_online, updated_at)
        VALUES (${actor.schoolId}::uuid, ${Number(s.local_id)}, ${Number(s.exam_local_id)}, ${String(s.section_name)}, ${Number(s.section_order || 1)}, ${Number(s.questions_to_show || 0)}, ${Boolean(s.randomize)}, ${Boolean(s.active)}, TRUE, NOW())
        ON CONFLICT (school_id, local_id) DO NOTHING
      `;
      for (const q of Array.isArray(snap.questions) ? snap.questions : []) {
        await sql`
          INSERT INTO portal_ce_questions (
            school_id, local_id, exam_local_id, section_local_id, group_local_id, question,
            option1, option2, option3, option4, answer, difficulty, explanation, image_data, mandatory, points, display_order, created_online, updated_at
          ) VALUES (
            ${actor.schoolId}::uuid, ${Number(q.local_id)}, ${Number(q.exam_local_id)}, ${q.section_local_id}, ${q.group_local_id},
            ${String(q.question)}, ${String(q.option1 || "")}, ${String(q.option2 || "")}, ${String(q.option3 || "")}, ${String(q.option4 || "")},
            ${String(q.answer)}, ${normalizeDifficulty(q.difficulty)}, ${String(q.explanation || "")}, ${String(q.image_data || "")}, ${Boolean(q.mandatory)}, ${Number(q.points || 1)}, ${Number(q.display_order || 0)}, TRUE, NOW()
          )
          ON CONFLICT (school_id, local_id) DO NOTHING
        `;
      }
      return { ok: true, message: `Restored Common Entrance section '${s.section_name}'.`, refresh_hint: "common_entrance" };
    }
    const ce = await resolvePortalCeExam(actor.schoolId, h, await inferCeExamIdFromSection(), params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const sec = await resolvePortalCeSection(actor.schoolId, h, cid, params.section_id, params.section_name, false);
    const sid = Number(sec.local_id);
    const qRows = await sql`SELECT * FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND section_local_id = ${sid}`;
    const snapId = await savePortalUndoSnapshot(actor, actionType, { section: sec, questions: qRows });
    await sql`DELETE FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND section_local_id = ${sid}`;
    await sql`DELETE FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sid}`;
    await h.audit(`Deleted Common Entrance section '${sec.section_name}' from '${ce.name}'`);
    return {
      ok: true,
      message: `Deleted section '${sec.section_name}' from '${ce.name}'.`,
      undo_payload: sign({ ce_exam_id: cid, snapshot_id: snapId }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "insert_ce_questions") {
    if (undo) {
      verify();
      const cid = h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id");
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, cid);
      }
      const insIds = Array.isArray(undoPayload.inserted_ids) ? undoPayload.inserted_ids.map(Number).filter((n) => n > 0) : [];
      const createdCid = undoPayload.created_ce_exam_id ? Number(undoPayload.created_ce_exam_id) : null;
      const createdSecs = Array.isArray(undoPayload.created_section_ids) ? undoPayload.created_section_ids.map(Number).filter((n) => n > 0) : [];
      const createdGrp = undoPayload.created_group_id ? Number(undoPayload.created_group_id) : null;
      if (insIds.length) {
        await sql`DELETE FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ANY(${insIds}::int[])`;
      }
      if (createdGrp) {
        await sql`DELETE FROM portal_ce_question_groups WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ${createdGrp}`;
      }
      if (createdCid) {
        await sql`DELETE FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${createdCid}`;
        await sql`DELETE FROM portal_ce_exams WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${createdCid}`;
      } else if (createdSecs.length) {
        await sql`DELETE FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ANY(${createdSecs}::int[])`;
      }
      await h.audit(`Undid insertion of ${insIds.length} Common Entrance question(s)`);
      return { ok: true, message: `Removed ${insIds.length} inserted Common Entrance question(s).`, refresh_hint: "common_entrance" };
    }

    const rawQs = Array.isArray(params.questions) ? (params.questions as Array<Record<string, any>>) : [];
    if (!rawQs.length) throw new h.BadRequestError("No questions provided to insert.");

    let cid = 0;
    let ceName = "";
    let defaultSecId = 0;
    let defaultSecName = "Section A";
    let createdCid: number | null = null;
    const createdSectionIds: number[] = [];

    const ceCreateSpec =
      params.create_ce_exam && typeof params.create_ce_exam === "object" && !Array.isArray(params.create_ce_exam)
        ? (params.create_ce_exam as Record<string, any>)
        : params.create_new_exam
          ? {
              name: String(params.new_exam_name || "Common Entrance Exam").trim(),
              target_class: String(params.new_exam_class || params.target_class || "JSS 1").trim(),
              duration: Number(params.new_exam_duration || 60),
              section_name: String(params.section_name || "Section A").trim(),
            }
          : null;

    if (ceCreateSpec) {
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, "create_ce_exam", true, params || {}, h);
      }
      const cSpec = ceCreateSpec;
      ceName = String(cSpec.name || "").trim().slice(0, 140);
      if (!ceName) throw new h.BadRequestError("New Common Entrance exam name is required.");
      const targetCls = String(cSpec.target_class || cSpec.class_name || "JSS 1").trim().slice(0, 60) || "JSS 1";
      const dur = Math.max(10, Math.min(360, Number(cSpec.duration || 60)));
      const passMark = Math.max(1, Math.min(100, Number(cSpec.pass_mark ?? cSpec.passing_score ?? 50)));
      defaultSecName = String(cSpec.section_name || "Section A").trim().slice(0, 100) || "Section A";
      const [maxEx, maxSec] = await Promise.all([
        sql`SELECT GREATEST(200000, COALESCE(MAX(local_id), 200000))::int AS m FROM portal_ce_exams WHERE school_id = ${actor.schoolId}::uuid`,
        sql`SELECT GREATEST(400000, COALESCE(MAX(local_id), 400000))::int AS m FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid`,
      ]);
      cid = Number(maxEx[0]?.m || 200000) + 1;
      defaultSecId = Number(maxSec[0]?.m || 400000) + 1;
      await sql`
        INSERT INTO portal_ce_exams (
          school_id, local_id, name, target_class, duration, passing_score, total_questions_to_show, active, created_online, updated_at
        ) VALUES (
          ${actor.schoolId}::uuid, ${cid}, ${ceName}, ${targetCls}, ${dur}, ${passMark}, 100, FALSE, TRUE, NOW()
        )
      `;
      await sql`
        INSERT INTO portal_ce_sections (
          school_id, local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active, created_online, updated_at
        ) VALUES (
          ${actor.schoolId}::uuid, ${defaultSecId}, ${cid}, ${defaultSecName}, 1, 0, TRUE, TRUE, TRUE, NOW()
        )
      `;
      createdCid = cid;
      createdSectionIds.push(defaultSecId);
    } else {
      const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
      cid = Number(ce.local_id);
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
      }
      ceName = String(ce.name || "");
      const sec = await resolvePortalCeSection(actor.schoolId, h, cid, params.section_id, params.section_name, true);
      defaultSecId = Number(sec.local_id);
      defaultSecName = String(sec.section_name || "Section A");
    }

    let createdGroupId: number | null = null;
    if (params.passage_group && typeof params.passage_group === "object") {
      const pg = params.passage_group as Record<string, any>;
      const gName = String(pg.group_name || "Comprehension Passage").trim().slice(0, 140);
      const gType = normalizeQuestionGroupType(pg.group_type);
      const gContent = String(pg.group_content || "").trim().slice(0, 8000);
      if (gContent) {
        const gMax = await sql`SELECT GREATEST(450000, COALESCE(MAX(local_id), 450000))::int AS m FROM portal_ce_question_groups WHERE school_id = ${actor.schoolId}::uuid`;
        createdGroupId = Number(gMax[0]?.m || 450000) + 1;
        await sql`
          INSERT INTO portal_ce_question_groups (
            school_id, local_id, exam_local_id, section_local_id, group_name, group_type, group_content, created_online, updated_at
          ) VALUES (
            ${actor.schoolId}::uuid, ${createdGroupId}, ${cid}, ${defaultSecId}, ${gName}, ${gType}, ${gContent}, TRUE, NOW()
          )
        `;
      }
    }

    const existingSecs = (await sql`
      SELECT local_id, section_name, section_order FROM portal_ce_sections
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}
      ORDER BY section_order ASC, local_id ASC
    `) as Array<Record<string, any>>;
    const secMap = new Map<string, number>();
    let maxOrd = 0;
    for (const s of existingSecs) {
      secMap.set(String(s.section_name || "").trim().toLowerCase(), Number(s.local_id));
      maxOrd = Math.max(maxOrd, Number(s.section_order || 0));
    }
    const secGlobal = await sql`SELECT GREATEST(400000, COALESCE(MAX(local_id), 400000))::int AS m FROM portal_ce_sections WHERE school_id = ${actor.schoolId}::uuid`;
    let nextSecId = Number(secGlobal[0]?.m || 400000);

    const normalized = rawQs
      .slice(0, 100)
      .map((raw) => {
        const q =
          raw && typeof raw === "object" && raw.question && typeof raw.question === "object" && !Array.isArray(raw.question)
            ? (raw.question as Record<string, any>)
            : (raw || {});
        const optsArr = Array.isArray(q.options) ? (q.options as unknown[]) : [];
        const qt = String(q.question ?? q.question_text ?? q.text ?? "").trim();
        const o1 = String(q.option1 ?? q.option_a ?? optsArr[0] ?? "").trim();
        const o2 = String(q.option2 ?? q.option_b ?? optsArr[1] ?? "").trim();
        const o3 = String(q.option3 ?? q.option_c ?? optsArr[2] ?? "").trim();
        const o4 = String(q.option4 ?? q.option_d ?? optsArr[3] ?? "").trim();
        const ans = resolveCanonicalAnswer(q.answer ?? q.correct_option ?? "A", o1, o2, o3, o4);
        return {
          section: String(q.section || q.section_name || raw?.section || raw?.section_name || "").trim(),
          question: qt,
          option1: o1,
          option2: o2,
          option3: o3,
          option4: o4,
          answer: ans,
          difficulty: normalizeDifficulty(q.difficulty),
          explanation: String(q.explanation || "").trim(),
          image_data: sanitizePortalImageData(q.image_data),
          mandatory: Boolean(q.mandatory),
        };
      })
      .filter((q) => q.question && q.option1 && q.option2);
    if (!normalized.length) throw new h.BadRequestError("Each question requires stem text and at least Options A and B.");

    const explicitTargetSec = params.section_id !== undefined && params.section_id !== null && String(params.section_id).trim() !== "";
    for (const item of normalized) {
      if (!item.section || explicitTargetSec) continue;
      const k = item.section.toLowerCase();
      if (!secMap.has(k)) {
        if (actor.role === "teacher") {
          await enforcePortalTeacherCeGate(actor, "add_ce_section", true, params || {}, h, cid);
        }
        nextSecId += 1;
        maxOrd += 1;
        await sql`
          INSERT INTO portal_ce_sections (
            school_id, local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active, created_online, updated_at
          ) VALUES (
            ${actor.schoolId}::uuid, ${nextSecId}, ${cid}, ${item.section.slice(0, 100)}, ${maxOrd}, 0, TRUE, TRUE, TRUE, NOW()
          )
        `;
        secMap.set(k, nextSecId);
        createdSectionIds.push(nextSecId);
      }
    }

    const qMax = await sql`
      SELECT GREATEST(600000, COALESCE(MAX(local_id), 600000))::int AS max_id,
             COALESCE((SELECT MAX(display_order) FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid}), 0)::int AS max_ord
      FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid
    `;
    let nextQid = Number(qMax[0]?.max_id || 600000);
    let nextQOrd = Number(qMax[0]?.max_ord || 0);
    const insertedIds: number[] = [];

    for (const item of normalized) {
      nextQid += 1;
      nextQOrd += 1;
      const tSec = !explicitTargetSec && item.section ? secMap.get(item.section.toLowerCase()) ?? defaultSecId : defaultSecId;
      await sql`
        INSERT INTO portal_ce_questions (
          school_id, local_id, exam_local_id, section_local_id, group_local_id, question,
          option1, option2, option3, option4, answer, difficulty, explanation, image_data, mandatory, points, display_order, created_online, updated_at
        ) VALUES (
          ${actor.schoolId}::uuid, ${nextQid}, ${cid}, ${tSec}, ${createdGroupId}, ${item.question},
          ${item.option1}, ${item.option2}, ${item.option3}, ${item.option4}, ${item.answer}, ${item.difficulty},
          ${item.explanation}, ${item.image_data}, ${item.mandatory}, 1, ${nextQOrd}, TRUE, NOW()
        )
      `;
      insertedIds.push(nextQid);
    }

    await h.audit(`Inserted ${insertedIds.length} question(s) into Common Entrance '${ceName}' (#${cid})`);
    return {
      ok: true,
      ce_exam_id: cid,
      exam_id: cid,
      ce_exam_name: ceName,
      exam_name: ceName,
      section_id: defaultSecId,
      section_name: defaultSecName,
      inserted_count: insertedIds.length,
      href: `/admin/common-entrance?exam_id=${cid}`,
      message: createdCid
        ? `Created Common Entrance '${ceName}' and added ${insertedIds.length} question(s).`
        : `Added ${insertedIds.length} question(s) to Common Entrance '${ceName}'.`,
      undo_payload: sign({
        ce_exam_id: cid,
        inserted_ids: insertedIds,
        created_ce_exam_id: createdCid,
        created_section_ids: createdSectionIds,
        created_group_id: createdGroupId,
      }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "bulk_edit_ce_questions") {
    if (undo) {
      verify();
      const cid = h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id");
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, cid);
      }
      const snapId = String(undoPayload.snapshot_id || "").trim();
      const snap = snapId ? ((await consumePortalUndoSnapshot(actor, snapId, actionType)) as Record<string, any> | null) : null;
      if (!snap) throw new h.BadRequestError("Undo snapshot expired.");
      const insIds = Array.isArray(snap.inserted_ids) ? snap.inserted_ids.map(Number).filter((n: number) => n > 0) : [];
      if (insIds.length) {
        await sql`DELETE FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ANY(${insIds}::int[])`;
      }
      for (const u of Array.isArray(snap.updated) ? snap.updated : []) {
        await sql`
          UPDATE portal_ce_questions
          SET question = ${String(u.question)}, option1 = ${String(u.option1)}, option2 = ${String(u.option2)},
              option3 = ${String(u.option3)}, option4 = ${String(u.option4)}, answer = ${String(u.answer)},
              difficulty = ${normalizeDifficulty(u.difficulty)},
              explanation = ${String(u.explanation || "")}, mandatory = ${Boolean(u.mandatory)}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ${Number(u.local_id)}
        `;
      }
      for (const d of Array.isArray(snap.deleted) ? snap.deleted : []) {
        await sql`
          INSERT INTO portal_ce_questions (
            school_id, local_id, exam_local_id, section_local_id, group_local_id, question,
            option1, option2, option3, option4, answer, difficulty, explanation, image_data, mandatory, points, display_order, created_online, updated_at
          ) VALUES (
            ${actor.schoolId}::uuid, ${Number(d.local_id)}, ${cid}, ${d.section_local_id}, ${d.group_local_id},
            ${String(d.question)}, ${String(d.option1 || "")}, ${String(d.option2 || "")}, ${String(d.option3 || "")}, ${String(d.option4 || "")},
            ${String(d.answer)}, ${normalizeDifficulty(d.difficulty)}, ${String(d.explanation || "")}, ${String(d.image_data || "")}, ${Boolean(d.mandatory)}, ${Number(d.points || 1)}, ${Number(d.display_order || 0)}, TRUE, NOW()
          )
          ON CONFLICT (school_id, local_id) DO NOTHING
        `;
      }
      return { ok: true, message: "Restored Common Entrance questions to their previous state.", refresh_hint: "common_entrance" };
    }

    const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const op = String(params.operation || "").trim().toLowerCase();

    if (op === "apply_patch") {
      const sec = await resolvePortalCeSection(actor.schoolId, h, cid, params.section_id, params.section_name, true);
      const secId = Number(sec.local_id);
      const updates = Array.isArray(params.updates) ? (params.updates as Array<Record<string, any>>) : [];
      const removeIds = Array.isArray(params.remove_ids) ? params.remove_ids.map(Number).filter((n) => n > 0) : [];
      const additions = Array.isArray(params.additions) ? (params.additions as Array<Record<string, any>>) : [];
      const updatedBefore: Array<Record<string, any>> = [];
      const deletedBefore: Array<Record<string, any>> = [];
      const insertedIds: number[] = [];

      for (const u of updates.slice(0, 100)) {
        const qid = Number(u.local_id || u.id || 0);
        const patch = u.patch && typeof u.patch === "object" ? (u.patch as Record<string, any>) : null;
        if (!qid || !patch) continue;
        const curRows = await sql`SELECT * FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ${qid} LIMIT 1`;
        if (!curRows.length) continue;
        const cur = curRows[0] as Record<string, any>;
        updatedBefore.push(cur);
        const nq = String(patch.question ?? cur.question ?? "").trim();
        const no1 = String(patch.option1 ?? cur.option1 ?? "").trim();
        const no2 = String(patch.option2 ?? cur.option2 ?? "").trim();
        const no3 = String(patch.option3 ?? cur.option3 ?? "").trim();
        const no4 = String(patch.option4 ?? cur.option4 ?? "").trim();
        const nans = resolveCanonicalAnswer(patch.answer ?? cur.answer ?? "A", no1, no2, no3, no4);
        const ndiff = patch.difficulty !== undefined ? normalizeDifficulty(patch.difficulty) : normalizeDifficulty(cur.difficulty);
        const nexp = String(patch.explanation ?? cur.explanation ?? "").trim();
        const nmand = patch.mandatory !== undefined ? h.parseBool(patch.mandatory) : Boolean(cur.mandatory);
        await sql`
          UPDATE portal_ce_questions
          SET question = ${nq}, option1 = ${no1}, option2 = ${no2}, option3 = ${no3}, option4 = ${no4},
              answer = ${nans}, difficulty = ${ndiff}, explanation = ${nexp}, mandatory = ${nmand}, created_online = TRUE, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ${qid}
        `;
      }
      if (removeIds.length) {
        const remRows = await sql`SELECT * FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ANY(${removeIds}::int[])`;
        deletedBefore.push(...(remRows as Array<Record<string, any>>));
        await sql`DELETE FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ANY(${removeIds}::int[])`;
      }
      if (additions.length) {
        const qMax = await sql`SELECT GREATEST(600000, COALESCE(MAX(local_id), 600000))::int AS m, COALESCE(MAX(display_order), 0)::int AS ord FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid`;
        let nextQid = Number(qMax[0]?.m || 600000);
        let nextOrd = Number(qMax[0]?.ord || 0);
        for (const a of additions.slice(0, 50)) {
          const aq = String(a.question || "").trim();
          const ao1 = String(a.option1 || "").trim();
          const ao2 = String(a.option2 || "").trim();
          const ao3 = String(a.option3 || "").trim();
          const ao4 = String(a.option4 || "").trim();
          if (!aq || !ao1 || !ao2) continue;
          nextQid += 1;
          nextOrd += 1;
          await sql`
            INSERT INTO portal_ce_questions (
              school_id, local_id, exam_local_id, section_local_id, question, option1, option2, option3, option4,
              answer, difficulty, explanation, mandatory, points, display_order, created_online, updated_at
            ) VALUES (
              ${actor.schoolId}::uuid, ${nextQid}, ${cid}, ${secId}, ${aq}, ${ao1}, ${ao2}, ${ao3}, ${ao4},
              ${resolveCanonicalAnswer(a.answer || "A", ao1, ao2, ao3, ao4)}, ${normalizeDifficulty(a.difficulty)},
              ${String(a.explanation || "").trim()},
              ${Boolean(a.mandatory)}, 1, ${nextOrd}, TRUE, NOW()
            )
          `;
          insertedIds.push(nextQid);
        }
      }
      const snapId = await savePortalUndoSnapshot(actor, actionType, {
        updated: updatedBefore,
        deleted: deletedBefore,
        inserted_ids: insertedIds,
      });
      await h.audit(`Applied Copilot patch to Common Entrance '${ce.name}'`);
      return {
        ok: true,
        ce_exam_id: cid,
        updated: updatedBefore.length,
        removed: deletedBefore.length,
        added: insertedIds.length,
        message: `Saved Common Entrance changes in '${ce.name}' (${updatedBefore.length} updated, ${deletedBefore.length} removed, ${insertedIds.length} added).`,
        undo_payload: sign({ ce_exam_id: cid, snapshot_id: snapId }),
        refresh_hint: "common_entrance",
      };
    }

    const rows = params.section_id
      ? ((await sql`SELECT * FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND section_local_id = ${Number(params.section_id)} ORDER BY local_id ASC`) as Array<Record<string, any>>)
      : ((await sql`SELECT * FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} ORDER BY local_id ASC`) as Array<Record<string, any>>);
    const updatedBefore: Array<Record<string, any>> = [];
    const deletedBefore: Array<Record<string, any>> = [];
    const seen = new Set<string>();
    const numRe = /^\s*(?:Q(?:uestion)?\s*)?\d+\s*[.):-]\s*/i;

    for (const r of rows) {
      const qid = Number(r.local_id);
      if (op === "remove_duplicates") {
        const key = String(r.question || "").trim().replace(/\s+/g, " ").toLowerCase();
        if (seen.has(key)) {
          deletedBefore.push(r);
          await sql`DELETE FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ${qid}`;
        } else {
          seen.add(key);
        }
        continue;
      }
      let nq = String(r.question || "");
      let no1 = String(r.option1 || "");
      let no2 = String(r.option2 || "");
      let no3 = String(r.option3 || "");
      let no4 = String(r.option4 || "");
      let nans = String(r.answer || "");
      let nexp = String(r.explanation || "");
      let nmand = Boolean(r.mandatory);

      if (op === "remove_explanations") nexp = "";
      else if (op === "strip_numbering") nq = nq.replace(numRe, "").trim() || nq;
      else if (op === "mark_mandatory") nmand = true;
      else if (op === "unmark_mandatory") nmand = false;
      else if (op === "shuffle_options") {
        const letter = resolveStoredAnswerLetter(nans, no1, no2, no3, no4);
        const map: Record<string, string> = { A: no1, B: no2, C: no3, D: no4 };
        const correctTxt = map[letter] || no1;
        const arr = [no1, no2, no3, no4].filter((x) => x.trim());
        if (arr.length >= 2) {
          for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
          }
          [no1 = "", no2 = "", no3 = "", no4 = ""] = arr;
          nans = correctTxt;
        }
      }
      if (
        nq !== String(r.question || "") ||
        no1 !== String(r.option1 || "") ||
        no2 !== String(r.option2 || "") ||
        no3 !== String(r.option3 || "") ||
        no4 !== String(r.option4 || "") ||
        nans !== String(r.answer || "") ||
        nexp !== String(r.explanation || "") ||
        nmand !== Boolean(r.mandatory)
      ) {
        updatedBefore.push(r);
        await sql`
          UPDATE portal_ce_questions
          SET question = ${nq}, option1 = ${no1}, option2 = ${no2}, option3 = ${no3}, option4 = ${no4},
              answer = ${nans}, explanation = ${nexp}, mandatory = ${nmand}, created_online = TRUE, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ${qid}
        `;
      }
    }
    const changed = updatedBefore.length + deletedBefore.length;
    const snapId = await savePortalUndoSnapshot(actor, actionType, { updated: updatedBefore, deleted: deletedBefore });
    return {
      ok: true,
      ce_exam_id: cid,
      updated_count: changed,
      message: `Applied '${op.replace(/_/g, " ")}' to ${changed} question(s) in '${ce.name}'.`,
      undo_payload: sign({ ce_exam_id: cid, snapshot_id: snapId }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "delete_ce_questions") {
    if (undo) {
      verify();
      const cid = h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id");
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, cid);
      }
      const snapId = String(undoPayload.snapshot_id || "").trim();
      const snap = snapId ? ((await consumePortalUndoSnapshot(actor, snapId, actionType)) as Record<string, any> | null) : null;
      if (!snap || !Array.isArray(snap.deleted)) throw new h.BadRequestError("Undo snapshot expired.");
      for (const d of snap.deleted) {
        await sql`
          INSERT INTO portal_ce_questions (
            school_id, local_id, exam_local_id, section_local_id, group_local_id, question,
            option1, option2, option3, option4, answer, difficulty, explanation, image_data, mandatory, points, display_order, created_online, updated_at
          ) VALUES (
            ${actor.schoolId}::uuid, ${Number(d.local_id)}, ${cid}, ${d.section_local_id}, ${d.group_local_id},
            ${String(d.question)}, ${String(d.option1 || "")}, ${String(d.option2 || "")}, ${String(d.option3 || "")}, ${String(d.option4 || "")},
            ${String(d.answer)}, ${normalizeDifficulty(d.difficulty)}, ${String(d.explanation || "")}, ${String(d.image_data || "")}, ${Boolean(d.mandatory)}, ${Number(d.points || 1)}, ${Number(d.display_order || 0)}, TRUE, NOW()
          )
          ON CONFLICT (school_id, local_id) DO NOTHING
        `;
      }
      return { ok: true, message: `Restored ${snap.deleted.length} Common Entrance question(s).`, refresh_hint: "common_entrance" };
    }
    const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const qids = (Array.isArray(params.question_ids) ? params.question_ids : []).map((x) => h.requirePositiveInt(x, "question_id"));
    const rows = await sql`SELECT * FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ANY(${qids}::int[])`;
    const snapId = await savePortalUndoSnapshot(actor, actionType, { deleted: rows });
    await sql`DELETE FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ANY(${qids}::int[])`;
    return {
      ok: true,
      deleted_count: rows.length,
      message: `Deleted ${rows.length} question(s) from Common Entrance '${ce.name}'.`,
      undo_payload: sign({ ce_exam_id: cid, snapshot_id: snapId }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "attach_ce_question_diagram") {
    if (undo) {
      verify();
      const cid = h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id");
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, cid);
      }
      const qid = h.requirePositiveInt(undoPayload.question_id, "question_id");
      const prevImg = String(undoPayload.prev_image_data || "");
      await sql`UPDATE portal_ce_questions SET image_data = ${prevImg}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ${qid}`;
      return { ok: true, message: `Restored diagram state for question #${qid}.`, refresh_hint: "common_entrance" };
    }
    const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const qid = h.requirePositiveInt(params.question_id, "question_id");
    const curRows = await sql`SELECT image_data FROM portal_ce_questions WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ${qid} LIMIT 1`;
    if (!curRows.length) throw new h.BadRequestError(`Question #${qid} was not found in '${ce.name}'.`);
    let imgData = sanitizePortalImageData(params.image_data);
    if (!imgData && params.diagram_type) {
      const rendered = renderStemDiagramSvg(
        String(params.diagram_type),
        String(params.title || "Diagram"),
        params.spec && typeof params.spec === "object" ? (params.spec as Record<string, unknown>) : {}
      );
      imgData = `data:image/svg+xml;base64,${Buffer.from(rendered.svg, "utf8").toString("base64")}`;
    }
    if (!imgData) throw new h.BadRequestError("Valid diagram image_data or diagram_type is required.");
    await sql`UPDATE portal_ce_questions SET image_data = ${imgData}, created_online = TRUE, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${cid} AND local_id = ${qid}`;
    return {
      ok: true,
      message: `Attached STEM diagram to question #${qid} in '${ce.name}'.`,
      undo_payload: sign({ ce_exam_id: cid, question_id: qid, prev_image_data: String(curRows[0].image_data || "") }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "register_ce_candidate") {
    if (undo) {
      verify();
      const undoCid = undoPayload.ce_exam_id ? h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id") : null;
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, undoCid, undoCid == null);
      }
      const candId = h.requirePositiveInt(undoPayload.candidate_id, "candidate_id");
      const att = await sql`SELECT COUNT(*)::int AS cnt FROM portal_ce_attempts WHERE school_id = ${actor.schoolId}::uuid AND student_local_id = ${candId}`;
      if (Number(att[0]?.cnt || 0) > 0) {
        return { ok: false, message: "Cannot undo candidate registration because an attempt already exists." };
      }
      await sql`DELETE FROM portal_ce_students WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${candId}`;
      return { ok: true, message: "Removed newly registered Common Entrance candidate.", refresh_hint: "common_entrance" };
    }
    let regCid: number | null = null;
    if (params.ce_exam_id || params.ce_exam_name || params.exam_id || params.exam_name) {
      const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
      regCid = Number(ce.local_id);
      if (actor.role === "teacher") {
        await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, regCid);
      }
    } else if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, null, true);
    }
    const fullName = String(params.full_name || "").trim().slice(0, 120);
    if (!fullName) throw new h.BadRequestError("Candidate full_name is required.");
    let uname = slugUsername("ce", String(params.username || fullName));
    const exU = await sql`SELECT 1 FROM portal_ce_students WHERE school_id = ${actor.schoolId}::uuid AND LOWER(username) = LOWER(${uname}) LIMIT 1`;
    if (exU.length) uname = `${uname}_${crypto.randomBytes(2).toString("hex")}`;
    const policy: "auto" | "custom" =
      String(params.password_policy || "").trim().toLowerCase() === "custom" ? "custom" : "auto";
    const rawPw = generateSecureTemporaryPassword();
    const maxR = await sql`SELECT GREATEST(200000, COALESCE(MAX(local_id), 200000))::int AS m FROM portal_ce_students WHERE school_id = ${actor.schoolId}::uuid`;
    const candId = Number(maxR[0]?.m || 200000) + 1;
    await sql`
      INSERT INTO portal_ce_students (
        school_id, local_id, full_name, username, email, password_hash, phone, created_online, updated_at
      ) VALUES (
        ${actor.schoolId}::uuid, ${candId}, ${fullName}, ${uname}, ${String(params.email || "").trim()},
        ${hashWerkzeugPassword(rawPw)}, ${String(params.phone || "").trim()}, TRUE, NOW()
      )
    `;
    const handover = await createProtectedHandover({
      actor,
      operationId: `create_ce_candidate:${candId}`,
      accountKind: "ce_candidate",
      accountLocalId: candId,
      username: uname,
      fullName,
      className: "Common Entrance",
      policy,
      plaintextPassword: policy === "auto" ? rawPw : undefined,
    });
    await h.audit(`Registered Common Entrance candidate '${fullName}' (@${uname})`);
    return {
      ok: true,
      status: "succeeded",
      candidate_id: candId,
      username: uname,
      full_name: fullName,
      handover_id: handover.handover_id,
      handover_policy: handover.policy,
      handover_expires_at: handover.expires_at,
      handover_subject: {
        account_kind: "ce_candidate" as const,
        username: uname,
        full_name: fullName,
        class_name: "Common Entrance",
      },
      message: `Registered candidate '${fullName}' (@${uname}). Open Sign-in details to share credentials privately.`,
      undo_payload: sign(regCid != null ? { ce_exam_id: regCid, candidate_id: candId } : { candidate_id: candId }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "approve_ce_candidates" || actionType === "reject_ce_candidates") {
    const isApprove = actionType === "approve_ce_candidates";
    if (undo) {
      verify();
      if (actor.role === "teacher") {
        const undoCid = undoPayload.ce_exam_id ? h.requirePositiveInt(undoPayload.ce_exam_id, "ce_exam_id") : null;
        const hasIds = Array.isArray(undoPayload.ce_exam_ids) && undoPayload.ce_exam_ids.length > 0;
        await enforcePortalTeacherCeGate(actor, actionType, true, undoPayload, h, undoCid, undoCid == null && !hasIds);
      }
      const snaps = Array.isArray(undoPayload.snapshots) ? (undoPayload.snapshots as Array<Record<string, any>>) : [];
      const enrolledIds = Array.isArray(undoPayload.enrolled_student_ids) ? undoPayload.enrolled_student_ids.map(Number).filter((n) => n > 0) : [];
      for (const s of snaps) {
        await sql`
          UPDATE portal_ce_attempts
          SET status = ${String(s.prev_status || "pending")}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND id = ${String(s.id)}::uuid
        `;
      }
      if (enrolledIds.length) {
        await sql`DELETE FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${enrolledIds}::int[])`;
      }
      return { ok: true, message: `Restored previous admission status on ${snaps.length} candidate(s).`, refresh_hint: "common_entrance" };
    }
    const candIds = Array.isArray(params.candidate_ids) ? params.candidate_ids.map(Number).filter((n) => n > 0) : [];
    const minPct = params.min_score_pct !== undefined && params.min_score_pct !== null ? Number(params.min_score_pct) : null;
    const maxPct = params.max_score_pct !== undefined && params.max_score_pct !== null ? Number(params.max_score_pct) : null;
    let cidFilter: number | null = null;
    let teacherGrants: PortalCeGrant[] | null = null;
    if (params.ce_exam_id || params.ce_exam_name || params.exam_id || params.exam_name) {
      const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
      cidFilter = Number(ce.local_id);
      if (actor.role === "teacher") {
        teacherGrants = await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cidFilter);
      }
    } else if (actor.role === "teacher") {
      teacherGrants = await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, null, true);
    }
    const rows = (await sql`
      SELECT ca.*, cs.full_name, cs.username, cs.email, cs.password_hash, cs.photo, ce.target_class
      FROM portal_ce_attempts ca
      INNER JOIN portal_ce_students cs ON cs.school_id = ca.school_id AND cs.local_id = ca.student_local_id
      LEFT JOIN portal_ce_exams ce ON ce.school_id = ca.school_id AND ce.local_id = ca.exam_local_id
      WHERE ca.school_id = ${actor.schoolId}::uuid
    `) as Array<Record<string, any>>;
    const matched = rows.filter((r) => {
      if (cidFilter && Number(r.exam_local_id) !== cidFilter) return false;
      if (actor.role === "teacher" && !grantsSatisfyCeScope(teacherGrants || [], "full_access", Number(r.exam_local_id), false)) {
        return false;
      }
      if (candIds.length && !candIds.includes(Number(r.student_local_id))) return false;
      if (h.parseBool(params.approve_all_pending, false) && String(r.status || "pending") !== "pending") return false;
      const pct = Number(r.percentage || 0);
      if (minPct !== null && pct < minPct) return false;
      if (maxPct !== null && pct > maxPct) return false;
      return true;
    });
    const snaps: Array<{ id: string; prev_status: string }> = [];
    const matchedExamIds = new Set<number>();
    const enrolledIds: number[] = [];
    const notes = String(params.admin_notes || "").trim().slice(0, 240);

    for (const r of matched.slice(0, 100)) {
      if (r.exam_local_id != null) matchedExamIds.add(Number(r.exam_local_id));
      snaps.push({ id: String(r.id), prev_status: String(r.status || "pending") });
      await sql`
        UPDATE portal_ce_attempts
        SET status = ${isApprove ? "approved" : "rejected"},
            reviewed_at = NOW(),
            reviewed_by = ${actor.username},
            admin_notes = COALESCE(NULLIF(${notes}, ''), admin_notes),
            updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND id = ${String(r.id)}::uuid
      `;
      if (isApprove) {
        const targetClass = String(r.target_class || "JSS 1").trim() || "JSS 1";
        let stuUname = slugUsername("", String(r.username || r.full_name));
        const uChk = await sql`SELECT 1 FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND LOWER(username) = LOWER(${stuUname}) LIMIT 1`;
        if (uChk.length) stuUname = `${stuUname}_${crypto.randomBytes(2).toString("hex")}`;
        const maxStu = await sql`SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS m FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND local_id < 900000`;
        const nextSid = Number(maxStu[0]?.m || 100000) + 1;
        await sql`
          INSERT INTO portal_students (
            school_id, local_id, username, password_hash, full_name, email, student_class, specialisation, status, photo, created_online, updated_at
          ) VALUES (
            ${actor.schoolId}::uuid, ${nextSid}, ${stuUname},
            ${String(r.password_hash || hashWerkzeugPassword(generateSecureTemporaryPassword()))},
            ${String(r.full_name || stuUname)}, ${String(r.email || "")},
            ${targetClass}, 'General', 'approved', ${String(r.photo || "default.png")}, TRUE, NOW()
          )
        `;
        enrolledIds.push(nextSid);
      }
    }
    await h.audit(`${isApprove ? "Approved" : "Rejected"} ${snaps.length} Common Entrance candidate(s)`);
    const undoData: Record<string, unknown> = { snapshots: snaps, enrolled_student_ids: enrolledIds };
    if (cidFilter != null) undoData.ce_exam_id = cidFilter;
    else if (matchedExamIds.size === 1) undoData.ce_exam_id = Array.from(matchedExamIds)[0];
    else if (matchedExamIds.size > 1) undoData.ce_exam_ids = Array.from(matchedExamIds);
    return {
      ok: true,
      updated_count: snaps.length,
      message: isApprove
        ? `Approved and enrolled ${snaps.length} Common Entrance candidate(s).`
        : `Rejected ${snaps.length} Common Entrance candidate(s).`,
      undo_payload: sign(undoData),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "reset_ce_attempt") {
    const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
    const cid = Number(ce.local_id);
    if (actor.role === "teacher") {
      await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cid);
    }
    const qName = String(params.candidate_name || "").trim().toLowerCase();
    const candId = params.candidate_id ? Number(params.candidate_id) : 0;
    const rows = (await sql`
      SELECT ca.id, cs.full_name, cs.username, ca.student_local_id
      FROM portal_ce_attempts ca
      LEFT JOIN portal_ce_students cs ON cs.school_id = ca.school_id AND cs.local_id = ca.student_local_id
      WHERE ca.school_id = ${actor.schoolId}::uuid AND ca.exam_local_id = ${cid}
    `) as Array<Record<string, any>>;
    const target = rows.find(
      (r) =>
        (candId && Number(r.student_local_id) === candId) ||
        (qName && `${r.full_name || ""} ${r.username || ""}`.toLowerCase().includes(qName))
    );
    if (!target) throw new h.BadRequestError("Matching Common Entrance attempt was not found.");
    await sql`DELETE FROM portal_ce_attempts WHERE school_id = ${actor.schoolId}::uuid AND id = ${String(target.id)}::uuid`;
    await h.audit(`Reset Common Entrance attempt for '${target.full_name || target.username}' on '${ce.name}'`);
    return {
      ok: true,
      message: `Reset Common Entrance attempt for '${target.full_name || target.username}' on '${ce.name}'.`,
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "control_ce_live_attempts") {
    const op = String(params.operation || "pause").trim().toLowerCase();
    const mins = Math.max(1, Math.min(120, Number(params.minutes || 10)));
    let cidFilter: number | null = null;
    let liveGrants: PortalCeGrant[] | null = null;
    if (params.ce_exam_id || params.ce_exam_name || params.exam_id || params.exam_name) {
      const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id ?? params.exam_id, params.ce_exam_name ?? params.exam_name);
      cidFilter = Number(ce.local_id);
      if (actor.role === "teacher") {
        liveGrants = await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, cidFilter);
      }
    } else if (actor.role === "teacher") {
      liveGrants = await enforcePortalTeacherCeGate(actor, actionType, true, params || {}, h, null, true);
    }
    const rows = (await sql`
      SELECT ca.*, cs.full_name, cs.username
      FROM portal_ce_attempts ca
      LEFT JOIN portal_ce_students cs ON cs.school_id = ca.school_id AND cs.local_id = ca.student_local_id
      WHERE ca.school_id = ${actor.schoolId}::uuid AND ca.completed_at IS NULL
    `) as Array<Record<string, any>>;
    const qCand = String(params.candidate_name || "").trim().toLowerCase();
    const targets = rows.filter((r) => {
      if (cidFilter && Number(r.exam_local_id) !== cidFilter) return false;
      if (actor.role === "teacher" && !grantsSatisfyCeScope(liveGrants || [], "exam_manager", Number(r.exam_local_id), false)) {
        return false;
      }
      if (qCand && !`${r.full_name || ""} ${r.username || ""}`.toLowerCase().includes(qCand)) return false;
      return true;
    });
    for (const t of targets) {
      const uid = String(t.id);
      if (op === "pause") {
        await sql`UPDATE portal_ce_attempts SET is_paused = TRUE, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND id = ${uid}::uuid`;
      } else if (op === "resume" || op === "approve_resume") {
        await sql`UPDATE portal_ce_attempts SET is_paused = FALSE, resume_requested = FALSE, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND id = ${uid}::uuid`;
      } else if (op === "extend_time") {
        await sql`UPDATE portal_ce_attempts SET remaining_time = COALESCE(remaining_time, 0) + ${mins * 60}, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND id = ${uid}::uuid`;
      } else if (op === "force_submit") {
        const ceQs = (await sql`
          SELECT local_id, answer, option1, option2, option3, option4
          FROM portal_ce_questions
          WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${Number(t.exam_local_id)}
        `) as Array<Record<string, any>>;
        const ceExamRows = (await sql`
          SELECT passing_score FROM portal_ce_exams
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(t.exam_local_id)}
          LIMIT 1
        `) as Array<Record<string, any>>;
        const ansObj =
          t.answers_json && typeof t.answers_json === "object"
            ? (t.answers_json as Record<string, string>)
            : {};
        let score = 0;
        for (const q of ceQs) {
          const given = ansObj[String(q.local_id)] ?? "";
          if (
            given &&
            isStudentAnswerCorrect(String(given), {
              answer: String(q.answer || ""),
              option1: String(q.option1 || ""),
              option2: String(q.option2 || ""),
              option3: String(q.option3 || ""),
              option4: String(q.option4 || ""),
            })
          ) {
            score += 1;
          }
        }
        const total = ceQs.length > 0 ? ceQs.length : Number(t.total || 0);
        const pct = total > 0 ? Math.round((score / total) * 10000) / 100 : 0;
        const passMark = Number(ceExamRows[0]?.passing_score ?? 50);
        const passed = pct >= passMark;
        await sql`
          UPDATE portal_ce_attempts
          SET force_submit = TRUE,
              is_paused = FALSE,
              score = ${score},
              total = ${total},
              percentage = ${pct},
              passed = ${passed},
              completed_at = COALESCE(completed_at, NOW()),
              updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND id = ${uid}::uuid
        `;
      } else if (op === "reset_warnings") {
        await sql`UPDATE portal_ce_attempts SET warnings_count = 0, updated_at = NOW() WHERE school_id = ${actor.schoolId}::uuid AND id = ${uid}::uuid`;
      }
    }
    return {
      ok: true,
      updated_count: targets.length,
      message: `Applied '${op.replace(/_/g, " ")}' to ${targets.length} live Common Entrance attempt(s).`,
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "update_ce_settings") {
    if (undo) {
      verify();
      const prev = (undoPayload.prev || {}) as Record<string, any>;
      await sql`
        INSERT INTO portal_ce_settings (
          school_id, portal_title, institution_name, admission_session, admission_batch,
          registration_open, result_visibility, default_passing_score, anti_cheating_profile, updated_at
        ) VALUES (
          ${actor.schoolId}::uuid,
          ${String(prev.portal_title || "Entrance Examination Portal")},
          ${String(prev.institution_name || "CogniTara School")},
          ${String(prev.admission_session || "2026/2027")},
          ${String(prev.admission_batch || "Batch A")},
          ${prev.registration_open !== false},
          ${String(prev.result_visibility || "hidden")},
          ${Number(prev.default_passing_score || 50)},
          ${String(prev.anti_cheating_profile || "medium")},
          NOW()
        )
        ON CONFLICT (school_id) DO UPDATE SET
          portal_title = EXCLUDED.portal_title,
          institution_name = EXCLUDED.institution_name,
          admission_session = EXCLUDED.admission_session,
          admission_batch = EXCLUDED.admission_batch,
          registration_open = EXCLUDED.registration_open,
          result_visibility = EXCLUDED.result_visibility,
          default_passing_score = EXCLUDED.default_passing_score,
          anti_cheating_profile = EXCLUDED.anti_cheating_profile,
          updated_at = NOW()
      `;
      return { ok: true, message: "Restored previous Common Entrance portal settings.", refresh_hint: "common_entrance" };
    }
    const curRows = await sql`SELECT * FROM portal_ce_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`;
    const cur = (curRows[0] || {}) as Record<string, any>;
    const nextTitle = params.portal_title !== undefined ? String(params.portal_title).trim().slice(0, 140) : String(cur.portal_title || "Entrance Examination Portal");
    const nextInst = params.institution_name !== undefined ? String(params.institution_name).trim().slice(0, 140) : String(cur.institution_name || "CogniTara School");
    const nextSess = params.admission_session !== undefined ? String(params.admission_session).trim().slice(0, 40) : String(cur.admission_session || "2026/2027");
    const nextBatch = params.admission_batch !== undefined ? String(params.admission_batch).trim().slice(0, 60) : String(cur.admission_batch || "Batch A");
    const nextReg = params.registration_open !== undefined ? h.parseBool(params.registration_open) : cur.registration_open !== false;
    const nextVis = params.result_visibility !== undefined ? String(params.result_visibility) : String(cur.result_visibility || "hidden");
    const nextPass = params.default_passing_score !== undefined ? Math.max(1, Math.min(100, Number(params.default_passing_score))) : Number(cur.default_passing_score || 50);
    const nextProf = params.anti_cheating_profile !== undefined ? String(params.anti_cheating_profile) : String(cur.anti_cheating_profile || "medium");

    await sql`
      INSERT INTO portal_ce_settings (
        school_id, portal_title, institution_name, admission_session, admission_batch,
        registration_open, result_visibility, default_passing_score, anti_cheating_profile, updated_at
      ) VALUES (
        ${actor.schoolId}::uuid, ${nextTitle}, ${nextInst}, ${nextSess}, ${nextBatch},
        ${nextReg}, ${nextVis}, ${nextPass}, ${nextProf}, NOW()
      )
      ON CONFLICT (school_id) DO UPDATE SET
        portal_title = EXCLUDED.portal_title,
        institution_name = EXCLUDED.institution_name,
        admission_session = EXCLUDED.admission_session,
        admission_batch = EXCLUDED.admission_batch,
        registration_open = EXCLUDED.registration_open,
        result_visibility = EXCLUDED.result_visibility,
        default_passing_score = EXCLUDED.default_passing_score,
        anti_cheating_profile = EXCLUDED.anti_cheating_profile,
        updated_at = NOW()
    `;
    await h.audit("Updated Common Entrance portal settings");
    return {
      ok: true,
      message: "Updated Common Entrance portal settings.",
      undo_payload: sign({ prev: cur }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "create_admin") {
    if (undo) {
      verify();
      const aid = h.requirePositiveInt(undoPayload.admin_id, "admin_id");
      const cnt = await sql`SELECT COUNT(*)::int AS cnt FROM portal_admins WHERE school_id = ${actor.schoolId}::uuid`;
      if (Number(cnt[0]?.cnt || 0) <= 1) {
        return { ok: false, message: "Cannot remove the last remaining Administrator account." };
      }
      await sql`DELETE FROM portal_admins WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${aid} AND COALESCE(is_superadmin, FALSE) = FALSE`;
      return { ok: true, message: "Removed newly created Co-Administrator account.", refresh_hint: "settings" };
    }
    const uname = String(params.username || "").trim().slice(0, 60);
    if (!uname) throw new h.BadRequestError("Admin username is required.");
    const fullName = String(params.full_name || "").trim().slice(0, 140) || uname;
    const ex = await sql`SELECT 1 FROM portal_admins WHERE school_id = ${actor.schoolId}::uuid AND LOWER(username) = LOWER(${uname}) LIMIT 1`;
    if (ex.length) throw new h.BadRequestError(`Administrator '@${uname}' already exists.`);
    const policy: "auto" | "custom" =
      String(params.password_policy || "").trim().toLowerCase() === "custom" ? "custom" : "auto";
    const rawPw = generateSecureTemporaryPassword();
    const maxR = await sql`SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS m FROM portal_admins WHERE school_id = ${actor.schoolId}::uuid`;
    const nextId = Number(maxR[0]?.m || 100000) + 1;
    await sql`
      INSERT INTO portal_admins (
        school_id, local_id, username, full_name, password_hash, is_superadmin, created_online, updated_at
      ) VALUES (
        ${actor.schoolId}::uuid, ${nextId}, ${uname}, ${fullName}, ${hashWerkzeugPassword(rawPw)}, FALSE, TRUE, NOW()
      )
    `;
    const handover = await createProtectedHandover({
      actor,
      operationId: `create_admin:${nextId}`,
      accountKind: "admin",
      accountLocalId: nextId,
      username: uname,
      fullName,
      className: "Co-Administrator",
      policy,
      plaintextPassword: policy === "auto" ? rawPw : undefined,
    });
    await h.audit(`Created Co-Administrator '${fullName}' (@${uname})`);
    return {
      ok: true,
      status: "succeeded",
      admin_id: nextId,
      username: uname,
      full_name: fullName,
      handover_id: handover.handover_id,
      handover_policy: handover.policy,
      handover_expires_at: handover.expires_at,
      handover_subject: {
        account_kind: "admin" as const,
        username: uname,
        full_name: fullName,
        class_name: "Co-Administrator",
      },
      message: `Created Co-Administrator '${fullName}' (@${uname}). Open Sign-in details to share credentials privately.`,
      undo_payload: sign({ admin_id: nextId }),
      refresh_hint: "settings",
    };
  }

  if (actionType === "delete_admin") {
    const [rows, schoolRows] = await Promise.all([
      sql`SELECT local_id, username, full_name, is_superadmin FROM portal_admins WHERE school_id = ${actor.schoolId}::uuid`,
      sql`SELECT admin_username FROM schools WHERE id = ${actor.schoolId}::uuid LIMIT 1`,
    ]);
    if (rows.length <= 1) throw new h.BadRequestError("Cannot delete the last remaining School Administrator account.");
    const qId = params.admin_id ? Number(params.admin_id) : 0;
    const qName = String(params.username || "").trim().toLowerCase();
    const target = (rows as Array<Record<string, any>>).find(
      (r) => (qId && Number(r.local_id) === qId) || (qName && String(r.username || "").toLowerCase() === qName)
    );
    if (!target) throw new h.BadRequestError("Target administrator account was not found.");
    const primaryAdminUsername = String(schoolRows[0]?.admin_username || "").trim().toLowerCase();
    const targetIsSuper =
      Boolean(target.is_superadmin) ||
      (Boolean(primaryAdminUsername) && String(target.username || "").trim().toLowerCase() === primaryAdminUsername);
    if (targetIsSuper) {
      throw new h.BadRequestError("The primary desktop Super Admin account cannot be removed.");
    }
    if (
      Number(target.local_id) === Number(actor.localId) ||
      String(target.username || "").toLowerCase() === String(actor.username || "").toLowerCase()
    ) {
      throw new h.BadRequestError("You cannot delete your own active Administrator account.");
    }
    await sql`DELETE FROM portal_admins WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(target.local_id)}`;
    await h.audit(`Deleted Co-Administrator '@${target.username}'`);
    return { ok: true, message: `Removed Co-Administrator '@${target.username}'.`, refresh_hint: "settings" };
  }

  if (actionType === "bulk_register_students") {
    if (undo) {
      verify();
      const sids = Array.isArray(undoPayload.student_ids) ? undoPayload.student_ids.map(Number).filter((n) => n > 0) : [];
      if (sids.length) {
        await sql`
          DELETE FROM portal_students
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${sids}::int[])
            AND NOT EXISTS (
              SELECT 1 FROM portal_attempts a WHERE a.school_id = portal_students.school_id AND a.student_local_id = portal_students.local_id
            )
        `;
      }
      return { ok: true, message: `Removed ${sids.length} bulk-registered student(s).`, refresh_hint: "students" };
    }
    const rawArr = Array.isArray(params.students) ? (params.students as Array<Record<string, any>>) : [];
    const defCls = String(params.default_class || "JSS 1").trim();
    const defSpec = String(params.default_specialisation || "General").trim();
    const maxR = await sql`SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS m FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND local_id < 900000`;
    let nextSid = Number(maxR[0]?.m || 100000);
    const created: Array<Record<string, unknown>> = [];
    const failed: Array<Record<string, unknown>> = [];
    const createdIds: number[] = [];
    const batch = rawArr.slice(0, 50);

    for (let idx = 0; idx < batch.length; idx++) {
      const item = batch[idx];
      const fn = String(item.full_name || "").trim().slice(0, 120);
      if (!fn) {
        failed.push({ index: idx + 1, reason: "Missing full name." });
        continue;
      }
      const requestedUname = String(item.username || "").trim().toLowerCase();
      let uname = slugUsername("", requestedUname || fn);
      const exU = await sql`SELECT 1 FROM portal_students WHERE school_id = ${actor.schoolId}::uuid AND LOWER(username) = LOWER(${uname}) LIMIT 1`;
      if (exU.length) {
        if (requestedUname) {
          failed.push({ index: idx + 1, full_name: fn, username: uname, reason: "Username already taken." });
          continue;
        }
        uname = `${uname}_${crypto.randomBytes(2).toString("hex")}`;
      }
      const cls = String(item.class_name || item.class || defCls).trim() || "JSS 1";
      const spec = String(item.specialisation || defSpec).trim() || "General";
      const pw = generateSecureTemporaryPassword();
      nextSid += 1;
      await sql`
        INSERT INTO portal_students (
          school_id, local_id, username, password_hash, full_name, student_class, specialisation, status, created_online, updated_at
        ) VALUES (
          ${actor.schoolId}::uuid, ${nextSid}, ${uname}, ${hashWerkzeugPassword(pw)}, ${fn}, ${cls}, ${spec}, 'approved', TRUE, NOW()
        )
      `;
      const handover = await createProtectedHandover({
        actor,
        operationId: `bulk_register_students:${nextSid}`,
        accountKind: "student",
        accountLocalId: nextSid,
        username: uname,
        fullName: fn,
        className: cls,
        policy: "auto",
        plaintextPassword: pw,
      });
      createdIds.push(nextSid);
      created.push({
        id: nextSid,
        full_name: fn,
        username: uname,
        class: cls,
        handover_id: handover.handover_id,
      });
    }
    await h.audit(`Bulk-registered ${created.length} student(s)${failed.length ? ` (${failed.length} failed)` : ""}`);
    const status = created.length > 0 && failed.length > 0 ? "partial" : created.length > 0 ? "succeeded" : "failed";
    return {
      ok: created.length > 0,
      status,
      requested_count: batch.length,
      created_count: created.length,
      created,
      failed,
      students: created,
      message:
        failed.length > 0
          ? `Registered ${created.length} of ${batch.length} student(s). ${failed.length} record(s) need attention.`
          : `Registered ${created.length} student(s). Open Sign-in details on any student to share credentials privately.`,
      undo_payload: createdIds.length ? sign({ student_ids: createdIds }) : undefined,
      refresh_hint: "students",
    };
  }

  if (actionType === "reassign_teacher_exams") {
    if (undo) {
      verify();
      const snaps = Array.isArray(undoPayload.snapshots) ? (undoPayload.snapshots as Array<Record<string, any>>) : [];
      for (const s of snaps) {
        await sql`
          UPDATE portal_exams SET teacher_local_id = ${Number(s.prev_teacher_id)}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(s.exam_id)}
        `;
      }
      return { ok: true, message: `Restored previous teacher ownership on ${snaps.length} exam(s).`, refresh_hint: "exams" };
    }
    const fromT = await resolvePortalTeacher(actor.schoolId, h, params.from_teacher_id, params.from_teacher_name, "from_teacher");
    const toT = await resolvePortalTeacher(actor.schoolId, h, params.to_teacher_id, params.to_teacher_name, "to_teacher");
    const rawEids = Array.isArray(params.exam_ids) ? params.exam_ids.map(Number).filter((n) => n > 0) : [];
    const exRows = rawEids.length
      ? ((await sql`SELECT local_id, teacher_local_id FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid AND teacher_local_id = ${Number(fromT.local_id)} AND local_id = ANY(${rawEids}::int[])`) as Array<Record<string, any>>)
      : ((await sql`SELECT local_id, teacher_local_id FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid AND teacher_local_id = ${Number(fromT.local_id)}`) as Array<Record<string, any>>);
    const eids = exRows.map((e) => Number(e.local_id));
    if (eids.length) {
      await sql`
        UPDATE portal_exams SET teacher_local_id = ${Number(toT.local_id)}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${eids}::int[])
      `;
    }
    await h.audit(`Reassigned ${eids.length} exam(s) from '${fromT.full_name || fromT.username}' to '${toT.full_name || toT.username}'`);
    return {
      ok: true,
      reassigned_count: eids.length,
      message: `Reassigned ${eids.length} exam(s) from '${fromT.full_name || fromT.username}' to '${toT.full_name || toT.username}'.`,
      undo_payload: sign({
        snapshots: exRows.map((e) => ({ exam_id: Number(e.local_id), prev_teacher_id: Number(e.teacher_local_id) })),
      }),
      refresh_hint: "exams",
    };
  }

  if (actionType === "apply_class_preset") {
    if (undo) {
      verify();
      const prevClasses = Array.isArray(undoPayload.prev_classes) ? undoPayload.prev_classes.map(String) : [];
      await sql`
        UPDATE portal_school_settings SET classes_json = ${JSON.stringify(prevClasses)}::jsonb, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid
      `;
      return { ok: true, message: "Restored previous school class list.", refresh_hint: "settings" };
    }
    const key = String(params.preset || "").trim().toLowerCase().replace(/-/g, "_");
    const preset = CLASS_PRESETS[key];
    if (!preset) throw new h.BadRequestError("Invalid class preset.");
    const psetRows = await sql`SELECT classes_json FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1`;
    const prevCls: string[] = Array.isArray((psetRows[0] as any)?.classes_json)
      ? ((psetRows[0] as any).classes_json as any[]).map(String)
      : [];
    const merged = Array.from(new Set([...prevCls, ...preset.classes]));
    await sql`
      INSERT INTO portal_school_settings (school_id, classes_json, updated_at)
      VALUES (${actor.schoolId}::uuid, ${JSON.stringify(merged)}::jsonb, NOW())
      ON CONFLICT (school_id) DO UPDATE SET classes_json = EXCLUDED.classes_json, updated_at = NOW()
    `;
    await h.audit(`Applied class preset '${key}'`);
    return {
      ok: true,
      added_classes: preset.classes,
      message: `Applied '${key.replace(/_/g, " ")}' preset (${preset.classes.join(", ")}).`,
      undo_payload: sign({ prev_classes: prevCls }),
      refresh_hint: "settings",
    };
  }

  if (actionType === "bulk_deactivate_or_reactivate_exams") {
    if (undo) {
      verify();
      const snaps = Array.isArray(undoPayload.snapshots) ? (undoPayload.snapshots as Array<Record<string, any>>) : [];
      for (const s of snaps) {
        await sql`
          UPDATE portal_exams
          SET active = ${Boolean(s.prev_active)}, deactivated = ${Boolean(s.prev_deactivated)}, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(s.exam_id)}
        `;
      }
      return { ok: true, message: `Restored previous state on ${snaps.length} exam(s).`, refresh_hint: "exams" };
    }
    const targetDeact = params.deactivated !== undefined ? h.parseBool(params.deactivated, true) : true;
    const clsFilter = String(params.class_name || "").trim().toLowerCase();
    const note = String(params.note || "Term rollover archive").trim().slice(0, 200);
    const rows = (await sql`
      SELECT local_id, name, exam_class, active, deactivated FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid
    `) as Array<Record<string, any>>;
    const matched = rows.filter((r) => {
      if (clsFilter && String(r.exam_class || "").trim().toLowerCase() !== clsFilter) return false;
      return Boolean(r.deactivated) !== targetDeact;
    });
    const ids = matched.map((r) => Number(r.local_id));
    if (ids.length) {
      if (targetDeact) {
        await sql`
          UPDATE portal_exams
          SET active = FALSE, deactivated = TRUE, deactivation_note = ${note}, deactivated_at = NOW(), updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${ids}::int[])
        `;
      } else {
        await sql`
          UPDATE portal_exams
          SET deactivated = FALSE, deactivation_note = '', deactivated_at = NULL, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${ids}::int[])
        `;
      }
    }
    await h.audit(`${targetDeact ? "Bulk-deactivated" : "Bulk-reactivated"} ${ids.length} exam(s)`);
    return {
      ok: true,
      updated_count: ids.length,
      message: `${targetDeact ? "Deactivated" : "Reactivated"} ${ids.length} regular exam(s).`,
      undo_payload: sign({
        snapshots: matched.map((r) => ({
          exam_id: Number(r.local_id),
          prev_active: Boolean(r.active),
          prev_deactivated: Boolean(r.deactivated),
        })),
      }),
      refresh_hint: "exams",
    };
  }

  if (actionType === "optimize_database") {
    const delRes = await sql`
      DELETE FROM portal_copilot_undo_snapshots
      WHERE school_id = ${actor.schoolId}::uuid AND expires_at < NOW()
      RETURNING id
    `;
    await h.audit("Ran Cloud Portal maintenance & snapshot cleanup");
    return {
      ok: true,
      expired_snapshots_cleaned: delRes.length,
      message: `Cloud Portal storage verified and ${delRes.length} expired snapshot(s) cleaned.`,
      refresh_hint: "settings",
    };
  }

  if (actionType === "grant_ce_teacher_access") {
    if (undo) {
      verify();
      const prev = undoPayload.prev as Record<string, any> | null;
      const syncUid = String(undoPayload.sync_uid || "").trim();
      if (prev && prev.permission_level) {
        await sql`
          UPDATE portal_ce_teacher_permissions
          SET permission_level = ${String(prev.permission_level)}, deleted_at = NULL, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND sync_uid = ${syncUid}
        `;
      } else if (syncUid) {
        await sql`
          UPDATE portal_ce_teacher_permissions
          SET deleted_at = NOW(), updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND sync_uid = ${syncUid}
        `;
      }
      await h.audit(`Undid Common Entrance teacher access grant (${syncUid})`);
      return { ok: true, undone: true, message: "Reverted Common Entrance teacher access grant.", refresh_hint: "common_entrance" };
    }

    const teacher = await resolvePortalTeacher(actor.schoolId, h, params.teacher_id, params.teacher_name, "teacher");
    const tid = Number(teacher.local_id);
    const tName = String(teacher.full_name || teacher.username || `Teacher #${tid}`);
    const level = String(params.permission_level || "").trim().toLowerCase() as CePermissionLevel;
    if (!["questions_only", "exam_manager", "full_access"].includes(level)) {
      throw new h.BadRequestError("permission_level must be 'questions_only', 'exam_manager', or 'full_access'.");
    }
    let ceExamId: number | null = null;
    let ceExamName = "All Common Entrance Exams";
    if (params.ce_exam_id || params.ce_exam_name) {
      const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id, params.ce_exam_name, false);
      ceExamId = Number(ce.local_id);
      ceExamName = String(ce.name || `CE Exam #${ceExamId}`);
    }
    const scopeKey = ceExamId != null ? ceExamId : 0;
    const syncUid = `ceperm:t${tid}:e${ceExamId != null ? ceExamId : "all"}`;
    const prevRows = (await sql`
      SELECT id, sync_uid, permission_level, deleted_at
      FROM portal_ce_teacher_permissions
      WHERE school_id = ${actor.schoolId}::uuid
        AND teacher_local_id = ${tid}
        AND COALESCE(ce_exam_local_id, 0) = ${scopeKey}
      LIMIT 1
    `) as Array<Record<string, any>>;
    const prevActive = prevRows.length && !prevRows[0].deleted_at ? { permission_level: prevRows[0].permission_level } : null;

    if (prevRows.length) {
      await sql`
        UPDATE portal_ce_teacher_permissions
        SET sync_uid = ${syncUid}, permission_level = ${level}, granted_by = ${actor.username || "Admin"}, deleted_at = NULL, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND id = ${Number(prevRows[0].id)}
      `;
    } else {
      await sql`
        INSERT INTO portal_ce_teacher_permissions (
          school_id, sync_uid, teacher_local_id, permission_level, ce_exam_local_id, granted_by, deleted_at, created_at, updated_at
        ) VALUES (
          ${actor.schoolId}::uuid, ${syncUid}, ${tid}, ${level}, ${ceExamId}, ${actor.username || "Admin"}, NULL, NOW(), NOW()
        )
        ON CONFLICT (school_id, sync_uid) DO UPDATE SET
          permission_level = EXCLUDED.permission_level,
          granted_by = EXCLUDED.granted_by,
          deleted_at = NULL,
          updated_at = NOW()
      `;
    }
    await h.audit(`Granted Common Entrance '${level}' to '${tName}' (${ceExamName})`);
    return {
      ok: true,
      teacher_id: tid,
      teacher_name: tName,
      ce_exam_id: ceExamId,
      ce_exam_name: ceExamName,
      permission_level: level,
      message: `Granted ${tName} '${level}' access on ${ceExamName}.`,
      undo_payload: sign({ sync_uid: syncUid, prev: prevActive }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "revoke_ce_teacher_access") {
    if (undo) {
      verify();
      const restored = Array.isArray(undoPayload.revoked) ? (undoPayload.revoked as Array<Record<string, any>>) : [];
      for (const item of restored) {
        await sql`
          UPDATE portal_ce_teacher_permissions
          SET deleted_at = NULL, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND sync_uid = ${String(item.sync_uid)}
        `;
      }
      await h.audit(`Restored ${restored.length} revoked Common Entrance teacher grant(s)`);
      return {
        ok: true,
        undone: true,
        restored_count: restored.length,
        message: `Restored ${restored.length} Common Entrance teacher access grant(s).`,
        refresh_hint: "common_entrance",
      };
    }

    let targets: Array<Record<string, any>> = [];
    if (params.permission_id) {
      const pid = h.requirePositiveInt(params.permission_id, "permission_id");
      targets = (await sql`
        SELECT id, sync_uid, teacher_local_id, ce_exam_local_id, permission_level
        FROM portal_ce_teacher_permissions
        WHERE school_id = ${actor.schoolId}::uuid AND id = ${pid} AND deleted_at IS NULL
      `) as Array<Record<string, any>>;
    } else {
      const teacher = await resolvePortalTeacher(actor.schoolId, h, params.teacher_id, params.teacher_name, "teacher");
      const tid = Number(teacher.local_id);
      if (h.parseBool(params.revoke_all, false)) {
        targets = (await sql`
          SELECT id, sync_uid, teacher_local_id, ce_exam_local_id, permission_level
          FROM portal_ce_teacher_permissions
          WHERE school_id = ${actor.schoolId}::uuid AND teacher_local_id = ${tid} AND deleted_at IS NULL
        `) as Array<Record<string, any>>;
      } else {
        let ceExamId: number | null = null;
        if (params.ce_exam_id || params.ce_exam_name) {
          const ce = await resolvePortalCeExam(actor.schoolId, h, params.ce_exam_id, params.ce_exam_name, false);
          ceExamId = Number(ce.local_id);
        }
        const scopeKey = ceExamId != null ? ceExamId : 0;
        targets = (await sql`
          SELECT id, sync_uid, teacher_local_id, ce_exam_local_id, permission_level
          FROM portal_ce_teacher_permissions
          WHERE school_id = ${actor.schoolId}::uuid
            AND teacher_local_id = ${tid}
            AND COALESCE(ce_exam_local_id, 0) = ${scopeKey}
            AND deleted_at IS NULL
        `) as Array<Record<string, any>>;
      }
    }
    if (!targets.length) throw new h.BadRequestError("No active Common Entrance teacher permission grant matched.");
    for (const row of targets) {
      await sql`
        UPDATE portal_ce_teacher_permissions
        SET deleted_at = NOW(), updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND id = ${Number(row.id)}
      `;
    }
    await h.audit(`Revoked ${targets.length} Common Entrance teacher permission grant(s)`);
    return {
      ok: true,
      revoked_count: targets.length,
      message: `Revoked ${targets.length} Common Entrance teacher permission grant(s).`,
      undo_payload: sign({
        revoked: targets.map((r) => ({ sync_uid: String(r.sync_uid), permission_level: String(r.permission_level) })),
      }),
      refresh_hint: "common_entrance",
    };
  }

  if (actionType === "set_teacher_student_registration_mode") {
    if (undo) {
      verify();
      const prevMode = String(undoPayload.prev_mode || "disabled");
      await sql`
        INSERT INTO portal_school_settings (school_id, teacher_student_registration_mode, updated_at)
        VALUES (${actor.schoolId}::uuid, ${prevMode}, NOW())
        ON CONFLICT (school_id) DO UPDATE SET
          teacher_student_registration_mode = EXCLUDED.teacher_student_registration_mode,
          updated_at = NOW()
      `;
      await h.audit(`Restored teacher student registration mode to '${prevMode}'`);
      return { ok: true, undone: true, mode: prevMode, message: `Restored teacher student registration mode to '${prevMode}'.`, refresh_hint: "settings" };
    }
    const mode = String(params.mode || "").trim().toLowerCase();
    if (!["disabled", "pending_approval", "direct_approve"].includes(mode)) {
      throw new h.BadRequestError("mode must be 'disabled', 'pending_approval', or 'direct_approve'.");
    }
    const curRows = (await sql`
      SELECT teacher_student_registration_mode FROM portal_school_settings WHERE school_id = ${actor.schoolId}::uuid LIMIT 1
    `) as Array<Record<string, any>>;
    const prevMode = String(curRows[0]?.teacher_student_registration_mode || "disabled");
    await sql`
      INSERT INTO portal_school_settings (school_id, teacher_student_registration_mode, updated_at)
      VALUES (${actor.schoolId}::uuid, ${mode}, NOW())
      ON CONFLICT (school_id) DO UPDATE SET
        teacher_student_registration_mode = EXCLUDED.teacher_student_registration_mode,
        updated_at = NOW()
    `;
    await h.audit(`Set teacher student registration mode to '${mode}'`);
    return {
      ok: true,
      mode,
      previous_mode: prevMode,
      message: `Set teacher student registration policy to '${mode}'.`,
      undo_payload: sign({ prev_mode: prevMode }),
      refresh_hint: "settings",
    };
  }

  if (actionType === "manage_exam_collaborators") {
    if (undo) {
      verify();
      const syncUid = String(undoPayload.sync_uid || "").trim();
      const prevRole = undoPayload.prev_role ? String(undoPayload.prev_role) : null;
      if (prevRole) {
        await sql`
          UPDATE portal_exam_collaborators
          SET access_role = ${prevRole}, deleted_at = NULL, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND sync_uid = ${syncUid}
        `;
      } else {
        await sql`
          UPDATE portal_exam_collaborators
          SET deleted_at = NOW(), updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND sync_uid = ${syncUid}
        `;
      }
      await h.audit(`Undid exam collaborator update (${syncUid})`);
      return { ok: true, undone: true, message: "Reverted exam collaborator change.", refresh_hint: "exams" };
    }

    const op = String(params.operation || "add").trim().toLowerCase();
    if (!["add", "update", "remove"].includes(op)) {
      throw new h.BadRequestError("operation must be 'add', 'update', or 'remove'.");
    }
    const ex = await h.resolvePortalExamForActor(actor, params.exam_id, params.exam_name);
    const eid = Number(ex.local_id);
    const teacher = await resolvePortalTeacher(actor.schoolId, h, params.teacher_id, params.teacher_name, "teacher");
    const tid = Number(teacher.local_id);
    const tName = String(teacher.full_name || teacher.username || `Teacher #${tid}`);
    if (ex.teacher_local_id != null && Number(ex.teacher_local_id) === tid && op !== "remove") {
      throw new h.BadRequestError(`${tName} is already the primary owner of '${ex.name}'.`);
    }
    const prevRows = (await sql`
      SELECT id, sync_uid, access_role, deleted_at
      FROM portal_exam_collaborators
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND teacher_local_id = ${tid}
      LIMIT 1
    `) as Array<Record<string, any>>;
    const prevRole = prevRows.length && !prevRows[0].deleted_at ? String(prevRows[0].access_role) : null;
    const syncUid = `collab:e${eid}:t${tid}`;

    if (op === "remove") {
      if (!prevRole) throw new h.BadRequestError(`${tName} is not an active collaborator on '${ex.name}'.`);
      await sql`
        UPDATE portal_exam_collaborators
        SET sync_uid = ${syncUid}, deleted_at = NOW(), updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND id = ${Number(prevRows[0].id)}
      `;
      await h.audit(`Removed collaborator '${tName}' from exam '${ex.name}'`);
      return {
        ok: true,
        exam_id: eid,
        teacher_id: tid,
        message: `Removed ${tName} from '${ex.name}'.`,
        undo_payload: sign({ sync_uid: syncUid, prev_role: prevRole }),
        refresh_hint: "exams",
      };
    }

    const roleVal = String(params.access_role || "co_teacher").trim().toLowerCase();
    if (!["co_teacher", "editor"].includes(roleVal)) {
      throw new h.BadRequestError("access_role must be 'co_teacher' or 'editor'.");
    }
    if (prevRows.length) {
      await sql`
        UPDATE portal_exam_collaborators
        SET sync_uid = ${syncUid}, access_role = ${roleVal}, granted_by = ${actor.username || "Admin"}, deleted_at = NULL, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND id = ${Number(prevRows[0].id)}
      `;
    } else {
      await sql`
        INSERT INTO portal_exam_collaborators (
          school_id, sync_uid, exam_local_id, teacher_local_id, access_role, granted_by, deleted_at, created_at, updated_at
        ) VALUES (
          ${actor.schoolId}::uuid, ${syncUid}, ${eid}, ${tid}, ${roleVal}, ${actor.username || "Admin"}, NULL, NOW(), NOW()
        )
        ON CONFLICT (school_id, exam_local_id, teacher_local_id) DO UPDATE SET
          sync_uid = EXCLUDED.sync_uid,
          access_role = EXCLUDED.access_role,
          granted_by = EXCLUDED.granted_by,
          deleted_at = NULL,
          updated_at = NOW()
      `;
    }
    await h.audit(`Assigned '${tName}' as '${roleVal}' on exam '${ex.name}'`);
    return {
      ok: true,
      exam_id: eid,
      teacher_id: tid,
      access_role: roleVal,
      message: `Assigned ${tName} as ${roleVal} on '${ex.name}'.`,
      undo_payload: sign({ sync_uid: syncUid, prev_role: prevRole }),
      refresh_hint: "exams",
    };
  }

  if (actionType === "manage_school_subjects") {
    if (undo) {
      verify();
      const opUndo = String(undoPayload.op || "");
      if (opUndo === "add") {
        const lid = h.requirePositiveInt(undoPayload.local_id, "local_id");
        await sql`
          UPDATE portal_subjects SET deleted_at = NOW(), active = FALSE, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${lid}
        `;
      } else if (opUndo === "update" || opUndo === "archive") {
        const prev = (undoPayload.prev || {}) as Record<string, any>;
        const lid = h.requirePositiveInt(prev.local_id, "local_id");
        await sql`
          UPDATE portal_subjects
          SET name = ${String(prev.name)}, code = ${String(prev.code || "")}, department = ${String(prev.department || "General")},
              active = ${Boolean(prev.active)}, deleted_at = NULL, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${lid}
        `;
        if (prev.name && undoPayload.new_name && prev.name !== undoPayload.new_name) {
          await sql`
            UPDATE portal_exams
            SET subject_tag = ${String(prev.name)}, created_online = TRUE, updated_at = NOW()
            WHERE school_id = ${actor.schoolId}::uuid AND subject_local_id = ${lid}
          `;
        }
      } else if (opUndo === "merge") {
        const src = (undoPayload.source || {}) as Record<string, any>;
        const movedIds = Array.isArray(undoPayload.moved_exam_ids) ? undoPayload.moved_exam_ids.map(Number) : [];
        if (src.local_id) {
          await sql`
            UPDATE portal_subjects
            SET active = TRUE, deleted_at = NULL, updated_at = NOW()
            WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${Number(src.local_id)}
          `;
        }
        if (movedIds.length && src.name) {
          await sql`
            UPDATE portal_exams
            SET subject_local_id = ${Number(src.local_id)}, subject_tag = ${String(src.name)}, created_online = TRUE, updated_at = NOW()
            WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${movedIds}::int[])
          `;
        }
      } else if (opUndo === "seed_standard") {
        const addedIds = Array.isArray(undoPayload.added_ids) ? undoPayload.added_ids.map(Number) : [];
        if (addedIds.length) {
          await sql`
            UPDATE portal_subjects SET deleted_at = NOW(), active = FALSE, updated_at = NOW()
            WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${addedIds}::int[])
          `;
        }
      }
      await h.audit(`Undid subject catalog operation '${opUndo}'`);
      return { ok: true, undone: true, message: "Reverted school subject catalog change.", refresh_hint: "settings" };
    }

    const op = String(params.operation || "").trim().toLowerCase();
    const allSubjs = await listPortalSubjects(actor.schoolId, true, true);

    if (op === "seed_standard") {
      const existingNames = new Set(allSubjs.map((s) => s.name.toLowerCase()));
      const maxRow = await sql`
        SELECT GREATEST(500000, COALESCE(MAX(local_id), 500000))::int AS m FROM portal_subjects WHERE school_id = ${actor.schoolId}::uuid
      `;
      let nextId = Number(maxRow[0]?.m || 500000);
      let ord = allSubjs.length + 1;
      const addedIds: number[] = [];
      for (const [sname, scode, sdept] of STANDARD_SCHOOL_SUBJECTS) {
        if (existingNames.has(sname.toLowerCase())) continue;
        nextId += 1;
        const uid = slugSubjectUid(sname);
        await sql`
          INSERT INTO portal_subjects (
            school_id, local_id, sync_uid, name, code, department, active, display_order, deleted_at, created_at, updated_at
          ) VALUES (
            ${actor.schoolId}::uuid, ${nextId}, ${uid}, ${sname}, ${scode}, ${sdept}, TRUE, ${ord}, NULL, NOW(), NOW()
          )
          ON CONFLICT (school_id, sync_uid) DO UPDATE SET active = TRUE, deleted_at = NULL, updated_at = NOW()
        `;
        addedIds.push(nextId);
        existingNames.add(sname.toLowerCase());
        ord += 1;
      }
      await h.audit(`Seeded ${addedIds.length} standard school subject(s)`);
      return {
        ok: true,
        added: addedIds.length,
        message: `Added ${addedIds.length} standard school subject(s) to the catalog.`,
        undo_payload: sign({ op: "seed_standard", added_ids: addedIds }),
        refresh_hint: "settings",
      };
    }

    if (op === "add") {
      const cleanName = String(params.name || "").replace(/\s+/g, " ").trim().slice(0, 80);
      if (cleanName.length < 2) throw new h.BadRequestError("Subject name must be at least 2 characters.");
      if (allSubjs.some((s) => s.name.toLowerCase() === cleanName.toLowerCase())) {
        throw new h.BadRequestError(`Subject '${cleanName}' already exists.`);
      }
      const code = normalizeSubjectCode(params.code, cleanName);
      const dept = normalizeDepartment(params.department);
      const maxRow = await sql`
        SELECT GREATEST(500000, COALESCE(MAX(local_id), 500000))::int AS m FROM portal_subjects WHERE school_id = ${actor.schoolId}::uuid
      `;
      const nextId = Number(maxRow[0]?.m || 500000) + 1;
      const baseUid = slugSubjectUid(cleanName);
      const uidTaken = await sql`
        SELECT 1 FROM portal_subjects
        WHERE school_id = ${actor.schoolId}::uuid AND sync_uid = ${baseUid} AND deleted_at IS NULL
        LIMIT 1
      `;
      const uid = uidTaken.length ? `${baseUid}-${nextId}` : baseUid;
      await sql`
        INSERT INTO portal_subjects (
          school_id, local_id, sync_uid, name, code, department, active, display_order, deleted_at, created_at, updated_at
        ) VALUES (
          ${actor.schoolId}::uuid, ${nextId}, ${uid}, ${cleanName}, ${code}, ${dept}, TRUE, ${allSubjs.length + 1}, NULL, NOW(), NOW()
        )
        ON CONFLICT (school_id, sync_uid) DO UPDATE SET
          name = EXCLUDED.name,
          code = EXCLUDED.code,
          department = EXCLUDED.department,
          active = TRUE,
          deleted_at = NULL,
          updated_at = NOW()
      `;
      await h.audit(`Added subject '${cleanName}' (${code}, ${dept})`);
      return {
        ok: true,
        subject_id: nextId,
        name: cleanName,
        code,
        department: dept,
        message: `Added subject '${cleanName}' (${code}, ${dept}) to the school catalog.`,
        undo_payload: sign({ op: "add", local_id: nextId }),
        refresh_hint: "settings",
      };
    }

    if (op === "update" || op === "archive") {
      const findRef = (idVal: unknown, nameVal: unknown) => {
        if (idVal) return allSubjs.find((s) => s.local_id === Number(idVal));
        const q = String(nameVal || "").trim().toLowerCase();
        return allSubjs.find((s) => s.name.toLowerCase() === q || s.code.toLowerCase() === q);
      };
      const target = findRef(params.subject_id, params.name);
      if (!target) throw new h.BadRequestError("Subject not found in catalog.");
      const nextName = params.new_name ? String(params.new_name).replace(/\s+/g, " ").trim().slice(0, 80) : target.name;
      if (nextName.length < 2) throw new h.BadRequestError("Subject name must be at least 2 characters.");
      if (
        nextName.toLowerCase() !== target.name.toLowerCase() &&
        allSubjs.some((s) => s.local_id !== target.local_id && s.name.toLowerCase() === nextName.toLowerCase())
      ) {
        throw new h.BadRequestError(`Another subject named '${nextName}' already exists.`);
      }
      const nextCode = params.code !== undefined ? normalizeSubjectCode(params.code, nextName) : target.code;
      const nextDept = params.department !== undefined ? normalizeDepartment(params.department) : target.department;
      const nextActive = op === "archive" ? false : params.active !== undefined ? h.parseBool(params.active, target.active) : target.active;

      await sql`
        UPDATE portal_subjects
        SET name = ${nextName}, code = ${nextCode}, department = ${nextDept}, active = ${nextActive}, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${target.local_id}
      `;
      if (nextName !== target.name) {
        await sql`
          UPDATE portal_exams
          SET subject_tag = ${nextName}, created_online = TRUE, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid
            AND (subject_local_id = ${target.local_id} OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(${target.name}))
        `;
      }
      await h.audit(`${op === "archive" ? "Archived" : "Updated"} subject '${target.name}' -> '${nextName}'`);
      return {
        ok: true,
        subject_id: target.local_id,
        name: nextName,
        code: nextCode,
        department: nextDept,
        active: nextActive,
        message: op === "archive" ? `Archived subject '${target.name}'.` : `Updated subject '${nextName}' (${nextCode}, ${nextDept}).`,
        undo_payload: sign({ op, prev: target, new_name: nextName }),
        refresh_hint: "settings",
      };
    }

    if (op === "merge") {
      const findRef = (idVal: unknown, nameVal: unknown) => {
        if (idVal) return allSubjs.find((s) => s.local_id === Number(idVal));
        const q = String(nameVal || "").trim().toLowerCase();
        return allSubjs.find((s) => s.name.toLowerCase() === q || s.code.toLowerCase() === q);
      };
      const src = findRef(params.source_subject_id, params.source_name);
      const dst = findRef(params.target_subject_id, params.target_name);
      if (!src || !dst) throw new h.BadRequestError("Both source and target subjects must exist in the catalog.");
      if (src.local_id === dst.local_id) throw new h.BadRequestError("Source and target subjects must be different.");
      const movedRows = (await sql`
        SELECT local_id FROM portal_exams
        WHERE school_id = ${actor.schoolId}::uuid
          AND (subject_local_id = ${src.local_id} OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(${src.name}))
      `) as Array<Record<string, any>>;
      const movedIds = movedRows.map((r) => Number(r.local_id));
      if (movedIds.length) {
        await sql`
          UPDATE portal_exams
          SET subject_local_id = ${dst.local_id}, subject_tag = ${dst.name}, created_online = TRUE, updated_at = NOW()
          WHERE school_id = ${actor.schoolId}::uuid AND local_id = ANY(${movedIds}::int[])
        `;
      }
      await sql`
        UPDATE portal_subjects SET active = FALSE, updated_at = NOW()
        WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${src.local_id}
      `;
      await h.audit(`Merged subject '${src.name}' into '${dst.name}' (${movedIds.length} exam(s) moved)`);
      return {
        ok: true,
        moved_exams: movedIds.length,
        source_name: src.name,
        target_name: dst.name,
        message: `Merged '${src.name}' into '${dst.name}' and updated ${movedIds.length} exam(s).`,
        undo_payload: sign({ op: "merge", source: src, moved_exam_ids: movedIds }),
        refresh_hint: "settings",
      };
    }

    throw new h.BadRequestError("Unsupported manage_school_subjects operation.");
  }

  return null;
}
