/**
 * Offline CogniTara Studio Copilot Feedback Ingest Endpoint (Developer HQ Only).
 *
 * Security:
 * - Authenticated strictly via Ed25519 `x-cognitara-license-lease` header.
 * - Scopes `source_key` under the verified `licenseId` so one desktop installation
 *   cannot overwrite or delete another school's feedback report.
 * - Rate limited to 60 requests/min per license + IP.
 */

import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { verifyLicenseLeaseEnvelope } from "@/lib/crypto";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { upsertOrDeleteCopilotFeedbackReport } from "@/lib/copilot-feedback-hq";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const leaseHeader = (req.headers.get("x-cognitara-license-lease") || "").trim();
  if (!leaseHeader) {
    return NextResponse.json(
      { ok: false, error: "unauthorized", message: "Desktop licence lease required." },
      { status: 401 }
    );
  }
  const verified = verifyLicenseLeaseEnvelope(leaseHeader);
  if (!verified.valid || !verified.licenseId) {
    return NextResponse.json(
      { ok: false, error: "invalid_lease", message: "Desktop licence lease could not be verified." },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(`copilot-fb-ingest:${verified.licenseId}:${getClientIp(req)}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many feedback sync requests." }, { status: 429 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
  }

  const msgId = String(body.message_id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  const rev = Math.max(1, Math.min(999, Math.floor(Number(body.message_revision || 1) || 1)));
  if (!msgId) {
    return NextResponse.json({ ok: false, message: "message_id is required." }, { status: 400 });
  }

  let schoolId: string | null = null;
  let schoolName = String(verified.schoolName || body.school_name || "Offline Studio").trim();
  try {
    const sql = getSql();
    const rows = (await sql`
      SELECT l.school_id, s.school_name
      FROM licenses l
      LEFT JOIN schools s ON s.id = l.school_id
      WHERE l.id = ${verified.licenseId}::uuid
      LIMIT 1
    `) as Array<Record<string, any>>;
    if (rows.length) {
      if (rows[0].school_id) schoolId = String(rows[0].school_id);
      if (rows[0].school_name) schoolName = String(rows[0].school_name);
    }
  } catch {
    // Non-fatal: fall back to lease schoolName
  }

  // Bind source_key strictly to the verified licenseId namespace
  const scopedKey = `offline:${verified.licenseId.slice(0, 12)}:${msgId}:r${rev}`;
  const rawFb = String(body.feedback || "").trim().toLowerCase();
  if (rawFb !== "up" && rawFb !== "down" && rawFb !== "") {
    return NextResponse.json({ ok: false, message: "Invalid feedback value." }, { status: 400 });
  }
  const actorRole: "teacher" | "admin" = String(body.actor_role || "").toLowerCase() === "admin" ? "admin" : "teacher";

  const saved = await upsertOrDeleteCopilotFeedbackReport({
    sourceKey: scopedKey,
    platform: "offline",
    schoolId,
    schoolName,
    licenseId: verified.licenseId,
    actorRole,
    actorName: String(body.actor_name || actorRole),
    threadId: String(body.thread_id || ""),
    messageId: msgId,
    messageRevision: rev,
    feedback: rawFb as "up" | "down" | "",
    action: String(body.action || "") === "delete" ? "delete" : "upsert",
    reasons: Array.isArray(body.reasons) ? body.reasons : [],
    comment: String(body.comment || ""),
    promptText: String(body.prompt_text || ""),
    replyMarkdown: String(body.reply_markdown || ""),
    toolTrace: Array.isArray(body.tool_trace) ? body.tool_trace : [],
    pageType: String(body.page_type || ""),
  });

  if (!saved.ok) {
    return NextResponse.json({ ok: false, message: "Invalid feedback report payload." }, { status: 400 });
  }
  return NextResponse.json({ ok: true, source_key: scopedKey }, { status: 200 });
}
