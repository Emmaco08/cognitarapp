/**
 * CogniTara Global Agentic Copilot - Online Cloud Portal 3-Tier Agent Orchestrator.
 * Mirrors Offline Studio (`cognitara/services/ai_agent_copilot.py`) 1-to-1.
 */

import { getSql } from "./db";
import { AiProviderSpec } from "./ai-question-parser";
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
  sanitizeCopilotMarkdown,
} from "./copilot-agent-prompt";
import {
  PortalActor,
  buildPortalActorProfile,
  resolvePortalExamForActor,
  runPortalReadTool,
  safeRelativeHref,
} from "./copilot-tools";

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

export async function* runPortalAgentCopilot(params: {
  actor: PortalActor;
  message: string;
  history: Array<{ role: string; content: string }>;
  pageContext: Record<string, unknown>;
  pool: AiProviderSpec[];
}): AsyncGenerator<AgentStreamEvent> {
  const cleanMsg = String(params.message || "").trim().slice(0, 1500);
  if (!cleanMsg) {
    yield { event: "done", payload: { ok: false, message: "Enter a message for Copilot." } };
    return;
  }

  const ctx = params.pageContext || {};
  const stagedQs = Array.isArray(ctx.staged_questions) ? (ctx.staged_questions as Array<Record<string, unknown>>) : [];
  const activeSecId = ctx.section_id ? Number(ctx.section_id) : undefined;

  // Tier 1 Fast-Path: Instant local deterministic question edits (<5 ms, $0 quota)
  if (stagedQs.length) {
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
  } else if (activeSecId) {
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
  yield { event: "status", label: "Thinking..." };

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
          message: `Copilot could not reach an AI provider right now (${String(err?.message || "unavailable")}).`,
        },
      };
      return;
    }

    lastProvider = llmOut.provider;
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
              message: wf.errors.join("; ") || "Question Copilot could not process this request.",
            },
          };
          return;
        }
        qRes = wf.data;
      }

      yield {
        event: "done",
        payload: {
          ok: true,
          mode: qRes.mode,
          provider: qRes.provider,
          provider_label: "",
          reply_markdown: sanitizeCopilotMarkdown(qRes.summary || "Prepared your question changes."),
          closing_question: "",
          tool_trace: toolTrace,
          question_patch: {
            ...qRes,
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
