import crypto from "node:crypto";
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
import {
  buildV12ReceiptFromResult,
  computeParamsDigest,
  lookupIdempotentOperation,
  persistOperationReceipt,
  sanitizePublicMessage,
  stripSecretsFromPayload,
} from "@/lib/copilot-v12";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
};

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: "forbidden", message: "Cross-origin Copilot action blocked." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const rl = checkRateLimit(
    `portal-copilot-exec:${session.schoolId}:${session.localId}:${getClientIp(req)}`,
    60,
    60 * 1000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "rate_limited", message: "Too many Copilot action requests. Wait a moment." },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json(
      { ok: false, message: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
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
  const idempotencyKey = String(body.idempotency_key || req.headers.get("idempotency-key") || "").trim().slice(0, 120);
  const operationId =
    String(body.operation_id || "").trim().slice(0, 80) ||
    `op_${Date.now().toString(36)}_${crypto.randomBytes(6).toString("hex")}`;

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
    return NextResponse.json(
      { ok: false, message: "action_type is required." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  const scopedActionKey = undo ? `undo:${actionType}` : actionType;
  const paramsHash = computeParamsDigest(scopedActionKey, undo ? undoPayload : params);

  if (idempotencyKey) {
    const existing = await lookupIdempotentOperation(actor, scopedActionKey, idempotencyKey, paramsHash).catch(
      () => ({ hit: false as const })
    );
    if (existing.hit) {
      if (existing.conflict) {
        return NextResponse.json(
          {
            ok: false,
            error: "idempotency_conflict",
            message: "This confirmation key was already used with different details. Review the latest state before submitting again.",
            receipt: {
              operation_id: existing.operation_id || operationId,
              status: "conflict",
              public_summary: "Duplicate request with conflicting details was blocked.",
            },
          },
          { status: 409, headers: NO_STORE_HEADERS }
        );
      }
      return NextResponse.json(existing.response_body || { ok: true, receipt: existing.receipt }, {
        status: 200,
        headers: NO_STORE_HEADERS,
      });
    }
  }

  try {
    const rawRes = await executePortalWriteAction(actor, actionType, params, undo, undoPayload);
    // Strict V12 boundary: scrub ALL credential fields and inline secret patterns BEFORE persistence or response!
    const safeRes = stripSecretsFromPayload((rawRes || {}) as Record<string, unknown>);
    const receipt = buildV12ReceiptFromResult({
      operationId,
      actionType,
      undo,
      result: safeRes,
    });

    if (safeRes.ok === true) {
      const postFollowups = !undo && receipt.status === "succeeded" ? buildPostConfirmFollowups(actionType, safeRes) : [];
      if (postFollowups.length) {
        safeRes.post_followups = postFollowups;
      }
      const resultMeta: Record<string, unknown> = {
        operation_id: receipt.operation_id,
        status: receipt.status,
      };
      if (receipt.handover_available && receipt.handover_id) {
        resultMeta.handover_available = true;
        resultMeta.handover_id = receipt.handover_id;
        if (receipt.handover_policy) resultMeta.handover_policy = receipt.handover_policy;
        if (receipt.handover_expires_at) resultMeta.handover_expires_at = receipt.handover_expires_at;
        if (receipt.handover_subject) resultMeta.handover_subject = receipt.handover_subject;
      }
      if (receipt.counts) resultMeta.counts = receipt.counts;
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
        if (safeRes[k] !== undefined && safeRes[k] !== null && safeRes[k] !== "") resultMeta[k] = safeRes[k];
      }

      const persistedCardState = undo
        ? "undone"
        : receipt.status === "pending_approval"
          ? "applied"
          : "applied";
      const safePublicMsg = sanitizePublicMessage(String(safeRes.message || receipt.public_summary));
      safeRes.message = safePublicMsg;

      if (messageId) {
        await updatePortalMessageCardState({
          actor,
          messageId,
          cardKind,
          state: persistedCardState,
          actionIndex,
          message: safePublicMsg,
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

    const finalBody = {
      ...safeRes,
      operation_id: receipt.operation_id,
      receipt,
    };

    await persistOperationReceipt({
      actor,
      operationId: receipt.operation_id,
      actionType: scopedActionKey,
      idempotencyKey: idempotencyKey || receipt.operation_id,
      paramsHash,
      receipt,
      responseBody: finalBody,
    }).catch(() => {});

    return NextResponse.json(finalBody, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err: any) {
    if (err instanceof CopilotForbiddenError) {
      return NextResponse.json(
        {
          ok: false,
          error: "forbidden",
          message: err.message,
          receipt: {
            operation_id: operationId,
            status: "denied",
            public_summary: err.message,
          },
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (err instanceof CopilotBadRequestError) {
      const isConflict = /already\s+(?:exists|taken)/i.test(err.message);
      return NextResponse.json(
        {
          ok: false,
          error: isConflict ? "conflict" : "bad_request",
          message: err.message,
          receipt: {
            operation_id: operationId,
            status: isConflict ? "conflict" : "failed",
            public_summary: err.message,
          },
        },
        { status: isConflict ? 409 : 400, headers: NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: "server_error",
        message: sanitizePublicMessage(String(err?.message || "Action failed.")),
        receipt: {
          operation_id: operationId,
          status: "failed",
          public_summary: "Action failed before completion.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
