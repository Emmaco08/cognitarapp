import {
  PART,
  MAX_PARTS,
  transferId,
  stagePart,
  finishUpload,
  readBackup,
} from "@/lib/backup-transfer";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import {
  extractBearerOrCookieToken,
  resolveAuthenticatedAccount,
  resolveSchoolAccountForRequest,
} from "@/lib/auth";
import { getPlatformSettings } from "@/lib/platform";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const MAX_COMPRESSED_BYTES = 15 * 1024 * 1024; // 15 MB compressed gzipped SQLite snapshot
const MAX_BACKUPS_PER_SCHOOL = 10;

export async function GET(req: NextRequest) {
  try {
    const account = await resolveSchoolAccountForRequest(req);
    if (!account || !account.school) {
      return NextResponse.json(
        {
          ok: false,
          error: "unauthorized",
          message: "School account required.",
        },
        { status: 401 },
      );
    }

    const sql = getSql();
    const [settings, backups] = await Promise.all([
      getPlatformSettings(),
      sql`
        SELECT id, filename, label, app_version, raw_size_bytes, compressed_bytes, sha256, stats_json, created_at
        FROM cloud_exam_backups
        WHERE school_id = ${account.school.id}::uuid
        ORDER BY created_at DESC
        LIMIT 25
      `,
    ]);

    const latestCreated = backups[0]?.created_at
      ? new Date(backups[0].created_at).getTime()
      : null;
    const daysSinceLast =
      latestCreated === null
        ? null
        : Math.floor((Date.now() - latestCreated) / (86400 * 1000));
    const reminderDays = settings.backup_reminder_days;
    const backupDue = daysSinceLast === null || daysSinceLast >= reminderDays;

    return NextResponse.json({
      ok: true,
      backup_reminder_days: reminderDays,
      last_backup_at: latestCreated
        ? new Date(latestCreated).toISOString()
        : null,
      days_since_last_backup: daysSinceLast,
      backup_due: backupDue,
      max_backups: MAX_BACKUPS_PER_SCHOOL,
      backups,
    });
  } catch (err) {
    console.error("Backups GET error:", err);
    return NextResponse.json(
      { ok: false, error: "backups_list_failed" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const part = req.nextUrl.searchParams.has("part");
    const rl = checkRateLimit(
      `backup-${part ? "part" : "up"}:${ip}`,
      part ? 80 : 10,
      60_000,
    );
    if (!rl.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "rate_limited",
          message: `Too many backup uploads. Retry in ${rl.retryAfterSec}s.`,
        },
        { status: 429 },
      );
    }

    const token = extractBearerOrCookieToken(req);
    if (!token) {
      return NextResponse.json(
        { ok: false, error: "unauthorized", message: "Sign in required." },
        { status: 401 },
      );
    }
    const account = await resolveAuthenticatedAccount(token);
    if (!account || !account.school) {
      return NextResponse.json(
        {
          ok: false,
          error: "unauthorized",
          message: "School account required.",
        },
        { status: 401 },
      );
    }
    if (account.school.status !== "active") {
      return NextResponse.json(
        {
          ok: false,
          error: "school_suspended",
          message: "School account is suspended.",
        },
        { status: 403 },
      );
    }

    const body = (await req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body) {
      return NextResponse.json(
        { ok: false, message: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    const payloadB64 = String(body.payload_b64 || "").trim();
    const filename = String(
      body.filename ||
        `exam_backup_${new Date().toISOString().slice(0, 10)}.db.gz`,
    )
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 120);
    const label = String(body.label || "Exam Database Backup")
      .trim()
      .slice(0, 120);
    const appVersion = body.app_version
      ? String(body.app_version).trim().slice(0, 32)
      : "2.2.3";
    const rawSizeBytes = Math.max(
      0,
      Math.floor(Number(body.raw_size_bytes || 0)),
    );
    const statsJson =
      body.stats && typeof body.stats === "object" ? body.stats : {};

    const uploadId = String(body.upload_id || "");
    const count = Number(body.part_count);
    const expected = String(body.sha256 || "");
    if (part || uploadId) {
      if (
        !transferId.test(uploadId) ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > MAX_PARTS ||
        !/^[a-f0-9]{64}$/.test(expected)
      ) {
        return NextResponse.json(
          { ok: false, message: "Invalid backup transfer." },
          { status: 400 },
        );
      }
      if (part) {
        const index = Number(req.nextUrl.searchParams.get("part"));
        if (
          !Number.isInteger(index) ||
          index < 0 ||
          index >= count ||
          !payloadB64.length ||
          payloadB64.length > PART ||
          payloadB64.length % 4 ||
          (index < count - 1 &&
            (payloadB64.length !== PART || payloadB64.includes("="))) ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(payloadB64)
        ) {
          return NextResponse.json(
            { ok: false, message: "Invalid backup part." },
            { status: 400 },
          );
        }
        const ok = await stagePart(
          account.school.id,
          uploadId,
          index,
          payloadB64,
        );
        return NextResponse.json(
          ok
            ? { ok, part: index }
            : {
                ok,
                message:
                  "Backup part conflicted or upload limit reached. Retry later.",
              },
          { status: ok ? 200 : 409 },
        );
      }
    }
    let buf = Buffer.from(payloadB64, "base64");
    if (!uploadId && (!buf.length || buf.length > MAX_COMPRESSED_BYTES)) {
      return NextResponse.json(
        {
          ok: false,
          message: "Backups must contain data and be at most 15 MB compressed.",
        },
        { status: 413 },
      );
    }
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    if (!uploadId && expected && expected !== sha256)
      return NextResponse.json(
        { ok: false, message: "Backup integrity check failed." },
        { status: 422 },
      );
    const sql = getSql();
    const inserted = uploadId
      ? [
          await finishUpload(
            account.school.id,
            account.user.id,
            uploadId,
            count,
            expected,
            filename,
            label,
            appVersion,
            rawSizeBytes,
            statsJson,
          ),
        ]
      : await sql`
      INSERT INTO cloud_exam_backups (
        school_id, user_id, filename, label, app_version,
        raw_size_bytes, compressed_bytes, sha256, stats_json, payload_b64
      ) VALUES (
        ${account.school.id}::uuid,
        ${account.user.id}::uuid,
        ${filename},
        ${label},
        ${appVersion},
        ${rawSizeBytes || buf.length},
        ${buf.length},
        ${sha256},
        ${JSON.stringify(statsJson)}::jsonb,
        ${payloadB64}
      )
      RETURNING id, filename, label, app_version, raw_size_bytes, compressed_bytes, sha256, stats_json, created_at
    `;

    if (!inserted[0])
      return NextResponse.json(
        {
          ok: false,
          message: "Backup incomplete or damaged. Please send it again.",
        },
        { status: 422 },
      );
    await sql`
      UPDATE schools SET last_cloud_backup_at = NOW(), updated_at = NOW()
      WHERE id = ${account.school.id}::uuid
    `;

    // Keep latest MAX_BACKUPS_PER_SCHOOL snapshots cleanly
    await sql`
      DELETE FROM cloud_exam_backups
      WHERE school_id = ${account.school.id}::uuid
        AND id NOT IN (
          SELECT id FROM cloud_exam_backups
          WHERE school_id = ${account.school.id}::uuid
          ORDER BY created_at DESC
          LIMIT ${MAX_BACKUPS_PER_SCHOOL}
        )
    `;

    // Auto-sync into Online Exam Portal if requested or if this school already has Online Portal enabled (or first sync)
    let onlineSyncSummary: Record<string, unknown> | null = null;
    try {
      const shouldSyncOnline =
        body.sync_online_portal !== false &&
        (Boolean(account.school.online_portal_enabled) ||
          !account.school.online_synced_at ||
          body.sync_online_portal === true);
      if (shouldSyncOnline) {
        if (uploadId)
          buf = await readBackup(
            account.school.id,
            uploadId,
            Number(inserted[0].compressed_bytes),
            expected,
          );
        const { syncSqliteBufferToOnlinePortal } =
          await import("@/lib/portal-sync");
        onlineSyncSummary = (await syncSqliteBufferToOnlinePortal({
          schoolId: String(account.school.id),
          rawOrGzipBuffer: buf,
          sourceBackupId: String(inserted[0].id),
        })) as unknown as Record<string, unknown>;
      }
    } catch (syncErr) {
      console.warn(
        "Non-fatal online portal sync after backup upload:",
        syncErr,
      );
    }

    return NextResponse.json(
      {
        ok: true,
        backup: inserted[0],
        online_portal_synced: Boolean(onlineSyncSummary),
        online_sync_summary: onlineSyncSummary,
        message: onlineSyncSummary
          ? "Exam database backed up to Cloud and synced to your Online Exam Portal."
          : "Exam database safely backed up to CogniTara Cloud.",
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("Backups POST error:", err);
    return NextResponse.json(
      { ok: false, message: "Could not upload cloud backup right now." },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const account = await resolveSchoolAccountForRequest(req);
    if (!account)
      return NextResponse.json(
        { ok: false, message: "Sign in required." },
        { status: 401 },
      );

    const id = String(req.nextUrl.searchParams.get("id") || "").trim();
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return NextResponse.json(
        { ok: false, message: "Invalid backup ID." },
        { status: 400 },
      );
    }

    const sql = getSql();
    const isHq =
      account.user.role === "hq_super_admin" ||
      account.user.role === "hq_admin";
    if (isHq) {
      await sql`DELETE FROM cloud_exam_backups WHERE id = ${id}::uuid`;
    } else if (account.school) {
      await sql`DELETE FROM cloud_exam_backups WHERE id = ${id}::uuid AND school_id = ${account.school.id}::uuid`;
    } else {
      return NextResponse.json(
        { ok: false, message: "Forbidden." },
        { status: 403 },
      );
    }

    return NextResponse.json({ ok: true, message: "Cloud backup deleted." });
  } catch (err) {
    console.error("Backups DELETE error:", err);
    return NextResponse.json(
      { ok: false, message: "Could not delete backup." },
      { status: 500 },
    );
  }
}
