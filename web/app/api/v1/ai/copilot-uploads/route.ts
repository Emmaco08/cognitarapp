import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/copilot-history";
import { PortalActor } from "@/lib/copilot-tools";
import { createDurableUploadSession } from "@/lib/copilot-upload-sessions";
import { getCopilotV12Capabilities } from "@/lib/copilot-v12";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  return NextResponse.json(
    { ok: true, capabilities: getCopilotV12Capabilities() },
    { status: 200, headers: NO_STORE }
  );
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: "forbidden", message: "Cross-origin upload blocked." },
      { status: 403, headers: NO_STORE }
    );
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const rl = checkRateLimit(
    `portal-copilot-upload:${session.schoolId}:${session.localId}:${getClientIp(req)}`,
    30,
    10 * 60 * 1000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "rate_limited", message: "Too many file uploads. Wait a moment and try again." },
      { status: 429, headers: NO_STORE }
    );
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  const res = await createDurableUploadSession({
    actor,
    filename: String(body.filename || body.name || "attachment"),
    mimeType: String(body.mime_type || body.type || "application/octet-stream"),
    dataUrl: typeof body.data_url === "string" ? body.data_url : undefined,
    fileBase64: typeof body.file_base64 === "string" ? body.file_base64 : undefined,
    extractedText: typeof body.extracted_text === "string" ? body.extracted_text : undefined,
    autoComplete: body.auto_complete !== false,
  });

  if (!res.ok) {
    return NextResponse.json({ ok: false, error: "invalid_upload", message: res.error }, { status: 400, headers: NO_STORE });
  }
  return NextResponse.json(
    { ok: true, ...res.session, upload: res.session, capabilities: getCopilotV12Capabilities() },
    { status: 201, headers: NO_STORE }
  );
}
