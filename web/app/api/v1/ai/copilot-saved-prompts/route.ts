import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/copilot-history";
import { PortalActor } from "@/lib/copilot-tools";
import {
  deletePortalSavedPrompt,
  listPortalSavedPrompts,
  savePortalSavedPrompt,
  updatePortalSavedPrompt,
} from "@/lib/copilot-memory";

export const dynamic = "force-dynamic";

function toActor(session: {
  schoolId: string;
  role: string;
  localId: number;
  username: string;
  fullName?: string;
}): PortalActor {
  return {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };
}

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const saved_prompts = await listPortalSavedPrompts(actor);
  return NextResponse.json({ ok: true, saved_prompts });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-sp:${actor.schoolId}:${actor.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many saved prompt updates. Wait a moment." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const res = await savePortalSavedPrompt(actor, {
    title: String(body.title || ""),
    prompt: String(body.prompt || ""),
  });
  if (!res.ok) {
    return NextResponse.json(
      { ok: false, error: "invalid_saved_prompt", message: res.error || "Invalid saved prompt." },
      { status: 400 }
    );
  }
  return NextResponse.json({ ok: true, saved_prompt: res.saved_prompt, deduped: Boolean(res.deduped) });
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-sp:${actor.schoolId}:${actor.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many saved prompt updates. Wait a moment." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { saved_prompt, error } = await updatePortalSavedPrompt(actor, String(body.id || ""), {
    title: "title" in body ? String(body.title || "") : undefined,
    prompt: "prompt" in body ? String(body.prompt || "") : undefined,
  });
  if (error || !saved_prompt) {
    return NextResponse.json(
      { ok: false, message: error || "Could not update saved prompt." },
      { status: error === "Saved prompt not found." ? 404 : 400 }
    );
  }
  return NextResponse.json({ ok: true, saved_prompt });
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-sp:${actor.schoolId}:${actor.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many saved prompt updates. Wait a moment." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const spId = String(req.nextUrl.searchParams.get("id") || body.id || "").trim();
  const res = await deletePortalSavedPrompt(actor, spId);
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: res.error || "Saved prompt not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, deleted_count: res.deleted_count });
}
