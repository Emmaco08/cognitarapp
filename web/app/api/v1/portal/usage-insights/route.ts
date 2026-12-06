import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import {
  FEATURE_CATALOG,
  buildPortalUsageInsightsReport,
  recordPortalFeatureUsage,
} from "@/lib/usage-telemetry";

export const dynamic = "force-dynamic";

const FEATURE_META_BY_KEY = new Map(FEATURE_CATALOG.map((f) => [f.key, f]));
const TEACHER_DELEGATED_CE_KEYS = new Set(["ce_exam_management", "ce_admissions_review"]);

function isBeaconFeatureAllowedForRole(role: string, featureKey: string): boolean {
  const meta = FEATURE_META_BY_KEY.get(featureKey);
  if (!meta) return false;
  if (role === "admin") return meta.audience_role === "admin" || meta.audience_role === "system";
  if (role === "teacher") {
    return meta.audience_role === "teacher" || TEACHER_DELEGATED_CE_KEYS.has(featureKey);
  }
  if (role === "student") {
    return meta.audience_role === "student" || meta.audience_role === "ce_student";
  }
  return false;
}

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    const sp = req.nextUrl.searchParams;
    const rawWin = String(sp.get("window") || "30").trim().toLowerCase();
    let windowDays = 30;
    if (rawWin === "all" || rawWin === "0") {
      windowDays = 0;
    } else {
      const parsed = Number.parseInt(rawWin.replace(/d$/i, ""), 10);
      if ([7, 30, 90].includes(parsed)) windowDays = parsed;
    }
    const rawSurf = String(sp.get("surface") || "all").trim().toLowerCase();
    const surface: "all" | "offline" | "online" =
      rawSurf === "offline" || rawSurf === "online" ? rawSurf : "all";

    void recordPortalFeatureUsage({
      schoolId: session.schoolId,
      featureKey: "usage_insights_view",
      role: "admin",
      actorId: session.localId,
      userAgent: req.headers.get("user-agent"),
    });

    const report = await buildPortalUsageInsightsReport(session.schoolId, windowDays, surface);
    return NextResponse.json({ ok: true, report });
  } catch (err) {
    console.error("Portal usage-insights GET error:", err);
    return NextResponse.json(
      { ok: false, error: "usage_insights_failed", message: "Could not load usage insights report." },
      { status: 500 }
    );
  }
}

/**
 * Lightweight passive page-view beacon for client-navigated Online Portal screens.
 */
export async function POST(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin", "teacher", "student"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const featureKey = String(body.feature_key || "").trim();
    const durationMs = Number(body.duration_ms || 0);
    if (!featureKey) {
      return NextResponse.json({ ok: false, error: "missing_feature_key" }, { status: 400 });
    }
    if (!isBeaconFeatureAllowedForRole(session.role, featureKey)) {
      return NextResponse.json({ ok: false, error: "forbidden_feature_key" }, { status: 403 });
    }
    await recordPortalFeatureUsage({
      schoolId: session.schoolId,
      featureKey,
      role: session.role,
      actorId: session.localId,
      userAgent: req.headers.get("user-agent"),
      durationMs: Number.isFinite(durationMs) && durationMs >= 0 ? Math.min(durationMs, 300_000) : 0,
      isError: false,
      surface: "online",
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
