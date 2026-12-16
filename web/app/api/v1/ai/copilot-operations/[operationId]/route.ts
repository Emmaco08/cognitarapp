import { NextRequest, NextResponse } from "next/server";
import { requirePortalAccess } from "@/lib/portal-auth";
import { PortalActor } from "@/lib/copilot-tools";
import { getOperationReceiptById } from "@/lib/copilot-v12";

export const dynamic = "force-dynamic";

/**
 * Reconciles an opaque Copilot write operation ID when a connection drops after dispatch
 * so clients never guess completion or execute duplicate writes.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ operationId: string }> }
) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const { operationId } = await context.params;
  const actor: PortalActor = {
    schoolId: session.schoolId,
    role: session.role === "admin" ? "admin" : "teacher",
    localId: session.localId,
    username: session.username,
    displayName: session.fullName || session.username,
  };

  const found = await getOperationReceiptById(actor, operationId);
  if (!found.ok) {
    return NextResponse.json(
      { ok: false, error: "not_found", message: "Operation status not found for your account." },
      { status: 404 }
    );
  }
  return NextResponse.json(
    {
      ok: true,
      receipt: found.receipt,
      ...found.response_body,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
