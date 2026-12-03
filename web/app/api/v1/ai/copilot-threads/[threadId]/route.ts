import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { PortalActor } from "@/lib/copilot-tools";
import {
  deletePortalThread,
  getPortalThreadWithMessages,
  isSameOriginRequest,
  updatePortalThread,
} from "@/lib/copilot-history";

export const dynamic = "force-dynamic";

function toActor(session: {
  schoolId: string;
  role: string;
  localId: number;
  username: string;
  fullName: string;
}): PortalActor {
  return {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };
}

export async function GET(req: NextRequest, context: { params: Promise<{ threadId: string }> }) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { threadId } = await context.params;
  const data = await getPortalThreadWithMessages(toActor(gate.session), threadId);
  if (!data) {
    return NextResponse.json({ ok: false, error: "not_found", message: "Conversation not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, thread: data.thread, messages: data.messages }, { status: 200 });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ threadId: string }> }) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const rl = checkRateLimit(`portal-copilot-th:${actor.schoolId}:${actor.localId}:${getClientIp(req)}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many thread requests." }, { status: 429 });
  }

  const { threadId } = await context.params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const updated = await updatePortalThread(actor, threadId, {
    title: "title" in body ? String(body.title ?? "") : undefined,
    pinned: "pinned" in body ? Boolean(body.pinned) : undefined,
  });
  if (!updated) {
    return NextResponse.json({ ok: false, error: "not_found", message: "Conversation not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, thread: updated }, { status: 200 });
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ threadId: string }> }) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const rl = checkRateLimit(`portal-copilot-th:${actor.schoolId}:${actor.localId}:${getClientIp(req)}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many thread requests." }, { status: 429 });
  }

  const { threadId } = await context.params;
  const ok = await deletePortalThread(actor, threadId);
  if (!ok) {
    return NextResponse.json({ ok: false, error: "not_found", message: "Conversation not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true }, { status: 200 });
}
