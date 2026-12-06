import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { ensureStandardizedBankSchema } from "@/lib/standardized-bank-schema";
import { syncStandardizedBankFromSupabase } from "@/lib/standardized-bank-sync";
import { requireHqAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

function hasValidCronSecret(req: NextRequest): boolean {
  const expected = (process.env.CRON_SECRET || process.env.COGNITARA_CRON_SECRET || "").trim();
  if (!expected) return false;
  const auth = (req.headers.get("authorization") || "").trim();
  return auth === `Bearer ${expected}`;
}

export async function GET(req: NextRequest) {
  if (!hasValidCronSecret(req)) {
    const hq = await requireHqAdmin(req);
    if (!hq) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  await ensureStandardizedBankSchema();
  const sql = getSql();
  const [stateRows, bodyCounts] = await Promise.all([
    sql`SELECT * FROM std_bank_sync_state WHERE source_key = 'supabase_primary' LIMIT 1`,
    sql`
      SELECT eb.code, eb.name,
             COUNT(q.id) FILTER (WHERE q.status = 'published' AND q.deleted_at IS NULL)::int AS active_questions
      FROM std_exam_bodies eb
      LEFT JOIN std_questions q ON q.exam_body_id = eb.id
      GROUP BY eb.id, eb.code, eb.name, eb.sort_order
      ORDER BY eb.sort_order, eb.id
    `,
  ]);
  return NextResponse.json({
    ok: true,
    sync_state: stateRows[0] || null,
    exam_bodies: bodyCounts,
  });
}

export async function POST(req: NextRequest) {
  if (!hasValidCronSecret(req)) {
    const hq = await requireHqAdmin(req);
    if (!hq) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const forceFull = Boolean((body as Record<string, unknown>)?.force_full);
  const res = await syncStandardizedBankFromSupabase({ forceFull });
  return NextResponse.json(res, { status: res.ok ? 200 : 500 });
}
