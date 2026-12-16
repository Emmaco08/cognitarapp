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
import { validateOnlineAttachments } from "@/lib/copilot-uploads";
import { recordPortalFeatureUsage } from "@/lib/usage-telemetry";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AGENT_BODY_BYTES = 3_500_000;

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
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  void recordPortalFeatureUsage({
    schoolId: session.schoolId,
    featureKey: session.role === "admin" ? "admin_copilot" : "teacher_copilot",
    role: session.role,
    actorId: session.localId,
    userAgent: req.headers.get("user-agent"),
  });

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

  const attRes = validateOnlineAttachments(body.attachments, MAX_AGENT_BODY_BYTES);
  if (!attRes.ok) {
    return NextResponse.json({ ok: false, error: "invalid_attachment", message: attRes.error }, { status: 400 });
  }

  let message = String(body.message || "").trim().slice(0, 1500);
  if (!message && attRes.attachments.length) {
    message = "Extract questions from the attached file.";
  }
  if (!message) {
    return NextResponse.json({ ok: false, message: "Enter a message for Copilot." }, { status: 400 });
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
  const pageContext: Record<string, unknown> = rawPageContext;
  const reqThreadId = String(body.thread_id || "").trim();
  const regenerateMessageId = String(body.regenerate_message_id || "").trim() || null;

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  const { getPortalThreadWorkingState, mergePortalThreadWorkingState } = await import("@/lib/copilot-memory");

  let verifiedThread: { id: string; title: string } | null = null;
  let history = clientHistory;
  let workingState: Record<string, unknown> = {};
  if (reqThreadId) {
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
  const [settings, byok] = await Promise.all([
    getPlatformSettings(),
    loadSchoolByok(session.schoolId),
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

  const persistDone = async (payload: Record<string, unknown>) => {
    if (!payload || !payload.ok) return payload;
    const wsPatch =
      payload.working_state_patch && typeof payload.working_state_patch === "object"
        ? (payload.working_state_patch as Record<string, unknown>)
        : null;
    const cleanPayload: Record<string, unknown> = { ...payload };
    delete cleanPayload.working_state_patch;
    try {
      const thId = verifiedThread ? verifiedThread.id : (await createPortalThread(actor, "")).id;
      if (wsPatch && Object.keys(wsPatch).length) {
        await mergePortalThreadWorkingState(actor, thId, wsPatch).catch(() => {});
      }
      const saved = await appendOrReplacePortalMessage({
        actor,
        threadId: thId,
        prompt: message,
        payload: cleanPayload,
        attachmentsMeta: attRes.meta as unknown as Array<Record<string, unknown>>,
        replaceMessageId: regenerateMessageId,
      });
      return {
        ...cleanPayload,
        thread_id: saved.thread_id,
        thread_title: saved.thread_title,
        message_id: saved.id,
        revision: saved.revision,
      };
    } catch {
      return cleanPayload;
    }
  };

  const pool = buildProviderPoolFromSettings(settings, byok);
  const wantsNdjson = (req.headers.get("accept") || "").toLowerCase().includes("application/x-ndjson");

  if (wantsNdjson) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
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
          })) {
            if (ev.event === "done" && ev.payload) {
              const enriched = await persistDone(ev.payload);
              controller.enqueue(encoder.encode(`${JSON.stringify({ event: "done", payload: enriched })}\n`));
            } else {
              controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`));
            }
          }
        } catch (err: any) {
          controller.enqueue(
            encoder.encode(`${JSON.stringify({ event: "error", message: sanitizeCopilotError(err?.message || "Copilot failed.") })}\n`)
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
        "Cache-Control": "no-cache, no-transform",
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
  })) {
    if (ev.event === "done") finalPayload = await persistDone(ev.payload);
  }
  if (!finalPayload) {
    return NextResponse.json({ ok: false, message: "Copilot did not return a response." }, { status: 500 });
  }
  return NextResponse.json(finalPayload, { status: finalPayload.ok ? 200 : 502 });
}

