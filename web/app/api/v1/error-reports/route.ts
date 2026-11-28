import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { resolveSchoolAccountForRequest } from "@/lib/auth";
import { ensureV290Schema } from "@/lib/platform";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set([
  "bug",
  "crash",
  "network",
  "exam_room",
  "cloud_sync",
  "licensing",
  "update",
  "other",
]);

/**
 * POST /api/v1/error-reports
 * Receives bug/error reports submitted directly from CogniTara Studio Desktop Settings
 * and stores them in Neon for triage in CogniTara HQ (/hq -> Error Reports).
 */
export async function POST(req: NextRequest) {
  try {
    await ensureV290Schema();
    const ip = getClientIp(req);
    const rl = checkRateLimit(`err-report:${ip}`, 8, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: "rate_limited", message: `Please wait ${rl.retryAfterSec}s before sending another report.` },
        { status: 429 }
      );
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });
    }

    const account = await resolveSchoolAccountForRequest(req);
    const rawCat = String(body.category || "bug").trim().toLowerCase();
    const category = ALLOWED_CATEGORIES.has(rawCat) ? rawCat : "other";
    const subject = String(body.subject || "").trim().slice(0, 160);
    const description = String(body.description || "").trim().slice(0, 4000);
    if (description.length < 8) {
      return NextResponse.json(
        { ok: false, message: "Please describe what happened (at least 8 characters)." },
        { status: 400 }
      );
    }

    const schoolName = String(body.school_name || account?.school?.school_name || "Unknown School").trim().slice(0, 160);
    const schoolEmail = String(body.school_email || account?.user?.email || "").trim().slice(0, 160);
    const appVersion = String(body.app_version || "").trim().slice(0, 32);
    const osInfo = String(body.os_info || "").trim().slice(0, 160);
    const diagnostics =
      body.diagnostics && typeof body.diagnostics === "object"
        ? (body.diagnostics as Record<string, unknown>)
        : {};

    const sql = getSql();
    const inserted = await sql`
      INSERT INTO error_reports (
        school_id, user_id, school_name, school_email, category, subject,
        description, app_version, os_info, diagnostics_json, status
      ) VALUES (
        ${account?.school?.id || null}::uuid,
        ${account?.user?.id || null}::uuid,
        ${schoolName},
        ${schoolEmail},
        ${category},
        ${subject || `Desktop ${category} report`},
        ${description},
        ${appVersion},
        ${osInfo},
        ${JSON.stringify(diagnostics)}::jsonb,
        'new'
      )
      RETURNING id, created_at
    `;

    return NextResponse.json({
      ok: true,
      id: inserted[0]?.id,
      created_at: inserted[0]?.created_at,
      message: "Error report received by CogniTara HQ. Thank you for helping us improve.",
    });
  } catch (err) {
    console.error("Error report POST error:", err);
    return NextResponse.json({ ok: false, message: "Could not submit error report right now." }, { status: 500 });
  }
}
