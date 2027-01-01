import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { ensureStandardizedBankSchema } from "@/lib/standardized-bank-schema";
import { getBankMediaBaseUrl, triggerSilentBankSyncIfDue } from "@/lib/standardized-bank-sync";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { verifyLicenseLeaseEnvelope } from "@/lib/crypto";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/bank/delta?since=<iso>&cursor_id=<uuid>&limit=1500&include_meta=1
 * Serves incremental standardized question bank updates from CogniTara's own Neon Postgres
 * database to Offline Desktop Studio PCs, while secretly checking Supabase in the background.
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const leaseHeader = (req.headers.get("x-cognitara-license-lease") || "").trim();
    const hasValidLease = Boolean(leaseHeader && verifyLicenseLeaseEnvelope(leaseHeader).valid);
    const rl = checkRateLimit(
      `bank-delta:${hasValidLease ? "auth" : "pub"}:${ip}`,
      hasValidLease ? 120 : 30,
      5 * 60 * 1000
    );
    if (!rl.allowed) {
      return NextResponse.json({ ok: false, error: "Too many sync requests" }, { status: 429 });
    }

    await ensureStandardizedBankSchema();
    // Secretly trigger non-blocking Supabase delta check if >20 mins since last check
    triggerSilentBankSyncIfDue();

    const sql = getSql();
    const { searchParams } = new URL(req.url);
    const sinceRaw = (searchParams.get("since") || "").trim();
    const cursorId = (searchParams.get("cursor_id") || "").trim();
    const includeMeta = searchParams.get("include_meta") !== "0";
    const limit = Math.min(2000, Math.max(50, Number(searchParams.get("limit") || 1500)));

    let sinceIso = "1970-01-01T00:00:00.000000Z";
    let isIncremental = false;
    if (sinceRaw && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i.test(sinceRaw)) {
      sinceIso = sinceRaw.endsWith("Z") ? sinceRaw : `${sinceRaw}Z`;
      isIncremental = true;
    } else if (sinceRaw) {
      const parsed = new Date(sinceRaw);
      if (!Number.isNaN(parsed.getTime())) {
        sinceIso = parsed.toISOString();
        isIncremental = true;
      }
    }

    const questions = isIncremental
      ? await sql`
          SELECT id, exam_body_id, subject_id, year, number, topic_id, passage_id, section,
                 body, options_json AS options, answer, explanation, difficulty, image_path,
                 status, deleted_at,
                 to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
          FROM std_questions
          WHERE (status = 'published' OR deleted_at IS NOT NULL)
            AND (updated_at > ${sinceIso}::timestamptz
                 OR (updated_at = ${sinceIso}::timestamptz AND id > ${cursorId}))
          ORDER BY updated_at ASC, id ASC
          LIMIT ${limit + 1}
        `
      : await sql`
          SELECT id, exam_body_id, subject_id, year, number, topic_id, passage_id, section,
                 body, options_json AS options, answer, explanation, difficulty, image_path,
                 status, deleted_at,
                 to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
          FROM std_questions
          WHERE status = 'published' AND deleted_at IS NULL
            AND (updated_at > ${sinceIso}::timestamptz OR (updated_at = ${sinceIso}::timestamptz AND id > ${cursorId}))
          ORDER BY updated_at ASC, id ASC
          LIMIT ${limit + 1}
        `;

    const hasMore = questions.length > limit;
    const pageRows = hasMore ? questions.slice(0, limit) : questions;
    const lastRow = pageRows[pageRows.length - 1] as Record<string, unknown> | undefined;
    const nextWatermark = lastRow?.updated_at ? String(lastRow.updated_at) : sinceRaw || "";
    const nextCursorId = lastRow?.id ? String(lastRow.id) : "";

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
                 score_scale, per_subject_scale, max_options, rules_json AS rules, is_active, sort_order, updated_at
          FROM std_exam_bodies ORDER BY sort_order, id
        `,
        sql`SELECT id, code, name, sort_order, updated_at FROM std_subjects ORDER BY sort_order, id`,
        sql`SELECT exam_body_id, subject_id, compulsory, question_count, default_minutes, updated_at FROM std_exam_subjects ORDER BY exam_body_id, subject_id`,
        sql`SELECT id, exam_body_id, subject_id, total, sections_json AS sections, updated_at FROM std_blueprints ORDER BY id`,
        sql`SELECT id, subject_id, parent_id, name, sort_order, updated_at FROM std_topics ORDER BY subject_id, sort_order, id`,
        isIncremental
          ? sql`SELECT id, exam_body_id, subject_id, year, title, body, updated_at FROM std_passages WHERE updated_at >= ${sinceIso}::timestamptz ORDER BY updated_at ASC`
          : sql`SELECT id, exam_body_id, subject_id, year, title, body, updated_at FROM std_passages ORDER BY id ASC`,
      ]);
    }

    const mediaBaseUrl = await getBankMediaBaseUrl();
    return NextResponse.json(
      {
        ok: true,
        media_base_url: mediaBaseUrl,
        watermark: nextWatermark,
        next_cursor_id: nextCursorId,
        has_more: hasMore,
        exam_bodies,
        subjects,
        exam_subjects,
        blueprints,
        topics,
        passages,
        questions: pageRows,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[bank/delta] error:", err);
    return NextResponse.json({ ok: false, error: "Failed to load standardized bank delta." }, { status: 500 });
  }
}
