import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import {
  CopilotBadRequestError,
  CopilotForbiddenError,
  PortalActor,
  executePortalWriteAction,
} from "@/lib/copilot-tools";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
  }

  const actionType = String(body.action_type || "").trim();
  const params =
    body.params && typeof body.params === "object" && !Array.isArray(body.params)
      ? (body.params as Record<string, unknown>)
      : {};
  const undo = Boolean(body.undo);
  const undoPayload =
    body.undo_payload && typeof body.undo_payload === "object" && !Array.isArray(body.undo_payload)
      ? (body.undo_payload as Record<string, unknown>)
      : {};

  if (!actionType) {
    return NextResponse.json({ ok: false, message: "action_type is required." }, { status: 400 });
  }

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  try {
    const res = await executePortalWriteAction(actor, actionType, params, undo, undoPayload);
    return NextResponse.json(res, { status: 200 });
  } catch (err: any) {
    if (err instanceof CopilotForbiddenError) {
      return NextResponse.json({ ok: false, error: "forbidden", message: err.message }, { status: 403 });
    }
    if (err instanceof CopilotBadRequestError) {
      return NextResponse.json({ ok: false, message: err.message }, { status: 400 });
    }
    return NextResponse.json({ ok: false, message: String(err?.message || "Action failed.") }, { status: 500 });
  }
}
