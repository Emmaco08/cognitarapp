import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requireHqAdmin } from "@/lib/auth";
import { ensureV290Schema, logDeveloperAudit } from "@/lib/platform";
import { getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const hq = await requireHqAdmin(req);
    if (!hq) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    await ensureV290Schema();

    const sql = getSql();
    const status = req.nextUrl.searchParams.get("status") || "";
    const reports =
      status && ["new", "investigating", "resolved", "dismissed"].includes(status)
        ? await sql`SELECT * FROM error_reports WHERE status = ${status} ORDER BY created_at DESC LIMIT 200`
        : await sql`SELECT * FROM error_reports ORDER BY created_at DESC LIMIT 200`;

    const countsRows = await sql`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'new')::int AS open_new,
        COUNT(*) FILTER (WHERE status = 'investigating')::int AS investigating,
        COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved
      FROM error_reports
    `;

    return NextResponse.json({
      ok: true,
      reports,
      summary: countsRows[0] || { total: 0, open_new: 0, investigating: 0, resolved: 0 },
    });
  } catch (err) {
    console.error("HQ error-reports GET error:", err);
    return NextResponse.json({ ok: false, error: "hq_error_reports_failed" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const hq = await requireHqAdmin(req);
    if (!hq) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    await ensureV290Schema();

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const id = String(body?.id || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json({ ok: false, message: "Invalid report ID." }, { status: 400 });
    }
    const status = String(body?.status || "").trim().toLowerCase();
    const validStatus = ["new", "investigating", "resolved", "dismissed"].includes(status) ? status : null;
    const hqNote = body?.hq_note !== undefined ? String(body.hq_note || "").trim().slice(0, 1000) : null;

    const sql = getSql();
    const updated = await sql`
      UPDATE error_reports
      SET status = COALESCE(${validStatus}, status),
          hq_note = COALESCE(${hqNote}, hq_note),
          updated_at = NOW()
      WHERE id = ${id}::uuid
      RETURNING *
    `;
    if (!updated.length) {
      return NextResponse.json({ ok: false, message: "Error report not found." }, { status: 404 });
    }

    await logDeveloperAudit({
      actorUserId: hq.user.id,
      actorEmail: hq.user.email,
      action: "hq_triage_error_report",
      targetType: "error_report",
      targetId: id,
      ipAddress: getClientIp(req),
      details: { status: updated[0].status },
    });

    return NextResponse.json({ ok: true, report: updated[0], message: "Error report updated." });
  } catch (err) {
    console.error("HQ error-reports PATCH error:", err);
    return NextResponse.json({ ok: false, message: "Could not update error report." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const hq = await requireHqAdmin(req);
    if (!hq) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    await ensureV290Schema();

    const id = req.nextUrl.searchParams.get("id") || "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json({ ok: false, message: "Invalid report ID." }, { status: 400 });
    }
    const sql = getSql();
    await sql`DELETE FROM error_reports WHERE id = ${id}::uuid`;
    return NextResponse.json({ ok: true, message: "Error report deleted." });
  } catch (err) {
    console.error("HQ error-reports DELETE error:", err);
    return NextResponse.json({ ok: false, message: "Could not delete error report." }, { status: 500 });
  }
}
