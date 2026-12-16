import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/copilot-history";
import { PortalActor } from "@/lib/copilot-tools";
import {
  clearPortalRecentContext,
  deletePortalMemory,
  getPortalMemorySettings,
  listPortalMemories,
  resolveLearningCandidate,
  savePortalMemory,
  setPortalMemorySettings,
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
  const [settings, memories] = await Promise.all([
    getPortalMemorySettings(actor),
    listPortalMemories(actor, false),
  ]);
  return NextResponse.json({
    ok: true,
    memory_enabled: settings.memory_enabled,
    allow_recall: settings.allow_recall,
    allow_learning: settings.allow_learning,
    allow_recent_context: settings.allow_recent_context,
    memories,
  });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." },
      { status: 403 }
    );
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-mem:${actor.schoolId}:${actor.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "rate_limited", message: "Too many memory updates. Wait a moment." },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  // Accept or decline an opt-in learned pattern suggestion
  if (body.learning_decision === "accept" || body.learning_decision === "decline") {
    const out = await resolveLearningCandidate(
      actor,
      String(body.pattern_key || ""),
      body.learning_decision
    );
    const settings = await getPortalMemorySettings(actor);
    return NextResponse.json({
      ok: out.ok,
      memory: out.memory ?? null,
      ...settings,
    });
  }

  const res = await savePortalMemory(actor, {
    category: String(body.category || "general"),
    content: String(body.content || ""),
    source: "manual",
  });
  if (!res.ok) {
    return NextResponse.json(
      { ok: false, error: "invalid_memory", message: res.error || "Invalid memory." },
      { status: 400 }
    );
  }
  const settings = await getPortalMemorySettings(actor);
  return NextResponse.json({
    ok: true,
    memory: res.memory,
    deduped: Boolean(res.deduped),
    ...settings,
  });
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." },
      { status: 403 }
    );
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-mem:${actor.schoolId}:${actor.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "rate_limited", message: "Too many memory updates. Wait a moment." },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const hasSettingsPatch =
    "memory_enabled" in body ||
    "allow_recall" in body ||
    "allow_learning" in body ||
    "allow_recent_context" in body;

  if (hasSettingsPatch && !body.id) {
    const settings = await setPortalMemorySettings(actor, {
      memory_enabled: "memory_enabled" in body ? Boolean(body.memory_enabled) : undefined,
      allow_recall: "allow_recall" in body ? Boolean(body.allow_recall) : undefined,
      allow_learning: "allow_learning" in body ? Boolean(body.allow_learning) : undefined,
      allow_recent_context: "allow_recent_context" in body ? Boolean(body.allow_recent_context) : undefined,
    });
    return NextResponse.json({ ok: true, ...settings });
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
  if (hasSettingsPatch) {
    const settings = await setPortalMemorySettings(actor, {
      memory_enabled: "memory_enabled" in body ? Boolean(body.memory_enabled) : undefined,
      allow_recall: "allow_recall" in body ? Boolean(body.allow_recall) : undefined,
      allow_learning: "allow_learning" in body ? Boolean(body.allow_learning) : undefined,
      allow_recent_context: "allow_recent_context" in body ? Boolean(body.allow_recent_context) : undefined,
    });
    Object.assign(out, settings);
  }
  return NextResponse.json(out);
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." },
      { status: 403 }
    );
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-mem:${actor.schoolId}:${actor.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "rate_limited", message: "Too many memory updates. Wait a moment." },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const sp = req.nextUrl.searchParams;
  const scope = String(sp.get("scope") || body.scope || "").trim().toLowerCase();

  if (scope === "recent_context") {
    const cleared = await clearPortalRecentContext(actor);
    return NextResponse.json({ ok: true, cleared_threads: cleared });
  }

  const deleteAll = ["1", "true", "yes"].includes(String(sp.get("all") || "").toLowerCase()) || Boolean(body.all);
  const memoryId = String(sp.get("id") || body.id || "").trim();
  const query = String(sp.get("q") || body.query || "").trim();

  const res = await deletePortalMemory(actor, { memoryId, query, deleteAll });
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: res.error || "Memory not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, deleted_count: res.deleted_count });
}
