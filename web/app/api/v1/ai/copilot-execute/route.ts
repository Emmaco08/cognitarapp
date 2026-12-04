import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  CopilotBadRequestError,
  CopilotForbiddenError,
  PortalActor,
  executePortalWriteAction,
} from "@/lib/copilot-tools";
import { isSameOriginRequest, updatePortalMessageCardState } from "@/lib/copilot-history";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ ok: false, error: "forbidden", message: "Cross-origin Copilot action blocked." }, { status: 403 });
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const rl = checkRateLimit(`portal-copilot-exec:${session.schoolId}:${session.localId}:${getClientIp(req)}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "rate_limited", message: "Too many Copilot action requests. Wait a moment." },
      { status: 429 }
    );
  }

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
  const messageId = String(body.message_id || "").trim();
  const cardKind = String(body.card_kind || (actionType === "insert_questions_to_exam" ? "patch" : "action")).trim();
  const actionIndex = Number(body.action_index || 0);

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
    if (messageId && res && res.ok) {
      const resultMeta: Record<string, unknown> = {};
      for (const k of ["created_exam_id", "created_exam_name", "created_section_id", "created_section_name"] as const) {
        if (res[k] !== undefined && res[k] !== null && res[k] !== "") resultMeta[k] = res[k];
      }
      await updatePortalMessageCardState({
        actor,
        messageId,
        cardKind: cardKind === "patch" ? "patch" : "action",
        state: undo ? "undone" : "applied",
        actionIndex,
        message: String(res.message || ""),
        resultMeta: Object.keys(resultMeta).length ? resultMeta : undefined,
      }).catch(() => {});
    }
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

