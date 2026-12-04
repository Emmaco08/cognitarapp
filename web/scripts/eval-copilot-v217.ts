/**
 * CogniTara Copilot v2.17.0 TypeScript TDD Evaluation Harness.
 * Run with: npx --prefix web tsx web/scripts/eval-copilot-v217.ts
 */

import assert from "node:assert/strict";
import {
  normalizeFollowupsV2,
  resolveTargetExamFromContext,
} from "../lib/copilot-schemas";
import { sanitizeCopilotMarkdown } from "../lib/copilot-agent-prompt";
import { buildPortalVisualBlocksFromObservations } from "../lib/copilot-edtech";
import { runPortalAgentCopilot } from "../lib/ai-agent-copilot";
import type { PortalActor } from "../lib/copilot-tools";

const teacherActor: PortalActor = {
  schoolId: "00000000-0000-4000-8000-000000000001",
  role: "teacher",
  localId: 1,
  username: "makinde",
  displayName: "Makinde Ade",
};

const fakeProfile = {
  display_name: "Makinde Ade",
  role: "teacher" as const,
  school_name: "Demo School",
  current_term: "First Term",
  academic_session: "2026/2027",
  assigned_classes: ["Grade 11", "Grade 12", "Grade 9"],
  form_class: "Grade 11",
  subjects: ["Chemistry", "Mathematics"],
  exam_count: 2,
  active_exam_count: 1,
  pending_approvals_count: 0,
  accessible_exams: [
    {
      id: 10,
      name: "CHEMISTRY",
      class_name: "Grade 11",
      subject_tag: "Chemistry",
      active: true,
      sections: [{ id: 101, name: "Redox and Electrolysis" }],
    },
    {
      id: 20,
      name: "Testing",
      class_name: "Grade 11",
      subject_tag: "General",
      active: false,
      sections: [{ id: 201, name: "Section A" }],
    },
  ],
};

async function runTask1Checks() {
  // 1. Explicit short exam name 'Testing' beats longer inferred subject 'CHEMISTRY' and wrong explicitExamId
  const r1 = (resolveTargetExamFromContext as any)({
    prompt: "Generate 10 multiple-choice questions for Testing",
    accessibleExams: fakeProfile.accessible_exams,
    explicitExamName: "Testing",
    explicitExamId: 10,
  });
  assert.equal(r1.mode, "existing");
  assert.equal(r1.exam_id, 20, `Expected Testing (20), got ${r1.exam_id} (${r1.exam_name})`);
  assert.equal(r1.exam_name, "Testing");
  assert.equal(r1.section_name, "Section A");
  assert.equal(r1.explicit_match, true);

  // 2. Full stream: generate_exam_questions with subject='Chemistry' and wrong exam_id=10 still targets Testing (20)
  const genEvents: any[] = [];
  for await (const ev of runPortalAgentCopilot({
    actor: teacherActor,
    message: "Generate 10 multiple-choice questions for Testing",
    pageContext: { page_type: "exams_management" },
    history: [],
    pool: [],
    workingState: {},
    testOverrides: {
      buildActorProfile: async () => fakeProfile as any,
      runStep: async () => ({
        provider: "nvidia" as const,
        provider_label: "",
        model: "test",
        step: {
          type: "tool_calls" as const,
          calls: [
            {
              call_id: "c1",
              tool: "generate_exam_questions",
              args: {
                topic: "Chemistry",
                subject: "Chemistry",
                count: 2,
                exam_id: 10,
                exam_name: "Testing",
              },
            },
          ],
        },
      }),
      generateQuestions: async () => ({
        ok: true,
        provider: "nvidia" as const,
        questions: [
          {
            section: "Section A",
            question: "What is the atomic number of Carbon?",
            option1: "4",
            option2: "6",
            option3: "8",
            option4: "12",
            answer: "B",
            answer_detected: true,
            explanation: "",
            mandatory: false,
          },
        ],
        errors: [],
      }),
    },
  })) {
    genEvents.push(ev);
  }
  const genDone = genEvents.find((e) => e.event === "done")?.payload;
  assert.ok(genDone?.ok, "Expected generate stream ok");
  assert.equal(genDone.question_patch?.target_exam_id, 20);
  assert.equal(genDone.question_patch?.exam_name, "Testing");
  assert.ok(String(genDone.reply_markdown || "").includes("Testing"));
  assert.ok(!String(genDone.reply_markdown || "").includes("CHEMISTRY"));

  // 3. Unspecified fallback never poisons working_state_patch
  const unspecEvents: any[] = [];
  for await (const ev of runPortalAgentCopilot({
    actor: teacherActor,
    message: "Generate 1 question on Quadratic Equations",
    pageContext: { page_type: "dashboard" },
    history: [],
    pool: [],
    workingState: {},
    testOverrides: {
      buildActorProfile: async () => fakeProfile as any,
      runStep: async () => ({
        provider: "nvidia" as const,
        provider_label: "",
        model: "test",
        step: {
          type: "tool_calls" as const,
          calls: [{ call_id: "c1", tool: "generate_exam_questions", args: { topic: "Quadratic Equations", count: 1 } }],
        },
      }),
      generateQuestions: async () => ({
        ok: true,
        provider: "nvidia" as const,
        questions: [
          {
            section: "Section A",
            question: "Solve x^2 - 9 = 0",
            option1: "3",
            option2: "-3",
            option3: "3 or -3",
            option4: "9",
            answer: "C",
            answer_detected: true,
            explanation: "",
            mandatory: false,
          },
        ],
        errors: [],
      }),
    },
  })) {
    unspecEvents.push(ev);
  }
  const unspecDone = unspecEvents.find((e) => e.event === "done")?.payload;
  assert.ok(unspecDone?.ok);
  assert.equal(unspecDone.working_state_patch?.active_exam_id ?? null, null);

  // 4. Quick-Form short-circuits in 1 LLM call with zero leaked instruction or ASCII form
  let stepCalls = 0;
  const qfEvents: any[] = [];
  for await (const ev of runPortalAgentCopilot({
    actor: teacherActor,
    message: "Create an exam",
    pageContext: { page_type: "exams_management" },
    history: [],
    pool: [],
    workingState: {},
    testOverrides: {
      buildActorProfile: async () => fakeProfile as any,
      validateStagedAction: async () => {
        const err: any = new Error("Missing fields");
        err.missingFields = ["name", "class_name"];
        err.inputCard = {
          card_id: "ic_test",
          action_type: "create_exam",
          title: "Create New Exam",
          subtitle: "Fill in the details below.",
          submit_label: "Create Exam",
          fields: [],
        };
        throw err;
      },
      runStep: async () => {
        stepCalls += 1;
        if (stepCalls > 1) throw new Error("Quick-Form must short-circuit after round 1");
        return {
          provider: "nvidia" as const,
          provider_label: "",
          model: "test",
          step: {
            type: "tool_calls" as const,
            calls: [{ call_id: "c1", tool: "stage_action", args: { action_type: "create_exam", params: {} } }],
          },
        };
      },
    },
  })) {
    qfEvents.push(ev);
  }
  const qfDone = qfEvents.find((e) => e.event === "done")?.payload;
  assert.equal(stepCalls, 1);
  assert.ok(qfDone?.ok);
  assert.equal(qfDone.input_card?.action_type, "create_exam");
  assert.equal(qfDone.followup_mode, "none");
  assert.deepEqual(qfDone.followups, []);
  assert.ok(!String(qfDone.reply_markdown || "").includes("Write one brief sentence"));

  // 5. Sanitizer strips leaked Quick-Form echo, ASCII form & internal navigation jargon
  const cleaned = sanitizeCopilotMarkdown(
    "I've staged a navigation card to open Import Exam!\nExam Name: _______________\n- [ ] Grade 11\nWrite one brief sentence inviting the user to fill the form below and finish now."
  );
  assert.ok(!cleaned.includes("Write one brief sentence"));
  assert.ok(!cleaned.includes("____"));
  assert.ok(!cleaned.includes("- [ ]"));
  assert.ok(!cleaned.toLowerCase().includes("staged a navigation card"));

  // 6. Conversational follow-ups stay alive & deduplicate recent turns
  const f1 = (normalizeFollowupsV2 as any)({
    role: "teacher",
    followupMode: "",
    rawFollowups: [],
    contextHint: "general",
    actorProfile: fakeProfile,
    workingState: { active_exam_id: 20, active_exam_name: "Testing" },
    recentPrompts: ["Who are you"],
  });
  assert.equal(f1.followup_mode, "cards");
  assert.equal(f1.followups.length, 2);

  const f2 = (normalizeFollowupsV2 as any)({
    role: "teacher",
    followupMode: "",
    rawFollowups: [
      { label: "Create a new exam", prompt: "Create a new exam" },
      { label: "Generate 10 questions for Testing", prompt: "Generate 10 questions for Testing" },
      { label: "Audit Testing readiness", prompt: "Run a readiness check on Testing" },
    ],
    contextHint: "general",
    workingState: { active_exam_id: 20, active_exam_name: "Testing" },
    recentPrompts: ["Create a new exam"],
  });
  assert.ok(!f2.followups.some((x: any) => x.label.toLowerCase().includes("create a new exam")));

  // 7. How-to question blocks unasked navigate action and converts it to Mode B yes_no follow-up
  const howtoEvents: any[] = [];
  for await (const ev of runPortalAgentCopilot({
    actor: teacherActor,
    message: "how can i import exams",
    pageContext: { page_type: "dashboard" },
    history: [],
    pool: [],
    workingState: {},
    testOverrides: {
      buildActorProfile: async () => fakeProfile as any,
      validateStagedAction: async (_a, _t, p) => ({ params: p, details: ["Open Import Exam"] }),
      runStep: async () => ({
        provider: "nvidia" as const,
        provider_label: "",
        model: "test",
        step: {
          type: "tool_calls" as const,
          calls: [
            {
              call_id: "c1",
              tool: "stage_action",
              args: { action_type: "navigate", title: "Open Smart Document Importer", params: { href: "/teacher/import-exam" } },
            },
            {
              call_id: "c2",
              tool: "finish_response",
              args: {
                reply_markdown: "I've staged a navigation card to open the Smart Document Importer.",
                thread_title: "Import Exams",
                followup_mode: "none",
                followups: [],
              },
            },
          ],
        },
      }),
    },
  })) {
    howtoEvents.push(ev);
  }
  const howtoDone = howtoEvents.find((e) => e.event === "done")?.payload;
  assert.ok(howtoDone?.ok);
  assert.deepEqual(howtoDone.proposed_actions, []);
  assert.equal(howtoDone.followup_mode, "yes_no");
  assert.ok(String(howtoDone.closing_question || "").toLowerCase().includes("open"));
  assert.equal(howtoDone.followups?.[0]?.label, "Yes");

  // 8. Student performance query suppresses unrelated Workspace Snapshot KPI strip
  const vBlocks = buildPortalVisualBlocksFromObservations([
    {
      tool: "get_school_overview",
      result: { approved_students: 23, active_exams: 2, live_in_progress_attempts: 0, completed_attempts: 36 },
    },
    {
      tool: "get_student_performance",
      result: { student: { full_name: "Emmanuel Akinbola" }, attempts_count: 2, average_percentage: 4.0 },
    },
  ]);
  assert.ok(!vBlocks.some((b: any) => String(b?.title || "").toLowerCase() === "workspace snapshot"));

  console.log("EVAL_COPILOT_V217_TASK1_OK");
}

runTask1Checks().catch((err) => {
  console.error(err);
  process.exit(1);
});
