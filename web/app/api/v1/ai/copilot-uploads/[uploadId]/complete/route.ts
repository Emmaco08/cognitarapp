import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { isSameOriginRequest } from "@/lib/copilot-history";
import { PortalActor } from "@/lib/copilot-tools";
import { completeDurableUploadSession } from "@/lib/copilot-upload-sessions";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ uploadId: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin complete blocked." }, { status: 403, headers: NO_STORE });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;
  const { uploadId } = await context.params;

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  const res = await completeDurableUploadSession(actor, uploadId);
  if (!res.ok) {
    const status = res.code === "invalid_id" ? 400 : res.code === "expired" ? 410 : 404;
    return NextResponse.json({ ok: false, error: res.code, message: res.error }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true, ...res.session, upload: res.session }, { status: 200, headers: NO_STORE });
}
