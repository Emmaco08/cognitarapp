import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/copilot-history";
import { PortalActor } from "@/lib/copilot-tools";
import {
  consumeProtectedHandover,
  revokeProtectedHandover,
  setProtectedHandoverPassword,
} from "@/lib/copilot-v12";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
};

/**
 * Protected one-time sign-in handover endpoint.
 * - POST { action: "reveal", handover_id } -> atomically reveals temporary password ONCE & erases recoverable copy.
 * - POST { action: "set_password", handover_id, password } -> sets initial password directly without chat/LLM exposure.
 * - POST { action: "revoke", handover_id } -> immediately invalidates an unconsumed handover envelope.
 */
export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: "forbidden", message: "Cross-origin handover request blocked." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const rl = checkRateLimit(
    `portal-copilot-handover:${session.schoolId}:${session.localId}:${getClientIp(req)}`,
    30,
    5 * 60 * 1000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "rate_limited", message: "Too many handover requests. Try again shortly." },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json(
      { ok: false, error: "bad_request", message: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const action = String(body.action || "reveal").trim().toLowerCase();
  const handoverId = String(body.handover_id || "").trim();
  if (!handoverId) {
    return NextResponse.json(
      { ok: false, error: "bad_request", message: "handover_id is required." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  if (action === "revoke") {
    const revoked = await revokeProtectedHandover(actor, handoverId);
    return NextResponse.json({ ok: true, revoked }, { status: 200, headers: NO_STORE_HEADERS });
  }

  if (action === "set_password") {
    const rawPw = String(body.password || "");
    const res = await setProtectedHandoverPassword(actor, handoverId, rawPw);
    const status = res.ok ? 200 : res.code === "weak_password" || res.code === "invalid_id" ? 400 : 410;
    return NextResponse.json(res, { status, headers: NO_STORE_HEADERS });
  }

  if (action === "reveal") {
    const res = await consumeProtectedHandover(actor, handoverId);
    const status = res.ok
      ? 200
      : res.code === "invalid_id"
        ? 400
        : res.code === "not_found"
          ? 404
          : 410;
    return NextResponse.json(res, { status, headers: NO_STORE_HEADERS });
  }

  return NextResponse.json(
    { ok: false, error: "bad_request", message: "Unsupported handover action." },
    { status: 400, headers: NO_STORE_HEADERS }
  );
}
