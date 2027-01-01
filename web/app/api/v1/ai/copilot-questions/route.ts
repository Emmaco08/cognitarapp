import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requireHqAdmin, resolveSchoolAccountForRequest } from "@/lib/auth";
import { decryptSecret, verifyLicenseLeaseEnvelope } from "@/lib/crypto";
import { ensureV290Schema, getPlatformSettings } from "@/lib/platform";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { buildProviderPoolFromSettings } from "@/lib/ai-question-parser";
import {
  normalizeCopilotQuestions,
  runAiQuestionCopilotWaterfall,
  tryRunDeterministicCopilot,
} from "@/lib/ai-question-copilot";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveCallerContext(req: NextRequest): Promise<
  | { ok: true; actorKey: string; schoolId: string | null; isTrial?: boolean }
  | { ok: false; response: NextResponse }
> {
  const portalGate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (portalGate.ok) {
    return {
      ok: true,
      actorKey: `school:${portalGate.session.schoolId}`,
      schoolId: portalGate.session.schoolId,
    };
  }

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
    return {
      ok: true,
      actorKey: `hq:${hq.user.id}`,
      schoolId: null,
    };
  }

  return {
    ok: false,
    response: NextResponse.json(
      { ok: false, error: "unauthorized", message: "Sign in as a teacher or activate CogniTara Studio to use AI Copilot." },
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
      FROM schools
      WHERE id = ${schoolId}::uuid
      LIMIT 1
    `;
    if (!rows.length) return null;
    const r = rows[0] as Record<string, any>;
    const provider = String(r.ai_provider || "").trim().toLowerCase();
    const apiKey = decryptSecret(String(r.ai_api_key_enc || ""));
    if (!provider || !apiKey) return null;
    return {
      provider,
      apiKey,
      modelOverride: String(r.ai_model_override || "").trim(),
    };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveCallerContext(req);
    if (!caller.ok) return caller.response;

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
    }

    const prompt = String(body.prompt || "").trim().slice(0, 1200);
    const rawQuestions = Array.isArray(body.questions) ? body.questions.slice(0, 120) : [];
    const rawCtx = (body.context && typeof body.context === "object" ? body.context : {}) as Record<string, unknown>;
    const context = {
      exam_name: String(rawCtx.exam_name || "").trim().slice(0, 140),
      section_name: String(rawCtx.section_name || "").trim().slice(0, 140),
      default_section: String(rawCtx.default_section || rawCtx.section_name || "Section A").trim().slice(0, 140),
    };

    if (!prompt) {
      return NextResponse.json(
        { ok: false, message: "Enter an instruction for the AI Copilot (e.g. 'Check all answers' or 'Remove Q10')." },
        { status: 400 }
      );
    }

    const questions = normalizeCopilotQuestions(rawQuestions, context.default_section || "Section A");
    const isGenerateEmpty = !questions.length && /\b(?:generate|create|add|write|make)\b/i.test(prompt);
    if (!questions.length && !isGenerateEmpty) {
      return NextResponse.json(
        { ok: false, message: "Load or add at least one question before running this instruction." },
        { status: 400 }
      );
    }

    // Layer 1: Instant Zero-Quota Local Engine (bypasses rate limit!)
    if (questions.length) {
      const localRes = tryRunDeterministicCopilot(prompt, questions);
      if (localRes) {
        return NextResponse.json(localRes);
      }
    }

    // Layer 2: Rate-limited Free AI Waterfall (School BYOK first, then HQ free keys)
    const ip = getClientIp(req);
    const settings = await getPlatformSettings();
    const byok = await loadSchoolByok(caller.schoolId);
    const maxPerHour = caller.isTrial ? 15 : byok ? 150 : 35;
    const rlKey = caller.isTrial ? `ai-copilot-trial:${ip}` : `ai-copilot:${caller.actorKey}:${ip}`;
    const rl = checkRateLimit(rlKey, maxPerHour, 60 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "rate_limited",
          message: `Hourly AI Copilot limit reached. Retry in ${Math.ceil(rl.retryAfterSec / 60)} min, or connect your own free NVIDIA/Gemini/Groq key in School Settings.`,
        },
        { status: 429 }
      );
    }

    const pool = buildProviderPoolFromSettings(settings, byok);
    const result = await runAiQuestionCopilotWaterfall({
      pool,
      prompt,
      questions,
      context,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: "ai_unavailable",
          message: result.errors[0] || "All free AI providers are currently busy. Please retry shortly.",
          details: result.errors,
        },
        { status: 502 }
      );
    }

    return NextResponse.json(result.data);
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Unexpected error running AI Copilot." },
      { status: 500 }
    );
  }
}
