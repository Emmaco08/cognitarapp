import { loadRecentTasks } from "@/lib/copilot-memory";
import { mobileContinuation } from "@/lib/copilot-continuation";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { ensureV290Schema, getPlatformSettings } from "@/lib/platform";
import { ensurePortalAuthoringSchema } from "@/lib/portal-schema";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { buildProviderPoolFromSettings } from "@/lib/ai-question-parser";
import { runPortalAgentCopilot } from "@/lib/ai-agent-copilot";
import { sanitizeCopilotError } from "@/lib/copilot-agent-prompt";
import { PortalActor } from "@/lib/copilot-tools";
import {
  appendOrReplacePortalMessage,
  createPortalThread,
  isSameOriginRequest,
  loadPortalThreadHistoryForAgent,
  verifyPortalThreadOwner,
} from "@/lib/copilot-history";
import {
  MAX_ATTACHMENTS,
  MAX_VISION_IMAGES,
  ValidateAttachmentsResult,
  validateOnlineAttachments,
} from "@/lib/copilot-uploads";
import { resolveReadyUploadIdsForAgent } from "@/lib/copilot-upload-sessions";
import {
  V12Phase,
  detectAccidentalCredentialInput,
  getCopilotV12Capabilities,
  stripSecretsFromPayload,
} from "@/lib/copilot-v12";
import { recordPortalFeatureUsage } from "@/lib/usage-telemetry";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AGENT_BODY_BYTES = 3_500_000;

function inferV12PhaseAndGlyph(label: string): { phase: V12Phase; glyph: string } {
  const s = String(label || "").toLowerCase();
  if (/web|search|brows|source|internet|online/.test(s)) return { phase: "research", glyph: "search" };
  if (/scan|ocr|photo|image|document|extract|paper page/.test(s)) return { phase: "scan", glyph: "scan" };
  if (/sav|memory|preference|stor/.test(s)) return { phase: "save", glyph: "saving" };
  if (/writ|draft|generat|question|remediat/.test(s)) return { phase: "write", glyph: "draft" };
  if (/check|verif|audit|readiness|validat/.test(s)) return { phase: "check", glyph: "verify" };
  if (/analy|score|result|stat|risk|compare|trend|doctor/.test(s)) return { phase: "analyse", glyph: "analyse" };
  if (/plan|prepar|stag|action/.test(s)) return { phase: "plan", glyph: "plan" };
  if (/student|teacher|class|people|account|roster/.test(s)) return { phase: "read", glyph: "people" };
  if (/school|overview|briefing/.test(s)) return { phase: "read", glyph: "school" };
  if (/read|fetch|load|lookup|exam|section/.test(s)) return { phase: "read", glyph: "read" };
  return { phase: "resolve", glyph: "robot" };
}

async function loadSchoolByok(schoolId: string) {
  try {
    await ensureV290Schema();
    const sql = getSql();
    const rows = await sql`
      SELECT ai_provider, ai_api_key_enc, ai_model_override
      FROM schools WHERE id = ${schoolId}::uuid LIMIT 1
    `;
    if (!rows.length) return null;
    const r = rows[0] as Record<string, any>;
    const provider = String(r.ai_provider || "").trim().toLowerCase();
    const apiKey = decryptSecret(String(r.ai_api_key_enc || ""));
    if (!provider || !apiKey) return null;
    return { provider, apiKey, modelOverride: String(r.ai_model_override || "").trim() };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const contentLen = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(contentLen) && contentLen > MAX_AGENT_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "payload_too_large", message: "Request exceeds the 3.5 MB size limit." }, { status: 413 });
  }
  const rawBody = await req.text().catch(() => null);
  if (rawBody === null) {
    return NextResponse.json({ ok: false, message: "Invalid request payload." }, { status: 400 });
  }
  if (Buffer.byteLength(rawBody, "utf8") > MAX_AGENT_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "payload_too_large", message: "Request exceeds the 3.5 MB size limit." }, { status: 413 });
  }
  let body: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(rawBody);
    body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    body = null;
  }
  if (!body) {
    return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
  }

  const privacy: "standard" | "private" =
    String(body.privacy || "").trim().toLowerCase() === "private" ? "private" : "standard";
  const isPrivateMode = privacy === "private";
  const runId = crypto.randomUUID();
  const clientTurnId = String(body.client_turn_id || "").trim().slice(0, 80) || crypto.randomUUID();
  const replyToId = String(body.reply_to || "").trim().slice(0, 80) || undefined;
  const choiceId = String(body.choice_id || "").trim().slice(0, 80) || undefined;
  const capabilities = getCopilotV12Capabilities();

  if (!isPrivateMode) {
    void recordPortalFeatureUsage({
      schoolId: session.schoolId,
      featureKey: session.role === "admin" ? "admin_copilot" : "teacher_copilot",
      role: session.role,
      actorId: session.localId,
      userAgent: req.headers.get("user-agent"),
    });
  }

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  // Validate inline legacy attachments and durable V12 upload IDs
  const inlineAttRes = validateOnlineAttachments(body.attachments, MAX_AGENT_BODY_BYTES);
  if (!inlineAttRes.ok) {
    return NextResponse.json({ ok: false, error: "invalid_attachment", message: inlineAttRes.error }, { status: 400 });
  }

  let attRes: ValidateAttachmentsResult = inlineAttRes;
  if (Array.isArray(body.attachment_ids) && body.attachment_ids.length > 0) {
    const durableRes = await resolveReadyUploadIdsForAgent(actor, body.attachment_ids);
    if (!durableRes.ok) {
      return NextResponse.json({ ok: false, error: "upload_not_ready", message: durableRes.error }, { status: 400 });
    }
    const mergedAttachments = [...durableRes.attachments, ...inlineAttRes.attachments];
    if (mergedAttachments.length > MAX_ATTACHMENTS) {
      return NextResponse.json(
        { ok: false, error: "too_many_attachments", message: `You can attach up to ${MAX_ATTACHMENTS} files per message.` },
        { status: 400 }
      );
    }
    const mergedImages = [...durableRes.images, ...inlineAttRes.images].slice(0, MAX_VISION_IMAGES);
    const mergedText = [durableRes.combinedText, inlineAttRes.combinedText].filter(Boolean).join("\n\n").slice(0, 24_000);
    attRes = {
      ok: true,
      attachments: mergedAttachments,
      images: mergedImages,
      combinedText: mergedText,
      localQuestions: [...durableRes.localQuestions, ...inlineAttRes.localQuestions],
      meta: [...durableRes.meta, ...inlineAttRes.meta],
    };
  }

  let message = String(body.message || "").trim().slice(0, 1500);
  if (!message && attRes.attachments.length) {
    message = "Extract questions from the attached file.";
  }
  if (!message) {
    return NextResponse.json({ ok: false, message: "Enter a message for Copilot." }, { status: 400 });
  }

  const wantsNdjson = (req.headers.get("accept") || "").toLowerCase().includes("application/x-ndjson");

  // V12 Security Guard: intercept accidental plaintext credentials BEFORE LLM, logs, or persistence
  if (detectAccidentalCredentialInput(message)) {
    const safePayload = {
      ok: true,
      error_code: "accidental_credential",
      privacy,
      run_id: runId,
      turn_id: clientTurnId,
      capabilities,
      reply_markdown:
        "I stopped before saving that message because it looks like it includes a password or passcode. Never type passwords into Copilot chat.\n\nInstead, ask me to create or reset the account and use the private **Sign-in details** handover sheet to reveal or set the password safely.",
      proposed_actions: [],
      followups: {
        mode: "cards",
        items: [
          {
            label: "Create account with secure handover",
            prompt: "Register a new account and generate sign-in details in the private handover sheet",
          },
          {
            label: "Reset an account password safely",
            prompt: "Reset a user's sign-in password using the private handover sheet",
          },
        ],
      },
    };
    if (wantsNdjson) {
      const line = `${JSON.stringify({
        event: "done",
        type: "done",
        run_id: runId,
        turn_id: clientTurnId,
        seq: 1,
        payload: safePayload,
      })}\n`;
      return new NextResponse(line, {
        status: 200,
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-store, no-transform",
        },
      });
    }
    return NextResponse.json(safePayload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const clientHistory = Array.isArray(body.history)
    ? (body.history as Array<{ role: string; content: string }>).slice(-20)
    : [];
  const rawPageContext =
    body.page_context && typeof body.page_context === "object" && !Array.isArray(body.page_context)
      ? { ...(body.page_context as Record<string, unknown>) }
      : {};
  const clientHeader = String(req.headers.get("x-cognitara-client") || "").trim().toLowerCase();
  if (
    clientHeader === "mobile" ||
    String(rawPageContext.surface || "").trim().toLowerCase() === "mobile" ||
    String(rawPageContext.platform || "").trim().toLowerCase() === "mobile"
  ) {
    rawPageContext.surface = "mobile";
  }
  if (body.web_search === true) {
    rawPageContext.web_search_requested = true;
  }
  if (replyToId) rawPageContext.reply_to = replyToId;
  if (choiceId) rawPageContext.choice_id = choiceId;
  if (isPrivateMode) rawPageContext.privacy = "private";

  const pageContext: Record<string, unknown> = rawPageContext;
  const reqThreadId = isPrivateMode ? "" : String(body.thread_id || "").trim();
  const regenerateMessageId = isPrivateMode ? null : String(body.regenerate_message_id || "").trim() || null;

  const {
    getPortalMemorySettings,
    getPortalThreadWorkingState,
    mergePortalThreadWorkingState,
    recordAndCheckLearningSuggestion,
  } = await import("@/lib/copilot-memory");

  let verifiedThread: { id: string; title: string } | null = null;
  let history = clientHistory;
  let workingState: Record<string, unknown> = {};
  if (!isPrivateMode && reqThreadId) {
    verifiedThread = await verifyPortalThreadOwner(actor, reqThreadId);
    if (!verifiedThread) {
      return NextResponse.json({ ok: false, error: "not_found", message: "Conversation thread not found." }, { status: 404 });
    }
    const [serverHist, serverWs] = await Promise.all([
      loadPortalThreadHistoryForAgent(actor, verifiedThread.id, 10).catch(() => []),
      getPortalThreadWorkingState(actor, verifiedThread.id).catch(() => ({})),
    ]);
    if (serverHist.length) {
      history = serverHist;
    }
    workingState = serverWs as Record<string, unknown>;
  }

  const ip = getClientIp(req);
  const [settings, byok, memorySettings] = await Promise.all([
    getPlatformSettings(),
    loadSchoolByok(session.schoolId),
    isPrivateMode
      ? Promise.resolve({
          memory_enabled: false,
          allow_recall: false,
          allow_learning: false,
          allow_recent_context: false,
        })
      : getPortalMemorySettings(actor).catch(() => ({
          memory_enabled: false,
          allow_recall: false,
          allow_learning: false,
          allow_recent_context: false,
        })),
    ensurePortalAuthoringSchema(),
  ]);
  const maxTurns = byok ? 250 : 60;
  const rl = checkRateLimit(`portal-copilot:${session.schoolId}:${session.localId}:${ip}`, maxTurns, 60 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "rate_limited",
        message: `Hourly Copilot limit reached. Retry in ${Math.ceil(rl.retryAfterSec / 60)} min, or connect your school's own AI API key in School Settings.`,
      },
      { status: 429 }
    );
  }

  const finalizeDone = async (payload: Record<string, unknown>) => {
    if (!payload) return payload;
    const scrubbed = stripSecretsFromPayload(payload) as Record<string, unknown>;
    const wsPatch =
      scrubbed.working_state_patch && typeof scrubbed.working_state_patch === "object"
        ? (scrubbed.working_state_patch as Record<string, unknown>)
        : null;
    const cleanPayload: Record<string, unknown> = {
      ...scrubbed,
      privacy,
      ephemeral: isPrivateMode || undefined,
      run_id: runId,
      turn_id: clientTurnId,
      capabilities,
    };
    delete cleanPayload.working_state_patch;
    if (pageContext.surface === "mobile" && cleanPayload.ok) {
      const hints = !isPrivateMode && memorySettings.allow_recent_context && memorySettings.allow_recall &&
        /^(hi|hey|hello|thanks)\b/i.test(message) ? await loadRecentTasks(actor,verifiedThread?.id || null,message).catch(()=>[]) : [];
      const follow = await mobileContinuation(cleanPayload,message,actor.role,pool,54000-(Date.now()-startedAt),hints).catch(()=>({}));
      Object.assign(cleanPayload,stripSecretsFromPayload(follow));
    }

    if (!cleanPayload.ok || isPrivateMode) {
      return cleanPayload;
    }

    try {
      const thId = verifiedThread ? verifiedThread.id : (await createPortalThread(actor, "")).id;
      const saved = await appendOrReplacePortalMessage({
        actor,
        threadId: thId,
        prompt: message,
        payload: cleanPayload,
        attachmentsMeta: attRes.meta as unknown as Array<Record<string, unknown>>,
        replaceMessageId: regenerateMessageId,
      });

      if (memorySettings.allow_recent_context) {
        const task = /\b(?:scores?|results?|grades?)\b/i.test(message) ? "Results analysis"
          : /\b(?:questions?|worksheet|mcqs?)\b/i.test(message) ? "Question preparation"
          : /\b(?:registrations?|admissions?)\b/i.test(message) ? "Registration review" : "";
        // Store safe activity labels, never full prompts or learner identities.
        const topics=[
          [/\b(?:calculus|derivatives?|integrals?|differentiat\w+)\b/i,"Calculus"],
          [/\b(?:mechanics|kinematics|physics)\b/i,"Physics"],
          [/\b(?:geometry|algebra|mathematics)\b/i,"Mathematics"],
          [/\b(?:biology|genetics)\b/i,"Biology"],
          [/\b(?:chemistry|stoichiometry)\b/i,"Chemistry"],
          [/\b(?:live attempts|live sittings|exam warnings?)\b/i,"Live sittings"],
          [/\b(?:section|sections|exam settings)\b/i,"Exam setup"],
          [/\b(?:at risk|at-risk|remediation)\b/i,"Learning support"],
        ] as const;
        const focus=topics.filter(([pattern])=>pattern.test(message)).map(([,label])=>label);
        const topic=[...focus,task].filter(Boolean).join(" / ").slice(0,120);
        const patch = { ...(topic ? {last_topic: topic} : {}), ...wsPatch };
        if (Object.keys(patch).length) await mergePortalThreadWorkingState(actor, thId, patch).catch(() => {});
      }
      let learningSuggestion: Record<string, unknown> | null = null;
      if (
        capabilities.pattern_learning &&
        memorySettings.allow_learning &&
        attRes.attachments.length === 0 &&
        !replyToId
      ) {
        const cand = await recordAndCheckLearningSuggestion(actor, thId, message).catch(() => null);
        if (cand) {
          learningSuggestion = cand as unknown as Record<string, unknown>;
        }
      }

      return {
        ...cleanPayload,
        thread_id: saved.thread_id,
        thread_title: saved.thread_title,
        message_id: saved.id,
        revision: saved.revision,
        ...(learningSuggestion ? { learning_suggestion: learningSuggestion } : {}),
      };
    } catch {
      return cleanPayload;
    }
  };

  const pool = buildProviderPoolFromSettings(settings, byok);

  if (wantsNdjson) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let seq = 0;
        try {
          for await (const ev of runPortalAgentCopilot({
            actor,
            message,
            history,
            pageContext,
            pool,
            validatedAttachments: attRes,
            threadId: verifiedThread?.id || null,
            workingState,
            privacy,
            memorySettings,
          })) {
            seq += 1;
            if (ev.event === "done" && ev.payload) {
              const enriched = await finalizeDone(ev.payload);
              controller.enqueue(
                encoder.encode(
                  `${JSON.stringify({
                    event: "done",
                    type: "done",
                    run_id: runId,
                    turn_id: clientTurnId,
                    seq,
                    payload: enriched,
                  })}\n`
                )
              );
            } else if (ev.event === "status") {
              const { phase, glyph } = inferV12PhaseAndGlyph(ev.label);
              controller.enqueue(
                encoder.encode(
                  `${JSON.stringify({
                    event: "status",
                    type: "status",
                    run_id: runId,
                    turn_id: clientTurnId,
                    seq,
                    phase,
                    glyph,
                    label: ev.label,
                  })}\n`
                )
              );
            } else {
              controller.enqueue(
                encoder.encode(
                  `${JSON.stringify({
                    ...ev,
                    type: ev.event,
                    run_id: runId,
                    turn_id: clientTurnId,
                    seq,
                  })}\n`
                )
              );
            }
          }
        } catch (err: any) {
          seq += 1;
          controller.enqueue(
            encoder.encode(
              `${JSON.stringify({
                event: "error",
                type: "error",
                run_id: runId,
                turn_id: clientTurnId,
                seq,
                code: "agent_error",
                retryable: true,
                message: sanitizeCopilotError(err?.message || "Copilot failed."),
              })}\n`
            )
          );
        } finally {
          controller.close();
        }
      },
    });
    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
      },
    });
  }

  let finalPayload: Record<string, unknown> | null = null;
  for await (const ev of runPortalAgentCopilot({
    actor,
    message,
    history,
    pageContext,
    pool,
    validatedAttachments: attRes,
    threadId: verifiedThread?.id || null,
    workingState,
    privacy,
    memorySettings,
  })) {
    if (ev.event === "done") finalPayload = await finalizeDone(ev.payload);
  }
  if (!finalPayload) {
    return NextResponse.json(
      { ok: false, message: "Copilot did not return a response." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.json(finalPayload, {
    status: finalPayload.ok ? 200 : 502,
    headers: { "Cache-Control": "no-store" },
  });
}

