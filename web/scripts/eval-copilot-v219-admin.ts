/**
 * CogniTara Copilot v2.19.0 TypeScript TDD Evaluation Harness — Executive Admin Copilot & Online CE Parity.
 * Run from `web/` cwd: npx tsx scripts/eval-copilot-v219-admin.ts
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  READ_TOOL_SCHEMAS,
  WRITE_ACTION_SCHEMAS,
  buildGeminiToolDeclarations,
  detectAdminRegularExamAuthoringRequest,
  normalizeFollowupsV2,
} from "../lib/copilot-schemas";
import { buildDeterministicWelcome } from "../lib/copilot-welcome";
import { buildPortalVisualBlocksFromObservations } from "../lib/copilot-edtech";
import { ensurePortalCeSchema } from "../lib/portal-schema";

async function main() {
  // 1. Strict Admin vs Teacher authoring separation in TS schemas
  const regularAuthoring = [
    "create_exam",
    "duplicate_exam",
    "add_exam_section",
    "rename_exam_section",
    "update_exam_section",
    "delete_exam_section",
    "toggle_section_active",
    "insert_questions_to_exam",
    "bulk_edit_exam_questions",
    "create_question_group",
    "move_questions_between_sections",
    "delete_exam_questions",
    "attach_question_diagram",
  ] as const;

  for (const act of regularAuthoring) {
    const schema = WRITE_ACTION_SCHEMAS[act];
    assert.ok(schema, `Missing ${act} in TS WRITE_ACTION_SCHEMAS`);
    assert.ok(schema.roles.includes("teacher"), `Teacher must retain ${act}`);
    assert.ok(!schema.roles.includes("admin"), `Admin must NOT have regular exam authoring action ${act}`);
  }

  // 2. Online Admin tool declarations include full CE + Executive Admin tools
  const adminDecls = buildGeminiToolDeclarations("admin", "online");
  const declNames = new Set(adminDecls.map((d) => d.name));
  for (const requiredRead of [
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
  ]) {
    assert.ok(declNames.has(requiredRead), `Online Admin missing read tool ${requiredRead}`);
    assert.ok(READ_TOOL_SCHEMAS[requiredRead], `Missing READ_TOOL_SCHEMAS[${requiredRead}]`);
  }

  const stageDecl = adminDecls.find((d) => d.name === "stage_action") as Record<string, any> | undefined;
  assert.ok(stageDecl, "Missing stage_action declaration");
  const stageEnum = new Set<string>(stageDecl.parameters.properties.action_type.enum || []);
  for (const requiredWrite of [
    "create_ce_exam",
    "update_ce_exam",
    "toggle_ce_exam_active",
    "delete_ce_exam",
    "add_ce_section",
    "rename_ce_section",
    "update_ce_section",
    "delete_ce_section",
    "toggle_ce_section_active",
    "validate_or_insert_ce_questions",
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
  ].filter((x) => x !== "validate_or_insert_ce_questions")) {
    assert.ok(stageEnum.has(requiredWrite), `Online Admin stage_action missing ${requiredWrite}`);
  }
  assert.ok(WRITE_ACTION_SCHEMAS.insert_ce_questions, "Missing insert_ce_questions in WRITE_ACTION_SCHEMAS");

  // 3. detectAdminRegularExamAuthoringRequest guard
  const regExams = [{ id: 20, name: "SS 1 Physics Midterm" }];
  const ceExams = [{ id: 1, name: "2026 JSS 1 Common Entrance" }];
  const blocked1 = detectAdminRegularExamAuthoringRequest("Create a new Chemistry exam for SS 2", regExams, ceExams);
  assert.ok(blocked1 && blocked1.includes("Common Entrance"), "Expected regular exam creation refusal for Admin");
  const blocked2 = detectAdminRegularExamAuthoringRequest("Add 5 questions to SS 1 Physics Midterm", regExams, ceExams);
  assert.ok(blocked2 && blocked2.includes("Common Entrance"), "Expected regular exam question addition refusal for Admin");
  for (const regPrompt of [
    "Create a regular SS 2 Physics Midterm exam",
    "Create a JSS 1 Basic Science First Term exam",
    "Set up a Grade 10 Biology Mock quiz",
  ]) {
    const blockedMulti = detectAdminRegularExamAuthoringRequest(regPrompt, regExams, ceExams);
    assert.ok(blockedMulti && blockedMulti.includes("Common Entrance"), `Expected regular exam creation refusal for: ${regPrompt}`);
  }
  assert.equal(
    detectAdminRegularExamAuthoringRequest("Create a new Common Entrance exam for JSS 1", regExams, ceExams),
    null
  );
  assert.equal(
    detectAdminRegularExamAuthoringRequest("Deactivate SS 1 Physics Midterm", regExams, ceExams),
    null
  );

  // 4. Admin welcome starters & follow-ups have ZERO Teacher bleed-through
  const welcome = buildDeterministicWelcome({
    role: "admin",
    display_name: "Principal",
    local_hour: 9,
    time_bucket: "morning",
    page_type: "dashboard",
    current_exam_name: "",
    subjects: ["Physics", "Chemistry"],
    assigned_classes: ["SS 1", "JSS 1"],
    total_exams: 3,
    active_exams: 1,
    active_exam_names: ["SS 1 Physics Midterm"],
    empty_exams: ["Empty JSS 1 Civic"],
    live_attempts_count: 0,
    paused_attempts_count: 0,
    unreleased_exams: ["SS 1 Physics Midterm"],
    pending_approvals_count: 2,
    recent_thread_titles: [],
  });
  const starterDump = welcome.starters.map((s) => `${s.label} :: ${s.prompt}`).join(" | ").toLowerCase();
  assert.ok(!starterDump.includes("draft ss 1"), `Leaked teacher starter in Admin welcome: ${starterDump}`);
  assert.ok(!starterDump.includes("create exam for"), `Leaked create exam starter in Admin welcome: ${starterDump}`);
  assert.ok(!starterDump.includes("add questions to empty jss 1 civic"), `Leaked regular exam authoring starter: ${starterDump}`);

  const fup = normalizeFollowupsV2({
    role: "admin",
    followupMode: "cards",
    rawFollowups: [
      { label: "Draft report-card remarks", prompt: "Draft report-card remarks for SS 1" },
      { label: "Generate 10 questions for SS 1 Physics Midterm", prompt: "Generate 10 multiple-choice questions for SS 1 Physics Midterm" },
    ],
    pageContext: { exam_name: "SS 1 Physics Midterm" },
    toolTrace: [{ tool: "get_exam_results_summary" }],
  });
  const fupDump = fup.followups.map((x) => `${x.label} :: ${x.prompt}`).join(" | ").toLowerCase();
  assert.ok(!fupDump.includes("report-card"), `Leaked teacher remarks follow-up: ${fupDump}`);
  assert.ok(!fupDump.includes("generate 10 multiple-choice questions for ss 1 physics"), `Leaked regular exam authoring follow-up: ${fupDump}`);

  // 5. Visual blocks for simulate_ce_admissions & run_school_operations_audit
  const vis = buildPortalVisualBlocksFromObservations([
    {
      tool: "simulate_ce_admissions",
      result: {
        ok: true,
        ce_exam_name: "2026 JSS 1 Common Entrance",
        cutoff_pct: 60,
        total_completed: 10,
        qualified_count: 6,
        pass_rate_pct: 60,
        borderline_count: 2,
        cutoff_comparison: [
          { cutoff_pct: 50, qualified_count: 8 },
          { cutoff_pct: 60, qualified_count: 6 },
          { cutoff_pct: 70, qualified_count: 3 },
        ],
      },
    },
    {
      tool: "run_school_operations_audit",
      result: {
        ok: true,
        health_score: 82,
        ready: true,
        checks: [
          { ok: true, label: "All active exams have questions" },
          { ok: false, label: "1 pending student registration" },
        ],
      },
    },
  ]);
  assert.ok(vis.some((b) => b.type === "kpi_strip"), "Expected KPI strip for simulate_ce_admissions");
  assert.ok(vis.some((b) => b.type === "readiness_ring"), "Expected readiness ring for run_school_operations_audit");

  // 6. Online Portal schema & Common Entrance page + API existence + /api/v1/portal/exams Admin POST block
  assert.equal(typeof ensurePortalCeSchema, "function", "ensurePortalCeSchema must be exported");
  const webRoot = path.resolve(__dirname, "..");
  assert.ok(fs.existsSync(path.join(webRoot, "app/p-host/admin/common-entrance/page.tsx")), "Missing Online /admin/common-entrance page");
  assert.ok(fs.existsSync(path.join(webRoot, "app/api/v1/portal/common-entrance/route.ts")), "Missing Online /api/v1/portal/common-entrance route");
  const examsRouteSrc = fs.readFileSync(path.join(webRoot, "app/api/v1/portal/exams/route.ts"), "utf8");
  assert.ok(examsRouteSrc.includes("Administrators cannot create"), "Online /api/v1/portal/exams POST must block Admin regular exam creation");

  // 7. Online runtime: executePortalWriteAction blocks Admin regular exam creation, allows CE Quick-Forms & $prev_ce_exam plans
  const { executePortalWriteAction, CopilotForbiddenError, CopilotBadRequestError } = await import("../lib/copilot-tools");
  const { buildPortalInputCardForAction, buildPostConfirmFollowups, validatePortalStagedPlan } = await import("../lib/copilot-tools-v2");
  const { buildCopilotSystemPrompt } = await import("../lib/copilot-agent-prompt");
  const { runPortalAgentCopilot } = await import("../lib/ai-agent-copilot");

  const adminActor = {
    schoolId: "00000000-0000-0000-0000-000000000001",
    role: "admin" as const,
    localId: 1,
    username: "principal",
    displayName: "Principal",
  };

  await assert.rejects(
    () => executePortalWriteAction(adminActor, "create_exam", { name: "SS 1 Chem", class_name: "SS 1" }),
    (err: any) => err instanceof CopilotForbiddenError && /common entrance/i.test(String(err.message)),
    "executePortalWriteAction must reject create_exam for admin with Common Entrance explanation"
  );
  await assert.rejects(
    () => executePortalWriteAction(adminActor, "insert_questions_to_exam", { exam_id: 1, questions: [] }),
    (err: any) => err instanceof CopilotForbiddenError && /common entrance/i.test(String(err.message)),
    "executePortalWriteAction must reject insert_questions_to_exam for admin"
  );

  const mockHelpers: any = {
    getAccessibleExams: async () => [],
    getAccessibleStudents: async () => [],
    getTeacherAssignedClasses: async () => [],
    resolvePortalExamForActor: async () => ({ local_id: 1, name: "Mock" }),
    audit: async () => {},
    parseBool: (v: unknown, d = false) => (typeof v === "boolean" ? v : d),
    requirePositiveInt: (v: unknown) => Number(v),
    requireUuid: (v: unknown) => String(v),
    safeRelativeHref: (v: unknown) => String(v || ""),
    getUndoSecret: () => Buffer.from("test-secret-32-bytes-minimum-key!"),
    ForbiddenError: CopilotForbiddenError,
    BadRequestError: CopilotBadRequestError,
  };

  const ceCard = await buildPortalInputCardForAction(
    adminActor,
    "create_ce_exam",
    {},
    mockHelpers,
    { classOptionsOverride: ["JSS 1", "SS 1"] } as any
  );
  assert.ok(ceCard && ceCard.action_type === "create_ce_exam", "Expected Quick-Form input card for create_ce_exam");
  const candCard = await buildPortalInputCardForAction(
    adminActor,
    "register_ce_candidate",
    {},
    mockHelpers,
    { classOptionsOverride: ["JSS 1"] } as any
  );
  assert.ok(candCard && candCard.action_type === "register_ce_candidate", "Expected Quick-Form input card for register_ce_candidate");
  const admCard = await buildPortalInputCardForAction(
    adminActor,
    "create_admin",
    {},
    mockHelpers,
    { classOptionsOverride: ["JSS 1"] } as any
  );
  assert.ok(admCard && admCard.action_type === "create_admin", "Expected Quick-Form input card for create_admin");

  const cePost = buildPostConfirmFollowups("create_ce_exam", { created_exam_name: "2026 JSS 1 Entrance" });
  assert.ok(cePost.length > 0 && cePost.some((f) => /2026 JSS 1 Entrance/i.test(f.prompt)), "Expected CE post-confirm followups");

  const planCard = await validatePortalStagedPlan(
    adminActor,
    {
      title: "Launch Entrance Exam",
      summary: "Create CE exam and add Verbal Reasoning section",
      steps: [
        {
          action_type: "create_ce_exam",
          title: "Create Entrance Exam",
          params: { name: "2026 JSS 1 Entrance", target_class: "JSS 1", duration: 60, pass_mark: 60 },
        },
        {
          action_type: "add_ce_section",
          title: "Add Verbal Reasoning",
          params: { ce_exam_id: "$prev_ce_exam", section_name: "Verbal Reasoning" },
        },
      ],
    },
    mockHelpers
  );
  assert.equal(planCard.steps.length, 2, "Expected 2-step CE plan with $prev_ce_exam");

  // 8. System prompt Rule 6B + accessible_ce_exams in ACTOR_PROFILE
  const sysPrompt = buildCopilotSystemPrompt(
    "admin",
    { platform: "online", route: "/admin/common-entrance" },
    {
      display_name: "Principal",
      school_name: "CogniTara Academy",
      accessible_exams: [{ id: 10, name: "SS 1 Physics", class_name: "SS 1", active: true }],
      accessible_ce_exams: [{ id: 101, name: "2026 JSS 1 Entrance", target_class: "JSS 1", active: true }],
      ce_exam_count: 1,
    },
    "nonce123",
    "native_tools"
  );
  assert.ok(sysPrompt.includes("6B. ADMIN EXAM AUTHORING GOVERNANCE"), "System prompt must include Rule 6B for Admin");
  assert.ok(sysPrompt.includes("accessible_ce_exams"), "System prompt ACTOR_PROFILE must include accessible_ce_exams");

  // 9. runPortalAgentCopilot Path 0B guard & Admin CE question_patch target_exam_kind = "ce_exam"
  const guardEvents: any[] = [];
  for await (const ev of runPortalAgentCopilot({
    actor: adminActor,
    message: "Create a new Chemistry exam for SS 2",
    history: [],
    pageContext: { route: "/admin" },
    pool: [],
    testOverrides: {
      buildActorProfile: async () =>
        ({
          display_name: "Principal",
          username: "principal",
          role: "admin",
          school_name: "CogniTara Academy",
          current_term: "First Term",
          academic_session: "2026/2027",
          assigned_classes: ["JSS 1", "SS 2"],
          form_class: "",
          subjects: ["Chemistry"],
          exam_count: 1,
          active_exam_count: 1,
          pending_approvals_count: 0,
          accessible_exams: [{ id: 10, name: "SS 2 Chemistry", class_name: "SS 2", subject_tag: "Chemistry", active: true, sections: [] }],
          accessible_ce_exams: [{ id: 501, name: "2026 JSS 1 Entrance", target_class: "JSS 1", active: true, sections: [{ id: 601, name: "Mathematics" }] }],
        }) as any,
    },
  })) {
    guardEvents.push(ev);
  }
  const guardDone = guardEvents.find((e) => e.event === "done")?.payload;
  assert.ok(guardDone && guardDone.provider === "rbac_guard", "Expected Path 0B rbac_guard on Admin regular exam creation");
  assert.ok(/common entrance/i.test(String(guardDone.reply_markdown)), "Expected Common Entrance guidance in Path 0B refusal");

  const genEvents: any[] = [];
  for await (const ev of runPortalAgentCopilot({
    actor: adminActor,
    message: "Generate 3 quantitative reasoning questions for 2026 JSS 1 Entrance",
    history: [],
    pageContext: { route: "/admin/common-entrance" },
    pool: [],
    testOverrides: {
      buildActorProfile: async () =>
        ({
          display_name: "Principal",
          username: "principal",
          role: "admin",
          school_name: "CogniTara Academy",
          current_term: "First Term",
          academic_session: "2026/2027",
          assigned_classes: ["JSS 1"],
          form_class: "",
          subjects: [],
          exam_count: 0,
          active_exam_count: 0,
          pending_approvals_count: 0,
          accessible_exams: [],
          accessible_ce_exams: [{ id: 501, name: "2026 JSS 1 Entrance", target_class: "JSS 1", active: true, sections: [{ id: 601, name: "Section A" }] }],
        }) as any,
      runStep: async () => ({
        provider: "gemini" as const,
        provider_label: "",
        model: "mock",
        step: {
          type: "generate_exam_questions" as const,
          topic: "Quantitative Reasoning",
          count: 3,
          exam_name: "2026 JSS 1 Entrance",
        },
      }),
      generateQuestions: async () => ({
        ok: true,
        provider: "gemini" as const,
        model: "mock",
        errors: [],
        questions: [
          {
            section: "Section A",
            question: "What is 15% of 200?",
            option1: "30",
            option2: "25",
            option3: "20",
            option4: "35",
            answer: "A" as const,
            answer_detected: true,
            explanation: "",
            mandatory: false,
          },
        ],
      }),
    },
  })) {
    genEvents.push(ev);
  }
  const genDone = genEvents.find((e) => e.event === "done")?.payload;
  assert.ok(genDone && genDone.question_patch, "Expected question_patch from Admin CE question generation");
  assert.equal(genDone.question_patch.target_exam_kind, "ce_exam", "Admin question_patch must set target_exam_kind='ce_exam'");
  assert.equal(genDone.question_patch.target_exam_id, 501, "Admin question_patch must resolve target_exam_id from accessible_ce_exams");

  // 10. GlobalCopilotDrawer.tsx role-separation & Common Entrance UI checks
  const nodeFs = await import("node:fs/promises");
  const nodePath = await import("node:path");
  const drawerSrc = await nodeFs.readFile(nodePath.join(process.cwd(), "components/portal/GlobalCopilotDrawer.tsx"), "utf8");
  for (const tok of [
    "insert_ce_questions",
    "bulk_edit_ce_questions",
    "accessible_ce_exams",
    "executive_report",
    "/audit-school",
    "/ce",
    "/ce-questions",
    "/cutoff",
    "/new-term",
    "/coverage",
    "/broadsheet",
  ]) {
    assert.ok(drawerSrc.includes(tok), `GlobalCopilotDrawer.tsx missing ${tok}`);
  }
  for (const teacherCmd of ["/blueprint", "/forms", "/remediate", "/brief-parent", "/remarks", "/generate"]) {
    const rx = new RegExp(`cmd:\\s*"${teacherCmd.replace("/", "\\/")}[^\\n]*roles:\\s*\\[([^\\]]+)\\]`);
    const m = drawerSrc.match(rx);
    assert.ok(m, `Expected ${teacherCmd} in GlobalCopilotDrawer.tsx SLASH_COMMANDS`);
    assert.ok(!m![1].includes("admin"), `Teacher slash command ${teacherCmd} must NOT include admin role`);
  }

  console.log("PASS: eval-copilot-v219-admin.ts all checks green!");
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
