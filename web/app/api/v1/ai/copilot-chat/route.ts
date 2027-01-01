/**
 * Locked-down server-prompted HQ relay for Offline CogniTara Studio schools without local BYOK keys.
 *
 * Security invariants:
 *   - NEVER accepts arbitrary client-supplied `system` strings.
 *   - Builds the CogniTara Copilot system prompt server-side from verified role + structured fields.
 *   - Rate-limits per user turn (`turn_id`, allowing up to 4 sub-steps per turn without double charging):
 *     60 turns/hr on HQ free pool, 250 turns/hr when School BYOK is configured.
 */

import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requireHqAdmin, resolveSchoolAccountForRequest } from "@/lib/auth";
import { decryptSecret, verifyLicenseLeaseEnvelope } from "@/lib/crypto";
import { ensureV290Schema, getPlatformSettings } from "@/lib/platform";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  buildProviderPoolFromSettings,
  generateQuestionsFromTopicWithWaterfall,
} from "@/lib/ai-question-parser";
import {
  AgentRole,
  ToolChoiceMode,
  ToolObservation,
  runSingleAgentStepWithWaterfall,
  sanitizeCopilotError,
} from "@/lib/copilot-agent-prompt";
import { isSameOriginRequest } from "@/lib/copilot-history";
import { sanitizeRelayedActorProfile, validateDataUrlImage } from "@/lib/copilot-uploads";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_RELAY_BODY_BYTES = 2_500_000;
const MAX_SUBSTEPS_PER_TURN = 7;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// In-memory per-turn sub-step ledger so a single user turn with up to 5 tool rounds + retry + final
// consumes only 1 rate-limit credit instead of 7.
const _turnStepCounts = new Map<string, { count: number; expiresAt: number }>();

function peekTurnSubstep(actorKey: string, turnId: string): { isNewTurn: boolean; exceeded: boolean } {
  const now = Date.now();
  if (_turnStepCounts.size > 4000) {
    for (const [k, v] of _turnStepCounts.entries()) {
      if (v.expiresAt <= now) _turnStepCounts.delete(k);
    }
  }
  const key = `${actorKey}:${turnId}`;
  const existing = _turnStepCounts.get(key);
  if (!existing || existing.expiresAt <= now) {
    return { isNewTurn: true, exceeded: false };
  }
  if (existing.count >= MAX_SUBSTEPS_PER_TURN) {
    return { isNewTurn: false, exceeded: true };
  }
  return { isNewTurn: false, exceeded: false };
}

function recordTurnSubstep(actorKey: string, turnId: string): void {
  const now = Date.now();
  const key = `${actorKey}:${turnId}`;
  const existing = _turnStepCounts.get(key);
  if (!existing || existing.expiresAt <= now) {
    _turnStepCounts.set(key, { count: 1, expiresAt: now + 5 * 60 * 1000 });
  } else {
    existing.count += 1;
  }
}

async function resolveCallerContext(req: NextRequest): Promise<
  | { ok: true; actorKey: string; schoolId: string | null; verifiedRole?: AgentRole; isTrial?: boolean }
  | { ok: false; response: NextResponse }
> {
  const portalGate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (portalGate.ok) {
    return {
      ok: true,
      actorKey: `school:${portalGate.session.schoolId}`,
      schoolId: portalGate.session.schoolId,
      verifiedRole: portalGate.session.role === "admin" ? "admin" : "teacher",
    };
  }

  // Signed-in Desktop Studio Cloud Account Bearer token (takes priority over local trial lease so school BYOK & full limits apply)
  const authHeader = (req.headers.get("authorization") || "").trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    const account = await resolveSchoolAccountForRequest(req).catch(() => null);
    if (account && account.school?.id) {
      return {
        ok: true,
        actorKey: `cloud-school:${account.school.id}`,
        schoolId: String(account.school.id),
      };
    }
  }

  const leaseHeader = (req.headers.get("x-cognitara-license-lease") || "").trim();
  if (leaseHeader) {
    const verified = verifyLicenseLeaseEnvelope(leaseHeader);
    if (verified.valid && verified.licenseId && UUID_RE.test(verified.licenseId)) {
      try {
        const sql = getSql();
        const rows = (await sql`
          SELECT l.school_id, l.status, l.expires_at, COALESCE(s.status, 'active') AS school_status
          FROM licenses l
          LEFT JOIN schools s ON s.id = l.school_id
          WHERE l.id = ${verified.licenseId}::uuid
          LIMIT 1
        `) as Array<Record<string, any>>;
        if (!rows.length) {
          return {
            ok: false,
            response: NextResponse.json({ ok: false, error: "invalid_lease", message: "Licence record not found." }, { status: 403 }),
          };
        }
        const licStatus = String(rows[0].status || "").toLowerCase();
        const schoolStatus = String(rows[0].school_status || "active").toLowerCase();
        const expired = rows[0].expires_at && new Date(rows[0].expires_at).getTime() <= Date.now();
        if (!["active", "issued"].includes(licStatus) || schoolStatus !== "active" || expired) {
          return {
            ok: false,
            response: NextResponse.json({ ok: false, error: "license_inactive", message: "Licence is no longer active." }, { status: 403 }),
          };
        }
        const schoolId = rows[0].school_id ? String(rows[0].school_id) : null;
        return {
          ok: true,
          actorKey: verified.isTrial ? `trial:${verified.hwidHash || verified.licenseId}` : `lease:${verified.licenseId}`,
          schoolId,
          isTrial: Boolean(verified.isTrial),
        };
      } catch {
        return {
          ok: false,
          response: NextResponse.json({ ok: false, error: "license_check_failed", message: "Could not verify licence status." }, { status: 503 }),
        };
      }
    }
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "invalid_lease", message: "Desktop licence lease could not be verified." },
        { status: 401 }
      ),
    };
  }

  const hq = await requireHqAdmin(req);
  if (hq) {
    return { ok: true, actorKey: `hq:${hq.user.id}`, schoolId: null, verifiedRole: "admin" };
  }

  if (portalGate.response.status === 403) {
    return { ok: false, response: portalGate.response };
  }

  return {
    ok: false,
    response: NextResponse.json(
      { ok: false, error: "unauthorized", message: "Sign in or activate CogniTara Studio to use AI Copilot." },
      { status: 401 }
    ),
  };
}

async function loadSchoolByok(schoolId: string | null) {
  if (!schoolId) return null;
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
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
    }
    const caller = await resolveCallerContext(req);
    if (!caller.ok) return caller.response;

    const contentLen = Number(req.headers.get("content-length") || 0);
    if (Number.isFinite(contentLen) && contentLen > MAX_RELAY_BODY_BYTES) {
      return NextResponse.json({ ok: false, error: "payload_too_large", message: "Request exceeds the 2.5 MB relay size limit." }, { status: 413 });
    }
    const rawBody = await req.text().catch(() => null);
    if (rawBody === null) {
      return NextResponse.json({ ok: false, message: "Invalid request payload." }, { status: 400 });
    }
    if (Buffer.byteLength(rawBody, "utf8") > MAX_RELAY_BODY_BYTES) {
      return NextResponse.json({ ok: false, error: "payload_too_large", message: "Request exceeds the 2.5 MB relay size limit." }, { status: 413 });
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

    const turnId = String(body.turn_id || "").trim().slice(0, 48) || `auto-${Date.now()}`;
    const ip = getClientIp(req);
    const [settings, byok] = await Promise.all([getPlatformSettings(), loadSchoolByok(caller.schoolId)]);
    const maxTurnsPerHour = caller.isTrial ? 20 : byok ? 250 : 60;

    const turnState = peekTurnSubstep(caller.actorKey, turnId);
    if (turnState.exceeded) {
      return NextResponse.json(
        { ok: false, error: "turn_step_limit", message: "Maximum agent reasoning steps reached for this message." },
        { status: 429 }
      );
    }
    if (turnState.isNewTurn) {
      const rlKey = caller.isTrial ? `ai-copilot-trial:${ip}` : `ai-copilot-turn:${caller.actorKey}:${ip}`;
      const rl = checkRateLimit(rlKey, maxTurnsPerHour, 60 * 60 * 1000);
      if (!rl.allowed) {
        return NextResponse.json(
          {
            ok: false,
            error: "rate_limited",
            message: `Hourly Copilot turn limit reached. Retry in ${Math.ceil(rl.retryAfterSec / 60)} min, or connect your school's own AI API key in School Settings.`,
          },
          { status: 429 }
        );
      }
    }
    recordTurnSubstep(caller.actorKey, turnId);

    const pool = buildProviderPoolFromSettings(settings, byok);

    // Mode B: Topic-based original MCQ generation relay for Offline Studio Cloud Lease schools
    if (String(body.mode || "").trim().toLowerCase() === "generate_questions") {
      const topic = String(body.topic || "").trim().slice(0, 300);
      if (!topic) {
        return NextResponse.json({ ok: false, message: "Topic is required to generate questions." }, { status: 400 });
      }
      const gen = await generateQuestionsFromTopicWithWaterfall({
        pool,
        topic,
        count: Number(body.count || 5),
        className: String(body.class_name || "").trim().slice(0, 80),
        subject: String(body.subject || "").trim().slice(0, 80),
        difficulty: String(body.difficulty || "mixed").trim().slice(0, 20),
        instructions: String(body.instructions || "").trim().slice(0, 500),
        includeExplanations: Boolean(body.include_explanations),
        bloomSplit:
          body.bloom_split && typeof body.bloom_split === "object" && !Array.isArray(body.bloom_split)
            ? (body.bloom_split as Record<string, number>)
            : null,
      });
      if (!gen.ok || !gen.questions.length) {
        return NextResponse.json(
          { ok: false, message: sanitizeCopilotError(gen.errors?.[0] || "Could not generate questions right now.") },
          { status: 502 }
        );
      }
      return NextResponse.json({
        ok: true,
        provider: "ai",
        provider_label: "",
        questions: gen.questions,
      });
    }

    const message = String(body.message || "").trim().slice(0, 1500);
    if (!message) {
      return NextResponse.json({ ok: false, message: "Message is required." }, { status: 400 });
    }

    const requestedRole: AgentRole = String(body.role || "").toLowerCase() === "admin" ? "admin" : "teacher";
    const role: AgentRole = caller.verifiedRole || requestedRole;
    const pageContext =
      body.page_context && typeof body.page_context === "object" && !Array.isArray(body.page_context)
        ? (body.page_context as Record<string, unknown>)
        : {};
    const history = Array.isArray(body.history)
      ? (body.history as Array<{ role: string; content: string }>).slice(-20)
      : [];
    const toolObservations: ToolObservation[] = Array.isArray(body.tool_observations)
      ? (body.tool_observations as Array<Record<string, unknown>>).slice(0, 20).map((o) => ({
          round: typeof o?.round === "number" ? o.round : undefined,
          call_id: o?.call_id ? String(o.call_id).slice(0, 64) : undefined,
          tool: String(o?.tool || "").trim().slice(0, 64),
          args: o?.args && typeof o.args === "object" && !Array.isArray(o.args) ? (o.args as Record<string, unknown>) : {},
          result: o?.result,
          error: o?.error ? String(o.error).slice(0, 400) : undefined,
        }))
      : [];
    const rawMode = String(body.tool_choice_mode || "auto").trim().toLowerCase();
    const toolChoiceMode: ToolChoiceMode =
      rawMode === "required" || rawMode === "none" ? rawMode : "auto";
    const stagedActionsSummary = Array.isArray(body.staged_actions_summary)
      ? body.staged_actions_summary
          .map((s) => String(s || "").trim().slice(0, 160))
          .filter(Boolean)
          .slice(0, 6)
      : undefined;

    const actorProfile = sanitizeRelayedActorProfile(body.actor_profile);
    const attachmentText = String(body.attachment_text || "").trim().slice(0, 18000);

    const validatedImages: string[] = [];
    if (Array.isArray(body.images)) {
      let totalImgBytes = 0;
      for (const rawImg of body.images.slice(0, 5)) {
        const chk = validateDataUrlImage(rawImg);
        if (!chk.ok) {
          return NextResponse.json({ ok: false, error: "invalid_image", message: chk.error }, { status: 400 });
        }
        totalImgBytes += chk.dataUrl.length;
        if (totalImgBytes > MAX_RELAY_BODY_BYTES) {
          return NextResponse.json(
            { ok: false, error: "payload_too_large", message: "Attached images exceed the 2.5 MB relay limit." },
            { status: 413 }
          );
        }
        validatedImages.push(chk.dataUrl);
      }
    }

    const { sanitizeRelayedMemoryContext } = await import("@/lib/copilot-memory");
    const relayedMem = sanitizeRelayedMemoryContext(
      body.permanent_memories,
      body.working_state,
      body.school_playbooks
    );

    const out = await runSingleAgentStepWithWaterfall({
      pool,
      role,
      pageContext,
      actorProfile,
      history,
      message,
      toolObservations,
      images: validatedImages.length ? validatedImages : undefined,
      attachmentText: attachmentText || undefined,
      toolChoiceMode,
      stagedActionsSummary,
      permanentMemories: relayedMem.permanentMemories,
      schoolPlaybooks: relayedMem.schoolPlaybooks,
      workingState: relayedMem.workingState,
    });

    return NextResponse.json({
      ok: true,
      provider: "ai",
      provider_label: "",
      step: out.step,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: sanitizeCopilotError(err?.message || "Copilot relay failed.") },
      { status: 502 }
    );
  }
}
