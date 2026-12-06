import { NextRequest, NextResponse } from "next/server";
import { requireHqAdmin } from "@/lib/auth";
import { buildHqUsageTelemetryReport } from "@/lib/usage-telemetry";

export const dynamic = "force-dynamic";

/**
 * Developer HQ cross-school feature usage telemetry API (/api/v1/hq/usage-telemetry).
 * Strictly gated by `requireHqAdmin`.
 */
export async function GET(req: NextRequest) {
  try {
    const hq = await requireHqAdmin(req);
    if (!hq) {
      return NextResponse.json(
        { ok: false, error: "forbidden", message: "HQ admin access required." },
        { status: 403 }
      );
    }

    const rawWin = String(req.nextUrl.searchParams.get("window") || "30").trim().toLowerCase();
    let windowDays = 30;
    if (rawWin === "all" || rawWin === "0") {
      windowDays = 0;
    } else {
      const parsed = Number.parseInt(rawWin.replace(/d$/i, ""), 10);
      if ([7, 30, 90].includes(parsed)) windowDays = parsed;
    }

    const report = await buildHqUsageTelemetryReport(windowDays);
    return NextResponse.json({ ok: true, report });
  } catch (err) {
    console.error("HQ usage-telemetry GET error:", err);
    return NextResponse.json(
      { ok: false, error: "hq_usage_telemetry_failed" },
      { status: 500 }
    );
  }
}
