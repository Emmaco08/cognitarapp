import { getPortalMemorySettings, loadRecentTasks } from "@/lib/copilot-memory";
/**
 * Dynamic Time-of-Day & Page-Aware AI Welcome Endpoint.
 *
 * - GET  /api/v1/ai/copilot-welcome?local_hour=14&page_type=dashboard&exam_id=&refresh=0
 *        Online Portal Teacher/Admin session only.
 * - POST /api/v1/ai/copilot-welcome
 *        Offline CogniTara Studio Cloud-Lease relay authenticated via Ed25519 `x-cognitara-license-lease`.
 *
 * Uses its OWN dedicated rate-limit bucket (`welcome:<actorKey>`, 12 AI calls/hr) so drawer opens NEVER
 * consume the 60 turns/hr chat quota.
 */

import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { resolveSchoolAccountForRequest } from "@/lib/auth";
import { decryptSecret, verifyLicenseLeaseEnvelope } from "@/lib/crypto";
import { ensureV290Schema, getPlatformSettings } from "@/lib/platform";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { buildProviderPoolFromSettings } from "@/lib/ai-question-parser";
import { PortalActor } from "@/lib/copilot-tools";
import {
  collectPortalWelcomeSnapshot,
  generateWelcomeFromSnapshot,
  sanitizeRelayedWelcomeSnapshot,
} from "@/lib/copilot-welcome";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const sp = req.nextUrl.searchParams;
  const rawHour = Number(sp.get("local_hour"));
  const localHour = Number.isFinite(rawHour) ? rawHour : new Date().getUTCHours();
  const pageType = String(sp.get("page_type") || "dashboard").trim().slice(0, 32);
  const rawExamId = Number(sp.get("exam_id"));
  const examId = Number.isFinite(rawExamId) && rawExamId > 0 ? Math.floor(rawExamId) : null;
  const forceRefresh = sp.get("refresh") === "1" || sp.get("refresh") === "true";
  const surfaceParam = String(sp.get("surface") || req.headers.get("x-cognitara-client") || "").trim().toLowerCase();
  const surface: "mobile" | "web" = surfaceParam === "mobile" ? "mobile" : "web";

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  const actorKey = `portal:${actor.schoolId}:${actor.role}:${actor.localId}`;
  const ip = getClientIp(req);

  const prefs = await getPortalMemorySettings(actor).catch(() => null);
  const recentTasks = prefs?.allow_recent_context && prefs.allow_recall
    ? await loadRecentTasks(actor, null, "").catch(() => []) : null;
  const [snapshot, settings, byok] = await Promise.all([
    collectPortalWelcomeSnapshot({ actor, recentTasks, localHour, pageType, examId, surface }),
    getPlatformSettings(),
    loadSchoolByok(actor.schoolId),
  ]);
  const pool = buildProviderPoolFromSettings(settings, byok);

  const payload = await generateWelcomeFromSnapshot({
    actorKey,
    snapshot,
    pool,
    forceRefresh,
    allowAi: () => checkRateLimit(`welcome:${actorKey}:${ip}`, 40, 60 * 60 * 1000).allowed,
  });
  return NextResponse.json(payload, { status: 200 });
}

export async function POST(req: NextRequest) {
  let schoolId: string | null = null;
  let actorIdentity = "";
  let isTrial = false;

  const authHeader = (req.headers.get("authorization") || "").trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    const account = await resolveSchoolAccountForRequest(req).catch(() => null);
    if (account && account.school?.id) {
      schoolId = String(account.school.id);
      actorIdentity = `cloud-school:${schoolId}`;
    }
  }

  if (!actorIdentity) {
    const leaseHeader = (req.headers.get("x-cognitara-license-lease") || "").trim();
    if (!leaseHeader) {
      return NextResponse.json({ ok: false, error: "unauthorized", message: "Desktop licence lease or Cloud sign-in required." }, { status: 401 });
    }
    const verified = verifyLicenseLeaseEnvelope(leaseHeader);
    if (!verified.valid || !verified.licenseId || !UUID_RE.test(verified.licenseId)) {
      return NextResponse.json({ ok: false, error: "invalid_lease", message: "Desktop licence lease could not be verified." }, { status: 401 });
    }
    isTrial = Boolean(verified.isTrial);
    try {
      const sql = getSql();
      const rows = (await sql`
        SELECT l.status, l.expires_at, l.school_id, COALESCE(s.status, 'active') AS school_status
        FROM licenses l
        LEFT JOIN schools s ON s.id = l.school_id
        WHERE l.id = ${verified.licenseId}::uuid
        LIMIT 1
      `) as Array<Record<string, any>>;
      if (!rows.length) {
        return NextResponse.json({ ok: false, error: "invalid_lease", message: "License not found." }, { status: 403 });
      }
      const licStatus = String(rows[0].status || "").toLowerCase();
      const schoolStatus = String(rows[0].school_status || "active").toLowerCase();
      const expired = rows[0].expires_at && new Date(rows[0].expires_at).getTime() <= Date.now();
      if (!["active", "issued"].includes(licStatus) || schoolStatus !== "active" || expired) {
        return NextResponse.json({ ok: false, error: "license_revoked", message: "License is no longer active." }, { status: 403 });
      }
      if (rows[0].school_id) schoolId = String(rows[0].school_id);
    } catch {
      return NextResponse.json({ ok: false, error: "license_check_failed", message: "Could not verify license status." }, { status: 503 });
    }
    actorIdentity = isTrial ? `trial:${verified.hwidHash || verified.licenseId}` : `lease:${verified.licenseId}`;
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const snapshot = sanitizeRelayedWelcomeSnapshot(body?.snapshot);
  if (!snapshot) {
    return NextResponse.json({ ok: false, message: "Invalid welcome snapshot." }, { status: 400 });
  }

  const ip = getClientIp(req);
  const quotaKey = isTrial ? `welcome:trial:${ip}` : `welcome:${actorIdentity}:${ip}`;
  const actorKey = `${actorIdentity}:${snapshot.role}`;
  const [settings, byok] = await Promise.all([getPlatformSettings(), loadSchoolByok(schoolId)]);
  const pool = buildProviderPoolFromSettings(settings, byok);

  const payload = await generateWelcomeFromSnapshot({
    actorKey,
    snapshot,
    pool,
    forceRefresh: Boolean(body?.force_refresh),
    allowAi: () => checkRateLimit(quotaKey, isTrial ? 12 : 24, 60 * 60 * 1000).allowed,
  });
  return NextResponse.json(payload, { status: 200 });
}
