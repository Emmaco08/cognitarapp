import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { resolveSchoolAccountForRequest } from "@/lib/auth";
import {
  ensureV290Schema,
  getPlatformSettings,
  issueSignedLicenseForSchool,
  logDeveloperAudit,
} from "@/lib/platform";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/licenses/trial?hwid_hash=...
 * Checks if free trial is currently enabled by HQ Admin AND whether this PC (hwid_hash)
 * or signed-in Cloud account (user_id / school_id) has already claimed a free trial.
 */
export async function GET(req: NextRequest) {
  try {
    await ensureV290Schema();
    const settings = await getPlatformSettings();
    const account = await resolveSchoolAccountForRequest(req);
    const hwidHash = String(req.nextUrl.searchParams.get("hwid_hash") || "").trim().toLowerCase();

    let alreadyUsed = false;
    let reason = "";

    const sql = getSql();
    if (/^[0-9a-f]{64}$/i.test(hwidHash)) {
      const hRows = await sql`SELECT id, claimed_at FROM trial_claims WHERE hwid_hash = ${hwidHash} LIMIT 1`;
      if (hRows.length > 0) {
        alreadyUsed = true;
        reason = "A free trial has already been used on this computer.";
      }
    }

    if (!alreadyUsed && account) {
      const aRows = await sql`
        SELECT id, claimed_at FROM trial_claims
        WHERE user_id = ${account.user.id}::uuid
           OR (${account.school ? account.school.id : null}::uuid IS NOT NULL AND school_id = ${account.school ? account.school.id : null}::uuid)
        LIMIT 1
      `;
      if (aRows.length > 0) {
        alreadyUsed = true;
        reason = "A free trial has already been claimed on this CogniTara Cloud account.";
      }
    }

    return NextResponse.json({
      ok: true,
      allow_trial_activation: Boolean(settings.allow_trial_activation),
      free_trial_days: settings.free_trial_days,
      eligible: Boolean(settings.allow_trial_activation) && !alreadyUsed,
      already_used: alreadyUsed,
      reason: !settings.allow_trial_activation
        ? "Free trials are currently disabled by CogniTara HQ. Enter a licence key or redeem code to activate."
        : reason,
    });
  } catch (err) {
    console.error("Trial eligibility GET error:", err);
    return NextResponse.json({ ok: false, error: "trial_check_failed" }, { status: 500 });
  }
}

/**
 * POST /api/v1/licenses/trial
 * Claims a single-use, admin-controlled Free Trial permanently bound to BOTH
 * machine HWID (hwid_hash) AND Cloud User/School ID so reinstalling or running a
 * duplicate installation on the same PC can NEVER reset or reuse a free trial.
 */
export async function POST(req: NextRequest) {
  try {
    await ensureV290Schema();
    const ip = getClientIp(req);
    const rl = checkRateLimit(`lic-trial:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: "rate_limited", message: `Too many requests. Retry in ${rl.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const settings = await getPlatformSettings();
    if (!settings.allow_trial_activation) {
      return NextResponse.json(
        {
          ok: false,
          error: "trial_disabled",
          message: "Free trials are currently disabled by CogniTara HQ. Please enter a licence key or redeem code.",
        },
        { status: 403 }
      );
    }

    const account = await resolveSchoolAccountForRequest(req);
    if (!account || !account.school) {
      return NextResponse.json(
        {
          ok: false,
          error: "cloud_signin_required",
          message: "Sign in with your CogniTara Cloud account first to start a free trial.",
        },
        { status: 401 }
      );
    }
    if (account.school.status !== "active") {
      return NextResponse.json(
        { ok: false, error: "school_suspended", message: "Your school account is suspended." },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ ok: false, error: "invalid_json", message: "Invalid request body." }, { status: 400 });
    }

    const hwidHash = String(body.hwid_hash || "").trim().toLowerCase();
    const displayHwid = String(body.display_hwid || "").trim().slice(0, 64) || `CT-HWID-${hwidHash.slice(0, 12).toUpperCase()}`;
    const hwComponents =
      body.hw_component_hashes && typeof body.hw_component_hashes === "object"
        ? (body.hw_component_hashes as Record<string, string>)
        : null;
    const hostname = body.machine_hostname ? String(body.machine_hostname).trim().slice(0, 120) : null;
    const osVersion = body.os_version ? String(body.os_version).trim().slice(0, 120) : null;
    const appVersion = body.app_version ? String(body.app_version).trim().slice(0, 32) : "2.9.0";
    const schoolNameOverride = body.school_name ? String(body.school_name).trim().slice(0, 160) : null;

    if (!/^[0-9a-f]{64}$/i.test(hwidHash)) {
      return NextResponse.json(
        { ok: false, error: "invalid_hwid", message: "Valid hardware fingerprint is required to claim a free trial." },
        { status: 400 }
      );
    }

    const sql = getSql();

    // Enforce strict permanent single-use lock across BOTH hardware fingerprint AND user/school account
    const existingClaim = await sql`
      SELECT id, hwid_hash, user_id, school_id, claimed_at
      FROM trial_claims
      WHERE hwid_hash = ${hwidHash}
         OR user_id = ${account.user.id}::uuid
         OR school_id = ${account.school.id}::uuid
      LIMIT 1
    `;
    if (existingClaim.length > 0) {
      const c = existingClaim[0] as Record<string, any>;
      const isSamePc = String(c.hwid_hash).toLowerCase() === hwidHash;
      return NextResponse.json(
        {
          ok: false,
          error: "trial_already_used",
          message: isSamePc
            ? "A free trial has already been used on this computer. Enter a licence key or redeem code to activate."
            : "A free trial has already been claimed on your CogniTara Cloud account. Enter a licence key or redeem code to activate.",
        },
        { status: 409 }
      );
    }

    // Also block if this school already has a previous trial license in `licenses`
    const prevTrialLic = await sql`
      SELECT id FROM licenses WHERE school_id = ${account.school.id}::uuid AND plan_tier = 'trial' LIMIT 1
    `;
    if (prevTrialLic.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "trial_already_used",
          message: "Your school has already used its free trial. Enter a licence key or redeem code to continue.",
        },
        { status: 409 }
      );
    }

    // Resolve a plan row to attach to the trial license (prefer an active plan)
    const planRows = await sql`SELECT id FROM plans WHERE is_active = TRUE ORDER BY sort_order ASC, created_at ASC LIMIT 1`;
    if (!planRows.length) {
      return NextResponse.json(
        { ok: false, error: "no_active_plan", message: "No plan available to issue trial licence." },
        { status: 500 }
      );
    }
    const planId = String(planRows[0].id);

    const trialDays = Math.max(1, Math.min(90, Number(settings.free_trial_days || 7)));
    const trialSeconds = trialDays * 86400;
    const ref = `CTTRIAL_${Date.now()}_${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    // Atomically reserve the single-use trial claim before issuing a license to block concurrent race claims
    const claimRows = await sql`
      WITH _lock AS (SELECT pg_advisory_xact_lock(hashtextextended('trial:' || ${String(account.school.id)}, 0)))
      INSERT INTO trial_claims (hwid_hash, user_id, school_id, app_version, ip_address)
      SELECT ${hwidHash}, ${account.user.id}::uuid, ${account.school.id}::uuid, ${appVersion}, ${ip}
      WHERE NOT EXISTS (
        SELECT 1 FROM trial_claims
        WHERE hwid_hash = ${hwidHash}
           OR school_id = ${account.school.id}::uuid
           OR user_id = ${account.user.id}::uuid
      )
      ON CONFLICT DO NOTHING
      RETURNING id
    `;
    if (!claimRows.length) {
      return NextResponse.json(
        {
          ok: false,
          error: "trial_already_used",
          message: "Your school or computer has already claimed its single-use free trial.",
        },
        { status: 409 }
      );
    }
    const claimId = String(claimRows[0].id);

    const payRows = await sql`
      INSERT INTO subscriptions_payments (
        school_id, user_id, plan_id, paystack_reference, currency, amount_minor,
        original_amount_minor, discount_amount_minor, payment_channel, status, paid_at, notes
      ) VALUES (
        ${account.school.id}::uuid, ${account.user.id}::uuid, ${planId}::uuid, ${ref}, 'NGN', 0,
        0, 0, 'manual_hq', 'success', NOW(), ${`Single-use ${trialDays}-day Free Trial`}
      ) RETURNING id
    `;

    const { license, signed_lease } = await issueSignedLicenseForSchool({
      schoolId: account.school.id,
      planId,
      paymentId: payRows[0]?.id as string,
      schoolNameOverride: schoolNameOverride || account.school.school_name,
      durationSecondsOverride: trialSeconds,
      planTierOverride: "trial",
      hwidHash,
      displayHwid,
      hwComponentHashes: hwComponents,
      machineHostname: hostname,
      osVersion,
    });

    await sql`
      UPDATE trial_claims SET license_id = ${license.id}::uuid WHERE id = ${claimId}::uuid
    `;

    await logDeveloperAudit({
      actorUserId: account.user.id,
      actorEmail: account.user.email,
      action: "trial_claimed",
      targetType: "license",
      targetId: String(license.id),
      ipAddress: ip,
      details: {
        school_id: account.school.id,
        school_name: account.school.school_name,
        hwid_hash: hwidHash,
        free_trial_days: trialDays,
        app_version: appVersion,
      },
    });

    return NextResponse.json({
      ok: true,
      status: "TRIAL",
      free_trial_days: trialDays,
      message: `${trialDays}-day free trial activated for ${schoolNameOverride || account.school.school_name}.`,
      license: {
        id: license.id,
        license_key: license.license_key,
        plan_tier: "trial",
        status: license.status,
        expires_at: license.expires_at,
      },
      signed_lease,
    });
  } catch (err: any) {
    if (String(err?.message || "").includes("idx_trial_claims_hwid") || String(err?.message || "").includes("unique")) {
      return NextResponse.json(
        {
          ok: false,
          error: "trial_already_used",
          message: "A free trial has already been used on this computer.",
        },
        { status: 409 }
      );
    }
    console.error("Trial claim POST error:", err);
    return NextResponse.json(
      { ok: false, error: "trial_claim_failed", message: "Could not start free trial right now." },
      { status: 500 }
    );
  }
}
