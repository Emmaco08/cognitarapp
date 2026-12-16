import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { buildPortalActorProfile, PortalActor } from "@/lib/copilot-tools";
import {
  createPortalThread,
  isSameOriginRequest,
  listPortalThreads,
  listPortalThreadsCursorPage,
} from "@/lib/copilot-history";
import { getCopilotV12Capabilities } from "@/lib/copilot-v12";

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

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);
  const sp = req.nextUrl.searchParams;
  const q = String(sp.get("q") || "").trim();
  const cursor = sp.get("cursor");
  const rawLimit = sp.get("limit");
  const useCursorPaging = cursor !== null || rawLimit !== null;
  const includeProfile = ["1", "true", "yes"].includes(
    String(sp.get("include_profile") || "").trim().toLowerCase()
  );

  if (useCursorPaging) {
    const limit = Math.max(1, Math.min(50, Number(rawLimit) || 20));
    const [page, profile] = await Promise.all([
      listPortalThreadsCursorPage(actor, { query: q, limit, cursor }),
      includeProfile ? buildPortalActorProfile(actor) : Promise.resolve(null),
    ]);
    const out: Record<string, unknown> = {
      ok: true,
      threads: page.items,
      items: page.items,
      next_cursor: page.next_cursor,
      has_more: page.has_more,
      capabilities: getCopilotV12Capabilities(),
    };
    if (includeProfile && profile) out.profile = profile;
    return NextResponse.json(out, { status: 200 });
  }

  const [threads, profile] = await Promise.all([
    listPortalThreads(actor, q),
    includeProfile ? buildPortalActorProfile(actor) : Promise.resolve(null),
  ]);

  const out: Record<string, unknown> = {
    ok: true,
    threads,
    items: threads,
    next_cursor: null,
    has_more: false,
    capabilities: getCopilotV12Capabilities(),
  };
  if (includeProfile && profile) out.profile = profile;
  return NextResponse.json(out, { status: 200 });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin request blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const actor = toActor(gate.session);

  const ip = getClientIp(req);
  const rl = checkRateLimit(`portal-copilot-th:${actor.schoolId}:${actor.localId}:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Too many thread requests." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const title = String(body?.title || "").trim();
  const thread = await createPortalThread(actor, title);
  return NextResponse.json({ ok: true, thread }, { status: 200 });
}
