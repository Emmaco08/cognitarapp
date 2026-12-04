import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/copilot-history";
import {
  deletePortalSchoolPlaybook,
  listPortalSchoolPlaybooks,
  savePortalSchoolPlaybook,
  updatePortalSchoolPlaybook,
} from "@/lib/copilot-memory";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const playbooks = await listPortalSchoolPlaybooks(gate.session.schoolId, false);
  return NextResponse.json({
    ok: true,
    can_edit: gate.session.role === "admin",
    playbooks,
  });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  if (gate.session.role !== "admin") {
    return NextResponse.json(
      { ok: false, error: "forbidden", message: "Only School Administrators can edit the School Style Playbook." },
      { status: 403 }
    );
  }
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-pb:${gate.session.schoolId}:${gate.session.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many playbook updates. Wait a moment." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const res = await savePortalSchoolPlaybook(gate.session.schoolId, {
    category: String(body.category || "general"),
    content: String(body.content || ""),
  });
  if (!res.ok) {
    return NextResponse.json(
      { ok: false, error: "invalid_playbook", message: res.error || "Invalid playbook rule." },
      { status: 400 }
    );
  }
  return NextResponse.json({ ok: true, playbook: res.playbook, deduped: Boolean(res.deduped), can_edit: true });
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  if (gate.session.role !== "admin") {
    return NextResponse.json(
      { ok: false, error: "forbidden", message: "Only School Administrators can edit the School Style Playbook." },
      { status: 403 }
    );
  }
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-pb:${gate.session.schoolId}:${gate.session.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many playbook updates. Wait a moment." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { playbook, error } = await updatePortalSchoolPlaybook(gate.session.schoolId, String(body.id || ""), {
    content: "content" in body ? String(body.content || "") : undefined,
    category: "category" in body ? String(body.category || "general") : undefined,
    active: "active" in body ? Boolean(body.active) : undefined,
  });
  if (error || !playbook) {
    return NextResponse.json(
      { ok: false, message: error || "Could not update playbook rule." },
      { status: error === "Playbook rule not found." ? 404 : 400 }
    );
  }
  return NextResponse.json({ ok: true, playbook, can_edit: true });
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  if (gate.session.role !== "admin") {
    return NextResponse.json(
      { ok: false, error: "forbidden", message: "Only School Administrators can edit the School Style Playbook." },
      { status: 403 }
    );
  }
  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-pb:${gate.session.schoolId}:${gate.session.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many playbook updates. Wait a moment." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const pid = String(req.nextUrl.searchParams.get("id") || body.id || "").trim();
  const res = await deletePortalSchoolPlaybook(gate.session.schoolId, pid);
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: res.error || "Playbook rule not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, deleted_count: res.deleted_count });
}
