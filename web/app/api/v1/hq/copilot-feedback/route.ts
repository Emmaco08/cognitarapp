/**
 * Developer HQ Admin-Only Copilot Feedback Inbox & Triage API (/api/v1/hq/copilot-feedback).
 *
 * Strictly protected by `requireHqAdmin`. Never exposed to School Admins or Teachers.
 */

import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requireHqAdmin } from "@/lib/auth";
import { ensureV290Schema, logDeveloperAudit } from "@/lib/platform";
import { getClientIp } from "@/lib/rate-limit";
import { ALLOWED_FEEDBACK_REASONS } from "@/lib/copilot-schemas";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = new Set(["new", "reviewed", "fixed", "dismissed"]);
const ALLOWED_REASONS_SET = new Set<string>(ALLOWED_FEEDBACK_REASONS);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  try {
    const hq = await requireHqAdmin(req);
    if (!hq) {
      return NextResponse.json({ ok: false, error: "forbidden", message: "HQ admin access required." }, { status: 403 });
    }
    await ensureV290Schema();

    const sp = req.nextUrl.searchParams;
    const offset = Math.max(0, Math.min(2147483647, Math.floor(Number(sp.get("offset")) || 0)));
    const mobileOnly = sp.get("surface") === "mobile";
    const feedbackFilter = (sp.get("feedback") || "all").trim().toLowerCase();
    const statusFilter = (sp.get("status") || "all").trim().toLowerCase();
    const platformFilter = (sp.get("platform") || "all").trim().toLowerCase();
    const reasonFilter = (sp.get("reason") || "").trim().toLowerCase();
    const q = (sp.get("q") || "").trim().slice(0, 80);

    const fbParam = feedbackFilter === "up" || feedbackFilter === "down" ? feedbackFilter : null;
    const stParam = ALLOWED_STATUSES.has(statusFilter) ? statusFilter : null;
    const plParam = platformFilter === "online" || platformFilter === "offline" ? platformFilter : null;
    const rsnParam = ALLOWED_REASONS_SET.has(reasonFilter) ? reasonFilter : null;
    const escapedQ = q.toLowerCase().replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const likeParam = escapedQ ? `%${escapedQ}%` : null;

    const sql = getSql();
    const [reports, countsRows, reasonRows] = await Promise.all([
      sql`
        SELECT id, source_key, platform, school_id, school_name, license_id,
               actor_role, actor_name, thread_id, message_id, message_revision,
               feedback, reasons_json, comment, prompt_text, reply_markdown,
               tool_trace_json, page_type, status, hq_note, created_at, updated_at
        FROM copilot_feedback_reports
        WHERE (${fbParam}::text IS NULL OR feedback = ${fbParam})
          AND (${stParam}::text IS NULL OR status = ${stParam})
          AND (${plParam}::text IS NULL OR platform = ${plParam})
          AND (${rsnParam}::text IS NULL OR reasons_json ? ${rsnParam})
          AND (
            ${likeParam}::text IS NULL
            OR LOWER(school_name) LIKE ${likeParam} ESCAPE '\\'
            OR LOWER(actor_name) LIKE ${likeParam} ESCAPE '\\'
            OR LOWER(prompt_text) LIKE ${likeParam} ESCAPE '\\'
            OR LOWER(reply_markdown) LIKE ${likeParam} ESCAPE '\\'
            OR LOWER(comment) LIKE ${likeParam} ESCAPE '\\'
          )
          AND (${mobileOnly}::boolean = false OR page_type = 'mobile')
        ORDER BY created_at DESC, id DESC
        LIMIT 251 OFFSET ${offset}
      `,
      sql`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE feedback = 'up')::int AS likes,
          COUNT(*) FILTER (WHERE feedback = 'down')::int AS dislikes,
          COUNT(*) FILTER (WHERE feedback = 'down' AND status = 'new')::int AS open_dislikes,
          COUNT(*) FILTER (
            WHERE feedback = 'down'
              AND (jsonb_array_length(reasons_json) > 0 OR LENGTH(TRIM(comment)) > 0)
          )::int AS with_reasons
        FROM copilot_feedback_reports
      `,
      sql`
        SELECT r.reason, COUNT(*)::int AS count
        FROM copilot_feedback_reports,
             LATERAL jsonb_array_elements_text(reasons_json) AS r(reason)
        WHERE feedback = 'down'
        GROUP BY r.reason
        ORDER BY count DESC, r.reason ASC
        LIMIT 8
      `.catch(() => []),
    ]);

    const c = (countsRows[0] || {}) as Record<string, any>;
    const total = Number(c.total || 0);
    const likes = Number(c.likes || 0);
    const dislikes = Number(c.dislikes || 0);
    const helpfulPct = total > 0 ? Math.round((likes / total) * 100) : 0;

    return NextResponse.json({
      ok: true,
      summary: {
        total,
        likes,
        dislikes,
        helpful_pct: helpfulPct,
        open_dislikes: Number(c.open_dislikes || 0),
        with_reasons: Number(c.with_reasons || 0),
        top_reasons: (reasonRows as Array<Record<string, any>>).map((row) => ({
          reason: String(row.reason || ""),
          count: Number(row.count || 0),
        })),
      },
      reports: reports.slice(0,250),
      next_offset: reports.length > 250 ? offset + 250 : null,
    });
  } catch (err) {
    console.error("HQ copilot-feedback GET error:", err);
    return NextResponse.json({ ok: false, error: "hq_copilot_feedback_failed" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const hq = await requireHqAdmin(req);
    if (!hq) {
      return NextResponse.json({ ok: false, error: "forbidden", message: "HQ admin access required." }, { status: 403 });
    }
    await ensureV290Schema();

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const id = String(body?.id || "").trim();
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ ok: false, message: "Invalid feedback report ID." }, { status: 400 });
    }
    const status = String(body?.status || "").trim().toLowerCase();
    if (status && !ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ ok: false, message: "Invalid triage status." }, { status: 400 });
    }
    const validStatus = status ? status : null;
    const hqNote = body?.hq_note !== undefined ? String(body.hq_note || "").trim().slice(0, 1000) : null;

    const sql = getSql();
    const updated = (await sql`
      UPDATE copilot_feedback_reports
      SET status = COALESCE(${validStatus}, status),
          hq_note = COALESCE(${hqNote}, hq_note),
          updated_at = NOW()
      WHERE id = ${id}::uuid
      RETURNING *
    `) as Array<Record<string, any>>;

    if (!updated.length) {
      return NextResponse.json({ ok: false, message: "Feedback report not found." }, { status: 404 });
    }

    await logDeveloperAudit({
      actorUserId: hq.user.id,
      actorEmail: hq.user.email,
      action: "hq_triage_copilot_feedback",
      targetType: "copilot_feedback",
      targetId: id,
      ipAddress: getClientIp(req),
      details: { status: updated[0].status, feedback: updated[0].feedback },
    });

    return NextResponse.json({ ok: true, report: updated[0], message: "Feedback report updated." });
  } catch (err) {
    console.error("HQ copilot-feedback PATCH error:", err);
    return NextResponse.json({ ok: false, message: "Could not update feedback report." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const hq = await requireHqAdmin(req);
    if (!hq) {
      return NextResponse.json({ ok: false, error: "forbidden", message: "HQ admin access required." }, { status: 403 });
    }
    await ensureV290Schema();

    const id = (req.nextUrl.searchParams.get("id") || "").trim();
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ ok: false, message: "Invalid feedback report ID." }, { status: 400 });
    }

    const sql = getSql();
    const deleted = (await sql`DELETE FROM copilot_feedback_reports WHERE id = ${id}::uuid RETURNING id`) as Array<Record<string, any>>;
    if (!deleted.length) {
      return NextResponse.json({ ok: false, message: "Feedback report not found." }, { status: 404 });
    }

    await logDeveloperAudit({
      actorUserId: hq.user.id,
      actorEmail: hq.user.email,
      action: "hq_delete_copilot_feedback",
      targetType: "copilot_feedback",
      targetId: id,
      ipAddress: getClientIp(req),
      details: {},
    });

    return NextResponse.json({ ok: true, message: "Feedback report deleted." });
  } catch (err) {
    console.error("HQ copilot-feedback DELETE error:", err);
    return NextResponse.json({ ok: false, message: "Could not delete feedback report." }, { status: 500 });
  }
}
