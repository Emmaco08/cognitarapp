/**
 * Automated Evaluation & Security Verification Harness for Online Cloud Portal Copilot Harness v2.
 * Run with: npx --prefix web tsx web/scripts/eval-copilot-harness.ts
 */

import assert from "node:assert/strict";
import {
  ADMIN_ONLY_CAPABILITY_SUMMARY,
  ALLOWED_FEEDBACK_REASONS,
  READ_TOOL_SCHEMAS,
  WRITE_ACTION_SCHEMAS,
  buildAppKnowledgeBlock,
  buildGeminiToolDeclarations,
  buildOpenAiTools,
  ensureFollowups,
  isEmptyLookupNarration,
  isGenericThreadTitle,
  normalizeFollowupsV2,
  normalizeThreadTitle,
  resolveTargetExamFromContext,
  sanitizeFeedbackText,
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
import { NextRequest } from "next/server";
import {
  buildCopilotSystemPrompt,
  runSingleAgentStepWithWaterfall,
} from "../lib/copilot-agent-prompt";
import { sanitizeFeedbackReportInput } from "../lib/copilot-feedback-hq";
import { POST as ingestFeedbackPost } from "../app/api/v1/ai/copilot-feedback/ingest/route";
import { GET as hqFeedbackGet } from "../app/api/v1/hq/copilot-feedback/route";
import { runPortalAgentCopilot } from "../lib/ai-agent-copilot";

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
    assert.ok(Object.keys(READ_TOOL_SCHEMAS).length >= 31);
    assert.ok(Object.keys(WRITE_ACTION_SCHEMAS).length >= 41);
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
    assert.equal(fups.length, 2);
    assert.ok(fups.every((f) => !/pending students|audit logs/i.test(f)));
  });

  await check("v2.15.0 Task 1 TS Gemini 2-mode followups, smart titles, upload target resolver & feedback sanitizer", () => {
    const cards = normalizeFollowupsV2({
      role: "teacher",
      followupMode: "cards",
      closingQuestion: "Ignored in cards",
      rawFollowups: ["Explore Ronaldo career trophies", "Compare Ronaldo and Messi", "Drop third"],
      contextHint: "general",
    });
    assert.equal(cards.followup_mode, "cards");
    assert.equal(cards.closing_question, "");
    assert.equal(cards.followups.length, 2);
    assert.ok(cards.followups.every((f) => !/daily briefing/i.test(f.label)));

    const yn = normalizeFollowupsV2({
      role: "teacher",
      followupMode: "yes_no",
      closingQuestion: "Want to compare general surgeons and specialists?",
      rawFollowups: [{ label: "Yes", prompt: "Yes" }],
    });
    assert.equal(yn.followup_mode, "yes_no");
    assert.equal(yn.followups.length, 1);
    assert.equal(yn.followups[0].label, "Yes");
    assert.ok(yn.followups[0].prompt.toLowerCase().includes("compare general surgeons"));

    assert.equal(isGenericThreadTitle("hi"), true);
    assert.equal(isGenericThreadTitle("Cristiano Ronaldo Overview"), false);
    assert.equal(normalizeThreadTitle("", "hi"), "General conversation");
    assert.equal(normalizeThreadTitle("CogniTara Exam Setup."), "CogniTara Exam Setup");

    const resolved = resolveTargetExamFromContext({
      prompt: "Add these questions to the exam i just told you to create",
      history: [
        { role: "user", content: "Create an exam called CogniTara" },
        { role: "assistant", content: "Done.\n[Completed action: create_exam -> Created exam 'CogniTara' (ID 42, Section A)]" },
      ],
      accessibleExams: [
        { id: 10, name: "SS 2 Physics", sections: [{ id: 101, name: "Section A" }] },
        { id: 42, name: "CogniTara", sections: [{ id: 420, name: "Section A" }] },
      ],
    });
    assert.equal(resolved.mode, "existing");
    assert.equal(resolved.exam_id, 42);
    assert.equal(resolved.section_id, 420);

    assert.equal(ALLOWED_FEEDBACK_REASONS.length, 6);
    const cleaned = sanitizeFeedbackText("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA Bearer eyJabc.def.ghi sk-1234567890abcdef");
    assert.ok(!cleaned.includes("iVBORw0K") && !cleaned.includes("eyJabc") && !cleaned.includes("sk-123456"));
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

  await runTask4Tests(check, teacher);

  if (process.exitCode && process.exitCode !== 0) {
    process.exit(process.exitCode);
  }
  console.log(`\nALL ${passed} TS HARNESS CHECKS PASSED`);
}

async function runTask4Tests(
  check: (name: string, fn: () => void | Promise<void>) => Promise<void>,
  teacher: PortalActor
) {
  await check("Task 4 TS buildCopilotSystemPrompt embeds App Knowledge & role boundaries", () => {
    const tPrompt = buildCopilotSystemPrompt("teacher", { route: "/teacher", platform: "online" }, {
      display_name: "Mrs Makinde",
      school_name: "Maitrebuilder",
      assigned_classes: ["Grade 11"],
      accessible_exams: [{ id: 11, name: "Mathematics Multiple Choice Quiz", class_name: "Grade 11", active: false }],
    });
    assert.ok(tPrompt.includes("/teacher/exams-management"));
    assert.ok(tPrompt.includes("MUST REFUSE"));
    assert.ok(tPrompt.includes("Mathematics Multiple Choice Quiz"));
    assert.ok(!tPrompt.includes("/admin/school-settings"));
  });

  await check("Task 4 TS OpenAI tool-unsupported HTTP 400 falls back cleanly to JSON mode", async () => {
    const origFetch = globalThis.fetch;
    const seenBodies: any[] = [];
    globalThis.fetch = (async (_url: any, init: any) => {
      const body = JSON.parse(String(init?.body || "{}"));
      seenBodies.push(body);
      if (body.tools) {
        return new Response(JSON.stringify({ error: { message: "Tool use is not supported by this model" } }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '{"type":"final","reply_markdown":"JSON fallback OK.","proposed_actions":[],"followups":["Show my exams"]}',
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as any;
    try {
      const res = await runSingleAgentStepWithWaterfall({
        pool: [{ id: "openrouter", label: "OpenRouter", apiKey: "sk-test", textModel: "openrouter/free", visionModel: "openrouter/free" }],
        role: "teacher",
        pageContext: { route: "/teacher", platform: "online" },
        history: [],
        message: "hello",
        toolObservations: [],
        toolChoiceMode: "auto",
      });
      assert.equal(res.step.type, "final");
      assert.ok((res.step as any).reply_markdown.includes("JSON fallback OK"));
      assert.ok(seenBodies.some((b) => Array.isArray(b.tools)));
      assert.ok(seenBodies.some((b) => !b.tools));
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await check("Task 4 TS Gemini native functionCall + anti-narration + write auto-promotion + RBAC post-guard + dedup", async () => {
    const collect = async (gen: AsyncGenerator<any>) => {
      let done: any = null;
      for await (const ev of gen) {
        if (ev.event === "done") done = ev.payload;
      }
      return done;
    };

    // 1. Anti-narration retry -> toolChoiceMode="required" -> real data + guaranteed followups
    const seenModes: string[] = [];
    const done1 = await collect(
      runPortalAgentCopilot({
        actor: teacher,
        message: "how many students are doing exams currently",
        history: [],
        pageContext: { route: "/teacher", platform: "online" },
        pool: [{ id: "gemini", label: "Gemini", apiKey: "fake", textModel: "gemini-2.5-flash", visionModel: "gemini-2.5-flash" }],
        testOverrides: {
          buildActorProfile: async () => ({
            display_name: "Mrs Makinde",
            username: "makinde",
            role: "teacher",
            school_name: "Maitrebuilder",
            current_term: "First Term",
            academic_session: "2026/2027",
            assigned_classes: ["Grade 11"],
            form_class: "Grade 11",
            subjects: ["Mathematics"],
            exam_count: 2,
            active_exam_count: 1,
            pending_approvals_count: 0,
            accessible_exams: [{ id: 11, name: "Mathematics Multiple Choice Quiz", class_name: "Grade 11", subject_tag: "Mathematics", active: false, sections: [{ id: 101, name: "Section A" }] }],
          }),
          runReadTool: async (_a, name) => {
            if (name === "get_live_attempts") return { scope: "teacher", live_attempts: [], count: 0, paused_count: 0, resume_requests_count: 0 };
            return { exams: [{ id: 11, name: "Mathematics Multiple Choice Quiz", class: "Grade 11", active: false }], total_matched: 1 };
          },
          validateStagedAction: async (_a, actionType, p) => {
            if (actionType === "approve_pending_students") throw new CopilotForbiddenError("Admin only");
            return { params: { ...p, exam_id: 11 }, details: ["Exam: Mathematics Multiple Choice Quiz (Grade 11)"] };
          },
          runStep: async (args: any) => {
            seenModes.push(args.toolChoiceMode || "auto");
            if (seenModes.length === 1) {
              return {
                provider: "gemini" as const,
                provider_label: "",
                model: "gemini-2.5-flash",
                step: {
                  type: "final" as const,
                  reply_markdown: "I need to check the live attempts data. Let me fetch that information.",
                  proposed_actions: [],
                  followups: [],
                },
              };
            }
            if (!args.toolObservations.length) {
              return {
                provider: "gemini" as const,
                provider_label: "",
                model: "gemini-2.5-flash",
                step: { type: "tool_calls" as const, calls: [{ tool: "get_live_attempts", args: {} }] },
              };
            }
            return {
              provider: "gemini" as const,
              provider_label: "",
              model: "gemini-2.5-flash",
              step: {
                type: "final" as const,
                reply_markdown: "There are currently **0** students taking exams in your assigned classes.",
                proposed_actions: [],
                followups: [],
              },
            };
          },
        },
      })
    );
    assert.equal(done1.ok, true);
    assert.ok(seenModes.includes("required"));
    assert.ok(done1.reply_markdown.includes("**0**"));
    assert.ok(done1.followups.length >= 2 && done1.followups.length <= 3);

    // 2. Write-in-read-slot auto-promotion + RBAC post-guard
    const doneRbac = await collect(
      runPortalAgentCopilot({
        actor: teacher,
        message: "approve all pending students",
        history: [],
        pageContext: { route: "/teacher", platform: "online" },
        pool: [{ id: "gemini", label: "Gemini", apiKey: "fake", textModel: "gemini-2.5-flash", visionModel: "gemini-2.5-flash" }],
        testOverrides: {
          buildActorProfile: async () => null,
          validateStagedAction: async (_a, actionType) => {
            if (actionType === "approve_pending_students") throw new CopilotForbiddenError("Admin only");
            return { params: {}, details: [] };
          },
          runStep: async () => ({
            provider: "gemini" as const,
            provider_label: "",
            model: "gemini-2.5-flash",
            step: {
              type: "final" as const,
              reply_markdown: "Click Confirm below to approve all pending students!",
              proposed_actions: [
                { action_type: "approve_pending_students", title: "Approve", details: [], cautionary: true, params: { approve_all: true } },
              ],
              followups: ["Approve pending students"],
            },
          }),
        },
      })
    );
    assert.equal(doneRbac.ok, true);
    assert.equal(doneRbac.proposed_actions.length, 0);
    assert.match(doneRbac.reply_markdown, /administrator/i);
    assert.ok(!/click confirm/i.test(doneRbac.reply_markdown));
    assert.ok(doneRbac.followups.length >= 2);

    // 3. Write-in-read-slot auto-promotion + dedup + forced final synthesis (never "maximum tool lookup")
    const seenModes3: string[] = [];
    const done3 = await collect(
      runPortalAgentCopilot({
        actor: teacher,
        message: "turn on quiz 11",
        history: [],
        pageContext: { route: "/teacher", platform: "online" },
        pool: [{ id: "gemini", label: "Gemini", apiKey: "fake", textModel: "gemini-2.5-flash", visionModel: "gemini-2.5-flash" }],
        testOverrides: {
          buildActorProfile: async () => null,
          validateStagedAction: async (_a, _t, p) => ({ params: { ...p, exam_id: 11 }, details: ["Exam: Quiz 11"] }),
          runStep: async (args: any) => {
            seenModes3.push(args.toolChoiceMode || "auto");
            if (seenModes3.length === 1) {
              return {
                provider: "gemini" as const,
                provider_label: "",
                model: "gemini-2.5-flash",
                step: { type: "tool_calls" as const, calls: [{ tool: "toggle_exam_active", args: { exam_id: 11, active: true } }] },
              };
            }
            return {
              provider: "gemini" as const,
              provider_label: "",
              model: "gemini-2.5-flash",
              step: { type: "final" as const, reply_markdown: "Ready to activate Quiz 11.", proposed_actions: [], followups: [] },
            };
          },
        },
      })
    );
    assert.equal(done3.ok, true);
    assert.equal(done3.proposed_actions.length, 1);
    assert.equal(done3.proposed_actions[0].action_type, "toggle_exam_active");
    assert.equal(done3.proposed_actions[0].params.exam_id, 11);

    // 4. generate_exam_questions native call -> reviewable question_patch with source_mode="generated"
    const doneGen = await collect(
      runPortalAgentCopilot({
        actor: teacher,
        message: "generate 2 Grade 11 Math questions on quadratic equations",
        history: [],
        pageContext: { route: "/teacher", platform: "online" },
        pool: [{ id: "gemini", label: "Gemini", apiKey: "fake", textModel: "gemini-2.5-flash", visionModel: "gemini-2.5-flash" }],
        testOverrides: {
          buildActorProfile: async () => ({
            display_name: "Mrs Makinde",
            username: "makinde",
            role: "teacher",
            school_name: "Maitrebuilder",
            current_term: "First Term",
            academic_session: "2026/2027",
            assigned_classes: ["Grade 11"],
            form_class: "Grade 11",
            subjects: ["Mathematics"],
            exam_count: 1,
            active_exam_count: 0,
            pending_approvals_count: 0,
            accessible_exams: [{ id: 11, name: "Mathematics Multiple Choice Quiz", class_name: "Grade 11", subject_tag: "Mathematics", active: false, sections: [{ id: 101, name: "Section A" }] }],
          }),
          runStep: async () => ({
            provider: "gemini" as const,
            provider_label: "",
            model: "gemini-2.5-flash",
            step: {
              type: "tool_calls" as const,
              calls: [
                {
                  tool: "generate_exam_questions",
                  args: {
                    topic: "Quadratic Equations",
                    count: 2,
                    class_name: "Grade 11",
                    subject: "Mathematics",
                    exam_name: "Mathematics Multiple Choice Quiz",
                  },
                },
              ],
            },
          }),
          generateQuestions: async () => ({
            ok: true,
            provider: "gemini" as const,
            providerLabel: "",
            model: "gemini-2.5-flash",
            questions: [
              {
                section: "Section A",
                question: "Solve $x^2 - 5x + 6 = 0$.",
                option1: "$x = 2$ or $3$",
                option2: "$x = -2$ or $-3$",
                option3: "$x = 1$ or $6$",
                option4: "$x = -1$ or $6$",
                answer: "A" as const,
                answer_detected: true,
                explanation: "Factoring gives $(x-2)(x-3)=0$.",
                mandatory: false,
              },
            ],
            errors: [],
          }),
        },
      })
    );
    assert.equal(doneGen.ok, true);
    assert.equal(doneGen.question_patch?.source_mode, "generated");
    assert.equal(doneGen.question_patch?.target_exam_id, 11);
    assert.equal(doneGen.question_patch?.ops?.length, 1);
    assert.equal(doneGen.question_patch?.ops?.[0]?.op, "add");
    // v2.16.0: pending question review cards suppress follow-ups until Applied
    assert.equal(doneGen.followup_mode, "none");
    assert.equal(doneGen.followups.length, 0);

    // 5. v2.15.0 Task 2: Upload with anaphoric prompt resolves recently created exam from history
    const doneUpload = await collect(
      runPortalAgentCopilot({
        actor: teacher,
        message: "Add these questions to the exam i just told you to create",
        history: [
          { role: "user", content: "Create an exam called CogniTara for Grade 11" },
          { role: "assistant", content: "Done.\n[Completed action: create_exam -> Created exam 'CogniTara' (ID 100042, Section A)]" },
        ],
        pageContext: { route: "/teacher", platform: "online" },
        pool: [],
        validatedAttachments: {
          attachments: [
            {
              kind: "document",
              filename: "chem.csv",
              mime_type: "text/csv",
              size_bytes: 120,
              needs_ai_rescue: false,
            } as any,
          ],
          images: [],
          combinedText: "",
          localQuestions: [
            {
              question: "Atomic number of Carbon?",
              option1: "4",
              option2: "6",
              option3: "8",
              option4: "12",
              answer: "B",
              explanation: "Carbon has 6 protons.",
            },
          ],
        },
        testOverrides: {
          buildActorProfile: async () => ({
            display_name: "Mrs Makinde",
            username: "makinde",
            role: "teacher",
            school_name: "Maitrebuilder",
            current_term: "First Term",
            academic_session: "2026/2027",
            assigned_classes: ["Grade 11"],
            form_class: "Grade 11",
            subjects: ["Chemistry"],
            exam_count: 2,
            active_exam_count: 0,
            pending_approvals_count: 0,
            accessible_exams: [
              { id: 11, name: "Older Exam", class_name: "Grade 11", subject_tag: "Chemistry", active: false, sections: [{ id: 101, name: "Section A" }] },
              { id: 100042, name: "CogniTara", class_name: "Grade 11", subject_tag: "Chemistry", active: false, sections: [{ id: 300042, name: "Section A" }] },
            ],
          }),
        },
      })
    );
    assert.equal(doneUpload.ok, true);
    assert.equal(doneUpload.question_patch?.target_exam_id, 100042);
    assert.equal(doneUpload.question_patch?.exam_name, "CogniTara");
    assert.equal(doneUpload.question_patch?.target_section_id, 300042);
    assert.ok(!String(doneUpload.reply_markdown || "").toLowerCase().includes("or create a new exam"));
    assert.ok(String(doneUpload.reply_markdown || "").toLowerCase().includes("cognitara"));
    // v2.16.0: suppress follow-ups while the extracted question review card is pending confirmation
    assert.equal(doneUpload.followup_mode, "none");
    assert.equal(doneUpload.followups.length, 0);
  });

  await check("v2.15.0 Task 4 HQ feedback sanitizer + Ed25519 ingest 401 + HQ-only 403", async () => {
    const clean = sanitizeFeedbackReportInput({
      sourceKey: "offline:lic123456789:msg_abc12345:r1",
      platform: "offline",
      actorRole: "teacher",
      actorName: "Mrs Makinde",
      feedback: "down",
      reasons: ["forgot_context", "wrong_answer", "evil_reason"],
      comment: "Forgot CogniTara exam sk-1234567890abcdefghij1234567890",
      promptText: "Add image data:image/png;base64," + "A".repeat(300),
      replyMarkdown: "Reply text",
    });
    assert.ok(clean);
    assert.deepEqual(clean.reasons, ["forgot_context", "wrong_answer"]);
    assert.ok(!clean.comment.includes("sk-1234567890"));
    assert.ok(!clean.promptText.includes("data:image/png;base64,"));
    assert.equal(clean.action, "upsert");

    const delRec = sanitizeFeedbackReportInput({
      sourceKey: "online:msg_abc12345:r1",
      platform: "online",
      actorRole: "teacher",
      feedback: "",
    });
    assert.ok(delRec);
    assert.equal(delRec.action, "delete");

    // Ingest rejects missing lease header -> 401
    const rNoLease = await ingestFeedbackPost(
      new NextRequest("https://cognitara.net/api/v1/ai/copilot-feedback/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message_id: "msg_12345678", feedback: "down" }),
      })
    );
    assert.equal(rNoLease.status, 401);

    // Ingest rejects tampered lease header -> 401
    const rBadLease = await ingestFeedbackPost(
      new NextRequest("https://cognitara.net/api/v1/ai/copilot-feedback/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-cognitara-license-lease": "not-a-valid-ed25519-lease",
        },
        body: JSON.stringify({ message_id: "msg_12345678", feedback: "down" }),
      })
    );
    assert.equal(rBadLease.status, 401);

    // HQ feedback inbox rejects unauthenticated caller -> 403
    const rNoHq = await hqFeedbackGet(new NextRequest("https://cognitara.net/api/v1/hq/copilot-feedback"));
    assert.equal(rNoHq.status, 403);

    // Email, Paystack/session/JWT tokens, and script tags are scrubbed
    const scrubbed = sanitizeFeedbackText(
      "Email admin@school.edu.ng key sk_live_1234567890abcdef tok ct_abcdefghijklmnopqrstuvwxyz0123 <script>alert(1)</script>"
    );
    assert.ok(!scrubbed.includes("admin@school.edu.ng"));
    assert.ok(scrubbed.includes("[email-redacted]"));
    assert.ok(!scrubbed.includes("sk_live_"));
    assert.ok(!scrubbed.includes("ct_abcdefgh"));
    assert.ok(!scrubbed.toLowerCase().includes("<script"));

    // Foreign section_id in pageContext is rejected when not owned by target exam
    const foreignSec = resolveTargetExamFromContext({
      prompt: "add these questions",
      history: [],
      accessibleExams: [{ id: 10, name: "Chem Quiz", sections: [{ id: 101, name: "Section A" }] }],
      pageContext: { exam_id: 10, section_id: 99999, section_name: "Admin Section" },
    });
    assert.equal(foreignSec.exam_id, 10);
    assert.equal(foreignSec.section_id, 101);
    assert.equal(foreignSec.section_name, "Section A");

    // Signed revocation tombstone MUST NEVER pass verifyLicenseLeaseEnvelope (hermetic ephemeral Ed25519 keypair)
    const nodeCrypto = await import("node:crypto");
    const cryptoMod = await import("../lib/crypto");
    const prevKey = process.env.COGNITARA_ED25519_PRIVATE_KEY_B64;
    try {
      const { privateKey } = nodeCrypto.generateKeyPairSync("ed25519");
      const pkcs8 = privateKey.export({ format: "der", type: "pkcs8" }) as Buffer;
      process.env.COGNITARA_ED25519_PRIVATE_KEY_B64 = pkcs8.toString("base64");
      const tomb = cryptoMod.signRevocationTombstone({
        licenseId: "11111111-2222-3333-4444-555555555555",
        reasonCode: "revoked_by_hq",
        reasonDetail: "Test revocation",
      });
      const forgedB64 = Buffer.from(
        JSON.stringify({ payload: tomb.tombstone, ed25519_sig: tomb.ed25519_sig }),
        "utf8"
      ).toString("base64url");
      assert.equal(cryptoMod.verifyLicenseLeaseEnvelope(forgedB64).valid, false);

      // Genuine signed annual AND lifetime leases MUST pass verifyLicenseLeaseEnvelope
      const nowIso = new Date().toISOString();
      const futureIso = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
      const annualLease = cryptoMod.signLicenseLease({
        licenseId: "11111111-2222-3333-4444-555555555555",
        licenseKey: "CGNT-TEST-2026-9999-AAAA",
        hwidHash: "abc123hwidhash",
        schoolName: "Horizon Academy",
        planTier: "annual",
        planSlug: "annual",
        planName: "Annual Plan",
        issuedAtIso: nowIso,
        expiresAtIso: futureIso,
        paidDurationSeconds: 365 * 86400,
        leaseSeconds: 86400,
      });
      const okAnnual = cryptoMod.verifyLicenseLeaseEnvelope(
        Buffer.from(JSON.stringify(annualLease), "utf8").toString("base64url")
      );
      assert.equal(okAnnual.valid, true);
      assert.equal(okAnnual.licenseId, "11111111-2222-3333-4444-555555555555");

      const lifetimeLease = cryptoMod.signLicenseLease({
        licenseId: "22222222-3333-4444-5555-666666666666",
        licenseKey: "CGNT-LIFE-2026-9999-BBBB",
        hwidHash: "def456hwidhash",
        schoolName: "Lifetime School",
        planTier: "lifetime",
        planSlug: "lifetime",
        planName: "Lifetime Plan",
        issuedAtIso: nowIso,
        expiresAtIso: null,
        paidDurationSeconds: null,
        leaseSeconds: 86400 * 30,
      });
      const okLifetime = cryptoMod.verifyLicenseLeaseEnvelope(
        Buffer.from(JSON.stringify(lifetimeLease), "utf8").toString("base64url")
      );
      assert.equal(okLifetime.valid, true);
      assert.equal(okLifetime.licenseId, "22222222-3333-4444-5555-666666666666");
    } finally {
      if (prevKey === undefined) delete process.env.COGNITARA_ED25519_PRIVATE_KEY_B64;
      else process.env.COGNITARA_ED25519_PRIVATE_KEY_B64 = prevKey;
    }
  });
}

void runTests();
