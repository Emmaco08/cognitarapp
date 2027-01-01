import { NextRequest, NextResponse } from "next/server";
import { gzipSync } from "node:zlib";
import { getSql } from "@/lib/db";
import { ensureStandardizedBankSchema } from "@/lib/standardized-bank-schema";
import { getBankMediaBaseUrl, triggerSilentBankSyncIfDue } from "@/lib/standardized-bank-sync";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { verifyLicenseLeaseEnvelope } from "@/lib/crypto";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/bank/snapshot?cursor_updated=<iso>&cursor_id=<uuid>&limit=3500
 * Serves gzipped 3,500-question chunks (~700 KB gzipped, well below serverless payload limits)
 * from CogniTara's mirrored Neon Postgres bank so fresh Offline Desktop Studio installs
 * bootstrap `cognitara_bank.db` rapidly and resumability is guaranteed.
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const leaseHeader = (req.headers.get("x-cognitara-license-lease") || "").trim();
    const hasValidLease = Boolean(leaseHeader && verifyLicenseLeaseEnvelope(leaseHeader).valid);
    const rl = checkRateLimit(
      `bank-snap:${hasValidLease ? "auth" : "pub"}:${ip}`,
      hasValidLease ? 90 : 20,
      5 * 60 * 1000
    );
    if (!rl.allowed) {
      return NextResponse.json({ ok: false, error: "Too many snapshot requests" }, { status: 429 });
    }

    await ensureStandardizedBankSchema();
    triggerSilentBankSyncIfDue();

    const { searchParams } = new URL(req.url);
    const cursorUpdated = (searchParams.get("cursor_updated") || "").trim();
    const cursorId = (searchParams.get("cursor_id") || "").trim();
    const limit = Math.min(4000, Math.max(500, Number(searchParams.get("limit") || 3500)));
    const includeMeta = !cursorUpdated && !cursorId;

    const sql = getSql();
    const sinceIso =
      cursorUpdated && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i.test(cursorUpdated)
        ? cursorUpdated.endsWith("Z")
          ? cursorUpdated
          : `${cursorUpdated}Z`
        : "1970-01-01T00:00:00.000000Z";

    const [questions, mediaBaseUrl] = await Promise.all([
      sql`
        SELECT id, exam_body_id, subject_id, year, number, topic_id, passage_id, section,
               body, options_json AS options, answer, explanation, difficulty, image_path,
               status, deleted_at,
               to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
        FROM std_questions
        WHERE status = 'published' AND deleted_at IS NULL
          AND (updated_at > ${sinceIso}::timestamptz OR (updated_at = ${sinceIso}::timestamptz AND id > ${cursorId}))
        ORDER BY updated_at ASC, id ASC
        LIMIT ${limit + 1}
      `,
      getBankMediaBaseUrl(),
    ]);

    const hasMore = questions.length > limit;
    const pageRows = hasMore ? questions.slice(0, limit) : questions;
    const lastQ = pageRows[pageRows.length - 1] as Record<string, unknown> | undefined;
    const watermark = lastQ?.updated_at ? String(lastQ.updated_at) : cursorUpdated || "";
    const nextCursorId = lastQ?.id ? String(lastQ.id) : "";

    let exam_bodies: unknown[] = [];
    let subjects: unknown[] = [];
    let exam_subjects: unknown[] = [];
    let blueprints: unknown[] = [];
    let topics: unknown[] = [];
    let passages: unknown[] = [];

    if (includeMeta) {
      [exam_bodies, subjects, exam_subjects, blueprints, topics, passages] = await Promise.all([
        sql`
          SELECT id, code, name, subtitle, logo_url, subjects_per_candidate, total_minutes,
                 score_scale, per_subject_scale, max_options, rules_json AS rules, is_active, sort_order,
                 to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
          FROM std_exam_bodies ORDER BY sort_order, id
        `,
        sql`SELECT id, code, name, sort_order, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at FROM std_subjects ORDER BY sort_order, id`,
        sql`SELECT exam_body_id, subject_id, compulsory, question_count, default_minutes, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at FROM std_exam_subjects ORDER BY exam_body_id, subject_id`,
        sql`SELECT id, exam_body_id, subject_id, total, sections_json AS sections, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at FROM std_blueprints ORDER BY id`,
        sql`SELECT id, subject_id, parent_id, name, sort_order, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at FROM std_topics ORDER BY subject_id, sort_order, id`,
        sql`SELECT id, exam_body_id, subject_id, year, title, body, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at FROM std_passages ORDER BY id ASC`,
      ]);
    }

    const jsonStr = JSON.stringify({
      ok: true,
      media_base_url: mediaBaseUrl,
      watermark,
      next_cursor_id: nextCursorId,
      has_more: hasMore,
      exam_bodies,
      subjects,
      exam_subjects,
      blueprints,
      topics,
      passages,
      questions: pageRows,
    });
    const gz = gzipSync(Buffer.from(jsonStr, "utf8"), { level: 6 });
    return new NextResponse(new Uint8Array(gz), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Encoding": "gzip",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch (err) {
    console.error("[bank/snapshot] error:", err);
    return NextResponse.json({ ok: false, error: "Failed to build bank snapshot." }, { status: 500 });
  }
}
