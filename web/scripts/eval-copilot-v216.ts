import assert from "node:assert/strict";
import {
  READ_TOOL_SCHEMAS,
  WRITE_ACTION_SCHEMAS,
  buildAppKnowledgeBlock,
  buildOpenAiTools,
  normalizeFollowupsV2,
} from "../lib/copilot-schemas";
import { sanitizeCopilotMarkdown, shouldIncludeExplanations } from "../lib/copilot-agent-prompt";

function testSanitizerAndLinks() {
  const raw = [
    "Action Staged",
    "🛠️ Ready to rename Section A.",
    "Thread title: Rename Section A",
    "Follow-up mode: cards",
    "Cautionary: No",
    "Title: Rename Section A",
    "Details: Rename in place",
    "[Confirm] [Cancel]",
    "[Completed action: create_exam -> Created 'Cognitara']",
    "[Exams Management] /teacher/exams",
    "Check [Results] /teacher/results/42 for ✅ details (score >= 50%, ₦1,500).",
  ].join("\n");
  const cleaned = sanitizeCopilotMarkdown(raw, {
    hasPendingActions: true,
    navigateHrefs: ["/teacher/exams"],
  });
  for (const leaked of [
    "Action Staged",
    "Thread title:",
    "Follow-up mode:",
    "Cautionary:",
    "Title:",
    "Details:",
    "[Confirm]",
    "[Cancel]",
    "[Completed action:",
    "🛠️",
    "✅",
    "/teacher/exams",
  ]) {
    assert.ok(!cleaned.includes(leaked), `Leaked token survived sanitizer: ${leaked} in ${cleaned}`);
  }
  assert.ok(cleaned.includes("[Results](/teacher/results/42)"));
  assert.ok(cleaned.includes("score >= 50%"));
  assert.ok(cleaned.includes("₦1,500"));
  assert.ok(!sanitizeCopilotMarkdown("Calling `edit_exam_questions` now.").includes("edit_exam_questions"));
}

function testSchemasAndRoutes() {
  const kb = buildAppKnowledgeBlock("admin", "offline");
  assert.ok(kb.includes("/admin/school-analytics") && !kb.includes("/admin/school_analytics"));
  assert.ok(kb.includes("/admin/exam_technical_support") && !kb.includes("/admin/technical_support"));
  assert.ok(kb.includes("/admin/logs") && !kb.includes("/admin/audit_logs"));
  assert.ok(kb.includes("/admin/exam_attempts") && kb.includes("/admin/common-entrance"));

  for (const tool of [
    "get_exam_item_doctor",
    "export_exam_paper",
    "save_user_memory",
    "delete_user_memory",
    "list_ce_exams",
    "get_ce_exam_summary",
  ]) {
    assert.ok(tool in READ_TOOL_SCHEMAS, `Missing TS read tool schema: ${tool}`);
  }
  for (const act of [
    "rename_exam_section",
    "update_exam_section",
    "delete_exam_section",
    "bulk_edit_exam_questions",
    "delete_student",
    "delete_teacher",
    "create_ce_exam",
    "toggle_ce_exam_active",
    "rename_ce_section",
  ]) {
    assert.ok(act in WRITE_ACTION_SCHEMAS, `Missing TS write action schema: ${act}`);
  }

  const teacherTools = new Set(buildOpenAiTools("teacher", "offline").map((t: any) => t.function.name));
  assert.ok(!teacherTools.has("list_ce_exams"));
  assert.ok(teacherTools.has("get_exam_item_doctor"));
  assert.ok(teacherTools.has("export_exam_paper"));
  assert.ok(teacherTools.has("save_user_memory"));

  const adminOfflineTools = new Set(buildOpenAiTools("admin", "offline").map((t: any) => t.function.name));
  assert.ok(adminOfflineTools.has("list_ce_exams"));

  const adminOnlineTools = new Set(buildOpenAiTools("admin", "online").map((t: any) => t.function.name));
  assert.ok(!adminOnlineTools.has("list_ce_exams"));
}

function testExplanationsDefaultAndPendingSuppression() {
  assert.equal(shouldIncludeExplanations("Generate 5 Algebra questions", undefined, []), false);
  assert.equal(shouldIncludeExplanations("Generate 5 Algebra questions with explanations", undefined, []), true);
  assert.equal(
    shouldIncludeExplanations("Generate 5 Algebra questions", undefined, [{ content: "Always include explanations" }]),
    true
  );
  assert.equal(
    shouldIncludeExplanations("Generate 5 Algebra questions without explanations", undefined, [
      { content: "Always include explanations" },
    ]),
    false
  );

  const sup = normalizeFollowupsV2({
    role: "teacher",
    followupMode: "yes_no",
    closingQuestion: "Create it?",
    rawFollowups: [{ label: "Yes", prompt: "Yes" }],
    hasPendingCards: true,
  });
  assert.equal(sup.followup_mode, "none");
  assert.equal(sup.followups.length, 0);

  const supStaged = normalizeFollowupsV2({
    role: "teacher",
    followupMode: "cards",
    rawFollowups: [{ label: "Next", prompt: "Next" }],
    stagedActions: [{ action_type: "create_exam", title: "Create Exam" }],
  });
  assert.equal(supStaged.followup_mode, "none");
  assert.equal(supStaged.followups.length, 0);
}

testSanitizerAndLinks();
testSchemasAndRoutes();
testExplanationsDefaultAndPendingSuppression();
console.log("EVAL_COPILOT_V216_CORE_OK");
