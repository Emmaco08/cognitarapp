import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { ensureV290Schema, getPlatformSettings } from "@/lib/platform";
import { ensurePortalAuthoringSchema } from "@/lib/portal-schema";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { buildProviderPoolFromSettings } from "@/lib/ai-question-parser";
import { runPortalAgentCopilot } from "@/lib/ai-agent-copilot";
import { PortalActor } from "@/lib/copilot-tools";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
  }

  const message = String(body.message || "").trim().slice(0, 1500);
  if (!message) {
    return NextResponse.json({ ok: false, message: "Enter a message for Copilot." }, { status: 400 });
  }
  const history = Array.isArray(body.history)
    ? (body.history as Array<{ role: string; content: string }>).slice(-10)
    : [];
  const pageContext =
    body.page_context && typeof body.page_context === "object" && !Array.isArray(body.page_context)
      ? (body.page_context as Record<string, unknown>)
      : {};

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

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
        message: `Hourly Copilot limit reached. Retry in ${Math.ceil(rl.retryAfterSec / 60)} min, or connect your own free NVIDIA/Gemini/Groq key in School Settings.`,
      },
      { status: 429 }
    );
  }

  const pool = buildProviderPoolFromSettings(settings, byok);
  const wantsNdjson = (req.headers.get("accept") || "").toLowerCase().includes("application/x-ndjson");

  if (wantsNdjson) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const ev of runPortalAgentCopilot({ actor, message, history, pageContext, pool })) {
            controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`));
          }
        } catch (err: any) {
          controller.enqueue(
            encoder.encode(`${JSON.stringify({ event: "error", message: String(err?.message || "Copilot failed.") })}\n`)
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
  for await (const ev of runPortalAgentCopilot({ actor, message, history, pageContext, pool })) {
    if (ev.event === "done") finalPayload = ev.payload;
  }
  if (!finalPayload) {
    return NextResponse.json({ ok: false, message: "Copilot did not return a response." }, { status: 500 });
  }
  return NextResponse.json(finalPayload, { status: finalPayload.ok ? 200 : 502 });
}
