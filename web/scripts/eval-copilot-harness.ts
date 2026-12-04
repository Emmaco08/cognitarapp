/**
 * Automated Evaluation & Security Verification Harness for Online Cloud Portal Copilot Harness v2.
 * Run with: npx --prefix web tsx web/scripts/eval-copilot-harness.ts
 */

import assert from "node:assert/strict";
import {
  ADMIN_ONLY_CAPABILITY_SUMMARY,
  READ_TOOL_SCHEMAS,
  WRITE_ACTION_SCHEMAS,
  buildAppKnowledgeBlock,
  buildGeminiToolDeclarations,
  buildOpenAiTools,
  ensureFollowups,
  isEmptyLookupNarration,
} from "../lib/copilot-schemas";
import {
  CopilotForbiddenError,
  PortalActor,
  executePortalWriteAction,
  runPortalReadTool,
  signCopilotUndoPayload,
  validatePortalStagedAction,
  verifyCopilotUndoPayload,
} from "../lib/copilot-tools";

async function runTests() {
  let passed = 0;
  const check = async (name: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
      passed++;
      console.log(`PASS: ${name}`);
    } catch (err: any) {
      console.error(`FAIL: ${name}\n`, err?.stack || err);
      process.exitCode = 1;
    }
  };

  await check("Task 1 TS schemas & role filtering match Python 1-to-1", () => {
    assert.equal(Object.keys(READ_TOOL_SCHEMAS).length, 21);
    assert.equal(Object.keys(WRITE_ACTION_SCHEMAS).length, 32);
    assert.ok(ADMIN_ONLY_CAPABILITY_SUMMARY.length >= 5);
    const tTools = new Set(buildOpenAiTools("teacher").map((t: any) => t.function.name));
    const aTools = new Set(buildOpenAiTools("admin").map((t: any) => t.function.name));
    assert.ok(tTools.has("stage_action") && tTools.has("generate_exam_questions") && tTools.has("finish_response"));
    assert.ok(!tTools.has("list_teachers") && aTools.has("list_teachers"));
    assert.ok(!tTools.has("get_teacher_workload") && aTools.has("get_teacher_workload"));
    assert.ok(buildGeminiToolDeclarations("teacher").some((d: any) => d.name === "stage_action"));
    const kb = buildAppKnowledgeBlock("teacher", "online");
    assert.ok(kb.includes("/teacher/exams-management") && !kb.includes("/admin/school-settings") && kb.includes("MUST REFUSE"));
    assert.equal(
      isEmptyLookupNarration("I need to check the live attempts data to see how many students are currently doing exams. Let me fetch that information."),
      true
    );
    assert.equal(isEmptyLookupNarration("There are **0** live attempts right now."), false);
    const fups = ensureFollowups({
      role: "teacher",
      toolTrace: [{ tool: "get_live_attempts" }],
      modelFollowups: ["Approve pending students", "View audit logs", "Show my exams"],
    });
    assert.ok(fups.length >= 2 && fups.length <= 3);
    assert.ok(fups.every((f) => !/pending students|audit logs/i.test(f)));
  });

  const teacher: PortalActor = {
    schoolId: "00000000-0000-0000-0000-000000000001",
    role: "teacher",
    localId: 7,
    username: "makinde",
    displayName: "Mrs Makinde",
  };
  const otherTeacher: PortalActor = { ...teacher, localId: 8, username: "other" };

  await check("Task 3 unified HMAC-SHA256 undo token signs, verifies, and rejects tampering/expiry/cross-actor", () => {
    const signed = signCopilotUndoPayload(teacher, "bulk_toggle_exams", {
      snapshots: [{ exam_id: 100004, prev_active: false }],
    });
    assert.ok(typeof signed.undo_sig === "string" && signed.undo_sig.length === 64);
    verifyCopilotUndoPayload(teacher, "bulk_toggle_exams", signed);

    // Tampered payload rejected
    assert.throws(
      () =>
        verifyCopilotUndoPayload(teacher, "bulk_toggle_exams", {
          ...signed,
          snapshots: [{ exam_id: 999999, prev_active: true }],
        }),
      CopilotForbiddenError
    );

    // Cross-actor reuse rejected
    assert.throws(() => verifyCopilotUndoPayload(otherTeacher, "bulk_toggle_exams", signed), CopilotForbiddenError);

    // Cross-action reuse rejected
    assert.throws(() => verifyCopilotUndoPayload(teacher, "bulk_release_results", signed), CopilotForbiddenError);

    // Expired token rejected
    assert.throws(
      () => verifyCopilotUndoPayload(teacher, "bulk_toggle_exams", { ...signed, undo_exp: 1000 }),
      CopilotForbiddenError
    );
  });

  await check("Task 3 Teacher receives CopilotForbiddenError on all Admin-only read tools and write actions", async () => {
    for (const tool of ["list_teachers", "list_pending_students", "get_audit_logs", "get_teacher_workload"]) {
      await assert.rejects(() => runPortalReadTool(teacher, tool, {}), CopilotForbiddenError);
    }
    for (const action of [
      "deactivate_exam",
      "reactivate_exam",
      "approve_pending_students",
      "reject_pending_student",
      "reset_student_attempt",
      "add_class",
      "delete_class",
      "create_student",
      "update_student",
      "create_teacher",
      "update_teacher",
      "promote_students",
      "update_school_settings",
      "toggle_online_portal",
      "clear_warning_logs",
    ]) {
      await assert.rejects(() => executePortalWriteAction(teacher, action, {}), CopilotForbiddenError);
      await assert.rejects(() => validatePortalStagedAction(teacher, action, {}), CopilotForbiddenError);
    }
    // Teacher blocked from /admin/* navigation
    await assert.rejects(
      () => executePortalWriteAction(teacher, "navigate", { href: "/admin/school-settings" }),
      CopilotForbiddenError
    );
    await assert.rejects(
      () => validatePortalStagedAction(teacher, "navigate", { href: "/admin/teachers" }),
      CopilotForbiddenError
    );
  });

  if (process.exitCode && process.exitCode !== 0) {
    process.exit(process.exitCode);
  }
  console.log(`\nALL ${passed} TS HARNESS CHECKS PASSED`);
}

void runTests();
