import { NextRequest, NextResponse } from "next/server";
import { extractBearerOrCookieToken, resolveAuthenticatedAccount } from "@/lib/auth";
import { upsertPortalUsageDailyRows, UsageDailyRowInput } from "@/lib/usage-telemetry";

export const dynamic = "force-dynamic";

/**
 * Authenticated Desktop Studio -> Cloud HQ usage telemetry rollup push.
 * Accepts up to 500 privacy-safe daily rollup rows keyed by `source_instance_id`.
 */
export async function POST(req: NextRequest) {
  try {
    const token = extractBearerOrCookieToken(req);
    if (!token) {
      return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
    }
    const account = await resolveAuthenticatedAccount(token);
    if (!account?.school?.id || account.school.status !== "active") {
      return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const rawRows = Array.isArray(body.rows) ? (body.rows as UsageDailyRowInput[]) : [];
    const sourceInstanceId = String(body.source_instance_id || "local").trim().slice(0, 40) || "local";
    const capped = rawRows.slice(0, 500);
    const upserted = await upsertPortalUsageDailyRows(String(account.school.id), capped, sourceInstanceId);

    return NextResponse.json({
      ok: true,
      upserted,
      source_instance_id: sourceInstanceId,
    });
  } catch (err) {
    console.error("Telemetry usage push error:", err);
    return NextResponse.json(
      { ok: false, error: "telemetry_push_failed" },
      { status: 500 }
    );
  }
}
