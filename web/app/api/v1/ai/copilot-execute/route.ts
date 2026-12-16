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
import { buildPostConfirmFollowups } from "@/lib/copilot-tools-v2";
import { mergePortalThreadWorkingState } from "@/lib/copilot-memory";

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

  const rawActionType = String(body.action_type || "").trim();
  const actionType = rawActionType === "add_ce_questions" ? "insert_ce_questions" : rawActionType;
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
  const threadId = String(body.thread_id || "").trim();
  const defaultCardKind =
    actionType === "insert_questions_to_exam" || actionType === "insert_ce_questions"
      ? "patch"
      : actionType === "execute_plan"
        ? "plan"
        : "action";
  const rawCardKind = String(body.card_kind || defaultCardKind).trim().toLowerCase();
  const cardKind: "action" | "patch" | "input_card" | "plan" =
    rawCardKind === "patch"
      ? "patch"
      : rawCardKind === "input_card"
        ? "input_card"
        : rawCardKind === "plan" || rawCardKind === "plan_card"
          ? "plan"
          : "action";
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
    if (res && res.ok) {
      const postFollowups = !undo ? buildPostConfirmFollowups(actionType, res) : [];
      if (postFollowups.length) {
        (res as Record<string, unknown>).post_followups = postFollowups;
      }
      const resultMeta: Record<string, unknown> = {};
      for (const k of [
        "created_exam_id",
        "created_exam_name",
        "created_section_id",
        "created_section_name",
        "exam_id",
        "exam_name",
        "section_id",
        "section_name",
        "updated_section_id",
        "updated_section_name",
        "href",
      ] as const) {
        if (res[k] !== undefined && res[k] !== null && res[k] !== "") resultMeta[k] = res[k];
      }
      if (messageId) {
        await updatePortalMessageCardState({
          actor,
          messageId,
          cardKind,
          state: undo ? "undone" : "applied",
          actionIndex,
          message: String(res.message || ""),
          resultMeta: Object.keys(resultMeta).length ? resultMeta : undefined,
          postFollowups: postFollowups.length ? postFollowups : undefined,
        }).catch(() => {});
      } else if (threadId && !undo) {
        const wsPatch: Record<string, unknown> = {};
        const eid = resultMeta.created_exam_id ?? resultMeta.exam_id;
        const ename = resultMeta.created_exam_name ?? resultMeta.exam_name;
        const sid = resultMeta.created_section_id ?? resultMeta.updated_section_id ?? resultMeta.section_id;
        const sname = resultMeta.created_section_name ?? resultMeta.updated_section_name ?? resultMeta.section_name;
        if (eid) wsPatch.active_exam_id = eid;
        if (ename) wsPatch.active_exam_name = String(ename).slice(0, 120);
        if (sid) wsPatch.active_section_id = sid;
        if (sname) wsPatch.active_section_name = String(sname).slice(0, 80);
        if (Object.keys(wsPatch).length) {
          await mergePortalThreadWorkingState(actor, threadId, wsPatch).catch(() => {});
        }
      }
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

