import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { isSameOriginRequest } from "@/lib/copilot-history";
import { PortalActor } from "@/lib/copilot-tools";
import { deleteDurableUploadSession, getDurableUploadSession } from "@/lib/copilot-upload-sessions";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ uploadId: string }> }
) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;
  const { uploadId } = await context.params;
  const includePreview = req.nextUrl.searchParams.get("preview") === "1";

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  const found = await getDurableUploadSession(actor, uploadId, includePreview);
  if (!found.ok) {
    const status = found.code === "invalid_id" ? 400 : 404;
    return NextResponse.json({ ok: false, error: found.code, message: found.error }, { status, headers: NO_STORE });
  }
  return NextResponse.json(
    {
      ok: true,
      ...found.session,
      upload: found.session,
      ...(found.preview_data_url ? { preview_data_url: found.preview_data_url } : {}),
      ...(found.preview_text ? { preview_text: found.preview_text } : {}),
    },
    { status: 200, headers: NO_STORE }
  );
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ uploadId: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin delete blocked." }, { status: 403, headers: NO_STORE });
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

  const deleted = await deleteDurableUploadSession(actor, uploadId);
  return NextResponse.json({ ok: true, deleted }, { status: 200, headers: NO_STORE });
}
