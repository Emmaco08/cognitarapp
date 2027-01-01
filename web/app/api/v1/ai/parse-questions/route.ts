import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requireHqAdmin, resolveSchoolAccountForRequest } from "@/lib/auth";
import { decryptSecret, verifyLicenseLeaseEnvelope } from "@/lib/crypto";
import { ensureV290Schema, getPlatformSettings } from "@/lib/platform";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  buildProviderPoolFromSettings,
  parseQuestionsWithFreeAiWaterfall,
} from "@/lib/ai-question-parser";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveCallerContext(req: NextRequest): Promise<
  | { ok: true; actorKey: string; schoolId: string | null; isTrial?: boolean }
  | { ok: false; response: NextResponse }
> {
  // 1. Online Portal teacher/admin session
  const portalGate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (portalGate.ok) {
    return {
      ok: true,
      actorKey: `school:${portalGate.session.schoolId}`,
      schoolId: portalGate.session.schoolId,
    };
  }

  // 1b. Desktop Studio signed-in Cloud Account Bearer token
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

  // 2. Desktop Studio signed Ed25519 license lease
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

  // 3. HQ admin session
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
      { ok: false, error: "unauthorized", message: "Sign in as a teacher or activate CogniTara Studio to use AI Rescue." },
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

export async function GET(req: NextRequest) {
  const caller = await resolveCallerContext(req);
  if (!caller.ok) return caller.response;

  const settings = await getPlatformSettings();
  const byok = await loadSchoolByok(caller.schoolId);
  const pool = buildProviderPoolFromSettings(settings, byok);

  return NextResponse.json({
    ok: true,
    ai_available: pool.length > 0,
    has_school_byok: Boolean(byok),
    providers_count: pool.length,
    provider_labels: pool.map((p) => p.label),
  });
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveCallerContext(req);
    if (!caller.ok) return caller.response;

    const ip = getClientIp(req);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
    }

    let text = String(body.text || "").slice(0, 32000);
    const fileName = String(body.file_name || "").trim();
    const forceAi = Boolean(body.force_ai);
    const rawImages = Array.isArray(body.images)
      ? body.images.filter((x): x is string => typeof x === "string" && x.startsWith("data:image/")).slice(0, 8)
      : [];
    const instructionHint = String(body.instruction_hint || "").trim().slice(0, 300);

    const {
      extractDocumentFromBase64,
      parseStructuredQuestionsFromText,
    } = await import("@/lib/document-extract");

    let docImages: string[] = [];
    let structuredQuestions: Awaited<ReturnType<typeof extractDocumentFromBase64>>["structuredQuestions"] = [];
    let examMeta: Awaited<ReturnType<typeof extractDocumentFromBase64>>["examMeta"] = undefined;
    let deterministicNeedsAi = true;

    if (!text.trim() && typeof body.file_base64 === "string" && body.file_base64.trim()) {
      const extracted = extractDocumentFromBase64(body.file_base64, fileName);
      text = extracted.text.slice(0, 32000);
      docImages = extracted.images;
      structuredQuestions = extracted.structuredQuestions;
      examMeta = extracted.examMeta;
      deterministicNeedsAi = extracted.needsAiRescue;
    } else if (text.trim()) {
      const parsed = parseStructuredQuestionsFromText(text);
      structuredQuestions = parsed.questions;
      examMeta = parsed.examMeta;
      deterministicNeedsAi = parsed.needsAiRescue;
    }

    const images = [...rawImages, ...docImages]
      .filter((x): x is string => typeof x === "string" && x.startsWith("data:image/"))
      .map((img) => {
        const comma = img.indexOf(",");
        if (comma === -1) return img;
        return `${img.slice(0, comma).replace(/image\/jpg/i, "image/jpeg")},${img.slice(comma + 1).replace(/\s+/g, "")}`;
      })
      .slice(0, 8);

    if (!text.trim() && !images.length && !structuredQuestions.length) {
      return NextResponse.json(
        { ok: false, message: "Could not read text or page images from that file. Upload a DOCX, XLSX, CSV, JSON, unlocked PDF, or clear photo." },
        { status: 400 }
      );
    }

    // Fast-path deterministic parse for clean structured files (JSON, CSV, XLSX, clean numbered MCQs with answers)
    const allAnswersDetected = structuredQuestions.length > 0 && structuredQuestions.every((q) => q.answer_detected);
    if (!forceAi && structuredQuestions.length > 0 && !deterministicNeedsAi && allAnswersDetected && !instructionHint) {
      return NextResponse.json({
        ok: true,
        provider: "CogniTara Local Parser",
        provider_id: "local",
        model: "deterministic",
        count: structuredQuestions.length,
        questions: structuredQuestions,
        ...(examMeta ? { exam_meta: examMeta } : {}),
      });
    }

    const settings = await getPlatformSettings();
    const byok = await loadSchoolByok(caller.schoolId);

    // Higher allowance when school brings its own free API key
    const maxPerHour = caller.isTrial ? 12 : byok ? 120 : 25;
    const rlKey = caller.isTrial ? `ai-parse-trial:${ip}` : `ai-parse:${caller.actorKey}:${ip}`;
    const rl = checkRateLimit(rlKey, maxPerHour, 60 * 60 * 1000);
    if (!rl.allowed) {
      if (structuredQuestions.length > 0) {
        return NextResponse.json({
          ok: true,
          provider: "CogniTara Local Parser",
          provider_id: "local",
          model: "deterministic",
          count: structuredQuestions.length,
          questions: structuredQuestions,
          ...(examMeta ? { exam_meta: examMeta } : {}),
        });
      }
      return NextResponse.json(
        {
          ok: false,
          error: "rate_limited",
          message: `Hourly AI Rescue limit reached. Retry in ${Math.ceil(rl.retryAfterSec / 60)} min, or add your own free Gemini/Groq/NVIDIA key in School Settings.`,
        },
        { status: 429 }
      );
    }

    const pool = buildProviderPoolFromSettings(settings, byok);
    const result = await parseQuestionsWithFreeAiWaterfall({
      pool,
      text,
      images,
      instructionHint,
      includeExplanations: Boolean((body as any)?.include_explanations),
    });

    if (!result.ok) {
      if (structuredQuestions.length > 0) {
        return NextResponse.json({
          ok: true,
          provider: "CogniTara Local Parser",
          provider_id: "local",
          model: "deterministic",
          count: structuredQuestions.length,
          questions: structuredQuestions,
          ...(examMeta ? { exam_meta: examMeta } : {}),
        });
      }
      return NextResponse.json(
        {
          ok: false,
          error: "ai_parse_failed",
          message: result.errors[0] || "Could not extract questions with AI right now.",
          details: result.errors,
        },
        { status: pool.length ? 502 : 503 }
      );
    }

    return NextResponse.json({
      ok: true,
      provider: result.providerLabel || result.provider,
      provider_id: result.provider,
      model: result.model,
      count: result.questions.length,
      questions: result.questions,
      ...(examMeta ? { exam_meta: examMeta } : {}),
    });
  } catch (err: any) {
    console.error("AI parse-questions error:", err);
    return NextResponse.json(
      { ok: false, error: "ai_parse_error", message: err?.message || "Unexpected error while parsing document." },
      { status: 500 }
    );
  }
}
