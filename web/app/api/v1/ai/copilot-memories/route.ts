import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/copilot-history";
import { PortalActor } from "@/lib/copilot-tools";
import {
  deletePortalMemory,
  getPortalMemoryEnabled,
  listPortalMemories,
  savePortalMemory,
  setPortalMemoryEnabled,
  updatePortalMemory,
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
  const [memory_enabled, memories] = await Promise.all([
    getPortalMemoryEnabled(actor),
    listPortalMemories(actor, false),
  ]);
  return NextResponse.json({ ok: true, memory_enabled, memories });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-mem:${actor.schoolId}:${actor.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many memory updates. Wait a moment." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const res = await savePortalMemory(actor, {
    category: String(body.category || "general"),
    content: String(body.content || ""),
    source: "manual",
  });
  if (!res.ok) {
    return NextResponse.json({ ok: false, error: "invalid_memory", message: res.error || "Invalid memory." }, { status: 400 });
  }
  const memory_enabled = await getPortalMemoryEnabled(actor);
  return NextResponse.json({ ok: true, memory: res.memory, deduped: Boolean(res.deduped), memory_enabled });
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-mem:${actor.schoolId}:${actor.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many memory updates. Wait a moment." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if ("memory_enabled" in body && !body.id) {
    const enabled = await setPortalMemoryEnabled(actor, Boolean(body.memory_enabled));
    return NextResponse.json({ ok: true, memory_enabled: enabled });
  }

  const { memory, error } = await updatePortalMemory(actor, String(body.id || ""), {
    content: "content" in body ? String(body.content || "") : undefined,
    category: "category" in body ? String(body.category || "general") : undefined,
    active: "active" in body ? Boolean(body.active) : undefined,
  });
  if (error || !memory) {
    return NextResponse.json(
      { ok: false, message: error || "Could not update memory." },
      { status: error === "Memory not found." ? 404 : 400 }
    );
  }
  const out: Record<string, unknown> = { ok: true, memory };
  if ("memory_enabled" in body) {
    out.memory_enabled = await setPortalMemoryEnabled(actor, Boolean(body.memory_enabled));
  }
  return NextResponse.json(out);
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-mem:${actor.schoolId}:${actor.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many memory updates. Wait a moment." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const sp = req.nextUrl.searchParams;
  const deleteAll = ["1", "true", "yes"].includes(String(sp.get("all") || "").toLowerCase()) || Boolean(body.all);
  const memoryId = String(sp.get("id") || body.id || "").trim();
  const query = String(sp.get("q") || body.query || "").trim();

  const res = await deletePortalMemory(actor, { memoryId, query, deleteAll });
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: res.error || "Memory not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, deleted_count: res.deleted_count });
}
