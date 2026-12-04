import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { PortalActor } from "@/lib/copilot-tools";
import {
  isSameOriginRequest,
  updatePortalMessageCardState,
  updatePortalMessageFeedback,
} from "@/lib/copilot-history";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  const rl = checkRateLimit(`portal-copilot-fb:${actor.schoolId}:${actor.localId}:${getClientIp(req)}`, 120, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many feedback requests." }, { status: 429 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
  }

  const messageId = String(body.message_id || "").trim();
  if (body.card_state && typeof body.card_state === "object" && !Array.isArray(body.card_state)) {
    const cs = body.card_state as Record<string, unknown>;
    const st = String(cs.state || "").trim().toLowerCase();
    if (st !== "applied" && st !== "undone" && st !== "cancelled") {
      return NextResponse.json({ ok: false, message: "Invalid card state." }, { status: 400 });
    }
    const ok = await updatePortalMessageCardState({
      actor,
      messageId,
      cardKind: String(cs.card_kind || "") === "patch" ? "patch" : "action",
      state: st,
      actionIndex: Number(cs.action_index || 0),
      message: String(cs.message || ""),
    });
    if (!ok) {
      return NextResponse.json({ ok: false, error: "not_found", message: "Message card not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  const feedback = String(body.feedback || "").trim().toLowerCase();
  const reasons = Array.isArray(body.reasons) ? body.reasons.map((x) => String(x || "")) : [];
  const comment = String(body.comment || "");
  try {
    const res = await updatePortalMessageFeedback(actor, messageId, feedback, { reasons, comment });
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: "not_found", message: "Message not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, revision: res.message?.revision ?? 1 }, { status: 200 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, message: String(err?.message || "Invalid feedback.") }, { status: 400 });
  }
}
