/**
 * Checked Action Inventory for CogniTara Copilot V12.
 *
 * Per AUDIT.md ("Preserve these workflows"):
 * Every executable server action in WRITE_ACTION_CATALOG / WRITE_ACTION_SCHEMAS must be
 * explicitly classified with permitted roles, risk tier, approval requirement, output renderer,
 * and undo support. CI fails if an unclassified action is added.
 */

import { WRITE_ACTION_CATALOG } from "./copilot-agent-prompt";
import { WRITE_ACTION_SCHEMAS } from "./copilot-schemas";

export type ActionRenderer = "receipt" | "handover" | "patch" | "plan" | "table" | "printable";
export type ActionRisk = "low" | "medium" | "high";

export interface CheckedActionEntry {
  action_type: string;
  roles: ReadonlyArray<"teacher" | "admin">;
  risk: ActionRisk;
  requires_confirmation: boolean;
  supports_undo: boolean;
  renderer: ActionRenderer;
  uses_protected_handover: boolean;
}

const HANDOVER_ACTIONS = new Set([
  "create_student",
  "create_teacher",
  "teacher_register_student",
  "create_admin",
  "create_ce_candidate",
  "bulk_register_students",
  "update_student",
  "update_teacher",
]);

const PATCH_ACTIONS = new Set([
  "insert_questions_to_exam",
  "insert_ce_questions",
  "bulk_edit_ce_questions",
  "delete_ce_questions",
  "bulk_update_question_difficulty",
  "update_question_fields",
  "delete_exam_questions",
]);

const HIGH_RISK_ACTIONS = new Set([
  "delete_exam",
  "delete_ce_exam",
  "delete_student",
  "delete_teacher",
  "delete_admin",
  "delete_class",
  "reset_student_attempt",
  "force_submit_attempt",
  "promote_students",
  "bulk_promote_class",
  "approve_ce_candidates",
  "reject_ce_candidates",
  "toggle_online_portal",
  "update_school_settings",
  "reassign_teacher_exams",
  "revoke_ce_teacher_access",
]);

const UNDO_SUPPORTED_ACTIONS = new Set([
  "toggle_exam_active",
  "deactivate_exam",
  "reactivate_exam",
  "bulk_deactivate_or_reactivate_exams",
  "toggle_result_release",
  "bulk_release_results",
  "create_exam",
  "duplicate_exam",
  "rename_exam_section",
  "add_exam_section",
  "update_exam_settings",
  "create_student",
  "create_teacher",
  "teacher_register_student",
  "update_student",
  "update_teacher",
  "add_class",
  "toggle_online_portal",
  "create_ce_exam",
  "create_ce_candidate",
  "create_admin",
  "bulk_register_students",
  "insert_questions_to_exam",
  "insert_ce_questions",
  "bulk_update_question_difficulty",
  "approve_pending_students",
  "approve_ce_candidates",
  "reject_ce_candidates",
  "promote_students",
  "bulk_promote_class",
  "reassign_teacher_exams",
]);

export function buildCheckedActionInventory(): {
  entries: CheckedActionEntry[];
  unclassified: string[];
} {
  const allActionIds = new Set<string>([
    ...Object.keys(WRITE_ACTION_CATALOG || {}),
    ...Object.keys(WRITE_ACTION_SCHEMAS || {}),
  ]);

  const entries: CheckedActionEntry[] = [];
  const unclassified: string[] = [];

  for (const id of Array.from(allActionIds).sort()) {
    const schema = WRITE_ACTION_SCHEMAS[id];
    const cat = WRITE_ACTION_CATALOG[id];
    const roles = (schema?.roles || cat?.roles || []) as Array<"teacher" | "admin">;
    if (!roles.length) {
      unclassified.push(id);
      continue;
    }
    const usesHandover = HANDOVER_ACTIONS.has(id);
    const renderer: ActionRenderer = usesHandover
      ? "handover"
      : PATCH_ACTIONS.has(id)
        ? "patch"
        : id === "execute_plan"
          ? "plan"
          : "receipt";
    const risk: ActionRisk = HIGH_RISK_ACTIONS.has(id)
      ? "high"
      : usesHandover || PATCH_ACTIONS.has(id)
        ? "medium"
        : "low";

    entries.push({
      action_type: id,
      roles,
      risk,
      requires_confirmation: id !== "navigate",
      supports_undo: UNDO_SUPPORTED_ACTIONS.has(id),
      renderer,
      uses_protected_handover: usesHandover,
    });
  }

  return { entries, unclassified };
}
