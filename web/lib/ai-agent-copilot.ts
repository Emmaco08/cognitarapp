/**
 * CogniTara Global Agentic Copilot - Online Cloud Portal 3-Tier Agent Orchestrator.
 * Mirrors Offline Studio (`cognitara/services/ai_agent_copilot.py`) 1-to-1.
 */

import { getSql } from "./db";
import { AiProviderSpec, parseQuestionsWithFreeAiWaterfall } from "./ai-question-parser";
import {
  normalizeCopilotQuestions,
  resolveStoredAnswerLetter,
  runAiQuestionCopilotWaterfall,
  tryRunDeterministicCopilot,
} from "./ai-question-copilot";
import {
  ProposedAgentAction,
  READ_TOOL_CATALOG,
  WRITE_ACTION_CATALOG,
  runSingleAgentStepWithWaterfall,
  sanitizeCopilotError,
  sanitizeCopilotMarkdown,
} from "./copilot-agent-prompt";
import {
  PortalActor,
  buildPortalActorProfile,
  resolvePortalExamForActor,
  runPortalReadTool,
  safeRelativeHref,
} from "./copilot-tools";
import { ValidatedAttachment, isQuestionImportIntent } from "./copilot-uploads";

const MAX_TOOL_ROUNDS = 3;

export type AgentStreamEvent =
  | { event: "status"; label: string }
  | { event: "done"; payload: Record<string, unknown> }
  | { event: "error"; message: string };

async function loadSectionQuestionsForDelegate(
  actor: PortalActor,
  examId?: number,
  sectionId?: number,
  examName?: string
): Promise<{
  data?: {
    exam_id: number;
    exam_name: string;
    section_id: number;
    section_name: string;
    questions: Array<Record<string, unknown>>;
  };
  error?: string;
}> {
  const sql = getSql();
  let targetExam: Record<string, any>;
  let targetSec: Record<string, any>;

  if (sectionId) {
    const sRows = (await sql`
      SELECT local_id, exam_local_id, section_name
      FROM portal_exam_sections
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${sectionId}
      LIMIT 1
    `) as Array<Record<string, any>>;
    if (!sRows.length) return { error: `Section #${sectionId} was not found.` };
    targetSec = sRows[0];
    try {
      targetExam = await resolvePortalExamForActor(actor, Number(targetSec.exam_local_id));
    } catch (err: any) {
      return { error: String(err?.message || "Permission denied.") };
    }
  } else {
    try {
      targetExam = await resolvePortalExamForActor(actor, examId, examName);
    } catch (err: any) {
      return { error: String(err?.message || "Exam not found.") };
    }
    const secs = (await sql`
      SELECT local_id, exam_local_id, section_name
      FROM portal_exam_sections
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${Number(targetExam.local_id)}
      ORDER BY section_order ASC, local_id ASC
    `) as Array<Record<string, any>>;
    if (!secs.length) return { error: `Exam '${targetExam.name}' has no sections yet.` };
    if (secs.length > 1) {
      const names = secs.slice(0, 6).map((s) => String(s.section_name)).join(", ");
      return { error: `'${targetExam.name}' has multiple sections (${names}). Which section should I edit?` };
    }
    targetSec = secs[0];
  }

  const qRows = (await sql`
    SELECT local_id, question, option1, option2, option3, option4, answer, explanation, mandatory, image_data
    FROM portal_questions
    WHERE school_id = ${actor.schoolId}::uuid AND section_local_id = ${Number(targetSec.local_id)}
    ORDER BY display_order ASC, local_id ASC
  `) as Array<Record<string, any>>;

  const questions = qRows.map((r, i) => {
    const o1 = String(r.option1 || "");
    const o2 = String(r.option2 || "");
    const o3 = String(r.option3 || "");
    const o4 = String(r.option4 || "");
    return {
      index: i + 1,
      id: Number(r.local_id),
      section: String(targetSec.section_name || "Section A"),
      question: String(r.question || ""),
      option1: o1,
      option2: o2,
      option3: o3,
      option4: o4,
      answer: resolveStoredAnswerLetter(String(r.answer || ""), o1, o2, o3, o4),
      explanation: String(r.explanation || ""),
      mandatory: Boolean(r.mandatory),
      has_image: Boolean(r.image_data),
    };
  });

  return {
    data: {
      exam_id: Number(targetExam.local_id),
      exam_name: String(targetExam.name || ""),
      section_id: Number(targetSec.local_id),
      section_name: String(targetSec.section_name || "Section A"),
      questions,
    },
  };
}

function sanitizeProposedActions(
  actor: PortalActor,
  raw: ProposedAgentAction[]
): Array<ProposedAgentAction & { reversible: boolean }> {
  const out: Array<ProposedAgentAction & { reversible: boolean }> = [];
  for (const a of raw || []) {
    const meta = WRITE_ACTION_CATALOG[a.action_type];
    if (!meta || !meta.roles.includes(actor.role)) continue;
    const params = { ...(a.params || {}) };
    if (a.action_type === "navigate") {
      const safe = safeRelativeHref(params.href);
      if (!safe) continue;
      params.href = safe;
    }
    out.push({
      action_type: a.action_type,
      title: String(a.title || a.action_type).slice(0, 120),
      details: (a.details || []).slice(0, 6),
      cautionary: Boolean(a.cautionary) || (!meta.reversible && a.action_type !== "navigate"),
      reversible: meta.reversible,
      params,
    });
  }
  return out;
}

async function tryLocalPortalFallback(
  actor: PortalActor,
  message: string,
  pageContext: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  const low = message.toLowerCase();

  if (
    low.includes("difficult") ||
    low.includes("hardest") ||
    low.includes("missed most") ||
    low.includes("lowest accuracy") ||
    low.includes("easiest question")
  ) {
    const order = low.includes("easiest") ? "easiest" : "hardest";
    try {
      const data = await runPortalReadTool(actor, "get_exam_item_difficulty", {
        exam_id: pageContext.exam_id,
        exam_name: pageContext.exam_name,
        order,
      });
      const items = (data.items as Array<Record<string, any>>) || [];
      let reply = "";
      if (!items.length) {
        reply = String(
          data.item_data_unavailable_reason ||
            "No per-question student responses are available for this exam yet."
        );
      } else {
        const top = items[0];
        const lines = [
          `In **${data.exam_name}** (${data.completed_attempts} completed attempts), the ${
            order === "easiest" ? "easiest" : "most difficult"
          } question is **Q${top.question_index}** (${top.accuracy_pct}% correct, ${top.wrong_pct}% wrong):`,
          "",
          `> ${top.question_text}`,
          "",
        ];
        if (top.most_common_wrong_option) {
          lines.push(`- Most common wrong choice: **${top.most_common_wrong_option}**`, "");
        }
        lines.push("| Q# | Accuracy | Wrong | Top Wrong Choice |", "| --- | --- | --- | --- |");
        for (const it of items.slice(0, 5)) {
          lines.push(
            `| Q${it.question_index} | ${it.accuracy_pct}% | ${it.wrong_pct}% | ${it.most_common_wrong_option || "None"} |`
          );
        }
        reply = lines.join("\n");
      }
      return {
        ok: true,
        mode: "local",
        provider: "local",
        provider_label: "",
        reply_markdown: reply,
        tool_trace: [{ tool: "get_exam_item_difficulty", label: `Checked item difficulty for ${data.exam_name}` }],
        question_patch: null,
        proposed_actions: [],
        followups: ["Summarize exam results", "Show exam questions"],
      };
    } catch {
      return null;
    }
  }

  if (low.includes("pending") && (low.includes("student") || low.includes("approval")) && actor.role === "admin") {
    const data = await runPortalReadTool(actor, "list_pending_students", {});
    const pending = (data.pending_students as Array<Record<string, any>>) || [];
    const reply = pending.length
      ? [
          `There are **${pending.length}** pending student registration(s):`,
          "",
          ...pending.slice(0, 10).map((s) => `- **${s.full_name}** (@${s.username}, ${s.class})`),
        ].join("\n")
      : "There are currently **0** pending student registrations.";
    const actions = pending.length
      ? [
          {
            action_type: "approve_pending_students",
            title: `Approve all ${pending.length} pending student(s)`,
            details: pending.slice(0, 5).map((s) => `${s.full_name} (${s.class})`),
            cautionary: true,
            reversible: false,
            params: { approve_all: true },
          },
        ]
      : [];
    return {
      ok: true,
      mode: "local",
      provider: "local",
      provider_label: "",
      reply_markdown: reply,
      tool_trace: [{ tool: "list_pending_students", label: "Checked pending approvals" }],
      question_patch: null,
      proposed_actions: actions,
      followups: ["Show active exams"],
    };
  }

  return null;
}

function matchPortalTargetExam(
  message: string,
  pageContext: Record<string, unknown>,
  actorProfile: Record<string, any> | null
): { exam_id: number | null; exam_name: string; section_id: number | null; section_name: string } {
  const ctxExamId = pageContext.exam_id ? Number(pageContext.exam_id) : null;
  const ctxSecId = pageContext.section_id ? Number(pageContext.section_id) : null;
  const accessible = Array.isArray(actorProfile?.accessible_exams) ? actorProfile!.accessible_exams : [];
  const lowMsg = String(message || "").toLowerCase();

  let best: any = null;
  let bestScore = 0;
  for (const ex of accessible) {
    const ename = String(ex?.name || "").trim().toLowerCase();
    const eclass = String(ex?.class_name || ex?.class || "").trim().toLowerCase();
    let score = 0;
    if (ename && lowMsg.includes(ename)) {
      score += ename.length + 10;
    } else if (ename) {
      const words = ename.split(/\W+/).filter((w) => w.length >= 3);
      score += words.filter((w) => lowMsg.includes(w)).length * 4;
    }
    if (eclass && lowMsg.includes(eclass)) score += 6;
    if (score > bestScore) {
      bestScore = score;
      best = ex;
    }
  }
  if (best && bestScore >= 4) {
    const firstSec = Array.isArray(best.sections) && best.sections.length ? best.sections[0] : {};
    return {
      exam_id: Number(best.id) || null,
      exam_name: String(best.name || ""),
      section_id: Number(firstSec.id) || null,
      section_name: String(firstSec.name || "Section A"),
    };
  }
  if (ctxExamId) {
    const ex = accessible.find((e: any) => Number(e.id) === ctxExamId);
    if (ex) {
      const secs = Array.isArray(ex.sections) ? ex.sections : [];
      const secMatch = secs.find((s: any) => Number(s.id) === (ctxSecId || 0)) || secs[0] || {};
      return {
        exam_id: Number(ex.id) || ctxExamId,
        exam_name: String(ex.name || pageContext.exam_name || ""),
        section_id: Number(secMatch.id) || ctxSecId,
        section_name: String(secMatch.name || pageContext.section_name || "Section A"),
      };
    }
  }
  if (accessible.length) {
    const ex0 = accessible[0];
    const firstSec = Array.isArray(ex0.sections) && ex0.sections.length ? ex0.sections[0] : {};
    return {
      exam_id: Number(ex0.id) || null,
      exam_name: String(ex0.name || ""),
      section_id: Number(firstSec.id) || null,
      section_name: String(firstSec.name || "Section A"),
    };
  }
  return {
    exam_id: ctxExamId,
    exam_name: String(pageContext.exam_name || ""),
    section_id: ctxSecId,
    section_name: "Section A",
  };
}

export async function* runPortalAgentCopilot(params: {
  actor: PortalActor;
  message: string;
  history: Array<{ role: string; content: string }>;
  pageContext: Record<string, unknown>;
  pool: AiProviderSpec[];
  validatedAttachments?: {
    attachments: ValidatedAttachment[];
    images: string[];
    combinedText: string;
    localQuestions: Array<Record<string, unknown>>;
  } | null;
}): AsyncGenerator<AgentStreamEvent> {
  const attBundle = params.validatedAttachments || {
    attachments: [],
    images: [],
    combinedText: "",
    localQuestions: [],
  };
  const attachmentsList = attBundle.attachments || [];
  const attImages = attBundle.images || [];
  const attText = attBundle.combinedText || "";
  const attLocalQs = attBundle.localQuestions || [];

  let cleanMsg = String(params.message || "").trim().slice(0, 1500);
  if (!cleanMsg && attachmentsList.length) {
    cleanMsg = "Extract questions from the attached file.";
  }
  if (!cleanMsg) {
    yield { event: "done", payload: { ok: false, message: "Enter a message for Copilot." } };
    return;
  }

  const ctx = params.pageContext || {};
  const stagedQs = Array.isArray(ctx.staged_questions) ? (ctx.staged_questions as Array<Record<string, unknown>>) : [];
  const activeSecId = ctx.section_id ? Number(ctx.section_id) : undefined;

  // Path A: File/Photo Question Extraction Pipeline
  if (attachmentsList.length && isQuestionImportIntent(cleanMsg, attachmentsList)) {
    const actorProfile = await buildPortalActorProfile(params.actor).catch(() => null);
    const needsAi = attachmentsList.some((a) => a.needs_ai_rescue) || attLocalQs.length === 0;
    let extracted: Array<Record<string, unknown>> = [...attLocalQs];
    let usedMode = "local";
    let usedProvider = "local";

    if (needsAi) {
      yield { event: "status", label: "Extracting questions from your upload..." };
      const aiRes = await parseQuestionsWithFreeAiWaterfall({
        pool: params.pool,
        text: attText,
        images: attImages,
        instructionHint: cleanMsg,
      });
      if (aiRes.ok && aiRes.questions.length) {
        extracted = aiRes.questions as unknown as Array<Record<string, unknown>>;
        usedMode = "ai";
        usedProvider = "ai";
      } else if (!extracted.length) {
        yield {
          event: "done",
          payload: {
            ok: false,
            message: sanitizeCopilotError(aiRes.errors?.[0] || "Could not extract questions from that upload."),
          },
        };
        return;
      }
    }

    extracted = extracted.slice(0, 100);
    if (!extracted.length) {
      yield {
        event: "done",
        payload: {
          ok: true,
          mode: usedMode,
          provider: usedProvider,
          provider_label: "",
          reply_markdown:
            "I could not detect any multiple-choice questions in that upload. Try a clearer photo or a structured DOCX, XLSX, or CSV file.",
          closing_question: "Would you like me to summarize the uploaded file instead?",
          tool_trace: [],
          question_patch: null,
          proposed_actions: [],
          followups: ["Summarize this file", "Explain what is in this image"],
        },
      };
      return;
    }

    const targetMeta = matchPortalTargetExam(cleanMsg, ctx, actorProfile as any);
    const tMode = stagedQs.length ? "staged" : "live";
    const ops = extracted.map((q) => {
      const rawAns = String(q.answer || "A").trim().toUpperCase().slice(0, 1);
      const ans = rawAns === "B" || rawAns === "C" || rawAns === "D" ? rawAns : "A";
      return {
        op: "add",
        question: {
          section: String(q.section || targetMeta.section_name || "Section A"),
          question: String(q.question || "").trim(),
          option1: String(q.option1 || "").trim(),
          option2: String(q.option2 || "").trim(),
          option3: String(q.option3 || "").trim(),
          option4: String(q.option4 || "").trim(),
          answer: ans,
          explanation: String(q.explanation || "").trim(),
          mandatory: Boolean(q.mandatory),
        },
      };
    });
    const filenames = attachmentsList.slice(0, 3).map((a) => a.filename).join(", ");
    yield {
      event: "done",
      payload: {
        ok: true,
        mode: usedMode,
        provider: usedProvider,
        provider_label: "",
        reply_markdown: sanitizeCopilotMarkdown(
          `Extracted **${ops.length}** question(s) from ${filenames}. Choose a target exam and section below (or create a new exam) to review and add them.`
        ),
        closing_question: "Want me to clean up formulas or add explanations before saving?",
        tool_trace: [{ tool: "upload_extract", label: `Extracted ${ops.length} question(s) from upload` }],
        question_patch: {
          summary: `Ready to add ${ops.length} extracted question(s)`,
          ops,
          source_mode: "upload",
          target_mode: tMode,
          target_exam_id: targetMeta.exam_id,
          target_section_id: targetMeta.section_id,
          exam_name: targetMeta.exam_name,
          section_name: targetMeta.section_name,
          provider: usedProvider,
          provider_label: "",
        },
        proposed_actions: [],
        followups: ["Add explanations to these", "Check answers for accuracy"],
      },
    };
    return;
  }

  // Tier 1 Fast-Path: Instant local deterministic question edits (<5 ms, $0 quota)
  if (!attachmentsList.length && stagedQs.length) {
    const norm = normalizeCopilotQuestions(stagedQs, String(ctx.section_name || "Section A"));
    const det = tryRunDeterministicCopilot(cleanMsg, norm);
    if (det) {
      yield {
        event: "done",
        payload: {
          ok: true,
          mode: "local",
          provider: "local",
          provider_label: "",
          reply_markdown: det.summary || "Prepared your changes.",
          tool_trace: [],
          question_patch: {
            ...det,
            provider: "local",
            provider_label: "",
            target_mode: "staged",
            target_exam_id: ctx.exam_id ?? null,
            target_section_id: activeSecId ?? null,
            exam_name: String(ctx.exam_name || "Import preview"),
            section_name: String(ctx.section_name || "Staged questions"),
          },
          proposed_actions: [],
          followups: [],
        },
      };
      return;
    }
  } else if (!attachmentsList.length && activeSecId) {
    const loaded = await loadSectionQuestionsForDelegate(
      params.actor,
      ctx.exam_id ? Number(ctx.exam_id) : undefined,
      activeSecId
    );
    if (loaded.data?.questions.length) {
      const norm = normalizeCopilotQuestions(loaded.data.questions, loaded.data.section_name);
      const det = tryRunDeterministicCopilot(cleanMsg, norm);
      if (det) {
        yield {
          event: "done",
          payload: {
            ok: true,
            mode: "local",
            provider: "local",
            provider_label: "",
            reply_markdown: det.summary || "Prepared your changes.",
            tool_trace: [],
            question_patch: {
              ...det,
              provider: "local",
              provider_label: "",
              target_mode: "live",
              target_exam_id: loaded.data.exam_id,
              target_section_id: loaded.data.section_id,
              exam_name: loaded.data.exam_name,
              section_name: loaded.data.section_name,
            },
            proposed_actions: [],
            followups: [],
          },
        };
        return;
      }
    }
  }

  // Tier 2: Multi-step Agent Loop
  const toolObservations: Array<{ tool: string; args?: Record<string, unknown>; result?: unknown; error?: string }> = [];
  const toolTrace: Array<{ tool: string; label: string }> = [];
  let lastProvider = "ai";

  const actorProfile = await buildPortalActorProfile(params.actor).catch(() => null);
  yield { event: "status", label: attachmentsList.length ? "Inspecting your upload..." : "Thinking..." };

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    let llmOut: Awaited<ReturnType<typeof runSingleAgentStepWithWaterfall>>;
    try {
      llmOut = await runSingleAgentStepWithWaterfall({
        pool: params.pool,
        role: params.actor.role,
        pageContext: ctx,
        actorProfile: actorProfile as unknown as Record<string, unknown> | null,
        history: params.history,
        message: cleanMsg,
        toolObservations,
        images: round === 0 ? attImages : undefined,
        attachmentText: attText || undefined,
      });
    } catch (err: any) {
      const fb = await tryLocalPortalFallback(params.actor, cleanMsg, ctx);
      if (fb) {
        yield { event: "done", payload: fb };
        return;
      }
      yield {
        event: "done",
        payload: {
          ok: false,
          message: `Copilot could not reach CogniTara AI right now (${sanitizeCopilotError(err?.message || "unavailable")}).`,
        },
      };
      return;
    }

    lastProvider = "ai";
    const step = llmOut.step;

    if (step.type === "tool_calls" && round < MAX_TOOL_ROUNDS) {
      for (const call of step.calls.slice(0, 4)) {
        const meta = READ_TOOL_CATALOG[call.tool];
        const stepLabel = meta?.label || "Checking school data...";
        yield { event: "status", label: stepLabel };
        try {
          const res = await runPortalReadTool(params.actor, call.tool, call.args || {});
          toolObservations.push({ tool: call.tool, args: call.args, result: res });
          toolTrace.push({ tool: call.tool, label: stepLabel.replace(/\.+$/, "") });
        } catch (te: any) {
          toolObservations.push({ tool: call.tool, args: call.args, error: String(te?.message || "Tool error") });
        }
      }
      continue;
    }

    if (step.type === "delegate_question_copilot") {
      yield { event: "status", label: "Reviewing questions..." };
      const qPrompt = step.prompt || cleanMsg;
      const tMode: "staged" | "live" = step.target_mode === "staged" && stagedQs.length > 0 ? "staged" : "live";

      let rawQs: Array<Record<string, unknown>> = [];
      let targetExamId: number | null = ctx.exam_id ? Number(ctx.exam_id) : null;
      let targetSectionId: number | null = activeSecId ?? null;
      let examName = String(ctx.exam_name || "Import preview");
      let sectionName = String(ctx.section_name || "Section A");

      if (tMode === "staged") {
        rawQs = stagedQs;
      } else {
        const loaded = await loadSectionQuestionsForDelegate(
          params.actor,
          step.exam_id || (ctx.exam_id ? Number(ctx.exam_id) : undefined),
          step.section_id || activeSecId,
          step.exam_name || (ctx.exam_name ? String(ctx.exam_name) : undefined)
        );
        if (loaded.error || !loaded.data) {
          yield {
            event: "done",
            payload: {
              ok: true,
              mode: "ai",
              provider: lastProvider,
              provider_label: "",
              reply_markdown: sanitizeCopilotMarkdown(loaded.error || "Tell me which exam section you want to edit."),
              closing_question: "",
              tool_trace: toolTrace,
              question_patch: null,
              proposed_actions: [],
              followups: [],
            },
          };
          return;
        }
        rawQs = loaded.data.questions;
        targetExamId = loaded.data.exam_id;
        targetSectionId = loaded.data.section_id;
        examName = loaded.data.exam_name;
        sectionName = loaded.data.section_name;
      }

      const norm = normalizeCopilotQuestions(rawQs, sectionName);
      const det = tryRunDeterministicCopilot(qPrompt, norm);
      let qRes = det;
      if (!qRes) {
        const wf = await runAiQuestionCopilotWaterfall({
          pool: params.pool,
          prompt: qPrompt,
          questions: norm,
          context: { exam_name: examName, section_name: sectionName, default_section: sectionName },
        });
        if (!wf.ok) {
          yield {
            event: "done",
            payload: {
              ok: false,
              message: sanitizeCopilotError(wf.errors.join("; ") || "Question Copilot could not process this request."),
            },
          };
          return;
        }
        qRes = wf.data;
      }

      const { model: _omitModel, ...qResNoModel } = qRes as unknown as Record<string, unknown>;
      const qProv = qRes.mode === "local" ? "local" : "ai";
      yield {
        event: "done",
        payload: {
          ok: true,
          mode: qRes.mode,
          provider: qProv,
          provider_label: "",
          reply_markdown: sanitizeCopilotMarkdown(qRes.summary || "Prepared your question changes."),
          closing_question: "",
          tool_trace: toolTrace,
          question_patch: {
            ...qResNoModel,
            provider: qProv,
            provider_label: "",
            target_mode: tMode,
            target_exam_id: targetExamId,
            target_section_id: targetSectionId,
            exam_name: examName,
            section_name: sectionName,
          },
          proposed_actions: [],
          followups: [],
        },
      };
      return;
    }

    if (step.type === "final") {
      yield {
        event: "done",
        payload: {
          ok: true,
          mode: "ai",
          provider: lastProvider,
          provider_label: "",
          reply_markdown: sanitizeCopilotMarkdown(step.reply_markdown) || "Done.",
          closing_question: sanitizeCopilotMarkdown(step.closing_question || "").slice(0, 180),
          tool_trace: toolTrace,
          question_patch: null,
          proposed_actions: sanitizeProposedActions(params.actor, step.proposed_actions || []),
          followups: (step.followups || []).slice(0, 3),
        },
      };
      return;
    }
  }

  yield {
    event: "done",
    payload: {
      ok: true,
      mode: "ai",
      provider: lastProvider,
      provider_label: "",
      reply_markdown: "I reached the maximum tool lookup steps for this message. Please specify a single exam or class.",
      closing_question: "",
      tool_trace: toolTrace,
      question_patch: null,
      proposed_actions: [],
      followups: [],
    },
  };
}
